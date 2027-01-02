/** Fail the build if Saltwake output or required assets are missing. */
import { existsSync, readdirSync, statSync } from 'node:fs';

const required = [
  'dist/adventure/index.html',
  'dist/adventure/assets',
  'dist/3d/index.html',
  'index.html',
  'src/adventure/public/assets/models/fisher.glb',
  'src/adventure/public/assets/models/jack.glb',
  'src/adventure/public/assets/models/kayak.glb',
  'src/adventure/public/assets/models/mangrove_0.glb',
  'src/adventure/public/assets/tex/sand_diff.webp',
  'src/adventure/public/assets/tex/phone/sand_diff.webp',
  'src/adventure/public/assets/models/grass/grass_medium_01_1k.glb',
  'src/adventure/public/assets/models/trunk/dead_tree_trunk_1k.glb',
  'src/adventure/public/assets/hdri/day.hdr',
  'dist-single/saltwake-adventure.zip',
];

const missing = required.filter((p) => !existsSync(p));
if (missing.length) {
  console.error('Saltwake build is missing required files:');
  for (const p of missing) console.error(' -', p);
  process.exit(1);
}
const adventureJs = existsSync('dist/adventure/assets')
  ? readdirSync('dist/adventure/assets').find((n) => n.endsWith('.js'))
  : undefined;
if (!adventureJs) {
  console.error('Saltwake build is missing the adventure JavaScript bundle.');
  process.exit(1);
}
console.log('adventure build ok', Math.round(statSync('dist/adventure/assets/' + adventureJs).size / 1024), 'KB js');
