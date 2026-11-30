import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Layers, LayoutGrid, MoreHorizontal, PanelRight, type LucideIcon } from 'lucide-react';

/**
 * Lista común de los módulos (visitantes, empresas, leads, organizadores, ferias, solicitudes, mensajes, equipo):
 * el mismo diseño y la misma forma de trabajar en todo el panel.
 *
 * - «Lista + detalle» (por defecto): una fila por registro; al hacer clic, su detalle se abre en el panel lateral.
 * - «Tarjetas»: los mismos registros como tarjetas.
 * - Agrupada («Por feria», «Por rubro»…): tarjetas por grupo, cuando el módulo tiene un dato natural para agrupar.
 *
 * Cada página decide qué columnas y qué tarjeta mostrar; las acciones van en el panel lateral (el «⋯» lo abre).
 */

export type Vista = 'lista' | 'tarjetas' | 'grupos';

export interface Columna<T> {
  titulo: ReactNode;
  celda: (t: T) => ReactNode;
  /** Clases de la celda (p. ej. «num», «nowrap»). */
  clase?: string;
  /** Se oculta en pantallas angostas (la lista queda en nombre + lo esencial). */
  secundaria?: boolean;
}

export interface Tarjeta {
  avatar?: ReactNode;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  /** Insignia arriba a la derecha (estado). */
  estado?: ReactNode;
  /** Etiquetas (ferias, servicios…). */
  etiquetas?: ReactNode;
  /** Línea al pie, junto al «⋯» (código, fecha…). */
  pie?: ReactNode;
}

export interface Agrupacion<T> {
  /** Texto del botón: «Por feria», «Por rubro»… */
  etiqueta: string;
  icono?: LucideIcon;
  /** Grupo(s) del registro. Un registro puede ir en varios (un visitante inscrito en dos ferias). */
  de: (t: T) => string | string[];
  /** Nombre del grupo para los que no tienen ninguno. */
  sinGrupo?: string;
  /** Orden de los grupos (por defecto, alfabético con «sin grupo» al final). */
  orden?: string[];
}

const CLAVE = 'feriabot.vista.';

/** Vista elegida en cada módulo (se recuerda en este navegador). Por defecto, «Lista + detalle». */
export function useVista(modulo: string, conGrupos: boolean): [Vista, (v: Vista) => void] {
  const [vista, setVista] = useState<Vista>(() => {
    try {
      const v = localStorage.getItem(CLAVE + modulo) as Vista | null;
      return v === 'tarjetas' || (v === 'grupos' && conGrupos) ? v : 'lista';
    } catch {
      return 'lista';
    }
  });
  const cambiar = (v: Vista) => {
    setVista(v);
    try {
      localStorage.setItem(CLAVE + modulo, v);
    } catch {
      /* sin almacenamiento */
    }
  };
  return [vista === 'grupos' && !conGrupos ? 'lista' : vista, cambiar];
}

export function SelectorVista({ vista, onCambiar, grupo }: { vista: Vista; onCambiar: (v: Vista) => void; grupo?: { etiqueta: string; icono?: LucideIcon } }) {
  const opciones: [Vista, string, LucideIcon][] = [
    ['lista', 'Lista + detalle', PanelRight],
    ['tarjetas', 'Tarjetas', LayoutGrid],
  ];
  if (grupo) opciones.push(['grupos', grupo.etiqueta, grupo.icono ?? Layers]);
  return (
    <div className="lv-selector" role="radiogroup" aria-label="Forma de ver la lista">
      {opciones.map(([v, etiqueta, Icono]) => (
        <button key={v} type="button" role="radio" aria-checked={vista === v} className={vista === v ? 'active' : ''} onClick={() => onCambiar(v)} title={etiqueta}>
          <Icono size={15} /> <span>{etiqueta}</span>
        </button>
      ))}
    </div>
  );
}

interface Props<T> {
  vista: Vista;
  items: T[];
  id: (t: T) => string;
  columnas: Columna<T>[];
  tarjeta: (t: T) => Tarjeta;
  grupo?: Agrupacion<T>;
  onAbrir: (t: T) => void;
  /** Registro con el panel abierto (se resalta). */
  abiertoId?: string | null;
  /** Texto del «⋯» para lectores de pantalla: «Ver detalle de …». */
  etiqueta: (t: T) => string;
}

/** Abre con Enter o espacio, como un botón (las filas y tarjetas son clicables). */
function teclado(abrir: () => void) {
  return (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      abrir();
    }
  };
}

