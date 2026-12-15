import {useEffect, useId, useRef} from 'react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {ArrowRight, LogIn, MapPin} from 'lucide-react';
import {EchoWordmark} from './EchoWordmark';

export interface GoodbyeUserSnapshot {
  firstName: string;
  community?: string;
  country?: string;
}

interface SignOutGoodbyeOverlayProps {
  open: boolean;
  userInfo: GoodbyeUserSnapshot | null;
  onGoToLiveMap: () => void;
  onSignBackIn: () => void;
}

const SCULPTED_E_PATH =
  'M7.5 3.5H23.5L21.4 7.3H11.6L10.7 10.2H19.4L17.5 13.7H9.6L8.7 16.7H20.8L18.7 20.5H3.8C3.1 20.5 2.7 19.9 2.9 19.2L6.2 4.8C6.4 4.0 6.9 3.5 7.5 3.5Z';

const SCULPTED_E_SWOOP_PATH =
  'M1.2 17.8C5.4 11.4 13.8 8.3 22.8 9.2C14.7 10.1 7.6 13.1 3.3 18.8C2.4 19.9 0.5 18.9 1.2 17.8Z';

const ECHO_WAVE_ARCS = [
  {d: 'M2.5 8.5C4.6 10.4 4.6 13.6 2.5 15.5', strokeWidth: 2.2, delay: 0.58, minOpacity: 0.55},
  {d: 'M6.8 6.0C10.1 9.3 10.1 14.7 6.8 18.0', strokeWidth: 2.05, delay: 0.72, minOpacity: 0.4},
  {d: 'M11.2 3.5C15.8 8.2 15.8 15.8 11.2 20.5', strokeWidth: 1.9, delay: 0.86, minOpacity: 0.28},
];

const CHIME_RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

