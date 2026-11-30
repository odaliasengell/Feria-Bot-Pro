from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select

from .. import dos_pasos
from ..config import settings
from ..correo import enviar_aviso_cuenta_existente, enviar_aviso_sin_cuenta, enviar_sin_fallar
from ..database import DB
from ..limites import exigir_cuenta_libre, limitar_clave, limite, registrar_exito, registrar_fallo
from ..models import DosPasos, Empresa, Organizador, SesionAbierta, SuperAdmin, UsuarioEmpresa, Visitante
from ..schemas import (
    CambiarCorreo,
    CambiarPassword,
    CodigoDosPasos,
    CodigosRespaldo,
    ConfirmarConPassword,
    DesafioDosPasos,
    DosPasosIniciado,
    LoginDosPasos,
    EnviarCodigo,
    EnviarCodigoOut,
    LoginPassword,
    LoginVisitante,
    InvitacionActivar,
    InvitacionInfo,
    LoginVisitanteCorreo,
    MiCuentaOut,
    RecuperarCambiar,
    RecuperarEnviar,
    Sesion,
    TokenOut,
)
from ..planes import plan_de
from ..registros import registrar_acceso
from ..security import INVITACION_INVALIDA, cuenta_de_invitacion, hash_password, leer_invitacion, requiere, verificar_password
from ..sesiones import abiertas, abrir, cerrar, cerrar_todas, cuenta_de, renovar
from ..verificacion import crear_y_enviar, verificar
from .empresas import correo_libre
from .visitantes import buscar_por_codigo_o_email

router = APIRouter(prefix="/auth", tags=["auth"])

CREDENCIALES_INVALIDAS = "Correo o contraseña incorrectos."

# Hash de una contraseña cualquiera: si el correo no existe se compara igual contra él, para que la respuesta tarde
# lo mismo que con un correo registrado (si no, midiendo el tiempo se sabría qué cuentas existen).
_HASH_FICTICIO = hash_password("feriabot-ficticio-0000")


def _password_correcta(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        verificar_password(password, _HASH_FICTICIO)
        return False
    return verificar_password(password, password_hash)


def _fallo_login(db: DB, clave: str, rol: str, email: str, request: Request) -> HTTPException:
    """Cuenta el intento fallido de esa cuenta, lo deja en el registro y arma el mensaje (avisa cuando quedan pocos
    intentos)."""
    quedan = registrar_fallo(clave)
    registrar_acceso(
        db, rol=rol, actor_id="", actor_nombre=email, request=request,
        accion="auth.bloqueado" if quedan == 0 else "auth.fallido",
        descripcion=f"Ingreso bloqueado 15 min por intentos fallidos ({email})" if quedan == 0 else f"Contraseña incorrecta o cuenta inexistente ({email})",
    )
    db.commit()
    if quedan == 0:
        return HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Por seguridad bloqueamos el ingreso a esta cuenta durante 15 minutos por demasiados intentos fallidos. "
            "Puedes recuperar tu contraseña.",
        )
    if quedan <= 2:
        return HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            f"{CREDENCIALES_INVALIDAS} Te {'queda 1 intento' if quedan == 1 else f'quedan {quedan} intentos'} "
            "antes de bloquear el ingreso por 15 minutos.",
        )
    return HTTPException(status.HTTP_401_UNAUTHORIZED, CREDENCIALES_INVALIDAS)


def _ingresar(db: DB, sesion: Sesion, request: Request, email: str = "") -> TokenOut:
    """Abre la sesión. Los ingresos del personal quedan en el registro (los de visitantes no: serían miles)."""
    if sesion.role != "visitante":
        registrar_acceso(
            db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", request=request,
            actor_nombre=sesion.usuario_nombre or sesion.nombre, accion="auth.ingreso",
            descripcion=f"Inició sesión{f' ({email})' if email else ''}",
        )
    return abrir(db, sesion)


Cuenta = Empresa | Organizador | UsuarioEmpresa | SuperAdmin
RespuestaIngreso = TokenOut | DesafioDosPasos


