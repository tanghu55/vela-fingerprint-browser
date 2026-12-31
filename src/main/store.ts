import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ActivityEntry, ActivityType, AppSettings, AppTheme, BatchCreateOptions, BatchCreateResult, FingerprintConfig, FingerprintProfile,
  ProfileInput, ProxyCheckResult, ProxyEndpoint, ProxyInput, ProxyProtocol, SearchEngine
} from '../shared/types';
import {
  CHROME_MAJOR, COLOR_THEMES, CPU_OPTIONS, MEMORY_OPTIONS, OS_LABELS, RESOLUTION_OPTIONS, defaultTimezoneForLanguage, generateFingerprint,
  generateSeed, gpusForOs, languageOption, platformFor, regionPresetForProxyCheck, uaFor
} from '../shared/presets';
import { normalizeChromeVersion } from './fingerprints';

interface DiskProxy extends Omit<ProxyEndpoint, 'hasPassword'> {
  passwordEnc?: string;
}

interface DiskData {
  version: number;
  profiles: FingerprintProfile[];
  proxies: DiskProxy[];
  activities: ActivityEntry[];
  settings: AppSettings;
  seeded?: boolean;
}

interface ExportProxy extends Partial<ProxyEndpoint> {
  password?: string;
}

const DEFAULT_SETTINGS: AppSettings = { theme: 'dark', autoCheckUpdates: true };
const THEMES: AppTheme[] = ['dark', 'light', 'system'];
const PROTOCOLS: ProxyProtocol[] = ['http', 'https', 'socks5'];
const ENGINES: SearchEngine[] = ['bing', 'google', 'duckduckgo', 'baidu'];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function newId(): string {
  return crypto.randomUUID();
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && (value.startsWith('http://') || value.startsWith('https://'));
}

function uniqueName(base: string, existing: Set<string>): string {
  if (!existing.has(base)) return base;
  for (let i = 2; i < 999; i++) {
    const candidate = base + ' ' + i;
    if (!existing.has(candidate)) return candidate;
  }
  return base + ' ' + Date.now();
}

