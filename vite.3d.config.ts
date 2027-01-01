import { defineConfig } from 'vite';
/** The 3D page, opened from the main game's menu: separate files, so photos and libraries load on their own. The live single-file build is untouched. */
export default defineConfig({
  root: 'src', base: './',
  plugins: [{ name: 'photos-as-files', enforce: 'pre', transform: (code, id) => (id.endsWith('/data/photos.ts') ? code.replaceAll('.jpg?inline', '.jpg?url') : undefined) }],
  build: { outDir: '../dist/3d', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1200,
    rollupOptions: { input: 'src/bay.html', output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined) } } },
});
