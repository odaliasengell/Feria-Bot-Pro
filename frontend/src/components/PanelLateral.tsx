import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useCerrarConAviso } from '../lib/useCerrarConAviso';

/**
 * Panel que se desliza desde la derecha con el detalle de un registro (como Gmail o HubSpot): la tabla queda corta
 * (una línea por fila) y la nota, el historial y los datos completos se ven al hacer clic.
 */
export default function PanelLateral({
  open,
  onClose,
  titulo,
  subtitulo,
  children,
  pie,
}: {
  open: boolean;
  onClose: () => void;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  children: ReactNode;
  /** Acciones fijas al fondo del panel. */
  pie?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Con datos escritos sin guardar dentro, cerrar pregunta antes.
  const cerrar = useCerrarConAviso(ref, onClose);
  useEffect(() => {
    if (!open) return;
    const anterior = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    // Con un diálogo abierto encima (confirmar, renovar…), Esc cierra solo el diálogo, no el panel.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop') && cerrar();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      anterior?.focus?.();
    };
  }, [open, cerrar]);

  if (!open) return null;
  return (
    // Solo un clic en el fondo cierra: los clics dentro de un diálogo abierto desde el panel también «suben» hasta aquí.
    <div className="panel-lateral-fondo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <aside
        ref={ref}
        className="panel-lateral"
        role="dialog"
        aria-modal="true"
        aria-label={typeof titulo === 'string' ? titulo : undefined}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="panel-lateral-cabecera">
          <div className="grow">
            <h2>{titulo}</h2>
            {subtitulo && <div className="panel-lateral-sub">{subtitulo}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={cerrar} aria-label="Cerrar">
            <X size={20} />
          </button>
        </header>
        <div className="panel-lateral-cuerpo">{children}</div>
        {pie && <footer className="panel-lateral-pie">{pie}</footer>}
      </aside>
    </div>
  );
}

/** Fila «etiqueta: valor» dentro del panel. */
export function DatoPanel({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="dato-panel">
      <span>{etiqueta}</span>
      <div>{children}</div>
    </div>
  );
}
