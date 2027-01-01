/** Fold the adventure build into one HTML file for preview before merge. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const dir = 'dist/adventure';
let html = readFileSync(dir + '/index.html', 'utf8');
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, p) => {
  const js = readFileSync(dir + '/' + p.replace(/^\.\//, ''), 'utf8').replace(/<\/script/g, '<\\/script>');
  return `<script type="module">\n${js}\n</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, p) => `<style>\n${readFileSync(dir + '/' + p.replace(/^\.\//, ''), 'utf8')}</style>`);
if (/<(script|link)[^>]+(src|href)="(?!data:)/.test(html)) throw new Error('adventure page is not self-contained');
mkdirSync('dist-single', { recursive: true });
writeFileSync('dist-single/saltwake.html', html);
writeFileSync(dir + '/saltwake.html', html);
console.log('saltwake.html', Math.round(html.length / 1024), 'KB');
