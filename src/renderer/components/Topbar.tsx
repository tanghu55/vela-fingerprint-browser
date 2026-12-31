import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Bell, Moon, Power, Sun } from 'lucide-react';
import { APP_REPO_URL, OS_SHORT } from '../../shared/presets';
import { useApp, useAppShell } from '../state/AppContext';
import { QuickOpen } from './QuickOpen';
import { SpaceSigil } from './SpaceSigil';
import { GithubIcon } from '../shell/icons';
import { hasPendingUpdate, versionText } from '../shell/update';
import { cx, IconButton } from './ui';

export function Topbar() {
  const { data, resolvedTheme, openUpdateCenter, openExternal, toast, confirm } = useApp();
  const { patchSettings } = useAppShell();
  const [themeBusy, setThemeBusy] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [closingAll, setClosingAll] = useState(false);
  const sessionsRef = useRef<HTMLDivElement>(null);
  const status = data.updateStatus;
  const pending = hasPendingUpdate(status);
  const nextTheme: 'dark' | 'light' = resolvedTheme === 'dark' ? 'light' : 'dark';
  const themeLabel = nextTheme === 'dark' ? '深色模式' : '浅色模式';
  const repoUrl = data.appInfo.repoUrl || APP_REPO_URL;

  const runningProfiles = useMemo(() => {
    const ids = new Set(data.runningIds);
    data.profiles.forEach((profile) => { if (profile.status === 'running') ids.add(profile.id); });
    return data.profiles.filter((profile) => ids.has(profile.id));
  }, [data.profiles, data.runningIds]);

  useEffect(() => {
    if (!sessionsOpen) return;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && sessionsRef.current?.contains(event.target)) return;
      setSessionsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSessionsOpen(false); };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [sessionsOpen]);

  useEffect(() => {
    if (runningProfiles.length === 0) setSessionsOpen(false);
  }, [runningProfiles.length]);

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

  async function focusSpace(id: string, name: string) {
    setSessionsOpen(false);
    try {
      const result = await window.vela.profiles.launch(id);
      if (!result.ok) toast(result.error || '无法切换到「' + name + '」', 'error');
    } catch {
      toast('无法切换到「' + name + '」，请稍后重试', 'error');
    }
  }

  async function closeAllSpaces() {
    if (closingAll) return;
    const accepted = await confirm({
      title: '关闭全部运行空间',
      message: `将同时关闭当前 ${runningProfiles.length} 个正在运行的空间窗口，网页中未保存的内容可能丢失。各空间的 Cookie 与登录状态会继续保留。`,
      confirmLabel: '全部关闭',
      tone: 'danger'
    });
    if (!accepted) return;
    setClosingAll(true);
    try {
      const result = await window.vela.profiles.closeAll();
      toast(result.closed > 0 ? '已关闭 ' + result.closed + ' 个运行空间' : '没有需要关闭的空间', 'success');
      setSessionsOpen(false);
    } catch {
      toast('关闭全部空间失败，请稍后重试', 'error');
    } finally {
      setClosingAll(false);
    }
  }

  return (
    <header className="topbar">
      <QuickOpen />
      <div className="topbar__actions">
        {runningProfiles.length > 0 && (
          <div className="topbar__sessions" ref={sessionsRef}>
            <button
              type="button"
              className="session-pill"
              aria-haspopup="dialog"
              aria-expanded={sessionsOpen}
              aria-label={`${runningProfiles.length} 个会话运行中，查看正在运行的空间`}
              onClick={() => setSessionsOpen((value) => !value)}
            >
              <span className="pulse-dot" aria-hidden="true" />
              {runningProfiles.length} 个会话运行中
            </button>
            <AnimatePresence>
              {sessionsOpen && (
                <motion.div
                  className="session-pop"
                  role="dialog"
                  aria-label="正在运行的空间"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.8 }}
                >
                  <div className="session-pop__head">
                    <div className="session-pop__title"><strong>正在运行</strong><span>Live Sessions</span></div>
                    <span className="session-pop__count">{String(runningProfiles.length).padStart(2, '0')}</span>
                  </div>
                  {runningProfiles.map((profile) => (
                    <button key={profile.id} type="button" className="session-pop__row" onClick={() => { void focusSpace(profile.id, profile.name); }}>
                      <SpaceSigil name={profile.name} colorTheme={profile.colorTheme} seed={profile.seed} size={32} running />
                      <span className="text">
                        <strong>{profile.name}</strong>
                        <small><i />{OS_SHORT[profile.fingerprint.os]} · {profile.fingerprint.timezone.split('/').pop()?.replace(/_/g, ' ') || profile.fingerprint.timezone} · 点击切换窗口</small>
                      </span>
                      <span className="go" aria-hidden="true"><ArrowUpRight size={13} /></span>
                    </button>
                  ))}
                  <div className="session-pop__foot">
                    <span>切换时保留当前标签与未提交内容</span>
                    <button type="button" className="close-all" onClick={() => { void closeAllSpaces(); }} disabled={closingAll}>
                      <Power size={11} />{closingAll ? '正在关闭…' : '全部关闭'}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        <IconButton
          variant="ghost"
          label="打开 GitHub 仓库"
          className="topbar__btn"
          onClick={() => openExternal(repoUrl)}
        >
          <GithubIcon size={17} />
        </IconButton>
        <IconButton
          variant="ghost"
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
          variant="ghost"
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
