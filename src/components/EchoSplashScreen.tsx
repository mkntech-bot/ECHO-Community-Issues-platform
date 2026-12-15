import React from 'react';

interface EchoSplashScreenProps {
  exiting: boolean;
  ready: boolean;
  onDismiss: () => void;
}

const CONTINENT_PATHS = (
  <>
    {/* North America */}
    <path d="M22,52 C30,40 50,36 62,44 C69,49 66,60 58,66 C53,70 54,78 46,82 C38,85 32,76 26,69 C19,63 18,57 22,52 Z" />
    {/* Greenland */}
    <path d="M68,26 C77,22 86,25 88,32 C85,38 74,39 68,35 C65,32 65,28 68,26 Z" />
    {/* South America */}
    <path d="M52,92 C60,89 72,95 75,107 C78,120 68,142 58,154 C52,158 48,148 49,136 C50,122 44,109 47,98 C48,94 50,93 52,92 Z" />
    {/* Europe & Eurasia West */}
    <path d="M114,40 C126,34 146,35 162,40 C172,44 176,55 168,64 C159,70 144,68 132,68 C122,68 112,62 110,54 C109,48 110,43 114,40 Z" />
    {/* Africa */}
    <path d="M116,74 C128,70 146,74 153,86 C158,95 154,108 148,120 C143,131 136,142 128,142 C121,141 118,127 115,114 C112,102 104,92 108,82 C110,78 112,76 116,74 Z" />
    {/* East Asia & South Asia */}
    <path d="M168,45 C184,41 206,46 218,58 C224,65 220,78 210,85 C200,90 190,85 182,88 C176,90 170,84 166,76 C161,68 160,51 168,45 Z" />
    {/* Maritime Southeast Asia & Australia */}
    <path d="M196,110 C206,105 220,109 224,119 C227,127 219,136 208,136 C198,136 190,128 191,119 C191,115 193,112 196,110 Z" />
    {/* Polar Antarctica shelf accent */}
    <path d="M24,168 C72,163 168,163 220,168 L220,178 L24,178 Z" opacity="0.65" />
  </>
);

