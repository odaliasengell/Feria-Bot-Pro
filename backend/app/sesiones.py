"""Sesiones abiertas: se crean al ingresar, se renuevan mientras la persona usa el sistema y se cierran al salir,
al cambiar la contraseña o al vencer por inactividad. Así un token robado o una pestaña olvidada dejan de servir."""

from datetime import timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .models import SesionAbierta
from .schemas import Sesion, TokenOut
from .security import crear_token, minutos_de_sesion
from .utils import ahora, uid


def cuenta_de(sesion: Sesion) -> str:
    """Clave de la cuenta dueña de la sesión (el vendedor tiene la suya, distinta de la de su empresa)."""
    if sesion.role == "empresa" and sesion.usuario_id:
        return f"vendedor:{sesion.usuario_id}"
    return f"{sesion.role}:{sesion.ref_id}"


def abrir(db: Session, sesion: Sesion) -> TokenOut:
    """Nueva sesión con su token. Hace commit."""
    # De paso se borran las sesiones vencidas hace más de una semana (la tabla no crece sin fin).
    db.execute(delete(SesionAbierta).where(SesionAbierta.expira_en < ahora() - timedelta(days=7)))
    fila = SesionAbierta(
        id=uid("ses-"),
        cuenta=cuenta_de(sesion),
        creado_en=ahora(),
        expira_en=ahora() + timedelta(minutes=minutos_de_sesion(sesion.role)),
    )
    db.add(fila)
    db.commit()
    sesion = sesion.model_copy(update={"sid": fila.id})
    return TokenOut(token=crear_token(sesion), session=sesion)


def renovar(db: Session, sesion: Sesion) -> TokenOut:
    """Alarga la misma sesión (la persona sigue activa) y entrega un token nuevo. Hace commit."""
    fila = db.get(SesionAbierta, sesion.sid)
    if fila is not None:
        fila.expira_en = ahora() + timedelta(minutes=minutos_de_sesion(sesion.role))
        db.commit()
    return TokenOut(token=crear_token(sesion), session=sesion)


def cerrar(db: Session, sid: str | None) -> None:
    """Cierra una sesión (no hace commit)."""
    if sid:
        db.execute(update(SesionAbierta).where(SesionAbierta.id == sid, SesionAbierta.cerrada_en.is_(None)).values(cerrada_en=ahora()))


def cerrar_todas(db: Session, cuenta: str, excepto: str | None = None) -> None:
    """Cierra todas las sesiones de una cuenta (p. ej. al cambiar la contraseña), menos `excepto`. No hace commit."""
    q = update(SesionAbierta).where(SesionAbierta.cuenta == cuenta, SesionAbierta.cerrada_en.is_(None))
    if excepto:
        q = q.where(SesionAbierta.id != excepto)
    db.execute(q.values(cerrada_en=ahora()))


def abiertas(db: Session, cuenta: str) -> int:
    """Cuántas sesiones de la cuenta siguen abiertas y sin vencer."""
    return db.scalar(
        select(func.count()).select_from(SesionAbierta).where(
            SesionAbierta.cuenta == cuenta, SesionAbierta.cerrada_en.is_(None), SesionAbierta.expira_en > ahora()
        )
    ) or 0
