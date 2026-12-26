import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { startLocalProxy } from './helpers/proxy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(root, 'test-results', 'screens'));
fs.mkdirSync(outDir, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-capture-'));
const env = { ...process.env, VELA_DATA_DIR: dataDir, VELA_E2E: '1', VELA_DISABLE_UPDATE: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proxy = await startLocalProxy();
let app;
async function waitFor(fn, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { const v = await fn(); if (v) return v; await sleep(150); }
  throw new Error('capture wait timeout');
}
try {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 40000 });
  const main = await app.firstWindow({ timeout: 30000 });
  await main.waitForFunction(() => Boolean(window.vela) && document.body.innerText.includes('工作台'), null, { timeout: 30000 });

  // Enrich the demo state with one real, locally hosted proxy node (no external server details are shown).
  const savedProxy = await main.evaluate((p) => window.vela.proxies.save({ name: '洛杉矶住宅 · 主线路', protocol: 'http', host: p.host, port: p.port, username: p.username, password: p.password }), { host: proxy.host, port: proxy.port, username: proxy.username, password: proxy.password });
  await main.evaluate((input) => window.vela.proxies.test(input), { id: savedProxy.id, name: savedProxy.name, protocol: savedProxy.protocol, host: savedProxy.host, port: savedProxy.port, username: savedProxy.username });
  // Deterministic demo exit region for the screenshots (the real proxy test above already ran).
  await app.evaluate((_e, payload) => {
    const store = globalThis.__velaTest?.store;
    if (store) store.setProxyCheck(payload.id, { ok: true, ip: '203.0.113.24', countryCode: 'US', country: 'United States', region: 'California', city: 'Los Angeles', flag: '🇺🇸', latencyMs: 42, checkedAt: new Date().toISOString() });
  }, { id: savedProxy.id });
  const state = await main.evaluate(() => window.vela.bootstrap());
  const us = state.profiles.find((p) => p.name.includes('北美')) || state.profiles[0];
  await main.evaluate(async (payload) => { const b = await window.vela.bootstrap(); const p = b.profiles.find((x) => x.id === payload.id); await window.vela.profiles.save({ ...p, proxyId: payload.proxyId }); }, { id: us.id, proxyId: savedProxy.id });
  const launchP = main.evaluate((id) => window.vela.profiles.launch(id), us.id);
  const chrome = await waitFor(async () => (await app.windows()).find((p) => p.url().includes('browser.html')), 25000);
  await launchP;
  const newtab = await waitFor(async () => (await app.windows()).find((p) => p.url().includes('newtab.html')), 20000);
  await sleep(1500);
  await chrome.screenshot({ path: path.join(outDir, 'browser-chrome.png') });
  await newtab.screenshot({ path: path.join(outDir, 'browser-newtab.png') });
  console.log('saved browser-chrome.png + browser-newtab.png');

  // Dashboard with a running environment and proxy node.
  const onDashboard = (await main.locator('.hero').count()) > 0;
  if (!onDashboard) { await main.getByRole('button', { name: '工作台' }).first().click(); await sleep(900); }
  await sleep(700);
  await main.screenshot({ path: path.join(outDir, 'dashboard.png') });
  console.log('saved dashboard.png');

  await main.getByRole('button', { name: /^环境管理/ }).first().click();
  await sleep(900);
  await main.screenshot({ path: path.join(outDir, 'environments.png') });
  console.log('saved environments.png');

  await main.getByRole('button', { name: /导入\/新建环境|新建浏览器环境/ }).first().click();
  await sleep(1100);
  await main.screenshot({ path: path.join(outDir, 'editor.png') });
  console.log('saved editor.png');
  await main.getByRole('tab', { name: '网络与隐私' }).click();
  await sleep(600);
  await main.selectOption('#ed-proxy', savedProxy.id);
  await sleep(600);
  await main.screenshot({ path: path.join(outDir, 'editor-network.png') });
  console.log('saved editor-network.png');
  await main.keyboard.press('Escape');
  await sleep(400);

  await main.getByRole('button', { name: '批量新建' }).click();
  await sleep(700);
  await main.screenshot({ path: path.join(outDir, 'batch-create.png') });
  console.log('saved batch-create.png');
  await main.keyboard.press('Escape');
  await sleep(400);

  await main.getByRole('button', { name: /^代理池/ }).first().click();
  await sleep(800);
  await main.screenshot({ path: path.join(outDir, 'proxies.png') });
  console.log('saved proxies.png');

  // Diagnostic tab inside the actual environment window.
  await chrome.evaluate(() => window.vela.browser.openDiagnostic());
  const diag = await waitFor(async () => (await app.windows()).find((p) => p.url().includes('diagnostic.html')), 20000);
  await sleep(2600);
  await diag.screenshot({ path: path.join(outDir, 'diagnostic.png') });
  console.log('saved diagnostic.png');

  // Dashboard in light theme as an extra theme proof.
  await main.getByRole('button', { name: '工作台' }).first().click();
  await sleep(500);
  const themeButton = main.locator('button[aria-label^="切换到"]').first();
  if (await themeButton.count()) { await themeButton.click(); await sleep(1000); await main.screenshot({ path: path.join(outDir, 'dashboard-light.png') }); console.log('saved dashboard-light.png'); }
} catch (error) { console.error('CAPTURE_FAIL', error); process.exitCode = 1; }
finally { try { await app?.close(); } catch {} try { await proxy.close(); } catch {} try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {} }
