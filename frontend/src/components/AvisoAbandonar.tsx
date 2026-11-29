import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { useConfirmar } from '../context/ConfirmarContext';
import { AVISO_ABANDONAR, descartarCambios, hayCambios, vigilarFormularios } from '../lib/cambiosPendientes';

/**
 * Antes de salir de una página con un formulario a medio llenar (logo, menú, «Volver», el botón atrás del
 * navegador, recargar o cerrar la pestaña), pregunta si de verdad quiere perder lo escrito.
 */
export default function AvisoAbandonar() {
  const confirmar = useConfirmar();
  vigilarFormularios();

  // Cambiar solo la búsqueda o el ancla (pestañas, filtros) no saca de la página: no se pregunta.
  const bloqueo = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && hayCambios());

  const actual = useRef(bloqueo);
  actual.current = bloqueo;
  // Una sola pregunta por salida (en desarrollo, React monta los efectos dos veces).
  const preguntando = useRef(false);
  useEffect(() => {
    if (bloqueo.state !== 'blocked' || preguntando.current) return;
    preguntando.current = true;
    confirmar(AVISO_ABANDONAR).then((salir) => {
      preguntando.current = false;
      const b = actual.current;
      if (b.state !== 'blocked') return;
      if (salir) {
        descartarCambios();
        b.proceed();
      } else {
        b.reset();
      }
    });
  }, [bloqueo.state, confirmar]);

  // Recargar o cerrar la pestaña: el navegador muestra su propio aviso (no deja personalizar el texto).
  useEffect(() => {
    const alSalir = (e: BeforeUnloadEvent) => {
      if (!hayCambios()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', alSalir);
    return () => window.removeEventListener('beforeunload', alSalir);
  }, []);

  return null;
}
