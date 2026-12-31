import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines, Box, Check, CheckCircle2, CircleAlert, Component, Copy, Cpu, Dices,
  EyeOff, Fingerprint, FolderOpen, Globe2, Image as ImageIcon, Info, Laptop, Link2,
  LockKeyhole, MapPin, Monitor, MonitorCog, Network, Palette, Plus,
  Settings2, ShieldAlert, ShieldCheck, SlidersHorizontal, Sparkles, Terminal, Trash2,
  Wifi, X
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  FingerprintConfig, FingerprintProfile, OsPlatform, ProfileInput, SearchEngine, WebRtcMode
} from '../../shared/types';
import {
  applyOsPreset, COLOR_THEMES, computeProfileHealth, CPU_OPTIONS, defaultTimezoneForLanguage,
  DPR_OPTIONS, generateFingerprint, generateSeed, gpusForOs, GROUP_SUGGESTIONS, LANGUAGE_OPTIONS,
  languageOption, MEMORY_OPTIONS, normalizeHttpUrl, OS_LABELS, platformFor, regionPresetForProxyCheck, regionPresetLabel, RESOLUTION_OPTIONS,
  SEARCH_ENGINES, themeColors, TIMEZONE_OPTIONS, uaFor
} from '../../shared/presets';
import { useApp } from '../state/AppContext';
import { Button, Field, IconButton, Input, Segmented, Select, Textarea, Toggle, cx } from '../components/ui';
import { BrandMark } from '../components/BrandMark';
import { SpaceSigil } from '../components/SpaceSigil';
import { HealthRing } from './Environments';
import './envs.css';

/* ---------------------------------- types ---------------------------------- */

export interface EnvEditorProps {
  open: boolean;
  profile: FingerprintProfile | null;
  onClose: () => void;
  onSaved?: (profile: FingerprintProfile) => void;
}

type EditorTab = 'basic' | 'device' | 'network' | 'advanced';
type TouchKey = 'name' | 'chrome' | 'ua' | 'urls';
type ToggleTone = 'accent' | 'violet' | 'cyan' | 'orange';

interface FormState {
  name: string;
  group: string;
  note: string;
  colorTheme: string;
  seed: string;
  fingerprint: FingerprintConfig;
  proxyId: string | null;
  startupUrls: string;
  extensions: string[];
  searchEngine: SearchEngine;
  latitude: string;
  longitude: string;
}

interface InvalidUrl { line: number; value: string }

/* --------------------------------- presets --------------------------------- */

const TABS: { id: EditorTab; label: string; hint: string; description: string; icon: LucideIcon }[] = [
  { id: 'basic', label: '基础信息', hint: '名称、分组与配色', description: '为空间命名、归组，并选择它在星图与列表里的识别色。', icon: SlidersHorizontal },
  { id: 'device', label: '设备指纹', hint: '系统、硬件与噪声', description: '配置操作系统、硬件参数、Canvas / WebGL / Audio 与地理位置。', icon: Fingerprint },
  { id: 'network', label: '网络与隐私', hint: '出口路线与地区对齐', description: '绑定代理出口，并让时区、语言与坐标保持一致。', icon: Globe2 },
  { id: 'advanced', label: '启动与搜索', hint: '启动、扩展与种子', description: '设置启动网址、默认搜索引擎、本地扩展与指纹种子。', icon: Settings2 }
];

const OS_PRESETS: { id: OsPlatform; label: string; icon: LucideIcon }[] = [
  { id: 'macos', label: 'macOS', icon: Laptop },
  { id: 'windows', label: 'Windows 11', icon: Monitor },
  { id: 'linux', label: 'Ubuntu Linux', icon: Terminal }
];

