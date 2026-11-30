import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Isotipo from './Isotipo';
import ControlInactividad from './ControlInactividad';
import EmpresaContexto from './EmpresaContexto';
import {
  BarChart3,
  Briefcase,
  Building2,
  ShieldCheck,
  Inbox,
  Tags,
  ScrollText,
  CalendarDays,
  ContactRound,
  IdCard,
  LayoutDashboard,
  LogOut,
  ScanLine,
  DoorOpen,
  UserCog,
  UserRound,
  UsersRound,
  Store,
  Users,
  type LucideIcon,
  ChevronRight,
  Mail,
  CircleHelp,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type { Role } from '../types';
import { ROL_LABEL } from '../lib/utils';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, Modal } from './ui';
import { usePagina } from '../lib/seo';
import { FeriaSelector } from './FeriaSelector';
import { useFeria } from '../context/FeriaContext';
import { adminApi } from '../services/api';
import AvisoPlan from './AvisoPlan';
import BarraInferior from './BarraInferior';
import Recorrido, { EVENTO_RECORRIDO } from './Recorrido';
import { GUIAS } from '../lib/guias';

/** En el celular, las secciones de uso diario van en la barra inferior; el resto, en «Más». */
const PRINCIPALES: Partial<Record<Role, string[]>> = {
  organizador: ['/organizador', '/organizador/acceso', '/organizador/visitantes', '/organizador/leads'],
  superadmin: ['/admin', '/admin/solicitudes', '/admin/organizadores', '/admin/ferias'],
  empresa: ['/empresa', '/empresa/escanear', '/empresa/ficha', '/empresa/equipo'],
};

/** `grupo`: título que agrupa los enlaces en el menú lateral (se muestra cuando cambia). */
const NAV: Record<Role, { to: string; label: string; icon: LucideIcon; end?: boolean; grupo?: string }[]> = {
  organizador: [
    { to: '/organizador', label: 'Resumen', icon: LayoutDashboard, end: true, grupo: 'Feria' },
    { to: '/organizador/acceso', label: 'Acceso', icon: DoorOpen, grupo: 'Feria' },
    { to: '/organizador/visitantes', label: 'Visitantes', icon: Users, grupo: 'Feria' },
    { to: '/organizador/empresas', label: 'Empresas', icon: Building2, grupo: 'Comercial' },
    { to: '/organizador/leads', label: 'Leads', icon: BarChart3, grupo: 'Comercial' },
    { to: '/organizador/ferias', label: 'Mis ferias', icon: CalendarDays, grupo: 'Cuenta' },
    { to: '/organizador/perfil', label: 'Mi cuenta', icon: UserRound, grupo: 'Cuenta' },
    { to: '/organizador/ayuda', label: 'Ayuda', icon: CircleHelp, grupo: 'Cuenta' },
  ],
  empresa: [
    { to: '/empresa', label: 'Mis leads', icon: ContactRound, end: true },
    { to: '/empresa/escanear', label: 'Escanear', icon: ScanLine },
    { to: '/empresa/ficha', label: 'Mi ficha', icon: Store },
    { to: '/empresa/equipo', label: 'Mi equipo', icon: UsersRound },
    { to: '/empresa/perfil', label: 'Mi cuenta', icon: UserRound },
    { to: '/empresa/ayuda', label: 'Ayuda', icon: CircleHelp },
  ],
  superadmin: [
    { to: '/admin', label: 'Resumen', icon: LayoutDashboard, end: true },
    { to: '/admin/solicitudes', label: 'Solicitudes', icon: Inbox },
    { to: '/admin/organizadores', label: 'Organizadores', icon: Briefcase },
    { to: '/admin/ferias', label: 'Ferias', icon: CalendarDays },
    { to: '/admin/visitantes', label: 'Visitantes', icon: Users },
    { to: '/admin/planes', label: 'Planes', icon: Tags },
    { to: '/admin/usuarios', label: 'Equipo', icon: ShieldCheck },
    { to: '/admin/mensajes', label: 'Mensajes', icon: Mail },
    { to: '/admin/registros', label: 'Registros', icon: ScrollText },
    { to: '/admin/perfil', label: 'Mi cuenta', icon: UserRound },
    { to: '/admin/ayuda', label: 'Ayuda', icon: CircleHelp },
  ],
  visitante: [
    { to: '/visitante', label: 'Mi tarjeta', icon: IdCard, end: true },
    { to: '/visitante/ferias', label: 'Ferias', icon: CalendarDays },
    { to: '/visitante/escanear', label: 'Escanear stand', icon: ScanLine },
    { to: '/visitante/cuenta', label: 'Mi cuenta', icon: UserCog },
    { to: '/visitante/ayuda', label: 'Ayuda', icon: CircleHelp },
  ],
};

