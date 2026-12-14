import { defineConfig } from 'vitest/config';

// Tests de los módulos puros de src/lib (sin DOM ni red). Mismo runner que madmovil_server
// (vitest run). astro check también diagnostica estos ficheros, por el include de tsconfig
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
