import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import type { UpdateStatus } from '../shared/types';
import { APP_REPO, compareSemver, prettyVersion } from '../shared/presets';

interface GithubAsset { name: string; browser_download_url: string; size: number; digest?: string | null; content_type?: string }
interface GithubRelease { tag_name: string; name?: string; body?: string; html_url: string; published_at?: string; assets: GithubAsset[]; draft?: boolean; prerelease?: boolean }
interface HttpResponse { statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }

export interface UpdateManagerOptions {
  currentVersion: string;
  dataDir: string;
  onStatus: (status: UpdateStatus) => void;
  getAutoCheck: () => boolean;
  onChecked?: (status: UpdateStatus) => void;
}

const USER_AGENT = 'Vela-Updater/1.0 (macOS; +https://github.com/tanghu55/vela-fingerprint-browser)';

function fetchBuffer(url: string, redirects = 5, timeoutMs = 20000): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    if (redirects < 0) { reject(new Error('重定向次数过多')); return; }
    let parsed: URL;
    try { parsed = new URL(url); } catch { reject(new Error('无效的更新地址')); return; }
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(parsed, { headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/vnd.github+json, application/octet-stream' } }, (res) => {
      const status = res.statusCode || 0;
      const location = res.headers.location;
      if (location && status >= 300 && status < 400) {
        res.resume();
        const next = new URL(location, parsed).toString();
        fetchBuffer(next, redirects - 1, timeoutMs).then(resolve, reject);
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > 16 * 1024 * 1024) { req.destroy(new Error('响应内容过大')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ statusCode: status, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
  });
}

function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\"'\"'") + "'";
}

export class UpdateManager {
  private currentVersion: string;
  private dataDir: string;
  private onStatus: (status: UpdateStatus) => void;
  private getAutoCheck: () => boolean;
  private onChecked?: (status: UpdateStatus) => void;
  private status: UpdateStatus;
  private release: GithubRelease | null = null;
  private selectedAsset: GithubAsset | null = null;
  private expectedSha256 = '';
  private downloadUrl = '';
  private downloadedZipPath = '';
  private checkingPromise: Promise<UpdateStatus> | null = null;
  private timers: NodeJS.Timeout[] = [];
  installing = false;

  constructor(options: UpdateManagerOptions) {
    this.currentVersion = prettyVersion(options.currentVersion);
    this.dataDir = options.dataDir;
    this.onStatus = options.onStatus;
    this.getAutoCheck = options.getAutoCheck;
    this.onChecked = options.onChecked;
    this.status = { state: 'idle', currentVersion: this.currentVersion };
  }

  getStatus(): UpdateStatus {
    return { ...this.status };
  }

  private setStatus(patch: Partial<UpdateStatus>): UpdateStatus {
    this.status = { ...this.status, ...patch, currentVersion: this.currentVersion };
    this.onStatus(this.getStatus());
    return this.getStatus();
  }

