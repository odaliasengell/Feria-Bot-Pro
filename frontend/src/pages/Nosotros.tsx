import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Building2, Compass, HeartHandshake, MousePointerClick, ShieldCheck, Target, type LucideIcon } from 'lucide-react';
import PaginaSitio from '../components/SitioLayout';
import { usePagina } from '../lib/seo';

const PROBLEMAS = [
  'Tarjetas de presentación que se pierden antes de llegar a la oficina.',
  'Hojas de registro en papel que nadie vuelve a digitar.',
  'Expositores que no saben si la feria valió lo que pagaron.',
];

const VALORES: { icon: LucideIcon; titulo: string; texto: string }[] = [
  { icon: MousePointerClick, titulo: 'Simplicidad', texto: 'Funciona desde el navegador: nadie tiene que instalar nada para registrarse, escanear o revisar resultados.' },
  {
    icon: ShieldCheck,
    titulo: 'Respeto por los datos',
    texto: 'El visitante decide a quién entrega su información, y la tratamos conforme a la LOPDP de Ecuador.',
  },
  { icon: BarChart3, titulo: 'Resultados medibles', texto: 'Cada inscripción, entrada y escaneo queda registrado para saber qué funcionó.' },
  { icon: HeartHandshake, titulo: 'Cercanía', texto: 'Soporte local y en español, de un equipo que conoce cómo se organizan las ferias en el país.' },
];

/**
 * «Nosotros»: la misión como titular, el problema que resolvemos, misión, visión y valores, y quién está detrás.
 * Sin cifras hasta que haya datos reales de producción (nunca los de prueba ni números inventados).
 */
export default function Nosotros() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  usePagina({
    titulo: 'Nosotros',
    descripcion:
      'FeriaBot Pro, de Makrosys Solutions: hacemos que cada visita a un stand se convierta en un negocio. Misión, visión y valores.',
  });

  return (
    <PaginaSitio>
      <header className="section lp-seccion nos-hero">
        <span className="lp-eyebrow">Nosotros</span>
        <h1>Hacemos que cada visita a un stand se convierta en un negocio.</h1>
        <p className="lp-lead">
          FeriaBot Pro reemplaza las tarjetas y las listas en papel por credenciales con QR, para que organizadores y
          expositores sepan, con datos, qué les dejó cada feria.
        </p>
      </header>

      <div className="band-paper">
        <section className="section lp-seccion nos-problema">
          <div>
            <span className="lp-eyebrow">El problema</span>
            <h2>En una feria se conversa mucho y se pierde casi todo.</h2>
          </div>
          <ul>
            {PROBLEMAS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="section lp-seccion">
        <div className="nos-mvv">
          <article className="card">
            <span className="lp-icono">
              <Target size={22} />
            </span>
            <h2>Misión</h2>
            <p>
              Ayudar a los organizadores de ferias a convertir cada visita en una oportunidad de negocio medible, con
              registro por QR, control de acceso y contactos ordenados en una sola plataforma, sin papel y sin instalar nada.
            </p>
          </article>
          <article className="card">
            <span className="lp-icono">
              <Compass size={22} />
            </span>
            <h2>Visión</h2>
            <p>
              Ser la plataforma de referencia para ferias comerciales en Ecuador y la región andina, reconocida porque
              organizadores, expositores y visitantes pueden medir el valor real de cada feria.
            </p>
          </article>
        </div>
        <div className="section-head lp-centrado nos-valores-titulo">
          <span className="lp-eyebrow">Valores</span>
          <h2>Lo que nos guía.</h2>
        </div>
        <ul className="lp-beneficios">
          {VALORES.map((v) => (
            <li key={v.titulo}>
              <span className="lp-icono">
                <v.icon size={22} />
              </span>
              <h3>{v.titulo}</h3>
              <p>{v.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="band-paper">
        <section className="section lp-seccion nos-equipo">
          <span className="lp-icono">
            <Building2 size={22} />
          </span>
          <div>
            <span className="lp-eyebrow">Quién está detrás</span>
            <h2>Un producto de Makrosys Solutions.</h2>
            <p className="lp-lead">
              {/* Completar con la descripción que apruebe Makrosys Solutions (a qué se dedica, desde cuándo). */}
              FeriaBot Pro es desarrollado y respaldado por Makrosys Solutions. Nuestro equipo diseña, opera y da soporte
              a la plataforma desde Ecuador.
            </p>
          </div>
        </section>
      </div>

      <section className="lp-cierre">
        <div className="lp-cierre-inner">
          <div>
            <h2>¿Organizas una feria?</h2>
            <p>Conversemos sobre tu próximo evento o elige un plan y empieza hoy.</p>
          </div>
          <div className="lp-ctas">
            <Link to="/contratar" className="btn btn-accent btn-lg">
              Contratar un plan <ArrowRight size={18} />
            </Link>
            <Link to="/contacto" className="btn btn-outline-claro btn-lg">
              Hablar con nosotros
            </Link>
          </div>
        </div>
      </section>
    </PaginaSitio>
  );
}
