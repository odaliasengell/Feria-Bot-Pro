"""Estadísticas de una feria para el resumen del organizador (GET /ferias/:id/estadisticas).

Las fechas se guardan en UTC; los días y las horas se agrupan en hora local (settings.zona_horaria_utc).
"""

from collections import Counter
from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .utils import ahora
from .models import CanalRegistro, Empresa, Feria, Inscripcion, Lead, Visitante, VistaFicha
from .models import CALIFICACIONES
from .schemas import CanalTotal, CiudadTotal, EmpresaRanking, EscaneosHora, EstadisticasOut, InscritosDia, UltimoVisitanteOut

SIN_CIUDAD = "Sin ciudad"
DIRECTO = "Enlace general"


def _local(t: datetime) -> datetime:
    return t + timedelta(hours=settings.zona_horaria_utc)


def _inscritos_por_dia(fechas: list[datetime]) -> list[InscritosDia]:
    """Un punto por día, del primero al último con inscripciones; los días sin inscripciones van en 0."""
    if not fechas:
        return []
    por_dia = Counter(_local(t).date() for t in fechas)
    dia, fin = min(por_dia), max(por_dia)
    serie: list[InscritosDia] = []
    while dia <= fin:
        serie.append(InscritosDia(fecha=dia, total=por_dia.get(dia, 0)))
        dia += timedelta(days=1)
    return serie


def _escaneos_por_hora(fechas: list[datetime]) -> list[EscaneosHora]:
    """Leads por hora del día (sumando todos los días), de la primera a la última hora con escaneos."""
    if not fechas:
        return []
    por_hora = Counter(_local(t).hour for t in fechas)
    return [EscaneosHora(hora=h, total=por_hora.get(h, 0)) for h in range(min(por_hora), max(por_hora) + 1)]


def _ciudades(nombres: list[str]) -> list[CiudadTotal]:
    """Agrupa sin distinguir mayúsculas ni espacios; muestra la forma más usada de cada ciudad."""
    totales: Counter[str] = Counter()
    formas: dict[str, Counter[str]] = {}
    for nombre in nombres:
        limpio = " ".join(nombre.split()) or SIN_CIUDAD
        clave = limpio.casefold()
        totales[clave] += 1
        formas.setdefault(clave, Counter())[limpio] += 1
    filas = [CiudadTotal(ciudad=formas[c].most_common(1)[0][0], total=n) for c, n in totales.items()]
    return sorted(filas, key=lambda f: (f.ciudad == SIN_CIUDAD, -f.total, f.ciudad.casefold()))


def _por_canal(db: Session, feria: Feria, canal_ids: list[str | None]) -> list[CanalTotal]:
    """Inscritos por cartel. Vacío si la feria no usa carteles (no aporta nada mostrar solo el enlace general)."""
    canales = db.scalars(select(CanalRegistro).where(CanalRegistro.feria_id == feria.id)).all()
    if not canales:
        return []
    cuenta = Counter(canal_ids)
    filas = [
        CanalTotal(canal_id=c.id, nombre=c.nombre if c.activo else f"{c.nombre} (retirado)", total=cuenta.get(c.id, 0))
        for c in canales
        if c.activo or cuenta.get(c.id)
    ]
    conocidos = {c.id for c in canales}
    filas.append(CanalTotal(canal_id=None, nombre=DIRECTO, total=sum(n for k, n in cuenta.items() if k not in conocidos)))
    return sorted(filas, key=lambda f: (-f.total, f.canal_id is None, f.nombre.casefold()))


def calcular(db: Session, feria: Feria) -> EstadisticasOut:
    inscripciones = db.execute(
        select(Inscripcion.creado_en, Inscripcion.asistio_en, Inscripcion.canal_id, Visitante.ciudad)
        .join(Visitante, Visitante.id == Inscripcion.visitante_id)
        .where(Inscripcion.feria_id == feria.id)
    ).all()

    empresas = db.execute(
        select(Empresa.id, Empresa.nombre, Empresa.logo, Empresa.descripcion, Empresa.servicios, Empresa.password_hash).where(Empresa.feria_id == feria.id)
    ).all()
    ids = [e.id for e in empresas]
    leads = dict(
        db.execute(select(Lead.empresa_id, func.count()).where(Lead.empresa_id.in_(ids)).group_by(Lead.empresa_id)).all()
    ) if ids else {}
    vistas = dict(
        db.execute(
            select(VistaFicha.empresa_id, func.count()).where(VistaFicha.empresa_id.in_(ids)).group_by(VistaFicha.empresa_id)
        ).all()
    ) if ids else {}
    escaneos = db.scalars(select(Lead.creado_en).where(Lead.empresa_id.in_(ids))).all() if ids else []
    calificaciones = dict(
        db.execute(select(Lead.calificacion, func.count()).where(Lead.empresa_id.in_(ids)).group_by(Lead.calificacion)).all()
    ) if ids else {}
    # Los 5 últimos inscritos a ESTA feria, con la fecha de su inscripción (no la de creación de la cuenta, que puede
    # ser de otra feria y hacía que la lista pareciera desordenada).
    ultimos = db.execute(
        select(Visitante, Inscripcion.creado_en)
        .join(Inscripcion, Inscripcion.visitante_id == Visitante.id)
        .where(Inscripcion.feria_id == feria.id)
        .order_by(Inscripcion.creado_en.desc())
        .limit(5)
    ).all()

    ranking = sorted(
        (EmpresaRanking(empresa_id=e.id, nombre=e.nombre, logo=e.logo, leads=leads.get(e.id, 0), vistas=vistas.get(e.id, 0)) for e in empresas),
        key=lambda r: (-r.leads, -r.vistas, r.nombre.casefold()),
    )

    return EstadisticasOut(
        total_inscritos=len(inscripciones),
        registros_por_canal=_por_canal(db, feria, [i.canal_id for i in inscripciones]),
        asistentes=sum(1 for i in inscripciones if i.asistio_en is not None),
        inscritos_por_dia=_inscritos_por_dia([i.creado_en for i in inscripciones]),
        escaneos_por_hora=_escaneos_por_hora(list(escaneos)),
        ranking_empresas=ranking,
        ciudades=_ciudades([i.ciudad or "" for i in inscripciones]),
        total_empresas=len(empresas),
        total_leads=len(escaneos),
        total_vistas=sum(vistas.values()),
        leads_por_calificacion={c: calificaciones.get(c, 0) for c in CALIFICACIONES},
        # Ficha completa = logo, descripción y servicios (lo que ve el visitante al escanear el stand).
        fichas_completas=sum(1 for e in empresas if e.logo and len((e.descripcion or "").strip()) > 20 and e.servicios),
        empresas_con_acceso=sum(1 for e in empresas if e.password_hash),
        canales=db.scalar(select(func.count()).select_from(CanalRegistro).where(CanalRegistro.feria_id == feria.id, CanalRegistro.activo.is_(True))) or 0,
        asistentes_hoy=sum(1 for i in inscripciones if i.asistio_en is not None and _local(i.asistio_en).date() == _local(ahora()).date()),
        leads_ultima_hora=sum(1 for t in escaneos if t >= ahora() - timedelta(hours=1)),
        ultimos_visitantes=[
            UltimoVisitanteOut.model_validate(v).model_copy(update={"inscrito_en": cuando}) for v, cuando in ultimos
        ],
    )
