import { stat, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [input, output] = process.argv.slice(2);
if (!input || !output || !/\.glb$/i.test(input) || !/\.glb$/i.test(output)) {
  throw new Error('Use npm run asset:optimize -- input.glb output.glb');
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const originalSize = (await stat(input)).size;
const doc = await io.read(input);
const clips = doc.getRoot().listAnimations().length;
await doc.transform(
  dedup(),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
const bytes = await io.writeBinary(doc);
// Decode the result before writing a new file. Never replace the original.
const root = (await io.readBinary(bytes)).getRoot();
if (root.listAnimations().length !== clips) throw new Error('Animation count changed');
await writeFile(output, bytes, { flag: 'wx' });
console.log(`${originalSize} → ${bytes.length} bytes. Verified ${root.listMeshes().length} meshes and ${clips} clips.`);
