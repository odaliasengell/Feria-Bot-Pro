import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Mail, Trash2, UserRound } from 'lucide-react';
import type { Visitante } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { authApi, miCuentaApi, visitantesApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { codigoVigente, olvidarCodigo, recordarCodigo } from '../../lib/codigoEnviado';
import { Alert, Avatar, Card, Field, Loader, Modal, PageHeader } from '../../components/ui';
import CodigoCorreo from '../../components/CodigoCorreo';
import { mensajeError, useToast } from '../../context/ToastContext';
import { errorEmail, errorNombre, errorTelefono } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';

/** «Mi cuenta» del visitante: editar datos, cambiar el correo con código y borrar la cuenta. */
export default function VisitanteCuenta() {
  const { session } = useAuth();
  const { data: visitante, cargando, error, setData } = useAsync(() => visitantesApi.obtener(session!.refId!), [session?.refId]);

  return (
    <>
      <PageHeader title="Mi cuenta" subtitle="Tus datos de contacto son los que reciben las empresas que escanean tu QR." />
      {cargando && !visitante ? (
        <Loader />
      ) : error || !visitante ? (
        <Alert>{error ?? 'No encontramos tu cuenta.'}</Alert>
      ) : (
        <div className="cuenta-pagina">
          <section className="cuenta-cabecera" aria-label="Tu cuenta">
            <Avatar nombre={visitante.nombre} size={56} />
            <div className="cuenta-cabecera-texto">
              <h2>{visitante.nombre}</h2>
              <span className="muted">
                Visitante · tarjeta <span className="code">{visitante.codigo}</span>
              </span>
            </div>
          </section>
          {session?.verificado === false && visitante.email ? (
            <ConfirmarCorreo email={visitante.email} />
          ) : (
            <>
              <DatosPersonales visitante={visitante} onGuardado={setData} />
              <section className="ajustes" aria-labelledby="acceso-titulo">
                <h2 id="acceso-titulo" className="ajustes-titulo">
                  Acceso
                </h2>
                <CambioCorreo visitante={visitante} onCambiado={setData} />
              </section>
              <BorrarCuenta />
            </>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Entró solo con el código de su tarjeta (que va impreso y cualquiera puede ver): para editar o borrar la cuenta
 * primero confirma que es suyo el correo, con un código que le enviamos.
 */
function ConfirmarCorreo({ email }: { email: string }) {
  const { login } = useAuth();
  const toast = useToast();
  const [enviado, setEnviado] = useState(() => codigoVigente('confirmar', email));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    setEnviando(true);
    setError(null);
    try {
      const r = await authApi.enviarCodigo(email, 'confirmar');
      recordarCodigo('confirmar', email, r.minutos);
      setEnviado(true);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo enviar el código.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card title="Confirma que eres tú">
      <p className="muted">
        Entraste con el código de tu tarjeta. Puedes ver tu tarjeta y tu historial, pero para <b>editar o borrar tu cuenta</b>{' '}
        necesitamos confirmar que eres el dueño del correo <b>{email}</b>.
      </p>
      {enviado ? (
        <CodigoCorreo
          email={email}
          textoBoton="Confirmar"
          onVerificar={async (codigo) => {
            login(await authApi.visitanteCorreo(email, codigo));
            olvidarCodigo('confirmar', email);
            toast.exito('Listo: ya puedes editar tu cuenta.');
          }}
          onReenviar={async () => {
            const r = await authApi.enviarCodigo(email, 'confirmar');
            recordarCodigo('confirmar', email, r.minutos);
          }}
        />
      ) : (
        <>
          {error && <Alert>{error}</Alert>}
          <button type="button" className="btn btn-primary" onClick={enviar} disabled={enviando}>
            <Mail size={16} /> {enviando ? 'Enviando…' : 'Enviarme un código'}
          </button>
        </>
      )}
    </Card>
  );
}

function DatosPersonales({ visitante, onGuardado }: { visitante: Visitante; onGuardado: (v: Visitante) => void }) {
  const { actualizarSesion } = useAuth();
  const inicial = { nombre: visitante.nombre, telefono: visitante.telefono, empresa: visitante.empresa, ciudad: visitante.ciudad };
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const cambios = Object.fromEntries(
    Object.entries(form).filter(([k, v]) => v.trim() !== inicial[k as keyof typeof inicial]),
  ) as Partial<typeof form>;
  const hayCambios = Object.keys(cambios).length > 0;
  const toast = useToast();
  const v = useValidacion({
    nombre: errorNombre(form.nombre),
    telefono: errorTelefono(form.telefono, false),
    ciudad: errorNombre(form.ciudad, { campo: 'La ciudad', requerido: false, max: 100 }),
    empresa: form.empresa.trim().length > 150 ? 'La empresa admite hasta 150 caracteres.' : null,
  });
  const props = (k: Parameters<typeof v.error>[0]) => ({ onBlur: v.tocar(k), 'aria-invalid': !!v.error(k) });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setGuardado(false);
    setForm({ ...form, [k]: e.target.value });
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      const actualizado = await miCuentaApi.actualizar(cambios);
      onGuardado(actualizado);
      setForm({ nombre: actualizado.nombre, telefono: actualizado.telefono, empresa: actualizado.empresa, ciudad: actualizado.ciudad });
      actualizarSesion({ nombre: actualizado.nombre });
      setGuardado(true);
      toast.exito('Tus datos se guardaron.');
    } catch (err) {
      setError(mensajeError(err, 'No se pudieron guardar los cambios'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card title="Datos personales" action={<UserRound size={18} className="muted" />}>
      <form className="stack" onSubmit={guardar} noValidate>
        <div className="form-grid">
          <Field label="Nombre completo" full error={v.error('nombre')}>
            <input className="input" value={form.nombre} onChange={set('nombre')} {...props('nombre')} maxLength={150} autoComplete="name" />
          </Field>
          <Field label="Teléfono" error={v.error('telefono')}>
            <input className="input" type="tel" inputMode="tel" value={form.telefono} onChange={set('telefono')} {...props('telefono')} maxLength={40} autoComplete="tel" />
          </Field>
          <Field label="Ciudad" error={v.error('ciudad')}>
            <input className="input" value={form.ciudad} onChange={set('ciudad')} {...props('ciudad')} maxLength={100} autoComplete="address-level2" />
          </Field>
          <Field label="Empresa" opcional full error={v.error('empresa')}>
            <input className="input" value={form.empresa} onChange={set('empresa')} {...props('empresa')} maxLength={150} autoComplete="organization" />
          </Field>
        </div>
        {error && <Alert>{error}</Alert>}
        {guardado && (
          <Alert tone="teal">
            <Check size={16} style={{ verticalAlign: -3 }} /> Cambios guardados.
          </Alert>
        )}
        <div className="row-gap">
          <button className="btn btn-primary" disabled={enviando || !hayCambios}>
            {enviando ? 'Guardando…' : 'Guardar cambios'}
          </button>
          {hayCambios && (
            <button type="button" className="btn btn-ghost" onClick={() => setForm(inicial)} disabled={enviando}>
              Descartar
            </button>
          )}
        </div>
      </form>
    </Card>
  );
}

/** Cambio de correo en dos pasos: escribir el nuevo correo (se envía un código) y confirmar con el código. */
function CambioCorreo({ visitante, onCambiado }: { visitante: Visitante; onCambiado: (v: Visitante) => void }) {
  const [paso, setPaso] = useState<'ver' | 'correo' | 'codigo'>('ver');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const nuevo = email.trim().toLowerCase();
  const toast = useToast();
  const v = useValidacion({ email: errorEmail(email) });

  async function enviarCodigo(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    if (nuevo === visitante.email) {
      setError('Ese ya es el correo de tu cuenta.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await miCuentaApi.enviarCodigoCorreo(nuevo);
      recordarCodigo('cambio', nuevo, 10);
      setPaso('codigo');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el código');
    } finally {
      setEnviando(false);
    }
  }

  async function confirmar(codigo: string) {
    const actualizado = await miCuentaApi.cambiarCorreo(nuevo, codigo);
    onCambiado(actualizado);
    setAviso(`Tu correo ahora es ${actualizado.email}.`);
    toast.exito('Correo actualizado.');
    setEmail('');
    setPaso('ver');
  }

  return (
    <div className={`ajuste ${paso !== 'ver' ? 'is-abierto' : ''}`}>
      <div className="ajuste-fila">
        <span className="ajuste-icono" aria-hidden="true">
          <Mail size={18} />
        </span>
        <div className="ajuste-texto">
          <strong>Correo electrónico</strong>
          <span className="ajuste-valor">{visitante.email || <span className="muted">Sin correo registrado</span>}</span>
          <span className="muted small">Con él ingresas sin la tarjeta y recibes los avisos de tus ferias.</span>
        </div>
        {paso === 'ver' && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setAviso(null);
              setError(null);
              setPaso('correo');
            }}
          >
            {visitante.email ? 'Cambiar' : 'Agregar'}
          </button>
        )}
      </div>
      {paso === 'ver' && aviso && (
        <div className="ajuste-form">
          <Alert tone="teal">{aviso}</Alert>
        </div>
      )}
      {paso !== 'ver' && (
        <div className="ajuste-form">
          {paso === 'correo' && (
            <form className="stack" onSubmit={enviarCodigo} noValidate>
              <Field label="Correo nuevo" hint="Te enviaremos un código de 6 dígitos para confirmar que es tuyo." error={v.error('email')}>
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
                  placeholder="tu@correo.com"
                  autoFocus
                />
              </Field>
              {error && <Alert>{error}</Alert>}
              <div className="row-gap">
                <button className="btn btn-primary" disabled={enviando}>
                  {enviando ? 'Enviando código…' : 'Enviar código'}
                </button>
                {codigoVigente('cambio', nuevo) && nuevo !== visitante.email && (
                  <button type="button" className="btn btn-outline" onClick={() => setPaso('codigo')} disabled={enviando}>
                    Ya tengo un código
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => setPaso('ver')} disabled={enviando}>
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {paso === 'codigo' && (
            <CodigoCorreo
              email={nuevo}
              textoBoton="Confirmar correo nuevo"
              onVerificar={confirmar}
              onReenviar={async () => {
            await miCuentaApi.enviarCodigoCorreo(nuevo);
            recordarCodigo('cambio', nuevo, 10);
          }}
              onCambiarCorreo={() => {
                setError(null);
                setPaso('correo');
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function BorrarCuenta() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [abierto, setAbierto] = useState(false);
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);

  useEffect(() => {
    if (!abierto) {
      setConfirmacion('');
      setError(null);
    }
  }, [abierto]);

  async function borrar() {
    setBorrando(true);
    setError(null);
    try {
      await miCuentaApi.borrar();
      logout();
      navigate('/', { replace: true });
      window.scrollTo(0, 0);
      toast.exito('Tu cuenta fue eliminada, junto con tu tarjeta y tu historial.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar la cuenta');
      setBorrando(false);
    }
  }

  return (
    <section className="ajustes ajustes-peligro" aria-labelledby="peligro-titulo">
      <h2 id="peligro-titulo" className="ajustes-titulo">
        Zona de peligro
      </h2>
      <div className="ajuste">
        <div className="ajuste-fila">
          <span className="ajuste-icono" aria-hidden="true">
            <Trash2 size={18} />
          </span>
          <div className="ajuste-texto">
            <strong>Borrar mi cuenta</strong>
            <span className="muted small">
              Se eliminan tu cuenta, tu tarjeta QR, tus inscripciones y tu historial. Las empresas que ya escanearon tu QR
              dejarán de ver tus datos. No se puede deshacer.
            </span>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setAbierto(true)}>
            Borrar cuenta
          </button>
        </div>
      </div>

      <Modal open={abierto} onClose={() => !borrando && setAbierto(false)} title="¿Borrar tu cuenta?">
        <div className="stack">
          <p>
            Vas a borrar tu cuenta de forma permanente y se cerrará tu sesión. Escribe <b>BORRAR</b> para confirmar.
          </p>
          <input
            className="input"
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
            placeholder="BORRAR"
            aria-label="Escribe BORRAR para confirmar"
            autoFocus
          />
          {error && <Alert>{error}</Alert>}
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-danger"
              onClick={borrar}
              disabled={borrando || confirmacion.trim().toUpperCase() !== 'BORRAR'}
            >
              {borrando ? 'Borrando…' : 'Sí, borrar mi cuenta'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setAbierto(false)} disabled={borrando}>
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
