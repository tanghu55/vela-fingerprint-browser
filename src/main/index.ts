import { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Menu, session } from 'electron';
import type { MenuItemConstructorOptions, OpenDialogOptions, SaveDialogOptions } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import type {
  AppInfo, AppSettings, BatchCreateOptions, BootstrapData, ProfileInput, ProxyCheckResult, ProxyInput, UpdateStatus
} from '../shared/types';
import { APP_REPO_URL, OS_LABELS } from '../shared/presets';
import { Store } from './store';
import { BrowserManager } from './browser';
import { UpdateManager } from './updater';
import { BackupError, decryptBackup, encryptBackup, isEncryptedEnvelope } from './backup';
import { testProxyConnection } from './proxy';

app.setName('Vela');
const dataDirArg = process.argv.find((arg) => arg.startsWith('--vela-data-dir='));
if (dataDirArg && dataDirArg.length > '--vela-data-dir='.length) {
  app.setPath('userData', path.resolve(dataDirArg.slice('--vela-data-dir='.length)));
} else if (process.env.VELA_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.VELA_DATA_DIR));
} else if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Vela'));
} else if (app.getVersion().includes('-atlas')) {
  // Atlas preview builds keep their own data directory so the stable app stays untouched.
  app.setPath('userData', path.join(app.getPath('appData'), 'Vela Atlas Preview'));
}
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

const gotLock = app.requestSingleInstanceLock();
let mainWindow: BrowserWindow | null = null;
let store: Store;
let manager: BrowserManager;
let updater: UpdateManager;
let themeTimer: NodeJS.Timeout | null = null;
let pendingImport: { filePath: string; parsed: unknown } | null = null;
let justUpdatedTo: string | undefined;
let isQuitting = false;

function appInfo(): AppInfo {
  return {
    version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    node: process.versions.node, platform: process.platform, arch: process.arch, repoUrl: APP_REPO_URL,
    isPackaged: app.isPackaged, dataDir: store.dataDir,
    ...(justUpdatedTo ? { justUpdatedTo } : {})
  };
}

function bootstrapData(): BootstrapData {
  return {
    profiles: store.getProfiles(), proxies: store.getProxies(), activities: store.getActivities(),
    settings: store.getSettings(), updateStatus: updater.getStatus(), appInfo: appInfo(), runningIds: manager.getRunningIds()
  };
}

function broadcastData(): void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    try { mainWindow.webContents.send('app:dataChanged', bootstrapData()); } catch { /* ignore */ }
  }
}

function broadcastUpdate(status: UpdateStatus): void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    try { mainWindow.webContents.send('update:status', status); } catch { /* ignore */ }
  }
}

function scheduleThemeSync(): void {
  if (themeTimer) clearTimeout(themeTimer);
  themeTimer = setTimeout(() => {
    themeTimer = null;
    const resolved = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    if (mainWindow && !mainWindow.isDestroyed()) {
      try { mainWindow.setBackgroundColor(resolved === 'dark' ? '#080b11' : '#f1f4f8'); } catch { /* ignore */ }
    }
    manager?.broadcastTheme();
    broadcastData();
  }, 70);
}

async function createMainWindow(): Promise<void> {
  if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); return; }
  const resolved = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  const win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 1080, minHeight: 700, center: true,
    title: 'Vela', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 },
    backgroundColor: resolved === 'dark' ? '#080b11' : '#f1f4f8', show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-chrome.cjs'), contextIsolation: true, sandbox: true,
      nodeIntegration: false, spellcheck: false
    }
  });
  mainWindow = win;
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url).catch(() => undefined);
    }
  });
  await win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (!win.isDestroyed()) { win.show(); win.focus(); }
}

