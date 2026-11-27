import { Link } from 'react-router-dom';
import { CalendarCheck, ContactRound, Eye, Mail, ScanLine, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { empresasApi, vistasApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { PageHeader, StatCard } from '../../components/ui';
import PrimerosPasos from '../../components/PrimerosPasos';
import LeadsTabla from '../../components/LeadsTabla';

export default function EmpresaLeads() {
  const { session } = useAuth();
  const empresaId = session?.refId ?? '';
  const { data: vistas } = useAsync(() => vistasApi.listar({ empresaId }), [empresaId]);
  const { data: empresa } = useAsync(() => empresasApi.obtener(empresaId), [empresaId]);
  const nVistas = vistas?.length ?? 0;

  return (
    <>
      <PageHeader
        title="Mis leads"
        subtitle="Contactos que registraste escaneando el QR de los visitantes en tu stand."
        actions={
          <Link to="/empresa/escanear" className="btn btn-accent">
            <ScanLine size={17} /> Escanear visitante
          </Link>
        }
      />
      <div data-tour="leads">
        <LeadsTabla
          alcance={{ empresaId }}
          archivo={`leads-${session?.nombre ?? 'empresa'}`}
          encabezado={(d) => (
            <>
              {empresa && (
                <PrimerosPasos
                  titulo="Primeros pasos en tu stand"
                  clave={`feriabot.guia.empresa.${empresaId}`}
                  pasos={[
                    {
                      ok: Boolean(empresa.logo && empresa.descripcion.trim() && empresa.servicios.length > 0),
                      titulo: 'Completa tu ficha',
                      detalle: 'Logo, descripción y servicios: es lo que ve el visitante al escanear el QR de tu stand.',
                      link: '/empresa/ficha',
                      accion: 'Completar ficha',
                    },
                    {
                      ok: nVistas > 0,
                      titulo: 'Pon el QR de tu stand a la vista',
                      detalle: 'Imprímelo desde «Mi ficha» y colócalo en el stand para que los visitantes abran tu ficha.',
                      link: '/empresa/ficha',
                      accion: 'Ver el QR',
                    },
                    {
                      ok: d.totalSinFiltros > 0,
                      titulo: 'Escanea a tu primer visitante',
                      detalle: 'Escanea el QR de su tarjeta y elige qué seguimiento necesita: así se guarda como lead.',
                      link: '/empresa/escanear',
                      accion: 'Escanear',
                    },
                  ]}
                />
              )}
              <div className="stats-grid">
                <StatCard label="Leads totales" value={d.totalSinFiltros} icon={<ContactRound />} tone="navy" />
                <StatCard label="Interesados" value={d.porCalificacion.interesado ?? 0} icon={<Sparkles />} tone="teal" />
                <StatCard label="Visitas por agendar" value={d.porCalificacion.visita ?? 0} icon={<CalendarCheck />} tone="blue" />
                <StatCard
                  label="Correos por enviar"
                  value={d.porCalificacion.correo ?? 0}
                  icon={<Mail />}
                  tone="orange"
                  hint={`${nVistas} ${nVistas === 1 ? 'visitante vio' : 'visitantes vieron'} tu ficha`}
                />
              </div>
            </>
          )}
        />
      </div>
      {nVistas > 0 && (
        <p className="muted small vistas-note">
          <Eye size={14} /> {nVistas} {nVistas === 1 ? 'visitante abrió' : 'visitantes abrieron'} tu ficha digital desde el QR del stand.
        </p>
      )}
    </>
  );
}