def _clave_cuenta(cuenta: Cuenta) -> str:
    """Misma clave que las sesiones: «organizador:<id>», «empresa:<id>», «vendedor:<id>», «superadmin:<id>»."""
    if isinstance(cuenta, UsuarioEmpresa):
        return f"vendedor:{cuenta.id}"
    tipo = "empresa" if isinstance(cuenta, Empresa) else "superadmin" if isinstance(cuenta, SuperAdmin) else "organizador"
    return f"{tipo}:{cuenta.id}"


def _cuenta_por_clave(db: DB, clave: str) -> Cuenta | None:
    tipo, _, cid = clave.partition(":")
    modelo = {"organizador": Organizador, "superadmin": SuperAdmin, "empresa": Empresa, "vendedor": UsuarioEmpresa}.get(tipo)
    return db.get(modelo, cid) if modelo else None


def _ingresar_cuenta(db: DB, cuenta: Cuenta, request: Request, email: str = "") -> RespuestaIngreso:
    """Contraseña correcta: abre la sesión, o pide el código de la app si la cuenta tiene verificación en dos pasos."""
    sesion = _sesion_de(cuenta)
    clave = _clave_cuenta(cuenta)
    if dos_pasos.activa(db, clave):
        db.commit()
        return DesafioDosPasos(desafio=dos_pasos.crear_desafio(clave))
    return _ingresar(db, sesion, request, email)

CUENTA_SUSPENDIDA = "Tu cuenta está suspendida. Comunícate con FeriaBot Pro para reactivarla."


def _sesion_de(cuenta: Cuenta) -> Sesion:
    """Sesión de una cuenta con contraseña. Un vendedor entra como su empresa, con usuarioId y usuarioNombre."""
    if isinstance(cuenta, UsuarioEmpresa):
        return Sesion(
            role="empresa",
            ref_id=cuenta.empresa_id,
            nombre=cuenta.empresa.nombre,
            usuario_id=cuenta.id,
            usuario_nombre=cuenta.nombre,
        )
    if isinstance(cuenta, Organizador) and not cuenta.activo:
        raise HTTPException(status.HTTP_403_FORBIDDEN, CUENTA_SUSPENDIDA)
    role = "empresa" if isinstance(cuenta, Empresa) else "superadmin" if isinstance(cuenta, SuperAdmin) else "organizador"
    return Sesion(role=role, ref_id=cuenta.id, nombre=cuenta.nombre, solo_lectura=isinstance(cuenta, SuperAdmin) and cuenta.rol == "lectura")


# Límites por IP pensados para una feria, donde cientos de personas comparten el wifi del lugar (la misma IP): son
# holgados y el freno real va por cuenta (5 contraseñas incorrectas bloquean esa cuenta 15 min) o por correo.
LIMITE_LOGIN = [Depends(limite("login", 30, 300))]
LIMITE_VISITANTE = [Depends(limite("login-visitante", 150, 300))]
LIMITE_CODIGOS = [Depends(limite("codigos", 60, 600))]
# Por correo: 3 códigos cada 10 minutos (además de la espera de 60 s entre reenvíos).
CODIGOS_POR_CORREO = (3, 600)
SPAM = "No se pudo completar la solicitud."


@router.post("/organizador", response_model=RespuestaIngreso, dependencies=LIMITE_LOGIN)
def login_organizador(data: LoginPassword, db: DB, request: Request):
    email = data.email.lower()
    clave = f"organizador:{email}"
    exigir_cuenta_libre(clave)
    org = db.scalar(select(Organizador).where(Organizador.email == email))
    if not _password_correcta(data.password, org.password_hash if org else None):
        raise _fallo_login(db, clave, "organizador", email, request)
    registrar_exito(clave)
    return _ingresar_cuenta(db, org, request, email)


@router.post("/superadmin", response_model=RespuestaIngreso, dependencies=LIMITE_LOGIN)
def login_superadmin(data: LoginPassword, db: DB, request: Request):
    """Ingreso del equipo de FeriaBot Pro (Super Administrador)."""
    email = data.email.lower()
    clave = f"superadmin:{email}"
    exigir_cuenta_libre(clave)
    sa = db.scalar(select(SuperAdmin).where(SuperAdmin.email == email))
    if not _password_correcta(data.password, sa.password_hash if sa else None):
        raise _fallo_login(db, clave, "superadmin", email, request)
    registrar_exito(clave)
    return _ingresar_cuenta(db, sa, request, email)


