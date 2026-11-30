"""Registros de cumplimiento (LOPDP).

- `registrar_actividad`: qué hizo el equipo de FeriaBot Pro (Super Administrador) y cuándo: cambios en ferias,
  organizadores, planes, solicitudes, borrado de visitantes y consultas de datos personales.
- `registrar_aceptacion`: cada vez que alguien acepta la política de privacidad y el tratamiento de datos (quién,
  versión, desde dónde y la IP).

Las funciones agregan la fila a la sesión; la guarda el `commit` de quien las llama.
"""

from fastapi import Request
from sqlalchemy.orm import Session

from .config import settings
from .models import AceptacionPolitica, Auditoria
from .schemas import Sesion
from .utils import ahora, uid


def ip_de(request: Request | None) -> str:
    if request is None or request.client is None:
        return ""
    return request.client.host[:45]


def registrar_actividad(
    db: Session,
    sesion: Sesion,
    accion: str,
    descripcion: str,
    *,
    entidad: str = "",
    entidad_id: str = "",
    request: Request | None = None,
) -> None:
    db.add(
        Auditoria(
            id=uid("aud-"),
            actor_rol=sesion.role,
            actor_id=sesion.ref_id or "",
            actor_nombre=(sesion.usuario_nombre or sesion.nombre or "")[:150],
            accion=accion,
            descripcion=descripcion[:500],
            entidad=entidad,
            entidad_id=entidad_id,
            ip=ip_de(request),
            creado_en=ahora(),
        )
    )


def registrar_acceso(
    db: Session,
    *,
    rol: str,
    actor_id: str,
    actor_nombre: str,
    accion: str,
    descripcion: str,
    request: Request | None = None,
) -> None:
    """Ingresos, intentos fallidos, bloqueos, cierres de sesión y cambios de contraseña o correo (auth.*)."""
    db.add(
        Auditoria(
            id=uid("aud-"),
            actor_rol=rol[:20],
            actor_id=(actor_id or "")[:40],
            actor_nombre=(actor_nombre or "")[:150],
            accion=accion,
            descripcion=descripcion[:500],
            entidad="cuenta",
            entidad_id=(actor_id or "")[:40],
            ip=ip_de(request),
            creado_en=ahora(),
        )
    )


def registrar_aceptacion(
    db: Session,
    *,
    tipo: str,
    titular_id: str,
    nombre: str,
    email: str | None,
    origen: str,
    request: Request | None = None,
    registrado_por: str = "",
) -> None:
    """`tipo`: visitante | solicitud_plan. `origen`: registro_publico | registro_organizador | contratacion…
    `registrado_por`: si lo marcó el personal de la feria en nombre del visitante."""
    db.add(
        AceptacionPolitica(
            id=uid("acp-"),
            tipo=tipo,
            titular_id=titular_id,
            nombre=nombre[:150],
            email=(email or "")[:150],
            version=settings.politica_version,
            origen=origen,
            registrado_por=registrado_por[:150],
            ip=ip_de(request),
            user_agent=(request.headers.get("user-agent", "") if request else "")[:255],
            creado_en=ahora(),
        )
    )


# Nombres legibles de los campos que se editan (para describir el cambio en el registro).
CAMPOS = {
    "nombre": "nombre", "descripcion": "descripción", "lugar": "lugar", "rubro": "rubro", "fecha_inicio": "inicio",
    "fecha_fin": "fin", "aforo": "aforo", "portada": "portada", "portada_alt": "texto de la portada",
    "inscripciones_abiertas": "inscripciones", "stand": "stand", "ruc": "RUC", "email": "correo de acceso",
    "email_contacto": "correo de contacto", "contacto_nombre": "contacto", "telefono": "teléfono", "sitio_web": "sitio web",
    "servicios": "servicios", "fotos": "fotos", "logo": "logo", "direccion": "dirección", "ciudad": "ciudad",
}
# Campos cortos: se registra el valor anterior y el nuevo. Del resto (textos largos, imágenes) solo que cambió.
_CON_VALOR = {"nombre", "lugar", "rubro", "fecha_inicio", "fecha_fin", "aforo", "inscripciones_abiertas", "stand", "ruc", "email", "ciudad"}


def describir_cambios(antes: dict, despues: dict) -> str:
    """«stand: A-01 → B-02, descripción» con los campos que de verdad cambiaron."""
    partes = []
    for campo, nuevo in despues.items():
        viejo = antes.get(campo)
        if viejo == nuevo:
            continue
        nombre = CAMPOS.get(campo, campo)
        if campo in _CON_VALOR:
            fmt = lambda v: "sin valor" if v in (None, "") else ("abiertas" if v is True else "cerradas" if v is False else str(v))
            partes.append(f"{nombre}: {fmt(viejo)} → {fmt(nuevo)}")
        else:
            partes.append(nombre)
    return ", ".join(partes) or "sin cambios"
