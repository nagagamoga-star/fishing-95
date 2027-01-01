/** Finds recorded words for a phrase: the whole phrase if it was recorded, otherwise the fewest pieces that make it up. */
export const keyOf = (text: string): string => text.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/(^|\s)[-']+|[-']+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
export function plan(text: string, has: (key: string) => boolean): string[] | null {
  const k = keyOf(text); if (!k) return []; if (has(k)) return [k];
  const w = k.split(' '), out: string[] = [];
  for (let i = 0; i < w.length;) { let n = Math.min(w.length - i, 24); while (n > 0 && !has(w.slice(i, i + n).join(' '))) n--; if (!n) return null; out.push(w.slice(i, i + n).join(' ')); i += n; }
  return out;
}
