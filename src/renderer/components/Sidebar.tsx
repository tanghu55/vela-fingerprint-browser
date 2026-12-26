import { useMemo } from 'react';
import {
  AlertCircle, CheckCircle2, CloudDownload, Download, Globe2, History, LayoutDashboard,
  Layers, RefreshCw, RotateCcw, Settings, ShieldCheck, Sparkles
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
  { key: 'environments', label: '环境管理', icon: Layers },
  { key: 'proxies', label: '代理池', icon: Globe2 },
  { key: 'activity', label: '活动日志', icon: History },
  { key: 'settings', label: '设置', icon: Settings }
];

const GROUP_COLORS = ['#b9f36b', '#8b7cf6', '#44d7c4', '#ffb454', '#ff7ab6', '#6ea8ff'];

export function Sidebar() {
  const { data, page, envGroupFilter, navigate, openUpdateCenter } = useApp();
  const { profiles, proxies, activities } = data;
  const runningCount = data.runningIds.length;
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
    proxies: proxies.length,
    activity: activities.length
  };

  const pending = hasPendingUpdate(status);
  const latestVersion = status.latestVersion ? prettyVersion(status.latestVersion) : undefined;
  const progress = progressPercent(status);

  let updateTitle = '检查更新';
  let updateDetail = '打开更新中心，查看版本动态';
  let updateIcon = <CloudDownload size={16} strokeWidth={2} />;
  let updateTone = 'idle';

  switch (status.state) {
    case 'checking':
      updateTitle = '正在检查更新…';
      updateDetail = '正在获取最新发布信息';
      updateIcon = <RefreshCw size={16} className="ui-spin" />;
      updateTone = 'checking';
      break;
    case 'available':
      updateTitle = latestVersion ? '发现新版本 v' + latestVersion : '发现新版本';
      updateDetail = '点击查看发布说明并下载';
      updateIcon = <Sparkles size={16} />;
      updateTone = 'available';
      break;
    case 'not-available':
      updateTitle = '已是最新版本';
      updateDetail = '当前版本 v' + currentVersion + ' 运行良好';
      updateIcon = <CheckCircle2 size={16} />;
      updateTone = 'latest';
      break;
    case 'downloading':
      updateTitle = latestVersion ? '正在下载 v' + latestVersion : '正在下载更新';
      updateDetail = Math.round(progress) + '% · 点击查看下载进度';
      updateIcon = <Download size={16} />;
      updateTone = 'downloading';
      break;
    case 'downloaded':
      updateTitle = '更新已就绪';
      updateDetail = latestVersion ? 'v' + latestVersion + ' · 重启即可完成升级' : '重启即可完成升级';
      updateIcon = <RotateCcw size={16} />;
      updateTone = 'ready';
      break;
    case 'error':
      updateTitle = '更新检查未完成';
      updateDetail = '点击查看详情并重试';
      updateIcon = <AlertCircle size={16} />;
      updateTone = 'error';
      break;
    default:
      break;
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__drag" aria-hidden="true"><span>VELA STUDIO</span></div>

      <div className="sidebar__brand">
        <BrandMark size={38} showWordmark tagline="指纹浏览器" />
      </div>

      <div className="sidebar__scroll">
        <div className="sidebar__section-label">工作空间</div>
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
                aria-current={active && !isContext ? 'page' : undefined}
                onClick={() => item.key === 'environments' ? navigate('environments', { group: null }) : navigate(item.key)}
              >
                <span className="sidebar-nav__icon">
                  <Icon size={18} strokeWidth={1.9} />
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
            <span>环境分组</span>
            <span className="sidebar__section-meta">{groups.length} 组</span>
          </div>
          {groups.length === 0 ? (
            <p className="sidebar-groups__empty">创建环境后，可在此快速切换分组。</p>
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
                    <span className="sidebar-group__dot" style={{ background: GROUP_COLORS[index % GROUP_COLORS.length] }} />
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
        <div className="sidebar__trust">
          <ShieldCheck size={13} strokeWidth={2} />
          <span>本地隔离 · 数据仅存于此设备</span>
        </div>
        <button
          type="button"
          className={cx('sidebar-update', 'sidebar-update--' + updateTone, pending && 'is-highlight')}
          onClick={openUpdateCenter}
          aria-label={'更新中心，当前版本 v' + currentVersion + '，' + updateTitle}
        >
          <span className="sidebar-update__top">
            <span className="sidebar-update__icon">{updateIcon}</span>
            <span className="sidebar-update__label">版本动态</span>
            <span className="sidebar-update__version">v{currentVersion}</span>
          </span>
          <span className="sidebar-update__title">{updateTitle}</span>
          <span className="sidebar-update__detail">{updateDetail}</span>
          {status.state === 'downloading' && (
            <span className="sidebar-update__progress" aria-hidden="true">
              <span style={{ width: progress + '%' }} />
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
