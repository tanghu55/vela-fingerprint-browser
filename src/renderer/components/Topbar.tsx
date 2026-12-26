import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Moon, Sun } from 'lucide-react';
import { APP_REPO_URL } from '../../shared/presets';
import { useApp, useAppShell } from '../state/AppContext';
import type { PageKey } from '../state/AppContext';
import { GithubIcon } from '../shell/icons';
import { hasPendingUpdate, versionText } from '../shell/update';
import { cx, IconButton } from './ui';

const PAGE_META: Record<PageKey, { title: string; eyebrow: string }> = {
  dashboard: { title: '工作台', eyebrow: 'OVERVIEW' },
  environments: { title: '环境管理', eyebrow: 'IDENTITIES' },
  proxies: { title: '代理池', eyebrow: 'PROXY NETWORK' },
  activity: { title: '活动日志', eyebrow: 'ACTIVITY LOG' },
  settings: { title: '设置', eyebrow: 'PREFERENCES' }
};

export function Topbar() {
  const { data, page, resolvedTheme, openUpdateCenter, openExternal, toast } = useApp();
  const { patchSettings } = useAppShell();
  const [themeBusy, setThemeBusy] = useState(false);
  const meta = PAGE_META[page] ?? PAGE_META.dashboard;
  const status = data.updateStatus;
  const pending = hasPendingUpdate(status);
  const nextTheme: 'dark' | 'light' = resolvedTheme === 'dark' ? 'light' : 'dark';
  const themeLabel = nextTheme === 'dark' ? '深色模式' : '浅色模式';
  const repoUrl = data.appInfo.repoUrl || APP_REPO_URL;

  const updateTitle = pending
    ? (status.latestVersion ? '发现新版本 ' + versionText(status.latestVersion) + '，打开更新中心' : '有可用更新，打开更新中心')
    : '更新中心';

  async function toggleTheme() {
    if (themeBusy) return;
    setThemeBusy(true);
    try {
      const saved = await window.vela.settings.update({ theme: nextTheme });
      patchSettings(saved);
    } catch {
      toast('主题切换失败，请稍后重试', 'error');
    } finally {
      setThemeBusy(false);
    }
  }

  return (
    <header className={cx('topbar', page !== 'dashboard' && 'topbar--compact')}>
      {page === 'dashboard' && (
        <div className="topbar__heading">
          <div className="topbar__eyebrow"><span className="topbar__eyebrow-dash" aria-hidden="true" />{meta.eyebrow}</div>
          <h1 className="topbar__title">{meta.title}</h1>
        </div>
      )}

      <div className="topbar__actions">
        <IconButton
          variant="outline"
          label="打开 GitHub 仓库"
          className="topbar__btn"
          onClick={() => openExternal(repoUrl)}
        >
          <GithubIcon size={17} />
        </IconButton>
        <IconButton
          variant="outline"
          label={'切换到' + themeLabel}
          className="topbar__btn"
          disabled={themeBusy}
          onClick={() => { void toggleTheme(); }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={resolvedTheme}
              className="topbar__theme-icon"
              initial={{ opacity: 0, rotate: -70, scale: 0.6 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 70, scale: 0.6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </motion.span>
          </AnimatePresence>
        </IconButton>
        <span className="topbar__divider" aria-hidden="true" />
        <IconButton
          variant="outline"
          label={updateTitle}
          className={cx('topbar__btn', 'topbar__btn--update', pending && 'has-update')}
          onClick={openUpdateCenter}
        >
          <Bell size={17} />
          {pending && <span className="topbar__update-dot" aria-hidden="true" />}
        </IconButton>
      </div>
    </header>
  );
}
