from datetime import date, timezone
from typing import Annotated

from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import Select, func, select
from sqlalchemy.orm import selectinload

from ..registros import registrar_actividad
from ..database import DB
from ..exportar import MIME_XLSX, generar_xlsx, nombre_archivo
from ..models import CALIFICACIONES, Empresa, Feria, Inscripcion, Lead, Visitante
from ..paginacion import BuscarParam, PaginaParam, PorPaginaParam, coincide, recortar, total
from ..schemas import (
    LoteLeads,
    ResultadoLeadSinConexion,
    Calificacion,
    EmpresaOpcion,
    EstadoLead,
    LeadDetalleOut,
    LeadEstado,
    LeadGuardar,
    LeadOut,
    LeadVisitanteOut,
    PaginaLeads,
    PaginaLeadsPorVisitante,
    Sesion,
    VisitanteConLeads,
    VisitanteOut,
)
from ..security import requiere, solo_propio
from ..utils import ahora, uid
from .empresas import empresa_de
from .ferias import exigir_inscripcion, ids_ferias_de
from .visitantes import obtener_visitante

router = APIRouter(prefix="/leads", tags=["leads"])


def alcance(sesion: Sesion, empresa_id: str | None, visitante_id: str | None) -> tuple[str | None, str | None]:
    """Una empresa solo ve lo suyo y un visitante solo lo propio; el organizador ve todo."""
    if sesion.role == "empresa":
        empresa_id = sesion.ref_id
    elif sesion.role == "visitante":
        visitante_id = sesion.ref_id
    return empresa_id, visitante_id


def consulta_leads(
    sesion: Sesion, empresa_id: str | None, visitante_id: str | None, feria_id: str | None
) -> Select[tuple[Lead]]:
    """Leads con empresa y visitante, con el alcance de la sesión. La usan el listado y la exportación."""
    empresa_id, visitante_id = alcance(sesion, empresa_id, visitante_id)
    q = select(Lead).options(selectinload(Lead.empresa), selectinload(Lead.visitante)).order_by(Lead.actualizado_en.desc())
    if sesion.role == "organizador":
        # Solo los leads de las empresas de sus ferias.
        q = q.where(Lead.empresa_id.in_(select(Empresa.id).where(Empresa.feria_id.in_(ids_ferias_de(sesion.ref_id)))))
    if empresa_id:
        q = q.where(Lead.empresa_id == empresa_id)
    if visitante_id:
        q = q.where(Lead.visitante_id == visitante_id)
    if sesion.role == "empresa" and sesion.usuario_id:
        # Un vendedor ve (y exporta) solo los contactos que registró él; la cuenta principal ve todos los de la empresa.
        q = q.where(Lead.usuario_id == sesion.usuario_id)
    if feria_id:
        q = q.where(Lead.empresa_id.in_(select(Empresa.id).where(Empresa.feria_id == feria_id)))
    return q


@router.get("", response_model=None, responses={200: {"model": list[LeadDetalleOut]}})
def listar(
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere())],
    empresa_id: Annotated[str | None, Query(alias="empresaId")] = None,
    visitante_id: Annotated[str | None, Query(alias="visitanteId")] = None,
    feria_id: Annotated[str | None, Query(alias="feriaId")] = None,
):
    leads = db.scalars(consulta_leads(sesion, empresa_id, visitante_id, feria_id)).all()
    if sesion.role == "visitante":
        # Solo qué empresa lo registró y cuándo: nunca la nota, el estado ni la calificación.
        return [LeadVisitanteOut.model_validate(l) for l in leads]
    return [LeadDetalleOut.model_validate(l) for l in leads]


