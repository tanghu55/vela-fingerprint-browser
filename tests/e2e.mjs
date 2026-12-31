import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { startTestServer } from './helpers/server.mjs';
import { startLocalProxy } from './helpers/proxy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-e2e-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, label, timeout = 20000, interval = 150) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try { const value = await check(); if (value) return value; } catch (error) { lastError = error; }
    await sleep(interval);
  }
  throw new Error('timeout waiting for ' + label + (lastError ? ': ' + lastError.message : ''));
}

async function waitForBrowserWindow(app, timeout = 25000) {
  return waitFor(async () => (await app.windows()).find((p) => p.url().includes('browser.html')), 'browser window', timeout, 200);
}

async function activeTab(app, profileId) {
  return app.evaluate((_electron, id) => globalThis.__velaTest.manager.getActiveTabInfo(id), profileId);
}

async function waitForTab(app, profileId, predicate, label, timeout = 30000) {
  return waitFor(async () => { const info = await activeTab(app, profileId); return info && predicate(info) ? info : null; }, label || 'tab state', timeout, 180);
}

async function evaluateInTab(app, profileId, expression) {
  return app.evaluate(async (_electron, payload) => {
    const manager = globalThis.__velaTest.manager;
    return await manager.evalInActiveTab(payload.profileId, payload.expression);
  }, { profileId, expression });
}

async function navigateProfile(app, profileId, url) {
  await app.evaluate(async (_electron, payload) => {
    await globalThis.__velaTest.manager.navigateTo(payload.profileId, payload.url);
  }, { profileId, url });
}

const server = await startTestServer();
const proxy = await startLocalProxy();
let electronApp;
let stderrLog = '';
let passed = 0;
function ok(label) { passed++; console.log('  ✓ ' + label); }
const launchEnv = { ...process.env, VELA_DATA_DIR: dataDir, VELA_E2E: '1', VELA_DISABLE_UPDATE: '1' };
delete launchEnv.ELECTRON_RUN_AS_NODE;

