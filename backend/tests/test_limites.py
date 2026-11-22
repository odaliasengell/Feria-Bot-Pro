"""Protección contra fuerza bruta: bloqueo de cuenta tras 5 contraseñas incorrectas y límite por IP."""

import pytest
from fastapi import HTTPException

from app import limites
from app.config import settings


def test_memoria_ventana_deslizante():
    m = limites.Memoria()
    assert [m.contar("ip", 60, 3)[0] for _ in range(3)] == [True, True, True]
    permitido, espera = m.contar("ip", 60, 3)
    assert not permitido and 1 <= espera <= 61


def test_memoria_claves_independientes():
    m = limites.Memoria()
    for _ in range(3):
        m.contar("a", 60, 3)
    assert m.contar("b", 60, 3)[0]


def test_bloqueo_tras_cinco_fallos(limites_en_memoria):
    quedan = [limites.registrar_fallo("organizador:ana@example.com") for _ in range(limites.FALLOS_MAX)]
    assert quedan == [4, 3, 2, 1, 0]
    with pytest.raises(HTTPException) as e:
        limites.exigir_cuenta_libre("organizador:ana@example.com")
    assert e.value.status_code == 429
    assert "Retry-After" in e.value.headers


def test_otra_cuenta_no_se_bloquea(limites_en_memoria):
    for _ in range(limites.FALLOS_MAX):
        limites.registrar_fallo("organizador:ana@example.com")
    limites.exigir_cuenta_libre("organizador:luis@example.com")


def test_ingreso_correcto_reinicia_los_fallos(limites_en_memoria):
    for _ in range(limites.FALLOS_MAX - 1):
        limites.registrar_fallo("empresa:x@example.com")
    limites.registrar_exito("empresa:x@example.com")
    assert limites.registrar_fallo("empresa:x@example.com") == limites.FALLOS_MAX - 1


def test_limites_desactivados(monkeypatch):
    monkeypatch.setattr(settings, "limites_activos", False)
    for _ in range(10):
        assert limites.registrar_fallo("x") == limites.FALLOS_MAX
    limites.exigir_cuenta_libre("x")


@pytest.mark.parametrize("segundos, texto", [(30, "1 minuto"), (60, "1 minuto"), (61, "2 minutos"), (900, "15 minutos")])
def test_texto_minutos(segundos, texto):
    assert limites._texto_minutos(segundos) == texto
