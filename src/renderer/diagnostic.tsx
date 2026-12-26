import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check, CircleX, Clock, Copy, Cpu, Fingerprint, Info, Palette, RefreshCw, RotateCw, ScanLine, ShieldCheck, TriangleAlert
} from 'lucide-react';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './diagnostic.css';
import type { AudioProbeResult, ReadingGroup, ReadingTone, SyncSnapshot } from './browser/diagnostics';
import { buildGroups, buildReport, collectSnapshot, countTones, formatClockTime, probeAudio, toneLabel } from './browser/diagnostics';
import { VelaMark } from './browser/VelaMark';

/* ------------------------------ 页面参数与主题 ------------------------------ */

const params = new URLSearchParams(window.location.search);
const ENV_NAME = (params.get('name') ?? '').trim() || '默认环境';
const THEME: 'dark' | 'light' = params.get('theme') === 'light' ? 'light' : 'dark';
document.documentElement.dataset.theme = THEME;

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const GROUP_ICONS: Record<ReadingGroup['id'], ReactNode> = {
  identity: <Fingerprint size={17.5} strokeWidth={1.95} aria-hidden="true" />,
  hardware: <Cpu size={17.5} strokeWidth={1.95} aria-hidden="true" />,
  graphics: <Palette size={17.5} strokeWidth={1.95} aria-hidden="true" />,
  privacy: <ShieldCheck size={18} strokeWidth={1.95} aria-hidden="true" />
};

type CopyFeedback = 'idle' | 'copied' | 'failed';

/* ------------------------------- 剪贴板工具 ------------------------------- */

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 权限或焦点问题：回退到 execCommand */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-2000px';
    area.style.left = '-2000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/* --------------------------------- 组件 --------------------------------- */

function toneIcon(tone: ReadingTone): ReactNode {
  if (tone === 'ok') return <Check size={12} strokeWidth={2.7} aria-hidden="true" />;
  if (tone === 'info') return <Info size={12} strokeWidth={2.35} aria-hidden="true" />;
  if (tone === 'warn') return <TriangleAlert size={12} strokeWidth={2.2} aria-hidden="true" />;
  if (tone === 'danger') return <CircleX size={12.5} strokeWidth={2.3} aria-hidden="true" />;
  return <RotateCw size={11.5} strokeWidth={2.5} className="item__spin" aria-hidden="true" />;
}

