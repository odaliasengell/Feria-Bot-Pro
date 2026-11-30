"""Verificación en dos pasos (TOTP): códigos de la app, anti-reuso, códigos de respaldo y el desafío del ingreso."""

import base64
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import HTTPException

from app import dos_pasos
from app.config import settings
from app.models import DosPasos


@pytest.fixture(autouse=True)
def secreto_jwt(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "s" * 64)


# Secreto del RFC 6238 (SHA1): "12345678901234567890".
RFC = base64.b32encode(b"12345678901234567890").decode().rstrip("=")


def test_vectores_del_rfc():
    # El RFC da 8 dígitos; con 6 son los últimos 6.
    for t, esperado in [(59, "287082"), (1111111109, "081804"), (1234567890, "005924"), (2000000000, "279037")]:
        assert dos_pasos._codigo(RFC, t // 30) == esperado


def test_acepta_el_intervalo_anterior_y_el_siguiente():
    t = 1234567890
    anterior = dos_pasos._codigo(RFC, t // 30 - 1)
    siguiente = dos_pasos._codigo(RFC, t // 30 + 1)
    assert dos_pasos.paso_valido(RFC, anterior, 0, t) == t // 30 - 1
    assert dos_pasos.paso_valido(RFC, siguiente, 0, t) == t // 30 + 1
    # Dos intervalos atrás ya no.
    assert dos_pasos.paso_valido(RFC, dos_pasos._codigo(RFC, t // 30 - 2), 0, t) is None


def test_un_codigo_no_sirve_dos_veces():
    t = 1234567890
    codigo = dos_pasos._codigo(RFC, t // 30)
    paso = dos_pasos.paso_valido(RFC, codigo, 0, t)
    assert paso is not None
    assert dos_pasos.paso_valido(RFC, codigo, paso, t) is None


def test_ignora_espacios_y_rechaza_largos_raros():
    t = 59
    assert dos_pasos.paso_valido(RFC, "287 082", 0, t) is not None
    assert dos_pasos.paso_valido(RFC, "28708", 0, t) is None
    assert dos_pasos.paso_valido(RFC, "abcdef", 0, t) is None


def test_codigos_de_respaldo_de_un_solo_uso():
    codigos, resumenes = dos_pasos.nuevos_respaldos()
    assert len(codigos) == dos_pasos.CODIGOS_RESPALDO and len(set(codigos)) == len(codigos)
    fila = DosPasos(cuenta="organizador:o1", secreto=dos_pasos.generar_secreto(), ultimo_paso=0, respaldo=list(resumenes))
    # En minúsculas y sin guion también sirve.
    assert dos_pasos.comprobar(fila, codigos[0].replace("-", "").lower())
    assert len(fila.respaldo) == dos_pasos.CODIGOS_RESPALDO - 1
    assert not dos_pasos.comprobar(fila, codigos[0])


def test_uri_para_la_app():
    u = dos_pasos.uri("ABC234", "ana@example.com")
    assert u.startswith("otpauth://totp/FeriaBot%20Pro%3Aana%40example.com?secret=ABC234")
    assert "issuer=FeriaBot%20Pro" in u


def test_desafio_vence_y_no_es_otro_token():
    t = dos_pasos.crear_desafio("superadmin:s1")
    assert dos_pasos.leer_desafio(t) == "superadmin:s1"
    vencido = jwt.encode(
        {"sub": "superadmin:s1", "tipo": "2fa", "exp": datetime.now(timezone.utc) - timedelta(seconds=1)}, settings.jwt_secret, algorithm="HS256"
    )
    with pytest.raises(HTTPException):
        dos_pasos.leer_desafio(vencido)
    # Un enlace de invitación (u otro token firmado) no sirve como desafío.
    otro = jwt.encode({"sub": "superadmin:s1", "tipo": "invitacion", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}, settings.jwt_secret, algorithm="HS256")
    with pytest.raises(HTTPException):
        dos_pasos.leer_desafio(otro)
