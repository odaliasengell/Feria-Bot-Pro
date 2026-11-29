import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';

/**
 * Guía de desplazamiento, en dos niveles:
 * 1. Contenedores con su propio scroll (diálogos, panel lateral, tablas anchas, pestañas…): se difuminan por el lado
 *    donde hay más contenido (clases `scroll-abajo`, `scroll-arriba`, `scroll-derecha`, `scroll-izquierda`).
 * 2. La página: «Volver arriba» después de bajar bastante. (Que la página sigue se ve porque el contenido
 *    queda cortado en el borde de la pantalla; no hace falta un aviso flotante que tape filas.)
 * Se monta una sola vez; no hay que tocar cada pantalla.
 */

const CONTENEDORES = [
  '.modal',
  '.panel-lateral-cuerpo',
  '.hoja',
  '.table-scroll',
  '.tabs',
  '.seg',
  '.fsel-lista',
  '.af-lista',
  '.import-errores',
  '.qr-code-block',
].join(', ');

const MARGEN = 4;

function marcar(el: Element) {
  const e = el as HTMLElement;
  const vertical = e.scrollHeight - e.clientHeight > MARGEN;
  const horizontal = e.scrollWidth - e.clientWidth > MARGEN;
  const c = e.classList;
  c.toggle('scroll-abajo', vertical && e.scrollTop + e.clientHeight < e.scrollHeight - MARGEN);
  c.toggle('scroll-arriba', vertical && e.scrollTop > MARGEN);
  c.toggle('scroll-derecha', horizontal && e.scrollLeft + e.clientWidth < e.scrollWidth - MARGEN);
  c.toggle('scroll-izquierda', horizontal && e.scrollLeft > MARGEN);
}

/** Marca y sigue a cada contenedor con scroll que aparece en la pantalla. */
function useIndicadoresDeContenedores() {
  useEffect(() => {
    const vistos = new WeakSet<Element>();
    const medidor = new ResizeObserver((entradas) => entradas.forEach((en) => marcar(en.target.closest(CONTENEDORES) ?? en.target)));

    function registrar(raiz: ParentNode) {
      raiz.querySelectorAll(CONTENEDORES).forEach((el) => {
        if (!vistos.has(el)) {
          vistos.add(el);
          medidor.observe(el);
          // Cambia el contenido (filas nuevas, más texto): se vuelve a medir.
          if (el.firstElementChild) medidor.observe(el.firstElementChild);
        }
        marcar(el);
      });
    }

    registrar(document);
    // Agrupado a una vez por cuadro: pantallas con mucho movimiento no disparan miles de mediciones.
    let pendiente = 0;
    const mutaciones = new MutationObserver(() => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(() => {
        pendiente = 0;
        registrar(document);
      });
    });
    mutaciones.observe(document.body, { childList: true, subtree: true });
    const alDesplazar = (ev: Event) => {
      const el = ev.target;
      if (el instanceof Element && el.matches(CONTENEDORES)) marcar(el);
    };
    document.addEventListener('scroll', alDesplazar, true);
    return () => {
      cancelAnimationFrame(pendiente);
      mutaciones.disconnect();
      medidor.disconnect();
      document.removeEventListener('scroll', alDesplazar, true);
    };
  }, []);
}

/** Hay algo encima de la página (diálogo, panel, recorrido): ahí los botones de la página estorban. */
function hayCapaEncima(): boolean {
  return !!document.querySelector('.modal-backdrop, .panel-lateral-fondo, .hoja-fondo, .recorrido');
}

export default function GuiaScroll() {
  useIndicadoresDeContenedores();
  const { pathname } = useLocation();
  const [arriba, setArriba] = useState(false);

  const medir = useCallback(() => {
    setArriba(!hayCapaEncima() && window.scrollY > window.innerHeight * 1.5);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(medir, 300);
    window.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    const medidor = new ResizeObserver(medir);
    medidor.observe(document.body);
    // Abrir o cerrar un diálogo, un panel o el recorrido cambia lo que corresponde mostrar.
    let pendiente = 0;
    const capas = new MutationObserver(() => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(() => {
        pendiente = 0;
        medir();
      });
    });
    capas.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(pendiente);
      window.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
      medidor.disconnect();
      capas.disconnect();
    };
  }, [medir, pathname]);

  const suave = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  return (
    <>
      {arriba && (
        <button
          type="button"
          className="ir-scroll ir-arriba no-print"
          onClick={() => window.scrollTo({ top: 0, behavior: suave() })}
          aria-label="Volver arriba"
          title="Volver arriba"
        >
          <ArrowUp size={18} />
        </button>
      )}
    </>
  );
}
