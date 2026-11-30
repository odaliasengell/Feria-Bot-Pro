import { useEffect, useState, type ReactNode } from 'react';
import PaginaSitio from '../components/SitioLayout';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, CalendarPlus, CheckCircle2, ScanLine, Globe, ImageIcon, Mail, MapPin, MessageCircle, Phone, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError, empresasApi, feriasApi, inscripcionesApi, vistasApi } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { rangoFechas } from '../lib/utils';
import { usePagina } from '../lib/seo';
import { Avatar, EmptyState, Loader, ErrorCarga } from '../components/ui';
import Volver from '../components/Volver';

/**
 * Ficha digital de una empresa. Es lo que abre el QR del stand. Con `enPanel` se muestra dentro del panel del
 * visitante (con su menú), en vez de con el diseño público del sitio.
 */
export default function FichaPublica({ enPanel = false }: { enPanel?: boolean }) {
  const { id = '' } = useParams();
  const Marco = enPanel ? MarcoPanel : MarcoSitio;
  // Solo el QR del stand (escaneado con la cámara o en la app) cuenta como visita; el directorio no.
  const [params] = useSearchParams();
  const desdeQr = params.get('qr') === '1';
  const { session } = useAuth();
  const { data, cargando, error: errorCarga, recargar } = useAsync(async () => {
    const empresa = await empresasApi.obtener(id);
    const feria = empresa ? await feriasApi.obtener(empresa.feriaId) : null;
    return { empresa, feria };
  }, [id]);
  const empresa = data?.empresa ?? null;
  const feria = data?.feria ?? null;
  const [registrada, setRegistrada] = useState(false);
  /** El visitante abrió la ficha de una feria en la que no está inscrito. */
  const [noInscrito, setNoInscrito] = useState(false);
  const [inscribiendo, setInscribiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fotoActiva, setFotoActiva] = useState<string | null>(null);
  usePagina({
    titulo: empresa ? `${empresa.nombre}${empresa.stand ? ` · Stand ${empresa.stand}` : ''}` : 'Ficha de empresa',
    descripcion: empresa
      ? empresa.descripcion || `${empresa.nombre}, ${empresa.rubro}${feria ? ` en ${feria.nombre}` : ''}: servicios, fotos y contacto.`
      : undefined,
    imagen: empresa?.logo,
    jsonLd: empresa
      ? {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: empresa.nombre,
          description: empresa.descripcion || empresa.rubro,
          url: empresa.sitioWeb || undefined,
          email: empresa.emailContacto || undefined,
          telephone: empresa.telefono,
        }
      : null,
  });

  useEffect(() => {
    if (empresa && desdeQr && session?.role === 'visitante' && session.refId) {
      vistasApi
        .registrar(session.refId, empresa.id)
        .then(() => setRegistrada(true))
        .catch((e) => {
          // La ficha se muestra igual aunque no se guarde en el historial.
          if (e instanceof ApiError && e.status === 403) setNoInscrito(true);
        });
    }
  }, [empresa, session, desdeQr]);

  async function inscribirme() {
    if (!empresa || !session?.refId) return;
    setInscribiendo(true);
    setError(null);
    try {
      await inscripcionesApi.inscribir(empresa.feriaId);
      await vistasApi.registrar(session.refId, empresa.id);
      setNoInscrito(false);
      setRegistrada(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la inscripción');
    } finally {
      setInscribiendo(false);
    }
  }

  if (cargando && !data) return <Marco><Loader /></Marco>;
  if (errorCarga && !data)
    return (
      <Marco>
        <ErrorCarga error={errorCarga} onReintentar={recargar} titulo="No pudimos cargar la ficha" />
      </Marco>
    );
  if (!empresa)
    return (
      <Marco>
        <EmptyState icon={<ImageIcon />} title="Esta ficha no existe">
          <Link to="/" className="btn btn-primary">Ir al inicio</Link>
        </EmptyState>
      </Marco>
    );

  const tel = empresa.telefono.replace(/[^\d+]/g, '');
  const wa = tel.replace(/^\+/, '');

  return (
    <Marco>
      <div className="ficha-cover">
        {enPanel ? (
          <Volver a="/visitante/escanear" texto="Empresas de la feria" />
        ) : session?.role === 'visitante' ? (
          <Volver a="/visitante" texto="Mi tarjeta" />
        ) : (
          <Volver a={feria ? `/ferias/${encodeURIComponent(feria.id)}` : '/ferias'} texto={feria ? 'Ver la feria' : 'Ver ferias'} />
        )}
      </div>

      <div className="ficha">
        <div className="ficha-head card">
          <Avatar nombre={empresa.nombre} src={empresa.logo} size={84} square />
          <div className="ficha-head-text">
            <span className="badge tone-orange">
              <MapPin size={13} /> Stand {empresa.stand}
            </span>
            <h1>{empresa.nombre}</h1>
            <p className="muted">{empresa.rubro}</p>
            {feria && (
              <p className="muted small ficha-feria">
                <CalendarDays size={13} /> {feria.nombre} · {rangoFechas(feria.fechaInicio, feria.fechaFin)}
              </p>
            )}
          </div>
        </div>

        {registrada && (
          <div className="alert tone-teal ficha-visto">
            <CheckCircle2 size={18} />
            <span className="grow">Guardamos esta empresa en tu historial de la feria.</span>
            <Link to="/visitante/escanear" className="btn btn-outline btn-sm">
              <ScanLine size={15} /> Escanear otro stand
            </Link>
          </div>
        )}
        {noInscrito && (
          <div className="alert tone-blue ficha-visto ficha-inscribir">
            <span>
              No estás inscrito en <b>{feria?.nombre ?? 'esta feria'}</b>. Inscríbete para guardar esta empresa en tu historial.
            </span>
            {feria?.abierta ? (
              <button className="btn btn-teal btn-sm" onClick={inscribirme} disabled={inscribiendo}>
                <CalendarPlus size={15} /> {inscribiendo ? 'Inscribiendo…' : 'Inscribirme'}
              </button>
            ) : (
              <span className="badge tone-orange">Inscripciones cerradas</span>
            )}
          </div>
        )}
        {error && <div className="alert tone-orange ficha-visto">{error}</div>}
        {!session && (
          <div className="alert tone-blue ficha-visto">
            ¿Eres visitante?{' '}
            <Link to={`/ingresar?rol=visitante${feria ? `&feria=${encodeURIComponent(feria.id)}` : ''}`}>Ingresa</Link> o{' '}
            <Link to={feria ? `/registro/${feria.id}` : '/registro'}>regístrate</Link> para guardar esta empresa en tu historial.
          </div>
        )}

        <section className="card">
          <h2 className="ficha-h2">Sobre nosotros</h2>
          <p className="ficha-desc">{empresa.descripcion || 'Esta empresa aún no ha completado su descripción.'}</p>
          {empresa.servicios.length > 0 && (
            <>
              <h3 className="ficha-h3">Servicios</h3>
              <div className="tags">
                {empresa.servicios.map((s) => (
                  <span key={s} className="tag">{s}</span>
                ))}
              </div>
            </>
          )}
        </section>

        {empresa.fotos.length > 0 && (
          <section className="card">
            <h2 className="ficha-h2">Galería</h2>
            <div className="galeria">
              {empresa.fotos.map((f, i) => (
                <button key={i} className="galeria-item" onClick={() => setFotoActiva(f)}>
                  <img src={f} alt={`Foto ${i + 1} de ${empresa.nombre}`} />
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="card">
          <h2 className="ficha-h2">Contacto</h2>
          <ul className="contact-list">
            {empresa.contactoNombre && (
              <li>
                <UserRound size={18} /> {empresa.contactoNombre}
              </li>
            )}
            {empresa.emailContacto && (
              <li>
                <Mail size={18} /> <a href={`mailto:${empresa.emailContacto}`}>{empresa.emailContacto}</a>
              </li>
            )}
            <li>
              <Phone size={18} /> <a href={`tel:${tel}`}>{empresa.telefono}</a>
            </li>
            {empresa.sitioWeb && (
              <li>
                <Globe size={18} />{' '}
                {/^https?:\/\//i.test(empresa.sitioWeb) ? (
                  // Solo enlaces http(s): nunca `javascript:` aunque llegara un dato antiguo.
                  <a href={empresa.sitioWeb} target="_blank" rel="noopener noreferrer">
                    {empresa.sitioWeb.replace(/^https?:\/\//i, '')}
                  </a>
                ) : (
                  <span>{empresa.sitioWeb}</span>
                )}
              </li>
            )}
          </ul>
          <div className="ficha-actions">
            <a className="btn btn-teal" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
              <MessageCircle size={17} /> WhatsApp
            </a>
            {empresa.emailContacto && (
              <a className="btn btn-outline" href={`mailto:${empresa.emailContacto}`}>
                <Mail size={17} /> Escribir correo
              </a>
            )}
          </div>
        </section>
      </div>

      {fotoActiva && (
        <div className="lightbox" onClick={() => setFotoActiva(null)}>
          <img src={fotoActiva} alt={`Foto ampliada de ${empresa?.nombre ?? 'la empresa'}`} />
        </div>
      )}
    </Marco>
  );
}

function MarcoSitio({ children }: { children: ReactNode }) {
  return <PaginaSitio className="ficha-page">{children}</PaginaSitio>;
}

function MarcoPanel({ children }: { children: ReactNode }) {
  return <div className="ficha-page ficha-en-panel">{children}</div>;
}
