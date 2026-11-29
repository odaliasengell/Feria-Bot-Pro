import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  CalendarPlus,
  Check,
  ContactRound,
  DoorOpen,
  FileSpreadsheet,
  IdCard,
  LayoutDashboard,
  QrCode,
  ScanLine,
  ShieldCheck,
  Store,
  type LucideIcon,
} from 'lucide-react';
import PaginaSitio from '../components/SitioLayout';
import SeccionPlanes from '../components/SeccionPlanes';
import { feriasApi } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { cifra } from '../lib/planes';
import { jsonLdOrganizacion, usePagina } from '../lib/seo';

const BENEFICIOS: { icon: LucideIcon; titulo: string; texto: string }[] = [
  { icon: QrCode, titulo: 'Registro en un minuto', texto: 'Cada visitante se inscribe desde su celular y recibe su credencial con QR, también por correo.' },
  { icon: DoorOpen, titulo: 'Control de acceso', texto: 'Escanea las credenciales en la puerta y sabe en todo momento cuántas personas entraron.' },
  { icon: ContactRound, titulo: 'Contactos para cada expositor', texto: 'Las empresas escanean a quien visita su stand y califican su interés. Nada de tarjetas perdidas.' },
  { icon: BarChart3, titulo: 'Resultados en tiempo real', texto: 'Asistencia, inscritos por día, horas de más movimiento y los stands más visitados.' },
  { icon: FileSpreadsheet, titulo: 'Todo a Excel', texto: 'Carga las empresas desde una hoja de cálculo y exporta visitantes y contactos cuando quieras.' },
  { icon: ShieldCheck, titulo: 'Datos protegidos', texto: 'Información cifrada, accesos con contraseña y aceptación de la política de datos (LOPDP).' },
];

const PASOS = [
  { icon: CalendarPlus, titulo: 'Crea tu feria', texto: 'Fechas, lugar, aforo y las empresas participantes (una por una o desde Excel).' },
  { icon: QrCode, titulo: 'Comparte el registro', texto: 'Imprime el cartel con el QR o difunde el enlace. Puedes medir qué cartel o red trae más gente.' },
  { icon: ScanLine, titulo: 'Vive la feria y mide', texto: 'Control de acceso en la puerta, escaneo en los stands y estadísticas al instante.' },
];

const PARTICIPANTES: { icon: LucideIcon; titulo: string; puntos: string[]; enlace: string; accion: string }[] = [
  {
    icon: LayoutDashboard,
    titulo: 'Organizador',
    puntos: ['Panel con toda la feria', 'Control de acceso y aforo', 'Estadísticas y exportación'],
    enlace: '/ingresar?rol=organizador',
    accion: 'Entrar al panel',
  },
  {
    icon: Store,
    titulo: 'Empresa expositora',
    puntos: ['Ficha digital del stand', 'Escaneo de visitantes con el celular', 'Contactos calificados para el seguimiento'],
    enlace: '/ingresar?rol=empresa',
    accion: 'Entrar como empresa',
  },
  {
    icon: IdCard,
    titulo: 'Visitante',
    puntos: ['Credencial QR gratis', 'Historial de stands visitados', 'Funciona sin internet en la feria'],
    enlace: '/registro',
    accion: 'Obtener mi tarjeta QR',
  },
];

const PREGUNTAS = [
  {
    p: '¿Los visitantes y las empresas pagan algo?',
    r: 'No. Solo el organizador contrata un plan. Visitantes y empresas expositoras usan FeriaBot Pro gratis.',
  },
  {
    p: '¿Hay que instalar una aplicación?',
    r: 'No. Todo funciona desde el navegador del celular o la computadora. Si quieren, los visitantes pueden instalarla como app y ver su credencial sin conexión.',
  },
  {
    p: '¿Cómo se paga el plan?',
    r: 'Con tarjeta de crédito o débito (la cuenta se activa al instante) o por transferencia bancaria, que nuestro equipo confirma.',
  },
  {
    p: '¿Puedo cargar muchas empresas a la vez?',
    r: 'Sí. Descargas la plantilla de Excel, la llenas y la subes. Cada empresa recibe por correo su acceso al portal.',
  },
  {
    p: '¿Qué pasa cuando termina mi plan?',
    r: 'Sigues viendo y exportando la información de tus ferias. Para crear ferias o inscripciones nuevas, renuevas el plan.',
  },
  {
    p: '¿Cómo se protegen los datos personales?',
    r: 'Los datos sensibles se guardan cifrados, cada persona acepta la política de tratamiento de datos al registrarse y puede editar o borrar su cuenta, conforme a la LOPDP de Ecuador.',
  },
];

