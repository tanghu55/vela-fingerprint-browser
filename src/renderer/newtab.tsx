import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, CornerDownLeft, Search, ShieldCheck, PawPrint, Bird, Waves, Square } from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './newtab.css';
import type { SearchEngine } from '../shared/types';
import { classifyInput, ENGINE_LABELS, ENGINE_MARKS, ENGINE_VALUES, hostOfUrl, normalizeEngine, resolveInput } from './browser/navigation';
import { OS_SHORT, themeColors } from '../shared/presets';

/* ------------------------------ 页面参数与主题 ------------------------------ */

const params = new URLSearchParams(window.location.search);
const ENV_NAME = (params.get('name') ?? '').trim() || '默认空间';
const THEME: 'dark' | 'light' = params.get('theme') === 'light' ? 'light' : 'dark';
const INITIAL_ENGINE: SearchEngine = normalizeEngine(params.get('engine'));
document.documentElement.dataset.theme = THEME;

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const PALETTE = themeColors(params.get('color') || 'aurora');
const ENV_OS = params.get('os') || 'windows';
const ENV_TZ = params.get('tz') || 'Asia/Shanghai';
const ENV_WEBRTC = params.get('webrtc') || 'proxy';
const ENV_PROXY = params.get('proxy') === '1';
const ENV_SEED = (params.get('seed') || '').toUpperCase();
const ENV_CHROME = params.get('chrome') || '156.0.0.0';

function timezoneCity(zone: string): string {
  const city = zone.split('/').pop() || zone;
  return city.replace(/_/g, ' ');
}

function webrtcLabel(mode: string): string {
  if (mode === 'disabled') return '已禁用';
  if (mode === 'proxy') return '仅代理';
  return '真实';
}

function LaunchSigil() {
  return (
    <span className="lp-sigil" style={{ background: 'linear-gradient(140deg, ' + PALETTE.from + ' 0%, ' + PALETTE.via + ' 50%, ' + PALETTE.to + ' 100%)' }} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="5.6" stroke="#07110a" strokeWidth="1.7" />
        <path d="M12 3.4v3.2M12 17.4v3.2M3.4 12h3.2M17.4 12h3.2" stroke="#07110a" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="12" r="1.7" fill="#07110a" />
      </svg>
    </span>
  );
}

// Soft orbit lines behind the launchpad; no network requests and no heavy filters.
const orbitWallpaper = (
  <svg className="orbit-bg" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="lp-glow-a" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#4de2cf" stopOpacity=".16" /><stop offset="1" stopColor="#4de2cf" stopOpacity="0" /></radialGradient>
      <radialGradient id="lp-glow-b" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor={PALETTE.to} stopOpacity=".16" /><stop offset="1" stopColor={PALETTE.to} stopOpacity="0" /></radialGradient>
    </defs>
    <circle cx="1140" cy="140" r="300" fill="url(#lp-glow-a)" />
    <circle cx="230" cy="790" r="320" fill="url(#lp-glow-b)" />
    <g transform="translate(1140 140) rotate(-16)" fill="none" stroke="#9fb8d6" strokeOpacity=".13">
      <ellipse rx="560" ry="214" strokeDasharray="2 8" /><ellipse rx="420" ry="160" /><ellipse rx="280" ry="106" strokeDasharray="1 6" />
    </g>
    <g transform="translate(230 790) rotate(-14)" fill="none" stroke="#9fb8d6" strokeOpacity=".08">
      <ellipse rx="460" ry="176" strokeDasharray="2 8" /><ellipse rx="320" ry="120" />
    </g>
    <g fill="#4de2cf" fillOpacity=".5"><circle cx="1100" cy="70" r="1.8" /><circle cx="1320" cy="250" r="1.4" /><circle cx="980" cy="270" r="1.3" /><circle cx="200" cy="610" r="1.6" /><circle cx="360" cy="760" r="1.3" /></g>
    <g fill="#9fb8d6" fillOpacity=".18"><circle cx="130" cy="120" r="1" /><circle cx="1350" cy="500" r="1" /><circle cx="80" cy="420" r="1" /><circle cx="1240" cy="660" r="1" /></g>
  </svg>
);

