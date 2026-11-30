import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../services/api';

/**
 * Trabajo sin internet (el wifi de la feria se cae): lo escaneado se guarda en este teléfono y se envía solo cuando
 * vuelve la conexión. Todo queda en localStorage, con una clave por cuenta o por feria.
 */

/** El error es por falta de conexión (no una respuesta del servidor). */
export function esSinConexion(err: unknown): boolean {
  return (err instanceof ApiError && err.status === 0) || (typeof navigator !== 'undefined' && !navigator.onLine);
}

export function leerGuardado<T>(clave: string, porDefecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : porDefecto;
  } catch {
    return porDefecto;
  }
}

export function guardar(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
}

/** Datos de una feria que se borran al cerrar sesión (listas con nombres de visitantes). */
export const PREFIJO_PRIVADO = 'feriabot.sinconexion.lista.';

/** Al cerrar sesión: las listas descargadas para la puerta tienen nombres de visitantes. */
export function borrarListasPrivadas(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIJO_PRIVADO))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* sin almacenamiento */
  }
}

/**
 * Cola de cosas por enviar. `enviar` recibe todo lo pendiente y devuelve lo que hay que conservar (lo que no se pudo
 * enviar por falta de conexión); lo rechazado por el servidor lo informa quien llama y no se reintenta.
 * Se reintenta sola al volver la conexión y cada 20 s mientras quede algo.
 */
export function useCola<T>(clave: string, enviar: (items: T[]) => Promise<T[]>) {
  const [items, setItems] = useState<T[]>(() => leerGuardado<T[]>(clave, []));
  const [enviando, setEnviando] = useState(false);
  const enviarRef = useRef(enviar);
  enviarRef.current = enviar;
  const ocupado = useRef(false);

  const agregar = useCallback(
    (item: T) => {
      const nuevos = [...leerGuardado<T[]>(clave, []), item];
      guardar(clave, nuevos);
      setItems(nuevos);
    },
    [clave],
  );

  const sincronizar = useCallback(async () => {
    const pendientes = leerGuardado<T[]>(clave, []);
    if (!pendientes.length || ocupado.current || !navigator.onLine) return;
    ocupado.current = true;
    setEnviando(true);
    try {
      const quedan = await enviarRef.current(pendientes);
      // Lo agregado mientras se enviaba se conserva.
      const ahora = leerGuardado<T[]>(clave, []);
      const resto = [...quedan, ...ahora.slice(pendientes.length)];
      guardar(clave, resto);
      setItems(resto);
    } catch {
      /* sin conexión todavía: se reintenta luego */
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
  }, [clave]);

  useEffect(() => {
    setItems(leerGuardado<T[]>(clave, []));
    sincronizar();
    const alVolver = () => sincronizar();
    window.addEventListener('online', alVolver);
    const t = window.setInterval(sincronizar, 20_000);
    return () => {
      window.removeEventListener('online', alVolver);
      window.clearInterval(t);
    };
  }, [clave, sincronizar]);

  return { pendientes: items, agregar, sincronizar, enviando };
}
