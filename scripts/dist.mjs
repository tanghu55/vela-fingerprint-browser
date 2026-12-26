import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);
const archArgs = rawArgs.filter((arg) => ['--arm64', '--x64', '--universal'].includes(arg));
const extra = rawArgs.filter((arg) => !['--arm64', '--x64', '--universal'].includes(arg));
const targets = archArgs.length ? archArgs : ['--arm64'];
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
console.log('▸ packaging Vela for macOS:', targets.join(' '));
const result = spawnSync(npx, ['electron-builder', '--mac', ...targets, '--publish', 'never', ...extra], {
  cwd: root, stdio: 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' }
});
process.exit(result.status === null ? 1 : result.status);
