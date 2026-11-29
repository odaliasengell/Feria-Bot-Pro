import { useState, type FormEvent } from 'react';
import { Eye, Plus, Send, ShieldCheck, Trash2 } from 'lucide-react';
import type { RolEquipo, SuperAdminUsuario } from '../../types';
import { adminApi } from '../../services/api';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../context/AuthContext';
import { mensajeError, useToast } from '../../context/ToastContext';
import { useConfirmar } from '../../context/ConfirmarContext';
import { errorEmail, errorNombre } from '../../lib/validacion';
import { useValidacion } from '../../lib/useValidacion';
import { haceCuanto } from '../../lib/utils';
import { Alert, Avatar, EmptyState, Field, Loader, Modal, PageHeader } from '../../components/ui';

const ROLES: Record<RolEquipo, { label: string; detalle: string }> = {
  total: { label: 'Administración', detalle: 'Puede hacer todo: organizadores, planes, precios, solicitudes y el equipo.' },
  lectura: { label: 'Soporte (solo lectura)', detalle: 'Ve todo para ayudar a los clientes, pero no puede cambiar nada.' },
};

/** Equipo de FeriaBot Pro: personas con acceso al panel, con su rol. Cada una crea su contraseña con un enlace. */
export default function AdminUsuarios() {
  const { session } = useAuth();
  const { data, cargando, error, recargar } = useAsync(() => adminApi.usuarios(), []);
  const [nuevo, setNuevo] = useState(false);
  const toast = useToast();
  const confirmar = useConfirmar();

  async function quitar(u: SuperAdminUsuario) {
    const ok = await confirmar({
      titulo: 'Quitar acceso',
      mensaje: (
        <>
          <p>
            ¿Quitar el acceso de <b>{u.nombre}</b> ({u.email})?
          </p>
          <p className="muted small">Ya no podrá entrar al panel de administración.</p>
        </>
      ),
      confirmar: 'Quitar acceso',
      peligro: true,
    });
    if (!ok) return;
    try {
      await adminApi.eliminarUsuario(u.id);
      toast.exito(`${u.nombre} ya no tiene acceso.`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo quitar el acceso.'));
    }
  }

  async function cambiarRol(u: SuperAdminUsuario, rol: RolEquipo) {
    try {
      await adminApi.cambiarRolUsuario(u.id, rol);
      toast.exito(`${u.nombre} ahora tiene el rol «${ROLES[rol].label}».`);
      recargar();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo cambiar el rol.'));
    }
  }

  async function reenviar(u: SuperAdminUsuario) {
    try {
      await adminApi.invitarUsuario(u.id);
      toast.exito(`Le enviamos a ${u.email} un enlace para crear su contraseña (vence en 7 días).`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo enviar el enlace.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Equipo de FeriaBot Pro"
        subtitle="Personas de tu empresa que pueden entrar a este panel y qué pueden hacer."
        actions={
          <button className="btn btn-primary" onClick={() => setNuevo(true)}>
            <Plus size={17} /> Agregar persona
          </button>
        }
      />
      {cargando && !data ? (
        <Loader />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : (data ?? []).length === 0 ? (
        <EmptyState icon={<ShieldCheck />} title="Sin usuarios" />
      ) : (
        <div className="table-card">
          <ul className="admin-equipo">
            {(data ?? []).map((u) => {
              const yo = u.id === session?.refId;
              return (
                <li key={u.id}>
                  <Avatar nombre={u.nombre} size={40} />
                  <div className="grow">
                    <strong>
                      {u.nombre} {yo && <span className="badge tone-teal">Tú</span>}{' '}
                      {!u.accesoActivo && (
                        <span className="badge tone-gray" title="Todavía no creó su contraseña con el enlace">
                          Sin activar
                        </span>
                      )}
                    </strong>
                    <span className="muted small">
                      {u.email} · desde {haceCuanto(u.creadoEn)}
                    </span>
                  </div>
                  {yo ? (
                    <span className={`badge tone-${u.rol === 'lectura' ? 'blue' : 'gray'}`}>{ROLES[u.rol].label}</span>
                  ) : (
                    <>
                      <select
                        className="input input-sm equipo-rol"
                        value={u.rol}
                        onChange={(e) => cambiarRol(u, e.target.value as RolEquipo)}
                        aria-label={`Rol de ${u.nombre}`}
                      >
                        {(Object.keys(ROLES) as RolEquipo[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLES[r].label}
                          </option>
                        ))}
                      </select>
                      <button className="icon-btn" onClick={() => reenviar(u)} aria-label={`Enviar a ${u.nombre} un enlace para crear su contraseña`} title="Enviar enlace de acceso">
                        <Send size={16} />
                      </button>
                      <button className="icon-btn danger" onClick={() => quitar(u)} aria-label={`Quitar a ${u.nombre}`} title="Quitar acceso">
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="muted small admin-nota">
        Cada persona recibe un enlace para crear su propia contraseña y entra en <code>/ingresar?rol=superadmin</code>.
      </p>

      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Agregar persona al equipo">
        {nuevo && (
          <NuevoUsuario
            onCreado={(u) => {
              setNuevo(false);
              toast.exito(`Le enviamos a ${u.email} un enlace para crear su contraseña.`);
              recargar();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function NuevoUsuario({ onCreado }: { onCreado: (u: SuperAdminUsuario) => void }) {
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [rol, setRol] = useState<RolEquipo>('lectura');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const v = useValidacion({ nombre: errorNombre(nombre), email: errorEmail(email) });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!v.validar()) return;
    setEnviando(true);
    setError(null);
    try {
      onCreado(await adminApi.crearUsuario({ nombre: nombre.trim(), email: email.trim(), rol }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar');
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="stack" noValidate>
      <Field label="Nombre" error={v.error('nombre')}>
        <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} onBlur={v.tocar('nombre')} aria-invalid={!!v.error('nombre')} maxLength={150} autoFocus />
      </Field>
      <Field label="Correo" hint="Le llega un enlace para crear su propia contraseña." error={v.error('email')}>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={v.tocar('email')} aria-invalid={!!v.error('email')} maxLength={150} />
      </Field>
      <fieldset className="equipo-roles">
        <legend className="field-label">Qué puede hacer</legend>
        {(Object.keys(ROLES) as RolEquipo[]).map((r) => (
          <label key={r} className={`equipo-rol-opcion ${rol === r ? 'is-elegido' : ''}`}>
            <input type="radio" name="rol" value={r} checked={rol === r} onChange={() => setRol(r)} />
            <span>
              <b>
                {r === 'lectura' ? <Eye size={15} /> : <ShieldCheck size={15} />} {ROLES[r].label}
              </b>
              <span className="muted small">{ROLES[r].detalle}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <Alert>{error}</Alert>}
      <button className="btn btn-primary" disabled={enviando}>
        {enviando ? 'Agregando…' : 'Agregar y enviar enlace'}
      </button>
    </form>
  );
}
