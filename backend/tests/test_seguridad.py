"""Contraseñas con bcrypt y sesiones con JWT firmado."""

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.config import settings
from app.schemas import Sesion
from app.security import ALGORITMO, crear_token, hash_password, sesion_opcional, solo_propio, verificar_password


@pytest.fixture(autouse=True)
def secreto(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "s" * 64)


def bearer(token: str) -> HTTPAuthorizationCredentials:
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def test_password_con_bcrypt():
    h = hash_password("Feria2026")
    assert h.startswith("$2") and "Feria2026" not in h
    assert verificar_password("Feria2026", h)
    assert not verificar_password("feria2026", h)


def test_mismo_password_distinto_hash():
    assert hash_password("Feria2026") != hash_password("Feria2026")


def test_token_ida_y_vuelta():
    sesion = Sesion(role="organizador", ref_id="org-1", nombre="Expo Quito")
    leida = sesion_opcional(bearer(crear_token(sesion)))
    assert (leida.role, leida.ref_id, leida.nombre) == ("organizador", "org-1", "Expo Quito")


def test_sin_token_no_hay_sesion():
    assert sesion_opcional(None) is None


def test_token_firmado_con_otra_clave():
    falso = jwt.encode({"sub": "org-1", "role": "superadmin", "nombre": "x"}, "otra-clave-de-un-atacante-con-32-bytes-o-mas", algorithm=ALGORITMO)
    with pytest.raises(HTTPException) as e:
        sesion_opcional(bearer(falso))
    assert e.value.status_code == 401


def test_token_sin_firma_alg_none():
    falso = jwt.encode({"sub": "org-1", "role": "superadmin", "nombre": "x"}, None, algorithm="none")
    with pytest.raises(HTTPException):
        sesion_opcional(bearer(falso))


def test_token_vencido(monkeypatch):
    monkeypatch.setattr(settings, "jwt_expire_minutes", -1)
    token = crear_token(Sesion(role="visitante", ref_id="vis-1", nombre="Ana"))
    with pytest.raises(HTTPException):
        sesion_opcional(bearer(token))


def test_solo_propio():
    visitante = Sesion(role="visitante", ref_id="vis-1", nombre="Ana")
    solo_propio(visitante, "visitante", "vis-1")
    with pytest.raises(HTTPException) as e:
        solo_propio(visitante, "visitante", "vis-2")
    assert e.value.status_code == 403
