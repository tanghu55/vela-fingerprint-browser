/* ==========================================================================
   Vela · 空间自检探针
   所有读数都来自当前隔离会话里真实可见的 Web 接口（即指纹注入之后的结果）。
   ========================================================================== */

export type ReadingTone = 'ok' | 'info' | 'warn' | 'danger' | 'pending';

export interface Reading {
  id: string;
  label: string;
  /** 读取该项所用的浏览器接口，以等宽小字展示。 */
  source: string;
  value: string;
  detail?: string;
  hint?: string;
  tone: ReadingTone;
}

export interface ReadingGroup {
  id: 'identity' | 'hardware' | 'graphics' | 'privacy';
  title: string;
  subtitle: string;
  items: Reading[];
}

export interface WebglSnapshot {
  available: boolean;
  vendor: string;
  renderer: string;
  unmasked: boolean;
  reason?: string;
}

export interface CanvasSnapshot {
  available: boolean;
  hash: string;
  length: number;
  reason?: string;
}

export interface AudioProbeResult {
  available: boolean;
  hash?: string;
  frames?: number;
  sampleRate?: number;
  reason?: string;
  timedOut?: boolean;
}

export interface UadSnapshot {
  present: boolean;
  type: string;
  brands: string[];
  platform: string;
  mobile: boolean | null;
}

export interface SyncSnapshot {
  ua: string;
  platform: string;
  languages: string;
  cores: number | null;
  memory: number | null;
  timezone: string;
  tzOffset: number | null;
  screenWidth: number | null;
  screenHeight: number | null;
  dpr: number | null;
  webgl: WebglSnapshot;
  canvas: CanvasSnapshot;
  webdriver: string;
  dnt: string;
  uad: UadSnapshot;
  webrtcType: string;
}

/* ------------------------------- 哈希函数 ------------------------------- */

/** FNV-1a 32 位，输出 8 位小写十六进制。用于字符串（Canvas dataURL）。 */
export function fnv1aString(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** FNV-1a 32 位，按小端字节序吸收 int32 数组。用于量化后的音频采样。 */
export function fnv1aInt32(values: ArrayLike<number>): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < values.length; i++) {
    const value = values[i] | 0;
    for (let shift = 0; shift < 32; shift += 8) {
      hash ^= (value >>> shift) & 0xff;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/* ------------------------------- 同步探针 ------------------------------- */

function probeWebgl(): WebglSnapshot {
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) {
      return { available: false, vendor: '不可用', renderer: '不可用', unmasked: false, reason: '当前上下文无法创建 WebGL 上下文' };
    }
    let vendor = '不可用';
    let renderer = '不可用';
    let unmasked = false;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const rawVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
        const rawRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        if (typeof rawVendor === 'string' && rawVendor.trim()) {
          vendor = rawVendor.trim();
          unmasked = true;
        }
        if (typeof rawRenderer === 'string' && rawRenderer.trim()) {
          renderer = rawRenderer.trim();
          unmasked = true;
        }
      }
    } catch {
      /* 扩展被屏蔽或读取抛错时回退到通用参数 */
    }
    if (!unmasked) {
      try {
        const rawVendor = gl.getParameter(gl.VENDOR);
        const rawRenderer = gl.getParameter(gl.RENDERER);
        if (typeof rawVendor === 'string' && rawVendor.trim()) vendor = rawVendor.trim();
        if (typeof rawRenderer === 'string' && rawRenderer.trim()) renderer = rawRenderer.trim();
      } catch {
        /* ignore */
      }
    }
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      /* ignore */
    }
    return { available: true, vendor, renderer, unmasked };
  } catch {
    return { available: false, vendor: '不可用', renderer: '不可用', unmasked: false, reason: '读取 WebGL 信息时出现异常' };
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

function probeCanvas(): CanvasSnapshot {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { available: false, hash: '', length: 0, reason: '当前上下文无法创建 Canvas 2D 上下文' };

    // 固定测试图形：文字、渐变、混合模式与曲线，任何渲染差异都会改变最终 PNG。
    ctx.fillStyle = '#f5f7fb';
    ctx.fillRect(0, 0, 320, 64);
    const gradient = ctx.createLinearGradient(0, 0, 320, 64);
    gradient.addColorStop(0, '#ff8d6b');
    gradient.addColorStop(0.5, '#8b7cf6');
    gradient.addColorStop(1, '#44d7c4');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 320, 5);

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#0b1220';
    ctx.font = '700 21px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Vela 星帆 · 指纹自检', 16, 34);
    ctx.fillStyle = '#3462d8';
    ctx.font = '15px Georgia, "Times New Roman", serif';
    ctx.fillText('Canvas #7f3a · 星帆启航 ★', 16, 54);

    ctx.globalCompositeOperation = 'multiply';
    ctx.beginPath();
    ctx.arc(283, 33, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 110, 170, 0.62)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(263, 42, 16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(68, 215, 196, 0.62)';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    ctx.beginPath();
    ctx.moveTo(236, 38);
    ctx.bezierCurveTo(244, 22, 252, 52, 240, 48);
    ctx.strokeStyle = 'rgba(150, 205, 70, 0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const dataUrl = canvas.toDataURL('image/png');
    const result: CanvasSnapshot = { available: true, hash: fnv1aString(dataUrl), length: dataUrl.length };
    canvas.width = 0;
    canvas.height = 0;
    return result;
  } catch {
    return { available: false, hash: '', length: 0, reason: '读取画布数据时出现异常' };
  }
}

