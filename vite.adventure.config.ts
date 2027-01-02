import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Catch-card and place photos, materialised instead of duplicated as binaries.
 * The eight fish photos are byte-identical to the classic game's copies in
 * src/assets/fish, so they are copied from there; the Balgal Beach photo is
 * stored as base64 text (src/adventure/photos) and decoded, the same pattern
 * as the announcer voice pack. This keeps every changed source file UTF-8
 * text so the branch can be pushed through the text-only GitHub snapshot
 * connector, while dist/adventure still serves real .jpg files, lazy-loaded
 * as before.
 */
export const FISH_PHOTOS: Record<string, string> = {
  'barramundi.jpg': 'barramundi.jpg',
  'bream.jpg': 'bream.jpg',
  'flathead.jpg': 'flathead.jpg',
  'mangrove-jack.jpg': 'mangrove-jack.jpg',
  'minnow.jpg': 'minnow.jpg',
  'queenfish.jpg': 'giant-queenfish.jpg',
  'trevally.jpg': 'giant-trevally.jpg',
  'whiting.jpg': 'sand-whiting.jpg',
};

export function balgalPhoto(): Buffer {
  return Buffer.from(readFileSync(join(here, 'src/adventure/photos/balgal-beach.jpg.b64'), 'utf8'), 'base64');
}

export const SALTWAKE_CALLS = ['a nibble', 'nibble', 'strike now', 'strike', 'clean strike'] as const;

/** Extract only the nibble/bite recorded calls (~13 KB) from the tracked
 * base64 announcer pack, so Saltwake voice never ships the full 4.6 MB. */
export function saltwakeVoicePack(): { data: Buffer; clips: { key: string; bytes: number }[] } {
  const manifest = JSON.parse(readFileSync(join(here, 'src/assets/voice/announcer.json'), 'utf8')) as [string, number][];
  const offsets = new Map<string, [number, number]>();
  let at = 0;
  for (const [key, len] of manifest) { offsets.set(key, [at, len]); at += len; }
  const pack = Buffer.concat([0, 1, 2].map((i) =>
    Buffer.from(readFileSync(join(here, `src/assets/voice/announcer.b64.${i}`), 'utf8').trim(), 'base64')));
  const clips = SALTWAKE_CALLS.map((key) => {
    const hit = offsets.get(key);
    if (!hit) throw new Error(`recorded call missing from announcer manifest: ${key}`);
    return { key, bytes: hit[1], from: hit[0] };
  });
  return {
    data: Buffer.concat(clips.map((c) => pack.subarray(c.from, c.from + c.bytes))),
    clips: clips.map(({ key, bytes }) => ({ key, bytes })),
  };
}

function adventureVoice(): Plugin {
  let outDir = join(here, 'dist/adventure');
  return {
    name: 'saltwake-voice-calls',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url ?? '').split('?')[0] === '/assets/voice/saltwake-calls.bin') {
          res.setHeader('Content-Type', 'application/octet-stream');
          res.end(saltwakeVoicePack().data);
          return;
        }
        next();
      });
    },
    closeBundle() {
      const dir = join(outDir, 'assets/voice');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'saltwake-calls.bin'), saltwakeVoicePack().data);
    },
  };
}

function adventurePhotos(): Plugin {
  let outDir = join(here, 'dist/adventure');
  return {
    name: 'saltwake-adventure-photos',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!;
        const fish = url.match(/^\/assets\/fish\/([\w-]+\.jpg)$/);
        if (fish && FISH_PHOTOS[fish[1]!]) {
          res.setHeader('Content-Type', 'image/jpeg');
          res.end(readFileSync(join(here, 'src/assets/fish', FISH_PHOTOS[fish[1]!]!)));
          return;
        }
        if (url === '/assets/places/balgal-beach.jpg') {
          res.setHeader('Content-Type', 'image/jpeg');
          res.end(balgalPhoto());
          return;
        }
        next();
      });
    },
    closeBundle() {
      const fishDir = join(outDir, 'assets/fish');
      const placesDir = join(outDir, 'assets/places');
      mkdirSync(fishDir, { recursive: true });
      mkdirSync(placesDir, { recursive: true });
      for (const [name, source] of Object.entries(FISH_PHOTOS)) {
        copyFileSync(join(here, 'src/assets/fish', source), join(fishDir, name));
      }
      writeFileSync(join(placesDir, 'balgal-beach.jpg'), balgalPhoto());
    },
  };
}

/** Saltwake prototype: its own static page, so the classic single-file game stays untouched. */
export default defineConfig({
  root: 'src/adventure',
  base: './',
  plugins: [adventurePhotos(), adventureVoice()],
  build: { outDir: '../../dist/adventure', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
