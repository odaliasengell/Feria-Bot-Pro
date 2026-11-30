import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Content-Security-Policy de la app publicada. Si alguna vez se colara un XSS, el navegador no ejecuta scripts que
 * no vengan de este sitio (ni scripts escritos dentro de la página), así que no puede robar la sesión guardada.
 * Va como <meta> en el index.html compilado para que valga en cualquier hosting (Render, Docker/nginx…).
 * Solo en `npm run build`: en desarrollo Vite usa scripts en línea que esta política bloquearía.
 */
const CSP = [
  "default-src 'self'",
  // PayPhone (Cajita de Pagos) y analítica sin cookies (Umami o Plausible, si se configuran).
  "script-src 'self' https://*.payphonetodoesposible.com https://cloud.umami.is https://plausible.io",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.payphonetodoesposible.com",
  "font-src 'self' data: https://fonts.gstatic.com https://*.payphonetodoesposible.com",
  // Portadas y logos (data: o https), QR y exportaciones (blob:).
  "img-src 'self' data: blob: https:",
  // La API puede estar en otro dominio (Render: VITE_API_URL); solo por https.
  "connect-src 'self' https:",
  "frame-src https://*.payphonetodoesposible.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function cspEnProduccion(): Plugin {
  return {
    name: 'feriabot-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    ],
    // La misma política como cabecera para nginx (Docker): la cabecera también cubre frame-ancestors y la ven las
    // herramientas que revisan cabeceras. El Dockerfile la mueve a /etc/nginx y la quita de la carpeta pública.
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'nginx-csp.conf',
        source: `add_header Content-Security-Policy "${CSP}; frame-ancestors 'none'" always;
`,
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    cspEnProduccion(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'isotipo.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'FeriaBot Pro',
        short_name: 'FeriaBot',
        description: 'Credenciales con QR, fichas digitales de stands y leads de ferias.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0a0e1c',
        background_color: '#ffffff',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Mi tarjeta QR', short_name: 'Mi tarjeta', url: '/visitante', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] }],
      },
      workbox: {
        // Todas las rutas de la app (incluida /visitante) abren el index.html guardado cuando no hay red.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
        runtimeCaching: [
          {
            // Lecturas de la API que usa la tarjeta del visitante (API en el puerto 8000 o detrás de /api).
            // Primero la red; sin conexión, la última respuesta guardada. Workbox copia esta función tal cual
            // dentro del service worker: no puede usar constantes de este archivo.
            urlPattern: ({ url, request, sameOrigin }) =>
              request.method === 'GET' &&
              (!sameOrigin || url.pathname.startsWith('/api/')) &&
              /^\/(?:api\/)?(?:visitantes\/[^/]+|inscripciones|leads|vistas|ferias(?:\/[^/]+)?)\/?$/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              // Se borra al cerrar sesión (AuthContext), para no dejar datos de otra cuenta.
              cacheName: 'feriabot-api',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'feriabot-fuentes',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    // Con VITE_API_URL=/api el frontend y la API salen por el mismo puerto (útil para túneles).
    proxy: {
      // robots.txt y sitemap.xml los genera la API con las ferias publicadas.
      '/robots.txt': { target: 'http://localhost:8000', changeOrigin: true },
      '/sitemap.xml': { target: 'http://localhost:8000', changeOrigin: true },
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
