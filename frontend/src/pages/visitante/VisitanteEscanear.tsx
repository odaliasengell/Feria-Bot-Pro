import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Search } from 'lucide-react';
import { empresasApi, inscripcionesApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { leerQrStand, normalizar } from '../../lib/utils';
import { Alert, Avatar, Card, PageHeader, ErrorCarga } from '../../components/ui';
import QRScanner from '../../components/QRScanner';

export default function VisitanteEscanear() {
  const navigate = useNavigate();
  const [activo, setActivo] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  // Solo las empresas de las ferias en las que está inscrito.
  const { data, error: errorCarga, recargar } = useAsync(() => Promise.all([empresasApi.listar(), inscripcionesApi.listar()]), []);
  const [empresas, inscripciones] = data ?? [[], []];
  // Los stands se escanean en la feria: solo las ferias en curso o próximas (no las que ya terminaron).
  // La que está en curso primero: es donde está escaneando.
  const activas = useMemo(
    () =>
      inscripciones
        .filter((i) => i.feria && i.feria.estado !== 'finalizada')
        .sort((a, b) => Number(b.feria?.estado === 'en_curso') - Number(a.feria?.estado === 'en_curso')),
    [inscripciones],
  );
  // Con varias ferias, el directorio muestra una a la vez (si no, se mezclan stands: dos «A-01» de ferias distintas).
  const [elegida, setElegida] = useState<string | null>(null);
  const feriaId = elegida && activas.some((i) => i.feriaId === elegida) ? elegida : activas[0]?.feriaId ?? null;

  const filtradas = useMemo(() => {
    const nq = normalizar(q);
    return empresas
      .filter((e) => e.feriaId === feriaId)
      .filter((e) => !nq || normalizar([e.nombre, e.rubro, e.stand, ...e.servicios].join(' ')).includes(nq))
      .sort((a, b) => a.stand.localeCompare(b.stand, 'es', { numeric: true }));
  }, [empresas, feriaId, q]);

  function onResult(texto: string) {
    const id = leerQrStand(texto);
    if (id) {
      navigate(`/visitante/empresa/${id}?qr=1`);
    } else {
      setActivo(false);
      setError('Este QR no es de un stand de la feria.');
    }
  }

  return (
    <>
      <PageHeader title="Escanear stand" subtitle="Escanea el QR del stand para abrir la ficha digital de la empresa." />
      {errorCarga && !data && <ErrorCarga error={errorCarga} onReintentar={recargar} titulo="No pudimos cargar las empresas de tus ferias" />}
      <div className="scan-layout">
        <div className="scan-col scan-estacion">
          <QRScanner activo={activo} onResult={onResult} sinCamara="Busca la empresa en el directorio para ver su ficha." />
          {error && (
            <Alert>
              {error}{' '}
              <button
                className="link-btn"
                onClick={() => {
                  setError(null);
                  setActivo(true);
                }}
              >
                Volver a escanear
              </button>
            </Alert>
          )}
        </div>
        <Card title="Directorio de empresas" className="scan-col">
          {activas.length > 1 && (
            <div className="seg directorio-ferias" role="tablist" aria-label="Feria del directorio">
              {activas.map((i) => (
                <button key={i.feriaId} role="tab" aria-selected={i.feriaId === feriaId} className={i.feriaId === feriaId ? 'active' : ''} onClick={() => setElegida(i.feriaId)}>
                  {i.feria?.nombre}
                  {i.feria?.estado === 'en_curso' && <span className="directorio-ahora"> · ahora</span>}
                </button>
              ))}
            </div>
          )}
          <div className="search mb">
            <Search size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar empresa, rubro o servicio" />
          </div>
          <ul className="company-list">
            {filtradas.map((e) => (
              <li key={e.id} className="clickable" onClick={() => navigate(`/visitante/empresa/${e.id}`)}>
                <Avatar nombre={e.nombre} src={e.logo} size={42} square />
                <div className="grow">
                  <strong>{e.nombre}</strong>
                  <span className="muted small">
                    {e.rubro}
                  </span>
                </div>
                <span className="stand-tag">
                  <MapPin size={12} /> {e.stand}
                </span>
              </li>
            ))}
          </ul>
          {data && filtradas.length === 0 && <p className="muted small center">{q ? 'Sin resultados.' : activas.length === 0 ? 'No tienes ferias en curso ni próximas.' : 'Tus ferias aún no tienen empresas.'}</p>}
        </Card>
      </div>
    </>
  );
}
