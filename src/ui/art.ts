/** Original vector illustrations for species profiles, drawn from the species data. */
import type { Species } from '../data/fish';
export function fishSvg(s: Species, locked = false): string {
  const c = locked ? '#30343a' : '#' + s.colour.toString(16).padStart(6, '0'), h = s.body * 90;
  const marks = locked ? '' : s.mark === 'bars' || s.mark === 'stripes' ? [-1, 0, 1].map((i) => `<path d="M${60 + i * 16} ${30 - h * .36}l6 1-5 ${h * .6}z" fill="#001020" opacity=".4"/>`).join('')
    : s.mark === 'spots' ? Array.from({ length: 11 }, (_, i) => `<circle cx="${80 - i * 5}" cy="${30 + ((i % 3) - 1) * h * .2}" r="1.6" fill="#001a40" opacity=".55"/>`).join('') : '';
  return `<svg viewBox="0 0 120 60" role="img" aria-label="${locked ? 'Undiscovered fish' : s.name}">
<path d="M26 30L6 ${30 - h * .45}L13 30L6 ${30 + h * .45}Z" fill="${c}"/>
<path d="M56 ${30 - h * .42}L66 ${30 - h * .78}L76 ${30 - h * .42}Z" fill="${c}"/>
<path d="M22 30C40 ${30 - h * .7} 82 ${30 - h * .68} 104 30C82 ${30 + h * .68} 40 ${30 + h * .62} 22 30Z" fill="${c}" stroke="#0004"/>
${s.mark === 'bill' ? `<path d="M100 29L119 30L100 31Z" fill="${c}"/>` : ''}${marks}
${locked ? '' : '<circle cx="92" cy="27" r="3.2" fill="#fff"/><circle cx="93" cy="27" r="1.6" fill="#000"/><path d="M82 22q-6 8 0 16" fill="none" stroke="#0005"/>'}</svg>`;
}
