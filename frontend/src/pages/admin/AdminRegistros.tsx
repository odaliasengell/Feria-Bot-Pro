import { useState } from 'react';
import { Activity, FileSpreadsheet, Search, ShieldCheck } from 'lucide-react';
import { adminApi, todasLasPaginas } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { mensajeError, useToast } from '../../context/ToastContext';
import { fechaHora } from '../../lib/utils';
import { descargarExcel } from '../../lib/excel';
import { useDebounce, usePaginado } from '../../lib/usePaginado';
import { Alert, EmptyState, Loader, PageHeader } from '../../components/ui';
import Paginacion from '../../components/Paginacion';

export const ORIGEN_ACEPTACION: Record<string, string> = {
  registro_publico: 'Registro en la web',
  registro_organizador: 'Registro en la entrada de la feria',
  contratacion: 'Contratación de un plan',
  historico: 'Registro (anterior a este historial)',
};

const ACCIONES: [string, string][] = [
  ['', 'Todo'],
  ['auth', 'Accesos (ingresos, salidas y contraseñas)'],
  ['auth.fallido', 'Intentos de ingreso fallidos'],
  ['auth.bloqueado', 'Cuentas bloqueadas por intentos'],
  ['datos.ver', 'Fichas de visitantes abiertas'],
  ['feria', 'Ferias'],
  ['empresa', 'Empresas'],
  ['visitante', 'Visitantes'],
  ['organizador', 'Organizadores'],
  ['solicitud', 'Solicitudes'],
  ['plan', 'Planes'],
  ['equipo', 'Equipo'],
  ['datos.exportar', 'Exportaciones a Excel'],
  ['visitante.borrar_cuenta', 'Cuentas borradas por el visitante (LOPDP)'],
];

/** Nombre legible de cada tipo de acción (el código interno queda en el título, al pasar el mouse). */
const ETIQUETAS: Record<string, { texto: string; tono: string }> = {
  'auth.ingreso': { texto: 'Ingreso', tono: 'teal' },
  'auth.salida': { texto: 'Salida', tono: 'gray' },
  'auth.fallido': { texto: 'Intento fallido', tono: 'orange' },
  'auth.bloqueado': { texto: 'Bloqueo', tono: 'red' },
  'auth.password': { texto: 'Contraseña', tono: 'blue' },
  'auth.correo': { texto: 'Correo', tono: 'blue' },
  'auth.recuperar': { texto: 'Recuperación', tono: 'blue' },
  'datos.ver': { texto: 'Ficha abierta', tono: 'gray' },
  'datos.exportar': { texto: 'Exportación', tono: 'orange' },
  'visitante.borrar_cuenta': { texto: 'Cuenta borrada', tono: 'red' },
  'feria.crear': { texto: 'Feria creada', tono: 'teal' },
  'feria.editar': { texto: 'Feria editada', tono: 'blue' },
  'feria.eliminar': { texto: 'Feria eliminada', tono: 'red' },
  'empresa.crear': { texto: 'Empresa agregada', tono: 'teal' },
  'empresa.importar': { texto: 'Empresas importadas', tono: 'teal' },
  'empresa.editar': { texto: 'Empresa editada', tono: 'blue' },
  'empresa.eliminar': { texto: 'Empresa eliminada', tono: 'red' },
  'auth.2fa_activada': { texto: 'Dos pasos activada', tono: 'teal' },
  'auth.2fa_desactivada': { texto: 'Dos pasos desactivada', tono: 'orange' },
  'auth.2fa_fallido': { texto: 'Código 2FA fallido', tono: 'orange' },
  'auth.2fa_respaldo': { texto: 'Códigos de respaldo', tono: 'blue' },
  'organizador.suspender': { texto: 'Suspensión', tono: 'orange' },
  'organizador.reactivar': { texto: 'Reactivación', tono: 'teal' },
  'organizador.eliminar': { texto: 'Organizador eliminado', tono: 'red' },
  'organizador.invitacion': { texto: 'Enlace de acceso', tono: 'blue' },
  'equipo.rol': { texto: 'Cambio de rol', tono: 'blue' },
};
const AREAS: Record<string, string> = {
  feria: 'Feria',
  visitante: 'Visitante',
  organizador: 'Organizador',
  solicitud: 'Solicitud',
  plan: 'Plan',
  equipo: 'Equipo',
  empresa: 'Empresa',
};
function etiquetaAccion(accion: string): { texto: string; tono: string } {
  return ETIQUETAS[accion] ?? { texto: AREAS[accion.split('.')[0] ?? ''] ?? accion, tono: 'gray' };
}

/** Constancias de cumplimiento: actividad del equipo y aceptaciones de la política de privacidad. */
export default function AdminRegistros() {
  const [tab, setTab] = useState<'actividad' | 'aceptaciones'>('actividad');
  return (
    <>
      <PageHeader
        title="Registros"
        subtitle="Constancia de lo que hace el equipo de FeriaBot Pro, de los accesos a la plataforma (ingresos, salidas e intentos fallidos) y de cada aceptación de la política de privacidad y tratamiento de datos (LOPDP)."
      />
      <div className="seg registros-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'actividad'} className={tab === 'actividad' ? 'active' : ''} onClick={() => setTab('actividad')}>
          <Activity size={14} /> Actividad del equipo
        </button>
        <button role="tab" aria-selected={tab === 'aceptaciones'} className={tab === 'aceptaciones' ? 'active' : ''} onClick={() => setTab('aceptaciones')}>
          <ShieldCheck size={14} /> Aceptaciones de la política
        </button>
      </div>
      {tab === 'actividad' ? <TablaActividad /> : <TablaAceptaciones />}
    </>
  );
}

