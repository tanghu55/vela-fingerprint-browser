import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Activity, AppWindow, ArrowUpRight, Pencil, Clock, Download,
  Globe2, History, Laptop, Layers, Monitor, Network, Play, Plus, Power, Rocket,
  Settings, Sparkles, Terminal, Trash2, UploadCloud
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { computeProfileHealth, OS_LABELS, OS_SHORT } from '../../shared/presets';
import type { ActivityType, FingerprintProfile, OsPlatform } from '../../shared/types';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { Button, cx, EmptyState, IconButton } from '../components/ui';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { useApp } from '../state/AppContext';
import './Dashboard.css';

const OS_ICONS: Record<OsPlatform, LucideIcon> = {
  macos: Laptop,
  windows: Monitor,
  linux: Terminal
};

const ACTIVITY_META: Record<ActivityType, { icon: LucideIcon; color: string }> = {
  launch: { icon: Rocket, color: 'var(--accent-text)' },
  close: { icon: Power, color: 'var(--cyan)' },
  create: { icon: Plus, color: 'var(--cyan)' },
  update: { icon: Settings, color: 'var(--violet)' },
  delete: { icon: Trash2, color: 'var(--danger)' },
  proxy: { icon: Network, color: 'var(--violet)' },
  import: { icon: Download, color: 'var(--cyan)' },
  export: { icon: UploadCloud, color: 'var(--cyan)' },
  clear: { icon: Trash2, color: 'var(--warning)' },
  'update-app': { icon: Sparkles, color: 'var(--accent-text)' }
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

export function Dashboard() {
  const { data, navigate, openEnvEditor, toast, confirm } = useApp();
  const { profiles, proxies, activities, runningIds } = data;
  const [onlyOpen, setOnlyOpen] = useState(false);
  const gradientId = 'health-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [launchingIds, setLaunchingIds] = useState<Set<string>>(new Set());
  const [closingAll, setClosingAll] = useState(false);
  const launchingRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const healthMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeProfileHealth>>();
    const proxyMap = new Map(proxies.map((proxy) => [proxy.id, proxy]));
    for (const profile of profiles) map.set(profile.id, computeProfileHealth(profile, profile.proxyId ? proxyMap.get(profile.proxyId) ?? null : null));
    return map;
  }, [profiles, proxies]);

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
    return definitions.map((item) => ({
      ...item,
      rate: total ? Math.round((item.enabled / total) * 100) : 0
    }));
  }, [profiles, healthMap]);

  const proxyById = useMemo(() => new Map(proxies.map((proxy) => [proxy.id, proxy])), [proxies]);
  const runningSet = useMemo(() => new Set(runningIds), [runningIds]);
  const isRunning = (profile: FingerprintProfile) => runningSet.has(profile.id) || profile.status === 'running';

  const recentProfiles = useMemo(() => {
    return profiles.filter(profile => !onlyOpen || isRunning(profile))
      .sort((a, b) => Number(isRunning(b)) - Number(isRunning(a)) ||
        toTimestamp(b.lastOpenedAt || b.updatedAt) - toTimestamp(a.lastOpenedAt || a.updatedAt))
      .slice(0, 6);
  }, [profiles, runningSet, onlyOpen]);

  const recentActivities = useMemo(() => {
    return [...activities].sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt)).slice(0, 4);
  }, [activities]);

  const todayLaunches = useMemo(
    () => activities.filter((entry) => entry.type === 'launch' && isToday(entry.createdAt)).length,
    [activities]
  );

  const runningCount = profiles.filter(isRunning).length;
  const groupCount = new Set(profiles.map((profile) => (profile.group ?? '').trim() || '未分组')).size;
  const healthyProxies = proxies.filter((proxy) => proxy.lastCheck?.ok).length;
  const dateLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const ringDash = Math.max(0, Math.min(100, profiles.length ? healthScore : 0));

  const stats = [
    { label: '全部环境', value: profiles.length, icon: Layers, hint: groupCount + ' 个分组', action: () => navigate('environments', { group: null }) },
    { label: '运行中', value: runningCount, icon: AppWindow, hint: onlyOpen ? '查看最近环境' : '筛选已打开的窗口', action: () => setOnlyOpen(!onlyOpen) },
    { label: '代理节点', value: proxies.length, icon: Network, hint: proxies.length ? '上次检测成功 ' + healthyProxies + ' 个' : '管理代理', action: () => navigate('proxies') },
    { label: '今日启动', value: todayLaunches, icon: History, hint: '查看活动日志', action: () => navigate('activity') }
  ];

  async function handleLaunch(profile: FingerprintProfile) {
    if (launchingRef.current.has(profile.id)) return;
    const running = isRunning(profile);
    launchingRef.current.add(profile.id);
    setLaunchingIds(new Set(launchingRef.current));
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
      title: '关闭全部运行环境',
      message: `将同时关闭当前 ${runningCount} 个正在运行的浏览窗口，网页中未保存的内容可能丢失。各环境的 Cookie 与登录状态会继续保留。`,
      confirmLabel: '全部关闭',
      tone: 'danger'
    });
    if (!confirmed) return;
    setClosingAll(true);
    try {
      const result = await window.vela.profiles.closeAll();
      toast(result.closed > 0 ? '已关闭 ' + result.closed + ' 个运行环境' : '没有需要关闭的环境', 'success');
    } catch (error) {
      toast(error instanceof Error && error.message ? error.message : '关闭全部环境失败，请稍后重试', 'error');
    } finally {
      setClosingAll(false);
    }
  }

  return (
    <div className="dashboard">
      <section className="hero" aria-labelledby="dashboard-hero-title">
        <div>
          <h1 id="dashboard-hero-title">工作台</h1>
          <p>{dateLabel}</p>
        </div>
        <div className="hero__actions">
          {runningCount > 0 && (
            <Button icon={<Power />} loading={closingAll} onClick={() => void handleCloseAll()}>全部关闭</Button>
          )}
          <Button variant="primary" icon={<Plus />} onClick={() => openEnvEditor(null)}>新建浏览器环境</Button>
        </div>
      </section>

      <section className="dash-stats" aria-label="工作台统计">
        {stats.map(({label, value, icon: Icon, hint, action}) => (
          <button type="button" key={label} className="stat-card" onClick={action}
            aria-pressed={label === '运行中' ? onlyOpen : undefined}>
            <span><Icon size={16} />{label}<ArrowUpRight size={14} /></span>
            <strong>{value}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </section>

      <section className="dash-main" aria-label="环境与配置检查">
        <article className="dash-card recent-card">
          <header className="dash-card__head">
            <div className="dash-card__heading">
              <h2 className="dash-card__title">{onlyOpen ? '运行中的环境' : '最近环境'}</h2>
              {onlyOpen && <button type="button" className="dash-link" onClick={() => setOnlyOpen(false)}>清除筛选</button>}
            </div>
            <button type="button" className="dash-link" onClick={() => navigate('environments', { group: null })}>
              全部环境<ArrowUpRight size={14} />
            </button>
          </header>

          {onlyOpen && !recentProfiles.length ? (
            <EmptyState icon={<AppWindow />} title="没有打开的窗口"
              action={<Button onClick={() => setOnlyOpen(false)}>查看最近环境</Button>} />
          ) : recentProfiles.length === 0 ? (
            <EmptyState
              className="recent-empty"
              icon={<Layers size={25} />}
              title="还没有浏览器环境"
              description="创建环境后，就可以在这里直接打开。"
              action={(
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => openEnvEditor(null)}>新建浏览器环境</Button>
              )}
            />
          ) : (
            <div className="recent-list">
              {recentProfiles.map((profile) => {
                const running = isRunning(profile);
                const launching = launchingIds.has(profile.id);
                const fingerprint = profile.fingerprint;
                const OsIcon = OS_ICONS[fingerprint.os] ?? Monitor;
                const groupName = (profile.group ?? '').trim() || '未分组';
                const proxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
                const lastUsed = profile.lastOpenedAt || profile.updatedAt;
                return (
                  <div key={profile.id} className={cx('env-row', running && 'is-running')}>
                    <ProfileAvatar name={profile.name} colorTheme={profile.colorTheme} size={38} radius={11} running={running} />
                    <div className="env-row__main">
                      <div className="env-row__title-line">
                        <span className="env-row__name" title={profile.name}>{profile.name || '未命名环境'}</span>
                        {running && <span className="env-row__live"><span className="env-row__live-dot" />运行中</span>}
                      </div>
                      <div className="env-row__meta">
                        <span className="env-row__group" title={'分组：' + groupName}>{groupName}</span>
                        <span className="env-row__sep" aria-hidden="true">·</span>
                        <span className="env-row__os" title={'操作系统：' + (OS_LABELS[fingerprint.os] ?? fingerprint.os)}><OsIcon size={11} strokeWidth={2} />{OS_SHORT[fingerprint.os] ?? fingerprint.os}</span>
                        <span className="env-row__sep" aria-hidden="true">·</span>
                        <span className="env-row__meta-item" title={'时区：' + fingerprint.timezone}><Clock size={11} strokeWidth={2} />{timezoneCity(fingerprint.timezone)}</span>
                        <span className="env-row__sep" aria-hidden="true">·</span>
                        <span className={cx('env-row__meta-item', proxy && 'is-proxy')} title={proxy ? '代理：' + proxy.name + '（' + proxy.protocol + '://' + proxy.host + ':' + proxy.port + '）' : '直连网络'}>
                          <Globe2 size={11} strokeWidth={2} />{proxy ? '代理' : '直连'}
                        </span>
                      </div>
                    </div>
                    <div className="env-row__side">
                      <span className="env-row__time" title={'最近使用：' + formatDateTime(lastUsed)}>{formatRelativeTime(lastUsed)}</span>
                      <IconButton size="sm" label={'编辑环境：' + profile.name} onClick={() => openEnvEditor(profile)}>
                        <Pencil />
                      </IconButton>
                      <Button
                        size="sm"
                        variant={running ? 'soft' : 'secondary'}
                        className="env-row__launch"
                        icon={running ? <AppWindow size={14} /> : <Play size={14} />}
                        loading={launching}
                        onClick={() => { void handleLaunch(profile); }}
                        aria-label={(running ? '切换窗口：' : '启动环境：') + profile.name}
                      >
                        {running ? '切换窗口' : '启动'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <div className="dash-side">
          <article className="dash-card protection-card">
            <header className="dash-card__head dash-card__head--tight">
              <div className="dash-card__heading">
                <h2 className="dash-card__title">配置检查</h2>
              </div>
              <button type="button" className="dash-link" onClick={() => navigate('environments', { group: null })}>
                管理环境<ArrowUpRight size={14} />
              </button>
            </header>
            <div className="protection-body">
              <div className="health-ring" role="img" aria-label={'所有环境平均健康分：' + (profiles.length ? healthScore : 0) + ' 分'} title="基于 UA、平台、时区、Canvas、WebGL、Audio 与 WebRTC 配置综合评估">
                <svg viewBox="0 0 100 100" className="health-ring__svg" aria-hidden="true">
                  <defs>
                    <linearGradient id={gradientId} x1="8" y1="6" x2="92" y2="94" gradientUnits="userSpaceOnUse">
                      <stop offset="0" stopColor="var(--cyan)" />
                      <stop offset="0.5" stopColor="var(--accent-text)" />
                      <stop offset="1" stopColor="var(--accent)" />
                    </linearGradient>
                  </defs>
                  <circle cx="50" cy="50" r="41" className="health-ring__track" />
                  <circle
                    cx="50" cy="50" r="41" pathLength={100}
                    className="health-ring__arc"
                    stroke={'url(#' + gradientId + ')'}
                    strokeDasharray={ringDash + ' ' + (100 - ringDash)}
                    transform="rotate(-90 50 50)"
                  />
                </svg>
                <div className="health-ring__center">
                  <strong>{profiles.length ? healthScore : '—'}</strong>
                  <span>平均分</span>
                </div>
              </div>

              <div className="caps">
                <div className="caps__head"><span>检查项目</span><span>通过率</span></div>
                <div className="caps__rows">
                  {abilities.map((ability) => {
                    return (
                      <div key={ability.key} className="cap-row" title={profiles.length ? ability.enabled + ' / ' + profiles.length + ' 个环境已启用' : '暂无环境数据'}>
                        <span className="cap-row__label">{ability.label}</span>
                        <span className="cap-row__track">
                          <span className="cap-row__fill" style={{ width: ability.rate + '%', background: ability.color }} />
                        </span>
                        <span className="cap-row__rate">{ability.rate}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </article>

          <article className="dash-card activity-card">
            <header className="dash-card__head dash-card__head--tight">
              <div className="dash-card__heading">
                <h2 className="dash-card__title">最近活动</h2>
              </div>
              <button type="button" className="dash-link" onClick={() => navigate('activity')}>
                全部日志<ArrowUpRight size={14} />
              </button>
            </header>
            {recentActivities.length === 0 ? (
              <div className="activity-empty">
                <span className="activity-empty__icon"><History size={18} /></span>
                <div>
                  <strong>还没有动态</strong>
                  <p>启动或编辑环境后，操作记录会出现在这里。</p>
                </div>
              </div>
            ) : (
              <div className="timeline">
                {recentActivities.map((entry) => {
                  const meta = ACTIVITY_META[entry.type] ?? { icon: Activity, color: 'var(--text-2)' };
                  const Icon = meta.icon;
                  return (
                    <div key={entry.id} className="timeline__item">
                      <span className="timeline__marker" style={{ '--tl-color': meta.color } as CSSProperties}>
                        <Icon size={13} strokeWidth={2.1} />
                      </span>
                      <p className="timeline__text" title={entry.message}>{entry.message}</p>
                      <time className="timeline__time" dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)}>{formatRelativeTime(entry.createdAt)}</time>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        </div>
      </section>
    </div>
  );
}
