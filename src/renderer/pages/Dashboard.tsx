import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Activity, AppWindow, ArrowRight, ArrowUpRight, Clock, Download,
  Globe2, History, Laptop, Layers, Monitor, Network, Play, Plus, Power, Rocket,
  Settings, Sparkles, Terminal, Trash2, UploadCloud
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { computeProfileHealth, OS_LABELS, OS_SHORT } from '../../shared/presets';
import type { ActivityType, FingerprintProfile, OsPlatform } from '../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { Button, cx, EmptyState } from '../components/ui';
import { formatDateTime, formatRelativeTime, greeting } from '../lib/format';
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
  const { profiles, proxies, activities, runningIds, appInfo } = data;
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

  const recentProfiles = useMemo(() => {
    return [...profiles]
      .sort((a, b) => Math.max(toTimestamp(b.updatedAt), toTimestamp(b.lastOpenedAt)) - Math.max(toTimestamp(a.updatedAt), toTimestamp(a.lastOpenedAt)))
      .slice(0, 5);
  }, [profiles]);

  const recentActivities = useMemo(() => {
    return [...activities].sort((a, b) => toTimestamp(b.createdAt) - toTimestamp(a.createdAt)).slice(0, 4);
  }, [activities]);

  const todayLaunches = useMemo(
    () => activities.filter((entry) => entry.type === 'launch' && isToday(entry.createdAt)).length,
    [activities]
  );

  const runningCount = runningIds.length;
  const groupCount = new Set(profiles.map((profile) => (profile.group ?? '').trim() || '未分组')).size;
  const healthyProxies = proxies.filter((proxy) => proxy.lastCheck?.ok).length;
  const dateLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const ringDash = Math.max(0, Math.min(100, profiles.length ? healthScore : 0));

  const stats: { key: string; label: string; value: number; unit: string; hint: string; icon: LucideIcon; color: string; live?: boolean }[] = [
    {
      key: 'total', label: '环境总数', value: profiles.length, unit: '个', icon: Layers, color: 'var(--accent)',
      hint: profiles.length ? '分布于 ' + groupCount + ' 个分组中' : '等待创建第一个隔离环境'
    },
    {
      key: 'running', label: '当前运行', value: runningCount, unit: '个', icon: Activity, color: 'var(--cyan)', live: runningCount > 0,
      hint: runningCount > 0 ? '隔离会话正在稳定运行' : '当前没有运行中的窗口'
    },
    {
      key: 'proxies', label: '代理节点', value: proxies.length, unit: '个', icon: Network, color: 'var(--violet)',
      hint: proxies.length === 0 ? '尚未添加代理节点' : healthyProxies > 0 ? healthyProxies + ' 个节点最近连通正常' : '节点尚未验证连通性'
    },
    {
      key: 'launches', label: '今日启动', value: todayLaunches, unit: '次', icon: Rocket, color: 'var(--orange)',
      hint: todayLaunches > 0 ? '今日已开启隔离会话' : '今天还没有启动记录'
    }
  ];

  const isRunning = (profile: FingerprintProfile) => runningIds.includes(profile.id) || profile.status === 'running';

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
    if (closingAll || runningIds.length === 0) return;
    const confirmed = await confirm({
      title: '关闭全部运行环境',
      message: `将同时关闭当前 ${runningIds.length} 个正在运行的浏览窗口，网页中未保存的内容可能丢失。各环境的 Cookie 与登录状态会继续保留。`,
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
        <span className="hero__grid" aria-hidden="true" />
        <span className="hero__aurora hero__aurora--one" aria-hidden="true" />
        <span className="hero__aurora hero__aurora--two" aria-hidden="true" />

        <div className="hero__content">
          <p className="hero__greeting">
            <span className="hero__greeting-dot" aria-hidden="true" />
            <span>{greeting()}，欢迎回来</span>
            <span className="hero__date">{dateLabel}</span>
          </p>
          <h1 id="dashboard-hero-title" className="hero__title">
            让每个账号，都有<span className="hero__title-em">独立而可信</span>的身份。
          </h1>
          <p className="hero__copy">隔离 Cookie、网络与设备特征，为每个账号构建自然、一致的浏览画像。</p>
          <div className="hero__actions">
            <Button variant="primary" size="lg" icon={<Plus size={17} strokeWidth={2.3} />} onClick={() => openEnvEditor(null)}>
              新建浏览器环境
            </Button>
            <Button variant="secondary" size="lg" icon={<ArrowRight size={15} />} className="hero__secondary" onClick={() => navigate('environments', { group: null })}>
              查看全部环境
            </Button>
            {runningCount > 0 && (
              <Button variant="ghost" size="lg" icon={<Power size={15} />} loading={closingAll} onClick={() => { void handleCloseAll(); }}>
                全部关闭
              </Button>
            )}
          </div>
        </div>

        <div className="hero__visual" aria-hidden="true">
          <div className="orbit">
            <span className="orbit__halo" />
            <span className="orbit__ring orbit__ring--a" />
            <span className="orbit__ring orbit__ring--b" />
            <span className="orbit__ring orbit__ring--c" />
            <span className="orbit__node orbit__node--a" />
            <span className="orbit__node orbit__node--b" />
            <span className="orbit__core">
              <span className="orbit__core-ring" />
              <BrandMark size={38} />
            </span>
          </div>
          <span className="orbit-tag orbit-tag--ua"><i style={{ background: '#eef5e5' }} />UA</span>
          <span className="orbit-tag orbit-tag--canvas"><i style={{ background: '#b9f36b' }} />Canvas</span>
          <span className="orbit-tag orbit-tag--webgl"><i style={{ background: '#a99cff' }} />WebGL</span>
          <span className="orbit-tag orbit-tag--timezone"><i style={{ background: '#44d7c4' }} />Timezone</span>
          <span className="orbit-tag orbit-tag--webrtc"><i style={{ background: '#ffc46b' }} />WebRTC</span>
        </div>
      </section>

      <section className="dash-stats" aria-label="工作台统计">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.key} className="stat-card" style={{ '--stat-color': stat.color } as CSSProperties}>
              <div className="stat-card__top">
                <span className="stat-card__icon"><Icon size={16} strokeWidth={2.05} /></span>
                <span className="stat-card__label">{stat.label}</span>
                {stat.live && <span className="stat-card__live" aria-label="运行中" />}
              </div>
              <div className="stat-card__value">{stat.value}<span className="stat-card__unit">{stat.unit}</span></div>
              <p className="stat-card__hint">{stat.hint}</p>
              <span className="stat-card__aura" aria-hidden="true" />
            </article>
          );
        })}
      </section>

      <section className="dash-main" aria-label="环境与防护概览">
        <article className="dash-card recent-card">
          <header className="dash-card__head">
            <div className="dash-card__heading">
              <h2 className="dash-card__title">最近环境</h2>
              <span className="dash-count">{profiles.length}</span>
            </div>
            <button type="button" className="dash-link" onClick={() => navigate('environments', { group: null })}>
              全部环境<ArrowUpRight size={14} />
            </button>
          </header>

          {recentProfiles.length === 0 ? (
            <EmptyState
              className="recent-empty"
              icon={<Layers size={25} />}
              title="还没有浏览器环境"
              description="创建第一个隔离身份，让每个账号拥有独立的设备与网络画像。"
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
                    <ProfileAvatar name={profile.name} colorTheme={profile.colorTheme} size={38} radius={12} running={running} />
                    <div className="env-row__main">
                      <div className="env-row__title-line">
                        <span className="env-row__name" title={profile.name}>{profile.name || '未命名环境'}</span>
                        {running && <span className="env-row__live"><span className="env-row__live-dot" />运行中</span>}
                      </div>
                      <div className="env-row__meta">
                        <span className="env-row__group" title={'分组：' + groupName}><span className="env-row__group-dot" />{groupName}</span>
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
                      <Button
                        size="sm"
                        variant={running ? 'primary' : 'soft'}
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
                <h2 className="dash-card__title">防护概览</h2>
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
                      <stop offset="0" stopColor="#b9f36b" />
                      <stop offset="0.5" stopColor="#44d7c4" />
                      <stop offset="1" stopColor="#8b7cf6" />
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
                  <span>健康分</span>
                </div>
              </div>

              <div className="caps">
                <div className="caps__head"><span>能力开启率</span><span>按环境计</span></div>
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
                <h2 className="dash-card__title">最近动态</h2>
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
