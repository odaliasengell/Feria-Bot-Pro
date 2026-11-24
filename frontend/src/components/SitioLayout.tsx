import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronDown, Facebook, IdCard, Instagram, LayoutDashboard, Linkedin, Menu, Music2, Store, X } from 'lucide-react';
import Isotipo from './Isotipo';
import { useAuth } from '../context/AuthContext';
import { rutaPanel } from '../lib/utils';
import { useContacto } from '../lib/useContacto';

/**
 * Encabezado y pie comunes de las páginas públicas. El menú se ordena por intención (como hacen los sitios de
 * eventos): quien organiza ferias es quien contrata, así que el botón principal es «Contratar un plan»; el visitante
 * tiene su acceso como enlace secundario.
 */

const SOLUCIONES = [
  { to: '/soluciones#organizadores', label: 'Organizadores', desc: 'Inscripciones, acceso y resultados de la feria', icon: LayoutDashboard },
  { to: '/soluciones#expositores', label: 'Expositores', desc: 'Contactos calificados desde el stand', icon: Store },
  { to: '/soluciones#visitantes', label: 'Visitantes', desc: 'Una credencial QR para toda la feria', icon: IdCard },
];
const AYUDA = [
  { to: '/#como-funciona', label: 'Cómo funciona' },
  { to: '/#preguntas', label: 'Preguntas frecuentes' },
];

function MenuSoluciones() {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pathname, hash } = useLocation();
  useEffect(() => setAbierto(false), [pathname, hash]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAbierto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  return (
    <div className="topnav-desplegable" ref={ref}>
      <button
        type="button"
        className={`topnav-desplegable-boton ${pathname === '/soluciones' ? 'active' : ''}`}
        aria-expanded={abierto}
        aria-haspopup="true"
        onClick={() => setAbierto((a) => !a)}
      >
        Soluciones <ChevronDown size={15} />
      </button>
      {abierto && (
        <div className="topnav-panel" role="menu">
          {SOLUCIONES.map((s) => (
            <Link key={s.to} to={s.to} className="topnav-panel-item" role="menuitem">
              <span className="topnav-panel-icono">
                <s.icon size={18} />
              </span>
              <span>
                <strong>{s.label}</strong>
                <small>{s.desc}</small>
              </span>
            </Link>
          ))}
          <div className="topnav-panel-pie">
            {AYUDA.map((a) => (
              <Link key={a.to} to={a.to} role="menuitem">
                {a.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SitioEncabezado() {
  const { session } = useAuth();
  const { pathname, hash } = useLocation();
  const [abierto, setAbierto] = useState(false);

  // Al navegar se cierra el menú del celular.
  useEffect(() => setAbierto(false), [pathname, hash]);

  const acciones = session ? (
    <Link to={rutaPanel(session.role)} className="btn btn-primary btn-sm">
      Ir a mi panel <ArrowRight size={15} />
    </Link>
  ) : (
    <>
      <Link to="/registro" className="topnav-visitante">
        ¿Vas a una feria? <b>Obtén tu QR</b>
      </Link>
      <Link to="/ingresar" className="btn btn-outline btn-sm">
        Ingresar
      </Link>
      <Link to="/contratar" className="btn btn-accent btn-sm">
        Contratar un plan
      </Link>
    </>
  );

  return (
    <nav className={`topnav ${abierto ? 'is-open' : ''}`} aria-label="Principal">
      <div className="topnav-inner">
        <Link to="/" className="brand">
          <Isotipo size={32} />
          <span>
            FeriaBot <b>Pro</b>
          </span>
        </Link>
        <div className="topnav-links">
          <NavLink to="/ferias">Ferias</NavLink>
          <MenuSoluciones />
          <Link to="/#planes">Planes</Link>
          <NavLink to="/nosotros">Nosotros</NavLink>
          <NavLink to="/contacto">Contacto</NavLink>
        </div>
        <div className="topnav-actions">{acciones}</div>
        <button
          type="button"
          className="icon-btn topnav-menu"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          aria-controls="menu-movil"
          aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'}
        >
          {abierto ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {abierto && (
        <div className="topnav-movil" id="menu-movil">
          <Link to="/ferias">Ferias</Link>
          {SOLUCIONES.map((s) => (
            <Link key={s.to} to={s.to}>
              {s.label}
            </Link>
          ))}
          <Link to="/#planes">Planes</Link>
          <Link to="/nosotros">Nosotros</Link>
          <Link to="/contacto">Contacto</Link>
          <div className="topnav-movil-acciones">{acciones}</div>
        </div>
      )}
    </nav>
  );
}

export function SitioPie() {
  const contacto = useContacto();
  const redes = contacto
    ? [
        { url: contacto.instagram, label: 'Instagram', icon: Instagram },
        { url: contacto.facebook, label: 'Facebook', icon: Facebook },
        { url: contacto.linkedin, label: 'LinkedIn', icon: Linkedin },
        { url: contacto.tiktok, label: 'TikTok', icon: Music2 },
      ].filter((r) => r.url)
    : [];

  return (
    <footer className="landing-foot">
      <div className="foot-inner">
        <div>
          <Link to="/" className="brand">
            <Isotipo size={30} />
            <span>
              FeriaBot <b>Pro</b>
            </span>
          </Link>
          <p>Plataforma para organizar ferias comerciales con credenciales QR, fichas digitales y contactos ordenados.</p>
          <p className="foot-empresa">Un producto de Makrosys Solutions · Ecuador</p>
          {redes.length > 0 && (
            <div className="foot-redes">
              {redes.map((r) => (
                <a key={r.label} href={r.url} target="_blank" rel="noopener noreferrer" aria-label={r.label} title={r.label}>
                  <r.icon size={18} />
                </a>
              ))}
            </div>
          )}
        </div>
        <div className="foot-col">
          <h4>Soluciones</h4>
          {SOLUCIONES.map((s) => (
            <Link key={s.to} to={s.to}>
              Para {s.label.toLowerCase()}
            </Link>
          ))}
          <Link to="/#planes">Planes y precios</Link>
          <Link to="/contratar">Contratar</Link>
        </div>
        <div className="foot-col">
          <h4>Ayuda</h4>
          <Link to="/contacto">Contacto</Link>
          <Link to="/ayuda">Guía de uso</Link>
          <Link to="/#preguntas">Preguntas frecuentes</Link>
          <Link to="/#como-funciona">Cómo funciona</Link>
          <Link to="/ferias">Ver ferias</Link>
          <Link to="/registro">Obtener mi tarjeta QR</Link>
        </div>
        <div className="foot-col">
          <h4>Empresa</h4>
          <Link to="/nosotros">Nosotros</Link>
          <Link to="/privacidad">Política de privacidad</Link>
          <Link to="/tratamiento-datos">Tratamiento de datos</Link>
          <Link to="/aviso-legal">Aviso legal</Link>
          <Link to="/cookies">Cookies</Link>
        </div>
      </div>
      <div className="foot-legal">
        <span>© {new Date().getFullYear()} FeriaBot Pro · Makrosys Solutions</span>
        <span>Datos personales tratados conforme a la LOPDP</span>
      </div>
    </footer>
  );
}

/** Página pública completa: encabezado arriba, contenido y pie siempre al fondo (aunque la página sea corta). */
export default function PaginaSitio({ children, className = 'landing' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`sitio ${className}`}>
      <SitioEncabezado />
      <div className="sitio-contenido">{children}</div>
      <SitioPie />
    </div>
  );
}
