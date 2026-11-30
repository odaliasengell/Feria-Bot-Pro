import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Archive, ArchiveRestore, Building2, CheckCheck, Clock, Copy, Inbox, Mail, MailOpen, MapPin, MessageCircle, Phone, Save, Tags, Trash2 } from 'lucide-react';
import type { DatosContacto, MensajeContacto } from '../../types';
import { adminApi, contactoApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { usePaginado } from '../../lib/usePaginado';
import { numeroWhatsapp, olvidarContacto } from '../../lib/useContacto';
import { fechaHora, haceCuanto } from '../../lib/utils';
import { Alert, Avatar, Card, EmptyState, Field, Loader, PageHeader } from '../../components/ui';
import PanelLateral from '../../components/PanelLateral';
import ListaVistas, { CeldaPrincipal, SelectorVista, useVista } from '../../components/ListaVistas';
import Paginacion from '../../components/Paginacion';
import { REDES } from '../../components/IconosRedes';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';
import { errorEmail, errorTelefono } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';

/** Avisa al menú lateral que cambió la cantidad de mensajes sin leer. */
export const EVENTO_MENSAJES = 'feriabot:mensajes';

const ASUNTO: Record<string, { label: string; tone: string }> = {
  demo: { label: 'Demostración', tone: 'blue' },
  planes: { label: 'Planes y precios', tone: 'navy' },
  soporte: { label: 'Soporte', tone: 'orange' },
  otro: { label: 'Otro', tone: 'gray' },
};

type Vista = 'bandeja' | 'archivados' | 'datos';

/** Super Administrador: mensajes del formulario de Contacto y los datos de contacto que se muestran en la web. */
export default function AdminMensajes() {
  const [vista, setVista] = useState<Vista>('bandeja');
  return (
    <>
      <PageHeader title="Mensajes" subtitle="Lo que escriben en el formulario de Contacto de la web, y los datos de contacto que se publican." />
      <div className="seg mensajes-vistas" role="tablist" aria-label="Mensajes">
        {(
          [
            ['bandeja', 'Bandeja'],
            ['archivados', 'Archivados'],
            ['datos', 'Datos de contacto en la web'],
          ] as [Vista, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={vista === id} className={vista === id ? 'active' : ''} onClick={() => setVista(id)}>
            {label}
          </button>
        ))}
      </div>
      {vista === 'datos' ? <DatosWeb /> : <Bandeja key={vista} archivados={vista === 'archivados'} />}
    </>
  );
}

function Bandeja({ archivados }: { archivados: boolean }) {
  const { pagina, porPagina, setPagina, setPorPagina } = usePaginado([archivados]);
  const { data, cargando, error, recargar } = useAsync(() => adminApi.mensajes(pagina, porPagina, archivados), [pagina, porPagina, archivados]);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const toast = useToast();
  const confirmar = useConfirmar();
  const abierto = data?.items.find((m) => m.id === abiertoId) ?? null;
  const [vista, setVista] = useVista('admin-mensajes', true);

  async function marcar(id: string, cambios: { leido?: boolean; respondido?: boolean; archivado?: boolean }, aviso?: string) {
    try {
      await adminApi.marcarMensaje(id, cambios);
      recargar();
      window.dispatchEvent(new Event(EVENTO_MENSAJES));
      if (aviso) toast.exito(aviso);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo actualizar el mensaje.'));
    }
  }

  async function eliminar(m: MensajeContacto) {
    const ok = await confirmar({
      titulo: 'Eliminar mensaje',
      mensaje: <p>¿Eliminar el mensaje de <b>{m.nombre}</b>? No se puede deshacer.</p>,
      confirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    try {
      await adminApi.eliminarMensaje(m.id);
      setAbiertoId(null);
      recargar();
      window.dispatchEvent(new Event(EVENTO_MENSAJES));
      toast.exito('Mensaje eliminado.');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo eliminar el mensaje.'));
    }
  }

  function abrir(m: MensajeContacto) {
    setAbiertoId(m.id);
    if (!m.leidoEn) marcar(m.id, { leido: true });
  }

  return (
    <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
      <div className="toolbar">
        <strong className="toolbar-titulo">
          {archivados ? 'Mensajes archivados' : `Bandeja${data?.sinLeer ? ` · ${data.sinLeer} sin leer` : ''}`}
        </strong>
        <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por asunto', icono: Tags }} />
      </div>
      {cargando && !data ? (
        <Loader />
      ) : error && !data ? (
        <Alert>{error}</Alert>
      ) : !data?.items.length ? (
        <EmptyState icon={archivados ? <Archive /> : <Inbox />} title={archivados ? 'No hay mensajes archivados' : 'No hay mensajes en la bandeja'}>
          {archivados ? 'Los mensajes que archives aparecerán aquí.' : 'Cuando alguien escriba desde la página de Contacto, aparecerá aquí.'}
        </EmptyState>
      ) : (
        <>
          <ListaVistas
            vista={vista}
            items={data.items}
            id={(m) => m.id}
            abiertoId={abiertoId}
            onAbrir={abrir}
            etiqueta={(m) => `Abrir el mensaje de ${m.nombre}`}
            columnas={[
              {
                titulo: 'Quién escribe',
                celda: (m) => (
                  <div className={`mensaje-celda ${m.leidoEn ? '' : 'is-nuevo'}`}>
                    <CeldaPrincipal avatar={<Avatar nombre={m.nombre} size={32} />} titulo={m.empresa ? `${m.nombre} · ${m.empresa}` : m.nombre} detalle={m.mensaje} />
                  </div>
                ),
              },
              { titulo: 'Asunto', celda: (m) => <span className={`badge tone-${(ASUNTO[m.asunto] ?? ASUNTO.otro!).tone}`}>{(ASUNTO[m.asunto] ?? ASUNTO.otro!).label}</span>, clase: 'nowrap', secundaria: true },
              { titulo: 'Estado', celda: (m) => <EstadoMensaje m={m} detalle />, clase: 'nowrap' },
              {
                titulo: 'Recibido',
                celda: (m) => (
                  <time className="muted small nowrap" dateTime={m.creadoEn} title={fechaHora(m.creadoEn)}>
                    {haceCuanto(m.creadoEn)}
                  </time>
                ),
                secundaria: true,
              },
            ]}
            tarjeta={(m) => ({
              avatar: <Avatar nombre={m.nombre} size={40} />,
              estado: <EstadoMensaje m={m} detalle />,
              titulo: m.nombre,
              subtitulo: m.mensaje,
              etiquetas: (
                <span className="lv-etiquetas">
                  <span className={`badge tone-${(ASUNTO[m.asunto] ?? ASUNTO.otro!).tone}`}>{(ASUNTO[m.asunto] ?? ASUNTO.otro!).label}</span>
                  {m.empresa && <span className="lv-etiqueta">{m.empresa}</span>}
                </span>
              ),
              pie: haceCuanto(m.creadoEn),
            })}
            grupo={{
              etiqueta: 'Por asunto',
              de: (m) => (ASUNTO[m.asunto] ?? ASUNTO.otro!).label,
              orden: Object.values(ASUNTO).map((x) => x.label),
            }}
          />
          <div className="table-foot muted small">
            <span>{data.total} mensajes</span>
            <Paginacion pagina={pagina} porPagina={porPagina} total={data.total} onPagina={setPagina} onPorPagina={setPorPagina} etiqueta="mensajes" />
          </div>
        </>
      )}

      <PanelLateral
        open={!!abierto}
        onClose={() => setAbiertoId(null)}
        titulo={abierto?.nombre ?? ''}
        subtitulo={abierto && (abierto.empresa || 'Persona particular')}
        pie={
          abierto && (
            <div className="mensaje-pie">
              <a className="btn btn-primary" href={`mailto:${abierto.email}?subject=${encodeURIComponent('FeriaBot Pro: tu consulta')}`}>
                <Mail size={16} /> Responder por correo
              </a>
              {abierto.telefono && (
                <a className="btn btn-outline" href={`https://wa.me/${numeroWhatsapp(abierto.telefono)}`} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={16} /> WhatsApp
                </a>
              )}
            </div>
          )
        }
      >
        {abierto && <DetalleMensaje m={abierto} marcar={marcar} eliminar={eliminar} cerrar={() => setAbiertoId(null)} />}
      </PanelLateral>
    </div>
  );
}

/** En la lista solo se marca lo que importa: lo nuevo (además va en negrita) y lo ya respondido. */
function EstadoMensaje({ m, detalle = false }: { m: MensajeContacto; detalle?: boolean }) {
  if (m.respondidoEn) return <span className="badge tone-teal">Respondido</span>;
  if (!m.leidoEn) return <span className="badge tone-red">Nuevo</span>;
  return detalle ? <span className="badge tone-orange">Pendiente de respuesta</span> : null;
}

function DetalleMensaje({
  m,
  marcar,
  eliminar,
  cerrar,
}: {
  m: MensajeContacto;
  marcar: (id: string, cambios: { leido?: boolean; respondido?: boolean; archivado?: boolean }, aviso?: string) => void;
  eliminar: (m: MensajeContacto) => void;
  cerrar: () => void;
}) {
  const toast = useToast();
  const asunto = ASUNTO[m.asunto] ?? ASUNTO.otro!;
  const copiar = (texto: string, que: string) =>
    navigator.clipboard?.writeText(texto).then(
      () => toast.exito(`${que} copiado.`),
      () => toast.error('No se pudo copiar.'),
    );

  return (
    <>
      <div className="mensaje-etiquetas">
        <span className={`badge tone-${asunto.tone}`}>{asunto.label}</span>
        <EstadoMensaje m={m} detalle />
      </div>

      <div className="panel-seccion">
        <span className="panel-seccion-titulo">Mensaje</span>
        <blockquote className="mensaje-texto">{m.mensaje}</blockquote>
        <span className="muted small">Recibido el {fechaHora(m.creadoEn)}</span>
      </div>

      <div className="panel-seccion">
        <span className="panel-seccion-titulo">Cómo contactarle</span>
        <dl className="mensaje-datos">
          <Dato icono={<Mail size={16} />} etiqueta="Correo">
            <a href={`mailto:${m.email}`}>{m.email}</a>
            <button type="button" className="icon-btn" onClick={() => copiar(m.email, 'Correo')} aria-label="Copiar el correo" title="Copiar">
              <Copy size={14} />
            </button>
          </Dato>
          <Dato icono={<Phone size={16} />} etiqueta="Teléfono">
            {m.telefono ? (
              <>
                <a href={`tel:${m.telefono}`}>{m.telefono}</a>
                <button type="button" className="icon-btn" onClick={() => copiar(m.telefono, 'Teléfono')} aria-label="Copiar el teléfono" title="Copiar">
                  <Copy size={14} />
                </button>
              </>
            ) : (
              <span className="muted">No lo dejó</span>
            )}
          </Dato>
          <Dato icono={<Building2 size={16} />} etiqueta="Empresa">
            {m.empresa || <span className="muted">No la indicó</span>}
          </Dato>
        </dl>
      </div>

      <div className="panel-seccion">
        <span className="panel-seccion-titulo">Seguimiento</span>
        <button
          type="button"
          className={`btn btn-block ${m.respondidoEn ? 'btn-outline' : 'btn-accent'}`}
          onClick={() => marcar(m.id, { respondido: !m.respondidoEn }, m.respondidoEn ? 'Se quitó «respondido».' : 'Marcado como respondido.')}
        >
          <CheckCheck size={16} /> {m.respondidoEn ? 'Quitar «respondido»' : 'Ya le respondí'}
        </button>
        {m.respondidoEn && <span className="muted small">Respondido el {fechaHora(m.respondidoEn)}</span>}
        <div className="mensaje-acciones">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              cerrar();
              marcar(m.id, { archivado: !m.archivadoEn }, m.archivadoEn ? 'Mensaje devuelto a la bandeja.' : 'Mensaje archivado.');
            }}
          >
            {m.archivadoEn ? <ArchiveRestore size={15} /> : <Archive size={15} />} {m.archivadoEn ? 'Devolver a la bandeja' : 'Archivar'}
          </button>
          {!m.archivadoEn && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                cerrar();
                marcar(m.id, { leido: false });
              }}
            >
              <MailOpen size={15} /> Marcar como no leído
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm texto-peligro" onClick={() => eliminar(m)}>
            <Trash2 size={15} /> Eliminar
          </button>
        </div>
      </div>
    </>
  );
}

