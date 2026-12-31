/** Folds the built JS and CSS into one HTML file for hosts that want a single page. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
let html = readFileSync('dist/index.html', 'utf8');
const read = (p) => readFileSync('dist/' + p.replace(/^\.\//, ''), 'utf8');
let js = '';
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, p) => { js = read(p); return ''; });
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, p) => `<style>${read(p)}</style>`);
html = html.replace('</body>', () => `<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
mkdirSync('dist-single', { recursive: true });
writeFileSync('dist-single/index.html', html);
console.log('single file', Math.round(html.length / 1024), 'KB');
