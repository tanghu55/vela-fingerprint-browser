import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AppWindow, Check, ChevronDown, Clock3, Copy, CopyPlus, Eraser, Globe2, Laptop, Layers, Columns2, LayoutGrid, List, ListChecks,
  Loader2, LockKeyhole, Minus, Monitor, MoreHorizontal, Network, Play, Plus, Power, RefreshCw, ScanLine, Search, ShieldCheck, Sparkles,
  SquarePen, Terminal, Trash2, X
} from 'lucide-react';
import type { FingerprintProfile, OsPlatform } from '../../shared/types';
import {
  computeProfileHealth, GROUP_SUGGESTIONS, OS_LABELS, TIMEZONE_OPTIONS
} from '../../shared/presets';
import { useApp } from '../state/AppContext';
import { Button, EmptyState, Field, IconButton, Input, Modal, Segmented, Toggle, cx } from '../components/ui';
import { SpaceSigil } from '../components/SpaceSigil';
import { SignatureGraph } from '../components/SignatureGraph';
import { TiltCard } from '../components/TiltCard';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { EnvironmentDetail } from './EnvironmentDetail';
import './envs.css';

/* ---------------------------------- helpers --------------------------------- */

export function HealthRing({
  score, size = 44, stroke = 4, className
}: { score: number; size?: number; stroke?: number; className?: string }) {
  const normalized = Math.max(0, Math.min(100, Math.round(score)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const level = normalized >= 90 ? 'excellent' : normalized >= 75 ? 'good' : 'risk';
  return (
    <span
      className={cx('env-ring', 'env-ring--' + level, className)}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.3)) }}
      role="img"
      aria-label={`健康度 ${normalized} 分`}
      title={`健康度 ${normalized} 分`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle className="env-ring__track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="env-ring__value"
          cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - normalized / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="env-ring__label">{normalized}</span>
    </span>
  );
}

function OsGlyph({ os, size = 13 }: { os: OsPlatform; size?: number }) {
  const Icon = os === 'macos' ? Laptop : os === 'windows' ? Monitor : Terminal;
  return <Icon size={size} aria-hidden="true" />;
}

function normalizedGroup(group: string | undefined): string {
  return group?.trim() || '未分组';
}

function timezoneLabel(timezone: string): string {
  const option = TIMEZONE_OPTIONS.find((item) => item.value === timezone);
  if (!option) return timezone;
  const city = option.label.split('·').pop()?.replace(/\(.*$/, '').trim() ?? timezone;
  const utc = option.label.match(/\(([^)]+)\)/)?.[1];
  return utc ? `${city} ${utc}` : city;
}

function healthSummary(score: number): string {
  if (score >= 95) return '状态极佳';
  if (score >= 85) return '配置健康';
  if (score >= 70) return '建议优化';
  return '存在风险';
}

