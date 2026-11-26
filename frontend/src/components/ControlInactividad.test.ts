import { describe, expect, it } from 'vitest';
import { MINUTOS_INACTIVIDAD, formatoCuenta } from './ControlInactividad';

describe('cierre por inactividad', () => {
  it('tiempos por rol: el Super Administrador es el más estricto y el visitante no se cierra', () => {
    expect(MINUTOS_INACTIVIDAD.superadmin).toBe(15);
    expect(MINUTOS_INACTIVIDAD.organizador).toBe(30);
    expect(MINUTOS_INACTIVIDAD.empresa).toBe(30);
    expect(MINUTOS_INACTIVIDAD.visitante).toBeUndefined();
  });
  it.each([
    [120_000, '2:00'],
    [119_001, '2:00'],
    [61_000, '1:01'],
    [9_000, '0:09'],
    [0, '0:00'],
    [-500, '0:00'],
  ])('cuenta regresiva %i ms → %s', (ms, texto) => expect(formatoCuenta(ms)).toBe(texto));
});
