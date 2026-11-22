"""Cálculos de las estadísticas de la feria y del código de los carteles por canal."""

from datetime import date, datetime
from types import SimpleNamespace

from app import estadisticas
from app.config import settings
from app.routers.ferias import _codigo_canal


def test_inscritos_por_dia_rellena_dias_vacios(monkeypatch):
    monkeypatch.setattr(settings, "zona_horaria_utc", 0)
    serie = estadisticas._inscritos_por_dia([datetime(2026, 5, 1, 10), datetime(2026, 5, 1, 12), datetime(2026, 5, 3, 9)])
    assert [(d.fecha, d.total) for d in serie] == [(date(2026, 5, 1), 2), (date(2026, 5, 2), 0), (date(2026, 5, 3), 1)]


def test_inscritos_por_dia_usa_hora_local(monkeypatch):
    """Ecuador (UTC-5): una inscripción a las 02:00 UTC fue el día anterior en hora local."""
    monkeypatch.setattr(settings, "zona_horaria_utc", -5)
    serie = estadisticas._inscritos_por_dia([datetime(2026, 5, 2, 2)])
    assert serie[0].fecha == date(2026, 5, 1)


def test_sin_inscripciones():
    assert estadisticas._inscritos_por_dia([]) == []
    assert estadisticas._escaneos_por_hora([]) == []


def test_ciudades_agrupa_mayusculas_y_espacios():
    filas = estadisticas._ciudades(["Quito", "quito ", "QUITO", "Guayaquil", "", "Cuenca", "Cuenca"])
    assert [(f.ciudad, f.total) for f in filas] == [("Quito", 2 + 1), ("Cuenca", 2), ("Guayaquil", 1), ("Sin ciudad", 1)]


class BaseFalsa:
    """Imita `db.scalars(...).all()` con los códigos de carteles que ya existen en la feria."""

    def __init__(self, usados):
        self.usados = usados

    def scalars(self, _consulta):
        return SimpleNamespace(all=lambda: self.usados)


def test_codigo_de_cartel_sin_tildes_ni_espacios():
    assert _codigo_canal(BaseFalsa([]), "feria-1", "Entrada Principal") == "entrada-principal"
    assert _codigo_canal(BaseFalsa([]), "feria-1", "Instagram Ñandú") == "instagram-nandu"


def test_codigo_de_cartel_repetido():
    assert _codigo_canal(BaseFalsa(["entrada", "entrada-2"]), "feria-1", "Entrada") == "entrada-3"


def test_codigo_de_cartel_solo_simbolos():
    assert _codigo_canal(BaseFalsa([]), "feria-1", "¡¡!!") == "canal"