const LANGUAGE_POOLS: Record<OsPlatform, string[]> = {
  macos: ['zh-CN', 'en-US', 'ja-JP', 'en-GB'],
  windows: ['zh-CN', 'en-US', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR'],
  linux: ['en-US', 'de-DE', 'en-GB', 'fr-FR']
};

const UA_MODE_OPTIONS: { value: FingerprintConfig['userAgentMode']; label: string }[] = [
  { value: 'auto', label: '自动生成' },
  { value: 'custom', label: '自定义' }
];

const WEBRTC_OPTIONS: { value: WebRtcMode; label: string }[] = [
  { value: 'proxy', label: '仅代理' },
  { value: 'disabled', label: '已禁用' },
  { value: 'real', label: '真实 IP' }
];

const WEBRTC_HINTS: Record<WebRtcMode, string> = {
  proxy: '仅在已配置代理时使用代理通道，尽量隐藏本地地址，同时保留常见音视频功能。',
  disabled: '完全关闭 WebRTC，防护最严格；部分依赖实时通信的网页可能无法正常工作。',
  real: '使用真实网络空间发起 WebRTC 连接。未配置代理时可用于排查问题；配置代理时存在 IP 泄漏风险。'
};

const CHROME_VERSION_PATTERN = /^\d+(\.\d+){1,3}$/;
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/* --------------------------------- helpers --------------------------------- */

function OsPresetIcon({ os, size = 18 }: { os: OsPlatform; size?: number }) {
  const Icon = os === 'macos' ? Laptop : os === 'windows' ? Monitor : Terminal;
  return <Icon size={size} aria-hidden="true" />;
}

function healthTitleOf(score: number): string {
  if (score >= 95) return '状态极佳';
  if (score >= 85) return '配置健康';
  if (score >= 70) return '建议优化';
  return '存在风险';
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

function shortText(value: string, max = 26): string {
  return value.length > max ? value.slice(0, max) + '…' : value;
}

function basenameOf(path: string): string {
  const segments = path.split(/[\\/]/).filter(Boolean);
  return segments[segments.length - 1] ?? path;
}

function timezoneLabel(timezone: string): string {
  return TIMEZONE_OPTIONS.find((item) => item.value === timezone)?.label ?? timezone;
}

function parseCoordinate(raw: string): number | null {
  const value = raw.trim();
  if (!DECIMAL_PATTERN.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseStartupUrls(text: string): { urls: string[]; invalid: InvalidUrl[] } {
  const urls: string[] = [];
  const invalid: InvalidUrl[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const normalized = normalizeHttpUrl(line);
    if (normalized) {
      if (!urls.includes(normalized)) urls.push(normalized);
    } else {
      invalid.push({ line: index + 1, value: line });
    }
  });
  return { urls, invalid };
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickDifferent<T>(items: T[], isCurrent: (item: T) => boolean): T {
  const pool = items.filter((item) => !isCurrent(item));
  return pickRandom(pool.length > 0 ? pool : items);
}

function makeInitialForm(
  profile: FingerprintProfile | null,
  existingCount = 0,
  preferredGroup: string | null = null
): FormState {
  if (profile) {
    const fp = profile.fingerprint;
    const colorTheme = COLOR_THEMES.some((theme) => theme.id === profile.colorTheme) ? profile.colorTheme : COLOR_THEMES[0].id;
    return {
      name: profile.name ?? '',
      group: profile.group ?? '',
      note: profile.note ?? '',
      colorTheme,
      seed: profile.seed || generateSeed(),
      fingerprint: {
        ...fp,
        languages: Array.isArray(fp.languages) ? [...fp.languages] : []
      },
      proxyId: profile.proxyId ?? null,
      startupUrls: Array.isArray(profile.startupUrls) ? profile.startupUrls.join('\n') : '',
      extensions: Array.isArray(profile.extensions) ? [...profile.extensions] : [],
      searchEngine: profile.searchEngine ?? 'bing',
      latitude: Number.isFinite(fp.latitude) ? String(fp.latitude) : '',
      longitude: Number.isFinite(fp.longitude) ? String(fp.longitude) : ''
    };
  }
  const fp = generateFingerprint('macos');
  return {
    name: '',
    group: preferredGroup?.trim() || '未分组',
    note: '',
    colorTheme: COLOR_THEMES[existingCount % COLOR_THEMES.length]?.id ?? COLOR_THEMES[0].id,
    seed: generateSeed(),
    fingerprint: fp,
    proxyId: null,
    startupUrls: '',
    extensions: [],
    searchEngine: 'bing',
    latitude: String(fp.latitude),
    longitude: String(fp.longitude)
  };
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.top = '-1000px';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const ok = document.execCommand('copy');
      helper.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function ToggleRow({
  icon, tone, title, description, checked, onChange
}: {
  icon: ReactNode; tone: ToggleTone; title: string; description: string; checked: boolean; onChange: (next: boolean) => void;
}) {
  return (
    <div className="ed-toggle-row">
      <span className={cx('ed-toggle-row__icon', 'ed-tone--' + tone)} aria-hidden="true">{icon}</span>
      <div className="ed-toggle-row__copy">
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      <Toggle
        checked={checked}
        onChange={onChange}
        label={<span className={cx('ed-toggle-state', checked && 'is-on')}>{checked ? '已开启' : '已关闭'}</span>}
      />
    </div>
  );
}

function SectionHead({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="ed-block__head">
      <span className="ed-block__icon" aria-hidden="true">{icon}</span>
      <div className="ed-block__copy"><h3>{title}</h3><p>{description}</p></div>
      {action && <div className="ed-block__action">{action}</div>}
    </div>
  );
}

/* --------------------------------- editor ---------------------------------- */

export function EnvEditor({ open, profile, onClose, onSaved }: EnvEditorProps) {
  const { data, toast, navigate, envGroupFilter } = useApp();
  const titleId = useId();
  const isEdit = profile !== null;

  const [form, setForm] = useState<FormState>(() => makeInitialForm(profile, data.profiles.length, envGroupFilter));
  const [tab, setTab] = useState<EditorTab>('basic');
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<TouchKey, boolean>>>({});
  const [pickingExt, setPickingExt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [proxySyncing, setProxySyncing] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const copyResetRef = useRef<number | null>(null);
  onCloseRef.current = onClose;
  savingRef.current = saving;

  /* Deep-copy a fresh draft every time the editor opens; never touch live data. */
  useLayoutEffect(() => {
    if (!open) return;
    setForm(makeInitialForm(profile, data.profiles.length, envGroupFilter));
    setTab('basic');
    setSaving(false);
    savingRef.current = false;
    setAttempted(false);
    setTouched({});
    setPickingExt(false);
    setCopied(false);
    setProxySyncing(false);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    // Only reinitialise when the editor opens or switches to another profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile?.id]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
        panelRef.current.focus({ preventScroll: true });
      }
    }, 40);
    return () => {
      window.clearTimeout(timer);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (savingRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => () => {
    if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
  }, []);

  const fp = form.fingerprint;
  const trimmedName = form.name.trim();
  const selectedProxy = form.proxyId ? data.proxies.find((proxy) => proxy.id === form.proxyId) ?? null : null;
  const proxyValue = selectedProxy?.id ?? '';
  const exitRegionPreset = selectedProxy ? regionPresetForProxyCheck(selectedProxy.lastCheck) : null;
  const exitLanguageAligned = exitRegionPreset
    ? fp.timezone === exitRegionPreset.timezone && languageOption(fp.languages[0] ?? '').value === exitRegionPreset.language
    : false;
  const exitGeoAligned = exitRegionPreset
    ? fp.geoEnabled && Math.abs(Number(form.latitude) - exitRegionPreset.latitude) < 0.05 && Math.abs(Number(form.longitude) - exitRegionPreset.longitude) < 0.05
    : false;
  const exitRegionMatched = exitLanguageAligned && exitGeoAligned;
  const exitRegionChecked = Boolean(selectedProxy?.lastCheck?.ok && (selectedProxy.lastCheck.countryCode || selectedProxy.lastCheck.country));
  const exitRegionUnsupported = exitRegionChecked && !exitRegionPreset;
  const activeTheme = COLOR_THEMES.find((theme) => theme.id === form.colorTheme) ?? COLOR_THEMES[0];
  const themeSwatch = themeColors(form.colorTheme);

  const autoUa = useMemo(() => uaFor(fp.os, fp.chromeVersion), [fp.os, fp.chromeVersion]);
  const activeUa = fp.userAgentMode === 'custom' ? fp.customUserAgent.trim() || autoUa : autoUa;

  const previewProfile = useMemo<FingerprintProfile>(() => ({
    id: '',
    name: trimmedName || '未命名空间',
    group: form.group.trim() || '未分组',
    note: form.note,
    colorTheme: form.colorTheme,
    seed: form.seed,
    status: 'idle',
    createdAt: '1970-01-01T00:00:00.000Z',
    updatedAt: '1970-01-01T00:00:00.000Z',
    fingerprint: {
      ...fp,
      chromeVersion: fp.chromeVersion.trim(),
      platform: fp.platform.trim(),
      customUserAgent: fp.customUserAgent.trim(),
      languages: [...fp.languages]
    },
    proxyId: selectedProxy?.id ?? null,
    startupUrls: [],
    extensions: [...form.extensions],
    searchEngine: form.searchEngine
  }), [form, fp, selectedProxy?.id, trimmedName]);

  const health = useMemo(() => computeProfileHealth(previewProfile, selectedProxy), [previewProfile, selectedProxy]);
  const passedChecks = health.checks.filter((check) => check.ok).length;
  const healthTitle = healthTitleOf(health.score);

  /* ------------------------------ validation ------------------------------- */

  const chromeTrimmed = fp.chromeVersion.trim();
  const chromeValid = CHROME_VERSION_PATTERN.test(chromeTrimmed);
  const uaInvalid = fp.userAgentMode === 'custom' && !fp.customUserAgent.trim();
  const startup = useMemo(() => parseStartupUrls(form.startupUrls), [form.startupUrls]);
  const latNum = parseCoordinate(form.latitude);
  const lonNum = parseCoordinate(form.longitude);
  const latError = fp.geoEnabled
    ? latNum === null ? '请输入有效的纬度数字。' : (latNum < -90 || latNum > 90) ? '纬度需在 -90 至 90 之间。' : ''
    : '';
  const lonError = fp.geoEnabled
    ? lonNum === null ? '请输入有效的经度数字。' : (lonNum < -180 || lonNum > 180) ? '经度需在 -180 至 180 之间。' : ''
    : '';

  const nameError = (attempted || touched.name) && !trimmedName ? '请填写空间名称，便于在列表中识别和管理。' : undefined;
  const chromeError = (attempted || touched.chrome) && !chromeValid ? '请输入 2–4 段数字版本号，例如 156.0.0.0。' : undefined;
  const uaError = (attempted || touched.ua) && uaInvalid ? '自定义模式下，请输入完整的 User-Agent。' : undefined;
  const urlsError = (attempted || touched.urls) && startup.invalid.length > 0
    ? `第 ${startup.invalid[0].line} 行「${shortText(startup.invalid[0].value)}」不是有效的网址${startup.invalid.length > 1 ? `，另有 ${startup.invalid.length - 1} 行待修正` : ''}。`
    : undefined;

  /* --------------------------- option collections -------------------------- */

  const cpuChoices = Array.from(new Set([...CPU_OPTIONS, fp.cpuCores])).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const memoryChoices = Array.from(new Set([...MEMORY_OPTIONS, fp.memoryGb])).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const dprChoices = Array.from(new Set([...DPR_OPTIONS, fp.devicePixelRatio])).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const dprOptions = dprChoices.map((value) => ({ value, label: `${value}×` }));
  const resolutionValue = `${fp.screenWidth}x${fp.screenHeight}`;
  const resolutionChoices = RESOLUTION_OPTIONS.some((item) => item.width === fp.screenWidth && item.height === fp.screenHeight)
    ? RESOLUTION_OPTIONS
    : [{ width: fp.screenWidth, height: fp.screenHeight, label: `${fp.screenWidth} × ${fp.screenHeight}（当前）` }, ...RESOLUTION_OPTIONS];
  const gpus = gpusForOs(fp.os);
  const matchedGpu = gpus.find((gpu) => gpu.renderer === fp.gpuRenderer) ?? null;
  const gpuValue = matchedGpu?.id ?? '__custom__';
  const timezoneChoices = TIMEZONE_OPTIONS.some((item) => item.value === fp.timezone)
    ? TIMEZONE_OPTIONS
    : [{ value: fp.timezone, label: `${fp.timezone}（当前）` }, ...TIMEZONE_OPTIONS];
  const currentLanguageCode = fp.languages[0] ?? 'zh-CN';
  const knownLanguage = LANGUAGE_OPTIONS.find((item) => item.value === currentLanguageCode) ?? null;
  const languageChoices = knownLanguage
    ? LANGUAGE_OPTIONS
    : [{ value: currentLanguageCode, label: `当前语言 · ${currentLanguageCode}`, languages: [currentLanguageCode] }, ...LANGUAGE_OPTIONS];
  const recommendedTimezone = knownLanguage ? defaultTimezoneForLanguage(knownLanguage.value) : null;
  const showTzSuggestion = !!recommendedTimezone && recommendedTimezone !== fp.timezone;

  /* ------------------------------- form edits ------------------------------ */

  const updateForm = (patch: Partial<FormState>) => {
    setForm((previous) => ({ ...previous, ...patch }));
  };

  const patchFp = (patch: Partial<FingerprintConfig>) => {
    setForm((previous) => ({ ...previous, fingerprint: { ...previous.fingerprint, ...patch } }));
  };


  const handleSyncProxyRegion = async () => {
    if (!selectedProxy || proxySyncing) return;
    setProxySyncing(true);
    try {
      let check = selectedProxy.lastCheck;
      if (!check?.ok || !regionPresetForProxyCheck(check)) {
        check = await window.vela.proxies.test({
          id: selectedProxy.id,
          name: selectedProxy.name,
          protocol: selectedProxy.protocol,
          host: selectedProxy.host,
          port: selectedProxy.port,
          ...(selectedProxy.username ? { username: selectedProxy.username } : {})
        });
        if (!check.ok) {
          toast('代理出口检测失败：' + (check.error || '无法通过代理建立连接'), 'error');
          return;
        }
      }
      const preset = regionPresetForProxyCheck(check);
      if (!preset) {
        const detected = [check.country, check.region, check.city].filter(Boolean).join(' · ') || '未知地区';
        toast('已识别出口：' + detected + '，暂无对应地区预设，请手动设置时区与语言', 'info');
        return;
      }
      const language = languageOption(preset.language);
      patchFp({
        languages: [...language.languages],
        timezone: preset.timezone,
        geoEnabled: true,
        latitude: preset.latitude,
        longitude: preset.longitude
      });
      updateForm({ latitude: String(preset.latitude), longitude: String(preset.longitude) });
      toast('已匹配出口地区：' + regionPresetLabel(preset) + ' · ' + preset.timezone + ' · ' + language.label.split('·')[0].trim(), 'success');
    } catch (error) {
      toast(errorText(error, '代理出口检测失败，请稍后重试'), 'error');
    } finally {
      setProxySyncing(false);
    }
  };

  const markTouched = (key: TouchKey) => {
    setTouched((previous) => (previous[key] ? previous : { ...previous, [key]: true }));
  };

  const handleOsChange = (nextOs: OsPlatform) => {
    if (savingRef.current) return;
    setForm((previous) => ({
      ...previous,
      fingerprint: applyOsPreset(previous.fingerprint, nextOs)
    }));
  };

  const handleGpuChange = (gpuId: string) => {
    if (gpuId === '__custom__') return;
    const gpu = gpus.find((item) => item.id === gpuId);
    if (gpu) patchFp({ gpuVendor: gpu.vendor, gpuRenderer: gpu.renderer });
  };

  const handleResolutionChange = (value: string) => {
    const [width, height] = value.split('x').map((part) => Number(part));
    if (Number.isFinite(width) && Number.isFinite(height)) patchFp({ screenWidth: width, screenHeight: height });
  };

  const handleUaModeChange = (mode: FingerprintConfig['userAgentMode']) => {
    setForm((previous) => {
      if (mode === 'custom' && !previous.fingerprint.customUserAgent.trim()) {
        return {
          ...previous,
          fingerprint: {
            ...previous.fingerprint,
            userAgentMode: 'custom',
            customUserAgent: uaFor(previous.fingerprint.os, previous.fingerprint.chromeVersion)
          }
        };
      }
      return { ...previous, fingerprint: { ...previous.fingerprint, userAgentMode: mode } };
    });
  };

  const handleLanguageChange = (code: string) => {
    const option = languageChoices.find((item) => item.value === code) ?? languageOption(code);
    patchFp({ languages: [...option.languages] });
  };

  const handleRandomize = () => {
    if (savingRef.current) return;
    setForm((previous) => {
      const current = previous.fingerprint;
      const languagePool = LANGUAGE_POOLS[current.os] ?? ['zh-CN', 'en-US'];
      const currentLanguage = current.languages[0] ?? '';
      const languageCode = pickDifferent(languagePool, (code) => code === currentLanguage);
      const language = languageOption(languageCode);
      const gpu = pickDifferent(gpusForOs(current.os), (item) => item.renderer === current.gpuRenderer);
      const resolution = pickDifferent(RESOLUTION_OPTIONS, (item) => item.width === current.screenWidth && item.height === current.screenHeight);
      const cpuCores = pickDifferent(CPU_OPTIONS, (value) => value === current.cpuCores);
      const memoryGb = pickDifferent(MEMORY_OPTIONS, (value) => value === current.memoryGb);
      const dprPool = current.os === 'macos' ? [2] : current.os === 'windows' ? [1, 1.25, 1.5] : [1];
      const devicePixelRatio = pickDifferent(dprPool, (value) => value === current.devicePixelRatio);
      let nextSeed = generateSeed();
      if (nextSeed === previous.seed) nextSeed = generateSeed();
      return {
        ...previous,
        seed: nextSeed,
        fingerprint: {
          ...current,
          gpuVendor: gpu.vendor,
          gpuRenderer: gpu.renderer,
          screenWidth: resolution.width,
          screenHeight: resolution.height,
          cpuCores,
          memoryGb,
          devicePixelRatio,
          languages: [...language.languages],
          timezone: defaultTimezoneForLanguage(language.value)
        }
      };
    });
  };

  /* ------------------------------- ui actions ------------------------------ */

  const switchTab = (next: EditorTab) => {
    setTab(next);
    window.requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    });
  };

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextId = TABS[nextIndex].id;
    switchTab(nextId);
    window.setTimeout(() => document.getElementById(`ed-tab-${nextId}`)?.focus(), 0);
  };

  const handleClose = () => {
    if (savingRef.current) return;
    onCloseRef.current();
  };

  const goProxies = () => {
    if (savingRef.current) return;
    onCloseRef.current();
    navigate('proxies');
  };

  const handleCopyUa = async () => {
    const ok = await writeClipboard(activeUa);
    if (!ok) {
      toast('复制失败，请手动选择文本后复制', 'error');
      return;
    }
    setCopied(true);
    if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
    copyResetRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const handlePickExtension = async () => {
    if (pickingExt || savingRef.current) return;
    setPickingExt(true);
    try {
      const result = await window.vela.dialogs.chooseDirectory();
      if (result.canceled || !result.path) return;
      const directory = result.path;
      if (form.extensions.includes(directory)) {
        toast('这个扩展目录已经在列表中', 'info');
        return;
      }
      setForm((previous) => previous.extensions.includes(directory) ? previous : { ...previous, extensions: [...previous.extensions, directory] });
    } catch (error) {
      toast(errorText(error, '选择扩展目录失败，请稍后重试'), 'error');
    } finally {
      setPickingExt(false);
    }
  };

  const handleRemoveExtension = (path: string) => {
    setForm((previous) => ({ ...previous, extensions: previous.extensions.filter((item) => item !== path) }));
  };

  /* --------------------------------- save ---------------------------------- */

  const handleSave = async () => {
    if (savingRef.current) return;
    setAttempted(true);
    const geoInvalid = fp.geoEnabled && (latNum === null || lonNum === null || latNum < -90 || latNum > 90 || lonNum < -180 || lonNum > 180);
    let firstBadTab: EditorTab | null = null;
    if (!trimmedName) firstBadTab = 'basic';
    else if (!chromeValid || uaInvalid) firstBadTab = 'device';
    else if (geoInvalid) firstBadTab = 'network';
    else if (startup.invalid.length > 0) firstBadTab = 'advanced';

    if (firstBadTab) {
      setTab(firstBadTab);
      window.requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        if (firstBadTab === 'basic') nameRef.current?.focus();
      });
      return;
    }

    const safeLatitude = Number.isFinite(fp.latitude) ? fp.latitude : 0;
    const safeLongitude = Number.isFinite(fp.longitude) ? fp.longitude : 0;
    const cleanFp: FingerprintConfig = {
      ...fp,
      chromeVersion: chromeTrimmed,
      platform: fp.platform.trim() || platformFor(fp.os),
      customUserAgent: fp.customUserAgent.trim(),
      languages: fp.languages.length > 0 ? [...fp.languages] : [...languageOption(currentLanguageCode).languages],
      latitude: latNum ?? safeLatitude,
      longitude: lonNum ?? safeLongitude
    };
    const payload: ProfileInput = {
      ...(profile ? { id: profile.id } : {}),
      name: trimmedName,
      group: form.group.trim() || '未分组',
      note: form.note.trim(),
      colorTheme: form.colorTheme,
      seed: form.seed || generateSeed(),
      fingerprint: cleanFp,
      proxyId: selectedProxy?.id ?? null,
      startupUrls: startup.urls,
      extensions: [...form.extensions],
      searchEngine: form.searchEngine
    };

    savingRef.current = true;
    setSaving(true);
    let saved: FingerprintProfile;
    try {
      saved = await window.vela.profiles.save(payload);
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      toast(errorText(error, '保存空间失败，请稍后重试'), 'error');
      return;
    }
    savingRef.current = false;
    setSaving(false);
    toast(`${isEdit ? '已保存' : '已创建'}空间「${saved.name}」`, 'success');
    onSaved?.(saved);
    onCloseRef.current();
  };

  const activeTabIndex = Math.max(0, TABS.findIndex((item) => item.id === tab));
  const activeTabMeta = TABS[activeTabIndex] ?? TABS[0];

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="ed-backdrop studio-backdrop"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) handleClose(); }}
        >
          <motion.div
            ref={panelRef} className={cx('ed-shell', 'studio-shell', saving && 'is-saving')} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
            initial={{ opacity: 0, y: 26, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 18, scale: 0.988 }}
            transition={{ type: 'spring', stiffness: 400, damping: 36, mass: 0.85 }}
          >
            <header className="studio-topbar">
              <div className="studio-topbar__brand">
                <BrandMark size={24} showWordmark tagline="" />
                <span className="studio-topbar__divider" aria-hidden="true" />
                <span className="studio-topbar__label"><i />SPACE STUDIO</span>
              </div>
              <div className="studio-topbar__mode"><span className="is-active">{isEdit ? '编辑空间' : '新建空间'}</span><span>单个编辑</span></div>
              <div className="studio-topbar__actions">
                <Button variant="ghost" onClick={handleClose} disabled={saving}>取消</Button>
                <Button variant="primary" icon={<Check />} loading={saving} onClick={() => { void handleSave(); }}>
                  {saving ? '正在保存…' : isEdit ? '保存并应用' : '创建并应用'}
                </Button>
              </div>
            </header>

            <div className="studio-body">
              <aside className="studio-rail" aria-label="空间设置章节">
                <div className="studio-rail__label">SETUP / 空间设置</div>
                <nav className="studio-chapters" role="tablist" aria-label="空间配置分类">
                  {TABS.map((item, index) => {
                    const Icon = item.icon;
                    const selected = tab === item.id;
                    const passed = index < activeTabIndex;
                    return (
                      <button
                        key={item.id} id={'ed-tab-' + item.id} type="button" role="tab"
                        aria-selected={selected} aria-controls={selected ? 'ed-panel-' + item.id : undefined} tabIndex={selected ? 0 : -1}
                        className={cx('studio-chapter', selected && 'is-active', passed && 'is-done')}
                        onClick={() => switchTab(item.id)}
                        onKeyDown={(event) => handleTabKeyDown(event, index)}
                      >
                        <span className="studio-chapter__no">{'0' + (index + 1)}</span>
                        <span className="studio-chapter__text"><strong><Icon size={13} aria-hidden="true" />{item.label}</strong><small>{item.hint}</small></span>
                        {selected ? <span className="studio-chapter__here" aria-hidden="true" /> : passed ? <Check size={12} aria-hidden="true" /> : null}
                      </button>
                    );
                  })}
                </nav>
                <div className="studio-rail__spacer" />
                <div className="studio-rail__os">
                  <div className="studio-rail__oshead"><span>系统预设</span><small>点击应用</small></div>
                  <div className="studio-os-grid" role="group" aria-label="系统预设">
                    {OS_PRESETS.map((preset) => {
                      const Icon = preset.icon;
                      const active = fp.os === preset.id;
                      return (
                        <button
                          key={preset.id} type="button" className={cx('studio-os', active && 'is-active')}
                          aria-pressed={active} title={'应用 ' + preset.label + ' 系统预设'} disabled={saving}
                          onClick={() => handleOsChange(preset.id)}
                        >
                          <Icon size={16} aria-hidden="true" /><span>{preset.id === 'linux' ? 'Ubuntu' : preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Button variant="secondary" size="sm" icon={<Dices />} full disabled={saving} onClick={handleRandomize}>随机重新生成</Button>
                </div>
                <div className="studio-seed">
                  <div className="studio-seed__top"><span>SEED</span><span>SPACE</span></div>
                  <code title={form.seed}>{form.seed || '—'}</code>
                </div>
              </aside>

              <main className="studio-form">
                <div className="studio-form__head">
                  <div className="kicker"><b>STEP {'0' + (activeTabIndex + 1)}</b><span>/</span><span>04</span><span>·</span><span>{activeTabMeta.id.toUpperCase()}</span></div>
                  <h2 id={titleId}>{activeTabMeta.label}</h2>
                  <p>{activeTabMeta.description}</p>
                </div>
                <div className="studio-scroll" ref={scrollRef}>
                  <motion.div
                    key={tab} id={'ed-panel-' + tab} role="tabpanel" aria-labelledby={'ed-tab-' + tab} className="studio-panel"
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                                      <fieldset className="ed-fieldset" disabled={saving}>
                    {tab === 'basic' && (
                      <section className="ed-block">
                        <SectionHead icon={<Palette size={17} />} title="身份与外观" description="这些信息用于识别和归类空间，不会影响浏览器指纹。" />
                        <div className="ed-fields">
                          <div className="ed-name-row">
                            <Field label="空间名称" required htmlFor="ed-name" error={nameError} hint="建议使用业务或账号名称，便于在列表中快速定位。">
                              <Input
                                ref={nameRef} id="ed-name" className={cx('ed-input', nameError && 'is-invalid')}
                                value={form.name} maxLength={48} placeholder="例如：北美店铺 · 主账号" autoComplete="off" spellCheck={false}
                                onChange={(event) => updateForm({ name: event.target.value })} onBlur={() => markTouched('name')}
                              />
                            </Field>
                            <Field label="分组" htmlFor="ed-group" hint="可选择已有分组，或直接输入新的分组名称。">
                              <Input
                                id="ed-group" list="ed-group-suggestions" value={form.group} maxLength={24} placeholder="例如：电商运营" autoComplete="off"
                                onChange={(event) => updateForm({ group: event.target.value })} onBlur={() => { if (!form.group.trim()) updateForm({ group: '未分组' }); }}
                              />
                              <datalist id="ed-group-suggestions">
                                {GROUP_SUGGESTIONS.map((group) => <option key={group} value={group} />)}
                              </datalist>
                            </Field>
                          </div>
                          <Field label="备注" htmlFor="ed-note" hint="仅保存在本机，可记录账号用途、托管地区或交接说明。">
                            <Textarea
                              id="ed-note" className="ed-textarea" rows={3} value={form.note} maxLength={300}
                              placeholder="例如：北美站主账号，仅用于广告投放与订单巡检。"
                              onChange={(event) => updateForm({ note: event.target.value })}
                            />
                          </Field>
                          <div className="ed-field-like">
                            <div className="ed-label-row">
                              <span className="ed-label">头像配色主题</span>
                              <span className="ed-label-side"><i className="ed-swatch-current" style={{ background: `linear-gradient(140deg, ${themeSwatch.from}, ${themeSwatch.via})` }} aria-hidden="true" />{activeTheme.name}</span>
                            </div>
                            <div className="ed-swatches" role="group" aria-label="头像配色主题">
                              {COLOR_THEMES.map((theme) => {
                                const selected = form.colorTheme === theme.id;
                                return (
                                  <button
                                    key={theme.id} type="button" className={cx('ed-swatch', selected && 'is-active')}
                                    aria-pressed={selected} aria-label={`${theme.name}配色`} title={theme.name}
                                    onClick={() => updateForm({ colorTheme: theme.id })}
                                  >
                                    <span className="ed-swatch__circle" style={{ background: `linear-gradient(140deg, ${theme.from} 0%, ${theme.via} 48%, ${theme.to} 100%)` }}>
                                      {selected && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                                    </span>
                                    <span className="ed-swatch__name">{theme.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                    {tab === 'device' && (
                      <>
                        <section className="ed-block">
                          <SectionHead icon={<MonitorCog size={17} />} title="系统与浏览器标识" description="决定浏览器向网站声明的操作系统、版本与平台标识。" />
                          <div className="ed-fields">
                            <div className="ed-preset-banner">
                              <span className="ed-preset-banner__glyph" aria-hidden="true"><OsPresetIcon os={fp.os} size={20} /></span>
                              <div className="ed-preset-banner__copy">
                                <strong>当前系统预设 · {OS_LABELS[fp.os]}</strong>
                                <span>切换后将同步 UA、平台标识、GPU 与推荐硬件参数；语言、时区与隐私设置保持不变。</span>
                              </div>
                              <Select className="ed-preset-banner__select" aria-label="切换操作系统预设" value={fp.os} onChange={(event) => handleOsChange(event.target.value as OsPlatform)}>
                                {OS_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
                              </Select>
                            </div>
                            <div className="ed-grid-2">
                              <Field label="Chrome 版本" htmlFor="ed-chrome" hint="格式为主版本.次版本.构建号.补丁号，例如 156.0.0.0。" error={chromeError}>
                                <Input
                                  id="ed-chrome" className={cx('ed-input', 'ed-mono-input', chromeError && 'is-invalid')}
                                  value={fp.chromeVersion} placeholder="156.0.0.0" autoComplete="off" spellCheck={false} inputMode="decimal"
                                  onChange={(event) => patchFp({ chromeVersion: event.target.value })} onBlur={() => markTouched('chrome')}
                                />
                              </Field>
                              <Field label="navigator.platform" htmlFor="ed-platform" hint="随系统预设自动填充，可按需微调为更贴近目标的平台标识。">
                                <Input
                                  id="ed-platform" className="ed-input ed-mono-input" value={fp.platform} maxLength={48} spellCheck={false} autoComplete="off" placeholder="MacIntel"
                                  onChange={(event) => patchFp({ platform: event.target.value })}
                                />
                              </Field>
                            </div>
                            <Field
                              label="User-Agent 模式"
                              hint={fp.userAgentMode === 'auto' ? '根据当前系统与 Chrome 版本自动生成，保持标识自然一致。' : '使用你自己的 User-Agent 字符串，建议与所选系统和浏览器版本匹配。'}
                            >
                              <div><Segmented options={UA_MODE_OPTIONS} value={fp.userAgentMode} onChange={handleUaModeChange} /></div>
                            </Field>
                            {fp.userAgentMode === 'auto' ? (
                              <div className="ed-field-like">
                                <div className="ed-label-row">
                                  <span className="ed-label">User-Agent 预览</span>
                                  <span className="ed-ua-badge"><i aria-hidden="true" />实时生成</span>
                                </div>
                                <div className="ed-ua-preview">
                                  <code>{autoUa}</code>
                                  <Button variant="secondary" size="sm" icon={copied ? <Check /> : <Copy />} onClick={() => { void handleCopyUa(); }}>{copied ? '已复制' : '复制'}</Button>
                                </div>
                                <p className="ed-hint">只读预览；修改 Chrome 版本或系统预设后会自动更新。</p>
                              </div>
                            ) : (
                              <Field label="自定义 User-Agent" htmlFor="ed-custom-ua" error={uaError} hint="请填写完整的浏览器标识字符串，避免包含换行。">
                                <Textarea
                                  id="ed-custom-ua" rows={3} className={cx('ed-textarea', 'ed-mono-textarea', uaError && 'is-invalid')}
                                  value={fp.customUserAgent} spellCheck={false}
                                  placeholder="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36"
                                  onChange={(event) => patchFp({ customUserAgent: event.target.value })} onBlur={() => markTouched('ua')}
                                />
                              </Field>
                            )}
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<Cpu size={17} />} title="硬件参数" description="让核心数、内存、分辨率与显卡的组合看起来自然可信。" />
                          <div className="ed-fields">
                            <div className="ed-grid-2">
                              <Field label="CPU 核心数">
                                <div className="ed-pills" role="radiogroup" aria-label="CPU 核心数">
                                  {cpuChoices.map((value) => (
                                    <button key={value} type="button" role="radio" aria-checked={fp.cpuCores === value} className={cx('ed-pill', fp.cpuCores === value && 'is-active')} onClick={() => patchFp({ cpuCores: value })}>
                                      {value}<span> 核</span>
                                    </button>
                                  ))}
                                </div>
                              </Field>
                              <Field label="内存容量">
                                <div className="ed-pills" role="radiogroup" aria-label="内存容量">
                                  {memoryChoices.map((value) => (
                                    <button key={value} type="button" role="radio" aria-checked={fp.memoryGb === value} className={cx('ed-pill', fp.memoryGb === value && 'is-active')} onClick={() => patchFp({ memoryGb: value })}>
                                      {value}<span> GB</span>
                                    </button>
                                  ))}
                                </div>
                              </Field>
                            </div>
                            <div className="ed-grid-2">
                              <Field label="屏幕分辨率" htmlFor="ed-resolution">
                                <Select id="ed-resolution" value={resolutionValue} onChange={(event) => handleResolutionChange(event.target.value)}>
                                  {resolutionChoices.map((item) => <option key={`${item.width}x${item.height}`} value={`${item.width}x${item.height}`}>{item.label}</option>)}
                                </Select>
                              </Field>
                              <Field label="设备像素比（DPR）">
                                <Segmented className="ed-dpr-seg" options={dprOptions} value={fp.devicePixelRatio} onChange={(value) => patchFp({ devicePixelRatio: value })} full />
                              </Field>
                            </div>
                            <Field label="图形处理器（GPU）" htmlFor="ed-gpu" hint="选择后会同步写入 WebGL 报告的厂商与渲染器字符串。">
                              <Select id="ed-gpu" value={gpuValue} onChange={(event) => handleGpuChange(event.target.value)}>
                                {gpuValue === '__custom__' && <option value="__custom__" disabled>当前自定义 GPU（保留不变）</option>}
                                {gpus.map((gpu) => <option key={gpu.id} value={gpu.id}>{gpu.label}</option>)}
                              </Select>
                            </Field>
                            <p className="ed-renderer" title={fp.gpuRenderer}><span>渲染器</span><code>{fp.gpuRenderer}</code></p>
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<Fingerprint size={17} />} title="指纹噪声" description="在保持网页可用的前提下，为可识别特征加入细微、稳定的扰动。" />
                          <div className="ed-toggle-list">
                            <ToggleRow icon={<ImageIcon size={17} />} tone="accent" title="Canvas 像素噪声" description="为画布渲染结果注入细微而稳定的像素扰动，降低被跨站识别画布指纹的风险。" checked={fp.canvasNoise} onChange={(next) => patchFp({ canvasNoise: next })} />
                            <ToggleRow icon={<Box size={17} />} tone="violet" title="WebGL 显卡伪装" description="扰动 WebGL 报告的显卡与渲染器信息，隐藏真实图形硬件特征。" checked={fp.webglNoise} onChange={(next) => patchFp({ webglNoise: next })} />
                            <ToggleRow icon={<AudioLines size={17} />} tone="cyan" title="Audio 音频扰动" description="对音频处理结果加入不可感知的微小偏差，避免声纹设备指纹被复用。" checked={fp.audioNoise} onChange={(next) => patchFp({ audioNoise: next })} />
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<Wifi size={17} />} title="WebRTC 网络策略" description="控制网页能否通过 WebRTC 探测本机或局域网地址。" />
                          <div className="ed-fields">
                            <Segmented options={WEBRTC_OPTIONS} value={fp.webrtcMode} onChange={(value) => patchFp({ webrtcMode: value })} full />
                            <div className="ed-webrtc-note">
                              <span className={cx('ed-webrtc-note__dot', 'is-' + fp.webrtcMode)} aria-hidden="true" />
                              <p>{WEBRTC_HINTS[fp.webrtcMode]}</p>
                            </div>
                            {fp.webrtcMode === 'real' && selectedProxy && (
                              <div className="ed-alert ed-alert--warn" role="status">
                                <ShieldAlert size={16} aria-hidden="true" />
                                <span>当前空间已配置代理，真实 WebRTC 模式可能绕过代理暴露本机 IP。建议改用「仅代理」或「已禁用」。</span>
                              </div>
                            )}
                          </div>
                        </section>
                      </>
                    )}

                    {tab === 'network' && (
                      <>
                        <section className="ed-block">
                          <SectionHead icon={<Globe2 size={17} />} title="地区与语言" description="语言和时区是网站判断访问者所在地的重要依据，建议保持协调。" />
                          <div className="ed-fields">
                            <div className="ed-grid-2">
                              <Field label="时区" htmlFor="ed-timezone" hint="决定网页读取到的本地时间与 Intl 时区。">
                                <Select id="ed-timezone" value={fp.timezone} onChange={(event) => patchFp({ timezone: event.target.value })}>
                                  {timezoneChoices.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                                </Select>
                              </Field>
                              <Field label="语言" htmlFor="ed-language" hint="同步更新 navigator.languages 列表。">
                                <Select id="ed-language" value={currentLanguageCode} onChange={(event) => handleLanguageChange(event.target.value)}>
                                  {languageChoices.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                                </Select>
                              </Field>
                            </div>
                            {showTzSuggestion && recommendedTimezone && (
                              <div className="ed-suggest">
                                <span className="ed-suggest__icon" aria-hidden="true"><Info size={15} /></span>
                                <p>「{knownLanguage?.label.split('·')[0]?.trim() || currentLanguageCode}」通常搭配 <strong>{timezoneLabel(recommendedTimezone)}</strong>，当前时区为 {timezoneLabel(fp.timezone)}。</p>
                                <Button variant="soft" size="sm" onClick={() => patchFp({ timezone: recommendedTimezone })}>采用建议</Button>
                              </div>
                            )}
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<MapPin size={17} />} title="地理位置模拟" description="按需向网页的定位 API 返回自定义坐标，建议与代理出口所在地区一致。" />
                          <div className="ed-fields ed-fields--tight">
                            <ToggleRow
                              icon={<MapPin size={17} />} tone="cyan" title="启用地理位置"
                              description="让网页的地理定位 API 返回下方坐标，而不是根据当前网络空间推断的位置。"
                              checked={fp.geoEnabled} onChange={(next) => patchFp({ geoEnabled: next })}
                            />
                            <AnimatePresence initial={false}>
                              {fp.geoEnabled && (
                                <motion.div
                                  key="geo-fields" className="ed-geo-motion"
                                  initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                >
                                  <div className="ed-geo-fields">
                                    <Field label="纬度（Latitude）" htmlFor="ed-lat" error={latError || undefined} hint="范围 -90 至 90，例如 37.7749。">
                                      <Input
                                        id="ed-lat" className={cx('ed-input', 'ed-mono-input', latError && 'is-invalid')}
                                        value={form.latitude} inputMode="decimal" placeholder="37.7749" autoComplete="off" spellCheck={false}
                                        onChange={(event) => updateForm({ latitude: event.target.value })}
                                      />
                                    </Field>
                                    <Field label="经度（Longitude）" htmlFor="ed-lon" error={lonError || undefined} hint="范围 -180 至 180，例如 -122.4194。">
                                      <Input
                                        id="ed-lon" className={cx('ed-input', 'ed-mono-input', lonError && 'is-invalid')}
                                        value={form.longitude} inputMode="decimal" placeholder="-122.4194" autoComplete="off" spellCheck={false}
                                        onChange={(event) => updateForm({ longitude: event.target.value })}
                                      />
                                    </Field>
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<Network size={17} />} title="网络出口" description="为当前空间绑定专属代理节点，让账号之间的网络身份彼此隔离。" />
                          <div className="ed-fields">
                            {selectedProxy ? (
                              <div className={cx('ed-exit-match', exitRegionMatched && 'is-matched')}>
                                <span className="ed-exit-match__icon" aria-hidden="true">{exitRegionMatched ? <Check size={15} /> : <Sparkles size={15} />}</span>
                                <div className="ed-exit-match__copy">
                                  <strong>
                                    {exitRegionPreset
                                      ? '出口地区：' + regionPresetLabel(exitRegionPreset)
                                      : selectedProxy.lastCheck?.ok
                                        ? '出口地区：' + [selectedProxy.lastCheck.country, selectedProxy.lastCheck.city].filter(Boolean).join(' · ')
                                        : selectedProxy.lastCheck
                                          ? '最近一次出口检测失败'
                                          : '尚未检测代理出口地区'}
                                  </strong>
                                  <span>
                                    {exitRegionPreset
                                      ? (exitRegionMatched
                                          ? '时区、语言与地理位置坐标已与出口地区一致'
                                          : exitLanguageAligned
                                            ? '时区与语言已对齐；地理位置未开启或坐标不一致'
                                            : '一键设置 ' + exitRegionPreset.timezone + ' · ' + languageOption(exitRegionPreset.language).label.split('·')[0].trim() + ' · 对应坐标')
                                      : exitRegionUnsupported
                                        ? '已检测到出口，但暂无该地区的一键预设，请手动设置时区、语言与坐标。'
                                        : '点击右侧按钮测试出口，并自动设置时区、语言与坐标。'}
                                  </span>
                                </div>
                                {!exitRegionUnsupported && (
                                  <Button
                                    variant={exitRegionMatched ? 'soft' : 'secondary'}
                                    size="sm"
                                    icon={exitRegionMatched ? <Check size={14} /> : <Sparkles size={14} />}
                                    loading={proxySyncing}
                                    disabled={exitRegionMatched}
                                    onClick={() => { void handleSyncProxyRegion(); }}
                                  >
                                    {exitRegionMatched ? '已匹配' : exitRegionPreset ? '一键匹配' : '测试出口并匹配'}
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <div className="ed-exit-hint"><Info size={14} aria-hidden="true" /><span>选择代理后，可按出口地区一键匹配时区、语言与坐标。</span></div>
                            )}
                            <Field
                              label="代理节点" htmlFor="ed-proxy"
                              hint={selectedProxy ? `已选择「${selectedProxy.name}」，该节点将作为此空间的网络出口。` : '直连将使用本机网络出口，建议为需要隔离的空间分配独立代理。'}
                            >
                              <div className="ed-proxy-row">
                                <Select id="ed-proxy" value={proxyValue} onChange={(event) => updateForm({ proxyId: event.target.value || null })}>
                                  <option value="">直连（不使用代理）</option>
                                  {data.proxies.map((proxy) => (
                                    <option key={proxy.id} value={proxy.id}>{`${proxy.name} · ${proxy.protocol.toUpperCase()} ${proxy.host}:${proxy.port}`}</option>
                                  ))}
                                </Select>
                                <Button variant="secondary" icon={<Network />} onClick={goProxies}>管理代理池</Button>
                              </div>
                            </Field>
                            <div className="ed-proxy-foot">
                              {selectedProxy ? (
                                <span className="ed-proxy-summary">
                                  <span className={cx('ed-proto-tag', 'ed-proto-tag--' + selectedProxy.protocol)}>{selectedProxy.protocol.toUpperCase()}</span>
                                  <code>{selectedProxy.host}:{selectedProxy.port}</code>
                                  <span className="ed-proxy-summary__auth">
                                    <LockKeyhole size={12} aria-hidden="true" />
                                    {selectedProxy.username ? (selectedProxy.hasPassword ? `${selectedProxy.username} · 已保存凭据` : selectedProxy.username) : selectedProxy.hasPassword ? '已保存凭据' : '无需认证'}
                                  </span>
                                </span>
                              ) : data.proxies.length === 0 ? (
                                <span className="ed-proxy-empty">尚未配置代理节点，直连会暴露本机网络出口。</span>
                              ) : (
                                <span className="ed-proxy-empty ed-proxy-empty--calm">当前为直连模式，未绑定代理出口。</span>
                              )}
                              <button type="button" className="ed-link" onClick={goProxies}><Plus size={13} aria-hidden="true" />新建代理</button>
                            </div>
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead icon={<ShieldCheck size={17} />} title="隐私防护" description="减少跨站追踪信号，让每次浏览都更克制、更干净。" />
                          <div className="ed-toggle-list">
                            <ToggleRow icon={<ShieldCheck size={17} />} tone="accent" title="阻止常见追踪器" description="拦截广告、分析与跨站追踪脚本，减少空间被关联的风险；极少数站点功能可能受影响。" checked={fp.blockTrackers} onChange={(next) => patchFp({ blockTrackers: next })} />
                            <ToggleRow icon={<EyeOff size={17} />} tone="violet" title="发送 Do Not Track 信号" description="在请求头与 navigator.doNotTrack 中声明拒绝追踪，部分站点可能不会遵守该信号。" checked={fp.doNotTrack} onChange={(next) => patchFp({ doNotTrack: next })} />
                          </div>
                        </section>
                      </>
                    )}

                    {tab === 'advanced' && (
                      <>
                        <section className="ed-block">
                          <SectionHead icon={<Link2 size={17} />} title="启动与搜索" description="设定空间打开时自动访问的页面，以及默认的搜索服务。" />
                          <div className="ed-fields">
                            <Field
                              label="启动时打开的网址" htmlFor="ed-urls" error={urlsError}
                              hint="每行一个网址；缺少协议时会自动补全 https://，留空则打开所选搜索引擎首页。"
                            >
                              <Textarea
                                id="ed-urls" rows={4} className={cx('ed-textarea', 'ed-mono-textarea', 'ed-urls', urlsError && 'is-invalid')}
                                value={form.startupUrls} spellCheck={false} placeholder={'https://example.com\nhttps://mail.example.com'}
                                onChange={(event) => updateForm({ startupUrls: event.target.value })} onBlur={() => markTouched('urls')}
                              />
                            </Field>
                            <Field label="默认搜索引擎" htmlFor="ed-engine" hint="用于新建标签页与地址栏搜索，不会更改已填写的启动网址。">
                              <Select id="ed-engine" value={form.searchEngine} onChange={(event) => updateForm({ searchEngine: event.target.value as SearchEngine })}>
                                {SEARCH_ENGINES.map((engine) => (
                                  <option key={engine.value} value={engine.value}>{engine.name} · {engine.home.replace(/^https?:\/\/(www\.)?/, '')}</option>
                                ))}
                              </Select>
                            </Field>
                          </div>
                        </section>

                        <section className="ed-block">
                          <SectionHead
                            icon={<Component size={17} />} title="本地扩展" description="从本机加载未打包的 Chromium 扩展，扩展仅在当前空间内生效。"
                            action={<Button variant="secondary" size="sm" icon={<FolderOpen />} loading={pickingExt} onClick={() => { void handlePickExtension(); }}>{pickingExt ? '正在选择…' : '添加扩展目录'}</Button>}
                          />
                          {form.extensions.length === 0 ? (
                            <div className="ed-ext-empty">
                              <span className="ed-ext-empty__icon" aria-hidden="true"><FolderOpen size={20} /></span>
                              <div><strong>尚未添加本地扩展</strong><p>选择包含 manifest.json 的已解压扩展目录，即可随空间启动加载。</p></div>
                            </div>
                          ) : (
                            <ul className="ed-ext-list">
                              {form.extensions.map((path) => (
                                <li key={path} className="ed-ext-item">
                                  <span className="ed-ext-item__icon" aria-hidden="true"><FolderOpen size={17} /></span>
                                  <div className="ed-ext-item__text"><strong>{basenameOf(path)}</strong><code title={path}>{path}</code></div>
                                  <IconButton size="sm" variant="danger" label={`移除扩展 ${basenameOf(path)}`} onClick={() => handleRemoveExtension(path)}><Trash2 size={15} /></IconButton>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="ed-info"><Info size={15} aria-hidden="true" /><p>仅支持 Manifest V2 / V3 未打包扩展。部分 Chrome 扩展 API 受 Electron 限制，可能无法完整工作。</p></div>
                        </section>

                        <section className="ed-block ed-block--seed">
                          <div className="ed-seed">
                            <span className="ed-block__icon" aria-hidden="true"><Fingerprint size={17} /></span>
                            <div className="ed-seed__copy"><strong>指纹种子</strong><p>用于稳定生成噪声序列。编辑现有空间时种子保持不变；重新生成设备指纹时会自动更换。</p></div>
                            <code title={form.seed}>{form.seed}</code>
                          </div>
                        </section>
                      </>
                    )}
                  </fieldset>
                  </motion.div>
                </div>
                <div className="studio-footnote"><LockKeyhole size={13} aria-hidden="true" /><span>仅保存在本机，{isEdit ? '保存后' : '创建后'}生效。已打开的空间窗口不会丢失当前页面。</span></div>
              </main>

              <aside className="studio-preview" aria-label="空间实时预览">
                <div className="studio-preview__head"><span className="eyebrow">LIVE PASSPORT / 实时预览</span><span className="studio-sync"><i />同步中</span></div>
                <div className="studio-passport">
                  <div className="studio-passport__top">
                    <SpaceSigil name={trimmedName || '未命名空间'} colorTheme={form.colorTheme} seed={form.seed} size={50} radius={15} />
                    <div className="studio-passport__name">
                      <h3 title={trimmedName || '未命名空间'}>{trimmedName || '未命名空间'}</h3>
                      <small>{form.group.trim() || '未分组'} · {isEdit ? '保存后生效' : '创建后生效'}</small>
                      <div className="studio-passport__chips"><span>{OS_LABELS[fp.os]}</span><span>Chrome {fp.chromeVersion}</span></div>
                    </div>
                  </div>
                  <div className="studio-passport__health">
                    <HealthRing score={health.score} size={62} stroke={5} className="ed-preview-ring studio-ring" />
                    <div className="studio-passport__health-copy"><strong>空间配置健康</strong><span>{passedChecks} / {health.checks.length} 项检查通过 · 可随时在自检页复测</span></div>
                  </div>
                  <div className="ed-checks studio-checks">
                    <ul className="ed-checks__list">
                      {health.checks.map((check) => (
                        <li key={check.label} className={cx('ed-check', check.ok ? 'is-ok' : 'is-warn')} title={check.hint}>
                          {check.ok ? <CheckCircle2 size={13} aria-hidden="true" /> : <CircleAlert size={13} aria-hidden="true" />}
                          <span className="ed-check__label">{check.label}</span>
                          <span className="ed-check__state">{check.ok ? '通过' : '需优化'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="studio-snapshot">
                  <div className="studio-snapshot__head"><span>当前配置 / SNAPSHOT</span><span className="mono">{OS_LABELS[fp.os]} · {fp.timezone}</span></div>
                  <div className="studio-snapshot__row"><span>出口</span><b>{selectedProxy ? selectedProxy.name : '直连 · 本机网络'}</b></div>
                  <div className="studio-snapshot__row"><span>语言 / 时区</span><b>{fp.languages[0] || '—'} · {fp.timezone}</b></div>
                  <div className="studio-snapshot__row"><span>Canvas / WebGL / Audio</span><b>{[fp.canvasNoise, fp.webglNoise, fp.audioNoise].map((on) => on ? '开' : '关').join(' / ')}</b></div>
                  <div className="studio-snapshot__row"><span>WebRTC</span><b>{fp.webrtcMode === 'proxy' ? '仅代理模式' : fp.webrtcMode === 'disabled' ? '已禁用' : '真实模式'}</b></div>
                </div>
                <div className="studio-preview__note">
                  <b>这不是“匿名保证”，而是可核对的状态。</b>
                  健康评分只检查当前空间配置是否自洽；实际访问结果仍取决于代理质量、目标站点策略与使用方式。
                  <span className="mono">SEED · {(form.seed || 'AFB600').slice(0, 6).toUpperCase()}</span>
                </div>
              </aside>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
