import { Link } from 'react-router-dom';
import { ArrowRight, Check, Circle, DoorOpen, Download, Flag, Radio, Trophy } from 'lucide-react';
import type { EstadisticasFeria, Feria } from '../types';
import { cifra } from '../lib/planes';
import { descargarExcel } from '../lib/excel';
import { CALIFICACIONES, CALIFICACION_ORDEN, fecha, rangoFechas } from '../lib/utils';

/**
 * Lo que el organizador necesita según el momento de su feria: antes, qué falta para estar listo; durante, lo que
 * pasa ahora («modo feria»); después, el reporte final. Un panel genérico mostraría siempre lo mismo.
 */
export default function MomentoFeria({ feria, stats }: { feria: Feria; stats: EstadisticasFeria }) {
  if (feria.estado === 'proxima') return <ListaParaLaFeria feria={feria} stats={stats} />;
  if (feria.estado === 'en_curso') return <ModoFeria stats={stats} />;
  return <ReporteFinal feria={feria} stats={stats} />;
}

function diasPara(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const hoy = new Date();
  return Math.round((Date.UTC(y!, m! - 1, d!) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86_400_000);
}

function ListaParaLaFeria({ feria, stats }: { feria: Feria; stats: EstadisticasFeria }) {
  const n = stats.totalEmpresas;
  const pendientes = [
    { ok: n > 0, texto: n > 0 ? `${n} empresas cargadas` : 'Carga las empresas participantes', link: '/organizador/empresas', accion: 'Empresas' },
    {
      ok: n > 0 && stats.empresasConAcceso === n,
      texto: n ? `${stats.empresasConAcceso} de ${n} empresas tienen acceso a su portal` : 'Las empresas reciben su acceso al cargarlas',
      link: '/organizador/empresas',
      accion: 'Revisar',
    },
    {
      ok: n > 0 && stats.fichasCompletas === n,
      texto: n ? `${stats.fichasCompletas} de ${n} fichas completas (logo, descripción y servicios)` : 'Fichas de las empresas',
      link: '/organizador/empresas',
      accion: 'Ver fichas',
    },
    {
      ok: stats.totalInscritos > 0 || stats.canales > 0,
      texto: stats.totalInscritos > 0 ? `Registro difundido: ${cifra(stats.totalInscritos)} inscritos` : 'Difunde el enlace o imprime el cartel de registro',
      link: '/organizador/ferias',
      accion: 'Enlace y carteles',
    },
    { ok: feria.abierta, texto: feria.abierta ? 'Inscripciones abiertas' : 'Abre las inscripciones', link: '/organizador/ferias', accion: 'Mis ferias' },
    {
      ok: feria.aforo !== null,
      texto: feria.aforo !== null ? `Aforo configurado: ${cifra(feria.aforo)} personas` : 'Configura el aforo del lugar (opcional)',
      link: '/organizador/ferias',
      accion: 'Editar feria',
    },
  ];
  const listos = pendientes.filter((p) => p.ok).length;
  const dias = diasPara(feria.fechaInicio);

  return (
    <section className="momento momento-antes" aria-label="Lista para la feria">
      <div className="momento-cabecera">
        <span className="momento-etiqueta">
          <Flag size={15} /> Antes de la feria · {dias <= 1 ? 'empieza mañana' : `faltan ${dias} días`}
        </span>
        <h2>
          {listos === pendientes.length ? '¡Todo listo para la feria!' : `Tu feria está ${Math.round((listos / pendientes.length) * 100)} % lista`}
        </h2>
        <div className="momento-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={pendientes.length} aria-valuenow={listos}>
          <span style={{ width: `${(listos / pendientes.length) * 100}%` }} />
        </div>
      </div>
      <ul className="momento-lista">
        {pendientes.map((p) => (
          <li key={p.texto} className={p.ok ? 'is-ok' : ''}>
            {p.ok ? <Check size={18} /> : <Circle size={18} />}
            <span>{p.texto}</span>
            {!p.ok && (
              <Link to={p.link} className="link-sm">
                {p.accion} <ArrowRight size={14} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ModoFeria({ stats }: { stats: EstadisticasFeria }) {
  const top = stats.rankingEmpresas[0];
  return (
    <section className="momento momento-durante" aria-label="Modo feria">
      <div className="momento-cabecera momento-cabecera-fila">
        <div>
          <span className="momento-etiqueta momento-en-vivo">
            <Radio size={15} /> Feria en curso · en vivo
          </span>
          <h2>Modo feria</h2>
        </div>
        <Link to="/organizador/acceso" className="btn btn-accent btn-lg">
          <DoorOpen size={19} /> Registrar entradas
        </Link>
      </div>
      <div className="momento-vivo">
        <div>
          <strong>{cifra(stats.asistentesHoy)}</strong>
          <span>entraron hoy</span>
        </div>
        <div>
          <strong>{cifra(stats.leadsUltimaHora)}</strong>
          <span>escaneos en la última hora</span>
        </div>
        <div>
          <strong className="momento-vivo-texto">{top && top.leads > 0 ? top.nombre : '—'}</strong>
          <span>{top && top.leads > 0 ? `stand más visitado · ${top.leads} contactos` : 'stand más visitado'}</span>
        </div>
      </div>
      <p className="muted small">Se actualiza solo cada 30 segundos.</p>
    </section>
  );
}

function ReporteFinal({ feria, stats }: { feria: Feria; stats: EstadisticasFeria }) {
  const pct = stats.totalInscritos ? Math.round((stats.asistentes / stats.totalInscritos) * 100) : 0;
  const top = stats.rankingEmpresas[0];
  const canal = (stats.registrosPorCanal ?? []).filter((c) => c.total > 0)[0];

  function descargar() {
    const filas: (string | number)[][] = [
      ['Reporte final', feria.nombre],
      ['Fechas', rangoFechas(feria.fechaInicio, feria.fechaFin)],
      ['Lugar', feria.lugar || '—'],
      [],
      ['Inscritos', stats.totalInscritos],
      ['Asistieron', stats.asistentes],
      ['Asistencia (%)', pct],
      ['Empresas', stats.totalEmpresas],
      ['Contactos (leads)', stats.totalLeads],
      ['Fichas consultadas', stats.totalVistas],
      [],
      ['Interés de los contactos', 'Cantidad'],
      ...CALIFICACION_ORDEN.map((c) => [CALIFICACIONES[c].label, stats.leadsPorCalificacion[c] ?? 0]),
      [],
      ['Empresa', 'Contactos', 'Fichas vistas'],
      ...stats.rankingEmpresas.map((r) => [r.nombre, r.leads, r.vistas]),
      ...((stats.registrosPorCanal ?? []).length ? [[], ['Cartel / canal', 'Inscritos'], ...stats.registrosPorCanal!.map((c) => [c.nombre, c.total])] : []),
      [],
      ['Ciudad', 'Visitantes'],
      ...stats.ciudades.map((c) => [c.ciudad, c.total]),
    ];
    descargarExcel(`reporte-${feria.nombre}`, filas, { hoja: 'Reporte final' });
  }

  return (
    <section className="momento momento-despues" aria-label="Reporte final">
      <div className="momento-cabecera momento-cabecera-fila">
        <div>
          <span className="momento-etiqueta">
            <Trophy size={15} /> Feria finalizada · {fecha(feria.fechaFin)}
          </span>
          <h2>Reporte final</h2>
        </div>
        <button type="button" className="btn btn-primary" onClick={descargar}>
          <Download size={17} /> Descargar reporte (Excel)
        </button>
      </div>
      <div className="momento-vivo">
        <div>
          <strong>{pct} %</strong>
          <span>
            asistencia ({cifra(stats.asistentes)} de {cifra(stats.totalInscritos)})
          </span>
        </div>
        <div>
          <strong>{cifra(stats.totalLeads)}</strong>
          <span>contactos generados en los stands</span>
        </div>
        <div>
          <strong className="momento-vivo-texto">{top && top.leads > 0 ? top.nombre : '—'}</strong>
          <span>{top && top.leads > 0 ? `stand con más contactos (${top.leads})` : 'stand con más contactos'}</span>
        </div>
        {canal && (
          <div>
            <strong className="momento-vivo-texto">{canal.nombre}</strong>
            <span>canal que trajo más gente ({canal.total})</span>
          </div>
        )}
      </div>
    </section>
  );
}
