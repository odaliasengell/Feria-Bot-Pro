import re
import unicodedata
from datetime import date, timezone
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, noload, selectinload

from ..correo import enviar_bienvenida_visitante, enviar_sin_fallar, rango_fechas
from ..database import DB
from ..models import CanalRegistro, Empresa, Feria, Inscripcion, Lead, Organizador, Visitante, VistaFicha
from ..planes import (
    bloquear_feria,
    exigir_aforo_del_plan,
    exigir_cupo_ferias,
    exigir_cupo_visitantes,
    exigir_operativo,
    limite_visitantes,
)
from ..schemas import (
    AsistenciaOut,
    AsistenciaRegistrar,
    InscritoAcceso,
    LoteEntradas,
    LoteEntradasOut,
    CanalCrear,
    CanalOut,
    EmpresaPublicaOut,
    EstadisticasOut,
    EstadoFeria,
    FeriaActualizar,
    FeriaBase,
    FeriaDuplicar,
    FeriaEliminada,
    FeriaOut,
    FeriaPublicaOut,
    InscripcionCrear,
    InscripcionOut,
    RecordatorioOut,
    Sesion,
)
from ..registros import describir_cambios, registrar_actividad
from ..security import requiere, sesion_opcional, solo_propio
from ..utils import ahora, uid

router = APIRouter(tags=["ferias"])


# ---------- Helpers usados también por otros routers ----------


def obtener_feria(db: Session, feria_id: str) -> Feria:
    feria = db.get(Feria, feria_id)
    if not feria:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feria no encontrada")
    return feria


def feria_de(db: Session, feria_id: str, sesion: Sesion | None) -> Feria:
    """La feria; si la sesión es de un organizador, solo una de las suyas (si no, 404 como si no existiera)."""
    feria = obtener_feria(db, feria_id)
    if sesion is not None and sesion.role == "organizador" and feria.organizador_id != sesion.ref_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feria no encontrada")
    return feria


def ids_ferias_de(organizador_id: str | None):
    """Subconsulta con los ids de las ferias de un organizador."""
    return select(Feria.id).where(Feria.organizador_id == organizador_id)


def organizador_de(db: Session, sesion: Sesion) -> Organizador:
    org = db.get(Organizador, sesion.ref_id)
    if not org:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No encontramos tu cuenta. Vuelve a ingresar.")
    return org


def esta_inscrito(db: Session, feria_id: str, visitante_id: str) -> bool:
    return (
        db.scalar(select(Inscripcion.id).where(Inscripcion.feria_id == feria_id, Inscripcion.visitante_id == visitante_id))
        is not None
    )


def exigir_inscripcion(db: Session, feria: Feria, visitante_id: str, mensaje: str | None = None) -> None:
    if not esta_inscrito(db, feria.id, visitante_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, mensaje or f"El visitante no está inscrito en «{feria.nombre}».")


FERIA_LLENA = "La feria está llena"
NO_INSCRITO = "Este código no está inscrito en esta feria. Revisa que esté bien escrito o inscribe al visitante."


def total_inscritos(db: Session, feria_id: str) -> int:
    # Lectura con bloqueo: ve las inscripciones que otras peticiones simultáneas acaban de confirmar (aforo).
    return db.scalar(select(func.count()).select_from(Inscripcion).where(Inscripcion.feria_id == feria_id).with_for_update(read=True)) or 0


def exigir_cupo(db: Session, feria: Feria) -> None:
    """409 si la feria llegó a su aforo (sin aforo no hay límite). Vale también para el organizador: el aforo es la
    capacidad del lugar."""
    if feria.aforo is not None and (n := total_inscritos(db, feria.id)) >= feria.aforo:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{FERIA_LLENA}: ya hay {n} inscritos y el aforo es de {feria.aforo}. "
            "Para recibir a más personas, aumenta el aforo en Mis ferias → Editar.",
        )


def canal_de(db: Session, feria_id: str, codigo: str | None) -> str | None:
    """Id del canal activo de esa feria con ese código (?c= del enlace). Un código desconocido, de otra feria o
    ya retirado no impide el registro: simplemente cuenta como enlace general."""
    codigo = (codigo or "").strip().lower()
    if not codigo:
        return None
    return db.scalar(
        select(CanalRegistro.id).where(
            CanalRegistro.feria_id == feria_id, CanalRegistro.codigo == codigo, CanalRegistro.activo.is_(True)
        )
    )


