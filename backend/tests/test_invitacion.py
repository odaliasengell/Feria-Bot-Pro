"""Enlace de invitación de las empresas: la empresa crea su propia contraseña; el enlace vence y sirve una sola vez."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.config import settings
from app.security import ALGORITMO, empresa_de_invitacion, hash_password, leer_invitacion, leer_token, sesion_opcional, token_invitacion


@pytest.fixture(autouse=True)
def secreto(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "s" * 64)


def test_enlace_valido_mientras_no_tenga_contrasena():
    t = token_invitacion("emp-1", None)
    assert empresa_de_invitacion(t) == "emp-1"
    assert leer_invitacion(t, None) == "emp-1"


def test_enlace_sirve_una_sola_vez():
    t = token_invitacion("emp-1", None)
    # La empresa creó su contraseña: el mismo enlace ya no sirve.
    with pytest.raises(HTTPException) as e:
        leer_invitacion(t, hash_password("Clave-segura-1"))
    assert e.value.status_code == 400


def test_enlace_para_cambiar_una_contrasena_existente():
    actual = hash_password("Clave-vieja-1")
    t = token_invitacion("emp-1", actual)
    assert leer_invitacion(t, actual) == "emp-1"
    with pytest.raises(HTTPException):
        leer_invitacion(t, hash_password("Clave-nueva-2"))


def test_enlace_vencido():
    vencido = jwt.encode(
        {"sub": "emp-1", "tipo": "invitacion", "pw": "x", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
        settings.jwt_secret, algorithm=ALGORITMO,
    )
    with pytest.raises(HTTPException):
        empresa_de_invitacion(vencido)


def test_enlace_firmado_con_otra_clave():
    falso = jwt.encode({"sub": "emp-1", "tipo": "invitacion", "pw": "x", "exp": datetime.now(timezone.utc) + timedelta(days=1)},
                       "otra-clave" * 8, algorithm=ALGORITMO)
    with pytest.raises(HTTPException):
        empresa_de_invitacion(falso)


def test_el_enlace_no_es_una_sesion():
    """Con el enlace no se entra al panel: no es un token de sesión."""
    t = token_invitacion("emp-1", None)
    with pytest.raises(HTTPException):
        leer_token(t)
    with pytest.raises(HTTPException):
        sesion_opcional(HTTPAuthorizationCredentials(scheme="Bearer", credentials=t), db=None)  # type: ignore[arg-type]


def test_un_token_de_sesion_no_es_una_invitacion():
    sesion = jwt.encode({"sub": "emp-1", "role": "empresa", "sid": "ses-1", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
                        settings.jwt_secret, algorithm=ALGORITMO)
    with pytest.raises(HTTPException):
        empresa_de_invitacion(sesion)
