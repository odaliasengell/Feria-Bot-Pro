"""Formulario de Contacto y datos de contacto que publica la web."""

import pytest
from pydantic import ValidationError

from app.schemas import ContactoCrear, DatosContacto


def test_datos_vacios_por_defecto():
    d = DatosContacto()
    assert d.whatsapp == "" and d.email == "" and d.instagram == ""


@pytest.mark.parametrize("red", ["javascript:alert(1)", "http://instagram.com/x", "instagram.com/x"])
def test_redes_solo_https(red):
    with pytest.raises(ValidationError):
        DatosContacto(instagram=red)


def test_redes_https_validas():
    assert DatosContacto(linkedin="https://www.linkedin.com/company/feriabot").linkedin.startswith("https://")


def test_correo_y_whatsapp_se_validan():
    with pytest.raises(ValidationError):
        DatosContacto(email="no-es-correo")
    with pytest.raises(ValidationError):
        DatosContacto(whatsapp="abc")


def test_mensaje_valido():
    m = ContactoCrear.model_validate({"nombre": "Ana Pérez", "email": "ana@example.com", "asunto": "demo", "mensaje": "Queremos una demo para marzo."})
    assert m.asunto == "demo" and not m.acepta_politica


@pytest.mark.parametrize(
    "cambio",
    [{"mensaje": "corto"}, {"asunto": "spam"}, {"email": "x"}, {"nombre": "A"}, {"mensaje": "x" * 2001}],
)
def test_mensaje_invalido(cambio):
    base = {"nombre": "Ana Pérez", "email": "ana@example.com", "asunto": "otro", "mensaje": "Hola, tengo una consulta."}
    with pytest.raises(ValidationError):
        ContactoCrear.model_validate({**base, **cambio})
