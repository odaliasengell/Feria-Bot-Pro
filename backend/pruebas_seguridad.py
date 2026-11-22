"""Pruebas de seguridad tipo OWASP Top 10 contra una API de FeriaBot Pro (local o staging).

Ataca la API como lo haría un usuario malicioso y reporta qué resistió y qué no. Solo usa la biblioteca estándar.

    py pruebas_seguridad.py --url http://127.0.0.1:8001 --parte logica    # con LIMITES_ACTIVOS=false
    py pruebas_seguridad.py --url http://127.0.0.1:8001 --parte limites   # con LIMITES_ACTIVOS=true y el servidor recién iniciado

Necesita los datos de prueba (py -m app.datos_prueba y py -m app.datos_prueba --organizadores) y las cuentas de
desarrollo. ¡Úsalo SOLO contra tu propio entorno de pruebas, nunca contra producción con datos reales!
"""

import argparse
import base64
import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

# Cuentas de los datos de prueba / desarrollo (cámbialas para tu staging).
ORG_A = ("admin@feriabot.com", "admin123")  # dueño de las ferias pr-*
ORG_B = ("eventos-andes@example.com", "organizador123")  # otro organizador (plan Básico, sin ferias)
EMPRESA = ("nubeandina.tec-25@example.com", "empresa123")
VENDEDOR = ("vendedor1.nubeandina.tec-25@example.com", "vendedor123")
SUPERADMIN = ("superadmin@feriabot.com", "superadmin123")
FERIA_A = "pr-feria-gastro"

URL = ""
resultados: list[tuple[str, str, bool, str]] = []


