"""Verificación en dos pasos con una app autenticadora (Google Authenticator, Microsoft Authenticator, Authy…).

TOTP (RFC 6238): HMAC-SHA1 del intervalo de 30 s con un secreto compartido, 6 dígitos. Se acepta el intervalo
anterior y el siguiente (relojes un poco desfasados) y nunca el mismo dos veces. Si se pierde el teléfono, sirven los
códigos de respaldo (10, de un solo uso) o un Super Administrador puede quitar la verificación de esa cuenta.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import jwt
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from .config import settings
from .models import DosPasos
from .utils import ahora

PASO = 30
DIGITOS = 6
VENTANA = 1
CODIGOS_RESPALDO = 10
DESAFIO_MINUTOS = 5
EMISOR = "FeriaBot Pro"


def generar_secreto() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _codigo(secreto: str, paso: int) -> str:
    clave = base64.b32decode(secreto + "=" * (-len(secreto) % 8))
    h = hmac.new(clave, struct.pack(">Q", paso), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    n = (struct.unpack(">I", h[o : o + 4])[0] & 0x7FFFFFFF) % 10**DIGITOS
    return str(n).zfill(DIGITOS)


def uri(secreto: str, email: str) -> str:
    """Lo que codifica el QR que se escanea con la app."""
    etiqueta = quote(f"{EMISOR}:{email}")
    return f"otpauth://totp/{etiqueta}?secret={secreto}&issuer={quote(EMISOR)}&digits={DIGITOS}&period={PASO}"


def paso_valido(secreto: str, codigo: str, ultimo_paso: int = 0, ahora_s: float | None = None) -> int | None:
    """El intervalo al que corresponde el código, o None si no sirve (incorrecto, vencido o ya usado)."""
    codigo = "".join(c for c in codigo if c.isdigit())
    if len(codigo) != DIGITOS:
        return None
    actual = int((ahora_s if ahora_s is not None else time.time()) // PASO)
    for paso in range(actual - VENTANA, actual + VENTANA + 1):
        if paso > ultimo_paso and hmac.compare_digest(_codigo(secreto, paso), codigo):
            return paso
    return None


def _resumen(codigo: str) -> str:
    return hashlib.sha256(codigo.replace("-", "").replace(" ", "").upper().encode()).hexdigest()


def nuevos_respaldos() -> tuple[list[str], list[str]]:
    """(códigos para mostrar una sola vez, resúmenes para guardar). Formato XXXX-XXXX sin letras confusas."""
    alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codigos = []
    for _ in range(CODIGOS_RESPALDO):
        c = "".join(secrets.choice(alfabeto) for _ in range(8))
        codigos.append(f"{c[:4]}-{c[4:]}")
    return codigos, [_resumen(c) for c in codigos]


def de(db: Session, cuenta: str) -> DosPasos | None:
    return db.get(DosPasos, cuenta)


def activa(db: Session, cuenta: str) -> bool:
    fila = de(db, cuenta)
    return bool(fila and fila.activo_en)


def comprobar(fila: DosPasos, codigo: str) -> bool:
    """Código de la app o de respaldo. Si sirve, lo marca como usado (hay que hacer commit)."""
    paso = paso_valido(fila.secreto, codigo, fila.ultimo_paso or 0)
    if paso is not None:
        fila.ultimo_paso = paso
        return True
    resumen = _resumen(codigo)
    if len(codigo.replace("-", "").replace(" ", "")) == 8 and resumen in (fila.respaldo or []):
        fila.respaldo = [r for r in fila.respaldo if r != resumen]
        return True
    return False


# ---------- Desafío: contraseña correcta, falta el código ----------


def crear_desafio(cuenta: str) -> str:
    """Token corto (5 min) que prueba que la contraseña ya fue correcta. No es una sesión: solo sirve para /auth/2fa."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=DESAFIO_MINUTOS)
    return jwt.encode({"sub": cuenta, "tipo": "2fa", "exp": exp}, settings.jwt_secret, algorithm="HS256")


def leer_desafio(token: str) -> str:
    try:
        p = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        if p.get("tipo") != "2fa":
            raise ValueError
        return p["sub"]
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pasaron más de 5 minutos. Vuelve a escribir tu contraseña.")


def activar(fila: DosPasos) -> list[str]:
    codigos, resumenes = nuevos_respaldos()
    fila.activo_en = ahora()
    fila.respaldo = resumenes
    return codigos
