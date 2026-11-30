import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Clock, Mail, MapPin, MessageCircle, Send } from 'lucide-react';
import type { AsuntoContacto, NuevoMensajeContacto } from '../types';
import PaginaSitio from '../components/SitioLayout';
import AceptoPolitica from '../components/AceptoPolitica';
import { redesCon } from '../components/IconosRedes';
import { Alert, Field } from '../components/ui';
import { contactoApi } from '../services/api';
import { mensajeError } from '../context/ToastContext';
import { numeroWhatsapp, useContacto } from '../lib/useContacto';
import { errorEmail, errorNombre, errorTelefono } from '../lib/validacion';
import { useValidacion } from '../lib/useValidacion';
import { usePagina } from '../lib/seo';

const ASUNTOS: { id: AsuntoContacto; label: string }[] = [
  { id: 'demo', label: 'Quiero una demostración' },
  { id: 'planes', label: 'Planes y precios' },
  { id: 'soporte', label: 'Soporte' },
  { id: 'otro', label: 'Otro' },
];

/** Página de Contacto: WhatsApp, correo comercial, redes y un formulario corto (llega al panel y al correo). */
export default function Contacto() {
  usePagina({ titulo: 'Contacto', descripcion: 'Escríbenos para una demostración de FeriaBot Pro, consultas sobre planes o soporte.' });
  const datos = useContacto();
  const [params] = useSearchParams();
  const inicial = (params.get('asunto') as AsuntoContacto) || 'otro';

  const redes = redesCon(datos);

  return (
    <PaginaSitio>
      <section className="section lp-seccion contacto">
        <div className="contacto-info">
          <span className="lp-eyebrow">Contacto</span>
          <h1>Hablemos de tu próxima feria.</h1>
          <p className="lp-lead">Te mostramos FeriaBot Pro con tu propio evento, resolvemos dudas de planes o te ayudamos con tu cuenta.</p>
          {/* Lo que se puede pulsar (WhatsApp, correo) va en tarjetas; horario y ciudad son solo datos. */}
          {(datos?.whatsapp || datos?.email) && (
            <div className="contacto-canales">
              {datos?.whatsapp && (
                <a href={`https://wa.me/${numeroWhatsapp(datos.whatsapp)}`} target="_blank" rel="noopener noreferrer" className="contacto-canal">
                  <span className="lp-icono">
                    <MessageCircle size={20} />
                  </span>
                  <span>
                    <strong>WhatsApp</strong>
                    <small>{datos.whatsapp}</small>
                  </span>
                </a>
              )}
              {datos?.email && (
                <a href={`mailto:${datos.email}`} className="contacto-canal">
                  <span className="lp-icono">
                    <Mail size={20} />
                  </span>
                  <span>
                    <strong>Correo</strong>
                    <small>{datos.email}</small>
                  </span>
                </a>
              )}
            </div>
          )}
          {(datos?.horario || datos?.ciudad) && (
            <ul className="contacto-datos">
              {datos?.horario && (
                <li>
                  <Clock size={17} /> {datos.horario}
                </li>
              )}
              {datos?.ciudad && (
                <li>
                  <MapPin size={17} /> {datos.ciudad}
                </li>
              )}
            </ul>
          )}
          {redes.length > 0 && (
            <div className="contacto-redes">
              <span>Síguenos</span>
              {redes.map((r) => (
                <a key={r.k} href={r.url} target="_blank" rel="noopener noreferrer" aria-label={r.label} title={r.label}>
                  <r.icon size={18} />
                </a>
              ))}
            </div>
          )}
        </div>
        <Formulario asuntoInicial={ASUNTOS.some((a) => a.id === inicial) ? inicial : 'otro'} />
      </section>
    </PaginaSitio>
  );
}

function Formulario({ asuntoInicial }: { asuntoInicial: AsuntoContacto }) {
  const [f, setF] = useState<NuevoMensajeContacto>({ nombre: '', email: '', telefono: '', empresa: '', asunto: asuntoInicial, mensaje: '' });
  const [trampa, setTrampa] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const v = useValidacion({
    nombre: errorNombre(f.nombre),
    email: errorEmail(f.email),
    telefono: errorTelefono(f.telefono, false),
    mensaje: f.mensaje.trim().length < 10 ? 'Cuéntanos un poco más (mínimo 10 caracteres).' : null,
    acepta: acepta ? null : 'Acepta la política de privacidad para que podamos responderte.',
  });
  const set = (k: keyof NuevoMensajeContacto) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });
  const props = (k: Parameters<typeof v.error>[0]) => ({ onBlur: v.tocar(k), 'aria-invalid': !!v.error(k) });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      await contactoApi.enviar(f, trampa);
      setEnviado(true);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo enviar el mensaje.'));
    } finally {
      setEnviando(false);
    }
  }

  if (enviado)
    return (
      <div className="card contacto-form contacto-enviado" role="status">
        <span className="lp-icono">
          <Check size={22} />
        </span>
        <h2>¡Gracias, {f.nombre.split(' ')[0]}!</h2>
        <p className="muted">Recibimos tu mensaje y te responderemos a {f.email} lo antes posible.</p>
      </div>
    );

  return (
    <form className="card contacto-form" onSubmit={enviar} noValidate>
      <h2>Escríbenos</h2>
      <div className="form-grid">
        <Field label="Nombre" error={v.error('nombre')}>
          <input className="input" value={f.nombre} onChange={set('nombre')} {...props('nombre')} maxLength={150} autoComplete="name" />
        </Field>
        <Field label="Correo" error={v.error('email')}>
          <input className="input" type="email" value={f.email} onChange={set('email')} {...props('email')} maxLength={150} autoComplete="email" />
        </Field>
        <Field label="Teléfono" opcional error={v.error('telefono')}>
          <input className="input" type="tel" value={f.telefono} onChange={set('telefono')} {...props('telefono')} maxLength={40} autoComplete="tel" />
        </Field>
        <Field label="Empresa u organización" opcional>
          <input className="input" value={f.empresa} onChange={set('empresa')} maxLength={150} autoComplete="organization" />
        </Field>
        <Field label="¿En qué te ayudamos?" full>
          <select className="input" value={f.asunto} onChange={set('asunto')}>
            {ASUNTOS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mensaje" full error={v.error('mensaje')}>
          <textarea className="input" rows={4} value={f.mensaje} onChange={set('mensaje')} {...props('mensaje')} maxLength={2000} placeholder="Ej. Organizamos una feria de 80 empresas en marzo y queremos ver cómo funciona el registro con QR." />
        </Field>
      </div>
      {/* Campo trampa: oculto para las personas; los bots suelen llenarlo. */}
      <input className="campo-trampa" tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} aria-hidden="true" />
      <AceptoPolitica checked={acepta} onChange={setAcepta} />
      {v.error('acepta') && <span className="field-error">{v.error('acepta')}</span>}
      {error && <Alert>{error}</Alert>}
      <button className="btn btn-primary btn-lg btn-block" disabled={enviando}>
        <Send size={17} /> {enviando ? 'Enviando…' : 'Enviar mensaje'}
      </button>
    </form>
  );
}