function probeUad(nav: Navigator): UadSnapshot {
  try {
    const raw = (nav as Navigator & { userAgentData?: unknown }).userAgentData as { brands?: unknown; platform?: unknown; mobile?: unknown } | null | undefined;
    const type = typeof raw;
    if (!raw || (type !== 'object' && type !== 'function')) {
      return { present: false, type, brands: [], platform: '', mobile: null };
    }
    const brands: string[] = [];
    if (Array.isArray(raw.brands)) {
      for (const entry of raw.brands) {
        const item = entry as { brand?: unknown; version?: unknown } | null;
        if (!item) continue;
        const brand = typeof item.brand === 'string' ? item.brand : '';
        const version = item.version !== undefined && item.version !== null ? String(item.version) : '';
        const label = (brand + (version ? ' ' + version : '')).trim();
        if (label) brands.push(label);
      }
    }
    return {
      present: true,
      type,
      brands,
      platform: typeof raw.platform === 'string' && raw.platform ? raw.platform : '未提供',
      mobile: typeof raw.mobile === 'boolean' ? raw.mobile : null
    };
  } catch {
    return { present: false, type: '不可用', brands: [], platform: '', mobile: null };
  }
}

export function collectSnapshot(): SyncSnapshot {
  let nav: Navigator | undefined;
  try {
    nav = navigator;
  } catch {
    nav = undefined;
  }

  let ua = '不可用';
  let platform = '不可用';
  let languages = '未声明';
  let cores: number | null = null;
  let memory: number | null = null;
  let webdriver = 'undefined';
  let dnt = '未设置';
  let uad: UadSnapshot = { present: false, type: 'undefined', brands: [], platform: '', mobile: null };
  let webrtcType = 'undefined';

  try {
    if (nav && typeof nav.userAgent === 'string' && nav.userAgent) ua = nav.userAgent;
    if (nav && typeof nav.platform === 'string' && nav.platform) platform = nav.platform;
    if (nav) {
      const list = nav.languages;
      if (list && typeof list.length === 'number' && list.length > 0) languages = Array.prototype.slice.call(list).join(', ');
      else if (typeof nav.language === 'string' && nav.language) languages = nav.language;
    }
    if (nav && typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)) cores = nav.hardwareConcurrency;
    if (nav) {
      const rawMemory = (nav as Navigator & { deviceMemory?: unknown }).deviceMemory;
      if (typeof rawMemory === 'number' && Number.isFinite(rawMemory)) memory = rawMemory;
    }
    if (nav) {
      const rawDriver = (nav as Navigator & { webdriver?: unknown }).webdriver;
      webdriver = rawDriver === undefined ? 'undefined' : String(rawDriver);
      const rawDnt = (nav as Navigator & { doNotTrack?: unknown }).doNotTrack;
      dnt = rawDnt === null || rawDnt === undefined || rawDnt === '' ? '未设置' : String(rawDnt);
      uad = probeUad(nav);
    }
  } catch {
    /* 单项读取失败时保留默认值 */
  }

  let timezone = '不可用';
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    if (resolved && typeof resolved.timeZone === 'string' && resolved.timeZone) timezone = resolved.timeZone;
    else timezone = '未声明';
  } catch {
    timezone = '不可用';
  }

  let tzOffset: number | null = null;
  try {
    const offset = new Date().getTimezoneOffset();
    if (typeof offset === 'number' && Number.isFinite(offset)) tzOffset = offset;
  } catch {
    tzOffset = null;
  }

  let screenWidth: number | null = null;
  let screenHeight: number | null = null;
  try {
    if (typeof screen !== 'undefined') {
      if (typeof screen.width === 'number' && Number.isFinite(screen.width)) screenWidth = screen.width;
      if (typeof screen.height === 'number' && Number.isFinite(screen.height)) screenHeight = screen.height;
    }
  } catch {
    screenWidth = null;
    screenHeight = null;
  }

  let dpr: number | null = null;
  try {
    if (typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number' && Number.isFinite(window.devicePixelRatio)) dpr = window.devicePixelRatio;
  } catch {
    dpr = null;
  }

  try {
    webrtcType = typeof (window as unknown as { RTCPeerConnection?: unknown }).RTCPeerConnection;
  } catch {
    webrtcType = '不可用';
  }

  return {
    ua,
    platform,
    languages,
    cores,
    memory,
    timezone,
    tzOffset,
    screenWidth,
    screenHeight,
    dpr,
    webgl: probeWebgl(),
    canvas: probeCanvas(),
    webdriver,
    dnt,
    uad,
    webrtcType
  };
}