  private errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('ENOTFOUND') || message.includes('EAI_AGAIN') || message.includes('ECONNREFUSED') || message.includes('ECONNRESET') || message.includes('socket hang up')) return '网络连接失败，请检查网络后重试';
    if (message.includes('请求超时')) return '检查更新超时，请稍后重试';
    return message || '检查更新失败';
  }

  scheduleAutoCheck(): void {
    if (process.env.VELA_DISABLE_UPDATE === '1') return;
    const initial = setTimeout(() => { if (this.getAutoCheck()) void this.check(false); }, 3500);
    const interval = setInterval(() => { if (this.getAutoCheck() && !this.installing) void this.check(false); }, 6 * 60 * 60 * 1000);
    initial.unref?.();
    interval.unref?.();
    this.timers.push(initial, interval);
  }

  dispose(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  async check(manual = false): Promise<UpdateStatus> {
    if (this.installing) return this.getStatus();
    if (this.status.state === 'downloading') return this.getStatus();
    if (this.checkingPromise) return this.checkingPromise;
    this.checkingPromise = this.performCheck(manual).finally(() => { this.checkingPromise = null; });
    return this.checkingPromise;
  }

  private async performCheck(manual: boolean): Promise<UpdateStatus> {
    this.setStatus({ state: 'checking', error: undefined, checkedAt: new Date().toISOString() });
    try {
      const response = await fetchBuffer('https://api.github.com/repos/' + APP_REPO + '/releases/latest');
      if (response.statusCode === 404) {
        const status = this.setStatus({ state: 'not-available', latestVersion: undefined, releaseNotes: undefined, releaseUrl: undefined, checkedAt: new Date().toISOString() });
        this.onChecked?.(status);
        return status;
      }
      if (response.statusCode === 403) throw new Error('GitHub API 访问频率受限，请稍后重试');
      if (response.statusCode !== 200) throw new Error('更新服务返回异常（HTTP ' + response.statusCode + '）');
      let release: GithubRelease;
      try { release = JSON.parse(response.body.toString('utf8')) as GithubRelease; } catch { throw new Error('更新信息解析失败'); }
      if (!release || !release.tag_name || !Array.isArray(release.assets)) throw new Error('更新信息格式异常');
      const latest = prettyVersion(release.tag_name);
      const releaseUrl = release.html_url || 'https://github.com/' + APP_REPO + '/releases/latest';
      if (compareSemver(latest, this.currentVersion) <= 0) {
        const status = this.setStatus({
          state: 'not-available', latestVersion: latest, releaseName: release.name || 'v' + latest,
          releaseNotes: (release.body || '').slice(0, 12000), publishedAt: release.published_at, releaseUrl,
          checkedAt: new Date().toISOString(), error: undefined, progress: undefined, assetName: undefined
        });
        this.onChecked?.(status);
        return status;
      }
      const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
      const wantedName = 'Vela-' + latest + '-' + arch + '.zip';
      const asset = release.assets.find((a) => a.name === wantedName)
        || release.assets.find((a) => a.name.startsWith('Vela-' + latest + '-' + arch) && a.name.endsWith('.zip'))
        || release.assets.find((a) => a.name.startsWith('Vela-' + latest + '-universal') && a.name.endsWith('.zip'));
      if (!asset) throw new Error('新版本 ' + latest + ' 暂未提供适用于 macOS ' + arch + ' 的安装包');
      let sha256 = '';
      const digest = asset.digest || '';
      if (digest.startsWith('sha256:')) sha256 = digest.slice(7).toLowerCase();
      if (!sha256) {
        const sumsAsset = release.assets.find((a) => a.name === 'SHA256SUMS.txt');
        if (sumsAsset) {
          try {
            const sumsResponse = await fetchBuffer(sumsAsset.browser_download_url);
            if (sumsResponse.statusCode === 200) {
              for (const line of sumsResponse.body.toString('utf8').split('\n')) {
                const clean = line.trim();
                if (!clean) continue;
                const parts = clean.split(' ').filter(Boolean);
                if (parts.length >= 2) {
                  const hash = parts[0].toLowerCase();
                  const file = parts[parts.length - 1].replace(/^\*/, '');
                  if (file === asset.name && hash.length === 64) { sha256 = hash; break; }
                }
              }
            }
          } catch { /* handled below */ }
        }
      }
      if (!sha256 || sha256.length !== 64) throw new Error('发布包缺少 SHA-256 校验信息，已中止更新');
      this.release = release;
      this.selectedAsset = asset;
      this.expectedSha256 = sha256;
      this.downloadUrl = asset.browser_download_url;
      this.downloadedZipPath = '';
      const status = this.setStatus({
        state: 'available', latestVersion: latest, releaseName: release.name || 'v' + latest,
        releaseNotes: (release.body || '').slice(0, 12000), publishedAt: release.published_at, releaseUrl,
        assetName: asset.name, assetSize: asset.size, progress: undefined, error: undefined, checkedAt: new Date().toISOString()
      });
      this.onChecked?.(status);
      return status;
    } catch (error) {
      const status = this.setStatus({ state: 'error', error: manual ? this.errorMessage(error) : '检查更新失败：' + this.errorMessage(error), checkedAt: new Date().toISOString() });
      this.onChecked?.(status);
      return status;
    }
  }

  async download(): Promise<UpdateStatus> {
    if (this.installing) return this.getStatus();
    if (this.status.state === 'downloaded' && this.downloadedZipPath && fs.existsSync(this.downloadedZipPath)) return this.getStatus();
    if (this.status.state !== 'available' || !this.selectedAsset || !this.expectedSha256) {
      return this.setStatus({ state: 'error', error: '当前没有可下载的更新，请先检查更新' });
    }
    this.setStatus({ state: 'downloading', progress: 0, error: undefined });
    const version = this.status.latestVersion || 'latest';
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    const dir = path.join(os.tmpdir(), 'vela-updates');
    fs.mkdirSync(dir, { recursive: true });
    const zipPath = path.join(dir, 'Vela-' + version + '-' + arch + '.zip');
    const partPath = zipPath + '.part';
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch { /* ignore */ }
    try {
      await this.downloadToFile(this.downloadUrl, partPath, this.selectedAsset.size);
      const hash = crypto.createHash('sha256');
      await new Promise<void>((resolve, reject) => {
        const stream = fs.createReadStream(partPath);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('end', () => resolve());
        stream.on('error', reject);
      });
      const actual = hash.digest('hex').toLowerCase();
      if (actual !== this.expectedSha256) {
        try { fs.unlinkSync(partPath); } catch { /* ignore */ }
        throw new Error('更新包校验失败，文件可能已损坏，请重新下载');
      }
      fs.renameSync(partPath, zipPath);
      this.downloadedZipPath = zipPath;
      return this.setStatus({ state: 'downloaded', progress: 100, assetName: path.basename(zipPath) });
    } catch (error) {
      try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch { /* ignore */ }
      return this.setStatus({ state: 'error', error: error instanceof Error ? error.message : '下载更新失败', progress: undefined });
    }
  }

  private downloadToFile(url: string, destination: string, expectedSize: number, redirects = 5): Promise<void> {
    return new Promise((resolve, reject) => {
      if (redirects < 0) { reject(new Error('下载重定向次数过多')); return; }
      let parsed: URL;
      try { parsed = new URL(url); } catch { reject(new Error('下载地址无效')); return; }
      const client = parsed.protocol === 'http:' ? http : https;
      const file = fs.createWriteStream(destination);
      let lastEmit = 0;
      let totalBytes = 0;
      let settled = false;
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        file.destroy();
        reject(error);
      };
      const req = client.get(parsed, { headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/octet-stream' } }, (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if (location && status >= 300 && status < 400) {
          res.resume();
          file.destroy();
          try { if (fs.existsSync(destination)) fs.unlinkSync(destination); } catch { /* ignore */ }
          const next = new URL(location, parsed).toString();
          this.downloadToFile(next, destination, expectedSize, redirects - 1).then(() => { settled = true; resolve(); }, fail);
          return;
        }
        if (status !== 200) { res.resume(); fail(new Error('下载更新包失败（HTTP ' + status + '）')); return; }
        const headerSize = Number(res.headers['content-length'] || 0);
        const total = expectedSize > 0 ? expectedSize : headerSize;
        res.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          fineWrite(file, chunk, fail);
          const now = Date.now();
          if (now - lastEmit > 140) {
            lastEmit = now;
            const progress = total > 0 ? Math.min(99.5, Math.round((totalBytes / total) * 1000) / 10) : undefined;
            if (progress != null) this.setStatus({ progress });
          }
        });
        res.on('end', () => {
          if (settled) return;
          file.end(() => { if (!settled) { settled = true; resolve(); } });
        });
        res.on('error', (error) => fail(error));
      });
      req.setTimeout(120000, () => req.destroy(new Error('下载超时，请检查网络后重试')));
      req.on('error', (error) => fail(error));
      file.on('error', (error) => fail(error));
    });
  }

  install(): { ok: boolean; error?: string } {
    if (this.installing) return { ok: false, error: '更新正在准备中' };
    if (this.status.state !== 'downloaded' || !this.downloadedZipPath || !fs.existsSync(this.downloadedZipPath)) {
      return { ok: false, error: '更新包尚未下载完成' };
    }
    if (process.platform !== 'darwin') return { ok: false, error: '当前版本仅支持在 macOS 上自动更新' };
    if (!app.isPackaged) return { ok: false, error: '开发模式下不执行自替换更新，请在打包后的 Vela 应用中体验' };
    const version = this.status.latestVersion || 'latest';
    const exe = app.getPath('exe');
    const appBundle = path.dirname(path.dirname(path.dirname(exe)));
    if (!appBundle.endsWith('.app') || !fs.existsSync(appBundle)) return { ok: false, error: '无法定位当前应用包' };
    try { fs.accessSync(appBundle, fs.constants.W_OK); fs.accessSync(path.dirname(appBundle), fs.constants.W_OK); } catch {
      return { ok: false, error: '当前应用所在目录不可写，请将 Vela 移至用户有写入权限的位置后重试' };
    }
    this.installing = true;
    try { fs.mkdirSync(this.dataDir, { recursive: true }); } catch { /* ignore */ }
    const logFile = path.join(this.dataDir, 'update.log');
    const stageDir = path.join(os.tmpdir(), 'vela-update-stage-' + version + '-' + Date.now());
    const scriptPath = path.join(os.tmpdir(), 'vela-update-' + version + '-' + Date.now() + '.sh');
    const relaunchDataDir = process.env.VELA_DATA_DIR ? path.resolve(process.env.VELA_DATA_DIR) : '';
    const openLine = '  /usr/bin/open -na "$APP" --args "--updated-to=$VERSION"' + (relaunchDataDir ? ' ' + shellQuote('--vela-data-dir=' + relaunchDataDir) : '');
    const lines = [
      '#!/bin/bash',
      'exec >> ' + shellQuote(logFile) + ' 2>&1',
      'unset ELECTRON_RUN_AS_NODE',
      'echo "[$(date)] update helper started for v' + version + '"',
      'APP=' + shellQuote(appBundle),
      'ZIP=' + shellQuote(this.downloadedZipPath),
      'STAGE=' + shellQuote(stageDir),
      'VERSION=' + shellQuote(version),
      'PID=' + String(process.pid),
      'for i in $(seq 1 160); do',
      '  if ! kill -0 "$PID" 2>/dev/null; then break; fi',
      '  sleep 0.25',
      'done',
      'if kill -0 "$PID" 2>/dev/null; then echo "old process still alive, aborting"; exit 11; fi',
      'rm -rf "$STAGE"; mkdir -p "$STAGE" || exit 12',
      '/usr/bin/ditto -x -k "$ZIP" "$STAGE" || { echo "unzip failed"; exit 13; }',
      'NEW_APP="$STAGE/Vela.app"',
      'if [ ! -d "$NEW_APP" ]; then echo "Vela.app missing after unzip"; exit 14; fi',
      'BACKUP="$APP.vela-backup"',
      'rm -rf "$BACKUP"',
      'mv "$APP" "$BACKUP" || { echo "cannot move current app"; exit 15; }',
      'if mv "$NEW_APP" "$APP"; then',
      '  /usr/bin/xattr -dr com.apple.quarantine "$APP" >/dev/null 2>&1 || true',
      '  rm -rf "$BACKUP" "$STAGE" "$ZIP"',
      openLine,
      '  echo "UPDATE_OK $(date)"',
      'else',
      '  echo "failed to place new app, rolling back"',
      '  mv "$BACKUP" "$APP"',
      '  exit 16',
      'fi',
      ''
    ];
    try {
      fs.writeFileSync(scriptPath, lines.join('\n'), { mode: 0o700 });
      fs.appendFileSync(logFile, '[' + new Date().toISOString() + '] scheduling update to v' + version + ' from ' + appBundle + '\n', { mode: 0o600 });
      const child = spawn('/bin/bash', [scriptPath], { detached: true, stdio: 'ignore', env: process.env });
      child.unref();
      setTimeout(() => { app.quit(); }, 380);
      return { ok: true };
    } catch (error) {
      this.installing = false;
      return { ok: false, error: error instanceof Error ? error.message : '启动更新助手失败' };
    }
  }
}

function fineWrite(stream: fs.WriteStream, chunk: Buffer, fail: (error: Error) => void): void {
  try {
    if (!stream.write(chunk)) { /* backpressure handled by OS buffer for update-size files */ }
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)));
  }
}
