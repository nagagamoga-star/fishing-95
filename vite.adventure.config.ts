import { defineConfig } from 'vite';
/** Saltwake prototype: its own static page, so the classic single-file game stays untouched. */
export default defineConfig({
  root: 'src/adventure',
  base: './',
  build: { outDir: '../../dist/adventure', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
