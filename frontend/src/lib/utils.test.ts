import { describe, expect, it } from 'vitest';
import { codigoOculto, leerQrStand, leerQrVisitante, iniciales, normalizar, qrVisitante, rutaPanel } from './utils';
import { cifra, dinero, textoVencimiento, tonoUso } from './planes';

describe('QR del visitante (lo escanea la empresa)', () => {
  it('ida y vuelta', () => expect(leerQrVisitante(qrVisitante('FB-7K3PQX'))).toBe('FB-7K3PQX'));
  it('código tecleado en minúsculas', () => expect(leerQrVisitante(' fb-7k3pqx ')).toBe('FB-7K3PQX'));
  it('solo los 6 caracteres', () => expect(leerQrVisitante('7K3PQX')).toBe('FB-7K3PQX'));
  it('un QR que no es de FeriaBot', () => expect(leerQrVisitante('https://otro.com')).toBeNull());
});

describe('QR del stand (lo escanea el visitante)', () => {
  it('saca el id de la empresa de la URL', () => expect(leerQrStand('https://feriabot.ec/ficha/emp-abc123')).toBe('emp-abc123'));
  it('URL sin ficha', () => expect(leerQrStand('https://feriabot.ec/otra')).toBeNull());
});

describe('formato', () => {
  it('iniciales', () => expect(iniciales('maría  josé hidalgo')).toBe('MJ'));
  it('normalizar quita tildes', () => expect(normalizar('Peñaherrera ÁVILA')).toBe('penaherrera avila'));
  it('cifras con separador de miles', () => expect(cifra(10000)).toMatch(/^10[.\s ]000$/));
  it('dinero entero sin decimales', () => expect(dinero(49)).toMatch(/49/));
  it('dinero con decimales', () => expect(dinero(39.9)).toMatch(/39,90/));
});

describe('planes', () => {
  it.each([
    [0, 1000, 'teal'],
    [799, 1000, 'teal'],
    [800, 1000, 'orange'],
    [1000, 1000, 'red'],
    [5, 0, 'gray'],
  ])('uso %i de %i → %s', (usado, limite, tono) => expect(tonoUso(usado, limite)).toBe(tono));

  it.each([
    [null, 'Sin fecha de fin'],
    [0, 'Vence hoy'],
    [1, 'Vence en 1 día'],
    [12, 'Vence en 12 días'],
    [-3, 'Venció hace 3 días'],
  ])('vencimiento %s → %s', (dias, texto) => expect(textoVencimiento(dias)).toBe(texto));
});

describe('rutaPanel («Ir a mi panel»)', () => {
  it('el Super Administrador va a /admin', () => expect(rutaPanel('superadmin')).toBe('/admin'));
  it.each(['organizador', 'empresa', 'visitante'] as const)('%s va a /%s', (rol) => expect(rutaPanel(rol)).toBe(`/${rol}`));
});

describe('codigoOculto (código de la tarjeta en las tablas)', () => {
  it('oculta el centro', () => expect(codigoOculto('FB-KE7UQX')).toBe('FB-KE••QX'));
  it('no deja ver el código completo', () => expect(codigoOculto('FB-KE7UQX')).not.toContain('7U'));
  it('sin prefijo', () => expect(codigoOculto('ABCDEF')).toBe('AB••EF'));
});
