import { useConfirmar } from '../context/ConfirmarContext';
import { mensajeError, useToast } from '../context/ToastContext';

/**
 * Quitar la verificación en dos pasos de otra cuenta (perdió el teléfono y los códigos de respaldo). Pregunta antes,
 * porque cualquiera que sepa la contraseña podría entrar: hay que confirmar por otro medio que es esa persona.
 */
export function useQuitarDosPasos() {
  const confirmar = useConfirmar();
  const toast = useToast();
  return async (nombre: string, quitar: () => Promise<void>, alListo?: () => void) => {
    const ok = await confirmar({
      titulo: 'Quitar la verificación en dos pasos',
      mensaje: (
        <>
          <p>
            <b>{nombre}</b> podrá entrar solo con su contraseña y luego volver a activarla desde «Mi cuenta». Se cierran sus sesiones abiertas.
          </p>
          <p className="muted small">Hazlo solo si confirmaste por teléfono o en persona que de verdad es quien lo pide.</p>
        </>
      ),
      confirmar: 'Quitar verificación',
      peligro: true,
    });
    if (!ok) return;
    try {
      await quitar();
      toast.exito(`Listo: ${nombre} ya puede entrar con su contraseña.`);
      alListo?.();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo quitar la verificación.'));
    }
  };
}
