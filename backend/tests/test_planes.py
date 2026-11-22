"""Estado de la cuenta del organizador y límites del plan (sin base de datos)."""

from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import planes

HOY = date(2026, 6, 15)


def organizador(activo=True, inicio=None, fin=None):
    return SimpleNamespace(activo=activo, plan_inicio=inicio, plan_fin=fin, plan="basico")


@pytest.mark.parametrize(
    "org, estado",
    [
        (organizador(), "activa"),
        (organizador(activo=False), "suspendida"),
        (organizador(inicio=HOY + timedelta(days=3)), "programada"),
        (organizador(fin=HOY - timedelta(days=1)), "vencida"),
        (organizador(fin=HOY + timedelta(days=planes.DIAS_AVISO)), "por_vencer"),
        (organizador(fin=HOY + timedelta(days=planes.DIAS_AVISO + 1)), "activa"),
        (organizador(fin=HOY), "por_vencer"),
    ],
)
def test_estado_cuenta(org, estado):
    assert planes.estado_cuenta(org, HOY) == estado


def test_suspendida_gana_a_las_fechas():
    assert planes.estado_cuenta(organizador(activo=False, fin=HOY - timedelta(days=9)), HOY) == "suspendida"


def test_planes_iniciales():
    por_id = {p["id"]: p for p in planes.PLANES_INICIALES}
    assert (por_id["basico"]["ferias"], por_id["basico"]["empresas_por_feria"], por_id["basico"]["visitantes_por_feria"]) == (2, 200, 1000)
    assert (por_id["profesional"]["ferias"], por_id["profesional"]["visitantes_por_feria"]) == (5, 5000)
    assert (por_id["premium"]["ferias"], por_id["premium"]["empresas_por_feria"], por_id["premium"]["visitantes_por_feria"]) == (20, 400, 10000)


def test_exigir_operativo_rechaza_vencida(monkeypatch):
    vencida = organizador(fin=date.today() - timedelta(days=1))
    with pytest.raises(HTTPException) as e:
        planes.exigir_operativo(vencida)
    assert e.value.status_code == 403 and "venció" in e.value.detail


def test_exigir_operativo_sin_organizador():
    with pytest.raises(HTTPException) as e:
        planes.exigir_operativo(None)
    assert e.value.status_code == 403


# ---------- Aforo frente al plan ----------


@pytest.fixture
def plan_basico(monkeypatch):
    plan = SimpleNamespace(nombre="Básico", visitantes_por_feria=1000)
    monkeypatch.setattr(planes, "plan_de", lambda org: plan)
    return plan


@pytest.mark.parametrize("aforo", [None, 1, 500, 1000])
def test_aforo_dentro_del_plan(plan_basico, aforo):
    planes.exigir_aforo_del_plan(organizador(), aforo)


def test_aforo_mayor_que_el_plan(plan_basico):
    with pytest.raises(HTTPException) as e:
        planes.exigir_aforo_del_plan(organizador(), 5000)
    assert e.value.status_code == 422
    assert "1.000 visitantes" in e.value.detail


def test_limite_visitantes_sin_organizador():
    assert planes.limite_visitantes(None) is None