@router.post("/empresa", response_model=RespuestaIngreso, dependencies=LIMITE_LOGIN)
def login_empresa(data: LoginPassword, db: DB, request: Request):
    """La empresa con su correo principal o uno de sus vendedores con el suyo."""
    email = data.email.lower()
    clave = f"empresa:{email}"
    exigir_cuenta_libre(clave)
    cuenta: Empresa | UsuarioEmpresa | None = db.scalar(select(Empresa).where(Empresa.email == email))
    if cuenta is None:
        cuenta = db.scalar(select(UsuarioEmpresa).where(UsuarioEmpresa.email == email))
    if isinstance(cuenta, Empresa) and not cuenta.password_hash:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Tu empresa aún no tiene contraseña. Pídela a la organización de la feria.",
        )
    if not _password_correcta(data.password, cuenta.password_hash if cuenta else None):
        raise _fallo_login(db, clave, "empresa", email, request)
    registrar_exito(clave)
    return _ingresar_cuenta(db, cuenta, request, email)


@router.post("/visitante", response_model=TokenOut, dependencies=LIMITE_VISITANTE)
def login_visitante(data: LoginVisitante, db: DB, request: Request):
    """Ingreso con el código de la tarjeta o el contenido del QR. Con correo se usa /auth/visitante/correo."""
    if "@" in data.codigo:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Para ingresar con tu correo primero pide un código de verificación.")
    v = buscar_por_codigo_o_email(db, data.codigo)
    if not v:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "No encontramos ese código. ¿Ya te registraste?",
        )
    # Con solo el código (impreso en la tarjeta) se ve la tarjeta; editar o borrar la cuenta pide confirmar el correo.
    # Si el visitante no dio correo no hay otro factor posible: su código basta.
    registrar_acceso(db, rol="visitante", actor_id=v.id, actor_nombre=v.nombre, accion="auth.ingreso",
                     descripcion=f"Ingresó con el código de su tarjeta ({v.codigo})", request=request)
    return abrir(db, Sesion(role="visitante", ref_id=v.id, nombre=v.nombre, verificado=not v.email))


@router.post("/enviar-codigo", response_model=EnviarCodigoOut, dependencies=LIMITE_CODIGOS)
def enviar_codigo(data: EnviarCodigo, db: DB):
    """Envía un código de 6 dígitos al correo, para registrarse (`registro`) o ingresar (`ingreso`)."""
    if data.empresa_web.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, SPAM)
    email = data.email.lower()
    limitar_clave(f"codigo:{email}", *CODIGOS_POR_CORREO)
    existe = db.scalar(select(Visitante.id).where(Visitante.email == email)) is not None
    # Misma respuesta exista o no la cuenta (si no, se podría averiguar quién está registrado): lo que corresponde
    # se le explica por correo al dueño de esa dirección.
    if data.proposito == "registro" and existe:
        enviar_sin_fallar(enviar_aviso_cuenta_existente, email)
    elif data.proposito in ("ingreso", "confirmar") and not existe:
        enviar_sin_fallar(enviar_aviso_sin_cuenta, email)
    else:
        guardado = "ingreso" if data.proposito == "confirmar" else data.proposito
        crear_y_enviar(db, email, guardado, texto=data.proposito)
    return EnviarCodigoOut(email=email, minutos=settings.codigo_minutos)


@router.post("/visitante/correo", response_model=TokenOut, dependencies=LIMITE_VISITANTE)
def login_visitante_correo(data: LoginVisitanteCorreo, db: DB, request: Request):
    email = data.email.lower()
    v = db.scalar(select(Visitante).where(Visitante.email == email))
    if not v:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hay un visitante registrado con ese correo.")
    verificar(db, email, "ingreso", data.codigo)
    registrar_acceso(db, rol="visitante", actor_id=v.id, actor_nombre=v.nombre, accion="auth.ingreso",
                     descripcion=f"Ingresó con su correo ({email})", request=request)
    db.commit()
    # Confirmó su correo: puede editar y borrar su cuenta.
    return abrir(db, Sesion(role="visitante", ref_id=v.id, nombre=v.nombre, verificado=True))


