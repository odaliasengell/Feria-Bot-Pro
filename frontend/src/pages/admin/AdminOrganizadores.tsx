import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  CalendarDays,
  CalendarPlus,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  Layers,
} from 'lucide-react';
import { useQuitarDosPasos } from '../../lib/useQuitarDosPasos';
import type { DatosOrganizador, EstadoCuenta, OrganizadorAdmin, Plan, PlanId } from '../../types';
import { adminApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';
import { ESTADO_CUENTA, ORDEN_ESTADOS, PLAN_TONO, cifra, diasHasta, dinero, textoVencimiento } from '../../lib/planes';
import { ESTADO_FERIA } from '../../lib/ferias';
import { hoyISO, normalizar, rangoFechas } from '../../lib/utils';
import { errorEmail, errorNombre, errorRuc, errorTelefono, errorUrl, limpiarRuc } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';
import { Alert, Avatar, EmptyState, Field, Loader, Modal, PageHeader } from '../../components/ui';
import PanelLateral, { DatoPanel } from '../../components/PanelLateral';
import ListaVistas, { CeldaPrincipal, SelectorVista, useVista } from '../../components/ListaVistas';
import UsoBarra from '../../components/UsoBarra';
import Paginacion from '../../components/Paginacion';
import { paginaDe, usePaginado } from '../../lib/usePaginado';

/** Suma meses a una fecha ISO (YYYY-MM-DD). */
function sumarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const f = new Date(y!, m! - 1 + meses, d!);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

const VACIO: DatosOrganizador = {
  nombre: '',
  ruc: '',
  contactoNombre: '',
  telefono: '',
  direccion: '',
  ciudad: '',
  sitioWeb: '',
  notas: '',
  email: '',
  plan: 'basico',
  planInicio: hoyISO(),
  planFin: sumarMeses(hoyISO(), 12),
  activo: true,
};

export default function AdminOrganizadores() {
  const [params, setParams] = useSearchParams();
  const { data, cargando, error, recargar } = useAsync(() => Promise.all([adminApi.organizadores(), adminApi.planes()]), []);
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState<EstadoCuenta | ''>('');
  const [plan, setPlan] = useState<PlanId | ''>('');
  const [viendo, setViendo] = useState<OrganizadorAdmin | null>(null);
  const [vista, setVista] = useVista('admin-organizadores', true);
  const [editando, setEditando] = useState<OrganizadorAdmin | 'nuevo' | null>(params.get('nuevo') ? 'nuevo' : null);
  const { pagina, setPagina, porPagina, setPorPagina } = usePaginado([q, estado, plan], 10);
  const toast = useToast();
  const confirmar = useConfirmar();

  const [organizadores, planes] = data ?? [[], []];
  const planDe = (id: PlanId) => planes.find((p) => p.id === id);
  const filtrados = useMemo(() => {
    const nq = normalizar(q);
    return organizadores.filter(
      (o) =>
        (!estado || o.estado === estado) &&
        (!plan || o.plan === plan) &&
        (!nq || normalizar([o.nombre, o.ruc, o.email, o.ciudad, o.contactoNombre].join(' ')).includes(nq)),
    );
  }, [organizadores, q, estado, plan]);

  function cerrarModal() {
    setEditando(null);
    if (params.get('nuevo')) setParams({}, { replace: true });
  }

  async function cambiarActivo(o: OrganizadorAdmin) {
    const suspender = o.activo;
    const ok = await confirmar({
      titulo: suspender ? 'Suspender cuenta' : 'Reactivar cuenta',
      mensaje: suspender ? (
        <>
          <p>
            ¿Suspender a <b>{o.nombre}</b>?
          </p>
          <p className="muted small">
            No podrá ingresar a su panel ni recibir inscripciones nuevas. Sus ferias y datos se conservan y puedes reactivarla cuando quieras.
          </p>
        </>
      ) : (
        <p>
          ¿Reactivar la cuenta de <b>{o.nombre}</b>? Podrá ingresar de nuevo.
        </p>
      ),
      confirmar: suspender ? 'Suspender' : 'Reactivar',
      peligro: suspender,
    });
    if (!ok) return;
    try {
      await adminApi.actualizarOrganizador(o.id, { activo: !o.activo });
      toast.exito(suspender ? `${o.nombre} quedó suspendida.` : `${o.nombre} está activa de nuevo.`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo cambiar el estado.'));
    }
  }

  async function renovar(o: OrganizadorAdmin) {
    // Desde el fin actual si aún no venció; si ya venció, desde hoy.
    const desde = o.planFin && o.planFin >= hoyISO() ? o.planFin : hoyISO();
    const fin = sumarMeses(desde, 12);
    const ok = await confirmar({
      titulo: 'Renovar plan por un año',
      mensaje: (
        <p>
          El plan {planDe(o.plan)?.nombre} de <b>{o.nombre}</b> quedará vigente hasta el <b>{rangoFechas(fin, fin)}</b>.
        </p>
      ),
      confirmar: 'Renovar',
    });
    if (!ok) return;
    try {
      const cambios: Partial<DatosOrganizador> = { planFin: fin };
      if (!o.planFin || o.planFin < hoyISO()) cambios.planInicio = hoyISO();
      await adminApi.actualizarOrganizador(o.id, cambios);
      toast.exito(`Plan de ${o.nombre} renovado hasta el ${rangoFechas(fin, fin)}.`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo renovar.'));
    }
  }

  const quitarDosPasos = useQuitarDosPasos();

  async function invitar(o: OrganizadorAdmin) {
    try {
      await adminApi.invitarOrganizador(o.id);
      toast.exito(`Le enviamos a ${o.email} un enlace para crear su contraseña (vence en 7 días).`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo enviar el enlace.'));
    }
  }

  const [eliminando, setEliminando] = useState<OrganizadorAdmin | null>(null);
  async function eliminar(o: OrganizadorAdmin) {
    if (o.uso.feriasTotal > 0) {
      setEliminando(o);
      return;
    }
    const ok = await confirmar({
      titulo: 'Eliminar organizador',
      mensaje: (
        <>
          <p>
            ¿Eliminar la cuenta de <b>{o.nombre}</b>?
          </p>
          <p className="muted small">No tiene ferias registradas. No se puede deshacer.</p>
        </>
      ),
      confirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    try {
      await adminApi.eliminarOrganizador(o.id);
      setViendo(null);
      toast.exito(`${o.nombre} eliminado.`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo eliminar.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Organizadores"
        subtitle="Clientes que organizan ferias con FeriaBot Pro: su ficha, su plan, la vigencia y cuánto usan."
        actions={
          <button className="btn btn-primary" onClick={() => setEditando('nuevo')}>
            <Plus size={17} /> Nuevo organizador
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
        <>
          <div className="table-card">
          <div className="toolbar">
            <div className="search">
              <Search size={17} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, RUC, correo, ciudad…" aria-label="Buscar organizadores" />
            </div>
            <div className="seg" role="group" aria-label="Filtrar por estado">
              <button className={!estado ? 'active' : ''} onClick={() => setEstado('')}>
                Todos
              </button>
              {ORDEN_ESTADOS.map((e) => (
                <button key={e} className={estado === e ? `active tone-${ESTADO_CUENTA[e].tone}` : ''} onClick={() => setEstado(e)}>
                  {ESTADO_CUENTA[e].label}
                </button>
              ))}
            </div>
            <select className="input input-sm" value={plan} onChange={(e) => setPlan(e.target.value as PlanId | '')} aria-label="Filtrar por plan">
              <option value="">Todos los planes</option>
              {planes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
            <SelectorVista vista={vista} onCambiar={setVista} grupo={{ etiqueta: 'Por plan', icono: Layers }} />
          </div>

          {filtrados.length === 0 ? (
            <EmptyState icon={<Briefcase />} title={organizadores.length ? 'Sin resultados' : 'Aún no hay organizadores'}>
              {organizadores.length ? (
                'Prueba con otra búsqueda o filtro.'
              ) : (
                <button className="btn btn-primary" onClick={() => setEditando('nuevo')}>
                  Crear el primero
                </button>
              )}
            </EmptyState>
          ) : (
            <ListaVistas
              vista={vista}
              items={paginaDe(filtrados, pagina, porPagina)}
              id={(o) => o.id}
              abiertoId={viendo?.id}
              onAbrir={setViendo}
              etiqueta={(o) => `Ver detalle de ${o.nombre}`}
              columnas={[
                {
                  titulo: 'Organizador',
                  celda: (o) => <CeldaPrincipal avatar={<Avatar nombre={o.nombre} size={32} square />} titulo={o.nombre} detalle={[o.email, o.ciudad].filter(Boolean).join(' · ')} />,
                },
                { titulo: 'Plan', celda: (o) => <span className={`badge tone-${PLAN_TONO[o.plan]}`}>{planDe(o.plan)?.nombre ?? o.plan}</span>, clase: 'nowrap' },
                { titulo: 'Vigencia', celda: (o) => <Vigencia o={o} />, clase: 'nowrap', secundaria: true },
                {
                  titulo: 'Ferias activas',
                  celda: (o) => {
                    const pl = planDe(o.plan);
                    return pl ? <UsoBarra etiqueta="" usado={o.uso.feriasActivas} limite={pl.ferias} compacta /> : '—';
                  },
                  clase: 'celda-uso',
                  secundaria: true,
                },
              ]}
              tarjeta={(o) => ({
                avatar: <Avatar nombre={o.nombre} size={40} square />,
                estado: <span className={`badge tone-${ESTADO_CUENTA[o.estado].tone}`}>{ESTADO_CUENTA[o.estado].label}</span>,
                titulo: o.nombre,
                subtitulo: [o.email, o.ciudad].filter(Boolean).join(' · '),
                etiquetas: (
                  <span className="lv-etiquetas">
                    <span className={`badge tone-${PLAN_TONO[o.plan]}`}>Plan {planDe(o.plan)?.nombre ?? o.plan}</span>
                    {o.dosPasos && <span className="badge tone-teal">2 pasos</span>}
                  </span>
                ),
                pie: `${o.uso.feriasActivas} ${o.uso.feriasActivas === 1 ? 'feria activa' : 'ferias activas'} · ${textoVencimiento(diasHasta(o.planFin))}`,
              })}
              grupo={{
                etiqueta: 'Por plan',
                de: (o) => `Plan ${planDe(o.plan)?.nombre ?? o.plan}`,
                orden: planes.map((pl) => `Plan ${pl.nombre}`),
              }}
            />
          )}
          <div className="table-foot muted small">
            <span>
              {filtrados.length} {filtrados.length === 1 ? 'organizador' : 'organizadores'}
            </span>
          <Paginacion
            pagina={pagina}
            porPagina={porPagina}
            total={filtrados.length}
            onPagina={setPagina}
            onPorPagina={setPorPagina}
            opciones={[10, 25, 50]}
            etiqueta="organizadores"
          />
          </div>
          </div>
        </>
      )}

      {viendo && (
        <PanelOrganizador
          o={organizadores.find((x) => x.id === viendo.id) ?? viendo}
          plan={planDe(viendo.plan)}
          onClose={() => setViendo(null)}
          onEditar={() => setEditando(organizadores.find((x) => x.id === viendo.id) ?? viendo)}
          onActivo={() => cambiarActivo(organizadores.find((x) => x.id === viendo.id) ?? viendo)}
          onRenovar={() => renovar(organizadores.find((x) => x.id === viendo.id) ?? viendo)}
          onEliminar={() => eliminar(organizadores.find((x) => x.id === viendo.id) ?? viendo)}
          onInvitar={() => invitar(organizadores.find((x) => x.id === viendo.id) ?? viendo)}
          onQuitarDosPasos={() => quitarDosPasos(viendo.nombre, () => adminApi.quitarDosPasosOrganizador(viendo.id), recargar)}
        />
      )}

      <Modal open={eliminando !== null} onClose={() => setEliminando(null)} title="Eliminar organizador">
        {eliminando && (
          <EliminarOrganizador
            o={eliminando}
            onCancelar={() => setEliminando(null)}
            onEliminado={(borrados) => {
              const nombre = eliminando.nombre;
              setEliminando(null);
              setViendo(null);
              toast.exito(
                `${nombre} eliminado con sus ferias${borrados ? ` y ${borrados} ${borrados === 1 ? 'cuenta de visitante' : 'cuentas de visitantes'} sin otras ferias` : ''}.`,
              );
              recargar();
            }}
          />
        )}
      </Modal>

      <Modal open={editando !== null} onClose={cerrarModal} title={editando === 'nuevo' ? 'Nuevo organizador' : 'Editar organizador'} className="modal-empresa">
        {editando !== null && planes.length > 0 && (
          <FormOrganizador
            planes={planes}
            inicial={editando === 'nuevo' ? null : editando}
            onGuardado={(o, nuevo) => {
              cerrarModal();
              toast.exito(nuevo ? `${o.nombre} creado. Le enviamos a ${o.email} un enlace para crear su contraseña.` : 'Cambios guardados.');
              recargar();
            }}
          />
        )}
      </Modal>
    </>
  );
}

/**
 * Eliminar un organizador con ferias: borra todo lo suyo, así que la cuenta tiene que estar suspendida antes y hay que
 * escribir su nombre. Si está activa, se explica (antes el botón simplemente no aparecía).
 */
function EliminarOrganizador({ o, onCancelar, onEliminado }: { o: OrganizadorAdmin; onCancelar: () => void; onEliminado: (borrados: number) => void }) {
  const [escrito, setEscrito] = useState('');
  const [borrarVisitantes, setBorrarVisitantes] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normal = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

  if (o.activo)
    return (
      <div className="stack">
        <p>
          <b>{o.nombre}</b> tiene {o.uso.feriasTotal} {o.uso.feriasTotal === 1 ? 'feria' : 'ferias'}. Eliminar la cuenta borra también sus ferias,
          empresas, leads e inscripciones.
        </p>
        <Alert tone="blue">Para evitar borrados por error, primero suspende la cuenta. Después podrás eliminarla desde aquí.</Alert>
        <div className="row-gap">
          <button type="button" className="btn btn-primary" onClick={onCancelar}>
            Entendido
          </button>
        </div>
      </div>
    );

  async function eliminar() {
    setEnviando(true);
    setError(null);
    try {
      const r = await adminApi.eliminarOrganizador(o.id, escrito, borrarVisitantes);
      onEliminado(r?.visitantesBorrados ?? 0);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo eliminar.'));
      setEnviando(false);
    }
  }

  return (
    <div className="stack">
      <p>
        Vas a eliminar la cuenta de <b>{o.nombre}</b> con sus {o.uso.feriasTotal} {o.uso.feriasTotal === 1 ? 'feria' : 'ferias'}: sus
        empresas, leads e inscripciones. <b>No se puede deshacer</b> y queda en Registros.
      </p>
      <label className="check-linea">
        <input type="checkbox" checked={borrarVisitantes} onChange={(e) => setBorrarVisitantes(e.target.checked)} />
        <span>
          Borrar también las cuentas de los visitantes que <b>solo</b> estaban inscritos en sus ferias.
        </span>
      </label>
      <Field label={`Para confirmar, escribe el nombre: ${o.nombre}`}>
        <input className="input" value={escrito} onChange={(e) => setEscrito(e.target.value)} autoComplete="off" autoFocus />
      </Field>
      {error && <Alert>{error}</Alert>}
      <div className="row-gap">
        <button type="button" className="btn btn-danger" onClick={eliminar} disabled={normal(escrito) !== normal(o.nombre) || enviando}>
          <Trash2 size={16} /> {enviando ? 'Eliminando…' : 'Eliminar todo'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Detalle del organizador: ficha, vigencia, uso del plan por feria y acciones. */
function PanelOrganizador({
  o,
  plan,
  onClose,
  onEditar,
  onActivo,
  onRenovar,
  onEliminar,
  onInvitar,
  onQuitarDosPasos,
}: {
  o: OrganizadorAdmin;
  plan?: Plan;
  onClose: () => void;
  onEditar: () => void;
  onActivo: () => void;
  onRenovar: () => void;
  onEliminar: () => void;
  onInvitar: () => void;
  onQuitarDosPasos: () => void;
}) {
  const est = ESTADO_CUENTA[o.estado];
  const vigentes = o.uso.ferias.filter((f) => f.estado !== 'finalizada');
  const dias = diasHasta(o.planFin);

  return (
    <PanelLateral
      open
      onClose={onClose}
      titulo={o.nombre}
      subtitulo={
        <span className="row-gap">
          <span className={`badge tone-${PLAN_TONO[o.plan]}`}>Plan {plan?.nombre ?? o.plan}</span>
          <span className={`badge tone-${est.tone}`}>{est.label}</span>
        </span>
      }
      pie={
        <div className="panel-pie-acciones">
          <button className="btn btn-primary" onClick={onEditar}>
            <Pencil size={15} /> Editar
          </button>
          <button className="btn btn-outline" onClick={onRenovar} title="Renovar el plan por un año">
            <CalendarPlus size={15} /> Renovar
          </button>
          <button className="btn btn-outline" onClick={onActivo}>
            {o.activo ? <Pause size={15} /> : <Play size={15} />} {o.activo ? 'Suspender' : 'Reactivar'}
          </button>
          <button className="btn btn-outline" onClick={onInvitar} title="Enviarle un enlace para crear una contraseña">
            <Send size={15} /> Enviar enlace de acceso
          </button>
          <button className="icon-btn danger" onClick={onEliminar} title="Eliminar" aria-label={`Eliminar a ${o.nombre}`}>
            <Trash2 size={16} />
          </button>
        </div>
      }
    >
      <DatoPanel etiqueta="RUC">{o.ruc || 'Sin RUC'}</DatoPanel>
      {o.contactoNombre && <DatoPanel etiqueta="Contacto">{o.contactoNombre}</DatoPanel>}
      <DatoPanel etiqueta="Correo">
        <a href={`mailto:${o.email}`}>{o.email}</a>
      </DatoPanel>
      {o.telefono && <DatoPanel etiqueta="Teléfono">{o.telefono}</DatoPanel>}
      {(o.ciudad || o.direccion) && <DatoPanel etiqueta="Dirección">{[o.direccion, o.ciudad].filter(Boolean).join(', ')}</DatoPanel>}
      <DatoPanel etiqueta="Vigencia">
        {o.planInicio && o.planFin ? rangoFechas(o.planInicio, o.planFin) : 'Sin fechas'}
        <div className={`small ${dias != null && dias < 0 ? 'texto-rojo' : dias != null && dias <= 15 ? 'texto-naranja' : 'muted'}`}>{textoVencimiento(dias)}</div>
      </DatoPanel>
      {o.notas && <DatoPanel etiqueta="Notas">{o.notas}</DatoPanel>}
      <DatoPanel etiqueta="Verificación en dos pasos">
        {o.dosPasos ? (
          <span className="row-gap">
            <span className="badge tone-teal">Activa</span>
            <button type="button" className="btn-link" onClick={onQuitarDosPasos}>
              Quitar (perdió su teléfono)
            </button>
          </span>
        ) : (
          <span className="muted">No la activó</span>
        )}
      </DatoPanel>

      {plan && (
        <div className="panel-seccion">
          <span className="panel-seccion-titulo">Uso del plan</span>
          <UsoBarra etiqueta="Ferias en curso o próximas" usado={o.uso.feriasActivas} limite={plan.ferias} />
          {vigentes.map((f) => (
            <div key={f.id} className="org-feria">
              <div className="org-feria-titulo">
                <strong>{f.nombre}</strong>
                <span className={`badge tone-${ESTADO_FERIA[f.estado].tone}`}>{ESTADO_FERIA[f.estado].label}</span>
                <span className="muted small">{rangoFechas(f.fechaInicio, f.fechaFin)}</span>
              </div>
              <UsoBarra etiqueta="Empresas" usado={f.empresas} limite={plan.empresasPorFeria} compacta />
              <UsoBarra etiqueta="Visitantes" usado={f.visitantes} limite={plan.visitantesPorFeria} compacta />
            </div>
          ))}
          {o.uso.feriasTotal > vigentes.length && (
            <p className="muted small">
              {o.uso.feriasTotal - vigentes.length} {o.uso.feriasTotal - vigentes.length === 1 ? 'feria finalizada' : 'ferias finalizadas'} (no cuentan para el plan).
            </p>
          )}
          {o.uso.feriasTotal > 0 && (
            <Link className="btn btn-ghost btn-sm" to={`/admin/ferias?organizador=${encodeURIComponent(o.id)}`}>
              <CalendarDays size={15} /> Ver sus ferias
            </Link>
          )}
        </div>
      )}
    </PanelLateral>
  );
}

function FormOrganizador({
  planes,
  inicial,
  onGuardado,
}: {
  planes: Plan[];
  inicial: OrganizadorAdmin | null;
  onGuardado: (o: OrganizadorAdmin, nuevo: boolean) => void;
}) {
  const nuevo = inicial === null;
  const [f, setF] = useState<DatosOrganizador>(() =>
    inicial
      ? {
          nombre: inicial.nombre,
          ruc: inicial.ruc ?? '',
          contactoNombre: inicial.contactoNombre,
          telefono: inicial.telefono,
          direccion: inicial.direccion,
          ciudad: inicial.ciudad,
          sitioWeb: inicial.sitioWeb ?? '',
          notas: inicial.notas,
          email: inicial.email,
          plan: inicial.plan,
          planInicio: inicial.planInicio ?? hoyISO(),
          planFin: inicial.planFin ?? sumarMeses(hoyISO(), 12),
          activo: inicial.activo,
        }
      : { ...VACIO, planInicio: hoyISO(), planFin: sumarMeses(hoyISO(), 12) },
  );
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const set = (k: keyof DatosOrganizador) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const v = useValidacion({
    nombre: errorNombre(f.nombre, { campo: 'El nombre' }),
    ruc: errorRuc(f.ruc),
    contactoNombre: errorNombre(f.contactoNombre, { campo: 'La persona de contacto', requerido: false }),
    telefono: errorTelefono(f.telefono, false),
    sitioWeb: errorUrl(f.sitioWeb),
    email: errorEmail(f.email),
    planInicio: f.planInicio ? null : 'Elige la fecha de inicio.',
    planFin: !f.planFin ? 'Elige la fecha de fin.' : f.planFin < f.planInicio ? 'Debe ser posterior al inicio.' : null,
  });
  const props = (k: Parameters<typeof v.error>[0]) => ({ onBlur: v.tocar(k), 'aria-invalid': !!v.error(k) });
  const dias = diasHasta(f.planFin);
  // Si baja de plan y ya usa más ferias de las que permite el nuevo, se avisa (no se borra nada).
  const nuevoPlan = planes.find((p) => p.id === f.plan)!;
  const excede = inicial && inicial.uso.feriasActivas > nuevoPlan.ferias;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    const datos: DatosOrganizador = { ...f, ruc: limpiarRuc(f.ruc), email: f.email.trim(), nombre: f.nombre.trim() };
    try {
      const o = nuevo ? await adminApi.crearOrganizador(datos) : await adminApi.actualizarOrganizador(inicial.id, datos);
      onGuardado(o, nuevo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="empresa-form org-form" noValidate>
      <aside className="empresa-form-feria org-form-plan" aria-label="Plan">
        <span className="empresa-form-etiqueta">Plan</span>
        <div className="plan-opciones" role="radiogroup" aria-label="Plan">
          {planes.map((p) => (
            <button
              type="button"
              key={p.id}
              role="radio"
              aria-checked={f.plan === p.id}
              className={`plan-opcion ${f.plan === p.id ? 'is-elegido' : ''}`}
              onClick={() => setF({ ...f, plan: p.id })}
            >
              <strong>
                {p.nombre} <em>{dinero(p.precioMensual)}/mes</em>
              </strong>
              <span>
                {p.ferias} ferias · {cifra(p.empresasPorFeria)} empresas · {cifra(p.visitantesPorFeria)} visitantes por feria
              </span>
            </button>
          ))}
        </div>
        {excede && (
          <p className="small texto-naranja">
            Tiene {inicial.uso.feriasActivas} ferias en curso o próximas: no podrá crear más hasta bajar de {nuevoPlan.ferias}. No se borra nada.
          </p>
        )}

        <span className="empresa-form-etiqueta">Vigencia</span>
        <div className="org-fechas">
          <Field label="Desde" error={v.error('planInicio')}>
            <input className="input" type="date" value={f.planInicio} onChange={set('planInicio')} {...props('planInicio')} />
          </Field>
          <Field label="Hasta" error={v.error('planFin')}>
            <input className="input" type="date" value={f.planFin} onChange={set('planFin')} {...props('planFin')} />
          </Field>
        </div>
        <div className="org-rapidos">
          {[
            [1, '1 mes'],
            [6, '6 meses'],
            [12, '1 año'],
          ].map(([m, t]) => (
            <button key={t} type="button" className="btn btn-outline btn-sm" onClick={() => setF({ ...f, planFin: sumarMeses(f.planInicio || hoyISO(), m as number) })}>
              {t}
            </button>
          ))}
        </div>
        <span className="muted small">{textoVencimiento(dias)}</span>

        {!nuevo && (
          <label className="org-activo">
            <input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
            <span>
              <b>Cuenta activa</b>
              <span className="muted small">Si la desmarcas, no podrá ingresar.</span>
            </span>
          </label>
        )}
      </aside>

      <div className="empresa-form-campos">
        <div className="empresa-grid">
          <h3 className="empresa-grid-titulo">Ficha del organizador</h3>
          <Field label="Nombre o razón social" className="span-2" error={v.error('nombre')}>
            <input className="input" value={f.nombre} onChange={set('nombre')} {...props('nombre')} maxLength={150} autoFocus={nuevo} />
          </Field>
          <Field label="RUC" error={v.error('ruc')}>
            <input
              className="input input-ruc"
              inputMode="numeric"
              value={f.ruc}
              onChange={(e) => setF({ ...f, ruc: e.target.value.replace(/[^\d\s-]/g, '') })}
              {...props('ruc')}
              maxLength={17}
              placeholder="13 dígitos"
            />
          </Field>
          <Field label="Persona de contacto" opcional error={v.error('contactoNombre')}>
            <input className="input" value={f.contactoNombre} onChange={set('contactoNombre')} {...props('contactoNombre')} maxLength={150} />
          </Field>
          <Field label="Teléfono" opcional error={v.error('telefono')}>
            <input className="input" type="tel" inputMode="tel" value={f.telefono} onChange={set('telefono')} {...props('telefono')} maxLength={40} placeholder="+593 99 123 4567" />
          </Field>
          <Field label="Ciudad" opcional>
            <input className="input" value={f.ciudad} onChange={set('ciudad')} maxLength={100} />
          </Field>
          <Field label="Dirección" opcional className="span-2">
            <input className="input" value={f.direccion} onChange={set('direccion')} maxLength={255} />
          </Field>
          <Field label="Sitio web" opcional error={v.error('sitioWeb')}>
            <input className="input" type="url" value={f.sitioWeb} onChange={set('sitioWeb')} {...props('sitioWeb')} maxLength={255} placeholder="https://" />
          </Field>
          <Field label="Notas internas" opcional full>
            <textarea className="input" rows={2} value={f.notas} onChange={set('notas')} maxLength={2000} placeholder="Forma de pago, acuerdos… El organizador no las ve." />
          </Field>

          <h3 className="empresa-grid-titulo con-linea">
            Acceso al panel
            <span className="muted small">
              {nuevo
                ? 'A este correo le llega la bienvenida con un enlace para que cree su propia contraseña. Nadie más la conoce.'
                : 'Si olvidó su contraseña o no le llegó el enlace, usa «Enviar enlace de acceso» en su ficha.'}
            </span>
          </h3>
          <Field label="Correo" className="span-2" error={v.error('email')}>
            <input className="input" type="email" inputMode="email" value={f.email} onChange={set('email')} {...props('email')} maxLength={150} />
          </Field>
        </div>

        <div className="empresa-form-pie">
          {error && <Alert>{error}</Alert>}
          <div className="feria-form-acciones">
            <span className="muted small">Los campos sin «(opcional)» son obligatorios.</span>
            <button className="btn btn-primary" disabled={enviando}>
              {enviando ? 'Guardando…' : nuevo ? 'Crear organizador' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function Vigencia({ o }: { o: OrganizadorAdmin }) {
  const est = ESTADO_CUENTA[o.estado];
  const dias = diasHasta(o.planFin);
  return (
    <>
      <span className={`badge tone-${est.tone}`}>{est.label}</span>
      <div className={`small ${dias != null && dias < 0 ? 'texto-rojo' : dias != null && dias <= 15 ? 'texto-naranja' : 'muted'}`}>{textoVencimiento(dias)}</div>
    </>
  );
}