def inscribir(
    db: Session, feria: Feria, visitante_id: str, *, forzar: bool = False, canal_id: str | None = None
) -> Inscripcion:
    """Inscribe al visitante (si ya lo estaba devuelve la inscripción).

    `forzar` (el organizador) ignora el cierre de inscripciones, no el aforo. `canal_id`: cartel por el que llegó.
    """
    actual = db.scalar(
        select(Inscripcion).where(Inscripcion.feria_id == feria.id, Inscripcion.visitante_id == visitante_id)
    )
    if actual:
        return actual
    # Bloquea la feria antes de contar inscritos (aforo y plan): evita pasarse con inscripciones simultáneas.
    bloquear_feria(db, feria.id)
    if not forzar and not feria.abierta:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Las inscripciones para «{feria.nombre}» están cerradas.")
    exigir_cupo(db, feria)
    # El límite de visitantes del plan también vale para el organizador.
    exigir_cupo_visitantes(db, feria, es_organizador=forzar)
    ins = Inscripcion(id=uid("ins-"), feria_id=feria.id, visitante_id=visitante_id, canal_id=canal_id)
    db.add(ins)
    return ins


def avisar_inscripcion(tareas: BackgroundTasks, feria: Feria, visitante: Visitante) -> None:
    """Correo con la tarjeta de esa feria (código, QR y portada), en segundo plano; sin correo no se envía nada."""
    if visitante.email:
        tareas.add_task(
            enviar_sin_fallar, enviar_bienvenida_visitante,
            visitante.email, visitante.nombre, visitante.codigo, feria.nombre,
            rango_fechas(feria.fecha_inicio, feria.fecha_fin),
            portada=feria.portada, portada_alt=feria.portada_alt,
        )


def _con_totales(db: Session, ferias: list[Feria]) -> list[FeriaOut]:
    ids = [f.id for f in ferias]
    if not ids:
        return []
    emp = dict(db.execute(select(Empresa.feria_id, func.count()).where(Empresa.feria_id.in_(ids)).group_by(Empresa.feria_id)).all())
    vis = dict(
        db.execute(
            select(Inscripcion.feria_id, func.count()).where(Inscripcion.feria_id.in_(ids)).group_by(Inscripcion.feria_id)
        ).all()
    )
    limites: dict[str | None, int | None] = {}
    for f in ferias:
        if f.organizador_id not in limites:
            limites[f.organizador_id] = limite_visitantes(f.organizador)

    def tope(f: Feria) -> int | None:
        """Cupo real de la feria: el menor entre el aforo y el límite del plan."""
        valores = [x for x in (f.aforo, limites[f.organizador_id]) if x is not None]
        return min(valores) if valores else None

    return [
        FeriaOut.model_validate(f).model_copy(
            update={
                "total_empresas": emp.get(f.id, 0),
                "total_visitantes": vis.get(f.id, 0),
                "llena": (t := tope(f)) is not None and vis.get(f.id, 0) >= t,
                "limite_plan": limites[f.organizador_id],
            }
        )
        for f in ferias
    ]


# ---------- Ferias ----------


# Datos internos del organizador que la API pública no devuelve (ni siquiera como null).
_INTERNOS = {"limite_plan", "aforo", "recordatorio_enviado_en"}


def _publica(f: FeriaOut) -> FeriaOut:
    """Lo que ve cualquiera: sin el límite del plan, el aforo ni cuándo se envió el recordatorio (datos internos del
    organizador). `llena` sí se mantiene: es lo que la página pública necesita."""
    return f.model_copy(update={"limite_plan": None, "aforo": None, "recordatorio_enviado_en": None})


def _json_publico(datos):
    """Respuesta pública sin las claves internas (en vez de mandarlas en null)."""
    def limpio(m):
        return m.model_dump(mode="json", by_alias=True, exclude=_INTERNOS)

    return JSONResponse(content=[limpio(m) for m in datos] if isinstance(datos, list) else limpio(datos))


def visible_al_publico(f: Feria) -> bool:
    """Las ferias de un organizador suspendido no aparecen en el calendario ni en su página pública."""
    return f.organizador is None or f.organizador.activo


