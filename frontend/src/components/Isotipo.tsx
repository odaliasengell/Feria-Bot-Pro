/**
 * Isotipo de FeriaBot Pro: el marco de escaneo de un QR. Dos formas simples para que se lea igual a 16 px (pestaña
 * del navegador) que a 512 px (ícono de la app). La ilustración anterior se veía como una mancha a tamaño de menú.
 * Los mismos trazos están en public/isotipo.svg (favicon).
 */
export default function Isotipo({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`isotipo ${className}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="11" fill="#0a0e1c" />
      <g fill="none" stroke="#70ffaf" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19v-4a3 3 0 0 1 3-3h4" />
        <path d="M29 12h4a3 3 0 0 1 3 3v4" />
        <path d="M36 29v4a3 3 0 0 1-3 3h-4" />
        <path d="M19 36h-4a3 3 0 0 1-3-3v-4" />
      </g>
      <rect x="19" y="19" width="10" height="10" rx="2" fill="#70ffaf" />
    </svg>
  );
}
