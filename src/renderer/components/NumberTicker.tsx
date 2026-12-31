import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

export function NumberTicker({ value, pad = 0, className, duration = 620 }: { value: number; pad?: number; className?: string; duration?: number }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (reduced || from === value) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (value - from) * eased);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current !== null) cancelAnimationFrame(raf.current); };
  }, [value, duration, reduced]);

  const rounded = Math.round(display);
  const text = pad > 0 ? String(rounded).padStart(pad, '0') : String(rounded);
  return <span className={className ? 'num-ticker ' + className : 'num-ticker'}>{text}</span>;
}
