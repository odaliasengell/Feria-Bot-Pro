"""Cifrado AES-256-GCM de los datos sensibles (teléfonos, comprobantes, IP)."""

import base64

import pytest

from app import cifrado
from app.config import settings


def test_cifra_y_descifra(clave_cifrado):
    valor = cifrado.cifrar("0991234567")
    assert valor.startswith(cifrado.PREFIJO)
    assert "0991234567" not in valor
    assert cifrado.descifrar(valor) == "0991234567"


def test_mismo_texto_da_cifrados_distintos(clave_cifrado):
    """Cada cifrado usa un nonce nuevo: dos cifrados del mismo texto no se parecen."""
    assert cifrado.cifrar("hola") != cifrado.cifrar("hola")


def test_texto_con_tildes_y_emojis(clave_cifrado):
    texto = "Peñaherrera — Quito 🇪🇨"
    assert cifrado.descifrar(cifrado.cifrar(texto)) == texto


@pytest.mark.parametrize("vacio", [None, ""])
def test_vacios_no_se_cifran(clave_cifrado, vacio):
    assert cifrado.cifrar(vacio) == vacio


def test_no_cifra_dos_veces(clave_cifrado):
    una = cifrado.cifrar("dato")
    assert cifrado.cifrar(una) == una


def test_dato_alterado_no_se_muestra(clave_cifrado):
    """GCM detecta cualquier cambio: se devuelve vacío en lugar de basura."""
    valor = cifrado.cifrar("dato secreto")
    bruto = bytearray(base64.urlsafe_b64decode(valor[len(cifrado.PREFIJO):]))
    bruto[-1] ^= 1
    alterado = cifrado.PREFIJO + base64.urlsafe_b64encode(bytes(bruto)).decode()
    assert cifrado.descifrar(alterado) == ""


def test_otra_clave_no_descifra(clave_cifrado, monkeypatch):
    valor = cifrado.cifrar("dato secreto")
    otra = base64.urlsafe_b64encode(b"x" * 32).decode()
    monkeypatch.setattr(settings, "clave_cifrado", otra)
    assert cifrado.descifrar(valor) == ""


def test_texto_sin_prefijo_se_devuelve_igual(clave_cifrado):
    """Datos guardados antes de activar el cifrado siguen legibles."""
    assert cifrado.descifrar("0991234567") == "0991234567"


def test_sin_clave_guarda_en_claro(monkeypatch):
    monkeypatch.setattr(settings, "clave_cifrado", "")
    assert cifrado.cifrar("dato") == "dato"
    assert not cifrado.activo()


@pytest.mark.parametrize("clave", ["no-es-base64-!!", base64.urlsafe_b64encode(b"corta").decode()])
def test_clave_invalida(monkeypatch, clave):
    monkeypatch.setattr(settings, "clave_cifrado", clave)
    with pytest.raises(cifrado.ClaveInvalida):
        cifrado.cifrar("dato")
