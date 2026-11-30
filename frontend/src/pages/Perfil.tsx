import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Laptop, Mail, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { Alert, Avatar, Field, PageHeader } from '../components/ui';
import PasswordInput from '../components/PasswordInput';
import MiPlanTarjeta from '../components/MiPlanTarjeta';
import DosPasosCuenta from '../components/DosPasosCuenta';
import { mensajeError, useToast } from '../context/ToastContext';
import { errorConfirmacion, errorEmail, errorPassword } from '../lib/validacion';
import { useValidacion } from '../lib/useValidacion';
import { ROL_LABEL, fechaHora } from '../lib/utils';

/**
 * «Mi cuenta» del organizador, la empresa (o su vendedor) y el Super Administrador: quién eres, con qué correo
 * ingresas, la contraseña y las sesiones abiertas. Cada ajuste muestra su valor y se abre solo al cambiarlo.
 */
export default function Perfil() {
  const { session } = useAuth();
  const { data: cuenta, setData, recargar } = useAsync(() => authApi.cuenta(), []);
  const [abierto, setAbierto] = useState<'correo' | 'password' | null>(null);
  const rol = session?.role ?? 'organizador';
  const nombre = session?.usuarioNombre ?? session?.nombre ?? '';

  return (
    <>
      <PageHeader title="Mi cuenta" subtitle="Tus datos de acceso y la seguridad de tu cuenta." />
      <div className="cuenta-pagina">
        <section className="cuenta-cabecera" aria-label="Tu cuenta">
          <Avatar nombre={nombre || '?'} size={56} />
          <div className="cuenta-cabecera-texto">
            <h2>{nombre}</h2>
            <span className="muted">
              {session?.usuarioNombre ? `Vendedor de ${session.nombre}` : ROL_LABEL[rol]}
              {cuenta?.email && <> · {cuenta.email}</>}
            </span>
          </div>
        </section>

        {rol === 'organizador' && <MiPlanTarjeta />}

        <section className="ajustes" aria-labelledby="ajustes-titulo">
          <h2 id="ajustes-titulo" className="ajustes-titulo">
            Acceso y seguridad
          </h2>

          <Ajuste
            icono={<Mail size={18} />}
            titulo="Correo de ingreso"
            valor={cuenta?.email ?? '…'}
            abierto={abierto === 'correo'}
            onAbrir={() => setAbierto('correo')}
          >
            <CambiarCorreo
              actual={cuenta?.email}
              onListo={(email) => {
                if (cuenta) setData({ ...cuenta, email });
                setAbierto(null);
              }}
              onCancelar={() => setAbierto(null)}
            />
          </Ajuste>

          <Ajuste
            icono={<KeyRound size={18} />}
            titulo="Contraseña"
            valor="••••••••••"
            detalle="Al cambiarla se cierra tu cuenta en los demás equipos."
            abierto={abierto === 'password'}
            onAbrir={() => setAbierto('password')}
          >
            <CambiarPassword
              onListo={() => {
                setAbierto(null);
                recargar();
              }}
              onCancelar={() => setAbierto(null)}
            />
          </Ajuste>

          {cuenta && <DosPasosCuenta activa={cuenta.dosPasos} respaldos={cuenta.respaldosRestantes} onCambio={recargar} />}

          <Sesiones otras={cuenta?.otrasSesiones ?? 0} desde={cuenta?.sesionDesde ?? null} onCerradas={recargar} />
        </section>

        {rol === 'empresa' && (
          <Link to="/empresa/ficha" className="cuenta-enlace">
            <Store size={18} />
            <span>
              <b>Datos de tu stand</b>
              <span className="muted small">Nombre, logo, descripción y contacto que ven los visitantes se editan en «Mi ficha».</span>
            </span>
          </Link>
        )}
      </div>
    </>
  );
}

/** Una fila de ajustes: qué es, su valor actual y «Cambiar», que abre el formulario debajo. */
function Ajuste({
  icono,
  titulo,
  valor,
  detalle,
  abierto,
  onAbrir,
  children,
}: {
  icono: ReactNode;
  titulo: string;
  valor: ReactNode;
  detalle?: string;
  abierto: boolean;
  onAbrir: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`ajuste ${abierto ? 'is-abierto' : ''}`}>
      <div className="ajuste-fila">
        <span className="ajuste-icono" aria-hidden="true">
          {icono}
        </span>
        <div className="ajuste-texto">
          <strong>{titulo}</strong>
          <span className="ajuste-valor">{valor}</span>
          {detalle && <span className="muted small">{detalle}</span>}
        </div>
        {!abierto && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onAbrir}>
            Cambiar
          </button>
        )}
      </div>
      {abierto && <div className="ajuste-form">{children}</div>}
    </div>
  );
}