/** Ruta de la página del organizador: «Mis ferias › Expo Construcción › Empresas». */
function MigasOrganizador() {
  const { feria } = useFeria();
  const { pathname } = useLocation();
  const actual = NAV.organizador.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  if (!feria || !actual || actual.grupo === 'Cuenta') return null;
  return (
    <nav className="migas" aria-label="Ruta">
      <NavLink to="/organizador/ferias">Mis ferias</NavLink>
      <ChevronRight size={14} aria-hidden="true" />
      <NavLink to="/organizador" end>
        {feria.nombre}
      </NavLink>
      <ChevronRight size={14} aria-hidden="true" />
      <span aria-current="page">{actual.label}</span>
    </nav>
  );
}

export default function AppLayout({ role }: { role: Role }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  // Paneles privados: fuera de los buscadores.
  usePagina({ titulo: ROL_LABEL[role], noIndex: true });
  const toast = useToast();
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const { pathname } = useLocation();
  /** Super Administrador: solicitudes por revisar y mensajes de Contacto sin leer (contadores del menú). */
  const [pendientes, setPendientes] = useState(0);
  const [sinLeer, setSinLeer] = useState(0);
  useEffect(() => {
    if (role !== 'superadmin') return;
    const solicitudes = () => adminApi.solicitudesPendientes().then(setPendientes).catch(() => {});
    const mensajes = () => adminApi.mensajes(1, 1).then((m) => setSinLeer(m.sinLeer)).catch(() => {});
    const todo = () => {
      if (document.visibilityState === 'visible') {
        solicitudes();
        mensajes();
      }
    };
    todo();
    // Cada minuto (no en cada cambio de página) y al volver a la pestaña. Aprobar una solicitud o leer, archivar o
    // borrar un mensaje los actualiza al instante.
    const t = window.setInterval(todo, 60_000);
    document.addEventListener('visibilitychange', todo);
    window.addEventListener('feriabot:mensajes', mensajes);
    window.addEventListener('feriabot:solicitudes', solicitudes);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', todo);
      window.removeEventListener('feriabot:mensajes', mensajes);
      window.removeEventListener('feriabot:solicitudes', solicitudes);
    };
  }, [role]);
  useEffect(() => {
    document.documentElement.classList.add('con-barra');
    return () => document.documentElement.classList.remove('con-barra');
  }, []);
  /** Menú lateral reducido a íconos (se recuerda en este navegador): deja más ancho para las tablas. */
  const [plegado, setPlegado] = useState(() => {
    try {
      return localStorage.getItem('feriabot.menuPlegado') === '1';
    } catch {
      return false;
    }
  });
  function alternarPlegado() {
    setPlegado((p) => {
      try {
        localStorage.setItem('feriabot.menuPlegado', p ? '0' : '1');
      } catch {
        /* sin almacenamiento */
      }
      return !p;
    });
  }
  // Los vendedores no administran el equipo de la empresa.
  const enlaces = NAV[role].filter((item) => !(item.to === '/empresa/equipo' && session?.usuarioId));
  const pasosRecorrido = GUIAS[role].recorrido.filter((p) => !p.ancla.startsWith('nav-') || enlaces.some((e) => `nav-${e.to}` === p.ancla));
  const claveRecorrido = `feriabot.recorrido.${role}.${session?.usuarioId ?? session?.refId ?? ''}`;
  const [recorrido, setRecorrido] = useState(false);
  useEffect(() => {
    const abrir = () => setRecorrido(true);
    window.addEventListener(EVENTO_RECORRIDO, abrir);
    return () => window.removeEventListener(EVENTO_RECORRIDO, abrir);
  }, []);
  useEffect(() => {
    // Solo en la página de inicio del rol, cuando la persona todavía no lo vio.
    if (pathname !== NAV[role][0]?.to) return;
    let visto = true;
    try {
      visto = localStorage.getItem(claveRecorrido) === '1';
    } catch {
      /* sin almacenamiento: no se muestra solo */
    }
    if (visto) return;
    const t = window.setTimeout(() => setRecorrido(true), 900);
    return () => window.clearTimeout(t);
  }, [pathname, role, claveRecorrido]);
  function cerrarRecorrido() {
    setRecorrido(false);
    try {
      localStorage.setItem(claveRecorrido, '1');
    } catch {
      /* sin almacenamiento */
    }
  }
  /** Los botones de cerrar sesión primero piden confirmación. */
  const salir = () => setConfirmarSalida(true);
  const cerrarSesion = () => {
    setConfirmarSalida(false);
    logout();
    navigate('/');
    toast.info('Cerraste sesión.');
  };

  return (
    <div className={`app ${plegado ? 'is-plegado' : ''}`} data-role={role}>
      <aside className="sidebar">
        <NavLink to="/" className="brand">
          <Isotipo size={34} />
          <span>
            FeriaBot <b>Pro</b>
          </span>
        </NavLink>
        <div className="role-pill">{ROL_LABEL[role]}</div>
        <nav className="side-nav">
          {enlaces.map(({ to, label, icon: Icon, end, grupo }, i, lista) => (
            <div key={to} className="side-item">
              {grupo && grupo !== lista[i - 1]?.grupo && <span className="side-grupo">{grupo}</span>}
              <NavLink to={to} end={end} className="side-link" title={plegado ? label : undefined} data-tour={`nav-${to}`}>
                <Icon size={19} />
                <span className="side-label">{label}</span>
                {to === '/admin/solicitudes' && pendientes > 0 && (
                  <span className="nav-contador" aria-label={`${pendientes} pendientes`}>
                    {pendientes}
                  </span>
                )}
                {to === '/admin/mensajes' && sinLeer > 0 && (
                  <span className="nav-contador" aria-label={`${sinLeer} sin leer`}>
                    {sinLeer}
                  </span>
                )}
              </NavLink>
            </div>
          ))}
        </nav>
        <button
          type="button"
          className="side-plegar"
          onClick={alternarPlegado}
          aria-label={plegado ? 'Mostrar el menú completo' : 'Reducir el menú a íconos'}
          title={plegado ? 'Mostrar el menú completo' : 'Reducir el menú a íconos'}
        >
          {plegado ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          <span className="side-label">Reducir menú</span>
        </button>
        <div className="side-user">
          <Avatar nombre={session?.nombre ?? '?'} size={36} />
          <div className="side-user-info">
            <strong>{session?.nombre}</strong>
            <span>{ROL_LABEL[role]}</span>
          </div>
          <button className="icon-btn" onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      <header className="topbar">
        <NavLink to="/" className="brand">
          <Isotipo size={30} />
          <span>
            FeriaBot <b>Pro</b>
          </span>
        </NavLink>
        <button className="icon-btn" onClick={salir} aria-label="Cerrar sesión">
          <LogOut size={18} />
        </button>
      </header>

      <main className="main">
        {role === 'organizador' && <AvisoPlan />}
        {role === 'superadmin' && session?.soloLectura && (
          <div className="aviso-lectura" role="status">
            Tu usuario es de <b>solo lectura (soporte)</b>: puedes ver toda la información, pero no hacer cambios.
          </div>
        )}
        {/* En «Mis ferias» y «Mi cuenta» el selector sobra: ahí se crean y administran todas. */}
        {role === 'organizador' && !/^\/organizador\/(ferias|perfil|ayuda)/.test(pathname) && (
          <div className="ancla-tour" data-tour="feria">
            <FeriaSelector />
          </div>
        )}
        {role === 'organizador' && <MigasOrganizador />}
        {role === 'empresa' && <EmpresaContexto />}
        <Outlet />
      </main>
      {role !== 'visitante' && <ControlInactividad role={role} />}

      <BarraInferior enlaces={enlaces} principales={PRINCIPALES[role]} />
      <Recorrido pasos={pasosRecorrido} abierto={recorrido} onCerrar={cerrarRecorrido} />

      <Modal open={confirmarSalida} onClose={() => setConfirmarSalida(false)} title="¿Cerrar sesión?">
        <div className="stack">
          <p className="muted">
            Saldrás de tu cuenta{session?.nombre ? ` (${session.nombre})` : ''} en este dispositivo. Para volver a entrar
            {role === 'visitante' ? ' necesitarás el código de tu tarjeta o tu correo.' : ' necesitarás tu correo y contraseña.'}
          </p>
          <div className="row-gap">
            <button type="button" className="btn btn-primary" onClick={cerrarSesion}>
              <LogOut size={16} /> Sí, cerrar sesión
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmarSalida(false)} autoFocus>
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
