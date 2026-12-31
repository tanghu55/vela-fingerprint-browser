import { useMemo } from 'react';
import {
  AlertCircle, CheckCircle2, CloudDownload, Download, History, LayoutDashboard,
  Layers, Network, RefreshCw, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { prettyVersion } from '../../shared/presets';
import { useApp } from '../state/AppContext';
import type { PageKey } from '../state/AppContext';
import { BrandMark } from './BrandMark';
import { cx } from './ui';
import { currentVersionOf, hasPendingUpdate, progressPercent } from '../shell/update';

const NAV_ITEMS: { key: PageKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: '工作台', icon: LayoutDashboard },
  { key: 'environments', label: '空间', icon: Layers },
  { key: 'proxies', label: '网络', icon: Network },
  { key: 'activity', label: '动态', icon: History },
  { key: 'settings', label: '设置', icon: SlidersHorizontal }
];

const GROUP_COLORS = ['#c8f76b', '#9d8cff', '#ff8fa3', '#4de2cf', '#ffb86b', '#6fc7ff'];

export function Sidebar() {
  const { data, page, envGroupFilter, navigate, openUpdateCenter } = useApp();
  const { profiles, proxies, activities } = data;
  const runningCount = useMemo(() => {
    const running = new Set(data.runningIds);
    profiles.forEach((profile) => {
      if (profile.status === 'running') running.add(profile.id);
    });
    return running.size;
  }, [data.runningIds, profiles]);
  const status = data.updateStatus;
  const currentVersion = currentVersionOf(status, data.appInfo.version);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const profile of profiles) {
      const name = (profile.group ?? '').trim() || '未分组';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({ name, count })).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN')
    );
  }, [profiles]);

  const navCounts: Partial<Record<PageKey, number>> = {
    environments: profiles.length,
    proxies: proxies.length
  };

  const pending = hasPendingUpdate(status);
  const latestVersion = status.latestVersion ? prettyVersion(status.latestVersion) : undefined;
  const progress = progressPercent(status);

  let updateTitle = '检查更新';
  let updateDetail = '打开更新中心，查看版本动态';
  let updateIcon = <CloudDownload size={14} strokeWidth={2} />;
  let updateTone = 'idle';

  switch (status.state) {
    case 'checking':
      updateTitle = '正在检查更新…';
      updateDetail = '正在获取最新发布信息';
      updateIcon = <RefreshCw size={14} className="ui-spin" />;
      updateTone = 'checking';
      break;
    case 'available':
      updateTitle = latestVersion ? '发现新版本 v' + latestVersion : '发现新版本';
      updateDetail = '点击查看发布说明并下载';
      updateIcon = <Sparkles size={14} />;
      updateTone = 'available';
      break;
    case 'not-available':
      updateTitle = '已是最新版本';
      updateDetail = '当前版本 v' + currentVersion + ' 运行良好';
      updateIcon = <CheckCircle2 size={14} />;
      updateTone = 'latest';
      break;
    case 'downloading':
      updateTitle = latestVersion ? '正在下载 v' + latestVersion : '正在下载更新';
      updateDetail = Math.round(progress) + '% · 点击查看下载进度';
      updateIcon = <Download size={14} />;
      updateTone = 'downloading';
      break;
    case 'downloaded':
      updateTitle = '更新已就绪';
      updateDetail = latestVersion ? 'v' + latestVersion + ' · 重启即可完成升级' : '重启即可完成升级';
      updateIcon = <RotateCcw size={14} />;
      updateTone = 'ready';
      break;
    case 'error':
      updateTitle = '更新检查未完成';
      updateDetail = '点击查看详情并重试';
      updateIcon = <AlertCircle size={14} />;
      updateTone = 'error';
      break;
    default:
      break;
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__drag" aria-hidden="true" />

      <div className="sidebar__brand">
        <BrandMark size={28} showWordmark tagline="" />
        <span className="sidebar__atlas">ATLAS</span>
      </div>

      <div className="sidebar__scroll">
        <nav className="sidebar-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.key;
            const isContext = active && item.key === 'environments' && !!envGroupFilter;
            const count = navCounts[item.key];
            return (
              <button
                key={item.key}
                type="button"
                className={cx('sidebar-nav__item', active && (isContext ? 'is-context' : 'is-active'))}
                aria-current={active ? 'page' : undefined}
                onClick={() => item.key === 'environments' ? navigate('environments', { group: null }) : navigate(item.key)}
              >
                <span className="sidebar-nav__icon">
                  <Icon size={16} strokeWidth={1.8} />
                  {item.key === 'environments' && runningCount > 0 && <span className="sidebar-nav__pulse" aria-hidden="true" />}
                </span>
                <span className="sidebar-nav__label">{item.label}</span>
                {count !== undefined && <span className="sidebar-nav__count">{count}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-groups">
          <div className="sidebar__section-label sidebar__section-label--groups">
            <span>空间分组</span>
            <span className="sidebar__section-meta">GROUPS · {String(groups.length).padStart(2, '0')}</span>
          </div>
          {groups.length === 0 ? (
            <p className="sidebar-groups__empty">创建空间后，可在此快速切换分组。</p>
          ) : (
            <div className="sidebar-groups__list">
              {groups.map((group, index) => {
                const isActive = page === 'environments' && envGroupFilter === group.name;
                return (
                  <button
                    key={group.name}
                    type="button"
                    className={cx('sidebar-group', isActive && 'is-active')}
                    aria-current={isActive ? 'page' : undefined}
                    title={`查看「${group.name}」分组`}
                    onClick={() => navigate('environments', { group: group.name })}
                  >
                    <span className="sidebar-group__dot" style={{ background: GROUP_COLORS[index % GROUP_COLORS.length], color: GROUP_COLORS[index % GROUP_COLORS.length] }} />
                    <span className="sidebar-group__name">{group.name}</span>
                    <span className="sidebar-group__count">{group.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="sidebar__footer">
        <button
          type="button"
          className={cx('sidebar-update', 'sidebar-update--' + updateTone, pending && 'is-highlight')}
          title={updateDetail}
          onClick={openUpdateCenter}
          aria-label={'更新中心，当前版本 v' + currentVersion + '，' + updateTitle}
        >
          <span className="sidebar-update__eyebrow">版本动态</span>
          <span className="sidebar-update__version">v{currentVersion}</span>
          <span className="sidebar-update__title">{updateTitle}</span>
          <span className="sidebar-update__icon">{updateIcon}</span>
          <span className="sidebar-update__detail">{updateDetail}</span>
          {status.state === 'downloading' && (
            <span className="sidebar-update__progress" aria-hidden="true">
              <span style={{ width: progress + '%' }} />
            </span>
          )}
        </button>
        <div className="sidebar__footnote">
          <span><ShieldCheck size={11} strokeWidth={2} />仅保存在本机</span>
          <span className="mono">ATLAS · v{currentVersion}</span>
        </div>
      </div>
    </aside>
  );
}