def _cuenta_con_password(db: DB, role: str, email: str) -> Cuenta | None:
    if role == "organizador":
        return db.scalar(select(Organizador).where(Organizador.email == email))
    if role == "superadmin":
        return db.scalar(select(SuperAdmin).where(SuperAdmin.email == email))
    return db.scalar(select(Empresa).where(Empresa.email == email)) or db.scalar(
        select(UsuarioEmpresa).where(UsuarioEmpresa.email == email)
    )


@router.post("/recuperar/enviar-codigo", response_model=EnviarCodigoOut, dependencies=LIMITE_CODIGOS)
def recuperar_enviar_codigo(data: RecuperarEnviar, db: DB):
    """Olvidé mi contraseña (empresa u organizador): envía un código al correo de la cuenta."""
    email = data.email.lower()
    limitar_clave(f"recuperar:{email}", *CODIGOS_POR_CORREO)
    if _cuenta_con_password(db, data.role, email):
        crear_y_enviar(db, email, f"recuperar_{data.role}")
    # Misma respuesta exista o no la cuenta, para no revelar qué correos están registrados.
    return EnviarCodigoOut(email=email, minutos=settings.codigo_minutos)


@router.post("/recuperar/cambiar", response_model=RespuestaIngreso, dependencies=LIMITE_LOGIN)
def recuperar_cambiar(data: RecuperarCambiar, db: DB, request: Request):
    """Cambia la contraseña con el código recibido e inicia sesión. Cierra las demás sesiones de la cuenta."""
    email = data.email.lower()
    cuenta = _cuenta_con_password(db, data.role, email)
    if not cuenta:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El código venció o no existe. Pide uno nuevo.")
    verificar(db, email, f"recuperar_{data.role}", data.codigo)
    cuenta.password_hash = hash_password(data.password)
    sesion = _sesion_de(cuenta)
    cerrar_todas(db, cuenta_de(sesion))
    registrar_acceso(
        db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
        accion="auth.recuperar", descripcion=f"Restableció su contraseña con un código enviado a {email}", request=request,
    )
    # Quien tiene el correo no tiene por eso el teléfono: con verificación en dos pasos, igual se pide el código.
    if dos_pasos.activa(db, _clave_cuenta(cuenta)):
        db.commit()
        return DesafioDosPasos(desafio=dos_pasos.crear_desafio(_clave_cuenta(cuenta)))
    return abrir(db, sesion)


@router.post("/2fa", response_model=TokenOut, dependencies=LIMITE_LOGIN)
def ingresar_dos_pasos(data: LoginDosPasos, db: DB, request: Request):
    """Segundo paso del ingreso: el código de la app (o uno de respaldo) tras la contraseña correcta."""
    clave = dos_pasos.leer_desafio(data.desafio)
    limite_clave = f"2fa:{clave}"
    exigir_cuenta_libre(limite_clave)
    cuenta = _cuenta_por_clave(db, clave)
    fila = dos_pasos.de(db, clave)
    if not cuenta or not fila or not fila.activo_en:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vuelve a escribir tu contraseña.")
    if not dos_pasos.comprobar(fila, data.codigo):
        quedan = registrar_fallo(limite_clave)
        registrar_acceso(
            db, rol=_sesion_de(cuenta).role, actor_id=cuenta.id, actor_nombre=cuenta.email or "", request=request,
            accion="auth.2fa_fallido", descripcion="Código de verificación en dos pasos incorrecto",
        )
        db.commit()
        if quedan == 0:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Demasiados códigos incorrectos. Espera 15 minutos e inténtalo de nuevo.")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "El código no es correcto o ya venció. Escribe el que muestra ahora tu app.")
    registrar_exito(limite_clave)
    respaldo = len(data.codigo.replace("-", "").replace(" ", "")) == 8
    return _ingresar(db, _sesion_de(cuenta), request, f"{cuenta.email}, con un código de respaldo" if respaldo else cuenta.email or "")


