import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import {
  Activity, AppWindow, ArrowUpRight, Clock, Download, Globe2, History, Layers, Network,
  Pencil, Play, Plus, Power, Rocket, Settings, Sparkles, Trash2, UploadCloud
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { computeProfileHealth, OS_LABELS, OS_SHORT } from '../../shared/presets';
import type { ActivityType, FingerprintProfile } from '../../shared/types';
import { Button, IconButton, cx } from '../components/ui';
import { NumberTicker } from '../components/NumberTicker';
import { ParticleField } from '../components/ParticleField';
import { SpaceSigil } from '../components/SpaceSigil';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { useApp } from '../state/AppContext';
import './Dashboard.css';

const ACTIVITY_META: Record<ActivityType, { icon: LucideIcon; tone: string }> = {
  launch: { icon: Rocket, tone: 'lime' },
  close: { icon: Power, tone: 'teal' },
  create: { icon: Plus, tone: 'teal' },
  update: { icon: Settings, tone: 'violet' },
  delete: { icon: Trash2, tone: 'rose' },
  proxy: { icon: Network, tone: 'violet' },
  import: { icon: Download, tone: 'teal' },
  export: { icon: UploadCloud, tone: 'teal' },
  clear: { icon: Trash2, tone: 'amber' },
  'update-app': { icon: Sparkles, tone: 'lime' }
};

type Slot = { x: number; y: number };
const NODE_SLOTS: Record<number, Slot[]> = {
  1: [{ x: 50, y: 48 }],
  2: [{ x: 31, y: 46 }, { x: 74, y: 48 }],
  3: [{ x: 26, y: 36 }, { x: 78, y: 28 }, { x: 70, y: 76 }],
  4: [{ x: 25.8, y: 34 }, { x: 82, y: 23 }, { x: 85, y: 64 }, { x: 50, y: 80 }],
  5: [{ x: 25.8, y: 34 }, { x: 82, y: 23 }, { x: 85, y: 64 }, { x: 49, y: 80 }, { x: 61.2, y: 24 }],
  6: [{ x: 25.8, y: 34 }, { x: 82, y: 22 }, { x: 86, y: 62 }, { x: 48, y: 80 }, { x: 61.2, y: 24 }, { x: 74, y: 82 }]
};

function toTimestamp(iso?: string): number {
  if (!iso) return 0;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? 0 : value;
}

function isToday(iso: string): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

function timezoneCity(timezone: string): string {
  const city = timezone.split('/').pop() || timezone;
  return city.replace(/_/g, ' ');
}

function zoneBadge(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortOffset' }).formatToParts(new Date());
    const offset = parts.find((part) => part.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || '';
    return (offset + ' · ' + timezoneCity(timezone)).toUpperCase();
  } catch {
    return timezone.toUpperCase();
  }
}

const containerVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.045, delayChildren: 0.02 } }
};
const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } }
};

