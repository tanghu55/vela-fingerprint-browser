import { useId } from 'react';

function hashOf(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function SignatureGraph({ seed, className }: { seed: string; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const glow = uid + '-glow';
  const stroke = uid + '-stroke';
  const stroke2 = uid + '-stroke2';
  const core = uid + '-core';
  const h = hashOf(seed || 'vela');
  const r1 = (h % 23) - 11;
  const r2 = ((h >>> 5) % 31) - 15;
  const label = (seed || 'AFB600').slice(0, 6).toUpperCase();
  return (
    <svg className={className ? 'signature-graph ' + className : 'signature-graph'} viewBox="0 0 330 236" fill="none" role="img" aria-label={'空间指纹签名，种子 ' + label}>
      <defs>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#4de2cf" stopOpacity="0.20" />
          <stop offset="0.55" stopColor="#4de2cf" stopOpacity="0.06" />
          <stop offset="1" stopColor="#4de2cf" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={stroke} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c8f76b" />
          <stop offset="0.55" stopColor="#4de2cf" />
          <stop offset="1" stopColor="#9d8cff" />
        </linearGradient>
        <linearGradient id={stroke2} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9d8cff" stopOpacity="0.82" />
          <stop offset="1" stopColor="#4de2cf" stopOpacity="0.06" />
        </linearGradient>
        <radialGradient id={core} cx="32%" cy="26%" r="85%">
          <stop offset="0" stopColor="#e4ffab" />
          <stop offset="0.5" stopColor="#62e6ce" />
          <stop offset="1" stopColor="#4b8eff" />
        </radialGradient>
      </defs>
      <circle cx="165" cy="118" r="112" fill={'url(#' + glow + ')'} />
      <g transform="translate(165 118)">
        <circle r="99" stroke="#9fb8d6" strokeOpacity="0.14" strokeDasharray="1 7" />
        <g transform={'rotate(' + (r1 - 38) + ')'}>
          <circle r="86" stroke={'url(#' + stroke + ')'} strokeWidth="1.2" strokeDasharray="260 90 150 40" className="sig-arc" pathLength="540" />
        </g>
        <circle r="72" stroke="#9fb8d6" strokeOpacity="0.19" strokeDasharray="1 5" />
        <g transform={'rotate(' + (r2 + 64) + ')'}>
          <circle r="59" stroke={'url(#' + stroke2 + ')'} strokeWidth="1.2" strokeDasharray="150 70 90 50" className="sig-arc sig-arc--slow" pathLength="360" />
        </g>
        <circle r="44" stroke="#9fb8d6" strokeOpacity="0.18" />
        <path d="M-96 0A96 96 0 0 1 0-96" stroke="#c8f76b" strokeOpacity="0.58" strokeWidth="1.6" strokeLinecap="round" className="sig-arc" pathLength="151" />
        <path d="M68 68A96 96 0 0 0 96 0" stroke="#9d8cff" strokeOpacity="0.58" strokeWidth="1.6" strokeLinecap="round" className="sig-arc sig-arc--slow" pathLength="104" />
        <g stroke="#9fb8d6" strokeOpacity="0.32" strokeWidth="1">
          <path d="M0-104V-94M104 0H94M0 104V94M-104 0H-94" />
          <path d="M-73.5-73.5l7 7M73.5-73.5l-7 7M73.5 73.5l-7-7M-73.5 73.5l7-7" />
        </g>
        <g fill="#c8f76b">
          <circle cx="0" cy="-86" r="2.4" />
          <circle cx="61" cy="-61" r="1.8" fill="#4de2cf" />
          <circle cx="-78" cy="38" r="1.7" fill="#9d8cff" />
          <circle cx="24" cy="59" r="1.6" fill="#4de2cf" />
        </g>
        <circle r="27" fill="#0a121c" stroke="#a8f4e9" strokeOpacity="0.22" />
        <circle r="20" fill={'url(#' + core + ')'} />
        <path d="M0-9.5c1 4.2 2.4 5.6 6.6 6.6-4.2 1-5.6 2.4-6.6 6.6-1-4.2-2.4-5.6-6.6-6.6 4.2-1 5.6-2.4 6.6-6.6Z" fill="#07110a" />
      </g>
      <text x="22" y="14" fill="#6d7e93" fontFamily="'SF Mono', monospace" fontSize="7.5" letterSpacing="1.5">SPACE SIGNATURE / 01</text>
      <text x="22" y="229" fill="#4e5d70" fontFamily="'SF Mono', monospace" fontSize="7.5" letterSpacing="1.2">CANVAS · WEBGL · AUDIO · SEED {label}</text>
      <text x="308" y="14" textAnchor="end" fill="#6d7e93" fontFamily="'SF Mono', monospace" fontSize="7.5" letterSpacing="1.2">STABLE</text>
    </svg>
  );
}