# ---------- Cuenta propia del organizador o la empresa ----------

SesionConPassword = Annotated[Sesion, Depends(requiere("organizador", "empresa", "superadmin"))]


def _cuenta_de_sesion(db: DB, sesion: Sesion) -> Cuenta:
    """La cuenta que inició la sesión: el vendedor si lo hay, si no la empresa o el organizador."""
    if sesion.role == "empresa" and sesion.usuario_id:
        cuenta = db.get(UsuarioEmpresa, sesion.usuario_id)
    else:
        modelo = {"empresa": Empresa, "superadmin": SuperAdmin}.get(sesion.role, Organizador)
        cuenta = db.get(modelo, sesion.ref_id)
    if not cuenta:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos tu cuenta. Vuelve a ingresar.")
    return cuenta


def _confirmar_password(cuenta: Cuenta, password: str) -> None:
    if not cuenta.password_hash or not verificar_password(password, cuenta.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La contraseña actual no es correcta.")


@router.post("/cambiar-password", status_code=status.HTTP_204_NO_CONTENT)
def cambiar_password(data: CambiarPassword, db: DB, sesion: SesionConPassword, request: Request):
    """El organizador o la empresa cambia su contraseña confirmando la actual. Las demás sesiones abiertas de la
    cuenta (otros equipos) se cierran; esta sigue."""
    cuenta = _cuenta_de_sesion(db, sesion)
    _confirmar_password(cuenta, data.password_actual)
    if data.password_nueva == data.password_actual:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La nueva contraseña debe ser distinta de la actual.")
    cuenta.password_hash = hash_password(data.password_nueva)
    cerrar_todas(db, cuenta_de(sesion), excepto=sesion.sid)
    registrar_acceso(
        db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
        accion="auth.password", descripcion="Cambió su contraseña (se cerraron sus otras sesiones)", request=request,
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/cambiar-correo", response_model=TokenOut)
def cambiar_correo(data: CambiarCorreo, db: DB, sesion: SesionConPassword, request: Request):
    """El organizador o la empresa cambia el correo con el que ingresa, confirmando su contraseña."""
    cuenta = _cuenta_de_sesion(db, sesion)
    _confirmar_password(cuenta, data.password)
    email = data.email.lower()
    if email != cuenta.email:
        if isinstance(cuenta, (Organizador, SuperAdmin)):
            modelo = type(cuenta)
            otro = db.scalar(select(modelo.id).where(modelo.email == email))
            if otro and otro != cuenta.id:
                raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese correo.")
        else:
            correo_libre(
                db,
                email,
                excepto_empresa=cuenta.id if isinstance(cuenta, Empresa) else None,
                excepto_usuario=cuenta.id if isinstance(cuenta, UsuarioEmpresa) else None,
            )
        anterior = cuenta.email
        cuenta.email = email
        registrar_acceso(
            db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
            accion="auth.correo", descripcion=f"Cambió su correo de acceso de {anterior} a {email}", request=request,
        )
        db.commit()
    # Sigue la misma sesión con el nombre actualizado.
    return renovar(db, _sesion_de(cuenta).model_copy(update={"sid": sesion.sid}))


def _cuenta_invitada(db: DB, token: str) -> Empresa | Organizador | SuperAdmin:
    tipo, cuenta_id = cuenta_de_invitacion(token)
    cuenta = db.get({"empresa": Empresa, "organizador": Organizador, "superadmin": SuperAdmin}[tipo], cuenta_id)
    if not cuenta:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVITACION_INVALIDA)
    leer_invitacion(token, cuenta.password_hash)  # vencido o ya usado: 400
    return cuenta


@router.get("/invitacion", response_model=InvitacionInfo, dependencies=LIMITE_LOGIN)
def ver_invitacion(token: str, db: DB):
    """A quién pertenece el enlace de invitación (la página lo muestra antes de crear la contraseña)."""
    cuenta = _cuenta_invitada(db, token)
    if isinstance(cuenta, SuperAdmin):
        rol = "solo lectura (soporte)" if cuenta.rol == "lectura" else "administración"
        return InvitacionInfo(rol="superadmin", empresa=cuenta.nombre, email=cuenta.email, feria=f"Equipo de FeriaBot Pro · {rol}")
    if isinstance(cuenta, Organizador):
        return InvitacionInfo(rol="organizador", empresa=cuenta.nombre, email=cuenta.email, feria=f"Plan {plan_de(cuenta).nombre}")
    return InvitacionInfo(rol="empresa", empresa=cuenta.nombre, email=cuenta.email, feria=cuenta.feria.nombre)


@router.post("/invitacion", response_model=TokenOut, dependencies=LIMITE_LOGIN)
def activar_invitacion(data: InvitacionActivar, db: DB, request: Request):
    """La empresa o el organizador crea su contraseña con el enlace y queda dentro de su panel. El enlace deja de
    servir. Un organizador suspendido no puede entrar (403)."""
    cuenta = _cuenta_invitada(db, data.token)
    sesion = _sesion_de(cuenta)
    cuenta.password_hash = hash_password(data.password)
    cerrar_todas(db, f"{sesion.role}:{cuenta.id}")
    registrar_acceso(
        db, rol=sesion.role, actor_id=cuenta.id, actor_nombre=cuenta.nombre,
        accion="auth.password", descripcion="Creó su contraseña con el enlace de invitación", request=request,
    )
    return abrir(db, sesion)


@router.get("/cuenta", response_model=MiCuentaOut)
def mi_cuenta(db: DB, sesion: SesionConPassword):
    """Correo de ingreso y sesiones abiertas de quien está conectado (para su página de perfil)."""
    cuenta = _cuenta_de_sesion(db, sesion)
    actual = db.get(SesionAbierta, sesion.sid) if sesion.sid else None
    total = abiertas(db, cuenta_de(sesion))
    fila = dos_pasos.de(db, cuenta_de(sesion))
    return MiCuentaOut(
        nombre=sesion.usuario_nombre or cuenta.nombre,
        email=cuenta.email or "",
        sesion_desde=actual.creado_en if actual else None,
        otras_sesiones=max(total - (1 if actual and actual.cerrada_en is None else 0), 0),
        dos_pasos=bool(fila and fila.activo_en),
        respaldos_restantes=len(fila.respaldo or []) if fila and fila.activo_en else 0,
    )


# ---------- Verificación en dos pasos (desde Mi cuenta) ----------


def _registrar_2fa(db: DB, sesion: Sesion, request: Request, accion: str, descripcion: str) -> None:
    registrar_acceso(
        db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
        accion=accion, descripcion=descripcion, request=request,
    )


@router.post("/2fa/iniciar", response_model=DosPasosIniciado)
def iniciar_dos_pasos(data: ConfirmarConPassword, db: DB, sesion: SesionConPassword):
    """Paso 1 de activarla: secreto nuevo (aún sin efecto) para escanear con la app. Pide la contraseña."""
    cuenta = _cuenta_de_sesion(db, sesion)
    _confirmar_password(cuenta, data.password)
    clave = cuenta_de(sesion)
    fila = dos_pasos.de(db, clave)
    if fila and fila.activo_en:
        raise HTTPException(status.HTTP_409_CONFLICT, "La verificación en dos pasos ya está activa.")
    secreto = dos_pasos.generar_secreto()
    if fila:
        fila.secreto, fila.ultimo_paso, fila.respaldo = secreto, 0, []
    else:
        db.add(DosPasos(cuenta=clave, secreto=secreto, ultimo_paso=0, respaldo=[]))
    db.commit()
    return DosPasosIniciado(secreto=secreto, uri=dos_pasos.uri(secreto, cuenta.email or sesion.nombre))


@router.post("/2fa/activar", response_model=CodigosRespaldo)
def activar_dos_pasos(data: CodigoDosPasos, db: DB, sesion: SesionConPassword, request: Request):
    """Paso 2: el primer código de la app confirma que quedó bien configurada. Devuelve los códigos de respaldo."""
    fila = dos_pasos.de(db, cuenta_de(sesion))
    if not fila or fila.activo_en:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vuelve a empezar la activación.")
    paso = dos_pasos.paso_valido(fila.secreto, data.codigo, fila.ultimo_paso or 0)
    if paso is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "El código no coincide. Revisa que la hora de tu teléfono esté bien y escribe el código que muestra ahora.",
        )
    fila.ultimo_paso = paso
    codigos = dos_pasos.activar(fila)
    # Las demás sesiones abiertas entraron sin el segundo paso: se cierran.
    cerrar_todas(db, cuenta_de(sesion), excepto=sesion.sid)
    _registrar_2fa(db, sesion, request, "auth.2fa_activada", "Activó la verificación en dos pasos (se cerraron sus otras sesiones)")
    db.commit()
    return CodigosRespaldo(codigos=codigos)