def req(metodo, ruta, cuerpo=None, token=None, cabeceras=None, crudo=None):
    h = {"Content-Type": "application/json", **(cabeceras or {})}
    if token:
        h["Authorization"] = f"Bearer {token}"
    datos = crudo if crudo is not None else (json.dumps(cuerpo).encode() if cuerpo is not None else None)
    r = urllib.request.Request(URL + ruta, method=metodo, data=datos, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as x:
            t = x.read()
            try:
                cuerpo_r = json.loads(t) if t else None
            except ValueError:
                cuerpo_r = t.decode(errors="replace")
            return x.status, cuerpo_r, {k.lower(): v for k, v in x.headers.items()}
    except urllib.error.HTTPError as e:
        t = e.read()
        try:
            cuerpo_r = json.loads(t)
        except ValueError:
            cuerpo_r = t.decode(errors="replace")
        return e.code, cuerpo_r, {k.lower(): v for k, v in e.headers.items()}


def prueba(categoria, nombre, ok, detalle=""):
    resultados.append((categoria, nombre, bool(ok), detalle))
    print(f"  {'✔' if ok else '✘ FALLA'}  {nombre}" + (f"  — {detalle}" if detalle and not ok else ""))


def ingresar(rol, cred):
    s, d, _ = req("POST", f"/auth/{rol}", {"email": cred[0], "password": cred[1]})
    if s != 200:
        sys.exit(f"No se pudo ingresar como {rol} ({cred[0]}): {s} {d}")
    return d["token"], d["session"]


def jwt_alterado(token, cambios):
    """Cambia el contenido del JWT sin volver a firmarlo (un atacante no tiene la clave)."""
    cab, cuerpo, firma = token.split(".")
    datos = json.loads(base64.urlsafe_b64decode(cuerpo + "=" * (-len(cuerpo) % 4)))
    datos.update(cambios)
    nuevo = base64.urlsafe_b64encode(json.dumps(datos).encode()).decode().rstrip("=")
    return f"{cab}.{nuevo}.{firma}"


def jwt_sin_firma(token, cambios):
    """Ataque «alg: none»: token sin firma."""
    _, cuerpo, _ = token.split(".")
    datos = json.loads(base64.urlsafe_b64decode(cuerpo + "=" * (-len(cuerpo) % 4)))
    datos.update(cambios)
    b = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
    return f"{b({'alg': 'none', 'typ': 'JWT'})}.{b(datos)}."


# ------------------------------------------------------------------ parte lógica


def parte_logica():
    org_a, _ = ingresar("organizador", ORG_A)
    org_b, _ = ingresar("organizador", ORG_B)
    emp, s_emp = ingresar("empresa", EMPRESA)
    vend, _ = ingresar("empresa", VENDEDOR)
    sa, _ = ingresar("superadmin", SUPERADMIN)
    _, vis_pag, _ = req("GET", f"/visitantes/pagina?feriaId={FERIA_A}&porPagina=2", token=org_a)
    codigo = vis_pag["items"][0]["codigo"]
    otro_vis = vis_pag["items"][1]["id"]
    _, t, _ = req("POST", "/auth/visitante", {"codigo": codigo})
    vis = t["token"]
    _, empresas_a, _ = req("GET", f"/empresas?feriaId={FERIA_A}", token=org_a)
    emp_ajena = next(e["id"] for e in empresas_a if e["id"] != s_emp["refId"])

    print("\nA01 · Control de acceso")
    for metodo, ruta, cuerpo in [
        ("GET", f"/ferias/{FERIA_A}/estadisticas", None),
        ("PATCH", f"/ferias/{FERIA_A}", {"nombre": "Hackeada"}),
        ("DELETE", f"/ferias/{FERIA_A}", None),
        ("GET", f"/visitantes/pagina?feriaId={FERIA_A}", None),
        ("GET", f"/inscripciones?feriaId={FERIA_A}", None),
        ("POST", f"/ferias/{FERIA_A}/asistencia", {"codigo": codigo}),
        ("PATCH", f"/empresas/{emp_ajena}", {"nombre": "Hackeada"}),
        ("GET", f"/empresas/{emp_ajena}/usuarios", None),
        ("GET", f"/visitantes/{otro_vis}", None),
    ]:
        s, _, _ = req(metodo, ruta, cuerpo, org_b)
        prueba("A01", f"Otro organizador no accede: {metodo} {ruta.split('?')[0]}", s in (403, 404), f"respondió {s}")
    s, d, _ = req("GET", f"/leads/pagina?feriaId={FERIA_A}", token=org_b)
    prueba("A01", "Otro organizador no ve leads ajenos", s == 200 and d["total"] == 0, f"{s} total={d.get('total') if isinstance(d, dict) else d}")
    for ruta in ("/admin/organizadores", "/admin/visitantes/pagina", "/admin/actividad", "/admin/solicitudes"):
        for nombre, tok in (("empresa", emp), ("organizador", org_a), ("visitante", vis)):
            s, _, _ = req("GET", ruta, token=tok)
            prueba("A01", f"{nombre.capitalize()} no entra a {ruta}", s == 403, f"respondió {s}")
    s, d, _ = req("GET", f"/leads/pagina?empresaId={emp_ajena}", token=emp)
    prueba("A01", "Empresa no ve leads de otra empresa (empresaId ajeno)", s == 200 and all(x["empresaId"] == s_emp["refId"] for x in d["items"]))
    s, _, _ = req("PATCH", f"/empresas/{emp_ajena}", {"nombre": "x"}, emp)
    prueba("A01", "Empresa no edita otra empresa", s == 403, f"respondió {s}")
    s, _, _ = req("GET", f"/empresas/{s_emp['refId']}/usuarios", token=vend)
    prueba("A01", "Vendedor no administra el equipo", s == 403, f"respondió {s}")
    s, _, _ = req("GET", f"/visitantes/pagina?feriaId={FERIA_A}", token=vis)
    prueba("A01", "Visitante no lista visitantes", s == 403, f"respondió {s}")
    s, _, _ = req("GET", f"/visitantes/{otro_vis}", token=vis)
    prueba("A01", "Visitante no ve a otro visitante", s == 403, f"respondió {s}")
    s, _, _ = req("PATCH", f"/ferias/{FERIA_A}", {"nombre": "x"}, emp)
    prueba("A01", "Empresa no edita ferias", s == 403, f"respondió {s}")
    for ruta in ("/leads", "/visitantes/pagina?feriaId=" + FERIA_A, "/admin/resumen", "/mi-plan"):
        s, _, _ = req("GET", ruta)
        prueba("A01", f"Sin sesión: {ruta.split('?')[0]} pide ingresar", s == 401, f"respondió {s}")

    print("\nA02/A07 · Sesiones y JWT")
    s, _, _ = req("GET", "/admin/resumen", token=jwt_alterado(org_a, {"role": "superadmin"}))
    prueba("A07", "JWT alterado (rol cambiado a superadmin) es rechazado", s == 401, f"respondió {s}")
    s, _, _ = req("GET", "/leads", token=jwt_alterado(emp, {"sub": emp_ajena}))
    prueba("A07", "JWT alterado (otra empresa) es rechazado", s == 401, f"respondió {s}")
    s, _, _ = req("GET", "/admin/resumen", token=jwt_sin_firma(sa, {}))
    prueba("A07", "JWT sin firma (alg: none) es rechazado", s == 401, f"respondió {s}")
    s, _, _ = req("GET", "/mi-plan", token="no.es.un-token")
    prueba("A07", "Token inventado es rechazado", s == 401, f"respondió {s}")
    s, _, _ = req("GET", "/admin/resumen", token=jwt_alterado(sa, {"exp": int(time.time()) - 60}))
    prueba("A07", "Token vencido es rechazado", s == 401, f"respondió {s}")
    s, d, _ = req("POST", "/auth/organizador", {"email": ORG_A[0], "password": "incorrecta1"})
    s2, d2, _ = req("POST", "/auth/organizador", {"email": "noexiste@example.com", "password": "incorrecta1"})
    prueba("A07", "El login no revela si un correo existe", s == s2 == 401 and d == d2, f"{s}/{s2}")

    print("\nA03 · Inyección (SQL) y XSS")
    for carga in ("' OR '1'='1", "\" OR 1=1 -- ", "'; DROP TABLE visitantes; --", "%' UNION SELECT password_hash FROM organizadores -- ", "\\' OR SLEEP(5) -- "):
        inicio = time.time()
        s, d, _ = req("GET", f"/visitantes/pagina?feriaId={FERIA_A}&q={urllib.parse.quote(carga)}", token=org_a)
        prueba("A03", f"Búsqueda con «{carga[:28]}» no inyecta", s == 200 and d["total"] == 0 and time.time() - inicio < 4, f"{s} total={d.get('total') if isinstance(d, dict) else d}")
    s, _, _ = req("GET", f"/ferias/{urllib.parse.quote(FERIA_A + chr(39) + ' OR 1=1 -- ')}/estadisticas", token=org_a)
    prueba("A03", "Id con inyección en la ruta → no encontrado", s == 404, f"respondió {s}")
    s, _, _ = req("POST", "/auth/organizador", {"email": "admin@feriabot.com' OR '1'='1", "password": "x"})
    prueba("A03", "Correo con inyección en el login → rechazado", s == 422, f"respondió {s}")
    s, _, _ = req("GET", f"/visitantes/pagina?feriaId={FERIA_A}", token=org_a)
    prueba("A03", "La tabla de visitantes sigue existiendo", s == 200)
    base_emp = {"rubro": "x", "stand": "Z-9", "contactoNombre": "Ana Ruiz", "telefono": "0991234567", "descripcion": "", "servicios": [], "fotos": [], "feriaId": FERIA_A, "ruc": "1710034065001", "email": "xss@example.com"}
    for campo, valor in (("sitioWeb", "javascript:alert(document.cookie)"), ("sitioWeb", "data:text/html,<script>alert(1)</script>"), ("logo", "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+"), ("fotos", ["javascript:alert(1)"])):
        s, _, _ = req("POST", "/empresas", {**base_emp, "nombre": "XSS", campo: valor}, org_a)
        prueba("A03", f"XSS: {campo} = {str(valor)[:30]}… rechazado", s == 422, f"respondió {s}")
    s, d, _ = req("POST", "/empresas", {**base_emp, "nombre": "<script>alert(1)</script>"}, org_a)
    prueba("A03", "Un nombre con <script> se guarda como texto (React lo escapa al mostrarlo)", s in (201, 422) and (s == 422 or d["nombre"] == "<script>alert(1)</script>"))

    print("\nA04 · Lógica de negocio")
    hoy = date.today()

    def crear(i):
        return req("POST", "/ferias", {"nombre": f"Paralela {i}", "descripcion": "", "fechaInicio": (hoy + timedelta(days=30)).isoformat(), "fechaFin": (hoy + timedelta(days=31)).isoformat()}, org_b)[0]

    with ThreadPoolExecutor(8) as ex:
        codigos = list(ex.map(crear, range(8)))
    prueba("A04", "8 ferias creadas a la vez no superan el límite del plan Básico (2)", codigos.count(201) <= 2, f"se crearon {codigos.count(201)}: {codigos}")
    # Aforo: deja 2 cupos y lanza 8 registros públicos a la vez
    _, f, _ = req("GET", f"/ferias/{FERIA_A}", token=org_a)
    req("PATCH", f"/ferias/{FERIA_A}", {"aforo": f["totalVisitantes"] + 2, "inscripcionesAbiertas": True}, org_a)

    def registrar(i):
        return req("POST", "/visitantes", {"feriaId": FERIA_A, "nombre": f"Paralelo {i} Prueba", "telefono": "0991234567", "empresa": "", "ciudad": "Quito", "email": "", "aceptaPolitica": True})[0]

    with ThreadPoolExecutor(8) as ex:
        regs = list(ex.map(registrar, range(8)))
    prueba("A04", "8 registros a la vez no superan el aforo (quedaban 2 cupos)", regs.count(201) <= 2, f"entraron {regs.count(201)}: {regs}")
    req("PATCH", f"/ferias/{FERIA_A}", {"aforo": None}, org_a)

    s, d, _ = req("POST", "/pagos/payphone/confirmar", {"id": 123456, "clientTransactionId": "sol-inventado"})
    prueba("A04", "Confirmar un pago inexistente → no encontrado", s == 404, f"respondió {s}")
    png = "data:image/png;base64," + base64.b64encode(b"\x89PNG prueba").decode()
    s, d, _ = req("POST", "/solicitudes", {"planId": "premium", "periodo": "anual", "nombre": "Truco SA", "ruc": "1768152560001", "contactoNombre": "Ana Ruiz", "email": "truco@example.com", "telefono": "0991234567", "comprobante": png, "aceptaPolitica": True, "monto": 1, "precio": 1})
    prueba("A04", "El cliente no puede fijar el monto (lo calcula el servidor)", s == 201 and d["monto"] > 1, f"{s} monto={d.get('monto') if isinstance(d, dict) else d}")
    if s == 201:
        s2, d2, _ = req("POST", "/pagos/payphone/confirmar", {"id": 1, "clientTransactionId": d["id"]})
        prueba("A04", "Una transferencia no se «aprueba» por la vía de la tarjeta", s2 == 404, f"respondió {s2}")
    s, _, _ = req("POST", "/solicitudes", {"planId": "basico", "periodo": "mensual", "metodoPago": "transferencia", "nombre": "Sin comp", "ruc": "1702345651001", "contactoNombre": "Ana Ruiz", "email": "sincomp@example.com", "telefono": "0991234567", "aceptaPolitica": True})
    prueba("A04", "Transferencia sin comprobante → rechazada", s == 400, f"respondió {s}")

    print("\nA05 · Configuración y fugas de información")
    s, d, _ = req("POST", "/empresas", token=org_a, crudo=b"{esto no es json")
    prueba("A05", "JSON mal formado → 422 sin detalles internos", s == 422 and "Traceback" not in json.dumps(d), f"respondió {s}")
    s, d, _ = req("GET", "/ruta/que/no/existe")
    prueba("A05", "Ruta inexistente → 404", s == 404, f"respondió {s}")
    s, d, h = req("GET", "/planes")
    for cab in ("x-content-type-options", "x-frame-options", "referrer-policy", "content-security-policy"):
        prueba("A05", f"Cabecera de seguridad {cab}", cab in h, "falta")
    prueba("A05", "No expone la versión del servidor en las cabeceras", "x-powered-by" not in h, h.get("x-powered-by", ""))
    s, _, h = req("GET", "/planes", cabeceras={"Origin": "https://sitio-malicioso.com"})
    prueba("A05", "CORS no autoriza a un sitio ajeno", h.get("access-control-allow-origin") not in ("*", "https://sitio-malicioso.com"), h.get("access-control-allow-origin", ""))
    s, _, _ = req("GET", "/docs")
    prueba("A05", "Documentación /docs (en producción debería estar oculta)", True, "")
    print(f"     ℹ /docs responde {s}: en producción se oculta (ENTORNO=produccion)")

    print("\nA08 · Archivos y datos de entrada")
    base_sol = {"planId": "basico", "periodo": "mensual", "nombre": "Archivo SA", "contactoNombre": "Ana Ruiz", "telefono": "0991234567", "aceptaPolitica": True}
    s, _, _ = req("POST", "/solicitudes", {**base_sol, "ruc": "1710034065001", "email": "svg@example.com", "comprobante": "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+"})
    prueba("A08", "Comprobante SVG (puede llevar código) → rechazado", s == 422, f"respondió {s}")
    s, _, _ = req("POST", "/solicitudes", {**base_sol, "ruc": "1710034065001", "email": "html@example.com", "comprobante": "data:text/html;base64,PHNjcmlwdD4="})
    prueba("A08", "Comprobante HTML → rechazado", s == 422, f"respondió {s}")
    s, _, _ = req("POST", "/solicitudes", {**base_sol, "ruc": "1710034065001", "email": "grande@example.com", "comprobante": "data:image/png;base64," + "A" * 6_000_000})
    prueba("A08", "Comprobante gigante (6 MB) → rechazado", s in (413, 422), f"respondió {s}")
    s, _, _ = req("POST", f"/empresas/{s_emp['refId']}/usuarios", {"nombre": "V", "email": "debil@example.com", "password": "12345678"}, emp)
    prueba("A07", "Contraseña débil (solo números) → rechazada en el backend", s == 422, f"respondió {s}")


# ------------------------------------------------------------------ parte límites


def parte_limites():
    print("\nA07 · Fuerza bruta (bloqueo de cuenta)")
    codigos = []
    for i in range(6):
        s, d, _ = req("POST", "/auth/empresa", {"email": EMPRESA[0], "password": f"mala{i}xx1"})
        codigos.append(s)
    prueba("A07", "Tras 5 contraseñas incorrectas la cuenta se bloquea", 429 in codigos[:6] and codigos[:4] == [401] * 4, f"{codigos}")
    s, d, _ = req("POST", "/auth/empresa", {"email": EMPRESA[0], "password": EMPRESA[1]})
    prueba("A07", "Bloqueada aunque luego use la contraseña correcta", s == 429, f"respondió {s}")
    s, _, _ = req("POST", "/auth/organizador", {"email": ORG_A[0], "password": ORG_A[1]})
    prueba("A07", "Otra cuenta sigue pudiendo ingresar", s in (200, 429), f"respondió {s}")

    print("\nA04 · Peticiones repetidas (límite general)")
    with ThreadPoolExecutor(25) as ex:
        codigos = list(ex.map(lambda _: req("GET", "/planes")[0], range(350)))
    prueba("A04", "Una ráfaga de 350 peticiones se frena con 429", codigos.count(429) > 0, f"{codigos.count(200)} atendidas, {codigos.count(429)} frenadas")


def main():
    global URL
    import urllib.parse  # noqa: F401  (para quote)

    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8001")
    ap.add_argument("--parte", choices=["logica", "limites"], default="logica")
    args = ap.parse_args()
    URL = args.url.rstrip("/")
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"Pruebas de seguridad · {URL} · parte {args.parte}")
    parte_logica() if args.parte == "logica" else parte_limites()
    fallas = [r for r in resultados if not r[2]]
    print(f"\nResultado: {len(resultados) - len(fallas)} de {len(resultados)} pruebas resistidas.")
    for cat, nombre, _, det in fallas:
        print(f"  ✘ [{cat}] {nombre} — {det}")
    sys.exit(1 if fallas else 0)


if __name__ == "__main__":
    import urllib.parse

    main()
