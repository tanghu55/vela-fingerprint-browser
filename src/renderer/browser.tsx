import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, CircleAlert, CornerDownLeft, Globe, Home, Lock, MoreHorizontal, Plus,
  RotateCw, Search, Shield, ShieldCheck, Sparkles, TriangleAlert, WifiOff, X
} from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './browser.css';
import type { BrowserInitData, BrowserState, SearchEngine, TabInfo } from '../shared/types';
import { classifyInput, ENGINE_LABELS, normalizeEngine } from './browser/navigation';
import { VelaMark } from './browser/VelaMark';

/* ------------------------------- 辅助函数 ------------------------------- */

function run(task: () => Promise<unknown> | void): void {
  try {
    const result = task();
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      (result as Promise<unknown>).catch((error) => console.warn('[vela] 浏览器界面操作失败', error));
    }
  } catch (error) {
    console.warn('[vela] 浏览器界面操作失败', error);
  }
}

function tabLabel(tab: TabInfo): string {
  const title = (tab.title || '').trim();
  if (title) return title;
  if (tab.isNewTab) return '新标签页';
  if (tab.isDiagnostic) return '环境自检';
  try {
    return new URL(tab.url).hostname.replace(/^www\./, '') || '新标签页';
  } catch {
    return '新标签页';
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const ERROR_HINTS: { pattern: RegExp; text: string }[] = [
  { pattern: /^ERR_NAME_NOT_RESOLVED$|^ERR_NAME_RESOLUTION_FAILED$/, text: '找不到该网址对应的服务器。请检查网址拼写是否正确，或确认当前网络可以正常解析域名。' },
  { pattern: /^ERR_INTERNET_DISCONNECTED$/, text: '网络连接似乎已断开。请检查 Wi-Fi 或有线网络，恢复连接后重试。' },
  { pattern: /^ERR_CONNECTION_TIMED_OUT$|^ERR_TIMED_OUT$/, text: '连接服务器超时。目标站点可能暂时不可用，或当前网络访问受限，请稍后重试。' },
  { pattern: /^ERR_CONNECTION_REFUSED$/, text: '目标服务器拒绝了连接请求。请确认网址与端口是否正确，以及服务是否正在运行。' },
  { pattern: /^ERR_PROXY_CONNECTION_FAILED$|^ERR_TUNNEL_CONNECTION_FAILED$|^ERR_PROXY_AUTH_UNSUPPORTED$|^ERR_PROXY_AUTH_REQUESTED$/, text: '代理连接失败。请检查当前环境的代理配置与网络状态后重试。' },
  { pattern: /^ERR_CONNECTION_RESET$|^ERR_CONNECTION_CLOSED$|^ERR_CONNECTION_ABORTED$/, text: '与服务器的连接被意外中断。这通常是暂时的，请稍后重新加载。' },
  { pattern: /^ERR_CERT_|^ERR_SSL_/, text: '该网站的安全证书存在问题，连接已被中止以保护你的数据安全。' },
  { pattern: /^ERR_ADDRESS_UNREACHABLE$|^ERR_ADDRESS_INVALID$/, text: '目标地址无法访问，请检查网址或当前网络环境。' },
  { pattern: /^ERR_INVALID_URL$|^ERR_UNKNOWN_URL_SCHEME$|^ERR_DISALLOWED_URL_SCHEME$|^ERR_UNSAFE_PORT$/, text: '这个网址格式无效，或使用了不受支持的协议。' },
  { pattern: /^ERR_TOO_MANY_REDIRECTS$/, text: '页面重定向次数过多，无法完成加载。请稍后重试或检查网址。' },
  { pattern: /^ERR_BLOCKED_BY_/, text: '请求被当前环境或站点策略阻止，无法完成加载。' },
  { pattern: /^ERR_ABORTED$/, text: '页面加载已被中止。请重新加载以继续访问。' },
  { pattern: /^ERR_EMPTY_RESPONSE$|^ERR_FAILED$/, text: '页面加载失败，请检查网络连接或稍后重试。' }
];

interface LoadErrorView {
  text: string;
  code: string;
  raw: string;
  fromCode: boolean;
}

/** 主进程传来的错误形如「找不到服务器，请检查网址是否正确（ERR_NAME_NOT_RESOLVED）」。 */
function describeLoadError(raw: string): LoadErrorView {
  const rawText = (raw || '').trim();
  const codeMatch = rawText.match(/ERR_[A-Z0-9_]+/);
  const base = rawText.split(/[（(]/)[0].trim();
  if (codeMatch) {
    const code = codeMatch[0];
    const hit = ERROR_HINTS.find((item) => item.pattern.test(code));
    const chineseBase = base && /[\u4e00-\u9fff]/.test(base) ? base.replace(/[。.!！]+$/, '') + '。' : '';
    return { text: hit ? hit.text : chineseBase || '页面加载失败，请检查网络连接或稍后重试。', code, raw: rawText, fromCode: true };
  }
  if (base && /[\u4e00-\u9fff]/.test(base)) {
    return { text: base.replace(/[。.!！]+$/, '') + '。', code: '', raw: rawText, fromCode: false };
  }
  return { text: '页面加载时遇到问题，请检查网络连接或稍后重试。', code: '', raw: rawText || '未知错误', fromCode: false };
}

/* ------------------------------- 标签图标 ------------------------------- */

function TabFavicon({ tab }: { tab: TabInfo }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [tab.favicon, tab.url]);

  if (tab.loading) {
    return <RotateCw size={13.5} strokeWidth={2.5} className="tab__spinner" aria-hidden="true" />;
  }
  const src = tab.favicon && /^(https?:\/\/|data:image\/)/i.test(tab.favicon) ? tab.favicon : '';
  if (src && !failed) {
    return <img className="tab__favicon" src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
  }
  return <Globe size={15} strokeWidth={1.85} className="tab__favicon tab__favicon--fallback" aria-hidden="true" />;
}

/* ------------------------------- 主组件 ------------------------------- */

function BrowserChrome() {
  const [state, setState] = useState<BrowserState | null>(null);
  const [profile, setProfile] = useState<BrowserInitData['profile'] | null>(null);
  const [searchEngine, setSearchEngine] = useState<SearchEngine>('bing');
  const [fatal, setFatal] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [scrollState, setScrollState] = useState({ left: false, right: false });

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());
  const focusOmniboxRef = useRef<() => void>(() => undefined);
  const blankDragRef = useRef<{ pointerId: number; startX: number; startY: number; winX: number; winY: number; lastX: number; lastY: number; moved: boolean } | null>(null);
  const lastDragEndRef = useRef(0);

  const tabs = state?.tabs ?? [];
  const activeTabId = state?.activeTabId ?? '';
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs.find((tab) => tab.active) ?? tabs[0];
  const displayValue = activeTab && !activeTab.isNewTab ? activeTab.displayUrl || '' : '';
  const displayRef = useRef(displayValue);
  displayRef.current = displayValue;

  const loading = Boolean(activeTab?.loading);
  const blockedCount = state?.blockedCount ?? 0;
  const canGoBack = Boolean(state?.canGoBack);
  const canGoForward = Boolean(state?.canGoForward);
  const resolvedTheme = state?.resolvedTheme ?? 'dark';
  const engineLabel = ENGINE_LABELS[searchEngine];
  const draftIntent = editing && draft.trim() ? classifyInput(draft) : null;

  /* ---------- 主题 ---------- */
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  /* ---------- 初始化 + 订阅 ---------- */
  useEffect(() => {
    const bridge = window.vela?.browser;
    if (!bridge) {
      setFatal('未检测到 Vela 运行环境，请从应用内重新打开此窗口。');
      return undefined;
    }
    let alive = true;
    let offState: (() => void) | undefined;
    let offFocus: (() => void) | undefined;
    try {
      offState = bridge.onState((next) => {
        if (!alive) return;
        setState(next);
      });
      offFocus = bridge.onFocusOmnibox(() => {
        if (alive) focusOmniboxRef.current();
      });
    } catch (error) {
      console.warn('[vela] 订阅浏览器状态失败', error);
    }
    bridge.init().then((data) => {
      if (!alive) return;
      setProfile(data.profile);
      setSearchEngine(normalizeEngine(data.searchEngine));
      setState((prev) => prev ?? {
        tabs: data.tabs,
        activeTabId: data.activeTabId,
        theme: data.theme,
        resolvedTheme: data.resolvedTheme,
        blockedCount: data.blockedCount,
        canGoBack: false,
        canGoForward: false
      });
    }).catch((error) => {
      console.warn('[vela] 初始化浏览器界面失败', error);
      if (alive) setFatal('无法初始化浏览器界面，请关闭窗口后重试。');
    });
    return () => {
      alive = false;
      try { offState?.(); } catch { /* ignore */ }
      try { offFocus?.(); } catch { /* ignore */ }
    };
  }, []);

  /* ---------- 地址栏：聚焦选中 ---------- */
  focusOmniboxRef.current = () => {
    const el = inputRef.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus();
      el.select();
    } else {
      setDraft(displayRef.current);
      setEditing(true);
    }
    // 等 React 把受控值恢复为当前地址后再全选，避免光标停在旧草稿末尾
    window.requestAnimationFrame(() => {
      const current = inputRef.current;
      if (current && document.activeElement === current) current.select();
    });
  };

  /* ---------- 切换标签时退出编辑 ---------- */
  useEffect(() => {
    setEditing(false);
    setDraft('');
    const el = inputRef.current;
    if (el && document.activeElement === el) el.blur();
  }, [activeTabId]);

  /* ---------- 窗口标题与主进程保持一致 ---------- */
  useEffect(() => {
    if (!profile) return;
    const pageTitle = activeTab && !activeTab.isNewTab && !activeTab.isDiagnostic && activeTab.title ? activeTab.title : '新标签页';
    document.title = pageTitle + ' — ' + profile.name + ' · Vela';
  }, [activeTab?.title, activeTab?.isNewTab, activeTab?.isDiagnostic, profile?.name]);

  /* ---------- 标签滚动 ---------- */
  const updateScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max - el.scrollLeft > 2;
    setScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    updateScroll();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(updateScroll);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScroll, tabs.length]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (!activeTabId) return;
    const el = tabRefs.current.get(activeTabId);
    if (!el) return;
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    } catch {
      el.scrollIntoView();
    }
  }, [activeTabId, tabs.length]);

  /* ---------- 交互回调 ---------- */
  const activateTab = useCallback((id: string) => {
    run(() => window.vela.browser.activateTab(id));
  }, []);

  const closeTab = useCallback((id: string) => {
    run(() => window.vela.browser.closeTab(id));
  }, []);

  const newTab = useCallback(() => {
    run(() => window.vela.browser.newTab());
  }, []);

  const openMenu = useCallback(() => {
    run(() => window.vela.browser.showMenu());
  }, []);

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, tab: TabInfo, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (tab.id !== activeTabId) activateTab(tab.id);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      if (tabs.length < 2) return;
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + step + tabs.length) % tabs.length];
      if (next) activateTab(next.id);
    }
  };

  const handleStripDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (performance.now() - lastDragEndRef.current < 450) return;
    const target = event.target as Element | null;
    if (target && typeof target.closest === 'function' && target.closest('[data-tab-interactive]')) return;
    newTab();
  };

  /*
   * 空白区域拖动窗口：
   * macOS 的原生拖拽区域会吞掉双击事件并触发系统「缩放」，导致空白处双击无法新建标签页。
   * 因此这里让空白区域保持 no-drag，由指针事件配合 window.moveTo 实现拖动，
   * 双击事件则照常冒泡到标签栏并打开新标签页（左侧红绿灯区域仍使用原生 drag）。
   */
  const handleBlankPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    blankDragRef.current = {
      pointerId: event.pointerId,
      startX: event.screenX,
      startY: event.screenY,
      winX: window.screenX,
      winY: window.screenY,
      lastX: window.screenX,
      lastY: window.screenY,
      moved: false
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  };

  const handleBlankPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = blankDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.screenX - drag.startX;
    const dy = event.screenY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      document.documentElement.dataset.dragging = 'true';
    }
    const nextX = Math.round(drag.winX + dx);
    const nextY = Math.round(drag.winY + dy);
    if (nextX === drag.lastX && nextY === drag.lastY) return;
    drag.lastX = nextX;
    drag.lastY = nextY;
    try { window.moveTo(nextX, nextY); } catch { /* ignore */ }
  };

  const handleBlankPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = blankDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    blankDragRef.current = null;
    if (drag.moved) {
      lastDragEndRef.current = performance.now();
      delete document.documentElement.dataset.dragging;
    }
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
  };

  const handleFocus = () => {
    setDraft(displayRef.current);
    setEditing(true);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el && document.activeElement === el) el.select();
    });
  };

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    setEditing(false);
    setDraft('');
    event.currentTarget.scrollLeft = 0;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const value = draft.trim();
      setEditing(false);
      setDraft('');
      event.currentTarget.blur();
      if (value) run(() => window.vela.browser.navigate(value));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setEditing(false);
      setDraft('');
      event.currentTarget.blur();
    }
  };

  const handleReload = () => {
    if (activeTab?.loading) run(() => window.vela.browser.stop());
    else run(() => window.vela.browser.reload(false));
  };

  /* ---------- 地址栏状态图标 ---------- */
  let omniIcon: ReactNode;
  let omniTone = 'neutral';
  let omniLabel = '地址栏';
  const activeUrl = activeTab?.url ?? '';
  if (draftIntent) {
    if (draftIntent.kind === 'url') {
      const secure = draftIntent.url.startsWith('https://');
      omniIcon = secure ? <Lock size={14.5} strokeWidth={2.15} /> : <CircleAlert size={16} strokeWidth={2} />;
      omniTone = secure ? 'secure' : 'insecure';
      omniLabel = secure ? '安全连接（HTTPS）' : '连接未加密（HTTP）';
    } else {
      omniIcon = <Search size={15.5} strokeWidth={2.2} />;
      omniTone = 'neutral';
      omniLabel = '使用 ' + engineLabel + ' 搜索';
    }
  } else if (activeTab?.error) {
    omniIcon = <TriangleAlert size={15.5} strokeWidth={2.05} />;
    omniTone = 'error';
    omniLabel = '页面加载失败';
  } else if (activeTab?.isNewTab) {
    omniIcon = <Sparkles size={15.5} strokeWidth={2.05} />;
    omniTone = 'newtab';
    omniLabel = '新标签页';
  } else if (activeTab?.isDiagnostic) {
    omniIcon = <ShieldCheck size={16} strokeWidth={2.05} />;
    omniTone = 'diagnostic';
    omniLabel = '环境自检';
  } else if (/^https:\/\//i.test(activeUrl)) {
    omniIcon = <Lock size={14.5} strokeWidth={2.15} />;
    omniTone = 'secure';
    omniLabel = '安全连接（HTTPS）';
  } else if (/^http:\/\//i.test(activeUrl)) {
    omniIcon = <CircleAlert size={16} strokeWidth={2} />;
    omniTone = 'insecure';
    omniLabel = '连接未加密（HTTP）';
  } else {
    omniIcon = <Globe size={15.5} strokeWidth={1.95} />;
    omniTone = 'neutral';
    omniLabel = activeTab ? '网页' : '地址栏';
  }

  const omniHint = draftIntent ? (draftIntent.kind === 'url' ? '访问' : engineLabel + ' 搜索') : '';
  const errorView = activeTab?.error ? describeLoadError(activeTab.error) : null;

  return (
    <div className="chrome" data-ready={state ? 'true' : 'false'}>
      <div className="chrome__top" onDoubleClick={handleStripDoubleClick}>
        <div
          ref={scrollerRef}
          className={'tabscroll' + (scrollState.left ? ' can-left' : '') + (scrollState.right ? ' can-right' : '')}
          onScroll={updateScroll}
        >
          <div className="tabscroll__track" role="tablist" aria-label="标签页">
            {tabs.map((tab, index) => {
              const isActive = tab.id === (activeTab?.id ?? activeTabId);
              const label = tabLabel(tab);
              const tooltip = label + (tab.displayUrl && tab.displayUrl !== label && !tab.isNewTab ? '\n' + tab.displayUrl : '');
              return (
                <div
                  key={tab.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(tab.id, el);
                    else tabRefs.current.delete(tab.id);
                  }}
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  data-tab-interactive="true"
                  data-tab-id={tab.id}
                  className={'tab' + (isActive ? ' is-active' : '') + (tab.loading ? ' is-loading' : '') + (tab.error ? ' is-error' : '')}
                  title={tooltip}
                  onClick={() => { if (!isActive) activateTab(tab.id); }}
                  onAuxClick={(event) => { if (event.button === 1) { event.preventDefault(); closeTab(tab.id); } }}
                  onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
                  onKeyDown={(event) => handleTabKeyDown(event, tab, index)}
                  onDoubleClick={(event) => event.stopPropagation()}
                >
                  {isActive && <span className="tab__bg" aria-hidden="true" />}
                  <span className="tab__icon" aria-hidden="true"><TabFavicon tab={tab} /></span>
                  <span className="tab__title">{label}</span>
                  <button
                    type="button"
                    className="tab__close"
                    aria-label={'关闭标签页：' + label}
                    title="关闭标签页"
                    onClick={(event) => { event.stopPropagation(); closeTab(tab.id); }}
                    onAuxClick={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => event.stopPropagation()}
                  >
                    <X size={12.5} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <button type="button" className="tab-add" data-tab-interactive="true" aria-label="新建标签页" title="新建标签页" onClick={newTab}>
          <Plus size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <div
          className="chrome__blank"
          aria-hidden="true"
          onPointerDown={handleBlankPointerDown}
          onPointerMove={handleBlankPointerMove}
          onPointerUp={handleBlankPointerEnd}
          onPointerCancel={handleBlankPointerEnd}
          onLostPointerCapture={handleBlankPointerEnd}
        />
        {profile && (
          <div className="env-chip" data-tab-interactive="true" title={'当前环境：' + profile.name}>
            <ShieldCheck size={12.5} strokeWidth={2.05} aria-hidden="true" />
            <span className="env-chip__name">{profile.name}</span>
          </div>
        )}
      </div>

      <div className="toolbar">
        <div className="toolbar__nav" role="group" aria-label="页面导航">
          <button type="button" className="tool-btn" aria-label="后退" title="后退" disabled={!canGoBack} onClick={() => run(() => window.vela.browser.back())}>
            <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="tool-btn" aria-label="前进" title="前进" disabled={!canGoForward} onClick={() => run(() => window.vela.browser.forward())}>
            <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={'tool-btn' + (loading ? ' tool-btn--stop' : '')}
            aria-label={loading ? '停止加载' : '重新加载'}
            title={loading ? '停止加载' : '重新加载'}
            disabled={!activeTab}
            onClick={handleReload}
          >
            {loading ? <X size={16.5} strokeWidth={2.3} aria-hidden="true" /> : <RotateCw size={16} strokeWidth={2.1} aria-hidden="true" />}
          </button>
          <button type="button" className="tool-btn" aria-label="主页" title="返回新标签页" disabled={!activeTab || activeTab.isNewTab} onClick={() => run(() => window.vela.browser.home())}>
            <Home size={16.5} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className={'omnibox' + (editing ? ' is-editing' : '')} data-tone={omniTone}>
          <span className={'omnibox__icon omnibox__icon--' + omniTone} title={omniLabel} aria-hidden="true">{omniIcon}</span>
          <input
            ref={inputRef}
            className="omnibox__input"
            type="text"
            value={editing ? draft : displayValue}
            onChange={(event) => { setEditing(true); setDraft(event.target.value); }}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            placeholder="搜索或输入网址"
            aria-label="地址栏：搜索或输入网址"
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            enterKeyHint="go"
            disabled={!state}
          />
          {omniHint && (
            <span className="omnibox__hint" aria-hidden="true">
              <CornerDownLeft size={12} strokeWidth={2.1} />
              {omniHint}
            </span>
          )}
        </div>

        <div className="toolbar__actions">
          <AnimatePresence initial={false}>
            {blockedCount > 0 && (
              <motion.div
                key="blocked"
                className="blocked"
                role="status"
                aria-live="polite"
                title={'已拦截追踪器：共 ' + blockedCount + ' 个'}
                initial={{ opacity: 0, scale: 0.86 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.86 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                <Shield size={13.5} strokeWidth={2.1} aria-hidden="true" />
                <motion.span
                  key={blockedCount}
                  className="blocked__count"
                  initial={{ y: -6, opacity: 0.3 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                >
                  {blockedCount > 9999 ? '9999+' : blockedCount}
                </motion.span>
              </motion.div>
            )}
          </AnimatePresence>
          <button
            type="button"
            className="fp-pill"
            onClick={openMenu}
            aria-haspopup="menu"
            aria-label="当前环境指纹已保护，打开环境菜单"
            title={'当前环境指纹已保护' + (profile ? ' · ' + profile.name : '') + '，点击打开环境菜单'}
          >
            <ShieldCheck size={15.5} strokeWidth={2.1} aria-hidden="true" />
            <span className="fp-pill__label">指纹已保护</span>
            <span className="fp-pill__dot" aria-hidden="true" />
          </button>
          <button type="button" className="tool-btn" onClick={openMenu} aria-haspopup="menu" aria-label="更多操作" title="更多操作">
            <MoreHorizontal size={19} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading && !activeTab?.error && (
        <div className="chrome__progress" role="progressbar" aria-label="正在加载页面"><span /></div>
      )}

      {!state && fatal && (
        <section className="error" role="alert">
          <div className="error__inner">
            <div className="error__card">
              <div className="error__orb" aria-hidden="true"><TriangleAlert size={34} strokeWidth={1.7} /></div>
              <h1 className="error__title">界面暂时不可用</h1>
              <p className="error__desc">{fatal}</p>
            </div>
          </div>
        </section>
      )}

      <AnimatePresence>
        {activeTab?.error && errorView && (
          <motion.section
            key={activeTab.id + ':' + activeTab.error}
            className="error"
            role="alert"
            aria-live="assertive"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <div className="error__inner">
              <motion.div
                className="error__card"
                initial={{ opacity: 0, y: 18, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="error__orb" aria-hidden="true"><WifiOff size={34} strokeWidth={1.7} /></div>
                <span className="error__eyebrow"><span className="error__eyebrow-dot" aria-hidden="true" />页面加载失败</span>
                <h1 className="error__title">无法访问此页面</h1>
                <p className="error__desc">{errorView.text}</p>
                <div className="error__url" title={activeTab.displayUrl || activeTab.url}>
                  <Globe size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{activeTab.displayUrl || activeTab.url || '未知地址'}</span>
                </div>
                <p className="error__code">
                  {errorView.fromCode ? '错误代码' : '错误信息'}
                  <span className="error__code-sep" aria-hidden="true">·</span>
                  <code>{errorView.fromCode ? errorView.code : errorView.raw}</code>
                </p>
                <div className="error__actions">
                  <button type="button" className="err-btn err-btn--primary" onClick={() => run(() => window.vela.browser.reload(false))}>
                    <RotateCw size={15.5} strokeWidth={2.3} aria-hidden="true" />重新加载
                  </button>
                  <button type="button" className="err-btn err-btn--ghost" onClick={newTab}>
                    <Sparkles size={15.5} strokeWidth={2.1} aria-hidden="true" />返回新标签页
                  </button>
                </div>
                <div className="error__brand">
                  <VelaMark size={17} />
                  <span>环境「{profile?.name ?? '当前环境'}」的指纹与数据保持隔离</span>
                </div>
              </motion.div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<BrowserChrome />);
