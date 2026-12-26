import { build } from 'esbuild';
import { rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mainOnly = process.argv.includes('--main-only');
mkdirSync(resolve(root, 'dist'), { recursive: true });

if (!mainOnly) {
  for (const dir of ['dist/renderer', 'dist/main', 'dist/preload']) rmSync(resolve(root, dir), { recursive: true, force: true });
  mkdirSync(resolve(root, 'dist/main'), { recursive: true });
  mkdirSync(resolve(root, 'dist/preload'), { recursive: true });
}

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: false,
  minify: false,
  logLevel: 'info',
  define: { 'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production') }
};

await build({ ...common, entryPoints: [resolve(root, 'src/main/index.ts')], outfile: resolve(root, 'dist/main.cjs'), external: ['electron'] });
await build({ ...common, entryPoints: [resolve(root, 'src/preload/chrome.ts')], outfile: resolve(root, 'dist/preload-chrome.cjs'), external: ['electron'] });

if (!mainOnly) {
  console.log('▸ building renderer with Vite…');
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'build', '--config', resolve(root, 'vite.config.ts')], { cwd: root, stdio: 'inherit' });
}
console.log('✓ build complete');
