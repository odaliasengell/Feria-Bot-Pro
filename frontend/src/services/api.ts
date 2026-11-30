/**
 * Capa de datos del frontend: llama al backend FastAPI en `VITE_API_URL`.
 *
 * Si `VITE_API_URL` está vacío se usa el mismo host desde el que se abrió la app, puerto 8000.
 * El token de sesión se envía como `Authorization: Bearer <token>`.
 */
import type {
  RespuestaIngreso,
  AsistenciaRespuesta,
  AuthRespuesta,
  Calificacion,
  DocumentoLegal,
  Empresa,
  EstadoFeria,
  EstadoLead,
  EstadisticasFeria,
  DatosContacto,
  MensajeContacto,
  NuevoMensajeContacto,
  PaginaMensajes,
  CanalRegistro,
  Feria,
  FeriaPublica,
  Inscripcion,
  Lead,
  LeadDetalle,
  NuevaEmpresa,
  NuevaFeria,
  NuevoVisitante,
  DatosOrganizador,
  MiPlan,
  OrganizadorAdmin,
  CambiosPlan,
  Plan,
  PlanAdmin,
  ResumenAdmin,
  RolEquipo,
  SuperAdminUsuario,
  DatosTransferencia,
  EstadoSolicitud,
  NuevaSolicitud,
  SolicitudCreada,
  MetodosPago,
  ResultadoPago,
  SolicitudPlan,
  Aceptacion,
  Actividad,
  FeriaAdmin,
  Pagina,
  VisitanteAdminDetalle,
  VisitanteAdminFila,
  PaginaLeads,
  PaginaLeadsPorVisitante,
  PaginaVisitantes,
  ResultadoImportacion,
  MiCuenta,
  Session,
  UsuarioEmpresa,
  SlugLegal,
  Visitante,
  VistaDetalle,
  VistaFicha,
} from '../types';

import { SIN_CONEXION, mensajeDeError } from '../lib/mensajesError';