function Sesiones({ otras, desde, onCerradas }: { otras: number; desde: string | null; onCerradas: () => void }) {
  const [cerrando, setCerrando] = useState(false);
  const toast = useToast();

  async function cerrar() {
    setCerrando(true);
    try {
      await authApi.cerrarOtras();
      toast.exito('Listo: cerramos tu cuenta en los demás equipos.');
      onCerradas();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudieron cerrar las otras sesiones.'));
    } finally {
      setCerrando(false);
    }
  }

  return (
    <div className="ajuste">
      <div className="ajuste-fila">
        <span className="ajuste-icono" aria-hidden="true">
          <Laptop size={18} />
        </span>
        <div className="ajuste-texto">
          <strong>Sesiones abiertas</strong>
          <span className="ajuste-valor">
            {otras === 0 ? 'Solo en este equipo' : `Este equipo y ${otras} más`}
          </span>
          <span className="muted small">
            {desde ? `Entraste en este equipo el ${fechaHora(desde)}.` : 'Tu sesión se cierra sola tras un rato sin actividad.'}
            {otras > 0 && ' Si no reconoces alguna, cierra las demás y cambia tu contraseña.'}
          </span>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={cerrar} disabled={cerrando || otras === 0}>
          {cerrando ? 'Cerrando…' : 'Cerrar las demás'}
        </button>
      </div>
    </div>
  );
}

function CambiarPassword({ onListo, onCancelar }: { onListo: () => void; onCancelar: () => void }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const v = useValidacion({
    actual: actual ? null : 'Escribe tu contraseña actual.',
    nueva: errorPassword(nueva) ?? (nueva === actual ? 'La nueva contraseña debe ser distinta de la actual.' : null),
    repetir: errorConfirmacion(nueva, repetir),
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      await authApi.cambiarPassword(actual, nueva);
      toast.exito('Contraseña actualizada. Úsala la próxima vez que ingreses.');
      onListo();
    } catch (err) {
      setError(mensajeError(err, 'No se pudo cambiar la contraseña'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="stack" onSubmit={enviar} noValidate>
      <Field label="Contraseña actual" error={v.error('actual')}>
        <PasswordInput value={actual} onChange={setActual} onBlur={v.tocar('actual')} invalid={!!v.error('actual')} autoComplete="current-password" autoFocus />
      </Field>
      <div className="form-grid">
        <Field label="Nueva contraseña" error={v.error('nueva')}>
          <PasswordInput value={nueva} onChange={setNueva} onBlur={v.tocar('nueva')} invalid={!!v.error('nueva')} autoComplete="new-password" mostrarFuerza />
        </Field>
        <Field label="Repite la nueva contraseña" error={repetir && nueva !== repetir ? 'Las contraseñas no coinciden.' : v.error('repetir')}>
          <PasswordInput value={repetir} onChange={setRepetir} onBlur={v.tocar('repetir')} invalid={!!v.error('repetir') || (!!repetir && nueva !== repetir)} autoComplete="new-password" />
        </Field>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="row-gap">
        <button className="btn btn-primary" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function CambiarCorreo({ actual, onListo, onCancelar }: { actual?: string; onListo: (email: string) => void; onCancelar: () => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  const nuevo = email.trim().toLowerCase();
  const v = useValidacion({
    email: errorEmail(email) ?? (actual && nuevo === actual ? 'Ese ya es tu correo de ingreso.' : null),
    password: password ? null : 'Confirma con tu contraseña.',
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      // El backend devuelve una sesión nueva: se guarda para seguir conectado con el correo nuevo.
      login(await authApi.cambiarCorreo(nuevo, password));
      toast.exito(`Correo actualizado: ahora ingresas con ${nuevo}.`);
      onListo(nuevo);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo cambiar el correo'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="stack" onSubmit={enviar} noValidate>
      <div className="form-grid">
        <Field label="Correo nuevo" error={v.error('email')}>
          <input
            className="input"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={v.tocar('email')}
            aria-invalid={!!v.error('email')}
            maxLength={150}
            autoComplete="email"
            placeholder="nuevo@correo.com"
            autoFocus
          />
        </Field>
        <Field label="Tu contraseña" hint="Para confirmar que eres tú." error={v.error('password')}>
          <PasswordInput value={password} onChange={setPassword} onBlur={v.tocar('password')} invalid={!!v.error('password')} autoComplete="current-password" />
        </Field>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="row-gap">
        <button className="btn btn-primary" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar correo'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
