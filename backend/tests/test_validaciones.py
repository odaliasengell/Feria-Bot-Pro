"""Validaciones del backend: aunque el frontend ya revise, la API rechaza datos inválidos por su cuenta."""

import pytest
from pydantic import TypeAdapter, ValidationError

from app.errores import traducir
from app.schemas import EmailOpcional, FeriaBase, Password, Ruc, SitioWeb, Telefono, VisitanteCrear
from app.utils import ruc_persona_natural


def valida(tipo, valor):
    return TypeAdapter(tipo).validate_python(valor)


def mensaje(tipo, valor) -> str:
    with pytest.raises(ValidationError) as e:
        valida(tipo, valor)
    return traducir(e.value.errors()[0])


# ---------- Contraseña ----------


def test_password_valida():
    assert valida(Password, "Feria2026") == "Feria2026"


@pytest.mark.parametrize(
    "password, motivo",
    [
        ("abc12", "al menos 8"),
        ("solamenteletras", "letras y números"),
        ("1234567890", "letras y números"),
        (" Feria2026", "espacios"),
        ("a1" * 40, "72"),
    ],
)
def test_password_invalida(password, motivo):
    assert motivo in mensaje(Password, password)


# ---------- Teléfono, correo, RUC ----------


@pytest.mark.parametrize("telefono", ["0991234567", "+593 99 123 4567", "(02) 245-1234", ""])
def test_telefono_valido(telefono):
    assert valida(Telefono, telefono) == telefono


@pytest.mark.parametrize("telefono", ["099abc4567", "12345", "1" * 16])
def test_telefono_invalido(telefono):
    with pytest.raises(ValidationError):
        valida(Telefono, telefono)


def test_correo_se_normaliza():
    assert valida(EmailOpcional, "  Ana@Example.COM ") == "ana@example.com"


def test_correo_invalido():
    assert "correo" in mensaje(EmailOpcional, "no-es-correo").lower()


def test_ruc_se_normaliza_y_valida():
    ruc = ruc_persona_natural("171234567")
    assert valida(Ruc, f"{ruc[:4]}-{ruc[4:]}") == ruc
    assert "13 dígitos" in mensaje(Ruc, "123")


# ---------- Enlaces (XSS) ----------


@pytest.mark.parametrize("url", ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "ftp://x.com"])
def test_sitio_web_rechaza_esquemas_peligrosos(url):
    with pytest.raises(ValidationError):
        valida(SitioWeb, url)


def test_sitio_web_acepta_https():
    assert valida(SitioWeb, "https://empresa.com").startswith("https://empresa.com")


# ---------- Modelos completos ----------


def test_feria_con_fechas_al_reves():
    with pytest.raises(ValidationError) as e:
        FeriaBase(nombre="Expo", fecha_inicio="2026-12-10", fecha_fin="2026-12-01")
    assert "fecha de fin" in traducir(e.value.errors()[0])


def test_feria_aforo_debe_ser_positivo():
    with pytest.raises(ValidationError):
        FeriaBase(nombre="Expo", fecha_inicio="2026-12-01", fecha_fin="2026-12-02", aforo=0)


def test_visitante_acepta_json_en_camel_case():
    v = VisitanteCrear.model_validate({"feriaId": "feria-1", "nombre": "Ana Pérez", "aceptaPolitica": True, "canal": "entrada"})
    assert v.feria_id == "feria-1" and v.acepta_politica and v.canal == "entrada"


def test_visitante_nombre_obligatorio():
    with pytest.raises(ValidationError) as e:
        VisitanteCrear.model_validate({"feriaId": "feria-1", "nombre": "A"})
    assert "al menos 2" in traducir(e.value.errors()[0])
