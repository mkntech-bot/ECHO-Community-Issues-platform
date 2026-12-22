import {useEffect, useRef, type RefObject} from 'react';
import type * as maplibregl from 'maplibre-gl';

interface CloudRibbon {
  nx: number;
  ny: number;
  rx: number;
  ry: number;
  angle: number;
  alpha: number;
  speed: number;
  depth: number;
  tint: string;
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

function buildCloudRibbons(): CloudRibbon[] {
  const rng = createSeededRng(8842109);
  const tints = ['255, 255, 255', '244, 249, 255', '232, 244, 254'];
  const ribbons: CloudRibbon[] = [];
  for (let i = 0; i < 8; i += 1) {
    ribbons.push({
      nx: rng(),
      ny: 0.1 + rng() * 0.8,
      rx: 180 + rng() * 240,
      ry: 34 + rng() * 48,
      angle: (rng() - 0.5) * 0.14,
      alpha: 0.16 + rng() * 0.18,
      speed: 1.6 + rng() * 2.4,
      depth: 0.14 + rng() * 0.2,
      tint: tints[i % tints.length],
    });
  }
  return ribbons;
}

const CLOUD_RIBBONS = buildCloudRibbons();

interface DaylightGlobeSkyProps {
  mapRef: RefObject<maplibregl.Map | null>;
  mapReady: boolean;
}

export function DaylightGlobeSky({mapRef, mapReady}: DaylightGlobeSkyProps) {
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
    const clouds = isSmallScreen ? CLOUD_RIBBONS.slice(0, 5) : CLOUD_RIBBONS;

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
        offsetX = (-center.lng / 360) * Math.max(width, 640) * 0.26;
        offsetY = (center.lat / 180) * Math.max(height, 480) * 0.16;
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
      const tSec = reducedMotion ? 0 : timeMs * 0.001;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < clouds.length; i += 1) {
        const c = clouds[i];
        const spanW = width + c.rx * 2.4;
        const rawX = c.nx * spanW + tSec * c.speed + offsetX * c.depth;
        const x = (((rawX % spanW) + spanW) % spanW) - c.rx * 1.2;
        const rawY = c.ny * height + offsetY * (c.depth * 0.55);
        const y = ((rawY % height) + height) % height;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.angle);
        ctx.scale(1, c.ry / c.rx);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, c.rx);
        grad.addColorStop(0, `rgba(${c.tint}, ${c.alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${c.tint}, ${(c.alpha * 0.38).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${c.tint}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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
        if (now - lastDrawTime >= 40) {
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
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[linear-gradient(180deg,#f7faff_0%,#e6f0fb_50%,#cfe2f6_100%)]"
    >
      {/* Subtle sunlit atmospheric bloom */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_46%_at_20%_18%,rgba(255,252,242,0.85)_0%,rgba(224,242,254,0.22)_50%,transparent_76%)]" />
      {/* Calm cerulean horizon glow behind Earth */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(59,130,246,0.14)_0%,rgba(147,197,253,0.12)_38%,transparent_68%)]" />
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