@router.post("/2fa/respaldo", response_model=CodigosRespaldo)
def nuevos_respaldos(data: ConfirmarConPassword, db: DB, sesion: SesionConPassword, request: Request):
    """Códigos de respaldo nuevos (los anteriores dejan de servir)."""
    cuenta = _cuenta_de_sesion(db, sesion)
    _confirmar_password(cuenta, data.password)
    fila = dos_pasos.de(db, cuenta_de(sesion))
    if not fila or not fila.activo_en:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La verificación en dos pasos no está activa.")
    codigos, fila.respaldo = dos_pasos.nuevos_respaldos()
    _registrar_2fa(db, sesion, request, "auth.2fa_respaldo", "Generó códigos de respaldo nuevos")
    db.commit()
    return CodigosRespaldo(codigos=codigos)


@router.post("/2fa/desactivar", status_code=status.HTTP_204_NO_CONTENT)
def desactivar_dos_pasos(data: ConfirmarConPassword, db: DB, sesion: SesionConPassword, request: Request):
    """Quita la verificación en dos pasos de la propia cuenta (pide la contraseña)."""
    cuenta = _cuenta_de_sesion(db, sesion)
    _confirmar_password(cuenta, data.password)
    fila = dos_pasos.de(db, cuenta_de(sesion))
    if fila:
        db.delete(fila)
    _registrar_2fa(db, sesion, request, "auth.2fa_desactivada", "Desactivó la verificación en dos pasos")
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/cerrar-otras", status_code=status.HTTP_204_NO_CONTENT)
def cerrar_otras(db: DB, sesion: SesionConPassword, request: Request):
    """Cierra la cuenta en los demás equipos (p. ej. un computador prestado); esta sesión sigue abierta."""
    cerrar_todas(db, cuenta_de(sesion), excepto=sesion.sid)
    registrar_acceso(
        db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
        accion="auth.salida", descripcion="Cerró su sesión en los demás equipos", request=request,
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=Sesion)
def yo(sesion: Annotated[Sesion, Depends(requiere())]):
    return sesion


@router.post("/renovar", response_model=TokenOut)
def renovar_sesion(db: DB, sesion: Annotated[Sesion, Depends(requiere())]):
    """El navegador la llama mientras la persona está activa: alarga la sesión y entrega un token nuevo."""
    return renovar(db, sesion)


@router.post("/salir", status_code=status.HTTP_204_NO_CONTENT)
def salir(db: DB, sesion: Annotated[Sesion, Depends(requiere())], request: Request, motivo: str = ""):
    """Cierra la sesión: el token deja de servir aunque alguien lo haya copiado. `motivo=inactividad` si la cerró el
    aviso por inactividad."""
    cerrar(db, sesion.sid)
    if sesion.role != "visitante":
        registrar_acceso(
            db, rol=sesion.role, actor_id=sesion.usuario_id or sesion.ref_id or "", actor_nombre=sesion.usuario_nombre or sesion.nombre,
            accion="auth.salida", request=request,
            descripcion="Sesión cerrada por inactividad" if motivo == "inactividad" else "Cerró sesión",
        )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