export function SignOutGoodbyeOverlay({
  open,
  userInfo,
  onGoToLiveMap,
  onSignBackIn,
}: SignOutGoodbyeOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const uid = useId().replace(/:/g, '');
  const swoopGradId = `echo-bye-swoop-${uid}`;
  const sheenGradId = `echo-bye-sheen-${uid}`;
  const discGradId = `echo-bye-disc-${uid}`;
  const eClipId = `echo-bye-e-clip-${uid}`;
  const wordmarkGradId = `echo-bye-wordmark-${uid}`;

  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      primaryButtonRef.current?.focus();
    }, 120);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onGoToLiveMap();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onGoToLiveMap]);

  const firstName = userInfo?.firstName?.trim();
  const locationLine = [userInfo?.community, userInfo?.country].filter(Boolean).join(' · ');

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="echo-signout-goodbye"
          role="dialog"
          aria-modal="true"
          aria-labelledby="echo-goodbye-title"
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0, scale: prefersReducedMotion ? 1 : 1.02}}
          transition={{duration: prefersReducedMotion ? 0.15 : 0.42, ease: [0.16, 1, 0.3, 1]}}
          className="fixed inset-0 z-[1150] flex flex-col items-center justify-center overflow-y-auto px-5 py-8 sm:px-8 bg-slate-50/98 dark:bg-[#060d1f]/98 backdrop-blur-xl text-slate-900 dark:text-slate-100"
        >
          {/* Subtle architectural civic grid backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 opacity-[0.045] dark:opacity-[0.06]"
            style={{
              backgroundImage:
                'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />

          {/* Soft atmospheric civic radiance centered behind the emblem */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(29,78,216,0.12),transparent_56%)] dark:bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.16),transparent_55%)]"
          />

          <div className="relative z-10 my-auto w-full max-w-xl flex flex-col items-center text-center">
            {/* Choreographed Sculpted E of ECHO Centerpiece */}
            <div className="relative w-56 h-56 sm:w-64 sm:h-64 mb-4 flex items-center justify-center select-none">
              <svg
                viewBox="0 0 240 240"
                className="w-full h-full overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={swoopGradId} x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="55%" stopColor="#0284c7" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>

                  <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="45%" stopColor="#ffffff" stopOpacity="0.45" />
                    <stop offset="55%" stopColor="#bae6fd" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>

                  <radialGradient id={discGradId} cx="36%" cy="30%" r="74%">
                    <stop offset="0%" stopColor="#eff6ff" stopOpacity="0.95" />
                    <stop offset="62%" stopColor="#e2e8f0" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.35" />
                  </radialGradient>

                  <clipPath id={eClipId}>
                    <path d={SCULPTED_E_PATH} />
                  </clipPath>
                </defs>

                {/* Expanding harmonic echo ripples */}
                {!prefersReducedMotion &&
                  [0, 0.9, 1.8].map((delay, idx) => (
                    <motion.circle
                      key={`ripple-${idx}`}
                      cx="120"
                      cy="120"
                      r="72"
                      fill="none"
                      className="stroke-blue-600/35 dark:stroke-sky-400/35"
                      strokeWidth="1.25"
                      initial={{scale: 0.78, opacity: 0}}
                      animate={{scale: [0.78, 1.56], opacity: [0.55, 0]}}
                      transition={{
                        duration: 2.7,
                        delay,
                        repeat: Infinity,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      style={{transformOrigin: '120px 120px'}}
                    />
                  ))}

                {/* Opening acoustic chime burst rays */}
                {!prefersReducedMotion &&
                  CHIME_RAYS.map((angle, i) => (
                    <g key={`ray-${angle}`} transform={`rotate(${angle} 120 120)`}>
                      <motion.line
                        x1="120"
                        y1="38"
                        x2="120"
                        y2="24"
                        strokeLinecap="round"
                        strokeWidth="1.75"
                        className="stroke-blue-600 dark:stroke-sky-400"
                        initial={{y: 12, opacity: 0}}
                        animate={{y: -12, opacity: [0, 0.85, 0]}}
                        transition={{duration: 0.95, delay: 0.42 + i * 0.025, ease: [0.16, 1, 0.3, 1]}}
                      />
                    </g>
                  ))}

                {/* Outer rotating civic meridian dashed orbit */}
                <motion.g
                  animate={prefersReducedMotion ? undefined : {rotate: 360}}
                  transition={{duration: 36, repeat: Infinity, ease: 'linear'}}
                  style={{transformOrigin: '120px 120px'}}
                >
                  <circle
                    cx="120"
                    cy="120"
                    r="102"
                    fill="none"
                    className="stroke-slate-400/45 dark:stroke-sky-400/25"
                    strokeWidth="1.2"
                    strokeDasharray="3 8"
                  />
                  <circle cx="120" cy="18" r="2.8" className="fill-blue-600 dark:fill-sky-400" />
                  <circle cx="120" cy="222" r="2.2" className="fill-sky-500/80 dark:fill-sky-300/70" />
                </motion.g>

                {/* Inner counter-rotating precision calibration ring */}
                <motion.circle
                  cx="120"
                  cy="120"
                  r="86"
                  fill="none"
                  className="stroke-blue-600/25 dark:stroke-sky-400/25"
                  strokeWidth="1.15"
                  strokeDasharray="24 12 4 12"
                  animate={prefersReducedMotion ? undefined : {rotate: -360}}
                  transition={{duration: 24, repeat: Infinity, ease: 'linear'}}
                  style={{transformOrigin: '120px 120px'}}
                />

                {/* Central medallion disc */}
                <motion.circle
                  cx="120"
                  cy="120"
                  r="70"
                  initial={prefersReducedMotion ? {opacity: 1, scale: 1} : {opacity: 0, scale: 0.68}}
                  animate={{opacity: 1, scale: 1}}
                  transition={{type: 'spring', stiffness: 220, damping: 20}}
                  fill={`url(#${discGradId})`}
                  className="dark:fill-[#0b162c] stroke-slate-300/80 dark:stroke-[#1e3358]"
                  strokeWidth="1.5"
                  style={{transformOrigin: '120px 120px'}}
                />

                {/* Inner luminous rim */}
                <motion.circle
                  cx="120"
                  cy="120"
                  r="64"
                  fill="none"
                  className="stroke-white/80 dark:stroke-sky-400/15"
                  strokeWidth="1"
                  initial={prefersReducedMotion ? {opacity: 1} : {opacity: 0}}
                  animate={{opacity: 1}}
                  transition={{duration: 0.5, delay: 0.15}}
                />

                {/* Sculpted E + Signature Wave Swoop + 3 Acoustic Echo Arcs */}
                <motion.g
                  initial={
                    prefersReducedMotion
                      ? {opacity: 1, scale: 1, rotate: 0}
                      : {opacity: 0, scale: 0.78, rotate: -6}
                  }
                  animate={{opacity: 1, scale: 1, rotate: 0}}
                  transition={{type: 'spring', stiffness: 190, damping: 18, delay: 0.08}}
                  style={{transformOrigin: '120px 120px'}}
                >
                  <g transform="translate(65, 85) scale(2.9)">
                  {/* Step 1: Vector outline trace of the sculpted E */}
                  <motion.path
                    d={SCULPTED_E_PATH}
                    fill="none"
                    className="stroke-blue-700 dark:stroke-sky-400"
                    strokeWidth="0.65"
                    strokeLinejoin="round"
                    initial={prefersReducedMotion ? {pathLength: 1, opacity: 0} : {pathLength: 0, opacity: 1}}
                    animate={{pathLength: 1, opacity: [1, 1, 0]}}
                    transition={{
                      pathLength: {duration: 0.68, ease: [0.16, 1, 0.3, 1]},
                      opacity: {duration: 1.0, times: [0, 0.7, 1]},
                    }}
                  />

                  {/* Step 2: Solid sculpted E emergence */}
                  <motion.path
                    d={SCULPTED_E_PATH}
                    className="fill-[#0f295c] dark:fill-white"
                    initial={prefersReducedMotion ? {opacity: 1} : {opacity: 0}}
                    animate={{opacity: 1}}
                    transition={{duration: 0.45, delay: 0.32, ease: 'easeOut'}}
                  />

                  {/* Step 2b: Diagonal luminous sheen sweep clipped strictly to the sculpted E */}
                  {!prefersReducedMotion && (
                    <g clipPath={`url(#${eClipId})`}>
                      <g transform="skewX(-22)">
                        <motion.rect
                          x="0"
                          y="0"
                          width="10"
                          height="26"
                          fill={`url(#${sheenGradId})`}
                          initial={{x: -14, opacity: 0}}
                          animate={{x: [-14, 38], opacity: [0, 0.9, 0]}}
                          transition={{
                            duration: 1.15,
                            delay: 0.65,
                            repeat: Infinity,
                            repeatDelay: 3.4,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                        />
                      </g>
                    </g>
                  )}

                  {/* Step 3: Signature ascending wave arc across the E */}
                  <motion.path
                    d={SCULPTED_E_SWOOP_PATH}
                    fill={`url(#${swoopGradId})`}
                    initial={prefersReducedMotion ? {opacity: 1, x: 0} : {opacity: 0, x: -4}}
                    animate={{opacity: 1, x: 0}}
                    transition={{duration: 0.55, delay: 0.46, ease: [0.16, 1, 0.3, 1]}}
                  />

                  {/* Step 4: Three concentric acoustic echo wave arcs */}
                  <g transform="translate(22, 0)" fill="none" className="text-blue-600 dark:text-sky-400">
                    {ECHO_WAVE_ARCS.map((arc, index) => (
                      <motion.path
                        key={`wave-arc-${index}`}
                        d={arc.d}
                        stroke="currentColor"
                        strokeWidth={arc.strokeWidth}
                        strokeLinecap="round"
                        initial={
                          prefersReducedMotion
                            ? {pathLength: 1, opacity: arc.minOpacity}
                            : {pathLength: 0, opacity: 0}
                        }
                        animate={
                          prefersReducedMotion
                            ? {pathLength: 1, opacity: 0.85}
                            : {
                                pathLength: 1,
                                opacity: [arc.minOpacity, 1, arc.minOpacity],
                                x: [0, 0.7, 0],
                              }
                        }
                        transition={
                          prefersReducedMotion
                            ? {duration: 0}
                            : {
                                pathLength: {duration: 0.4, delay: arc.delay, ease: 'easeOut'},
                                opacity: {
                                  duration: 2.1,
                                  delay: arc.delay,
                                  repeat: Infinity,
                                  ease: 'easeInOut',
                                },
                                x: {
                                  duration: 2.1,
                                  delay: arc.delay,
                                  repeat: Infinity,
                                  ease: 'easeInOut',
                                },
                              }
                        }
                      />
                    ))}
                  </g>
                  </g>
                </motion.g>
              </svg>
            </div>

            {/* Wordmark Lockup Settle */}
            <motion.div
              initial={prefersReducedMotion ? {opacity: 1, y: 0} : {opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.45, delay: prefersReducedMotion ? 0 : 0.35, ease: [0.16, 1, 0.3, 1]}}
              className="inline-flex items-center gap-0.5 text-2xl sm:text-[28px] leading-none font-bold tracking-[0.14em] text-slate-900 dark:text-white font-['Outfit',var(--font-display)]"
            >
              <EchoWordmark gradientId={wordmarkGradId} liveWave={!prefersReducedMotion} />
            </motion.div>

            {/* Editorial Farewell Headline */}
            <motion.h1
              id="echo-goodbye-title"
              initial={prefersReducedMotion ? {opacity: 1, y: 0} : {opacity: 0, y: 14}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.48, delay: prefersReducedMotion ? 0 : 0.48, ease: [0.16, 1, 0.3, 1]}}
              className="mt-4 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {firstName ? `Until next time, ${firstName}.` : 'Until next time.'}
            </motion.h1>

            {/* Clean Civic Farewell Copy */}
            <motion.p
              initial={prefersReducedMotion ? {opacity: 1, y: 0} : {opacity: 0, y: 14}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.48, delay: prefersReducedMotion ? 0 : 0.58, ease: [0.16, 1, 0.3, 1]}}
              className="mt-3 max-w-md text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300"
            >
              You have signed out safely from ECHO. The live civic map and public community reports remain open whenever you are ready to jump back in.
            </motion.p>

            {/* Unboxed Subtle Context Line (Zero-Pill Rule) */}
            {locationLine && (
              <motion.p
                initial={prefersReducedMotion ? {opacity: 1, y: 0} : {opacity: 0, y: 10}}
                animate={{opacity: 1, y: 0}}
                transition={{duration: 0.45, delay: prefersReducedMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1]}}
                className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span>{locationLine}</span>
              </motion.p>
            )}

            {/* User Action Choice: Go to Live Map Dashboard or Sign Back In */}
            <motion.div
              initial={prefersReducedMotion ? {opacity: 1, y: 0} : {opacity: 0, y: 16}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.5, delay: prefersReducedMotion ? 0 : 0.72, ease: [0.16, 1, 0.3, 1]}}
              className="mt-8 w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3"
            >
              <button
                ref={primaryButtonRef}
                type="button"
                onClick={onGoToLiveMap}
                className="group min-h-[46px] px-6 py-2.5 rounded-xl bg-[#0f295c] dark:bg-sky-400 hover:bg-[#173b82] dark:hover:bg-sky-300 text-white dark:text-slate-950 text-sm font-semibold shadow-lg shadow-blue-900/15 dark:shadow-sky-500/20 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#060d1f]"
              >
                <span>Go to Live Map</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={onSignBackIn}
                className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] hover:bg-slate-100 dark:hover:bg-[#11203d] text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#060d1f]"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Sign Back In</span>
              </button>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