export default function ListaVistas<T>({ vista, items, id, columnas, tarjeta, grupo, onAbrir, abiertoId, etiqueta }: Props<T>) {
  const mas = (t: T) => (
    <button
      type="button"
      className="icon-btn lv-mas"
      onClick={(e) => {
        e.stopPropagation();
        onAbrir(t);
      }}
      aria-label={etiqueta(t)}
      title="Ver detalle y acciones"
    >
      <MoreHorizontal size={18} />
    </button>
  );

  const unaTarjeta = (t: T) => {
    const c = tarjeta(t);
    return (
      <div
        key={id(t)}
        className={`lv-tarjeta ${abiertoId === id(t) ? 'is-abierta' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => onAbrir(t)}
        onKeyDown={teclado(() => onAbrir(t))}
        aria-label={etiqueta(t)}
      >
        <div className="lv-tarjeta-cabeza">
          {c.avatar}
          {c.estado && <span className="lv-tarjeta-estado">{c.estado}</span>}
        </div>
        <strong className="lv-tarjeta-titulo">{c.titulo}</strong>
        {c.subtitulo && <span className="lv-tarjeta-sub">{c.subtitulo}</span>}
        {c.etiquetas && <div className="lv-etiquetas">{c.etiquetas}</div>}
        <div className="lv-tarjeta-pie">
          <span className="lv-tarjeta-pie-texto">{c.pie}</span>
          {mas(t)}
        </div>
      </div>
    );
  };

  if (vista === 'tarjetas') return <div className="lv-tarjetas">{items.map(unaTarjeta)}</div>;

  if (vista === 'grupos' && grupo) {
    const sin = grupo.sinGrupo ?? 'Sin grupo';
    const mapa = new Map<string, T[]>();
    for (const t of items) {
      const g = grupo.de(t);
      const lista = (Array.isArray(g) ? g : [g]).filter(Boolean);
      for (const nombre of lista.length ? lista : [sin]) mapa.set(nombre, [...(mapa.get(nombre) ?? []), t]);
    }
    const nombres = [...mapa.keys()].sort((a, b) => {
      if (grupo.orden) return (grupo.orden.indexOf(a) + 1 || 999) - (grupo.orden.indexOf(b) + 1 || 999);
      if (a === sin) return 1;
      if (b === sin) return -1;
      return a.localeCompare(b, 'es');
    });
    return (
      <div className="lv-grupos">
        {nombres.map((n) => (
          <section key={n} className="lv-grupo" aria-label={n}>
            <h3 className="lv-grupo-titulo">
              {n} <span className="lv-grupo-cuenta">{mapa.get(n)!.length}</span>
            </h3>
            <div className="lv-tarjetas">{mapa.get(n)!.map(unaTarjeta)}</div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="table table-compacta lv-tabla">
        <thead>
          <tr>
            {columnas.map((c, i) => (
              <th key={i} className={`${c.clase ?? ''} ${c.secundaria ? 'lv-secundaria' : ''}`}>
                {c.titulo}
              </th>
            ))}
            <th aria-label="Acciones" />
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr
              key={id(t)}
              className={`clickable ${abiertoId === id(t) ? 'is-abierta' : ''}`}
              onClick={() => onAbrir(t)}
              onKeyDown={teclado(() => onAbrir(t))}
              tabIndex={0}
            >
              {columnas.map((c, i) => (
                <td key={i} className={`${i === 0 ? 'celda-principal' : ''} ${c.clase ?? ''} ${c.secundaria ? 'lv-secundaria' : ''}`}>
                  {c.celda(t)}
                </td>
              ))}
              <td className="lv-celda-mas">{mas(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Persona o empresa en la primera columna: avatar, nombre y una línea debajo. */
export function CeldaPrincipal({ avatar, titulo, detalle, extra }: { avatar?: ReactNode; titulo: ReactNode; detalle?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="cell-person cell-person-1linea">
      {avatar}
      <div>
        <strong>
          {titulo} {extra}
        </strong>
        {detalle && <span>{detalle}</span>}
      </div>
    </div>
  );
}

/** Hasta `max` etiquetas y «+n» con el resto. */
export function Etiquetas({ items, max = 2, vacio }: { items: string[]; max?: number; vacio?: string }) {
  if (!items.length) return vacio ? <span className="muted small">{vacio}</span> : null;
  return (
    <span className="lv-etiquetas">
      {items.slice(0, max).map((x) => (
        <span key={x} className="lv-etiqueta">
          {x}
        </span>
      ))}
      {items.length > max && (
        <span className="lv-etiqueta" title={items.slice(max).join(', ')}>
          +{items.length - max}
        </span>
      )}
    </span>
  );
}
