import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {motion, AnimatePresence} from 'motion/react';
import {ArrowRight, Check, Sparkles, X} from 'lucide-react';

export interface TourStep {
  id: string;
  selector: string;
  title: string;
  description: string;
}

const GUEST_TOUR_STEPS: TourStep[] = [
  {
    id: 'map-search',
    selector: '[data-tour-id="tour-map-search"]',
    title: 'Search Any Community',
    description:
      'Type a town, city, or street name to jump straight to reported civic issues in your area.',
  },
  {
    id: 'map-filters',
    selector: '[data-tour-id="tour-map-filters"]',
    title: 'Filter Live Issues',
    description:
      'Narrow down map pins by issue category, resolution status, or escalation tier.',
  },
  {
    id: 'echo-ai',
    selector: '[data-tour-id="tour-echo-ai"]',
    title: 'Ask ECHO AI',
    description:
      'Get instant help understanding how ECHO works, checking categories, or improving a report draft.',
  },
  {
    id: 'report-issue',
    selector: '[data-tour-id="tour-report-issue"]',
    title: 'Report a Community Issue',
    description:
      'Spot a road, drainage, water, lighting, or safety problem? Tap here to pin and report it.',
  },
  {
    id: 'sign-in',
    selector: '[data-tour-id="tour-sign-in"]',
    title: 'Sign In to Participate',
    description:
      'Create a free account to submit reports, confirm issues near you, and receive progress updates.',
  },
];

interface TargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface GuestWalkthroughTourProps {
  open: boolean;
  onComplete: () => void;
}

function getVisibleTargetRect(selector: string): TargetRect | null {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return null;
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.right,
    bottom: rect.bottom,
  };
}

