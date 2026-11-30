import { useEffect, useState, type ReactNode } from 'react';
import { FileSpreadsheet, Inbox, Layers, Mail, Phone, Search } from 'lucide-react';
import type { Calificacion, EstadoLead, LeadDetalle, PaginaLeads } from '../types';
import { leadsApi, todasLasPaginas } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { mensajeError, useToast } from '../context/ToastContext';
import { useDebounce, usePaginado } from '../lib/usePaginado';
import { CALIFICACIONES, CALIFICACION_ORDEN, ESTADOS_LEAD, ESTADO_LEAD_ORDEN, fechaHora, haceCuanto } from '../lib/utils';
import { descargarExcel } from '../lib/excel';
import { Alert, Avatar, CalificacionBadge, EmptyState, Loader } from './ui';
import Paginacion from './Paginacion';
import PanelLateral, { DatoPanel } from './PanelLateral';
import ListaVistas, { CeldaPrincipal, SelectorVista, useVista } from './ListaVistas';

interface Props {
  /** Alcance: los leads de la empresa (su panel). */
  alcance: { feriaId?: string; empresaId?: string };
  archivo: string;
  /** Contenido sobre la tabla con las cifras de todo el alcance (tarjetas, barra de interés…). */
  encabezado?: (datos: PaginaLeads) => ReactNode;
}

/** Selector de estado del seguimiento (lo usan la tabla y el panel). */
export function EstadoLeadSelect({ valor, onCambio, deshabilitado, etiqueta }: { valor: EstadoLead; onCambio: (e: EstadoLead) => void; deshabilitado?: boolean; etiqueta: string }) {
  return (
    <select
      className={`input input-sm estado-lead tone-${ESTADOS_LEAD[valor]?.tone ?? 'gray'}`}
      value={valor}
      onChange={(e) => onCambio(e.target.value as EstadoLead)}
      onClick={(e) => e.stopPropagation()}
      disabled={deshabilitado}
      aria-label={etiqueta}
    >
      {ESTADO_LEAD_ORDEN.map((e) => (
        <option key={e} value={e}>
          {ESTADOS_LEAD[e].label}
        </option>
      ))}
    </select>
  );
}

/**
 * Leads de la empresa, paginados en el servidor. Una línea por contacto (nombre y, debajo, correo y teléfono),
 * calificación con la fecha y el estado del seguimiento; la nota y el resto de datos se ven en el panel lateral.
 */
