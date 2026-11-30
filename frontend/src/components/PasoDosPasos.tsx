import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { AuthRespuesta } from '../types';
import { authApi } from '../services/api';
import { Alert, Field } from './ui';

/**
 * Segundo paso del ingreso: la contraseña ya fue correcta y la cuenta tiene verificación en dos pasos. Se escribe el
 * código de 6 dígitos de la app autenticadora o, si no se tiene el teléfono, uno de los códigos de respaldo.
 */
export default function PasoDosPasos({
  desafio,
  onListo,
  onVolver,
}: {
  desafio: string;
  onListo: (auth: AuthRespuesta) => void;
  onVolver: () => void;
}) {
  const [respaldo, setRespaldo] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const limpio = respaldo ? codigo.replace(/[\s-]/g, '') : codigo.replace(/\D/g, '');
  const completo = respaldo ? limpio.length === 8 : limpio.length === 6;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!completo) {
      setError(respaldo ? 'El código de respaldo tiene 8 caracteres (por ejemplo, ABCD-2345).' : 'Escribe los 6 dígitos que muestra tu app.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      onListo(await authApi.dosPasos(desafio, codigo.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo verificar el código.');
      setCodigo('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form data-sin-aviso className="auth-form dos-pasos-ingreso" onSubmit={enviar} noValidate>
      <div className="dos-pasos-aviso">
        <span className="lp-icono">
          <ShieldCheck size={22} />
        </span>
        <div>
          <strong>Verificación en dos pasos</strong>
          <p className="muted small">
            {respaldo
              ? 'Escribe uno de los códigos de respaldo que guardaste al activarla. Cada uno sirve una sola vez.'
              : 'Abre tu app autenticadora (Google Authenticator, Microsoft Authenticator…) y escribe el código de FeriaBot Pro.'}
          </p>
        </div>
      </div>
      <Field label={respaldo ? 'Código de respaldo' : 'Código de 6 dígitos'}>
        <input
          key={respaldo ? 'r' : 'a'}
          className="input input-codigo"
          value={codigo}
          onChange={(e) => setCodigo(respaldo ? e.target.value.toUpperCase().slice(0, 9) : e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode={respaldo ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          placeholder={respaldo ? 'XXXX-XXXX' : '000000'}
          aria-invalid={!!error}
          autoFocus
        />
      </Field>
      {error && <Alert>{error}</Alert>}
      <button className="btn btn-primary btn-lg btn-block" disabled={enviando}>
        {enviando ? 'Verificando…' : 'Verificar y entrar'} <ArrowRight size={18} />
      </button>
      <div className="dos-pasos-otros">
        <button
          type="button"
          className="btn-link"
          onClick={() => {
            setRespaldo(!respaldo);
            setCodigo('');
            setError(null);
          }}
        >
          {respaldo ? 'Usar el código de la app' : 'No tengo mi teléfono: usar un código de respaldo'}
        </button>
        <button type="button" className="btn-link" onClick={onVolver}>
          Volver
        </button>
      </div>
      {respaldo && (
        <p className="muted small">
          ¿Tampoco tienes los códigos de respaldo? Pide al equipo de FeriaBot Pro (o a tu organización) que quite la verificación de tu
          cuenta.
        </p>
      )}
    </form>
  );
}
