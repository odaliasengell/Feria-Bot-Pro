/**
 * Convierte una respuesta de error del backend en un mensaje que el usuario entienda y le diga qué hacer.
 * El backend ya responde en español cuando el error es de negocio (`detail` como texto); aquí se cubren los
 * casos que llegan sin texto útil: validación de FastAPI (422 con una lista), errores del servidor, etc.
 */

/** Nombre de cada campo tal como lo ve el usuario en los formularios. */
const CAMPOS: Record<string, string> = {
  email: 'correo',
  correo: 'correo',
  password: 'contraseña',
  passwordActual: 'contraseña actual',
  passwordNueva: 'contraseña nueva',
  nombre: 'nombre',
  nombreContacto: 'nombre de contacto',
  telefono: 'teléfono',
  ruc: 'RUC',
  ciudad: 'ciudad',
  empresa: 'empresa',
  cargo: 'cargo',
  codigo: 'código',
  descripcion: 'descripción',
  servicios: 'servicios',
  stand: 'stand',
  rubro: 'rubro',
  lugar: 'lugar',
  fechaInicio: 'fecha de inicio',
  fechaFin: 'fecha de fin',
  aforo: 'aforo',
  mensaje: 'mensaje',
  asunto: 'asunto',
  nota: 'nota',
  web: 'sitio web',
  sitioWeb: 'sitio web',
};

interface ErrorValidacion {
  loc?: (string | number)[];
  type?: string;
  msg?: string;
  ctx?: Record<string, unknown>;
}

function nombreCampo(loc: (string | number)[] | undefined): string | null {
  const ultimo = [...(loc ?? [])].reverse().find((p) => typeof p === 'string' && p !== 'body' && p !== 'query');
  if (typeof ultimo !== 'string') return null;
  return CAMPOS[ultimo] ?? ultimo.replace(/([A-Z])/g, ' $1').toLowerCase();
}

/** Un error de validación de FastAPI/Pydantic, en una frase. */
function fraseValidacion(e: ErrorValidacion): string {
  const campo = nombreCampo(e.loc);
  const el = campo ? `«${campo}»` : 'un dato';
  const ctx = e.ctx ?? {};
  switch (e.type) {
    case 'missing':
      return `Falta completar ${el}.`;
    case 'string_too_short':
      return ctx.min_length === 1 ? `Completa ${el}.` : `${cap(el)} debe tener al menos ${ctx.min_length} caracteres.`;
    case 'string_too_long':
      return `${cap(el)} es demasiado largo (máximo ${ctx.max_length} caracteres).`;
    case 'value_error':
      if (/email/i.test(e.msg ?? '')) return `Revisa ${el}: no parece un correo válido (ejemplo: nombre@empresa.com).`;
      return `Revisa ${el}: ${limpiar(e.msg)}`;
    case 'string_pattern_mismatch':
      return `${cap(el)} no tiene el formato esperado.`;
    case 'int_parsing':
    case 'int_type':
    case 'float_parsing':
      return `${cap(el)} debe ser un número.`;
    case 'greater_than':
    case 'greater_than_equal':
      return `${cap(el)} debe ser mayor${e.type === 'greater_than_equal' ? ' o igual' : ''} a ${ctx.gt ?? ctx.ge}.`;
    case 'less_than':
    case 'less_than_equal':
      return `${cap(el)} debe ser menor${e.type === 'less_than_equal' ? ' o igual' : ''} a ${ctx.lt ?? ctx.le}.`;
    case 'date_from_datetime_parsing':
    case 'date_parsing':
      return `${cap(el)} no es una fecha válida.`;
    case 'url_parsing':
      return `${cap(el)} no es un enlace válido (debe empezar con https://).`;
    default:
      return campo ? `Revisa ${el}.` : 'Revisa los datos del formulario.';
  }
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Quita el prefijo técnico de Pydantic («Value error, …»). */
function limpiar(msg: string | undefined): string {
  return (msg ?? '').replace(/^Value error,\s*/i, '').trim() || 'el valor no es válido.';
}

export const SIN_CONEXION = 'No pudimos conectar con FeriaBot. Revisa tu conexión a internet e inténtalo de nuevo.';

export function mensajeDeError(status: number, detail: unknown): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (status === 422 && Array.isArray(detail) && detail.length > 0) {
    const frases = [...new Set((detail as ErrorValidacion[]).map(fraseValidacion))];
    return frases.slice(0, 3).join(' ');
  }
  if (status === 0) return SIN_CONEXION;
  if (status === 400 || status === 422) return 'Revisa los datos del formulario e inténtalo de nuevo.';
  if (status === 401) return 'Tu sesión terminó. Vuelve a ingresar para continuar.';
  if (status === 403) return 'No tienes permiso para hacer esto con tu cuenta.';
  if (status === 404) return 'No encontramos lo que buscas. Puede que se haya eliminado.';
  if (status === 409) return 'Ya existe un registro con esos datos.';
  if (status === 413) return 'El archivo es demasiado grande. Prueba con uno más liviano.';
  if (status === 429) return 'Hiciste demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.';
  if (status >= 500) return 'Algo falló de nuestro lado. Inténtalo de nuevo en unos minutos.';
  return 'No se pudo completar la acción. Inténtalo de nuevo.';
}
