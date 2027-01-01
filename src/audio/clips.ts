/** Finds recorded words for a phrase: the whole phrase if it was recorded, otherwise the fewest pieces that make it up. */
export const keyOf = (text: string): string => text.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/(^|\s)[-']+|[-']+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
export function plan(text: string, has: (key: string) => boolean): string[] | null {
  const k = keyOf(text); if (!k) return []; if (has(k)) return [k];
  /* best[i]: the fewest pieces that say everything from word i on. Trying every split matters: the longest first piece can lead to a dead end. */
  const w = k.split(' '), best: (string[] | null)[] = Array(w.length + 1).fill(null); best[w.length] = [];
  for (let i = w.length - 1; i >= 0; i--) for (let n = Math.min(w.length - i, 24); n > 0; n--) { const rest = best[i + n]; if (!rest || (best[i] && best[i]!.length <= rest.length + 1)) continue; const piece = w.slice(i, i + n).join(' '); if (has(piece)) best[i] = [piece, ...rest]; }
  return best[0]!;
}
