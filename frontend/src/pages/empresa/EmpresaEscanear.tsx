import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, CloudOff, Keyboard, Mail, MapPin, Phone, RotateCcw, UserX } from 'lucide-react';
import { esSinConexion, useCola } from '../../lib/sinConexion';
import { useEnLinea } from '../../lib/useEnLinea';
import { useToast } from '../../context/ToastContext';
import type { Calificacion, Visitante } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { leadsApi, visitantesApi } from '../../services/api';
import { CALIFICACIONES, CALIFICACION_ORDEN, fechaHora, leerQrVisitante } from '../../lib/utils';
import { Alert, Avatar, PageHeader } from '../../components/ui';
import QRScanner from '../../components/QRScanner';

type Estado =
  | { paso: 'escaneando' }
  | { paso: 'buscando' }
  | { paso: 'no-encontrado'; texto: string }
  | { paso: 'calificar'; visitante: Visitante; previo?: string; previoPor?: string | null }
  | { paso: 'guardado'; visitante: Visitante; calificacion: Calificacion }
  // Sin internet: no se pueden ver sus datos; el contacto se guarda con el código y se envía al volver la conexión.
  | { paso: 'calificar-sin-conexion'; codigo: string }
  | { paso: 'guardado-sin-conexion'; codigo: string };

interface LeadPendiente {
  codigo: string;
  calificacion: Calificacion;
  nota: string;
  en: string;
}

