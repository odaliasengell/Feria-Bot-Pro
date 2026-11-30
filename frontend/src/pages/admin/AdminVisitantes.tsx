import { useState } from 'react';
import { FileSpreadsheet, Mail, Search, ShieldCheck, Store, Trash2, Users } from 'lucide-react';
import PanelLateral, { DatoPanel } from '../../components/PanelLateral';
import ListaVistas, { CeldaPrincipal, Etiquetas, SelectorVista, useVista } from '../../components/ListaVistas';
import type { VisitanteAdminFila } from '../../types';
import { adminApi, politicaApi, todasLasPaginas, visitantesApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';
import { ESTADO_FERIA } from '../../lib/ferias';
import { codigoOculto, fecha, fechaHora, haceCuanto, rangoFechas } from '../../lib/utils';
import { descargarExcel } from '../../lib/excel';
import { useDebounce, usePaginado } from '../../lib/usePaginado';
import { Alert, Avatar, EmptyState, Loader, PageHeader } from '../../components/ui';
import Paginacion from '../../components/Paginacion';
import { ORIGEN_ACEPTACION } from './AdminRegistros';

/** Todos los visitantes de la plataforma. Cada ficha que se abre queda en el registro de actividad. */
export default function AdminVisitantes() {
  const [q, setQ] = useState('');
  const busqueda = useDebounce(q.trim());
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([busqueda]);
  const { data, cargando, error, recargar } = useAsync(() => adminApi.visitantes({ q: busqueda, pagina, porPagina }), [busqueda, pagina, porPagina]);
  const [viendo, setViendo] = useState<VisitanteAdminFila | null>(null);
  const [exportando, setExportando] = useState(false);
  const [vista, setVista] = useVista('admin-visitantes', true);
  const { data: politica } = useAsync(() => politicaApi.version(), []);
  const toast = useToast();
  const confirmar = useConfirmar();

  async function eliminar(v: VisitanteAdminFila) {
    const ok = await confirmar({
      titulo: 'Eliminar cuenta de visitante',
      mensaje: (
        <>
          <p>
            ¿Eliminar la cuenta de <b>{v.nombre}</b> ({v.codigo})?
          </p>
          <p className="muted small">
            Se borra de las {v.ferias} {v.ferias === 1 ? 'feria' : 'ferias'} en que está inscrito, con sus leads y fichas vistas. No se puede deshacer y
            queda en el registro de actividad.
          </p>
        </>
      ),
      confirmar: 'Eliminar cuenta',
      peligro: true,
    });
    if (!ok) return;
    try {
      await visitantesApi.eliminar(v.id);
      toast.exito(`Cuenta de ${v.nombre} eliminada.`);
      setViendo(null);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo eliminar.'));
    }
  }

  async function exportar() {
    setExportando(true);
    try {
      const todos = await todasLasPaginas((p) => adminApi.visitantes({ q: busqueda, pagina: p, porPagina: 100 }));
      descargarExcel('visitantes-feriabot', [
        ['Código', 'Nombre', 'Correo', 'Teléfono', 'Empresa', 'Ciudad', 'Ferias', 'Registro', 'Política aceptada', 'Versión'],
        ...todos.map((v) => [
          v.codigo, v.nombre, v.email, v.telefono, v.empresa, v.ciudad, String(v.ferias), fecha(v.creadoEn),
          v.politicaAceptadaEn ? fechaHora(v.politicaAceptadaEn) : '', v.politicaVersion ?? '',
        ]),
      ], { hoja: 'Visitantes' });
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo exportar.'));
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Visitantes"
        subtitle="Todos los visitantes registrados en la plataforma, con sus ferias y la constancia de su consentimiento."
      />
      <p className="aviso-datos small">
        <ShieldCheck size={15} /> Datos personales protegidos por la LOPDP: úsalos solo para administrar la plataforma y dar soporte. Cada ficha que
        abres queda registrada.
      </p>
      {cargando && !data ? (
        <Loader />
      ) : error && !data ? (
        <Alert>{error}</Alert>
      ) : (
        <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
          <div className="toolbar">
            <div className="search">
              <Search size={17} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, código, correo, teléfono, ciudad…" aria-label="Buscar visitantes" />
            </div>
            <button className="btn btn-outline btn-sm" onClick={exportar} disabled={!data?.total || exportando}>
              <FileSpreadsheet size={15} /> {exportando ? 'Exportando…' : 'Excel'}
            </button>
            <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por feria', icono: Store }} />
          </div>
          {!data?.items.length ? (
            <EmptyState icon={<Users />} title={busqueda ? 'Sin resultados' : 'Aún no hay visitantes'} />
          ) : (
            <ListaVistas
              vista={vista}
              items={data.items}
              id={(v) => v.id}
              abiertoId={viendo?.id}
              onAbrir={setViendo}
              etiqueta={(v) => `Ver detalle de ${v.nombre}`}
              columnas={[
                {
                  titulo: 'Visitante',
                  celda: (v) => (
                    <CeldaPrincipal
                      avatar={<Avatar nombre={v.nombre} size={32} />}
                      titulo={v.nombre}
                      detalle={
                        <>
                          {v.telefono || v.email || '—'} · <code className="code-mini">{codigoOculto(v.codigo)}</code>
                        </>
                      }
                    />
                  ),
                },
                { titulo: 'Ferias', celda: (v) => <Etiquetas items={v.feriasNombres ?? []} vacio="Sin ferias" />, secundaria: true },
                { titulo: 'Consentimiento', celda: (v) => <Consentimiento v={v} vigente={politica?.version} />, secundaria: true },
              ]}
              tarjeta={(v) => ({
                avatar: <Avatar nombre={v.nombre} size={40} />,
                estado: <EstadoConsentimiento v={v} vigente={politica?.version} />,
                titulo: v.nombre,
                subtitulo: v.telefono || v.email || [v.empresa, v.ciudad].filter(Boolean).join(' · ') || '—',
                etiquetas: <Etiquetas items={v.feriasNombres ?? []} max={3} vacio="Sin ferias" />,
                pie: <code className="code-mini">{codigoOculto(v.codigo)}</code>,
              })}
              grupo={{ etiqueta: 'Por feria', de: (v) => v.feriasNombres ?? [], sinGrupo: 'Sin ferias' }}
            />
          )}
          <div className="table-foot muted small">
            <span>{data?.total ?? 0} visitantes</span>
            <Paginacion pagina={pagina} porPagina={porPagina} total={data?.total ?? 0} onPagina={setPagina} onPorPagina={setPorPagina} />
          </div>
        </div>
      )}

      {viendo && (
        <PanelLateral
          open
          onClose={() => setViendo(null)}
          titulo={viendo.nombre}
          subtitulo={[viendo.empresa, viendo.ciudad].filter(Boolean).join(' · ') || undefined}
          pie={
            <div className="row-gap">
              {viendo.email && (
                <a className="btn btn-primary grow" href={`mailto:${viendo.email}`}>
                  <Mail size={16} /> Escribir
                </a>
              )}
              <button type="button" className="btn btn-outline danger-text" onClick={() => eliminar(viendo)}>
                <Trash2 size={16} /> Eliminar cuenta
              </button>
            </div>
          }
        >
          <DetalleVisitante id={viendo.id} />
        </PanelLateral>
      )}
    </>
  );
}

/** Insignia del consentimiento: vigente o hay que pedir que acepte la versión nueva. */
function EstadoConsentimiento({ v, vigente }: { v: VisitanteAdminFila; vigente?: string }) {
  if (!v.politicaAceptadaEn) return <span className="badge tone-gray">Sin constancia</span>;
  if (vigente && v.politicaVersion && v.politicaVersion !== vigente) return <span className="badge tone-red">Renovar</span>;
  return <span className="badge tone-teal">Vigente</span>;
}

function Consentimiento({ v, vigente }: { v: VisitanteAdminFila; vigente?: string }) {
  return (
    <span className="celda-dos-lineas">
      <EstadoConsentimiento v={v} vigente={vigente} />
      {v.politicaAceptadaEn && (
        <span className="muted small nowrap">
          {haceCuanto(v.politicaAceptadaEn)} · v{v.politicaVersion}
        </span>
      )}
    </span>
  );
}

function DetalleVisitante({ id }: { id: string }) {
  const { data: v, cargando, error } = useAsync(() => adminApi.visitante(id), [id]);
  if (cargando && !v) return <Loader />;
  if (error || !v) return <Alert>{error ?? 'No se pudo cargar.'}</Alert>;
  return (
    <div className="stack">
      <div>
        <DatoPanel etiqueta="Código">
          <code className="code">{v.codigo}</code>
        </DatoPanel>
        <DatoPanel etiqueta="Correo">{v.email || '—'}</DatoPanel>
        <DatoPanel etiqueta="Teléfono">{v.telefono || '—'}</DatoPanel>
        <DatoPanel etiqueta="Empresa · Ciudad">{[v.empresa, v.ciudad].filter(Boolean).join(' · ') || '—'}</DatoPanel>
        <DatoPanel etiqueta="Registro">{fechaHora(v.creadoEn)}</DatoPanel>
      </div>

      <h3 className="panel-seccion-titulo av-titulo">Ferias ({v.inscripciones.length})</h3>
      {v.inscripciones.length === 0 ? (
        <p className="muted small">No está inscrito en ninguna feria.</p>
      ) : (
        <ul className="company-list af-lista">
          {v.inscripciones.map((i) => (
            <li key={i.feriaId}>
              <div className="grow">
                <strong>{i.feriaNombre}</strong>
                <span className="muted small">
                  {i.organizadorNombre} · {rangoFechas(i.fechaInicio, i.fechaFin)} · inscrito el {fecha(i.inscritoEn)}
                </span>
              </div>
              <span className={`badge tone-${ESTADO_FERIA[i.estado].tone}`}>{ESTADO_FERIA[i.estado].label}</span>
              <span className="small muted">
                {i.asistioEn ? `Entró ${fechaHora(i.asistioEn)}` : 'Sin entrada'} · {i.leads} {i.leads === 1 ? 'contacto' : 'contactos'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="panel-seccion-titulo av-titulo">Aceptaciones de la política ({v.aceptaciones.length})</h3>
      {v.aceptaciones.length === 0 ? (
        <p className="muted small">Sin constancia registrada.</p>
      ) : (
        <ul className="av-aceptaciones">
          {v.aceptaciones.map((a) => (
            <li key={a.id}>
              <ShieldCheck size={15} />
              <span>
                <b>{fechaHora(a.creadoEn)}</b> · versión {a.version || '—'} · {ORIGEN_ACEPTACION[a.origen] ?? a.origen}
                {a.registradoPor && ` (marcada por ${a.registradoPor})`}
                {a.ip && <span className="muted"> · IP {a.ip}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

    </div>
  );
}
