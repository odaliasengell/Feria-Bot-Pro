"""Cambios de esquema que `create_all` no aplica sobre tablas que ya existen.

Se ejecuta al arrancar, después de `create_all`, y no hace nada si ya se aplicó.
"""

from datetime import date, timedelta

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

from .config import settings
from .utils import ahora, uid


def _agregar_ferias(engine: Engine) -> None:
    """Ferias: `empresas.feria_id` y una "Feria principal" para los datos que ya existían."""
    columnas = {c["name"] for c in inspect(engine).get_columns("empresas")}
    if "feria_id" in columnas:
        return

    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE empresas ADD COLUMN feria_id VARCHAR(40) NULL AFTER id"))
        hay_empresas = conn.scalar(text("SELECT COUNT(*) FROM empresas")) > 0
        hay_visitantes = conn.scalar(text("SELECT COUNT(*) FROM visitantes")) > 0
        if hay_empresas or hay_visitantes:
            feria_id = uid("feria-")
            hoy = date.today()
            conn.execute(
                text(
                    "INSERT INTO ferias (id, nombre, descripcion, lugar, fecha_inicio, fecha_fin, inscripciones_abiertas, creado_en) "
                    "VALUES (:id, 'Feria principal', 'Feria creada automáticamente con los datos existentes.', '', :ini, :fin, 1, :t)"
                ),
                {"id": feria_id, "ini": hoy, "fin": hoy + timedelta(days=30), "t": ahora()},
            )
            conn.execute(text("UPDATE empresas SET feria_id = :id"), {"id": feria_id})
            conn.execute(
                text(
                    "INSERT INTO inscripciones (id, feria_id, visitante_id, creado_en) "
                    "SELECT CONCAT('ins-', id), :id, id, creado_en FROM visitantes"
                ),
                {"id": feria_id},
            )
        conn.execute(text("ALTER TABLE empresas MODIFY feria_id VARCHAR(40) NOT NULL"))
        conn.execute(text("CREATE INDEX ix_empresas_feria_id ON empresas (feria_id)"))
        conn.execute(
            text(
                "ALTER TABLE empresas ADD CONSTRAINT empresas_ibfk_feria "
                "FOREIGN KEY (feria_id) REFERENCES ferias (id) ON DELETE CASCADE"
            )
        )
    print("Migración: se agregaron las ferias (los datos existentes quedaron en «Feria principal»).")


def _agregar_politica(engine: Engine) -> None:
    """Aceptación de la política de privacidad en visitantes (NULL en las cuentas que ya existían)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("visitantes")}
    with engine.begin() as conn:
        if "politica_aceptada_en" not in columnas:
            conn.execute(text("ALTER TABLE visitantes ADD COLUMN politica_aceptada_en DATETIME(6) NULL AFTER ciudad"))
        if "politica_version" not in columnas:
            conn.execute(text("ALTER TABLE visitantes ADD COLUMN politica_version VARCHAR(20) NULL AFTER politica_aceptada_en"))


def _agregar_recordatorio(engine: Engine) -> None:
    """Marca del recordatorio enviado a los inscritos un día antes de la feria."""
    columnas = {c["name"] for c in inspect(engine).get_columns("ferias")}
    if "recordatorio_enviado_en" not in columnas:
        with engine.begin() as conn:
            conn.execute(
                text("ALTER TABLE ferias ADD COLUMN recordatorio_enviado_en DATETIME(6) NULL AFTER inscripciones_abiertas")
            )


def _agregar_asistencia(engine: Engine) -> None:
    """Hora de entrada del visitante a la feria, registrada en la puerta."""
    columnas = {c["name"] for c in inspect(engine).get_columns("inscripciones")}
    if "asistio_en" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE inscripciones ADD COLUMN asistio_en DATETIME(6) NULL AFTER creado_en"))


def _agregar_aforo(engine: Engine) -> None:
    """Máximo de inscritos por feria (NULL = sin límite)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("ferias")}
    if "aforo" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE ferias ADD COLUMN aforo INT NULL AFTER inscripciones_abiertas"))