export default function EmpresaEscanear() {
  const { session } = useAuth();
  const empresaId = session?.refId ?? '';
  const [estado, setEstado] = useState<Estado>({ paso: 'escaneando' });
  const [manual, setManual] = useState('');
  const [cal, setCal] = useState<Calificacion>('interesado');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enLinea = useEnLinea();
  const toast = useToast();
  const cola = useCola<LeadPendiente>(`feriabot.sinconexion.leads.${empresaId}`, async (items) => {
    try {
      const r = await leadsApi.sinConexion(items);
      const ok = r.filter((x) => x.ok).length;
      const fallidos = r.filter((x) => !x.ok);
      if (ok) toast.exito(`Se enviaron ${ok} ${ok === 1 ? 'contacto guardado' : 'contactos guardados'} sin conexión.`);
      if (fallidos.length)
        toast.error(`${fallidos.length === 1 ? 'Un código no se guardó' : `${fallidos.length} códigos no se guardaron`}: ${fallidos.map((f) => f.codigo).join(', ')} (no ${fallidos.length === 1 ? 'está inscrito' : 'están inscritos'} en tu feria).`);
      return [];
    } catch (err) {
      if (esSinConexion(err)) return items;
      throw err;
    }
  });

  async function procesar(texto: string) {
    const codigo = leerQrVisitante(texto);
    if (!codigo) {
      setEstado({ paso: 'no-encontrado', texto });
      return;
    }
    setError(null);
    if (!navigator.onLine) {
      setCal('interesado');
      setNota('');
      setEstado({ paso: 'calificar-sin-conexion', codigo });
      return;
    }
    setEstado({ paso: 'buscando' });
    try {
      const v = await visitantesApi.buscar(codigo);
      if (!v) {
        setEstado({ paso: 'no-encontrado', texto: codigo });
        return;
      }
      const previo = await leadsApi.obtener(empresaId, v.id);
      setCal(previo?.calificacion ?? 'interesado');
      setNota(previo?.nota ?? '');
      setEstado({ paso: 'calificar', visitante: v, previo: previo?.actualizadoEn, previoPor: previo?.registradoPor });
    } catch (err) {
      if (esSinConexion(err)) {
        setCal('interesado');
        setNota('');
        setEstado({ paso: 'calificar-sin-conexion', codigo });
        return;
      }
      setError(err instanceof Error ? err.message : 'No se pudo buscar el visitante');
      setEstado({ paso: 'escaneando' });
    }
  }

  function guardarSinConexion() {
    if (estado.paso !== 'calificar-sin-conexion') return;
    cola.agregar({ codigo: estado.codigo, calificacion: cal, nota: nota.trim(), en: new Date().toISOString() });
    setEstado({ paso: 'guardado-sin-conexion', codigo: estado.codigo });
  }

  function enviarManual(e: FormEvent) {
    e.preventDefault();
    if (manual.trim()) procesar(manual);
  }

  async function guardar() {
    if (estado.paso !== 'calificar') return;
    setGuardando(true);
    setError(null);
    try {
      await leadsApi.guardar(empresaId, estado.visitante.id, cal, nota.trim());
      setEstado({ paso: 'guardado', visitante: estado.visitante, calificacion: cal });
    } catch (err) {
      if (esSinConexion(err)) {
        // Se cortó justo al guardar: queda en el teléfono.
        cola.agregar({ codigo: estado.visitante.codigo, calificacion: cal, nota: nota.trim(), en: new Date().toISOString() });
        setEstado({ paso: 'guardado-sin-conexion', codigo: estado.visitante.codigo });
        return;
      }
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  function otro() {
    setManual('');
    setNota('');
    setError(null);
    setEstado({ paso: 'escaneando' });
  }

  return (
    <>
      <PageHeader title="Escanear visitante" subtitle="Apunta la cámara al QR de la tarjeta del visitante y califica el contacto." />
      {(!enLinea || cola.pendientes.length > 0) && (
        <div className={`aviso-sin-conexion ${enLinea ? 'is-en-linea' : ''}`} role="status">
          <CloudOff size={18} />
          <span className="grow">
            {!enLinea ? <b>Sin conexión. </b> : null}
            {!enLinea && 'Puedes seguir escaneando: los contactos se guardan en este teléfono y se envían solos cuando vuelva internet.'}
            {cola.pendientes.length > 0 && (
              <>
                {' '}
                <b>
                  {cola.pendientes.length} {cola.pendientes.length === 1 ? 'contacto pendiente' : 'contactos pendientes'} de enviar.
                </b>
              </>
            )}
          </span>
          {enLinea && cola.pendientes.length > 0 && (
            <button type="button" className="btn btn-outline btn-sm" onClick={cola.sincronizar} disabled={cola.enviando}>
              {cola.enviando ? 'Enviando…' : 'Enviar ahora'}
            </button>
          )}
        </div>
      )}

      <div className={`scan-layout ${estado.paso !== 'escaneando' ? 'is-result' : ''}`}>
        <div className="scan-col scan-estacion">
          <form data-sin-aviso className="manual" onSubmit={enviarManual} noValidate>
            <Keyboard size={18} className="muted" />
            <input className="input" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Escribe el código: FB-XXXXXX" aria-label="Código de la tarjeta" />
            <button className="btn btn-primary" disabled={!manual.trim()}>Buscar</button>
          </form>
          <QRScanner activo={estado.paso === 'escaneando'} onResult={procesar} />
        </div>

        <div className="scan-col">
          {estado.paso === 'escaneando' && error && <Alert>{error}</Alert>}
          {estado.paso === 'escaneando' && (
            <div className="scan-hint card">
              <h3>¿Cómo funciona?</h3>
              <ol className="hint-steps">
                <li>Escanea el QR de la tarjeta del visitante.</li>
                <li>Revisa sus datos y elige el seguimiento que necesita.</li>
                <li>Guarda: el contacto queda como lead de tu empresa.</li>
              </ol>
              <p className="muted small scan-hint-pie">Solo se aceptan visitantes inscritos en tu feria.</p>
            </div>
          )}

          {estado.paso !== 'escaneando' && (
            <div className="scan-resultado" role="region" aria-label="Resultado del escaneo">
            {estado.paso === 'buscando' && <div className="card center muted">Buscando visitante…</div>}

            {estado.paso === 'no-encontrado' && (
              <div className="card center stack">
                <div className="empty-icon">
                  <UserX />
                </div>
                <h3>No reconocimos ese código</h3>
                <p className="muted">«{estado.texto}» no está inscrito en tu feria. Revisa que esté bien escrito.</p>
                <button className="btn btn-primary" onClick={otro}>
                  <RotateCcw size={16} /> Intentar de nuevo
                </button>
              </div>
            )}

            {estado.paso === 'calificar' && (
              <div className="card stack lead-form">
                <div className="visitor-head">
                  <Avatar nombre={estado.visitante.nombre} size={56} />
                  <div>
                    <h3>{estado.visitante.nombre}</h3>
                    <code className="code">{estado.visitante.codigo}</code>
                  </div>
                </div>
                <ul className="contact-list compact">
                  {estado.visitante.empresa && (
                    <li>
                      <Building2 size={16} /> {estado.visitante.empresa}
                    </li>
                  )}
                  <li>
                    <MapPin size={16} /> {estado.visitante.ciudad}
                  </li>
                  <li>
                    <Mail size={16} /> {estado.visitante.email}
                  </li>
                  <li>
                    <Phone size={16} /> {estado.visitante.telefono}
                  </li>
                </ul>

                {estado.previo && (
                  <Alert tone="blue">
                    {session?.usuarioNombre && estado.previoPor && estado.previoPor !== session.usuarioNombre
                      ? `${estado.previoPor} ya registró a este visitante (${fechaHora(estado.previo)}). Si guardas, se actualiza su contacto.`
                      : `Ya registraste a este visitante (${fechaHora(estado.previo)}). Puedes actualizar la calificación.`}
                  </Alert>
                )}

                <div>
                  <span className="field-label">¿Qué seguimiento necesita?</span>
                  <div className="cal-grid">
                    {CALIFICACION_ORDEN.map((c) => (
                      <button key={c} type="button" className={`cal-option tone-${CALIFICACIONES[c].tone} ${cal === c ? 'active' : ''}`} onClick={() => setCal(c)}>
                        <strong>{CALIFICACIONES[c].label}</strong>
                        <span>{CALIFICACIONES[c].desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="field">
                  <span className="field-label">Nota (opcional)</span>
                  <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Pidió cotización para 50 unidades" />
                </label>

                {error && <Alert>{error}</Alert>}
                <div className="row-gap">
                  <button className="btn btn-ghost" onClick={otro}>Cancelar</button>
                  <button className="btn btn-accent grow" onClick={guardar} disabled={guardando}>
                    {guardando ? 'Guardando…' : 'Guardar contacto'}
                  </button>
                </div>
              </div>
            )}

            {estado.paso === 'calificar-sin-conexion' && (
            <div className="card stack lead-form">
              <div className="visitor-head">
                <span className="lp-icono">
                  <CloudOff size={22} />
                </span>
                <div>
                  <h3>Tarjeta {estado.codigo}</h3>
                  <span className="muted small">Sin conexión: verás su nombre y datos cuando se envíe.</span>
                </div>
              </div>
              <div>
                <span className="field-label">¿Qué seguimiento necesita?</span>
                <div className="cal-grid">
                  {CALIFICACION_ORDEN.map((c) => (
                    <button key={c} type="button" className={`cal-option tone-${CALIFICACIONES[c].tone} ${cal === c ? 'active' : ''}`} onClick={() => setCal(c)}>
                      <strong>{CALIFICACIONES[c].label}</strong>
                      <span>{CALIFICACIONES[c].desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="field">
                <span className="field-label">Nota (opcional)</span>
                <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Pidió cotización para 50 unidades" />
              </label>
              <div className="row-gap">
                <button className="btn btn-ghost" onClick={otro}>Cancelar</button>
                <button className="btn btn-accent grow" onClick={guardarSinConexion}>
                  Guardar en este teléfono
                </button>
              </div>
            </div>
          )}

          {estado.paso === 'guardado-sin-conexion' && (
            <div className="card center stack success-card">
              <CheckCircle2 size={52} className="text-teal" />
              <h3>Guardado en este teléfono</h3>
              <p className="muted">
                La tarjeta <b>{estado.codigo}</b> se enviará sola a tus leads cuando vuelva internet.
              </p>
              <button className="btn btn-primary" onClick={otro}>Escanear otro</button>
            </div>
          )}

          {estado.paso === 'guardado' && (
              <div className="card center stack success-card">
                <CheckCircle2 size={52} className="text-teal" />
                <h3>¡Contacto guardado!</h3>
                <p className="muted">
                  <b>{estado.visitante.nombre}</b> quedó como lead con seguimiento <b>{CALIFICACIONES[estado.calificacion].label.toLowerCase()}</b>.
                </p>
                <div className="row-gap center-row">
                  <Link to="/empresa" className="btn btn-ghost">Ver mis leads</Link>
                  <button className="btn btn-primary" onClick={otro}>Escanear otro</button>
                </div>
              </div>
            )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
