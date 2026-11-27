import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, X } from 'lucide-react';

export interface Paso {
  ok: boolean;
  titulo: string;
  /** Por qué importa o qué hacer, en una línea. */
  detalle: string;
  link: string;
  accion: string;
}

/**
 * Guía de primeros pasos: qué hacer, en orden, con lo ya hecho marcado. Desaparece sola cuando todo está listo y
 * se puede ocultar (se recuerda en este navegador con `clave`).
 */
export default function PrimerosPasos({ titulo, pasos, clave }: { titulo: string; pasos: Paso[]; clave: string }) {
  const [oculta, setOculta] = useState(() => {
    try {
      return localStorage.getItem(clave) === '1';
    } catch {
      return false;
    }
  });
  const hechos = pasos.filter((p) => p.ok).length;
  if (oculta || hechos === pasos.length) return null;
  const siguiente = pasos.findIndex((p) => !p.ok);

  function ocultar() {
    try {
      localStorage.setItem(clave, '1');
    } catch {
      /* sin almacenamiento: se oculta solo en esta visita */
    }
    setOculta(true);
  }

  return (
    <section className="pasos" aria-label={titulo}>
      <div className="pasos-cabecera">
        <div>
          <h2>{titulo}</h2>
          <p className="muted small">
            {hechos} de {pasos.length} listos
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={ocultar} aria-label="Ocultar la guía" title="Ocultar la guía">
          <X size={18} />
        </button>
      </div>
      <div className="pasos-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechos}>
        <span style={{ width: `${(hechos / pasos.length) * 100}%` }} />
      </div>
      <ol className="pasos-lista">
        {pasos.map((p, i) => (
          <li key={p.titulo} className={p.ok ? 'is-ok' : i === siguiente ? 'is-siguiente' : ''}>
            <span className="pasos-num" aria-hidden="true">
              {p.ok ? <Check size={15} /> : i + 1}
            </span>
            <div className="pasos-texto">
              <strong>{p.titulo}</strong>
              <span className="muted small">{p.ok ? 'Listo.' : p.detalle}</span>
            </div>
            {!p.ok && (
              <Link to={p.link} className={`btn btn-sm ${i === siguiente ? 'btn-primary' : 'btn-outline'}`}>
                {p.accion} <ArrowRight size={14} />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
