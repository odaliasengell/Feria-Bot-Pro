import { useEffect, useState, type FormEvent } from 'react';
import { Check, FileSpreadsheet, IdCard, Mail, Megaphone, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import ListaVistas, { CeldaPrincipal, Etiquetas, SelectorVista, useVista } from '../../components/ListaVistas';
import type { Feria, Visitante, VisitanteFila } from '../../types';
import { inscripcionesApi, todasLasPaginas, visitantesApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { codigoOculto, fecha, fechaHora, horaCorta } from '../../lib/utils';
import PanelLateral, { DatoPanel } from '../../components/PanelLateral';
import { descargarExcel } from '../../lib/excel';
import { useDebounce, usePaginado } from '../../lib/usePaginado';
import Paginacion from '../../components/Paginacion';
import { Alert, Avatar, EmptyState, Loader, Modal, PageHeader } from '../../components/ui';
import { TarjetaVisitante } from '../../components/Credenciales';
import { ConFeria } from '../../components/FeriaSelector';
import FormVisitante, { erroresVisitante, visitanteVacio } from './FormVisitante';
import { useValidacion } from '../../lib/useValidacion';
import { mensajeError, useToast } from '../../context/ToastContext';
import AceptoPolitica from '../../components/AceptoPolitica';
import { useConfirmar } from '../../context/ConfirmarContext';

export default function OrgVisitantes() {
  return <ConFeria>{(feria) => <VisitantesFeria feria={feria} />}</ConFeria>;
}

function VisitantesFeria({ feria }: { feria: Feria }) {
  const [q, setQ] = useState('');
  const [asistio, setAsistio] = useState<'' | 'si' | 'no'>('');
  const busqueda = useDebounce(q.trim());
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([feria.id, busqueda, asistio]);
  const filtro = { q: busqueda, asistio: asistio === '' ? undefined : asistio === 'si' };
  const { data, cargando, error, recargar } = useAsync(
    () => visitantesApi.pagina(feria.id, { ...filtro, pagina, porPagina }),
    [feria.id, busqueda, asistio, pagina, porPagina],
  );
  const [nuevo, setNuevo] = useState(false);
  const [viendo, setViendo] = useState<VisitanteFila | null>(null);
  const [tarjeta, setTarjeta] = useState<Visitante | null>(null);
  const [exportando, setExportando] = useState(false);
  const [vista, setVista] = useVista('org-visitantes', true);
  const toast = useToast();

  const filas = data?.items ?? [];
  // Si se quitó al último de la última página, volver a la anterior.
  useEffect(() => {
    if (data && !cargando && data.items.length === 0 && data.total > 0 && pagina > 1) setPagina(Math.ceil(data.total / porPagina));
  }, [data, cargando, pagina, porPagina, setPagina]);

  const confirmar = useConfirmar();
  async function eliminar(v: Visitante) {
    const ok = await confirmar({
      titulo: 'Quitar de la feria',
      mensaje: (
        <>
          <p>
            ¿Quitar a <b>{v.nombre}</b> de «{feria.nombre}»?
          </p>
          <p className="muted small">También se borrarán sus leads en esta feria. Su cuenta y su código QR se conservan.</p>
        </>
      ),
      confirmar: 'Quitar de la feria',
      peligro: true,
    });
    if (!ok) return;
    try {
      await inscripcionesApi.quitar(feria.id, v.id);
      toast.exito(`${v.nombre} ya no está inscrito en «${feria.nombre}».`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo quitar al visitante.'));
    }
  }

  /** Exporta todo lo que coincide con la búsqueda y el filtro (todas las páginas). */
  async function exportar() {
    setExportando(true);
    try {
      const todos = await todasLasPaginas((p) => visitantesApi.pagina(feria.id, { ...filtro, pagina: p, porPagina: 100 }));
      descargarExcel(`visitantes-${feria.nombre}`, [
        ['Código', 'Nombre', 'Teléfono', 'Correo', 'Empresa', 'Ciudad', 'Registro', 'Asistió', 'Empresas que lo registraron', 'Cartel'],
        ...todos.map((v) => [
          v.codigo,
          v.nombre,
          v.telefono,
          v.email,
          v.empresa,
          v.ciudad,
          fecha(v.creadoEn),
          v.asistioEn ? fechaHora(v.asistioEn) : 'No',
          String(v.leads),
          v.canal || 'Enlace general',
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
        subtitle={`Inscritos en «${feria.nombre}». Registra a los visitantes en la entrada y entrega su tarjeta con QR personal.`}
        actions={
          <button className="btn btn-teal" onClick={() => setNuevo(true)}>
            <Plus size={17} /> Registrar visitante
          </button>
        }
      />

      {cargando && !data ? (
        <Loader />
      ) : error && !data ? (
        <Alert>
          {error}{' '}
          <button type="button" className="link-btn" onClick={recargar}>
            Reintentar
          </button>
        </Alert>
      ) : (
        <div className={`table-card ${cargando ? 'is-cargando' : ''}`}>
          <div className="toolbar">
            <div className="search">
              <Search size={17} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, código, correo, ciudad…" aria-label="Buscar visitantes" />
            </div>
            <div className="seg" role="group" aria-label="Filtrar por asistencia">
              <button className={asistio === '' ? 'active' : ''} onClick={() => setAsistio('')}>Todos</button>
              <button className={asistio === 'si' ? 'active tone-teal' : ''} onClick={() => setAsistio('si')}>Asistieron</button>
              <button className={asistio === 'no' ? 'active' : ''} onClick={() => setAsistio('no')}>Sin entrada</button>
            </div>
            <button className="btn btn-outline btn-sm" onClick={exportar} disabled={!data?.total || exportando}>
              <FileSpreadsheet size={15} /> {exportando ? 'Exportando…' : 'Excel'}
            </button>
            <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por cartel', icono: Megaphone }} />
          </div>
          {filas.length === 0 ? (
            <EmptyState icon={<Users />} title={data?.totalFeria ? 'Sin resultados' : 'Aún no hay visitantes inscritos'}>
              {data?.totalFeria ? 'Prueba con otra búsqueda o filtro.' : undefined}
            </EmptyState>
          ) : (
            <ListaVistas
              vista={vista}
              items={filas}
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
                      detalle={[v.telefono, v.email].filter(Boolean).join(' · ') || [v.empresa, v.ciudad].filter(Boolean).join(' · ') || '—'}
                    />
                  ),
                },
                { titulo: 'Asistencia', celda: (v) => <Asistencia v={v} />, clase: 'nowrap' },
                { titulo: <span title="Empresas que lo registraron">Stands</span>, celda: (v) => v.leads, clase: 'num', secundaria: true },
                { titulo: 'Cartel', celda: (v) => <span className="muted small">{v.canal || 'Enlace general'}</span>, secundaria: true },
              ]}
              tarjeta={(v) => ({
                avatar: <Avatar nombre={v.nombre} size={40} />,
                estado: <Asistencia v={v} />,
                titulo: v.nombre,
                subtitulo: v.telefono || v.email || '—',
                etiquetas: v.empresa || v.ciudad ? <Etiquetas items={[v.empresa, v.ciudad].filter(Boolean) as string[]} /> : undefined,
                pie: (
                  <>
                    <code className="code-mini">{codigoOculto(v.codigo)}</code> · {v.leads} {v.leads === 1 ? 'stand' : 'stands'}
                  </>
                ),
              })}
              grupo={{ etiqueta: 'Por cartel', de: (v) => v.canal || 'Enlace general' }}
            />
          )}
          <div className="table-foot muted small">
            <span>
              {data?.totalFeria ?? 0} visitantes inscritos · {data?.asistieron ?? 0} asistieron
            </span>
            <Paginacion
              pagina={pagina}
              porPagina={porPagina}
              total={data?.total ?? 0}
              onPagina={setPagina}
              onPorPagina={setPorPagina}
              etiqueta={busqueda || asistio ? 'resultados' : undefined}
            />
          </div>
        </div>
      )}

      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Registrar visitante">
        {nuevo && (
          <NuevoVisitanteForm
            feria={feria}
            onCreado={(v) => {
              setNuevo(false);
              setTarjeta(v);
              recargar();
            }}
          />
        )}
      </Modal>

      {viendo && (
        <PanelLateral
          open
          onClose={() => setViendo(null)}
          titulo={viendo.nombre}
          subtitulo={[viendo.empresa, viendo.ciudad].filter(Boolean).join(' · ')}
          pie={
            <div className="row-gap">
              <button type="button" className="btn btn-primary grow" onClick={() => setTarjeta(viendo)}>
                <IdCard size={16} /> Ver tarjeta con QR
              </button>
              <button type="button" className="btn btn-outline danger-text" onClick={() => { const v = viendo; setViendo(null); eliminar(v); }}>
                <Trash2 size={16} /> Quitar
              </button>
            </div>
          }
        >
          <div className="panel-acciones">
            {viendo.email && (
              <a className="btn btn-outline btn-sm" href={`mailto:${viendo.email}`}>
                <Mail size={15} /> Escribir
              </a>
            )}
            {viendo.telefono && (
              <a className="btn btn-outline btn-sm" href={`tel:${viendo.telefono}`}>
                <Phone size={15} /> Llamar
              </a>
            )}
          </div>
          <DatoPanel etiqueta="Código">
            <code className="code">{codigoOculto(viendo.codigo)}</code>
          </DatoPanel>
          <DatoPanel etiqueta="Correo">{viendo.email || '—'}</DatoPanel>
          <DatoPanel etiqueta="Teléfono">{viendo.telefono || '—'}</DatoPanel>
          <DatoPanel etiqueta="Inscrito">{fechaHora(viendo.creadoEn)}</DatoPanel>
          <DatoPanel etiqueta="Entrada">{viendo.asistioEn ? fechaHora(viendo.asistioEn) : 'Aún no entra a la feria'}</DatoPanel>
          <DatoPanel etiqueta="Cartel">{viendo.canal || 'Enlace general'}</DatoPanel>
          <DatoPanel etiqueta="Stands">
            {viendo.leads === 0 ? 'Ninguna empresa lo registró todavía' : `${viendo.leads} ${viendo.leads === 1 ? 'empresa lo registró' : 'empresas lo registraron'}`}
          </DatoPanel>
        </PanelLateral>
      )}

      <Modal open={tarjeta !== null} onClose={() => setTarjeta(null)} title="Tarjeta del visitante">
        {tarjeta && <TarjetaVisitante visitante={tarjeta} feria={feria} />}
      </Modal>
    </>
  );
}

function Asistencia({ v }: { v: VisitanteFila }) {
  return v.asistioEn ? (
    <span className="badge tone-teal" title={`Entró: ${fechaHora(v.asistioEn)}`}>
      <Check size={13} /> Entró · {horaCorta(v.asistioEn)}
    </span>
  ) : (
    <span className="badge tone-gray">Sin entrada</span>
  );
}

function NuevoVisitanteForm({ feria, onCreado }: { feria: Feria; onCreado: (v: Visitante) => void }) {
  const [form, setForm] = useState(visitanteVacio);
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const v = useValidacion(erroresVisitante(form));
  const toast = useToast();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) {
      setError('Revisa los campos marcados en rojo.');
      return;
    }
    if (!acepta) {
      setError('El visitante debe aceptar la política de privacidad y tratamiento de datos.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const creado = await visitantesApi.crear(feria.id, form);
      toast.exito(`${creado.nombre} quedó inscrito en «${feria.nombre}».`);
      onCreado(creado);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="stack" noValidate>
      <FormVisitante value={form} onChange={setForm} error={v.error} tocar={v.tocar} enLaEntrada />
      <AceptoPolitica checked={acepta} onChange={setAcepta} porOrganizador />
      <p className="muted small">Si el correo ya tiene cuenta, se inscribe esa cuenta en «{feria.nombre}» con su mismo código.</p>
      {error && <Alert>{error}</Alert>}
      <button className="btn btn-teal btn-block" disabled={enviando}>
        {enviando ? 'Generando…' : 'Registrar y generar tarjeta QR'}
      </button>
    </form>
  );
}
