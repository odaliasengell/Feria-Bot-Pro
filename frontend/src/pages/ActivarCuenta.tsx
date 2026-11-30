import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, KeyRound } from 'lucide-react';
import Isotipo from '../components/Isotipo';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../services/api';
import { rutaPanel } from '../lib/utils';
import { useAsync } from '../lib/useAsync';
import { Alert, Field, Loader } from '../components/ui';
import PasswordInput from '../components/PasswordInput';
import { mensajeError, useToast } from '../context/ToastContext';
import { errorConfirmacion, errorPassword } from '../lib/validacion';
import { usePagina } from '../lib/seo';
import { useValidacion } from '../lib/useValidacion';

/**
 * /activar?token=…: la empresa llega desde el correo de invitación y crea su propia contraseña (nadie más la
 * conoce). El enlace vence en 7 días y sirve una sola vez; al terminar queda dentro de su panel.
 */
export default function ActivarCuenta() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  usePagina({ titulo: 'Crear tu contraseña', noIndex: true });

  const { data: info, cargando, error: errorEnlace } = useAsync(() => (token ? authApi.verInvitacion(token) : Promise.reject(new Error('Falta el enlace.'))), [token]);
  const [password, setPassword] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const v = useValidacion({ password: errorPassword(password), confirmar: errorConfirmacion(password, confirmar) });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      const auth = await authApi.activarInvitacion(token, password);
      login(auth);
      toast.exito('¡Listo! Tu contraseña quedó creada.');
      navigate(rutaPanel(auth.session.role), { replace: true });
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear la contraseña.'));
      setEnviando(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-side">
        <Link to="/" className="brand">
          <Isotipo size={36} />
          <span>
            FeriaBot <b>Pro</b>
          </span>
        </Link>
        {info?.rol === 'superadmin' ? (
          <div>
            <h2>Bienvenido al equipo.</h2>
            <p>Crea tu contraseña para entrar al panel de administración de FeriaBot Pro.</p>
          </div>
        ) : info?.rol === 'organizador' ? (
          <div>
            <h2>Tu feria, lista para empezar.</h2>
            <p>Crea tu contraseña para entrar a tu panel: crearás tus ferias, cargarás las empresas y abrirás el registro.</p>
          </div>
        ) : (
          <div>
            <h2>Tu stand, listo para recibir contactos.</h2>
            <p>Crea tu contraseña para entrar a tu panel: completarás tu ficha y escanearás a los visitantes.</p>
          </div>
        )}
        <small>Solo tú conocerás esta contraseña. Nadie más la ve, tampoco el equipo de FeriaBot Pro.</small>
      </div>

      <main className="auth-main">
        <h1>
          <KeyRound size={26} /> Crea tu contraseña
        </h1>

        {cargando && !info ? (
          <Loader />
        ) : !info ? (
          <div className="stack">
            <Alert tone="orange">{mensajeError(errorEnlace, 'Este enlace no es válido.')}</Alert>
            <p className="muted">
              Si ya creaste tu contraseña, <Link to="/ingresar">ingresa aquí</Link>. Si la olvidaste, usa «¿Olvidaste tu contraseña?» al
              ingresar y te enviaremos un código a tu correo.
            </p>
          </div>
        ) : (
          <>
            <p className="muted">
              <b>{info.empresa}</b> · {info.feria}
              <br />
              Entrarás con el correo <b>{info.email}</b>.
            </p>
            <form className="auth-form" onSubmit={enviar} noValidate>
              <Field label="Contraseña" error={v.error('password')}>
                <PasswordInput value={password} onChange={setPassword} onBlur={v.tocar('password')} invalid={!!v.error('password')} autoComplete="new-password" mostrarFuerza autoFocus />
              </Field>
              <Field label="Repite la contraseña" error={confirmar && password !== confirmar ? 'Las contraseñas no coinciden.' : v.error('confirmar')}>
                <PasswordInput
                  value={confirmar}
                  onChange={setConfirmar}
                  onBlur={v.tocar('confirmar')}
                  invalid={!!v.error('confirmar') || (!!confirmar && password !== confirmar)}
                  autoComplete="new-password"
                />
              </Field>
              {/* Para que el navegador guarde la contraseña con el correo correcto. */}
              <input type="email" value={info.email} autoComplete="username" readOnly hidden />
              {error && <Alert tone="orange">{error}</Alert>}
              <button className="btn btn-primary btn-lg btn-block" disabled={enviando}>
                {enviando ? 'Creando…' : 'Crear contraseña y entrar'} <ArrowRight size={18} />
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
