import {clientsClaim} from 'workbox-core';
import {cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute} from 'workbox-precaching';
import {NavigationRoute, registerRoute} from 'workbox-routing';
import {CacheFirst} from 'workbox-strategies';
import {ExpirationPlugin} from 'workbox-expiration';
import {CacheableResponsePlugin} from 'workbox-cacheable-response';

interface PrecacheEntryLike {
  url: string;
  revision?: string | null;
}

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWPushMessageData {
  json(): unknown;
  text(): string;
}

interface SWPushEvent extends SWExtendableEvent {
  data: SWPushMessageData | null;
}

interface SWNotificationData {
  url?: string;
  issueId?: string | null;
  type?: string;
}

interface SWNotification {
  close(): void;
  data?: SWNotificationData;
}

interface SWNotificationEvent extends SWExtendableEvent {
  notification: SWNotification;
  action: string;
}

interface SWWindowClient {
  url: string;
  focused?: boolean;
  focus(): Promise<SWWindowClient>;
  navigate?(url: string): Promise<SWWindowClient | null>;
  postMessage(message: unknown): void;
}

interface SWClients {
  matchAll(options?: {type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean}): Promise<SWWindowClient[]>;
  openWindow(url: string): Promise<SWWindowClient | null>;
}

interface SWRegistration {
  showNotification(
    title: string,
    options?: {
      body?: string;
      icon?: string;
      badge?: string;
      tag?: string;
      renotify?: boolean;
      data?: SWNotificationData;
    },
  ): Promise<void>;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntryLike | string>;
  location: Location;
  clients: SWClients;
  registration: SWRegistration;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  addEventListener(type: 'push', listener: (event: SWPushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void;
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<PrecacheEntryLike | string>;
  }
}

const sw = self as unknown as SWGlobalScope;

// Preserve Workbox autoUpdate lifecycle and offline caching
sw.addEventListener('install', () => {
  void sw.skipWaiting();
});

sw.addEventListener('message', (event: MessageEvent) => {
  if (event.data && (event.data as {type?: unknown}).type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

clientsClaim();
cleanupOutdatedCaches();
const manifestEntries = self.__WB_MANIFEST || [];
precacheAndRoute(manifestEntries);

// In Vite dev mode, precache manifest is empty so index.html is not precached;
// only register NavigationRoute bound to index.html when precache entries exist (production builds).
const hasPrecachedAppShell =
  Array.isArray(manifestEntries) && manifestEntries.length > 0;

if (hasPrecachedAppShell) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), {
      denylist: [/^\/api\//, /^\/__\//, /^\/uploads\//],
    }),
  );
}

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

// ---------- Web Push API Handlers ----------

interface ParsedPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  issueId: string | null;
  type: string;
}

function parsePushPayload(data: SWPushMessageData | null): ParsedPushPayload {
  const fallback: ParsedPushPayload = {
    title: 'ECHO — Community Update',
    body: 'Open ECHO to view your latest community update.',
    url: '/?tab=notifications',
    tag: 'echo-community-update',
    issueId: null,
    type: 'system',
  };

  if (!data) return fallback;

  try {
    const parsed = data.json() as Partial<ParsedPushPayload> | null;
    if (parsed && typeof parsed === 'object') {
      const safeUrl =
        typeof parsed.url === 'string' && parsed.url.startsWith('/')
          ? parsed.url
          : fallback.url;
      const safeTitle =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim().slice(0, 100)
          : fallback.title;
      const safeBody =
        typeof parsed.body === 'string' && parsed.body.trim()
          ? parsed.body.trim().slice(0, 220)
          : fallback.body;
      const safeTag =
        typeof parsed.tag === 'string' && parsed.tag.trim()
          ? parsed.tag.trim().slice(0, 80)
          : fallback.tag;

      return {
        title: safeTitle,
        body: safeBody,
        url: safeUrl,
        tag: safeTag,
        issueId: typeof parsed.issueId === 'string' ? parsed.issueId : null,
        type: typeof parsed.type === 'string' ? parsed.type : 'system',
      };
    }
  } catch {
    try {
      const text = data.text().trim();
      if (text) {
        return {
          ...fallback,
          body: text.slice(0, 220),
        };
      }
    } catch {
      // Fall back to safe default notification copy
    }
  }

  return fallback;
}

sw.addEventListener('push', (event: SWPushEvent) => {
  const payload = parsePushPayload(event.data);
  event.waitUntil(
    sw.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: Boolean(payload.tag),
      data: {
        url: payload.url,
        issueId: payload.issueId,
        type: payload.type,
      },
    }),
  );
});

sw.addEventListener('notificationclick', (event: SWNotificationEvent) => {
  event.notification.close();

  const data = event.notification.data || {};
  const relativePath =
    typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/?tab=notifications';
  const targetUrl = new URL(relativePath, sw.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const sameOriginClient = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === sw.location.origin;
        } catch {
          return false;
        }
      });

      if (sameOriginClient) {
        const focused = await sameOriginClient.focus().catch(() => sameOriginClient);
        focused.postMessage({
          type: 'ECHO_PUSH_NAVIGATE',
          url: relativePath,
          issueId: data.issueId || null,
        });
        return;
      }

      await sw.clients.openWindow(targetUrl);
    })(),
  );
});
