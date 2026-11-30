"""Esquemas de entrada/salida. Se exponen en camelCase para coincidir con frontend/src/types.ts."""

import re
from datetime import date, datetime
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, PlainSerializer, field_validator, model_validator
from pydantic.alias_generators import to_camel

from .utils import error_ruc, normalizar_ruc

Role = Literal["organizador", "visitante", "empresa", "superadmin"]
Calificacion = Literal["interesado", "visita", "correo", "no_interesado"]
EstadoLead = Literal["nuevo", "contactado", "cotizado", "cerrado"]
# «confirmar»: el visitante que entró con el código de su tarjeta confirma su correo para editar su cuenta.
PropositoVisitante = Literal["registro", "ingreso", "confirmar"]
PropositoCodigo = Literal["registro", "ingreso", "recuperar_empresa", "recuperar_organizador", "cambio_correo"]
EstadoFeria = Literal["proxima", "en_curso", "finalizada"]

# Las fechas se guardan en UTC y se devuelven como ISO 8601 con "Z", igual que Date.toISOString().
Fecha = Annotated[
    datetime,
    PlainSerializer(lambda d: d.replace(tzinfo=None).isoformat(timespec="milliseconds") + "Z", return_type=str),
]
def _validar_password(v: object) -> str:
    """Mínimo 8 caracteres, con al menos una letra y un número (bcrypt usa hasta 72 bytes)."""
    p = str(v or "")
    if len(p) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres.")
    if len(p.encode()) > 72:
        raise ValueError("La contraseña admite como máximo 72 caracteres.")
    if not re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]", p) or not re.search(r"\d", p):
        raise ValueError("La contraseña debe combinar letras y números.")
    if p.strip() != p:
        raise ValueError("La contraseña no puede empezar ni terminar con espacios.")
    return p


Password = Annotated[str, BeforeValidator(_validar_password)]


def _validar_sitio_web(v: object) -> str | None:
    """Solo direcciones http(s) con dominio: evita enlaces `javascript:` o `data:` en la ficha pública (XSS)."""
    if v is None or not str(v).strip():
        return None
    url = str(v).strip()
    if len(url) > 255:
        raise ValueError("El sitio web admite como máximo 255 caracteres.")
    if not re.fullmatch(r"https?://[^\s/?#]+\.[^\s/?#]{2,}[^\s]*", url, re.IGNORECASE):
        raise ValueError("El sitio web debe ser una dirección completa, por ejemplo https://miempresa.com.")
    return url


SitioWeb = Annotated[str | None, BeforeValidator(_validar_sitio_web)]

MAX_IMAGEN = 2_000_000


def _validar_imagen(v: object) -> str | None:
    """Logo o foto: data URL JPG/PNG/WebP (no SVG, que puede llevar scripts) o URL https; máximo ~1,5 MB."""
    if v is None or not str(v).strip():
        return None
    img = str(v).strip()
    if len(img) > MAX_IMAGEN:
        raise ValueError("La imagen es demasiado grande (máximo 1,5 MB).")
    if img.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,", "https://")):
        return img
    raise ValueError("La imagen debe ser JPG, PNG o WebP.")


Imagen = Annotated[str | None, BeforeValidator(_validar_imagen)]
ImagenObligatoria = Annotated[str, BeforeValidator(lambda v: _validar_imagen(v) or _sin_imagen())]


def _sin_imagen() -> str:
    raise ValueError("La imagen está vacía.")


def _validar_telefono(v: object) -> str:
    t = str(v or "").strip()
    if not t:
        return ""
    if not re.fullmatch(r"\+?[\d\s().-]+", t):
        raise ValueError("El teléfono solo puede tener números, espacios, + o guiones.")
    digitos = len(re.sub(r"\D", "", t))
    if digitos < 7 or digitos > 15:
        raise ValueError("El teléfono debe tener entre 7 y 15 dígitos.")
    return t


Telefono = Annotated[str, BeforeValidator(_validar_telefono)]


