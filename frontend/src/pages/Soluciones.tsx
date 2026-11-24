import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, IdCard, LayoutDashboard, Store, type LucideIcon } from 'lucide-react';
import PaginaSitio from '../components/SitioLayout';
import { usePagina } from '../lib/seo';

interface Solucion {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  titulo: string;
  texto: string;
  beneficios: string[];
  ctas: { texto: string; link: string; clase: string }[];
}

const SOLUCIONES: Solucion[] = [
  {
    id: 'organizadores',
    icon: LayoutDashboard,
    eyebrow: 'Para organizadores',
    titulo: 'La feria completa en un solo panel.',
    texto: 'Desde la inscripción hasta el reporte final: sabes cuántos se registraron, cuántos entraron y qué stands generaron más contactos.',
    beneficios: [
      'Registro de visitantes con QR y carteles por canal (entrada, redes, volantes) para saber cuál funcionó.',
      'Control de acceso en la puerta con el celular y aforo según tu plan.',
      'Empresas cargadas una por una o desde Excel, cada una con su acceso por correo.',
      'Estadísticas en tiempo real y exportación de visitantes y contactos a Excel.',
    ],
    ctas: [
      { texto: 'Contratar un plan', link: '/contratar', clase: 'btn btn-accent' },
      { texto: 'Solicitar una demo', link: '/contacto?asunto=demo', clase: 'btn btn-outline' },
    ],
  },
  {
    id: 'expositores',
    icon: Store,
    eyebrow: 'Para expositores',
    titulo: 'Cada visita al stand, un contacto calificado.',
    texto: 'Las empresas escanean el QR del visitante desde el celular y se llevan sus datos con el nivel de interés, listos para el seguimiento.',
    beneficios: [
      'Escaneo desde el navegador del celular, sin instalar aplicaciones.',
      'Calificación del contacto (interesado, visita, correo, no interesado) y notas internas.',
      'Varios vendedores por empresa, cada uno con su acceso.',
      'Ficha digital del stand con logo, servicios y fotos, que el visitante abre con un QR.',
    ],
    ctas: [{ texto: 'Entrar al portal de empresas', link: '/ingresar?rol=empresa', clase: 'btn btn-primary' }],
  },
  {
    id: 'visitantes',
    icon: IdCard,
    eyebrow: 'Para visitantes',
    titulo: 'Una credencial QR para toda la feria.',
    texto: 'Te registras una vez y presentas tu QR en los stands: sin llenar formularios ni repartir tarjetas.',
    beneficios: [
      'Registro en un minuto y credencial también en tu correo.',
      'Tus datos solo llegan a las empresas a las que muestras tu QR.',
      'Historial de las empresas que visitaste, con sus datos de contacto.',
      'Funciona sin internet dentro de la feria y es gratis.',
    ],
    ctas: [{ texto: 'Obtener mi tarjeta QR', link: '/registro', clase: 'btn btn-accent' }],
  },
];

/** «Soluciones»: qué gana cada participante (organizador, expositor, visitante). */
export default function Soluciones() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return void window.scrollTo(0, 0);
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 100);
    return () => clearTimeout(t);
  }, [hash]);
  usePagina({
    titulo: 'Soluciones',
    descripcion: 'FeriaBot Pro para organizadores de ferias, empresas expositoras y visitantes: registro con QR, control de acceso y contactos calificados.',
  });

  return (
    <PaginaSitio>
      <header className="section lp-seccion sol-hero">
        <span className="lp-eyebrow">Soluciones</span>
        <h1>Una plataforma, tres maneras de aprovechar la feria.</h1>
        <p className="lp-lead">Organizador, expositores y visitantes trabajan sobre el mismo registro: cada escaneo le sirve a todos.</p>
        <nav className="sol-indice" aria-label="Soluciones">
          {SOLUCIONES.map((s) => (
            <Link key={s.id} to={`/soluciones#${s.id}`}>
              <s.icon size={16} /> {s.eyebrow.replace('Para ', '')}
            </Link>
          ))}
        </nav>
      </header>

      {SOLUCIONES.map((s, i) => (
        <div key={s.id} className={i % 2 === 0 ? 'band-paper' : ''}>
          <section className="section lp-seccion sol-bloque" id={s.id}>
            <div>
              <span className="lp-icono">
                <s.icon size={22} />
              </span>
              <span className="lp-eyebrow">{s.eyebrow}</span>
              <h2>{s.titulo}</h2>
              <p className="lp-lead">{s.texto}</p>
              <div className="lp-ctas">
                {s.ctas.map((c) => (
                  <Link key={c.link} to={c.link} className={c.clase}>
                    {c.texto} <ArrowRight size={16} />
                  </Link>
                ))}
              </div>
            </div>
            <ul className="sol-beneficios">
              {s.beneficios.map((b) => (
                <li key={b}>
                  <Check size={18} /> <span>{b}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ))}
    </PaginaSitio>
  );
}