function Dato({ icono, etiqueta, children }: { icono: ReactNode; etiqueta: string; children: ReactNode }) {
  return (
    <div className="mensaje-dato">
      <dt>
        {icono} {etiqueta}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

const VACIO: DatosContacto = { whatsapp: '', email: '', horario: '', ciudad: '', instagram: '', facebook: '', linkedin: '', tiktok: '' };

function DatosWeb() {
  const [d, setD] = useState<DatosContacto | null>(null);
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  useEffect(() => {
    contactoApi.datos().then(setD).catch(() => setD(VACIO));
  }, []);
  const url = (v: string) => (v && !/^https:\/\/\S+\.\S+/.test(v) ? 'El enlace debe empezar con https://' : null);
  const v = useValidacion({
    whatsapp: d ? errorTelefono(d.whatsapp, false) : null,
    email: d ? errorEmail(d.email, false) : null,
    instagram: d ? url(d.instagram) : null,
    facebook: d ? url(d.facebook) : null,
    linkedin: d ? url(d.linkedin) : null,
    tiktok: d ? url(d.tiktok) : null,
  });
  if (!d) return <Loader />;
  const set = (k: keyof DatosContacto) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar() || !d) return;
    setGuardando(true);
    try {
      setD(await adminApi.guardarContacto(d));
      olvidarContacto();
      toast.exito('Datos de contacto guardados. Ya se ven en la web.');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudieron guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="datos-web" onSubmit={guardar} noValidate>
      <p className="muted">
        Se muestran en la página de Contacto y en el pie de la web; lo que quede vacío no se muestra. El correo comercial también recibe un aviso por
        cada mensaje nuevo.
      </p>
      <div className="datos-web-grupos">
        <Card title="Cómo te contactan">
          <div className="form-grid">
            <Field label="WhatsApp" error={v.error('whatsapp')} opcional>
              <ConIcono icono={<MessageCircle size={16} />}>
                <input className="input" type="tel" value={d.whatsapp} onChange={set('whatsapp')} onBlur={v.tocar('whatsapp')} placeholder="0991234567" />
              </ConIcono>
            </Field>
            <Field label="Correo comercial" error={v.error('email')} opcional>
              <ConIcono icono={<Mail size={16} />}>
                <input className="input" type="email" value={d.email} onChange={set('email')} onBlur={v.tocar('email')} placeholder="ventas@tuempresa.com" />
              </ConIcono>
            </Field>
            <Field label="Horario de atención" opcional>
              <ConIcono icono={<Clock size={16} />}>
                <input className="input" value={d.horario} onChange={set('horario')} maxLength={120} placeholder="Lunes a viernes, 9:00 a 18:00" />
              </ConIcono>
            </Field>
            <Field label="Ciudad" opcional>
              <ConIcono icono={<MapPin size={16} />}>
                <input className="input" value={d.ciudad} onChange={set('ciudad')} maxLength={100} placeholder="Quito, Ecuador" />
              </ConIcono>
            </Field>
          </div>
        </Card>
        <Card title="Redes sociales">
          <div className="datos-web-redes">
            {REDES.map((r) => (
              <Field key={r.k} label={r.label} error={v.error(r.k)} opcional>
                <ConIcono icono={<r.icon size={16} />}>
                  <input className="input" type="url" value={d[r.k]} onChange={set(r.k)} onBlur={v.tocar(r.k)} placeholder={r.ejemplo} />
                </ConIcono>
              </Field>
            ))}
          </div>
        </Card>
      </div>
      <div className="datos-web-pie">
        <button className="btn btn-primary" disabled={guardando}>
          <Save size={16} /> {guardando ? 'Guardando…' : 'Guardar datos de contacto'}
        </button>
      </div>
    </form>
  );
}

function ConIcono({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <span className="input-con-icono">
      {icono}
      {children}
    </span>
  );
}
