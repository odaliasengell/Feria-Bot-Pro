import { describe, expect, it } from 'vitest';
import {
  errorCodigoTarjeta,
  errorConfirmacion,
  errorEmail,
  errorNombre,
  errorPassword,
  errorRuc,
  errorTelefono,
  errorUrl,
  fuerzaPassword,
  limpiarRuc,
} from './validacion';

describe('errorNombre', () => {
  it('acepta un nombre normal', () => expect(errorNombre('Ana Pérez')).toBeNull());
  it('obligatorio por defecto', () => expect(errorNombre('   ')).toBe('El nombre es obligatorio.'));
  it('opcional vacío es válido', () => expect(errorNombre('', { requerido: false })).toBeNull());
  it('muy corto', () => expect(errorNombre('A')).toMatch('muy corto'));
  it('respeta el máximo', () => expect(errorNombre('x'.repeat(151))).toMatch('150'));
});

describe('errorEmail', () => {
  it.each(['ana@example.com', '  ana.perez@empresa.com.ec '])('acepta %s', (v) => expect(errorEmail(v)).toBeNull());
  it.each(['ana', 'ana@', 'ana@empresa', 'ana @empresa.com'])('rechaza %s', (v) => expect(errorEmail(v)).not.toBeNull());
  it('opcional', () => expect(errorEmail('', false)).toBeNull());
});

describe('errorTelefono', () => {
  it.each(['0991234567', '+593 99 123 4567', '(02) 245-1234'])('acepta %s', (v) => expect(errorTelefono(v)).toBeNull());
  it('rechaza letras', () => expect(errorTelefono('099abc4567')).toMatch('solo números'));
  it('pocos dígitos', () => expect(errorTelefono('12345')).toMatch('incompleto'));
  it('demasiados dígitos', () => expect(errorTelefono('1'.repeat(16))).toMatch('demasiados'));
});

describe('errorUrl (evita enlaces javascript: en la ficha pública)', () => {
  it('acepta https', () => expect(errorUrl('https://empresa.com')).toBeNull());
  it.each(['javascript:alert(1)', 'data:text/html,hola', 'ftp://empresa.com', 'https://localhost', 'empresa.com'])(
    'rechaza %s',
    (v) => expect(errorUrl(v)).not.toBeNull(),
  );
});

describe('errorPassword (misma regla que el backend)', () => {
  it('acepta letras y números', () => expect(errorPassword('Feria2026')).toBeNull());
  it('mínimo 8', () => expect(errorPassword('abc123')).toMatch('Mínimo 8'));
  it('solo letras', () => expect(errorPassword('solamenteletras')).toMatch('letras y números'));
  it('solo números', () => expect(errorPassword('1234567890')).toMatch('letras y números'));
  it('espacios al borde', () => expect(errorPassword(' Feria2026')).toMatch('espacios'));
  it('máximo 72 bytes', () => expect(errorPassword('a1'.repeat(40))).toMatch('72'));
});

describe('errorConfirmacion', () => {
  it('coinciden', () => expect(errorConfirmacion('Feria2026', 'Feria2026')).toBeNull());
  it('no coinciden', () => expect(errorConfirmacion('Feria2026', 'Feria2027')).toMatch('no coinciden'));
});

describe('errorCodigoTarjeta', () => {
  it.each(['FB-7K3PQX', '7K3PQX', 'FERIABOT:V:FB-7K3PQX', 'ana@example.com'])('acepta %s', (v) => expect(errorCodigoTarjeta(v)).toBeNull());
  it('rechaza un código corto', () => expect(errorCodigoTarjeta('FB-12')).toMatch('FB-XXXXXX'));
});

describe('RUC de Ecuador (igual que el backend)', () => {
  // 171234567 + dígito verificador 5 + establecimiento 001
  const valido = '1712345675001';
  it('persona natural válida', () => expect(errorRuc(valido)).toBeNull());
  it('sociedad sin revisar dígito verificador', () => expect(errorRuc('1790012345001')).toBeNull());
  it('quita guiones y espacios', () => expect(limpiarRuc('1712-345 675-001')).toBe(valido));
  it('largo incorrecto', () => expect(errorRuc('123')).toMatch('13 dígitos'));
  it('provincia', () => expect(errorRuc('2512345678001')).toMatch('provincia'));
  it('tercer dígito', () => expect(errorRuc('1772345678001')).toMatch('tercer dígito'));
  it('establecimiento 000', () => expect(errorRuc('1790012345000')).toMatch('establecimiento'));
  it('cédula que no cuadra', () => expect(errorRuc('1712345674001')).toMatch('cédula'));
});

describe('fuerzaPassword', () => {
  it('corta = muy débil', () => expect(fuerzaPassword('Ab1!').nivel).toBe(0));
  it('común = débil aunque cumpla largo', () => {
    const f = fuerzaPassword('admin123');
    expect(f.nivel).toBeLessThanOrEqual(1);
    expect(f.consejo).toMatch('común');
  });
  it('larga y variada = fuerte', () => expect(fuerzaPassword('Feria#Quito2026').etiqueta).toBe('Fuerte'));
});
