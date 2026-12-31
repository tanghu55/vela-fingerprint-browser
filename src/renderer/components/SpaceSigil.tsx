import type { CSSProperties } from 'react';
import { themeColors } from '../../shared/presets';
import { cx } from './ui';

export interface SpaceSigilProps {
  name: string;
  colorTheme: string;
  seed?: string;
  size?: number;
  radius?: number;
  running?: boolean;
  className?: string;
}

function hashOf(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function Glyph({ variant }: { variant: number }) {
  if (variant === 1) {
    return (
      <g>
        <path d="M20 5.5c7.5 0 13 5.8 13 12.8 0 8.2-5.5 13-11 16.2" />
        <path d="M20 11c4.2 0 7.2 3.2 7.2 7.4 0 5-3.2 8.2-7.2 11.1-4-2.9-7.2-6.1-7.2-11.1C12.8 14.2 15.8 11 20 11Z" />
        <circle cx="20" cy="19" r="2.4" fill="currentColor" stroke="none" />
      </g>
    );
  }
  if (variant === 2) {
    return (
      <g>
        <circle cx="20" cy="20" r="13.5" />
        <path d="M9.5 20h21M20 6.5c-4.6 4-4.6 23 0 27M20 6.5c4.6 4 4.6 23 0 27" />
        <circle cx="26" cy="14" r="2.2" fill="currentColor" stroke="none" />
      </g>
    );
  }
  if (variant === 3) {
    return (
      <g>
        <path d="M8 24c0-8 5.5-14 12-14s12 5.2 12 12-4.6 11-10.5 11H13" />
        <path d="M14 25c0-4.2 2.6-7 6-7s6 2.7 6 6-2.3 5.2-5.2 5.2" />
        <circle cx="21.5" cy="24" r="2" fill="currentColor" stroke="none" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="20" cy="20" r="10.5" />
      <path d="M20 4.5v6.5M20 29v6.5M4.5 20H11M29 20h6.5" />
      <circle cx="20" cy="20" r="3" fill="currentColor" stroke="none" />
    </g>
  );
}

export function SpaceSigil({ name, colorTheme, seed, size = 36, radius, running, className }: SpaceSigilProps) {
  const colors = themeColors(colorTheme);
  const variant = hashOf((seed || '') + '|' + (name || 'Vela')) % 4;
  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius ?? Math.round(size * 0.31),
    ['--sig-from' as string]: colors.from,
    ['--sig-via' as string]: colors.via,
    ['--sig-to' as string]: colors.to,
    ['--sig-glyph' as string]: colorTheme === 'graphite' ? '#0c1420' : '#07110a'
  };
  return (
    <span className={cx('space-sigil', running && 'space-sigil--running', className)} style={style} aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <Glyph variant={variant} />
      </svg>
      {running && <i className="space-sigil__live" />}
    </span>
  );
}
