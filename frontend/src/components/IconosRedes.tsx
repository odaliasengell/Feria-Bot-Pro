import { Facebook, Instagram, Linkedin, type LucideIcon } from 'lucide-react';
import type { DatosContacto } from '../types';

/** Logo de TikTok (la nota musical con su forma propia; lucide no lo trae). Mismo tamaño que los íconos de lucide. */
export function TikTok({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
    </svg>
  );
}

type Icono = LucideIcon | typeof TikTok;

export const REDES: { k: 'instagram' | 'facebook' | 'linkedin' | 'tiktok'; label: string; icon: Icono; ejemplo: string }[] = [
  { k: 'instagram', label: 'Instagram', icon: Instagram, ejemplo: 'https://instagram.com/tuempresa' },
  { k: 'facebook', label: 'Facebook', icon: Facebook, ejemplo: 'https://facebook.com/tuempresa' },
  { k: 'linkedin', label: 'LinkedIn', icon: Linkedin, ejemplo: 'https://linkedin.com/company/tuempresa' },
  { k: 'tiktok', label: 'TikTok', icon: TikTok, ejemplo: 'https://tiktok.com/@tuempresa' },
];

/** Las redes con enlace, en orden. */
export function redesCon(datos: DatosContacto | null | undefined) {
  return datos ? REDES.filter((r) => datos[r.k]).map((r) => ({ ...r, url: datos[r.k] })) : [];
}
