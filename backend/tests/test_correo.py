"""Remitente de los correos y textos de los códigos."""

import pytest

from app.config import settings
from app.correo import contenido_codigo, remitente, usar_starttls


@pytest.mark.parametrize(
    ("mail_from", "smtp_user", "frontend_url", "esperado"),
    [
        ("Hola <x@feriabot.ec>", "u", "https://feriabot.ec", "Hola <x@feriabot.ec>"),
        ("", "cuenta@gmail.com", "https://feriabot.ec", "cuenta@gmail.com"),
        # Usuario SMTP sin dominio (Mailpit, relays): no-responder@ el dominio de la web.
        ("", "feriabot", "https://www.feriabot.ec", "no-responder@feriabot.ec"),
        ("", "feriabot", "http://localhost:8080", "no-responder@feriabot.local"),
        ("", "feriabot", "http://192.168.1.20:8080", "no-responder@feriabot.local"),
    ],
)
def test_remitente_siempre_con_dominio(monkeypatch, mail_from, smtp_user, frontend_url, esperado):
    monkeypatch.setattr(settings, "mail_from", mail_from)
    monkeypatch.setattr(settings, "smtp_user", smtp_user)
    monkeypatch.setattr(settings, "frontend_url", frontend_url)
    assert remitente() == esperado
    assert "@" in remitente()


@pytest.mark.parametrize(("host", "tls"), [("smtp.gmail.com", True), ("smtp-relay.brevo.com", True), ("mailpit", False), ("localhost", False)])
def test_starttls_automatico(monkeypatch, host, tls):
    monkeypatch.setattr(settings, "smtp_host", host)
    monkeypatch.setattr(settings, "smtp_starttls", None)
    assert usar_starttls() is tls


def test_starttls_forzado(monkeypatch):
    monkeypatch.setattr(settings, "smtp_host", "mailpit")
    monkeypatch.setattr(settings, "smtp_starttls", True)
    assert usar_starttls() is True


def test_codigo_para_confirmar_identidad():
    texto, _ = contenido_codigo("123456", "confirmar")
    assert "confirmar que eres tú" in texto
    assert "para entrar" not in texto