function DiagnosticPage() {
  const reduce = useReducedMotion();
  const [snapshot] = useState<SyncSnapshot>(() => collectSnapshot());
  const [audio, setAudio] = useState<AudioProbeResult | null>(null);
  const [generatedAt] = useState<Date>(() => new Date());
  const [feedback, setFeedback] = useState<CopyFeedback>('idle');
  const [busy, setBusy] = useState(false);

  const audioPromiseRef = useRef<Promise<AudioProbeResult> | null>(null);
  const feedbackTimer = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const copyingRef = useRef(false);

  const groups = useMemo(() => buildGroups(snapshot, audio), [snapshot, audio]);
  const summary = useMemo(() => countTones(groups), [groups]);
  const clock = formatClockTime(generatedAt);

  const rise = (delay: number, y = 16) =>
    reduce
      ? { initial: false as const }
      : { initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.58, delay, ease: EASE } };

  /* 音频指纹需要离线渲染，异步完成；超时或不可用时降级为「不可用」，不阻塞页面 */
  useEffect(() => {
    mountedRef.current = true;
    let alive = true;
    const promise = probeAudio();
    audioPromiseRef.current = promise;
    promise.then((result) => {
      if (alive && mountedRef.current) setAudio(result);
    });
    return () => {
      alive = false;
      mountedRef.current = false;
      if (feedbackTimer.current !== null) {
        window.clearTimeout(feedbackTimer.current);
        feedbackTimer.current = null;
      }
    };
  }, []);

  const handleReload = () => {
    window.location.reload();
  };

  const handleCopy = async () => {
    if (copyingRef.current) return;
    copyingRef.current = true;
    setBusy(true);
    try {
      let settledAudio = audio;
      if (!settledAudio && audioPromiseRef.current) {
        try {
          settledAudio = await audioPromiseRef.current;
        } catch {
          settledAudio = null;
        }
        if (mountedRef.current) setAudio(settledAudio);
      }
      const latestGroups = settledAudio === audio ? groups : buildGroups(snapshot, settledAudio);
      const report = buildReport(ENV_NAME, latestGroups, new Date());
      const ok = await copyText(report);
      if (!mountedRef.current) return;
      setFeedback(ok ? 'copied' : 'failed');
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
      feedbackTimer.current = window.setTimeout(() => {
        feedbackTimer.current = null;
        if (mountedRef.current) setFeedback('idle');
      }, 2400);
    } finally {
      copyingRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const copyLabel = busy ? '正在整理…' : feedback === 'copied' ? '已复制' : feedback === 'failed' ? '复制失败' : '复制报告';
  const copyState = busy ? 'busy' : feedback;

  return (
    <div className="diag">
      <header className="diag__top">
        <div className="diag__brand">
          <VelaMark size={30} className="diag__logo" />
          <span className="diag__wordmark">Vela<span className="diag__wordmark-dot">.</span></span>
          <span className="env-pill" title={'环境自检：' + ENV_NAME}>
            <span className="env-pill__dot" aria-hidden="true" />
            <span className="env-pill__label">环境自检</span>
            <span className="env-pill__sep" aria-hidden="true">·</span>
            <span className="env-pill__name">{ENV_NAME}</span>
          </span>
        </div>
        <div className="diag__actions">
          <motion.button
            type="button"
            className="btn btn--ghost"
            onClick={handleReload}
            whileTap={reduce ? undefined : { scale: 0.96 }}
            title="重新读取当前环境的全部指纹项"
          >
            <RefreshCw size={15} strokeWidth={2.15} aria-hidden="true" />
            <span>重新检测</span>
          </motion.button>
          <motion.button
            type="button"
            className="btn btn--primary"
            data-state={copyState}
            onClick={handleCopy}
            disabled={busy}
            whileTap={reduce ? undefined : { scale: 0.96 }}
            title="将当前全部检测结果复制为纯文本报告"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={copyState}
                className="btn__inner"
                initial={reduce ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -5 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                {copyState === 'copied' ? <Check size={15.5} strokeWidth={2.6} aria-hidden="true" />
                  : copyState === 'failed' ? <CircleX size={15.5} strokeWidth={2.3} aria-hidden="true" />
                  : copyState === 'busy' ? <RotateCw size={15} strokeWidth={2.2} className="btn__spin" aria-hidden="true" />
                  : <Copy size={15} strokeWidth={2.1} aria-hidden="true" />}
                <span>{copyLabel}</span>
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>
      </header>

      <section className="diag__hero">
        <motion.div className="diag__hero-copy" {...rise(0.04)}>
          <span className="diag__eyebrow"><ScanLine size={13} strokeWidth={2.2} aria-hidden="true" />实时读取 · 隔离会话诊断</span>
          <h1 className="diag__title">指纹一致性自检</h1>
          <p className="diag__lead">以下数据来自当前隔离会话的真实浏览器接口</p>
        </motion.div>
        <motion.div className="diag__summary" role="group" aria-label="检测概览" aria-live="polite" {...rise(0.1)}>
          <div className="stat">
            <span className="stat__value">{summary.total}</span>
            <span className="stat__label">检测项</span>
          </div>
          <div className="stat stat--ok">
            <span className="stat__dot" aria-hidden="true" />
            <span className="stat__value">{summary.ok}</span>
            <span className="stat__label">正常</span>
          </div>
          <div className="stat stat--info">
            <span className="stat__dot" aria-hidden="true" />
            <span className="stat__value">{summary.info}</span>
            <span className="stat__label">提示</span>
          </div>
          <div className="stat stat--warn">
            <span className="stat__dot" aria-hidden="true" />
            <span className="stat__value">{summary.warn}</span>
            <span className="stat__label">需留意</span>
          </div>
        </motion.div>
      </section>

      <div className="diag__grid">
        {groups.map((group, index) => (
          <motion.section
            key={group.id}
            className="group"
            data-group={group.id}
            aria-labelledby={'group-title-' + group.id}
            {...rise(0.13 + index * 0.055, 14)}
          >
            <header className="group__head">
              <span className="group__icon" aria-hidden="true">{GROUP_ICONS[group.id]}</span>
              <div className="group__titles">
                <h2 className="group__title" id={'group-title-' + group.id}>{group.title}</h2>
                <p className="group__sub">{group.subtitle}</p>
              </div>
              <span className="group__count">{group.items.length} 项</span>
            </header>
            <ul className="group__items">
              {group.items.map((item) => (
                <li key={item.id} className={'item item--' + item.tone} data-tone={item.tone} data-reading={item.id}>
                  <span className="item__status" role="img" aria-label={'状态：' + toneLabel(item.tone)} title={toneLabel(item.tone)}>
                    {toneIcon(item.tone)}
                  </span>
                  <div className="item__body">
                    <div className="item__top">
                      <span className="item__label">{item.label}</span>
                      <code className="item__source" title={item.source}>{item.source}</code>
                    </div>
                    <div className="item__value-row">
                      <span className="item__value">{item.value}</span>
                      {item.detail && <span className="item__detail">{item.detail}</span>}
                    </div>
                    {item.hint && (
                      <p className="item__hint">
                        <Info size={11.5} strokeWidth={2.2} aria-hidden="true" />
                        <span>{item.hint}</span>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </motion.section>
        ))}
      </div>

      <footer className="diag__foot">
        <p className="diag__note">
          <Info size={13.5} strokeWidth={2.1} aria-hidden="true" />
          <span>自检结果用于快速验证，不等同于第三方风控站点结论。</span>
        </p>
        <p className="diag__stamp">
          <Clock size={12.5} strokeWidth={2.1} aria-hidden="true" />
          <span>本次检测于 {clock} 完成</span>
        </p>
      </footer>
    </div>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<DiagnosticPage />);