def _agregar_registrado_por(engine: Engine) -> None:
    """Quién escaneó al visitante (la tabla usuarios_empresa la crea create_all)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("leads")}
    if "registrado_por" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE leads ADD COLUMN registrado_por VARCHAR(150) NULL AFTER nota"))


def _agregar_vendedor_lead(engine: Engine) -> None:
    """Qué vendedor registró cada lead. Los que ya existían se asignan por el nombre guardado en registrado_por."""
    columnas = {c["name"] for c in inspect(engine).get_columns("leads")}
    if "usuario_id" in columnas:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE leads ADD COLUMN usuario_id VARCHAR(40) NULL AFTER registrado_por"))
        conn.execute(text("CREATE INDEX ix_leads_usuario_id ON leads (usuario_id)"))
        conn.execute(text(
            "UPDATE leads l JOIN usuarios_empresa u ON u.empresa_id = l.empresa_id AND u.nombre = l.registrado_por "
            "SET l.usuario_id = u.id"
        ))


def _agregar_estado_lead(engine: Engine) -> None:
    """Seguimiento del lead (nuevo, contactado, cotizado, cerrado); los existentes quedan en «nuevo»."""
    columnas = {c["name"] for c in inspect(engine).get_columns("leads")}
    if "estado" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE leads ADD COLUMN estado VARCHAR(20) NOT NULL DEFAULT 'nuevo' AFTER calificacion"))


def _agregar_portada(engine: Engine) -> None:
    """Imagen de portada opcional de la feria y su texto alternativo."""
    columnas = {c["name"] for c in inspect(engine).get_columns("ferias")}
    with engine.begin() as conn:
        if "portada" not in columnas:
            conn.execute(text("ALTER TABLE ferias ADD COLUMN portada LONGTEXT NULL AFTER lugar"))
        if "portada_alt" not in columnas:
            conn.execute(text("ALTER TABLE ferias ADD COLUMN portada_alt VARCHAR(200) NOT NULL DEFAULT '' AFTER portada"))


def _agregar_ruc(engine: Engine) -> None:
    """RUC de la empresa, único dentro de cada feria."""
    columnas = {c["name"] for c in inspect(engine).get_columns("empresas")}
    if "ruc" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE empresas ADD COLUMN ruc VARCHAR(13) NULL AFTER nombre"))
    restricciones = {u["name"] for u in inspect(engine).get_unique_constraints("empresas")}
    if "uq_empresa_feria_ruc" not in restricciones:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE empresas ADD CONSTRAINT uq_empresa_feria_ruc UNIQUE (feria_id, ruc)"))


def _agregar_planes(engine: Engine) -> None:
    """Organizadores como clientes con plan, y cada feria de un organizador.

    Las ferias que ya existían pasan al primer organizador, al que se le da plan Premium por un año para que siga
    funcionando igual.
    """
    columnas = {c["name"] for c in inspect(engine).get_columns("organizadores")}
    nuevas = [
        ("ruc", "VARCHAR(13) NULL UNIQUE"),
        ("contacto_nombre", "VARCHAR(150) NOT NULL DEFAULT ''"),
        ("telefono", "VARCHAR(40) NOT NULL DEFAULT ''"),
        ("direccion", "VARCHAR(255) NOT NULL DEFAULT ''"),
        ("ciudad", "VARCHAR(100) NOT NULL DEFAULT ''"),
        ("sitio_web", "VARCHAR(255) NULL"),
        ("notas", "TEXT NULL"),
        ("plan", "VARCHAR(20) NOT NULL DEFAULT 'basico'"),
        ("plan_inicio", "DATE NULL"),
        ("plan_fin", "DATE NULL"),
        ("activo", "TINYINT(1) NOT NULL DEFAULT 1"),
    ]
    agregadas = [n for n, _ in nuevas if n not in columnas]
    with engine.begin() as conn:
        for nombre, tipo in nuevas:
            if nombre in agregadas:
                conn.execute(text(f"ALTER TABLE organizadores ADD COLUMN {nombre} {tipo}"))
        if "plan" in agregadas:
            # Las cuentas que ya había: Premium por un año desde hoy.
            conn.execute(text(
                "UPDATE organizadores SET plan = 'premium', plan_inicio = CURDATE(), "
                "plan_fin = DATE_ADD(CURDATE(), INTERVAL 1 YEAR), notas = COALESCE(notas, '')"
            ))

    columnas = {c["name"] for c in inspect(engine).get_columns("ferias")}
    if "organizador_id" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE ferias ADD COLUMN organizador_id VARCHAR(40) NULL AFTER id"))
            primero = conn.scalar(text("SELECT id FROM organizadores ORDER BY creado_en LIMIT 1"))
            hay_ferias = conn.scalar(text("SELECT COUNT(*) FROM ferias")) > 0
            if hay_ferias and not primero:
                primero = "org-inicial"
                conn.execute(
                    text(
                        "INSERT INTO organizadores (id, nombre, email, password_hash, plan, plan_inicio, plan_fin, activo, notas, creado_en) "
                        "VALUES (:id, :nombre, :email, '', 'premium', CURDATE(), DATE_ADD(CURDATE(), INTERVAL 1 YEAR), 1, '', NOW())"
                    ),
                    {"id": primero, "nombre": settings.admin_nombre, "email": "sin-correo@feriabot.local"},
                )
            if primero:
                conn.execute(text("UPDATE ferias SET organizador_id = :id"), {"id": primero})
            conn.execute(text("ALTER TABLE ferias MODIFY organizador_id VARCHAR(40) NOT NULL"))
            conn.execute(text("CREATE INDEX ix_ferias_organizador_id ON ferias (organizador_id)"))
            conn.execute(text(
                "ALTER TABLE ferias ADD CONSTRAINT ferias_ibfk_organizador "
                "FOREIGN KEY (organizador_id) REFERENCES organizadores (id) ON DELETE CASCADE"
            ))


def _historico_aceptaciones(engine: Engine) -> None:
    """La primera vez, copia a `aceptaciones_politica` la aceptación guardada en cada visitante (origen «historico»)."""
    tablas = inspect(engine).get_table_names()
    if "aceptaciones_politica" not in tablas:
        return
    with engine.begin() as conn:
        if conn.scalar(text("SELECT COUNT(*) FROM aceptaciones_politica WHERE origen = 'historico'")):
            return
        conn.execute(text(
            "INSERT INTO aceptaciones_politica (id, tipo, titular_id, nombre, email, version, origen, registrado_por, ip, user_agent, creado_en) "
            "SELECT CONCAT('acp-h-', id), 'visitante', id, nombre, COALESCE(email, ''), COALESCE(politica_version, ''), 'historico', '', '', '', politica_aceptada_en "
            "FROM visitantes WHERE politica_aceptada_en IS NOT NULL"
        ))


def _agregar_pago_tarjeta(engine: Engine) -> None:
    """Datos del pago con tarjeta (PayPhone) en las solicitudes."""
    if "solicitudes_plan" not in inspect(engine).get_table_names():
        return
    columnas = {c["name"] for c in inspect(engine).get_columns("solicitudes_plan")}
    with engine.begin() as conn:
        for nombre, largo in (("pago_id", 40), ("transaccion_id", 40), ("autorizacion", 40), ("tarjeta", 60)):
            if nombre not in columnas:
                conn.execute(text(f"ALTER TABLE solicitudes_plan ADD COLUMN {nombre} VARCHAR({largo}) NOT NULL DEFAULT ''"))


# Columnas cifradas: (tabla, columna, tipo nuevo). El texto cifrado ocupa más que el original.
CIFRADAS = [
    ("visitantes", "telefono", "TEXT"),
    ("empresas", "telefono", "TEXT"),
    ("organizadores", "telefono", "TEXT"),
    ("solicitudes_plan", "telefono", "TEXT"),
    ("solicitudes_plan", "comprobante", "LONGTEXT"),
    ("aceptaciones_politica", "ip", "TEXT"),
    ("aceptaciones_politica", "user_agent", "TEXT"),
    ("auditoria", "ip", "TEXT"),
]


def _cifrar_existentes(engine: Engine) -> None:
    """Agranda las columnas cifradas y cifra los datos que estaban en claro (una sola vez: los cifrados llevan
    el prefijo «enc:v1:» y se saltan). Sin CLAVE_CIFRADO solo agranda las columnas."""
    from .cifrado import PREFIJO, activo, cifrar

    insp = inspect(engine)
    tablas = set(insp.get_table_names())
    for tabla, columna, tipo in CIFRADAS:
        if tabla not in tablas:
            continue
        actual = next((c for c in insp.get_columns(tabla) if c["name"] == columna), None)
        if actual is None:
            continue
        if "TEXT" not in str(actual["type"]).upper():
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE {tabla} MODIFY {columna} {tipo} NULL"))
        if not activo():
            continue
        with engine.begin() as conn:
            filas = conn.execute(
                text(f"SELECT id, {columna} FROM {tabla} WHERE {columna} IS NOT NULL AND {columna} <> '' AND {columna} NOT LIKE :p"),
                {"p": PREFIJO + "%"},
            ).all()
            for id_, valor in filas:
                conn.execute(text(f"UPDATE {tabla} SET {columna} = :v WHERE id = :id"), {"v": cifrar(valor), "id": id_})
            if filas:
                print(f"[migración] {len(filas)} valores cifrados en {tabla}.{columna}", flush=True)


def _agregar_canal(engine: Engine) -> None:
    """Canal de registro de cada inscripción (la tabla canales_registro la crea create_all)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("inscripciones")}
    if "canal_id" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE inscripciones ADD COLUMN canal_id VARCHAR(40) NULL"))
            conn.execute(text("CREATE INDEX ix_inscripciones_canal_id ON inscripciones (canal_id)"))
    # En bases creadas antes (p. ej. XAMPP) las tablas viejas pueden tener otra collation que la nueva: al unirlas
    # MySQL da «Illegal mix of collations». Se iguala la tabla nueva a la de inscripciones.
    if engine.dialect.name != "mysql":
        return
    with engine.begin() as conn:
        def collation(tabla: str) -> str | None:
            return conn.scalar(
                text("SELECT TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t"),
                {"t": tabla},
            )

        objetivo, actual = collation("inscripciones"), collation("canales_registro")
        if objetivo and actual and objetivo != actual:
            charset = objetivo.split("_")[0]
            conn.execute(text(f"ALTER TABLE canales_registro CONVERT TO CHARACTER SET {charset} COLLATE {objetivo}"))


