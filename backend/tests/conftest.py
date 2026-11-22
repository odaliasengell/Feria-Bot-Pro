"""Configuración común de las pruebas unitarias.

No necesitan MySQL ni el servidor encendido: prueban funciones sueltas (cifrado, validaciones, planes, límites…).
Cada prueba que depende de la configuración la cambia con `monkeypatch`, así no importa lo que tenga tu `.env`.
"""

import base64
import os

import pytest

from app import limites
from app.config import settings


@pytest.fixture
def clave_cifrado(monkeypatch) -> str:
    """Una CLAVE_CIFRADO válida (32 bytes en base64) solo para la prueba."""
    clave = base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")
    monkeypatch.setattr(settings, "clave_cifrado", clave)
    return clave


@pytest.fixture
def limites_en_memoria(monkeypatch):
    """Límites activos, sin Redis y con los contadores vacíos."""
    monkeypatch.setattr(settings, "limites_activos", True)
    monkeypatch.setattr(settings, "redis_url", "")
    limites.reiniciar()
    yield
    limites.reiniciar()
