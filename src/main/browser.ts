import { app, BrowserWindow, WebContentsView, Menu, clipboard, dialog, shell, session, nativeTheme } from 'electron';
import type { MenuItemConstructorOptions, Session, WebContents, WebContentsView as WebContentsViewType } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { BrowserInitData, BrowserState, FingerprintProfile, ProxyEndpoint, TabInfo } from '../shared/types';
import { OS_LABELS, resolveUserAgent, searchUrl } from '../shared/presets';
import { buildAcceptLanguageHeader, buildClientHintHeaders, buildFingerprintScript } from './fingerprints';
import type { Store } from './store';

export const CHROME_HEIGHT = 98;

const TRACKER_DOMAINS = [
  'doubleclick.net', 'googlesyndication.com', 'google-analytics.com', 'googletagmanager.com',
  'googleadservices.com', 'adservice.google.com', 'facebook.net', 'connect.facebook.net',
  'analytics.tiktok.com', 'hotjar.com', 'fullstory.com', 'mixpanel.com', 'segment.io',
  'segment.com', 'amplitude.com', 'clarity.ms', 'criteo.com', 'scorecardresearch.com',
  'quantserve.com', 'taboola.com', 'outbrain.com', 'adsrvr.org', 'adnxs.com',
  'amazon-adsystem.com', 'bat.bing.com', 'px.ads.linkedin.com', 'static.ads-twitter.com',
  'analytics.twitter.com', 'branch.io', 'appsflyer.com', 'adjust.com', 'yandex.ru'
];

const hookedSessions = new WeakSet<Session>();
const loadedExtensions = new Set<string>();
const debug = (...args: unknown[]): void => { if (process.env.VELA_DEBUG === '1') console.error('[vela:debug]', ...args); };

interface BrowserTab {
  id: string;
  view: WebContentsViewType;
  title: string;
  url: string;
  displayUrl: string;
  favicon?: string;
  loading: boolean;
  isNewTab: boolean;
  isDiagnostic: boolean;
  error?: string;
  attachedView: boolean;
}

interface BrowserContext {
  win: BrowserWindow;
  profileId: string;
  session: Session;
  tabs: BrowserTab[];
  activeTabId: string;
  blockedCount: number;
  emitTimer?: NodeJS.Timeout;
  closed: boolean;
  launched: boolean;
}

export interface BrowserManagerOptions {
  store: Store;
  onChanged: () => void;
  onExternal?: (url: string) => void;
}

function uniqueFilePath(dir: string, filename: string): string {
  const ext = path.extname(filename);
  const base = ext ? filename.slice(0, -ext.length) : filename;
  let candidate = path.join(dir, filename);
  let index = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, base + ' (' + index + ')' + ext);
    index++;
  }
  return candidate;
}

export class BrowserManager {
  private store: Store;
  private onChanged: () => void;
  private onExternal?: (url: string) => void;
  private contexts = new Map<number, BrowserContext>();
  private windowsByProfile = new Map<string, number>();
  private launching = new Set<string>();
  private quitting = false;

  constructor(options: BrowserManagerOptions) {
    this.store = options.store;
    this.onChanged = options.onChanged;
    this.onExternal = options.onExternal;
    const emitter = app as unknown as NodeJS.EventEmitter;
    emitter.on('login', (event: { preventDefault(): void }, webContents: WebContents | null, _details: unknown, authInfo: { isProxy: boolean }, callback: (username?: string, password?: string) => void) => {
      event.preventDefault();
      try {
        if (!authInfo.isProxy || !webContents) { callback(); return; }
        const ses = webContents.session;
        let target: BrowserContext | undefined;
        for (const ctx of this.contexts.values()) { if (ctx.session === ses) { target = ctx; break; } }
        if (!target) { callback(); return; }
        const profile = this.store.getProfile(target.profileId);
        const proxy = profile && profile.proxyId ? this.store.getProxies().find((p) => p.id === profile.proxyId) : undefined;
        if (!proxy) { callback(); return; }
        callback(proxy.username || '', this.store.getProxySecret(proxy.id));
      } catch { callback(); }
    });
  }

  setQuitting(value: boolean): void {
    this.quitting = value;
  }

  isRunning(profileId: string): boolean {
    return this.windowsByProfile.has(profileId);
  }

  getRunningIds(): string[] {
    return Array.from(this.windowsByProfile.keys());
  }

  private getResolvedTheme(): 'dark' | 'light' {
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  }

  private rendererFile(name: string): string {
    return path.join(__dirname, 'renderer', name);
  }

  private preloadFile(name: string): string {
    return path.join(__dirname, name);
  }

  getProfileSession(profileId: string): Session {
    return session.fromPartition('persist:vela-' + profileId);
  }

  getContext(windowId: number): BrowserContext | undefined {
    return this.contexts.get(windowId);
  }

  getContextByWindow(windowId: number): BrowserContext | undefined {
    return this.contexts.get(windowId);
  }

  getContextBySender(webContents: WebContents): BrowserContext | undefined {
    const win = BrowserWindow.fromWebContents(webContents);
    return win ? this.contexts.get(win.id) : undefined;
  }

  private findContextByProfile(profileId: string): BrowserContext | undefined {
    const wid = this.windowsByProfile.get(profileId);
    return wid ? this.contexts.get(wid) : undefined;
  }

  private activeTab(ctx: BrowserContext): BrowserTab | undefined {
    return ctx.tabs.find((t) => t.id === ctx.activeTabId) || ctx.tabs[0];
  }

