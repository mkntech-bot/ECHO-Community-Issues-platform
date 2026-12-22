import {useEffect, useMemo, useRef, useState} from 'react';
import * as maplibregl from 'maplibre-gl';
import type {SkySpecification, StyleSpecification} from 'maplibre-gl';
import maplibreWorkerCode from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';

if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
  try {
    const workerBlob = new Blob([maplibreWorkerCode], {type: 'text/javascript'});
    maplibregl.setWorkerUrl(URL.createObjectURL(workerBlob));
  } catch {
    // Fallback to MapLibre default worker resolution if Blob URLs are restricted
  }
}
import {
  ArrowRight,
  ChevronDown,
  Clock,
  Crosshair,
  Filter,
  ImageOff,
  Loader2,
  MapPin,
  Moon,
  RotateCcw,
  Search,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import {
  type AdminRecord,
  type CommunityIssue,
  ESCALATION_TIERS,
  ISSUE_CATEGORIES,
  TIER_LABELS,
  type VerifiedLeaderDirectory,
} from '../lib/echoTypes';
import {
  formatShortDate,
  searchInternationalPlaces,
  type GeocodeResult,
} from '../lib/echoLogic';
import {INTERNATIONAL_LOCATIONS} from '../lib/locations';
import {NavyGlobeStars} from './NavyGlobeStars';
import {DaylightGlobeSky} from './DaylightGlobeSky';
import {LiquidWaterButton} from './LiquidWaterButton';

interface CommunityMapProps {
  issues: CommunityIssue[];
  allIssues?: CommunityIssue[];
  centerCoords: [number, number];
  defaultZoom: number;
  selectedIssueId: string | null;
  pickLocationMode: boolean;
  pickedCoords: {lat: number; lng: number} | null;
  theme: 'light' | 'dark';
  myLeaderDir?: VerifiedLeaderDirectory | null;
  adminRecord?: AdminRecord | null;
  onToggleTheme: () => void;
  onSelectIssue: (issue: CommunityIssue) => void;
  onPickCoords: (coords: {lat: number; lng: number}) => void;
  onCancelPickMode?: () => void;
}

const ISSUES_SOURCE_ID = 'echo-issues';
const ISSUES_HALO_LAYER_ID = 'echo-issues-selected-halo';
const ISSUES_POINTS_LAYER_ID = 'echo-issues-points';
const ISSUES_CLUSTERS_LAYER_ID = 'echo-issues-clusters';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isLowPowerViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8;
  return window.innerWidth < 640 || cores <= 4;
}

function computeGlobeMinZoom(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0.8;
  const minDim = Math.min(width, height);
  const targetDiameter = Math.max(200, minDim * 0.74);
  const z = Math.log2((targetDiameter * Math.PI) / 512);
  return Math.max(0.35, Math.min(2.6, Math.round(z * 100) / 100));
}

function buildSkySpec(isDark: boolean): SkySpecification {
  return isDark
    ? {
        'sky-color': 'rgba(6, 13, 31, 0)',
        'horizon-color': 'rgba(29, 78, 216, 0.88)',
        'sky-horizon-blend': 0.55,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.92, 5, 0.65, 8, 0],
      }
    : {
        'sky-color': 'rgba(220, 231, 243, 0)',
        'horizon-color': 'rgba(96, 165, 250, 0.72)',
        'sky-horizon-blend': 0.5,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 5, 0.6, 8, 0],
      };
}

const DARK_VECTOR_LAYER_IDS = [
  'dark-landcover-wood',
  'dark-landuse-park',
  'dark-landuse-residential',
  'dark-water',
  'dark-waterway',
  'dark-building',
  'dark-road-path',
  'dark-road-minor',
  'dark-road-major',
  'dark-road-motorway',
  'dark-railway',
  'dark-boundary-state',
  'dark-boundary-country',
  'dark-water-name',
  'dark-road-name',
  'dark-place-other',
  'dark-place-village',
  'dark-place-city',
  'dark-place-country',
] as const;

