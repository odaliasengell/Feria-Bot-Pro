import { describe, expect, it } from 'vitest';
import { SIN_CONEXION, mensajeDeError } from './mensajesError';

describe('mensajeDeError', () => {
  it('usa el texto del backend cuando lo hay', () => {
    expect(mensajeDeError(400, 'Ese RUC ya está registrado.')).toBe('Ese RUC ya está registrado.');
  });

  it('explica los errores de validación campo por campo', () => {
    const detalle = [
      { loc: ['body', 'email'], type: 'value_error', msg: 'value is not a valid email address' },
      { loc: ['body', 'telefono'], type: 'missing', msg: 'Field required' },
    ];
    const m = mensajeDeError(422, detalle);
    expect(m).toContain('«correo»');
    expect(m).toContain('nombre@empresa.com');
    expect(m).toContain('Falta completar «teléfono»');
  });

  it('usa los límites de longitud del backend', () => {
    expect(mensajeDeError(422, [{ loc: ['body', 'password'], type: 'string_too_short', ctx: { min_length: 8 } }])).toBe(
      '«contraseña» debe tener al menos 8 caracteres.',
    );
    expect(mensajeDeError(422, [{ loc: ['body', 'nombre'], type: 'string_too_short', ctx: { min_length: 1 } }])).toBe('Completa «nombre».');
  });

  it('no repite la misma frase ni muestra más de tres', () => {
    const det = Array.from({ length: 5 }, (_, i) => ({ loc: ['body', `campo${i}`], type: 'missing' }));
    const repetidos = [
      { loc: ['body', 'email'], type: 'missing' },
      { loc: ['body', 'email'], type: 'missing' },
    ];
    expect(mensajeDeError(422, det).match(/Falta/g)).toHaveLength(3);
    expect(mensajeDeError(422, repetidos)).toBe('Falta completar «correo».');
  });

  it('nunca muestra códigos técnicos', () => {
    for (const s of [0, 400, 401, 403, 404, 409, 413, 429, 500, 502, 503, 418]) {
      const m = mensajeDeError(s, undefined);
      expect(m).not.toMatch(/Error \d|backend|servidor/i);
      expect(m.length).toBeGreaterThan(10);
    }
    expect(mensajeDeError(0, undefined)).toBe(SIN_CONEXION);
    expect(mensajeDeError(502, null)).toMatch(/de nuestro lado/);
  });
});