def _validar_email_opcional(v: object) -> str:
    e = str(v or "").strip().lower()
    if not e:
        return ""
    try:
        return validate_email(e, check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        raise ValueError("El correo no es válido. Escribe un correo como nombre@empresa.com.")


EmailOpcional = Annotated[str, BeforeValidator(_validar_email_opcional)]


def _validar_ruc(v: object) -> str:
    ruc = normalizar_ruc(str(v or ""))
    motivo = error_ruc(ruc)
    if motivo:
        raise ValueError(motivo)
    return ruc


# RUC de Ecuador: se limpia (espacios, guiones) y se valida.
Ruc = Annotated[str, BeforeValidator(_validar_ruc)]

# ~1,5 MB en base64: una portada de 1200 px en JPEG pesa bastante menos.
MAX_PORTADA = 2_000_000


def _validar_portada(v: str | None) -> str | None:
    """Data URL de imagen (jpeg, png o webp) o una URL https; vacío = sin portada."""
    if v is None or not v.strip():
        return None
    v = v.strip()
    if len(v) > MAX_PORTADA:
        raise ValueError("La imagen de portada es demasiado grande (máximo 1,5 MB).")
    if v.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,", "https://")):
        return v
    raise ValueError("La portada debe ser una imagen JPG, PNG o WebP.")


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


# ---------- Sesión ----------


class Sesion(CamelModel):
    role: Role
    ref_id: str | None = None
    nombre: str
    # Solo cuando entra un vendedor de la empresa: ref_id sigue siendo la empresa y nombre, el de la empresa.
    usuario_id: str | None = None
    usuario_nombre: str | None = None
    # Id de la sesión abierta (interno: no se envía al navegador).
    sid: str | None = Field(default=None, exclude=True)
    # Visitante: si confirmó su correo. Entrar solo con el código de la tarjeta permite ver la tarjeta, no editar ni
    # borrar la cuenta. El personal siempre es true.
    verificado: bool = True
    # Super Administrador con rol «lectura» (soporte): ve todo, no puede cambiar nada.
    solo_lectura: bool = False


class MiCuentaOut(CamelModel):
    """Datos de acceso de quien inició la sesión (personal: organizador, empresa o vendedor, superadmin)."""

    nombre: str
    email: str
    # Desde cuándo está abierta esta sesión y cuántas más tiene abiertas en otros equipos.
    sesion_desde: datetime | None = None
    otras_sesiones: int = 0
    # Verificación en dos pasos activa y cuántos códigos de respaldo le quedan.
    dos_pasos: bool = False
    respaldos_restantes: int = 0


class LoginPassword(CamelModel):
    email: EmailStr
    password: str = Field(max_length=72)


class LoginVisitante(CamelModel):
    codigo: str = Field(min_length=1, max_length=150, description="Código de la tarjeta o contenido del QR")


class EnviarCodigo(CamelModel):
    email: EmailStr
    proposito: PropositoVisitante
    # Campo trampa (oculto en el formulario): una persona lo deja vacío; un bot suele llenarlo.
    empresa_web: str = Field(default="", max_length=200)


class EnviarCodigoOut(CamelModel):
    email: str
    minutos: int


class RecuperarEnviar(CamelModel):
    email: EmailStr
    role: Literal["empresa", "organizador", "superadmin"]


class RecuperarCambiar(RecuperarEnviar):
    codigo: str = Field(min_length=1, max_length=10)
    password: Password


class LoginVisitanteCorreo(CamelModel):
    email: EmailStr
    codigo: str = Field(min_length=1, max_length=10, description="Código de 6 dígitos recibido por correo")


class CambiarPassword(CamelModel):
    password_actual: str = Field(max_length=72)
    password_nueva: Password


class CambiarCorreo(CamelModel):
    email: EmailStr = Field(max_length=150)
    password: str = Field(max_length=72, description="Contraseña actual, para confirmar el cambio")


class TokenOut(CamelModel):
    token: str
    session: Sesion


class DesafioDosPasos(CamelModel):
    """La contraseña es correcta, pero la cuenta tiene verificación en dos pasos: falta el código de la app."""

    requiere_dos_pasos: Literal[True] = True
    desafio: str


class LoginDosPasos(CamelModel):
    desafio: str = Field(max_length=2000)
    # 6 dígitos de la app o un código de respaldo (XXXX-XXXX).
    codigo: str = Field(min_length=6, max_length=12)


class DosPasosIniciado(CamelModel):
    """Para configurar la app: el QR (`uri`) o el secreto para escribirlo a mano."""

    secreto: str
    uri: str


class CodigoDosPasos(CamelModel):
    codigo: str = Field(min_length=6, max_length=12)


class ConfirmarConPassword(CamelModel):
    password: str = Field(max_length=72)


class CodigosRespaldo(CamelModel):
    """Se muestran una sola vez."""

    codigos: list[str]


# ---------- Ferias ----------


RubroFeria = Literal["general", "construccion", "gastronomia", "salud", "educacion", "tecnologia", "moda", "turismo", "agro"]


class FeriaBase(CamelModel):
    nombre: str = Field(min_length=1, max_length=150)
    descripcion: str = Field(default="", max_length=5000)
    lugar: str = Field(default="", max_length=255)
    rubro: RubroFeria = "general"
    portada: str | None = None
    portada_alt: str = Field(default="", max_length=200)
    fecha_inicio: date
    fecha_fin: date
    inscripciones_abiertas: bool = True
    # Máximo de inscritos; null = sin límite.
    aforo: int | None = Field(default=None, ge=1, le=1_000_000)

    @model_validator(mode="after")
    def _fechas(self):
        if self.fecha_fin < self.fecha_inicio:
            raise ValueError("La fecha de fin no puede ser anterior a la de inicio")
        return self

    @field_validator("portada")
    @classmethod
    def _portada(cls, v: str | None) -> str | None:
        return _validar_portada(v)


class FeriaActualizar(CamelModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=150)
    descripcion: str | None = Field(default=None, max_length=5000)
    lugar: str | None = Field(default=None, max_length=255)
    rubro: RubroFeria | None = None
    # Enviar null (o "") quita la portada.
    portada: str | None = None
    portada_alt: str | None = Field(default=None, max_length=200)
    fecha_inicio: date | None = None
    fecha_fin: date | None = None
    inscripciones_abiertas: bool | None = None
    # Enviar null quita el límite.
    aforo: int | None = Field(default=None, ge=1, le=1_000_000)

    @field_validator("portada")
    @classmethod
    def _portada(cls, v: str | None) -> str | None:
        return _validar_portada(v)


class FeriaDuplicar(CamelModel):
    nombre: str = Field(min_length=1, max_length=150)
    fecha_inicio: date
    fecha_fin: date

    @model_validator(mode="after")
    def _fechas(self):
        if self.fecha_fin < self.fecha_inicio:
            raise ValueError("La fecha de fin no puede ser anterior a la de inicio")
        return self


class FeriaOut(FeriaBase):
    # Ya validada al guardarla; al leer no se vuelve a revisar.
    @field_validator("portada")
    @classmethod
    def _portada(cls, v: str | None) -> str | None:
        return v

    id: str
    # inscripciones_abiertas y la feria aún no termina
    abierta: bool
    estado: EstadoFeria
    recordatorio_enviado_en: Fecha | None = None
    total_empresas: int = 0
    total_visitantes: int = 0
    # Llegó al aforo o al límite del plan: no se aceptan más inscripciones de visitantes.
    llena: bool = False
    # Visitantes por feria del plan del organizador: el aforo no puede pasarlo y sin aforo es el tope real.
    limite_plan: int | None = None
    creado_en: Fecha

    # Al leer de la base no se vuelve a validar el orden de las fechas.
    @model_validator(mode="after")
    def _fechas(self):
        return self


class EmpresaPublicaOut(CamelModel):
    """Empresa vista desde la página pública de la feria: sin correo ni teléfono."""

    id: str
    nombre: str
    rubro: str
    stand: str
    logo: str | None = None


class FeriaPublicaOut(FeriaOut):
    empresas: list[EmpresaPublicaOut] = []


class InscritosDia(CamelModel):
    fecha: date
    total: int


class EscaneosHora(CamelModel):
    hora: int = Field(ge=0, le=23)
    total: int


class EmpresaRanking(CamelModel):
    empresa_id: str
    nombre: str
    logo: str | None = None
    leads: int
    vistas: int


class CiudadTotal(CamelModel):
    ciudad: str
    total: int


class EstadisticasOut(CamelModel):
    total_inscritos: int
    # Inscritos por cartel/canal (vacío si la feria no tiene canales).
    registros_por_canal: list["CanalTotal"] = []
    asistentes: int
    inscritos_por_dia: list[InscritosDia]
    escaneos_por_hora: list[EscaneosHora]
    ranking_empresas: list[EmpresaRanking]
    ciudades: list[CiudadTotal]
    # Totales del resumen: así el panel no descarga las listas completas para contarlas.
    total_empresas: int = 0
    total_leads: int = 0
    total_vistas: int = 0
    leads_por_calificacion: dict[str, int] = {}
    # Para el resumen según el momento de la feria. Antes: si está lista. Durante: lo que pasa ahora.
    fichas_completas: int = 0
    empresas_con_acceso: int = 0
    canales: int = 0
    asistentes_hoy: int = 0
    leads_ultima_hora: int = 0
    ultimos_visitantes: list["UltimoVisitanteOut"] = []


class RecordatorioOut(CamelModel):
    enviados: int


class InscripcionCrear(CamelModel):
    feria_id: str
    # Solo el organizador lo indica; el visitante se inscribe a sí mismo.
    visitante_id: str | None = None
    # Código del cartel/canal por el que llegó (?c= del enlace). Si no es de esa feria se ignora.
    canal: str | None = Field(default=None, max_length=40)


class CanalCrear(CamelModel):
    nombre: str = Field(min_length=1, max_length=80)


class CanalOut(CamelModel):
    id: str
    nombre: str
    codigo: str
    creado_en: Fecha
    # Inscritos que llegaron por este canal.
    inscritos: int = 0


class CanalTotal(CamelModel):
    # None = enlace general (sin canal).
    canal_id: str | None
    nombre: str
    total: int


class InscripcionOut(CamelModel):
    id: str
    feria_id: str
    visitante_id: str
    creado_en: Fecha
    # Hora de entrada registrada en la puerta; null si aún no llegó.
    asistio_en: Fecha | None = None
    feria: FeriaOut | None = None


class AsistenciaRegistrar(CamelModel):
    codigo: str = Field(min_length=1, max_length=150, description="Código de la tarjeta (FB-XXXXXX) o contenido del QR")


# ---------- Empresas ----------


class EmpresaBase(CamelModel):
    nombre: str = Field(min_length=1, max_length=150)
    rubro: str = Field(default="", max_length=100)
    descripcion: str = ""
    servicios: list[str] = []
    contacto_nombre: str = Field(default="", max_length=150)
    email: EmailStr = Field(max_length=150)
    # Correo público de la ficha (opcional, distinto del de acceso).
    email_contacto: EmailOpcional = ""
    telefono: str = Field(default="", max_length=40)
    sitio_web: SitioWeb = None
    stand: str = Field(default="", max_length=20)
    logo: Imagen = None
    fotos: list[ImagenObligatoria] = Field(default=[], max_length=3)


class EmpresaCrear(EmpresaBase):
    """La empresa crea su propia contraseña con el enlace de invitación que le llega por correo."""

    feria_id: str
    ruc: Ruc


class EmpresaActualizar(CamelModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=150)
    # Solo el organizador lo cambia.
    ruc: Ruc | None = None
    rubro: str | None = Field(default=None, max_length=100)
    descripcion: str | None = None
    servicios: list[str] | None = None
    contacto_nombre: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = Field(default=None, max_length=150)
    email_contacto: str | None = Field(default=None, max_length=150)
    telefono: str | None = Field(default=None, max_length=40)
    sitio_web: SitioWeb = None
    stand: str | None = Field(default=None, max_length=20)
    logo: Imagen = None
    fotos: list[ImagenObligatoria] | None = Field(default=None, max_length=3)

    @field_validator("email_contacto")
    @classmethod
    def _email_contacto(cls, v: str | None) -> str | None:
        return None if v is None else _validar_email_opcional(v)


class EmpresaOut(EmpresaBase):
    # En la respuesta no se revalida lo ya guardado (la validación estricta es al crear o editar).
    sitio_web: str | None = None
    logo: str | None = None
    fotos: list[str] = []
    id: str
    feria_id: str
    ruc: str | None = None
    email: str
    creado_en: Fecha
    # Ya creó su contraseña con el enlace de invitación (si no, el organizador puede reenviarlo).
    acceso_activo: bool = False
    dos_pasos: bool = False


class ExportacionRegistrar(CamelModel):
    """La app avisa de una exportación a Excel hecha en el navegador (visitantes, reporte, mensajes…)."""

    que: str = Field(min_length=1, max_length=120)
    filas: int = Field(ge=0, le=10_000_000)


class FeriaEliminada(CamelModel):
    # Cuentas de visitantes borradas porque solo estaban inscritas en esa feria (si se pidió).
    visitantes_borrados: int = 0


class InvitacionInfo(CamelModel):
    """A quién pertenece un enlace de invitación (para mostrarlo antes de crear la contraseña)."""

    rol: Literal["empresa", "organizador", "superadmin"] = "empresa"
    empresa: str
    email: str
    # Empresa: la feria. Organizador: su plan.
    feria: str


class InvitacionActivar(CamelModel):
    token: str = Field(min_length=10, max_length=1000)
    password: Password


class UsuarioEmpresaCrear(CamelModel):
    nombre: str = Field(min_length=1, max_length=150)
    email: EmailStr = Field(max_length=150)
    password: Password


class UsuarioEmpresaOut(CamelModel):
    id: str
    empresa_id: str
    nombre: str
    email: str
    creado_en: Fecha


class ErrorImportacion(CamelModel):
    fila: int
    motivo: str


class ImportacionOut(CamelModel):
    creadas: int
    errores: list[ErrorImportacion]


# ---------- Visitantes ----------


class VisitanteCrear(CamelModel):
    # Feria a la que se inscribe al registrarse.
    feria_id: str
    # Campo trampa (oculto en el formulario): una persona lo deja vacío; un bot suele llenarlo.
    empresa_web: str = Field(default="", max_length=200)
    nombre: str = Field(min_length=2, max_length=150)
    telefono: Telefono = ""
    email: EmailOpcional = ""
    empresa: str = Field(default="", max_length=150)
    ciudad: str = Field(default="", max_length=100)
    # Obligatorio en el registro público con correo (lo envía POST /auth/enviar-codigo).
    codigo_verificacion: str | None = Field(default=None, max_length=10)
    # Debe ser true: el visitante acepta la política de privacidad y tratamiento de datos.
    acepta_politica: bool = False
    # Código del cartel/canal por el que llegó (?c= del enlace de registro). Si no es de esa feria se ignora.
    canal: str | None = Field(default=None, max_length=40)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if v:
            try:
                validate_email(v, check_deliverability=False)
            except EmailNotValidError:
                raise ValueError("Correo no válido")
        return v


class VisitanteActualizar(CamelModel):
    """Cambios que el visitante hace en sus propios datos (el correo se cambia aparte, con código)."""

    nombre: str | None = Field(default=None, min_length=2, max_length=150)
    telefono: Telefono | None = None
    empresa: str | None = Field(default=None, max_length=150)
    ciudad: str | None = Field(default=None, max_length=100)


class CambioCorreoEnviar(CamelModel):
    email: EmailStr


class CambioCorreo(CambioCorreoEnviar):
    codigo: str = Field(min_length=1, max_length=10, description="Código de 6 dígitos enviado al correo nuevo")


class VisitanteOut(CamelModel):
    id: str
    codigo: str
    nombre: str
    telefono: str
    email: str
    empresa: str
    ciudad: str
    politica_aceptada_en: Fecha | None = None
    politica_version: str | None = None
    creado_en: Fecha

    @field_validator("email", mode="before")
    @classmethod
    def _sin_email(cls, v: str | None) -> str:
        return v or ""



class VisitanteRegistrado(VisitanteOut):
    # Registro público con correo confirmado: la sesión ya verificada (no vuelve a pedir el código al editar).
    acceso: TokenOut | None = None

class UltimoVisitanteOut(VisitanteOut):
    """Visitante del resumen de la feria con la fecha en que se inscribió a ella."""

    inscrito_en: Fecha | None = None


class VisitanteFila(VisitanteOut):
    """Fila del listado paginado de visitantes de una feria."""

    asistio_en: Fecha | None = None
    # Empresas de la feria que lo registraron (leads).
    leads: int = 0
    # Cartel por el que se registró en esta feria; "" = enlace general.
    canal: str = ""


class PaginaVisitantes(CamelModel):
    items: list[VisitanteFila]
    total: int
    pagina: int
    por_pagina: int
    # De toda la feria, sin el filtro de búsqueda.
    total_feria: int
    asistieron: int


class AsistenciaOut(CamelModel):
    visitante: VisitanteOut
    asistio_en: Fecha
    # true si ya había entrado antes: asistioEn es la hora de esa primera entrada.
    ya_registrada: bool


# ---------- Sin conexión (el wifi de la feria se cayó) ----------


class InscritoAcceso(CamelModel):
    """Lista que la puerta descarga para validar tarjetas sin internet: solo lo necesario para reconocer a la persona."""

    codigo: str
    nombre: str
    empresa: str | None = None
    asistio_en: Fecha | None = None


class EntradaSinConexion(CamelModel):
    codigo: str = Field(min_length=1, max_length=150)
    # Hora real en que se escaneó (en el teléfono), no la de cuando volvió la conexión.
    en: datetime


class LoteEntradas(CamelModel):
    entradas: list[EntradaSinConexion] = Field(max_length=2000)


class LoteEntradasOut(CamelModel):
    registradas: int
    ya_registradas: int
    no_encontradas: list[str]


class LeadSinConexion(CamelModel):
    codigo: str = Field(min_length=1, max_length=150)
    calificacion: Calificacion
    nota: str = Field(default="", max_length=2000)
    en: datetime


class LoteLeads(CamelModel):
    leads: list[LeadSinConexion] = Field(max_length=500)


class ResultadoLeadSinConexion(CamelModel):
    codigo: str
    ok: bool
    nombre: str | None = None
    error: str | None = None


# ---------- Leads ----------


class LeadGuardar(CamelModel):
    empresa_id: str
    visitante_id: str
    calificacion: Calificacion
    nota: str = Field(default="", max_length=2000)


class LeadOut(CamelModel):
    id: str
    empresa_id: str
    visitante_id: str
    calificacion: Calificacion
    estado: EstadoLead = "nuevo"
    nota: str
    # Nombre de quien escaneó (null en los leads anteriores a esta función).
    registrado_por: str | None = None
    creado_en: Fecha
    actualizado_en: Fecha


class LeadEstado(CamelModel):
    estado: EstadoLead


class EmpresaFichaOut(CamelModel):
    """Ficha pública de la empresa (QR del stand, directorio del visitante). Sin el correo de acceso ni el RUC."""

    id: str
    feria_id: str
    nombre: str
    rubro: str = ""
    descripcion: str = ""
    servicios: list[str] = []
    contacto_nombre: str = ""
    email_contacto: str | None = None
    telefono: str = ""
    sitio_web: str | None = None
    stand: str = ""
    logo: str | None = None
    fotos: list[str] = []


class EmpresaContactoOut(CamelModel):
    """Empresa en el historial del visitante: datos públicos de contacto, sin el correo de acceso."""

    id: str
    feria_id: str
    nombre: str
    rubro: str = ""
    stand: str = ""
    email_contacto: str | None = None
    telefono: str = ""
    logo: str | None = None


class LeadVisitanteOut(CamelModel):
    """Lo que ve el visitante de un lead: qué empresa lo registró y cuándo. Nunca la nota, el estado ni la
    calificación, que son el trabajo comercial interno de la empresa."""

    id: str
    empresa_id: str
    visitante_id: str
    creado_en: Fecha
    empresa: EmpresaContactoOut | None = None


class VistaVisitanteOut(CamelModel):
    id: str
    visitante_id: str
    empresa_id: str
    creado_en: Fecha
    empresa: EmpresaContactoOut | None = None


class EmpresaBreveOut(CamelModel):
    """Empresa dentro de un lead o una vista: sin fotos, descripción ni servicios (pesan y no se usan ahí)."""

    id: str
    feria_id: str
    nombre: str
    rubro: str
    stand: str
    email: str
    telefono: str
    logo: str | None = None


class LeadDetalleOut(LeadOut):
    visitante: VisitanteOut | None = None
    empresa: EmpresaBreveOut | None = None


class EmpresaOpcion(CamelModel):
    id: str
    nombre: str


class PaginaLeads(CamelModel):
    items: list[LeadDetalleOut]
    total: int
    pagina: int
    por_pagina: int
    # Del alcance completo (feria o empresa), sin búsqueda ni filtros: para las tarjetas y la barra de interés.
    total_sin_filtros: int
    por_calificacion: dict[str, int]
    # Empresas con leads, para el filtro del organizador.
    empresas: list[EmpresaOpcion]


class VisitanteConLeads(CamelModel):
    """Un visitante con todos sus leads en la feria (una fila por visitante en la vista del organizador)."""

    visitante: "VisitanteOut"
    leads: list[LeadDetalleOut]
    ultimo: Fecha


class PaginaLeadsPorVisitante(CamelModel):
    items: list[VisitanteConLeads]
    total: int
    pagina: int
    por_pagina: int
    total_sin_filtros: int
    por_calificacion: dict[str, int]
    empresas: list[EmpresaOpcion]


# ---------- Vistas de ficha ----------


class VistaRegistrar(CamelModel):
    visitante_id: str
    empresa_id: str


class VistaOut(CamelModel):
    id: str
    visitante_id: str
    empresa_id: str
    creado_en: Fecha


class VistaDetalleOut(VistaOut):
    empresa: EmpresaBreveOut | None = None
    visitante: VisitanteOut | None = None


# ---------- Textos legales (LOPDP) ----------


class SeccionLegal(CamelModel):
    titulo: str
    parrafos: list[str] = []
    lista: list[str] = []


class ResponsableLegal(CamelModel):
    nombre: str
    ruc: str
    direccion: str
    email: str
    telefono: str


class DocumentoLegal(CamelModel):
    slug: Literal["privacidad", "tratamiento-datos", "aviso-legal", "cookies"]
    titulo: str
    resumen: str
    version: str
    actualizado: date
    responsable: ResponsableLegal
    secciones: list[SeccionLegal]



# ---------- Planes y organizadores (Super Administrador) ----------

PlanId = Literal["basico", "profesional", "premium"]
EstadoCuenta = Literal["activa", "por_vencer", "vencida", "programada", "suspendida"]


class PlanOut(CamelModel):
    id: PlanId
    nombre: str
    descripcion: str = ""
    precio_mensual: float
    precio_anual: float
    ferias: int
    empresas_por_feria: int
    visitantes_por_feria: int
    publico: bool = True


class PlanAdminOut(PlanOut):
    # Organizadores con este plan.
    clientes: int = 0
    actualizado_en: Fecha | None = None


class PlanActualizar(CamelModel):
    nombre: str | None = Field(default=None, min_length=2, max_length=60)
    descripcion: str | None = Field(default=None, max_length=300)
    precio_mensual: float | None = Field(default=None, ge=0, le=100000)
    precio_anual: float | None = Field(default=None, ge=0, le=1000000)
    ferias: int | None = Field(default=None, ge=1, le=1000)
    empresas_por_feria: int | None = Field(default=None, ge=1, le=100000)
    visitantes_por_feria: int | None = Field(default=None, ge=1, le=10000000)
    publico: bool | None = None


class OrganizadorFicha(CamelModel):
    """Datos del cliente que el Super Administrador llena."""

    nombre: str = Field(min_length=2, max_length=150)
    ruc: Ruc
    contacto_nombre: str = Field(default="", max_length=150)
    telefono: str = Field(default="", max_length=40)
    direccion: str = Field(default="", max_length=255)
    ciudad: str = Field(default="", max_length=100)
    sitio_web: SitioWeb = None
    notas: str = Field(default="", max_length=2000)


class OrganizadorCrear(OrganizadorFicha):
    email: EmailStr = Field(max_length=150)
    plan: PlanId
    plan_inicio: date
    plan_fin: date
    activo: bool = True

    @model_validator(mode="after")
    def _fechas(self):
        if self.plan_fin < self.plan_inicio:
            raise ValueError("La fecha de fin del plan no puede ser anterior a la de inicio.")
        return self


class OrganizadorActualizar(CamelModel):
    nombre: str | None = Field(default=None, min_length=2, max_length=150)
    ruc: Ruc | None = None
    contacto_nombre: str | None = Field(default=None, max_length=150)
    telefono: str | None = Field(default=None, max_length=40)
    direccion: str | None = Field(default=None, max_length=255)
    ciudad: str | None = Field(default=None, max_length=100)
    sitio_web: SitioWeb = None
    notas: str | None = Field(default=None, max_length=2000)
    email: EmailStr | None = Field(default=None, max_length=150)
    plan: PlanId | None = None
    plan_inicio: date | None = None
    plan_fin: date | None = None
    activo: bool | None = None


class FeriaUso(CamelModel):
    """Uso de una feria frente al plan: solo cifras, sin datos de visitantes ni de leads."""

    id: str
    nombre: str
    estado: EstadoFeria
    fecha_inicio: date
    fecha_fin: date
    empresas: int
    visitantes: int


class UsoPlan(CamelModel):
    ferias_activas: int
    ferias_total: int
    ferias: list[FeriaUso]


class OrganizadorOut(CamelModel):
    id: str
    nombre: str
    ruc: str | None = None
    contacto_nombre: str
    telefono: str
    direccion: str
    ciudad: str
    sitio_web: str | None = None
    email: str
    plan: PlanId
    plan_inicio: date | None = None
    plan_fin: date | None = None
    activo: bool
    # Calculado con app.planes.estado_cuenta.
    estado: EstadoCuenta = "activa"
    creado_en: Fecha


class OrganizadorAdminOut(OrganizadorOut):
    notas: str = ""
    uso: UsoPlan
    dos_pasos: bool = False

    @field_validator("notas", mode="before")
    @classmethod
    def _notas(cls, v: str | None) -> str:
        return v or ""


class MiPlanOut(CamelModel):
    """Lo que el organizador ve de su cuenta: su ficha, su plan, sus límites y cuánto usa."""

    organizador: OrganizadorOut
    plan: PlanOut
    uso: UsoPlan
    puede_operar: bool
    dias_restantes: int | None = None


class ResumenAdmin(CamelModel):
    organizadores: int
    por_estado: dict[str, int]
    por_plan: dict[str, int]
    ferias_activas: int
    empresas: int
    inscripciones: int
    # Contexto de las tarjetas: «2 en curso · 4 próximas», «en 8 ferias», «300 visitantes distintos».
    ferias_en_curso: int = 0
    ferias_proximas: int = 0
    ferias_total: int = 0
    visitantes: int = 0
    # Suma del precio mensual de las cuentas con el plan vigente (activas y por vencer).
    ingreso_mensual: float = 0
    solicitudes_pendientes: int = 0
    por_vencer: list[OrganizadorOut]


RolEquipo = Literal["total", "lectura"]


class SuperAdminOut(CamelModel):
    id: str
    nombre: str
    email: str
    rol: RolEquipo = "total"
    # Ya creó su contraseña con el enlace de invitación.
    acceso_activo: bool = True
    dos_pasos: bool = False
    creado_en: Fecha


class SuperAdminCrear(CamelModel):
    """Persona del equipo: recibe un enlace para crear su contraseña (nadie más la conoce)."""

    nombre: str = Field(min_length=2, max_length=150)
    email: EmailStr = Field(max_length=150)
    rol: RolEquipo = "total"


class SuperAdminRol(CamelModel):
    rol: RolEquipo




# ---------- Contratar un plan (solicitudes y pago por transferencia) ----------

Periodo = Literal["mensual", "anual"]
MetodoPago = Literal["transferencia", "tarjeta"]
EstadoSolicitud = Literal["pendiente", "pago_pendiente", "aprobada", "rechazada"]
MAX_COMPROBANTE = 5_000_000
_TIPOS_COMPROBANTE = ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,", "data:application/pdf;base64,")


def _validar_comprobante(v: str | None) -> str | None:
    if not v:
        return None
    if len(v) > MAX_COMPROBANTE:
        raise ValueError("El comprobante pesa demasiado (máximo 3,5 MB).")
    if not v.startswith(_TIPOS_COMPROBANTE):
        raise ValueError("El comprobante debe ser una imagen (JPG, PNG o WebP) o un PDF.")
    return v


class SolicitudCrear(CamelModel):
    plan_id: PlanId
    periodo: Periodo
    metodo_pago: MetodoPago = "transferencia"
    nombre: str = Field(min_length=2, max_length=150)
    ruc: Ruc
    contacto_nombre: str = Field(min_length=2, max_length=150)
    email: EmailStr = Field(max_length=150)
    telefono: str = Field(min_length=7, max_length=40)
    ciudad: str = Field(default="", max_length=100)
    mensaje: str = Field(default="", max_length=1000)
    referencia: str = Field(default="", max_length=100)
    comprobante: Annotated[str | None, BeforeValidator(_validar_comprobante)] = None
    acepta_politica: bool = False
    # Campo trampa (oculto en el formulario).
    empresa_web: str = Field(default="", max_length=200)


class SolicitudCreadaOut(CamelModel):
    id: str
    plan_nombre: str
    periodo: Periodo
    monto: float
    email: str
    # Pago con tarjeta: opciones de la Cajita de Pagos de PayPhone (`new PPaymentButtonBox(cajita)`).
    cajita: dict | None = None


class MetodosPagoOut(CamelModel):
    transferencia: bool
    tarjeta: bool


class ConfirmarPago(CamelModel):
    """Lo que PayPhone envía en la URL de respuesta."""

    id: int
    client_transaction_id: str = Field(min_length=1, max_length=50)


class ResultadoPago(CamelModel):
    estado: EstadoSolicitud
    plan_nombre: str
    periodo: Periodo
    monto: float
    email: str
    mensaje: str
    tarjeta: str = ""
    autorizacion: str = ""


class SolicitudOut(CamelModel):
    id: str
    plan_id: PlanId
    plan_nombre: str = ""
    periodo: Periodo
    monto: float
    metodo_pago: MetodoPago
    nombre: str
    ruc: str
    contacto_nombre: str
    email: str
    telefono: str
    ciudad: str
    mensaje: str
    referencia: str
    tiene_comprobante: bool = False
    transaccion_id: str = ""
    autorizacion: str = ""
    tarjeta: str = ""
    estado: EstadoSolicitud
    motivo_rechazo: str = ""
    revisado_por: str | None = None
    revisado_en: Fecha | None = None
    organizador_id: str | None = None
    creado_en: Fecha


class ComprobanteOut(CamelModel):
    comprobante: str | None


class SolicitudRechazar(CamelModel):
    motivo: str = Field(min_length=5, max_length=500)


def _validar_red(v: object) -> str:
    """Enlace a una red social o sitio: vacío o https://… (nunca javascript:)."""
    t = str(v or "").strip()
    if t and not re.fullmatch(r"https://[^\s<>\"']+\.[^\s<>\"']+", t):
        raise ValueError("El enlace debe empezar con https://")
    return t


Red = Annotated[str, BeforeValidator(_validar_red)]


class DatosContacto(CamelModel):
    """Datos de contacto comercial que se muestran en la web (los edita el Super Administrador)."""

    whatsapp: Telefono = ""
    email: EmailOpcional = ""
    horario: str = Field(default="", max_length=120)
    ciudad: str = Field(default="", max_length=100)
    instagram: Red = ""
    facebook: Red = ""
    linkedin: Red = ""
    tiktok: Red = ""


ASUNTOS_CONTACTO = {"demo": "Quiero una demostración", "planes": "Planes y precios", "soporte": "Soporte", "otro": "Otro"}


class ContactoCrear(CamelModel):
    nombre: str = Field(min_length=2, max_length=150)
    email: EmailStr = Field(max_length=150)
    telefono: Telefono = ""
    empresa: str = Field(default="", max_length=150)
    asunto: Literal["demo", "planes", "soporte", "otro"] = "otro"
    mensaje: str = Field(min_length=10, max_length=2000)
    acepta_politica: bool = False
    # Campo trampa (oculto): una persona lo deja vacío.
    empresa_web: str = Field(default="", max_length=200)


class MensajeContactoOut(CamelModel):
    id: str
    nombre: str
    email: str
    telefono: str = ""
    empresa: str = ""
    asunto: str
    mensaje: str
    creado_en: Fecha
    leido_en: Fecha | None = None
    respondido_en: Fecha | None = None
    archivado_en: Fecha | None = None


class PaginaMensajes(CamelModel):
    items: list[MensajeContactoOut]
    total: int
    pagina: int
    por_pagina: int
    sin_leer: int = 0


class MensajeLeido(CamelModel):
    """Cambios de seguimiento de un mensaje (los que vengan)."""

    leido: bool | None = None
    respondido: bool | None = None
    archivado: bool | None = None


class DatosTransferencia(CamelModel):
    """Cuenta bancaria donde los clientes transfieren (la edita el Super Administrador)."""

    banco: str = Field(default="", max_length=100)
    tipo_cuenta: str = Field(default="", max_length=40)
    numero_cuenta: str = Field(default="", max_length=40)
    titular: str = Field(default="", max_length=150)
    identificacion: str = Field(default="", max_length=20)
    correo: str = Field(default="", max_length=150)
    instrucciones: str = Field(default="", max_length=500)




# ---------- Super Administrador: ferias, visitantes y registros ----------


class FeriaAdminOut(FeriaOut):
    organizador_id: str
    organizador_nombre: str


class VisitanteAdminFila(VisitanteOut):
    ferias: int = 0
    # Nombres de esas ferias (para verlas en la lista y agrupar por feria).
    ferias_nombres: list[str] = []


class PaginaVisitantesAdmin(CamelModel):
    items: list[VisitanteAdminFila]
    total: int
    pagina: int
    por_pagina: int


class InscripcionAdmin(CamelModel):
    feria_id: str
    feria_nombre: str
    organizador_nombre: str
    estado: EstadoFeria
    fecha_inicio: date
    fecha_fin: date
    inscrito_en: Fecha
    asistio_en: Fecha | None = None
    leads: int = 0


class AceptacionOut(CamelModel):
    id: str
    tipo: str
    titular_id: str
    nombre: str
    email: str
    version: str
    origen: str
    registrado_por: str
    ip: str
    user_agent: str
    creado_en: Fecha


class VisitanteAdminDetalle(VisitanteOut):
    inscripciones: list[InscripcionAdmin]
    aceptaciones: list[AceptacionOut]


class ActividadOut(CamelModel):
    id: str
    actor_rol: str
    actor_nombre: str
    accion: str
    descripcion: str
    entidad: str
    entidad_id: str
    ip: str
    creado_en: Fecha


class PaginaActividad(CamelModel):
    items: list[ActividadOut]
    total: int
    pagina: int
    por_pagina: int


class PaginaAceptaciones(CamelModel):
    items: list[AceptacionOut]
    total: int
    pagina: int
    por_pagina: int


EstadisticasOut.model_rebuild()
VisitanteConLeads.model_rebuild()
