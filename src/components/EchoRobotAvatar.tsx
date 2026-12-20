import {useId} from 'react';

interface EchoRobotAvatarProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  thinking?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<EchoRobotAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-[84px] h-[84px] sm:w-[100px] sm:h-[100px]',
};

/**
 * Custom architectural SVG robot-head avatar for ECHO Intelligence.
 * Uses unique gradient/clip IDs per instance so multiple avatars coexist safely.
 */
export function EchoRobotAvatar({
  size = 'lg',
  thinking = false,
  className = '',
}: EchoRobotAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const isHero = size === 'lg';
  const showRings = size === 'lg' || size === 'md';

  const shellGradId = `echo-bot-shell-${uid}`;
  const rimGradId = `echo-bot-rim-${uid}`;
  const visorGradId = `echo-bot-visor-${uid}`;
  const eyeGlowId = `echo-bot-eye-${uid}`;
  const haloGradId = `echo-bot-halo-${uid}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Soft ambient blue/cyan radial glow */}
      <span
        className={`pointer-events-none absolute rounded-full ${
          isHero ? '-inset-5' : '-inset-1.5'
        } ${thinking ? 'echo-bot-glow-thinking' : 'echo-bot-glow'}`}
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.34) 0%, rgba(29, 78, 216, 0.16) 44%, transparent 72%)',
        }}
      />

      {/* Restrained rotating orbital rings (hero / medium sizes) */}
      {showRings && (
        <svg
          viewBox="0 0 120 120"
          className={`pointer-events-none absolute ${
            isHero
              ? '-inset-3.5 w-[calc(100%+1.75rem)] h-[calc(100%+1.75rem)]'
              : '-inset-2 w-[calc(100%+1rem)] h-[calc(100%+1rem)]'
          } ${thinking ? 'echo-bot-ring-fast' : 'echo-bot-ring-slow'}`}
          fill="none"
        >
          <circle
            cx="60"
            cy="60"
            r="54"
            stroke="#38bdf8"
            strokeOpacity="0.24"
            strokeWidth="0.9"
            strokeDasharray="18 10 4 10"
          />
          <path
            d="M22 30 A48 48 0 0 1 92 24"
            stroke="#38bdf8"
            strokeOpacity="0.65"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <circle cx="92" cy="24" r="1.8" fill="#7dd3fc" fillOpacity="0.85" />
          <path
            d="M98 88 A48 48 0 0 1 32 98"
            stroke="#2563eb"
            strokeOpacity="0.55"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
        </svg>
      )}

      {/* Subtle inner pulse ring on hero size */}
      {isHero && (
        <span
          className="pointer-events-none absolute -inset-1 rounded-full border border-sky-400/20 echo-bot-inner-ring"
        />
      )}

      {/* Main precision-sculpted robot head SVG */}
      <svg
        viewBox="0 0 96 96"
        className={`relative z-10 w-full h-full drop-shadow-[0_6px_20px_rgba(14,165,233,0.32)] ${
          isHero ? 'echo-bot-float' : ''
        }`}
        fill="none"
      >
        <defs>
          <radialGradient id={haloGradId} cx="50%" cy="38%" r="62%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={shellGradId} x1="18" y1="12" x2="78" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1e3a6e" />
            <stop offset="38%" stopColor="#0d1c38" />
            <stop offset="100%" stopColor="#060d1f" />
          </linearGradient>

          <linearGradient id={rimGradId} x1="14" y1="14" x2="82" y2="84" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.88" />
            <stop offset="52%" stopColor="#38bdf8" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.72" />
          </linearGradient>

          <linearGradient id={visorGradId} x1="20" y1="34" x2="76" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#030916" />
            <stop offset="50%" stopColor="#071630" />
            <stop offset="100%" stopColor="#020712" />
          </linearGradient>

          <filter id={eyeGlowId} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle acoustic side fins */}
        <path
          d="M14 40 C10 40, 8 43, 8 48 C8 53, 10 56, 14 56 Z"
          fill="#0d1e3d"
          stroke={`url(#${rimGradId})`}
          strokeWidth="1.2"
        />
        <path
          d="M82 40 C86 40, 88 43, 88 48 C88 53, 86 56, 82 56 Z"
          fill="#0d1e3d"
          stroke={`url(#${rimGradId})`}
          strokeWidth="1.2"
        />
        <line x1="11" y1="45" x2="11" y2="51" stroke="#38bdf8" strokeOpacity="0.75" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="85" y1="45" x2="85" y2="51" stroke="#38bdf8" strokeOpacity="0.75" strokeWidth="1.2" strokeLinecap="round" />

        {/* Sleek top crest antenna node */}
        <path
          d="M42 18 L44 12 H52 L54 18"
          fill="#0b1a36"
          stroke={`url(#${rimGradId})`}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle
          cx="48"
          cy="11.5"
          r="2.4"
          fill="#38bdf8"
          className={thinking ? 'echo-bot-eye-pulse-fast' : 'echo-bot-eye-pulse'}
          filter={`url(#${eyeGlowId})`}
        />

        {/* Sculpted armored glass head silhouette */}
        <path
          d="M27 21 C34 16.5, 62 16.5, 69 21 C78.5 27, 83 37, 83 49 C83 62.5, 76.5 73.5, 64.5 79.5 C57 83, 39 83, 31.5 79.5 C19.5 73.5, 13 62.5, 13 49 C13 37, 17.5 27, 27 21 Z"
          fill={`url(#${shellGradId})`}
          stroke={`url(#${rimGradId})`}
          strokeWidth="1.5"
        />

        {/* Top subtle glass specular dome reflection */}
        <path
          d="M29 24.5 C36 20, 60 20, 67 24.5 C71 27, 73 29.5, 73 30.5 C64 26.2, 32 26.2, 23 30.5 C23 29.5, 25 27, 29 24.5 Z"
          fill="#bae6fd"
          fillOpacity="0.16"
        />

        {/* Subtle geometric panel seam lines */}
        <path
          d="M36 18.8 L40 27 H56 L60 18.8"
          stroke="#7dd3fc"
          strokeOpacity="0.24"
          strokeWidth="1"
          strokeLinecap="round"
        />

        {/* Recessed dark optical visor */}
        <rect
          x="21.5"
          y="34.5"
          width="53"
          height="26"
          rx="12"
          fill={`url(#${visorGradId})`}
          stroke={`url(#${rimGradId})`}
          strokeOpacity="0.55"
          strokeWidth="1.1"
        />
        <rect
          x="22.5"
          y="35.5"
          width="51"
          height="24"
          rx="11"
          fill={`url(#${haloGradId})`}
        />

        {/* Curved glossy visor sheen */}
        <path
          d="M29 38.5 C38 36.2, 58 36.2, 67 38.5"
          stroke="#e0f2fe"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Glowing dual intelligent optical eyes */}
        <g filter={`url(#${eyeGlowId})`} className={thinking ? 'echo-bot-eye-pulse-fast' : 'echo-bot-eye-pulse'}>
          <rect x="31" y="43.5" width="12" height="7" rx="3.5" fill="#38bdf8" />
          <rect x="33.5" y="45.2" width="5.5" height="2.6" rx="1.3" fill="#e0f2fe" />
          <rect x="53" y="43.5" width="12" height="7" rx="3.5" fill="#38bdf8" />
          <rect x="55.5" y="45.2" width="5.5" height="2.6" rx="1.3" fill="#e0f2fe" />
        </g>

        {/* Subtle central micro-voice/wave bridge beneath eyes */}
        <g stroke="#7dd3fc" strokeWidth="1.5" strokeLinecap="round" className={thinking ? 'echo-bot-wave-active' : ''}>
          <line x1="40" y1="68.5" x2="40" y2="68.5" strokeOpacity="0.5" />
          <line x1="44" y1="67.2" x2="44" y2="70.2" strokeOpacity="0.72" />
          <line x1="48" y1="65.8" x2="48" y2="71.6" stroke="#38bdf8" strokeOpacity="0.95" />
          <line x1="52" y1="67.2" x2="52" y2="70.2" strokeOpacity="0.72" />
          <line x1="56" y1="68.5" x2="56" y2="68.5" strokeOpacity="0.5" />
        </g>

        {/* Crisp chin chamfer accent */}
        <path
          d="M36 77.5 H60"
          stroke="#38bdf8"
          strokeOpacity="0.34"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
