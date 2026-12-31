import { useEffect, useMemo, useState } from 'react';
import type { MouseEventHandler } from 'react';
import {
  AppWindow, Check, CircleAlert, Globe2, MoreHorizontal, Play, ScanLine, ShieldCheck, SquarePen
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FingerprintProfile, ProxyEndpoint } from '../../shared/types';
import { computeProfileHealth, OS_LABELS, TIMEZONE_OPTIONS } from '../../shared/presets';
import { ZoneGlobe } from '../components/ZoneGlobe';
import { SignatureGraph } from '../components/SignatureGraph';
import { SpaceSigil } from '../components/SpaceSigil';
import { Button, IconButton, cx } from '../components/ui';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { useApp } from '../state/AppContext';

function PassportClock({ zone }: { zone: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const formatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
        second: '2-digit', timeZoneName: 'shortOffset'
      });
    } catch { return null; }
  }, [zone]);
  if (!formatter) return <div className="passport-clock"><strong>{zone || '未设置时区'}</strong></div>;
  const parts = formatter.formatToParts(now);
  const offset = parts.find((part) => part.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || '';
  const time = parts.filter((part) => part.type !== 'timeZoneName').map((part) => part.value).join('').trim();
  return (
    <div className="passport-clock" title={zone} aria-label={'配置时区 ' + zone + ' 当前时间 ' + time + ' ' + offset}>
      <strong>{time}</strong><small>{offset}</small>
    </div>
  );
}

function timezoneCity(timezone: string): string {
  const option = TIMEZONE_OPTIONS.find((item) => item.value === timezone);
  if (!option) return timezone.split('/').pop()?.replace(/_/g, ' ') || timezone;
  return option.label.split('·').pop()?.replace(/\(.*$/, '').trim() || timezone;
}

function gpuShort(renderer: string): string {
  if (/RTX \d{4}/i.test(renderer)) return (renderer.match(/RTX \d{4}/i) || ['RTX'])[0].toUpperCase();
  if (/Apple M\d/.test(renderer)) return (renderer.match(/Apple M\d/) || ['Apple'])[0];
  if (/Iris\(R\) Xe Graphics/i.test(renderer)) return 'Intel Iris Xe';
  if (/UHD Graphics \d+/i.test(renderer)) return (renderer.match(/UHD Graphics \d+/i) || ['Intel UHD'])[0];
  if (/Radeon\(TM\)/i.test(renderer)) return (renderer.match(/Radeon\(TM\) [A-Za-z0-9]+/i) || ['AMD Radeon'])[0].replace('(TM)', '');
  if (/Radeon RX \d+/i.test(renderer)) return (renderer.match(/Radeon RX \d+/i) || ['AMD Radeon'])[0];
  return '已伪装';
}

function webrtcLabel(mode: FingerprintProfile['fingerprint']['webrtcMode']): string {
  if (mode === 'disabled') return '已禁用';
  if (mode === 'proxy') return '仅代理模式';
  return '真实模式';
}

const ACTIVITY_ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  launch: { icon: Play, tone: 'lime' },
  close: { icon: AppWindow, tone: 'teal' },
  create: { icon: Check, tone: 'teal' },
  update: { icon: SquarePen, tone: 'violet' },
  proxy: { icon: Globe2, tone: 'violet' },
  import: { icon: Check, tone: 'teal' },
  export: { icon: Check, tone: 'teal' },
  clear: { icon: CircleAlert, tone: 'amber' },
  delete: { icon: CircleAlert, tone: 'rose' },
  'update-app': { icon: Check, tone: 'lime' }
};

type Props = {
  profile: FingerprintProfile;
  proxy?: ProxyEndpoint;
  running: boolean;
  locked: boolean;
  launching: boolean;
  diagnosing: boolean;
  menuOpen: boolean;
  onLaunch: (diagnostic?: boolean) => void;
  onMore: MouseEventHandler<HTMLButtonElement>;
};

const SECTIONS = [
  { key: 'overview', label: '概览' },
  { key: 'checks', label: '配置检查' },
  { key: 'activity', label: '活动记录' }
] as const;
type SectionKey = typeof SECTIONS[number]['key'];