// Sin VITE_API_URL se usa el mismo host del navegador. Fuera del navegador (pruebas en Node) no hay `window`.
const API_URL = (
  import.meta.env.VITE_API_URL ||
  (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:8000` : 'http://localhost:8000')
).replace(/\/$/, '');

let token: string | null = null;
let alExpirar: (() => void) | null = null;

export function setToken(t: string | null): void {
  token = t;
}

/** Se llama cuando el backend rechaza el token (vencido o inválido). */
export function alExpirarSesion(fn: () => void): () => void {
  alExpirar = fn;
  return () => {
    if (alExpirar === fn) alExpirar = null;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Query = Record<string, string | undefined>;

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown, query?: Query): Promise<T> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v) params.set(k, v);
  const qs = params.toString();
  const url = API_URL + ruta + (qs ? `?${qs}` : '');

  const headers: Record<string, string> = {};
  // Con FormData (subida de archivos) el navegador pone el Content-Type multipart con su boundary.
  const esFormulario = cuerpo instanceof FormData;
  if (cuerpo !== undefined && !esFormulario) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, { method: metodo, headers, body: cuerpo === undefined ? undefined : esFormulario ? cuerpo : JSON.stringify(cuerpo) });
  } catch {
    throw new ApiError(SIN_CONEXION, 0);
  }

  if (res.status === 204) return undefined as T;
  const datos = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) alExpirar?.();
    throw new ApiError(mensajeDeError(res.status, datos?.detail), res.status);
  }
  return datos as T;
}

/**
 * Descarga un archivo autenticado: fetch con el token, se lee como blob y se guarda con el nombre que envía
 * el backend en Content-Disposition (o `nombrePorDefecto`).
 */
async function descargar(ruta: string, query: Query, nombrePorDefecto: string): Promise<void> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
  const qs = params.toString();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(API_URL + ruta + (qs ? `?${qs}` : ''), { headers });
  } catch {
    throw new ApiError(SIN_CONEXION, 0);
  }
  if (!res.ok) {
    if (res.status === 401 && token) alExpirar?.();
    const datos = await res.json().catch(() => null);
    throw new ApiError(mensajeDeError(res.status, datos?.detail), res.status);
  }

  const disp = res.headers.get('Content-Disposition') ?? '';
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disp);
  const simple = /filename="?([^";]+)"?/i.exec(disp);
  const nombre = utf8 ? decodeURIComponent(utf8[1]) : simple ? simple[1] : nombrePorDefecto;

  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Para los `obtener`/`buscar`: un 404 se devuelve como `null`, igual que antes. */
async function oNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/* ------------------------------------------------------------------ */

export type RolConPassword = 'empresa' | 'organizador' | 'superadmin';

export const authApi = {
  organizador: (email: string, password: string) => pedir<RespuestaIngreso>('POST', '/auth/organizador', { email, password }),
  empresa: (email: string, password: string) => pedir<RespuestaIngreso>('POST', '/auth/empresa', { email, password }),
  /** Equipo de FeriaBot Pro. */
  superadmin: (email: string, password: string) => pedir<RespuestaIngreso>('POST', '/auth/superadmin', { email, password }),
  /** Segundo paso del ingreso: el código de la app autenticadora (o uno de respaldo). */
  dosPasos: (desafio: string, codigo: string) => pedir<AuthRespuesta>('POST', '/auth/2fa', { desafio, codigo }),
  /** Verificación en dos pasos desde Mi cuenta. */
  dosPasosIniciar: (password: string) => pedir<{ secreto: string; uri: string }>('POST', '/auth/2fa/iniciar', { password }),
  dosPasosActivar: (codigo: string) => pedir<{ codigos: string[] }>('POST', '/auth/2fa/activar', { codigo }),
  dosPasosRespaldo: (password: string) => pedir<{ codigos: string[] }>('POST', '/auth/2fa/respaldo', { password }),
  dosPasosDesactivar: (password: string) => pedir<void>('POST', '/auth/2fa/desactivar', { password }),
  /** Ingreso con el código de la tarjeta o el contenido del QR. */
  visitante: (codigo: string) => pedir<AuthRespuesta>('POST', '/auth/visitante', { codigo }),
  /** Envía un código de 6 dígitos al correo, para registrarse o para ingresar. */
  /** `empresaWeb` es el campo trampa del formulario: siempre vacío para una persona. */
  /** `confirmar`: quien entró con el código de su tarjeta confirma su correo para editar su cuenta. */
  enviarCodigo: (email: string, proposito: 'registro' | 'ingreso' | 'confirmar', empresaWeb = '') =>
    pedir<{ email: string; minutos: number }>('POST', '/auth/enviar-codigo', { email, proposito, empresaWeb }),
  /** Ingreso del visitante con su correo y el código recibido. */
  visitanteCorreo: (email: string, codigo: string) => pedir<AuthRespuesta>('POST', '/auth/visitante/correo', { email, codigo }),
  /** Olvidé mi contraseña: envía un código al correo (responde igual aunque la cuenta no exista). */
  recuperarEnviarCodigo: (email: string, role: RolConPassword) =>
    pedir<{ email: string; minutos: number }>('POST', '/auth/recuperar/enviar-codigo', { email, role }),
  /** Cambia la contraseña con el código recibido y devuelve la sesión iniciada. */
  recuperarCambiar: (email: string, role: RolConPassword, codigo: string, password: string) =>
    pedir<RespuestaIngreso>('POST', '/auth/recuperar/cambiar', { email, role, codigo, password }),
  yo: () => pedir<Session>('GET', '/auth/me'),
  /** Alarga la sesión mientras la persona está activa (el personal se cierra tras unos minutos sin actividad). */
  renovar: () => pedir<AuthRespuesta>('POST', '/auth/renovar'),
  /** Cierra la sesión también en el servidor: el token deja de servir. */
  salir: (motivo?: string) => pedir<void>('POST', '/auth/salir', undefined, { motivo }),
  /** Organizador o empresa: cambia la contraseña confirmando la actual (204). */
  cambiarPassword: (passwordActual: string, passwordNueva: string) =>
    pedir<void>('POST', '/auth/cambiar-password', { passwordActual, passwordNueva }),
  /** Organizador o empresa: cambia el correo de ingreso confirmando la contraseña. Devuelve una sesión nueva para `login()`. */
  cambiarCorreo: (email: string, password: string) => pedir<AuthRespuesta>('POST', '/auth/cambiar-correo', { email, password }),
  /** Personal: correo de ingreso y sesiones abiertas en otros equipos. */
  cuenta: () => pedir<MiCuenta>('GET', '/auth/cuenta'),
  /** Enlace de invitación de una empresa: a quién pertenece y crear la contraseña (deja la sesión iniciada). */
  verInvitacion: (token: string) =>
    pedir<{ rol: 'empresa' | 'organizador' | 'superadmin'; empresa: string; email: string; feria: string }>('GET', '/auth/invitacion', undefined, { token }),
  activarInvitacion: (token: string, password: string) => pedir<AuthRespuesta>('POST', '/auth/invitacion', { token, password }),
  /** Personal: cierra la cuenta en los demás equipos (esta sesión sigue). */
  cerrarOtras: () => pedir<void>('POST', '/auth/cerrar-otras'),
};

export const feriasApi = {
  /**
   * `activas`: solo las que aceptan inscripciones (las que ve el registro de visitantes).
   * `estado`: solo las próximas, en curso o finalizadas (página pública /ferias). Es público, no requiere sesión.
   */
  listar: (activas = false, estado?: EstadoFeria) =>
    pedir<Feria[]>('GET', '/ferias', undefined, { activas: activas ? 'true' : undefined, estado }),

  obtener: (id: string) => oNull(pedir<Feria>('GET', `/ferias/${encodeURIComponent(id)}`)),

  /** Organizador: solo sus ferias (su panel). */
  mias: () => pedir<Feria[]>('GET', '/ferias', undefined, { mias: 'true' }),

  /** Público: la feria con sus empresas (logo, nombre, rubro y stand). `null` si no existe. */
  obtenerPublica: (id: string) => oNull(pedir<FeriaPublica>('GET', `/ferias/${encodeURIComponent(id)}/publica`)),

  crear: (data: NuevaFeria) => pedir<Feria>('POST', '/ferias', data),

  actualizar: (id: string, cambios: Partial<NuevaFeria>) => pedir<Feria>('PATCH', `/ferias/${encodeURIComponent(id)}`, cambios),

  /** Nueva edición: copia descripción, lugar y aforo con otro nombre y fechas (las empresas no se copian). */
  duplicar: (id: string, datos: { nombre: string; fechaInicio: string; fechaFin: string }) =>
    pedir<Feria>('POST', `/ferias/${encodeURIComponent(id)}/duplicar`, datos),

  /** Organizador: cifras de la feria para los gráficos del resumen. */
  estadisticas: (feriaId: string) => pedir<EstadisticasFeria>('GET', `/ferias/${encodeURIComponent(feriaId)}/estadisticas`),

  /** Control de acceso: registra la entrada del visitante (código de la tarjeta o contenido del QR). */
  registrarAsistencia: (feriaId: string, codigo: string) =>
    pedir<AsistenciaRespuesta>('POST', `/ferias/${encodeURIComponent(feriaId)}/asistencia`, { codigo }),
  /** Para la puerta sin internet: inscritos (código, nombre, empresa) y si ya entraron. */
  listaAcceso: (feriaId: string) =>
    pedir<{ codigo: string; nombre: string; empresa?: string | null; asistioEn?: string | null }[]>('GET', `/ferias/${encodeURIComponent(feriaId)}/acceso/lista`),
  /** Entradas registradas sin conexión, con la hora real del escaneo. */
  asistenciaLote: (feriaId: string, entradas: { codigo: string; en: string }[]) =>
    pedir<{ registradas: number; yaRegistradas: number; noEncontradas: string[] }>('POST', `/ferias/${encodeURIComponent(feriaId)}/asistencia/lote`, { entradas }),

  /** Borra también sus empresas, leads e inscripciones. Las cuentas de visitante se conservan. */
  /** `borrarVisitantes`: borra también las cuentas de quienes solo estaban inscritos en esta feria. */
  eliminar: (id: string, borrarVisitantes = false) =>
    pedir<{ visitantesBorrados: number }>('DELETE', `/ferias/${encodeURIComponent(id)}`, undefined, { borrarVisitantes: borrarVisitantes ? 'true' : undefined }),

  /** Carteles de la feria (un QR por medio de difusión) con cuántos inscritos trajo cada uno. */
  canales: (feriaId: string) => pedir<CanalRegistro[]>('GET', `/ferias/${encodeURIComponent(feriaId)}/canales`),
  crearCanal: (feriaId: string, nombre: string) =>
    pedir<CanalRegistro>('POST', `/ferias/${encodeURIComponent(feriaId)}/canales`, { nombre }),
  /** Si ya trajo inscritos se retira: su QR deja de contar, pero sus números quedan en las estadísticas. */
  eliminarCanal: (feriaId: string, canalId: string) =>
    pedir<void>('DELETE', `/ferias/${encodeURIComponent(feriaId)}/canales/${encodeURIComponent(canalId)}`),
};

export const inscripcionesApi = {
  /** El visitante recibe solo las suyas. */
  listar: (filtro: { visitanteId?: string; feriaId?: string } = {}) => pedir<Inscripcion[]>('GET', '/inscripciones', undefined, filtro),

  /** El visitante se inscribe a otra feria con su cuenta (el organizador indica `visitanteId`). */
  inscribir: (feriaId: string, visitanteId?: string, canal?: string | null) =>
    pedir<Inscripcion>('POST', '/inscripciones', { feriaId, visitanteId, canal: canal || undefined }),

  /** Organizador: quita al visitante de la feria (y sus leads en ella). */
  quitar: (feriaId: string, visitanteId: string) =>
    pedir<void>('DELETE', `/inscripciones/${encodeURIComponent(feriaId)}/${encodeURIComponent(visitanteId)}`),
};

/** `password` asigna o cambia la contraseña con la que la empresa entra a su panel. */

export const empresasApi = {
  listar: (feriaId?: string) => pedir<Empresa[]>('GET', '/empresas', undefined, { feriaId }),

  obtener: (id: string) => oNull(pedir<Empresa>('GET', `/empresas/${encodeURIComponent(id)}`)),

  crear: (data: NuevaEmpresa) => pedir<Empresa>('POST', '/empresas', data),

  /** Envía a la empresa el enlace para crear su contraseña (vence en 7 días). */
  invitar: (id: string) => pedir<void>('POST', `/empresas/${encodeURIComponent(id)}/invitacion`),
  /** Organizador: la empresa perdió su teléfono y sus códigos de respaldo. */
  quitarDosPasos: (id: string) => pedir<void>('DELETE', `/empresas/${encodeURIComponent(id)}/dos-pasos`),

  actualizar: (id: string, cambios: Partial<Omit<NuevaEmpresa, 'feriaId'>>) =>
    pedir<Empresa>('PATCH', `/empresas/${encodeURIComponent(id)}`, cambios),

  eliminar: (id: string) => pedir<void>('DELETE', `/empresas/${encodeURIComponent(id)}`),

  /** Descarga la plantilla .xlsx para la carga masiva. */
  descargarPlantilla: () => descargar('/empresas/plantilla', {}, 'plantilla-empresas.xlsx'),

  /** Carga masiva: crea las empresas válidas del Excel en la feria e informa las filas con errores. */
  importar: (feriaId: string, archivo: File) => {
    const datos = new FormData();
    datos.append('archivo', archivo);
    return pedir<ResultadoImportacion>('POST', '/empresas/importar', datos, { feriaId });
  },

  /** Equipo de la empresa (solo la cuenta principal o el organizador). */
  usuarios: (empresaId: string) => pedir<UsuarioEmpresa[]>('GET', `/empresas/${encodeURIComponent(empresaId)}/usuarios`),

  agregarUsuario: (empresaId: string, datos: { nombre: string; email: string; password: string }) =>
    pedir<UsuarioEmpresa>('POST', `/empresas/${encodeURIComponent(empresaId)}/usuarios`, datos),

  /** Sus leads se conservan con su nombre en `registradoPor`. */
  quitarUsuario: (empresaId: string, usuarioId: string) =>
    pedir<void>('DELETE', `/empresas/${encodeURIComponent(empresaId)}/usuarios/${encodeURIComponent(usuarioId)}`),
};

export const visitantesApi = {
  /** Con `feriaId`, solo los inscritos en esa feria. */
  listar: (feriaId?: string) => pedir<Visitante[]>('GET', '/visitantes', undefined, { feriaId }),

  /** Inscritos de una feria de a una página; la búsqueda y el filtro de asistencia los hace el servidor. */
  pagina: (feriaId: string, opciones: { q?: string; asistio?: boolean; pagina: number; porPagina: number }) =>
    pedir<PaginaVisitantes>('GET', '/visitantes/pagina', undefined, {
      feriaId,
      q: opciones.q?.trim(),
      asistio: opciones.asistio === undefined ? undefined : String(opciones.asistio),
      pagina: String(opciones.pagina),
      porPagina: String(opciones.porPagina),
    }),

  obtener: (id: string) => oNull(pedir<Visitante>('GET', `/visitantes/${encodeURIComponent(id)}`)),

  /** Busca por código de tarjeta o por correo. */
  buscar: (codigoOEmail: string) => oNull(pedir<Visitante>('GET', '/visitantes/buscar', undefined, { q: codigoOEmail.trim() })),

  /**
   * Crea la cuenta y la inscribe en `feriaId`. En el registro público con correo hace falta el código enviado con
   * `authApi.enviarCodigo`. Siempre envía `aceptaPolitica: true`: llámalo solo con la casilla de la política
   * de privacidad y tratamiento de datos marcada (el backend responde 400 sin ella). Si el organizador usa un correo que ya tiene cuenta, se inscribe esa cuenta.
   */
  crear: (feriaId: string, data: NuevoVisitante, codigoVerificacion?: string, empresaWeb = '', canal?: string | null) =>
    pedir<Visitante & { acceso?: AuthRespuesta | null }>('POST', '/visitantes', { ...data, feriaId, aceptaPolitica: true, codigoVerificacion, empresaWeb, canal: canal || undefined }),

  eliminar: (id: string) => pedir<void>('DELETE', `/visitantes/${encodeURIComponent(id)}`),
};

/** Datos que el visitante puede editar de su cuenta (el correo se cambia aparte, con código). */
export type CambiosMiCuenta = Partial<Pick<Visitante, 'nombre' | 'telefono' | 'empresa' | 'ciudad'>>;

/** «Mi cuenta» del visitante con sesión iniciada. */
/** Constancias que guarda el backend (Registros del Super Administrador). */
export const registrosApi = {
  /** Exportación a Excel hecha en el navegador: qué y cuántas filas. */
  exportacion: (que: string, filas: number) => pedir<void>('POST', '/registros/exportacion', { que: que.slice(0, 120), filas }),
};

export const miCuentaApi = {
  actualizar: (cambios: CambiosMiCuenta) => pedir<Visitante>('PATCH', '/visitantes/me', cambios),

  /** Paso 1 del cambio de correo: envía un código de 6 dígitos al correo nuevo. */
  enviarCodigoCorreo: (email: string) => pedir<void>('POST', '/visitantes/me/correo/enviar-codigo', { email }),

  /** Paso 2: confirma el correo nuevo con el código recibido. */
  cambiarCorreo: (email: string, codigo: string) => pedir<Visitante>('POST', '/visitantes/me/correo', { email, codigo }),

  /** Borra la cuenta con sus inscripciones, leads y vistas. */
  borrar: () => pedir<void>('DELETE', '/visitantes/me'),
};

export const leadsApi = {
  listar: (filtro: { empresaId?: string; visitanteId?: string; feriaId?: string } = {}) =>
    pedir<LeadDetalle[]>('GET', '/leads', undefined, filtro),

  /** Leads de a una página con búsqueda y filtros en el servidor (organizador: por feria; empresa: los suyos). */
  pagina: (filtro: FiltroLeads & { pagina: number; porPagina: number }) =>
    pedir<PaginaLeads>('GET', '/leads/pagina', undefined, {
      feriaId: filtro.feriaId,
      empresaId: filtro.empresaId,
      q: filtro.q?.trim(),
      calificacion: filtro.calificacion,
      estado: filtro.estado,
      pagina: String(filtro.pagina),
      porPagina: String(filtro.porPagina),
    }),

  /** Organizador: una fila por visitante con las empresas que lo registraron. */
  porVisitante: (filtro: FiltroLeads & { feriaId: string; pagina: number; porPagina: number }) =>
    pedir<PaginaLeadsPorVisitante>('GET', '/leads/por-visitante', undefined, {
      feriaId: filtro.feriaId,
      empresaId: filtro.empresaId,
      q: filtro.q?.trim(),
      calificacion: filtro.calificacion,
      estado: filtro.estado,
      pagina: String(filtro.pagina),
      porPagina: String(filtro.porPagina),
    }),

  obtener: (empresaId: string, visitanteId: string) =>
    oNull(pedir<Lead>('GET', `/leads/${encodeURIComponent(empresaId)}/${encodeURIComponent(visitanteId)}`)),

  /** Seguimiento: nuevo, contactado, cotizado o cerrado. */
  cambiarEstado: (leadId: string, estado: EstadoLead) =>
    pedir<LeadDetalle>('PATCH', `/leads/${encodeURIComponent(leadId)}/estado`, { estado }),

  /** Descarga los leads en Excel (.xlsx), con el mismo alcance por rol que `listar`. */
  exportarExcel: (filtro: { feriaId?: string; empresaId?: string } = {}) => descargar('/leads/exportar', filtro, 'leads.xlsx'),

  /** Una empresa guarda (o actualiza) la calificación de un visitante escaneado. */
  guardar: (empresaId: string, visitanteId: string, calificacion: Calificacion, nota: string) =>
    pedir<LeadDetalle>('PUT', '/leads', { empresaId, visitanteId, calificacion, nota }),
  /** Contactos guardados sin conexión (solo con el código de la tarjeta), al volver internet. */
  sinConexion: (leads: { codigo: string; calificacion: Calificacion; nota: string; en: string }[]) =>
    pedir<{ codigo: string; ok: boolean; nombre?: string | null; error?: string | null }[]>('POST', '/leads/sin-conexion', { leads }),
};

export interface FiltroLeads {
  feriaId?: string;
  empresaId?: string;
  q?: string;
  calificacion?: Calificacion | '';
  estado?: EstadoLead | '';
}

/** Junta todas las páginas (para exportar a Excel lo que coincide con la búsqueda). */
export async function todasLasPaginas<T>(cargar: (pagina: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const primera = await cargar(1);
  const items = [...primera.items];
  for (let p = 2; items.length < primera.total; p++) {
    const r = await cargar(p);
    if (!r.items.length) break;
    items.push(...r.items);
  }
  return items;
}

export const vistasApi = {
  /** El visitante abrió la ficha de una empresa escaneando el QR del stand. */
  registrar: (visitanteId: string, empresaId: string) => pedir<VistaFicha>('POST', '/vistas', { visitanteId, empresaId }),

  listar: (filtro: { visitanteId?: string; empresaId?: string; feriaId?: string } = {}) =>
    pedir<VistaDetalle[]>('GET', '/vistas', undefined, filtro),
};

/** Panel del Super Administrador. */
export const adminApi = {
  planes: () => pedir<PlanAdmin[]>('GET', '/admin/planes'),
  /** Precios, límites, descripción o visibilidad en la página principal. */
  actualizarPlan: (id: string, cambios: CambiosPlan) => pedir<PlanAdmin>('PATCH', `/admin/planes/${encodeURIComponent(id)}`, cambios),
  resumen: () => pedir<ResumenAdmin>('GET', '/admin/resumen'),
  organizadores: () => pedir<OrganizadorAdmin[]>('GET', '/admin/organizadores'),
  /** Crea la cuenta y le envía su acceso por correo. */
  crearOrganizador: (datos: DatosOrganizador) => pedir<OrganizadorAdmin>('POST', '/admin/organizadores', datos),
  /** Ficha, plan, vigencia o suspender/reactivar (`activo`). La contraseña la crea el organizador con su enlace. */
  actualizarOrganizador: (id: string, cambios: Partial<DatosOrganizador>) =>
    pedir<OrganizadorAdmin>('PATCH', `/admin/organizadores/${encodeURIComponent(id)}`, cambios),
  /** Envía al organizador el enlace para crear su contraseña (vence en 7 días). */
  invitarOrganizador: (id: string) => pedir<void>('POST', `/admin/organizadores/${encodeURIComponent(id)}/invitacion`),
  /** Perdió el teléfono y sus códigos de respaldo: vuelve a entrar solo con su contraseña. */
  quitarDosPasosOrganizador: (id: string) => pedir<void>('DELETE', `/admin/organizadores/${encodeURIComponent(id)}/dos-pasos`),
  /** Sin ferias, directo. Con ferias: la cuenta debe estar suspendida y `confirmar` = su nombre. */
  eliminarOrganizador: (id: string, confirmar = '', borrarVisitantes = true) =>
    pedir<{ visitantesBorrados: number }>('DELETE', `/admin/organizadores/${encodeURIComponent(id)}`, undefined, {
      confirmar: confirmar || undefined,
      borrarVisitantes: borrarVisitantes ? 'true' : 'false',
    }),
  usuarios: () => pedir<SuperAdminUsuario[]>('GET', '/admin/usuarios'),
  crearUsuario: (datos: { nombre: string; email: string; rol: RolEquipo }) => pedir<SuperAdminUsuario>('POST', '/admin/usuarios', datos),
  cambiarRolUsuario: (id: string, rol: RolEquipo) => pedir<SuperAdminUsuario>('PATCH', `/admin/usuarios/${encodeURIComponent(id)}`, { rol }),
  invitarUsuario: (id: string) => pedir<void>('POST', `/admin/usuarios/${encodeURIComponent(id)}/invitacion`),
  quitarDosPasosUsuario: (id: string) => pedir<void>('DELETE', `/admin/usuarios/${encodeURIComponent(id)}/dos-pasos`),
  eliminarUsuario: (id: string) => pedir<void>('DELETE', `/admin/usuarios/${encodeURIComponent(id)}`),
  guardarTransferencia: (datos: DatosTransferencia) => pedir<DatosTransferencia>('PUT', '/admin/pago/transferencia', datos),
  solicitudes: (estado?: EstadoSolicitud) => pedir<SolicitudPlan[]>('GET', '/admin/solicitudes', undefined, { estado }),
  solicitudesPendientes: () => pedir<number>('GET', '/admin/solicitudes/pendientes'),
  /** Mensajes del formulario de Contacto (con cuántos faltan por leer). */
  mensajes: (pagina = 1, porPagina = 25, archivados = false) =>
    pedir<PaginaMensajes>('GET', '/admin/contacto/mensajes', undefined, {
      pagina: String(pagina),
      porPagina: String(porPagina),
      archivados: archivados ? 'true' : undefined,
    }),
  /** Leído, respondido o archivado (los que vengan). */
  marcarMensaje: (id: string, cambios: { leido?: boolean; respondido?: boolean; archivado?: boolean }) =>
    pedir<MensajeContacto>('PATCH', `/admin/contacto/mensajes/${encodeURIComponent(id)}`, cambios),
  eliminarMensaje: (id: string) => pedir<void>('DELETE', `/admin/contacto/mensajes/${encodeURIComponent(id)}`),
  guardarContacto: (datos: DatosContacto) => pedir<DatosContacto>('PUT', '/admin/contacto/datos', datos),
  comprobante: (id: string) => pedir<{ comprobante: string | null }>('GET', `/admin/solicitudes/${encodeURIComponent(id)}/comprobante`),
  /** Pago confirmado: crea la cuenta del organizador y le envía su acceso. */
  aprobarSolicitud: (id: string) => pedir<OrganizadorAdmin>('POST', `/admin/solicitudes/${encodeURIComponent(id)}/aprobar`),
  /** Todas las ferias de todos los organizadores (sin portada; para editar se pide la feria completa). */
  ferias: () => pedir<FeriaAdmin[]>('GET', '/admin/ferias'),
  /** Visitantes de toda la plataforma (abrir la ficha de uno queda en el registro de actividad). */
  visitantes: (opciones: { q?: string; pagina: number; porPagina: number }) =>
    pedir<Pagina<VisitanteAdminFila>>('GET', '/admin/visitantes/pagina', undefined, {
      q: opciones.q?.trim(),
      pagina: String(opciones.pagina),
      porPagina: String(opciones.porPagina),
    }),
  visitante: (id: string) => pedir<VisitanteAdminDetalle>('GET', `/admin/visitantes/${encodeURIComponent(id)}`),
  actividad: (opciones: { q?: string; accion?: string; pagina: number; porPagina: number }) =>
    pedir<Pagina<Actividad>>('GET', '/admin/actividad', undefined, {
      q: opciones.q?.trim(),
      accion: opciones.accion,
      pagina: String(opciones.pagina),
      porPagina: String(opciones.porPagina),
    }),
  aceptaciones: (opciones: { q?: string; origen?: string; pagina: number; porPagina: number }) =>
    pedir<Pagina<Aceptacion>>('GET', '/admin/aceptaciones', undefined, {
      q: opciones.q?.trim(),
      origen: opciones.origen,
      pagina: String(opciones.pagina),
      porPagina: String(opciones.porPagina),
    }),
  rechazarSolicitud: (id: string, motivo: string) =>
    pedir<SolicitudPlan>('POST', `/admin/solicitudes/${encodeURIComponent(id)}/rechazar`, { motivo }),
};

/** Público: planes visibles con sus precios (página principal) y contratación por transferencia. */
/** Contacto comercial: datos públicos y formulario de la web. */
export const contactoApi = {
  datos: () => pedir<DatosContacto>('GET', '/contacto/datos'),
  enviar: (datos: NuevoMensajeContacto, empresaWeb = '') =>
    pedir<{ ok: boolean }>('POST', '/contacto', { ...datos, aceptaPolitica: true, empresaWeb }),
};

export const planesApi = {
  listar: () => pedir<Plan[]>('GET', '/planes'),
  /** Cuenta bancaria donde se transfiere. */
  transferencia: () => pedir<DatosTransferencia>('GET', '/pago/transferencia'),
  /** Formas de pago activas (la tarjeta, si PayPhone está configurado). */
  metodos: () => pedir<MetodosPago>('GET', '/pago/metodos'),
  /** Al volver de PayPhone: el backend confirma el pago con PayPhone y, si está aprobado, crea la cuenta. */
  confirmarPago: (id: number, clientTransactionId: string) =>
    pedir<ResultadoPago>('POST', '/pagos/payphone/confirmar', { id, clientTransactionId }),
  /** Transferencia: queda pendiente hasta que un encargado la apruebe. Tarjeta: devuelve `pagoUrl` de PayPhone. */
  solicitar: (datos: NuevaSolicitud) => pedir<SolicitudCreada>('POST', '/solicitudes', datos),
};

/** El organizador: su plan, límites y uso. */
export const miPlanApi = {
  obtener: () => pedir<MiPlan>('GET', '/mi-plan'),
};


export const politicaApi = {
  /** Versión vigente de la política de privacidad y tratamiento de datos. */
  version: () => pedir<{ version: string }>('GET', '/politica'),
};

export const legalApi = {
  /** Texto estático de la política de privacidad o del tratamiento de datos (LOPDP). */
  obtener: (slug: SlugLegal) => pedir<DocumentoLegal>('GET', `/legal/${slug}`),
};
