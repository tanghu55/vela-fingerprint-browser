import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = resolve(root, 'tests/.build');
mkdirSync(outdir, { recursive: true });
for (const [name, entry] of [
  ['presets', 'src/shared/presets.ts'],
  ['fingerprints', 'src/main/fingerprints.ts'],
  ['backup', 'src/main/backup.ts']
]) {
  await build({ entryPoints: [resolve(root, entry)], outfile: resolve(outdir, name + '.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'error' });
}
console.log('✓ test modules built');