async function runMenuUpdateCheck(): Promise<void> {
  await createMainWindow();
  const status = await updater.check(true);
  let message = 'Vela 更新';
  let detail = '';
  if (status.state === 'available') {
    message = '发现新版本 v' + status.latestVersion;
    detail = '请在主窗口左下角的更新卡片中打开更新中心，下载并安装新版本。';
  } else if (status.state === 'not-available') {
    message = '当前已是最新版本';
    detail = 'Vela v' + status.currentVersion + ' 已是稳定频道的最新版本。';
  } else if (status.state === 'error') {
    message = '检查更新失败';
    detail = status.error || '请稍后重试';
  } else {
    message = '更新状态';
    detail = '当前状态：' + status.state;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    await dialog.showMessageBox(mainWindow, { type: status.state === 'error' ? 'warning' : 'info', title: 'Vela 更新', message, detail, buttons: ['好的'] });
  }
}

function installMenu(): void {
  const template: MenuItemConstructorOptions[] = [];
  if (process.platform === 'darwin') {
    template.push({
      label: 'Vela',
      submenu: [
        { role: 'about', label: '关于 Vela' },
        { label: '检查更新…', click: () => { void runMenuUpdateCheck(); } },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 Vela' }, { role: 'hideOthers', label: '隐藏其他' }, { role: 'unhide', label: '全部显示' },
        { type: 'separator' }, { role: 'quit', label: '退出 Vela' }
      ]
    });
  }
  template.push(
    { label: '编辑', submenu: [
      { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' }, { type: 'separator' },
      { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' }, { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' }
    ] },
    { label: '窗口', submenu: [
      { role: 'minimize', label: '最小化' }, { role: 'zoom', label: '缩放' }, { role: 'close', label: '关闭窗口' }
    ] },
    { label: '帮助', submenu: [
      { label: 'GitHub 项目主页', click: () => { void shell.openExternal(APP_REPO_URL).catch(() => undefined); } },
      { label: '报告问题', click: () => { void shell.openExternal(APP_REPO_URL + '/issues').catch(() => undefined); } }
    ] }
  );
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', () => bootstrapData());
  ipcMain.handle('profiles:save', async (_event, input: ProfileInput) => {
    if (!input || typeof input !== 'object') throw new Error('空间配置无效');
    const profile = store.saveProfile(input);
    if (manager.isRunning(profile.id)) await manager.refreshProfile(profile.id, { reloadTabs: true });
    broadcastData();
    return profile;
  });
  ipcMain.handle('profiles:remove', async (_event, id: string) => {
    await manager.closeProfileWindow(id);
    store.removeProfile(id);
    manager.cleanupProfileArtifacts(id);
    broadcastData();
  });
  ipcMain.handle('profiles:clone', (_event, id: string) => {
    const copy = store.cloneProfile(id);
    broadcastData();
    return copy;
  });
  ipcMain.handle('profiles:launch', async (_event, id: string, options?: { diagnostic?: boolean }) => {
    const result = await manager.launch(id, options || {});
    broadcastData();
    return result;
  });
  ipcMain.handle('profiles:createBatch', async (_event, options: BatchCreateOptions) => {
    const result = store.createProfilesBatch(options);
    broadcastData();
    return result;
  });
  ipcMain.handle('profiles:closeAll', async () => {
    const closed = await manager.closeAll();
    if (closed > 0) store.addActivity('close', '已关闭全部运行中的空间', '共关闭 ' + closed + ' 个浏览窗口');
    broadcastData();
    return { closed };
  });
  ipcMain.handle('profiles:clearData', async (_event, id: string) => {
    await manager.clearBrowsingData(id);
    broadcastData();
  });

  ipcMain.handle('proxies:save', async (_event, input: ProxyInput) => {
    const saved = store.saveProxy(input);
    await manager.refreshProfilesUsingProxy(saved.id);
    broadcastData();
    return saved;
  });
  ipcMain.handle('proxies:remove', async (_event, id: string) => {
    const affected = store.getProfiles().filter((p) => p.proxyId === id).map((p) => p.id);
    store.removeProxy(id);
    for (const pid of affected) if (manager.isRunning(pid)) await manager.refreshProfile(pid);
    broadcastData();
  });
  ipcMain.handle('proxies:test', async (_event, input: ProxyInput): Promise<ProxyCheckResult> => {
    if (!input || typeof input !== 'object') return { ok: false, error: '代理配置无效', checkedAt: new Date().toISOString() };
    let host = String(input.host || '').trim();
    const scheme = host.indexOf('://');
    if (scheme >= 0) host = host.slice(scheme + 3);
    const slash = host.indexOf('/');
    if (slash >= 0) host = host.slice(0, slash);
    const password = store.resolveProxyPassword(input);
    const result = await testProxyConnection({
      protocol: input.protocol, host, port: Math.round(Number(input.port)), username: input.username || '', password
    });
    if (input.id && store.getProxies().some((p) => p.id === input.id)) {
      store.setProxyCheck(input.id, result);
      broadcastData();
    }
    return result;
  });

  ipcMain.handle('activity:clear', () => { store.clearActivities(); broadcastData(); });
  ipcMain.handle('settings:update', (_event, patch: Partial<AppSettings>) => {
    const beforeTheme = store.getSettings().theme;
    const settings = store.updateSettings(patch || {});
    if (settings.theme !== beforeTheme || nativeTheme.themeSource !== settings.theme) {
      nativeTheme.themeSource = settings.theme;
      scheduleThemeSync();
    } else {
      broadcastData();
    }
    return settings;
  });
  ipcMain.handle('dialogs:chooseDirectory', async () => {
    const options: OpenDialogOptions = { title: '选择未打包的浏览器扩展目录', properties: ['openDirectory', 'createDirectory'] };
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    return { canceled: result.canceled, ...(result.filePaths[0] ? { path: result.filePaths[0] } : {}) };
  });

  ipcMain.handle('backup:export', async (_event, options: { password?: string }) => {
    const password = typeof options?.password === 'string' ? options.password : '';
    const d = new Date();
    const stamp = String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const defaultPath = path.join(app.getPath('documents'), 'Vela-备份-' + stamp + (password ? '.vela' : '.vela.json'));
    const dialogOptions: SaveDialogOptions = {
      title: '导出 Vela 备份', defaultPath,
      filters: password ? [{ name: 'Vela 加密备份', extensions: ['vela'] }] : [{ name: 'Vela JSON 备份', extensions: ['json'] }]
    };
    const result = mainWindow ? await dialog.showSaveDialog(mainWindow, dialogOptions) : await dialog.showSaveDialog(dialogOptions);
    if (result.canceled || !result.filePath) return { canceled: true };
    const payload = {
      format: 'vela-backup', version: 1, exportedAt: new Date().toISOString(), appVersion: app.getVersion(),
      profiles: store.getProfiles(), proxies: store.exportProxies(Boolean(password))
    };
    const output = password ? encryptBackup(payload, password) : payload;
    fs.writeFileSync(result.filePath, JSON.stringify(output, null, 2), { encoding: 'utf8', mode: 0o600 });
    store.addActivity('export', '已导出 Vela 备份', (password ? 'AES-256-GCM 加密备份' : '普通备份（不含代理密码）') + ' · ' + path.basename(result.filePath));
    broadcastData();
    return { canceled: false, filePath: result.filePath, encrypted: Boolean(password) };
  });

  ipcMain.handle('backup:import', async (_event, options: { password?: string }) => {
    const password = typeof options?.password === 'string' ? options.password : undefined;
    if (!pendingImport || password === undefined) {
      const dialogOptions: OpenDialogOptions = { title: '导入 Vela 备份', properties: ['openFile'], filters: [{ name: 'Vela 备份', extensions: ['vela', 'json'] }, { name: '所有文件', extensions: ['*'] }] };
      const result = mainWindow ? await dialog.showOpenDialog(mainWindow, dialogOptions) : await dialog.showOpenDialog(dialogOptions);
      if (result.canceled || !result.filePaths[0]) { pendingImport = null; return { ok: false, code: 'CANCELED' }; }
      try {
        const stat = fs.statSync(result.filePaths[0]);
        if (stat.size > 30 * 1024 * 1024) return { ok: false, code: 'INVALID_FILE', message: '备份文件过大（超过 30 MB）' };
        pendingImport = { filePath: result.filePaths[0], parsed: JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) };
      } catch {
        pendingImport = null;
        return { ok: false, code: 'INVALID_FILE', message: '无法读取备份文件，请确认它是有效的 Vela 备份' };
      }
    }
    let data: unknown = pendingImport.parsed;
    if (isEncryptedEnvelope(data)) {
      if (!password) return { ok: false, code: 'PASSWORD_REQUIRED', message: '此备份已加密，请输入导出时设置的密码' };
      try { data = decryptBackup(data, password); } catch (error) {
        if (error instanceof BackupError) return { ok: false, code: 'INVALID_PASSWORD', message: error.message };
        return { ok: false, code: 'ERROR', message: '解密备份失败' };
      }
    }
    if (!data || typeof data !== 'object' || (!Array.isArray((data as { profiles?: unknown }).profiles) && !Array.isArray((data as { proxies?: unknown }).proxies))) {
      pendingImport = null;
      return { ok: false, code: 'INVALID_FILE', message: '备份内容格式无法识别' };
    }
    try {
      const imported = store.importBackup(data);
      pendingImport = null;
      broadcastData();
      return { ok: true, imported: imported.profiles + imported.proxies, message: '已导入 ' + imported.profiles + ' 个空间与 ' + imported.proxies + ' 个代理节点' };
    } catch (error) {
      pendingImport = null;
      return { ok: false, code: 'ERROR', message: error instanceof Error ? error.message : '导入失败' };
    }
  });

  ipcMain.handle('data:openDir', async () => { const error = await shell.openPath(store.dataDir); if (error) throw new Error(error); });
  ipcMain.handle('app:openExternal', async (_event, url: string) => {
    if (typeof url !== 'string' || !(url.startsWith('https://') || url.startsWith('http://'))) throw new Error('仅允许打开 HTTP/HTTPS 链接');
    await shell.openExternal(url);
  });

  ipcMain.handle('updates:getStatus', () => updater.getStatus());
  ipcMain.handle('updates:check', async () => { const status = await updater.check(true); broadcastData(); return status; });
  ipcMain.handle('updates:download', async () => await updater.download());
  ipcMain.handle('updates:install', () => updater.install());

  const contextOf = (event: Electron.IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const ctx = win ? manager.getContext(win.id) : undefined;
    if (!ctx || ctx.closed) throw new Error('浏览器窗口不存在或已关闭');
    return ctx;
  };
  ipcMain.handle('browser:init', (event) => manager.getInitData(contextOf(event)));
  ipcMain.handle('browser:newTab', async (event, url?: string) => { await manager.newTabForContext(contextOf(event), url); });
  ipcMain.handle('browser:activateTab', async (event, tabId: string) => { await manager.activateTab(contextOf(event), tabId); });
  ipcMain.handle('browser:closeTab', async (event, tabId: string) => { await manager.closeTab(contextOf(event), tabId); });
  ipcMain.handle('browser:navigate', async (event, input: string) => { await manager.navigate(contextOf(event), String(input || '')); });
  ipcMain.handle('browser:back', (event) => { manager.goBack(contextOf(event)); });
  ipcMain.handle('browser:forward', (event) => { manager.goForward(contextOf(event)); });
  ipcMain.handle('browser:reload', async (event, hard?: boolean) => { await manager.reload(contextOf(event), Boolean(hard)); });
  ipcMain.handle('browser:stop', (event) => { manager.stop(contextOf(event)); });
  ipcMain.handle('browser:home', async (event) => { await manager.home(contextOf(event)); });
  ipcMain.handle('browser:openDiagnostic', async (event) => { await manager.openDiagnostic(contextOf(event)); });
  ipcMain.handle('browser:showSpaces', (event) => manager.showSpaces(contextOf(event)));
  ipcMain.handle('browser:showMenu', (event) => { manager.showBrowserMenu(contextOf(event)); });
  ipcMain.handle('browser:clearData', async (event) => { const ctx = contextOf(event); await manager.clearBrowsingData(ctx.profileId, ctx); });
  ipcMain.handle('browser:closeWindow', (event) => { const ctx = contextOf(event); try { ctx.win.close(); } catch { /* ignore */ } });
}

