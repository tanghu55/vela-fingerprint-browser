import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, CornerDownLeft, Search, ShieldCheck, PawPrint, Bird, Waves, Square } from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './newtab.css';
import type { SearchEngine } from '../shared/types';
import { classifyInput, ENGINE_LABELS, ENGINE_MARKS, ENGINE_VALUES, hostOfUrl, normalizeEngine, resolveInput } from './browser/navigation';
import { themeColors } from '../shared/presets';
import { VelaMark } from './browser/VelaMark';

/* ------------------------------ 页面参数与主题 ------------------------------ */

const params = new URLSearchParams(window.location.search);
const ENV_NAME = (params.get('name') ?? '').trim() || '默认环境';
const THEME: 'dark' | 'light' = params.get('theme') === 'light' ? 'light' : 'dark';
const INITIAL_ENGINE: SearchEngine = normalizeEngine(params.get('engine'));
document.documentElement.dataset.theme = THEME;

const EASE: [number, number, number, number] = [0.22, 1, 36 / 100, 1];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const PALETTE = themeColors(params.get('color') || 'aurora');

// 曲线固定在下半屏，保持文字区域干净。没有计时动画或外部壁纸请求。
const wallpaper = (
  <svg className="tide" viewBox="0 0 1440 500" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="wave-edge" x1="0" x2="1">
        <stop stopColor={PALETTE.from} />
        <stop offset=".35" stopColor={PALETTE.via} stopOpacity=".17" />
        <stop offset=".7" stopColor={PALETTE.to} stopOpacity=".48" />
        <stop offset="1" stopColor={PALETTE.from} />
      </linearGradient>
      <linearGradient id="wave-depth" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor={PALETTE.via} stopOpacity=".33" />
        <stop offset="1" stopColor={PALETTE.to} stopOpacity="0" />
      </linearGradient>
    </defs>
    <path d="M0 130C480 560 896 468 1440 95V500H0Z" fill="url(#wave-depth)" />
    <g fill="none" stroke="url(#wave-edge)" strokeWidth=".8">
      {Array.from({ length: 42 }, (_, i) => (
        <path key={i} opacity={0.68 - i * .013} d={
          'M0 ' + (130+i*6) + ' C' + (480-i*6) + ' ' + (560+i*3) +
          ' ' + (896+i*4) + ' ' + (468-i*5) + ' 1440 ' + (95+i*9)
        } />
      ))}
    </g>
  </svg>
);

interface QuickSite {
  key: string;
  name: string;
  host: string;
  href: string;
  icon: ReactNode;
}

const SITES: QuickSite[] = [
  { key: 'github', name: 'GitHub', host: 'github.com', href: 'https://github.com/', icon: (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <path d="M5 8Q4 5 5 3l4 2q3-1 6 0l4-2q1 2 0 5c3 5 0 9-5 9q1 1 1 3v2H9v-2q-4 1-5-2l-2-2q2-1 4 2 1 1 3 0l1-1C5 17 2 13 5 8Z" />
    </svg>
  ) },
  { key: 'bing', name: 'Bing', host: 'bing.com', href: 'https://www.bing.com/', icon: (
    <svg width="25" height="25" viewBox="0 0 24 24" fill="currentColor"><path d="m5 1 5 2v14l6-4-4-2-1-4 9 4v5l-11 7-4-3Z" /></svg>
  ) },
  { key: 'baidu', name: '百度', host: 'baidu.com', href: 'https://www.baidu.com/', icon: <PawPrint size={24} fill="currentColor" strokeWidth={1.2} /> },
  { key: 'zhihu', name: '知乎', host: 'zhihu.com', href: 'https://www.zhihu.com/', icon: '知' },
  { key: 'bilibili', name: '哔哩哔哩', host: 'bilibili.com', href: 'https://www.bilibili.com/', icon: (
    <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
      <path d="m7 3 3 3m7-3-3 3" /><rect x="2" y="7" width="20" height="14" rx="4"/><path d="M8 12v3m8-3v3"/>
    </svg>
  ) },
  { key: 'youtube', name: 'YouTube', host: 'youtube.com', href: 'https://www.youtube.com/', icon: (
    <svg width="26" height="26" viewBox="0 0 26 26"><rect x="0" y="4" width="26" height="18" rx="5.5" fill="#f33242"/><path d="m10.6 9 7 4-7 4Z" fill="white"/></svg>
  ) },
  { key: 'x', name: 'X', host: 'x.com', href: 'https://x.com/', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 2h5l13 20h-5Zm17 0-6.9 8.1M3 22l7.5-8.9"/></svg>
  ) },
  { key: 'duckduckgo', name: 'DuckDuckGo', host: 'duckduckgo.com', href: 'https://duckduckgo.com/', icon: <Bird size={25} /> }
];