def _gestiona(sesion: Sesion | None, feria: Feria) -> bool:
    return sesion is not None and (
        sesion.role == "superadmin" or (sesion.role == "organizador" and feria.organizador_id == sesion.ref_id)
    )


@router.get("/ferias", response_model=list[FeriaOut])
def listar_ferias(
    db: DB,
    sesion: Annotated[Sesion | None, Depends(sesion_opcional)],
    activas: Annotated[bool, Query(description="Solo las que aceptan inscripciones")] = False,
    estado: Annotated[EstadoFeria | None, Query(description="proxima, en_curso o finalizada")] = None,
    mias: Annotated[bool, Query(description="Organizador: solo sus ferias")] = False,
):
    """Público: la página de ferias y el registro de visitantes (con `activas`) las listan sin sesión.

    Con `mias=true` el organizador obtiene solo las suyas (su panel).
    """
    q = select(Feria).order_by(Feria.fecha_inicio.desc(), Feria.nombre)
    if mias:
        if sesion is None or sesion.role != "organizador":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes permiso para esta acción.")
        q = q.where(Feria.organizador_id == sesion.ref_id)
    ferias = db.scalars(q).all()
    if not mias:
        ferias = [f for f in ferias if visible_al_publico(f)]
    if activas:
        ferias = [f for f in ferias if f.abierta]
    if estado:
        ferias = [f for f in ferias if f.estado == estado]
    salida = _con_totales(db, list(ferias))
    return salida if mias else _json_publico([_publica(f) for f in salida])


@router.get("/ferias/{feria_id}", response_model=FeriaOut)
def obtener(feria_id: str, db: DB, sesion: Annotated[Sesion | None, Depends(sesion_opcional)]):
    feria = obtener_feria(db, feria_id)
    if _gestiona(sesion, feria):
        return _con_totales(db, [feria])[0]
    if not visible_al_publico(feria):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feria no encontrada")
    return _json_publico(_publica(_con_totales(db, [feria])[0]))


@router.get("/ferias/{feria_id}/publica", response_model=FeriaPublicaOut)
def obtener_publica(feria_id: str, db: DB):
    """Detalle público de la feria con sus empresas (logo, nombre, rubro y stand; sin datos de contacto)."""
    modelo = obtener_feria(db, feria_id)
    if not visible_al_publico(modelo):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feria no encontrada")
    feria = _publica(_con_totales(db, [modelo])[0])
    empresas = db.scalars(select(Empresa).where(Empresa.feria_id == feria_id).order_by(Empresa.stand, Empresa.nombre)).all()
    return _json_publico(FeriaPublicaOut(**feria.model_dump(), empresas=[EmpresaPublicaOut.model_validate(e) for e in empresas]))


SesionOrganizador = Annotated[Sesion, Depends(requiere("organizador"))]
# El Super Administrador también edita y elimina ferias de cualquier organizador (queda en el registro de actividad).
SesionGestor = Annotated[Sesion, Depends(requiere("organizador", "superadmin"))]


@router.post("/ferias", response_model=FeriaOut, status_code=status.HTTP_201_CREATED)
def crear(data: FeriaBase, db: DB, sesion: SesionOrganizador, request: Request):
    org = organizador_de(db, sesion)
    if data.fecha_fin >= date.today():
        exigir_cupo_ferias(db, org)
    else:
        # Una feria ya terminada (para cargar el historial) no ocupa cupo del plan.
        exigir_operativo(org)
    exigir_aforo_del_plan(org, data.aforo)
    feria = Feria(**data.model_dump(), id=uid("feria-"), organizador_id=org.id)
    db.add(feria)
    registrar_actividad(
        db, sesion, "feria.crear", f"Creó la feria «{feria.nombre}» ({feria.fecha_inicio:%d/%m/%Y} – {feria.fecha_fin:%d/%m/%Y})",
        entidad="feria", entidad_id=feria.id, request=request,
    )
    db.commit()
    return _con_totales(db, [feria])[0]