export default function LeadsTabla({ alcance, archivo, encabezado }: Props) {
  const [q, setQ] = useState('');
  const [cal, setCal] = useState<Calificacion | ''>('');
  const [estado, setEstado] = useState<EstadoLead | ''>('');
  const busqueda = useDebounce(q.trim());
  const filtro = { ...alcance, q: busqueda, calificacion: cal, estado };
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([alcance, busqueda, cal, estado]);
  const { data, cargando, error: errorCarga, recargar, setData } = useAsync(
    () => leadsApi.pagina({ ...filtro, pagina, porPagina }),
    [JSON.stringify(filtro), pagina, porPagina],
  );
  const [abierto, setAbierto] = useState<LeadDetalle | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [vista, setVista] = useVista('leads-empresa', true);
  const toast = useToast();

  useEffect(() => {
    if (data && !cargando && data.items.length === 0 && data.total > 0 && pagina > 1) setPagina(Math.ceil(data.total / porPagina));
  }, [data, cargando, pagina, porPagina, setPagina]);

  /** Reemplaza un lead en la página cargada y en el panel abierto. */
  function reemplazar(l: LeadDetalle) {
    setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === l.id ? { ...x, ...l, visitante: x.visitante, empresa: x.empresa } : x)) } : d));
    setAbierto((a) => (a?.id === l.id ? { ...a, ...l, visitante: a.visitante, empresa: a.empresa } : a));
  }

  async function cambiarEstado(l: LeadDetalle, nuevo: EstadoLead) {
    setGuardando(l.id);
    try {
      reemplazar(await leadsApi.cambiarEstado(l.id, nuevo));
      toast.exito(`${l.visitante?.nombre ?? 'Contacto'}: ${ESTADOS_LEAD[nuevo].label.toLowerCase()}.`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo cambiar el estado'));
    } finally {
      setGuardando(null);
    }
  }

  async function exportar() {
    setDescargando(true);
    try {
      const todos = await todasLasPaginas((p) => leadsApi.pagina({ ...filtro, pagina: p, porPagina: 100 }));
      descargarExcel(
        archivo,
        [
          ['Fecha', 'Visitante', 'Código', 'Correo', 'Teléfono', 'Empresa del visitante', 'Ciudad', 'Calificación', 'Estado', 'Nota', 'Registrado por'],
          ...todos.map((l) => [
            fechaHora(l.creadoEn),
            l.visitante?.nombre ?? 'Visitante eliminado',
            l.visitante?.codigo ?? '',
            l.visitante?.email ?? '',
            l.visitante?.telefono ?? '',
            l.visitante?.empresa ?? '',
            l.visitante?.ciudad ?? '',
            CALIFICACIONES[l.calificacion].label,
            ESTADOS_LEAD[l.estado]?.label ?? l.estado,
            l.nota,
            l.registradoPor ?? '',
          ]),
        ],
        { hoja: 'Leads', ajustar: [9] },
      );
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo exportar'));
    } finally {
      setDescargando(false);
    }
  }

  if (cargando && !data) return <Loader />;
  if (errorCarga && !data)
    return (
      <Alert>
        {errorCarga}{' '}
        <button type="button" className="link-btn" onClick={recargar}>
          Reintentar
        </button>
      </Alert>
    );
  const hayLeads = (data?.totalSinFiltros ?? 0) > 0;
  const filtrando = !!(busqueda || cal || estado);
  const leads = data?.items ?? [];

  return (
    <>
      {data && encabezado?.(data)}
      <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
        <div className="toolbar toolbar-fija">
          <div className="search">
            <Search size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, correo, ciudad, nota…" aria-label="Buscar leads" />
          </div>
          <select className="input input-sm" value={cal} onChange={(e) => setCal(e.target.value as Calificacion | '')} aria-label="Filtrar por calificación">
            <option value="">Toda calificación</option>
            {CALIFICACION_ORDEN.map((c) => (
              <option key={c} value={c}>
                {CALIFICACIONES[c].label}
              </option>
            ))}
          </select>
          <select className="input input-sm" value={estado} onChange={(e) => setEstado(e.target.value as EstadoLead | '')} aria-label="Filtrar por estado">
            <option value="">Todo estado</option>
            {ESTADO_LEAD_ORDEN.map((e) => (
              <option key={e} value={e}>
                {ESTADOS_LEAD[e].label}
              </option>
            ))}
          </select>
          <button className="btn btn-outline btn-sm" onClick={exportar} disabled={!data?.total || descargando} title="Descarga en Excel lo que ves con la búsqueda y los filtros">
            <FileSpreadsheet size={15} /> {descargando ? 'Exportando…' : 'Excel'}
          </button>
          <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por seguimiento', icono: Layers }} />
        </div>

        {leads.length === 0 ? (
          <EmptyState icon={<Inbox />} title={hayLeads ? 'Sin resultados' : 'Aún no hay leads'}>
            {hayLeads ? 'Prueba con otro filtro.' : 'Los contactos aparecerán aquí cuando escanees el QR de los visitantes.'}
          </EmptyState>
        ) : (
          <ListaVistas
            vista={vista}
            items={leads}
            id={(l) => l.id}
            abiertoId={abierto?.id}
            onAbrir={setAbierto}
            etiqueta={(l) => `Ver detalle de ${l.visitante?.nombre ?? 'visitante'}`}
            columnas={[
              {
                titulo: 'Contacto',
                celda: (l) => (
                  <CeldaPrincipal
                    avatar={<Avatar nombre={l.visitante?.nombre ?? '?'} size={32} />}
                    titulo={l.visitante?.nombre ?? 'Visitante eliminado'}
                    detalle={[l.visitante?.email, l.visitante?.telefono].filter(Boolean).join(' · ') || '—'}
                  />
                ),
              },
              {
                titulo: 'Calificación',
                celda: (l) => (
                  <>
                    <CalificacionBadge c={l.calificacion} />
                    <div className="small muted">{haceCuanto(l.actualizadoEn)}</div>
                  </>
                ),
              },
              {
                titulo: 'Estado',
                celda: (l) => (
                  <EstadoLeadSelect
                    valor={l.estado}
                    onCambio={(e) => cambiarEstado(l, e)}
                    deshabilitado={guardando === l.id}
                    etiqueta={`Estado del lead de ${l.visitante?.nombre ?? 'visitante'}`}
                  />
                ),
                secundaria: true,
              },
            ]}
            tarjeta={(l) => ({
              avatar: <Avatar nombre={l.visitante?.nombre ?? '?'} size={40} />,
              estado: <CalificacionBadge c={l.calificacion} />,
              titulo: l.visitante?.nombre ?? 'Visitante eliminado',
              subtitulo: l.visitante?.telefono || l.visitante?.email || '—',
              etiquetas: (
                <span className="lv-etiquetas">
                  <span className={`badge tone-${ESTADOS_LEAD[l.estado]?.tone ?? 'gray'}`}>{ESTADOS_LEAD[l.estado]?.label ?? l.estado}</span>
                  {l.visitante?.empresa && <span className="lv-etiqueta">{l.visitante.empresa}</span>}
                </span>
              ),
              pie: l.nota ? `“${l.nota}”` : haceCuanto(l.actualizadoEn),
            })}
            grupo={{
              etiqueta: 'Por seguimiento',
              de: (l) => CALIFICACIONES[l.calificacion].label,
              orden: CALIFICACION_ORDEN.map((c) => CALIFICACIONES[c].label),
            }}
          />
        )}
        <div className="table-foot muted small">
          <span>{filtrando ? `${data?.total ?? 0} de ${data?.totalSinFiltros ?? 0} contactos` : `${data?.totalSinFiltros ?? 0} contactos`}</span>
          <Paginacion pagina={pagina} porPagina={porPagina} total={data?.total ?? 0} onPagina={setPagina} onPorPagina={setPorPagina} />
        </div>
      </div>

      {abierto && (
        <DetalleLead
          lead={abierto}
          onClose={() => setAbierto(null)}
          onEstado={(e) => cambiarEstado(abierto, e)}
          guardandoEstado={guardando === abierto.id}
          onGuardado={reemplazar}
        />
      )}
    </>
  );
}

