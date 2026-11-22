"""Los errores de validación llegan al usuario en español y con el nombre del campo."""

import pytest

from app.errores import traducir


@pytest.mark.parametrize(
    "error, esperado",
    [
        ({"type": "missing", "loc": ("body", "nombre"), "msg": "Field required"}, "obligatorio"),
        ({"type": "string_too_short", "loc": ("body", "nombre"), "ctx": {"min_length": 2}}, "al menos 2 caracteres"),
        ({"type": "string_too_long", "loc": ("body", "nombre"), "ctx": {"max_length": 150}}, "como máximo 150 caracteres"),
        ({"type": "int_parsing", "loc": ("body", "aforo")}, "número entero"),
        ({"type": "greater_than_equal", "loc": ("body", "aforo"), "ctx": {"ge": 1.0}}, "mayor o igual a 1"),
        ({"type": "value_error", "loc": ("body", "ruc"), "msg": "Value error, El RUC debe tener 13 dígitos."}, "El RUC debe tener 13 dígitos."),
    ],
)
def test_traducir(error, esperado):
    assert esperado in traducir(error)


def test_sin_prefijo_en_ingles():
    texto = traducir({"type": "value_error", "loc": ("body", "x"), "msg": "Value error, Algo pasó."})
    assert not texto.startswith("Value error")


def test_correo_invalido_con_mensaje_claro():
    texto = traducir({"type": "value_error", "loc": ("body", "email"), "msg": "Value error, The email address is not valid."})
    assert "nombre@empresa.com" in texto