/* ------------------------------- 音频探针 ------------------------------- */

const AUDIO_FRAMES = 8192;
const AUDIO_SAMPLE_RATE = 44100;
const AUDIO_TIMEOUT_MS = 1800;

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

/** 离线渲染一段固定信号并哈希；永不 reject，超时或异常时返回「不可用」。 */
export function probeAudio(): Promise<AudioProbeResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: number | undefined;
    const finish = (result: AudioProbeResult) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      resolve(result);
    };
    try {
      const host = window as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
      const Ctor = host.OfflineAudioContext || host.webkitOfflineAudioContext;
      if (typeof Ctor !== 'function') {
        finish({ available: false, reason: '当前空间未提供 OfflineAudioContext' });
        return;
      }
      timer = window.setTimeout(() => {
        finish({ available: false, timedOut: true, reason: '音频离线渲染超时' });
      }, AUDIO_TIMEOUT_MS);

      const ctx = new Ctor(1, AUDIO_FRAMES, AUDIO_SAMPLE_RATE);
      const oscillator = ctx.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.value = 10000;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -50;
      compressor.knee.value = 40;
      compressor.ratio.value = 12;
      compressor.attack.value = 0;
      compressor.release.value = 0.25;
      oscillator.connect(compressor);
      compressor.connect(ctx.destination);
      oscillator.start(0);

      const rendering = ctx.startRendering();
      Promise.resolve(rendering).then(
        (buffer: AudioBuffer) => {
          try {
            const channel = buffer.getChannelData(0);
            const quantized = new Int32Array(channel.length);
            for (let i = 0; i < channel.length; i++) quantized[i] = Math.round(channel[i] * 1e7);
            finish({
              available: true,
              hash: fnv1aInt32(quantized),
              frames: buffer.length,
              sampleRate: buffer.sampleRate
            });
          } catch {
            finish({ available: false, reason: '读取音频渲染结果失败' });
          }
        },
        () => finish({ available: false, reason: '音频离线渲染失败' })
      );
    } catch {
      finish({ available: false, reason: '音频离线渲染不可用' });
    }
  });
}

