import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AppWindow, Check, Clock3, Copy, CopyPlus, Eraser, Globe2, Laptop, Layers, LayoutGrid, List,
  Loader2, Minus, Monitor, MoreHorizontal, Network, Play, Plus, Power, RefreshCw, Search, ShieldCheck, Sparkles,
  SquarePen, Terminal, Trash2, X
} from 'lucide-react';
import type { FingerprintProfile, OsPlatform } from '../../shared/types';
import {
  computeProfileHealth, GROUP_SUGGESTIONS, OS_LABELS, TIMEZONE_OPTIONS, themeColors
} from '../../shared/presets';
import { useApp } from '../state/AppContext';
import { Button, EmptyState, Field, IconButton, Input, Modal, Segmented, Toggle, cx } from '../components/ui';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { formatDateTime, formatRelativeTime } from '../lib/format';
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

type ViewMode = 'grid' | 'list';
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
  const [view, setView] = useState<ViewMode>('grid');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [busy, setBusy] = useState<Partial<Record<string, BusyKind>>>({});
  const [batch, setBatch] = useState<BatchState>({ active: false, done: 0, total: 0, current: null });
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [closingAll, setClosingAll] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchCreating, setBatchCreating] = useState(false);
  const [batchCount, setBatchCount] = useState(5);
  const [batchPrefix, setBatchPrefix] = useState('新环境');
  const [batchGroup, setBatchGroup] = useState('未分组');
  const [batchOs, setBatchOs] = useState<OsPlatform>('macos');
  const [batchProxyMode, setBatchProxyMode] = useState<'none' | 'rotate'>('none');
  const [batchRandomize, setBatchRandomize] = useState(true);
  const [batchSyncRegion, setBatchSyncRegion] = useState(true);
  const menuRef = useRef<HTMLDivElement>(null);

  const runningSet = useMemo(() => new Set(data.runningIds), [data.runningIds]);
  const proxyById = useMemo(() => new Map(data.proxies.map((proxy) => [proxy.id, proxy])), [data.proxies]);
  const testedProxies = useMemo(() => data.proxies.filter((proxy) => proxy.lastCheck?.ok), [data.proxies]);
  const isRunning = (profile: FingerprintProfile) => runningSet.has(profile.id) || profile.status === 'running';

  const { groups, groupCounts } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const profile of profiles) {
      const group = normalizedGroup(profile.group);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    const order: string[] = [];
    for (const profile of profiles) {
      const group = normalizedGroup(profile.group);
      if (!order.includes(group)) order.push(group);
    }
    return { groups: order, groupCounts: counts };
  }, [profiles]);

  const chipGroups = activeGroup && !groups.includes(activeGroup) ? [...groups, activeGroup] : groups;

  const filtered = useMemo(() => {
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

  const runningCount = profiles.filter(isRunning).length;
  const filteredIds = useMemo(() => filtered.map((profile) => profile.id), [filtered]);
  const allVisibleSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = filteredIds.some((id) => selectedIds.has(id));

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

  const clearSelection = () => setSelectedIds(new Set());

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
        toast(result.error || (diagnostic ? '环境自检启动失败' : '环境启动失败，请稍后重试'), 'error');
      } else if (diagnostic) {
        toast(`已打开「${profile.name}」的环境自检`, 'success');
      }
    } catch (error) {
      toast(errorText(error, diagnostic ? '环境自检启动失败' : '环境启动失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleCloseAll = async () => {
    if (closingAll || runningCount === 0) return;
    const confirmed = await confirm({
      title: '关闭全部运行环境',
      message: `将同时关闭当前 ${runningCount} 个正在运行的浏览窗口，网页中未保存的内容可能丢失。各环境的 Cookie 与登录状态会继续保留。`,
      confirmLabel: '全部关闭',
      tone: 'danger'
    });
    if (!confirmed) return;
    setClosingAll(true);
    try {
      const result = await window.vela.profiles.closeAll();
      toast(result.closed > 0 ? `已关闭 ${result.closed} 个运行环境` : '没有需要关闭的环境', 'success');
    } catch (error) {
      toast(errorText(error, '关闭全部环境失败，请稍后重试'), 'error');
    } finally {
      setClosingAll(false);
    }
  };

  const openBatchCreate = () => {
    if (batchCreating || batchDeleting) return;
    setBatchCount(5);
    setBatchPrefix('新环境');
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
        namePrefix: batchPrefix.trim() || '新环境',
        group: batchGroup.trim() || '未分组',
        os: batchOs,
        proxyMode: batchProxyMode,
        randomizeHardware: batchRandomize,
        syncRegion: batchSyncRegion
      });
      const proxyNote = result.proxiesAssigned > 0 ? `，已为 ${result.proxiesAssigned} 个环境绑定代理` : '';
      toast(`已批量创建 ${result.created.length} 个环境${proxyNote}`, 'success');
      setBatchOpen(false);
    } catch (error) {
      toast(errorText(error, '批量创建环境失败，请稍后重试'), 'error');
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
      toast(errorText(error, '克隆环境失败，请稍后重试'), 'error');
    } finally {
      setBusyFor(profile.id, null);
    }
  };

  const handleClearData = async (profile: FingerprintProfile) => {
    setMenu(null);
    if (busy[profile.id] || batch.active) return;
    const accepted = await confirm({
      title: '清除浏览数据',
      message: `将清除「${profile.name}」的 Cookie、缓存与本地存储。环境配置、指纹与代理设置会保留，此操作无法撤销。`,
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
      title: '删除浏览器环境',
      message: `${running ? '该环境正在运行，删除前会先关闭浏览器窗口。' : ''}删除后，环境配置、Cookie、缓存与本地存储都将被移除，且无法恢复。`,
      confirmLabel: '删除环境',
      cancelLabel: '保留环境',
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
      toast(`已删除环境「${profile.name}」`, 'success');
    } catch (error) {
      toast(errorText(error, '删除环境失败，请稍后重试'), 'error');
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
      toast(failed > 0 ? `已启动 ${succeeded} 个环境，${failed} 个未能启动` : `已依次启动 ${succeeded} 个环境`, failed > 0 ? 'info' : 'success');
    } else if (failed > 0) {
      toast('所选环境未能启动，请检查后重试', 'error');
    }
  };

  const handleBatchDelete = async () => {
    if (batch.active || batchDeleting) return;
    const targets = profiles.filter((profile) => selectedIds.has(profile.id));
    if (targets.length === 0) return;
    setMenu(null);
    const runningInside = targets.filter(isRunning).length;
    const accepted = await confirm({
      title: `批量删除 ${targets.length} 个环境`,
      message: `${runningInside > 0 ? `其中 ${runningInside} 个环境正在运行，会先关闭对应窗口。` : ''}这些环境的配置、Cookie、缓存与本地存储都将被永久移除，且无法恢复。`,
      confirmLabel: `删除 ${targets.length} 个环境`,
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
      toast(failed > 0 ? `已删除 ${removed} 个环境，${failed} 个失败` : `已删除 ${removed} 个环境`, failed > 0 ? 'info' : 'success');
    }
  };

  const resetFilters = () => {
    setQuery('');
    setOsFilter('all');
    setEnvGroupFilter(null);
  };

  const menuProfile = menu ? profiles.find((profile) => profile.id === menu.id) ?? null : null;
  const menuBusy = !!menuProfile && (!!busy[menuProfile.id] || batch.active || batchDeleting);
  const menuRunning = !!menuProfile && isRunning(menuProfile);

  return (
    <div className="env-page">
      <div className="env-inner">
        <header className="env-head">
          <div className="env-head__copy">
            <div className="env-head__kicker"><span className="env-head__kicker-icon"><Layers size={13} /></span>环境工作台</div>
            <h1 className="env-head__title">环境管理</h1>
            <p className="env-head__subtitle">为每个账号配置独立的设备指纹、网络出口与本地数据，让多重身份彼此隔离、井然有序。</p>
          </div>
          <div className="env-head__actions">
            {runningCount > 0 && <span className="env-head__runtime"><i aria-hidden="true" />{runningCount} 个运行中</span>}
            {runningCount > 0 && (
              <Button variant="secondary" size="lg" icon={<Power size={15} />} loading={closingAll} onClick={() => { void handleCloseAll(); }}>
                全部关闭
              </Button>
            )}
            <Button variant="secondary" size="lg" icon={<CopyPlus size={16} />} disabled={batchCreating || batchDeleting} onClick={openBatchCreate}>
              批量新建
            </Button>
            <Button variant="primary" size="lg" icon={<Plus />} onClick={() => openEnvEditor(null)}>导入/新建环境</Button>
          </div>
        </header>

        {total === 0 ? (
          <div className="env-empty env-empty--first">
            <EmptyState
              icon={<Layers size={28} />}
              title="还没有浏览器环境"
              description="创建一个独立环境，为它配置设备指纹、代理出口与隐私策略，然后一键启动干净的隔离浏览器。"
              action={<Button variant="primary" size="lg" icon={<Plus />} onClick={() => openEnvEditor(null)}>新建第一个环境</Button>}
            />
            <div className="env-empty__hints" aria-hidden="true">
              <span><ShieldCheck size={14} />独立 Cookie 与本地存储</span>
              <span><Network size={14} />专属代理网络出口</span>
              <span><RefreshCw size={14} />可复用的设备指纹</span>
            </div>
          </div>
        ) : (
          <>
            <section className="env-toolbar" aria-label="筛选与视图">
              <div className="env-toolbar__top">
                <label className="env-search">
                  <Search size={17} aria-hidden="true" />
                  <input
                    type="search"
                    className="env-search__input"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索名称、备注、分组或时区…"
                    aria-label="搜索环境"
                    spellCheck={false}
                  />
                  {query && (
                    <button type="button" className="env-search__clear" aria-label="清除搜索" onClick={() => setQuery('')}>
                      <X size={14} />
                    </button>
                  )}
                </label>
                <div className="env-toolbar__controls">
                  <div className="env-os-segment">
                    <Segmented options={OS_FILTER_OPTIONS} value={osFilter} onChange={setOsFilter} size="sm" />
                  </div>
                  <div className="env-view-switch" role="group" aria-label="切换视图">
                    <button type="button" aria-label="网格视图" title="网格视图" aria-pressed={view === 'grid'} className={cx('env-view-btn', view === 'grid' && 'is-active')} onClick={() => setView('grid')}><LayoutGrid size={16} /></button>
                    <button type="button" aria-label="列表视图" title="列表视图" aria-pressed={view === 'list'} className={cx('env-view-btn', view === 'list' && 'is-active')} onClick={() => setView('list')}><List size={17} /></button>
                  </div>
                </div>
              </div>
              <div className="env-groups">
                <div className="env-chips" role="group" aria-label="按分组筛选">
                  <button type="button" className={cx('env-chip', activeGroup === null && 'is-active')} aria-pressed={activeGroup === null} onClick={() => setEnvGroupFilter(null)}>
                    全部<span className="env-chip__count">{total}</span>
                  </button>
                  {chipGroups.map((group) => (
                    <button
                      key={group}
                      type="button"
                      className={cx('env-chip', activeGroup === group && 'is-active')}
                      aria-pressed={activeGroup === group}
                      onClick={() => setEnvGroupFilter(group)}
                    >
                      {group}<span className="env-chip__count">{groupCounts.get(group) ?? 0}</span>
                    </button>
                  ))}
                </div>
                <span className="env-groups__summary">显示 {filtered.length} / {total} 个环境</span>
              </div>
            </section>

            {filtered.length === 0 ? (
              <div className="env-empty">
                <EmptyState
                  icon={<Search size={27} />}
                  title="没有找到匹配的环境"
                  description={activeGroup ? `当前筛选条件下没有环境。可以更换关键词、系统类型，或查看「${activeGroup}」之外的分组。` : '没有符合当前筛选条件的环境。试试更换关键词，或清除系统与分组筛选。'}
                  action={<Button variant="secondary" icon={<RefreshCw />} onClick={resetFilters}>清除筛选条件</Button>}
                />
              </div>
            ) : view === 'grid' ? (
              <div className="env-grid">
                {filtered.map((profile, index) => {
                  const fp = profile.fingerprint;
                  const running = isRunning(profile);
                  const selected = selectedIds.has(profile.id);
                  const proxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
                  const health = computeProfileHealth(profile, proxy);
                  const passedCount = health.checks.filter((check) => check.ok).length;
                  const busyKind = busy[profile.id];
                  const launching = busyKind === 'launch';
                  const diagnosing = busyKind === 'diagnostic';
                  const locked = !!busyKind || batch.active || batchDeleting;
                  const group = normalizedGroup(profile.group);
                  const colors = themeColors(profile.colorTheme);
                  const features = [
                    { key: 'Canvas', on: fp.canvasNoise, note: fp.canvasNoise ? '已开启像素噪声' : '未开启' },
                    { key: 'WebGL', on: fp.webglNoise, note: fp.webglNoise ? '已开启显卡伪装' : '未开启' },
                    { key: 'WebRTC', on: fp.webrtcMode !== 'disabled', note: fp.webrtcMode === 'proxy' ? '仅代理模式' : fp.webrtcMode === 'disabled' ? '已禁用' : '真实模式' },
                    { key: 'Audio', on: fp.audioNoise, note: fp.audioNoise ? '已开启音频扰动' : '未开启' }
                  ];
                  return (
                    <motion.article
                      key={profile.id}
                      className={cx('env-card', selected && 'is-selected', running && 'is-running')}
                      style={{ ['--env-via' as string]: colors.via, ['--env-from' as string]: colors.from } as CSSProperties}
                      initial={{ opacity: 0, y: 7 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, delay: Math.min(index * 0.016, 0.064), ease: [0.22, 1, 0.36, 1] }}
                      aria-label={`${profile.name || '未命名环境'} 环境卡片`}
                    >
                      <div className="env-card__top">
                        <div className="env-card__identity">
                          <ProfileAvatar name={profile.name} colorTheme={profile.colorTheme} size={52} radius={17} running={running} />
                          <div className="env-card__title">
                            <h3 className="env-card__name" title={profile.name}>{profile.name || '未命名环境'}</h3>
                            <div className="env-card__sub">
                              <span className="env-group-tag">{group}</span>
                              {running && <span className="env-running"><i aria-hidden="true" />运行中</span>}
                            </div>
                          </div>
                        </div>
                        <div className="env-card__top-actions">
                          <button
                            type="button" role="checkbox" aria-checked={selected}
                            aria-label={selected ? `取消选择 ${profile.name}` : `选择 ${profile.name}`}
                            className={cx('env-check', selected && 'is-checked')}
                            onClick={() => toggleSelect(profile.id)}
                          >
                            <Check size={13} strokeWidth={3} aria-hidden="true" />
                          </button>
                          <IconButton
                            className="env-card__more" data-env-more={profile.id} label="更多操作"
                            aria-haspopup="menu" aria-expanded={menu?.id === profile.id}
                            disabled={locked} onClick={(event) => openActionMenu(event, profile.id)}
                          >
                            <MoreHorizontal />
                          </IconButton>
                        </div>
                      </div>

                      <div className="env-card__meta">
                        <span className={cx('env-os', 'env-os--' + fp.os)}><OsGlyph os={fp.os} />{OS_LABELS[fp.os]}</span>
                        <span className="env-meta-pill" title={`时区：${fp.timezone}`}><Clock3 size={12} aria-hidden="true" />{timezoneLabel(fp.timezone)}</span>
                        {proxy ? (
                          <span className="env-meta-pill env-meta-pill--proxy" title={`代理：${proxy.name} · ${proxy.protocol.toUpperCase()} · ${proxy.host}:${proxy.port}`}>
                            <Network size={12} aria-hidden="true" />
                            <span className="env-meta-pill__name">{proxy.name}</span>
                            <span className="env-proto">{proxy.protocol.toUpperCase()}</span>
                          </span>
                        ) : (
                          <span className="env-meta-pill env-meta-pill--direct" title="未配置代理，使用本机网络直连"><Globe2 size={12} aria-hidden="true" />直连</span>
                        )}
                      </div>

                      <div className="env-card__vital">
                        <div className="env-vital">
                          <HealthRing score={health.score} size={42} stroke={3.5} />
                          <div className="env-vital__text">
                            <span className="env-vital__title">{healthSummary(health.score)}</span>
                            <span className="env-vital__sub">{passedCount} / {health.checks.length} 项检查通过</span>
                          </div>
                        </div>
                        <span className="env-card__recent" title={profile.lastOpenedAt ? `最近使用：${formatDateTime(profile.lastOpenedAt)}` : '尚未启动过'}>
                          <Clock3 size={12} aria-hidden="true" />最近使用 · {formatRelativeTime(profile.lastOpenedAt)}
                        </span>
                      </div>

                      <div className="env-features" aria-label="指纹特性开关">
                        {features.map((feature) => (
                          <span key={feature.key} className={cx('env-feature', feature.on && 'is-on')} title={`${feature.key}：${feature.note}`}>
                            <i className="env-feature__dot" aria-hidden="true" />{feature.key}
                          </span>
                        ))}
                      </div>

                      <div className="env-card__footer">
                        <Button
                          className="env-card__launch" variant={running ? 'soft' : 'primary'}
                          icon={running ? <AppWindow /> : <Play />} loading={launching} disabled={locked}
                          onClick={() => { void handleLaunch(profile); }}
                        >
                          {launching ? (running ? '切换中…' : '启动中…') : running ? '切换窗口' : '启动'}
                        </Button>
                        <IconButton variant="outline" label="编辑环境" disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen /></IconButton>
                        <IconButton variant="outline" label="环境自检" disabled={locked} onClick={() => { void handleLaunch(profile, true); }}>
                          {diagnosing ? <Loader2 className="ui-spin" /> : <ShieldCheck />}
                        </IconButton>
                      </div>
                    </motion.article>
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
                          aria-label={allVisibleSelected ? '取消选择当前列表中的全部环境' : '选择当前列表中的全部环境'}
                          className={cx('env-check', 'env-check--head', allVisibleSelected && 'is-checked', someVisibleSelected && !allVisibleSelected && 'is-mixed')}
                          onClick={toggleSelectAllVisible}
                        >
                          {allVisibleSelected ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : someVisibleSelected ? <Minus size={13} strokeWidth={3} aria-hidden="true" /> : null}
                        </button>
                      </th>
                      <th className="env-th" scope="col">环境</th>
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
                              <ProfileAvatar name={profile.name} colorTheme={profile.colorTheme} size={38} radius={12} running={running} />
                              <div className="env-row-text">
                                <div className="env-row-name-line">
                                  <span className="env-row-name" title={profile.name}>{profile.name || '未命名环境'}</span>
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
                            <div className="env-row-health"><HealthRing score={health.score} size={32} stroke={3} /><span>{health.score} 分</span></div>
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
                              <IconButton size="sm" label="编辑环境" disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen /></IconButton>
                              <IconButton size="sm" label="环境自检" disabled={locked} onClick={() => { void handleLaunch(profile, true); }}>
                                {diagnosing ? <Loader2 className="ui-spin" /> : <ShieldCheck />}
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
          </>
        )}
      </div>

      {createPortal(
        <AnimatePresence>
          {menu && menuProfile && (
            <motion.div
              ref={menuRef} className="env-menu" role="menu" aria-label={`${menuProfile.name || '环境'} 的操作`}
              style={{ top: menu.top, left: menu.left }}
              initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
            >
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleLaunch(menuProfile); }}>
                {menuRunning ? <AppWindow size={15} /> : <Play size={15} />}<span>{menuRunning ? '切换窗口' : '启动'}</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleLaunch(menuProfile, true); }}>
                <ShieldCheck size={15} /><span>环境自检</span>
              </button>
              <div className="env-menu__sep" role="separator" />
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleClone(menuProfile); }}>
                <Copy size={15} /><span>克隆环境</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { setMenu(null); openEnvEditor(menuProfile); }}>
                <SquarePen size={15} /><span>编辑环境</span>
              </button>
              <button type="button" role="menuitem" className="env-menu__item" disabled={menuBusy} onClick={() => { void handleClearData(menuProfile); }}>
                <Eraser size={15} /><span>清除浏览数据</span>
              </button>
              <div className="env-menu__sep" role="separator" />
              <button type="button" role="menuitem" className="env-menu__item env-menu__item--danger" disabled={menuBusy} onClick={() => { void handleDelete(menuProfile); }}>
                <Trash2 size={15} /><span>删除环境</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {createPortal(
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
                  <span>已选 {selectedIds.size} 个环境</span>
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
        </AnimatePresence>,
        document.body
      )}

      <Modal
        open={batchOpen}
        onClose={() => { if (!batchCreating) setBatchOpen(false); }}
        title="批量新建环境"
        subtitle="批量创建独立环境：自动编号、错开硬件参数，并按已检测代理轮流分配出口。"
        size="md"
        footer={
          <>
            <Button variant="secondary" disabled={batchCreating} onClick={() => setBatchOpen(false)}>取消</Button>
            <Button variant="primary" icon={<Plus size={15} />} loading={batchCreating} onClick={() => { void handleCreateBatch(); }}>
              创建 {batchCount} 个环境
            </Button>
          </>
        }
      >
        <div className="env-bc">
          <div className="env-bc-row">
            <Field label="创建数量" htmlFor="bc-count" hint="一次最多创建 30 个环境。">
              <Input
                id="bc-count" type="number" min={1} max={30} value={batchCount}
                onChange={(event) => setBatchCount(Math.max(1, Math.min(30, Math.floor(Number(event.target.value) || 1))))}
              />
            </Field>
            <Field label="名称前缀" htmlFor="bc-prefix" hint="自动编号为「前缀 01」「前缀 02」…">
              <Input id="bc-prefix" value={batchPrefix} maxLength={40} placeholder="新环境" onChange={(event) => setBatchPrefix(event.target.value)} />
            </Field>
          </div>
          <Field label="分组" htmlFor="bc-group" hint="可输入已有分组或新的分组名称。">
            <Input id="bc-group" list="bc-group-options" value={batchGroup} maxLength={40} placeholder="未分组" onChange={(event) => setBatchGroup(event.target.value)} />
            <datalist id="bc-group-options">
              {Array.from(new Set([...GROUP_SUGGESTIONS, ...groups, batchGroup])).filter(Boolean).map((group) => <option key={group} value={group} />)}
            </datalist>
          </Field>
          <Field label="操作系统预设" hint="决定各环境的 UA、平台标识、显卡池与分辨率池。">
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
              将创建 {batchCount} 个 {OS_LABELS[batchOs]} 环境
              {batchProxyMode === 'rotate' && testedProxies.length > 0
                ? `，轮流绑定 ${Math.min(batchCount, testedProxies.length)} 个已检测代理${batchSyncRegion ? '并自动匹配出口地区' : ''}`
                : '，不绑定代理'}
              {batchRandomize ? '，硬件参数自动错开' : ''}。
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
