import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOsPreset, compareSemver, computeProfileHealth, generateFingerprint, generateSeed, normalizeHttpUrl, osFromUserAgent, platformFor, regionPresetForProxyCheck, regionPresetLabel, resolveUserAgent, searchUrl, uaFor } from '../.build/presets.mjs';

function makeProfile(overrides = {}) {
  const fp = generateFingerprint(overrides.os || 'macos', overrides.fingerprint || {});
  return {
    id: 'test-profile', name: 'Test', group: 'QA', note: '', colorTheme: 'aurora', seed: 'abc123', status: 'idle',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    fingerprint: fp, proxyId: overrides.proxyId ?? null, startupUrls: [], extensions: [], searchEngine: 'bing', ...overrides, fingerprint: fp
  };
}

test('generates coherent OS user agents and platforms', () => {
  assert.match(uaFor('macos', '156.0.0.0'), /Macintosh; Intel Mac OS X/);
  assert.match(uaFor('windows', '156.0.0.0'), /Windows NT 10.0; Win64; x64/);
  assert.match(uaFor('linux', '156.0.0.0'), /X11; Linux x86_64/);
  assert.equal(platformFor('macos'), 'MacIntel');
  assert.equal(osFromUserAgent(uaFor('windows', '156')), 'windows');
  assert.equal(resolveUserAgent(makeProfile().fingerprint).includes('Chrome/156.0.0.0'), true);
});

test('fresh generated profiles are healthy and coherent', () => {
  const health = computeProfileHealth(makeProfile());
  assert.equal(health.score, 100, JSON.stringify(health.checks));
  const win = computeProfileHealth(makeProfile({ os: 'windows' }));
  assert.equal(win.score, 100, JSON.stringify(win.checks));
});

test('health score drops for misleading fingerprints', () => {
  const profile = makeProfile({ fingerprint: { userAgentMode: 'custom', customUserAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/156.0.0.0 Safari/537.36', canvasNoise: false, webglNoise: false, audioNoise: false, timezone: 'America/New_York' }, proxyId: 'p1' });
  profile.fingerprint.webrtcMode = 'real';
  const health = computeProfileHealth(profile);
  assert.ok(health.score < 70, 'expected low score, got ' + health.score);
  const failed = health.checks.filter((c) => !c.ok).map((c) => c.label);
  assert.ok(failed.includes('UA 与系统一致'));
  assert.ok(failed.includes('时区与语言协调'));
  assert.ok(failed.includes('Canvas 噪声'));
  assert.ok(failed.includes('WebRTC 防泄漏'));
});

test('applyOsPreset keeps privacy switches and locale', () => {
  const fp = generateFingerprint('macos', { languages: ['ja-JP', 'ja'], timezone: 'Asia/Tokyo', canvasNoise: false, doNotTrack: true });
  const next = applyOsPreset(fp, 'windows');
  assert.equal(next.os, 'windows');
  assert.equal(next.platform, 'Win32');
  assert.deepEqual(next.languages, ['ja-JP', 'ja']);
  assert.equal(next.timezone, 'Asia/Tokyo');
  assert.equal(next.canvasNoise, false);
  assert.equal(next.doNotTrack, true);
  assert.match(next.gpuRenderer, /Direct3D11|Radeon|Intel/);
});

test('proxy exit checks resolve to coherent locale, timezone and coordinates', () => {
  const la = regionPresetForProxyCheck({ ok: true, countryCode: 'us', region: 'California', city: 'Los Angeles' });
  assert.equal(la?.language, 'en-US');
  assert.equal(la?.timezone, 'America/Los_Angeles');
  assert.equal(la?.latitude, 34.0522);
  assert.equal(regionPresetLabel(la), '美国 · 洛杉矶');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'US', region: 'Texas' })?.timezone, 'America/Chicago');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'US', region: 'Somewhere Else' })?.timezone, 'America/New_York');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'JP', region: 'Tokyo' })?.timezone, 'Asia/Tokyo');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'CA', region: 'British Columbia' })?.timezone, 'America/Vancouver');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'AU', region: 'Queensland' })?.timezone, 'Australia/Brisbane');
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'GB' })?.language, 'en-GB');
  assert.equal(regionPresetForProxyCheck({ ok: true, country: 'United States', region: 'California' })?.timezone, 'America/Los_Angeles');
  assert.equal(regionPresetForProxyCheck({ ok: true, country: 'Japan' })?.language, 'ja-JP');
  assert.equal(regionPresetForProxyCheck({ ok: false, countryCode: 'US' }), null);
  assert.equal(regionPresetForProxyCheck({ ok: true, countryCode: 'ZZ' }), null);
  assert.equal(regionPresetForProxyCheck(null), null);
});

test('health score accounts for proxy exit coherence when the exit region is known', () => {
  const proxy = { id: 'p1', name: 'LA exit', protocol: 'http', host: '127.0.0.1', port: 8080, hasPassword: false, createdAt: '', updatedAt: '', lastCheck: { ok: true, countryCode: 'US', country: 'United States', region: 'California', city: 'Los Angeles', checkedAt: '' } };
  const good = makeProfile({ os: 'windows', proxyId: 'p1', fingerprint: { languages: ['en-US', 'en'], timezone: 'America/Los_Angeles' } });
  const goodHealth = computeProfileHealth(good, proxy);
  const proxyCheck = goodHealth.checks.find((c) => c.label === '代理地区与指纹一致');
  assert.ok(proxyCheck, 'proxy coherence check should be present');
  assert.equal(proxyCheck.ok, true);
  assert.equal(goodHealth.score, 100, JSON.stringify(goodHealth.checks));
  const bad = makeProfile({ os: 'windows', proxyId: 'p1', fingerprint: { languages: ['zh-CN', 'zh'], timezone: 'Asia/Shanghai' } });
  const badHealth = computeProfileHealth(bad, proxy);
  assert.equal(badHealth.checks.find((c) => c.label === '代理地区与指纹一致')?.ok, false);
  assert.ok(badHealth.score < 100);
  assert.equal(computeProfileHealth(good).checks.some((c) => c.label === '代理地区与指纹一致'), false);
});

test('semver comparison and seeds behave', () => {
  assert.equal(compareSemver('v1.0.1', '1.0.0'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.1'), -1);
  assert.equal(compareSemver('1.10.0', '1.9.9'), 1);
  assert.match(generateSeed(), /^[0-9a-f]{16}$/);
});

test('search and address normalization', () => {
  assert.equal(searchUrl('bing', '指纹 浏览器'), 'https://www.bing.com/search?q=%E6%8C%87%E7%BA%B9%20%E6%B5%8F%E8%A7%88%E5%99%A8');
  assert.equal(normalizeHttpUrl('example.com'), 'https://example.com');
  assert.equal(normalizeHttpUrl('http://localhost:3000'), 'http://localhost:3000');
  assert.equal(normalizeHttpUrl('hello world'), null);
});