@router.patch("/ferias/{feria_id}", response_model=FeriaOut)
def actualizar(feria_id: str, cambios: FeriaActualizar, db: DB, sesion: SesionGestor, request: Request):
    feria = feria_de(db, feria_id, sesion)
    estaba_finalizada = feria.fecha_fin < date.today()
    campos = sorted(cambios.model_dump(exclude_unset=True))
    antes = {c: getattr(feria, c) for c in campos}
    for campo, valor in cambios.model_dump(exclude_unset=True).items():
        # aforo y portada: null quita el límite / la imagen; en el resto de campos un null se ignora.
        if valor is not None or campo in ("aforo", "portada"):
            setattr(feria, campo, valor)
    if feria.fecha_fin < feria.fecha_inicio:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "La fecha de fin no puede ser anterior a la de inicio")
    if "aforo" in campos:
        exigir_aforo_del_plan(feria.organizador, feria.aforo)
        # Un aforo menor que los ya inscritos dejaría la feria «sobrevendida» sin que nadie lo note.
        if feria.aforo is not None and (n := total_inscritos(db, feria.id)) > feria.aforo:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Ya hay {n} inscritos: el aforo no puede ser menor que {n}.",
            )
    if estaba_finalizada and feria.fecha_fin >= date.today():
        # Volver a abrir una feria terminada ocupa un cupo de ferias del plan.
        org = feria.organizador if sesion.role == "superadmin" else organizador_de(db, sesion)
        exigir_cupo_ferias(db, org, excepto=feria.id)
    detalle = describir_cambios(antes, {c: getattr(feria, c) for c in campos})
    de_quien = f" de {feria.organizador.nombre}" if sesion.role == "superadmin" else ""
    registrar_actividad(
        db, sesion, "feria.editar", f"Editó «{feria.nombre}»{de_quien} ({detalle})", entidad="feria", entidad_id=feria.id, request=request,
    )
    db.commit()
    return _con_totales(db, [feria])[0]


@router.post("/ferias/{feria_id}/duplicar", response_model=FeriaOut, status_code=status.HTTP_201_CREATED)
def duplicar(feria_id: str, data: FeriaDuplicar, db: DB, sesion: SesionOrganizador, request: Request):
    """Nueva edición de una feria: copia descripción, lugar, aforo y portada con el nombre y las fechas nuevas.

    Las empresas no se copian: cada una entra con su correo, que es único en todo el sistema.
    """
    origen = feria_de(db, feria_id, sesion)
    org = organizador_de(db, sesion)
    if data.fecha_fin >= date.today():
        exigir_cupo_ferias(db, org)
    else:
        exigir_operativo(org)
    nueva = Feria(
        id=uid("feria-"),
        organizador_id=org.id,
        nombre=data.nombre.strip(),
        descripcion=origen.descripcion,
        lugar=origen.lugar,
        rubro=origen.rubro,
        portada=origen.portada,
        portada_alt=origen.portada_alt,
        # Si el plan bajó desde la edición anterior, el aforo copiado no puede pasarse del límite actual.
        aforo=min(origen.aforo, limite_visitantes(org) or origen.aforo) if origen.aforo else None,
        fecha_inicio=data.fecha_inicio,
        fecha_fin=data.fecha_fin,
        inscripciones_abiertas=True,
    )
    db.add(nueva)
    registrar_actividad(
        db, sesion, "feria.crear", f"Creó «{nueva.nombre}» como nueva edición de «{origen.nombre}»",
        entidad="feria", entidad_id=nueva.id, request=request,
    )
    db.commit()
    return _con_totales(db, [nueva])[0]