const PLACE_LABEL_EXPRESSION: maplibregl.ExpressionSpecification = [
  'coalesce',
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

function buildEchoMapStyle(isDark: boolean): StyleSpecification {
  const darkVisibility = isDark ? 'visible' : 'none';
  const lightVisibility = isDark ? 'none' : 'visible';

  return {
    version: 8,
    projection: {type: 'globe'},
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: buildSkySpec(isDark),
    light: {
      anchor: 'viewport',
      color: '#ffffff',
      intensity: isDark ? 0.35 : 0.25,
      position: [1.5, 90, 60],
    },
    sources: {
      'esri-world-imagery': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 17,
        attribution: 'Imagery &copy; Esri',
      },
      'esri-world-boundaries': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 12,
      },
      'osm-street': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      },
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '&copy; OpenFreeMap &copy; OpenStreetMap contributors',
      },
      [ISSUES_SOURCE_ID]: {
        type: 'geojson',
        data: {type: 'FeatureCollection', features: []},
        cluster: true,
        clusterMaxZoom: 17,
        clusterRadius: 34,
        clusterProperties: {
          unresolvedCount: ['+', ['case', ['==', ['get', 'status'], 'unresolved'], 1, 0]],
          resolvedCount: ['+', ['case', ['==', ['get', 'status'], 'resolved'], 1, 0]],
        },
      },
    },
    layers: [
      {
        id: 'echo-canvas-bg',
        type: 'background',
        paint: {
          'background-color': isDark ? '#091324' : '#dce7f3',
        },
      },
      {
        id: 'dark-landcover-wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        minzoom: 4,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
          ['==', ['get', 'class'], 'wood'],
        ],
        layout: {visibility: darkVisibility},
        paint: {
          'fill-color': '#0d1d35',
          'fill-opacity': 0.65,
        },
      },
      {
        id: 'dark-landuse-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        minzoom: 5,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
          ['==', ['get', 'class'], 'park'],
        ],
        layout: {visibility: darkVisibility},
        paint: {
          'fill-color': '#0e2439',
          'fill-opacity': 0.72,
        },
      },
      {
        id: 'dark-landuse-residential',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        minzoom: 6,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
          ['==', ['get', 'class'], 'residential'],
        ],
        layout: {visibility: darkVisibility},
        paint: {
          'fill-color': '#0e1b33',
          'fill-opacity': 0.75,
        },
      },
      {
        id: 'dark-water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        minzoom: 4,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
          ['!=', ['get', 'brunnel'], 'tunnel'],
        ],
        layout: {visibility: darkVisibility},
        paint: {
          'fill-color': '#050c1a',
        },
      },
      {
        id: 'dark-waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 7,
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#061024',
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 16, 4],
        },
      },
      {
        id: 'dark-building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13,
        filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
        layout: {visibility: darkVisibility},
        paint: {
          'fill-color': '#132445',
          'fill-outline-color': '#1b3159',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.3, 15, 0.85],
        },
      },
      {
        id: 'dark-road-path',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 14,
        filter: [
          'all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['==', ['get', 'class'], 'path'],
        ],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#1c335c',
          'line-dasharray': [2, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 18, 2.2],
        },
      },
      {
        id: 'dark-road-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: [
          'all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['match', ['get', 'class'], ['minor', 'service', 'track'], true, false],
        ],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#1c3259',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 11, 0.7, 14, 2, 18, 8],
        },
      },
      {
        id: 'dark-road-major',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7,
        filter: [
          'all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk'], true, false],
        ],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#294880',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, 0.8, 12, 2.6, 18, 12],
        },
      },
      {
        id: 'dark-road-motorway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5,
        filter: [
          'all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['==', ['get', 'class'], 'motorway'],
        ],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#3761a8',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 1, 12, 3.6, 18, 16],
        },
      },
      {
        id: 'dark-railway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: [
          'all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['==', ['get', 'class'], 'rail'],
        ],
        layout: {visibility: darkVisibility},
        paint: {
          'line-color': '#233c66',
          'line-dasharray': [3, 3],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 2],
        },
      },
      {
        id: 'dark-boundary-state',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        minzoom: 4,
        filter: ['==', ['get', 'admin_level'], 4],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#2b4778',
          'line-dasharray': [2, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 12, 2],
        },
      },
      {
        id: 'dark-boundary-country',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        minzoom: 4,
        filter: ['==', ['get', 'admin_level'], 2],
        layout: {
          visibility: darkVisibility,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#426bb3',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.2, 12, 3],
        },
      },
      {
        id: 'dark-water-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        minzoom: 8,
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        layout: {
          visibility: darkVisibility,
          'symbol-placement': 'line',
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': '#5d8ad1',
          'text-halo-color': '#050c1a',
          'text-halo-width': 1.2,
        },
      },
      {
        id: 'dark-road-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 12,
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        layout: {
          visibility: darkVisibility,
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': 10.5,
          'text-max-angle': 30,
        },
        paint: {
          'text-color': '#9eb5d9',
          'text-halo-color': '#091324',
          'text-halo-width': 1.2,
        },
      },
      {
        id: 'dark-place-other',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 11,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          [
            'match',
            ['get', 'class'],
            ['suburb', 'neighbourhood', 'hamlet', 'isolated_dwelling'],
            true,
            false,
          ],
        ],
        layout: {
          visibility: darkVisibility,
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': '#94acd1',
          'text-halo-color': '#091324',
          'text-halo-width': 1.2,
        },
      },
      {
        id: 'dark-place-village',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 7,
        maxzoom: 16,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['match', ['get', 'class'], ['village', 'town'], true, false],
        ],
        layout: {
          visibility: darkVisibility,
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10, 14, 13],
        },
        paint: {
          'text-color': '#c7d8f2',
          'text-halo-color': '#091324',
          'text-halo-width': 1.4,
        },
      },
      {
        id: 'dark-place-city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 4,
        maxzoom: 14,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['match', ['get', 'class'], ['city', 'state'], true, false],
        ],
        layout: {
          visibility: darkVisibility,
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 10, 15],
        },
        paint: {
          'text-color': '#e2ecfa',
          'text-halo-color': '#091324',
          'text-halo-width': 1.5,
        },
      },
      {
        id: 'dark-place-country',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 4,
        maxzoom: 7,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['==', ['get', 'class'], 'country'],
        ],
        layout: {
          visibility: darkVisibility,
          'text-field': PLACE_LABEL_EXPRESSION,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 7, 14],
          'text-transform': 'uppercase',
        },
        paint: {
          'text-color': '#cbd9ef',
          'text-halo-color': '#091324',
          'text-halo-width': 1.6,
        },
      },
      {
        id: 'street-light',
        type: 'raster',
        source: 'osm-street',
        minzoom: 4,
        maxzoom: 22,
        layout: {
          visibility: lightVisibility,
        },
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.2, 0, 6.4, 1],
          'raster-contrast': 0.04,
          'raster-saturation': 0.04,
          'raster-fade-duration': 200,
        },
      },
      {
        id: 'globe-imagery',
        type: 'raster',
        source: 'esri-world-imagery',
        minzoom: 0,
        maxzoom: 8,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.2, 1, 6.8, 0],
          'raster-brightness-max': isDark ? 0.78 : 1,
          'raster-brightness-min': isDark ? 0.04 : 0,
          'raster-contrast': isDark ? 0.16 : 0.04,
          'raster-saturation': isDark ? -0.08 : 0.06,
          'raster-fade-duration': 200,
        },
      },
      {
        id: 'globe-boundaries',
        type: 'raster',
        source: 'esri-world-boundaries',
        minzoom: 0,
        maxzoom: 8,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.2, 0.92, 6.5, 0],
          'raster-fade-duration': 200,
        },
      },
      {
        id: ISSUES_HALO_LAYER_ID,
        type: 'circle',
        source: ISSUES_SOURCE_ID,
        filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'id'], '']],
        paint: {
          'circle-radius': 17,
          'circle-color': isDark ? 'rgba(56,189,248,0.42)' : 'rgba(29,78,216,0.28)',
          'circle-pitch-alignment': 'viewport',
        },
      },
      {
        id: ISSUES_POINTS_LAYER_ID,
        type: 'circle',
        source: ISSUES_SOURCE_ID,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': 9.5,
          'circle-color': [
            'case',
            ['==', ['get', 'status'], 'unresolved'],
            '#DC2626',
            '#16A34A',
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
          'circle-pitch-alignment': 'viewport',
        },
      },
      {
        id: ISSUES_CLUSTERS_LAYER_ID,
        type: 'symbol',
        source: ISSUES_SOURCE_ID,
        filter: ['has', 'point_count'],
        layout: {
          'icon-image': [
            'concat',
            'echo-cluster-',
            ['case', ['>', ['get', 'unresolvedCount'], 0], 'u-', 'r-'],
            ['to-string', ['get', 'point_count']],
          ],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-size': 1,
        },
      },
    ],
  };
}

