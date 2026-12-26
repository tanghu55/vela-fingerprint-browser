// Offline smoke test for the browser shell, using only disposable profiles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'test-results', 'spaces');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-spaces-'));
const env = { ...process.env, VELA_DATA_DIR: dir, VELA_E2E: '1', VELA_DISABLE_UPDATE: '1' };
delete env.ELECTRON_RUN_AS_NODE;
fs.mkdirSync(out, { recursive: true });
let app;
async function until(read) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const result = await read();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for ' + read);
}
const windowFor = (file, except) => until(() => app.windows().find(p => p !== except && p.url().includes('/' + file + '.html')));
try {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 25000 });
  const main = await app.firstWindow();
  await main.waitForSelector('.app-shell');
  const [a, b] = await main.evaluate(async () => (await window.vela.bootstrap()).profiles);
  await main.evaluate(id => window.vela.profiles.launch(id), a.id);
  const shell = await windowFor('browser');
  const tab = await windowFor('newtab');
  await shell.getByRole('button', { name: '切换空间，当前为' + a.name }).waitFor();
  for (const theme of ['light', 'dark']) {
    await main.evaluate(theme => window.vela.settings.update({theme}), theme);
    await until(() => tab.url().includes('theme=' + theme));
    await tab.waitForSelector('.search__input');
    await tab.evaluate(async () => {await document.fonts.ready; await Promise.all(document.getAnimations().map(a => a.finished.catch(()=>{})));});
    assert.equal(await tab.locator('.site').count(), 8);
    assert.equal(await tab.evaluate(() => document.body.scrollHeight <= innerHeight && document.body.scrollWidth <= innerWidth), true);
    assert.equal(await shell.locator('.chrome').evaluate(el => el.offsetHeight), 98);
    await shell.screenshot({path:path.join(out, theme+'-toolbar.png'), clip:{x:0,y:0,width:await shell.evaluate(()=>innerWidth),height:98},scale:'css'});
    await tab.screenshot({path:path.join(out, theme+'-start.png'),scale:'css'});
  }
  await tab.getByRole('button', {name: '纯色背景'}).click();
  assert.equal(await tab.locator('.tide').count(), 0);
  await tab.reload();
  await tab.getByRole('button', {name: '流光背景'}).waitFor();
  await tab.getByRole('button', {name: '流光背景'}).click();
  await tab.locator('.tide').waitFor({state:'attached'});
  await tab.locator('.engine-btn').click();
  await tab.getByRole('option',{name:/DuckDuckGo/}).click();
  await tab.locator('.search__input').fill('未提交的搜索');
  await tab.getByText('使用 DuckDuckGo 搜索').waitFor();
  // Retain the menu built by Electron and exercise its actual click handlers without OS input.
  await app.evaluate(({Menu}) => {
    Menu.prototype.popup = function () { globalThis.__spacesMenu = this; };
  });
  async function choose(win, name) {
    await app.evaluate(() => {globalThis.__spacesMenu=null;});
    await win.locator('.env-chip').click();
    await until(() => app.evaluate(() => Boolean(globalThis.__spacesMenu)));
    await app.evaluate((_e, name) => {
      const item = globalThis.__spacesMenu.items.find(i => i.label?.startsWith(name) && i.enabled);
      if (!item) throw new Error('Missing menu option: '+name);
      item.click();
    },name);
  }
  await choose(shell,b.name);
  const second = await windowFor('browser',shell);
  await second.locator('.env-chip').waitFor();
  await choose(second,a.name);
  await until(() => app.evaluate((_e,id)=>globalThis.__velaTest.manager.getWindowForProfile(id)?.isFocused(),a.id));
  assert.equal(await tab.locator('.search__input').inputValue(),'未提交的搜索');
  assert.equal(app.windows().filter(p=>p.url().includes('/browser.html')).length,2);
  await shell.getByRole('button',{name:'打开空间自检'}).click();
  await windowFor('diagnostic');
  console.log('PASS: two themes, engine picker, switching and draft retention, diagnostics');
} finally {
  if (app) await app.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