@router.get("/pagina", response_model=PaginaLeads)
def listar_pagina(
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "empresa"))],
    feria_id: Annotated[str | None, Query(alias="feriaId")] = None,
    empresa_id: Annotated[str | None, Query(alias="empresaId")] = None,
    q: BuscarParam = "",
    calificacion: Calificacion | None = None,
    estado: EstadoLead | None = None,
    pagina: PaginaParam = 1,
    por_pagina: PorPaginaParam = 25,
):
    """Leads de a una página, con búsqueda y filtros en la base. Mismo alcance por rol que GET /leads.

    `empresaId` del organizador filtra la tabla, pero las cifras (`totalSinFiltros`, `porCalificacion`) y la lista
    `empresas` son de toda la feria.
    """
    alcance_base = consulta_leads(sesion, None if sesion.role == "organizador" else empresa_id, None, feria_id)
    ids = alcance_base.with_only_columns(Lead.id).order_by(None)
    por_cal = dict(db.execute(select(Lead.calificacion, func.count()).where(Lead.id.in_(ids)).group_by(Lead.calificacion)).all())
    empresas = db.execute(
        select(Empresa.id, Empresa.nombre)
        .where(Empresa.id.in_(select(Lead.empresa_id).where(Lead.id.in_(ids))))
        .order_by(Empresa.nombre)
    ).all()

    filtrada = consulta_leads(sesion, empresa_id, None, feria_id)
    texto = coincide(q, Visitante.nombre, Visitante.email, Visitante.empresa, Visitante.ciudad, Empresa.nombre, Lead.nota, Lead.registrado_por)
    if texto is not None:
        filtrada = filtrada.join(Visitante, Visitante.id == Lead.visitante_id).join(Empresa, Empresa.id == Lead.empresa_id).where(texto)
    if calificacion:
        filtrada = filtrada.where(Lead.calificacion == calificacion)
    if estado:
        filtrada = filtrada.where(Lead.estado == estado)
    return PaginaLeads(
        # Lo más reciente arriba (antes se ordenaba por id, que es casi aleatorio).
        items=db.scalars(recortar(filtrada.order_by(Lead.actualizado_en.desc(), Lead.id), pagina, por_pagina)).all(),
        total=total(db, filtrada),
        pagina=pagina,
        por_pagina=por_pagina,
        total_sin_filtros=sum(por_cal.values()),
        por_calificacion=por_cal,
        empresas=[EmpresaOpcion(id=i, nombre=n) for i, n in empresas],
    )


@router.get("/por-visitante", response_model=PaginaLeadsPorVisitante)
def por_visitante(
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador"))],
    feria_id: Annotated[str, Query(alias="feriaId")],
    empresa_id: Annotated[str | None, Query(alias="empresaId")] = None,
    q: BuscarParam = "",
    calificacion: Calificacion | None = None,
    estado: EstadoLead | None = None,
    pagina: PaginaParam = 1,
    por_pagina: PorPaginaParam = 25,
):
    """Organizador: una fila por visitante con todas las empresas que lo registraron (antes el mismo visitante
    aparecía una vez por empresa). Los filtros eligen qué visitantes se muestran; de cada uno llegan todos sus leads
    de la feria. El más reciente arriba."""
    alcance = consulta_leads(sesion, None, None, feria_id)
    ids = alcance.with_only_columns(Lead.id).order_by(None)
    por_cal = dict(db.execute(select(Lead.calificacion, func.count()).where(Lead.id.in_(ids)).group_by(Lead.calificacion)).all())
    empresas = db.execute(
        select(Empresa.id, Empresa.nombre).where(Empresa.id.in_(select(Lead.empresa_id).where(Lead.id.in_(ids)))).order_by(Empresa.nombre)
    ).all()

    filtrada = consulta_leads(sesion, empresa_id, None, feria_id)
    texto = coincide(q, Visitante.nombre, Visitante.email, Visitante.empresa, Visitante.ciudad, Empresa.nombre, Lead.nota, Lead.registrado_por)
    if texto is not None:
        filtrada = filtrada.join(Visitante, Visitante.id == Lead.visitante_id).join(Empresa, Empresa.id == Lead.empresa_id).where(texto)
    if calificacion:
        filtrada = filtrada.where(Lead.calificacion == calificacion)
    if estado:
        filtrada = filtrada.where(Lead.estado == estado)
    ids_filtrados = filtrada.with_only_columns(Lead.id).order_by(None)
    grupos = (
        select(Lead.visitante_id, func.max(Lead.actualizado_en).label("ultimo"))
        .where(Lead.id.in_(ids_filtrados))
        .group_by(Lead.visitante_id)
    )
    cantidad = db.scalar(select(func.count()).select_from(grupos.subquery())) or 0
    pagina_vis = db.execute(recortar(grupos.order_by(func.max(Lead.actualizado_en).desc(), Lead.visitante_id), pagina, por_pagina)).all()
    vis_ids = [v for v, _ in pagina_vis]
    visitantes = {v.id: v for v in db.scalars(select(Visitante).where(Visitante.id.in_(vis_ids)))} if vis_ids else {}
    todos = (
        db.scalars(
            consulta_leads(sesion, None, None, feria_id).where(Lead.visitante_id.in_(vis_ids)).order_by(None).order_by(Lead.actualizado_en.desc())
        ).all()
        if vis_ids
        else []
    )
    por_vis: dict[str, list] = {}
    for l in todos:
        por_vis.setdefault(l.visitante_id, []).append(LeadDetalleOut.model_validate(l).model_copy(update={"visitante": None}))
    return PaginaLeadsPorVisitante(
        items=[
            VisitanteConLeads(visitante=VisitanteOut.model_validate(visitantes[v]), leads=por_vis.get(v, []), ultimo=ultimo)
            for v, ultimo in pagina_vis
            if v in visitantes
        ],
        total=cantidad,
        pagina=pagina,
        por_pagina=por_pagina,
        total_sin_filtros=sum(por_cal.values()),
        por_calificacion={c: por_cal.get(c, 0) for c in CALIFICACIONES},
        empresas=[EmpresaOpcion(id=i, nombre=n) for i, n in empresas],
    )


