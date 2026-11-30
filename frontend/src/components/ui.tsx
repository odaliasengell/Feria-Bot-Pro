import { useEffect, useRef, type ReactNode } from 'react';
import { useCerrarConAviso } from '../lib/useCerrarConAviso';
import { AlertCircle, X } from 'lucide-react';
import type { Calificacion } from '../types';
import { CALIFICACIONES, colorDe, iniciales, type Tone } from '../lib/utils';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: string; action?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Indicador: etiqueta en texto gris con su ícono, el número grande y una línea que lo explica. El color se reserva
 * para lo que pide atención (`alerta` en la línea de contexto). Sin dato todavía (`value` null) se muestra «—».
 */
export function StatCard({
  label,
  value,
  icon,
  hint,
  alerta,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  /** @deprecated El color ya no se usa en la etiqueta; se mantiene para no romper llamadas existentes. */
  tone?: Tone;
  hint?: ReactNode;
  /** Parte de la línea de contexto que pide atención (en rojo), p. ej. «1 vencida». */
  alerta?: ReactNode;
}) {
  const vacio = value === null || value === undefined;
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-icon">{icon}</span>
        <span className="stat-label">{label}</span>
      </div>
      <div className={`stat-value ${vacio ? 'is-vacio' : ''}`}>{vacio ? '—' : value}</div>
      {(hint || alerta) && (
        <div className="stat-hint">
          {hint}
          {hint && alerta && ' · '}
          {alerta && <span className="stat-alerta">{alerta}</span>}
        </div>
      )}
    </div>
  );
}

export function Badge({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge tone-${tone}`}>{children}</span>;
}

export function CalificacionBadge({ c }: { c: Calificacion }) {
  const info = CALIFICACIONES[c];
  return <Badge tone={info.tone}>{info.label}</Badge>;
}

export function Avatar({ nombre, src, size = 40, square = false }: { nombre: string; src?: string; size?: number; square?: boolean }) {
  const style = { width: size, height: size, fontSize: size * 0.38, borderRadius: square ? size * 0.28 : '50%' };
  if (src) return <img className="avatar" src={src} alt={nombre} style={{ ...style, objectFit: 'cover' }} />;
  return (
    <span className="avatar" style={{ ...style, background: colorDe(nombre) }}>
      {iniciales(nombre)}
    </span>
  );
}

/** `encabezado`: nivel del título (h1 cuando el estado vacío es todo el contenido de la página, p. ej. «no existe»). */
export function EmptyState({ icon, title, children, encabezado: H = 'h3' }: { icon: ReactNode; title: string; children?: ReactNode; encabezado?: 'h1' | 'h2' | 'h3' }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <H className="empty-titulo">{title}</H>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

export function Loader({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="loader">
      <span className="spinner" /> {label}
    </div>
  );
}

export function Alert({ tone = 'orange', children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`alert tone-${tone}`}>{children}</div>;
}

/** No se pudo cargar algo: el motivo y un botón para reintentar (en vez de mostrar una lista vacía engañosa). */
export function ErrorCarga({ error, onReintentar, titulo = 'No pudimos cargar la información' }: { error: string; onReintentar?: () => void; titulo?: string }) {
  return (
    <div className="error-carga" role="alert">
      <strong>{titulo}</strong>
      <span>{error}</span>
      {onReintentar && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onReintentar}>
          Reintentar
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  className = '',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const fondo = useRef<HTMLDivElement>(null);
  // Si hay datos escritos sin guardar dentro, cerrar (clic afuera, Esc, la X) pregunta antes.
  const cerrar = useCerrarConAviso(fondo, onClose);
  useEffect(() => {
    if (!open) return;
    // Esc cierra solo el diálogo de más arriba (p. ej. la confirmación abierta desde otro diálogo).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const fondos = document.querySelectorAll('.modal-backdrop');
      if (fondos[fondos.length - 1] === fondo.current) cerrar();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, cerrar]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" ref={fondo} onMouseDown={cerrar}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={cerrar} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/**
 * Campo con etiqueta. Con `error` el campo se marca en rojo y el mensaje reemplaza a la ayuda; el input debe llevar
 * `aria-invalid` (el hook useValidacion lo usa para enfocar el primer campo con error).
 */
export function Field({
  label,
  children,
  hint,
  full,
  error,
  opcional,
  className = '',
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  full?: boolean;
  className?: string;
  error?: string | null;
  /** Agrega «(opcional)» a la etiqueta. */
  opcional?: boolean;
}) {
  return (
    <label className={`field ${full ? 'field-full' : ''} ${error ? 'has-error' : ''} ${className}`}>
      <span className="field-label">
        {label}
        {opcional && <span className="field-opcional"> (opcional)</span>}
      </span>
      {children}
      {error ? (
        <span className="field-error" role="alert">
          <AlertCircle size={14} /> {error}
        </span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </label>
  );
}
