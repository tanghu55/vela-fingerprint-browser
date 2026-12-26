import type { FingerprintProfile } from '../shared/types';
import { platformFor, resolveUserAgent } from '../shared/presets';

export interface FingerprintRuntimeConfig {
  seed: number;
  ua: string;
  appVersion: string;
  platform: string;
  language: string;
  languages: string[];
  cpuCores: number;
  memoryGb: number;
  doNotTrack: boolean;
  timezone: string;
  chromeVersion: string;
  chromeMajor: string;
  uaPlatform: string;
  platformVersion: string;
  os: string;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  gpuVendor: string;
  gpuRenderer: string;
  canvasNoise: boolean;
  webglNoise: boolean;
  audioNoise: boolean;
  webrtcMode: string;
  geoEnabled: boolean;
  latitude: number;
  longitude: number;
}

export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function normalizeChromeVersion(version: string): string {
  const cleaned = String(version || '').trim().replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.').filter(Boolean);
  if (!parts.length) return '156.0.0.0';
  while (parts.length < 4) parts.push('0');
  return parts.slice(0, 4).join('.');
}

export function buildAcceptLanguageHeader(languages: string[]): string {
  const list = languages.length ? languages : ['zh-CN', 'zh'];
  return list.map((lang, index) => {
    if (index === 0) return lang;
    const q = Math.max(0.5, 1 - index * 0.1).toFixed(1);
    return lang + ';q=' + q;
  }).join(',');
}