@router.delete("/ferias/{feria_id}", response_model=FeriaEliminada)
def eliminar(
    feria_id: str,
    db: DB,
    sesion: SesionGestor,
    request: Request,
    borrar_visitantes: Annotated[bool, Query(alias="borrarVisitantes")] = False,
):
    """Borra en cascada sus empresas (con sus leads y vistas) e inscripciones. Con `borrarVisitantes` también borra
    las cuentas de visitantes que solo estaban inscritas en esta feria (si no, quedarían sin ninguna feria); las que
    tienen otras ferias se conservan."""
    feria = feria_de(db, feria_id, sesion)
    inscritos = set(db.scalars(select(Inscripcion.visitante_id).where(Inscripcion.feria_id == feria.id)))
    n_empresas = db.scalar(select(func.count()).select_from(Empresa).where(Empresa.feria_id == feria.id)) or 0
    n_leads = db.scalar(select(func.count()).select_from(Lead).join(Empresa).where(Empresa.feria_id == feria.id)) or 0
    de = f" de {feria.organizador.nombre}" if sesion.role == "superadmin" else ""
    registrar_actividad(
        db, sesion, "feria.eliminar",
        f"Eliminó «{feria.nombre}»{de} con {n_empresas} empresas, {n_leads} leads y {len(inscritos)} inscripciones"
        + (" (y las cuentas de visitantes sin otras ferias)" if borrar_visitantes else ""),
        entidad="feria", entidad_id=feria.id, request=request,
    )
    db.delete(feria)
    db.flush()
    borrados = 0
    if borrar_visitantes and inscritos:
        con_otras = set(db.scalars(select(Inscripcion.visitante_id).where(Inscripcion.visitante_id.in_(inscritos))))
        for visitante_id in inscritos - con_otras:
            if (v := db.get(Visitante, visitante_id)) is not None:
                db.delete(v)
                borrados += 1
    db.commit()
    return FeriaEliminada(visitantes_borrados=borrados)


@router.post("/ferias/{feria_id}/recordatorio", response_model=RecordatorioOut)
def enviar_recordatorio_ahora(feria_id: str, db: DB, sesion: SesionOrganizador):
    """Envía ya el recordatorio a los inscritos con correo (aunque se haya enviado antes) y devuelve cuántos."""
    from ..recordatorios import enviar_recordatorio

    feria = feria_de(db, feria_id, sesion)
    if feria.estado == "finalizada":
        raise HTTPException(status.HTTP_409_CONFLICT, f"«{feria.nombre}» ya terminó.")
    return RecordatorioOut(enviados=enviar_recordatorio(db, feria))


@router.post("/ferias/{feria_id}/asistencia", response_model=AsistenciaOut)
def registrar_asistencia(feria_id: str, data: AsistenciaRegistrar, db: DB, sesion: SesionOrganizador):
    """Control de acceso: el organizador escanea la tarjeta del visitante en la puerta de la feria.

    Si ya había entrado no cambia la hora y responde `yaRegistrada: true`.
    """
    from .visitantes import buscar_por_codigo_o_email

    feria = feria_de(db, feria_id, sesion)
    visitante = buscar_por_codigo_o_email(db, data.codigo)
    ins = (
        db.scalar(select(Inscripcion).where(Inscripcion.feria_id == feria.id, Inscripcion.visitante_id == visitante.id))
        if visitante
        else None
    )
    if not ins:
        # Mismo mensaje si el código no existe o es de otra feria: no se revela quién es ni si existe.
        raise HTTPException(status.HTTP_404_NOT_FOUND, NO_INSCRITO)
    ya = ins.asistio_en is not None
    if not ya:
        ins.asistio_en = ahora()
        db.commit()
    return AsistenciaOut(visitante=visitante, asistio_en=ins.asistio_en, ya_registrada=ya)


def _hora_real(en, t_max):
    """La hora del teléfono, en UTC sin zona y nunca en el futuro (un reloj adelantado no adelanta la entrada)."""
    if en.tzinfo is not None:
        en = en.astimezone(timezone.utc).replace(tzinfo=None)
    return min(en, t_max)


@router.get("/ferias/{feria_id}/acceso/lista", response_model=list[InscritoAcceso])
def lista_acceso(feria_id: str, db: DB, sesion: SesionOrganizador):
    """Para la puerta sin internet: código, nombre y empresa de cada inscrito, y si ya entró."""
    feria = feria_de(db, feria_id, sesion)
    filas = db.execute(
        select(Visitante.codigo, Visitante.nombre, Visitante.empresa, Inscripcion.asistio_en)
        .join(Inscripcion, Inscripcion.visitante_id == Visitante.id)
        .where(Inscripcion.feria_id == feria.id)
    ).all()
    return [InscritoAcceso(codigo=c, nombre=n, empresa=e, asistio_en=a) for c, n, e, a in filas]