function createClusterBadgeImage(id: string): ImageData | null {
  const match = /^echo-cluster-(u|r)-(\d+)$/.exec(id);
  if (!match) return null;

  const hasUnresolved = match[1] === 'u';
  const count = Number.parseInt(match[2], 10);
  const size = count >= 100 ? 36 : count >= 10 ? 32 : 28;
  const pad = 5;
  const total = size + pad * 2;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = total * scale;
  canvas.height = total * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  const cx = total / 2;
  const cy = total / 2;
  const radius = size / 2;

  // Soft outer halo
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
  ctx.fillStyle = hasUnresolved ? 'rgba(220,38,38,0.24)' : 'rgba(22,163,74,0.24)';
  ctx.fill();

  // Main status circle
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1.25, 0, Math.PI * 2);
  ctx.fillStyle = hasUnresolved ? '#DC2626' : '#16A34A';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Count label
  const label = count >= 1000 ? `${Math.floor(count / 100) / 10}k` : String(count);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${count >= 100 ? 11 : 12}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function buildSafeTooltipNode(text: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

function buildClusterPopupNode(
  cluster: {
    issues: CommunityIssue[];
    unresolvedCount: number;
    resolvedCount: number;
  },
  isDark: boolean,
  onSelect: (issue: CommunityIssue) => void,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.minWidth = '224px';
  wrapper.style.maxWidth = '276px';

  const header = document.createElement('div');
  header.style.paddingBottom = '8px';
  header.style.marginBottom = '6px';
  header.style.borderBottom = isDark ? '1px solid #1e3358' : '1px solid #e2e8f0';

  const titleEl = document.createElement('div');
  titleEl.style.fontSize = '12px';
  titleEl.style.fontWeight = '700';
  titleEl.style.color = isDark ? '#f1f5f9' : '#0f172a';
  titleEl.textContent = `${cluster.issues.length} issues at this spot`;
  header.appendChild(titleEl);

  const subEl = document.createElement('div');
  subEl.style.fontSize = '11px';
  subEl.style.marginTop = '2px';
  subEl.style.color = isDark ? '#94a3b8' : '#475569';
  const parts: string[] = [];
  if (cluster.unresolvedCount > 0) parts.push(`${cluster.unresolvedCount} unresolved`);
  if (cluster.resolvedCount > 0) parts.push(`${cluster.resolvedCount} resolved`);
  subEl.textContent = parts.join(' · ');
  header.appendChild(subEl);

  wrapper.appendChild(header);

  const list = document.createElement('div');
  list.style.maxHeight = '216px';
  list.style.overflowY = 'auto';
  list.style.display = 'flex';
  list.style.flexDirection = 'column';
  list.style.gap = '4px';

  for (const issue of cluster.issues) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.display = 'flex';
    btn.style.alignItems = 'flex-start';
    btn.style.gap = '8px';
    btn.style.width = '100%';
    btn.style.textAlign = 'left';
    btn.style.padding = '8px';
    btn.style.borderRadius = '8px';
    btn.style.border = 'none';
    btn.style.background = 'transparent';
    btn.style.cursor = 'pointer';
    btn.style.color = isDark ? '#f1f5f9' : '#0f172a';
    btn.addEventListener('mouseenter', () => {
      btn.style.background = isDark ? '#132547' : '#f1f5f9';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'transparent';
    });
    btn.addEventListener('click', () => onSelect(issue));

    const dot = document.createElement('span');
    dot.style.width = '9px';
    dot.style.height = '9px';
    dot.style.borderRadius = '9999px';
    dot.style.marginTop = '4px';
    dot.style.flexShrink = '0';
    dot.style.background = issue.status === 'unresolved' ? '#DC2626' : '#16A34A';
    btn.appendChild(dot);

    const textCol = document.createElement('div');
    textCol.style.minWidth = '0';
    textCol.style.flex = '1';

    const issueTitle = document.createElement('div');
    issueTitle.style.fontSize = '12px';
    issueTitle.style.fontWeight = '600';
    issueTitle.style.lineHeight = '1.3';
    issueTitle.style.overflow = 'hidden';
    issueTitle.style.textOverflow = 'ellipsis';
    issueTitle.style.whiteSpace = 'nowrap';
    issueTitle.textContent = issue.title;
    textCol.appendChild(issueTitle);

    const meta = document.createElement('div');
    meta.style.fontSize = '11px';
    meta.style.marginTop = '1px';
    meta.style.color = isDark ? '#94a3b8' : '#64748b';
    meta.textContent = `${issue.category} · ${issue.confirmationCount} confirmations`;
    textCol.appendChild(meta);

    btn.appendChild(textCol);
    list.appendChild(btn);
  }

  wrapper.appendChild(list);
  return wrapper;
}

function createPickerPinElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'echo-pin-wrapper';
  el.style.width = '28px';
  el.style.height = '28px';
  el.style.borderRadius = '9999px';
  el.style.background = '#1d4ed8';
  el.style.border = '3px solid #ffffff';
  el.style.boxShadow = '0 4px 14px rgba(15,23,42,0.45)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';

  const inner = document.createElement('div');
  inner.style.width = '7px';
  inner.style.height = '7px';
  inner.style.borderRadius = '9999px';
  inner.style.background = '#ffffff';
  el.appendChild(inner);
  return el;
}

type GeoJsonInput = Parameters<maplibregl.GeoJSONSource['setData']>[0];

function issuesToGeoJson(issues: CommunityIssue[]): GeoJsonInput {
  return {
    type: 'FeatureCollection',
    features: issues.map((issue) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [issue.lng, issue.lat],
      },
      properties: {
        id: issue.id,
        title: issue.title,
        status: issue.status,
      },
    })),
  };
}

