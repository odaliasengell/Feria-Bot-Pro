import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Building2, CalendarDays, Check, Copy, CopyPlus, ImagePlus, Link2, Pencil, Plus, Printer, Trash2, Users } from 'lucide-react';
import type { CanalRegistro, Feria, NuevaFeria, RubroFeria } from '../../types';
import { RUBROS, RUBRO_ORDEN, ordenarFerias } from '../../lib/ferias';
import { feriasApi, miPlanApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { cifra } from '../../lib/planes';
import { useFeria } from '../../context/FeriaContext';
import { mensajeError, useToast } from '../../context/ToastContext';
import { hoyISO, portadaDesdeArchivo, rangoFechas } from '../../lib/utils';
import PortadaFeria from '../../components/PortadaFeria';
import { errorNombre } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';
import { Alert, EmptyState, Field, Loader, Modal, PageHeader } from '../../components/ui';
import { useConfirmar } from '../../context/ConfirmarContext';

function nuevaVacia(): NuevaFeria {
  return {
    nombre: '',
    descripcion: '',
    lugar: '',
    portada: null,
    portadaAlt: '',
    fechaInicio: hoyISO(),
    fechaFin: hoyISO(),
    inscripcionesAbiertas: true,
    aforo: null,
    rubro: 'general',
  };
}

export function enlaceRegistro(feriaId: string): string {
  return `${window.location.origin}/registro/${feriaId}`;
}

/** Estado visible de la feria para el organizador. */
export function estadoFeria(f: Feria): { label: string; tone: 'teal' | 'orange' | 'gray' } {
  if (f.fechaFin < hoyISO()) return { label: 'Finalizada', tone: 'gray' };
  if (!f.inscripcionesAbiertas) return { label: 'Inscripciones cerradas', tone: 'orange' };
  // Abierta pero sin cupo: basta con «Llena» (las dos insignias juntas se contradecían).
  if (f.llena) return { label: 'Llena', tone: 'orange' };
  return { label: 'Inscripciones abiertas', tone: 'teal' };
}

/** Cupo real de la feria: el aforo si lo tiene; si no, el límite de visitantes del plan. */
function cupoDe(f: Feria): number | null {
  return f.aforo ?? f.limitePlan ?? null;
}

export default function OrgFerias() {
  const { ferias, feria: actual, cargando, elegir, recargar } = useFeria();
  // Límite de visitantes por feria del plan, para el formulario de una feria nueva.
  const { data: miPlan } = useAsync(() => miPlanApi.obtener(), []);
  // «Crear feria» desde el Resumen vacío llega con ?nueva=1: el formulario se abre directo.
  const [params, setParams] = useSearchParams();
  const [editando, setEditando] = useState<Feria | 'nueva' | null>(() => (params.get('nueva') ? 'nueva' : null));
  useEffect(() => {
    if (params.get('nueva')) setParams({}, { replace: true });
  }, [params, setParams]);
  const [enlace, setEnlace] = useState<Feria | null>(null);
  const [duplicando, setDuplicando] = useState<Feria | null>(null);
  const navigate = useNavigate();
  const toast = useToast();

  async function alternar(f: Feria) {
    try {
      await feriasApi.actualizar(f.id, { inscripcionesAbiertas: !f.inscripcionesAbiertas });
      await recargar();
      toast.exito(f.inscripcionesAbiertas ? `Inscripciones cerradas en «${f.nombre}».` : `Inscripciones abiertas en «${f.nombre}».`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo actualizar la feria.'));
    }
  }

  /** Feria por eliminar: abre el diálogo que pide escribir el nombre si tiene datos. */
  const [eliminando, setEliminando] = useState<Feria | null>(null);
  function eliminar(f: Feria) {
    setEliminando(f);
  }

  return (
    <>
      <PageHeader
        title="Mis ferias"
        subtitle="Crea y administra tus ferias. Para trabajar en una, elígela con «Administrar»."
        actions={
          <button className="btn btn-primary" onClick={() => setEditando('nueva')}>
            <Plus size={17} /> Nueva feria
          </button>
        }
      />

      {cargando ? (
        <Loader />
      ) : ferias.length === 0 ? (
        <EmptyState icon={<CalendarDays />} title="Aún no hay ferias">
          Crea la primera feria para cargar sus empresas y abrir el registro de visitantes.
          <div>
            <button className="btn btn-primary" onClick={() => setEditando('nueva')}>Crear feria</button>
          </div>
        </EmptyState>
      ) : (
        <ul className="ferias-lista">
          {[...ferias].sort(ordenarFerias).map((f) => {
            const estado = estadoFeria(f);
            const esActual = actual?.id === f.id;
            const cupo = cupoDe(f);
            return (
              <li key={f.id} className={`feria-fila ${esActual ? 'is-current' : ''}`}>
                <PortadaFeria nombre={f.nombre} rubro={f.rubro} portada={f.portada} portadaAlt={f.portadaAlt} variante="mini" className="feria-fila-mini" />
                <div className="feria-fila-info">
                  <div className="feria-fila-titulo">
                    <strong title={f.nombre}>{f.nombre}</strong>
                  </div>
                  <span className="feria-fila-estado">
                    <span className={`badge tone-${estado.tone}`}>{estado.label}</span>
                  </span>
                  <span className="muted small feria-fila-meta" title={f.lugar || undefined}>
                    <span className="feria-fila-fechas">{rangoFechas(f.fechaInicio, f.fechaFin)}</span>
                    {f.lugar && <span className="feria-fila-lugar">· {f.lugar}</span>}
                  </span>
                </div>
                <div className="feria-fila-cifras">
                  <span title="Inscritos">
                    <Users size={14} /> <b>{cifra(f.totalVisitantes)}</b>
                    {cupo !== null && <span className="muted">/{cifra(cupo)}</span>}
                  </span>
                  <span title="Empresas">
                    <Building2 size={14} /> <b>{f.totalEmpresas}</b>
                  </span>
                </div>
                <label className="switch-row feria-fila-switch" title="Recibir inscripciones">
                  <input type="checkbox" checked={f.inscripcionesAbiertas} onChange={() => alternar(f)} aria-label={`Recibir inscripciones en ${f.nombre}`} />
                  <span className="switch" aria-hidden="true" />
                  <span className="solo-ancho">Inscripciones</span>
                </label>
                <div className="feria-fila-acciones">
                  {!esActual ? (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        elegir(f.id);
                        navigate('/organizador');
                      }}
                    >
                      Administrar
                    </button>
                  ) : (
                    <span className="feria-seleccionada">
                      <Check size={14} /> Seleccionada
                    </span>
                  )}
                  <button className="icon-btn" onClick={() => setEnlace(f)} aria-label={`Enlace de registro de ${f.nombre}`} title="Enlace y carteles de registro">
                    <Link2 size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => setDuplicando(f)} aria-label={`Duplicar ${f.nombre}`} title="Duplicar">
                    <CopyPlus size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => setEditando(f)} aria-label={`Editar ${f.nombre}`} title="Editar">
                    <Pencil size={16} />
                  </button>
                  <button className="icon-btn danger" onClick={() => eliminar(f)} aria-label={`Eliminar ${f.nombre}`} title="Eliminar">
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={editando !== null}
        onClose={() => setEditando(null)}
        title={editando === 'nueva' ? 'Nueva feria' : 'Editar feria'}
        className="modal-feria"
      >
        {editando !== null && (
          <FormFeria
            inicial={editando === 'nueva' ? nuevaVacia() : editando}
            limite={editando === 'nueva' ? miPlan?.plan.visitantesPorFeria ?? null : editando.limitePlan ?? null}
            onGuardar={async (datos) => {
              if (editando === 'nueva') {
                const creada = await feriasApi.crear(datos);
                elegir(creada.id);
                toast.exito(`Feria «${creada.nombre}» creada.`);
              } else {
                // La portada solo viaja si cambió (es una imagen grande).
                const { portada, ...resto } = datos;
                await feriasApi.actualizar(editando.id, portada === editando.portada ? resto : datos);
                toast.exito('Cambios guardados.');
              }
              setEditando(null);
              await recargar();
            }}
          />
        )}
      </Modal>

      <Modal open={duplicando !== null} onClose={() => setDuplicando(null)} title="Duplicar feria">
        {duplicando && (
          <FormDuplicar
            origen={duplicando}
            onDuplicar={async (datos) => {
              const nueva = await feriasApi.duplicar(duplicando.id, datos);
              setDuplicando(null);
              await recargar();
              elegir(nueva.id);
              toast.exito(`Feria «${nueva.nombre}» creada a partir de «${duplicando.nombre}».`);
            }}
          />
        )}
      </Modal>

      <Modal open={eliminando !== null} onClose={() => setEliminando(null)} title="Eliminar feria">
        {eliminando && (
          <EliminarFeria
            feria={eliminando}
            onCancelar={() => setEliminando(null)}
            onReporte={() => {
              elegir(eliminando.id);
              setEliminando(null);
              navigate('/organizador');
            }}
            onEliminada={async (borrados) => {
              const nombre = eliminando.nombre;
              setEliminando(null);
              await recargar();
              toast.exito(
                borrados > 0
                  ? `Feria «${nombre}» eliminada, junto con ${borrados} ${borrados === 1 ? 'cuenta de visitante' : 'cuentas de visitantes'} sin otras ferias.`
                  : `Feria «${nombre}» eliminada.`,
              );
            }}
          />
        )}
      </Modal>

      <Modal open={enlace !== null} onClose={() => setEnlace(null)} title="Enlace de registro">
        {enlace && <EnlaceRegistro feria={enlace} />}
      </Modal>
    </>
  );
}

export function FormFeria({
  inicial,
  limite = null,
  onGuardar,
}: {
  inicial: NuevaFeria;
  /** Visitantes por feria del plan: tope del aforo. */
  limite?: number | null;
  onGuardar: (d: NuevaFeria) => Promise<void>;
}) {
  const [f, setF] = useState<NuevaFeria>({
    nombre: inicial.nombre,
    descripcion: inicial.descripcion,
    lugar: inicial.lugar,
    portada: inicial.portada,
    portadaAlt: inicial.portadaAlt,
    fechaInicio: inicial.fechaInicio,
    fechaFin: inicial.fechaFin,
    inscripcionesAbiertas: inicial.inscripcionesAbiertas,
    aforo: inicial.aforo,
    rubro: inicial.rubro ?? 'general',
  });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const set = (k: keyof NuevaFeria) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const v = useValidacion({
    nombre: errorNombre(f.nombre, { campo: 'El nombre de la feria' }),
    fechaInicio: f.fechaInicio ? null : 'Elige la fecha de inicio.',
    fechaFin: !f.fechaFin ? 'Elige la fecha de fin.' : f.fechaFin < f.fechaInicio ? 'La fecha de fin no puede ser anterior a la de inicio.' : null,
    aforo:
      f.aforo !== null && (!Number.isInteger(f.aforo) || f.aforo < 1)
        ? 'El aforo debe ser un número entero mayor que 0.'
        : f.aforo !== null && limite !== null && f.aforo > limite
          ? `Tu plan permite hasta ${cifra(limite)} visitantes por feria: el aforo no puede ser mayor.`
          : null,
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      await onGuardar(f);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="feria-form" noValidate>
      <div className="form-grid feria-form-datos">
        <Field label="Nombre de la feria" full error={v.error('nombre')}>
          <input className="input" value={f.nombre} onChange={set('nombre')} onBlur={v.tocar('nombre')} aria-invalid={!!v.error('nombre')} maxLength={150} placeholder="Ej. Expo Negocios 2026" />
        </Field>
        <Field label="Fecha de inicio" error={v.error('fechaInicio')}>
          <input className="input" type="date" value={f.fechaInicio} onChange={set('fechaInicio')} onBlur={v.tocar('fechaInicio')} aria-invalid={!!v.error('fechaInicio')} />
        </Field>
        <Field label="Fecha de fin" hint="Las inscripciones cierran al terminar este día." error={v.error('fechaFin')}>
          <input className="input" type="date" value={f.fechaFin} min={f.fechaInicio} onChange={set('fechaFin')} onBlur={v.tocar('fechaFin')} aria-invalid={!!v.error('fechaFin')} />
        </Field>
        <Field label="Lugar" hint="Los visitantes lo abren en Google Maps." opcional>
          <input className="input" value={f.lugar} onChange={set('lugar')} maxLength={255} placeholder="Ej. Centro de Convenciones, Quito" />
        </Field>
        <Field label="Rubro" hint="Da el color y el ícono de la portada si no subes una imagen.">
          <select className="input" value={f.rubro} onChange={(e) => setF({ ...f, rubro: e.target.value as RubroFeria })}>
            {RUBRO_ORDEN.map((r) => (
              <option key={r} value={r}>
                {RUBROS[r].label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Aforo"
          hint={
            limite !== null
              ? `Máximo de inscritos, hasta ${cifra(limite)} (límite de tu plan). Vacío = ${cifra(limite)}.`
              : 'Máximo de inscritos. Vacío = hasta el límite de tu plan.'
          }
          error={v.error('aforo')}
          opcional
        >
          <input
            onBlur={v.tocar('aforo')}
            aria-invalid={!!v.error('aforo')}
            className="input"
            type="number"
            min={1}
            max={limite ?? 1000000}
            step={1}
            value={f.aforo ?? ''}
            onChange={(e) => setF({ ...f, aforo: e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value))) })}
            placeholder={limite !== null ? `Hasta ${cifra(limite)}` : 'Límite del plan'}
          />
        </Field>
        <Field label="Descripción" full hint="La ven los visitantes al elegir la feria." opcional>
          <textarea className="input" rows={3} value={f.descripcion} onChange={set('descripcion')} maxLength={5000} />
        </Field>
      </div>
      <div className="feria-form-lateral">
        <SelectorPortada
          nombre={f.nombre || 'Nueva feria'}
          rubro={f.rubro}
          fechas={f.fechaInicio && f.fechaFin ? rangoFechas(f.fechaInicio, f.fechaFin) : ''}
          lugar={f.lugar}
          portada={f.portada}
          portadaAlt={f.portadaAlt}
          onCambiar={(portada, portadaAlt) => setF((x) => ({ ...x, portada, portadaAlt }))}
        />
      </div>
      <div className="feria-form-pie">
        {error && <Alert>{error}</Alert>}
        <div className="feria-form-acciones">
          <label className="switch-row">
            <input type="checkbox" checked={f.inscripcionesAbiertas} onChange={(e) => setF({ ...f, inscripcionesAbiertas: e.target.checked })} />
            <span className="switch" aria-hidden="true" />
            <span>Recibir inscripciones de visitantes</span>
          </label>
          <button className="btn btn-primary" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar feria'}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Imagen de portada opcional: subir, cambiar o quitar, con su texto alternativo. */
/**
 * Confirmación para eliminar una feria. Si tiene empresas o visitantes, pide escribir su nombre (un clic no basta
 * para algo que no se puede deshacer) y ofrece descargar el reporte antes.
 */
function EliminarFeria({
  feria: f,
  onCancelar,
  onReporte,
  onEliminada,
}: {
  feria: Feria;
  onCancelar: () => void;
  onReporte: () => void;
  onEliminada: (visitantesBorrados: number) => void;
}) {
  const conDatos = f.totalEmpresas > 0 || f.totalVisitantes > 0;
  const [escrito, setEscrito] = useState('');
  const [borrarVisitantes, setBorrarVisitantes] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normal = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
  const listo = !conDatos || normal(escrito) === normal(f.nombre);

  async function eliminar() {
    setEnviando(true);
    setError(null);
    try {
      const r = await feriasApi.eliminar(f.id, borrarVisitantes);
      onEliminada(r?.visitantesBorrados ?? 0);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo eliminar la feria.'));
      setEnviando(false);
    }
  }

  return (
    <div className="stack">
      <p>
        Vas a eliminar <b>«{f.nombre}»</b>. Se borrarán sus {f.totalEmpresas} {f.totalEmpresas === 1 ? 'empresa' : 'empresas'} con sus
        leads y las inscripciones de {f.totalVisitantes} {f.totalVisitantes === 1 ? 'visitante' : 'visitantes'}. <b>No se puede deshacer.</b>
      </p>
      {conDatos && (
        <div className="eliminar-reporte">
          <span>¿Quieres conservar los datos? Descarga antes el reporte (Excel) desde el Resumen.</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onReporte}>
            Ir al Resumen
          </button>
        </div>
      )}
      {f.totalVisitantes > 0 && (
        <label className="check-linea">
          <input type="checkbox" checked={borrarVisitantes} onChange={(e) => setBorrarVisitantes(e.target.checked)} />
          <span>
            Borrar también las cuentas de los visitantes que <b>solo</b> estaban inscritos en esta feria (los que tienen otras ferias se
            conservan).
          </span>
        </label>
      )}
      {conDatos && (
        <Field label={`Para confirmar, escribe el nombre de la feria: ${f.nombre}`}>
          <input className="input" value={escrito} onChange={(e) => setEscrito(e.target.value)} autoComplete="off" autoFocus />
        </Field>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="row-gap">
        <button type="button" className="btn btn-danger" onClick={eliminar} disabled={!listo || enviando}>
          <Trash2 size={16} /> {enviando ? 'Eliminando…' : 'Eliminar feria'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function SelectorPortada({
  nombre,
  rubro,
  fechas,
  lugar,
  portada,
  portadaAlt,
  onCambiar,
}: {
  nombre: string;
  rubro: RubroFeria;
  fechas: string;
  lugar: string;
  portada: string | null;
  portadaAlt: string;
  onCambiar: (portada: string | null, portadaAlt: string) => void;
}) {
  const archivoRef = useRef<HTMLInputElement>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function elegir(files: FileList | null) {
    const archivo = files?.[0];
    if (!archivo) return;
    setProcesando(true);
    setError(null);
    try {
      onCambiar(await portadaDesdeArchivo(archivo), portadaAlt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo usar esa imagen.');
    } finally {
      setProcesando(false);
      if (archivoRef.current) archivoRef.current.value = '';
    }
  }

  return (
    <div className="field field-full">
      <span className="field-label">
        Imagen de portada <span className="field-opcional">(opcional)</span>
      </span>
      <div className="portada-editor">
        {/* Vista previa: así se verá en el calendario público (con o sin foto). */}
        <PortadaFeria nombre={nombre} rubro={rubro} fechas={fechas} lugar={lugar} conTexto portada={portada} portadaAlt={portadaAlt} />
        <div className="portada-editor-acciones">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => archivoRef.current?.click()} disabled={procesando}>
            <ImagePlus size={15} /> {procesando ? 'Procesando…' : portada ? 'Cambiar imagen' : 'Subir imagen'}
          </button>
          {portada && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar(null, '')} disabled={procesando}>
              <Trash2 size={15} /> Quitar
            </button>
          )}
        </div>
      </div>
      <input ref={archivoRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => elegir(e.target.files)} />
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : (
        <span className="field-hint">
          Se recorta a 16:9 (1200×675 px). Usa una imagen propia o con permiso de uso. Sin imagen se muestra la portada de la marca.
        </span>
      )}
      {portada && (
        <label className="field">
          <span className="field-label">
            Descripción de la imagen <span className="field-opcional">(para lectores de pantalla)</span>
          </span>
          <input
            className="input"
            value={portadaAlt}
            onChange={(e) => onCambiar(portada, e.target.value)}
            maxLength={200}
            placeholder="Ej. Pabellón principal del Centro de Convenciones"
          />
        </label>
      )}
    </div>
  );
}

/** Suma un año a una fecha YYYY-MM-DD (para sugerir las fechas de la próxima edición). */
function masUnAnio(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${Number(a) + 1}-${m}-${d}`;
}

function FormDuplicar({
  origen,
  onDuplicar,
}: {
  origen: Feria;
  onDuplicar: (d: { nombre: string; fechaInicio: string; fechaFin: string }) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(origen.nombre);
  const [fechaInicio, setFechaInicio] = useState(masUnAnio(origen.fechaInicio));
  const [fechaFin, setFechaFin] = useState(masUnAnio(origen.fechaFin));
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const v = useValidacion({
    nombre: errorNombre(nombre, { campo: 'El nombre de la feria' }),
    fechaInicio: fechaInicio ? null : 'Elige la fecha de inicio.',
    fechaFin: !fechaFin ? 'Elige la fecha de fin.' : fechaFin < fechaInicio ? 'La fecha de fin no puede ser anterior a la de inicio.' : null,
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      await onDuplicar({ nombre: nombre.trim(), fechaInicio, fechaFin });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo duplicar');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="stack" noValidate>
      <p className="muted small">
        Se crea una nueva feria con la descripción, el lugar, la portada y el aforo de «{origen.nombre}». Las empresas y los visitantes no se copian.
      </p>
      <div className="form-grid">
        <Field label="Nombre de la nueva feria" full error={v.error('nombre')}>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} onBlur={v.tocar('nombre')} aria-invalid={!!v.error('nombre')} maxLength={150} autoFocus />
        </Field>
        <Field label="Fecha de inicio" error={v.error('fechaInicio')}>
          <input className="input" type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} onBlur={v.tocar('fechaInicio')} aria-invalid={!!v.error('fechaInicio')} />
        </Field>
        <Field label="Fecha de fin" error={v.error('fechaFin')}>
          <input className="input" type="date" value={fechaFin} min={fechaInicio} onChange={(e) => setFechaFin(e.target.value)} onBlur={v.tocar('fechaFin')} aria-invalid={!!v.error('fechaFin')} />
        </Field>
      </div>
      {error && <Alert>{error}</Alert>}
      <button className="btn btn-primary btn-block" disabled={enviando}>
        <CopyPlus size={16} /> {enviando ? 'Duplicando…' : 'Duplicar feria'}
      </button>
    </form>
  );
}

function EnlaceRegistro({ feria }: { feria: Feria }) {
  const { data: canales, recargar } = useAsync(() => feriasApi.canales(feria.id), [feria.id]);
  // null = cartel general (sin canal).
  const [elegido, setElegido] = useState<CanalRegistro | null>(null);
  const url = enlaceRegistro(feria.id) + (elegido ? `?c=${encodeURIComponent(elegido.codigo)}` : '');
  const [copiado, setCopiado] = useState(false);
  const toast = useToast();
  const confirmar = useConfirmar();
  const [nombre, setNombre] = useState('');
  const [creando, setCreando] = useState(false);

  function elegir(c: CanalRegistro | null) {
    setElegido(c);
    setCopiado(false);
  }

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return;
    setCreando(true);
    try {
      const nuevo = await feriasApi.crearCanal(feria.id, nombre.trim());
      setNombre('');
      await recargar();
      elegir(nuevo);
      toast.exito(`Cartel «${nuevo.nombre}» creado. Imprime su QR.`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo crear el cartel.'));
    } finally {
      setCreando(false);
    }
  }

  async function quitar(c: CanalRegistro) {
    const ok = await confirmar({
      titulo: 'Quitar cartel',
      mensaje: (
        <>
          <p>
            ¿Quitar el cartel <b>«{c.nombre}»</b>?
          </p>
          <p className="muted small">
            {c.inscritos > 0
              ? `Sus ${c.inscritos} inscritos se conservan en las estadísticas. Si alguien escanea un cartel ya impreso, podrá registrarse igual, pero contará como enlace general.`
              : 'Si alguien escanea un cartel ya impreso, podrá registrarse igual, pero contará como enlace general.'}
          </p>
        </>
      ),
      confirmar: 'Quitar cartel',
      peligro: true,
    });
    if (!ok) return;
    try {
      await feriasApi.eliminarCanal(feria.id, c.id);
      if (elegido?.id === c.id) elegir(null);
      await recargar();
      toast.exito(`Cartel «${c.nombre}» quitado.`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo quitar el cartel.'));
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
    } catch {
      // Sin permiso para el portapapeles: se selecciona el enlace para copiarlo a mano.
      const campo = document.getElementById(`enlace-${feria.id}`) as HTMLInputElement | null;
      campo?.focus();
      campo?.select();
      toast.info('No se pudo copiar automáticamente: el enlace quedó seleccionado, cópialo con Ctrl+C.');
    }
  }

  return (
    <div className="credencial-wrap">
      {!feria.abierta && <Alert>Las inscripciones de esta feria están cerradas: el enlace no permitirá registrarse.</Alert>}
      {feria.abierta && feria.llena && <Alert>La feria llegó a su cupo (aforo o límite del plan): el enlace no permitirá registrarse.</Alert>}
      <article className="cartel printable">
        <div className="cartel-head">
          <div>
            <strong>{feria.nombre}</strong>
            <span>{rangoFechas(feria.fechaInicio, feria.fechaFin)}</span>
          </div>
        </div>
        <p className="cartel-cta">REGÍSTRATE</p>
        <div className="credencial-qr">
          <QRCodeSVG value={url} size={196} level="M" marginSize={0} fgColor="#13304a" />
        </div>
        <p className="cartel-foot">Escanea y obtén tu tarjeta de visitante con QR</p>
      </article>
      <div className="row-gap no-print">
        <input id={`enlace-${feria.id}`} className="input grow" value={url} readOnly onFocus={(e) => e.target.select()} aria-label="Enlace de registro" />
        <button className="btn btn-outline" onClick={copiar}>
          {copiado ? <Check size={16} /> : <Copy size={16} />} {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <button className="btn btn-outline no-print" onClick={() => window.print()}>
        <Printer size={16} /> Imprimir cartel{elegido ? ` «${elegido.nombre}»` : ''}
      </button>

      <section className="carteles no-print">
        <div>
          <strong>Carteles por canal</strong>
          <p className="muted small">
            Crea un QR para cada lugar o medio donde difundes la feria (entrada, redes, volantes…). Cada registro guarda por cuál llegó y lo
            ves en el resumen, en «Registros por cartel».
          </p>
        </div>
        <ul className="carteles-lista">
          <li>
            <button type="button" className={`cartel-opcion ${elegido === null ? 'activo' : ''}`} onClick={() => elegir(null)} aria-pressed={elegido === null}>
              <span>General</span>
              <small className="muted">enlace sin cartel</small>
            </button>
          </li>
          {(canales ?? []).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`cartel-opcion ${elegido?.id === c.id ? 'activo' : ''}`}
                onClick={() => elegir(c)}
                aria-pressed={elegido?.id === c.id}
              >
                <span>{c.nombre}</span>
                <small className="muted">
                  {c.inscritos} {c.inscritos === 1 ? 'inscrito' : 'inscritos'}
                </small>
              </button>
              <button type="button" className="icon-btn danger" onClick={() => quitar(c)} aria-label={`Quitar el cartel ${c.nombre}`} title="Quitar">
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
        <form data-sin-aviso className="row-gap" onSubmit={crear} noValidate>
          <input
            className="input grow"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={80}
            placeholder="Ej. Entrada principal, Instagram, Volante universidades"
            aria-label="Nombre del nuevo cartel"
          />
          <button className="btn btn-primary" disabled={creando || !nombre.trim()}>
            <Plus size={16} /> {creando ? 'Creando…' : 'Nuevo cartel'}
          </button>
        </form>
      </section>
    </div>
  );
}
