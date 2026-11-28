import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageCircle, PlayCircle } from 'lucide-react';
import type { Role } from '../types';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui';
import PaginaSitio from '../components/SitioLayout';
import GuiaUso from '../components/GuiaUso';
import { verRecorrido } from '../components/Recorrido';
import { GUIAS } from '../lib/guias';
import { usePagina } from '../lib/seo';

const PUBLICOS: Role[] = ['organizador', 'empresa', 'visitante'];

function Pestanas({ roles, rol, onCambiar }: { roles: Role[]; rol: Role; onCambiar: (r: Role) => void }) {
  return (
    <div className="seg guia-roles" role="tablist" aria-label="Guía para">
      {roles.map((r) => (
        <button key={r} role="tab" aria-selected={r === rol} className={r === rol ? 'active' : ''} onClick={() => onCambiar(r)}>
          {GUIAS[r].titulo}
        </button>
      ))}
    </div>
  );
}

/** «Ayuda» dentro del panel: la guía del rol de la sesión y el botón para repetir el recorrido. */
export function AyudaPanel() {
  const { session } = useAuth();
  const propio = session?.role ?? 'visitante';
  // El Super Administrador ve también las guías de sus clientes, para darles soporte.
  const roles: Role[] = propio === 'superadmin' ? ['superadmin', ...PUBLICOS] : [propio];
  const [rol, setRol] = useState<Role>(propio);

  return (
    <>
      <PageHeader
        title="Ayuda"
        subtitle="Cómo usar FeriaBot Pro, paso a paso."
        actions={
          <button type="button" className="btn btn-outline" onClick={verRecorrido}>
            <PlayCircle size={17} /> Ver el recorrido otra vez
          </button>
        }
      />
      <div className="ayuda-pagina">
        {roles.length > 1 && <Pestanas roles={roles} rol={rol} onCambiar={setRol} />}
        <GuiaUso rol={rol} />
        <ContactoAyuda />
      </div>
    </>
  );
}

function ContactoAyuda() {
  return (
    <aside className="ayuda-contacto">
      <MessageCircle size={20} aria-hidden="true" />
      <div>
        <strong>¿No encontraste lo que buscabas?</strong>
        <span className="muted small">Escríbenos y te ayudamos.</span>
      </div>
      <Link to="/contacto" className="btn btn-outline btn-sm">
        Contactar
      </Link>
    </aside>
  );
}

/** /ayuda: la guía de cada rol, pública (para quien todavía no tiene cuenta o no ingresó). */
export default function AyudaPublica() {
  const [params, setParams] = useSearchParams();
  const pedido = params.get('rol') as Role | null;
  const rol: Role = pedido && PUBLICOS.includes(pedido) ? pedido : 'organizador';
  usePagina({
    titulo: 'Ayuda: cómo usar FeriaBot Pro',
    descripcion: 'Guía paso a paso para organizadores, empresas expositoras y visitantes: inscripción, tarjeta QR, escaneo en los stands y seguimiento de contactos.',
  });

  return (
    <PaginaSitio>
      <div className="ayuda-publica">
        <header className="ayuda-publica-cabecera">
          <span className="eyebrow">Ayuda</span>
          <h1>Cómo usar FeriaBot Pro</h1>
          <p className="muted">Elige cómo participas en la feria y sigue los pasos.</p>
        </header>
        <Pestanas roles={PUBLICOS} rol={rol} onCambiar={(r) => setParams({ rol: r }, { replace: true })} />
        <GuiaUso rol={rol} />
        <ContactoAyuda />
      </div>
    </PaginaSitio>
  );
}