def _seguimiento_mensajes(engine: Engine) -> None:
    """Mensajes de Contacto: marcar como respondido y archivar."""
    columnas = {c["name"] for c in inspect(engine).get_columns("mensajes_contacto")}
    with engine.begin() as conn:
        if "respondido_en" not in columnas:
            conn.execute(text("ALTER TABLE mensajes_contacto ADD COLUMN respondido_en DATETIME NULL"))
        if "archivado_en" not in columnas:
            conn.execute(text("ALTER TABLE mensajes_contacto ADD COLUMN archivado_en DATETIME NULL"))


def _invitaciones_y_roles(engine: Engine) -> None:
    """Organizadores y equipo pueden existir sin contraseña (la crean con su enlace de invitación) y el equipo tiene
    rol: «total» o «lectura» (soporte)."""
    for tabla in ("organizadores", "super_admins"):
        col = next((c for c in inspect(engine).get_columns(tabla) if c["name"] == "password_hash"), None)
        if col is not None and not col.get("nullable", True):
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE {tabla} MODIFY password_hash VARCHAR(255) NULL"))
    columnas = {c["name"] for c in inspect(engine).get_columns("super_admins")}
    if "rol" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE super_admins ADD COLUMN rol VARCHAR(20) NOT NULL DEFAULT 'total' AFTER password_hash"))


