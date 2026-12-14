import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    tsconfig: {
      compilerOptions: {
        target: 'ES2022',
        useDefineForClassFields: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['server/**/*.test.ts'],
  },
});
