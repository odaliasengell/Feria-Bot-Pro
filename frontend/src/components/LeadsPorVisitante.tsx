import { useState } from 'react';
import { FileSpreadsheet, Inbox, Mail, Phone, Search, Store } from 'lucide-react';
import type { Calificacion, EstadoLead, LeadDetalle, PaginaLeadsPorVisitante, VisitanteConLeads } from '../types';
import { leadsApi, todasLasPaginas } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { mensajeError, useToast } from '../context/ToastContext';
import { useDebounce, usePaginado } from '../lib/usePaginado';
import { CALIFICACIONES, CALIFICACION_ORDEN, ESTADOS_LEAD, ESTADO_LEAD_ORDEN, fechaHora, haceCuanto } from '../lib/utils';
import { descargarExcel } from '../lib/excel';
import { Alert, Avatar, CalificacionBadge, EmptyState, Loader } from './ui';
import Paginacion from './Paginacion';
import PanelLateral, { DatoPanel } from './PanelLateral';
import ListaVistas, { CeldaPrincipal, Etiquetas, SelectorVista, useVista } from './ListaVistas';

/** El interés más alto entre los leads del visitante (para la columna «Mejor interés»). */
function mejorInteres(leads: LeadDetalle[]): Calificacion {
  return [...leads].sort((a, b) => CALIFICACION_ORDEN.indexOf(a.calificacion) - CALIFICACION_ORDEN.indexOf(b.calificacion))[0]!.calificacion;
}

/**
 * Leads de la feria para el organizador: una fila por visitante con las empresas que lo registraron como chips
 * (antes el mismo visitante salía una vez por empresa). Al hacer clic, el panel muestra cada empresa con su
 * calificación, nota y estado.
 */
