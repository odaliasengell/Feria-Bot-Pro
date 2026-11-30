import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, CreditCard, FileText, Inbox, Landmark, Layers, Receipt, X } from 'lucide-react';
import PanelLateral, { DatoPanel } from '../../components/PanelLateral';
import ListaVistas, { CeldaPrincipal, SelectorVista, useVista } from '../../components/ListaVistas';
import type { EstadoSolicitud, SolicitudPlan } from '../../types';
import { adminApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';
import { PLAN_TONO, dinero } from '../../lib/planes';
import { fechaHora, haceCuanto } from '../../lib/utils';
import { Alert, Avatar, EmptyState, Field, Loader, Modal, PageHeader } from '../../components/ui';
import type { Tone } from '../../lib/utils';
import { LogoTarjeta, marcaDeTexto } from '../../components/MarcasTarjeta';

const ESTADO: Record<EstadoSolicitud, { label: string; tone: Tone }> = {
  pendiente: { label: 'Pendiente', tone: 'orange' },
  pago_pendiente: { label: 'Pago sin completar', tone: 'gray' },
  aprobada: { label: 'Aprobada', tone: 'teal' },
  rechazada: { label: 'Rechazada', tone: 'red' },
};

/** Solicitudes de planes pagadas por transferencia: el encargado revisa el comprobante y aprueba o rechaza. */
export default function AdminSolicitudes() {
  const [filtro, setFiltro] = useState<EstadoSolicitud | ''>('pendiente');
  const { data, cargando, error, recargar } = useAsync(() => adminApi.solicitudes(filtro || undefined), [filtro]);
  const [viendo, setViendo] = useState<SolicitudPlan | null>(null);
  const [abierta, setAbierta] = useState<SolicitudPlan | null>(null);
  const [vista, setVista] = useVista('admin-solicitudes', true);
  const [rechazando, setRechazando] = useState<SolicitudPlan | null>(null);
  const toast = useToast();
  const confirmar = useConfirmar();

  async function aprobar(s: SolicitudPlan) {
    const ok = await confirmar({
      titulo: 'Aprobar y crear la cuenta',
      mensaje: (
        <>
          <p>
            ¿Confirmas que recibiste <b>{dinero(s.monto)}</b> de <b>{s.nombre}</b>?
          </p>
          <p className="muted small">
            Se crea su cuenta de organizador con el plan {s.planNombre} por {s.periodo === 'anual' ? '1 año' : '1 mes'} desde hoy y le
            enviamos su acceso a {s.email}.
          </p>
        </>
      ),
      confirmar: 'Aprobar y crear cuenta',
    });
    if (!ok) return;
    try {
      const org = await adminApi.aprobarSolicitud(s.id);
      toast.exito(`Cuenta de ${org.nombre} creada. Le enviamos su acceso por correo.`);
      setViendo(null);
      setAbierta(null);
      recargar();
      window.dispatchEvent(new Event('feriabot:solicitudes'));
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo aprobar la solicitud.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Solicitudes"
        subtitle="Planes contratados. Transferencias: revisa el comprobante y aprueba para crear la cuenta. Tarjeta (PayPhone): la cuenta se crea sola al aprobarse el pago."
      />
      {cargando && !data ? (
        <Loader />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : (
        <div className="table-card">
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Filtrar por estado">
              {(['pendiente', 'aprobada', 'rechazada', 'pago_pendiente', ''] as const).map((e) => (
                <button key={e || 'todas'} className={filtro === e ? `active ${e ? `tone-${ESTADO[e].tone}` : ''}` : ''} onClick={() => setFiltro(e)}>
                  {e === 'pago_pendiente' ? 'Sin completar' : e ? `${ESTADO[e].label}s` : 'Todas'}
                </button>
              ))}
            </div>
            <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por plan', icono: Layers }} />
          </div>
          {(data ?? []).length === 0 ? (
            <EmptyState icon={<Inbox />} title={filtro === 'pendiente' ? 'No hay solicitudes pendientes' : 'Sin solicitudes'}>
              Cuando alguien contrate un plan desde la página principal aparecerá aquí.
            </EmptyState>
          ) : (
            <ListaVistas
              vista={vista}
              items={data ?? []}
              id={(x) => x.id}
              abiertoId={abierta?.id}
              onAbrir={setAbierta}
              etiqueta={(x) => `Ver la solicitud de ${x.nombre}`}
              columnas={[
                {
                  titulo: 'Organización',
                  celda: (x) => <CeldaPrincipal avatar={<Avatar nombre={x.nombre} size={32} square />} titulo={x.nombre} detalle={`${x.contactoNombre} · ${haceCuanto(x.creadoEn)}`} />,
                },
                {
                  titulo: 'Plan',
                  celda: (x) => (
                    <span className="celda-dos-lineas">
                      <span className={`badge tone-${PLAN_TONO[x.planId]}`}>
                        {x.planNombre} · {x.periodo === 'anual' ? 'anual' : 'mensual'}
                      </span>
                      <b className="small">{dinero(x.monto)}</b>
                    </span>
                  ),
                  clase: 'nowrap',
                },
                { titulo: 'Pago', celda: (x) => <MetodoPago s={x} />, secundaria: true },
                { titulo: 'Estado', celda: (x) => <span className={`badge tone-${ESTADO[x.estado].tone}`}>{ESTADO[x.estado].label}</span>, clase: 'nowrap' },
              ]}
              tarjeta={(x) => ({
                avatar: <Avatar nombre={x.nombre} size={40} square />,
                estado: <span className={`badge tone-${ESTADO[x.estado].tone}`}>{ESTADO[x.estado].label}</span>,
                titulo: x.nombre,
                subtitulo: `${x.contactoNombre} · ${x.email}`,
                etiquetas: (
                  <span className={`badge tone-${PLAN_TONO[x.planId]}`}>
                    {x.planNombre} · {x.periodo === 'anual' ? 'anual' : 'mensual'}
                  </span>
                ),
                pie: `${dinero(x.monto)} · ${x.metodoPago === 'tarjeta' ? 'Tarjeta' : 'Transferencia'} · ${haceCuanto(x.creadoEn)}`,
              })}
              grupo={{ etiqueta: 'Por plan', de: (x) => `Plan ${x.planNombre}` }}
            />
          )}
          <div className="table-foot muted small">
            <span>
              {(data ?? []).length} {(data ?? []).length === 1 ? 'solicitud' : 'solicitudes'}
            </span>
          </div>
        </div>
      )}

      {abierta && (
        <PanelLateral
          open
          onClose={() => setAbierta(null)}
          titulo={abierta.nombre}
          subtitulo={
            <span className="row-gap">
              <span className={`badge tone-${ESTADO[abierta.estado].tone}`}>{ESTADO[abierta.estado].label}</span>
              <span>RUC {abierta.ruc}</span>
            </span>
          }
          pie={
            abierta.estado === 'pendiente' ? (
              <div className="panel-pie-acciones">
                <button className="btn btn-teal" onClick={() => aprobar(abierta)}>
                  <Check size={15} /> Aprobar y crear cuenta
                </button>
                <button className="btn btn-outline" onClick={() => setRechazando(abierta)}>
                  <X size={15} /> Rechazar
                </button>
              </div>
            ) : abierta.estado === 'aprobada' ? (
              <Link to="/admin/organizadores" className="btn btn-outline btn-block">
                Ver organizador
              </Link>
            ) : undefined
          }
        >
          <DatoPanel etiqueta="Contacto">{abierta.contactoNombre}</DatoPanel>
          <DatoPanel etiqueta="Correo">
            <a href={`mailto:${abierta.email}`}>{abierta.email}</a>
          </DatoPanel>
          <DatoPanel etiqueta="Teléfono">
            <a href={`tel:${abierta.telefono}`}>{abierta.telefono}</a>
          </DatoPanel>
          {abierta.ciudad && <DatoPanel etiqueta="Ciudad">{abierta.ciudad}</DatoPanel>}
          <DatoPanel etiqueta="Recibida">{fechaHora(abierta.creadoEn)}</DatoPanel>
          <div className="panel-seccion">
            <span className="panel-seccion-titulo">Pago</span>
            <DatoPanel etiqueta="Plan">
              <span className={`badge tone-${PLAN_TONO[abierta.planId]}`}>
                {abierta.planNombre} · {abierta.periodo === 'anual' ? 'anual' : 'mensual'}
              </span>
            </DatoPanel>
            <DatoPanel etiqueta="Monto">
              <b>{dinero(abierta.monto)}</b>
            </DatoPanel>
            <DatoPanel etiqueta="Forma de pago">
              <MetodoPago s={abierta} />
            </DatoPanel>
            {abierta.tieneComprobante && (
              <button className="btn btn-outline btn-sm" onClick={() => setViendo(abierta)}>
                <Receipt size={15} /> Ver comprobante
              </button>
            )}
          </div>
          {(abierta.revisadoPor || abierta.motivoRechazo) && (
            <div className="panel-seccion">
              <span className="panel-seccion-titulo">Revisión</span>
              {abierta.revisadoPor && (
                <DatoPanel etiqueta="Revisó">
                  {abierta.revisadoPor}
                  {abierta.revisadoEn ? ` · ${fechaHora(abierta.revisadoEn)}` : ''}
                </DatoPanel>
              )}
              {abierta.motivoRechazo && <DatoPanel etiqueta="Motivo">{abierta.motivoRechazo}</DatoPanel>}
            </div>
          )}
          {abierta.mensaje && (
            <div className="panel-seccion">
              <span className="panel-seccion-titulo">Mensaje</span>
              <blockquote className="mensaje-texto">{abierta.mensaje}</blockquote>
            </div>
          )}
        </PanelLateral>
      )}

      <Modal open={viendo !== null} onClose={() => setViendo(null)} title="Comprobante de transferencia" wide>
        {viendo && <VerComprobante s={viendo} onAprobar={() => aprobar(viendo)} onRechazar={() => { setRechazando(viendo); setViendo(null); }} />}
      </Modal>
      <Modal open={rechazando !== null} onClose={() => setRechazando(null)} title="Rechazar solicitud">
        {rechazando && (
          <Rechazar
            s={rechazando}
            onListo={() => {
              setRechazando(null);
              setAbierta(null);
              window.dispatchEvent(new Event('feriabot:solicitudes'));
              toast.info('Solicitud rechazada. Le avisamos por correo.');
              recargar();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function MetodoPago({ s }: { s: SolicitudPlan }) {
  return s.metodoPago === 'tarjeta' ? (
    <span className="small">
      {s.tarjeta && marcaDeTexto(s.tarjeta) ? <LogoTarjeta marca={marcaDeTexto(s.tarjeta)!} /> : <CreditCard size={13} />} Tarjeta
      {s.tarjeta ? ` · ${s.tarjeta}` : ''}
      {s.autorizacion && <span className="muted"> · aut. {s.autorizacion}</span>}
    </span>
  ) : (
    <span className="muted small">
      <Landmark size={13} /> {s.referencia ? `Transferencia · ref. ${s.referencia}` : 'Transferencia sin número'}
    </span>
  );
}

function VerComprobante({ s, onAprobar, onRechazar }: { s: SolicitudPlan; onAprobar: () => void; onRechazar: () => void }) {
  const { data, cargando, error } = useAsync(() => adminApi.comprobante(s.id), [s.id]);
  const url = data?.comprobante ?? '';
  return (
    <div className="stack">
      <p className="muted">
        <b>{s.nombre}</b> · {s.planNombre} {s.periodo} · <b>{dinero(s.monto)}</b>
        {s.referencia && ` · Ref. ${s.referencia}`}
      </p>
      {cargando ? (
        <Loader />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : url.startsWith('data:image/') ? (
        <img className="comprobante-grande" src={url} alt={`Comprobante de ${s.nombre}`} />
      ) : url.startsWith('data:application/pdf') ? (
        <>
          <iframe className="comprobante-pdf" src={url} title={`Comprobante de ${s.nombre}`} />
          <a className="btn btn-outline btn-sm" href={url} download={`comprobante-${s.ruc}.pdf`}>
            <FileText size={15} /> Descargar PDF
          </a>
        </>
      ) : (
        <Alert>Sin comprobante.</Alert>
      )}
      {s.estado === 'pendiente' && (
        <div className="row-gap">
          <button className="btn btn-teal" onClick={onAprobar}>
            <Check size={16} /> Aprobar y crear cuenta
          </button>
          <button className="btn btn-ghost" onClick={onRechazar}>
            <X size={16} /> Rechazar
          </button>
        </div>
      )}
    </div>
  );
}

function Rechazar({ s, onListo }: { s: SolicitudPlan; onListo: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const motivos = ['El monto transferido no coincide.', 'No recibimos la transferencia.', 'El comprobante no se puede leer.'];

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (motivo.trim().length < 5) {
      setError('Escribe el motivo (mínimo 5 caracteres).');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await adminApi.rechazarSolicitud(s.id, motivo.trim());
      onListo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo rechazar');
      setEnviando(false);
    }
  }

  return (
    <form className="stack" onSubmit={enviar} noValidate>
      <p className="muted">
        Le enviaremos el motivo a <b>{s.email}</b> para que pueda corregirlo y volver a enviar la solicitud.
      </p>
      <div className="org-rapidos">
        {motivos.map((m) => (
          <button key={m} type="button" className="btn btn-outline btn-sm" onClick={() => setMotivo(m)}>
            {m}
          </button>
        ))}
      </div>
      <Field label="Motivo" error={error}>
        <textarea className="input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} autoFocus />
      </Field>
      <button className="btn btn-danger" disabled={enviando}>
        {enviando ? 'Rechazando…' : 'Rechazar solicitud'}
      </button>
    </form>
  );
}
