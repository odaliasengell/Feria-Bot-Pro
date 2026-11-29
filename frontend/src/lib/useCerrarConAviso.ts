import { useCallback, type RefObject } from 'react';
import { useConfirmarOpcional } from '../context/ConfirmarContext';
import { AVISO_ABANDONAR, descartarCambios, hayCambios } from './cambiosPendientes';

/**
 * Cierre de un diálogo o panel (clic afuera, Esc, la X): si dentro hay un formulario a medio llenar, primero
 * pregunta. Los botones «Cancelar» del propio formulario siguen cerrando sin preguntar: ahí la persona ya decidió.
 */
export function useCerrarConAviso(ref: RefObject<HTMLElement>, onClose: () => void) {
  const confirmar = useConfirmarOpcional();
  return useCallback(async () => {
    const caja = ref.current;
    if (caja && hayCambios(caja)) {
      const salir = confirmar ? await confirmar(AVISO_ABANDONAR) : window.confirm(AVISO_ABANDONAR.mensaje);
      if (!salir) return;
      descartarCambios(caja);
    }
    onClose();
  }, [confirmar, onClose, ref]);
}
