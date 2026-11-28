import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { PasoRecorrido } from '../lib/guias';

/** Evento para volver a ver el recorrido (lo dispara el botón de la página de Ayuda). */
export const EVENTO_RECORRIDO = 'feriabot:recorrido';

export function verRecorrido(): void {
  window.dispatchEvent(new Event(EVENTO_RECORRIDO));
}

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

/**
 * El elemento a resaltar en cada paso. Un enlace del menú que en el celular quedó dentro de «Más» se señala en ese
 * botón; si no hay nada a la vista, el paso se muestra centrado.
 */
function buscar(ancla: string): { el: Element | null; enMas: boolean } {
  const el = [...document.querySelectorAll(`[data-tour="${CSS.escape(ancla)}"]`)].find(visible) ?? null;
  if (el || !ancla.startsWith('nav-')) return { el, enMas: false };
  const mas = [...document.querySelectorAll('[data-tour="mas"]')].find(visible) ?? null;
  return { el: mas, enMas: !!mas };
}

interface Caja {
  top: number;
  left: number;
  width: number;
  height: number;
}

const MARGEN = 6;
const ANCHO_TARJETA = 340;

/**
 * Recorrido guiado sobre la pantalla real: resalta cada parte y explica para qué sirve. Se cierra con «Omitir», la X o
 * Esc, y se mueve con los botones o con las flechas del teclado.
 */
export default function Recorrido({ pasos, abierto, onCerrar }: { pasos: PasoRecorrido[]; abierto: boolean; onCerrar: () => void }) {
  const [i, setI] = useState(0);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [enMas, setEnMas] = useState(false);
  const [ancho, setAncho] = useState(() => window.innerWidth);
  const [alto, setAlto] = useState(200);
  const tarjeta = useRef<HTMLDivElement>(null);
  const paso = pasos[i];

  useEffect(() => {
    if (abierto) setI(0);
  }, [abierto]);

  const medir = useCallback(() => {
    if (!paso) return;
    setAncho(window.innerWidth);
    if (tarjeta.current) setAlto(tarjeta.current.offsetHeight);
    const { el, enMas: mas } = buscar(paso.ancla);
    setEnMas(mas);
    if (!el) {
      setCaja(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setCaja({ top: r.top - MARGEN, left: r.left - MARGEN, width: r.width + MARGEN * 2, height: r.height + MARGEN * 2 });
  }, [paso]);

  // Al cambiar de paso: llevar el elemento a la vista y medirlo.
  useLayoutEffect(() => {
    if (!abierto || !paso) return;
    const { el } = buscar(paso.ancla);
    const r = el?.getBoundingClientRect();
    if (el && r && (r.top < 70 || r.bottom > window.innerHeight - 90)) {
      el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    medir();
    const t = window.setTimeout(medir, 350);
    return () => window.clearTimeout(t);
  }, [abierto, paso, medir]);

  useEffect(() => {
    if (!abierto) return;
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [abierto, medir]);

  useEffect(() => {
    if (abierto) tarjeta.current?.focus();
  }, [abierto, i]);

  const siguiente = useCallback(() => (i < pasos.length - 1 ? setI(i + 1) : onCerrar()), [i, pasos.length, onCerrar]);
  const anterior = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    if (!abierto) return;
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape') onCerrar();
      else if (e.key === 'ArrowRight') siguiente();
      else if (e.key === 'ArrowLeft') anterior();
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierto, onCerrar, siguiente, anterior]);

  if (!abierto || !paso) return null;

  // Celular: la tarjeta va abajo, sobre la barra. Pantalla ancha: junto al elemento (a la derecha, o debajo/encima).
  const celular = ancho <= 860;
  let estilo: React.CSSProperties | undefined;
  if (!celular && caja) {
    if (caja.left + caja.width + 16 + ANCHO_TARJETA < window.innerWidth) {
      estilo = { top: Math.min(Math.max(12, caja.top), window.innerHeight - alto - 12), left: caja.left + caja.width + 16 };
    } else {
      const debajo = caja.top + caja.height + 12;
      const top = debajo + alto < window.innerHeight ? debajo : Math.max(12, caja.top - alto - 12);
      estilo = { top, left: Math.min(Math.max(12, caja.left), window.innerWidth - ANCHO_TARJETA - 12) };
    }
  }

  return (
    <div className="recorrido" role="dialog" aria-modal="true" aria-labelledby="recorrido-titulo">
      {caja ? (
        <div className="recorrido-foco" style={{ top: caja.top, left: caja.left, width: caja.width, height: caja.height }} aria-hidden="true" />
      ) : (
        <div className="recorrido-fondo" aria-hidden="true" />
      )}
      <div
        ref={tarjeta}
        tabIndex={-1}
        className={`recorrido-tarjeta ${celular ? 'is-abajo' : caja ? '' : 'is-centro'}`}
        style={estilo}
      >
        <div className="recorrido-cabecera">
          <span className="recorrido-paso">
            Paso {i + 1} de {pasos.length}
          </span>
          <button type="button" className="icon-btn" onClick={onCerrar} aria-label="Cerrar el recorrido">
            <X size={17} />
          </button>
        </div>
        <h2 id="recorrido-titulo">{paso.titulo}</h2>
        <p>
          {paso.texto}
          {enMas && <span className="recorrido-nota"> En el celular lo encuentras en «Más».</span>}
        </p>
        <div className="recorrido-puntos" aria-hidden="true">
          {pasos.map((p, n) => (
            <span key={p.ancla + n} className={n === i ? 'is-actual' : n < i ? 'is-hecho' : ''} />
          ))}
        </div>
        <div className="recorrido-acciones">
          {i === 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCerrar}>
              Omitir
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={anterior}>
              <ArrowLeft size={15} /> Atrás
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={siguiente}>
            {i < pasos.length - 1 ? (
              <>
                Siguiente <ArrowRight size={15} />
              </>
            ) : (
              'Entendido'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