@router.post("/ferias/{feria_id}/asistencia/lote", response_model=LoteEntradasOut)
def registrar_lote(feria_id: str, data: LoteEntradas, db: DB, sesion: SesionOrganizador):
    """Entradas registradas sin conexión, cuando vuelve internet. Se guarda la hora real del escaneo; si la persona
    ya tenía entrada, queda la más temprana."""
    from .visitantes import buscar_por_codigo_o_email

    feria = feria_de(db, feria_id, sesion)
    t = ahora()
    registradas, ya, faltan = 0, 0, []
    for e in data.entradas:
        v = buscar_por_codigo_o_email(db, e.codigo)
        ins = db.scalar(select(Inscripcion).where(Inscripcion.feria_id == feria.id, Inscripcion.visitante_id == v.id)) if v else None
        if not ins:
            faltan.append(e.codigo)
            continue
        hora = _hora_real(e.en, t)
        if ins.asistio_en is None:
            ins.asistio_en = hora
            registradas += 1
        else:
            ins.asistio_en = min(ins.asistio_en, hora)
            ya += 1
    db.commit()
    return LoteEntradasOut(registradas=registradas, ya_registradas=ya, no_encontradas=faltan)


@router.get("/ferias/{feria_id}/estadisticas", response_model=EstadisticasOut)
def estadisticas(feria_id: str, db: DB, sesion: SesionGestor):
    """Cifras de la feria para el resumen del organizador. Días y horas en hora local (ZONA_HORARIA_UTC)."""
    from ..estadisticas import calcular

    return calcular(db, feria_de(db, feria_id, sesion))


# ---------- Inscripciones ----------


# ---------- Canales de registro (un QR por cartel o medio de difusión) ----------

MAX_CANALES = 30


def _codigo_canal(db: Session, feria_id: str, nombre: str) -> str:
    """«Entrada principal» → «entrada-principal» (único en la feria; si ya existe, «-2», «-3»…)."""
    base = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:30] or "canal"
    usados = set(db.scalars(select(CanalRegistro.codigo).where(CanalRegistro.feria_id == feria_id)).all())
    codigo, n = base, 2
    while codigo in usados:
        codigo, n = f"{base}-{n}", n + 1
    return codigo


def _inscritos_por_canal(db: Session, feria_id: str) -> dict[str | None, int]:
    return dict(
        db.execute(
            select(Inscripcion.canal_id, func.count()).where(Inscripcion.feria_id == feria_id).group_by(Inscripcion.canal_id)
        ).all()
    )


@router.get("/ferias/{feria_id}/canales", response_model=list[CanalOut])
def listar_canales(feria_id: str, db: DB, sesion: SesionGestor):
    """Carteles activos de la feria con cuántos inscritos trajo cada uno."""
    feria = feria_de(db, feria_id, sesion)
    canales = db.scalars(
        select(CanalRegistro).where(CanalRegistro.feria_id == feria.id, CanalRegistro.activo.is_(True)).order_by(CanalRegistro.creado_en)
    ).all()
    totales = _inscritos_por_canal(db, feria.id)
    return [CanalOut.model_validate(c).model_copy(update={"inscritos": totales.get(c.id, 0)}) for c in canales]


@router.post("/ferias/{feria_id}/canales", response_model=CanalOut, status_code=status.HTTP_201_CREATED)
def crear_canal(feria_id: str, data: CanalCrear, db: DB, sesion: SesionOrganizador):
    feria = feria_de(db, feria_id, sesion)
    nombre = " ".join(data.nombre.split())
    if not nombre:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Escribe el nombre del cartel.")
    activos = db.scalars(
        select(CanalRegistro.nombre).where(CanalRegistro.feria_id == feria.id, CanalRegistro.activo.is_(True))
    ).all()
    if len(activos) >= MAX_CANALES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Cada feria puede tener hasta {MAX_CANALES} carteles.")
    if any(n.casefold() == nombre.casefold() for n in activos):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Ya hay un cartel llamado «{nombre}» en esta feria.")
    canal = CanalRegistro(id=uid("canal-"), feria_id=feria.id, nombre=nombre, codigo=_codigo_canal(db, feria.id, nombre))
    db.add(canal)
    db.commit()
    return CanalOut.model_validate(canal)