export function Dashboard() {
  const { data, navigate, openEnvEditor, toast, confirm } = useApp();
  const { profiles, proxies, activities, runningIds } = data;
  const gradientId = 'health-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [launchingIds, setLaunchingIds] = useState<Set<string>>(new Set());
  const [closingAll, setClosingAll] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const launchingRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const proxyById = useMemo(() => new Map(proxies.map((proxy) => [proxy.id, proxy])), [proxies]);
  const runningSet = useMemo(() => {
    const ids = new Set(runningIds);
    profiles.forEach((profile) => { if (profile.status === 'running') ids.add(profile.id); });
    return ids;
  }, [profiles, runningIds]);
  const isRunning = (profile: FingerprintProfile) => runningSet.has(profile.id);

  const healthMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeProfileHealth>>();
    for (const profile of profiles) map.set(profile.id, computeProfileHealth(profile, profile.proxyId ? proxyById.get(profile.proxyId) ?? null : null));
    return map;
  }, [profiles, proxyById]);

  const healthScore = useMemo(() => {
    if (!profiles.length) return 0;
    const total = profiles.reduce((sum, profile) => sum + (healthMap.get(profile.id)?.score ?? 0), 0);
    return Math.round(total / profiles.length);
  }, [profiles, healthMap]);

  const abilities = useMemo(() => {
    const total = profiles.length;
    const checkOk = (profile: FingerprintProfile, label: string) =>
      healthMap.get(profile.id)?.checks.find((check) => check.label === label)?.ok ?? false;
    const definitions: { key: string; label: string; color: string; enabled: number }[] = [
      { key: 'canvas', label: 'Canvas 噪声', color: 'var(--accent)', enabled: profiles.filter((p) => p.fingerprint.canvasNoise).length },
      { key: 'webgl', label: 'WebGL 伪装', color: 'var(--violet)', enabled: profiles.filter((p) => p.fingerprint.webglNoise).length },
      { key: 'timezone', label: '时区协调', color: 'var(--cyan)', enabled: profiles.filter((p) => checkOk(p, '时区与语言协调')).length },
      { key: 'webrtc', label: 'WebRTC 防泄漏', color: 'var(--orange)', enabled: profiles.filter((p) => checkOk(p, 'WebRTC 防泄漏')).length }
    ];
    return definitions.map((item) => ({ ...item, rate: total ? Math.round((item.enabled / total) * 100) : 0 }));
  }, [profiles, healthMap]);

  const checkTotals = useMemo(() => {
    let total = 0, passed = 0;
    healthMap.forEach((health) => {
      total += health.checks.length;
      passed += health.checks.filter((check) => check.ok).length;
    });
    return { total, passed, allOk: total > 0 && passed === total };
  }, [healthMap]);

  const sortedProfiles = useMemo(() => [...profiles].sort((a, b) =>
    Number(isRunning(b)) - Number(isRunning(a)) ||
    toTimestamp(b.lastOpenedAt || b.updatedAt) - toTimestamp(a.lastOpenedAt || a.updatedAt)
  ), [profiles, runningSet]);

  const constellationProfiles = sortedProfiles.slice(0, 6);
  const recentProfiles = sortedProfiles.slice(0, 4);
  const runningProfiles = useMemo(() => profiles.filter(isRunning), [profiles, runningSet]);
  const recentActivities = useMemo(() =>
    [...activities].sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt)).slice(0, 4),
  [activities]);

  const focused = constellationProfiles.find((profile) => profile.id === focusedId) ?? constellationProfiles.find(isRunning) ?? constellationProfiles[0];

  useEffect(() => {
    if (focusedId && !profiles.some((profile) => profile.id === focusedId)) setFocusedId(null);
  }, [profiles, focusedId]);

  const todayLaunches = useMemo(
    () => activities.filter((entry) => entry.type === 'launch' && isToday(entry.createdAt)).length,
    [activities]
  );
  const runningCount = runningProfiles.length;
  const groupCount = new Set(profiles.map((profile) => (profile.group ?? '').trim() || '未分组')).size;
  const healthyProxies = proxies.filter((proxy) => proxy.lastCheck?.ok).length;
  const dateLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const slots = NODE_SLOTS[Math.max(1, constellationProfiles.length)] ?? NODE_SLOTS[6];
  const nodes = constellationProfiles.map((profile, index) => ({ profile, slot: slots[Math.min(index, slots.length - 1)] }));
  const core = { x: 62.3, y: 52 };

  const stats = [
    {
      key: 'total', label: '全部空间', value: profiles.length, unit: '个', icon: Layers, hint: profiles.length ? '分布于 ' + groupCount + ' 个分组' : '等待创建第一个空间',
      action: () => navigate('environments', { group: null })
    },
    {
      key: 'running', label: '正在运行', value: runningCount, unit: '个会话', icon: Play, hint: runningProfiles.length ? runningProfiles.slice(0, 2).map((profile) => profile.name.split(' · ')[0]).join(' · ') : '等待启动第一个空间',
      action: () => navigate('environments', { group: null }), accent: runningCount > 0
    },
    {
      key: 'proxies', label: '出口路由', value: proxies.length, unit: '条', icon: Network, hint: proxies.length === 0 ? '尚未添加代理路由' : healthyProxies > 0 ? '全部在线 · 上次成功 ' + healthyProxies + ' 条' : '尚未检测连通性',
      action: () => navigate('proxies')
    },
    {
      key: 'launches', label: '今日启动', value: todayLaunches, unit: '次', icon: History, hint: todayLaunches > 0 ? '今日已开启隔离会话' : '今天还没有启动记录',
      action: () => navigate('activity')
    }
  ];

  async function handleLaunch(profile: FingerprintProfile) {
    if (launchingRef.current.has(profile.id)) return;
    const running = isRunning(profile);
    launchingRef.current.add(profile.id);
    setLaunchingIds(new Set(launchingRef.current));
    setFocusedId(profile.id);
    try {
      const result = await window.vela.profiles.launch(profile.id);
      if (result?.ok) {
        toast(running ? '已切换到「' + profile.name + '」' : '正在启动「' + profile.name + '」', running ? 'info' : 'success');
      } else {
        toast(result?.error || '无法启动「' + profile.name + '」，请稍后重试', 'error');
      }
    } catch (error) {
      toast(error instanceof Error && error.message ? error.message : '无法启动「' + profile.name + '」，请稍后重试', 'error');
    } finally {
      launchingRef.current.delete(profile.id);
      if (mountedRef.current) setLaunchingIds(new Set(launchingRef.current));
    }
  }

  async function handleCloseAll() {
    if (closingAll || runningCount === 0) return;
    const confirmed = await confirm({
      title: '关闭全部运行空间',
      message: `将同时关闭当前 ${runningCount} 个正在运行的空间窗口，网页中未保存的内容可能丢失。各空间的 Cookie 与登录状态会继续保留。`,
      confirmLabel: '全部关闭',
      tone: 'danger'
    });
    if (!confirmed) return;
    setClosingAll(true);
    try {
      const result = await window.vela.profiles.closeAll();
      toast(result.closed > 0 ? '已关闭 ' + result.closed + ' 个运行空间' : '没有需要关闭的空间', 'success');
    } catch {
      toast('关闭全部空间失败，请稍后重试', 'error');
    } finally {
      setClosingAll(false);
    }
  }

  return (
    <motion.div className="dashboard" variants={containerVariants} initial="hidden" animate="show">
      <motion.header className="dash-head" variants={itemVariants}>
        <div>
          <div className="dash-kicker"><span className="dash-kicker__dot" />OBSERVATORY<span>/</span><span>{dateLabel}</span></div>
          <h1>工作台</h1>
          <p className="dash-lede">{profiles.length ? `${profiles.length} 个空间，一眼看清谁在运行、从哪里出发。` : '创建第一个空间，开始构建隔离的浏览身份。'}</p>
        </div>
        <div className="dash-head__actions">
          {runningCount > 0 && (
            <Button variant="ghost" icon={<Power size={14} />} loading={closingAll} onClick={() => { void handleCloseAll(); }}>全部关闭</Button>
          )}
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => openEnvEditor(null)}>新建空间</Button>
        </div>
      </motion.header>

      <motion.section className="telemetry" aria-label="工作台统计" variants={itemVariants}>
        {stats.map(({ key, label, value, unit, icon: Icon, hint, action, accent }) => (
          <button type="button" key={key} className="telemetry__item" onClick={action}>
            <span className="telemetry__label"><Icon size={12} strokeWidth={1.8} />{label}</span>
            <span className="telemetry__row">
              <NumberTicker value={value} pad={2} className={cx('telemetry__value', accent && 'is-accent')} />
              <span className="telemetry__unit">{unit}</span>
              <span className="telemetry__hint" title={hint}>{hint}</span>
            </span>
          </button>
        ))}
      </motion.section>

      <div className="dash-grid">
        <motion.section className="atlas-panel" aria-label="空间星图" variants={itemVariants}>
          <header className="panel-head">
            <div className="panel-title"><h3>空间星图</h3><span className="eyebrow">Space Constellation</span></div>
            <div className="panel-head__right">
              <div className="atlas-legend"><span><i className="on" />运行中</span><span><i className="off" />待机</span></div>
              <button type="button" className="panel-link" onClick={() => navigate('environments', { group: null })}>打开空间图集<ArrowUpRight size={12} /></button>
            </div>
          </header>
          <div className="atlas-body">
            <ParticleField className="atlas-particles" count={44} />
            <div className="atlas-beam atlas-beam--a" aria-hidden="true" />
            <div className="atlas-beam atlas-beam--b" aria-hidden="true" />
            <svg className="atlas-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="atlasLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#4de2cf" stopOpacity=".42" /><stop offset="1" stopColor="#4de2cf" stopOpacity=".05" /></linearGradient>
              </defs>
              <g fill="none" stroke="rgba(159,184,214,.12)" strokeWidth=".18">
                <ellipse cx={core.x} cy={core.y} rx="36" ry="44" transform={`rotate(-17 ${core.x} ${core.y})`} strokeDasharray="1 6" />
                <ellipse cx={core.x} cy={core.y} rx="27" ry="34" transform={`rotate(-17 ${core.x} ${core.y})`} />
                <ellipse cx={core.x} cy={core.y} rx="17" ry="22" transform={`rotate(-17 ${core.x} ${core.y})`} strokeDasharray="1 4" />
              </g>
              {nodes.map(({ profile, slot }) => {
                const midX = (core.x + slot.x) / 2;
                const midY = (core.y + slot.y) / 2;
                const selected = focused?.id === profile.id;
                return (
                  <path key={profile.id} d={`M ${core.x} ${core.y} C ${midX} ${core.y - 12}, ${midX} ${slot.y - 9}, ${slot.x} ${slot.y}`} fill="none" stroke={selected ? 'url(#atlasLine)' : 'rgba(77,226,207,.10)'} strokeWidth={selected ? 0.28 : 0.16} strokeLinecap="round" />
                );
              })}
              {nodes.map(({ slot }) => <circle key={slot.x + '-' + slot.y} cx={slot.x} cy={slot.y} r=".34" fill="#9fb8d6" fillOpacity=".42" />)}
            </svg>

            {profiles.length > 0 ? (
              <>
                <div className="constellation-core" style={{ left: core.x + '%', top: core.y + '%' }} aria-hidden="true">
                  <span className="constellation-core__glow" />
                  <span className="constellation-core__ring" />
                  <span className="constellation-core__orb">
                    <span className="core-liquid" aria-hidden="true" />
                    <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.2c.55 4.5 2.3 6.25 6.8 6.8-4.5.55-6.25 2.3-6.8 6.8-.55-4.5-2.3-6.25-6.8-6.8 4.5-.55 6.25-2.3 6.8-6.8Z" fill="#07110a" /><circle cx="18.4" cy="17.8" r="1.35" fill="#07110a" opacity=".68" /></svg>
                  </span>
                </div>
                {runningCount > 0 && <span className="atlas-tag atlas-tag--signal" aria-hidden="true"><i />SIGNAL · LIVE</span>}
                {focused && <span className="atlas-tag atlas-tag--zone" aria-hidden="true"><i />{zoneBadge(focused.fingerprint.timezone)}</span>}
                {nodes.map(({ profile, slot }, index) => {
                  const running = isRunning(profile);
                  const selected = focused?.id === profile.id;
                  return (
                    <motion.button
                      key={profile.id}
                      type="button"
                      className={cx('space-node', selected && 'is-selected', running && 'is-running')}
                      style={{ left: slot.x + '%', top: slot.y + '%', '--node-index': index } as CSSProperties}
                      onClick={() => setFocusedId(profile.id)}
                      onDoubleClick={() => { void handleLaunch(profile); }}
                      whileHover={{ scale: 1.08, y: -2 }}
                      whileTap={{ scale: 0.95 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24, mass: 0.7 }}
                      aria-label={`查看空间：${profile.name}，${running ? '运行中' : '未运行'}`}
                      aria-pressed={selected}
                    >
                      <span className="space-node__halo" aria-hidden="true" />
                      <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={34} radius={10} running={running} />
                      <span className="space-node__label"><i />{profile.name}</span>
                    </motion.button>
                  );
                })}
                {profiles.length > 6 && (
                  <button type="button" className="atlas-more" onClick={() => navigate('environments', { group: null })}>+{profiles.length - 6} 个空间</button>
                )}
                {focused && (
                  <div className="atlas-focus">
                    <SpaceSigil name={focused.name} colorTheme={focused.colorTheme} seed={focused.seed} size={28} radius={8} running={isRunning(focused)} />
                    <div className="atlas-focus__text">
                      <strong title={focused.name}>{focused.name}</strong>
                      <small>{OS_LABELS[focused.fingerprint.os]} · {timezoneCity(focused.fingerprint.timezone)} · {focused.proxyId && proxyById.has(focused.proxyId) ? '代理' : '直连'}</small>
                    </div>
                    <Button
                      size="sm" variant={isRunning(focused) ? 'soft' : 'secondary'} className="atlas-focus__go"
                      icon={isRunning(focused) ? <AppWindow size={12} /> : <Play size={12} />}
                      loading={launchingIds.has(focused.id)}
                      onClick={() => { void handleLaunch(focused); }}
                      aria-label={(isRunning(focused) ? '切换窗口：' : '启动空间：') + focused.name}
                    >
                      {isRunning(focused) ? '切换' : '启动'}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <div className="atlas-empty">
                <span className="atlas-empty__icon"><Layers size={24} /></span>
                <h3>星图等待第一个空间</h3>
                <p>创建空间，配置独立的设备指纹、出口与存储，然后从这里启动它。</p>
                <Button variant="primary" icon={<Plus size={15} />} onClick={() => openEnvEditor(null)}>新建空间</Button>
              </div>
            )}
          </div>
        </motion.section>

        <motion.div className="dash-side" variants={itemVariants}>
          <section className="dash-card live-card" aria-label="正在运行的空间">
            <header className="panel-head">
              <div className="panel-title"><h3>正在运行</h3><span className="eyebrow">Live Sessions</span><span className="live-count">{String(runningCount).padStart(2, '0')}</span></div>
              {runningCount > 0 && <button type="button" className="panel-icon" aria-label="全部关闭" title="全部关闭" onClick={() => { void handleCloseAll(); }} disabled={closingAll}><Power size={14} /></button>}
            </header>
            {runningProfiles.length === 0 ? (
              <div className="live-empty">
                <span className="live-empty__dot" />
                <div><strong>现在没有运行中的空间</strong><p>从最近空间启动一个，它会出现在这里。</p></div>
              </div>
            ) : runningProfiles.slice(0, 2).map((profile) => (
              <div key={profile.id} className="live-row">
                <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={32} radius={10} running />
                <div className="live-row__text">
                  <strong title={profile.name}>{profile.name}</strong>
                  <small><i />{OS_LABELS[profile.fingerprint.os]} · {timezoneCity(profile.fingerprint.timezone)} · {profile.proxyId && proxyById.has(profile.proxyId) ? '代理' : '直连'}</small>
                </div>
                <button type="button" className="live-row__go" aria-label={'切换到 ' + profile.name} title="切换窗口" onClick={() => { void handleLaunch(profile); }}>
                  {launchingIds.has(profile.id) ? <span className="mini-spinner" /> : <ArrowUpRight size={13} />}
                </button>
              </div>
            ))}
            <div className="live-foot">
              <span>{runningCount > 2 ? `另有 ${runningCount - 2} 个运行中空间` : runningCount > 0 ? '窗口已就绪，切换时保留当前标签' : '启动空间后，这里会显示实时会话'}</span>
              <span className="mono">{runningCount} / {profiles.length}</span>
            </div>
          </section>

          <section className="dash-card signal-card" aria-label="配置信号">
            <header className="panel-head">
              <div className="panel-title"><h3>配置信号</h3><span className="eyebrow">Signal Health</span></div>
              <span className={cx('status-chip', checkTotals.allOk ? 'status-chip--ok' : 'status-chip--warn')}><i />{profiles.length ? (checkTotals.allOk ? '全部通过' : checkTotals.passed + '/' + checkTotals.total + ' 项通过') : '等待空间'}</span>
            </header>
            <div className="signal-body">
              <div className="signal-ring" role="img" aria-label={'全部空间平均健康分：' + (profiles.length ? healthScore : 0) + ' 分'}>
                <svg viewBox="0 0 82 82" aria-hidden="true">
                  <defs>
                    <linearGradient id={gradientId} x1="8" y1="6" x2="74" y2="76" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--accent)" /><stop offset="0.55" stopColor="var(--cyan)" /><stop offset="1" stopColor="var(--violet)" /></linearGradient>
                  </defs>
                  <circle cx="41" cy="41" r="35" fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="5" />
                  <circle cx="41" cy="41" r="35" fill="none" stroke={'url(#' + gradientId + ')'} strokeWidth="5" strokeLinecap="round" strokeDasharray="219.9" strokeDashoffset={219.9 * (1 - (profiles.length ? healthScore : 0) / 100)} transform="rotate(-90 41 41)" className="signal-ring__arc" />
                </svg>
                <div className="signal-ring__copy"><NumberTicker value={profiles.length ? healthScore : 0} className="signal-ring__value" /><small>平均分</small></div>
              </div>
              <div className="signal-bars">
                {abilities.map((ability) => (
                  <div key={ability.key} className="signal-bar" title={profiles.length ? ability.enabled + ' / ' + profiles.length + ' 个空间已启用' : '暂无空间数据'}>
                    <em>{ability.label}</em>
                    <span className="signal-bar__track"><i style={{ width: ability.rate + '%', background: ability.color }} /></span>
                    <b>{ability.rate}%</b>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </motion.div>
      </div>

      <div className="dash-bottom">
        <motion.section className="dash-card recent-card" aria-label="最近空间" variants={itemVariants}>
          <header className="panel-head">
            <div className="panel-title"><h3>最近空间</h3><span className="eyebrow">Continue where you left</span></div>
            <button type="button" className="panel-link" onClick={() => navigate('environments', { group: null })}>全部 {String(profiles.length).padStart(2, '0')}<ArrowUpRight size={12} /></button>
          </header>
          {recentProfiles.length === 0 ? (
            <div className="dash-empty">
              <span className="dash-empty__icon"><Layers size={20} /></span>
              <div><strong>还没有空间</strong><p>创建第一个空间，配置独立的设备指纹与出口。</p></div>
              <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => openEnvEditor(null)}>新建空间</Button>
            </div>
          ) : recentProfiles.map((profile) => {
            const running = isRunning(profile);
            const launching = launchingIds.has(profile.id);
            const fp = profile.fingerprint;
            const groupName = (profile.group ?? '').trim() || '未分组';
            const proxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
            const lastUsed = profile.lastOpenedAt || profile.updatedAt;
            return (
              <div key={profile.id} className={cx('space-row', running && 'is-running')}>
                <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={32} radius={10} running={running} />
                <div className="space-row__info">
                  <strong title={profile.name}>{profile.name || '未命名空间'}</strong>
                  <small><span>{groupName}</span><i /><span>{OS_SHORT[fp.os] ?? fp.os}</span><i /><span>{timezoneCity(fp.timezone)}</span><i /><span className={proxy ? 'is-proxy' : ''}>{proxy ? '代理' : '直连'}</span></small>
                </div>
                <span className="space-row__when" title={'最近使用：' + formatDateTime(lastUsed)}>{formatRelativeTime(lastUsed)}</span>
                <div className="space-row__actions">
                  <IconButton size="sm" label={'编辑空间：' + profile.name} onClick={() => openEnvEditor(profile)}><Pencil size={14} /></IconButton>
                  <Button
                    size="sm" variant={running ? 'soft' : 'secondary'} className="space-row__launch"
                    icon={running ? <AppWindow size={13} /> : <Play size={13} />} loading={launching}
                    onClick={() => { void handleLaunch(profile); }}
                    aria-label={(running ? '切换窗口：' : '启动空间：') + profile.name}
                  >
                    {running ? '切换' : '启动'}
                  </Button>
                </div>
              </div>
            );
          })}
        </motion.section>

        <motion.section className="dash-card feed-card" aria-label="最近动态" variants={itemVariants}>
          <header className="panel-head">
            <div className="panel-title"><h3>最近动态</h3><span className="eyebrow">Signal Log</span></div>
            <button type="button" className="panel-link" onClick={() => navigate('activity')}>全部记录<ArrowUpRight size={12} /></button>
          </header>
          {recentActivities.length === 0 ? (
            <div className="feed-empty">还没有动态。启动或编辑空间后，记录会出现在这里。</div>
          ) : recentActivities.map((entry) => {
            const meta = ACTIVITY_META[entry.type] ?? { icon: Activity, tone: 'teal' };
            const Icon = meta.icon;
            return (
              <div key={entry.id} className="feed-row">
                <span className={'feed-row__icon feed-row__icon--' + meta.tone}><Icon size={12} /></span>
                <span className="feed-row__text" title={entry.message}>{entry.message}</span>
                <time title={formatDateTime(entry.createdAt)}>{formatRelativeTime(entry.createdAt)}</time>
              </div>
            );
          })}
        </motion.section>
      </div>
    </motion.div>
  );
}
