/** Meshopt-compress Saltwake GLBs. Runtime loads them with Three's MeshoptDecoder. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'src/adventure/public/assets/models';
await MeshoptEncoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const files = readdirSync(root).filter((name) => name.endsWith('.glb'));
for (const name of files) {
  const path = join(root, name);
  const before = statSync(path).size;
  const doc = await io.read(path);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(path, doc);
  const after = statSync(path).size;
  console.log(name, Math.round(before / 1024), 'KB ->', Math.round(after / 1024), 'KB');
}
