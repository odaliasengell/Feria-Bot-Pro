import { useMemo, useState, type FormEvent } from 'react';
import Isotipo from '../components/Isotipo';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight, MapPin, Search, Sparkles } from 'lucide-react';
import type { Feria } from '../types';
import { useAuth } from '../context/AuthContext';
import { ApiError, authApi, feriasApi, visitantesApi } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { normalizar, rangoFechas } from '../lib/utils';
import { ordenarFerias } from '../lib/ferias';
import { Alert, EmptyState, Loader, ErrorCarga } from '../components/ui';
import CodigoCorreo from '../components/CodigoCorreo';
import { codigoVigente, olvidarCodigo, recordarCodigo } from '../lib/codigoEnviado';
import PortadaFeria from '../components/PortadaFeria';
import AceptoPolitica from '../components/AceptoPolitica';
import FormVisitante, { erroresVisitante, visitanteVacio } from './organizador/FormVisitante';
import { usePagina } from '../lib/seo';
import { useValidacion } from '../lib/useValidacion';

/**
 * Registro del visitante a una feria creada por el organizador.
 * `/registro` muestra las ferias con inscripción abierta; `/registro/:feriaId` (enlace o QR de la feria) entra directo.
 */
export default function RegistroVisitante() {
  const { feriaId } = useParams();
  usePagina({
    titulo: 'Registro de visitante',
    descripcion: 'Regístrate en la feria en un minuto y recibe tu tarjeta con QR para que las empresas guarden tu visita.',
  });
  const [elegida, setElegida] = useState<Feria | null>(null);
  const { data, cargando, error: errorCarga, recargar } = useAsync(
    () => (feriaId ? feriasApi.obtener(feriaId).then((f) => (f ? [f] : [])) : feriasApi.listar(true)),
    [feriaId],
  );

  const feria = elegida ?? (feriaId ? (data?.[0] ?? null) : null);

  return (
    <div className="auth-page">
      <div className="auth-side tone-teal">
        <Link to="/" className="brand">
          <Isotipo size={36} />
          <span>
            FeriaBot <b>Pro</b>
          </span>
        </Link>
        <div>
          <h2>Tu credencial con QR en un minuto.</h2>
          <p>Inscríbete a la feria y presenta tu QR en los stands: cada empresa que lo escanee quedará en tu historial con sus datos de contacto.</p>
        </div>
        <small>
          Tus datos solo se comparten con las empresas que escanean tu QR. <Link to="/privacidad">Política de privacidad</Link>
        </small>
      </div>

      <main className="auth-main">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} /> Volver al inicio
        </Link>
        <h1>
          <Sparkles size={26} className="text-teal" /> Registro de visitante
        </h1>

        {cargando && !data ? (
          <Loader />
        ) : errorCarga && !data ? (
          <ErrorCarga error={errorCarga} onReintentar={recargar} titulo="No pudimos cargar las ferias" />
        ) : feriaId && !feria ? (
          <EmptyState icon={<CalendarDays />} title="Esta feria no existe">
            <Link to="/registro" className="btn btn-primary">Ver ferias abiertas</Link>
          </EmptyState>
        ) : feria ? (
          <FormularioRegistro feria={feria} onCambiarFeria={feriaId ? undefined : () => setElegida(null)} />
        ) : (
          <ElegirFeria ferias={data ?? []} onElegir={setElegida} />
        )}
      </main>
    </div>
  );
}

function ElegirFeria({ ferias: todas, onElegir }: { ferias: Feria[]; onElegir: (f: Feria) => void }) {
  const [busqueda, setBusqueda] = useState('');
  // En curso primero, luego las próximas por fecha; las llenas al final (no se puede inscribir en ellas).
  const ferias = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return [...todas]
      .filter((f) => !q || normalizar(`${f.nombre} ${f.lugar}`).includes(q))
      .sort((a, b) => Number(a.llena) - Number(b.llena) || ordenarFerias(a, b));
  }, [todas, busqueda]);
  if (todas.length === 0)
    return (
      <EmptyState icon={<CalendarDays />} title="No hay ferias con inscripciones abiertas">
        Vuelve pronto o pide el enlace de registro a la organización de la feria.
      </EmptyState>
    );
  return (
    <>
      <p className="muted">Elige la feria a la que vas a asistir.</p>
      {todas.length > 5 && (
        <div className="search feria-list-buscar">
          <Search size={17} />
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre o ciudad" aria-label="Buscar feria" />
        </div>
      )}
      {ferias.length === 0 && <p className="muted small center">Ninguna feria coincide con «{busqueda}».</p>}
      <ul className="feria-list">
        {ferias.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              className={`feria-option ${f.llena ? 'is-llena' : ''}`}
              onClick={() => onElegir(f)}
              disabled={f.llena}
              title={f.llena ? 'Se alcanzó el cupo de esta feria' : undefined}
            >
              <PortadaFeria nombre={f.nombre} rubro={f.rubro} portada={f.portada} portadaAlt={f.portadaAlt} variante="mini" />
              <div className="grow">
                <strong>
                  {f.nombre}{' '}
                  {f.estado === 'en_curso' && <span className="badge tone-teal">Hoy</span>}
                  {f.llena && <span className="badge tone-orange">Feria llena</span>}
                </strong>
                <span className="feria-card-meta muted small">
                  <span>
                    <CalendarDays size={14} /> {rangoFechas(f.fechaInicio, f.fechaFin)}
                  </span>
                  {f.lugar && (
                    <span>
                      <MapPin size={14} /> {f.lugar}
                    </span>
                  )}
                </span>
                {f.descripcion && <span className="feria-option-desc">{f.descripcion}</span>}
              </div>
              <ChevronRight size={20} />
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small center">
        ¿Ya tienes cuenta? <Link to="/ingresar?rol=visitante">Ingresa</Link> para inscribirte a otra feria.
      </p>
    </>
  );
}

