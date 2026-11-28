import { ChevronDown, MapPinned } from 'lucide-react';
import type { Role } from '../types';
import { GUIAS } from '../lib/guias';

/** Guía de uso de un rol: pasos numerados por momento (antes, durante, después) y preguntas frecuentes. */
export default function GuiaUso({ rol }: { rol: Role }) {
  const g = GUIAS[rol];
  let n = 0;
  return (
    <div className="guia">
      <p className="guia-resumen">{g.resumen}</p>

      <nav className="guia-indice" aria-label="Secciones de la guía">
        {g.secciones.map((s, i) => (
          <a key={s.titulo} href={`#guia-${rol}-${i}`}>
            {s.titulo}
          </a>
        ))}
        <a href={`#guia-${rol}-preguntas`}>Preguntas frecuentes</a>
      </nav>

      {g.secciones.map((s, i) => (
        <section key={s.titulo} id={`guia-${rol}-${i}`} className="guia-seccion">
          <h2>{s.titulo}</h2>
          <ol className="guia-pasos">
            {s.pasos.map((p) => {
              n += 1;
              return (
                <li key={p.titulo}>
                  <span className="guia-num" aria-hidden="true">
                    {n}
                  </span>
                  <div>
                    <strong>{p.titulo}</strong>
                    {p.donde && (
                      <span className="guia-donde">
                        <MapPinned size={13} aria-hidden="true" /> {p.donde}
                      </span>
                    )}
                    <p>{p.texto}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <section id={`guia-${rol}-preguntas`} className="guia-seccion">
        <h2>Preguntas frecuentes</h2>
        <div className="guia-preguntas">
          {g.preguntas.map((q) => (
            <details key={q.p}>
              <summary>
                {q.p}
                <ChevronDown size={17} aria-hidden="true" />
              </summary>
              <p>{q.r}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
