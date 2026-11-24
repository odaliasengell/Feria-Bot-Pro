"""Contraseñas con bcrypt, sesiones con JWT firmado y sesiones que se pueden cerrar de verdad."""

from datetime import timedelta

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import sesiones
from app.config import settings
from app.routers.visitantes import _visitante_confirmado
from app.schemas import Sesion
from app.security import ALGORITMO, crear_token, hash_password, leer_token, minutos_de_sesion, sesion_opcional, solo_propio, verificar_password
from app.utils import ahora


@pytest.fixture(autouse=True)
def secreto(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "s" * 64)


class BaseFalsa:
    """Imita lo que usan las sesiones de la base: get, add, commit y execute (cerrar/cerrar_todas)."""

    def __init__(self):
        self.filas = {}

    def get(self, _modelo, id_):
        return self.filas.get(id_)

    def add(self, fila):
        self.filas[fila.id] = fila

    def commit(self):
        pass

    def execute(self, consulta):
        # Solo se usa para borrar viejas (se ignora) y para cerrar: se aplica a mano en las pruebas.
        return None


def bearer(token: str) -> HTTPAuthorizationCredentials:
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def abrir(db: BaseFalsa, sesion: Sesion) -> str:
    return sesiones.abrir(db, sesion).token


ORG = Sesion(role="organizador", ref_id="org-1", nombre="Expo Quito")


# ---------- Contraseñas ----------


def test_password_con_bcrypt():
    h = hash_password("Feria2026")
    assert h.startswith("$2") and "Feria2026" not in h
    assert verificar_password("Feria2026", h)
    assert not verificar_password("feria2026", h)


def test_mismo_password_distinto_hash():
    assert hash_password("Feria2026") != hash_password("Feria2026")


# ---------- Tokens ----------


def test_token_ida_y_vuelta():
    db = BaseFalsa()
    leida = sesion_opcional(bearer(abrir(db, ORG)), db)
    assert (leida.role, leida.ref_id, leida.nombre) == ("organizador", "org-1", "Expo Quito")
    assert leida.sid in db.filas


def test_sin_token_no_hay_sesion():
    assert sesion_opcional(None, BaseFalsa()) is None


def test_token_firmado_con_otra_clave():
    falso = jwt.encode({"sub": "org-1", "role": "superadmin", "nombre": "x", "sid": "ses-x", "exp": 9999999999},
                       "otra-clave-de-un-atacante-con-32-bytes-o-mas", algorithm=ALGORITMO)
    with pytest.raises(HTTPException) as e:
        leer_token(falso)
    assert e.value.status_code == 401


def test_token_sin_firma_alg_none():
    falso = jwt.encode({"sub": "org-1", "role": "superadmin", "nombre": "x", "sid": "ses-x", "exp": 9999999999}, None, algorithm="none")
    with pytest.raises(HTTPException):
        leer_token(falso)


def test_token_sin_sesion_asociada():
    """Un token viejo (sin `sid`) ya no sirve: hay que volver a ingresar."""
    viejo = jwt.encode({"sub": "org-1", "role": "organizador", "nombre": "x", "exp": 9999999999}, settings.jwt_secret, algorithm=ALGORITMO)
    with pytest.raises(HTTPException):
        leer_token(viejo)


def test_token_vencido(monkeypatch):
    monkeypatch.setattr(settings, "jwt_expire_minutes", -1)
    with pytest.raises(HTTPException):
        leer_token(crear_token(Sesion(role="visitante", ref_id="vis-1", nombre="Ana", sid="ses-1")))


# ---------- Sesiones que se cierran de verdad (S2) ----------


def test_token_no_sirve_despues_de_cerrar_sesion():
    db = BaseFalsa()
    token = abrir(db, ORG)
    sid = leer_token(token).sid
    db.filas[sid].cerrada_en = ahora()  # lo que hace POST /auth/salir
    with pytest.raises(HTTPException) as e:
        sesion_opcional(bearer(token), db)
    assert e.value.status_code == 401


def test_sesion_inexistente_en_la_base():
    db = BaseFalsa()
    token = abrir(db, ORG)
    db.filas.clear()
    with pytest.raises(HTTPException):
        sesion_opcional(bearer(token), db)


def test_sesion_vencida_por_inactividad_en_la_base():
    db = BaseFalsa()
    token = abrir(db, ORG)
    db.filas[leer_token(token).sid].expira_en = ahora() - timedelta(seconds=1)
    with pytest.raises(HTTPException):
        sesion_opcional(bearer(token), db)


def test_renovar_alarga_la_misma_sesion():
    db = BaseFalsa()
    sesion = leer_token(abrir(db, ORG))
    fila = db.filas[sesion.sid]
    fila.expira_en = ahora() + timedelta(minutes=1)
    nuevo = sesiones.renovar(db, sesion)
    assert leer_token(nuevo.token).sid == sesion.sid
    assert fila.expira_en > ahora() + timedelta(minutes=20)


@pytest.mark.parametrize("rol, minutos", [("superadmin", 15 + 5), ("organizador", 30 + 5), ("empresa", 30 + 5)])
def test_minutos_por_rol(rol, minutos):
    assert minutos_de_sesion(rol) == minutos


def test_visitante_dura_mas():
    assert minutos_de_sesion("visitante") == settings.jwt_expire_minutes


def test_cuenta_del_vendedor_es_propia():
    vendedor = Sesion(role="empresa", ref_id="emp-1", nombre="Café", usuario_id="usr-9", usuario_nombre="Luis")
    assert sesiones.cuenta_de(vendedor) == "vendedor:usr-9"
    assert sesiones.cuenta_de(ORG) == "organizador:org-1"


# ---------- Visitante: el código de la tarjeta no basta para editar o borrar (S4) ----------


def test_visitante_solo_con_codigo_no_edita():
    with pytest.raises(HTTPException) as e:
        _visitante_confirmado(Sesion(role="visitante", ref_id="vis-1", nombre="Ana", verificado=False))
    assert e.value.status_code == 403 and "correo" in e.value.detail


def test_visitante_con_correo_confirmado_edita():
    s = Sesion(role="visitante", ref_id="vis-1", nombre="Ana", verificado=True)
    assert _visitante_confirmado(s) is s


def test_sid_no_se_envia_al_navegador():
    s = Sesion(role="organizador", ref_id="org-1", nombre="x", sid="ses-secreto")
    assert "sid" not in s.model_dump(by_alias=True)


def test_solo_propio():
    visitante = Sesion(role="visitante", ref_id="vis-1", nombre="Ana")
    solo_propio(visitante, "visitante", "vis-1")
    with pytest.raises(HTTPException) as e:
        solo_propio(visitante, "visitante", "vis-2")
    assert e.value.status_code == 403


def test_hash_ficticio_iguala_el_tiempo():
    """S7: con un correo inexistente se compara igual contra un hash bcrypt (mismo costo que una cuenta real)."""
    from app.routers.auth import _HASH_FICTICIO, _password_correcta

    assert _HASH_FICTICIO.startswith("$2")
    assert _password_correcta("lo-que-sea", None) is False


def test_limites_por_correo(limites_en_memoria):
    from app.limites import limitar_clave

    for _ in range(3):
        limitar_clave("codigo:ana@example.com", 3, 600)
    with pytest.raises(HTTPException) as e:
        limitar_clave("codigo:ana@example.com", 3, 600)
    assert e.value.status_code == 429
    limitar_clave("codigo:luis@example.com", 3, 600)  # otro correo no se ve afectado


