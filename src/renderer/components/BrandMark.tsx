import { useId } from 'react';

export interface BrandMarkProps {
  size?: number;
  showWordmark?: boolean;
  tagline?: string;
  className?: string;
}

/**
 * Vela Atlas mark: a four-point star over an aurora tile — the compass that
 * orients every space on the map.
 */
export function BrandMark({ size = 38, showWordmark = false, tagline = '指纹浏览器', className }: BrandMarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bg = uid + '-bg';
  const shine = uid + '-shine';
  return (
    <span className={'brand' + (showWordmark ? ' brand--wordmark' : '') + (className ? ' ' + className : '')}>
      <span className="brand__mark" style={{ width: size, height: size }}>
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="3" y1="2" x2="38" y2="39" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e2ff9b" />
              <stop offset="0.5" stopColor="#5fe6ce" />
              <stop offset="1" stopColor="#8b7cff" />
            </linearGradient>
            <linearGradient id={shine} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#ffffff" stopOpacity="0.38" />
              <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="38" height="38" rx="11" fill={'url(#' + bg + ')'} />
          <rect x="1" y="1" width="38" height="38" rx="11" fill={'url(#' + shine + ')'} />
          <rect x="1.6" y="1.6" width="36.8" height="36.8" rx="10.5" stroke="#ffffff" strokeOpacity="0.38" strokeWidth="1" />
          <path d="M20 8.2c.92 7.5 3.83 10.41 11.33 11.33-7.5.92-10.41 3.83-11.33 11.33-.92-7.5-3.83-10.41-11.33-11.33 7.5-.92 10.41-3.83 11.33-11.33Z" fill="#07110a" />
          <circle cx="29.4" cy="28.8" r="1.7" fill="#07110a" opacity="0.62" />
        </svg>
      </span>
      {showWordmark && (
        <span className="brand__text">
          <span className="brand__word">VELA</span>
          {tagline && <span className="brand__tagline">{tagline}</span>}
        </span>
      )}
    </span>
  );
}
