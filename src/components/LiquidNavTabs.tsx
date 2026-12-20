import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {Bell} from 'lucide-react';
import type {EchoTab} from './MobileNavDrawer';

interface LiquidNavTabsProps {
  activeTab: EchoTab;
  showNotifications: boolean;
  showAdmin: boolean;
  unreadCount: number;
  onSelectTab: (tab: EchoTab) => void;
}

interface NavTabItem {
  id: Exclude<EchoTab, 'account'>;
  label: string;
}

interface RectState {
  left: number;
  right: number;
  width: number;
}

interface RippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
}

// Asymmetric spring constants give authentic liquid surface-tension stretch:
// the leading edge surges ahead while the trailing edge gathers behind and rebounds softly.
const LEAD_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 26,
  mass: 0.72,
};

const TRAIL_SPRING = {
  type: 'spring' as const,
  stiffness: 205,
  damping: 21,
  mass: 1.02,
};

export function LiquidNavTabs({
  activeTab,
  showNotifications,
  showAdmin,
  unreadCount,
  onSelectTab,
}: LiquidNavTabsProps) {
  const prefersReducedMotion = useReducedMotion();
  const navRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasInitializedRef = useRef(false);
  const prevTargetRef = useRef<RectState | null>(null);
  const rippleSeqRef = useRef(0);
  const activeAnimsRef = useRef<Array<{stop: () => void}>>([]);

  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  const [hoverRect, setHoverRect] = useState<RectState | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const [sheenTick, setSheenTick] = useState(0);

  const items = useMemo<NavTabItem[]>(() => {
    const list: NavTabItem[] = [
      {id: 'map', label: 'Live Map'},
      {id: 'history', label: 'History'},
    ];
    if (showNotifications) {
      list.push({id: 'notifications', label: 'Notifications'});
    }
    if (showAdmin) {
      list.push({id: 'admin', label: 'Verification'});
    }
    return list;
  }, [showNotifications, showAdmin]);

  const leftMv = useMotionValue(0);
  const rightMv = useMotionValue(0);
  const scaleYMv = useMotionValue(1);
  const baseWidthMv = useMotionValue(80);

  const dropletWidth = useTransform([leftMv, rightMv], ([l, r]) =>
    Math.max(0, (r as number) - (l as number)),
  );
  const dropletX = useTransform(leftMv, (l) => l as number);

  // Specular meniscus subtly widens during liquid elongation
  const meniscusScaleX = useTransform(
    [dropletWidth, baseWidthMv],
    ([curW, targetW]) => {
      const tw = Math.max(1, targetW as number);
      const ratio = (curW as number) / tw;
      return Math.min(1.16, Math.max(0.9, 1 + (ratio - 1) * 0.14));
    },
  );

  const measureTab = useCallback((tabId: string): RectState | null => {
    const nav = navRef.current;
    const btn = buttonRefs.current[tabId];
    if (!nav || !btn) return null;
    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.width === 0) return null;
    const left = btnRect.left - navRect.left;
    return {left, right: left + btnRect.width, width: btnRect.width};
  }, []);

  const stopActiveAnimations = useCallback(() => {
    for (const anim of activeAnimsRef.current) {
      anim.stop();
    }
    activeAnimsRef.current = [];
  }, []);

  const snapDropletTo = useCallback(
    (rect: RectState) => {
      stopActiveAnimations();
      leftMv.set(rect.left);
      rightMv.set(rect.right);
      scaleYMv.set(1);
      baseWidthMv.set(rect.width);
      prevTargetRef.current = rect;
      hasInitializedRef.current = true;
      setIsVisible(true);
    },
    [baseWidthMv, leftMv, rightMv, scaleYMv, stopActiveAnimations],
  );

  useLayoutEffect(() => {
    const isNavTab = items.some((item) => item.id === activeTab);
    if (!isNavTab) {
      setIsVisible(false);
      return;
    }

    const rect = measureTab(activeTab);
    if (!rect) return;

    if (!hasInitializedRef.current || prefersReducedMotion) {
      snapDropletTo(rect);
      return;
    }

    const prev = prevTargetRef.current;
    const travelDist = prev ? Math.abs(rect.left - prev.left) : 0;
    const movingRight = prev ? rect.left >= prev.left : true;
    prevTargetRef.current = rect;
    baseWidthMv.set(rect.width);
    setIsVisible(true);

    stopActiveAnimations();

    if (movingRight) {
      activeAnimsRef.current.push(
        animate(rightMv, rect.right, LEAD_SPRING),
        animate(leftMv, rect.left, {
          ...TRAIL_SPRING,
          delay: travelDist > 6 ? 0.035 : 0,
        }),
      );
    } else {
      activeAnimsRef.current.push(
        animate(leftMv, rect.left, LEAD_SPRING),
        animate(rightMv, rect.right, {
          ...TRAIL_SPRING,
          delay: travelDist > 6 ? 0.035 : 0,
        }),
      );
    }

    if (travelDist > 6) {
      const squash = Math.max(0.84, 1 - Math.min(travelDist, 280) / 1600);
      activeAnimsRef.current.push(
        animate(scaleYMv, [1, squash, 1.045, 0.99, 1], {
          duration: 0.56,
          times: [0, 0.24, 0.58, 0.8, 1],
          ease: [0.22, 1, 0.36, 1],
        }),
      );
      setSheenTick((t) => t + 1);
    }

    return stopActiveAnimations;
  }, [
    activeTab,
    items,
    unreadCount,
    measureTab,
    snapDropletTo,
    baseWidthMv,
    leftMv,
    prefersReducedMotion,
    rightMv,
    scaleYMv,
    stopActiveAnimations,
  ]);

  const activeTabRef = useRef(activeTab);
  const hoveredTabRef = useRef(hoveredTab);
  const lastNavWidthRef = useRef<number>(0);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    hoveredTabRef.current = hoveredTab;
  }, [hoveredTab]);

  // Keep droplet locked to tab bounds across viewport resizes or webfont loads
  // without cancelling active liquid transitions during hover or tab switches.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;

    lastNavWidthRef.current = nav.getBoundingClientRect().width;

    const syncBounds = (forceSnap: boolean) => {
      const currentWidth = nav.getBoundingClientRect().width;
      if (!forceSnap && Math.abs(currentWidth - lastNavWidthRef.current) < 0.5) {
        return;
      }
      lastNavWidthRef.current = currentWidth;
      const rect = measureTab(activeTabRef.current);
      if (rect) {
        snapDropletTo(rect);
      }
      if (hoveredTabRef.current) {
        setHoverRect(measureTab(hoveredTabRef.current));
      }
    };

    const ro = new ResizeObserver(() => syncBounds(false));
    ro.observe(nav);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => syncBounds(true));
    }

    return () => ro.disconnect();
  }, [items, measureTab, snapDropletTo]);

  const spawnRipple = useCallback(
    (tabId: string, clientX?: number, clientY?: number) => {
      if (prefersReducedMotion) return;
      const nav = navRef.current;
      const btn = buttonRefs.current[tabId];
      if (!nav || !btn) return;
      const navRect = nav.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const x =
        typeof clientX === 'number'
          ? clientX - navRect.left
          : btnRect.left - navRect.left + btnRect.width / 2;
      const y =
        typeof clientY === 'number'
          ? clientY - navRect.top
          : btnRect.top - navRect.top + btnRect.height / 2;
      const size = Math.max(btnRect.width, btnRect.height) * 1.5;
      const id = ++rippleSeqRef.current;
      setRipples((prev) => [...prev.slice(-3), {id, x, y, size}]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 680);
    },
    [prefersReducedMotion],
  );

  const handleHoverEnter = useCallback(
    (tabId: string) => {
      setHoveredTab(tabId);
      setHoverRect(measureTab(tabId));
    },
    [measureTab],
  );

  return (
    <nav
      ref={navRef}
      aria-label="Main navigation"
      onMouseLeave={() => {
        setHoveredTab(null);
        setHoverRect(null);
      }}
      className="echo-header-nav relative hidden md:flex items-center gap-0.5 lg:gap-1 p-1 rounded-full overflow-hidden font-['Outfit',var(--font-display)] text-[14px] lg:text-[15px] font-semibold tracking-[-0.01em]"
    >
      {/* Subtle frosted water-mist lens following hovered inactive tab */}
      <AnimatePresence>
        {hoverRect && hoveredTab && hoveredTab !== activeTab && (
          <motion.span
            key="liquid-hover-lens"
            aria-hidden="true"
            initial={{
              opacity: 0,
              x: hoverRect.left,
              width: hoverRect.width,
              scale: 0.94,
            }}
            animate={{
              opacity: 1,
              x: hoverRect.left,
              width: hoverRect.width,
              scale: 1,
            }}
            exit={{opacity: 0, scale: 0.95}}
            transition={
              prefersReducedMotion
                ? {duration: 0}
                : {type: 'spring', stiffness: 420, damping: 32, mass: 0.6}
            }
            className="echo-nav-hover-lens pointer-events-none absolute top-1 bottom-1 left-0 rounded-full z-0"
          />
        )}
      </AnimatePresence>

      {/* Active iOS Liquid Glass Water Droplet */}
      <motion.span
        aria-hidden="true"
        style={{
          x: dropletX,
          width: dropletWidth,
          scaleY: scaleYMv,
        }}
        animate={{
          opacity: isVisible ? 1 : 0,
        }}
        transition={prefersReducedMotion ? {duration: 0} : {opacity: {duration: 0.22}}}
        className="echo-nav-liquid-pill pointer-events-none absolute top-1 bottom-1 left-0 rounded-full z-[1] overflow-hidden"
      >
        {/* Top curved glass meniscus specular highlight */}
        <motion.span
          aria-hidden="true"
          style={{scaleX: meniscusScaleX}}
          className="echo-nav-liquid-meniscus absolute inset-x-1.5 top-[1px] h-[52%] rounded-full"
        />
        {/* Bottom soft caustic water glow */}
        <span aria-hidden="true" className="echo-nav-liquid-caustic absolute inset-x-2 bottom-[1px] h-[38%] rounded-full" />
        {/* Travelling specular sheen wave on each tab transition */}
        {!prefersReducedMotion && sheenTick > 0 && (
          <span key={sheenTick} aria-hidden="true" className="echo-nav-liquid-sheen" />
        )}
      </motion.span>

      {/* Water surface ripple rings triggered on click */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full overflow-hidden z-[2]">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{opacity: 0.65, scale: 0.12}}
              animate={{opacity: 0, scale: 1.48}}
              exit={{opacity: 0}}
              transition={{duration: 0.64, ease: [0.16, 1, 0.3, 1]}}
              style={{
                left: r.x - r.size / 2,
                top: r.y - r.size / 2,
                width: r.size,
                height: r.size,
              }}
              className="echo-nav-water-ripple absolute rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>

      {items.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[item.id] = el;
            }}
            type="button"
            data-active={isActive ? 'true' : 'false'}
            onMouseEnter={() => handleHoverEnter(item.id)}
            onFocus={() => handleHoverEnter(item.id)}
            onClick={(e) => {
              spawnRipple(item.id, e.clientX || undefined, e.clientY || undefined);
              onSelectTab(item.id);
            }}
            aria-label={
              item.id === 'notifications'
                ? `Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`
                : undefined
            }
            aria-current={isActive ? 'page' : undefined}
            className={`echo-nav-tab relative z-10 px-3 lg:px-4 py-1.5 rounded-full whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 active:scale-[0.95] ${
              item.id === 'notifications' ? 'inline-flex items-center gap-1.5' : ''
            } ${
              isActive
                ? 'text-blue-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <motion.span
              className={`echo-nav-tab-label ${
                item.id === 'notifications' ? 'inline-flex items-center gap-1.5' : 'inline-block'
              }`}
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      scale: isActive ? 1.02 : 1,
                    }
              }
              transition={{type: 'spring', stiffness: 450, damping: 24}}
            >
              {item.id === 'notifications' && <Bell className="w-4 h-4 shrink-0" />}
              <span>{item.label}</span>
              {item.id === 'notifications' && unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono-tabular text-[11px] leading-none font-semibold">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </motion.span>
          </button>
        );
      })}
    </nav>
  );
}
