import { useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Download, ShieldCheck, ShieldOff } from 'lucide-react';
import { authApi } from '../services/api';
import { mensajeError, useToast } from '../context/ToastContext';
import { Alert, Field } from './ui';
import PasswordInput from './PasswordInput';

type Paso =
  | { tipo: 'cerrado' }
  | { tipo: 'password'; para: 'activar' | 'respaldo' | 'desactivar' }
  | { tipo: 'escanear'; secreto: string; uri: string }
  | { tipo: 'codigos'; codigos: string[] };

/**
 * «Verificación en dos pasos» en Mi cuenta: además de la contraseña, un código de 6 dígitos de una app autenticadora.
 * Activarla: contraseña → escanear el QR con la app → escribir el primer código → guardar los códigos de respaldo.
 */
export default function DosPasosCuenta({ activa, respaldos, onCambio }: { activa: boolean; respaldos: number; onCambio: () => void }) {
  const [paso, setPaso] = useState<Paso>({ tipo: 'cerrado' });
  const cerrar = () => setPaso({ tipo: 'cerrado' });

  return (
    <div className={`ajuste ${paso.tipo !== 'cerrado' ? 'is-abierto' : ''}`}>
      <div className="ajuste-fila">
        <span className={`ajuste-icono ${activa ? 'is-ok' : ''}`} aria-hidden="true">
          {activa ? <ShieldCheck size={18} /> : <ShieldOff size={18} />}
        </span>
        <div className="ajuste-texto">
          <strong>Verificación en dos pasos</strong>
          <span className="ajuste-valor">
            {activa ? (
              <>
                <span className="badge tone-teal">Activa</span> {respaldos} {respaldos === 1 ? 'código de respaldo' : 'códigos de respaldo'}
              </>
            ) : (
              'Desactivada'
            )}
          </span>
          <span className="muted small">
            {activa
              ? 'Al ingresar te pedimos el código de tu app además de la contraseña.'
              : 'Recomendado: aunque alguien sepa tu contraseña, no podrá entrar sin el código de tu teléfono.'}
          </span>
        </div>
        {paso.tipo === 'cerrado' &&
          (activa ? (
            <div className="row-gap">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPaso({ tipo: 'password', para: 'respaldo' })}>
                Códigos nuevos
              </button>
              <button type="button" className="btn btn-ghost btn-sm texto-peligro" onClick={() => setPaso({ tipo: 'password', para: 'desactivar' })}>
                Desactivar
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setPaso({ tipo: 'password', para: 'activar' })}>
              Activar
            </button>
          ))}
      </div>
      {paso.tipo !== 'cerrado' && (
        <div className="ajuste-form">
          {paso.tipo === 'password' && (
            <ConfirmarPassword
              para={paso.para}
              onCancelar={cerrar}
              onListo={async (password) => {
                if (paso.para === 'activar') {
                  const r = await authApi.dosPasosIniciar(password);
                  setPaso({ tipo: 'escanear', ...r });
                } else if (paso.para === 'respaldo') {
                  const r = await authApi.dosPasosRespaldo(password);
                  setPaso({ tipo: 'codigos', codigos: r.codigos });
                  onCambio();
                } else {
                  await authApi.dosPasosDesactivar(password);
                  cerrar();
                  onCambio();
                }
              }}
            />
          )}
          {paso.tipo === 'escanear' && (
            <Escanear
              secreto={paso.secreto}
              uri={paso.uri}
              onCancelar={cerrar}
              onActivada={(codigos) => {
                setPaso({ tipo: 'codigos', codigos });
                onCambio();
              }}
            />
          )}
          {paso.tipo === 'codigos' && <CodigosRespaldo codigos={paso.codigos} onListo={cerrar} />}
        </div>
      )}
    </div>
  );
}

const TEXTO_PASSWORD = {
  activar: { titulo: 'Para empezar, confirma tu contraseña.', boton: 'Continuar' },
  respaldo: { titulo: 'Los códigos de respaldo anteriores dejarán de servir.', boton: 'Generar códigos nuevos' },
  desactivar: { titulo: 'Tu cuenta quedará protegida solo con la contraseña.', boton: 'Desactivar' },
};

