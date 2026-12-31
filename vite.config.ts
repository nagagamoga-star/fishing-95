import { defineConfig } from 'vite';
/** Source lives in src/. The built page is folded into the single index.html at the repo root. */
export default defineConfig({ root: 'src', base: './', build: { outDir: '../dist', emptyOutDir: true, minify: false, modulePreload: { polyfill: false } } });
