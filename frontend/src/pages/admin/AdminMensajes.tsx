import { useEffect, useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, CheckCheck, Mail, MailOpen, MessageCircle, Phone, Trash2 } from 'lucide-react';
import type { DatosContacto } from '../../types';
import { adminApi, contactoApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { usePaginado } from '../../lib/usePaginado';
import { olvidarContacto } from '../../lib/useContacto';
import { fechaHora } from '../../lib/utils';
import { Alert, Card, EmptyState, Field, Loader, PageHeader } from '../../components/ui';
import Paginacion from '../../components/Paginacion';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';

/** Avisa al menú lateral que cambió la cantidad de mensajes sin leer. */
export const EVENTO_MENSAJES = 'feriabot:mensajes';
import { errorEmail, errorTelefono } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';

const ASUNTO: Record<string, string> = { demo: 'Demostración', planes: 'Planes y precios', soporte: 'Soporte', otro: 'Otro' };

/** Super Administrador: mensajes del formulario de Contacto y los datos de contacto que se muestran en la web. */
export default function AdminMensajes() {
  return (
    <>
      <PageHeader title="Mensajes" subtitle="Lo que escriben en el formulario de Contacto de la web, y los datos de contacto que se publican." />
      <div className="mensajes-layout">
        <Bandeja />
        <DatosWeb />
      </div>
    </>
  );
}

function Bandeja() {
  const [archivados, setArchivados] = useState(false);
  const { pagina, porPagina, setPagina, setPorPagina } = usePaginado([archivados]);
  const { data, cargando, error, recargar } = useAsync(() => adminApi.mensajes(pagina, porPagina, archivados), [pagina, porPagina, archivados]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const toast = useToast();
  const confirmar = useConfirmar();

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

  async function eliminar(id: string, nombre: string) {
    const ok = await confirmar({
      titulo: 'Eliminar mensaje',
      mensaje: <p>¿Eliminar el mensaje de <b>{nombre}</b>? No se puede deshacer.</p>,
      confirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    try {
      await adminApi.eliminarMensaje(id);
      setAbierto(null);
      recargar();
      window.dispatchEvent(new Event(EVENTO_MENSAJES));
      toast.exito('Mensaje eliminado.');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo eliminar el mensaje.'));
    }
  }

  return (
    <Card
      title={archivados ? 'Archivados' : `Bandeja${data?.sinLeer ? ` · ${data.sinLeer} sin leer` : ''}`}
      action={
        <div className="seg" role="tablist" aria-label="Mensajes">
          <button role="tab" aria-selected={!archivados} className={!archivados ? 'active' : ''} onClick={() => setArchivados(false)}>
            Bandeja
          </button>
          <button role="tab" aria-selected={archivados} className={archivados ? 'active' : ''} onClick={() => setArchivados(true)}>
            Archivados
          </button>
        </div>
      }
    >
      {cargando && !data ? (
        <Loader />
      ) : error && !data ? (
        <Alert>{error}</Alert>
      ) : !data?.items.length ? (
        <EmptyState icon={<Mail />} title={archivados ? 'No hay mensajes archivados' : 'No hay mensajes en la bandeja'}>
          {archivados ? 'Los mensajes que archives aparecerán aquí.' : 'Cuando alguien escriba desde la página de Contacto, aparecerá aquí.'}
        </EmptyState>
      ) : (
        <>
          <ul className="mensajes-lista">
            {data.items.map((m) => {
              const ver = abierto === m.id;
              return (
                <li key={m.id} className={`mensaje ${m.leidoEn ? '' : 'is-nuevo'}`}>
                  <button
                    type="button"
                    className="mensaje-cabecera"
                    aria-expanded={ver}
                    onClick={() => {
                      setAbierto(ver ? null : m.id);
                      if (!m.leidoEn) marcar(m.id, { leido: true });
                    }}
                  >
                    <span className="mensaje-quien">
                      <strong>{m.nombre}</strong>
                      {m.empresa && <span className="muted"> · {m.empresa}</span>}
                    </span>
                    <span className="badge tone-blue">{ASUNTO[m.asunto] ?? m.asunto}</span>
                    {m.respondidoEn && <span className="badge tone-teal">Respondido</span>}
                    <span className="muted small">{fechaHora(m.creadoEn)}</span>
                  </button>
                  {ver && (
                    <div className="mensaje-cuerpo">
                      <p>{m.mensaje}</p>
                      <div className="row-gap">
                        <a className="btn btn-primary btn-sm" href={`mailto:${m.email}?subject=${encodeURIComponent('FeriaBot Pro: tu consulta')}`}>
                          <Mail size={15} /> Responder a {m.email}
                        </a>
                        {m.telefono && (
                          <a className="btn btn-outline btn-sm" href={`tel:${m.telefono}`}>
                            <Phone size={15} /> {m.telefono}
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => marcar(m.id, { respondido: !m.respondidoEn }, m.respondidoEn ? undefined : 'Marcado como respondido.')}
                        >
                          <CheckCheck size={15} /> {m.respondidoEn ? 'Quitar «respondido»' : 'Marcar como respondido'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setAbierto(null);
                            marcar(m.id, { archivado: !m.archivadoEn }, m.archivadoEn ? 'Mensaje devuelto a la bandeja.' : 'Mensaje archivado.');
                          }}
                        >
                          {m.archivadoEn ? <ArchiveRestore size={15} /> : <Archive size={15} />} {m.archivadoEn ? 'Devolver a la bandeja' : 'Archivar'}
                        </button>
                        {!m.archivadoEn && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => marcar(m.id, { leido: false })}>
                            <MailOpen size={15} /> No leído
                          </button>
                        )}
                        <button type="button" className="icon-btn danger" onClick={() => eliminar(m.id, m.nombre)} aria-label={`Eliminar el mensaje de ${m.nombre}`} title="Eliminar">
                          <Trash2 size={16} />
                        </button>
                        {m.respondidoEn && <span className="muted small">Respondido el {fechaHora(m.respondidoEn)}</span>}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Paginacion pagina={pagina} porPagina={porPagina} total={data.total} onPagina={setPagina} onPorPagina={setPorPagina} etiqueta="mensajes" />
        </>
      )}
    </Card>
  );
}

const VACIO: DatosContacto = { whatsapp: '', email: '', horario: '', ciudad: '', instagram: '', facebook: '', linkedin: '', tiktok: '' };
const REDES: { k: keyof DatosContacto; label: string }[] = [
  { k: 'instagram', label: 'Instagram' },
  { k: 'facebook', label: 'Facebook' },
  { k: 'linkedin', label: 'LinkedIn' },
  { k: 'tiktok', label: 'TikTok' },
];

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
    <Card title="Datos de contacto en la web">
      <form className="stack" onSubmit={guardar} noValidate>
        <p className="muted small">Se muestran en la página de Contacto y en el pie. Lo que quede vacío no se muestra.</p>
        <Field label="WhatsApp" error={v.error('whatsapp')} opcional>
          <input className="input" type="tel" value={d.whatsapp} onChange={set('whatsapp')} onBlur={v.tocar('whatsapp')} placeholder="0991234567" />
        </Field>
        <Field label="Correo comercial" hint="También recibe un aviso por cada mensaje nuevo." error={v.error('email')} opcional>
          <input className="input" type="email" value={d.email} onChange={set('email')} onBlur={v.tocar('email')} placeholder="ventas@tuempresa.com" />
        </Field>
        <Field label="Horario de atención" opcional>
          <input className="input" value={d.horario} onChange={set('horario')} maxLength={120} placeholder="Lunes a viernes, 9:00 a 18:00" />
        </Field>
        <Field label="Ciudad" opcional>
          <input className="input" value={d.ciudad} onChange={set('ciudad')} maxLength={100} placeholder="Quito, Ecuador" />
        </Field>
        {REDES.map((r) => (
          <Field key={r.k} label={r.label} error={v.error(r.k as 'instagram')} opcional>
            <input className="input" type="url" value={d[r.k]} onChange={set(r.k)} onBlur={v.tocar(r.k as 'instagram')} placeholder="https://" />
          </Field>
        ))}
        <button className="btn btn-primary" disabled={guardando}>
          <MessageCircle size={16} /> {guardando ? 'Guardando…' : 'Guardar datos de contacto'}
        </button>
      </form>
    </Card>
  );
}