/* ------------------------------- 视图构建 ------------------------------- */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatUtcOffset(offsetMinutes: number | null): string {
  if (offsetMinutes === null) return '';
  const total = -offsetMinutes; // getTimezoneOffset 的符号与 UTC 偏移相反
  const sign = total >= 0 ? '+' : '-';
  const abs = Math.abs(total);
  return 'UTC' + sign + pad2(Math.floor(abs / 60)) + ':' + pad2(abs % 60);
}

function formatOffsetValue(offsetMinutes: number | null): string {
  if (offsetMinutes === null) return '未知';
  return (offsetMinutes > 0 ? '+' : '') + offsetMinutes + ' 分钟';
}

function formatDpr(dpr: number | null): string {
  if (dpr === null) return '未知';
  return Number.isInteger(dpr) ? String(dpr) : String(Number(dpr.toFixed(3)));
}

function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

export function buildGroups(snap: SyncSnapshot, audio: AudioProbeResult | null): ReadingGroup[] {
  /* -------- 身份与网络 -------- */
  let uaTone: ReadingTone = 'ok';
  let uaHint: string | undefined;
  if (!snap.ua || snap.ua === '不可用') {
    uaTone = 'warn';
    uaHint = '当前空间未提供 User-Agent，站点可能无法识别浏览器身份';
  } else if (/HeadlessChrome|PhantomJS|SlimerJS/i.test(snap.ua)) {
    uaTone = 'warn';
    uaHint = 'User-Agent 包含无头浏览器标识，真实站点可能将其判定为自动化空间';
  } else if (/Electron\//i.test(snap.ua)) {
    uaTone = 'warn';
    uaHint = 'User-Agent 包含 Electron 标识，与声明的 Chrome 内核版本可能不一致';
  }

  const identity: Reading[] = [
    { id: 'ua', label: 'User-Agent', source: 'navigator.userAgent', value: snap.ua, tone: uaTone, hint: uaHint },
    {
      id: 'platform', label: '平台标识', source: 'navigator.platform', value: snap.platform,
      tone: snap.platform === '不可用' ? 'warn' : 'ok',
      hint: snap.platform === '不可用' ? '当前空间未提供 navigator.platform' : undefined
    },
    {
      id: 'languages', label: '语言偏好', source: 'navigator.languages.join(", ")', value: snap.languages,
      tone: snap.languages === '未声明' ? 'warn' : 'ok',
      hint: snap.languages === '未声明' ? 'navigator.languages 为空，未声明任何语言偏好' : undefined
    },
    {
      id: 'timezone', label: '时区', source: 'Intl.DateTimeFormat().resolvedOptions().timeZone', value: snap.timezone,
      tone: snap.timezone === '不可用' || snap.timezone === '未声明' ? 'warn' : 'ok',
      hint: snap.timezone === '不可用' || snap.timezone === '未声明' ? 'Intl 接口未能解析出有效时区' : undefined
    },
    {
      id: 'tzOffset', label: '时区偏移', source: 'new Date().getTimezoneOffset()', value: formatOffsetValue(snap.tzOffset),
      detail: formatUtcOffset(snap.tzOffset) ? '等效 ' + formatUtcOffset(snap.tzOffset) : undefined,
      tone: snap.tzOffset === null ? 'info' : 'ok',
      hint: snap.tzOffset === null ? '无法读取本地时间偏移' : '负值表示本地时间快于 UTC，例如 -480 分钟即 UTC+08:00'
    }
  ];

  /* -------- 硬件与显示 -------- */
  const coresTone: ReadingTone = snap.cores === null || snap.cores <= 0 ? 'warn' : 'ok';
  const memoryTone: ReadingTone = snap.memory === null ? 'info' : 'ok';
  const screenOk = snap.screenWidth !== null && snap.screenHeight !== null;
  const hardware: Reading[] = [
    {
      id: 'cores', label: '逻辑核心', source: 'navigator.hardwareConcurrency',
      value: snap.cores === null ? '未知' : snap.cores + ' 核',
      tone: coresTone,
      hint: snap.cores === null ? '当前空间未暴露逻辑核心数（navigator.hardwareConcurrency）' : undefined
    },
    {
      id: 'memory', label: '设备内存', source: 'navigator.deviceMemory ?? "未知"',
      value: snap.memory === null ? '未知' : snap.memory + ' GB',
      tone: memoryTone,
      hint: snap.memory === null ? '当前空间未暴露设备内存（navigator.deviceMemory 不存在），已显示为「未知」' : '浏览器按 2 的幂近似上报设备内存'
    },
    {
      id: 'screen', label: '屏幕分辨率', source: 'screen.width × screen.height',
      value: screenOk ? snap.screenWidth + ' × ' + snap.screenHeight : '不可用',
      tone: screenOk ? 'ok' : 'warn',
      hint: screenOk ? undefined : '无法读取 screen.width / screen.height'
    },
    {
      id: 'dpr', label: '设备像素比', source: 'window.devicePixelRatio',
      value: formatDpr(snap.dpr),
      tone: snap.dpr === null || snap.dpr <= 0 ? 'warn' : 'ok',
      hint: snap.dpr === null ? '无法读取 window.devicePixelRatio' : undefined
    }
  ];

  /* -------- 图形与音频 -------- */
  const gl = snap.webgl;
  const glTone: ReadingTone = gl.available && gl.unmasked && gl.vendor !== '不可用' && gl.renderer !== '不可用' ? 'ok' : 'info';
  const glVendorHint = !gl.available
    ? gl.reason || '当前上下文无法读取 WebGL 供应商'
    : !gl.unmasked ? 'WEBGL_debug_renderer_info 不可用，展示的是通用 WebGL 供应商标识' : undefined;
  const glRendererHint = !gl.available
    ? gl.reason || '当前上下文无法读取 WebGL 渲染器'
    : !gl.unmasked ? 'WEBGL_debug_renderer_info 不可用，展示的是通用 WebGL 渲染器标识' : undefined;

  const canvasItem: Reading = snap.canvas.available
    ? {
        id: 'canvas', label: 'Canvas 指纹', source: 'toDataURL("image/png") → FNV-1a',
        value: snap.canvas.hash, detail: 'dataURL 长度 ' + formatCount(snap.canvas.length) + ' 字符', tone: 'ok',
        hint: '对固定测试图形做 FNV-1a 32 位哈希并取 8 位十六进制；开启 Canvas 噪声后，每次读取的结果可能不同'
      }
    : {
        id: 'canvas', label: 'Canvas 指纹', source: 'toDataURL("image/png") → FNV-1a',
        value: '不可用', tone: 'info', hint: (snap.canvas.reason || '当前上下文无法完成画布指纹采集') + '，因此未能生成哈希与 dataURL 长度'
      };

  let audioItem: Reading;
  if (!audio) {
    audioItem = {
      id: 'audio', label: 'Audio 指纹', source: 'OfflineAudioContext → FNV-1a',
      value: '检测中…', tone: 'pending', hint: '正在通过 OfflineAudioContext 离线渲染固定长度的音频信号…'
    };
  } else if (audio.available && audio.hash) {
    const frames = audio.frames ?? 0;
    const rate = audio.sampleRate ?? AUDIO_SAMPLE_RATE;
    audioItem = {
      id: 'audio', label: 'Audio 指纹', source: 'OfflineAudioContext → FNV-1a',
      value: audio.hash, detail: formatCount(frames) + ' 帧 · ' + (rate / 1000).toFixed(1) + ' kHz 离线渲染', tone: 'ok',
      hint: '对离线渲染的固定信号做 FNV-1a 32 位哈希；开启 Audio 噪声后，每次读取的结果可能略有不同'
    };
  } else {
    audioItem = {
      id: 'audio', label: 'Audio 指纹', source: 'OfflineAudioContext → FNV-1a',
      value: '不可用', tone: 'info', hint: (audio.reason || '当前空间未提供可用的音频渲染接口') + '，无法完成音频指纹采集'
    };
  }

  const graphics: Reading[] = [
    { id: 'webglVendor', label: 'WebGL 供应商', source: 'UNMASKED_VENDOR_WEBGL', value: gl.vendor, tone: glTone, hint: glVendorHint },
    { id: 'webglRenderer', label: 'WebGL 渲染器', source: 'UNMASKED_RENDERER_WEBGL', value: gl.renderer, tone: glTone, hint: glRendererHint },
    canvasItem,
    audioItem
  ];

  /* -------- 隐私保护 -------- */
  let driverTone: ReadingTone = 'info';
  let driverHint = '当前空间未暴露 navigator.webdriver';
  if (snap.webdriver === 'false') {
    driverTone = 'ok';
    driverHint = '未暴露自动化控制标识，与真实用户空间一致';
  } else if (snap.webdriver === 'true') {
    driverTone = 'danger';
    driverHint = 'navigator.webdriver 为 true，站点可能判定为自动化浏览器，请检查启动参数';
  }

  let dntTone: ReadingTone = 'info';
  let dntHint: string;
  if (snap.dnt === '1' || snap.dnt.toLowerCase() === 'yes') {
    dntTone = 'ok';
    dntHint = '已发送「请勿追踪」信号（DNT: 1），明确表达不希望被追踪的偏好';
  } else if (snap.dnt === '0') {
    dntHint = '当前为 DNT: 0，未启用「请勿追踪」偏好；这不影响指纹伪装本身';
  } else if (snap.dnt === '未设置' || snap.dnt.toLowerCase() === 'unspecified') {
    dntHint = '未声明「请勿追踪」偏好；这是许多浏览器的默认状态，不代表空间异常';
  } else {
    dntHint = '读取到非标准的 doNotTrack 值：' + snap.dnt;
  }

  const uadItems: Reading[] = [];
  const uad = snap.uad;
  if (uad.present) {
    const desktopPlatforms = ['macOS', 'Windows', 'Linux', 'Chrome OS'];
    const mobileMismatch = uad.mobile === true && desktopPlatforms.includes(uad.platform);
    uadItems.push(
      {
        id: 'uadBrands', label: 'UA 品牌', source: 'navigator.userAgentData.brands',
        value: uad.brands.length ? uad.brands.join(' · ') : '未提供', tone: uad.brands.length ? 'ok' : 'info',
        hint: 'typeof navigator.userAgentData === "' + uad.type + '"' + (uad.brands.length ? '' : '，但未返回任何品牌信息')
      },
      {
        id: 'uadPlatform', label: 'UA 平台', source: 'navigator.userAgentData.platform',
        value: uad.platform, tone: uad.platform === '未提供' ? 'info' : 'ok',
        hint: uad.platform === '未提供' ? 'userAgentData 未返回 platform 字段' : undefined
      },
      {
        id: 'uadMobile', label: 'UA 移动端', source: 'navigator.userAgentData.mobile',
        value: uad.mobile === null ? '未提供' : uad.mobile ? '是（true）' : '否（false）',
        tone: uad.mobile === null ? 'info' : mobileMismatch ? 'warn' : 'ok',
        hint: uad.mobile === null
          ? 'userAgentData 未返回 mobile 字段'
          : uad.mobile
            ? mobileMismatch ? 'mobile 为 true，但声明的平台为「' + uad.platform + '」，两者可能不一致' : '空间声明为移动设备'
            : '空间未声明为移动设备'
      }
    );
  } else {
    uadItems.push({
      id: 'uad', label: 'UA 客户端提示', source: 'typeof navigator.userAgentData', value: '不可用', tone: 'info',
      hint: '当前空间未暴露 navigator.userAgentData（typeof 为 "' + uad.type + '"），无法读取 brands / platform / mobile'
    });
  }

  const rtcAvailable = snap.webrtcType === 'function';
  const privacy: Reading[] = [
    { id: 'webdriver', label: '自动化标识', source: 'navigator.webdriver', value: snap.webdriver === 'undefined' ? '未定义' : snap.webdriver, tone: driverTone, hint: driverHint },
    { id: 'dnt', label: '请勿追踪', source: 'navigator.doNotTrack', value: snap.dnt, tone: dntTone, hint: dntHint },
    ...uadItems,
    {
      id: 'webrtc', label: 'WebRTC 接口', source: 'typeof RTCPeerConnection',
      value: rtcAvailable ? '可用' : '不可用', detail: "typeof RTCPeerConnection === '" + snap.webrtcType + "'",
      tone: rtcAvailable ? 'ok' : 'info',
      hint: rtcAvailable
        ? '接口可用；能否经 WebRTC 泄漏本地 IP 还取决于代理与 WebRTC 策略'
        : 'WebRTC 接口不可用，可降低本地 IP 经 WebRTC 泄漏的风险'
    }
  ];

  return [
    { id: 'identity', title: '身份与网络', subtitle: '浏览器向站点声明的身份、语言与时区', items: identity },
    { id: 'hardware', title: '硬件与显示', subtitle: 'CPU、内存与屏幕参数', items: hardware },
    { id: 'graphics', title: '图形与音频', subtitle: '显卡渲染器、画布与音频指纹', items: graphics },
    { id: 'privacy', title: '隐私保护', subtitle: '自动化标识、追踪偏好与 WebRTC 接口', items: privacy }
  ];
}

