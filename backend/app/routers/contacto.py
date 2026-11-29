"""Contacto comercial: datos públicos (WhatsApp, correo, redes) que edita el Super Administrador y mensajes del
formulario de la web. Los mensajes se guardan siempre (no se pierden si el correo falla) y, si hay correo comercial
configurado, también se le envían."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select

from ..correo import enviar_mensaje_contacto, enviar_sin_fallar
from ..database import DB
from ..limites import limitar_clave, registrar_intento
from ..models import Ajuste, MensajeContacto
from ..paginacion import PaginaParam, PorPaginaParam, recortar, total
from ..registros import ip_de, registrar_aceptacion, registrar_actividad
from ..schemas import ASUNTOS_CONTACTO, ContactoCrear, DatosContacto, MensajeContactoOut, MensajeLeido, PaginaMensajes, Sesion
from ..security import requiere
from ..utils import ahora, uid

router = APIRouter(tags=["contacto"])
SesionSuper = Annotated[Sesion, Depends(requiere("superadmin"))]
CLAVE = "contacto"


def datos_contacto(db) -> DatosContacto:
    ajuste = db.get(Ajuste, CLAVE)
    return DatosContacto(**(ajuste.valor if ajuste else {}))


@router.get("/contacto/datos", response_model=DatosContacto)
def ver_datos(db: DB):
    """Público: WhatsApp, correo comercial, horario y redes (vacíos = no se muestran)."""
    return datos_contacto(db)


@router.post("/contacto", status_code=status.HTTP_201_CREATED)
def enviar(data: ContactoCrear, db: DB, request: Request, tareas: BackgroundTasks):
    """Formulario de contacto. Campo trampa, 10 mensajes por hora por IP y 3 por correo."""
    if data.empresa_web.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No se pudo enviar el mensaje.")
    if not data.acepta_politica:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Debes aceptar la política de privacidad y tratamiento de datos.")
    registrar_intento(request, "contacto", 10, 3600)
    limitar_clave(f"contacto:{data.email.lower()}", 3, 3600)
    m = MensajeContacto(
        id=uid("msg-"), nombre=data.nombre.strip(), email=data.email.lower(), telefono=data.telefono, empresa=data.empresa.strip(),
        asunto=data.asunto, mensaje=data.mensaje.strip(), ip=ip_de(request), creado_en=ahora(),
    )
    db.add(m)
    registrar_aceptacion(
        db, tipo="contacto", titular_id=m.id, nombre=m.nombre, email=m.email, origen="formulario_contacto", request=request,
    )
    db.commit()
    destino = datos_contacto(db).email
    if destino:
        tareas.add_task(
            enviar_sin_fallar, enviar_mensaje_contacto,
            destino, m.nombre, m.email, m.telefono, m.empresa, ASUNTOS_CONTACTO[m.asunto], m.mensaje,
        )
    return {"ok": True}


# ---------- Super Administrador ----------


@router.put("/admin/contacto/datos", response_model=DatosContacto)
def guardar_datos(data: DatosContacto, db: DB, sesion: SesionSuper, request: Request):
    valor = {k: (v or "").strip() for k, v in data.model_dump().items()}
    ajuste = db.get(Ajuste, CLAVE)
    if ajuste:
        ajuste.valor = valor
    else:
        db.add(Ajuste(clave=CLAVE, valor=valor))
    registrar_actividad(db, sesion, "contacto.editar", "Cambió los datos de contacto de la web", request=request)
    db.commit()
    return DatosContacto(**valor)


@router.get("/admin/contacto/mensajes", response_model=PaginaMensajes)
def mensajes(
    db: DB,
    _: SesionSuper,
    pagina: PaginaParam = 1,
    por_pagina: PorPaginaParam = 25,
    archivados: Annotated[bool, Query()] = False,
):
    """Bandeja (sin los archivados) o los archivados. `sinLeer` cuenta los de la bandeja."""
    base = select(MensajeContacto).where(
        MensajeContacto.archivado_en.is_not(None) if archivados else MensajeContacto.archivado_en.is_(None)
    )
    filas = db.scalars(recortar(base.order_by(MensajeContacto.creado_en.desc(), MensajeContacto.id), pagina, por_pagina)).all()
    sin_leer = db.scalar(
        select(func.count()).select_from(MensajeContacto).where(MensajeContacto.leido_en.is_(None), MensajeContacto.archivado_en.is_(None))
    ) or 0
    return PaginaMensajes(
        items=[MensajeContactoOut.model_validate(m) for m in filas], total=total(db, base), pagina=pagina, por_pagina=por_pagina, sin_leer=sin_leer,
    )


@router.patch("/admin/contacto/mensajes/{mensaje_id}", response_model=MensajeContactoOut)
def marcar(mensaje_id: str, data: MensajeLeido, db: DB, _: SesionSuper):
    """Leído / respondido / archivado. Responder o archivar lo da también por leído."""
    m = db.get(MensajeContacto, mensaje_id)
    if not m:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mensaje no encontrado")
    t = ahora()
    if data.leido is not None:
        m.leido_en = (m.leido_en or t) if data.leido else None
    if data.respondido is not None:
        m.respondido_en = (m.respondido_en or t) if data.respondido else None
    if data.archivado is not None:
        m.archivado_en = (m.archivado_en or t) if data.archivado else None
    if (data.respondido or data.archivado) and m.leido_en is None:
        m.leido_en = t
    db.commit()
    return m


@router.delete("/admin/contacto/mensajes/{mensaje_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_mensaje(mensaje_id: str, db: DB, sesion: SesionSuper, request: Request):
    m = db.get(MensajeContacto, mensaje_id)
    if not m:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mensaje no encontrado")
    registrar_actividad(db, sesion, "contacto.eliminar", f"Eliminó el mensaje de Contacto de {m.nombre}", entidad="mensaje", entidad_id=m.id, request=request)
    db.delete(m)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
