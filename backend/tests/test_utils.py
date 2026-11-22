"""RUC de Ecuador, códigos de tarjeta y lectura del QR del visitante."""

import re

import pytest

from app.utils import error_ruc, generar_codigo, leer_codigo_visitante, normalizar_ruc, ruc_persona_natural, uid


# ---------- RUC ----------


def test_ruc_persona_natural_valido():
    ruc = ruc_persona_natural("171234567")
    assert len(ruc) == 13
    assert error_ruc(ruc) is None


@pytest.mark.parametrize("ruc", ["1790012345001", "0960000000001"])
def test_ruc_sociedad_no_revisa_digito(ruc):
    """Sociedades (tercer dígito 9): el SRI emite RUC nuevos que no cumplen el dígito verificador."""
    assert error_ruc(ruc) is None


@pytest.mark.parametrize(
    "ruc, motivo",
    [
        ("123", "13 dígitos"),
        ("17123456780AB", "13 dígitos"),
        ("2512345678001", "provincia"),
        ("1772345678001", "tercer dígito"),
        ("1790012345000", "establecimiento"),
    ],
)
def test_ruc_invalido(ruc, motivo):
    assert motivo in error_ruc(ruc)


def test_ruc_con_cedula_que_no_cuadra():
    bueno = ruc_persona_natural("171234567")
    malo = bueno[:9] + str((int(bueno[9]) + 1) % 10) + bueno[10:]
    assert "cédula" in error_ruc(malo)


def test_normalizar_ruc_repone_cero_que_quita_excel():
    assert normalizar_ruc("990012345001") == "0990012345001"
    assert normalizar_ruc(" 1790-0123-45001 ") == "1790012345001"


# ---------- Códigos ----------


def test_codigo_de_tarjeta():
    codigo = generar_codigo()
    assert re.fullmatch(r"FB-[A-HJ-NP-Z2-9]{6}", codigo), "sin 0, O, 1 ni I para no confundirlos al leer"


def test_uid_con_prefijo_y_unico():
    ids = {uid("feria-") for _ in range(200)}
    assert len(ids) == 200
    assert all(i.startswith("feria-") and len(i) == 18 for i in ids)


@pytest.mark.parametrize(
    "texto, esperado",
    [
        ("FERIABOT:V:FB-7K3PQX", "FB-7K3PQX"),
        ("  fb-7k3pqx ", "FB-7K3PQX"),
        ("7K3PQX", "FB-7K3PQX"),
        ("https://otro-sitio.com", None),
        ("", None),
    ],
)
def test_leer_codigo_visitante(texto, esperado):
    assert leer_codigo_visitante(texto) == esperado
