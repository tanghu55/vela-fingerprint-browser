import type { FingerprintConfig, FingerprintProfile, OsPlatform, ProxyCheckResult, ProxyEndpoint, SearchEngine } from './types';

export const APP_REPO = 'tanghu55/vela-fingerprint-browser';
export const APP_REPO_URL = 'https://github.com/tanghu55/vela-fingerprint-browser';

export const CHROME_MAJOR = '156';

export const OS_LABELS: Record<OsPlatform, string> = {
  macos: 'macOS',
  windows: 'Windows 11',
  linux: 'Ubuntu Linux'
};

export const OS_SHORT: Record<OsPlatform, string> = { macos: 'macOS', windows: 'Win 11', linux: 'Linux' };

export interface GpuOption {
  id: string;
  label: string;
  os: OsPlatform;
  vendor: string;
  renderer: string;
}

export const GPU_OPTIONS: GpuOption[] = [
  { id: 'apple-m3', label: 'Apple M3 · Metal', os: 'macos', vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)' },
  { id: 'apple-m2', label: 'Apple M2 · Metal', os: 'macos', vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)' },
  { id: 'apple-m1', label: 'Apple M1 · Metal', os: 'macos', vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)' },
  { id: 'nvidia-3060', label: 'NVIDIA GeForce RTX 3060', os: 'windows', vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { id: 'nvidia-4060', label: 'NVIDIA GeForce RTX 4060', os: 'windows', vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { id: 'intel-iris', label: 'Intel Iris Xe Graphics', os: 'windows', vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { id: 'amd-680m', label: 'AMD Radeon 680M', os: 'windows', vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { id: 'mesa-intel', label: 'Mesa Intel UHD 630', os: 'linux', vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)' },
  { id: 'mesa-amd', label: 'Mesa AMD RADV', os: 'linux', vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon RX 6600 (RADV NAVI23), OpenGL 4.6)' }
];

export function gpusForOs(os: OsPlatform): GpuOption[] {
  return GPU_OPTIONS.filter((g) => g.os === os);
}

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Shanghai', label: '中国 · 上海 (UTC+8)' },
  { value: 'Asia/Hong_Kong', label: '中国 · 香港 (UTC+8)' },
  { value: 'Asia/Taipei', label: '中国 · 台北 (UTC+8)' },
  { value: 'Asia/Tokyo', label: '日本 · 东京 (UTC+9)' },
  { value: 'Asia/Seoul', label: '韩国 · 首尔 (UTC+9)' },
  { value: 'Asia/Singapore', label: '新加坡 (UTC+8)' },
  { value: 'Asia/Bangkok', label: '泰国 · 曼谷 (UTC+7)' },
  { value: 'Asia/Kolkata', label: '印度 · 加尔各答 (UTC+5:30)' },
  { value: 'Asia/Dubai', label: '阿联酋 · 迪拜 (UTC+4)' },
  { value: 'Europe/London', label: '英国 · 伦敦 (UTC+0)' },
  { value: 'Europe/Paris', label: '法国 · 巴黎 (UTC+1)' },
  { value: 'Europe/Berlin', label: '德国 · 柏林 (UTC+1)' },
  { value: 'Europe/Amsterdam', label: '荷兰 · 阿姆斯特丹 (UTC+1)' },
  { value: 'Europe/Madrid', label: '西班牙 · 马德里 (UTC+1)' },
  { value: 'Europe/Rome', label: '意大利 · 罗马 (UTC+1)' },
  { value: 'Europe/Moscow', label: '俄罗斯 · 莫斯科 (UTC+3)' },
  { value: 'Asia/Novosibirsk', label: '俄罗斯 · 新西伯利亚 (UTC+7)' },
  { value: 'Asia/Irkutsk', label: '俄罗斯 · 伊尔库茨克 (UTC+8)' },
  { value: 'Asia/Vladivostok', label: '俄罗斯 · 符拉迪沃斯托克 (UTC+10)' },
  { value: 'America/New_York', label: '美国 · 纽约 (UTC-5)' },
  { value: 'America/Chicago', label: '美国 · 芝加哥 (UTC-6)' },
  { value: 'America/Denver', label: '美国 · 丹佛 (UTC-7)' },
  { value: 'America/Phoenix', label: '美国 · 凤凰城 (UTC-7)' },
  { value: 'America/Los_Angeles', label: '美国 · 洛杉矶 (UTC-8)' },
  { value: 'America/Anchorage', label: '美国 · 安克雷奇 (UTC-9)' },
  { value: 'Pacific/Honolulu', label: '美国 · 檀香山 (UTC-10)' },
  { value: 'America/Toronto', label: '加拿大 · 多伦多 (UTC-5)' },
  { value: 'America/Vancouver', label: '加拿大 · 温哥华 (UTC-8)' },
  { value: 'America/Edmonton', label: '加拿大 · 埃德蒙顿 (UTC-7)' },
  { value: 'America/Winnipeg', label: '加拿大 · 温尼伯 (UTC-6)' },
  { value: 'America/Halifax', label: '加拿大 · 哈利法克斯 (UTC-4)' },
  { value: 'America/Sao_Paulo', label: '巴西 · 圣保罗 (UTC-3)' },
  { value: 'America/Manaus', label: '巴西 · 马瑙斯 (UTC-4)' },
  { value: 'Australia/Sydney', label: '澳大利亚 · 悉尼 (UTC+11)' },
  { value: 'Australia/Melbourne', label: '澳大利亚 · 墨尔本 (UTC+11)' },
  { value: 'Australia/Brisbane', label: '澳大利亚 · 布里斯班 (UTC+10)' },
  { value: 'Australia/Adelaide', label: '澳大利亚 · 阿德莱德 (UTC+10:30)' },
  { value: 'Australia/Perth', label: '澳大利亚 · 珀斯 (UTC+8)' },
  { value: 'Asia/Ho_Chi_Minh', label: '越南 · 胡志明市 (UTC+7)' },
  { value: 'Asia/Jakarta', label: '印度尼西亚 · 雅加达 (UTC+7)' },
  { value: 'Pacific/Auckland', label: '新西兰 · 奥克兰 (UTC+13)' }
];

export const LANGUAGE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文 · zh-CN', languages: ['zh-CN', 'zh'] },
  { value: 'zh-TW', label: '繁體中文 · zh-TW', languages: ['zh-TW', 'zh'] },
  { value: 'en-US', label: 'English (US) · en-US', languages: ['en-US', 'en'] },
  { value: 'en-GB', label: 'English (UK) · en-GB', languages: ['en-GB', 'en'] },
  { value: 'en-CA', label: 'English (Canada) · en-CA', languages: ['en-CA', 'en'] },
  { value: 'en-AU', label: 'English (Australia) · en-AU', languages: ['en-AU', 'en'] },
  { value: 'en-SG', label: 'English (Singapore) · en-SG', languages: ['en-SG', 'en'] },
  { value: 'en-IN', label: 'English (India) · en-IN', languages: ['en-IN', 'en'] },
  { value: 'ja-JP', label: '日本語 · ja-JP', languages: ['ja-JP', 'ja'] },
  { value: 'ko-KR', label: '한국어 · ko-KR', languages: ['ko-KR', 'ko'] },
  { value: 'de-DE', label: 'Deutsch · de-DE', languages: ['de-DE', 'de'] },
  { value: 'fr-FR', label: 'Français · fr-FR', languages: ['fr-FR', 'fr'] },
  { value: 'es-ES', label: 'Español · es-ES', languages: ['es-ES', 'es'] },
  { value: 'it-IT', label: 'Italiano · it-IT', languages: ['it-IT', 'it'] },
  { value: 'nl-NL', label: 'Nederlands · nl-NL', languages: ['nl-NL', 'nl'] },
  { value: 'pt-BR', label: 'Português · pt-BR', languages: ['pt-BR', 'pt'] },
  { value: 'th-TH', label: 'ไทย · th-TH', languages: ['th-TH', 'th'] },
  { value: 'vi-VN', label: 'Tiếng Việt · vi-VN', languages: ['vi-VN', 'vi'] },
  { value: 'id-ID', label: 'Bahasa Indonesia · id-ID', languages: ['id-ID', 'id'] },
  { value: 'ru-RU', label: 'Русский · ru-RU', languages: ['ru-RU', 'ru'] }
];

export const RESOLUTION_OPTIONS = [
  { width: 1440, height: 900, label: '1440 × 900' },
  { width: 1512, height: 982, label: '1512 × 982' },
  { width: 1728, height: 1117, label: '1728 × 1117' },
  { width: 1920, height: 1080, label: '1920 × 1080' },
  { width: 2560, height: 1440, label: '2560 × 1440' }
];

export const CPU_OPTIONS = [2, 4, 6, 8, 12, 16];
export const MEMORY_OPTIONS = [2, 4, 8, 12, 16];
export const DPR_OPTIONS = [1, 1.25, 1.5, 2];

export const COLOR_THEMES = [
  { id: 'aurora', name: '极光', from: '#b8f36b', via: '#34d8c4', to: '#5b8cff' },
  { id: 'violet', name: '鸢尾', from: '#c4b5fd', via: '#8b7cf6', to: '#5b6cff' },
  { id: 'sunset', name: '落日', from: '#ffd08a', via: '#ff8b6b', to: '#f45d8c' },
  { id: 'ocean', name: '深海', from: '#7de2ff', via: '#3b9eff', to: '#5a63ff' },
  { id: 'rose', name: '蔷薇', from: '#ffb4d2', via: '#ff7ab6', to: '#b86bff' },
  { id: 'ember', name: '琥珀', from: '#ffe29a', via: '#ffb347', to: '#ff6a3d' },
  { id: 'mint', name: '薄荷', from: '#c9ffe5', via: '#5ce0b8', to: '#2aa8a0' },
  { id: 'graphite', name: '石墨', from: '#d7dce6', via: '#8e9bb3', to: '#4e5a72' }
];

export const GROUP_SUGGESTIONS = ['电商运营', '社媒矩阵', '广告投放', '测试环境', '未分组'];

export const SEARCH_ENGINES: { value: SearchEngine; name: string; home: string; query: string }[] = [
  { value: 'bing', name: 'Bing', home: 'https://www.bing.com', query: 'https://www.bing.com/search?q=' },
  { value: 'google', name: 'Google', home: 'https://www.google.com', query: 'https://www.google.com/search?q=' },
  { value: 'duckduckgo', name: 'DuckDuckGo', home: 'https://duckduckgo.com', query: 'https://duckduckgo.com/?q=' },
  { value: 'baidu', name: '百度', home: 'https://www.baidu.com', query: 'https://www.baidu.com/s?wd=' }
];

export function searchUrl(engine: SearchEngine, query: string): string {
  const item = SEARCH_ENGINES.find((e) => e.value === engine) ?? SEARCH_ENGINES[0];
  return item.query + encodeURIComponent(query);
}

export function uaFor(os: OsPlatform, chromeVersion: string): string {
  const major = chromeVersion.split('.')[0] || CHROME_MAJOR;
  const full = /^\d+(\.\d+){1,3}$/.test(chromeVersion) ? chromeVersion : major + '.0.0.0';
  const base = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + full + ' Safari/537.36';
  if (os === 'windows') return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' + base;
  if (os === 'linux') return 'Mozilla/5.0 (X11; Linux x86_64) ' + base;
  return 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' + base;
}

export function platformFor(os: OsPlatform): string {
  return os === 'windows' ? 'Win32' : os === 'linux' ? 'Linux x86_64' : 'MacIntel';
}

export function languageOption(code: string) {
  return LANGUAGE_OPTIONS.find((l) => l.value === code) ?? LANGUAGE_OPTIONS[0];
}

export function defaultTimezoneForLanguage(code: string): string {
  const map: Record<string, string> = {
    'zh-CN': 'Asia/Shanghai', 'zh-TW': 'Asia/Taipei', 'en-US': 'America/Los_Angeles', 'en-GB': 'Europe/London',
    'en-CA': 'America/Toronto', 'en-AU': 'Australia/Sydney', 'en-SG': 'Asia/Singapore', 'en-IN': 'Asia/Kolkata',
    'ja-JP': 'Asia/Tokyo', 'ko-KR': 'Asia/Seoul', 'de-DE': 'Europe/Berlin', 'fr-FR': 'Europe/Paris',
    'es-ES': 'Europe/Madrid', 'it-IT': 'Europe/Rome', 'nl-NL': 'Europe/Amsterdam', 'pt-BR': 'America/Sao_Paulo',
    'th-TH': 'Asia/Bangkok', 'vi-VN': 'Asia/Ho_Chi_Minh', 'id-ID': 'Asia/Jakarta', 'ru-RU': 'Europe/Moscow'
  };
  return map[code] ?? 'Asia/Shanghai';
}

export function generateSeed(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateFingerprint(os: OsPlatform = 'macos', partial: Partial<FingerprintConfig> = {}): FingerprintConfig {
  const gpu = gpusForOs(os)[0] ?? GPU_OPTIONS[0];
  const language = os === 'linux' ? 'en-US' : 'zh-CN';
  const base: FingerprintConfig = {
    os,
    chromeVersion: CHROME_MAJOR + '.0.0.0',
    userAgentMode: 'auto',
    customUserAgent: '',
    platform: platformFor(os),
    languages: languageOption(language).languages,
    timezone: os === 'linux' ? 'America/Los_Angeles' : defaultTimezoneForLanguage(language),
    cpuCores: os === 'macos' ? 8 : 8,
    memoryGb: 8,
    screenWidth: os === 'macos' ? 1512 : 1920,
    screenHeight: os === 'macos' ? 982 : 1080,
    devicePixelRatio: os === 'macos' ? 2 : 1,
    gpuVendor: gpu.vendor,
    gpuRenderer: gpu.renderer,
    canvasNoise: true,
    webglNoise: true,
    audioNoise: true,
    webrtcMode: 'proxy',
    doNotTrack: false,
    geoEnabled: false,
    latitude: 37.7749,
    longitude: -122.4194,
    blockTrackers: true
  };
  return { ...base, ...partial };
}

export function applyOsPreset(current: FingerprintConfig, os: OsPlatform): FingerprintConfig {
  const preset = generateFingerprint(os, {
    languages: current.languages,
    timezone: current.timezone,
    canvasNoise: current.canvasNoise,
    webglNoise: current.webglNoise,
    audioNoise: current.audioNoise,
    webrtcMode: current.webrtcMode,
    doNotTrack: current.doNotTrack,
    geoEnabled: current.geoEnabled,
    latitude: current.latitude,
    longitude: current.longitude,
    blockTrackers: current.blockTrackers
  });
  return preset;
}

export function resolveUserAgent(fp: FingerprintConfig): string {
  if (fp.userAgentMode === 'custom' && fp.customUserAgent.trim()) return fp.customUserAgent.trim();
  return uaFor(fp.os, fp.chromeVersion);
}

export function osFromUserAgent(ua: string): OsPlatform | null {
  if (/Windows NT/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macos';
  if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return 'linux';
  return null;
}

export function expectedChromeVersion(cpu: number, memory: number): { cpu: number; memory: number } {
  return { cpu, memory };
}

export interface HealthCheck { label: string; ok: boolean; hint?: string }
export interface HealthResult { score: number; checks: HealthCheck[] }

export function computeProfileHealth(profile: FingerprintProfile, proxy?: ProxyEndpoint | null): HealthResult {
  const fp = profile.fingerprint;
  const ua = resolveUserAgent(fp);
  const uaOs = osFromUserAgent(ua);
  const uaOk = uaOs === fp.os;
  const platformOk = fp.platform === platformFor(fp.os);
  const langRegion = fp.languages[0]?.split('-')[1] ?? '';
  const tz = fp.timezone;
  const tzMatches: Record<string, string[]> = {
    CN: ['Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Chongqing', 'Asia/Urumqi'],
    TW: ['Asia/Taipei'], HK: ['Asia/Hong_Kong'], US: ['America/'], CA: ['America/'], BR: ['America/'], JP: ['Asia/Tokyo'], KR: ['Asia/Seoul'],
    SG: ['Asia/Singapore'], TH: ['Asia/Bangkok'], IN: ['Asia/Kolkata'], AE: ['Asia/Dubai'], GB: ['Europe/London'], DE: ['Europe/Berlin'],
    FR: ['Europe/Paris'], NL: ['Europe/Amsterdam'], ES: ['Europe/Madrid'], IT: ['Europe/Rome'], RU: ['Europe/Moscow', 'Asia/Novosibirsk', 'Asia/Irkutsk', 'Asia/Vladivostok'], AU: ['Australia/'], NZ: ['Pacific/Auckland'],
    VN: ['Asia/Ho_Chi_Minh'], ID: ['Asia/Jakarta']
  };
  const expected = tzMatches[langRegion] ?? [];
  const tzOk = expected.length === 0 ? true : expected.some((part) => (part.endsWith('/') ? tz.startsWith(part) : tz === part));
  const webrtcOk = !(profile.proxyId && fp.webrtcMode === 'real');
  const checks: HealthCheck[] = [
    { label: 'UA 与系统一致', ok: uaOk, hint: uaOk ? 'User-Agent 中的系统标识与所选系统吻合' : 'User-Agent 与所选操作系统不匹配' },
    { label: '平台标识一致', ok: platformOk, hint: platformOk ? 'navigator.platform 与系统匹配' : 'navigator.platform 与所选系统不匹配' },
    { label: '时区与语言协调', ok: tzOk, hint: tzOk ? '时区与语言地区自然协调' : '语言地区与时区跨区，建议统一' },
    { label: 'Canvas 噪声', ok: fp.canvasNoise, hint: fp.canvasNoise ? '已开启像素级微噪声' : '未开启，可能暴露唯一画布指纹' },
    { label: 'WebGL 伪装', ok: fp.webglNoise, hint: fp.webglNoise ? '已启用显卡与渲染器伪装' : '未启用 WebGL 伪装' },
    { label: 'Audio 噪声', ok: fp.audioNoise, hint: fp.audioNoise ? '已开启音频指纹扰动' : '未开启音频指纹扰动' },
    { label: 'WebRTC 防泄漏', ok: webrtcOk, hint: webrtcOk ? (fp.webrtcMode === 'disabled' ? 'WebRTC 已禁用' : '已限制非代理 UDP 泄漏') : '使用代理时建议关闭真实 WebRTC' }
  ];
  if (profile.proxyId && proxy) {
    const preset = regionPresetForProxyCheck(proxy.lastCheck);
    if (preset) {
      const language = languageOption(fp.languages[0] ?? '');
      const regionOk = fp.timezone === preset.timezone && language.value === preset.language;
      checks.push({
        label: '代理地区与指纹一致',
        ok: regionOk,
        hint: regionOk
          ? '时区与语言已对齐代理出口地区'
          : `代理出口为${regionPresetLabel(preset)}，建议使用 ${preset.timezone} 与 ${preset.language}`
      });
    }
  }
  let score = 100;
  for (const c of checks) if (!c.ok) score -= c.label.includes('UA') || c.label.includes('平台') ? 16 : 10;
  return { score: Math.max(35, score), checks };
}

export function themeColors(id: string) {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0];
}

export function normalizeHttpUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^(https?|file|about|chrome|data):/i.test(value)) return value;
  if (/^((localhost|127\.0\.0\.1)(:\d+)?)(\/.*)?$/i.test(value)) return 'http://' + value;
  if (/^[^\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(value)) return 'https://' + value;
  return null;
}

export function prettyVersion(version: string): string {
  return version.replace(/^v/, '');
}

export function compareSemver(a: string, b: string): number {
  const pa = prettyVersion(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = prettyVersion(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}
/* ----------------------------- 代理出口地区预设 ----------------------------- */

export interface RegionTimezoneOverride {
  match: string[];
  timezone: string;
  latitude?: number;
  longitude?: number;
  city?: string;
}

export interface RegionPreset {
  countryCode: string;
  country: string;
  language: string;
  timezone: string;
  latitude: number;
  longitude: number;
  city: string;
  regionTimezones?: RegionTimezoneOverride[];
}

export const REGION_PRESETS: RegionPreset[] = [
  {
    countryCode: 'US', country: '美国', language: 'en-US', timezone: 'America/New_York', latitude: 40.7128, longitude: -74.006, city: '纽约',
    regionTimezones: [
      { match: ['california', 'nevada', 'oregon', 'washington'], timezone: 'America/Los_Angeles', latitude: 34.0522, longitude: -118.2437, city: '洛杉矶' },
      { match: ['colorado', 'utah', 'new mexico', 'montana', 'idaho', 'wyoming'], timezone: 'America/Denver', latitude: 39.7392, longitude: -104.9903, city: '丹佛' },
      { match: ['arizona'], timezone: 'America/Phoenix', latitude: 33.4484, longitude: -112.074, city: '凤凰城' },
      { match: ['texas', 'illinois', 'minnesota', 'missouri', 'louisiana', 'wisconsin', 'alabama', 'tennessee', 'iowa', 'kansas', 'oklahoma', 'nebraska', 'arkansas', 'mississippi', 'north dakota', 'south dakota'], timezone: 'America/Chicago', latitude: 32.7767, longitude: -96.797, city: '达拉斯' },
      { match: ['alaska'], timezone: 'America/Anchorage', latitude: 61.2181, longitude: -149.9003, city: '安克雷奇' },
      { match: ['hawaii'], timezone: 'Pacific/Honolulu', latitude: 21.3069, longitude: -157.8583, city: '檀香山' }
    ]
  },
  {
    countryCode: 'CA', country: '加拿大', language: 'en-CA', timezone: 'America/Toronto', latitude: 43.6532, longitude: -79.3832, city: '多伦多',
    regionTimezones: [
      { match: ['british columbia', 'yukon'], timezone: 'America/Vancouver', latitude: 49.2827, longitude: -123.1207, city: '温哥华' },
      { match: ['alberta', 'northwest territories'], timezone: 'America/Edmonton', latitude: 53.5461, longitude: -113.4938, city: '埃德蒙顿' },
      { match: ['manitoba', 'nunavut'], timezone: 'America/Winnipeg', latitude: 49.8951, longitude: -97.1384, city: '温尼伯' },
      { match: ['nova scotia', 'new brunswick', 'prince edward island', 'newfoundland'], timezone: 'America/Halifax', latitude: 44.6488, longitude: -63.5752, city: '哈利法克斯' }
    ]
  },
  { countryCode: 'GB', country: '英国', language: 'en-GB', timezone: 'Europe/London', latitude: 51.5074, longitude: -0.1278, city: '伦敦' },
  { countryCode: 'DE', country: '德国', language: 'de-DE', timezone: 'Europe/Berlin', latitude: 52.52, longitude: 13.405, city: '柏林' },
  { countryCode: 'FR', country: '法国', language: 'fr-FR', timezone: 'Europe/Paris', latitude: 48.8566, longitude: 2.3522, city: '巴黎' },
  { countryCode: 'ES', country: '西班牙', language: 'es-ES', timezone: 'Europe/Madrid', latitude: 40.4168, longitude: -3.7038, city: '马德里' },
  { countryCode: 'IT', country: '意大利', language: 'it-IT', timezone: 'Europe/Rome', latitude: 41.9028, longitude: 12.4964, city: '罗马' },
  { countryCode: 'NL', country: '荷兰', language: 'nl-NL', timezone: 'Europe/Amsterdam', latitude: 52.3676, longitude: 4.9041, city: '阿姆斯特丹' },
  { countryCode: 'JP', country: '日本', language: 'ja-JP', timezone: 'Asia/Tokyo', latitude: 35.6762, longitude: 139.6503, city: '东京' },
  { countryCode: 'KR', country: '韩国', language: 'ko-KR', timezone: 'Asia/Seoul', latitude: 37.5665, longitude: 126.978, city: '首尔' },
  { countryCode: 'SG', country: '新加坡', language: 'en-SG', timezone: 'Asia/Singapore', latitude: 1.3521, longitude: 103.8198, city: '新加坡' },
  {
    countryCode: 'AU', country: '澳大利亚', language: 'en-AU', timezone: 'Australia/Sydney', latitude: -33.8688, longitude: 151.2093, city: '悉尼',
    regionTimezones: [
      { match: ['western australia'], timezone: 'Australia/Perth', latitude: -31.9505, longitude: 115.8605, city: '珀斯' },
      { match: ['queensland'], timezone: 'Australia/Brisbane', latitude: -27.4698, longitude: 153.0251, city: '布里斯班' },
      { match: ['south australia', 'northern territory'], timezone: 'Australia/Adelaide', latitude: -34.9285, longitude: 138.6007, city: '阿德莱德' },
      { match: ['victoria', 'tasmania', 'australian capital territory'], timezone: 'Australia/Melbourne', latitude: -37.8136, longitude: 144.9631, city: '墨尔本' }
    ]
  },
  {
    countryCode: 'BR', country: '巴西', language: 'pt-BR', timezone: 'America/Sao_Paulo', latitude: -23.5505, longitude: -46.6333, city: '圣保罗',
    regionTimezones: [
      { match: ['amazonas', 'roraima', 'rondonia', 'mato grosso', 'mato grosso do sul', 'acre'], timezone: 'America/Manaus', latitude: -3.119, longitude: -60.0217, city: '马瑙斯' }
    ]
  },
  { countryCode: 'IN', country: '印度', language: 'en-IN', timezone: 'Asia/Kolkata', latitude: 28.6139, longitude: 77.209, city: '新德里' },
  {
    countryCode: 'RU', country: '俄罗斯', language: 'ru-RU', timezone: 'Europe/Moscow', latitude: 55.7558, longitude: 37.6173, city: '莫斯科',
    regionTimezones: [
      { match: ['novosibirsk'], timezone: 'Asia/Novosibirsk', latitude: 55.0084, longitude: 82.9357, city: '新西伯利亚' },
      { match: ['irkutsk'], timezone: 'Asia/Irkutsk', latitude: 52.287, longitude: 104.305, city: '伊尔库茨克' },
      { match: ['primorsky', 'vladivostok', 'khabarovsk'], timezone: 'Asia/Vladivostok', latitude: 43.1155, longitude: 131.8855, city: '符拉迪沃斯托克' }
    ]
  },
  { countryCode: 'TW', country: '中国台湾', language: 'zh-TW', timezone: 'Asia/Taipei', latitude: 25.033, longitude: 121.5654, city: '台北' },
  { countryCode: 'TH', country: '泰国', language: 'th-TH', timezone: 'Asia/Bangkok', latitude: 13.7563, longitude: 100.5018, city: '曼谷' },
  { countryCode: 'VN', country: '越南', language: 'vi-VN', timezone: 'Asia/Ho_Chi_Minh', latitude: 10.8231, longitude: 106.6297, city: '胡志明市' },
  { countryCode: 'ID', country: '印度尼西亚', language: 'id-ID', timezone: 'Asia/Jakarta', latitude: -6.2088, longitude: 106.8456, city: '雅加达' }
];

/**
 * Resolve a proxy exit check to a coherent locale/timezone/coordinate preset.
 * For countries with multiple time zones (US, CA, AU, BR, RU) the proxy's region
 * name selects a more precise zone; unknown regions fall back to a major city.
 */
export function regionPresetForProxyCheck(check?: Pick<ProxyCheckResult, 'ok' | 'countryCode' | 'country' | 'region' | 'city'> | null): RegionPreset | null {
  if (!check || check.ok === false) return null;
  const code = (check.countryCode || countryCodeFromCountryName(check.country) || '').toUpperCase();
  if (!code) return null;
  const base = REGION_PRESETS.find((item) => item.countryCode === code);
  if (!base) return null;
  const region = (check.region || '').toLowerCase();
  if (region && base.regionTimezones) {
    const override = base.regionTimezones.find((item) => item.match.some((part) => region.includes(part)));
    if (override) {
      return {
        ...base,
        timezone: override.timezone,
        latitude: override.latitude ?? base.latitude,
        longitude: override.longitude ?? base.longitude,
        city: override.city ?? base.city
      };
    }
  }
  return base;
}

/** Map English country names from older proxy check results to ISO codes (supports pre-1.2.0 saved data). */
export function countryCodeFromCountryName(country?: string | null): string | undefined {
  if (!country) return undefined;
  const aliases: Record<string, string> = {
    'united states': 'US', 'united states of america': 'US', 'usa': 'US', 'u.s.': 'US',
    'canada': 'CA', 'united kingdom': 'GB', 'uk': 'GB', 'great britain': 'GB', 'england': 'GB',
    'germany': 'DE', 'deutschland': 'DE', 'france': 'FR', 'spain': 'ES', 'italy': 'IT',
    'netherlands': 'NL', 'the netherlands': 'NL', 'japan': 'JP', 'south korea': 'KR', 'korea': 'KR', 'republic of korea': 'KR',
    'singapore': 'SG', 'australia': 'AU', 'brazil': 'BR', 'india': 'IN', 'russia': 'RU', 'russian federation': 'RU',
    'taiwan': 'TW', 'china taiwan': 'TW', 'thailand': 'TH', 'vietnam': 'VN', 'viet nam': 'VN', 'indonesia': 'ID'
  };
  return aliases[country.trim().toLowerCase()];
}

export function regionPresetLabel(preset: RegionPreset | null | undefined): string {
  if (!preset) return '未知地区';
  return preset.country + (preset.city ? ' · ' + preset.city : '');
}