def _agregar_email_contacto(engine: Engine) -> None:
    """Correo de contacto público de la empresa (empieza vacío: el de acceso no se copia para no publicarlo)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("empresas")}
    if "email_contacto" not in columnas:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE empresas ADD COLUMN email_contacto VARCHAR(150) NULL AFTER email"))


# Palabras del nombre → rubro, solo para asignar uno a las ferias que existían antes del campo.
_RUBRO_POR_NOMBRE = [
    ("construccion", ("constru", "vivienda", "inmobili", "ferreter")),
    ("gastronomia", ("gastro", "sabor", "comida", "aliment", "cafe", "café", "cacao")),
    ("salud", ("salud", "bienestar", "medic", "médic", "farmac")),
    ("educacion", ("educa", "universi", "beca", "academ", "académ")),
    ("tecnologia", ("tecno", "software", "digital", "startup")),
    ("moda", ("moda", "diseño", "diseno", "textil")),
    ("turismo", ("turism", "viaje", "hotel")),
    ("agro", ("agro", "agríc", "agric", "ganad", "campo")),
]


def _agregar_rubro_feria(engine: Engine) -> None:
    """Rubro de la feria. Las que ya existían reciben uno según su nombre (se puede cambiar al editarla)."""
    columnas = {c["name"] for c in inspect(engine).get_columns("ferias")}
    if "rubro" in columnas:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE ferias ADD COLUMN rubro VARCHAR(30) NOT NULL DEFAULT 'general' AFTER lugar"))
        for rubro, palabras in _RUBRO_POR_NOMBRE:
            for palabra in palabras:
                conn.execute(
                    text("UPDATE ferias SET rubro = :r WHERE rubro = 'general' AND LOWER(nombre) LIKE :p"),
                    {"r": rubro, "p": f"%{palabra}%"},
                )


def _quitar_consultas_de_listas(engine: Engine) -> None:
    """Ver una lista de visitantes ya no se registra (llenaba el registro de actividad): borra las que quedaron.
    Las fichas de visitante abiertas («Abrió la ficha de …») se conservan."""
    with engine.begin() as conn:
        n = conn.execute(
            text("DELETE FROM auditoria WHERE accion = 'datos.ver' AND descripcion LIKE :p"), {"p": "Consultó %"}
        ).rowcount
    if n:
        print(f"[migración] {n} consultas de listas quitadas del registro de actividad", flush=True)


def migrar(engine: Engine) -> None:
    _agregar_ferias(engine)
    _agregar_politica(engine)
    _agregar_recordatorio(engine)
    _agregar_asistencia(engine)
    _agregar_aforo(engine)
    _agregar_registrado_por(engine)
    _agregar_estado_lead(engine)
    _agregar_portada(engine)
    _agregar_ruc(engine)
    _agregar_planes(engine)
    _historico_aceptaciones(engine)
    _agregar_pago_tarjeta(engine)
    _cifrar_existentes(engine)
    _quitar_consultas_de_listas(engine)
    _agregar_canal(engine)
    _agregar_email_contacto(engine)
    _agregar_rubro_feria(engine)
    _invitaciones_y_roles(engine)
    _seguimiento_mensajes(engine)
    _agregar_vendedor_lead(engine)
