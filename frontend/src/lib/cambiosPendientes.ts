/**
 * Formularios con datos escritos y sin enviar, para avisar antes de perderlos.
 *
 * Funciona solo, sin tocar cada pantalla: al escribir en un `<form>` queda marcado; al enviarlo, o cuando
 * desaparece de la pantalla (diálogo cerrado, página cambiada), deja de contar. Los formularios donde no tiene
 * sentido avisar (ingresar, escribir un código, escanear…) llevan `data-sin-aviso`.
 */

const sucios = new Set<HTMLFormElement>();

function formularioDe(objetivo: EventTarget | null): HTMLFormElement | null {
  if (!(objetivo instanceof HTMLInputElement || objetivo instanceof HTMLTextAreaElement || objetivo instanceof HTMLSelectElement)) return null;
  if (objetivo instanceof HTMLInputElement && (objetivo.type === 'search' || objetivo.readOnly)) return null;
  const form = objetivo.form ?? objetivo.closest('form');
  if (!form || form.closest('[data-sin-aviso]')) return null;
  return form;
}

let iniciado = false;

/** Empieza a vigilar los formularios (una sola vez). */
export function vigilarFormularios() {
  if (iniciado || typeof document === 'undefined') return;
  iniciado = true;
  const alEscribir = (e: Event) => {
    // Los cambios que hace el código (no la persona) no disparan estos eventos: solo cuenta lo escrito.
    if (!e.isTrusted) return;
    const form = formularioDe(e.target);
    if (form) sucios.add(form);
  };
  document.addEventListener('input', alEscribir, true);
  document.addEventListener('change', alEscribir, true);
  document.addEventListener(
    'submit',
    (e) => {
      if (e.target instanceof HTMLFormElement) sucios.delete(e.target);
    },
    true,
  );
}

/** ¿Hay datos escritos sin enviar? Si se indica `dentro`, solo cuenta lo que está dentro de ese elemento. */
export function hayCambios(dentro?: Element | null): boolean {
  for (const form of sucios) {
    if (!form.isConnected) sucios.delete(form);
  }
  if (dentro) return [...sucios].some((f) => dentro.contains(f));
  return sucios.size > 0;
}

/** Se dan por perdidos (la persona decidió salir, o la sesión se cerró). */
export function descartarCambios(dentro?: Element | null) {
  if (!dentro) {
    sucios.clear();
    return;
  }
  for (const form of sucios) {
    if (dentro.contains(form)) sucios.delete(form);
  }
}

export const AVISO_ABANDONAR = {
  titulo: '¿Salir sin guardar?',
  mensaje: 'Escribiste datos que todavía no se guardaron. Si sales ahora, se perderán.',
  confirmar: 'Salir sin guardar',
  cancelar: 'Seguir editando',
  peligro: true,
} as const;