function FormularioRegistro({ feria, onCambiarFeria }: { feria: Feria; onCambiarFeria?: () => void }) {
  const [form, setForm] = useState(visitanteVacio);
  const [trampa, setTrampa] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [errorAcepta, setErrorAcepta] = useState(false);
  const [paso, setPaso] = useState<'datos' | 'codigo'>('datos');
  const [error, setError] = useState<string | null>(null);
  const [yaTieneCuenta, setYaTieneCuenta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  // Cartel por el que llegó (QR de «Entrada», «Redes»…): se guarda con la inscripción.
  const [params] = useSearchParams();
  const canal = params.get('c');
  const ingresar = `/ingresar?rol=visitante&feria=${encodeURIComponent(feria.id)}${canal ? `&c=${encodeURIComponent(canal)}` : ''}`;
  const email = form.email.trim().toLowerCase();
  const v = useValidacion(erroresVisitante(form));

  async function registrar(codigoVerificacion?: string) {
    const v = await visitantesApi.crear(feria.id, form, codigoVerificacion, trampa, canal);
    // Con correo confirmado, el registro devuelve la sesión ya verificada; sin correo, entra con su código.
    login(v.acceso ?? (await authApi.visitante(v.codigo)));
    if (email) olvidarCodigo('registro', email);
    navigate(`/visitante?nuevo=1&feria=${encodeURIComponent(feria.id)}`);
  }

  /** Con correo, primero se envía el código y el registro se completa al verificarlo. */
  async function enviar(e: FormEvent) {
    e.preventDefault();
    const datosOk = v.validar();
    if (!datosOk) {
      setError('Revisa los campos marcados en rojo.');
      return;
    }
    if (!acepta) {
      setErrorAcepta(true);
      return;
    }
    setEnviando(true);
    setError(null);
    setYaTieneCuenta(false);
    try {
      if (email) {
        if (!codigoVigente('registro', email)) {
          const r = await authApi.enviarCodigo(email, 'registro', trampa);
          recordarCodigo('registro', email, r.minutos);
        }
        setPaso('codigo');
      } else {
        await registrar();
      }
    } catch (err) {
      setYaTieneCuenta(err instanceof ApiError && err.status === 409 && !!email);
      setError(err instanceof Error ? err.message : 'No se pudo registrar');
    } finally {
      setEnviando(false);
    }
  }

  const resumen = (
    <div className="feria-elegida">
      <div className="grow">
        <span className="eyebrow dark">Te inscribes a</span>
        <strong>{feria.nombre}</strong>
        <span className="muted small">
          {rangoFechas(feria.fechaInicio, feria.fechaFin)}
          {feria.lugar && ` · ${feria.lugar}`}
        </span>
      </div>
      {onCambiarFeria && paso === 'datos' && (
        <button type="button" className="link-btn" onClick={onCambiarFeria}>
          Cambiar
        </button>
      )}
    </div>
  );

  if (feria.abierta && feria.llena)
    return (
      <>
        {resumen}
        <Alert>Feria llena: se alcanzó el aforo y ya no se aceptan inscripciones.</Alert>
        <Link to="/registro" className="btn btn-outline">Ver otras ferias</Link>
      </>
    );

  if (!feria.abierta)
    return (
      <>
        {resumen}
        <Alert>Las inscripciones para esta feria están cerradas.</Alert>
        <Link to="/registro" className="btn btn-outline">Ver otras ferias</Link>
      </>
    );

  return paso === 'datos' ? (
    <>
      {resumen}
      <p className="muted">Completa tus datos para recibir tu tarjeta con QR personal.</p>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <FormVisitante value={form} onChange={setForm} error={v.error} tocar={v.tocar} />
        {/* Campo trampa: invisible para las personas; los bots que llenan todo quedan bloqueados en el backend. */}
        <div className="campo-trampa" aria-hidden="true">
          <label>
            Sitio web de tu empresa
            <input type="text" name="empresa_web" tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} />
          </label>
        </div>
        <AceptoPolitica
          checked={acepta}
          onChange={(c) => {
            setAcepta(c);
            if (c) setErrorAcepta(false);
          }}
          error={errorAcepta ? 'Debes aceptar la política de privacidad y tratamiento de datos.' : null}
        />
        {error && (
          <Alert tone="orange">
            {error}
            {yaTieneCuenta && (
              <>
                {' '}
                <Link to={ingresar}>Ingresar ahora</Link>
              </>
            )}
          </Alert>
        )}
        <button className="btn btn-teal btn-lg btn-block" disabled={enviando}>
          {enviando ? 'Enviando código…' : 'Continuar'} <ArrowRight size={18} />
        </button>
        <p className="muted small center">
          ¿Ya tienes tarjeta? <Link to={ingresar}>Ingresa con tu código</Link>
        </p>
      </form>
    </>
  ) : (
    <>
      {resumen}
      <p className="muted">Confirma tu correo para recibir tu tarjeta.</p>
      <CodigoCorreo
        email={email}
        mensaje={
          <>
            Te enviamos un código de 6 dígitos a <b>{email}</b>. Si ya tenías una cuenta con ese correo, en lugar del código te
            llega un aviso para ingresar.
          </>
        }
        textoBoton="Obtener mi tarjeta QR"
        onVerificar={registrar}
        onReenviar={async () => {
          const r = await authApi.enviarCodigo(email, 'registro', trampa);
          recordarCodigo('registro', email, r.minutos);
        }}
        onCambiarCorreo={() => {
          setError(null);
          setPaso('datos');
        }}
      />
    </>
  );
}
