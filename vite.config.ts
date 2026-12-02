import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: { wayfinder: 'src/index.ts', editor: 'src/editor/index.ts' },
      name: 'HanbeyWayfinder',
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`
    },
    cssCodeSplit: true,
    rollupOptions: { external: ['three', /^three\//] },
    sourcemap: true
  },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] }
});