export class Store {
  readonly dataDir: string;
  readonly dataFile: string;
  private profiles: FingerprintProfile[] = [];
  private proxies: ProxyEndpoint[] = [];
  private proxySecrets = new Map<string, string>();
  private activities: ActivityEntry[] = [];
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private seeded = false;
  private localKey: Buffer | null = null;
  private localKeyFile: string;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.dataFile = path.join(dataDir, 'vela-data.json');
    this.localKeyFile = path.join(dataDir, 'local.key');
    this.load();
  }

  private encryptSecret(secret: string): string {
    if (!secret) return '';
    try { return 's:' + safeStorage.encryptString(secret).toString('base64'); } catch { /* keychain unavailable: use local AES key */ }
    try {
      const key = this.getLocalKey();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
      return 'l:' + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
    } catch { return 'p:' + Buffer.from(secret, 'utf8').toString('base64'); }
  }

  private getLocalKey(): Buffer {
    if (this.localKey) return this.localKey;
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.localKeyFile)) {
      try {
        const existing = Buffer.from(fs.readFileSync(this.localKeyFile, 'utf8').trim(), 'base64');
        if (existing.length === 32) { this.localKey = existing; return existing; }
      } catch { /* regenerate below */ }
    }
    this.localKey = crypto.randomBytes(32);
    fs.writeFileSync(this.localKeyFile, this.localKey.toString('base64'), { encoding: 'utf8', mode: 0o600 });
    try { fs.chmodSync(this.localKeyFile, 0o600); } catch { /* ignore */ }
    return this.localKey;
  }

  private decryptSecret(value?: string): string {
    if (!value) return '';
    try {
      if (value.startsWith('s:')) {
        return safeStorage.decryptString(Buffer.from(value.slice(2), 'base64'));
      }
      if (value.startsWith('p:')) return Buffer.from(value.slice(2), 'base64').toString('utf8');
      if (value.startsWith('l:')) {
        if (!fs.existsSync(this.localKeyFile)) return '';
        const raw = Buffer.from(value.slice(2), 'base64');
        if (raw.length < 29) return '';
        const iv = raw.subarray(0, 12);
        const tag = raw.subarray(12, 28);
        const data = raw.subarray(28);
        const decipher = crypto.createDecipheriv('aes-256-gcm', this.getLocalKey(), iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
      }
    } catch { return ''; }
    return '';
  }

  private load(): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.dataFile)) {
      try {
        const disk = JSON.parse(fs.readFileSync(this.dataFile, 'utf8')) as Partial<DiskData>;
        this.profiles = Array.isArray(disk.profiles) ? disk.profiles.map((p) => this.normalizeStoredProfile(p)) : [];
        this.proxies = [];
        this.proxySecrets.clear();
        for (const raw of Array.isArray(disk.proxies) ? disk.proxies : []) {
          if (!raw || !isNonEmptyString(raw.id) || !isNonEmptyString(raw.host)) continue;
          const { passwordEnc, ...rest } = raw as DiskProxy;
          const protocol = PROTOCOLS.includes(raw.protocol) ? raw.protocol : 'http';
          const port = Number.isInteger(raw.port) && raw.port > 0 && raw.port < 65536 ? raw.port : 8080;
          const endpoint: ProxyEndpoint = {
            ...(rest as ProxyEndpoint),
            id: raw.id,
            name: raw.name || protocol.toUpperCase() + ' ' + raw.host + ':' + port,
            protocol,
            host: raw.host,
            port,
            username: raw.username || '',
            hasPassword: false,
            createdAt: raw.createdAt || new Date().toISOString(),
            updatedAt: raw.updatedAt || new Date().toISOString()
          };
          const secret = this.decryptSecret(passwordEnc);
          if (secret) this.proxySecrets.set(endpoint.id, secret);
          endpoint.hasPassword = Boolean(secret);
          this.proxies.push(endpoint);
        }
        for (const p of this.profiles) {
          if (p.proxyId && !this.proxies.some((x) => x.id === p.proxyId)) p.proxyId = null;
        }
        this.activities = Array.isArray(disk.activities) ? disk.activities.filter((a) => a && a.id && a.message).slice(0, 300) : [];
        this.settings = this.normalizeSettings(disk.settings);
        this.seeded = Boolean(disk.seeded);
        return;
      } catch (error) {
        const backup = this.dataFile + '.corrupt-' + Date.now();
        try { fs.copyFileSync(this.dataFile, backup); } catch { /* ignore */ }
        console.error('[store] Failed to read data file, starting fresh:', error);
      }
    }
    this.seed();
    this.persist();
  }

  private normalizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
    const next: AppSettings = { ...DEFAULT_SETTINGS };
    if (raw && typeof raw === 'object') {
      if (raw.theme && THEMES.includes(raw.theme)) next.theme = raw.theme;
      if (typeof raw.autoCheckUpdates === 'boolean') next.autoCheckUpdates = raw.autoCheckUpdates;
      if (isNonEmptyString(raw.installedNotice)) next.installedNotice = raw.installedNotice;
      if (isNonEmptyString(raw.lastUpdateCheckAt)) next.lastUpdateCheckAt = raw.lastUpdateCheckAt;
    }
    return next;
  }

  private normalizeFingerprint(raw: Partial<FingerprintConfig> | undefined, fallbackOs?: FingerprintConfig['os']): FingerprintConfig {
    const rawOs = raw && raw.os;
    const os: FingerprintConfig['os'] = rawOs === 'windows' || rawOs === 'linux' || rawOs === 'macos' ? rawOs : fallbackOs || 'macos';
    const base = generateFingerprint(os);
    const fp: FingerprintConfig = { ...base, ...(raw || {}), os };
    const gpu = gpusForOs(os)[0];
    if (!isNonEmptyString(fp.gpuVendor)) fp.gpuVendor = gpu.vendor;
    if (!isNonEmptyString(fp.gpuRenderer)) fp.gpuRenderer = gpu.renderer;
    fp.chromeVersion = normalizeChromeVersion(fp.chromeVersion || CHROME_MAJOR + '.0.0.0');
    fp.platform = isNonEmptyString(fp.platform) ? fp.platform : platformFor(os);
    fp.cpuCores = Number.isFinite(fp.cpuCores) ? Math.min(64, Math.max(2, Math.round(fp.cpuCores))) : 8;
    fp.memoryGb = Number.isFinite(fp.memoryGb) ? Math.min(128, Math.max(1, Math.round(fp.memoryGb))) : 8;
    fp.screenWidth = Number.isFinite(fp.screenWidth) ? Math.min(7680, Math.max(800, Math.round(fp.screenWidth))) : 1920;
    fp.screenHeight = Number.isFinite(fp.screenHeight) ? Math.min(4320, Math.max(600, Math.round(fp.screenHeight))) : 1080;
    fp.devicePixelRatio = Number.isFinite(fp.devicePixelRatio) ? Math.min(4, Math.max(0.5, fp.devicePixelRatio)) : 1;
    const langs = Array.isArray(fp.languages) ? fp.languages.filter((l) => typeof l === 'string' && l.length > 0) : [];
    fp.languages = langs.length ? langs.slice(0, 8) : languageOption('zh-CN').languages;
    try { new Intl.DateTimeFormat('en-US', { timeZone: fp.timezone }).format(new Date()); } catch { fp.timezone = 'Asia/Shanghai'; }
    if (!['proxy', 'disabled', 'real'].includes(fp.webrtcMode)) fp.webrtcMode = 'proxy';
    if (!['auto', 'custom'].includes(fp.userAgentMode)) fp.userAgentMode = 'auto';
    fp.customUserAgent = typeof fp.customUserAgent === 'string' ? fp.customUserAgent.trim().slice(0, 1024) : '';
    fp.latitude = Number.isFinite(Number(fp.latitude)) ? Math.min(90, Math.max(-90, Number(fp.latitude))) : 37.7749;
    fp.longitude = Number.isFinite(Number(fp.longitude)) ? Math.min(180, Math.max(-180, Number(fp.longitude))) : -122.4194;
    fp.geoEnabled = Boolean(fp.geoEnabled);
    fp.canvasNoise = fp.canvasNoise !== false;
    fp.webglNoise = fp.webglNoise !== false;
    fp.audioNoise = fp.audioNoise !== false;
    fp.doNotTrack = Boolean(fp.doNotTrack);
    fp.blockTrackers = fp.blockTrackers !== false;
    return fp;
  }

  private normalizeStoredProfile(raw: Partial<FingerprintProfile>): FingerprintProfile {
    const rawOs = raw.fingerprint?.os;
    const os: FingerprintConfig['os'] = rawOs === 'windows' || rawOs === 'linux' || rawOs === 'macos' ? rawOs : 'macos';
    const now = new Date().toISOString();
    const fp = this.normalizeFingerprint(raw.fingerprint, os);
    return {
      id: isNonEmptyString(raw.id) ? raw.id : newId(),
      name: isNonEmptyString(raw.name) ? raw.name.trim() : '未命名空间',
      group: isNonEmptyString(raw.group) ? raw.group.trim() : '未分组',
      note: typeof raw.note === 'string' ? raw.note : '',
      colorTheme: COLOR_THEMES.some((c) => c.id === raw.colorTheme) ? raw.colorTheme! : 'aurora',
      seed: isNonEmptyString(raw.seed) ? raw.seed : generateSeed(),
      status: 'idle',
      createdAt: raw.createdAt || now,
      updatedAt: raw.updatedAt || now,
      ...(raw.lastOpenedAt ? { lastOpenedAt: raw.lastOpenedAt } : {}),
      fingerprint: fp,
      proxyId: raw.proxyId || null,
      startupUrls: Array.isArray(raw.startupUrls) ? raw.startupUrls.filter(isHttpUrl).slice(0, 20) : [],
      extensions: Array.isArray(raw.extensions) ? raw.extensions.filter((e) => typeof e === 'string' && e.length > 0).slice(0, 20) : [],
      searchEngine: ENGINES.includes(raw.searchEngine as SearchEngine) ? raw.searchEngine! : 'bing'
    };
  }

  private seed(): void {
    const now = Date.now();
    const iso = (offsetMs: number) => new Date(now - offsetMs).toISOString();
    const hour = 3_600_000;
    const specs: Array<{
      name: string; group: string; note: string; colorTheme: string; os: FingerprintConfig['os'];
      language: string; timezone: string; gpuId: string; screen: [number, number]; dpr: number;
      engine: SearchEngine; openedHoursAgo?: number; updatedHoursAgo: number;
    }> = [
      { name: '北美独立站 · 主理人', group: '电商运营', note: '独立站后台与广告账户的专属工作空间，保持稳定的海外网络特征。', colorTheme: 'aurora', os: 'windows', language: 'en-US', timezone: 'America/Los_Angeles', gpuId: 'nvidia-3060', screen: [1920, 1080], dpr: 1, engine: 'google', openedHoursAgo: 2.3, updatedHoursAgo: 2.3 },
      { name: '日本社媒 · 品牌号', group: '社媒矩阵', note: 'X / Instagram 内容发布与互动，模拟东京本地 macOS 设备。', colorTheme: 'rose', os: 'macos', language: 'ja-JP', timezone: 'Asia/Tokyo', gpuId: 'apple-m3', screen: [1512, 982], dpr: 2, engine: 'google', openedHoursAgo: 8, updatedHoursAgo: 8 },
      { name: '欧洲广告 · 投放手', group: '广告投放', note: 'Meta Ads 与 Google Ads 素材测试，匹配英国伦敦时区。', colorTheme: 'ocean', os: 'windows', language: 'en-GB', timezone: 'Europe/London', gpuId: 'intel-iris', screen: [1920, 1080], dpr: 1, engine: 'duckduckgo', openedHoursAgo: 26, updatedHoursAgo: 26 },
      { name: '内容增长 · 试验田', group: '测试空间', note: '用于新市场素材与落地页的快速验证，与正式空间完全隔离。', colorTheme: 'mint', os: 'linux', language: 'en-US', timezone: 'America/New_York', gpuId: 'mesa-intel', screen: [1920, 1080], dpr: 1, engine: 'bing', openedHoursAgo: 51, updatedHoursAgo: 51 }
    ];
    this.profiles = specs.map((spec) => {
      const gpu = gpusForOs(spec.os).find((g) => g.id === spec.gpuId) || gpusForOs(spec.os)[0];
      const fp = generateFingerprint(spec.os, {
        chromeVersion: CHROME_MAJOR + '.0.0.0',
        languages: languageOption(spec.language).languages,
        timezone: spec.timezone || defaultTimezoneForLanguage(spec.language),
        gpuVendor: gpu.vendor,
        gpuRenderer: gpu.renderer,
        screenWidth: spec.screen[0],
        screenHeight: spec.screen[1],
        devicePixelRatio: spec.dpr,
        webrtcMode: 'proxy',
        canvasNoise: true,
        webglNoise: true,
        audioNoise: true
      });
      fp.userAgentMode = 'auto';
      fp.customUserAgent = '';
      const created = iso(spec.updatedHoursAgo * hour + 24 * hour);
      return {
        id: newId(), name: spec.name, group: spec.group, note: spec.note, colorTheme: spec.colorTheme,
        seed: generateSeed(), status: 'idle' as const, createdAt: created, updatedAt: iso(spec.updatedHoursAgo * hour),
        ...(spec.openedHoursAgo ? { lastOpenedAt: iso(spec.openedHoursAgo * hour) } : {}),
        fingerprint: fp, proxyId: null, startupUrls: [], extensions: [], searchEngine: spec.engine
      };
    });
    this.activities = [
      { id: newId(), type: 'update', message: '已生成 4 个初始浏览器空间', detail: '每个空间均拥有独立持久化存储与协调的指纹配置', createdAt: iso(30 * 60_000) },
      { id: newId(), type: 'create', message: '已创建空间「北美独立站 · 主理人」', detail: 'Windows 11 · America/Los_Angeles', profileId: this.profiles[0].id, createdAt: iso(26 * hour) },
      { id: newId(), type: 'create', message: '已创建空间「日本社媒 · 品牌号」', detail: 'macOS · Asia/Tokyo', profileId: this.profiles[1].id, createdAt: iso(30 * hour) },
      { id: newId(), type: 'create', message: '已创建空间「欧洲广告 · 投放手」', detail: 'Windows 11 · Europe/London', profileId: this.profiles[2].id, createdAt: iso(52 * hour) },
      { id: newId(), type: 'create', message: '已创建空间「内容增长 · 试验田」', detail: 'Ubuntu Linux · America/New_York', profileId: this.profiles[3].id, createdAt: iso(74 * hour) }
    ];
    this.seeded = true;
    this.settings = { ...DEFAULT_SETTINGS };
  }

  private persist(): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const disk: DiskData = {
      version: 1,
      profiles: this.profiles.map((p) => ({ ...p, status: 'idle' })),
      proxies: this.proxies.map((p) => {
        const { hasPassword, ...rest } = p;
        const secret = this.proxySecrets.get(p.id);
        return { ...rest, passwordEnc: secret ? this.encryptSecret(secret) : undefined };
      }),
      activities: this.activities,
      settings: this.settings,
      seeded: this.seeded
    };
    const tmp = this.dataFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(disk, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.dataFile);
    try { fs.chmodSync(this.dataFile, 0o600); } catch { /* ignore */ }
  }

  private addActivityRaw(type: ActivityType, message: string, detail?: string, profileId?: string): ActivityEntry {
    const entry: ActivityEntry = {
      id: newId(), type, message, ...(detail ? { detail } : {}), ...(profileId ? { profileId } : {}), createdAt: new Date().toISOString()
    };
    this.activities.unshift(entry);
    if (this.activities.length > 300) this.activities.length = 300;
    return entry;
  }

  getProfiles(): FingerprintProfile[] {
    return clone(this.profiles);
  }

  getProfile(id: string): FingerprintProfile | undefined {
    const found = this.profiles.find((p) => p.id === id);
    return found ? clone(found) : undefined;
  }

  /** Internal read-only lookup for hot paths (webRequest hooks). Callers must never mutate the result. */
  peekProfile(id: string): FingerprintProfile | undefined {
    return this.profiles.find((p) => p.id === id);
  }

  saveProfile(input: ProfileInput): FingerprintProfile {
    const existing = input.id ? this.profiles.find((p) => p.id === input.id) : undefined;
    const now = new Date().toISOString();
    const rawOs = input.fingerprint?.os;
    const os: FingerprintConfig['os'] = rawOs === 'windows' || rawOs === 'linux' || rawOs === 'macos' ? rawOs : existing?.fingerprint.os || 'macos';
    const fp = this.normalizeFingerprint(input.fingerprint, os);
    const name = isNonEmptyString(input.name) ? input.name.trim().slice(0, 80) : '未命名空间';
    const group = isNonEmptyString(input.group) ? input.group.trim().slice(0, 40) : '未分组';
    const colorTheme = COLOR_THEMES.some((c) => c.id === input.colorTheme) ? input.colorTheme : existing?.colorTheme || 'aurora';
    const proxyId = input.proxyId && this.proxies.some((p) => p.id === input.proxyId) ? input.proxyId : null;
    const startupUrls = (Array.isArray(input.startupUrls) ? input.startupUrls : [])
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter((u) => u.length > 0)
      .map((u) => (u.startsWith('http://') || u.startsWith('https://') ? u : 'https://' + u))
      .filter(isHttpUrl)
      .slice(0, 20);
    const extensions = Array.from(new Set((Array.isArray(input.extensions) ? input.extensions : []).filter((e) => typeof e === 'string' && e.trim().length > 0).map((e) => e.trim()))).slice(0, 20);
    const searchEngine = ENGINES.includes(input.searchEngine) ? input.searchEngine : existing?.searchEngine || 'bing';
    const seed = isNonEmptyString(input.seed) ? input.seed.slice(0, 128) : existing?.seed || generateSeed();
    if (existing) {
      existing.name = name;
      existing.group = group;
      existing.note = typeof input.note === 'string' ? input.note.trim().slice(0, 600) : existing.note;
      existing.colorTheme = colorTheme;
      existing.seed = seed;
      existing.fingerprint = fp;
      existing.proxyId = proxyId;
      existing.startupUrls = startupUrls;
      existing.extensions = extensions;
      existing.searchEngine = searchEngine;
      existing.updatedAt = now;
      this.addActivityRaw('update', '已更新空间「' + name + '」的配置', OS_LABELS[fp.os] + ' · ' + fp.timezone, existing.id);
      this.persist();
      return clone(existing);
    }
    const profile: FingerprintProfile = {
      id: newId(), name, group, note: typeof input.note === 'string' ? input.note.trim().slice(0, 600) : '',
      colorTheme, seed, status: 'idle', createdAt: now, updatedAt: now, fingerprint: fp,
      proxyId, startupUrls, extensions, searchEngine
    };
    this.profiles.unshift(profile);
    this.addActivityRaw('create', '已创建空间「' + name + '」', OS_LABELS[fp.os] + ' · ' + fp.timezone, profile.id);
    this.persist();
    return clone(profile);
  }


  createProfilesBatch(input: BatchCreateOptions): BatchCreateResult {
    const requested = Number(input && input.count);
    if (!Number.isFinite(requested) || requested < 1) throw new Error('批量创建数量无效');
    const count = Math.min(30, Math.round(requested));
    const os: FingerprintConfig['os'] = input.os === 'windows' || input.os === 'linux' || input.os === 'macos' ? input.os : 'macos';
    const namePrefix = isNonEmptyString(input.namePrefix) ? input.namePrefix.trim().slice(0, 40) : '新空间';
    const group = isNonEmptyString(input.group) ? input.group.trim().slice(0, 40) : '未分组';
    const randomize = Boolean(input.randomizeHardware);
    const syncRegion = Boolean(input.syncRegion);
    const proxyMode = input.proxyMode === 'rotate' ? 'rotate' : 'none';
    const eligibleProxies = proxyMode === 'rotate' ? this.proxies.filter((proxy) => proxy.lastCheck?.ok) : [];
    const gpuPool = gpusForOs(os);
    const dprPool = os === 'macos' ? [2] : os === 'windows' ? [1, 1.25, 1.5] : [1];
    const pickOffset = (size: number) => (size > 0 ? crypto.randomInt(size) : 0);
    const gpuOffset = randomize ? pickOffset(gpuPool.length) : 0;
    const resolutionOffset = randomize ? pickOffset(RESOLUTION_OPTIONS.length) : 0;
    const cpuOffset = randomize ? pickOffset(CPU_OPTIONS.length) : 0;
    const memoryOffset = randomize ? pickOffset(MEMORY_OPTIONS.length) : 0;
    const dprOffset = randomize ? pickOffset(dprPool.length) : 0;
    const proxyOffset = eligibleProxies.length ? pickOffset(eligibleProxies.length) : 0;
    const colorOffset = pickOffset(COLOR_THEMES.length);
    const now = new Date().toISOString();
    const names = new Set(this.profiles.map((profile) => profile.name));
    const created: FingerprintProfile[] = [];
    let proxiesAssigned = 0;

    for (let index = 0; index < count; index++) {
      const fingerprint = generateFingerprint(os);
      if (randomize) {
        const gpu = gpuPool[(gpuOffset + index) % gpuPool.length];
        const resolution = RESOLUTION_OPTIONS[(resolutionOffset + index) % RESOLUTION_OPTIONS.length];
        if (gpu) { fingerprint.gpuVendor = gpu.vendor; fingerprint.gpuRenderer = gpu.renderer; }
        fingerprint.screenWidth = resolution.width;
        fingerprint.screenHeight = resolution.height;
        fingerprint.cpuCores = CPU_OPTIONS[(cpuOffset + index) % CPU_OPTIONS.length];
        fingerprint.memoryGb = MEMORY_OPTIONS[(memoryOffset + index) % MEMORY_OPTIONS.length];
        fingerprint.devicePixelRatio = dprPool[(dprOffset + index) % dprPool.length];
      }
      let proxyId: string | null = null;
      if (eligibleProxies.length) {
        const proxy = eligibleProxies[(proxyOffset + index) % eligibleProxies.length];
        proxyId = proxy.id;
        proxiesAssigned++;
        if (syncRegion) {
          const preset = regionPresetForProxyCheck(proxy.lastCheck);
          if (preset) {
            const language = languageOption(preset.language);
            fingerprint.languages = [...language.languages];
            fingerprint.timezone = preset.timezone;
            fingerprint.geoEnabled = true;
            fingerprint.latitude = preset.latitude;
            fingerprint.longitude = preset.longitude;
          }
        }
      }
      const baseName = namePrefix + ' ' + String(index + 1).padStart(2, '0');
      const name = uniqueName(baseName, names);
      names.add(name);
      created.push({
        id: newId(), name, group, note: '',
        colorTheme: COLOR_THEMES[(colorOffset + index) % COLOR_THEMES.length].id,
        seed: generateSeed(), status: 'idle', createdAt: now, updatedAt: now,
        fingerprint, proxyId, startupUrls: [], extensions: [], searchEngine: 'bing'
      });
    }

    this.profiles.unshift(...created);
    const proxyDetail = proxyMode === 'rotate'
      ? (eligibleProxies.length ? '已轮换绑定 ' + proxiesAssigned + ' 个已检测代理' : '未绑定代理（没有已检测成功的节点）')
      : '未绑定代理';
    const detail = '前缀「' + namePrefix + '」· ' + OS_LABELS[os] + ' · ' + proxyDetail + (randomize ? ' · 硬件参数自动错开' : '');
    this.addActivityRaw('create', '已批量创建 ' + created.length + ' 个空间', detail);
    this.persist();
    return { created: clone(created), proxiesAssigned };
  }

  removeProfile(id: string): void {
    const found = this.profiles.find((p) => p.id === id);
    if (!found) return;
    this.profiles = this.profiles.filter((p) => p.id !== id);
    this.addActivityRaw('delete', '已删除空间「' + found.name + '」', undefined, undefined);
    this.persist();
  }

  cloneProfile(id: string): FingerprintProfile {
    const source = this.profiles.find((p) => p.id === id);
    if (!source) throw new Error('要克隆的空间不存在');
    const now = new Date().toISOString();
    const names = new Set(this.profiles.map((p) => p.name));
    const copy: FingerprintProfile = {
      ...clone(source),
      id: newId(),
      name: uniqueName(source.name + ' · 副本', names),
      seed: generateSeed(),
      status: 'idle',
      createdAt: now,
      updatedAt: now
    };
    delete copy.lastOpenedAt;
    this.profiles.unshift(copy);
    this.addActivityRaw('create', '已克隆空间「' + source.name + '」', '新空间拥有独立存储与全新指纹种子', copy.id);
    this.persist();
    return clone(copy);
  }

  markLaunched(id: string): void {
    const p = this.profiles.find((x) => x.id === id);
    if (!p) return;
    p.lastOpenedAt = new Date().toISOString();
    this.addActivityRaw('launch', '已启动空间「' + p.name + '」', OS_LABELS[p.fingerprint.os] + ' · ' + p.fingerprint.timezone, p.id);
    this.persist();
  }

  markClosed(id: string, silent = false): void {
    const p = this.profiles.find((x) => x.id === id);
    if (!p) return;
    if (silent) return;
    this.addActivityRaw('close', '已关闭空间「' + p.name + '」', undefined, p.id);
    this.persist();
  }

  addActivity(type: ActivityType, message: string, detail?: string, profileId?: string): void {
    this.addActivityRaw(type, message, detail, profileId);
    this.persist();
  }

  getActivities(): ActivityEntry[] {
    return clone(this.activities);
  }

  clearActivities(): void {
    this.activities = [];
    this.persist();
  }

  private toProxyEndpoint(proxy: ProxyEndpoint): ProxyEndpoint {
    return { ...clone(proxy), hasPassword: Boolean(this.proxySecrets.get(proxy.id)) };
  }

  getProxies(): ProxyEndpoint[] {
    return this.proxies.map((p) => this.toProxyEndpoint(p));
  }

  getProxySecret(id: string): string {
    return this.proxySecrets.get(id) || '';
  }

  resolveProxyPassword(input: ProxyInput): string {
    if (input.clearPassword) return '';
    if (typeof input.password === 'string' && input.password.length > 0) return input.password;
    if (input.id) return this.getProxySecret(input.id);
    return '';
  }

  private normalizeProxyInput(input: ProxyInput): { name: string; protocol: ProxyProtocol; host: string; port: number; username: string } {
    const protocol = PROTOCOLS.includes(input.protocol) ? input.protocol : 'http';
    let host = String(input.host || '').trim();
    const schemeIndex = host.indexOf('://');
    if (schemeIndex >= 0) host = host.slice(schemeIndex + 3);
    const slashIndex = host.indexOf('/');
    if (slashIndex >= 0) host = host.slice(0, slashIndex);
    host = host.trim();
    if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
    if (!host || Array.from(host).some((ch) => ch.trim() === '')) throw new Error('请输入有效的代理主机地址');
    const port = Math.round(Number(input.port));
    if (!Number.isFinite(port) || port < 1 || port > 65535) throw new Error('代理端口必须在 1–65535 之间');
    const name = isNonEmptyString(input.name) ? input.name.trim().slice(0, 60) : protocol.toUpperCase() + ' ' + host + ':' + port;
    return { name, protocol, host: host.slice(0, 255), port, username: typeof input.username === 'string' ? input.username.trim().slice(0, 200) : '' };
  }

  saveProxy(input: ProxyInput): ProxyEndpoint {
    const normalized = this.normalizeProxyInput(input);
    const now = new Date().toISOString();
    const existing = input.id ? this.proxies.find((p) => p.id === input.id) : undefined;
    if (existing) {
      const endpointChanged = existing.host !== normalized.host || existing.port !== normalized.port || existing.protocol !== normalized.protocol || (existing.username || '') !== normalized.username;
      existing.name = normalized.name;
      existing.protocol = normalized.protocol;
      existing.host = normalized.host;
      existing.port = normalized.port;
      existing.username = normalized.username;
      existing.updatedAt = now;
      if (endpointChanged) delete existing.lastCheck;
      if (input.clearPassword) this.proxySecrets.delete(existing.id);
      else if (typeof input.password === 'string' && input.password.length > 0) this.proxySecrets.set(existing.id, input.password);
      existing.hasPassword = Boolean(this.proxySecrets.get(existing.id));
      this.addActivityRaw('proxy', '已更新代理节点「' + existing.name + '」', existing.protocol.toUpperCase() + ' · ' + existing.host + ':' + existing.port);
      this.persist();
      return this.toProxyEndpoint(existing);
    }
    const proxy: ProxyEndpoint = {
      id: newId(), ...normalized, hasPassword: false, createdAt: now, updatedAt: now
    };
    if (typeof input.password === 'string' && input.password.length > 0) this.proxySecrets.set(proxy.id, input.password);
    proxy.hasPassword = Boolean(this.proxySecrets.get(proxy.id));
    this.proxies.unshift(proxy);
    this.addActivityRaw('proxy', '已添加代理节点「' + proxy.name + '」', proxy.protocol.toUpperCase() + ' · ' + proxy.host + ':' + proxy.port);
    this.persist();
    return this.toProxyEndpoint(proxy);
  }

  removeProxy(id: string): void {
    const found = this.proxies.find((p) => p.id === id);
    if (!found) return;
    this.proxies = this.proxies.filter((p) => p.id !== id);
    this.proxySecrets.delete(id);
    for (const p of this.profiles) if (p.proxyId === id) p.proxyId = null;
    this.addActivityRaw('proxy', '已删除代理节点「' + found.name + '」', '关联空间已自动切换为直连');
    this.persist();
  }

  setProxyCheck(id: string, result: ProxyCheckResult): void {
    const proxy = this.proxies.find((p) => p.id === id);
    if (!proxy) return;
    proxy.lastCheck = result;
    this.persist();
  }

  exportProxies(includeSecrets: boolean): ExportProxy[] {
    return this.proxies.map((p) => {
      const { hasPassword, ...rest } = this.toProxyEndpoint(p);
      const item: ExportProxy = { ...rest, hasPassword: includeSecrets ? Boolean(this.proxySecrets.get(p.id)) : false };
      if (includeSecrets && this.proxySecrets.has(p.id)) item.password = this.proxySecrets.get(p.id);
      return item;
    });
  }

  getSettings(): AppSettings {
    return clone(this.settings);
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = { ...this.settings };
    if (patch.theme && THEMES.includes(patch.theme)) next.theme = patch.theme;
    if (typeof patch.autoCheckUpdates === 'boolean') next.autoCheckUpdates = patch.autoCheckUpdates;
    if (typeof patch.lastUpdateCheckAt === 'string' && patch.lastUpdateCheckAt) next.lastUpdateCheckAt = patch.lastUpdateCheckAt;
    if ('installedNotice' in patch) {
      if (isNonEmptyString(patch.installedNotice)) next.installedNotice = patch.installedNotice;
      else delete next.installedNotice;
    }
    this.settings = next;
    this.persist();
    return clone(this.settings);
  }

  importBackup(payload: unknown): { profiles: number; proxies: number } {
    if (!payload || typeof payload !== 'object') throw new Error('备份文件格式无法识别');
    const raw = payload as { profiles?: unknown; proxies?: unknown };
    if (!Array.isArray(raw.profiles) && !Array.isArray(raw.proxies)) throw new Error('备份文件中没有可导入的空间或代理');
    const proxyIdMap = new Map<string, string>();
    let proxyCount = 0;
    for (const p of Array.isArray(raw.proxies) ? raw.proxies : []) {
      if (!p || typeof p !== 'object') continue;
      const item = p as Partial<ProxyEndpoint> & { password?: string };
      if (!isNonEmptyString(item.host)) continue;
      try {
        const oldId = typeof item.id === 'string' ? item.id : '';
        const saved = this.saveProxyForImport({
          name: typeof item.name === 'string' ? item.name : '',
          protocol: item.protocol as ProxyProtocol,
          host: item.host,
          port: Number(item.port),
          username: typeof item.username === 'string' ? item.username : '',
          password: typeof item.password === 'string' ? item.password : undefined
        });
        if (oldId) proxyIdMap.set(oldId, saved.id);
        proxyCount++;
      } catch { /* skip malformed proxy */ }
    }
    let profileCount = 0;
    const now = new Date().toISOString();
    for (const p of Array.isArray(raw.profiles) ? raw.profiles : []) {
      if (!p || typeof p !== 'object') continue;
      const item = p as Partial<FingerprintProfile>;
      if (!isNonEmptyString(item.name) || !item.fingerprint) continue;
      const existingNames = new Set(this.profiles.map((x) => x.name));
      const desiredName = uniqueName(item.name.trim().slice(0, 72), existingNames);
      const rawOs = item.fingerprint.os;
      const os: FingerprintConfig['os'] = rawOs === 'windows' || rawOs === 'linux' || rawOs === 'macos' ? rawOs : 'macos';
      const fp = this.normalizeFingerprint(item.fingerprint, os);
      const profile: FingerprintProfile = {
        id: newId(),
        name: desiredName,
        group: isNonEmptyString(item.group) ? item.group.trim().slice(0, 40) : '未分组',
        note: typeof item.note === 'string' ? item.note.slice(0, 600) : '',
        colorTheme: COLOR_THEMES.some((c) => c.id === item.colorTheme) ? item.colorTheme! : 'aurora',
        seed: isNonEmptyString(item.seed) ? item.seed.slice(0, 128) : generateSeed(),
        status: 'idle',
        createdAt: isNonEmptyString(item.createdAt) ? item.createdAt : now,
        updatedAt: now,
        fingerprint: fp,
        proxyId: item.proxyId && proxyIdMap.has(item.proxyId) ? proxyIdMap.get(item.proxyId)! : null,
        startupUrls: Array.isArray(item.startupUrls) ? item.startupUrls.filter(isHttpUrl).slice(0, 20) : [],
        extensions: Array.isArray(item.extensions) ? item.extensions.filter((e) => typeof e === 'string').slice(0, 20) : [],
        searchEngine: ENGINES.includes(item.searchEngine as SearchEngine) ? item.searchEngine! : 'bing'
      };
      this.profiles.unshift(profile);
      this.addActivityRaw('create', '已从备份导入空间「' + desiredName + '」', OS_LABELS[fp.os] + ' · ' + fp.timezone, profile.id);
      profileCount++;
    }
    if (profileCount || proxyCount) {
      this.addActivityRaw('import', '已从备份导入 ' + profileCount + ' 个空间与 ' + proxyCount + ' 个代理节点', '导入的数据使用全新内部标识，不会覆盖现有空间');
    }
    this.persist();
    return { profiles: profileCount, proxies: proxyCount };
  }

  private saveProxyForImport(input: ProxyInput): ProxyEndpoint {
    const normalized = this.normalizeProxyInput(input);
    const now = new Date().toISOString();
    const proxy: ProxyEndpoint = { id: newId(), ...normalized, hasPassword: false, createdAt: now, updatedAt: now };
    if (typeof input.password === 'string' && input.password.length > 0) this.proxySecrets.set(proxy.id, input.password);
    proxy.hasPassword = Boolean(this.proxySecrets.get(proxy.id));
    this.proxies.unshift(proxy);
    return this.toProxyEndpoint(proxy);
  }
}

export function defaultDataDir(): string {
  return app.getPath('userData');
}
