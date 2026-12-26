export type AppTheme = 'dark' | 'light' | 'system';
export type OsPlatform = 'macos' | 'windows' | 'linux';
export type WebRtcMode = 'proxy' | 'disabled' | 'real';
export type SearchEngine = 'bing' | 'google' | 'duckduckgo' | 'baidu';
export type ProxyProtocol = 'http' | 'https' | 'socks5';
export type UpdateState = 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
export type ActivityType = 'launch' | 'close' | 'create' | 'update' | 'delete' | 'proxy' | 'import' | 'export' | 'clear' | 'update-app';

export interface FingerprintConfig {
  os: OsPlatform;
  chromeVersion: string;
  userAgentMode: 'auto' | 'custom';
  customUserAgent: string;
  platform: string;
  languages: string[];
  timezone: string;
  cpuCores: number;
  memoryGb: number;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  gpuVendor: string;
  gpuRenderer: string;
  canvasNoise: boolean;
  webglNoise: boolean;
  audioNoise: boolean;
  webrtcMode: WebRtcMode;
  doNotTrack: boolean;
  geoEnabled: boolean;
  latitude: number;
  longitude: number;
  blockTrackers: boolean;
}

export interface FingerprintProfile {
  id: string;
  name: string;
  group: string;
  note: string;
  colorTheme: string;
  seed: string;
  status: 'idle' | 'running';
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  fingerprint: FingerprintConfig;
  proxyId: string | null;
  startupUrls: string[];
  extensions: string[];
  searchEngine: SearchEngine;
}

export type ProfileInput = Omit<FingerprintProfile, 'id' | 'createdAt' | 'updatedAt' | 'lastOpenedAt' | 'status'> & {
  id?: string;
  seed?: string;
};

export interface BatchCreateOptions {
  count: number;
  namePrefix: string;
  group: string;
  os: OsPlatform;
  proxyMode: 'none' | 'rotate';
  randomizeHardware: boolean;
  syncRegion: boolean;
}

export interface BatchCreateResult {
  created: FingerprintProfile[];
  proxiesAssigned: number;
}

export interface ProxyCheckResult {
  ok: boolean;
  ip?: string;
  countryCode?: string;
  country?: string;
  region?: string;
  city?: string;
  flag?: string;
  latencyMs?: number;
  error?: string;
  checkedAt: string;
}

export interface ProxyEndpoint {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  hasPassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastCheck?: ProxyCheckResult;
}

export interface ProxyInput {
  id?: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
  clearPassword?: boolean;
}

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  message: string;
  detail?: string;
  profileId?: string;
  createdAt: string;
}

export interface AppSettings {
  theme: AppTheme;
  autoCheckUpdates: boolean;
  installedNotice?: string;
  lastUpdateCheckAt?: string;
}

export interface UpdateStatus {
  state: UpdateState;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  releaseUrl?: string;
  assetName?: string;
  assetSize?: number;
  progress?: number;
  error?: string;
  checkedAt?: string;
}

export interface AppInfo {
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
  repoUrl: string;
  isPackaged: boolean;
  dataDir: string;
  justUpdatedTo?: string;
}

export interface BootstrapData {
  profiles: FingerprintProfile[];
  proxies: ProxyEndpoint[];
  activities: ActivityEntry[];
  settings: AppSettings;
  updateStatus: UpdateStatus;
  appInfo: AppInfo;
  runningIds: string[];
}

export interface ImportResult {
  ok: boolean;
  code?: 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD' | 'INVALID_FILE' | 'CANCELED' | 'ERROR';
  message?: string;
  imported?: number;
}

export interface ExportResult {
  canceled: boolean;
  filePath?: string;
  encrypted?: boolean;
  error?: string;
}

export interface TabInfo {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  favicon?: string;
  loading: boolean;
  active: boolean;
  isNewTab: boolean;
  isDiagnostic: boolean;
  error?: string;
}

export interface BrowserInitData {
  windowId: number;
  profile: FingerprintProfile;
  theme: AppTheme;
  resolvedTheme: 'dark' | 'light';
  tabs: TabInfo[];
  activeTabId: string;
  version: string;
  blockedCount: number;
  searchEngine: SearchEngine;
}

export interface BrowserState {
  space: Pick<FingerprintProfile, 'name' | 'colorTheme'>;
  tabs: TabInfo[];
  activeTabId: string;
  theme: AppTheme;
  resolvedTheme: 'dark' | 'light';
  blockedCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
}

export interface SelectDirectoryResult {
  canceled: boolean;
  path?: string;
}