export function GuestWalkthroughTour({open, onComplete}: GuestWalkthroughTourProps) {
  const [availableSteps, setAvailableSteps] = useState<TourStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 375,
    height: typeof window !== 'undefined' ? window.innerHeight : 667,
  }));
  const gotItRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const measureCurrent = useCallback((steps: TourStep[], idx: number) => {
    setViewport({width: window.innerWidth, height: window.innerHeight});
    const current = steps[idx];
    if (!current) {
      setTargetRect(null);
      return;
    }
    const rect = getVisibleTargetRect(current.selector);
    setTargetRect(rect);
  }, []);

  useEffect(() => {
    if (!open) {
      setAvailableSteps([]);
      setStepIndex(0);
      setTargetRect(null);
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const visible = GUEST_TOUR_STEPS.filter((step) => getVisibleTargetRect(step.selector) !== null);
    if (visible.length === 0) {
      onComplete();
      return;
    }

    setAvailableSteps(visible);
    setStepIndex(0);
    measureCurrent(visible, 0);
  }, [open, measureCurrent, onComplete]);

  useLayoutEffect(() => {
    if (!open || availableSteps.length === 0) return;
    measureCurrent(availableSteps, stepIndex);
  }, [open, availableSteps, stepIndex, measureCurrent]);

  useEffect(() => {
    if (!open || availableSteps.length === 0) return;

    const handleReposition = () => {
      measureCurrent(availableSteps, stepIndex);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onComplete();
      }
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, availableSteps, stepIndex, measureCurrent, onComplete]);

  useEffect(() => {
    if (!open || availableSteps.length === 0) return;
    const frame = window.requestAnimationFrame(() => {
      gotItRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, stepIndex, availableSteps.length]);

  useEffect(() => {
    if (!open) {
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    }
  }, [open]);

  const activeStep = availableSteps[stepIndex] || null;
  const isLastStep = stepIndex >= availableSteps.length - 1;

  const handleNext = useCallback(() => {
    if (isLastStep) {
      onComplete();
      return;
    }
    const nextIdx = stepIndex + 1;
    const nextStep = availableSteps[nextIdx];
    if (!nextStep || getVisibleTargetRect(nextStep.selector) === null) {
      // Find next visible step or finish
      let found = -1;
      for (let i = nextIdx + 1; i < availableSteps.length; i += 1) {
        if (getVisibleTargetRect(availableSteps[i].selector) !== null) {
          found = i;
          break;
        }
      }
      if (found === -1) {
        onComplete();
      } else {
        setStepIndex(found);
      }
      return;
    }
    setStepIndex(nextIdx);
  }, [isLastStep, stepIndex, availableSteps, onComplete]);

  const layout = useMemo(() => {
    if (!targetRect) return null;

    const pad = 6;
    const cutX = Math.max(4, targetRect.left - pad);
    const cutY = Math.max(4, targetRect.top - pad);
    const cutW = Math.min(viewport.width - cutX - 4, targetRect.width + pad * 2);
    const cutH = Math.min(viewport.height - cutY - 4, targetRect.height + pad * 2);

    const cardWidth = Math.min(332, Math.max(260, viewport.width - 24));
    const targetCenterX = cutX + cutW / 2;

    const idealLeft = targetCenterX - cardWidth / 2;
    const cardLeft = Math.max(12, Math.min(viewport.width - cardWidth - 12, idealLeft));

    const spaceBelow = viewport.height - (cutY + cutH);
    const spaceAbove = cutY;
    const placeBelow = spaceBelow >= 205 || spaceBelow >= spaceAbove;

    const arrowLeft = Math.max(20, Math.min(cardWidth - 20, targetCenterX - cardLeft));

    return {
      cutX,
      cutY,
      cutW,
      cutH,
      cardWidth,
      cardLeft,
      placeBelow,
      cardTop: placeBelow ? cutY + cutH + 14 : undefined,
      cardBottom: !placeBelow ? viewport.height - cutY + 14 : undefined,
      arrowLeft,
    };
  }, [targetRect, viewport]);

  if (!open || !activeStep || !layout) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-tour-title"
      aria-describedby="guest-tour-desc"
      className="fixed inset-0 z-[640]"
    >
      {/* Click-blocking backdrop overlay */}
      <div
        aria-hidden="true"
        className="fixed inset-0"
        onClick={(e) => e.stopPropagation()}
      />

      {/* SVG Spotlight Cutout Mask */}
      <svg
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none"
        width={viewport.width}
        height={viewport.height}
      >
        <defs>
          <mask id="echo-guest-tour-mask">
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            <rect
              x={layout.cutX}
              y={layout.cutY}
              width={layout.cutW}
              height={layout.cutH}
              rx="12"
              ry="12"
              fill="black"
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(2, 6, 23, 0.72)"
          mask="url(#echo-guest-tour-mask)"
        />
      </svg>

      {/* Highlight Ring around Spotlighted Element */}
      <div
        aria-hidden="true"
        style={{
          left: layout.cutX,
          top: layout.cutY,
          width: layout.cutW,
          height: layout.cutH,
        }}
        className="fixed rounded-xl border-2 border-sky-400 shadow-[0_0_0_4px_rgba(56,189,248,0.28)] pointer-events-none transition-all duration-200"
      />

      {/* Floating Coach-Mark Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeStep.id}
          initial={{opacity: 0, y: layout.placeBelow ? -6 : 6, scale: 0.98}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={{opacity: 0, y: layout.placeBelow ? -4 : 4, scale: 0.98}}
          transition={{duration: 0.18, ease: 'easeOut'}}
          style={{
            width: layout.cardWidth,
            left: layout.cardLeft,
            top: layout.cardTop,
            bottom: layout.cardBottom,
          }}
          className="fixed z-[650] rounded-2xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] shadow-2xl shadow-slate-950/30 dark:shadow-black/70 p-4"
        >
          {/* Pointer Arrow toward highlighted button */}
          <div
            aria-hidden="true"
            style={{left: layout.arrowLeft - 6}}
            className={`absolute w-3 h-3 rotate-45 bg-white dark:bg-[#0b162c] border-slate-200 dark:border-[#1e3358] ${
              layout.placeBelow
                ? '-top-[7px] border-t border-l'
                : '-bottom-[7px] border-b border-r'
            }`}
          />

          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-sky-400">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                Quick Guide · {stepIndex + 1} of {availableSteps.length}
              </span>
            </div>
            <button
              type="button"
              onClick={onComplete}
              aria-label="Close quick guide"
              className="min-h-[28px] min-w-[28px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#132547] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <h3
            id="guest-tour-title"
            className="font-display text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white leading-snug"
          >
            {activeStep.title}
          </h3>
          <p
            id="guest-tour-desc"
            className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-300"
          >
            {activeStep.description}
          </p>

          {/* Progress Dots + Actions */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1e3358] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1" aria-hidden="true">
                {availableSteps.map((s, idx) => (
                  <span
                    key={s.id}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === stepIndex
                        ? 'w-4 bg-[#0f295c] dark:bg-sky-400'
                        : idx < stepIndex
                          ? 'w-1.5 bg-blue-300 dark:bg-sky-700'
                          : 'w-1.5 bg-slate-200 dark:bg-[#1e3358]'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={onComplete}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer px-1 py-1 rounded"
              >
                Skip
              </button>
            </div>

            <button
              ref={gotItRef}
              type="button"
              onClick={handleNext}
              className="min-h-[36px] px-4 py-1.5 rounded-lg bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors inline-flex items-center gap-1.5 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <span>{isLastStep ? 'Done' : 'Got it'}</span>
              {isLastStep ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body,
  );
}