@router.get(
    "/exportar",
    response_class=Response,
    responses={200: {"content": {MIME_XLSX: {}}, "description": "Archivo .xlsx"}},
)
def exportar(
    db: DB,
    request: Request,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "empresa", "superadmin"))],
    feria_id: Annotated[str | None, Query(alias="feriaId")] = None,
    empresa_id: Annotated[str | None, Query(alias="empresaId")] = None,
):
    """Los mismos leads que GET /leads (mismo alcance por rol) en un archivo de Excel."""
    leads = db.scalars(consulta_leads(sesion, empresa_id, None, feria_id)).all()
    if sesion.role == "empresa":
        empresa = db.get(Empresa, sesion.ref_id)
        base = empresa.nombre if empresa else "empresa"
    elif empresa_id and (empresa := db.get(Empresa, empresa_id)):
        base = empresa.nombre
    elif feria_id and (feria := db.get(Feria, feria_id)):
        base = feria.nombre
    else:
        base = "todos"
    archivo = nombre_archivo(base)
    registrar_actividad(db, sesion, "datos.exportar", f"Exportó a Excel {len(leads)} leads ({base})", entidad="leads", request=request)
    db.commit()
    return Response(
        content=generar_xlsx(list(leads)),
        media_type=MIME_XLSX,
        headers={"Content-Disposition": f"attachment; filename=\"{archivo}\"; filename*=UTF-8''{quote(archivo)}"},
    )


@router.patch("/{lead_id}/estado", response_model=LeadDetalleOut)
def cambiar_estado(
    lead_id: str,
    data: LeadEstado,
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("empresa"))],
):
    """Seguimiento del contacto: nuevo, contactado, cotizado o cerrado. Lo lleva la empresa (el organizador solo lo
    ve): es su gestión comercial."""
    lead = db.get(Lead, lead_id)
    if not lead or (sesion.usuario_id and lead.usuario_id != sesion.usuario_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead no encontrado")
    solo_propio(sesion, "empresa", lead.empresa_id)
    if lead.estado != data.estado:
        lead.estado = data.estado
        lead.actualizado_en = ahora()
        db.commit()
    return lead


@router.get("/{empresa_id}/{visitante_id}", response_model=LeadOut)
def obtener(
    empresa_id: str,
    visitante_id: str,
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("organizador", "empresa"))],
):
    solo_propio(sesion, "empresa", empresa_id)
    empresa_de(db, empresa_id, sesion)
    lead = db.scalar(select(Lead).where(Lead.empresa_id == empresa_id, Lead.visitante_id == visitante_id))
    if not lead:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead no encontrado")
    return lead


