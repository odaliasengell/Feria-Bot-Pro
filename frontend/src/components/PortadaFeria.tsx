import type { ReactNode } from 'react';
import type { RubroFeria } from '../types';
import { iniciales } from '../lib/utils';
import { RUBROS, ciudadDe } from '../lib/ferias';

type Variante = 'tarjeta' | 'detalle' | 'mini';

/**
 * Portada de una feria (16:9). Si no tiene imagen se genera una con el color y el ícono de su rubro, para que cada
 * feria se distinga de un vistazo (antes todas mostraban el mismo recuadro vacío). Si el organizador sube una foto,
 * la foto reemplaza a la portada generada.
 *
 * `conTexto`: escribe el nombre, las fechas y la ciudad sobre la portada (tarjetas del calendario público). Sobre
 * una foto se agrega un degradado para que el texto se lea.
 * `encima`: contenido propio sobre la portada (p. ej. el título del detalle de la feria).
 */
export default function PortadaFeria({
  nombre,
  portada,
  portadaAlt,
  rubro = 'general',
  fechas,
  lugar,
  conTexto = false,
  encima,
  variante = 'tarjeta',
  className = '',
}: {
  nombre: string;
  portada?: string | null;
  portadaAlt?: string;
  rubro?: RubroFeria;
  fechas?: string;
  lugar?: string;
  conTexto?: boolean;
  encima?: ReactNode;
  variante?: Variante;
  className?: string;
}) {
  const r = RUBROS[rubro] ?? RUBROS.general;
  const clases = `portada portada-${variante} ${className}`;
  const ciudad = lugar ? ciudadDe(lugar) : '';
  const texto = conTexto && (
    <div className="portada-texto">
      <strong>{nombre}</strong>
      {(fechas || ciudad) && <span>{[fechas, ciudad].filter(Boolean).join(' · ')}</span>}
    </div>
  );

  if (portada)
    return (
      <div className={`${clases} ${conTexto || encima ? 'portada-con-texto' : ''}`}>
        <img src={portada} alt={portadaAlt?.trim() || `Portada de ${nombre}`} loading="lazy" decoding="async" />
        {texto}
        {encima}
      </div>
    );

  if (variante === 'mini')
    return (
      <div className={`${clases} portada-generada`} style={{ ['--portada-color' as string]: r.color }} aria-hidden="true">
        <span className="portada-iniciales">{iniciales(nombre) || 'FB'}</span>
      </div>
    );

  const Icono = r.icono;
  return (
    <div className={`${clases} portada-generada`} style={{ ['--portada-color' as string]: r.color }} aria-hidden={!encima}>
      <Icono className="portada-icono-fondo" strokeWidth={1.5} aria-hidden="true" />
      {rubro !== 'general' && !encima && <span className="portada-rubro">{r.label}</span>}
      {texto}
      {encima}
    </div>
  );
}