  private setHeader(headers: Record<string, string | string[]>, name: string, value: string): void {
    const lower = name.toLowerCase();
    for (const key of Object.keys(headers)) if (key.toLowerCase() === lower) delete headers[key];
    headers[name] = value;
  }

  private deleteHeader(headers: Record<string, string | string[]>, name: string): void {
    const lower = name.toLowerCase();
    for (const key of Object.keys(headers)) if (key.toLowerCase() === lower) delete headers[key];
  }

  private isTrackerUrl(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return TRACKER_DOMAINS.some((domain) => host === domain || host.endsWith('.' + domain));
    } catch { return false; }
  }

  private installSessionHooks(ses: Session, profileId: string): void {
    if (hookedSessions.has(ses)) return;
    hookedSessions.add(ses);
    // Per-session request config cache: avoids cloning the profile and rebuilding Client Hints
    // for every subresource request. It refreshes whenever the profile is saved (updatedAt changes).
    const requestCache: { updatedAt: string; blockTrackers: boolean; dnt: boolean; headers: Record<string, string> } = {
      updatedAt: '', blockTrackers: true, dnt: false, headers: {}
    };
    const getRequestConfig = () => {
      const profile = this.store.peekProfile(profileId);
      if (!profile) return null;
      if (requestCache.updatedAt !== profile.updatedAt || !requestCache.headers['User-Agent']) {
        requestCache.updatedAt = profile.updatedAt;
        requestCache.blockTrackers = profile.fingerprint.blockTrackers;
        requestCache.dnt = profile.fingerprint.doNotTrack;
        requestCache.headers = buildClientHintHeaders(profile);
      }
      return requestCache;
    };
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const config = getRequestConfig();
      const ctx = this.findContextByProfile(profileId);
      if (config && config.blockTrackers && ctx && this.isTrackerUrl(details.url)) {
        ctx.blockedCount++;
        this.queueEmit(ctx);
        callback({ cancel: true });
        return;
      }
      callback({});
    });
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const config = getRequestConfig();
      if (!config) { callback({ requestHeaders: details.requestHeaders }); return; }
      const headers: Record<string, string | string[]> = { ...details.requestHeaders };
      for (const [name, value] of Object.entries(config.headers)) this.setHeader(headers, name, value);
      if (!config.dnt) this.deleteHeader(headers, 'DNT');
      callback({ requestHeaders: headers });
    });
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      const profile = this.store.peekProfile(profileId);
      if (permission === 'geolocation') { callback(Boolean(profile && profile.fingerprint.geoEnabled)); return; }
      if (permission === 'fullscreen' || permission === 'clipboard-sanitized-write' || permission === 'pointerLock') { callback(true); return; }
      callback(false);
    });
    ses.setPermissionCheckHandler((_wc, permission) => {
      const profile = this.store.peekProfile(profileId);
      if (permission === 'geolocation') return Boolean(profile && profile.fingerprint.geoEnabled);
      return permission === 'fullscreen' || permission === 'clipboard-sanitized-write' || permission === 'pointerLock';
    });
    ses.on('will-download', (_event, item) => {
      try {
        const dir = app.getPath('downloads');
        fs.mkdirSync(dir, { recursive: true });
        const filename = item.getFilename() || 'download';
        item.setSavePath(uniqueFilePath(dir, filename));
      } catch { /* allow default behavior */ }
    });
  }

  private preloadPathFor(profileId: string): string {
    const dir = path.join(this.store.dataDir, 'preloads');
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'profile-' + profileId + '.cjs');
  }

  private writeFingerprintPreload(profile: FingerprintProfile): string {
    const file = this.preloadPathFor(profile.id);
    const source = '// Vela fingerprint preload - generated per environment. Do not edit.\n' + buildFingerprintScript(profile) + '\n';
    fs.writeFileSync(file, source, { encoding: 'utf8', mode: 0o600 });
    return file;
  }

  cleanupProfileArtifacts(profileId: string): void {
    try { const file = this.preloadPathFor(profileId); if (fs.existsSync(file)) fs.unlinkSync(file); } catch { /* ignore */ }
  }

  private async applyNetworkConfig(profile: FingerprintProfile, ses: Session): Promise<void> {
    const proxy: ProxyEndpoint | undefined = profile.proxyId ? this.store.getProxies().find((p) => p.id === profile.proxyId) : undefined;
    if (proxy) {
      const host = proxy.host.includes(':') && !proxy.host.startsWith('[') ? '[' + proxy.host + ']' : proxy.host;
      await ses.setProxy({ proxyRules: proxy.protocol + '://' + host + ':' + proxy.port, proxyBypassRules: 'localhost,127.0.0.1,<local>' });
    } else {
      await ses.setProxy({ mode: 'direct' });
    }
    try { ses.setUserAgent(resolveUserAgent(profile.fingerprint), buildAcceptLanguageHeader(profile.fingerprint.languages)); } catch { /* ignore */ }
    // WebRTC IP handling is applied on each WebContents (see applyWebRtcPolicy).
  }

  private async loadExtensions(profile: FingerprintProfile, ses: Session): Promise<void> {
    for (const dir of profile.extensions || []) {
      const key = profile.id + '|' + dir;
      if (loadedExtensions.has(key)) continue;
      try {
        if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue;
        await ses.loadExtension(dir, { allowFileAccess: true });
        loadedExtensions.add(key);
      } catch (error) {
        console.warn('[browser] loadExtension failed:', dir, error);
      }
    }
  }

  private buildState(ctx: BrowserContext): BrowserState {
    const active = this.activeTab(ctx);
    const wc = active && !active.view.webContents.isDestroyed() ? active.view.webContents : undefined;
    const nav = wc ? (wc as unknown as { navigationHistory?: { canGoBack(): boolean; canGoForward(): boolean } }).navigationHistory : undefined;
    const profile = this.store.peekProfile(ctx.profileId);
    return {
      space: { name: profile?.name ?? '当前空间', colorTheme: profile?.colorTheme ?? 'aurora' },
      tabs: ctx.tabs.map((t) => this.toTabInfo(ctx, t)),
      activeTabId: ctx.activeTabId,
      theme: this.store.getSettings().theme,
      resolvedTheme: this.getResolvedTheme(),
      blockedCount: ctx.blockedCount,
      canGoBack: nav ? nav.canGoBack() : false,
      canGoForward: nav ? nav.canGoForward() : false
    };
  }

  private toTabInfo(ctx: BrowserContext, tab: BrowserTab): TabInfo {
    return {
      id: tab.id,
      title: tab.title || (tab.isNewTab ? '新标签页' : tab.isDiagnostic ? '空间自检' : '新标签页'),
      url: tab.url,
      displayUrl: tab.displayUrl,
      ...(tab.favicon ? { favicon: tab.favicon } : {}),
      loading: tab.loading,
      active: tab.id === ctx.activeTabId,
      isNewTab: tab.isNewTab,
      isDiagnostic: tab.isDiagnostic,
      ...(tab.error ? { error: tab.error } : {})
    };
  }

  private emitState(ctx: BrowserContext): void {
    if (ctx.closed || ctx.win.isDestroyed() || ctx.win.webContents.isDestroyed()) return;
    try { ctx.win.webContents.send('browser:state', this.buildState(ctx)); } catch { /* window is going away */ }
  }

  private queueEmit(ctx: BrowserContext): void {
    if (ctx.closed || ctx.emitTimer) return;
    ctx.emitTimer = setTimeout(() => { ctx.emitTimer = undefined; this.emitState(ctx); }, 80);
  }

  private layout(ctx: BrowserContext): void {
    if (ctx.closed || ctx.win.isDestroyed()) return;
    const bounds = ctx.win.getContentBounds();
    const area = { x: 0, y: CHROME_HEIGHT, width: bounds.width, height: Math.max(0, bounds.height - CHROME_HEIGHT) };
    for (const tab of ctx.tabs) {
      if (!tab.attachedView) continue;
      try { tab.view.setBounds(area); } catch { /* ignore */ }
    }
  }

  private attachActiveView(ctx: BrowserContext): void {
    if (ctx.closed || ctx.win.isDestroyed()) return;
    const active = this.activeTab(ctx);
    for (const tab of ctx.tabs) {
      if (!tab.attachedView) {
        try { ctx.win.contentView.addChildView(tab.view); tab.attachedView = true; } catch { /* ignore */ }
      }
      try { tab.view.setVisible(tab.id === active?.id && !tab.error); } catch { /* ignore */ }
    }
    this.layout(ctx);
  }

  private activateTabSync(ctx: BrowserContext, id: string): void {
    const tab = ctx.tabs.find((t) => t.id === id);
    if (!tab) return;
    ctx.activeTabId = id;
    this.attachActiveView(ctx);
    this.updateWindowTitle(ctx);
    this.emitState(ctx);
  }

  private updateWindowTitle(ctx: BrowserContext): void {
    if (ctx.closed || ctx.win.isDestroyed()) return;
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile) return;
    const active = this.activeTab(ctx);
    const title = active && !active.isNewTab && !active.isDiagnostic && active.title ? active.title : '新标签页';
    try { ctx.win.setTitle(title + ' — ' + profile.name + ' · Vela'); } catch { /* ignore */ }
  }

  private newtabUrlBase(): string {
    return pathToFileURL(this.rendererFile('newtab.html')).toString();
  }

  private diagnosticUrlBase(): string {
    return pathToFileURL(this.rendererFile('diagnostic.html')).toString();
  }

  private syncTabUrl(ctx: BrowserContext, tab: BrowserTab, url: string): void {
    try {
      if (url.startsWith(this.newtabUrlBase())) {
        tab.isNewTab = true; tab.isDiagnostic = false; tab.url = ''; tab.displayUrl = ''; tab.title = '新标签页'; tab.favicon = undefined;
        return;
      }
      if (url.startsWith(this.diagnosticUrlBase())) {
        tab.isNewTab = false; tab.isDiagnostic = true; tab.url = 'vela://diagnostic'; tab.displayUrl = 'vela://diagnostic'; tab.title = '空间自检'; tab.favicon = undefined;
        return;
      }
    } catch { /* ignore */ }
    tab.isNewTab = false; tab.isDiagnostic = false; tab.url = url;
    tab.displayUrl = url === 'about:blank' ? '' : url;
    if (!tab.title || tab.title === '新标签页' || tab.title === '空间自检') tab.title = this.hostOf(url);
  }

  private hostOf(url: string): string {
    try { return new URL(url).hostname.replace(/^www\./, '') || '新标签页'; } catch { return '新标签页'; }
  }

  private describeLoadError(code: number, description: string, url: string): string {
    const map: Record<number, string> = {
      [-105]: '找不到服务器，请检查网址是否正确',
      [-106]: '网络连接已断开，请检查网络后重试',
      [-102]: '服务器拒绝连接',
      [-7]: '连接超时，请稍后重试',
      [-118]: '连接超时，请稍后重试',
      [-101]: '连接被服务器重置',
      [-109]: '无法访问该地址',
      [-300]: '网址无效或不受支持',
      [-501]: '不支持的页面内容'
    };
    const base = map[code] || description || '页面加载失败';
    return base + '（' + (description || 'ERR_' + code) + '）';
  }

  private handleLoadFailure(ctx: BrowserContext, tab: BrowserTab, code: number, description: string, url: string): void {
    if (code === -3) return;
    tab.loading = false;
    tab.error = this.describeLoadError(code, description, url);
    if (tab === this.activeTab(ctx)) {
      try { (tab.view as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(false); } catch { /* ignore */ }
    }
    this.emitState(ctx);
  }

  private applyWebRtcPolicy(profile: FingerprintProfile, tab: BrowserTab): void {
    try {
      tab.view.webContents.setWebRTCIPHandlingPolicy(profile.fingerprint.webrtcMode === 'real' ? 'default' : 'disable_non_proxied_udp');
    } catch { /* ignore */ }
  }

  private async loadTarget(ctx: BrowserContext, tab: BrowserTab, target: string, focus = false): Promise<void> {
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile || tab.view.webContents.isDestroyed()) return;
    const wc = tab.view.webContents;
    const isActive = this.activeTab(ctx) === tab;
    tab.error = undefined; tab.favicon = undefined; tab.loading = true;
    try { tab.view.setVisible(isActive); } catch { /* ignore */ }
    try {
      if (target === '__newtab__') {
        tab.isNewTab = true; tab.isDiagnostic = false; tab.url = ''; tab.displayUrl = ''; tab.title = '新标签页';
        this.emitState(ctx);
        await wc.loadFile(this.rendererFile('newtab.html'), { query: {
          name: profile.name, theme: this.getResolvedTheme(), color: profile.colorTheme, engine: profile.searchEngine,
          os: profile.fingerprint.os, tz: profile.fingerprint.timezone, lang: profile.fingerprint.languages[0] || '',
          webrtc: profile.fingerprint.webrtcMode, proxy: profile.proxyId ? '1' : '0',
          seed: (profile.seed || '').slice(0, 6), chrome: profile.fingerprint.chromeVersion
        } });
      } else if (target === '__diagnostic__') {
        tab.isNewTab = false; tab.isDiagnostic = true; tab.url = 'vela://diagnostic'; tab.displayUrl = 'vela://diagnostic'; tab.title = '空间自检';
        this.emitState(ctx);
        await wc.loadFile(this.rendererFile('diagnostic.html'), { query: { name: profile.name, theme: this.getResolvedTheme() } });
      } else {
        tab.isNewTab = false; tab.isDiagnostic = false; tab.url = target; tab.displayUrl = target; tab.title = this.hostOf(target);
        this.emitState(ctx);
        try { await wc.loadURL(target); } catch (error) {
          const code = (error as { errno?: number; code?: string }).errno;
          const message = error instanceof Error ? error.message : String(error);
          if (message.includes('ERR_ABORTED') || code === -3) return;
          if (!tab.error) this.handleLoadFailure(ctx, tab, typeof code === 'number' ? code : -2, message.replace('Error: ', ''), target);
        }
      }
      if (focus) { try { wc.focus(); } catch { /* ignore */ } }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('ERR_ABORTED')) this.handleLoadFailure(ctx, tab, -2, message.replace('Error: ', ''), target);
    }
  }

  private bindTabEvents(ctx: BrowserContext, tab: BrowserTab): void {
    const wc = tab.view.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) void this.createTab(ctx, url, { activate: true });
      else if (url.startsWith('mailto:')) void shell.openExternal(url).catch(() => undefined);
      return { action: 'deny' };
    });
    wc.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (tab.isNewTab || tab.isDiagnostic) return;
      tab.title = (title || '').trim() || this.hostOf(tab.url);
      this.updateWindowTitle(ctx);
      this.queueEmit(ctx);
    });
    wc.on('page-favicon-updated', (_event, favicons) => {
      if (tab.isNewTab || tab.isDiagnostic) return;
      const good = favicons.find((f) => f.startsWith('https://') || f.startsWith('http://') || f.startsWith('data:image/'));
      if (good) { tab.favicon = good; this.queueEmit(ctx); }
    });
    wc.on('did-start-navigation', (_event, url, _isInPlace, isMainFrame) => {
      if (!isMainFrame) return;
      this.syncTabUrl(ctx, tab, url);
      tab.loading = true;
      if (tab === this.activeTab(ctx)) { tab.error = undefined; try { (tab.view as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(true); } catch { /* ignore */ } }
      this.queueEmit(ctx);
    });
    wc.on('did-start-loading', () => { tab.loading = true; this.queueEmit(ctx); });
    wc.on('did-stop-loading', () => { tab.loading = false; this.queueEmit(ctx); });
    wc.on('did-navigate', (_event, url) => { this.syncTabUrl(ctx, tab, url); this.updateWindowTitle(ctx); this.queueEmit(ctx); });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => { if (isMainFrame) { this.syncTabUrl(ctx, tab, url); this.queueEmit(ctx); } });
    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      this.handleLoadFailure(ctx, tab, errorCode, errorDescription, validatedURL || tab.url);
    });
    wc.on('render-process-gone', (_event, details) => {
      tab.loading = false; tab.error = '页面进程异常退出（' + details.reason + '）';
      if (tab === this.activeTab(ctx)) { try { (tab.view as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(false); } catch { /* ignore */ } }
      this.emitState(ctx);
    });
    wc.on('context-menu', (_event, params) => {
      const items: MenuItemConstructorOptions[] = [];
      if (params.linkURL && (params.linkURL.startsWith('http://') || params.linkURL.startsWith('https://'))) {
        items.push({ label: '在新标签页中打开链接', click: () => { void this.createTab(ctx, params.linkURL, { activate: true }); } });
        items.push({ label: '复制链接地址', click: () => clipboard.writeText(params.linkURL) });
        items.push({ type: 'separator' });
      }
      if (params.isEditable) {
        items.push({ label: '撤销', role: 'undo', enabled: params.editFlags.canUndo });
        items.push({ type: 'separator' });
        items.push({ label: '剪切', role: 'cut', enabled: params.editFlags.canCut });
        items.push({ label: '复制', role: 'copy', enabled: params.editFlags.canCopy });
        items.push({ label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste });
        items.push({ label: '全选', role: 'selectAll' });
      } else if (params.selectionText) {
        items.push({ label: '复制', role: 'copy' });
        items.push({ label: '搜索所选内容', click: () => { const p = this.store.getProfile(ctx.profileId); if (p) { tab.isNewTab = false; void this.loadTarget(ctx, tab, searchUrl(p.searchEngine, params.selectionText.slice(0, 200))); } } });
      }
      if (items.length) items.push({ type: 'separator' });
      const nav = (wc as unknown as { navigationHistory?: { canGoBack(): boolean; canGoForward(): boolean } }).navigationHistory;
      items.push({ label: '后退', enabled: nav ? nav.canGoBack() : false, click: () => this.goBack(ctx) });
      items.push({ label: '前进', enabled: nav ? nav.canGoForward() : false, click: () => this.goForward(ctx) });
      items.push({ label: '重新加载', click: () => { void this.reload(ctx, false); } });
      Menu.buildFromTemplate(items).popup({ window: ctx.win });
    });
    wc.on('before-input-event', (event, input) => { if (this.handleShortcut(ctx, input)) event.preventDefault(); });
    wc.on('destroyed', () => { tab.loading = false; });
  }

  async createTab(ctx: BrowserContext, target = '__newtab__', options: { activate?: boolean; focus?: boolean } = {}): Promise<BrowserTab | undefined> {
    if (ctx.closed) return undefined;
    debug('createTab: begin', target);
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile) return undefined;
    const preloadPath = this.writeFingerprintPreload(profile);
    const tab: BrowserTab = {
      id: crypto.randomUUID(),
      view: new WebContentsView({
        webPreferences: {
          session: ctx.session,
          // The generated preload is pure, self-contained fingerprint code. Sharing the main world
          // lets it patch browser APIs before any page script runs while sandbox+noNodeIntegration
          // keep Node and Electron privileged modules out of the page's reach.
          preload: preloadPath,
          contextIsolation: false, sandbox: true, nodeIntegration: false, webSecurity: true,
          allowRunningInsecureContent: false, spellcheck: false, safeDialogs: true
        }
      }),
      title: '新标签页', url: '', displayUrl: '', loading: true, isNewTab: false, isDiagnostic: false,
      attachedView: false
    };
    this.bindTabEvents(ctx, tab);
    ctx.tabs.push(tab);
    const shouldActivate = options.activate !== false;
    if (shouldActivate || !ctx.activeTabId) ctx.activeTabId = tab.id;
    try { ctx.win.contentView.addChildView(tab.view); tab.attachedView = true; } catch { /* ignore */ }
    this.attachActiveView(ctx);
    this.applyWebRtcPolicy(profile, tab);
    await this.loadTarget(ctx, tab, target, Boolean(options.focus));
    debug('createTab: target loaded', target);
    this.updateWindowTitle(ctx);
    this.emitState(ctx);
    return tab;
  }

  async launch(profileId: string, options: { diagnostic?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
    const existingId = this.windowsByProfile.get(profileId);
    if (existingId) {
      const existing = this.contexts.get(existingId);
      if (existing && !existing.closed) {
        if (existing.win.isMinimized()) existing.win.restore();
        existing.win.show(); existing.win.focus();
        if (options.diagnostic) await this.createTab(existing, '__diagnostic__', { activate: true, focus: true });
        return { ok: true };
      }
    }
    const profile = this.store.getProfile(profileId);
    if (!profile) return { ok: false, error: '空间不存在或已被删除' };
    if (this.launching.has(profileId)) return { ok: true };
    this.launching.add(profileId);
    let ctx: BrowserContext | undefined;
    try {
      const ses = this.getProfileSession(profileId);
      debug('launch: got session', profileId);
      this.installSessionHooks(ses, profileId);
      await this.applyNetworkConfig(profile, ses);
      debug('launch: network configured');
      await this.loadExtensions(profile, ses);
      debug('launch: extensions ready');
      const resolved = this.getResolvedTheme();
      const win = new BrowserWindow({
        width: 1440, height: 920, minWidth: 1024, minHeight: 680, center: true,
        title: profile.name + ' — Vela', backgroundColor: resolved === 'dark' ? '#0b0f18' : '#ffffff',
        titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 16 }, show: false,
        webPreferences: {
          preload: this.preloadFile('preload-chrome.cjs'), contextIsolation: true, sandbox: true,
          nodeIntegration: false, spellcheck: false
        }
      });
      ctx = {
        win, profileId, session: ses, tabs: [], activeTabId: '', blockedCount: 0, closed: false, launched: false
      };
      debug('launch: window created');
      this.contexts.set(win.id, ctx);
      this.windowsByProfile.set(profileId, win.id);
      win.on('resize', () => this.layout(ctx as BrowserContext));
      win.on('maximize', () => this.layout(ctx as BrowserContext));
      win.on('unmaximize', () => this.layout(ctx as BrowserContext));
      win.on('enter-full-screen', () => this.layout(ctx as BrowserContext));
      win.on('leave-full-screen', () => this.layout(ctx as BrowserContext));
      win.on('closed', () => this.handleWindowClosed(ctx as BrowserContext));
      win.webContents.on('before-input-event', (event, input) => { if (this.handleShortcut(ctx as BrowserContext, input)) event.preventDefault(); });
      win.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('http://') || url.startsWith('https://')) { void (this.onExternal ? Promise.resolve(this.onExternal(url)) : shell.openExternal(url)).catch(() => undefined); }
        return { action: 'deny' };
      });
      const targets = options.diagnostic ? ['__diagnostic__'] : (profile.startupUrls.length ? profile.startupUrls.slice(0, 8) : ['__newtab__']);
      // createTab registers each tab synchronously before awaiting its first load, so chrome init
      // always sees the full tab list while both the shell and the first pages load in parallel.
      const bootCtx = ctx;
      const tabPromises = targets.map((target, index) => this.createTab(bootCtx, target, { activate: index === 0, focus: false }));
      await Promise.all([win.loadFile(this.rendererFile('browser.html')), ...tabPromises]);
      debug('launch: chrome loaded');
      if (!ctx.activeTabId && ctx.tabs[0]) this.activateTabSync(ctx, ctx.tabs[0].id);
      this.layout(ctx);
      ctx.launched = true;
      this.store.markLaunched(profileId);
      win.show();
      win.focus();
      this.onChanged();
      return { ok: true };
    } catch (error) {
      console.error('[browser] launch failed:', error);
      if (ctx && !ctx.closed) { try { ctx.win.destroy(); } catch { /* ignore */ } }
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: '启动空间失败：' + message };
    } finally {
      this.launching.delete(profileId);
    }
  }

  private handleWindowClosed(ctx: BrowserContext): void {
    if (ctx.closed) return;
    ctx.closed = true;
    if (ctx.emitTimer) { clearTimeout(ctx.emitTimer); ctx.emitTimer = undefined; }
    this.contexts.delete(ctx.win.id);
    if (this.windowsByProfile.get(ctx.profileId) === ctx.win.id) this.windowsByProfile.delete(ctx.profileId);
    if (ctx.launched) {
      this.store.markClosed(ctx.profileId, this.quitting);
      if (!this.quitting) this.onChanged();
    }
  }

  async closeProfileWindow(profileId: string): Promise<void> {
    const wid = this.windowsByProfile.get(profileId);
    if (!wid) return;
    const ctx = this.contexts.get(wid);
    if (!ctx || ctx.closed) { this.windowsByProfile.delete(profileId); return; }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => { if (done) return; done = true; resolve(); };
      ctx.win.once('closed', finish);
      try { ctx.win.close(); } catch { finish(); }
      setTimeout(finish, 1500);
    });
  }

  async closeAll(): Promise<number> {
    const ids = this.getRunningIds();
    await Promise.all(ids.map((id) => this.closeProfileWindow(id)));
    return ids.length;
  }

  private handleShortcut(ctx: BrowserContext, input: Electron.Input): boolean {
    if (input.type !== 'keyDown') return false;
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    const key = String(input.key || '').toLowerCase();
    const code = String(input.code || '');
    if (mod && key === 't') { void this.createTab(ctx, '__newtab__', { activate: true, focus: true }); return true; }
    if (mod && key === 'w') { const active = this.activeTab(ctx); if (active) void this.closeTab(ctx, active.id); return true; }
    if (mod && key === 'l') { ctx.win.webContents.focus(); ctx.win.webContents.send('browser:focusOmnibox'); return true; }
    if (mod && key === 'r') { void this.reload(ctx, Boolean(input.shift)); return true; }
    if (mod && (key === '[' || key === 'arrowleft')) { this.goBack(ctx); return true; }
    if (mod && (key === ']' || key === 'arrowright')) { this.goForward(ctx); return true; }
    if (mod && !input.shift && code.startsWith('Digit')) {
      const num = Number(code.slice(5));
      if (num >= 1 && num <= 9) {
        const index = num === 9 ? ctx.tabs.length - 1 : num - 1;
        const tab = ctx.tabs[index];
        if (tab) this.activateTabSync(ctx, tab.id);
        return true;
      }
    }
    if (input.alt && key === 'arrowleft') { this.goBack(ctx); return true; }
    if (input.alt && key === 'arrowright') { this.goForward(ctx); return true; }
    return false;
  }

  async newTabForContext(ctx: BrowserContext, url?: string): Promise<void> {
    await this.createTab(ctx, url || '__newtab__', { activate: true, focus: true });
  }

  async activateTab(ctx: BrowserContext, tabId: string): Promise<void> {
    if (!ctx.tabs.some((t) => t.id === tabId)) return;
    this.activateTabSync(ctx, tabId);
    const active = this.activeTab(ctx);
    if (active) { try { active.view.webContents.focus(); } catch { /* ignore */ } }
  }

  async closeTab(ctx: BrowserContext, tabId: string): Promise<void> {
    const index = ctx.tabs.findIndex((t) => t.id === tabId);
    if (index < 0) return;
    const tab = ctx.tabs[index];
    const wasActive = ctx.activeTabId === tabId;
    if (tab.attachedView) { try { ctx.win.contentView.removeChildView(tab.view); } catch { /* ignore */ } tab.attachedView = false; }
    ctx.tabs.splice(index, 1);
    try { tab.view.webContents.close(); } catch { /* ignore */ }
    if (ctx.tabs.length === 0) { try { ctx.win.close(); } catch { /* ignore */ } return; }
    if (wasActive) this.activateTabSync(ctx, ctx.tabs[Math.min(index, ctx.tabs.length - 1)].id);
    else this.emitState(ctx);
  }

  resolveOmniboxInput(value: string, profile: FingerprintProfile): string | null {
    const raw = value.trim();
    if (!raw) return null;
    if (raw === 'vela://newtab' || raw === 'vela://home') return '__newtab__';
    if (raw === 'vela://diagnostic') return '__diagnostic__';
    if (raw.startsWith('vela://')) return null;
    if (Array.from(raw).some((ch) => ch.trim() === '')) return searchUrl(profile.searchEngine, raw);
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    if (raw.startsWith('localhost') || raw.startsWith('127.0.0.1')) return 'http://' + raw;
    try {
      const candidate = new URL('https://' + raw);
      const host = candidate.hostname;
      const looksLikeIp = host.split('.').length === 4 && host.split('.').every((part) => part.length > 0 && !Number.isNaN(Number(part)));
      if (host.includes('.') || looksLikeIp || host.startsWith('[')) return candidate.toString();
    } catch { /* treat as search */ }
    return searchUrl(profile.searchEngine, raw);
  }

  async navigate(ctx: BrowserContext, input: string): Promise<void> {
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile) return;
    const active = this.activeTab(ctx);
    if (!active) { const tab = await this.createTab(ctx, '__newtab__', { activate: true }); if (tab) await this.navigate(ctx, input); return; }
    const resolved = this.resolveOmniboxInput(input, profile);
    if (!resolved) { await this.home(ctx); return; }
    await this.loadTarget(ctx, active, resolved, true);
  }

  async navigateTo(profileId: string, url: string): Promise<void> {
    const ctx = this.findContextByProfile(profileId);
    if (ctx) await this.navigate(ctx, url);
  }

  goBack(ctx: BrowserContext): void {
    const active = this.activeTab(ctx); if (!active) return;
    try {
      const hist = (active.view.webContents as unknown as { navigationHistory?: { canGoBack(): boolean; goBack(): void } }).navigationHistory;
      if (hist && hist.canGoBack()) hist.goBack();
    } catch { /* ignore */ }
    this.emitState(ctx);
  }

  goForward(ctx: BrowserContext): void {
    const active = this.activeTab(ctx); if (!active) return;
    try {
      const hist = (active.view.webContents as unknown as { navigationHistory?: { canGoForward(): boolean; goForward(): void } }).navigationHistory;
      if (hist && hist.canGoForward()) hist.goForward();
    } catch { /* ignore */ }
    this.emitState(ctx);
  }

  async reload(ctx: BrowserContext, hard = false): Promise<void> {
    const active = this.activeTab(ctx); if (!active) return;
    if (active.view.webContents.isDestroyed()) return;
    active.error = undefined; active.loading = true;
    try { (active.view as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(true); } catch { /* ignore */ }
    try { if (hard) active.view.webContents.reloadIgnoringCache(); else active.view.webContents.reload(); } catch { /* ignore */ }
    this.emitState(ctx);
  }

  stop(ctx: BrowserContext): void {
    const active = this.activeTab(ctx); if (!active) return;
    try { active.view.webContents.stop(); } catch { /* ignore */ }
  }

  async home(ctx: BrowserContext): Promise<void> {
    const active = this.activeTab(ctx); if (!active) return;
    await this.loadTarget(ctx, active, '__newtab__', true);
  }

  async openDiagnostic(ctx: BrowserContext): Promise<void> {
    await this.createTab(ctx, '__diagnostic__', { activate: true, focus: true });
  }

  showSpaces(ctx: BrowserContext): void {
    const profiles = this.store.getProfiles();
    const items: MenuItemConstructorOptions[] = [];
    const labelFor = (p: FingerprintProfile) => p.name + (p.group && p.group !== '未分组' ? '  ·  ' + p.group : '');
    const counts = new Map<string, number>();
    for (const p of profiles) counts.set(labelFor(p), (counts.get(labelFor(p)) || 0) + 1);
    for (const live of [true, false]) {
      const group = profiles.filter(p => this.isRunning(p.id) === live);
      if (!group.length) continue;
      if (items.length) items.push({ type: 'separator' });
      items.push({ label: live ? '已打开的空间' : '打开其他空间', enabled: false });
      for (const p of group) {
        const current = p.id === ctx.profileId;
        const name = labelFor(p);
        items.push({
          label: (counts.get(name) || 0) > 1 ? name + '  ·  ' + p.id.slice(-6) : name,
          type: 'checkbox', checked: current, enabled: !current,
          click: async () => {
            if (ctx.closed || ctx.win.isDestroyed()) return;
            // A window closed while the menu was open must not be relaunched.
            if (live && !this.isRunning(p.id)) return;
            const result = await this.launch(p.id);
            if (!result.ok && !ctx.win.isDestroyed()) {
              await dialog.showMessageBox(ctx.win, { type: 'warning', message: result.error || '无法打开空间' });
            }
          }
        });
      }
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: ctx.win });
  }

  showBrowserMenu(ctx: BrowserContext): void {
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile) return;
    const active = this.activeTab(ctx);
    const items: MenuItemConstructorOptions[] = [
      { label: profile.name, enabled: false },
      { label: '空间设置 · ' + OS_LABELS[profile.fingerprint.os], enabled: false },
      { type: 'separator' },
      { label: '新建标签页', accelerator: 'CommandOrControl+T', click: () => { void this.createTab(ctx, '__newtab__', { activate: true, focus: true }); } },
      { label: '打开空间自检', click: () => { void this.openDiagnostic(ctx); } },
      { label: '复制当前页面地址', enabled: Boolean(active && active.url && !active.isDiagnostic), click: () => { if (active && active.url) clipboard.writeText(active.url); } },
      { type: 'separator' },
      { label: '清除此空间的浏览数据', click: () => { void this.clearBrowsingData(ctx.profileId, ctx); } },
      { label: '打开 Vela 项目主页', click: () => { const url = 'https://github.com/tanghu55/vela-fingerprint-browser'; if (this.onExternal) this.onExternal(url); else void shell.openExternal(url); } },
      { type: 'separator' },
      { label: '关闭窗口', click: () => { try { ctx.win.close(); } catch { /* ignore */ } } }
    ];
    Menu.buildFromTemplate(items).popup({ window: ctx.win });
  }

  async clearBrowsingData(profileId: string, ctx?: BrowserContext): Promise<void> {
    const liveCtx = ctx || this.findContextByProfile(profileId);
    const ses = liveCtx ? liveCtx.session : this.getProfileSession(profileId);
    await ses.clearStorageData();
    await ses.clearCache();
    try { const anySes = ses as unknown as { clearAuthCache?: () => Promise<void> }; if (anySes.clearAuthCache) await anySes.clearAuthCache(); } catch { /* ignore */ }
    const profile = this.store.getProfile(profileId);
    if (profile) this.store.addActivity('clear', '已清除空间「' + profile.name + '」的浏览数据', 'Cookie、本地存储、缓存与登录状态已重置', profile.id);
    if (liveCtx && !liveCtx.closed) {
      liveCtx.blockedCount = 0;
      const active = this.activeTab(liveCtx);
      if (active) await this.loadTarget(liveCtx, active, '__newtab__', true);
      this.emitState(liveCtx);
      this.onChanged();
    }
  }

  async refreshProfile(profileId: string, options: { reloadTabs?: boolean } = {}): Promise<void> {
    const ctx = this.findContextByProfile(profileId);
    if (!ctx || ctx.closed) return;
    const profile = this.store.getProfile(profileId);
    if (!profile) return;
    this.writeFingerprintPreload(profile);
    try { await this.applyNetworkConfig(profile, ctx.session); await this.loadExtensions(profile, ctx.session); } catch (error) { console.warn('[browser] refresh network config failed:', error); }
    for (const tab of ctx.tabs) {
      if (tab.view.webContents.isDestroyed()) continue;
      this.applyWebRtcPolicy(profile, tab);
      if (options.reloadTabs) {
        if (tab.isNewTab || tab.isDiagnostic) {
          await this.loadTarget(ctx, tab, tab.isDiagnostic ? '__diagnostic__' : '__newtab__');
        } else {
          tab.error = undefined; tab.loading = true;
          try { tab.view.webContents.reload(); } catch { /* ignore */ }
        }
      }
    }
    this.updateWindowTitle(ctx);
    this.emitState(ctx);
  }

  async refreshProfilesUsingProxy(proxyId: string): Promise<void> {
    const ids = new Set(this.getRunningIds());
    for (const profile of this.store.getProfiles()) {
      if (ids.has(profile.id) && profile.proxyId === proxyId) await this.refreshProfile(profile.id);
    }
  }

  broadcastTheme(): void {
    const resolved = this.getResolvedTheme();
    for (const ctx of this.contexts.values()) {
      if (ctx.closed || ctx.win.isDestroyed()) continue;
      try { ctx.win.setBackgroundColor(resolved === 'dark' ? '#0b0f18' : '#ffffff'); } catch { /* ignore */ }
      for (const tab of ctx.tabs) {
        if (tab.isNewTab || tab.isDiagnostic) void this.loadTarget(ctx, tab, tab.isDiagnostic ? '__diagnostic__' : '__newtab__');
      }
      this.emitState(ctx);
    }
  }

  getInitData(ctx: BrowserContext): BrowserInitData {
    const profile = this.store.getProfile(ctx.profileId);
    if (!profile) throw new Error('空间不存在');
    return {
      windowId: ctx.win.id,
      profile,
      ...this.buildState(ctx),
      version: app.getVersion(),
      searchEngine: profile.searchEngine
    };
  }

  async evalInActiveTab(profileId: string, code: string): Promise<unknown> {
    const ctx = this.findContextByProfile(profileId);
    if (!ctx) throw new Error('空间未在运行');
    const active = this.activeTab(ctx);
    if (!active) throw new Error('没有活动标签页');
    return active.view.webContents.executeJavaScript(code, true);
  }

  getActiveTabInfo(profileId: string): TabInfo | null {
    const ctx = this.findContextByProfile(profileId);
    if (!ctx) return null;
    const active = this.activeTab(ctx);
    return active ? this.toTabInfo(ctx, active) : null;
  }

  getWindowForProfile(profileId: string): BrowserWindow | undefined {
    const wid = this.windowsByProfile.get(profileId);
    return wid ? this.contexts.get(wid)?.win : undefined;
  }
}
