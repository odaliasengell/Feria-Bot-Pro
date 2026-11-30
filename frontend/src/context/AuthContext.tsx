import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthRespuesta, Session } from '../types';
import { alExpirarSesion, authApi, setToken } from '../services/api';
import { descartarCambios } from '../lib/cambiosPendientes';
import { borrarListasPrivadas } from '../lib/sinConexion';

const KEY = 'feriabot.auth';
/** Mismo nombre que la caché de la API en vite.config.ts (workbox runtimeCaching). */
const CACHE_API = 'feriabot-api';
/** Por qué se cerró la sesión (lo muestra la página de ingreso). */
export const MOTIVO_SALIDA = 'feriabot.motivoSalida';

/** `inactividad`: la cerró el aviso por inactividad. `vencida`: el servidor ya no aceptó la sesión. */
export type MotivoSalida = 'inactividad' | 'vencida';

interface AuthValue {
  session: Session | null;
  login: (auth: AuthRespuesta) => void;
  logout: (motivo?: MotivoSalida) => void;
  /** Alarga la sesión en el servidor (la persona sigue activa) y guarda el token nuevo. */
  renovar: () => Promise<void>;
  /** Actualiza datos de la sesión guardada (por ejemplo, el nombre tras editar la cuenta). */
  actualizarSesion: (cambios: Partial<Session>) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function leerAuth(): AuthRespuesta | null {
  try {
    const raw = localStorage.getItem(KEY);
    const auth = raw ? (JSON.parse(raw) as AuthRespuesta) : null;
    return auth?.token && auth.session ? auth : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    const auth = leerAuth();
    setToken(auth?.token ?? null);
    return auth?.session ?? null;
  });

  const login = useCallback((auth: AuthRespuesta) => {
    if ('caches' in window && leerAuth()?.session.refId !== auth.session.refId) caches.delete(CACHE_API).catch(() => {});
    localStorage.setItem(KEY, JSON.stringify(auth));
    try {
      sessionStorage.removeItem(MOTIVO_SALIDA);
    } catch {
      /* sin almacenamiento */
    }
    setToken(auth.token);
    setSession(auth.session);
  }, []);

  /** Borra la sesión de este navegador (todas las pestañas lo notan por el evento `storage`). */
  const limpiar = useCallback((motivo?: MotivoSalida) => {
    // Sin sesión ya no se puede guardar nada: no se pregunta «¿salir sin guardar?» al mandar a ingresar.
    descartarCambios();
    // La lista de inscritos descargada para la puerta (nombres de visitantes) no queda en el equipo.
    borrarListasPrivadas();
    localStorage.removeItem(KEY);
    // Las respuestas de la API guardadas para usar sin conexión (PWA) son de esta cuenta: se borran.
    if ('caches' in window) caches.delete(CACHE_API).catch(() => {});
    try {
      if (motivo) sessionStorage.setItem(MOTIVO_SALIDA, motivo);
    } catch {
      /* sin almacenamiento */
    }
    setToken(null);
    setSession(null);
  }, []);

  const logout = useCallback(
    (motivo?: MotivoSalida) => {
      // Se cierra también en el servidor: el token deja de servir aunque alguien lo haya copiado. Si ya venció no
      // hace falta avisar. `pedir` arma la cabecera con el token antes de que `limpiar` lo borre.
      if (motivo !== 'vencida' && leerAuth()) authApi.salir(motivo).catch(() => {});
      limpiar(motivo);
    },
    [limpiar],
  );

  const renovar = useCallback(async () => {
    const auth = leerAuth();
    if (!auth) return;
    const nueva = await authApi.renovar();
    const guardada = { token: nueva.token, session: { ...auth.session, ...nueva.session } };
    localStorage.setItem(KEY, JSON.stringify(guardada));
    setToken(guardada.token);
  }, []);

  const actualizarSesion = useCallback((cambios: Partial<Session>) => {
    const auth = leerAuth();
    if (!auth) return;
    const nueva = { ...auth, session: { ...auth.session, ...cambios } };
    localStorage.setItem(KEY, JSON.stringify(nueva));
    setSession(nueva.session);
  }, []);

  // Si el backend rechaza el token (vencido o cerrado), se cierra la sesión y las rutas protegidas mandan a /ingresar.
  useEffect(() => alExpirarSesion(() => limpiar('vencida')), [limpiar]);

  // Otras pestañas: si en una se cierra la sesión, se cierra en todas; si en una se renueva, las demás usan el
  // token nuevo.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const auth = leerAuth();
      setToken(auth?.token ?? null);
      setSession((actual) => (auth ? (actual?.refId === auth.session.refId ? actual : auth.session) : null));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({ session, login, logout, renovar, actualizarSesion }),
    [session, login, logout, renovar, actualizarSesion],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