@router.post("/sin-conexion", response_model=list[ResultadoLeadSinConexion])
def guardar_sin_conexion(data: LoteLeads, db: DB, sesion: Annotated[Sesion, Depends(requiere("empresa"))]):
    """Contactos que la empresa guardó en el teléfono sin internet (solo con el código de la tarjeta). Al volver la
    conexión se envían todos juntos; cada uno responde si quedó guardado o por qué no (p. ej. no está inscrito)."""
    from .visitantes import buscar_por_codigo_o_email

    empresa = empresa_de(db, sesion.ref_id or "", sesion)
    feria = empresa.feria
    t = ahora()
    resultados = []
    for item in data.leads:
        v = buscar_por_codigo_o_email(db, item.codigo)
        ins = db.scalar(select(Inscripcion).where(Inscripcion.feria_id == feria.id, Inscripcion.visitante_id == v.id)) if v else None
        if not v or not ins:
            resultados.append(ResultadoLeadSinConexion(codigo=item.codigo, ok=False, error="No está inscrito en esta feria."))
            continue
        en = item.en.astimezone(timezone.utc).replace(tzinfo=None) if item.en.tzinfo else item.en
        en = min(en, t)
        lead = db.scalar(select(Lead).where(Lead.empresa_id == empresa.id, Lead.visitante_id == v.id))
        if lead:
            # Si alguien lo editó después en el panel, manda lo más reciente.
            if lead.actualizado_en is None or lead.actualizado_en < en:
                lead.calificacion, lead.nota, lead.actualizado_en = item.calificacion, item.nota or lead.nota, en
        else:
            db.add(Lead(
                id=uid("lead-"), empresa_id=empresa.id, visitante_id=v.id, calificacion=item.calificacion, nota=item.nota,
                registrado_por=sesion.usuario_nombre or empresa.nombre, usuario_id=sesion.usuario_id, creado_en=en, actualizado_en=en,
            ))
            if ins.asistio_en is None and feria.fecha_inicio <= en.date() <= feria.fecha_fin:
                ins.asistio_en = en
        resultados.append(ResultadoLeadSinConexion(codigo=item.codigo, ok=True, nombre=v.nombre))
    db.commit()
    return resultados


@router.put("", response_model=LeadDetalleOut)
def guardar(
    data: LeadGuardar,
    db: DB,
    sesion: Annotated[Sesion, Depends(requiere("empresa"))],
):
    """La empresa guarda (o actualiza) la calificación y la nota de un visitante escaneado, en cualquier estado del
    seguimiento y también después de la feria."""
    solo_propio(sesion, "empresa", data.empresa_id)
    empresa = empresa_de(db, data.empresa_id, sesion)
    obtener_visitante(db, data.visitante_id)
    exigir_inscripcion(db, empresa.feria, data.visitante_id)

    t = ahora()
    lead = db.scalar(select(Lead).where(Lead.empresa_id == data.empresa_id, Lead.visitante_id == data.visitante_id))
    if lead:
        lead.calificacion = data.calificacion
        lead.nota = data.nota
        lead.actualizado_en = t
    else:
        # Quien lo escanea primero: el vendedor, o la empresa si fue su cuenta principal.
        registrado_por = sesion.usuario_nombre or empresa.nombre
        lead = Lead(
            id=uid("lead-"), **data.model_dump(), registrado_por=registrado_por, usuario_id=sesion.usuario_id, creado_en=t, actualizado_en=t
        )
        db.add(lead)
        # Escanearlo en un stand durante la feria prueba que vino: si en la puerta no se registró su entrada, queda
        # registrada ahora (si no, los reportes dirían que «no asistió» alguien con contactos en los stands).
        feria = empresa.feria
        if feria.fecha_inicio <= date.today() <= feria.fecha_fin:
            ins = db.scalar(
                select(Inscripcion).where(Inscripcion.feria_id == feria.id, Inscripcion.visitante_id == data.visitante_id)
            )
            if ins is not None and ins.asistio_en is None:
                ins.asistio_en = t
    db.commit()
    return lead