async function start(): Promise<void> {
  store = new Store(app.getPath('userData'));
  nativeTheme.themeSource = store.getSettings().theme;
  app.setAboutPanelOptions({ applicationName: 'Vela', applicationVersion: app.getVersion(), version: app.getVersion(), copyright: '© 2026 tanghu55 · 星帆指纹浏览器', credits: '为多账号隔离与隐私保护而生的原创 macOS 桌面应用' });

  const updatedArg = process.argv.find((arg) => arg.startsWith('--updated-to='));
  if (updatedArg) {
    const version = updatedArg.slice('--updated-to='.length).trim();
    if (version) {
      justUpdatedTo = version;
      store.updateSettings({ installedNotice: version });
      store.addActivity('update-app', 'Vela 已更新至 v' + version, '安装包已通过 SHA-256 校验并完成替换');
      console.log('[update] running updated version', version);
    }
  }

  manager = new BrowserManager({ store, onChanged: () => { broadcastData(); }, onExternal: (url) => { void shell.openExternal(url).catch(() => undefined); } });
  updater = new UpdateManager({
    currentVersion: app.getVersion(), dataDir: store.dataDir,
    onStatus: (status) => broadcastUpdate(status),
    getAutoCheck: () => store.getSettings().autoCheckUpdates,
    onChecked: (status) => { store.updateSettings({ lastUpdateCheckAt: status.checkedAt || new Date().toISOString() }); broadcastData(); }
  });

  registerIpc();
  installMenu();
  nativeTheme.on('updated', () => scheduleThemeSync());
  await createMainWindow();
  scheduleThemeSync();
  updater.scheduleAutoCheck();

  if (process.env.VELA_UPDATE_AUTOTEST === '1') {
    const logFile = path.join(store.dataDir, 'update-autotest.log');
    const log = (phase: string, data: Record<string, unknown>) => {
      try { fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), phase, ...data }) + '\n'); } catch { /* ignore */ }
    };
    log('start', { version: app.getVersion(), isPackaged: app.isPackaged });
    const timer = setTimeout(async () => {
      try {
        const checked = await updater.check(true);
        log('checked', { state: checked.state, latestVersion: checked.latestVersion, error: checked.error });
        if (checked.state !== 'available') return;
        const downloaded = await updater.download();
        log('downloaded', { state: downloaded.state, progress: downloaded.progress, error: downloaded.error });
        if (downloaded.state !== 'downloaded') return;
        const result = updater.install();
        log('install', result as unknown as Record<string, unknown>);
      } catch (error) {
        log('error', { message: error instanceof Error ? error.message : String(error) });
      }
    }, 2500);
    timer.unref?.();
  }

  if (process.env.VELA_E2E === '1') {
    (globalThis as Record<string, unknown>).__velaTest = {
      manager, store, updater,
      getMainWindow: () => mainWindow,
      bootstrapData,
      getAppInfo: () => appInfo()
    };
  }
}

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
    else if (app.isReady()) void createMainWindow();
  });
  app.whenReady().then(() => start()).catch((error) => {
    console.error('[startup] fatal error:', error);
    dialog.showErrorBox('Vela 启动失败', error instanceof Error ? error.message : String(error));
    app.quit();
  });
  app.on('activate', () => { if (app.isReady() && !mainWindow) void createMainWindow(); });
  app.on('before-quit', () => { isQuitting = true; if (manager) manager.setQuitting(true); if (updater) updater.dispose(); if (themeTimer) clearTimeout(themeTimer); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('web-contents-created', (_event, contents) => { contents.on('will-attach-webview', (event) => event.preventDefault()); });
}
