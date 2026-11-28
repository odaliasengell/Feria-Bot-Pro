import { describe, expect, it } from 'vitest';
import { GUIAS } from './guias';

// Todo el código de las pantallas como texto (Vite lo resuelve sin depender de Node), para buscar cada ancla.
const archivos = import.meta.glob(['../**/*.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const codigo = Object.values(archivos).join(' ');
const layout = archivos['../components/AppLayout.tsx'] ?? '';

describe('recorrido guiado', () => {
  for (const [rol, guia] of Object.entries(GUIAS)) {
    it(`cada paso de «${rol}» tiene su elemento en la pantalla`, () => {
      for (const paso of guia.recorrido) {
        if (paso.ancla.startsWith('nav-')) {
          // Los pasos del menú apuntan a una sección que existe en el menú de ese rol.
          expect(layout, `${rol}: ${paso.ancla}`).toContain(`to: '${paso.ancla.slice(4)}'`);
        } else {
          expect(codigo, `${rol}: ${paso.ancla}`).toContain(`data-tour="${paso.ancla}"`);
        }
      }
    });
  }

  it('los recorridos son cortos y terminan en la ayuda', () => {
    for (const guia of Object.values(GUIAS)) {
      expect(guia.recorrido.length).toBeGreaterThanOrEqual(3);
      expect(guia.recorrido.length).toBeLessThanOrEqual(6);
      expect(guia.recorrido.at(-1)?.ancla).toMatch(/\/ayuda$/);
    }
  });

  it('cada guía tiene pasos y preguntas', () => {
    for (const guia of Object.values(GUIAS)) {
      expect(guia.secciones.flatMap((s) => s.pasos).length).toBeGreaterThan(3);
      expect(guia.preguntas.length).toBeGreaterThan(1);
    }
  });
});
