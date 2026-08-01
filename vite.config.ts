import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'HanbeyWayfinder', fileName: 'wayfinder' },
    rollupOptions: { external: ['three', /^three\//] },
    sourcemap: true
  },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] }
});
