import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

/**
 * «← Volver»: regresa a la página anterior de la app. Si se llegó directo (enlace compartido, QR escaneado con la
 * cámara del celular), no hay página anterior propia y se va a `a`, con su texto.
 */
export default function Volver({ a, texto, className = '' }: { a: string; texto: string; className?: string }) {
  const navigate = useNavigate();
  // React Router guarda en el historial la posición dentro de la app (idx 0 = primera página abierta).
  const hayAnterior = typeof window !== 'undefined' && (window.history.state?.idx ?? 0) > 0;
  return (
    <button type="button" className={`volver no-print ${className}`} onClick={() => (hayAnterior ? navigate(-1) : navigate(a))}>
      <ArrowLeft size={16} /> {hayAnterior ? 'Volver' : texto}
    </button>
  );
}
