import { useEffect, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { Ellipsis, X, type LucideIcon } from 'lucide-react';

export interface EnlaceNav {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

/** En el celular caben 5 botones cómodos: con más secciones, las 4 primeras van a la vista y el resto en «Más». */
const MAXIMO = 5;

export default function BarraInferior({ enlaces, principales }: { enlaces: EnlaceNav[]; principales?: string[] }) {
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setAbierto(false), [pathname]);

  const cabe = enlaces.length <= MAXIMO;
  const visibles = cabe ? enlaces : enlaces.filter((e) => (principales ?? enlaces.slice(0, 4).map((x) => x.to)).includes(e.to));
  const resto = cabe ? [] : enlaces.filter((e) => !visibles.includes(e));
  const enResto = resto.some((e) => matchPath({ path: e.to, end: !!e.end }, pathname));

  return (
    <>
      <nav className="bottom-nav" aria-label="Secciones">
        {visibles.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="bottom-link" data-tour={`nav-${to}`}>
            <Icon size={21} />
            <span>{label}</span>
          </NavLink>
        ))}
        {resto.length > 0 && (
          <button
            type="button"
            className={`bottom-link ${enResto ? 'active' : ''}`}
            data-tour="mas"
            onClick={() => setAbierto(true)}
            aria-expanded={abierto}
            aria-haspopup="dialog"
          >
            <Ellipsis size={21} />
            <span>Más</span>
          </button>
        )}
      </nav>

      {abierto && (
        <div className="hoja-fondo" onClick={() => setAbierto(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Más secciones" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-cabecera">
              <strong>Más secciones</strong>
              <button type="button" className="icon-btn" onClick={() => setAbierto(false)} aria-label="Cerrar" autoFocus>
                <X size={18} />
              </button>
            </div>
            <div className="hoja-lista">
              {resto.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className="hoja-enlace">
                  <Icon size={20} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