try {
  console.log('▸ launching Vela with isolated QA data dir');
  electronApp = await electron.launch({
    args: ['.'], cwd: root, timeout: 40000,
    env: launchEnv
  });
  electronApp.process().stderr?.on('data', (chunk) => { stderrLog += chunk.toString(); });
  electronApp.process().stdout?.on('data', (chunk) => { stderrLog += chunk.toString(); });
  const mainPage = await electronApp.firstWindow({ timeout: 30000 });
  await mainPage.waitForFunction(() => Boolean(window.vela), null, { timeout: 20000 });
  await mainPage.waitForFunction(() => document.body.innerText.includes('工作台') && (document.body.innerText.includes('VELA') || document.body.innerText.includes('Vela')), null, { timeout: 30000 });
  ok('main window rendered');
  assert.equal(await mainPage.locator('.sidebar').count(), 1, 'left sidebar must stay');
  assert.equal(await mainPage.locator('.atlas-panel').count(), 1, 'space constellation should render');
  assert.ok((await mainPage.locator('.sidebar').innerText()).includes('空间'));
  assert.ok((await mainPage.locator('.telemetry').innerText()).includes('全部空间'));
  ok('Atlas sidebar and observatory dashboard rendered');

  const initial = await mainPage.evaluate(() => window.vela.bootstrap());
  assert.equal(initial.profiles.length, 4, 'seed should create four starter profiles');
  assert.equal(initial.runningIds.length, 0);
  assert.equal(initial.appInfo.isPackaged, false);
  const us = initial.profiles.find((p) => p.name.includes('北美'));
  const jp = initial.profiles.find((p) => p.name.includes('日本'));
  const eu = initial.profiles.find((p) => p.name.includes('欧洲'));
  const lab = initial.profiles.find((p) => p.name.includes('试验田'));
  assert.ok(us && jp && eu && lab);
  ok('bootstrap data loaded (4 starter environments)');

  // ---- create a new environment through the real editor UI ----
  await mainPage.getByRole('button', { name: '新建空间' }).first().click();
  await mainPage.waitForSelector('#ed-name', { timeout: 10000 });
  await mainPage.fill('#ed-name', 'UI 自动化环境');
  await mainPage.getByRole('button', { name: '创建并应用' }).click();
  await waitFor(async () => (await mainPage.evaluate(() => window.vela.bootstrap())).profiles.some((p) => p.name === 'UI 自动化环境'), 'profile created through editor UI', 12000);
  await waitFor(async () => (await mainPage.locator('#ed-name').count()) === 0, 'editor closed after saving', 8000);
  ok('environment created through the fingerprint editor UI');

  // ---- launch US environment and verify injected + network fingerprint ----
  const launchUsp = mainPage.evaluate((id) => window.vela.profiles.launch(id), us.id);
  const chromeUs = await waitForBrowserWindow(electronApp);
  const launchUsResult = await launchUsp;
  assert.equal(launchUsResult.ok, true, JSON.stringify(launchUsResult));
  await chromeUs.waitForLoadState('domcontentloaded');
  await chromeUs.waitForFunction(() => Boolean(window.vela), null, { timeout: 20000 });
  const usInit = await chromeUs.evaluate(() => window.vela.browser.init());
  assert.equal(usInit.profile.id, us.id);
  assert.ok(usInit.tabs.length >= 1);
  assert.equal(usInit.tabs.find((t) => t.id === usInit.activeTabId).isNewTab, true);
  ok('browser window launched with isolated chrome UI and new tab');
  const newtabPage = await waitFor(async () => (await electronApp.windows()).find((page) => page.url().includes('newtab.html')), 'newtab page', 10000, 200);
  await newtabPage.waitForSelector('.nt__hero', { timeout: 8000 });
  assert.equal(await newtabPage.locator('.site').count(), 8, 'launchpad should show eight favorite cards');
  assert.ok((await newtabPage.locator('.nt__identity').innerText()).includes('安全空间'));
  assert.ok((await newtabPage.locator('.nt__identity').innerText()).includes('Seed'));
  ok('Atlas Launchpad renders space context and favorite cards');
  await mainPage.waitForSelector('.session-pill', { timeout: 8000 });
  assert.ok((await mainPage.locator('.session-pill').innerText()).includes('会话运行中'));
  ok('live sessions pill reflects a running space');

  await navigateProfile(electronApp, us.id, server.url + '/collect');
  await waitForTab(electronApp, us.id, (t) => t.url.includes('/collect') && !t.loading && !t.error, 'US probe loaded');
  await evaluateInTab(electronApp, us.id, 'window.__fpReady');
  const fpUs = await evaluateInTab(electronApp, us.id, 'window.__fp');
  assert.match(fpUs.userAgent, /Windows NT 10\.0; Win64; x64/);
  assert.match(fpUs.userAgent, /Chrome\/156\.0\.0\.0/);
  assert.equal(fpUs.platform, 'Win32');
  assert.equal(fpUs.language, 'en-US');
  assert.deepEqual(fpUs.languages, ['en-US', 'en']);
  assert.equal(fpUs.hardwareConcurrency, 8);
  assert.equal(fpUs.deviceMemory, 8);
  assert.equal(fpUs.webdriver, false);
  assert.equal(fpUs.vendor, 'Google Inc.');
  assert.equal(fpUs.timezone, 'America/Los_Angeles');
  assert.equal(fpUs.timezoneOffset, 480);
  assert.equal(fpUs.screenWidth, 1920);
  assert.equal(fpUs.screenHeight, 1080);
  assert.equal(fpUs.devicePixelRatio, 1);
  assert.equal(fpUs.glVendor, 'Google Inc. (NVIDIA)');
  assert.equal(fpUs.glRenderer, us.fingerprint.gpuRenderer);
  assert.equal(fpUs.uaData.platform, 'Windows');
  assert.equal(fpUs.uaData.mobile, false);
  assert.equal(fpUs.highEntropy.uaFullVersion, '156.0.0.0');
  assert.equal(fpUs.highEntropy.platformVersion, '15.0.0');
  assert.match(fpUs.canvasHash, /^[0-9a-f]{8}$/);
  ok('JS fingerprint injected (UA, platform, hardware, timezone, screen, Client Hints, WebGL, Canvas)');

  const headersUs = server.state.headers;
  assert.match(String(headersUs['user-agent']), /Windows NT 10\.0; Win64; x64/);
  assert.equal(headersUs['sec-ch-ua-platform'], '"Windows"');
  assert.equal(headersUs['sec-ch-ua-mobile'], '?0');
  assert.match(String(headersUs['sec-ch-ua']), /"Google Chrome";v="156"/);
  assert.ok(String(headersUs['accept-language']).startsWith('en-US,en'), headersUs['accept-language']);
  assert.equal(headersUs['dnt'], undefined);
  ok('HTTP headers (User-Agent, Accept-Language, Client Hints) rewritten');

  // chrome UI reflects navigation state
  await waitFor(async () => (await chromeUs.evaluate(() => Array.from(document.querySelectorAll('input')).map((i) => i.value).join(' '))).includes('/collect'), 'omnibox updates with URL', 10000, 200);
  ok('browser chrome omnibox synced with active tab');

  // tab IPC through chrome window
  const tabsBefore = (await chromeUs.evaluate(() => window.vela.browser.init())).tabs.length;
  await chromeUs.evaluate(() => window.vela.browser.newTab());
  await waitFor(async () => { const s = await chromeUs.evaluate(() => window.vela.browser.init()); return s.tabs.length === tabsBefore + 1 && s.activeTabId !== usInit.activeTabId && s.tabs.find((t) => t.id === s.activeTabId).isNewTab; }, 'new tab opened', 10000, 200);
  await chromeUs.evaluate(() => window.vela.browser.home());
  ok('tab IPC newTab/home works');

  // ---- storage isolation + different seed across profiles ----
  await evaluateInTab(electronApp, us.id, 'localStorage.setItem("vela_iso", "space-A"); localStorage.getItem("vela_iso")');
  const launchEuP = mainPage.evaluate((id) => window.vela.profiles.launch(id), eu.id);
  const chromeEu = await waitFor(async () => (await electronApp.windows()).filter((p) => p.url().includes('browser.html'))[1], 'second browser window', 25000, 200);
  assert.equal((await launchEuP).ok, true);
  await chromeEu.waitForLoadState('domcontentloaded');
  await navigateProfile(electronApp, eu.id, server.url + '/collect');
  await waitForTab(electronApp, eu.id, (t) => t.url.includes('/collect') && !t.loading && !t.error, 'EU probe loaded');
  await evaluateInTab(electronApp, eu.id, 'window.__fpReady');
  const fpEu = await evaluateInTab(electronApp, eu.id, 'window.__fp');
  assert.match(fpEu.userAgent, /Windows NT 10\.0; Win64; x64/);
  assert.equal(fpEu.language, 'en-GB');
  assert.deepEqual(fpEu.languages, ['en-GB', 'en']);
  assert.equal(fpEu.timezone, 'Europe/London');
  assert.equal(fpEu.timezoneOffset, 0);
  assert.equal(fpEu.glRenderer, eu.fingerprint.gpuRenderer);
  assert.notEqual(fpUs.canvasHash, fpEu.canvasHash, 'different seeds must produce distinct canvas fingerprints');
  assert.equal(await evaluateInTab(electronApp, us.id, 'localStorage.getItem("vela_iso")'), 'space-A');
  assert.equal(await evaluateInTab(electronApp, eu.id, 'localStorage.getItem("vela_iso")'), null, 'localStorage must be isolated across environments');
  await evaluateInTab(electronApp, eu.id, 'document.cookie = "vela_cookie=eu; path=/"; document.cookie');
  assert.equal(await evaluateInTab(electronApp, us.id, 'document.cookie.includes("vela_cookie")'), false);
  ok('persistent partitions isolate localStorage and cookies; Canvas noise differs by seed');
  const headersEu = server.state.headers;
  assert.equal(headersEu['sec-ch-ua-platform'], '"Windows"');
  assert.ok(String(headersEu['accept-language']).startsWith('en-GB,en'), headersEu['accept-language']);
  ok('second environment receives its own locale headers');

  // ---- geolocation override on Japanese macOS profile ----
  const jpGeo = await mainPage.evaluate(async (profile) => {
    const updated = { ...profile, fingerprint: { ...profile.fingerprint, geoEnabled: true, latitude: 35.6762, longitude: 139.6503 } };
    return await window.vela.profiles.save(updated);
  }, jp);
  assert.equal(jpGeo.fingerprint.geoEnabled, true);
  const launchJpP = mainPage.evaluate((id) => window.vela.profiles.launch(id), jp.id);
  await waitFor(async () => (await electronApp.windows()).filter((p) => p.url().includes('browser.html')).length >= 3, 'third browser window', 25000, 200);
  assert.equal((await launchJpP).ok, true);
  await navigateProfile(electronApp, jp.id, server.url + '/collect');
  await waitForTab(electronApp, jp.id, (t) => t.url.includes('/collect') && !t.loading && !t.error, 'JP probe loaded');
  await evaluateInTab(electronApp, jp.id, 'window.__fpReady');
  const fpJp = await evaluateInTab(electronApp, jp.id, 'window.__fp');
  const geoJp = await evaluateInTab(electronApp, jp.id, 'window.__geo');
  assert.match(fpJp.userAgent, /Macintosh; Intel Mac OS X/);
  assert.equal(fpJp.platform, 'MacIntel');
  assert.equal(fpJp.language, 'ja-JP');
  assert.equal(fpJp.timezone, 'Asia/Tokyo');
  assert.equal(fpJp.timezoneOffset, -540);
  assert.equal(fpJp.screenWidth, 1512);
  assert.equal(fpJp.devicePixelRatio, 2);
  assert.equal(fpJp.glVendor, 'Google Inc. (Apple)');
  assert.equal(fpJp.glRenderer, jp.fingerprint.gpuRenderer);
  assert.ok(Math.abs(geoJp.latitude - 35.6762) < 1e-6, JSON.stringify(geoJp));
  assert.ok(Math.abs(geoJp.longitude - 139.6503) < 1e-6, JSON.stringify(geoJp));
  ok('macOS profile coherent (UA/platform/timezone/screen/Apple GPU) + geolocation override');

  // ---- proxy library: encrypted storage, auth test, real routing ----
  const proxySaved = await mainPage.evaluate((p) => window.vela.proxies.save({ name: 'QA 本地出口', protocol: 'http', host: p.host, port: p.port, username: p.username, password: p.password }), { host: proxy.host, port: proxy.port, username: proxy.username, password: proxy.password });
  assert.equal(proxySaved.hasPassword, true);
  assert.equal('password' in proxySaved, false, 'password must never be returned to renderer');
  const rawData = fs.readFileSync(path.join(dataDir, 'vela-data.json'), 'utf8');
  assert.equal(rawData.includes(proxy.password), false, 'proxy password must not be stored in plaintext');
  const connectsBefore = proxy.stats.connects;
  const proxyTest = await mainPage.evaluate((input) => window.vela.proxies.test(input), { id: proxySaved.id, name: proxySaved.name, protocol: proxySaved.protocol, host: proxySaved.host, port: proxySaved.port, username: proxySaved.username });
  assert.equal(proxyTest.ok, true, JSON.stringify(proxyTest));
  assert.ok(proxyTest.ip && proxyTest.ip.length >= 7, JSON.stringify(proxyTest));
  assert.match(proxyTest.countryCode || '', /^[A-Z]{2}$/, 'proxy check should include an ISO country code');
  assert.ok(typeof proxyTest.latencyMs === 'number' && proxyTest.latencyMs >= 0);
  assert.ok(proxy.stats.connects > connectsBefore);
  ok('proxy connectivity test with stored credentials succeeds (exit IP ' + proxyTest.ip + ', ' + proxyTest.latencyMs + ' ms)');
  const rejectedBefore = proxy.stats.rejected;
  let badProxyTest = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    badProxyTest = await mainPage.evaluate((input) => window.vela.proxies.test(input), { id: proxySaved.id, name: proxySaved.name, protocol: proxySaved.protocol, host: proxySaved.host, port: proxySaved.port, username: proxySaved.username, password: 'definitely-wrong' });
    if (!badProxyTest.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert.equal(badProxyTest.ok, false, 'wrong proxy password must fail');
  assert.ok(proxy.stats.rejected > rejectedBefore, 'proxy should reject the bad credentials');
  ok('proxy authentication rejects wrong password');

  // assign proxy to lab profile and verify actual browser traffic is tunnelled
  await mainPage.evaluate(async (payload) => {
    const b = await window.vela.bootstrap();
    const profile = b.profiles.find((p) => p.id === payload.id);
    await window.vela.profiles.save({ ...profile, proxyId: payload.proxyId });
  }, { id: lab.id, proxyId: proxySaved.id });
  const connectsBeforeNav = proxy.stats.connects;
  const launchLabP = mainPage.evaluate((id) => window.vela.profiles.launch(id), lab.id);
  await waitFor(async () => (await electronApp.windows()).filter((p) => p.url().includes('browser.html')).length >= 4, 'fourth browser window', 25000, 200);
  assert.equal((await launchLabP).ok, true);
  await navigateProfile(electronApp, lab.id, 'https://ipwho.is/');
  const labTab = await waitForTab(electronApp, lab.id, (t) => t.url.includes('ipwho.is') && !t.loading, 'ipwho.is through proxy', 40000);
  assert.equal(labTab.error, undefined, 'proxy navigation should not fail: ' + labTab.error);
  assert.ok(proxy.stats.connects > connectsBeforeNav, 'browser page load must traverse the configured proxy');
  const ipBody = await evaluateInTab(electronApp, lab.id, 'document.body.innerText');
  assert.ok(ipBody.includes('success') && ipBody.includes('"ip"'), 'ipwho.is should render through proxy: ' + String(ipBody).slice(0, 200));
  ok('browser traffic routed through authenticated proxy and rendered ipwho.is');

  // ---- proxy exit auto-match + batch creation through the real UI ----
  const proxySaved2 = await mainPage.evaluate((p) => window.vela.proxies.save({ name: 'QA 轮换出口二', protocol: 'http', host: p.host, port: p.port, username: p.username, password: p.password }), { host: proxy.host, port: proxy.port, username: proxy.username, password: proxy.password });
  const syntheticCheck = { ok: true, ip: '203.0.113.24', countryCode: 'US', country: 'United States', region: 'California', city: 'Los Angeles', flag: '🇺🇸', latencyMs: 42, checkedAt: new Date().toISOString() };
  await electronApp.evaluate((_e, payload) => {
    const t = globalThis.__velaTest;
    for (const proxy of t.store.getProxies()) t.store.setProxyCheck(proxy.id, payload.check);
  }, { check: syntheticCheck });
  await mainPage.evaluate(() => window.vela.settings.update({ theme: 'dark' }));
  const preRegion = await mainPage.evaluate(() => window.vela.bootstrap());
  const uiEnv = preRegion.profiles.find((p) => p.name === 'UI 自动化环境');
  assert.ok(uiEnv, 'UI environment should exist');
  const boundUi = await mainPage.evaluate((p) => window.vela.profiles.save(p), { ...uiEnv, proxyId: proxySaved.id });
  assert.equal(boundUi.proxyId, proxySaved.id);
  await mainPage.locator('.sidebar-nav__item').filter({ hasText: '空间' }).click();
  await mainPage.waitForSelector('.env-head__title', { timeout: 8000 });
  await mainPage.getByRole('button', { name: '画廊视图' }).click();
  await mainPage.waitForSelector('.env-gallery-card', { timeout: 5000 });
  assert.ok((await mainPage.locator('.env-gallery-card').count()) >= 4, 'gallery should render space cards');
  ok('space gallery view renders tilt cards');
  await mainPage.getByRole('button', { name: '分栏视图' }).click();
  await mainPage.waitForSelector('.space-passport', { timeout: 5000 });
  const secondRow = mainPage.locator('.env-entry__main').nth(1);
  await secondRow.click();
  assert.equal(await mainPage.locator('.sigil-flight').count(), 1, 'switching spaces should launch the sigil flight');
  await waitFor(async () => (await mainPage.locator('.sigil-flight').count()) === 0, 'sigil flight finishes', 2000, 100);
  ok('switching spaces animates the sigil flight into the passport');
  const directory = mainPage.getByRole('group', { name: '空间目录' });
  await directory.getByRole('button', { name: 'UI 自动化环境', exact: true }).click();
  const inspector = mainPage.getByRole('region', { name: '空间详情' });
  await inspector.getByRole('heading', { name: 'UI 自动化环境' }).waitFor();
  await inspector.getByRole('button', { name: '编辑空间' }).click();
  await mainPage.waitForSelector('#ed-name', { timeout: 8000 });
  assert.equal(await mainPage.locator('.studio-shell').count(), 1, 'Space Studio should render full-screen shell');
  assert.equal(await mainPage.locator('.studio-chapters [role="tab"]').count(), 4, 'Space Studio should render four chapters');
  assert.equal(await mainPage.locator('.studio-passport').count(), 1, 'Space Studio should render live passport');
  ok('Space Studio renders chapters and live passport');
  await mainPage.getByRole('tab', { name: '网络与隐私' }).click();
  await mainPage.waitForSelector('.ed-exit-match', { timeout: 5000 });
  const exitCardText = await mainPage.locator('.ed-exit-match').innerText();
  assert.ok(exitCardText.includes('美国 · 洛杉矶'), 'exit region card: ' + exitCardText);
  await mainPage.getByRole('button', { name: '一键匹配' }).click();
  await waitFor(async () => (await mainPage.locator('#ed-timezone').inputValue()) === 'America/Los_Angeles', 'timezone synced from proxy exit', 6000, 100);
  assert.equal(await mainPage.locator('#ed-language').inputValue(), 'en-US');
  assert.ok(Math.abs(Number(await mainPage.locator('#ed-lat').inputValue()) - 34.0522) < 0.001);
  assert.ok(Math.abs(Number(await mainPage.locator('#ed-lon').inputValue()) + 118.2437) < 0.001);
  assert.ok((await mainPage.locator('.ed-checks').innerText()).includes('代理地区与指纹一致'));
  await mainPage.getByRole('button', { name: '保存并应用' }).click();
  await waitFor(async () => (await mainPage.evaluate(() => window.vela.bootstrap())).profiles.some((p) => p.id === uiEnv.id && p.fingerprint.timezone === 'America/Los_Angeles' && p.fingerprint.languages[0] === 'en-US'), 'profile saved with matched region', 8000, 150);
  await waitFor(async () => (await mainPage.locator('#ed-name').count()) === 0, 'editor closed after save', 8000, 100);
  await waitFor(async () => (await mainPage.locator('.ed-shell').count()) === 0, 'editor exited DOM', 5000, 100);
  const matchedUi = (await mainPage.evaluate(() => window.vela.bootstrap())).profiles.find((p) => p.id === uiEnv.id);
  assert.equal(matchedUi.fingerprint.geoEnabled, true);
  assert.ok(Math.abs(matchedUi.fingerprint.latitude - 34.0522) < 0.001);
  ok('proxy exit auto-match sets language, timezone and coordinates');

  await mainPage.getByRole('button', { name: '批量新建' }).click();
  const batchDialog = mainPage.getByRole('dialog', { name: '批量新建空间' });
  await batchDialog.waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await batchDialog.locator('.studio-batch__stack').count(), 1, 'batch Studio should render preview stack');
  assert.equal(await batchDialog.locator('.studio-batch__step').count(), 3, 'batch Studio should render steps');
  await batchDialog.locator('#bc-count').fill('3');
  await batchDialog.locator('#bc-prefix').fill('批量QA');
  await batchDialog.locator('#bc-group').fill('自动化组');
  await batchDialog.getByRole('radio', { name: 'Windows 11' }).click();
  await batchDialog.getByRole('radio', { name: /轮换 \d+ 个代理/ }).click();
  await batchDialog.getByRole('button', { name: '创建 3 个空间' }).click();
  await waitFor(async () => (await mainPage.evaluate(() => window.vela.bootstrap())).profiles.filter((p) => p.name.startsWith('批量QA ')).length === 3, 'batch profiles created', 10000, 150);
  await waitFor(async () => (await mainPage.getByRole('dialog', { name: '批量新建空间' }).count()) === 0, 'batch dialog closed', 5000, 100);
  const afterBatchData = await mainPage.evaluate(() => window.vela.bootstrap());
  const batchProfiles = afterBatchData.profiles.filter((p) => /^批量QA \d\d$/.test(p.name)).sort((a, b) => a.name.localeCompare(b.name));
  assert.equal(batchProfiles.length, 3);
  for (const p of batchProfiles) {
    assert.equal(p.group, '自动化组');
    assert.equal(p.fingerprint.os, 'windows');
    assert.equal(p.fingerprint.timezone, 'America/Los_Angeles');
    assert.equal(p.fingerprint.languages[0], 'en-US');
    assert.equal(p.fingerprint.geoEnabled, true);
    assert.ok(Math.abs(p.fingerprint.latitude - 34.0522) < 0.001);
    assert.ok(Math.abs(p.fingerprint.longitude + 118.2437) < 0.001);
  }
  assert.equal(new Set(batchProfiles.map((p) => p.proxyId)).size, 2, 'rotation should use both tested proxies');
  assert.equal(new Set(batchProfiles.map((p) => p.fingerprint.gpuRenderer)).size, 3, 'GPU profiles should be staggered');
  assert.equal(new Set(batchProfiles.map((p) => p.fingerprint.screenWidth + 'x' + p.fingerprint.screenHeight)).size, 3);
  assert.equal(new Set(batchProfiles.map((p) => p.fingerprint.cpuCores)).size, 3);
  assert.ok(afterBatchData.activities.some((a) => a.message === '已批量创建 3 个空间'));
  ok('batch creation builds distinct, proxy-matched spaces through the batch Studio UI');

  // ---- backup merge keeps credentials and creates new ids ----
  const mergeResult = await electronApp.evaluate(async () => {
    const t = globalThis.__velaTest;
    const before = t.store.getProfiles();
    const proxies = t.store.exportProxies(true);
    const source = before.find((p) => p.name.includes('试验田'));
    const res = t.store.importBackup({ format: 'vela-backup', version: 1, profiles: [{ ...source, name: '导入验证环境' }], proxies: proxies.map((p) => ({ ...p, name: '导入代理' })) });
    const after = t.store.getProfiles();
    const importedProxy = t.store.getProxies().find((p) => p.name === '导入代理');
    const importedProfile = after.find((p) => p.name === '导入验证环境');
    return { res, beforeCount: before.length, afterCount: after.length, hasImportedProxy: Boolean(importedProxy), importedProxyLinked: Boolean(importedProfile && importedProxy && importedProfile.proxyId === importedProxy.id), secretPreserved: Boolean(importedProxy && t.store.getProxySecret(importedProxy.id) === 'proxy-pass'), differentId: Boolean(importedProfile && importedProfile.id !== source.id) };
  });
  assert.equal(mergeResult.res.profiles, 1);
  assert.ok(mergeResult.res.proxies >= 1);
  assert.equal(mergeResult.afterCount, mergeResult.beforeCount + 1);
  assert.equal(mergeResult.importedProxyLinked, true);
  assert.equal(mergeResult.secretPreserved, true);
  assert.equal(mergeResult.differentId, true);
  ok('backup import merges data with new ids and preserves proxy credentials');

  // ---- theme switch flows to renderer and browser chrome ----
  await mainPage.evaluate(() => window.vela.settings.update({ theme: 'light' }));
  await waitFor(async () => (await chromeUs.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'chrome theme update', 8000, 200);
  await waitFor(async () => (await mainPage.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'main theme update', 8000, 200);
  await mainPage.evaluate(() => window.vela.settings.update({ theme: 'dark' }));
  await waitFor(async () => (await mainPage.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'main theme back to dark', 8000, 200);
  ok('dark/light theme switch propagates to main UI and open browser windows');

  // ---- window closure updates running ids ----
  await chromeEu.close();
  await waitFor(async () => !(await mainPage.evaluate(() => window.vela.bootstrap())).runningIds.includes(eu.id), 'EU window closed state', 10000, 200);
  ok('closing a browser window updates running environments and activity log');

  // ---- close all remaining environments through the dashboard control + confirm dialog ----
  const remainingRunning = (await mainPage.evaluate(() => window.vela.bootstrap())).runningIds.length;
  assert.ok(remainingRunning >= 2, 'expected multiple running environments before close-all');
  await mainPage.getByRole('button', { name: '全部关闭' }).first().click();
  const confirmDialog = mainPage.getByRole('dialog');
  await confirmDialog.waitFor({ state: 'visible', timeout: 5000 });
  assert.ok((await confirmDialog.innerText()).includes('关闭全部运行空间'));
  await confirmDialog.getByRole('button', { name: '全部关闭' }).click();
  await waitFor(async () => (await mainPage.evaluate(() => window.vela.bootstrap())).runningIds.length === 0, 'close-all running environments', 15000, 200);
  const afterCloseAll = await mainPage.evaluate(() => window.vela.bootstrap());
  assert.ok(afterCloseAll.activities.some((a) => a.message.includes('关闭全部运行中的空间')));
  ok('close-all control closes every running environment after confirmation');

  console.log('\n✓ E2E passed: ' + passed + ' checks');
} catch (error) {
  console.error('\n✗ E2E failed:', error && error.stack ? error.stack : error);
  if (stderrLog) console.error('--- app output (tail) ---\n' + stderrLog.split('\n').slice(-40).join('\n'));
  process.exitCode = 1;
} finally {
  try { if (electronApp) await electronApp.close(); } catch { /* ignore */ }
  try { await server.close(); } catch { /* ignore */ }
  try { await proxy.close(); } catch { /* ignore */ }
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
}
