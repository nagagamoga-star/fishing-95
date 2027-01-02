/** Folds the built JS and CSS into the one self-contained index.html that GitHub Pages serves. */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const read = (p) => readFileSync('dist/' + p.replace(/^\.\//, ''), 'utf8');
let html = readFileSync('dist/index.html', 'utf8'), js = '';
html = html.replace(/\s*<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, p) => { js = read(p); return ''; });
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, p) => `<style>\n${read(p)}</style>`);
/* the announcer's recordings go last, and the game does not wait for them */
const voice = readdirSync('src/assets/voice').filter((f) => /^announcer\.b64\.\d+$/.test(f)).sort().map((f) => readFileSync('src/assets/voice/' + f, 'utf8').trim()).join('');
html = html.replace('</body>', () => `<script type="module" async>\n${js.replace(/<\/script/g, '<\\/script')}</script>\n<script type="text/plain" id="announcer">${voice}</script>\n</body>`);
if (!js || /<(script|link)[^>]+(src|href)="(?!data:)/.test(html)) throw new Error('page is not self-contained');
/* the 3D page loads the same recordings as a file */
writeFileSync('src/assets/voice/announcer.bin', Buffer.from(voice, 'base64'));
/* Publish the clip manifest at its source-relative path too. The classic
 * page inlines it at build time and never fetches it, but the direct URL
 * assets/voice/announcer.json used to 404 in the production build output.
 * Note: .github/workflows/pages.yml still has to copy dist/assets into the
 * Pages site for that URL to resolve live; see HANDOVER Task 12. */
mkdirSync('dist/assets/voice', { recursive: true });
copyFileSync('src/assets/voice/announcer.json', 'dist/assets/voice/announcer.json');
writeFileSync('index.html', html); writeFileSync('dist/index.html', html);
console.log('index.html', Math.round(html.length / 1024), 'KB');
