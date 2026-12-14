import react from '@vitejs/plugin-react';
import { transform } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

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
  plugins: [mobileDomainPlugin(), react()],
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
