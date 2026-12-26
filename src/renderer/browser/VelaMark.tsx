import { useId } from 'react';

export interface VelaMarkProps {
  size?: number;
  className?: string;
}

/**
 * Vela 的星帆标志：两片折光帆、一颗北极星与一道地平线，
 * 与主窗口 BrandMark 保持同一套原创几何，独立渲染以便起始页与自检页单文件使用。
 */
export function VelaMark({ size = 28, className }: VelaMarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bg = uid + '-bg';
  const edge = uid + '-edge';
  const sailA = uid + '-sail-a';
  const sailB = uid + '-sail-b';
  const halo = uid + '-halo';
  return (
    <svg
      className={className ? 'vela-mark ' + className : 'vela-mark'}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-vela-mark="true"
    >
      <defs>
        <linearGradient id={bg} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1b2a43" />
          <stop offset="0.52" stopColor="#0e1625" />
          <stop offset="1" stopColor="#0a0f19" />
        </linearGradient>
        <linearGradient id={edge} x1="6" y1="2" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d7ff9e" stopOpacity="0.62" />
          <stop offset="0.5" stopColor="#8b7cf6" stopOpacity="0.4" />
          <stop offset="1" stopColor="#44d7c4" stopOpacity="0.52" />
        </linearGradient>
        <linearGradient id={sailA} x1="12" y1="8" x2="25" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e6ffb2" />
          <stop offset="0.5" stopColor="#b9f36b" />
          <stop offset="1" stopColor="#44d7c4" />
        </linearGradient>
        <linearGradient id={sailB} x1="26" y1="14" x2="38" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c8beff" />
          <stop offset="0.56" stopColor="#8b7cf6" />
          <stop offset="1" stopColor="#58cfd8" />
        </linearGradient>
        <radialGradient id={halo} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(24 18) rotate(90) scale(22 26)">
          <stop stopColor="#b9f36b" stopOpacity="0.22" />
          <stop offset="1" stopColor="#b9f36b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="13.5" fill={'url(#' + bg + ')'} />
      <rect x="1" y="1" width="46" height="46" rx="13.5" fill={'url(#' + halo + ')'} />
      <rect x="1" y="1" width="46" height="46" rx="13.5" stroke={'url(#' + edge + ')'} strokeWidth="1.2" />
      <path d="M23.5 8.4V29.6L10.8 34.2L23.5 8.4Z" fill={'url(#' + sailA + ')'} />
      <path d="M26.1 15.4L37.2 35.1L26.1 29.8V15.4Z" fill={'url(#' + sailB + ')'} />
      <path d="M23.5 9.4V29.1" stroke="white" strokeOpacity="0.44" strokeWidth="1" strokeLinecap="round" />
      <path d="M36.4 6.2L37.56 9.24L40.6 10.4L37.56 11.56L36.4 14.6L35.24 11.56L32.2 10.4L35.24 9.24L36.4 6.2Z" fill="#f6ffdc" />
      <path d="M10.4 38.7C14.4 36.8 17.9 36.8 21.4 38.5C25.6 40.5 29.4 40.6 33.1 39.2" stroke="#44d7c4" strokeOpacity="0.82" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