const QR_ON = [0, 1, 2, 4, 6, 7, 8, 13, 14, 16, 20, 22, 24, 25, 28, 30, 34, 35, 36, 40, 42, 43, 44, 46, 48];

/** «Mira cómo funciona ↓»: enlace discreto al pie del hero; se va al primer desplazamiento. */
function PistaComoFunciona() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const alDesplazar = () => setVisible(window.scrollY < 40);
    alDesplazar();
    window.addEventListener('scroll', alDesplazar, { passive: true });
    return () => window.removeEventListener('scroll', alDesplazar);
  }, []);
  return (
    <Link to="/#como-funciona" className={`lp-pista ${visible ? '' : 'is-oculta'}`} tabIndex={visible ? undefined : -1}
      // Si la dirección ya era /#como-funciona, el cambio de hash no baja: se baja aquí también.
      onClick={() => document.getElementById('como-funciona')?.scrollIntoView({ behavior: 'smooth' })}
    >
      Mira cómo funciona <ArrowDown size={15} aria-hidden="true" />
    </Link>
  );
}

export default function Landing() {
  const { hash } = useLocation();
  // /#planes (desde el menú o desde otras páginas): baja a la sección cuando ya está dibujada.
  useEffect(() => {
    if (!hash) return;
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 150);
    return () => clearTimeout(t);
  }, [hash]);
  usePagina({
    descripcion:
      'Software para organizar ferias comerciales: registro de visitantes con QR, control de acceso, contactos calificados para cada expositor y estadísticas en tiempo real.',
    jsonLd: jsonLdOrganizacion(),
  });

  return (
    <PaginaSitio>
      <header className="lp-hero">
        <div className="lp-hero-texto">
          <span className="lp-eyebrow">Software para ferias comerciales</span>
          <h1>Ferias que generan negocios, no tarjetas perdidas.</h1>
          <p className="lp-lead">
            Registro de visitantes con QR, control de acceso y contactos calificados para cada expositor. Todo en una
            sola plataforma, sin papel y sin instalar nada.
          </p>
          <div className="lp-ctas">
            <Link to="/#planes" className="btn btn-primary btn-lg">
              Ver planes y precios <ArrowRight size={18} />
            </Link>
            <Link to="/ferias" className="btn btn-outline btn-lg">
              Ver ferias
            </Link>
          </div>
          <ul className="lp-garantias">
            <li>
              <Check size={16} /> Funciona desde el navegador
            </li>
            <li>
              <Check size={16} /> Gratis para visitantes y expositores
            </li>
            <li>
              <Check size={16} /> Pago con tarjeta o transferencia
            </li>
          </ul>
          {/* En pantallas anchas ya está en el menú; aquí solo se ve cuando el menú lo esconde. */}
          <p className="lp-visitante">
            ¿Vas a una feria? <Link to="/registro">Obtén tu tarjeta QR gratis</Link>
          </p>
          <PistaComoFunciona />
        </div>
        <VistaProducto />
      </header>

      <Cifras />

      <section className="section lp-seccion" id="beneficios">
        <div className="section-head lp-centrado">
          <span className="lp-eyebrow">Para el organizador</span>
          <h2>Todo lo que tu feria necesita, en un solo lugar.</h2>
          <p>Desde la inscripción hasta el reporte final, sin hojas sueltas ni listas en papel.</p>
        </div>
        <ul className="lp-beneficios">
          {BENEFICIOS.map((b) => (
            <li key={b.titulo}>
              <span className="lp-icono">
                <b.icon size={22} />
              </span>
              <h3>{b.titulo}</h3>
              <p>{b.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="band-paper">
        <section className="section lp-seccion" id="como-funciona">
          <div className="section-head lp-centrado">
            <span className="lp-eyebrow">Cómo funciona</span>
            <h2>Tu feria lista en tres pasos.</h2>
          </div>
          <ol className="lp-pasos">
            {PASOS.map((p, i) => (
              <li key={p.titulo}>
                <span className="lp-paso-num">{i + 1}</span>
                <span className="lp-icono">
                  <p.icon size={22} />
                </span>
                <h3>{p.titulo}</h3>
                <p>{p.texto}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="section lp-seccion" id="participantes">
        <div className="section-head lp-centrado">
          <span className="lp-eyebrow">Para cada participante</span>
          <h2>Cada uno tiene su propio espacio.</h2>
          <p>Organizador, expositores y visitantes se conectan con un solo escaneo.</p>
        </div>
        <div className="lp-participantes">
          {PARTICIPANTES.map((x) => (
            <article key={x.titulo} className="card lp-participante">
              <span className="lp-icono">
                <x.icon size={22} />
              </span>
              <h3>{x.titulo}</h3>
              <ul>
                {x.puntos.map((pt) => (
                  <li key={pt}>
                    <Check size={16} /> {pt}
                  </li>
                ))}
              </ul>
              <Link to={x.enlace} className="lp-enlace">
                {x.accion} <ArrowRight size={15} />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <SeccionPlanes />

      <section className="section lp-seccion" id="preguntas">
        <div className="lp-faq">
          <div className="section-head">
            <span className="lp-eyebrow">Preguntas frecuentes</span>
            <h2>Lo que suelen preguntarnos.</h2>
            <p>
              ¿Tienes otra duda? Revisa <Link to="/nosotros">cómo funciona FeriaBot Pro</Link>.
            </p>
          </div>
          <div className="lp-faq-lista">
            {PREGUNTAS.map((q) => (
              <details key={q.p}>
                <summary>{q.p}</summary>
                <p>{q.r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-cierre">
        <div className="lp-cierre-inner">
          <div>
            <h2>¿Organizas una feria?</h2>
            <p>Elige un plan y ten tu feria con registro QR funcionando hoy mismo.</p>
          </div>
          <div className="lp-ctas">
            <Link to="/contratar" className="btn btn-accent btn-lg">
              Contratar un plan <ArrowRight size={18} />
            </Link>
            <Link to="/#planes" className="btn btn-outline-claro btn-lg">
              Comparar planes
            </Link>
          </div>
        </div>
      </section>
    </PaginaSitio>
  );
}

/** Cifras reales de la plataforma (ferias publicadas). No se muestran si todavía no hay datos. */
function Cifras() {
  const { data } = useAsync(() => feriasApi.listar(), []);
  const cifras = useMemo(() => {
    const ferias = data ?? [];
    return {
      ferias: ferias.length,
      empresas: ferias.reduce((s, f) => s + f.totalEmpresas, 0),
      inscritos: ferias.reduce((s, f) => s + f.totalVisitantes, 0),
    };
  }, [data]);
  if (!data || cifras.ferias === 0) return null;
  return (
    <div className="lp-cifras-banda">
      <ul className="lp-cifras" aria-label="FeriaBot Pro en cifras">
        <li>
          <b>{cifra(cifras.ferias)}</b>
          <span>{cifras.ferias === 1 ? 'feria publicada' : 'ferias publicadas'}</span>
        </li>
        <li>
          <b>{cifra(cifras.empresas)}</b>
          <span>{cifras.empresas === 1 ? 'empresa expositora' : 'empresas expositoras'}</span>
        </li>
        <li>
          <b>{cifra(cifras.inscritos)}</b>
          <span>{cifras.inscritos === 1 ? 'inscripción de visitantes' : 'inscripciones de visitantes'}</span>
        </li>
      </ul>
    </div>
  );
}

/** Ilustración del producto: credencial del visitante, contacto en el stand y panel del organizador. */
function VistaProducto() {
  return (
    <div className="hero-visual lp-visual" aria-hidden="true">
      <div className="hv-card hv-badge">
        <div className="hv-badge-top">
          FeriaBot <span>VISITANTE</span>
        </div>
        <div className="hv-qr">
          {Array.from({ length: 49 }, (_, i) => (
            <i key={i} className={QR_ON.includes(i) ? 'on' : ''} />
          ))}
        </div>
        <strong>María José Castro</strong>
        <small>Hotel Plaza · Quito</small>
        <div>
          <span className="hv-code">FB-7K3PQX</span>
        </div>
      </div>
      <div className="hv-card hv-lead">
        <div className="hv-lead-row">
          <span className="hv-dot" />
          <div>
            <strong>Nuevo contacto</strong>
            <small>Café Andino · Stand A-04</small>
          </div>
        </div>
        <div className="hv-chips">
          <span className="chip-mini teal">Interesado</span>
          <span className="chip-mini blue">Visita</span>
        </div>
      </div>
      <div className="hv-card hv-stats">
        <small>Asistentes hoy</small>
        <strong>1.248</strong>
        <div className="hv-bars">
          {[40, 65, 50, 85, 70, 95].map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
