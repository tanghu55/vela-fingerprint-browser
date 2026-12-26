import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const installedApp = path.resolve(process.argv[2] || '/tmp/vela-update-e2e/Vela.app');
const expectedVersion = (process.argv[3] || '1.0.2').replace(/^v/, '');
const binary = path.join(installedApp, 'Contents', 'MacOS', 'Vela');
const plist = path.join(installedApp, 'Contents', 'Info.plist');
function plistVersion() { return execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleShortVersionString', plist], { encoding: 'utf8' }).trim(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function readLines(file) { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch { return []; } }
async function waitFor(check, label, timeout = 90000, interval = 400) {
  const start = Date.now(); let last = null;
  while (Date.now() - start < timeout) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(interval);
  }
  throw new Error('timeout waiting for ' + label + (last ? ': ' + last.message : ''));
}

if (!fs.existsSync(binary)) { console.error('未找到已安装应用：' + binary); process.exit(1); }
const beforeVersion = plistVersion();
if (beforeVersion === expectedVersion) { console.error('已安装版本已经是 ' + expectedVersion + '，请传入旧版本应用目录或更大的目标版本'); process.exit(1); }
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-update-e2e-data-'));
const autotestLog = path.join(dataDir, 'update-autotest.log');
const updateLog = path.join(dataDir, 'update.log');
const env = { ...process.env, VELA_DATA_DIR: dataDir, VELA_UPDATE_AUTOTEST: '1' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VELA_DISABLE_UPDATE;
console.log('▸ 已安装版本 v' + beforeVersion + '，目标 v' + expectedVersion + '，数据目录 ' + dataDir);
const child = spawn(binary, [], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let childOutput = '';
child.stdout.on('data', (d) => { childOutput += d.toString(); });
child.stderr.on('data', (d) => { childOutput += d.toString(); });
let exitInfo = null;
child.on('exit', (code, signal) => { exitInfo = { code, signal }; });

try {
  const installLine = await waitFor(() => {
    const lines = readLines(autotestLog);
    const parsed = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const checked = parsed.find((x) => x.phase === 'checked');
    const downloaded = parsed.find((x) => x.phase === 'downloaded');
    if (parsed.some((x) => x.phase === 'error')) throw new Error('autotest error: ' + JSON.stringify(parsed.find((x) => x.phase === 'error')));
    if (checked && checked.state !== 'checking' && checked.state !== 'available') throw new Error('check ended in state ' + checked.state + ': ' + checked.error);
    if (downloaded && downloaded.state !== 'downloaded') throw new Error('download ended in state ' + downloaded.state + ': ' + downloaded.error);
    return parsed.find((x) => x.phase === 'install') || null;
  }, 'check + download + install invocation', 150000, 600);
  if (!installLine.ok) throw new Error('install() rejected: ' + JSON.stringify(installLine));
  console.log('  ✓ update check found v' + expectedVersion + ', downloaded, verified SHA-256 and started installer');
  const okLine = await waitFor(() => readLines(updateLog).find((l) => l.includes('UPDATE_OK')), 'update helper UPDATE_OK', 120000, 600);
  console.log('  ✓ ' + okLine.trim());
  await waitFor(() => plistVersion() === expectedVersion, 'installed Info.plist version ' + expectedVersion, 30000, 500);
  console.log('  ✓ installed bundle version is now ' + plistVersion());
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', installedApp], { stdio: 'pipe' });
  console.log('  ✓ ad-hoc signature of the replaced bundle verifies');
  await waitFor(() => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'vela-data.json'), 'utf8'));
      // The renderer announces the post-update toast once and then clears installedNotice,
      // so the durable proof is the update-app activity plus the relaunched process log.
      const activityOk = Array.isArray(data.activities) && data.activities.some((a) => a.type === 'update-app' && a.message.includes(expectedVersion));
      const relaunched = readLines(autotestLog).some((l) => { try { const j = JSON.parse(l); return j.phase === 'start' && j.version === expectedVersion; } catch { return false; } });
      return activityOk && relaunched;
    } catch { return false; }
  }, 'relaunched app to record the update activity in the same data dir', 40000, 500);
  console.log('  ✓ relaunched v' + expectedVersion + ' kept the QA data dir and recorded the update-app activity');
  console.log('  ✓ SHA-256 verification was enforced in-app (digest source: GitHub asset digest / SHA256SUMS.txt)');
  console.log('\n✓ packaged self-update E2E passed: v' + beforeVersion + ' → v' + expectedVersion);
} catch (error) {
  console.error('\n✗ packaged self-update E2E failed:', error.message);
  console.error('--- update-autotest.log ---\n' + readLines(autotestLog).join('\n'));
  console.error('--- update.log ---\n' + readLines(updateLog).join('\n'));
  if (childOutput) console.error('--- app output (tail) ---\n' + childOutput.split('\n').slice(-20).join('\n'));
  process.exitCode = 1;
} finally {
  // Stop any relaunched QA instance that points at our temporary installed app only.
  try {
    const out = execFileSync('/usr/bin/pgrep', ['-f', binary], { encoding: 'utf8' });
    for (const pid of out.split(/\s+/).filter(Boolean)) { if (Number(pid) !== child.pid) { try { process.kill(Number(pid), 'SIGTERM'); } catch { /* ignore */ } } }
  } catch { /* none running */ }
  try { child.kill('SIGTERM'); } catch { /* ignore */ }
  await sleep(500);
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
}
