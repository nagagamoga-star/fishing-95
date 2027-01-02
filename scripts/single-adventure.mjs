/** Zip the adventure build for preview. Textures and models stay as files. */
import { execSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
mkdirSync('dist-single', { recursive: true });
execSync('rm -f dist-single/saltwake-adventure.zip && cd dist && zip -qr ../dist-single/saltwake-adventure.zip adventure', { stdio: 'inherit' });
console.log('saltwake-adventure.zip', Math.round(statSync('dist-single/saltwake-adventure.zip').size / 1024), 'KB');