export function EnvironmentDetail({ profile, proxy, running, locked, launching, diagnosing, menuOpen, onLaunch, onMore }: Props) {
  const { resolvedTheme, data, openEnvEditor } = useApp();
  const [section, setSection] = useState<SectionKey>('overview');
  const health = computeProfileHealth(profile, proxy);
  const fp = profile.fingerprint;
  const passedChecks = health.checks.filter((item) => item.ok).length;
  const proxyRegionCheck = health.checks.find((item) => item.label === '代理地区与指纹一致');
  const seedLabel = (profile.seed || 'AFB600').slice(0, 6).toUpperCase();
  const city = timezoneCity(fp.timezone);
  const events = useMemo(() => data.activities
    .filter((event) => event.profileId === profile.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [data.activities, profile.id]);

  useEffect(() => { setSection('overview'); }, [profile.id]);

  const exitCity = proxy
    ? [proxy.lastCheck?.city, proxy.lastCheck?.country].filter(Boolean).join(' · ') || proxy.name
    : city + ' · 本机出口';
  const routeStatus = proxy
    ? (proxyRegionCheck ? (proxyRegionCheck.ok ? '已对齐' : '待对齐') : '已绑定')
    : '本机出口';
  const routeNote = proxy
    ? (proxyRegionCheck
      ? (proxyRegionCheck.ok ? '时区、语言与坐标已与出口地区对齐' : '建议在编辑器里按出口地区一键匹配时区与语言')
      : '代理已绑定；完成一次测速后可核对出口地区')
    : '当前使用本机网络出口，未绑定代理';

  return (
    <section className="space-passport" aria-label="空间详情">
      <header className="passport-head">
        <div className="passport-head__sigil">
          <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={54} radius={16} running={running} />
        </div>
        <div className="passport-head__title">
          <div className="passport-badges">
            <span className={cx('passport-state', running && 'is-running')}><i />{running ? '运行中' : '未运行'}</span>
            <span className="passport-chip">{profile.group.trim() || '未分组'}</span>
          </div>
          <h2 title={profile.name}>{profile.name || '未命名空间'}</h2>
          <div className="passport-sub">
            <span>{OS_LABELS[fp.os]}</span><i /><span>Chrome {fp.chromeVersion}</span><i /><span>创建于 {new Date(profile.createdAt).toLocaleDateString('zh-CN')}</span>
          </div>
        </div>
        <div className="passport-actions">
          <Button variant="primary" icon={running ? <AppWindow /> : <Play />} loading={launching} disabled={locked} onClick={() => onLaunch()}>{running ? '切换窗口' : '启动空间'}</Button>
          <Button variant="secondary" icon={<SquarePen />} aria-label="编辑空间" disabled={locked} onClick={() => openEnvEditor(profile)}>编辑</Button>
          <IconButton variant="outline" label="更多操作" data-env-more={profile.id} aria-haspopup="menu" aria-expanded={menuOpen} disabled={locked} onClick={onMore}><MoreHorizontal /></IconButton>
        </div>
      </header>

      <div className="passport-grid">
        <section className="passport-card passport-sig">
          <header className="passport-card__head">
            <div className="passport-card__title"><h3>指纹签名</h3><span className="eyebrow">Signature</span></div>
            <span className="seed-chip">SEED · {seedLabel}</span>
          </header>
          <div className="sig-body">
            <div className="sig-visual"><SignatureGraph key={profile.id + profile.seed} seed={profile.seed} /></div>
            <div className="sig-list">
              <div className="sig-row"><span className="lab"><i />Canvas 噪声</span><span className={cx('val', !fp.canvasNoise && 'is-muted')}>{fp.canvasNoise ? <><Check size={11} />已启用</> : '未启用'}</span></div>
              <div className="sig-row"><span className="lab"><i className="v" />WebGL 伪装</span><span className={cx('val', !fp.webglNoise && 'is-muted')}>{fp.webglNoise ? gpuShort(fp.gpuRenderer) : '未启用'}</span></div>
              <div className="sig-row"><span className="lab"><i className="a" />Audio 噪声</span><span className={cx('val', !fp.audioNoise && 'is-muted')}>{fp.audioNoise ? <><Check size={11} />已启用</> : '未启用'}</span></div>
              <div className="sig-row"><span className="lab"><i className="l" />WebRTC 防泄漏</span><span className="val is-muted">{webrtcLabel(fp.webrtcMode)}</span></div>
              <div className="sig-foot"><span className="sig-foot__dot" /><span>配置不变时，这个空间的签名保持稳定。</span></div>
            </div>
          </div>
        </section>

        <section className="passport-card passport-route">
          <header className="passport-card__head">
            <div className="passport-card__title"><h3>出口路线</h3><span className="eyebrow">Route</span></div>
            <span className={cx('route-chip', proxyRegionCheck?.ok && 'is-ok')}><i />{routeStatus}</span>
          </header>
          <div className="route-body">
            <div className="route-globe"><ZoneGlobe zone={fp.timezone} light={resolvedTheme === 'light'} /></div>
            <div className="route-info">
              <div className="route-eyebrow">EXIT / 出口节点</div>
              <div className="route-city" title={exitCity}>{exitCity}</div>
              <div className="route-time"><PassportClock zone={fp.timezone} /></div>
              <div className="route-tz">{fp.timezone}</div>
              <div className="route-line">
                <b>{proxy ? proxy.protocol.toUpperCase() : 'DIRECT'}</b><span className="route-line__ln" />
                <span className="route-line__name" title={proxy ? proxy.name : '本机网络出口'}>{proxy ? proxy.name : '本机网络出口'}</span>
                {proxy && <span className="route-line__ok"><Check size={10} /></span>}
              </div>
              <div className="route-note"><ShieldCheck size={11} /><span>{routeNote}</span></div>
            </div>
          </div>
        </section>
      </div>

      <div className="passport-meta">
        <div className="meta-cell"><span>操作系统</span><strong>{OS_LABELS[fp.os]}</strong></div>
        <div className="meta-cell"><span>浏览器版本</span><strong>Chrome {fp.chromeVersion}</strong></div>
        <div className="meta-cell"><span>屏幕分辨率</span><strong className="mono">{fp.screenWidth} × {fp.screenHeight}</strong></div>
        <div className="meta-cell"><span>处理器与内存</span><strong>{fp.cpuCores} 核 · {fp.memoryGb} GB</strong></div>
        <div className="meta-cell"><span>首选语言</span><strong>{fp.languages[0] || '未设置'}</strong></div>
        <div className="meta-score">
          <div className="meta-score__ring" role="img" aria-label={'健康度 ' + health.score + ' 分，' + passedChecks + ' / ' + health.checks.length + ' 项通过'}>
            <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="3" /><circle cx="22" cy="22" r="18" fill="none" stroke={health.score >= 90 ? 'var(--accent)' : 'var(--orange)'} strokeWidth="3" strokeLinecap="round" strokeDasharray="113.1" strokeDashoffset={113.1 * (1 - health.score / 100)} transform="rotate(-90 22 22)" /></svg>
            <strong>{health.score}</strong>
          </div>
          <div className="meta-score__copy"><b>健康度</b><span>{passedChecks} / {health.checks.length} 项通过</span></div>
        </div>
      </div>

      <div className="passport-tabs" role="tablist" aria-label="空间详情视图">
        {SECTIONS.map((item) => (
          <button key={item.key} type="button" role="tab" aria-selected={section === item.key} className={cx(section === item.key && 'is-active')} onClick={() => setSection(item.key)}>
            {item.label}
            {item.key === 'checks' && <span className={cx('tab-score', health.score < 100 && 'has-warning')}>{health.score}</span>}
          </button>
        ))}
        <Button size="sm" variant="ghost" icon={<ScanLine size={14} />} loading={diagnosing} disabled={locked} onClick={() => onLaunch(true)}>空间自检</Button>
      </div>

      <div className="passport-body">
        {section === 'overview' && (
          <div className="passport-bottom">
            <section className="passport-card passport-activity">
              <header className="passport-card__head">
                <div className="passport-card__title"><h3>最近活动</h3><span className="eyebrow">Activity</span></div>
                <span className="passport-count">{events.length}</span>
              </header>
              {events.length === 0 ? (
                <div className="passport-empty-line">还没有记录。启动或编辑这个空间后，会出现在这里。</div>
              ) : events.slice(0, 4).map((event) => {
                const meta = ACTIVITY_ICONS[event.type] ?? { icon: CircleAlert, tone: 'teal' };
                const Icon = meta.icon;
                return (
                  <div key={event.id} className="passport-activity__row">
                    <span className={'passport-activity__icon passport-activity__icon--' + meta.tone}><Icon size={11} /></span>
                    <span className="passport-activity__text" title={event.message}>{event.message}</span>
                    <time dateTime={event.createdAt} title={formatDateTime(event.createdAt)}>{formatRelativeTime(event.createdAt)}</time>
                  </div>
                );
              })}
            </section>
            <section className="passport-card passport-note">
              <header className="passport-card__head">
                <div className="passport-card__title"><h3>备注</h3><span className="eyebrow">Note</span></div>
                <button type="button" className="passport-edit" aria-label="编辑备注" disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen size={12} /></button>
              </header>
              <div className="passport-note__body">
                {profile.note
                  ? <p className="passport-note__text">{profile.note}</p>
                  : <button type="button" className="passport-note__add" disabled={locked} onClick={() => openEnvEditor(profile)}><SquarePen size={13} />添加一条备注，说明这个空间用来做什么</button>}
                <div className="passport-note__meta"><span title={formatDateTime(profile.createdAt)}>创建于 {new Date(profile.createdAt).toLocaleDateString('zh-CN')}</span><span className="mono">SEED {seedLabel}</span></div>
              </div>
            </section>
          </div>
        )}

        {section === 'checks' && (
          <section className="passport-card passport-checks">
            <ul className="passport-audit">
              {health.checks.map((item) => (
                <li key={item.label} className={cx(!item.ok && 'has-warning')}>
                  <span className="audit-icon">{item.ok ? <Check size={13} /> : <CircleAlert size={13} />}</span>
                  <div><strong>{item.label}</strong><span>{item.hint}</span></div>
                  <em>{item.ok ? '通过' : '待优化'}</em>
                </li>
              ))}
            </ul>
          </section>
        )}

        {section === 'activity' && (
          <section className="passport-card passport-history">
            {events.length === 0 ? <div className="passport-empty-line">暂无活动记录。</div> : (
              <ol>
                {events.map((event) => (
                  <li key={event.id}>
                    <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
                    <div><strong>{event.message}</strong>{event.detail && <small>{event.detail}</small>}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