export const EchoSplashScreen: React.FC<EchoSplashScreenProps> = ({
  exiting,
  ready,
  onDismiss,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Echo community map"
      className={`fixed inset-0 z-[1200] flex flex-col items-center overflow-y-auto px-6 py-8 bg-slate-50 dark:bg-[#060d1f] text-slate-900 dark:text-slate-100 transition-all duration-500 ease-out motion-reduce:transition-none ${
        exiting ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle atmospheric backdrop wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(29,78,216,0.08),transparent_58%)] dark:bg-[radial-gradient(circle_at_50%_38%,rgba(56,189,248,0.11),transparent_55%)]"
      />

      <div className="relative z-10 my-auto w-full max-w-xl flex flex-col items-center text-center">
        {/* Rotating 3D-shaded Earth Globe */}
        <div className="relative w-44 h-44 sm:w-48 sm:h-48 mb-8 flex items-center justify-center">
          <svg
            viewBox="0 0 240 240"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <clipPath id="echo-globe-clip">
                <circle cx="120" cy="120" r="82" />
              </clipPath>

              <radialGradient id="echo-ocean-grad" cx="38%" cy="32%" r="70%">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="55%" stopColor="#0369a1" />
                <stop offset="100%" stopColor="#0c2340" />
              </radialGradient>

              <radialGradient id="echo-sphere-shade" cx="34%" cy="30%" r="72%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
                <stop offset="52%" stopColor="#0f172a" stopOpacity="0" />
                <stop offset="86%" stopColor="#020617" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#020617" stopOpacity="0.72" />
              </radialGradient>

              <linearGradient id="echo-orbit-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0284c7" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.08" />
              </linearGradient>
            </defs>

            {/* Outer subtle civic orbit track */}
            <g className="echo-orbit-ring">
              <circle
                cx="120"
                cy="120"
                r="102"
                fill="none"
                stroke="url(#echo-orbit-stroke)"
                strokeWidth="1.25"
                strokeDasharray="6 8"
              />
              {/* Orbital community marker nodes */}
              <circle cx="120" cy="18" r="3" className="fill-sky-600 dark:fill-sky-400" />
              <circle cx="192" cy="192" r="2.5" className="fill-emerald-600 dark:fill-emerald-400" />
            </g>

            {/* Subtle soft atmospheric halo ring */}
            <circle
              cx="120"
              cy="120"
              r="86"
              fill="none"
              className="stroke-sky-500/20 dark:stroke-sky-400/20"
              strokeWidth="4"
            />

            {/* Main Clipped Earth Sphere */}
            <g clipPath="url(#echo-globe-clip)">
              {/* Ocean base */}
              <circle cx="120" cy="120" r="82" fill="url(#echo-ocean-grad)" />

              {/* Tilted axial rotation group (23.4 deg Earth tilt) */}
              <g transform="rotate(-14 120 120)">
                {/* Horizontal latitude lines */}
                <g stroke="#bae6fd" strokeOpacity="0.16" strokeWidth="0.9" fill="none">
                  <line x1="20" y1="70" x2="220" y2="70" />
                  <line x1="20" y1="95" x2="220" y2="95" />
                  <line x1="20" y1="120" x2="220" y2="120" strokeOpacity="0.24" />
                  <line x1="20" y1="145" x2="220" y2="145" />
                  <line x1="20" y1="170" x2="220" y2="170" />
                </g>

                {/* Seamlessly tiled 2x240px rotating landmasses & meridians */}
                <g className="echo-earth-surface">
                  <g transform="translate(0, 28)">
                    {/* Meridians tile 1 */}
                    <g stroke="#e0f2fe" strokeOpacity="0.14" strokeWidth="0.9" fill="none">
                      <line x1="40" y1="0" x2="40" y2="185" />
                      <line x1="100" y1="0" x2="100" y2="185" />
                      <line x1="160" y1="0" x2="160" y2="185" />
                      <line x1="220" y1="0" x2="220" y2="185" />
                    </g>
                    {/* Landmasses tile 1 */}
                    <g fill="#34d399" fillOpacity="0.88" stroke="#ecfdf5" strokeOpacity="0.28" strokeWidth="0.7">
                      {CONTINENT_PATHS}
                    </g>
                    {/* Community issue pins embedded on landmasses */}
                    <circle cx="48" cy="60" r="2.6" fill="#f87171" />
                    <circle cx="132" cy="96" r="2.6" fill="#4ade80" />
                    <circle cx="188" cy="66" r="2.6" fill="#f87171" />
                  </g>

                  <g transform="translate(240, 28)">
                    {/* Meridians tile 2 (seamless wrap) */}
                    <g stroke="#e0f2fe" strokeOpacity="0.14" strokeWidth="0.9" fill="none">
                      <line x1="40" y1="0" x2="40" y2="185" />
                      <line x1="100" y1="0" x2="100" y2="185" />
                      <line x1="160" y1="0" x2="160" y2="185" />
                      <line x1="220" y1="0" x2="220" y2="185" />
                    </g>
                    {/* Landmasses tile 2 */}
                    <g fill="#34d399" fillOpacity="0.88" stroke="#ecfdf5" strokeOpacity="0.28" strokeWidth="0.7">
                      {CONTINENT_PATHS}
                    </g>
                    <circle cx="48" cy="60" r="2.6" fill="#f87171" />
                    <circle cx="132" cy="96" r="2.6" fill="#4ade80" />
                    <circle cx="188" cy="66" r="2.6" fill="#f87171" />
                  </g>
                </g>
              </g>

              {/* 3D Spherical Shading & Terminator Shadow */}
              <circle cx="120" cy="120" r="82" fill="url(#echo-sphere-shade)" />
            </g>

            {/* Crisp Planet Rim */}
            <circle
              cx="120"
              cy="120"
              r="82"
              fill="none"
              className="stroke-slate-900/15 dark:stroke-sky-200/20"
              strokeWidth="1.25"
            />
          </svg>
        </div>

        {/* Brand Name */}
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white">
          Echo
        </h1>

        {/* Meaningful Civic Statement */}
        <p className="mt-3 font-display text-base sm:text-lg font-medium text-slate-800 dark:text-slate-200">
          Every community voice, mapped to action.
        </p>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Connecting neighbors and verified local leaders to report, confirm, and resolve public issues transparently.
        </p>

        {/* Grounded 3-Point Civic Mandate (clean hairline list, zero pills) */}
        <div className="mt-7 w-full max-w-lg grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 border-y border-slate-200 dark:border-[#1e3358] py-4 text-left">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Report &amp; Confirm
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
              Pin local problems and verify shared priorities.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Verified Leaders
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
              Route issues directly to accountable officials.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Public History
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
              Track progress openly from report to resolution.
            </p>
          </div>
        </div>

        {/* Loading Progress Indicator */}
        <div className="mt-7 w-56 flex flex-col items-center gap-2.5">
          <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-[#11203d] overflow-hidden">
            {ready ? (
              <div className="h-full w-full bg-[#0f295c] dark:bg-sky-400 transition-transform duration-300 origin-left scale-x-100" />
            ) : (
              <div className="h-full w-1/2 rounded-full bg-[#0f295c] dark:bg-sky-400 echo-progress-bar" />
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>{ready ? 'Community map ready' : 'Loading live community map'}</span>
            <button
              type="button"
              onClick={onDismiss}
              className="font-medium text-blue-700 dark:text-sky-400 underline underline-offset-4 hover:opacity-80 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 rounded"
            >
              {ready ? 'Enter Echo' : 'Skip'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
