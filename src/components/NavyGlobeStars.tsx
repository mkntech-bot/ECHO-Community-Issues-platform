import {useEffect, useRef, type RefObject} from 'react';
import type * as maplibregl from 'maplibre-gl';

interface StarSpec {
  nx: number;
  ny: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: string;
  depth: number;
  crossGlow: boolean;
}

function createSeededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStars(count: number): StarSpec[] {
  const rng = createSeededRng(20260417);
  const palette = [
    '248, 250, 252', // Crisp white
    '226, 232, 240', // Cool slate-white
    '186, 230, 253', // Ice sky
    '147, 197, 253', // Soft sapphire
    '254, 243, 199', // Warm distant starlight
  ];

  const stars: StarSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    const tierRoll = rng();
    const isAnchor = tierRoll > 0.955;
    const isMedium = !isAnchor && tierRoll > 0.72;
    const radius = isAnchor
      ? 1.55 + rng() * 0.75
      : isMedium
        ? 0.95 + rng() * 0.55
        : 0.45 + rng() * 0.5;

    const colorPick = rng();
    const color =
      colorPick > 0.92
        ? palette[4]
        : colorPick > 0.72
          ? palette[2]
          : colorPick > 0.55
            ? palette[3]
            : colorPick > 0.25
              ? palette[0]
              : palette[1];

    stars.push({
      nx: rng(),
      ny: rng(),
      radius,
      baseAlpha: isAnchor ? 0.78 + rng() * 0.22 : isMedium ? 0.48 + rng() * 0.36 : 0.22 + rng() * 0.38,
      twinkleSpeed: 0.55 + rng() * 1.45,
      twinklePhase: rng() * Math.PI * 2,
      color,
      depth: isAnchor ? 0.85 : isMedium ? 0.55 : 0.3,
      crossGlow: isAnchor && rng() > 0.35,
    });
  }
  return stars;
}

const STAR_CATALOG = buildStars(210);

interface NavyGlobeStarsProps {
  mapRef: RefObject<maplibregl.Map | null>;
  mapReady: boolean;
}

export function NavyGlobeStars({mapRef, mapReady}: NavyGlobeStarsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 640;
    const stars = isSmallScreen ? STAR_CATALOG.slice(0, 145) : STAR_CATALOG;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastDrawTime = 0;
    let offsetX = 0;
    let offsetY = 0;

    const syncOffsetFromMap = () => {
      const map = mapRef.current;
      if (!map) return;
      try {
        const center = map.getCenter();
        // Map longitude (-180..180) and latitude (-90..90) into gentle parallax drift
        offsetX = (-center.lng / 360) * Math.max(width, 640) * 0.42;
        offsetY = (center.lat / 180) * Math.max(height, 480) * 0.28;
      } catch {
        // Ignore if map isn't ready yet
      }
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      syncOffsetFromMap();
    };

    const drawFrame = (timeMs: number) => {
      if (width <= 0 || height <= 0) return;
      const tSec = timeMs * 0.001;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < stars.length; i += 1) {
        const star = stars[i];
        const rawX = star.nx * width + offsetX * star.depth;
        const rawY = star.ny * height + offsetY * star.depth;
        const x = ((rawX % width) + width) % width;
        const y = ((rawY % height) + height) % height;

        const twinkle = reducedMotion
          ? 1
          : 0.72 + 0.28 * Math.sin(tSec * star.twinkleSpeed + star.twinklePhase);
        const alpha = Math.max(0.08, Math.min(1, star.baseAlpha * twinkle));

        if (star.crossGlow) {
          const haloRadius = star.radius * 3.4;
          const halo = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
          halo.addColorStop(0, `rgba(${star.color}, ${(alpha * 0.45).toFixed(3)})`);
          halo.addColorStop(1, `rgba(${star.color}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
          ctx.fill();

          const arm = star.radius * 2.7;
          ctx.strokeStyle = `rgba(${star.color}, ${(alpha * 0.36).toFixed(3)})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(x - arm, y);
          ctx.lineTo(x + arm, y);
          ctx.moveTo(x, y - arm);
          ctx.lineTo(x, y + arm);
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(${star.color}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const handleMapMove = () => {
      syncOffsetFromMap();
      if (reducedMotion) {
        drawFrame(0);
      }
    };

    const map = mapRef.current;
    map?.on('move', handleMapMove);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => {
        resize();
        drawFrame(performance.now());
      });
      resizeObserver.observe(canvas.parentElement);
    }

    resize();
    drawFrame(0);

    const tick = (now: number) => {
      if (document.visibilityState === 'visible') {
        // Throttle smoothly to ~30fps to stay featherlight on mobile battery
        if (now - lastDrawTime >= 32) {
          lastDrawTime = now;
          syncOffsetFromMap();
          drawFrame(now);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      map?.off('move', handleMapMove);
    };
  }, [mapRef, mapReady]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_48%,#0b1b3a_0%,#060d1f_56%,#030712_100%)]"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(29,78,216,0.14)_0%,transparent_58%)]" />
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
