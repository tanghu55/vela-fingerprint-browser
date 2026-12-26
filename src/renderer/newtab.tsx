import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, CornerDownLeft, Search, ShieldCheck } from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './newtab.css';
import type { SearchEngine } from '../shared/types';
import { classifyInput, ENGINE_LABELS, ENGINE_MARKS, ENGINE_VALUES, hostOfUrl, normalizeEngine, resolveInput } from './browser/navigation';
import { VelaMark } from './browser/VelaMark';

/* ------------------------------ 页面参数与主题 ------------------------------ */

const params = new URLSearchParams(window.location.search);
const ENV_NAME = (params.get('name') ?? '').trim() || '默认环境';
const THEME: 'dark' | 'light' = params.get('theme') === 'light' ? 'light' : 'dark';
const INITIAL_ENGINE: SearchEngine = normalizeEngine(params.get('engine'));
document.documentElement.dataset.theme = THEME;

const EASE: [number, number, number, number] = [0.22, 1, 36 / 100, 1];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function greetingFor(hour: number): string {
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

interface QuickSite {
  key: string;
  name: string;
  host: string;
  href: string;
  letter: string;
}

const SITES: QuickSite[] = [
  { key: 'github', name: 'GitHub', host: 'github.com', href: 'https://github.com/', letter: 'G' },
  { key: 'bing', name: 'Bing', host: 'bing.com', href: 'https://www.bing.com/', letter: 'b' },
  { key: 'baidu', name: '百度', host: 'baidu.com', href: 'https://www.baidu.com/', letter: '百' },
  { key: 'zhihu', name: '知乎', host: 'zhihu.com', href: 'https://www.zhihu.com/', letter: '知' },
  { key: 'bilibili', name: '哔哩哔哩', host: 'bilibili.com', href: 'https://www.bilibili.com/', letter: '哔' },
  { key: 'youtube', name: 'YouTube', host: 'youtube.com', href: 'https://www.youtube.com/', letter: 'Y' },
  { key: 'x', name: 'X', host: 'x.com', href: 'https://x.com/', letter: 'X' },
  { key: 'duckduckgo', name: 'DuckDuckGo', host: 'duckduckgo.com', href: 'https://duckduckgo.com/', letter: 'D' }
];

/* --------------------------------- 组件 --------------------------------- */

function NewTabPage() {
  const reduce = useReducedMotion();
  const [query, setQuery] = useState('');
  const [engine, setEngine] = useState<SearchEngine>(INITIAL_ENGINE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const intent = trimmed ? classifyInput(trimmed) : null;
  const engineLabel = ENGINE_LABELS[engine];
  let hintText = '输入关键词搜索，或直接输入完整网址';
  if (intent?.kind === 'url') hintText = '访问 ' + hostOfUrl(intent.url);
  else if (intent?.kind === 'search') hintText = '使用 ' + engineLabel + ' 搜索';

  const rise = (delay: number, y = 16) =>
    reduce
      ? { initial: false as const }
      : { initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.62, delay, ease: EASE } };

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
    if (event.key === 'ArrowDown' && !menuOpen) {
      event.preventDefault();
      setMenuOpen(true);
    }
  };

  const hour = now.getHours();
  const greeting = greetingFor(hour);
  const dateText = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEKDAYS[now.getDay()];
  const timeText = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

  return (
    <div className="nt">
      <div className="nt__bg" aria-hidden="true">
        <span className="nt__aurora nt__aurora--a" />
        <span className="nt__aurora nt__aurora--b" />
        <span className="nt__aurora nt__aurora--c" />
        <span className="nt__horizon" />
        <span className="nt__grid" />
        <span className="nt__grain" />
      </div>

      <motion.header className="nt__top" {...rise(0, -8)}>
        <div className="nt__brand">
          <VelaMark size={30} className="nt__logo" />
          <span className="nt__wordmark">Vela<span className="nt__wordmark-dot">.</span></span>
          <span className="nt__tagline">星帆指纹浏览器</span>
          <span className="env-pill" title={'安全空间：' + ENV_NAME}>
            <span className="env-pill__dot" aria-hidden="true" />
            <span className="env-pill__label">安全空间</span>
            <span className="env-pill__sep" aria-hidden="true">·</span>
            <span className="env-pill__name">{ENV_NAME}</span>
          </span>
        </div>
        <div className="nt__clock" aria-label={'当前时间 ' + dateText + ' ' + timeText}>
          <span className="nt__clock-date">{dateText}</span>
          <span className="nt__clock-sep" aria-hidden="true" />
          <span className="nt__clock-time">{timeText}</span>
        </div>
      </motion.header>

      <main className="nt__main">
        <motion.section className="hero" {...rise(0.06)}>
          <h1 className="hero__title">{greeting}<span className="hero__dot">.</span></h1>
          <p className="hero__sub">在独立、干净的空间里，开始今天的浏览。</p>
        </motion.section>

        <motion.form className="search" role="search" onSubmit={handleSubmit} {...rise(0.14, 18)}>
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
                          aria-selected={selected}
                          className={'engine-option' + (selected ? ' is-active' : '')}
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

        <motion.section className="sites" aria-label="常用站点" {...rise(0.26)}>
          <div className="sites__head">
            <span className="sites__label"><span className="sites__tick" aria-hidden="true" />常用站点</span>
            <span className="sites__meta">轻点直达</span>
          </div>
          <div className="sites__grid">
            {SITES.map((site, index) => (
              <motion.a
                key={site.key}
                className={'site site--' + site.key}
                href={site.href}
                rel="noreferrer"
                draggable={false}
                initial={reduce ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduce ? undefined : { duration: 0.5, delay: 0.32 + index * 0.035, ease: EASE }}
              >
                <span className={'site__tile site__tile--' + site.key} aria-hidden="true">{site.letter}</span>
                <span className="site__text">
                  <span className="site__name">{site.name}</span>
                  <span className="site__host">{site.host}</span>
                </span>
                <ArrowUpRight size={15} strokeWidth={2.1} className="site__arrow" aria-hidden="true" />
              </motion.a>
            ))}
          </div>
        </motion.section>
      </main>

      <motion.footer className="nt__foot" {...rise(0.4)}>
        <span className="nt__foot-item"><ShieldCheck size={13.5} strokeWidth={2.05} aria-hidden="true" />此窗口的 Cookie 与本地存储仅属于当前环境</span>
        <span className="nt__foot-sep" aria-hidden="true" />
        <span className="nt__foot-item nt__foot-item--brand"><VelaMark size={14} className="nt__foot-mark" />由 Vela 提供隔离保护</span>
      </motion.footer>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<NewTabPage />);