function TablaActividad() {
  const [q, setQ] = useState('');
  const [accion, setAccion] = useState('');
  const busqueda = useDebounce(q.trim());
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([busqueda, accion]);
  const { data, cargando, error } = useAsync(() => adminApi.actividad({ q: busqueda, accion: accion || undefined, pagina, porPagina }), [busqueda, accion, pagina, porPagina]);

  if (cargando && !data) return <Loader />;
  if (error && !data) return <Alert>{error}</Alert>;
  return (
    <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por persona o detalle…" aria-label="Buscar en la actividad" />
        </div>
        <select className="input input-sm" value={accion} onChange={(e) => setAccion(e.target.value)} aria-label="Filtrar por tipo">
          {ACCIONES.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {!data?.items.length ? (
        <EmptyState icon={<Activity />} title="Sin actividad registrada" />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Quién</th>
                <th>Qué hizo</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id}>
                  <td className="nowrap muted">{fechaHora(a.creadoEn)}</td>
                  <td className="nowrap">
                    <strong>{a.actorNombre}</strong>
                  </td>
                  <td>
                    <span className={`badge tone-${etiquetaAccion(a.accion).tono} reg-accion`} title={a.accion}>
                      {etiquetaAccion(a.accion).texto}
                    </span>
                    {a.descripcion}
                  </td>
                  <td className="nowrap muted small">{a.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="table-foot muted small">
        <span>{data?.total ?? 0} registros</span>
        <Paginacion pagina={pagina} porPagina={porPagina} total={data?.total ?? 0} onPagina={setPagina} onPorPagina={setPorPagina} />
      </div>
    </div>
  );
}

function TablaAceptaciones() {
  const [q, setQ] = useState('');
  const [origen, setOrigen] = useState('');
  const busqueda = useDebounce(q.trim());
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([busqueda, origen]);
  const { data, cargando, error } = useAsync(() => adminApi.aceptaciones({ q: busqueda, origen: origen || undefined, pagina, porPagina }), [busqueda, origen, pagina, porPagina]);
  const [exportando, setExportando] = useState(false);
  const toast = useToast();

  async function exportar() {
    setExportando(true);
    try {
      const todas = await todasLasPaginas((p) => adminApi.aceptaciones({ q: busqueda, origen: origen || undefined, pagina: p, porPagina: 100 }));
      descargarExcel('aceptaciones-politica', [
        ['Fecha', 'Nombre', 'Correo', 'Tipo', 'Versión', 'Origen', 'Marcada por', 'IP', 'Navegador'],
        ...todas.map((a) => [
          fechaHora(a.creadoEn), a.nombre, a.email, a.tipo === 'visitante' ? 'Visitante' : 'Contratación de plan', a.version,
          ORIGEN_ACEPTACION[a.origen] ?? a.origen, a.registradoPor, a.ip, a.userAgent,
        ]),
      ], { hoja: 'Aceptaciones', anchos: [18, 28, 30, 20, 10, 32, 22, 16, 40] });
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo exportar.'));
    } finally {
      setExportando(false);
    }
  }

  if (cargando && !data) return <Loader />;
  if (error && !data) return <Alert>{error}</Alert>;
  return (
    <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, correo o IP…" aria-label="Buscar aceptaciones" />
        </div>
        <select className="input input-sm" value={origen} onChange={(e) => setOrigen(e.target.value)} aria-label="Filtrar por origen">
          <option value="">Todos los orígenes</option>
          {Object.entries(ORIGEN_ACEPTACION).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <button className="btn btn-outline btn-sm" onClick={exportar} disabled={!data?.total || exportando}>
          <FileSpreadsheet size={15} /> {exportando ? 'Exportando…' : 'Excel'}
        </button>
      </div>
      {!data?.items.length ? (
        <EmptyState icon={<ShieldCheck />} title="Sin aceptaciones" />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Quién aceptó</th>
                <th>Versión</th>
                <th>Desde dónde</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id}>
                  <td className="nowrap muted">{fechaHora(a.creadoEn)}</td>
                  <td>
                    <strong>{a.nombre}</strong>
                    <div className="muted small">{a.email || 'sin correo'}</div>
                  </td>
                  <td className="nowrap">{a.version || '—'}</td>
                  <td>
                    {ORIGEN_ACEPTACION[a.origen] ?? a.origen}
                    {a.registradoPor && <div className="muted small">Marcada por {a.registradoPor}</div>}
                  </td>
                  <td className="nowrap muted small" title={a.userAgent}>
                    {a.ip || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="table-foot muted small">
        <span>{data?.total ?? 0} aceptaciones</span>
        <Paginacion pagina={pagina} porPagina={porPagina} total={data?.total ?? 0} onPagina={setPagina} onPorPagina={setPorPagina} />
      </div>
    </div>
  );
}
