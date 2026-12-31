/** Small Canvas 2D toolkit shared by the scene painters. */
export type G = CanvasRenderingContext2D;
export interface Layer { c: HTMLCanvasElement; g: G; w: number; h: number }

export function layer(w: number, h: number, scale = 1): Layer {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * scale)); c.height = Math.max(1, Math.ceil(h * scale));
  const g = c.getContext('2d')!; g.scale(scale, scale);
  return { c, g, w, h };
}
export const mix = (a: number, b: number, t: number): number => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};
export const css = (n: number, a = 1): string => `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
export const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Repeatable randomness so scenery never shimmers between rebuilds. */
export function seeded(s: number): () => number {
  return () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
}
export function soft(g: G, x: number, y: number, r: number, colour: number, a: number, core = 0): void {
  const q = g.createRadialGradient(x, y, r * core, x, y, r);
  q.addColorStop(0, css(colour, a)); q.addColorStop(1, css(colour, 0));
  g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
}
/** A glow with an eased falloff, so it melts into the sky with no visible edge. */
export function glow(g: G, x: number, y: number, r: number, colour: number, a: number): void {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i <= 12; i++) { const t = i / 12; q.addColorStop(t, css(colour, a * (1 - t) ** 2.6 * (1 - t * t))); }
  g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
}
export function vgrad(g: G, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const q = g.createLinearGradient(0, y0, 0, y1); for (const [t, c] of stops) q.addColorStop(t, c); return q;
}
export function hgrad(g: G, x0: number, x1: number, stops: [number, string][]): CanvasGradient {
  const q = g.createLinearGradient(x0, 0, x1, 0); for (const [t, c] of stops) q.addColorStop(t, c); return q;
}
export function poly(g: G, pts: readonly (readonly [number, number])[], close = true): void {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath();
}
/** Smooth curve through points. */
export function curve(g: G, pts: readonly (readonly [number, number])[], start = true): void {
  if (start) { g.beginPath(); g.moveTo(pts[0]![0], pts[0]![1]); } else g.lineTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]!, n = pts[i + 1]!; g.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); }
  const l = pts[pts.length - 1]!; g.lineTo(l[0], l[1]);
}
/** Scenery is painted once in daylight; this relights a copy for the hour and weather. */
export function relight(src: Layer, tint: number, amount: number, into?: Layer): Layer {
  const scale = src.c.width / src.w, out = into ?? layer(src.w, src.h, scale), g = out.g;
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, src.w, src.h);
  g.drawImage(src.c, 0, 0, src.w, src.h);
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = css(tint, amount); g.fillRect(0, 0, src.w, src.h);
  g.globalCompositeOperation = 'source-over';
  return out;
}