function HealthDetails({ health }: { health: ReturnType<typeof computeProfileHealth> }) {
  const id = useId();
  const passed = health.checks.filter(item => item.ok).length;
  return (
    <>
      <button type="button" className={cx('env-score', passed < health.checks.length && 'has-warning')}
        popoverTarget={id} aria-label={`配置评分 ${health.score} 分，查看检查项`}>
        <ShieldCheck size={16} />{health.score} 分<ChevronDown size={12} />
      </button>
      <div id={id} popover="auto" className="env-details" role="group" aria-label="配置检查">
        <header><strong>{healthSummary(health.score)}</strong>{passed} / {health.checks.length} 项通过</header>
        {health.checks.map(item => (
          <div key={item.label} title={item.hint} className={cx('env-details__row', !item.ok && 'has-warning')}>
            {item.ok ? <Check size={14} /> : <X size={14} />}{item.label}
          </div>
        ))}
      </div>
    </>
  );
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/* ---------------------------------- types ---------------------------------- */

type ViewMode = 'split' | 'gallery' | 'list';
type OsFilter = 'all' | OsPlatform;
type BusyKind = 'launch' | 'diagnostic' | 'clone' | 'clear' | 'delete';
type MenuState = { id: string; top: number; left: number };
type BatchState = { active: boolean; done: number; total: number; current: string | null };

const OS_FILTER_OPTIONS: { value: OsFilter; label: string }[] = [
  { value: 'all', label: '全部系统' },
  { value: 'macos', label: 'macOS' },
  { value: 'windows', label: 'Windows' },
  { value: 'linux', label: 'Linux' }
];

/* ---------------------------------- page ----------------------------------- */

export function EnvironmentsPage() {
  const { data, openEnvEditor, toast, confirm, envGroupFilter, setEnvGroupFilter } = useApp();
  const profiles = data.profiles;
  const total = profiles.length;
  const activeGroup = envGroupFilter?.trim() ? envGroupFilter.trim() : null;

  const [query, setQuery] = useState('');
  const [osFilter, setOsFilter] = useState<OsFilter>('all');
  const [onlyRunning, setOnlyRunning] = useState(false);
  const [view, setView] = useState<ViewMode>('split');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [multi, setMulti] = useState(false);
  const directory = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [busy, setBusy] = useState<Partial<Record<string, BusyKind>>>({});
  const [batch, setBatch] = useState<BatchState>({ active: false, done: 0, total: 0, current: null });
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [closingAll, setClosingAll] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchCreating, setBatchCreating] = useState(false);
  const [batchCount, setBatchCount] = useState(5);
  const [batchPrefix, setBatchPrefix] = useState('新空间');
  const [batchGroup, setBatchGroup] = useState('未分组');
  const [batchOs, setBatchOs] = useState<OsPlatform>('macos');
  const [batchProxyMode, setBatchProxyMode] = useState<'none' | 'rotate'>('none');
  const [batchRandomize, setBatchRandomize] = useState(true);
  const [batchSyncRegion, setBatchSyncRegion] = useState(true);
  const [flight, setFlight] = useState<{ id: string; name: string; colorTheme: string; seed: string; left: number; top: number; dx: number; dy: number; size: number } | null>(null);
  const flightTimer = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const runningSet = useMemo(() => new Set(data.runningIds), [data.runningIds]);
  const proxyById = useMemo(() => new Map(data.proxies.map((proxy) => [proxy.id, proxy])), [data.proxies]);
  const testedProxies = useMemo(() => data.proxies.filter((proxy) => proxy.lastCheck?.ok), [data.proxies]);
  const isRunning = (profile: FingerprintProfile) => runningSet.has(profile.id) || profile.status === 'running';

  const groups = useMemo(() => profiles.map(profile => normalizedGroup(profile.group)), [profiles]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return profiles.filter((profile) => {
      const group = normalizedGroup(profile.group);
      if (activeGroup && group !== activeGroup) return false;
      if (osFilter !== 'all' && profile.fingerprint.os !== osFilter) return false;
      if (!needle) return true;
      const tzLabel = TIMEZONE_OPTIONS.find((item) => item.value === profile.fingerprint.timezone)?.label ?? '';
      return [profile.name, profile.note, group, profile.fingerprint.timezone, tzLabel]
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [profiles, query, osFilter, activeGroup]);

  const hasRunning = profiles.some(isRunning);
  const runningMatches = matches.filter(isRunning);
  const filtered = onlyRunning ? runningMatches : matches;
  const current = filtered.find(profile => profile.id === focusId) ?? filtered[0];
  const selecting = multi || selectedIds.size > 0;
  const filteredIds = useMemo(() => filtered.map((profile) => profile.id), [filtered]);
  const allVisibleSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = filteredIds.some((id) => selectedIds.has(id));

  useEffect(() => {
    directory.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.id, view, query, osFilter, onlyRunning, activeGroup]);

  /* Keep local selections/menu honest when the main process pushes new data. */
  useEffect(() => {
    const ids = new Set(profiles.map((profile) => profile.id));
    setSelectedIds((previous) => {
      let changed = false;
      const next = new Set<string>();
      previous.forEach((id) => {
        if (ids.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : previous;
    });
    setMenu((previous) => (previous && !ids.has(previous.id) ? null : previous));
  }, [profiles]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-env-more]')) return;
      setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  /* ------------------------------- selection ------------------------------- */

  const toggleSelect = (id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allVisibleSelected) filteredIds.forEach((id) => next.delete(id));
      else filteredIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const clearSelection = () => {
    setMulti(false);
    setSelectedIds(new Set());
  };

  /* -------------------------------- actions -------------------------------- */

  const setBusyFor = (id: string, kind: BusyKind | null) => {
    setBusy((previous) => {
      const next = { ...previous };
      if (kind) next[id] = kind;
      else delete next[id];
      return next;
    });
  };

  const openActionMenu = (event: ReactMouseEvent<HTMLButtonElement>, id: string) => {
    if (menu?.id === id) {
      setMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 218;
    const estimatedHeight = 286;
    const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
    let top = rect.bottom + 8;
    if (top + estimatedHeight > window.innerHeight - 12) {
      top = Math.max(12, rect.top - estimatedHeight - 8);
    }
    setMenu({ id, top, left });
  };

  const handleLaunch = async (profile: FingerprintProfile, diagnostic = false) => {
    setMenu(null);
    if (batch.active || batchDeleting || busy[profile.id]) return;
    const kind: BusyKind = diagnostic ? 'diagnostic' : 'launch';
    setBusyFor(profile.id, kind);
    try {
      const result = await window.vela.profiles.launch(profile.id, diagnostic ? { diagnostic: true } : undefined);
      if (!result.ok) {
        toast(result.error || (diagnostic ? '空间自检启动失败' : '空间启动失败，请稍后重试'), 'error');
      } else if (diagnostic) {
        toast(`已打开「${profile.name}」的空间自检`, 'success');
      }
    } catch (error) {
      toast(errorText(error, diagnostic ? '空间自检启动失败' : '空间启动失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleCloseAll = async () => {
    if (closingAll || !hasRunning) return;
    const runningCount = profiles.filter(isRunning).length;
    const confirmed = await confirm({
      title: '关闭全部运行空间',
      message: `将同时关闭当前 ${runningCount} 个正在运行的浏览窗口，网页中未保存的内容可能丢失。各空间的 Cookie 与登录状态会继续保留。`,
      confirmLabel: '全部关闭',
      tone: 'danger'
    });
    if (!confirmed) return;
    setClosingAll(true);
    try {
      const result = await window.vela.profiles.closeAll();
      toast(result.closed > 0 ? `已关闭 ${result.closed} 个运行空间` : '没有需要关闭的空间', 'success');
    } catch (error) {
      toast(errorText(error, '关闭全部空间失败，请稍后重试'), 'error');
    } finally {
      setClosingAll(false);
    }
  };

  const openBatchCreate = () => {
    if (batchCreating || batchDeleting) return;
    setBatchCount(5);
    setBatchPrefix('新空间');
    setBatchGroup(activeGroup || '未分组');
    setBatchOs('macos');
    setBatchProxyMode(testedProxies.length > 0 ? 'rotate' : 'none');
    setBatchRandomize(true);
    setBatchSyncRegion(true);
    setBatchOpen(true);
  };

  const handleCreateBatch = async () => {
    if (batchCreating) return;
    setBatchCreating(true);
    try {
      const result = await window.vela.profiles.createBatch({
        count: batchCount,
        namePrefix: batchPrefix.trim() || '新空间',
        group: batchGroup.trim() || '未分组',
        os: batchOs,
        proxyMode: batchProxyMode,
        randomizeHardware: batchRandomize,
        syncRegion: batchSyncRegion
      });
      const proxyNote = result.proxiesAssigned > 0 ? `，已为 ${result.proxiesAssigned} 个空间绑定代理` : '';
      toast(`已批量创建 ${result.created.length} 个空间${proxyNote}`, 'success');
      setBatchOpen(false);
    } catch (error) {
      toast(errorText(error, '批量创建空间失败，请稍后重试'), 'error');
    } finally {
      setBatchCreating(false);
    }
  };

  const handleClone = async (profile: FingerprintProfile) => {
    setMenu(null);
    if (busy[profile.id] || batch.active) return;
    setBusyFor(profile.id, 'clone');
    try {
      const cloned = await window.vela.profiles.clone(profile.id);
      toast(`已克隆为「${cloned.name}」`, 'success');
    } catch (error) {
      toast(errorText(error, '克隆空间失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleClearData = async (profile: FingerprintProfile) => {
    setMenu(null);
    if (busy[profile.id] || batch.active) return;
    const accepted = await confirm({
      title: '清除浏览数据',
      message: `将清除「${profile.name}」的 Cookie、缓存与本地存储。空间配置、指纹与代理设置会保留，此操作无法撤销。`,
      confirmLabel: '清除数据',
      cancelLabel: '暂不清理',
      tone: 'danger'
    });
    if (!accepted) return;
    setBusyFor(profile.id, 'clear');
    try {
      await window.vela.profiles.clearData(profile.id);
      toast(`已清除「${profile.name}」的浏览数据`, 'success');
    } catch (error) {
      toast(errorText(error, '清除浏览数据失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleDelete = async (profile: FingerprintProfile) => {
    setMenu(null);
    if (busy[profile.id] || batch.active) return;
    const running = isRunning(profile);
    const accepted = await confirm({
      title: '删除浏览器空间',
      message: `${running ? '该空间正在运行，删除前会先关闭浏览器窗口。' : ''}删除后，空间配置、Cookie、缓存与本地存储都将被移除，且无法恢复。`,
      confirmLabel: '删除空间',
      cancelLabel: '保留空间',
      tone: 'danger'
    });
    if (!accepted) return;
    setBusyFor(profile.id, 'delete');
    try {
      await window.vela.profiles.remove(profile.id);
      setSelectedIds((previous) => {
        if (!previous.has(profile.id)) return previous;
        const next = new Set(previous);
        next.delete(profile.id);
        return next;
      });
      toast(`已删除空间「${profile.name}」`, 'success');
    } catch (error) {
      toast(errorText(error, '删除空间失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleBatchLaunch = async () => {
    if (batch.active || batchDeleting) return;
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setMenu(null);
    let succeeded = 0;
    let failed = 0;
    setBatch({ active: true, done: 0, total: ids.length, current: ids[0] });
    for (let index = 0; index < ids.length; index += 1) {
      const id = ids[index];
      const profile = profiles.find((item) => item.id === id);
      if (!profile) continue;
      setBatch({ active: true, done: index, total: ids.length, current: id });
      setBusyFor(id, 'launch');
      try {
        const result = await window.vela.profiles.launch(id);
        if (result.ok) succeeded += 1;
        else {
          failed += 1;
          toast(`「${profile.name}」启动失败：${result.error || '未知错误'}`, 'error');
        }
      } catch (error) {
        failed += 1;
        toast(`「${profile.name}」启动失败：${errorText(error, '请稍后重试')}`, 'error');
      } finally {
        setBusyFor(id, null);
      }
      if (index < ids.length - 1) await delay(300);
    }
    setBatch({ active: false, done: 0, total: 0, current: null });
    if (succeeded > 0) {
      toast(failed > 0 ? `已启动 ${succeeded} 个空间，${failed} 个未能启动` : `已依次启动 ${succeeded} 个空间`, failed > 0 ? 'info' : 'success');
    } else if (failed > 0) {
      toast('所选空间未能启动，请检查后重试', 'error');
    }
  };

  const handleBatchDelete = async () => {
    if (batch.active || batchDeleting) return;
    const targets = profiles.filter((profile) => selectedIds.has(profile.id));
    if (targets.length === 0) return;
    setMenu(null);
    const runningInside = targets.filter(isRunning).length;
    const accepted = await confirm({
      title: `批量删除 ${targets.length} 个空间`,
      message: `${runningInside > 0 ? `其中 ${runningInside} 个空间正在运行，会先关闭对应窗口。` : ''}这些空间的配置、Cookie、缓存与本地存储都将被永久移除，且无法恢复。`,
      confirmLabel: `删除 ${targets.length} 个空间`,
      cancelLabel: '暂不删除',
      tone: 'danger'
    });
    if (!accepted) return;
    setBatchDeleting(true);
    let removed = 0;
    let failed = 0;
    for (const profile of targets) {
      try {
        await window.vela.profiles.remove(profile.id);
        removed += 1;
        setSelectedIds((previous) => {
          if (!previous.has(profile.id)) return previous;
          const next = new Set(previous);
          next.delete(profile.id);
          return next;
        });
      } catch (error) {
        failed += 1;
        toast(`「${profile.name}」删除失败：${errorText(error, '请稍后重试')}`, 'error');
      }
    }
    setBatchDeleting(false);
    if (removed > 0) {
      toast(failed > 0 ? `已删除 ${removed} 个空间，${failed} 个失败` : `已删除 ${removed} 个空间`, failed > 0 ? 'info' : 'success');
    }
  };

  const resetFilters = () => {
    setQuery('');
    setOnlyRunning(false);
    setOsFilter('all');
    setEnvGroupFilter(null);
  };

  const menuProfile = menu ? profiles.find((profile) => profile.id === menu.id) ?? null : null;
  const menuBusy = !!menuProfile && (!!busy[menuProfile.id] || batch.active || batchDeleting);
  const menuRunning = !!menuProfile && isRunning(menuProfile);

  const flySigil = (profile: FingerprintProfile, event?: ReactMouseEvent<HTMLElement>) => {
    if (profile.id === current?.id && view === 'split') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sigil = event?.currentTarget.querySelector('.space-sigil');
    const target = document.querySelector('.passport-head__sigil .space-sigil');
    if (!sigil || !target) return;
    const from = sigil.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    if (flightTimer.current) window.clearTimeout(flightTimer.current);
    setFlight({ id: profile.id, name: profile.name, colorTheme: profile.colorTheme, seed: profile.seed, left: from.left, top: from.top, dx: to.left - from.left, dy: to.top - from.top, size: from.width });
    flightTimer.current = window.setTimeout(() => setFlight(null), 380);
  };

  useEffect(() => () => { if (flightTimer.current) window.clearTimeout(flightTimer.current); }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key.toLowerCase() === 'n' && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) { const tag = (event.target as HTMLElement | null)?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; event.preventDefault(); openEnvEditor(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openEnvEditor]);

  const batchToolbar = (
    <AnimatePresence>
      {selectedIds.size > 0 && (
        <div className="env-batch-wrap">
          <motion.div
            className="env-batch" role="toolbar" aria-label="批量操作"
            initial={{ opacity: 0, y: 26, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 22, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
          >
            <div className="env-batch__count">
              <span className="env-batch__badge">{selectedIds.size}</span>
              <span>已选 {selectedIds.size} 个空间</span>
            </div>
            <span className="env-batch__sep" aria-hidden="true" />
            <Button
              variant="primary" size="sm" icon={<Play size={14} />} loading={batch.active} disabled={batchDeleting}
              onClick={() => { void handleBatchLaunch(); }}
            >
              {batch.active ? `批量启动中 ${Math.min(batch.done + 1, batch.total)}/${batch.total}` : '批量启动'}
            </Button>
            <Button
              variant="danger" size="sm" icon={<Trash2 size={14} />} loading={batchDeleting} disabled={batch.active}
              onClick={() => { void handleBatchDelete(); }}
            >
              {batchDeleting ? '正在删除…' : '批量删除'}
            </Button>
            <button type="button" className="env-batch__cancel" onClick={clearSelection} disabled={batch.active || batchDeleting}>
              取消选择<X size={14} aria-hidden="true" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  const actions = (
    <div className="env-head__actions">
      {hasRunning && (
        <Button variant="ghost" aria-label="全部关闭" title="全部关闭" size="sm" icon={<Power size={15} />} loading={closingAll} onClick={() => { void handleCloseAll(); }} />
      )}
      <Button variant="secondary" size="sm" icon={<CopyPlus size={16} />} disabled={batchCreating || batchDeleting} onClick={openBatchCreate}>
        批量新建
      </Button>
      <Button variant="primary" size="sm" icon={<Plus />} aria-label="新建空间" onClick={() => openEnvEditor(null)}>新建空间</Button>
    </div>
  );

  return (
    <div className={cx('env-page', view === 'split' && 'is-split', selectedIds.size > 0 && 'has-selection')}>
      <div className="env-directory">
        <header className="env-head">
          <h1 className="env-head__title">空间<span className="env-head__count">{total}</span></h1>
          <div className="env-view-switch" role="group" aria-label="切换视图">
            <button type="button" aria-label="分栏视图" title="分栏视图" aria-pressed={view === 'split'} onClick={() => setView('split')}><Columns2 size={16} /></button>
            <button type="button" aria-label="画廊视图" title="画廊视图" aria-pressed={view === 'gallery'} onClick={() => setView('gallery')}><LayoutGrid size={16} /></button>
            <button type="button" aria-label="列表视图" title="列表视图" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={17} /></button>
          </div>
          {view !== 'split' && actions}
        </header>
        <section className="env-toolbar" aria-label="筛选空间">
          {activeGroup && (
            <button type="button" className="env-active-group" aria-label={`清除分组筛选 ${activeGroup}`} onClick={() => setEnvGroupFilter(null)}>
              <span>{activeGroup}</span><X size={13} />
            </button>
          )}
          <div className="env-toolbar__controls">
            <label className="env-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                className="env-search__input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索空间…"
                aria-label="搜索空间"
                spellCheck={false}
              />
              {query && (
                <button type="button" className="env-search__clear" aria-label="清除搜索" onClick={() => setQuery('')}>
                  <X size={14} />
                </button>
              )}
            </label>
            <label className="env-system">
              <select aria-label="按操作系统筛选" value={osFilter} onChange={e => setOsFilter(e.target.value as OsFilter)}>
                {OS_FILTER_OPTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
          <div className="env-status" role="group" aria-label="运行状态">
            <button type="button" aria-pressed={!onlyRunning} onClick={() => setOnlyRunning(false)}>
              全部空间<span>{matches.length}</span>
            </button>
            <button type="button" aria-pressed={onlyRunning} onClick={() => setOnlyRunning(true)}>
              运行中<span>{runningMatches.length}</span>
            </button>
          </div>
          {view === 'split' && (
            <button className="env-select-mode" type="button" aria-pressed={selecting}
              onClick={() => selecting ? clearSelection() : setMulti(true)} disabled={batch.active || batchDeleting}>
              <ListChecks size={15} />{selecting ? '完成' : '多选'}
            </button>
          )}
        </section>
        {view === 'split' && (
          <>
            {selecting && filtered.length > 0 && (
              <button type="button" className="env-select-all" onClick={toggleSelectAllVisible}>
                {allVisibleSelected ? '取消全选' : '全选当前结果'} · {filtered.length}
              </button>
            )}
            <div className="env-entries" ref={directory} role="group" aria-label="空间目录">
              {filtered.map((profile, index) => {
                const running = isRunning(profile);
                const selected = selectedIds.has(profile.id);
                const fp = profile.fingerprint;
                const city = timezoneLabel(fp.timezone).split(' UTC')[0];
                const rowProxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
                return (
                  <div key={profile.id} className={cx('env-entry', current?.id === profile.id && 'is-current')}>
                    {selecting && (
                      <button type="button" role="checkbox" aria-checked={selected}
                        aria-label={selected ? `取消选择 ${profile.name}` : `选择 ${profile.name}`}
                        className={cx('env-check', selected && 'is-checked')} onClick={() => toggleSelect(profile.id)}>
                        <Check size={13} strokeWidth={3} />
                      </button>
                    )}
                    <button type="button" className="env-entry__main" aria-label={profile.name}
                      aria-current={current?.id === profile.id} onClick={(event) => { flySigil(profile, event); setFocusId(profile.id); }}
                      onKeyDown={event => {
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                        event.preventDefault();
                        const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                        if (!filtered[next]) return;
                        setFocusId(filtered[next].id);
                        directory.current?.querySelectorAll<HTMLButtonElement>('.env-entry__main')[next]?.focus({ preventScroll: true });
                      }}>
                      <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={36} radius={11} running={running} />
                      <span className="env-entry__text">
                        <strong title={profile.name}>{profile.name || '未命名空间'}</strong>
                        <small>{OS_LABELS[fp.os]} · {city} · {rowProxy ? '代理' : '直连'}</small>
                      </span>
                      {!selecting && <span className={cx('env-entry__time', running && 'is-running')}>
                        {running ? '运行中' : profile.lastOpenedAt ? formatRelativeTime(profile.lastOpenedAt) : '未启动'}
                      </span>}
                    </button>
                    {!selecting && (
                      <IconButton size="sm" className="env-entry__launch" label={`${running ? '切换到' : '启动'} ${profile.name}`}
                        disabled={!!busy[profile.id] || batch.active || batchDeleting}
                        onClick={() => { setFocusId(profile.id); void handleLaunch(profile); }}>
                        {busy[profile.id] === 'launch' ? <Loader2 className="ui-spin" /> : running ? <AppWindow /> : <Play />}
                      </IconButton>
                    )}
                  </div>
                );
              })}
              {filtered.length === 0 && <p>{total ? '没有匹配的空间' : '暂无空间'}</p>}
            </div>
            {actions}
          </>
        )}
      </div>
      {total === 0 ? (
        <div className="env-empty env-empty--first">
          <EmptyState
            icon={<Layers size={28} />}
            title="还没有浏览器空间"
            description="创建一个独立空间，为它配置设备指纹、代理出口与隐私策略，然后一键启动干净的隔离浏览器。"
            action={<Button variant="primary" size="lg" icon={<Plus />} onClick={() => openEnvEditor(null)}>新建第一个空间</Button>}
          />
          <div className="env-empty__hints" aria-hidden="true">
            <span><ShieldCheck size={14} />独立 Cookie 与本地存储</span>
            <span><Network size={14} />专属代理网络出口</span>
            <span><RefreshCw size={14} />可复用的设备指纹</span>
          </div>
        </div>
      ) : !current ? (
        <div className="env-empty">
          <EmptyState
            icon={<Search size={27} />}
            title={onlyRunning ? '当前范围内没有运行中的空间' : '没有找到匹配的空间'}
            description={onlyRunning ? '切换到全部空间，或清除筛选条件查看其他空间。' : activeGroup ? `当前筛选条件下没有空间。可以更换关键词、系统类型，或查看「${activeGroup}」之外的分组。` : '没有符合当前筛选条件的空间。试试更换关键词，或清除系统与分组筛选。'}
            action={<Button variant="secondary" icon={<RefreshCw />} onClick={resetFilters}>清除筛选条件</Button>}
          />
        </div>
      ) : view === 'split' ? (
        <EnvironmentDetail profile={current} proxy={current.proxyId ? proxyById.get(current.proxyId) : undefined}
          running={isRunning(current)} locked={!!busy[current.id] || batch.active || batchDeleting}
          launching={busy[current.id] === 'launch'} diagnosing={busy[current.id] === 'diagnostic'}
          menuOpen={menu?.id === current.id} onLaunch={diagnostic => { void handleLaunch(current, diagnostic); }}
          onMore={event => openActionMenu(event, current.id)} />
      ) : view === 'gallery' ? (
        <div className="env-gallery" role="group" aria-label="空间画廊">
          {filtered.map((profile) => {
            const fp = profile.fingerprint;
            const running = isRunning(profile);
            const proxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
            const health = computeProfileHealth(profile, proxy);
            const city = timezoneLabel(fp.timezone).split(' UTC')[0];
            const group = normalizedGroup(profile.group);
            const launching = busy[profile.id] === 'launch';
            const locked = !!busy[profile.id] || batch.active || batchDeleting;
            return (
              <TiltCard key={profile.id} className={cx('env-gallery-card', running && 'is-running')}>
                <div className="env-gallery-card__head">
                  <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={46} radius={14} running={running} />
                  <div className="env-gallery-card__title">
                    <h3 title={profile.name}>{profile.name || '未命名空间'}</h3>
                    <span>{group}</span>
                  </div>
                  <span className={cx('env-gallery-card__state', running && 'is-running')}><i />{running ? '运行中' : '未运行'}</span>
                </div>
                <div className="env-gallery-card__visual" aria-hidden="true"><SignatureGraph seed={profile.seed} /></div>
                <div className="env-gallery-card__meta">
                  <span>{OS_LABELS[fp.os]}</span><i /><span>{city}</span><i /><span className={proxy ? 'is-proxy' : ''}>{proxy ? proxy.name : '直连'}</span><i /><span>健康 {health.score}</span>
                </div>
                <div className="env-gallery-card__foot">
                  <button type="button" className="env-gallery-card__view" onClick={() => { setView('split'); setFocusId(profile.id); }}>查看 Passport</button>
                  <div className="env-gallery-card__actions">
                    <IconButton size="sm" label={'编辑空间：' + profile.name} disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen size={15} /></IconButton>
                    <Button size="sm" variant={running ? 'soft' : 'primary'} icon={running ? <AppWindow size={13} /> : <Play size={13} />} loading={launching} disabled={locked} onClick={() => { setFocusId(profile.id); void handleLaunch(profile); }} aria-label={(running ? '切换窗口：' : '启动空间：') + profile.name}>
                      {running ? '切换' : '启动'}
                    </Button>
                  </div>
                </div>
              </TiltCard>
            );
          })}
        </div>
      ) : (
        <div className="env-table-wrap">
          <table className="env-table">
            <colgroup>
              <col className="env-col-check" /><col /><col className="env-col-os" /><col className="env-col-proxy" /><col className="env-col-health" /><col className="env-col-recent" /><col className="env-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th className="env-th env-th--check" scope="col">
                  <button
                    type="button" role="checkbox"
                    aria-checked={allVisibleSelected ? true : someVisibleSelected ? 'mixed' : false}
                    aria-label={allVisibleSelected ? '取消选择当前列表中的全部空间' : '选择当前列表中的全部空间'}
                    className={cx('env-check', 'env-check--head', allVisibleSelected && 'is-checked', someVisibleSelected && !allVisibleSelected && 'is-mixed')}
                    onClick={toggleSelectAllVisible}
                  >
                    {allVisibleSelected ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : someVisibleSelected ? <Minus size={13} strokeWidth={3} aria-hidden="true" /> : null}
                  </button>
                </th>
                <th className="env-th" scope="col">空间</th>
                <th className="env-th" scope="col">系统 / 时区</th>
                <th className="env-th" scope="col">网络代理</th>
                <th className="env-th" scope="col">健康度</th>
                <th className="env-th" scope="col">最近使用</th>
                <th className="env-th env-th--right" scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((profile) => {
                const fp = profile.fingerprint;
                const running = isRunning(profile);
                const selected = selectedIds.has(profile.id);
                const proxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
                const health = computeProfileHealth(profile, proxy);
                const busyKind = busy[profile.id];
                const launching = busyKind === 'launch';
                const diagnosing = busyKind === 'diagnostic';
                const locked = !!busyKind || batch.active || batchDeleting;
                const group = normalizedGroup(profile.group);
                return (
                  <tr key={profile.id} className={cx('env-tr', selected && 'is-selected', running && 'is-running')}>
                    <td className="env-td env-td--check">
                      <button
                        type="button" role="checkbox" aria-checked={selected}
                        aria-label={selected ? `取消选择 ${profile.name}` : `选择 ${profile.name}`}
                        className={cx('env-check', selected && 'is-checked')} onClick={() => toggleSelect(profile.id)}
                      >
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="env-td env-td--env">
                      <div className="env-row-main">
                        <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={38} radius={12} running={running} />
                        <div className="env-row-text">
                          <div className="env-row-name-line">
                            <span className="env-row-name" title={profile.name}>{profile.name || '未命名空间'}</span>
                            {running && <span className="env-running"><i aria-hidden="true" />运行中</span>}
                          </div>
                          <div className="env-row-sub">
                            <span className="env-group-tag">{group}</span>
                            {profile.note && <span className="env-row-note" title={profile.note}>{profile.note}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="env-td">
                      <div className={cx('env-row-os', 'env-row-os--' + fp.os)}><OsGlyph os={fp.os} size={13} /><span>{OS_LABELS[fp.os]}</span></div>
                      <div className="env-row-tz" title={fp.timezone}><Clock3 size={11} aria-hidden="true" />{timezoneLabel(fp.timezone)}</div>
                    </td>
                    <td className="env-td">
                      {proxy ? (
                        <div className="env-row-proxy">
                          <span className="env-row-proxy__name" title={`${proxy.name} · ${proxy.host}:${proxy.port}`}><Network size={13} aria-hidden="true" /><span>{proxy.name}</span></span>
                          <span className="env-proto">{proxy.protocol.toUpperCase()}</span>
                        </div>
                      ) : <span className="env-row-direct"><Globe2 size={13} aria-hidden="true" />直连</span>}
                    </td>
                    <td className="env-td">
                      <HealthDetails health={health} />
                    </td>
                    <td className="env-td"><span className="env-row-recent" title={`最近使用：${formatDateTime(profile.lastOpenedAt)}`}>{formatRelativeTime(profile.lastOpenedAt)}</span></td>
                    <td className="env-td env-td--right">
                      <div className="env-row-actions">
                        <Button
                          variant={running ? 'soft' : 'primary'} size="sm" icon={running ? <AppWindow size={14} /> : <Play size={14} />}
                          loading={launching} disabled={locked} onClick={() => { void handleLaunch(profile); }}
                        >
                          {launching ? (running ? '切换中…' : '启动中…') : running ? '切换窗口' : '启动'}
                        </Button>
                        <IconButton size="sm" label="编辑空间" disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen /></IconButton>
                        <IconButton size="sm" label="空间自检" disabled={locked} onClick={() => { void handleLaunch(profile, true); }}>
                          {diagnosing ? <Loader2 className="ui-spin" /> : <ScanLine />}
                        </IconButton>
                        <IconButton
                          size="sm" label="更多操作" data-env-more={profile.id} aria-haspopup="menu" aria-expanded={menu?.id === profile.id}
                          disabled={locked} onClick={(event) => openActionMenu(event, profile.id)}
                        >
                          <MoreHorizontal />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {createPortal(
        <AnimatePresence>
          {menu && menuProfile && (
            <motion.div
              ref={menuRef} className="env-menu" role="menu" aria-label={`${menuProfile.name || '空间'} 的操作`}
              style={{ top: menu.top, left: menu.left }}
              initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
            >
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleLaunch(menuProfile); }}>
                {menuRunning ? <AppWindow size={15} /> : <Play size={15} />}<span>{menuRunning ? '切换窗口' : '启动'}</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleLaunch(menuProfile, true); }}>
                <ShieldCheck size={15} /><span>空间自检</span>
              </button>
              <div className="env-menu__sep" role="separator" />
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleClone(menuProfile); }}>
                <Copy size={15} /><span>克隆空间</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { setMenu(null); openEnvEditor(menuProfile); }}>
                <SquarePen size={15} /><span>编辑空间</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleClearData(menuProfile); }}>
                <Eraser size={15} /><span>清除浏览数据</span>
              </button>
              <div className="env-menu__sep" role="separator" />
              <button type="button" role="menuitem" className="env-menu__item env-menu__item--danger" disabled={menuBusy} onClick={() => { void handleDelete(menuProfile); }}>
                <Trash2 size={15} /><span>删除空间</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {view === 'split' ? batchToolbar : createPortal(batchToolbar, document.body)}

      {flight && createPortal(
        <div className="sigil-flight" style={{ left: flight.left, top: flight.top, width: flight.size, height: flight.size }} aria-hidden="true">
          <motion.div
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: flight.dx, y: flight.dy, scale: 54 / flight.size, opacity: [1, 1, 0.92] }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          >
            <SpaceSigil name={flight.name} colorTheme={flight.colorTheme} seed={flight.seed} size={flight.size} />
          </motion.div>
        </div>,
        document.body
      )}

      <AnimatePresence>
        {batchOpen && (
          <motion.div className="ed-backdrop studio-backdrop" role="dialog" aria-modal="true" aria-label="批量新建空间"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            onMouseDown={(event) => { if (event.target === event.currentTarget && !batchCreating) setBatchOpen(false); }}>
            <motion.div className="ed-shell studio-shell studio-batch" initial={{ opacity: 0, y: 26, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 18, scale: 0.988 }} transition={{ type: 'spring', stiffness: 400, damping: 36, mass: 0.85 }}>
              <header className="studio-topbar">
                <div className="studio-topbar__brand"><span className="studio-topbar__label"><i />SPACE STUDIO<span className="studio-batch__sub">· 批量创建</span></span></div>
                <div className="studio-topbar__actions">
                  <Button variant="ghost" disabled={batchCreating} onClick={() => setBatchOpen(false)}>取消</Button>
                  <Button variant="primary" icon={<Plus size={15} />} loading={batchCreating} onClick={() => { void handleCreateBatch(); }}>创建 {batchCount} 个空间</Button>
                </div>
              </header>
              <div className="studio-body studio-batch__body">
                <aside className="studio-rail">
                  <div className="studio-rail__label">BATCH / 批量创建</div>
                  <div className="studio-batch__steps">
                    <div className="studio-batch__step is-active"><b>01</b><div><strong>数量与命名</strong><small>前缀、分组与编号</small></div></div>
                    <div className="studio-batch__step"><b>02</b><div><strong>系统与硬件</strong><small>统一系统，错开硬件</small></div></div>
                    <div className="studio-batch__step"><b>03</b><div><strong>代理与地区</strong><small>轮换出口并自动对齐</small></div></div>
                  </div>
                  <div className="studio-rail__spacer" />
                  <div className="studio-seed"><div className="studio-seed__top"><span>MODE</span><span>BATCH</span></div><code>最多 30 个 / 次</code></div>
                </aside>
                <main className="studio-form">
                  <div className="studio-form__head">
                    <div className="kicker"><b>BATCH</b><span>/</span><span>批量创建</span></div>
                    <h2>一次创建一组独立空间</h2>
                    <p>自动编号、错开硬件参数，并可按已检测代理轮流分配出口。</p>
                  </div>
                  <div className="studio-scroll">
                    <div className="studio-panel">
                      <div className="env-bc">
<div className="env-bc-row">
            <Field label="创建数量" htmlFor="bc-count" hint="一次最多创建 30 个空间。">
              <Input
                id="bc-count" type="number" min={1} max={30} value={batchCount}
                onChange={(event) => setBatchCount(Math.max(1, Math.min(30, Math.floor(Number(event.target.value) || 1))))}
              />
            </Field>
            <Field label="名称前缀" htmlFor="bc-prefix" hint="自动编号为「前缀 01」「前缀 02」…">
              <Input id="bc-prefix" value={batchPrefix} maxLength={40} placeholder="新空间" onChange={(event) => setBatchPrefix(event.target.value)} />
            </Field>
          </div>
          <Field label="分组" htmlFor="bc-group" hint="可输入已有分组或新的分组名称。">
            <Input id="bc-group" list="bc-group-options" value={batchGroup} maxLength={40} placeholder="未分组" onChange={(event) => setBatchGroup(event.target.value)} />
            <datalist id="bc-group-options">
              {Array.from(new Set([...GROUP_SUGGESTIONS, ...groups, batchGroup])).filter(Boolean).map((group) => <option key={group} value={group} />)}
            </datalist>
          </Field>
          <Field label="操作系统预设" hint="决定各空间的 UA、平台标识、显卡池与分辨率池。">
            <Segmented<OsPlatform>
              full
              value={batchOs}
              onChange={setBatchOs}
              options={[
                { value: 'macos', label: 'macOS', icon: <Laptop size={14} /> },
                { value: 'windows', label: 'Windows 11', icon: <Monitor size={14} /> },
                { value: 'linux', label: 'Ubuntu Linux', icon: <Terminal size={14} /> }
              ]}
            />
          </Field>
          <Field
            label="代理分配"
            hint={testedProxies.length > 0 ? `将轮流绑定 ${testedProxies.length} 个已检测成功的代理节点。` : '暂无已检测成功的代理；请先在代理池测试节点，或选择不绑定。'}
          >
            <Segmented<'none' | 'rotate'>
              full
              value={batchProxyMode}
              onChange={setBatchProxyMode}
              options={[
                { value: 'none', label: '不绑定代理' },
                ...(testedProxies.length > 0 ? [{ value: 'rotate' as const, label: `轮换 ${testedProxies.length} 个代理` }] : [])
              ]}
            />
          </Field>
          {batchProxyMode === 'rotate' && testedProxies.length > 0 && (
            <div className="env-bc-toggle">
              <div>
                <strong>按代理出口自动匹配地区</strong>
                <span>按每个代理的国家/州省自动配置语言、时区与地理位置坐标，并启用坐标模拟。</span>
              </div>
              <Toggle checked={batchSyncRegion} onChange={setBatchSyncRegion} label="按代理出口自动匹配地区" />
            </div>
          )}
          <div className="env-bc-toggle">
            <div>
              <strong>自动错开硬件参数</strong>
              <span>错开显卡、分辨率、CPU、内存与 DPR；关闭后全部使用所选系统的默认硬件。</span>
            </div>
            <Toggle checked={batchRandomize} onChange={setBatchRandomize} label="自动错开硬件参数" />
          </div>
          <div className="env-bc-summary">
            <Sparkles size={15} aria-hidden="true" />
            <span>
              将创建 {batchCount} 个 {OS_LABELS[batchOs]} 空间
              {batchProxyMode === 'rotate' && testedProxies.length > 0
                ? `，轮流绑定 ${Math.min(batchCount, testedProxies.length)} 个已检测代理${batchSyncRegion ? '并自动匹配出口地区' : ''}`
                : '，不绑定代理'}
              {batchRandomize ? '，硬件参数自动错开' : ''}。
            </span>
          </div>
                      </div>
                    </div>
                  </div>
                  <div className="studio-footnote"><LockKeyhole size={13} aria-hidden="true" /><span>仅保存在本机，创建后不会自动启动任何窗口。</span></div>
                </main>
                <aside className="studio-preview">
                  <div className="studio-preview__head"><span className="eyebrow">BATCH PREVIEW / 批量预览</span><span className="studio-sync"><i />{batchCount} 个空间</span></div>
                  <div className="studio-batch__stack">
                    {Array.from({ length: Math.min(batchCount, 5) }).map((_, index) => (
                      <div key={index} className="studio-batch__mini" style={{ ['--i' as string]: index }}>
                        <span className="studio-batch__mini-no">{String(index + 1).padStart(2, '0')}</span>
                        <div><strong>{batchPrefix.trim() || '新空间'} {String(index + 1).padStart(2, '0')}</strong><small>{OS_LABELS[batchOs]} · {batchProxyMode === 'rotate' && testedProxies.length > 0 ? (testedProxies[index % testedProxies.length]?.name || '代理') : '直连'}</small></div>
                      </div>
                    ))}
                    {batchCount > 5 && <div className="studio-batch__more">+{batchCount - 5} 个空间</div>}
                  </div>
                  <div className="studio-preview__note"><b>批量创建不会复制登录状态。</b>每个空间拥有独立分区、独立指纹种子；代理按已检测成功的节点轮换。若暂无检测成功的代理，将保持直连。</div>
                </aside>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
