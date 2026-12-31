import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

type Particle = { x: number; y: number; vx: number; vy: number; r: number; a: number; c: number };

const COLORS = ['77,226,207', '200,247,107', '157,140,255'];

export function ParticleField({ className, count = 44 }: { className?: string; count?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = 0, height = 0, dpr = 1;
    let particles: Particle[] = [];
    let raf = 0;
    let visible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    const resize = () => {
      const rect = host.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      const target = Math.max(16, Math.min(64, Math.round(count * Math.min(1.2, (width * height) / (790 * 290)))));
      if (particles.length !== target) {
        particles = Array.from({ length: target }, () => ({
          x: Math.random() * width, y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18,
          r: 0.6 + Math.random() * 1.3, a: 0.18 + Math.random() * 0.5, c: Math.floor(Math.random() * COLORS.length)
        }));
      }
    };

    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reduced) {
          p.x += p.vx; p.y += p.vy;
          if (p.x < -8) p.x = width + 8; else if (p.x > width + 8) p.x = -8;
          if (p.y < -8) p.y = height + 8; else if (p.y > height + 8) p.y = -8;
          if (pointer.active) {
            const dx = pointer.x - p.x, dy = pointer.y - p.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 150 * 150 && d2 > 1) { p.x += dx * 0.0009; p.y += dy * 0.0009; }
          }
        }
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + COLORS[p.c] + ',' + p.a + ')';
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x, dy = p.y - q.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 92 * 92) {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(120,210,210,' + (0.075 * (1 - Math.sqrt(d2) / 92)).toFixed(3) + ')';
            ctx.lineWidth = 0.7;
            ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
        if (pointer.active) {
          const dx = p.x - pointer.x, dy = p.y - pointer.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 150) {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(200,247,107,' + (0.12 * (1 - d / 150)).toFixed(3) + ')';
            ctx.lineWidth = 0.7;
            ctx.moveTo(p.x, p.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke();
          }
        }
      }
      if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= width && pointer.y <= height;
    };
    const onPointerLeave = () => { pointer.active = false; };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (!reduced) raf = requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(() => { resize(); if (reduced) draw(performance.now()); });
    observer.observe(host);
    const intersection = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible && !reduced && !document.hidden) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
    });
    intersection.observe(host);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [count, reduced]);

  return <canvas ref={canvasRef} className={className ? 'particle-field ' + className : 'particle-field'} aria-hidden="true" />;
}
