interface EchoWordmarkProps {
  gradientId?: string;
  liveWave?: boolean;
}

export function EchoWordmark({
  gradientId = 'echo-e-swoop',
  liveWave = false,
}: EchoWordmarkProps) {
  return (
    <>
      {/* Custom designed E with sweeping echo arc */}
      <svg viewBox="0 0 28 24" className="w-[20px] h-[17px] sm:w-[24px] sm:h-[21px] shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        {/* Sculpted forward-leaning E */}
        <path
          d="M7.5 3.5H23.5L21.4 7.3H11.6L10.7 10.2H19.4L17.5 13.7H9.6L8.7 16.7H20.8L18.7 20.5H3.8C3.1 20.5 2.7 19.9 2.9 19.2L6.2 4.8C6.4 4.0 6.9 3.5 7.5 3.5Z"
          fill="currentColor"
        />
        {/* Signature ascending wave arc across the E */}
        <path
          d="M1.2 17.8C5.4 11.4 13.8 8.3 22.8 9.2C14.7 10.1 7.6 13.1 3.3 18.8C2.4 19.9 0.5 18.9 1.2 17.8Z"
          fill={`url(#${gradientId})`}
        />
      </svg>
      <span className="sr-only">E</span>
      <span className="-ml-0.5">CHO</span>
      {/* Echo wave structure at the end */}
      <svg
        viewBox="0 0 18 24"
        className={`w-[13px] h-[17px] sm:w-[15px] sm:h-[20px] ml-0.5 shrink-0 overflow-visible text-blue-600 dark:text-sky-400 transition-transform duration-200 ${
          liveWave ? 'echo-wave-live' : 'group-hover:translate-x-0.5'
        } motion-reduce:transform-none`}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M2.5 8.5C4.6 10.4 4.6 13.6 2.5 15.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          className={liveWave ? 'echo-wave-arc-1' : undefined}
        />
        <path
          d="M6.8 6.0C10.1 9.3 10.1 14.7 6.8 18.0"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          opacity={liveWave ? undefined : '0.82'}
          className={liveWave ? 'echo-wave-arc-2' : undefined}
        />
        <path
          d="M11.2 3.5C15.8 8.2 15.8 15.8 11.2 20.5"
          stroke="currentColor"
          strokeWidth="2.0"
          strokeLinecap="round"
          opacity={liveWave ? undefined : '0.58'}
          className={liveWave ? 'echo-wave-arc-3' : undefined}
        />
      </svg>
    </>
  );
}
