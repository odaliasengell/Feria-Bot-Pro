import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import type { Role } from '../types';
import { useAuth } from '../context/AuthContext';

/**
 * Cierre de sesión por inactividad del personal (organizador, empresa y Super Administrador), con aviso 2 minutos
 * antes. El visitante no se cierra: necesita mostrar su QR en la feria, a veces sin conexión.
 *
 * - La actividad (mouse, teclado, toques, scroll) se comparte entre pestañas por localStorage: si trabajas en una,
 *   las otras no te sacan.
 * - Mientras hay actividad, la sesión se renueva en el servidor cada 2 minutos como máximo. Si la persona se va, la
 *   sesión vence también en el servidor (aunque la pestaña quede abierta o alguien copie el token).
 */
export const MINUTOS_INACTIVIDAD: Partial<Record<Role, number>> = { superadmin: 15, organizador: 30, empresa: 30 };
const AVISO_MS = 2 * 60_000;
const RENOVAR_CADA_MS = 2 * 60_000;
const CLAVE_ACTIVIDAD = 'feriabot.ultimaActividad';
const CLAVE_RENOVACION = 'feriabot.ultimaRenovacion';
const EVENTOS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

function leer(clave: string): number {
  try {
    return Number(localStorage.getItem(clave)) || 0;
  } catch {
    return 0;
  }
}
function guardar(clave: string, valor: number): void {
  try {
    localStorage.setItem(clave, String(valor));
  } catch {
    /* sin almacenamiento: cada pestaña lleva su propia cuenta */
  }
}

/** «1:59» */
export function formatoCuenta(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function ControlInactividad({ role }: { role: Role }) {
  const { logout, renovar } = useAuth();
  const limiteMs = (MINUTOS_INACTIVIDAD[role] ?? 0) * 60_000;
  const [restante, setRestante] = useState<number | null>(null);
  const local = useRef(Date.now());
  const avisando = useRef(false);

  const ultima = useCallback(() => Math.max(leer(CLAVE_ACTIVIDAD), local.current), []);

  const marcarActividad = useCallback(() => {
    const ahora = Date.now();
    local.current = ahora;
    guardar(CLAVE_ACTIVIDAD, ahora);
    if (ahora - leer(CLAVE_RENOVACION) > RENOVAR_CADA_MS) {
      guardar(CLAVE_RENOVACION, ahora);
      // Si falla (sin conexión), se reintenta con la próxima actividad; si la sesión ya venció, api.ts cierra.
      renovar().catch(() => guardar(CLAVE_RENOVACION, 0));
    }
  }, [renovar]);

  useEffect(() => {
    if (!limiteMs) return;
    marcarActividad();
    let ultimoEvento = 0;
    const alActuar = () => {
      // Durante el aviso, mover el mouse no basta: hay que elegir «Seguir conectado».
      if (avisando.current) return;
      const ahora = Date.now();
      if (ahora - ultimoEvento < 5_000) return;
      ultimoEvento = ahora;
      marcarActividad();
    };
    EVENTOS.forEach((e) => window.addEventListener(e, alActuar, { passive: true }));
    const reloj = window.setInterval(() => {
      const queda = limiteMs - (Date.now() - ultima());
      if (queda <= 0) {
        window.clearInterval(reloj);
        logout('inactividad');
        return;
      }
      avisando.current = queda <= AVISO_MS;
      setRestante(avisando.current ? queda : null);
    }, 1000);
    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, alActuar));
      window.clearInterval(reloj);
    };
  }, [limiteMs, logout, marcarActividad, ultima]);

  if (restante === null) return null;

  function seguir() {
    avisando.current = false;
    guardar(CLAVE_RENOVACION, 0); // fuerza la renovación ahora
    marcarActividad();
    setRestante(null);
  }

  return (
    <div className="modal-backdrop aviso-inactividad">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="inactividad-titulo" aria-describedby="inactividad-texto">
        <div className="aviso-inactividad-cuerpo">
          <span className="aviso-inactividad-icono">
            <Clock size={26} />
          </span>
          <h2 id="inactividad-titulo">¿Sigues ahí?</h2>
          <p id="inactividad-texto">
            Por seguridad cerraremos tu sesión por inactividad en <b className="aviso-inactividad-cuenta">{formatoCuenta(restante)}</b>.
          </p>
          <div className="aviso-inactividad-acciones">
            <button type="button" className="btn btn-outline" onClick={() => logout()}>
              Cerrar sesión
            </button>
            <button type="button" className="btn btn-primary" onClick={seguir} autoFocus>
              Seguir conectado
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
