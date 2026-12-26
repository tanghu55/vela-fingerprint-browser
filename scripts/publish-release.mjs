import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = resolveRoot();
function resolveRoot() { return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); }
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const repo = process.env.GITHUB_REPOSITORY || 'tanghu55/vela-fingerprint-browser';
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const args = process.argv.slice(2);
function argValue(name) { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : ''; }
const tag = argValue('--tag') || ('v' + pkg.version);
const version = tag.replace(/^v/, '');
const draft = args.includes('--draft');
const prerelease = args.includes('--prerelease');
if (!token) { console.error('缺少 GITHUB_TOKEN 或 GH_TOKEN 环境变量'); process.exit(1); }
const releaseDir = path.join(root, 'release');
const wanted = [
  'Vela-' + version + '-arm64.dmg', 'Vela-' + version + '-x64.dmg',
  'Vela-' + version + '-arm64.zip', 'Vela-' + version + '-x64.zip'
];
const present = wanted.filter((name) => fs.existsSync(path.join(releaseDir, name)));
if (!present.length) { console.error('release/ 下没有找到 ' + version + ' 的安装包，请先运行 npm run dist -- --arm64 --x64'); process.exit(1); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
const sums = present.map((name) => sha256(path.join(releaseDir, name)) + '  ' + name).join('\n') + '\n';
fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), sums);
const assets = [...present, 'latest-mac.yml', 'SHA256SUMS.txt'].filter((name) => fs.existsSync(path.join(releaseDir, name)));

function changelogFor(v) {
  try {
    const text = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
    const start = text.indexOf('## [' + v + ']');
    if (start < 0) return '';
    const rest = text.slice(start);
    const next = rest.indexOf('\n## [', 5);
    return (next > 0 ? rest.slice(0, next) : rest).trim();
  } catch { return ''; }
}
const notesFile = argValue('--notes-file');
const releaseNotes = notesFile ? fs.readFileSync(notesFile, 'utf8') : (changelogFor(version) || 'Vela v' + version + ' 发布。');
const body = releaseNotes + '\n\n---\n**安装包校验**：下载 `SHA256SUMS.txt` 后运行 `shasum -a 256 -c SHA256SUMS.txt`。\n**自动更新**：已安装旧版本的用户可在应用左下角更新卡片中一键升级。\n\nGitHub Actions 也可通过 `v*` 标签自动构建并发布。';
const apiBase = 'https://api.github.com/repos/' + repo;
const headers = { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Vela-Release-Bot' };
async function api(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error('GitHub API ' + res.status + ': ' + (data && data.message ? data.message : text));
  return data;
}
async function main() {
  let release = null;
  try { release = await api(apiBase + '/releases/tags/' + encodeURIComponent(tag)); } catch (error) { if (!String(error.message).includes('404')) throw error; }
  if (release) {
    console.log('▸ 更新现有 Release ' + tag);
    release = await api(apiBase + '/releases/' + release.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Vela ' + tag, body, draft, prerelease }) });
  } else {
    console.log('▸ 创建 Release ' + tag);
    release = await api(apiBase + '/releases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tag_name: tag, target_commitish: 'main', name: 'Vela ' + tag, body, draft, prerelease, generate_release_notes: false }) });
  }
  const existing = new Map((release.assets || []).map((a) => [a.name, a.id]));
  for (const name of assets) {
    const filePath = path.join(releaseDir, name);
    const buffer = fs.readFileSync(filePath);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    if (existing.has(name)) {
      const old = (release.assets || []).find((a) => a.name === name);
      if (old && old.digest === 'sha256:' + hash) { console.log('  = ' + name + ' 未变化，跳过'); continue; }
      console.log('  ↻ 替换 ' + name);
      await api(apiBase + '/releases/assets/' + existing.get(name), { method: 'DELETE' });
    }
    const uploadBase = String(release.upload_url).replace('{?name,label}', '');
    const uploadUrl = uploadBase + '?name=' + encodeURIComponent(name);
    console.log('  ↑ 上传 ' + name + ' (' + (buffer.length / 1024 / 1024).toFixed(1) + ' MB)');
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(uploadUrl, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': String(buffer.length) }, body: buffer });
        if (!res.ok) { const t = await res.text(); throw new Error('上传失败 HTTP ' + res.status + ': ' + t.slice(0, 300)); }
        lastError = null; break;
      } catch (error) { lastError = error; console.warn('  第 ' + attempt + ' 次上传失败：' + error.message); await new Promise((r) => setTimeout(r, 2500 * attempt)); }
    }
    if (lastError) throw lastError;
  }
  console.log('✓ 发布完成：' + release.html_url);
  console.log('  资产：' + assets.join(', '));
}
main().catch((error) => { console.error('发布失败：' + error.message); process.exit(1); });
