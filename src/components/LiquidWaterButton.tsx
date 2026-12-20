import {useCallback, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode} from 'react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';

interface RippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
}

interface LiquidWaterButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  'data-tour-id'?: string;
}

export function LiquidWaterButton({
  children,
  className = '',
  onClick,
  type = 'button',
  ...rest
}: LiquidWaterButtonProps) {
  const prefersReducedMotion = useReducedMotion();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const seqRef = useRef(0);
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const [sheenTick, setSheenTick] = useState(0);

  const triggerWaterEffect = useCallback(
    (clientX?: number, clientY?: number) => {
      if (prefersReducedMotion || !btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const x =
        typeof clientX === 'number' && clientX > 0 ? clientX - rect.left : rect.width / 2;
      const y =
        typeof clientY === 'number' && clientY > 0 ? clientY - rect.top : rect.height / 2;
      const size = Math.max(rect.width, rect.height) * 1.65;
      const id = ++seqRef.current;
      setRipples((prev) => [...prev.slice(-2), {id, x, y, size}]);
      setSheenTick((t) => t + 1);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 650);
    },
    [prefersReducedMotion],
  );

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    triggerWaterEffect(e.clientX, e.clientY);
    onClick?.(e);
  };

  const hasExplicitPosition = /(?:^|\s)(?:fixed|absolute|sticky)(?:\s|$)/.test(className);

  return (
    <button
      ref={btnRef}
      type={type}
      onMouseEnter={() => {
        if (!prefersReducedMotion) setSheenTick((t) => t + 1);
      }}
      onClick={handleClick}
      className={`echo-liquid-btn ${hasExplicitPosition ? '' : 'relative'} overflow-hidden isolate ${className}`}
      {...rest}
    >
      {/* Top curved glass meniscus highlight */}
      <span aria-hidden="true" className="echo-liquid-btn-meniscus pointer-events-none" />
      {/* Bottom caustic water refraction glow */}
      <span aria-hidden="true" className="echo-liquid-btn-caustic pointer-events-none" />
      {/* Travelling specular sheen wave on hover / press */}
      {!prefersReducedMotion && sheenTick > 0 && (
        <span key={sheenTick} aria-hidden="true" className="echo-liquid-btn-sheen pointer-events-none" />
      )}
      {/* Expanding water ripple ring from pointer origin */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{opacity: 0.72, scale: 0.1}}
              animate={{opacity: 0, scale: 1.55}}
              exit={{opacity: 0}}
              transition={{duration: 0.62, ease: [0.16, 1, 0.3, 1]}}
              style={{
                left: r.x - r.size / 2,
                top: r.y - r.size / 2,
                width: r.size,
                height: r.size,
              }}
              className="echo-liquid-btn-ripple absolute rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">
        {children}
      </span>
    </button>
  );
}
