import { useEffect, useState } from 'react';
import type { DatosContacto } from '../types';
import { contactoApi } from '../services/api';

let cache: Promise<DatosContacto> | null = null;

/** Datos de contacto de la web (una sola petición aunque los usen el pie y la página de Contacto). */
export function useContacto(): DatosContacto | null {
  const [datos, setDatos] = useState<DatosContacto | null>(null);
  useEffect(() => {
    let vivo = true;
    cache ??= contactoApi.datos().catch((e) => {
      cache = null;
      throw e;
    });
    cache.then((d) => vivo && setDatos(d)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  return datos;
}

/** Vuelve a pedir los datos (después de que el Super Administrador los cambie). */
export function olvidarContacto(): void {
  cache = null;
}

/** «0991234567» o «+593 99 123 4567» → «593991234567» para wa.me (Ecuador por defecto). */
export function numeroWhatsapp(telefono: string): string {
  const d = telefono.replace(/\D/g, '');
  if (d.startsWith('593')) return d;
  if (d.startsWith('0')) return `593${d.slice(1)}`;
  return d;
}