/* --------------------------------- 组件 --------------------------------- */

const SIMPLE_KEY = 'vela.start.plain';
function readPlain() {
  try { return localStorage.getItem(SIMPLE_KEY) === '1'; } catch { return false; }
}

function NewTabPage() {
  const [plain, setPlain] = useState(readPlain);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SIMPLE_KEY || event.key === null) setPlain(readPlain());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function togglePlain() {
    setPlain(!plain);
    try { localStorage.setItem(SIMPLE_KEY, plain ? '0' : '1'); } catch { /* 仅作用于此标签 */ }
  }

  const reduce = useReducedMotion();
  const [query, setQuery] = useState('');
  const [engine, setEngine] = useState<SearchEngine>(INITIAL_ENGINE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuIndex, setMenuIndex] = useState(() => Math.max(0, ENGINE_VALUES.indexOf(INITIAL_ENGINE)));
  const [now, setNow] = useState(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<HTMLDivElement>(null);
  const engineMenuId = useId();

  const trimmed = query.trim();
  const intent = trimmed ? classifyInput(trimmed) : null;
  const engineLabel = ENGINE_LABELS[engine];
  let hintText = '';
  if (intent?.kind === 'url') hintText = '访问 ' + hostOfUrl(intent.url);
  else if (intent?.kind === 'search') hintText = '使用 ' + engineLabel + ' 搜索';

  const rise = (delay: number, y = 16) =>
    reduce
      ? { initial: false as const }
      : { initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.32, delay, ease: EASE } };

  /* 自动聚焦；窗口重新获得焦点且没有选中任何控件时，把光标交还给搜索框 */
  useEffect(() => {
    const focusInput = () => {
      const el = inputRef.current;
      if (el && !document.hidden) el.focus({ preventScroll: true });
    };
    focusInput();
    const onWindowFocus = () => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) focusInput();
    };
    window.addEventListener('focus', onWindowFocus);
    return () => window.removeEventListener('focus', onWindowFocus);
  }, []);

  /* 时钟：每 15 秒刷新一次，足够让分钟与问候语保持准确 */
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  /* 搜索引擎菜单：点击外部或按 Esc 关闭 */
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const root = engineRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const focusInput = () => window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));

  const chooseEngine = (value: SearchEngine) => {
    setEngine(value);
    setMenuIndex(Math.max(0, ENGINE_VALUES.indexOf(value)));
    setMenuOpen(false);
    focusInput();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMenuOpen(false);
    const target = resolveInput(query, engine);
    if (!target) {
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    window.location.assign(target);
  };

  const handleEngineKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = Math.max(0, ENGINE_VALUES.indexOf(engine));
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = menuOpen
        ? (menuIndex + delta + ENGINE_VALUES.length) % ENGINE_VALUES.length
        : currentIndex;
      setMenuIndex(nextIndex);
      setMenuOpen(true);
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && menuOpen) {
      event.preventDefault();
      chooseEngine(ENGINE_VALUES[menuIndex]);
      return;
    }
    if ((event.key === 'Home' || event.key === 'End') && menuOpen) {
      event.preventDefault();
      setMenuIndex(event.key === 'Home' ? 0 : ENGINE_VALUES.length - 1);
      return;
    }
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      setMenuOpen(false);
      focusInput();
    }
  };

  const dateText = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEKDAYS[now.getDay()];
  const timeText = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

  return (
    <div className={plain ? 'nt nt--plain' : 'nt'} style={{ '--hue-a': PALETTE.via, '--hue-b': PALETTE.to } as React.CSSProperties}>
      {!plain && wallpaper}
      <header className="nt__top">
        <div className="nt__brand"><VelaMark size={31} />Vela</div>
        <button type="button" className="nt__appearance" onClick={togglePlain}
          title={plain ? '切换到流光背景' : '切换到纯色背景'}>
          {plain ? <Waves size={15}/> : <Square size={14}/>}
          {plain ? '流光背景' : '纯色背景'}
        </button>
      </header>
      <main className="nt__main">
        <motion.section className="nt__time" {...rise(0, 6)}>
          <h1>{timeText}</h1>
          <p>{dateText}</p>
        </motion.section>

        <motion.form className="search" role="search" onSubmit={handleSubmit} {...rise(0.04, 8)}>
          <Search className="search__icon" size={21} strokeWidth={2.05} aria-hidden="true" />
          <input
            ref={inputRef}
            className="search__input"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索，或输入网址"
            aria-label="搜索，或输入网址"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <div className="engine" ref={engineRef}>
            <button
              type="button"
              className={'engine-btn' + (menuOpen ? ' is-open' : '')}
              onClick={() => setMenuOpen((open) => !open)}
              onKeyDown={handleEngineKeyDown}
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? engineMenuId : undefined}
              aria-activedescendant={menuOpen ? engineMenuId + '-' + menuIndex : undefined}
              aria-label={'搜索引擎：' + engineLabel + '，点击切换'}
              title={'切换搜索引擎（当前：' + engineLabel + '）'}
            >
              <span className={'engine-btn__mark engine-mark--' + engine} aria-hidden="true">{ENGINE_MARKS[engine]}</span>
              <span className="engine-btn__name">{engineLabel}</span>
              <ChevronDown size={14} strokeWidth={2.2} className="engine-btn__chevron" aria-hidden="true" />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.ul
                  className="engine-menu"
                  role="listbox"
                  id={engineMenuId}
                  aria-label="选择搜索引擎"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                >
                  {ENGINE_VALUES.map((value) => {
                    const selected = value === engine;
                    return (
                      <li key={value} role="presentation">
                        <button
                          type="button"
                          role="option"
                          id={engineMenuId + '-' + ENGINE_VALUES.indexOf(value)}
                          aria-selected={selected}
                          data-keyboard={ENGINE_VALUES.indexOf(value) === menuIndex ? 'true' : undefined}
                          className={'engine-option' + (selected ? ' is-active' : '') + (ENGINE_VALUES.indexOf(value) === menuIndex ? ' is-keyboard' : '')}
                          onClick={() => chooseEngine(value)}
                        >
                          <span className={'engine-option__mark engine-mark--' + value} aria-hidden="true">{ENGINE_MARKS[value]}</span>
                          <span className="engine-option__name">{ENGINE_LABELS[value]}</span>
                          {selected && <Check size={14} strokeWidth={2.5} className="engine-option__check" aria-hidden="true" />}
                        </button>
                      </li>
                    );
                  })}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
          <motion.button
            type="submit"
            className="search__go"
            disabled={!trimmed}
            aria-label={intent?.kind === 'url' ? '访问网址' : '搜索'}
            title="按 Enter 搜索或访问"
            whileTap={reduce ? undefined : { scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 520, damping: 26 }}
          >
            <ArrowRight size={19} strokeWidth={2.3} aria-hidden="true" />
          </motion.button>
        </motion.form>

        <div className="search-hint" aria-live="polite">
          {intent && <CornerDownLeft size={12} strokeWidth={2.15} aria-hidden="true" />}
          <span key={hintText} className="search-hint__text">{hintText}</span>
        </div>

        <motion.nav className="sites" aria-label="常用站点" {...rise(0.08, 8)}>
          {SITES.map(site => (
            <a key={site.key} className={'site site--' + site.key} href={site.href}
               rel="noreferrer" title={site.host} draggable={false}>
              <span className="site__tile" aria-hidden="true">{site.icon}</span>
              <span className="site__name">{site.name}</span>
            </a>
          ))}
        </motion.nav>
      </main>
      <footer className="nt__foot">
        <ShieldCheck size={15} aria-hidden="true" />
        <span title={ENV_NAME}>{ENV_NAME}</span> · 独立存储
      </footer>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<NewTabPage />);
