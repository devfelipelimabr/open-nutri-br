import react from '@vitejs/plugin-react';
import { transform } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Permite importar diretamente o domínio TypeScript de ../mobile/src sem
 * precisar instalar mobile/node_modules (expo/tsconfig.base) e converte
 * require('...json') das curvas da OMS e da TACO em imports ESM estáticos.
 */
function mobileDomainPlugin() {
  return {
    name: 'mobile-domain-bridge',
    enforce: 'pre' as const,
    async transform(code: string, id: string) {
      const cleanId = id.split('?')[0];
      if (!cleanId.includes('/mobile/src/') || !cleanId.endsWith('.ts')) return null;

      const imports: string[] = [];
      let source = code;
      if (source.includes('require(')) {
        source = source.replace(/require\((['"])([^'"]+\.json)\1\)/g, (_m, _q, rel) => {
          const name = `__json_${imports.length}`;
          imports.push(`import ${name} from '${rel}';`);
          return name;
        });
      }
      if (imports.length) source = `${imports.join('\n')}\n${source}`;

      const out = await transform(source, { loader: 'ts', target: 'es2022', format: 'esm' });
      return { code: out.code, map: null, moduleType: 'js' };
    },
  };
}

export default defineConfig({
  plugins: [
    mobileDomainPlugin(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
      ],
      manifest: {
        id: '/',
        name: 'NutriVínculo — Plataforma Clínica',
        short_name: 'NutriVínculo',
        description:
          'Plataforma clínica para nutricionistas com 55 calculadoras, prontuários, curvas da OMS e planos alimentares com a Tabela TACO.',
        lang: 'pt-BR',
        dir: 'ltr',
        theme_color: '#006E58',
        background_color: '#F7FAF9',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        categories: ['medical', 'health', 'productivity'],
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Calculadoras clínicas',
            short_name: 'Cálculos',
            description: 'Acessar as 55 calculadoras nutricionais auditadas',
            url: '/calculadoras',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Fichas de pacientes',
            short_name: 'Pacientes',
            description: 'Abrir prontuários e evolução antropométrica',
            url: '/pacientes',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Agenda de consultas',
            short_name: 'Agenda',
            description: 'Ver atendimentos e retornos agendados',
            url: '/agenda',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,jpg}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: 'index.html',
      },
    }),
  ],
  tsconfig: path.join(root, 'tsconfig.json'),
  root: path.join(root, 'client'),
  publicDir: path.join(root, 'client/public'),
  resolve: {
    alias: {
      '@mobile': path.resolve(root, '../mobile/src'),
      '@': path.join(root, 'client/src'),
      '@noble/ciphers': path.join(root, 'node_modules/@noble/ciphers'),
      '@noble/hashes': path.join(root, 'node_modules/@noble/hashes'),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(root, '..')],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: path.join(root, 'dist'),
    emptyOutDir: true,
  },
});