function runtimeConfig(profile: FingerprintProfile): FingerprintRuntimeConfig {
  const fp = profile.fingerprint;
  const ua = resolveUserAgent(fp);
  const chromeVersion = normalizeChromeVersion(fp.chromeVersion);
  const chromeMajor = chromeVersion.split('.')[0];
  const os = fp.os;
  const uaPlatform = os === 'windows' ? 'Windows' : os === 'linux' ? 'Linux' : 'macOS';
  const platformVersion = os === 'windows' ? '15.0.0' : os === 'linux' ? '6.8.0' : '15.5.0';
  return {
    seed: fnv1a(profile.seed + '|' + profile.id),
    ua,
    appVersion: ua.replace(/^Mozilla\//, ''),
    platform: fp.platform || platformFor(os),
    language: fp.languages[0] || 'zh-CN',
    languages: fp.languages.length ? fp.languages : ['zh-CN', 'zh'],
    cpuCores: fp.cpuCores,
    memoryGb: fp.memoryGb,
    doNotTrack: fp.doNotTrack,
    timezone: fp.timezone,
    chromeVersion,
    chromeMajor,
    uaPlatform,
    platformVersion,
    os,
    screenWidth: fp.screenWidth,
    screenHeight: fp.screenHeight,
    devicePixelRatio: fp.devicePixelRatio,
    gpuVendor: fp.gpuVendor,
    gpuRenderer: fp.gpuRenderer,
    canvasNoise: fp.canvasNoise,
    webglNoise: fp.webglNoise,
    audioNoise: fp.audioNoise,
    webrtcMode: fp.webrtcMode,
    geoEnabled: fp.geoEnabled,
    latitude: fp.latitude,
    longitude: fp.longitude
  };
}

export function buildClientHintHeaders(profile: FingerprintProfile): Record<string, string> {
  const fp = profile.fingerprint;
  const cfg = runtimeConfig(profile);
  const headers: Record<string, string> = {
    'User-Agent': cfg.ua,
    'Accept-Language': buildAcceptLanguageHeader(cfg.languages),
    'Sec-CH-UA': '"Chromium";v="' + cfg.chromeMajor + '", "Google Chrome";v="' + cfg.chromeMajor + '", "Not_A Brand";v="99"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"' + cfg.uaPlatform + '"'
  };
  if (fp.doNotTrack) headers['DNT'] = '1';
  return headers;
}

const SCRIPT_TEMPLATE = String.raw`(() => {
  'use strict';
  const cfg = __VELA_CONFIG__;
  try {
    const nativeToString = Function.prototype.toString;
    const nativeFns = new WeakSet();
    const fakeToString = function toString() {
      if (nativeFns.has(this)) {
        const name = this.name || '';
        return 'function ' + name + '() { [native code] }';
      }
      return nativeToString.call(this);
    };
    nativeFns.add(fakeToString);
    try { Function.prototype.toString = fakeToString; } catch (e) {}

    const markNative = function (fn, name) {
      try { Object.defineProperty(fn, 'name', { value: name, configurable: true }); } catch (e) {}
      nativeFns.add(fn);
      return fn;
    };
    const defineGetter = function (target, prop, value) {
      try {
        if (!target) return;
        const holder = { get [prop]() { return value; } };
        const getter = Object.getOwnPropertyDescriptor(holder, prop).get;
        nativeFns.add(getter);
        Object.defineProperty(target, prop, { get: getter, set: undefined, configurable: true, enumerable: true });
      } catch (e) {}
    };
    const mix = function (n) {
      n = (n ^ (n >>> 16)) >>> 0;
      n = Math.imul(n, 0x7feb352d) >>> 0;
      n = (n ^ (n >>> 15)) >>> 0;
      n = Math.imul(n, 0x846ca68b) >>> 0;
      return (n ^ (n >>> 16)) >>> 0;
    };

    /* ------------------------------ Navigator ------------------------------ */
    try {
      const navProto = Object.getPrototypeOf(navigator);
      defineGetter(navProto, 'userAgent', cfg.ua);
      defineGetter(navProto, 'appVersion', cfg.appVersion);
      defineGetter(navProto, 'platform', cfg.platform);
      defineGetter(navProto, 'language', cfg.language);
      defineGetter(navProto, 'languages', Object.freeze(cfg.languages.slice()));
      defineGetter(navProto, 'hardwareConcurrency', cfg.cpuCores);
      defineGetter(navProto, 'deviceMemory', cfg.memoryGb);
      defineGetter(navProto, 'maxTouchPoints', 0);
      defineGetter(navProto, 'webdriver', false);
      defineGetter(navProto, 'doNotTrack', cfg.doNotTrack ? '1' : null);
      defineGetter(navProto, 'vendor', 'Google Inc.');
      defineGetter(navProto, 'vendorSub', '');
      defineGetter(navProto, 'product', 'Gecko');
      defineGetter(navProto, 'productSub', '20030107');
      defineGetter(navProto, 'appName', 'Netscape');
      defineGetter(navProto, 'appCodeName', 'Mozilla');

      const brands = [
        { brand: 'Not_A Brand', version: '99' },
        { brand: 'Chromium', version: cfg.chromeMajor },
        { brand: 'Google Chrome', version: cfg.chromeMajor }
      ];
      const fullVersionList = [
        { brand: 'Not_A Brand', version: '99.0.0.0' },
        { brand: 'Chromium', version: cfg.chromeVersion },
        { brand: 'Google Chrome', version: cfg.chromeVersion }
      ];
      const highEntropy = {
        architecture: 'x86', bitness: '64', brands: brands, formFactors: ['Desktop'],
        fullVersionList: fullVersionList, mobile: false, model: '', platform: cfg.uaPlatform,
        platformVersion: cfg.platformVersion, uaFullVersion: cfg.chromeVersion, wow64: false
      };
      const uaData = {
        brands: brands,
        mobile: false,
        platform: cfg.uaPlatform,
        getHighEntropyValues: markNative(function getHighEntropyValues(hints) {
          const result = { brands: brands, mobile: false, platform: cfg.uaPlatform };
          const fields = Array.isArray(hints) ? hints : [];
          for (let i = 0; i < fields.length; i++) {
            const key = fields[i];
            if (Object.prototype.hasOwnProperty.call(highEntropy, key)) result[key] = highEntropy[key];
          }
          return Promise.resolve(result);
        }, 'getHighEntropyValues'),
        toJSON: markNative(function toJSON() { return { brands: brands, mobile: false, platform: cfg.uaPlatform }; }, 'toJSON')
      };
      defineGetter(navProto, 'userAgentData', uaData);
    } catch (e) {}

    /* -------------------------------- Screen -------------------------------- */
    try {
      const screenProto = Object.getPrototypeOf(screen) || screen;
      defineGetter(screenProto, 'width', cfg.screenWidth);
      defineGetter(screenProto, 'height', cfg.screenHeight);
      defineGetter(screenProto, 'availWidth', cfg.screenWidth);
      defineGetter(screenProto, 'availHeight', Math.max(480, cfg.screenHeight - (cfg.os === 'macos' ? 25 : 40)));
      defineGetter(screenProto, 'colorDepth', 24);
      defineGetter(screenProto, 'pixelDepth', 24);
    } catch (e) {}
    try {
      defineGetter(window, 'devicePixelRatio', cfg.devicePixelRatio);
    } catch (e) {}

    /* ------------------------------- Timezone ------------------------------- */
    try {
      let tzMatches = false;
      try { tzMatches = Intl.DateTimeFormat().resolvedOptions().timeZone === cfg.timezone; } catch (e) {}
      if (!tzMatches) {
        const OrigDTF = Intl.DateTimeFormat;
        const fmt = new OrigDTF('en-US', {
          timeZone: cfg.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
        const offsetFor = function (date) {
          try {
            const parts = fmt.formatToParts(date);
            const map = {};
            for (let i = 0; i < parts.length; i++) if (parts[i].type !== 'literal') map[parts[i].type] = parseInt(parts[i].value, 10);
            const asUTC = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
            return Math.round((date.getTime() - asUTC) / 60000);
          } catch (e) { return 0; }
        };
        const getTimezoneOffset = markNative(function getTimezoneOffset() { return offsetFor(this); }, 'getTimezoneOffset');
        Object.defineProperty(Date.prototype, 'getTimezoneOffset', { value: getTimezoneOffset, configurable: true, writable: true });
        const WrappedDTF = function DateTimeFormat(locales, options) {
          const next = Object.assign({}, options || {});
          if (!next.timeZone) next.timeZone = cfg.timezone;
          return new OrigDTF(locales, next);
        };
        WrappedDTF.prototype = OrigDTF.prototype;
        try { WrappedDTF.supportedLocalesOf = OrigDTF.supportedLocalesOf.bind(OrigDTF); } catch (e) {}
        markNative(WrappedDTF, 'DateTimeFormat');
        try { Intl.DateTimeFormat = WrappedDTF; } catch (e) {}
      }
    } catch (e) {}

    /* ------------------------------ Geolocation ----------------------------- */
    if (cfg.geoEnabled) {
      try {
        const geo = navigator.geolocation;
        if (geo) {
          const coords = { latitude: cfg.latitude, longitude: cfg.longitude, accuracy: 24, altitude: null, altitudeAccuracy: null, heading: null, speed: null };
          const getCurrentPosition = markNative(function getCurrentPosition(success, error, options) {
            if (typeof success === 'function') setTimeout(function () { success({ coords: Object.assign({}, coords), timestamp: Date.now() }); }, 12);
          }, 'getCurrentPosition');
          const watchPosition = markNative(function watchPosition(success, error, options) {
            if (typeof success === 'function') setTimeout(function () { success({ coords: Object.assign({}, coords), timestamp: Date.now() }); }, 12);
            return 1;
          }, 'watchPosition');
          const clearWatch = markNative(function clearWatch(id) {}, 'clearWatch');
          Object.defineProperty(geo, 'getCurrentPosition', { value: getCurrentPosition, configurable: true, writable: true });
          Object.defineProperty(geo, 'watchPosition', { value: watchPosition, configurable: true, writable: true });
          Object.defineProperty(geo, 'clearWatch', { value: clearWatch, configurable: true, writable: true });
        }
      } catch (e) {}
    }

    /* -------------------------------- Canvas -------------------------------- */
    let origGetImageData = null;
    if (cfg.canvasNoise) {
      const perturb = function (data, width, height) {
        if (!data || !data.length) return data;
        const pixels = data.length >> 2;
        if (pixels > 6000000) return data;
        // Cap noise work on very large canvases so page rendering stays responsive while the
        // fingerprint still changes across ~120k pixels. Small canvases keep per-pixel noise.
        const step = pixels > 120000 ? Math.ceil(pixels / 120000) : 1;
        const start = step > 1 ? (cfg.seed % step) : 0;
        for (let p = start; p < pixels; p += step) {
          const i = p << 2;
          if (data[i + 3] === 0) continue;
          const h = mix((p + 1) ^ cfg.seed ^ ((width || 0) * 31) ^ ((height || 0) * 17));
          if ((h & 3) === 0) continue;
          data[i] = Math.min(255, Math.max(0, data[i] + ((h & 4) ? 1 : -1)));
          data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + ((h & 8) ? 1 : -1)));
          data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + ((h & 16) ? 1 : -1)));
        }
        return data;
      };
      try {
        const ctxProto = CanvasRenderingContext2D.prototype;
        origGetImageData = ctxProto.getImageData;
        ctxProto.getImageData = markNative(function getImageData(sx, sy, sw, sh, settings) {
          const result = origGetImageData.apply(this, arguments);
          try { perturb(result.data, result.width, result.height); } catch (e) {}
          return result;
        }, 'getImageData');
        const makeClone = function (source) {
          const w = source.width, h = source.height;
          if (!w || !h || w * h > 6000000) return null;
          const clone = document.createElement('canvas');
          clone.width = w; clone.height = h;
          const c2d = clone.getContext('2d');
          if (!c2d) return null;
          c2d.drawImage(source, 0, 0);
          const img = origGetImageData.call(c2d, 0, 0, w, h);
          perturb(img.data, w, h);
          c2d.putImageData(img, 0, 0);
          return { clone: clone, w: w, h: h };
        };
        const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
        HTMLCanvasElement.prototype.toDataURL = markNative(function toDataURL() {
          try {
            const made = makeClone(this);
            if (!made) return origToDataURL.apply(this, arguments);
            return origToDataURL.apply(made.clone, arguments);
          } catch (e) { return origToDataURL.apply(this, arguments); }
        }, 'toDataURL');
        const origToBlob = HTMLCanvasElement.prototype.toBlob;
        if (origToBlob) {
          HTMLCanvasElement.prototype.toBlob = markNative(function toBlob(callback, type, quality) {
            try {
              const made = makeClone(this);
              if (!made) return origToBlob.apply(this, arguments);
              return origToBlob.call(made.clone, callback, type, quality);
            } catch (e) { return origToBlob.apply(this, arguments); }
          }, 'toBlob');
        }
      } catch (e) {}
    }

    /* --------------------------------- WebGL -------------------------------- */
    if (cfg.webglNoise) {
      const glPerturb = function (data, width, height) {
        if (!data || !data.length) return;
        const pixels = data.length >> 2;
        if (pixels > 6000000) return;
        const step = pixels > 120000 ? Math.ceil(pixels / 120000) : 1;
        const start = step > 1 ? (cfg.seed % step) : 0;
        for (let p = start; p < pixels; p += step) {
          const i = p << 2;
          const h = mix((p + 1) ^ cfg.seed ^ ((width || 0) * 31) ^ ((height || 0) * 17));
          if ((h & 7) === 0) continue;
          data[i] = Math.min(255, Math.max(0, data[i] + ((h & 4) ? 1 : -1)));
          data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + ((h & 8) ? 1 : -1)));
          data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + ((h & 16) ? 1 : -1)));
        }
      };
      const patchGL = function (proto) {
        if (!proto) return;
        try {
          const origGetParameter = proto.getParameter;
          if (origGetParameter) {
            proto.getParameter = markNative(function getParameter(pname) {
              if (pname === 37445) return cfg.gpuVendor;
              if (pname === 37446) return cfg.gpuRenderer;
              return origGetParameter.apply(this, arguments);
            }, 'getParameter');
          }
        } catch (e) {}
        try {
          const origReadPixels = proto.readPixels;
          if (origReadPixels) {
            proto.readPixels = markNative(function readPixels(x, y, width, height, format, type, pixels) {
              const result = origReadPixels.apply(this, arguments);
              try {
                if (pixels && pixels.length && (format === 6408 || format === this.RGBA) && (type === 5121 || type === this.UNSIGNED_BYTE)) glPerturb(pixels, width, height);
              } catch (e) {}
              return result;
            }, 'readPixels');
          }
        } catch (e) {}
      };
      try { if (typeof WebGLRenderingContext !== 'undefined') patchGL(WebGLRenderingContext.prototype); } catch (e) {}
      try { if (typeof WebGL2RenderingContext !== 'undefined') patchGL(WebGL2RenderingContext.prototype); } catch (e) {}
    }

    /* --------------------------------- Audio -------------------------------- */
    if (cfg.audioNoise) {
      try {
        if (typeof AudioBuffer !== 'undefined') {
          const touched = new WeakMap();
          const addAudioNoise = function (arr, channel) {
            if (!arr || !arr.length) return;
            let set = touched.get(arr);
            if (!set) { set = new Set(); touched.set(arr, set); }
            if (set.has(channel)) return;
            set.add(channel);
            const step = Math.max(1, Math.floor(arr.length / 2048));
            for (let i = 0; i < arr.length; i += step) {
              const h = mix((i + 0x9e3779b9) ^ cfg.seed ^ (channel * 131));
              arr[i] = arr[i] + (((h & 1) ? 1 : -1) * 1e-7 * (1 + (h & 7)));
            }
          };
          const origGetChannelData = AudioBuffer.prototype.getChannelData;
          AudioBuffer.prototype.getChannelData = markNative(function getChannelData(channel) {
            const arr = origGetChannelData.apply(this, arguments);
            try { addAudioNoise(arr, channel | 0); } catch (e) {}
            return arr;
          }, 'getChannelData');
          const origCopyFromChannel = AudioBuffer.prototype.copyFromChannel;
          if (origCopyFromChannel) {
            AudioBuffer.prototype.copyFromChannel = markNative(function copyFromChannel(destination, channelNumber, bufferOffset) {
              const result = origCopyFromChannel.apply(this, arguments);
              try { addAudioNoise(destination, ((channelNumber | 0) + 17)); } catch (e) {}
              return result;
            }, 'copyFromChannel');
          }
        }
        if (typeof AnalyserNode !== 'undefined' && AnalyserNode.prototype.getFloatFrequencyData) {
          const origFloat = AnalyserNode.prototype.getFloatFrequencyData;
          AnalyserNode.prototype.getFloatFrequencyData = markNative(function getFloatFrequencyData(array) {
            const result = origFloat.apply(this, arguments);
            try {
              for (let i = 0; i < array.length; i += 8) {
                if (Number.isFinite(array[i])) array[i] += (((mix(i ^ cfg.seed) & 1) ? 1 : -1) * 0.002);
              }
            } catch (e) {}
            return result;
          }, 'getFloatFrequencyData');
        }
      } catch (e) {}
    }

    /* -------------------------------- WebRTC -------------------------------- */
    if (cfg.webrtcMode === 'disabled') {
      try {
        for (const key of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) {
          Object.defineProperty(window, key, { value: undefined, configurable: true, writable: true });
        }
      } catch (e) {}
    }
  } catch (e) {}
})();`;

export function buildFingerprintScript(profile: FingerprintProfile): string {
  const cfg = runtimeConfig(profile);
  const json = JSON.stringify(cfg).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return SCRIPT_TEMPLATE.replace('__VELA_CONFIG__', json);
}

export function buildUserAgentMetadata(profile: FingerprintProfile): {
  userAgent: string;
  metadata: {
    brands: Array<{ brand: string; version: string }>;
    fullVersionList: Array<{ brand: string; version: string }>;
    platform: string; platformVersion: string; architecture: string; model: string;
    mobile: boolean; bitness: string; wow64: boolean;
  };
} {
  const cfg = runtimeConfig(profile);
  return {
    userAgent: cfg.ua,
    metadata: {
      brands: [
        { brand: 'Not_A Brand', version: '99' },
        { brand: 'Chromium', version: cfg.chromeMajor },
        { brand: 'Google Chrome', version: cfg.chromeMajor }
      ],
      fullVersionList: [
        { brand: 'Not_A Brand', version: '99.0.0.0' },
        { brand: 'Chromium', version: cfg.chromeVersion },
        { brand: 'Google Chrome', version: cfg.chromeVersion }
      ],
      platform: cfg.uaPlatform,
      platformVersion: cfg.platformVersion,
      architecture: 'x86',
      model: '',
      mobile: false,
      bitness: '64',
      wow64: false
    }
  };
}

export function hardwareSummaryFor(profile: FingerprintProfile): Record<string, unknown> {
  const cfg = runtimeConfig(profile);
  return {
    os: cfg.os,
    userAgent: cfg.ua,
    platform: cfg.platform,
    languages: cfg.languages,
    hardwareConcurrency: cfg.cpuCores,
    deviceMemory: cfg.memoryGb,
    screen: cfg.screenWidth + 'x' + cfg.screenHeight,
    devicePixelRatio: cfg.devicePixelRatio,
    timezone: cfg.timezone,
    gpuVendor: cfg.gpuVendor,
    gpuRenderer: cfg.gpuRenderer,
    canvasNoise: cfg.canvasNoise,
    webglNoise: cfg.webglNoise,
    audioNoise: cfg.audioNoise,
    webrtcMode: cfg.webrtcMode
  };
}
