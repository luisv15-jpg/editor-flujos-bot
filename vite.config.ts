import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/demos/editor-flujos-bot/',
  plugins: [react()],
  build: {
    target: 'es2022',
    rollupOptions: {
      onwarn(warning, warn) {
        // Zod trae comentarios /* @__PURE__ */ en posiciones que Rollup descarta; no afecta el bundle.
        if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('node_modules/zod')) return;
        warn(warning);
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts', 'src/core/**/*.ts'],
      reporter: ['text-summary', 'text'],
    },
  },
});
