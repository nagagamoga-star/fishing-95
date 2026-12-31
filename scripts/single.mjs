/** Folds the built JS and CSS into the one self-contained index.html that GitHub Pages serves. */
import { readFileSync, writeFileSync } from 'node:fs';
const read = (p) => readFileSync('dist/' + p.replace(/^\.\//, ''), 'utf8');
let html = readFileSync('dist/index.html', 'utf8'), js = '';
html = html.replace(/\s*<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, p) => { js = read(p); return ''; });
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, p) => `<style>\n${read(p)}</style>`);
html = html.replace('</body>', () => `<script type="module">\n${js.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
if (!js || /<(script|link)[^>]+(src|href)="(?!data:)/.test(html)) throw new Error('page is not self-contained');
writeFileSync('index.html', html);
console.log('index.html', Math.round(html.length / 1024), 'KB');