/* ------------------------------- 统计与报告 ------------------------------- */

export interface ToneCounts {
  total: number;
  ok: number;
  info: number;
  warn: number;
}

export function countTones(groups: ReadingGroup[]): ToneCounts {
  const counts: ToneCounts = { total: 0, ok: 0, info: 0, warn: 0 };
  for (const group of groups) {
    for (const item of group.items) {
      counts.total++;
      if (item.tone === 'ok') counts.ok++;
      else if (item.tone === 'warn' || item.tone === 'danger') counts.warn++;
      else counts.info++;
    }
  }
  return counts;
}

export function toneLabel(tone: ReadingTone): string {
  switch (tone) {
    case 'ok': return '正常';
    case 'info': return '提示';
    case 'warn': return '需留意';
    case 'danger': return '需留意';
    case 'pending': return '检测中';
    default: return '提示';
  }
}

export function formatTimestamp(date: Date): string {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds());
}

export function formatClockTime(date: Date): string {
  return pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds());
}

export function buildReport(envName: string, groups: ReadingGroup[], generatedAt: Date): string {
  const lines: string[] = [];
  lines.push('Vela · 星帆指纹浏览器 — 空间自检报告');
  lines.push('空间：' + envName);
  lines.push('时间：' + formatTimestamp(generatedAt));
  lines.push('');
  for (const group of groups) {
    lines.push('【' + group.title + '】');
    for (const item of group.items) {
      lines.push('- ' + item.label + ' [' + item.source + ']：' + item.value + (item.detail ? '（' + item.detail + '）' : ''));
      if (item.hint) lines.push('  ' + item.hint);
    }
    lines.push('');
  }
  lines.push('说明：自检结果用于快速验证，不等同于第三方风控站点结论。');
  return lines.join('\n');
}