function ConfirmarPassword({
  para,
  onListo,
  onCancelar,
}: {
  para: 'activar' | 'respaldo' | 'desactivar';
  onListo: (password: string) => Promise<void>;
  onCancelar: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!password) {
      setError('Escribe tu contraseña.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await onListo(password);
      if (para === 'desactivar') toast.info('Desactivaste la verificación en dos pasos.');
    } catch (err) {
      setError(mensajeError(err, 'No se pudo continuar.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="stack" onSubmit={enviar} noValidate data-sin-aviso>
      <p className="muted small">{TEXTO_PASSWORD[para].titulo}</p>
      <Field label="Tu contraseña" error={error ?? undefined}>
        <PasswordInput value={password} onChange={setPassword} invalid={!!error} autoComplete="current-password" autoFocus />
      </Field>
      <div className="row-gap">
        <button type="button" className="btn btn-ghost" onClick={onCancelar}>
          Cancelar
        </button>
        <button className={`btn ${para === 'desactivar' ? 'btn-danger' : 'btn-primary'}`} disabled={enviando}>
          {enviando ? 'Un momento…' : TEXTO_PASSWORD[para].boton}
        </button>
      </div>
    </form>
  );
}

function Escanear({
  secreto,
  uri,
  onActivada,
  onCancelar,
}: {
  secreto: string;
  uri: string;
  onActivada: (codigos: string[]) => void;
  onCancelar: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (codigo.length !== 6) {
      setError('Escribe los 6 dígitos que muestra la app.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      onActivada((await authApi.dosPasosActivar(codigo)).codigos);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo activar.'));
      setCodigo('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="dos-pasos-escanear" onSubmit={enviar} noValidate data-sin-aviso>
      <ol className="dos-pasos-pasos">
        <li>
          Instala una app autenticadora en tu teléfono, si no tienes una: <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> o{' '}
          <b>Authy</b>.
        </li>
        <li>En la app, agrega una cuenta y escanea este código QR.</li>
        <li>Escribe el código de 6 dígitos que aparece en la app.</li>
      </ol>
      <div className="dos-pasos-qr">
        <div className="dos-pasos-qr-img">
          <QRCodeSVG value={uri} size={168} level="M" marginSize={0} />
        </div>
        <div className="dos-pasos-qr-texto">
          <span className="muted small">¿No puedes escanearlo? Escribe esta clave en la app:</span>
          <code className="dos-pasos-clave">{secreto.match(/.{1,4}/g)?.join(' ')}</code>
          <Field label="Código de la app" error={error ?? undefined}>
            <input
              className="input input-codigo"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-invalid={!!error}
            />
          </Field>
        </div>
      </div>
      <div className="row-gap">
        <button type="button" className="btn btn-ghost" onClick={onCancelar}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={enviando}>
          {enviando ? 'Verificando…' : 'Activar verificación'}
        </button>
      </div>
    </form>
  );
}

function CodigosRespaldo({ codigos, onListo }: { codigos: string[]; onListo: () => void }) {
  const [guardados, setGuardados] = useState(false);
  const toast = useToast();
  const texto = `FeriaBot Pro · Códigos de respaldo\nCada código sirve una sola vez, si no tienes tu teléfono.\n\n${codigos.join('\n')}\n`;

  function descargar() {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'feriabot-codigos-de-respaldo.txt';
    a.click();
    URL.revokeObjectURL(url);
    setGuardados(true);
  }

  return (
    <div className="stack">
      <Alert tone="teal">
        Listo. Guarda estos códigos de respaldo en un lugar seguro: si pierdes tu teléfono, cada uno te deja entrar una vez. No los volveremos a
        mostrar.
      </Alert>
      <ul className="dos-pasos-codigos">
        {codigos.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
      <div className="row-gap">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() =>
            navigator.clipboard?.writeText(texto).then(
              () => {
                setGuardados(true);
                toast.exito('Códigos copiados.');
              },
              () => toast.error('No se pudieron copiar.'),
            )
          }
        >
          <Copy size={15} /> Copiar
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={descargar}>
          <Download size={15} /> Descargar
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={onListo} disabled={!guardados} title={guardados ? undefined : 'Primero cópialos o descárgalos'}>
          Ya los guardé
        </button>
      </div>
    </div>
  );
}
