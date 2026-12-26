import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-perf-'));
const env = { ...process.env, VELA_DATA_DIR: dataDir, VELA_E2E: '1', VELA_DISABLE_UPDATE: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let pixelRequests = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/pixel.png') { pixelRequests++; res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }); res.end(PNG); return; }
  if (url.pathname === '/heavy') {
    const count = Number(url.searchParams.get('n') || 120);
    const imgs = Array.from({ length: count }, (_, i) => '<img src="/pixel.png?i=' + i + '&t=' + Math.random() + '" width="2" height="2">').join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('<!doctype html><html><head><title>Heavy QA</title></head><body><h1>Heavy</h1>' + imgs + '</body></html>');
    return;
  }
  res.writeHead(404); res.end('not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
let app;
const result = {};
try {
  const t0 = Date.now();
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 40000 });
  const main = await app.firstWindow({ timeout: 30000 });
  await main.waitForFunction(() => Boolean(window.vela), null, { timeout: 20000 });
  await main.waitForFunction(() => document.body.innerText.includes('工作台') && document.body.innerText.includes('Vela'), null, { timeout: 30000 });
  result.launchToDashboardMs = Date.now() - t0;
  await sleep(1000);

  // Measure rAF cadence on the animated dashboard for 2 seconds.
  const frameStats = await main.evaluate(() => new Promise((resolve) => {
    const deltas = []; let last = performance.now(); const start = last;
    function tick(now) { deltas.push(now - last); last = now; if (now - start < 2000) requestAnimationFrame(tick); else { deltas.shift(); const sorted = deltas.slice().sort((a,b)=>a-b); resolve({ frames: deltas.length, avg: deltas.reduce((a,b)=>a+b,0)/deltas.length, p95: sorted[Math.floor(sorted.length*0.95)] || 0, max: Math.max(...deltas) }); } }
    requestAnimationFrame(tick);
  }));
  result.dashboardFrames = frameStats;

  // navigation timings (dashboard <-> environments), repeated
  const navMs = [];
  for (let i = 0; i < 6; i++) {
    const t = Date.now();
    if (i % 2 === 0) {
      await main.getByRole('button', { name: /^环境管理/ }).first().click();
      await main.waitForSelector('.env-page .env-head__title', { timeout: 10000 });
    } else {
      await main.getByRole('button', { name: '工作台' }).first().click();
      await main.waitForSelector('.hero', { timeout: 10000 });
    }
    navMs.push(Date.now() - t);
    await sleep(350);
  }
  result.navMs = navMs;

  // editor open timing
  await main.getByRole('button', { name: /^环境管理/ }).first().click();
  await main.waitForSelector('.env-head__title', { timeout: 10000 });
  await sleep(500);
  const editorMs = [];
  for (let i = 0; i < 3; i++) {
    const t = Date.now();
    await main.getByRole('button', { name: /导入\/新建环境/ }).first().click();
    await main.waitForSelector('#ed-name', { timeout: 10000 });
    editorMs.push(Date.now() - t);
    await main.keyboard.press('Escape');
    await main.waitForFunction(() => !document.querySelector('#ed-name'), null, { timeout: 5000 });
    await sleep(300);
  }
  result.editorOpenMs = editorMs;

  // environment launches (create window + chrome render)
  const state = await main.evaluate(() => window.vela.bootstrap());
  const launchMs = [];
  for (let i = 0; i < 2; i++) {
    const id = state.profiles[i].id;
    const t = Date.now();
    const p = main.evaluate((pid) => window.vela.profiles.launch(pid), id);
    let chrome = null;
    while (Date.now() - t < 15000) { chrome = (await app.windows()).find((w) => w.url().includes('browser.html') && !w.__seen); if (chrome) break; await sleep(30); }
    await p;
    launchMs.push(Date.now() - t);
    if (chrome) chrome.__seen = true;
  }
  result.launchProfileMs = launchMs;

  // browsing: navigate first profile to heavy page with many subresources, repeat
  const us = state.profiles[0];
  const activeWindow = (await app.windows()).find((w) => w.url().includes('browser.html'));
  const loadMs = [];
  for (let i = 0; i < 4; i++) {
    const t = Date.now();
    await app.evaluate(async (_e, payload) => { await globalThis.__velaTest.manager.navigateTo(payload.id, payload.url); }, { id: us.id, url: base + '/heavy?n=160&r=' + i });
    loadMs.push(Date.now() - t);
    await sleep(150);
  }
  result.heavyPageLoadMs = loadMs;
  result.pixelRequests = pixelRequests;
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error('PERF_FAIL', error);
  process.exitCode = 1;
} finally {
  try { await app?.close(); } catch {}
  await new Promise((r) => server.close(r));
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
}
