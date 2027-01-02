import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import list from '../src/assets/voice/announcer.json';

/**
 * Task 12: assets/voice/announcer.json used to 404. The classic page never
 * fetches it — Vite inlines the manifest at build time and the recordings
 * ride inside index.html — but the production build now also publishes the
 * manifest at its source-relative path so the direct URL resolves wherever
 * dist/ is served whole. (The Pages workflow still needs to copy
 * dist/assets into the site artifact for the live URL; see HANDOVER.)
 */
describe('announcer manifest path (Task 12)', () => {
  it('manifest clip lengths exactly tile the packed recordings', () => {
    const entries = list as [string, number][];
    expect(entries.length).toBe(964);
    const total = entries.reduce((n, [, len]) => n + len, 0);
    expect(statSync('src/assets/voice/announcer.bin').size).toBe(total);
    const b64 = [0, 1, 2]
      .map((i) => readFileSync(`src/assets/voice/announcer.b64.${i}`, 'utf8').trim())
      .join('');
    const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    expect((b64.length / 4) * 3 - padding).toBe(total);
  });

  it('classic announcer imports the manifest and only fetches an explicit file URL', () => {
    const src = readFileSync('src/audio/announcer.ts', 'utf8');
    expect(src).toContain("import list from '../assets/voice/announcer.json'");
    // The one fetch is the 3D Bay .bin file passed in by the caller;
    // nothing requests announcer.json at runtime.
    expect(src.match(/fetch\(/g)).toHaveLength(1);
    expect(src).toContain('fetch(url)');
    expect(src).not.toMatch(/fetch\([^)]*announcer\.json/);
    const bay = readFileSync('src/bay.ts', 'utf8');
    expect(bay).toContain("from './assets/voice/announcer.bin?url'");
  });

  it('build publishes the manifest at assets/voice/announcer.json', () => {
    const single = readFileSync('scripts/single.mjs', 'utf8');
    expect(single).toContain("mkdirSync('dist/assets/voice', { recursive: true })");
    expect(single).toContain(
      "copyFileSync('src/assets/voice/announcer.json', 'dist/assets/voice/announcer.json')",
    );
  });
});
