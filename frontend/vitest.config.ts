import { defineConfig } from 'vitest/config';

// Pruebas unitarias (`npm test`): funciones de src/lib, sin navegador ni backend.
// Config aparte de vite.config.ts para no cargar el plugin de la PWA en las pruebas.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    // Igual que en el CI: sin el .env local (si no, una prueba puede pasar aquí y fallar en GitHub).
    env: { VITE_API_URL: '' },
  },
});