interface QuickSite { key: string; name: string; host: string; href: string; icon: ReactNode; }

const SITES: QuickSite[] = [
  { key: 'github', name: 'GitHub', host: 'github.com', href: 'https://github.com/', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M5 8Q4 5 5 3l4 2q3-1 6 0l4-2q1 2 0 5c3 5 0 9-5 9q1 1 1 3v2H9v-2q-4 1-5-2l-2-2q2-1 4 2 1 1 3 0l1-1C5 17 2 13 5 8Z" /></svg>
  ) },
  { key: 'bing', name: 'Bing', host: 'bing.com', href: 'https://www.bing.com/', icon: (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="m5 1 5 2v14l6-4-4-2-1-4 9 4v5l-11 7-4-3Z" /></svg>
  ) },
  { key: 'baidu', name: '百度', host: 'baidu.com', href: 'https://www.baidu.com/', icon: <PawPrint size={21} fill="currentColor" strokeWidth={1.2} /> },
  { key: 'zhihu', name: '知乎', host: 'zhihu.com', href: 'https://www.zhihu.com/', icon: <span className="site__letter">知</span> },
  { key: 'bilibili', name: '哔哩哔哩', host: 'bilibili.com', href: 'https://www.bilibili.com/', icon: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="m7 3 3 3m7-3-3 3" /><rect x="2" y="7" width="20" height="14" rx="4" /><path d="M8 12v3m8-3v3" /></svg>
  ) },
  { key: 'youtube', name: 'YouTube', host: 'youtube.com', href: 'https://www.youtube.com/', icon: (
    <svg width="22" height="22" viewBox="0 0 26 26"><rect x="0" y="4" width="26" height="18" rx="5.5" fill="#f33242" /><path d="m10.6 9 7 4-7 4Z" fill="white" /></svg>
  ) },
  { key: 'x', name: 'X', host: 'x.com', href: 'https://x.com/', icon: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M3 2h5l13 20h-5Zm17 0-6.9 8.1M3 22l7.5-8.9" /></svg>
  ) },
  { key: 'duckduckgo', name: 'DuckDuckGo', host: 'duckduckgo.com', href: 'https://duckduckgo.com/', icon: <Bird size={21} /> }
];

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
  const particleRef = useRef<HTMLCanvasElement>(null);
  const engineMenuId = useId();

  const trimmed = query.trim();
  const intent = trimmed ? classifyInput(trimmed) : null;
  const engineLabel = ENGINE_LABELS[engine];
  let hintText = '';
  if (intent?.kind === 'url') hintText = '访问 ' + hostOfUrl(intent.url);
  else if (intent?.kind === 'search') hintText = '使用 ' + engineLabel + ' 搜索';
  if (!hintText) hintText = '输入关键词搜索，或直接输入完整网址';

  const rise = (delay: number, y = 16) =>
    reduce ? { initial: false as const } : { initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.36, delay, ease: EASE } };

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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (plain || reduce) return undefined;
    const canvas = particleRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return undefined;
    let width = 0, height = 0, dpr = 1, raf = 0;
    let particles: { x: number; y: number; vx: number; vy: number; r: number; a: number; c: number }[] = [];
    const colors = ['77,226,207', '200,247,107', '157,140,255'];
    const pointer = { x: -9999, y: -9999, active: false };
    const resize = () => {
      const rect = host.getBoundingClientRect();
      width = Math.max(1, rect.width); height = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
      particles = Array.from({ length: 38 }, () => ({ x: Math.random() * width, y: Math.random() * height, vx: (Math.random() - 0.5) * 0.16, vy: (Math.random() - 0.5) * 0.16, r: 0.6 + Math.random() * 1.3, a: 0.18 + Math.random() * 0.45, c: Math.floor(Math.random() * colors.length) }));
    };
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < -8) p.x = width + 8; else if (p.x > width + 8) p.x = -8;
        if (p.y < -8) p.y = height + 8; else if (p.y > height + 8) p.y = -8;
        if (pointer.active) {
          const dx = pointer.x - p.x, dy = pointer.y - p.y, d2 = dx * dx + dy * dy;
          if (d2 < 160 * 160 && d2 > 1) { p.x += dx * 0.0008; p.y += dy * 0.0008; }
        }
        ctx.beginPath(); ctx.fillStyle = 'rgba(' + colors[p.c] + ',' + p.a + ')'; ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]; const dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy;
          if (d2 < 110 * 110) { ctx.beginPath(); ctx.strokeStyle = 'rgba(120,210,210,' + (0.065 * (1 - Math.sqrt(d2) / 110)).toFixed(3) + ')'; ctx.lineWidth = 0.7; ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
        }
      }
      if (!document.hidden) raf = requestAnimationFrame(draw);
    };
    const onPointerMove = (event: PointerEvent) => { const rect = canvas.getBoundingClientRect(); pointer.x = event.clientX - rect.left; pointer.y = event.clientY - rect.top; pointer.active = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= width && pointer.y <= height; };
    const onVisibility = () => { if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(draw); };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(host);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); observer.disconnect(); window.removeEventListener('pointermove', onPointerMove); document.removeEventListener('visibilitychange', onVisibility); };
  }, [plain, reduce]);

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
    if (!target) { inputRef.current?.focus({ preventScroll: true }); return; }
    window.location.assign(target);
  };
  const handleEngineKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = Math.max(0, ENGINE_VALUES.indexOf(engine));
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = menuOpen ? (menuIndex + delta + ENGINE_VALUES.length) % ENGINE_VALUES.length : currentIndex;
      setMenuIndex(nextIndex); setMenuOpen(true); return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && menuOpen) { event.preventDefault(); chooseEngine(ENGINE_VALUES[menuIndex]); return; }
    if ((event.key === 'Home' || event.key === 'End') && menuOpen) { event.preventDefault(); setMenuIndex(event.key === 'Home' ? 0 : ENGINE_VALUES.length - 1); return; }
    if (event.key === 'Escape' && menuOpen) { event.preventDefault(); setMenuOpen(false); focusInput(); }
  };

  const hour = now.getHours();
  const greeting = hour < 5 ? '夜深了' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好';
  const persona = ENV_NAME.includes('·') ? ENV_NAME.split('·').pop()?.trim() || ENV_NAME : ENV_NAME;
  const dateText = (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · ' + WEEKDAYS[now.getDay()];
  const timeText = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const city = timezoneCity(ENV_TZ);
  const osLabel = OS_SHORT[ENV_OS as keyof typeof OS_SHORT] || ENV_OS;

  return (
    <div className={plain ? 'nt nt--plain' : 'nt'} style={{ '--hue-a': PALETTE.via, '--hue-b': PALETTE.to, '--hue-from': PALETTE.from } as CSSProperties}>
      {!plain && orbitWallpaper}
      {!plain && <canvas ref={particleRef} className="nt__particles" aria-hidden="true" />}
      <header className="nt__top">
        <div className="nt__brand">
          <LaunchSigil />
          <span className="nt__brand-kicker">SAFE SPACE</span>
          <b title={ENV_NAME}>{ENV_NAME}</b>
        </div>
        <div className="nt__top-right">
          <span className="nt__date">{dateText} · <b className="mono">{timeText}</b></span>
          <button type="button" className="nt__appearance" onClick={togglePlain} title={plain ? '切换到流光背景' : '切换到纯色背景'}>
            {plain ? <Waves size={13} /> : <Square size={12} />}
            {plain ? '流光背景' : '纯色背景'}
          </button>
        </div>
      </header>

      <main className="nt__main">
        <motion.section className="nt__hero" {...rise(0, 8)}>
          <div className="nt__kicker"><i />LAUNCHPAD / 今日起点</div>
          <h1>{greeting}，<em>{persona}</em>。</h1>
          <p>在独立、干净的空间里，继续今天的工作。</p>
        </motion.section>

        <motion.form className="search" role="search" onSubmit={handleSubmit} {...rise(0.04, 8)}>
          <Search className="search__icon" size={19} strokeWidth={2.05} aria-hidden="true" />
          <input
            ref={inputRef} className="search__input" type="text" value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索，或输入网址" aria-label="搜索，或输入网址"
            autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go"
          />
          <div className="engine" ref={engineRef}>
            <button
              type="button" className={'engine-btn' + (menuOpen ? ' is-open' : '')}
              onClick={() => setMenuOpen((open) => !open)} onKeyDown={handleEngineKeyDown}
              aria-haspopup="listbox" aria-expanded={menuOpen} aria-controls={menuOpen ? engineMenuId : undefined}
              aria-activedescendant={menuOpen ? engineMenuId + '-' + menuIndex : undefined}
              aria-label={'搜索引擎：' + engineLabel + '，点击切换'} title={'切换搜索引擎（当前：' + engineLabel + '）'}
            >
              <span className={'engine-btn__mark engine-mark--' + engine} aria-hidden="true">{ENGINE_MARKS[engine]}</span>
              <span className="engine-btn__name">{engineLabel}</span>
              <ChevronDown size={13} strokeWidth={2.2} className="engine-btn__chevron" aria-hidden="true" />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.ul className="engine-menu" role="listbox" id={engineMenuId} aria-label="选择搜索引擎"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.16, ease: 'easeOut' }}>
                  {ENGINE_VALUES.map((value) => {
                    const selected = value === engine;
                    return (
                      <li key={value} role="presentation">
                        <button type="button" role="option" id={engineMenuId + '-' + ENGINE_VALUES.indexOf(value)} aria-selected={selected}
                          data-keyboard={ENGINE_VALUES.indexOf(value) === menuIndex ? 'true' : undefined}
                          className={'engine-option' + (selected ? ' is-active' : '') + (ENGINE_VALUES.indexOf(value) === menuIndex ? ' is-keyboard' : '')}
                          onClick={() => chooseEngine(value)}>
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
          <motion.button type="submit" className="search__go" disabled={!trimmed}
            aria-label={intent?.kind === 'url' ? '访问网址' : '搜索'} title="按 Enter 搜索或访问"
            whileTap={reduce ? undefined : { scale: 0.92 }} transition={{ type: 'spring', stiffness: 520, damping: 26 }}>
            <ArrowRight size={17} strokeWidth={2.3} aria-hidden="true" />
          </motion.button>
        </motion.form>

        <div className="search-hint" aria-live="polite">
          {intent && <CornerDownLeft size={12} strokeWidth={2.15} aria-hidden="true" />}
          <span key={hintText} className="search-hint__text">{hintText}</span>
        </div>

        <motion.nav className="sites" aria-label="常用站点" {...rise(0.08, 8)}>
          {SITES.map((site) => (
            <a key={site.key} className={'site site--' + site.key} href={site.href} rel="noreferrer" title={site.host} draggable={false}
              onPointerMove={(event) => {
                if (reduce) return;
                const el = event.currentTarget; const rect = el.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                const px = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
                const py = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
                el.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
                el.style.setProperty('--ry', ((px - 0.5) * 10).toFixed(2) + 'deg');
                el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
                el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
              }}
              onPointerLeave={(event) => { const el = event.currentTarget; el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); }}
            >
              <span className="site__tile" aria-hidden="true">{site.icon}</span>
              <span className="site__text"><strong>{site.name}</strong><small>{site.host}</small></span>
            </a>
          ))}
        </motion.nav>
      </main>

      <footer className="nt__identity">
        <span><ShieldCheck size={12} aria-hidden="true" /><b>安全空间</b></span><i />
        <span>{osLabel} · Chrome {ENV_CHROME.split('.')[0]}</span><i />
        <span>{city} <b className="mono">{timeText}</b></span><i />
        <span>出口 <b>{ENV_PROXY ? '代理' : '直连'}</b></span><i />
        <span>WebRTC <b>{webrtcLabel(ENV_WEBRTC)}</b></span><i />
        <span className="mono">Seed {ENV_SEED || 'AFB600'}</span>
      </footer>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<NewTabPage />);
