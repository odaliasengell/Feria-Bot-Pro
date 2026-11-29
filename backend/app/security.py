import hashlib
from datetime import datetime, timedelta, timezone
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .database import DB
from .models import SesionAbierta
from .schemas import Role, Sesion
from .utils import ahora

ALGORITMO = "HS256"
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verificar_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


SESION_VENCIDA = "Sesión inválida o vencida. Vuelve a ingresar."


def minutos_de_sesion(role: str) -> int:
    """El personal: minutos de inactividad (más 5 de margen para que el aviso del navegador llegue primero). El
    visitante: duración fija."""
    if role == "visitante":
        return settings.jwt_expire_minutes
    base = settings.inactividad_minutos_superadmin if role == "superadmin" else settings.inactividad_minutos
    return base + 5


def crear_token(sesion: Sesion) -> str:
    payload = {
        "sub": sesion.ref_id,
        "role": sesion.role,
        "nombre": sesion.nombre,
        "uid": sesion.usuario_id,
        "unombre": sesion.usuario_nombre,
        "sid": sesion.sid,
        "ver": sesion.verificado,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=minutos_de_sesion(sesion.role)),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITMO)


INVITACION_DIAS = 7
INVITACION_INVALIDA = "Este enlace ya se usó o venció. Pide a la organización de la feria que te envíe uno nuevo."


def _huella(password_hash: str | None) -> str:
    """Resumen de la contraseña actual: cuando la empresa crea la suya, los enlaces anteriores dejan de servir."""
    return hashlib.sha256((password_hash or "-").encode()).hexdigest()[:16]


def token_invitacion(cuenta_id: str, password_hash: str | None, cuenta: str = "empresa") -> str:
    """Enlace de invitación (empresa u organizador): firmado, vence en 7 días y sirve una sola vez. No es un token de
    sesión (no lleva `sid`), así que no sirve para entrar al panel."""
    exp = datetime.now(timezone.utc) + timedelta(days=INVITACION_DIAS)
    payload = {"sub": cuenta_id, "tipo": "invitacion", "cuenta": cuenta, "pw": _huella(password_hash), "exp": exp}
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITMO)


def leer_invitacion(token: str, password_hash_actual: str | None) -> str:
    """Id de la empresa si el enlace es válido, no venció y no se usó (la contraseña no cambió desde que se envió)."""
    try:
        p = jwt.decode(token, settings.jwt_secret, algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
        if p.get("tipo") != "invitacion" or p.get("pw") != _huella(password_hash_actual):
            raise ValueError
        return p["sub"]
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVITACION_INVALIDA)


def cuenta_de_invitacion(token: str) -> tuple[str, str]:
    """(«empresa» u «organizador», id) del enlace, sin comprobar aún si ya se usó (para eso hace falta su contraseña
    actual)."""
    try:
        p = jwt.decode(token, settings.jwt_secret, algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
        cuenta = p.get("cuenta", "empresa")
        if p.get("tipo") != "invitacion" or cuenta not in ("empresa", "organizador", "superadmin"):
            raise ValueError
        return cuenta, p["sub"]
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVITACION_INVALIDA)


def empresa_de_invitacion(token: str) -> str:
    """Id de la cuenta del enlace (empresa u organizador)."""
    return cuenta_de_invitacion(token)[1]


def leer_token(token: str) -> Sesion:
    """Firma, vencimiento y contenido del token (sin mirar la base). 401 si algo no cuadra."""
    try:
        p = jwt.decode(token, settings.jwt_secret, algorithms=[ALGORITMO], options={"require": ["exp", "sid"]})
        return Sesion(
            role=p["role"],
            ref_id=p.get("sub"),
            nombre=p.get("nombre", ""),
            usuario_id=p.get("uid"),
            usuario_nombre=p.get("unombre"),
            sid=p["sid"],
            verificado=bool(p.get("ver", True)),
        )
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, SESION_VENCIDA)


def sesion_opcional(
    cred: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    db: DB,
) -> Sesion | None:
    if cred is None:
        return None
    sesion = leer_token(cred.credentials)
    # Aunque la firma sea válida, la sesión tiene que seguir abierta (no cerrada al salir o al cambiar la contraseña).
    fila = db.get(SesionAbierta, sesion.sid)
    if fila is None or fila.cerrada_en is not None or fila.expira_en < ahora():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, SESION_VENCIDA)
    if sesion.role == "superadmin":
        # Se lee en cada petición: un cambio de rol vale de inmediato, sin esperar a que vuelva a ingresar.
        from .models import SuperAdmin

        sa = db.get(SuperAdmin, sesion.ref_id)
        sesion = sesion.model_copy(update={"solo_lectura": sa is not None and getattr(sa, "rol", "total") == "lectura"})
    return sesion


SOLO_LECTURA = "Tu usuario es de solo lectura (soporte): puedes ver la información, pero no hacer cambios."


def requiere(*roles: Role):
    """Dependencia que exige sesión iniciada y, si se indican, uno de los roles."""

    def dep(request: Request, sesion: Annotated[Sesion | None, Depends(sesion_opcional)]) -> Sesion:
        if sesion is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Debes iniciar sesión.")
        if roles and sesion.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes permiso para esta acción.")
        # Soporte (solo lectura): ve todo, pero no cambia nada. Su propia cuenta (contraseña, sesiones) sí.
        if sesion.solo_lectura and request.method not in ("GET", "HEAD", "OPTIONS") and not request.url.path.startswith(("/auth/", "/api/auth/")):
            raise HTTPException(status.HTTP_403_FORBIDDEN, SOLO_LECTURA)
        return sesion

    return dep


def solo_propio(sesion: Sesion, role: Role, ref_id: str) -> None:
    """Si la sesión es del rol indicado, solo puede actuar sobre su propio registro."""
    if sesion.role == role and sesion.ref_id != ref_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes permiso para esta acción.")
