import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { CameraOff, Pause } from 'lucide-react';

interface Props {
  /** Se llama una vez por cada lectura; el escáner queda en pausa hasta que `activo` vuelva a true. */
  onResult: (texto: string) => void;
  activo: boolean;
  /** Qué hacer si no hay cámara (por defecto: escribir el código en el campo de arriba). */
  sinCamara?: string;
}

/**
 * La cámara se enciende una sola vez al entrar y se queda quieta: entre una lectura y la siguiente solo se pausa
 * (queda la última imagen) y se reanuda al instante. Antes se apagaba y volvía a encender en cada lectura: tardaba
 * y la caja parpadeaba.
 */
export default function QRScanner({ onResult, activo, sinCamara = 'Escribe el código de la tarjeta en el campo de arriba.' }: Props) {
  const elId = 'qr-' + useId().replace(/:/g, '');
  const cb = useRef(onResult);
  cb.current = onResult;
  const activoRef = useRef(activo);
  activoRef.current = activo;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [lista, setLista] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Encender la cámara (una vez).
  useEffect(() => {
    const scanner = new Html5Qrcode(elId, false);
    let vivo = true;
    const inicio = scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (w, h) => {
            const s = Math.floor(Math.min(w, h) * 0.72);
            return { width: s, height: s };
          },
        },
        (texto) => {
          // Una lectura por vez: se pausa de inmediato y la pantalla decide cuándo seguir (`activo`).
          if (!activoRef.current || scanner.getState() !== Html5QrcodeScannerState.SCANNING) return;
          try {
            scanner.pause(true);
          } catch {
            /* ya en pausa */
          }
          navigator.vibrate?.(60);
          cb.current(texto);
        },
        () => {},
      )
      .then(() => {
        if (!vivo) return true;
        scannerRef.current = scanner;
        setLista(true);
        if (!activoRef.current) scanner.pause(true);
        return true;
      })
      .catch((e: unknown) => {
        const msg = String(e);
        if (vivo)
          setError(
            !window.isSecureContext
              ? 'La cámara solo funciona con HTTPS o en localhost.'
              : /NotAllowed|Permission/i.test(msg)
                ? 'Permiso de cámara denegado. Actívalo en el navegador.'
                : 'No se encontró una cámara disponible.',
          );
        return false;
      });

    return () => {
      vivo = false;
      scannerRef.current = null;
      inicio.then(async (iniciado) => {
        try {
          if (iniciado && scanner.getState() !== Html5QrcodeScannerState.NOT_STARTED) await scanner.stop();
          scanner.clear();
        } catch {
          /* ya detenido */
        }
      });
    };
  }, [elId]);

  // Pausar / reanudar sin apagar la cámara.
  useEffect(() => {
    const scanner = scannerRef.current;
    if (!scanner || !lista) return;
    try {
      const estado = scanner.getState();
      if (activo && estado === Html5QrcodeScannerState.PAUSED) scanner.resume();
      else if (!activo && estado === Html5QrcodeScannerState.SCANNING) scanner.pause(true);
    } catch {
      /* cambio de estado ya hecho */
    }
  }, [activo, lista]);

  return (
    <div className={`scanner ${error ? 'is-sin-camara' : ''} ${!activo && lista ? 'is-pausa' : ''}`}>
      <div id={elId} className="scanner-video" />
      {activo && !error && (
        <div className="scanner-overlay" aria-hidden>
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />
          <span className="scan-line" />
        </div>
      )}
      {!activo && !error && (
        <div className="scanner-pausa" aria-hidden>
          <Pause size={18} /> En pausa
        </div>
      )}
      {error && (
        <div className="scanner-placeholder">
          <CameraOff size={28} />
          <p>{error}</p>
          <small>{sinCamara}</small>
        </div>
      )}
    </div>
  );
}
