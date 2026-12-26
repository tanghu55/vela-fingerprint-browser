import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildAcceptLanguageHeader, buildClientHintHeaders, buildFingerprintScript, buildUserAgentMetadata, normalizeChromeVersion } from '../.build/fingerprints.mjs';
import { generateFingerprint } from '../.build/presets.mjs';

function makeProfile(overrides = {}) {
  const os = overrides.os || 'macos';
  const fp = generateFingerprint(os, overrides.fingerprint || {});
  return { id: 'profile-' + (overrides.seed || 'seed1'), name: 'Test', group: 'QA', note: '', colorTheme: 'aurora', seed: overrides.seed || 'seed1', status: 'idle', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', fingerprint: fp, proxyId: null, startupUrls: [], extensions: [], searchEngine: 'bing' };
}

function makeSandbox(profile, extraGlobals = {}) {
  const navProto = {};
  const navigator = Object.create(navProto);
  navigator.geolocation = {
    getCurrentPosition() { throw new Error('native geolocation should be overridden'); },
    watchPosition() { return 0; }, clearWatch() {}
  };
  const screenProto = {};
  const screen = Object.create(screenProto);
  const sandbox = { console, setTimeout, navigator, screen, ...extraGlobals };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(buildFingerprintScript(profile), sandbox);
  return sandbox;
}

test('normalizes chrome version and headers', () => {
  assert.equal(normalizeChromeVersion('156'), '156.0.0.0');
  assert.equal(normalizeChromeVersion('156.0.7000.50'), '156.0.7000.50');
  assert.equal(buildAcceptLanguageHeader(['zh-CN', 'zh', 'en']), 'zh-CN,zh;q=0.9,en;q=0.8');
  const profile = makeProfile({ fingerprint: { languages: ['en-US', 'en'], doNotTrack: true } });
  const headers = buildClientHintHeaders(profile);
  assert.equal(headers['Sec-CH-UA-Platform'], '"macOS"');
  assert.equal(headers['Sec-CH-UA-Mobile'], '?0');
  assert.equal(headers['DNT'], '1');
  assert.equal(headers['Accept-Language'], 'en-US,en;q=0.9');
  const meta = buildUserAgentMetadata(profile);
  assert.equal(meta.metadata.platform, 'macOS');
  assert.equal(meta.metadata.architecture, 'x86');
});

test('injects navigator, screen and high entropy hints', async () => {
  const profile = makeProfile({ os: 'windows', fingerprint: { languages: ['en-US', 'en'], timezone: 'America/New_York', cpuCores: 12, memoryGb: 16, screenWidth: 2560, screenHeight: 1440, devicePixelRatio: 2, gpuVendor: 'Google Inc. (NVIDIA)', gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)' } });
  const sandbox = makeSandbox(profile);
  const nav = sandbox.navigator;
  assert.match(nav.userAgent, /Windows NT 10.0; Win64; x64/);
  assert.equal(nav.platform, 'Win32');
  assert.equal(nav.language, 'en-US');
  assert.deepEqual(Array.from(nav.languages), ['en-US', 'en']);
  assert.equal(Object.isFrozen(nav.languages), true);
  assert.equal(nav.hardwareConcurrency, 12);
  assert.equal(nav.deviceMemory, 16);
  assert.equal(nav.webdriver, false);
  assert.equal(nav.vendor, 'Google Inc.');
  assert.equal(nav.userAgentData.platform, 'Windows');
  const high = await nav.userAgentData.getHighEntropyValues(['uaFullVersion', 'platformVersion', 'bitness']);
  assert.equal(high.uaFullVersion, '156.0.0.0');
  assert.equal(high.platformVersion, '15.0.0');
  assert.equal(high.bitness, '64');
  assert.equal(sandbox.screen.width, 2560);
  assert.equal(sandbox.screen.height, 1440);
  assert.equal(sandbox.screen.availHeight, 1400);
  assert.equal(sandbox.devicePixelRatio, 2);
  const toStr = vm.runInContext('Function.prototype.toString.call(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), "hardwareConcurrency").get)', sandbox);
  assert.ok(toStr.includes('[native code]'), toStr);
});

test('falls back to timezone spoofing when CDP override is absent', () => {
  const profile = makeProfile({ fingerprint: { timezone: 'Asia/Tokyo', languages: ['ja-JP', 'ja'] } });
  const sandbox = makeSandbox(profile);
  const tz = vm.runInContext('Intl.DateTimeFormat().resolvedOptions().timeZone', sandbox);
  const offset = vm.runInContext('new Date("2026-01-15T00:00:00Z").getTimezoneOffset()', sandbox);
  assert.equal(tz, 'Asia/Tokyo');
  assert.equal(offset, -540);
});

test('spoofs WebGL vendor and renderer and adds deterministic pixel noise', () => {
  class WebGLRenderingContext { getParameter(p) { return 'real-' + p; } readPixels(x, y, w, h, f, t, pixels) { pixels.fill(100); } }
  class WebGL2RenderingContext extends WebGLRenderingContext {}
  const profile = makeProfile({ os: 'windows', fingerprint: { gpuVendor: 'Google Inc. (NVIDIA)', gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)' } });
  const sandbox = makeSandbox(profile, { WebGLRenderingContext, WebGL2RenderingContext, Uint8Array });
  const glProto = WebGLRenderingContext.prototype;
  assert.equal(glProto.getParameter.call({}, 37445), 'Google Inc. (NVIDIA)');
  assert.equal(glProto.getParameter.call({}, 37446), profile.fingerprint.gpuRenderer);
  assert.equal(glProto.getParameter.call({}, 7936), 'real-7936');
  const pixelsA = new Uint8Array(4 * 64 * 64);
  const pixelsB = new Uint8Array(4 * 64 * 64);
  glProto.readPixels.call({}, 0, 0, 64, 64, 6408, 5121, pixelsA);
  glProto.readPixels.call({}, 0, 0, 64, 64, 6408, 5121, pixelsB);
  assert.deepEqual(Array.from(pixelsA), Array.from(pixelsB));
  assert.ok(pixelsA.some((v) => v !== 100));
  assert.equal(vm.runInContext('Function.prototype.toString.call(WebGLRenderingContext.prototype.getParameter)', sandbox), 'function getParameter() { [native code] }');
});

test('adds deterministic canvas and audio noise, different per seed', () => {
  class CanvasRenderingContext2D { getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; } }
  CanvasRenderingContext2D.prototype.getImageData = function getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; };
  class HTMLCanvasElement { toDataURL() { return 'data:original'; } toBlob(cb) { cb(null); } }
  class AudioBuffer { getChannelData() { return new Float32Array(1024).fill(0.25); } copyFromChannel(dest) { dest.fill(0.25); } }
  class AnalyserNode { getFloatFrequencyData(array) { array.fill(-60); } }
  const extras = { CanvasRenderingContext2D, HTMLCanvasElement, AudioBuffer, AnalyserNode, document: {}, Uint8ClampedArray, Float32Array };
  const p1 = makeProfile({ seed: 'seed-alpha', fingerprint: { canvasNoise: true, audioNoise: true, webglNoise: false } });
  const p2 = makeProfile({ seed: 'seed-beta', fingerprint: { canvasNoise: true, audioNoise: true, webglNoise: false } });
  const s1 = makeSandbox(p1, extras);
  const a = new CanvasRenderingContext2D().getImageData(0, 0, 32, 32);
  const b = new CanvasRenderingContext2D().getImageData(0, 0, 32, 32);
  assert.deepEqual(Array.from(a.data), Array.from(b.data), 'noise must be stable within an environment');
  assert.ok(Array.from(a.data).some((v) => v !== 128), 'canvas noise should alter pixels');
  const audio1 = new AudioBuffer().getChannelData(0);
  assert.ok(Array.from(audio1).some((v) => Math.abs(v - 0.25) > 1e-9), 'audio noise should alter samples');
  // Reset classes to originals before a second sandbox run (prototypes were wrapped once).
  class C2 { getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; } }
  class A2 { getChannelData() { return new Float32Array(1024).fill(0.25); } copyFromChannel(dest) { dest.fill(0.25); } }
  class H2 { toDataURL() { return 'data:original'; } toBlob(cb) { cb(null); } }
  class N2 { getFloatFrequencyData(array) { array.fill(-60); } }
  makeSandbox(p2, { CanvasRenderingContext2D: C2, HTMLCanvasElement: H2, AudioBuffer: A2, AnalyserNode: N2, document: {}, Uint8ClampedArray, Float32Array });
  const a2 = new C2().getImageData(0, 0, 32, 32);
  assert.notDeepEqual(Array.from(a.data), Array.from(a2.data), 'different seeds should produce distinct canvas output');
  assert.equal(s1.navigator.userAgent, s1.navigator.userAgent);
});

test('geolocation override and WebRTC disabled mode', async () => {
  const geoProfile = makeProfile({ fingerprint: { geoEnabled: true, latitude: 35.6762, longitude: 139.6503 } });
  const geo = makeSandbox(geoProfile);
  const position = await new Promise((resolve) => geo.navigator.geolocation.getCurrentPosition(resolve));
  assert.equal(position.coords.latitude, 35.6762);
  assert.equal(position.coords.longitude, 139.6503);
  class RTCPeerConnection {}
  const rtcProfile = makeProfile({ fingerprint: { webrtcMode: 'disabled' } });
  const rtc = makeSandbox(rtcProfile, { RTCPeerConnection });
  assert.equal(vm.runInContext('typeof window.RTCPeerConnection', rtc), 'undefined');
});
