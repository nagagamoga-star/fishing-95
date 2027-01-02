import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Catch-card / place photos are materialised at build time (see
 * vite.adventure.config.ts) so no new binary files enter the branch: fish
 * photos copy from the classic game's identical src/assets/fish files, and
 * Balgal Beach decodes from base64 text. dist still serves real .jpg files.
 */
describe('adventure photo materialisation', () => {
  it('every fish photo source exists in the classic assets', () => {
    const config = readFileSync('vite.adventure.config.ts', 'utf8');
    for (const source of [
      'barramundi.jpg', 'bream.jpg', 'flathead.jpg', 'mangrove-jack.jpg',
      'minnow.jpg', 'giant-queenfish.jpg', 'giant-trevally.jpg', 'sand-whiting.jpg',
    ]) {
      expect(config).toContain(source);
      expect(statSync(`src/assets/fish/${source}`).size).toBeGreaterThan(1000);
    }
    for (const name of ['queenfish.jpg', 'trevally.jpg', 'whiting.jpg']) {
      expect(config).toContain(`'${name}'`);
    }
  });

  it('Balgal base64 decodes to the original 21,723-byte JPEG', () => {
    const b64 = readFileSync('src/adventure/photos/balgal-beach.jpg.b64', 'utf8').replace(/\s/g, '');
    const bin = atob(b64);
    expect(bin.length).toBe(21723);
    // JPEG SOI + APP0/APP1 marker
    expect(bin.charCodeAt(0)).toBe(0xff);
    expect(bin.charCodeAt(1)).toBe(0xd8);
    expect(bin.charCodeAt(2)).toBe(0xff);
  });
});