@router.delete("/ferias/{feria_id}/canales/{canal_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_canal(feria_id: str, canal_id: str, db: DB, sesion: SesionOrganizador):
    """Si ya trajo inscritos se retira (su QR deja de contar, pero sus números quedan en las estadísticas)."""
    feria = feria_de(db, feria_id, sesion)
    canal = db.get(CanalRegistro, canal_id)
    if canal is None or canal.feria_id != feria.id or not canal.activo:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cartel no encontrado")
    if _inscritos_por_canal(db, feria.id).get(canal.id):
        canal.activo = False
    else:
        db.delete(canal)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/inscripciones", response_model=list[InscripcionOut])
def listar_inscripciones(
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "visitante"))],
    visitante_id: Annotated[str | None, Query(alias="visitanteId")] = None,
    feria_id: Annotated[str | None, Query(alias="feriaId")] = None,
):
    """El visitante ve las suyas; el organizador puede filtrar por visitante o feria."""
    if sesion.role == "visitante":
        visitante_id = sesion.ref_id
    q = select(Inscripcion).options(selectinload(Inscripcion.feria)).order_by(Inscripcion.creado_en.desc())
    if sesion.role == "organizador":
        if feria_id:
            feria_de(db, feria_id, sesion)
        # El organizador solo ve las inscripciones a sus ferias.
        q = q.where(Inscripcion.feria_id.in_(ids_ferias_de(sesion.ref_id)))
    if visitante_id:
        q = q.where(Inscripcion.visitante_id == visitante_id)
    if feria_id:
        q = q.where(Inscripcion.feria_id == feria_id)
    if sesion.role == "organizador" and feria_id:
        # El organizador ya tiene la feria: repetirla (con su portada) en cada inscripción pesa megas.
        solo = select(Inscripcion).options(noload(Inscripcion.feria)).where(Inscripcion.feria_id == feria_id).order_by(Inscripcion.creado_en.desc())
        if visitante_id:
            solo = solo.where(Inscripcion.visitante_id == visitante_id)
        return db.scalars(solo).all()
    inscripciones = db.scalars(q).all()
    totales = {f.id: f for f in _con_totales(db, list({i.feria.id: i.feria for i in inscripciones}.values()))}
    return [InscripcionOut.model_validate(i).model_copy(update={"feria": totales.get(i.feria_id)}) for i in inscripciones]


@router.post("/inscripciones", response_model=InscripcionOut, status_code=status.HTTP_201_CREATED)
def crear_inscripcion(
    data: InscripcionCrear,
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "visitante"))],
    tareas: BackgroundTasks,
):
    """El visitante se inscribe a otra feria con su misma cuenta (el organizador puede inscribir a cualquiera)."""
    from .visitantes import obtener_visitante

    visitante_id = data.visitante_id if sesion.role == "organizador" else sesion.ref_id
    if not visitante_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Falta visitanteId")
    solo_propio(sesion, "visitante", visitante_id)
    visitante = obtener_visitante(db, visitante_id)
    feria = feria_de(db, data.feria_id, sesion)
    ya_inscrito = esta_inscrito(db, feria.id, visitante_id)
    ins = inscribir(db, feria, visitante_id, forzar=sesion.role == "organizador", canal_id=canal_de(db, feria.id, data.canal))
    db.commit()
    if not ya_inscrito:
        avisar_inscripcion(tareas, feria, visitante)
    return InscripcionOut.model_validate(ins).model_copy(update={"feria": _con_totales(db, [feria])[0]})


@router.delete(
    "/inscripciones/{feria_id}/{visitante_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def quitar_inscripcion(
    feria_id: str,
    visitante_id: str,
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "visitante"))],
):
    """Quita al visitante de la feria junto con sus leads y vistas en ella. Su cuenta se conserva.

    El organizador quita a cualquiera; el visitante solo cancela su propia inscripción.
    """
    solo_propio(sesion, "visitante", visitante_id)
    feria_de(db, feria_id, sesion)
    if not esta_inscrito(db, feria_id, visitante_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hay una inscripción en esa feria.")
    empresas = select(Empresa.id).where(Empresa.feria_id == feria_id)
    db.execute(delete(Lead).where(Lead.visitante_id == visitante_id, Lead.empresa_id.in_(empresas)))
    db.execute(delete(VistaFicha).where(VistaFicha.visitante_id == visitante_id, VistaFicha.empresa_id.in_(empresas)))
    db.execute(delete(Inscripcion).where(Inscripcion.feria_id == feria_id, Inscripcion.visitante_id == visitante_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
