import { CalendarDays, MapPin, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { empresasApi, feriasApi } from '../services/api';
import { useAsync } from '../lib/useAsync';
import { rangoFechas } from '../lib/utils';
import { ESTADO_FERIA } from '../lib/ferias';

/** Panel de la empresa: en qué feria participa, su stand y las fechas (antes no se veía en ninguna parte). */
export default function EmpresaContexto() {
  const { session } = useAuth();
  const { data } = useAsync(async () => {
    const empresa = session?.refId ? await empresasApi.obtener(session.refId) : null;
    const feria = empresa ? await feriasApi.obtener(empresa.feriaId) : null;
    return empresa && feria ? { empresa, feria } : null;
  }, [session?.refId]);
  if (!data) return null;
  const { empresa, feria } = data;
  const estado = ESTADO_FERIA[feria.estado];
  return (
    <div className="empresa-contexto" aria-label="Tu feria">
      <span>
        <CalendarDays size={15} /> <strong>{feria.nombre}</strong>
      </span>
      <span className={`badge tone-${estado.tone}`}>{estado.label}</span>
      <span>{rangoFechas(feria.fechaInicio, feria.fechaFin)}</span>
      {feria.lugar && (
        <span>
          <MapPin size={15} /> {feria.lugar}
        </span>
      )}
      {empresa.stand && (
        <span>
          <Store size={15} /> Stand <strong>{empresa.stand}</strong>
        </span>
      )}
    </div>
  );
}