export default function LeadsPorVisitante({ feriaId, archivo, encabezado }: { feriaId: string; archivo: string; encabezado?: (d: PaginaLeadsPorVisitante) => React.ReactNode }) {
  const [q, setQ] = useState('');
  const [cal, setCal] = useState<Calificacion | ''>('');
  const [estado, setEstado] = useState<EstadoLead | ''>('');
  const [empresaId, setEmpresaId] = useState('');
  const busqueda = useDebounce(q.trim());
  const filtro = { feriaId, q: busqueda, calificacion: cal, estado, ...(empresaId ? { empresaId } : {}) };
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([feriaId, busqueda, cal, estado, empresaId]);
  const { data, cargando, error, recargar } = useAsync(() => leadsApi.porVisitante({ ...filtro, pagina, porPagina }), [JSON.stringify(filtro), pagina, porPagina]);
  const [abierto, setAbierto] = useState<VisitanteConLeads | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [vista, setVista] = useVista('leads-feria', true);
  const toast = useToast();

  async function exportar() {
    setDescargando(true);
    try {
      const grupos = await todasLasPaginas((p) => leadsApi.porVisitante({ ...filtro, pagina: p, porPagina: 100 }));
      descargarExcel(
        archivo,
        [
          ['Visitante', 'Código', 'Correo', 'Teléfono', 'Empresa del visitante', 'Ciudad', 'Empresa expositora', 'Stand', 'Calificación', 'Estado', 'Nota', 'Fecha'],
          ...grupos.flatMap((g) =>
            g.leads.map((l) => [
              g.visitante.nombre, g.visitante.codigo, g.visitante.email ?? '', g.visitante.telefono, g.visitante.empresa, g.visitante.ciudad,
              l.empresa?.nombre ?? '', l.empresa?.stand ?? '', CALIFICACIONES[l.calificacion].label, ESTADOS_LEAD[l.estado]?.label ?? l.estado,
              l.nota, fechaHora(l.actualizadoEn),
            ]),
          ),
        ],
        { hoja: 'Leads', ajustar: [10] },
      );
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo exportar'));
    } finally {
      setDescargando(false);
    }
  }

  if (cargando && !data) return <Loader />;
  if (error && !data)
    return (
      <Alert>
        {error}{' '}
        <button type="button" className="link-btn" onClick={recargar}>
          Reintentar
        </button>
      </Alert>
    );
  const grupos = data?.items ?? [];
  const filtrando = !!(busqueda || cal || estado || empresaId);

  return (
    <>
      {data && encabezado?.(data)}
      <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
        <div className="toolbar toolbar-fija">
          <div className="search">
            <Search size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar visitante, empresa, nota…" aria-label="Buscar leads" />
          </div>
          <select className="input input-sm" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} aria-label="Filtrar por empresa">
            <option value="">Todas las empresas</option>
            {(data?.empresas ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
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
          <button className="btn btn-outline btn-sm" onClick={exportar} disabled={!data?.total || descargando}>
            <FileSpreadsheet size={15} /> {descargando ? 'Exportando…' : 'Excel'}
          </button>
          <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por empresa', icono: Store }} />
        </div>

        {grupos.length === 0 ? (
          <EmptyState icon={<Inbox />} title={data?.totalSinFiltros ? 'Sin resultados' : 'Aún no hay leads'}>
            {data?.totalSinFiltros ? 'Prueba con otro filtro.' : 'Aparecerán cuando las empresas escaneen el QR de los visitantes en sus stands.'}
          </EmptyState>
        ) : (
          <ListaVistas
            vista={vista}
            items={grupos}
            id={(g) => g.visitante.id}
            abiertoId={abierto?.visitante.id}
            onAbrir={setAbierto}
            etiqueta={(g) => `Ver detalle de ${g.visitante.nombre}`}
            columnas={[
              {
                titulo: 'Visitante',
                celda: (g) => (
                  <CeldaPrincipal
                    avatar={<Avatar nombre={g.visitante.nombre} size={32} />}
                    titulo={g.visitante.nombre}
                    detalle={[g.visitante.email, g.visitante.telefono].filter(Boolean).join(' · ') || '—'}
                  />
                ),
              },
              { titulo: 'Empresas que lo registraron', celda: (g) => <Etiquetas items={g.leads.map((l) => l.empresa?.nombre ?? '').filter(Boolean)} />, secundaria: true },
              {
                titulo: 'Mejor interés',
                celda: (g) => (
                  <>
                    <CalificacionBadge c={mejorInteres(g.leads)} />
                    <div className="small muted">{haceCuanto(g.ultimo)}</div>
                  </>
                ),
              },
            ]}
            tarjeta={(g) => ({
              avatar: <Avatar nombre={g.visitante.nombre} size={40} />,
              estado: <CalificacionBadge c={mejorInteres(g.leads)} />,
              titulo: g.visitante.nombre,
              subtitulo: g.visitante.telefono || g.visitante.email || '—',
              etiquetas: <Etiquetas items={g.leads.map((l) => l.empresa?.nombre ?? '').filter(Boolean)} max={3} />,
              pie: `${g.leads.length} ${g.leads.length === 1 ? 'stand' : 'stands'} · ${haceCuanto(g.ultimo)}`,
            })}
            grupo={{ etiqueta: 'Por empresa', de: (g) => g.leads.map((l) => l.empresa?.nombre ?? '').filter(Boolean) }}
          />
        )}
        <div className="table-foot muted small">
          <span>
            {data?.total ?? 0} {data?.total === 1 ? 'visitante' : 'visitantes'} · {data?.totalSinFiltros ?? 0} contactos en total
            {filtrando ? ' (con filtros)' : ''}
          </span>
          <Paginacion pagina={pagina} porPagina={porPagina} total={data?.total ?? 0} onPagina={setPagina} onPorPagina={setPorPagina} />
        </div>
      </div>

      {abierto && (
        <PanelLateral
          open
          onClose={() => setAbierto(null)}
          titulo={abierto.visitante.nombre}
          subtitulo={[abierto.visitante.empresa, abierto.visitante.ciudad].filter(Boolean).join(' · ')}
        >
          <div className="panel-acciones">
            {abierto.visitante.email && (
              <a className="btn btn-outline btn-sm" href={`mailto:${abierto.visitante.email}`}>
                <Mail size={15} /> Escribir
              </a>
            )}
            {abierto.visitante.telefono && (
              <a className="btn btn-outline btn-sm" href={`tel:${abierto.visitante.telefono}`}>
                <Phone size={15} /> Llamar
              </a>
            )}
          </div>
          <DatoPanel etiqueta="Correo">{abierto.visitante.email || '—'}</DatoPanel>
          <DatoPanel etiqueta="Teléfono">{abierto.visitante.telefono || '—'}</DatoPanel>
          <div className="panel-seccion">
            <span className="panel-seccion-titulo">
              {abierto.leads.length === 1 ? '1 empresa lo registró' : `${abierto.leads.length} empresas lo registraron`}
            </span>
            <ul className="panel-leads">
              {abierto.leads.map((l) => (
                <li key={l.id}>
                  <div className="panel-lead-cabecera">
                    <strong>{l.empresa?.nombre}</strong>
                    <span className="code">Stand {l.empresa?.stand}</span>
                  </div>
                  <div className="panel-lead-fila">
                    <CalificacionBadge c={l.calificacion} />
                    <span className={`badge tone-${ESTADOS_LEAD[l.estado].tone}`} title="El seguimiento lo lleva la empresa">
                      {ESTADOS_LEAD[l.estado].label}
                    </span>
                  </div>
                  {l.nota && <p className="panel-lead-nota">{l.nota}</p>}
                  <span className="muted small">
                    {fechaHora(l.actualizadoEn)}
                    {l.registradoPor && ` · por ${l.registradoPor}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </PanelLateral>
      )}
    </>
  );
}