export function CommunityMap({
  issues,
  allIssues,
  centerCoords,
  defaultZoom,
  selectedIssueId,
  pickLocationMode,
  pickedCoords,
  theme,
  myLeaderDir,
  adminRecord,
  onToggleTheme,
  onSelectIssue,
  onPickCoords,
  onCancelPickMode,
}: CommunityMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleLoadedRef = useRef(false);
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null);
  const clusterPopupRef = useRef<maplibregl.Popup | null>(null);
  const pickerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const prevCameraRef = useRef<{lat: number; lng: number; zoom: number} | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Scoped liquid tap/focus/type feedback for the map search bar
  const searchFormRef = useRef<HTMLFormElement | null>(null);
  const searchRippleIdRef = useRef(0);
  const [searchRipples, setSearchRipples] = useState<Array<{id: number; x: number; y: number}>>([]);
  const [searchSheenTick, setSearchSheenTick] = useState(0);
  const [searchWaveTick, setSearchWaveTick] = useState(0);

  const triggerSearchBounce = () => {
    const form = searchFormRef.current;
    if (!form || prefersReducedMotion()) return;
    form.classList.remove('echo-search-tapping');
    // Force reflow so rapid consecutive taps smoothly restart the elastic water bounce
    void form.offsetWidth;
    form.classList.add('echo-search-tapping');
  };

  const handleSearchPointerDown = (e: React.PointerEvent<HTMLFormElement>) => {
    if (prefersReducedMotion()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const id = ++searchRippleIdRef.current;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setSearchRipples((prev) => [...prev.slice(-2), {id, x, y}]);
    triggerSearchBounce();
  };

  const handleSearchFocus = (e: React.FocusEvent<HTMLFormElement>) => {
    if (prefersReducedMotion()) return;
    // Trigger sheen only when entering the search bar from outside
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setSearchSheenTick((t) => t + 1);
    }
  };

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unresolved' | 'resolved'>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');

  const [previewIssue, setPreviewIssue] = useState<CommunityIssue | null>(null);
  const [failedPreviewPhoto, setFailedPreviewPhoto] = useState(false);
  const [overviewExpanded, setOverviewExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  );

  useEffect(() => {
    setFailedPreviewPhoto(false);
  }, [previewIssue?.id]);

  const activeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (tierFilter !== 'all' ? 1 : 0);

  const filteredIssues = useMemo(
    () =>
      issues.filter((issue) => {
        if (categoryFilter !== 'all' && issue.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && issue.status !== statusFilter) return false;
        if (tierFilter !== 'all' && issue.escalationTier !== tierFilter) return false;
        return true;
      }),
    [issues, categoryFilter, statusFilter, tierFilter],
  );

  const filteredIssuesRef = useRef<CommunityIssue[]>(filteredIssues);
  filteredIssuesRef.current = filteredIssues;

  const issuesByIdRef = useRef<Map<string, CommunityIssue>>(new Map());
  issuesByIdRef.current = useMemo(
    () => new Map(filteredIssues.map((item) => [item.id, item])),
    [filteredIssues],
  );

  const pickLocationModeRef = useRef(pickLocationMode);
  pickLocationModeRef.current = pickLocationMode;

  const onPickCoordsRef = useRef(onPickCoords);
  onPickCoordsRef.current = onPickCoords;

  const isDarkRef = useRef(theme === 'dark');
  isDarkRef.current = theme === 'dark';

  // Compute real overview counts without extra queries
  const {unresolvedCount, resolvedCount, underReviewCount, archivedResolvedCount} = useMemo(() => {
    let unresolved = 0;
    let resolved = 0;
    let underReview = 0;
    for (const i of filteredIssues) {
      if (i.status === 'unresolved') unresolved += 1;
      else resolved += 1;
      if (i.moderationStatus === 'under_review') underReview += 1;
    }

    let archivedResolved = 0;
    if (allIssues && statusFilter !== 'unresolved') {
      const activeIds = new Set(issues.map((item) => item.id));
      for (const i of allIssues) {
        if (i.hiddenByModeration || i.status !== 'resolved' || activeIds.has(i.id)) continue;
        if (categoryFilter !== 'all' && i.category !== categoryFilter) continue;
        if (tierFilter !== 'all' && i.escalationTier !== tierFilter) continue;
        archivedResolved += 1;
      }
    }

    return {
      unresolvedCount: unresolved,
      resolvedCount: resolved,
      underReviewCount: underReview,
      archivedResolvedCount: archivedResolved,
    };
  }, [filteredIssues, allIssues, issues, categoryFilter, statusFilter, tierFilter]);

  // Keep previewIssue synchronized with live updates and close when full drawer opens
  useEffect(() => {
    if (selectedIssueId) {
      setPreviewIssue(null);
      return;
    }
    setPreviewIssue((prev) => {
      if (!prev) return null;
      return filteredIssues.find((i) => i.id === prev.id) || null;
    });
  }, [filteredIssues, selectedIssueId]);

  // Initialize MapLibre GL map once with seamless 2D Street Map <-> 3D Globe projection
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const lowPower = isLowPowerViewport();
    const initialMinZoom = computeGlobeMinZoom(container.clientWidth, container.clientHeight);
    const initialZoom = Math.max(defaultZoom, initialMinZoom);
    prevCameraRef.current = {
      lat: centerCoords[0],
      lng: centerCoords[1],
      zoom: defaultZoom,
    };

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: buildEchoMapStyle(isDarkRef.current),
        center: [centerCoords[1], centerCoords[0]],
        zoom: initialZoom,
        minZoom: initialMinZoom,
        maxZoom: 19,
        minPitch: 0,
        maxPitch: 60,
        renderWorldCopies: false,
        attributionControl: false,
        pixelRatio: Math.min(
          typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
          lowPower ? 1.5 : 2,
        ),
        maxTileCacheSize: lowPower ? 48 : 96,
        canvasContextAttributes: {
          alpha: true,
          antialias: !lowPower,
          powerPreference: lowPower ? 'default' : 'high-performance',
        },
      });
    } catch {
      setMapError('Interactive 3D map could not be initialized on this device.');
      return;
    }

    map.touchZoomRotate.disableRotation();

    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: false,
        showZoom: true,
      }),
      'bottom-right',
    );
    map.addControl(
      new maplibregl.AttributionControl({
        compact: typeof window !== 'undefined' ? window.innerWidth < 640 : false,
      }),
      'bottom-right',
    );

    map.setMissingStyleImageResolver((id: string) => {
      if (!id.startsWith('echo-cluster-') || map.hasImage(id)) return;
      const imageData = createClusterBadgeImage(id);
      if (imageData) {
        map.addImage(id, imageData, {pixelRatio: 2});
      }
    });

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      className: 'echo-hover-tooltip',
    });
    hoverPopupRef.current = hoverPopup;

    const loadFallbackTimer = window.setTimeout(() => {
      setMapReady(true);
    }, 2800);

    const handleLoad = () => {
      window.clearTimeout(loadFallbackTimer);
      styleLoadedRef.current = true;
      setMapReady(true);
      const source = map.getSource(ISSUES_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      source?.setData(issuesToGeoJson(filteredIssuesRef.current));
    };

    const handleStyleData = () => {
      if (map.isStyleLoaded()) {
        styleLoadedRef.current = true;
      }
    };

    const handleZoomEnd = () => {
      // Keep the spherical globe upright & centered when zoomed all the way out
      if (map.getZoom() < 4 && (map.getPitch() > 2 || Math.abs(map.getBearing()) > 2)) {
        map.easeTo({
          pitch: 0,
          bearing: 0,
          duration: prefersReducedMotion() ? 0 : 280,
        });
      }
    };

    const handlePointEnter = (
      e: maplibregl.MapMouseEvent & {features?: maplibregl.MapGeoJSONFeature[]},
    ) => {
      if (pickLocationModeRef.current) return;
      const feature = e.features?.[0];
      const id = feature?.properties?.id;
      if (typeof id !== 'string') return;
      const issue = issuesByIdRef.current.get(id);
      if (!issue) return;
      map.getCanvas().style.cursor = 'pointer';
      hoverPopup
        .setLngLat([issue.lng, issue.lat])
        .setDOMContent(
          buildSafeTooltipNode(
            `${issue.status === 'unresolved' ? 'Unresolved' : 'Resolved'} · ${issue.title}`,
          ),
        )
        .addTo(map);
    };

    const handleClusterEnter = (
      e: maplibregl.MapMouseEvent & {features?: maplibregl.MapGeoJSONFeature[]},
    ) => {
      if (pickLocationModeRef.current) return;
      const feature = e.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const count = Number(feature.properties?.point_count || 0);
      const unresolved = Number(feature.properties?.unresolvedCount || 0);
      const resolved = Number(feature.properties?.resolvedCount || 0);
      const summary =
        unresolved > 0 && resolved > 0
          ? `${count} issues (${unresolved} unresolved, ${resolved} resolved)`
          : unresolved > 0
            ? `${count} unresolved issues`
            : `${count} resolved issues`;
      map.getCanvas().style.cursor = 'pointer';
      hoverPopup
        .setLngLat(feature.geometry.coordinates as [number, number])
        .setDOMContent(buildSafeTooltipNode(summary))
        .addTo(map);
    };

    const handleMarkerLeave = () => {
      map.getCanvas().style.cursor = pickLocationModeRef.current ? 'crosshair' : '';
      hoverPopup.remove();
    };

    const handlePointClick = (
      e: maplibregl.MapMouseEvent & {features?: maplibregl.MapGeoJSONFeature[]},
    ) => {
      if (pickLocationModeRef.current) {
        onPickCoordsRef.current({lat: e.lngLat.lat, lng: e.lngLat.lng});
        return;
      }
      const feature = e.features?.[0];
      const id = feature?.properties?.id;
      if (typeof id !== 'string') return;
      const issue = issuesByIdRef.current.get(id);
      if (!issue) return;
      hoverPopup.remove();
      clusterPopupRef.current?.remove();
      setSearchResults([]);
      setPreviewIssue(issue);
    };

    const handleClusterClick = async (
      e: maplibregl.MapMouseEvent & {features?: maplibregl.MapGeoJSONFeature[]},
    ) => {
      if (pickLocationModeRef.current) {
        onPickCoordsRef.current({lat: e.lngLat.lat, lng: e.lngLat.lng});
        return;
      }
      const feature = e.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const clusterId = Number(feature.properties?.cluster_id);
      const pointCount = Number(feature.properties?.point_count || 0);
      const coords = feature.geometry.coordinates as [number, number];
      const source = map.getSource(ISSUES_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (!source || Number.isNaN(clusterId)) return;

      hoverPopup.remove();
      clusterPopupRef.current?.remove();
      setSearchResults([]);

      try {
        const expansionZoom = await source.getClusterExpansionZoom(clusterId);
        const currentZoom = map.getZoom();

        if (currentZoom < 17 && expansionZoom > currentZoom + 0.15 && expansionZoom <= 18.5) {
          map.easeTo({
            center: coords,
            zoom: Math.min(expansionZoom + 0.25, 18.5),
            duration: prefersReducedMotion() ? 0 : 480,
          });
          return;
        }

        const leafFeatures = await source.getClusterLeaves(
          clusterId,
          Math.min(Math.max(pointCount, 1), 100),
          0,
        );
        const clusterIssues: CommunityIssue[] = [];
        let unresolvedCount = 0;
        let resolvedCount = 0;
        for (const leaf of leafFeatures) {
          const leafId = leaf.properties?.id;
          if (typeof leafId !== 'string') continue;
          const matched = issuesByIdRef.current.get(leafId);
          if (!matched) continue;
          clusterIssues.push(matched);
          if (matched.status === 'unresolved') unresolvedCount += 1;
          else resolvedCount += 1;
        }

        if (clusterIssues.length === 0) return;

        const popup = new maplibregl.Popup({maxWidth: '295px', offset: 14});
        const popupNode = buildClusterPopupNode(
          {issues: clusterIssues, unresolvedCount, resolvedCount},
          isDarkRef.current,
          (picked) => {
            popup.remove();
            setPreviewIssue(picked);
          },
        );
        popup.setLngLat(coords).setDOMContent(popupNode).addTo(map);
        clusterPopupRef.current = popup;
      } catch {
        // Fallback gently zoom closer if worker query is interrupted
        map.easeTo({
          center: coords,
          zoom: Math.min(map.getZoom() + 2, 18),
          duration: prefersReducedMotion() ? 0 : 400,
        });
      }
    };

    const handleMapClick = (e: maplibregl.MapMouseEvent) => {
      if (pickLocationModeRef.current) {
        onPickCoordsRef.current({lat: e.lngLat.lat, lng: e.lngLat.lng});
        return;
      }
      const hit = map.queryRenderedFeatures(e.point, {
        layers: [ISSUES_POINTS_LAYER_ID, ISSUES_CLUSTERS_LAYER_ID],
      });
      if (hit.length > 0) return;
      setPreviewIssue(null);
      setSearchResults([]);
      clusterPopupRef.current?.remove();
    };

    const handleMapError = (ev: maplibregl.ErrorEvent) => {
      const msg = ev?.error?.message || '';
      if (msg.includes('Worker failed to load')) {
        setMapError('Interactive 3D map worker could not start. Tap reload to retry.');
      }
    };

    const handleContextLost = (ev: maplibregl.MapContextEvent) => {
      ev.originalEvent?.preventDefault?.();
      setMapError('Graphics context was paused. Tap reload to restore the 3D globe.');
    };

    const handleContextRestored = () => {
      setMapError(null);
    };

    map.once('load', handleLoad);
    map.on('styledata', handleStyleData);
    map.on('zoomend', handleZoomEnd);
    map.on('mouseenter', ISSUES_POINTS_LAYER_ID, handlePointEnter);
    map.on('mouseleave', ISSUES_POINTS_LAYER_ID, handleMarkerLeave);
    map.on('mouseenter', ISSUES_CLUSTERS_LAYER_ID, handleClusterEnter);
    map.on('mouseleave', ISSUES_CLUSTERS_LAYER_ID, handleMarkerLeave);
    map.on('click', ISSUES_POINTS_LAYER_ID, handlePointClick);
    map.on('click', ISSUES_CLUSTERS_LAYER_ID, handleClusterClick);
    map.on('click', handleMapClick);
    map.on('error', handleMapError);
    map.on('webglcontextlost', handleContextLost);
    map.on('webglcontextrestored', handleContextRestored);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        const nextMinZoom = computeGlobeMinZoom(container.clientWidth, container.clientHeight);
        map.setMinZoom(nextMinZoom);
        map.resize();
        if (map.getZoom() < nextMinZoom) {
          map.setZoom(nextMinZoom);
        }
      });
      resizeObserver.observe(container);
    }

    mapRef.current = map;

    return () => {
      window.clearTimeout(loadFallbackTimer);
      resizeObserver?.disconnect();
      hoverPopup.remove();
      clusterPopupRef.current?.remove();
      clusterPopupRef.current = null;
      pickerMarkerRef.current?.remove();
      pickerMarkerRef.current = null;
      styleLoadedRef.current = false;
      map.off('load', handleLoad);
      map.off('styledata', handleStyleData);
      map.off('zoomend', handleZoomEnd);
      map.off('mouseenter', ISSUES_POINTS_LAYER_ID, handlePointEnter);
      map.off('mouseleave', ISSUES_POINTS_LAYER_ID, handleMarkerLeave);
      map.off('mouseenter', ISSUES_CLUSTERS_LAYER_ID, handleClusterEnter);
      map.off('mouseleave', ISSUES_CLUSTERS_LAYER_ID, handleMarkerLeave);
      map.off('click', ISSUES_POINTS_LAYER_ID, handlePointClick);
      map.off('click', ISSUES_CLUSTERS_LAYER_ID, handleClusterClick);
      map.off('click', handleMapClick);
      map.off('error', handleMapError);
      map.off('webglcontextlost', handleContextLost);
      map.off('webglcontextrestored', handleContextRestored);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Smoothly update map theme in-place without reloading or resetting the globe camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const isDark = theme === 'dark';

    const applyTheme = () => {
      try {
        map.setSky(buildSkySpec(isDark));
        if (map.getLayer('echo-canvas-bg')) {
          map.setPaintProperty(
            'echo-canvas-bg',
            'background-color',
            isDark ? '#091324' : '#dce7f3',
          );
        }
        if (map.getLayer('street-light')) {
          map.setLayoutProperty('street-light', 'visibility', isDark ? 'none' : 'visible');
        }
        for (const layerId of DARK_VECTOR_LAYER_IDS) {
          if (map.getLayer(layerId)) {
            map.setLayoutProperty(layerId, 'visibility', isDark ? 'visible' : 'none');
          }
        }
        if (map.getLayer('globe-imagery')) {
          map.setPaintProperty('globe-imagery', 'raster-brightness-max', isDark ? 0.78 : 1);
          map.setPaintProperty('globe-imagery', 'raster-brightness-min', isDark ? 0.04 : 0);
          map.setPaintProperty('globe-imagery', 'raster-contrast', isDark ? 0.16 : 0.04);
          map.setPaintProperty('globe-imagery', 'raster-saturation', isDark ? -0.08 : 0.06);
        }
        if (map.getLayer(ISSUES_HALO_LAYER_ID)) {
          map.setPaintProperty(
            ISSUES_HALO_LAYER_ID,
            'circle-color',
            isDark ? 'rgba(56,189,248,0.42)' : 'rgba(29,78,216,0.28)',
          );
        }
      } catch {
        // Ignore if style is still initializing
      }
    };

    if (styleLoadedRef.current || map.isStyleLoaded()) {
      applyTheme();
      return;
    }
    map.once('load', applyTheme);
    return () => {
      map.off('load', applyTheme);
    };
  }, [theme]);

  // Re-center map when user's preferred community coordinates change after mount
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const prev = prevCameraRef.current;
    if (
      prev &&
      prev.lat === centerCoords[0] &&
      prev.lng === centerCoords[1] &&
      prev.zoom === defaultZoom
    ) {
      return;
    }
    prevCameraRef.current = {
      lat: centerCoords[0],
      lng: centerCoords[1],
      zoom: defaultZoom,
    };
    map.flyTo({
      center: [centerCoords[1], centerCoords[0]],
      zoom: Math.max(defaultZoom, map.getMinZoom()),
      duration: prefersReducedMotion() ? 0 : 950,
    });
  }, [centerCoords[0], centerCoords[1], defaultZoom]);

  // Keep canvas cursor synchronized with pick-location mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickLocationMode ? 'crosshair' : '';
    if (pickLocationMode) {
      hoverPopupRef.current?.remove();
    }
    return () => {
      if (mapRef.current) {
        mapRef.current.getCanvas().style.cursor = '';
      }
    };
  }, [pickLocationMode]);

  // Push filtered issue GeoJSON updates into the clustered MapLibre source
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource(ISSUES_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(issuesToGeoJson(filteredIssues));
    }
  }, [filteredIssues]);

  // Highlight active/selected issue marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const activeId = selectedIssueId || previewIssue?.id || '';
    const applySelection = () => {
      if (map.getLayer(ISSUES_HALO_LAYER_ID)) {
        map.setFilter(ISSUES_HALO_LAYER_ID, [
          'all',
          ['!', ['has', 'point_count']],
          ['==', ['get', 'id'], activeId],
        ]);
      }
      if (map.getLayer(ISSUES_POINTS_LAYER_ID)) {
        map.setPaintProperty(ISSUES_POINTS_LAYER_ID, 'circle-radius', [
          'case',
          ['==', ['get', 'id'], activeId],
          12,
          9.5,
        ]);
      }
    };
    if (styleLoadedRef.current || map.isStyleLoaded()) {
      applySelection();
      return;
    }
    map.once('load', applySelection);
    return () => {
      map.off('load', applySelection);
    };
  }, [selectedIssueId, previewIssue?.id]);

  // Render picked pin when reporting
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickLocationMode && pickedCoords) {
      if (!pickerMarkerRef.current) {
        pickerMarkerRef.current = new maplibregl.Marker({
          element: createPickerPinElement(),
          anchor: 'center',
        })
          .setLngLat([pickedCoords.lng, pickedCoords.lat])
          .addTo(map);
      } else {
        pickerMarkerRef.current.setLngLat([pickedCoords.lng, pickedCoords.lat]);
      }
    } else if (pickerMarkerRef.current) {
      pickerMarkerRef.current.remove();
      pickerMarkerRef.current = null;
    }
  }, [pickLocationMode, pickedCoords]);

  const handlePlaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchText.trim().length < 2) return;
    setSearching(true);
    try {
      const results = await searchInternationalPlaces(searchText);
      if (results.length > 0) {
        setSearchResults(results);
      } else {
        const q = searchText.trim().toLowerCase();
        const fallback: GeocodeResult[] = [];
        for (const c of INTERNATIONAL_LOCATIONS) {
          for (const r of c.regions) {
            for (const d of r.districts) {
              for (const cm of d.communities) {
                if (
                  cm.name.toLowerCase().includes(q) ||
                  d.name.toLowerCase().includes(q) ||
                  c.name.toLowerCase().includes(q)
                ) {
                  fallback.push({
                    displayName: `${cm.name}, ${d.name}, ${c.name}`,
                    lat: cm.lat,
                    lng: cm.lng,
                    country: c.name,
                    region: r.name,
                    district: d.name,
                    community: cm.name,
                  });
                }
              }
            }
          }
        }
        setSearchResults(fallback.slice(0, 6));
      }
    } finally {
      setSearching(false);
    }
  };

  const jumpToPlace = (res: GeocodeResult) => {
    mapRef.current?.flyTo({
      center: [res.lng, res.lat],
      zoom: 14,
      duration: prefersReducedMotion() ? 0 : 1050,
    });
    setSearchResults([]);
    setSearchText(res.displayName);
  };

  const resetAllFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('all');
    setTierFilter('all');
  };

  return (
    <div className="relative w-full h-full bg-[#e6f0fb] dark:bg-[#030712] overflow-hidden">
      {theme === 'dark' ? (
        <NavyGlobeStars mapRef={mapRef} mapReady={mapReady} />
      ) : (
        <DaylightGlobeSky mapRef={mapRef} mapReady={mapReady} />
      )}
      <div ref={containerRef} className="echo-map-container" />

      {!mapReady && !mapError && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-[350] flex items-center justify-center"
        >
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 dark:border-[#1e3358] bg-white/90 dark:bg-[#0b162c]/90 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-lg">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-sky-400" />
            <span>Loading globe view...</span>
          </div>
        </div>
      )}

      {mapError && (
        <div
          role="alert"
          className="absolute inset-0 z-[360] flex items-center justify-center p-4 bg-slate-100/95 dark:bg-[#060d1f]/95"
        >
          <div className="max-w-sm rounded-xl border border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#0b162c] p-5 text-center shadow-xl space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Map rendering unavailable
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {mapError}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0f295c] text-white dark:bg-sky-400 dark:text-slate-950 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Reload map
            </button>
          </div>
        </div>
      )}

      {/* Top Map Search & Filter Toolbar */}
      <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-4 z-[400] flex flex-col gap-2 pointer-events-none max-w-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pointer-events-auto">
          <form
            ref={searchFormRef}
            data-tour-id="tour-map-search"
            onSubmit={handlePlaceSearch}
            onPointerDown={handleSearchPointerDown}
            onFocus={handleSearchFocus}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) {
                e.currentTarget.classList.remove('echo-search-tapping');
              }
            }}
            role="search"
            aria-label="Search locations on map"
            className="echo-liquid-field echo-search-liquid w-full sm:flex-1 min-w-0 h-11 flex items-center rounded-full overflow-hidden"
          >
            {/* Decorative liquid-water FX layer (clipped inside rounded pill, behind text & buttons) */}
            <div aria-hidden="true" className="echo-search-liquid-layer">
              <span className="echo-search-liquid-caustic" />
              {searchSheenTick > 0 && (
                <span
                  key={`sheen-${searchSheenTick}`}
                  className="echo-search-liquid-sheen"
                  onAnimationEnd={() => setSearchSheenTick(0)}
                />
              )}
              {searchWaveTick > 0 && (
                <span
                  key={`wave-${searchWaveTick}`}
                  className="echo-search-liquid-wave"
                  onAnimationEnd={() => setSearchWaveTick(0)}
                />
              )}
              {searchRipples.map((r) => (
                <span
                  key={r.id}
                  style={{left: `${r.x}px`, top: `${r.y}px`}}
                  className="echo-search-liquid-ripple"
                  onAnimationEnd={() =>
                    setSearchRipples((prev) => prev.filter((item) => item.id !== r.id))
                  }
                />
              ))}
            </div>

            <Search className="echo-search-liquid-icon w-4 h-4 text-blue-600/80 dark:text-sky-300/90 ml-4 shrink-0" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (!prefersReducedMotion()) {
                  setSearchWaveTick((t) => t + 1);
                }
              }}
              placeholder="Search any city, community, or street..."
              aria-label="Search any city, community, or street"
              className="w-full min-w-0 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setSearchResults([]);
                }}
                aria-label="Clear search"
                className="p-1.5 mr-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-full hover:bg-blue-100/60 dark:hover:bg-sky-400/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              disabled={searching}
              className="h-full px-4 text-xs font-semibold text-blue-700 dark:text-sky-200 hover:bg-blue-500/12 dark:hover:bg-sky-400/15 border-l border-blue-200/70 dark:border-sky-300/20 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:bg-blue-500/15 dark:focus-visible:bg-sky-400/20"
            >
              {searching ? 'Finding...' : 'Find'}
            </button>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <button
              data-tour-id="tour-map-filters"
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`echo-liquid-control h-11 px-4 text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                showFilters || activeFilterCount > 0
                  ? 'echo-liquid-control-active'
                  : 'text-slate-700 dark:text-slate-100 hover:text-blue-700 dark:hover:text-white'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const map = mapRef.current;
                if (!map) return;
                map.flyTo({
                  center: [centerCoords[1], centerCoords[0]],
                  zoom: Math.max(defaultZoom, map.getMinZoom()),
                  duration: prefersReducedMotion() ? 0 : 950,
                });
              }}
              title="Center on preferred community"
              aria-label="Center map on preferred community"
              className="echo-liquid-control h-11 w-11 flex items-center justify-center text-slate-700 dark:text-slate-100 rounded-full hover:text-blue-700 dark:hover:text-sky-300 shrink-0 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark navy theme'}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark navy theme'}
              className="echo-liquid-control h-11 px-3.5 text-slate-700 dark:text-slate-100 rounded-full hover:text-blue-700 dark:hover:text-sky-300 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-blue-700" />
              )}
              <span>{theme === 'dark' ? 'Light' : 'Navy'}</span>
            </button>
          </div>
        </div>

        {/* Search Dropdown */}
        {searchResults.length > 0 && (
          <div className="echo-liquid-surface rounded-2xl divide-y divide-slate-200/60 dark:divide-sky-300/12 pointer-events-auto max-h-[45dvh] overflow-y-auto overscroll-contain">
            {searchResults.map((res, idx) => (
              <button
                key={`${res.lat}-${res.lng}-${idx}`}
                type="button"
                onClick={() => jumpToPlace(res)}
                className="w-full text-left px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 hover:bg-blue-500/8 dark:hover:bg-sky-400/10 transition-colors flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:bg-blue-500/12 dark:focus-visible:bg-sky-400/15"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">{res.displayName}</span>
              </button>
            ))}
          </div>
        )}

        {/* Collapsible Map Filter Panel */}
        {showFilters && (
          <div className="echo-liquid-surface rounded-2xl p-4 space-y-3 pointer-events-auto max-h-[calc(100dvh-13rem)] overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Filter Map Issues
              </span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 rounded px-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset filters</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'unresolved' | 'resolved')}
                  className={`echo-liquid-control w-full h-9 px-2.5 text-xs rounded-xl text-slate-900 dark:text-slate-100 ${
                    statusFilter !== 'all' ? 'echo-liquid-control-active font-medium' : ''
                  }`}
                >
                  <option value="all" className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">All active issues</option>
                  <option value="unresolved" className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">Unresolved only</option>
                  <option value="resolved" className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">Recently resolved (≤3 days)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className={`echo-liquid-control w-full h-9 px-2.5 text-xs rounded-xl text-slate-900 dark:text-slate-100 ${
                    categoryFilter !== 'all' ? 'echo-liquid-control-active font-medium' : ''
                  }`}
                >
                  <option value="all" className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">All categories</option>
                  {ISSUE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Escalation tier
                </label>
                <select
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  className={`echo-liquid-control w-full h-9 px-2.5 text-xs rounded-xl text-slate-900 dark:text-slate-100 ${
                    tierFilter !== 'all' ? 'echo-liquid-control-active font-medium' : ''
                  }`}
                >
                  <option value="all" className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">All tiers</option>
                  {ESCALATION_TIERS.map((tier) => (
                    <option key={tier} value={tier} className="bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100">
                      {TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Pick Location Banner */}
        {pickLocationMode && (
          <div className="bg-[#0f295c] dark:bg-[#11244a] border border-blue-700/40 dark:border-sky-500/40 text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center justify-between gap-3 pointer-events-auto">
            <span className="text-xs sm:text-sm font-medium">
              Tap the exact spot of the community issue on the map
            </span>
            {onCancelPickMode && (
              <button
                type="button"
                onClick={onCancelPickMode}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Floating Community Overview Panel (Bottom-Left) */}
      <div className="echo-liquid-surface absolute bottom-7 left-3 sm:bottom-4 sm:left-4 z-[400] w-56 sm:w-64 max-w-[calc(100vw-4.75rem)] rounded-2xl overflow-hidden transition-all duration-200">
        <button
          type="button"
          onClick={() => setOverviewExpanded((v) => !v)}
          aria-expanded={overviewExpanded}
          aria-label={overviewExpanded ? 'Collapse community overview' : 'Expand community overview'}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-blue-500/5 dark:hover:bg-sky-400/8 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              Community Overview
            </div>
            {!overviewExpanded && (
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                  <span className="font-mono-tabular font-semibold">{unresolvedCount}</span>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-green-600 shrink-0" />
                  <span className="font-mono-tabular font-semibold">{resolvedCount}</span>
                </span>
                {underReviewCount > 0 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{underReviewCount} review</span>
                  </>
                )}
              </div>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-200 ${
              overviewExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {overviewExpanded && (
          <div className="px-3.5 pb-3 pt-1 border-t border-slate-200/50 dark:border-sky-300/12 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 border border-white dark:border-[#0b162c] shadow-sm shrink-0" />
                <span>Unresolved</span>
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {unresolvedCount}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-green-600 border border-white dark:border-[#0b162c] shadow-sm shrink-0" />
                <span>
                  Resolved ≤3d
                  {archivedResolvedCount > 0 && (
                    <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400">
                      (+{archivedResolvedCount} archived)
                    </span>
                  )}
                </span>
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {resolvedCount}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/50 dark:border-sky-300/12">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Clock className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0" />
                <span>Under review</span>
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {underReviewCount}
              </span>
            </div>

            {myLeaderDir?.active && (
              <div className="pt-1.5 border-t border-slate-200/50 dark:border-sky-300/12 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Verified Leader · {myLeaderDir.areaOfResponsibility}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Selected Marker Floating Preview Card */}
      {previewIssue && !selectedIssueId && !pickLocationMode && (
        <div
          role="region"
          aria-label={`Selected issue preview: ${previewIssue.title}`}
          className="echo-liquid-surface absolute bottom-7 left-3 right-14 sm:left-auto sm:right-16 sm:bottom-4 sm:w-[370px] z-[420] rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      previewIssue.status === 'unresolved' ? 'bg-red-600' : 'bg-green-600'
                    }`}
                  />
                  <span
                    className={
                      previewIssue.status === 'unresolved'
                        ? 'text-red-700 dark:text-red-400 font-semibold'
                        : 'text-green-700 dark:text-green-400 font-semibold'
                    }
                  >
                    {previewIssue.status === 'unresolved' ? 'Unresolved' : 'Resolved'}
                  </span>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-600 dark:text-slate-300 truncate">{previewIssue.category}</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2">
                {previewIssue.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setPreviewIssue(null)}
              aria-label="Close issue preview"
              className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#132547] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-start gap-3">
            {previewIssue.photoUrls[0] &&
              (failedPreviewPhoto ? (
                <div
                  aria-label="Image unavailable"
                  className="w-16 h-16 rounded-lg border border-slate-200 dark:border-[#1e3358] shrink-0 bg-slate-100 dark:bg-[#11203d] flex items-center justify-center"
                >
                  <ImageOff className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                </div>
              ) : (
                <img
                  src={previewIssue.photoUrls[0]}
                  alt={`${previewIssue.title} preview`}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedPreviewPhoto(true)}
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-[#1e3358] shrink-0 bg-slate-100 dark:bg-[#11203d]"
                />
              ))}
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                {previewIssue.description}
              </p>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">
                  {previewIssue.community}, {previewIssue.district}, {previewIssue.country}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Reported by{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {previewIssue.reporterName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-[#1e3358]/80">
            <span className="font-mono-tabular">
              {previewIssue.confirmationCount} confirmations · {Math.max(0, previewIssue.likeCount || 0)} likes · {Math.max(0, previewIssue.commentCount || 0)} comments
            </span>
            <span className="font-mono-tabular shrink-0">
              {formatShortDate(previewIssue.createdAt)}
            </span>
          </div>

          <LiquidWaterButton
            onClick={() => onSelectIssue(previewIssue)}
            className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 rounded-full inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-300"
          >
            <span>
              {myLeaderDir?.active ||
              (adminRecord?.active &&
                (adminRecord.role === 'global_admin' ||
                  adminRecord.assignedCountry.toLowerCase() ===
                    previewIssue.country.toLowerCase()))
                ? 'About Reporter & Details'
                : 'Open Full Details'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </LiquidWaterButton>
        </div>
      )}
    </div>
  );
}
