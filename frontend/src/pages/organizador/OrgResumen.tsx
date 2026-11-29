import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import MomentoFeria from '../../components/MomentoFeria';
import { ArrowRight, Building2, CalendarDays, ContactRound, Eye, Users } from 'lucide-react';
import type { Feria } from '../../types';
import { feriasApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { fecha, haceCuanto, rangoFechas } from '../../lib/utils';
import { useFeria } from '../../context/FeriaContext';
import { ConFeria } from '../../components/FeriaSelector';
import { Avatar, Card, EmptyState, ErrorCarga, Loader, PageHeader, StatCard } from '../../components/ui';
import DistribucionCalificaciones from '../../components/DistribucionCalificaciones';
import GraficosFeria from '../../components/GraficosFeria';

export default function OrgResumen() {
  const { ferias, cargando } = useFeria();

  if (!cargando && ferias.length === 0)
    return (
      <EmptyState icon={<CalendarDays />} title="Bienvenido a FeriaBot Pro">
        Crea tu primera feria para cargar empresas y abrir el registro de visitantes.
        <div className="row-gap center-row">
          <Link to="/organizador/ferias?nueva=1" className="btn btn-primary">Crear feria</Link>
        </div>
      </EmptyState>
    );
  return <ConFeria>{(feria) => <ResumenFeria feria={feria} />}</ConFeria>;
}

function ResumenFeria({ feria }: { feria: Feria }) {
  // Todo sale de las estadísticas (cifras calculadas en la base), sin descargar las listas completas.
  const { data: stats, cargando, error, recargar } = useAsync(() => feriasApi.estadisticas(feria.id), [feria.id]);
  // Durante la feria las cifras se refrescan solas (modo feria).
  useEffect(() => {
    if (feria.estado !== 'en_curso') return;
    const t = window.setInterval(recargar, 30_000);
    return () => window.clearInterval(t);
  }, [feria.estado, recargar]);

  if (cargando && !stats) return <Loader />;
  if (!stats) return <ErrorCarga error={error ?? 'Intenta de nuevo.'} onReintentar={recargar} titulo="No pudimos cargar el resumen" />;

  const ranking = stats.rankingEmpresas;
  const max = Math.max(1, ...ranking.map((r) => r.leads));

  return (
    <>
      <PageHeader
        title={feria.nombre}
        subtitle={[rangoFechas(feria.fechaInicio, feria.fechaFin), feria.lugar].filter(Boolean).join(' · ')}
      />

      <MomentoFeria feria={feria} stats={stats} />

      <div className="stats-grid">
        <StatCard label="Empresas" value={stats.totalEmpresas} icon={<Building2 />} hint={<Link to="/organizador/empresas">Ver empresas</Link>} />
        <StatCard
          label="Inscritos"
          value={stats.totalInscritos}
          icon={<Users />}
          hint={
            feria.aforo !== null && stats.totalInscritos > feria.aforo ? (
              <span className="texto-alerta">
                Aforo superado: {stats.totalInscritos} de {feria.aforo}
              </span>
            ) : feria.aforo !== null && stats.totalInscritos >= feria.aforo ? (
              <span className="texto-aviso">
                Feria llena: {stats.totalInscritos} de {feria.aforo}
              </span>
            ) : feria.abierta ? (
              feria.aforo !== null ? `Inscripciones abiertas · aforo ${feria.aforo}` : 'Inscripciones abiertas'
            ) : (
              'Inscripciones cerradas'
            )
          }
        />
        <StatCard
          label="Leads"
          value={stats.totalLeads || (feria.estado === 'proxima' ? null : 0)}
          icon={<ContactRound />}
          hint={stats.totalLeads ? 'Contactos escaneados en los stands' : `Aparecen cuando las empresas escanean en sus stands${feria.estado === 'proxima' ? `, desde el ${fecha(feria.fechaInicio)}` : ''}.`}
        />
        <StatCard
          label="Fichas consultadas"
          value={stats.totalVistas || (feria.estado === 'proxima' ? null : 0)}
          icon={<Eye />}
          hint={stats.totalVistas ? 'Visitantes que abrieron el QR de un stand' : 'Se cuentan cuando los visitantes abren el QR de un stand.'}
        />
      </div>

      <GraficosFeria stats={stats} />

      <div className="grid-2">
        <Card
          title="Leads por empresa"
          action={
            <Link to="/organizador/empresas" className="link-sm">
              Ver empresas <ArrowRight size={14} />
            </Link>
          }
        >
          <ul className="rank">
            {ranking.map(({ empresaId, nombre, logo, leads: n, vistas: v }) => (
              <li key={empresaId}>
                <Avatar nombre={nombre} src={logo ?? undefined} size={34} square />
                <div className="rank-body">
                  <div className="rank-top">
                    <strong>{nombre}</strong>
                    <span className="muted small">{v} {v === 1 ? 'ficha vista' : 'fichas vistas'}</span>
                    <b>{n}</b>
                  </div>
                  <div className="rank-bar">
                    <span style={{ width: `${(n / max) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <div className="stack">
          <Card title="Nivel de interés">
            <DistribucionCalificaciones conteo={stats.leadsPorCalificacion} />
          </Card>
          <Card
            title="Últimos visitantes"
            action={
              <Link to="/organizador/visitantes" className="link-sm">
                Ver todos <ArrowRight size={14} />
              </Link>
            }
          >
            <ul className="mini-list">
              {stats.ultimosVisitantes.map((v) => (
                <li key={v.id}>
                  <Avatar nombre={v.nombre} size={34} />
                  <div>
                    <strong>{v.nombre}</strong>
                    <span>{[v.empresa, v.ciudad].filter(Boolean).join(' · ')}</span>
                  </div>
                  <small className="muted">{haceCuanto(v.inscritoEn ?? v.creadoEn)}</small>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