/** Panel del lead para la empresa: datos de contacto, calificación y nota editables, estado del seguimiento. */
function DetalleLead({
  lead,
  onClose,
  onEstado,
  guardandoEstado,
  onGuardado,
}: {
  lead: LeadDetalle;
  onClose: () => void;
  onEstado: (e: EstadoLead) => void;
  guardandoEstado: boolean;
  onGuardado: (l: LeadDetalle) => void;
}) {
  const v = lead.visitante;
  const [cal, setCal] = useState<Calificacion>(lead.calificacion);
  const [nota, setNota] = useState(lead.nota);
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const cambio = cal !== lead.calificacion || nota.trim() !== lead.nota;

  async function guardar() {
    setGuardando(true);
    try {
      onGuardado(await leadsApi.guardar(lead.empresaId, lead.visitanteId, cal, nota.trim()));
      toast.exito('Contacto actualizado.');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <PanelLateral
      open
      onClose={onClose}
      titulo={v?.nombre ?? 'Visitante eliminado'}
      subtitulo={[v?.empresa, v?.ciudad].filter(Boolean).join(' · ')}
      pie={
        <button type="button" className="btn btn-primary btn-block" onClick={guardar} disabled={!cambio || guardando}>
          {guardando ? 'Guardando…' : 'Guardar calificación y nota'}
        </button>
      }
    >
      <div className="panel-acciones">
        {v?.email && (
          <a className="btn btn-outline btn-sm" href={`mailto:${v.email}`}>
            <Mail size={15} /> Escribir
          </a>
        )}
        {v?.telefono && (
          <a className="btn btn-outline btn-sm" href={`tel:${v.telefono}`}>
            <Phone size={15} /> Llamar
          </a>
        )}
      </div>
      <DatoPanel etiqueta="Correo">{v?.email || '—'}</DatoPanel>
      <DatoPanel etiqueta="Teléfono">{v?.telefono || '—'}</DatoPanel>
      <DatoPanel etiqueta="Escaneado">
        {fechaHora(lead.creadoEn)}
        {lead.registradoPor && <span className="muted"> · por {lead.registradoPor}</span>}
      </DatoPanel>
      <DatoPanel etiqueta="Seguimiento">
        <EstadoLeadSelect valor={lead.estado} onCambio={onEstado} deshabilitado={guardandoEstado} etiqueta="Estado del seguimiento" />
      </DatoPanel>
      <div className="panel-seccion">
        <span className="panel-seccion-titulo">Calificación</span>
        <div className="cal-grid">
          {CALIFICACION_ORDEN.map((c) => (
            <button key={c} type="button" className={`cal-option tone-${CALIFICACIONES[c].tone} ${cal === c ? 'active' : ''}`} onClick={() => setCal(c)} aria-pressed={cal === c}>
              {CALIFICACIONES[c].label}
            </button>
          ))}
        </div>
      </div>
      <label className="panel-seccion">
        <span className="panel-seccion-titulo">Nota interna</span>
        <textarea className="input" rows={5} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} placeholder="Ej. Pidió cotización para 20 unidades. Llamar el lunes." />
        <span className="muted small">
          Puedes agregarla o cambiarla en cualquier momento del seguimiento, también después de la feria. La ven tu empresa y
          la organización de la feria; el visitante no.
        </span>
      </label>
    </PanelLateral>
  );
}
