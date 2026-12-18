import {auth} from './firebase';

export type BrowserPushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface RegisteredPushDevice {
  id: string;
  deviceLabel: string;
  endpointOrigin: string;
  enabled: boolean;
  updatedAtMs: number;
}

export interface PushEnvironmentInfo {
  supported: boolean;
  unsupportedReason: string | null;
  isIOS: boolean;
  isStandalone: boolean;
  needsIOSInstall: boolean;
  permission: BrowserPushPermission;
}

export type PushDispatchEventPayload =
  | {event: 'issue_confirmed'; issueId: string}
  | {event: 'comment_created'; issueId: string; commentId: string}
  | {event: 'issue_resolved'; issueId: string}
  | {event: 'issue_escalated'; issueId: string}
  | {event: 'issue_local'; issueId: string}
  | {event: 'weekly_check'; issueId: string}
  | {event: 'weekly_response'; issueId: string}
  | {event: 'leader_verification'; applicationId: string}
  | {
      event: 'moderation_action';
      issueId: string;
      commentId?: string;
      moderationAction: 'hide' | 'restore' | 'remove_comment';
    }
  | {event: 'phone_flagged'; issueId: string};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function deriveLocalSubscriptionId(endpoint: string): Promise<string | null> {
  try {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
    const encoded = new TextEncoder().encode(endpoint);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32);
    return `sub_${hex}`;
  } catch {
    return null;
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true;

  const isIPad =
    /ipad/.test(ua) ||
    (/macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  const os = /iphone|ipod/.test(ua)
    ? 'iPhone'
    : isIPad
      ? 'iPad'
      : /android/.test(ua)
        ? 'Android'
        : /mac os x/.test(ua)
          ? 'Mac'
          : /windows/.test(ua)
            ? 'Windows'
            : /linux/.test(ua)
              ? 'Linux'
              : 'Device';

  const browser = /edg\//.test(ua)
    ? 'Edge'
    : /opr\/|opera/.test(ua)
      ? 'Opera'
      : /firefox\//.test(ua)
        ? 'Firefox'
        : /chrome\/|crios\//.test(ua)
          ? 'Chrome'
          : /safari\//.test(ua)
            ? 'Safari'
            : 'Browser';

  return isStandalone ? `ECHO App (${browser} · ${os})` : `${browser} on ${os}`;
}

export function getPushEnvironmentInfo(): PushEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      unsupportedReason: 'Push notifications are only available in a browser environment.',
      isIOS: false,
      isStandalone: false,
      needsIOSInstall: false,
      permission: 'unsupported',
    };
  }

  const ua = navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (/macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true;

  const needsIOSInstall = isIOS && !isStandalone;

  if (!window.isSecureContext) {
    return {
      supported: false,
      unsupportedReason: 'Push notifications require a secure HTTPS connection.',
      isIOS,
      isStandalone,
      needsIOSInstall,
      permission: 'unsupported',
    };
  }

  if (needsIOSInstall) {
    return {
      supported: false,
      unsupportedReason:
        'On iPhone and iPad, install ECHO via Share → Add to Home Screen first (iOS/iPadOS 16.4+).',
      isIOS,
      isStandalone,
      needsIOSInstall: true,
      permission: 'unsupported',
    };
  }

  const hasApis =
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  if (!hasApis) {
    return {
      supported: false,
      unsupportedReason: 'This browser does not support Web Push notifications.',
      isIOS,
      isStandalone,
      needsIOSInstall: false,
      permission: 'unsupported',
    };
  }

  const permission = Notification.permission as BrowserPushPermission;
  return {
    supported: true,
    unsupportedReason: null,
    isIOS,
    isStandalone,
    needsIOSInstall: false,
    permission,
  };
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing && navigator.serviceWorker.controller === null) {
    // Allow vite-plugin-pwa registerSW a moment if still initializing
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) =>
        window.setTimeout(
          () =>
            reject(
              new Error(
                'The background notification service is still starting up. Please refresh the page and try again.',
              ),
            ),
          6000,
        ),
      ),
    ]);
  }
  return navigator.serviceWorker.ready;
}

export async function getLocalBrowserSubscription(): Promise<PushSubscription | null> {
  const env = getPushEnvironmentInfo();
  if (!env.supported) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const targetReg = reg || (await navigator.serviceWorker.ready);
    return await targetReg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to manage notification settings.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchPushStatus(): Promise<{
  configured: boolean;
  devices: RegisteredPushDevice[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/push/status', {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    configured?: boolean;
    devices?: RegisteredPushDevice[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load notification device status.');
  }
  return {
    configured: data.configured !== false,
    devices: Array.isArray(data.devices) ? data.devices : [],
  };
}

export async function enablePushNotificationsOnDevice(): Promise<{
  device: RegisteredPushDevice;
}> {
  const env = getPushEnvironmentInfo();
  if (!env.supported) {
    throw new Error(env.unsupportedReason || 'Push notifications are not supported on this device.');
  }
  if (env.permission === 'denied') {
    throw new Error(
      'Notification permission is blocked in your browser settings. Please allow notifications for ECHO and try again.',
    );
  }

  const keyRes = await fetch('/api/push/vapid-public-key', {cache: 'no-store'});
  const keyData = (await keyRes.json().catch(() => ({}))) as {
    configured?: boolean;
    publicKey?: string | null;
    error?: string;
  };
  if (!keyRes.ok || !keyData.configured || !keyData.publicKey) {
    throw new Error(
      keyData.error ||
        'Push notifications are not yet configured on the server (missing VAPID keys).',
    );
  }

  // Only request permission right here inside the user's explicit click action
  const permissionResult =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permissionResult === 'denied') {
    throw new Error(
      'Notifications were blocked. You can re-enable them later from your browser site permissions.',
    );
  }
  if (permissionResult !== 'granted') {
    throw new Error('Notification permission was dismissed. Click Enable Notifications whenever you are ready.');
  }

  const reg = await getReadyServiceWorkerRegistration();
  const expectedAppServerKey = urlBase64ToUint8Array(keyData.publicKey);
  let subscription = await reg.pushManager.getSubscription();
  if (subscription?.options?.applicationServerKey) {
    const existingKey = new Uint8Array(subscription.options.applicationServerKey);
    if (!uint8ArraysEqual(existingKey, expectedAppServerKey)) {
      await subscription.unsubscribe().catch(() => undefined);
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedAppServerKey,
    });
  }

  const headers = await getAuthHeaders();
  const subJson = subscription.toJSON();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      subscription: subJson,
      deviceLabel: detectDeviceLabel(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    device?: RegisteredPushDevice;
    error?: string;
  };
  if (!res.ok || !payload.device) {
    throw new Error(payload.error || 'Could not register this device for push notifications.');
  }

  return {device: payload.device};
}

export async function disablePushNotificationsOnThisDevice(): Promise<void> {
  const localSub = await getLocalBrowserSubscription();
  const headers = await getAuthHeaders();

  if (localSub) {
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({endpoint: localSub.endpoint}),
    }).catch(() => undefined);
    await localSub.unsubscribe().catch(() => undefined);
  }
}

export async function removeRegisteredPushDevice(subId: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({subId}),
  });
  const data = (await res.json().catch(() => ({}))) as {error?: string};
  if (!res.ok) {
    throw new Error(data.error || 'Could not remove notification device.');
  }
  const localSub = await getLocalBrowserSubscription();
  if (localSub) {
    const localId = await deriveLocalSubscriptionId(localSub.endpoint);
    if (localId === subId) {
      await localSub.unsubscribe().catch(() => undefined);
    }
  }
}

export async function cleanupLocalPushOnSignOut(): Promise<void> {
  try {
    const user = auth.currentUser;
    const localSub = await getLocalBrowserSubscription();
    if (!user || !localSub) return;
    const token = await user.getIdToken().catch(() => null);
    if (token) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({endpoint: localSub.endpoint}),
      }).catch(() => undefined);
    }
    await localSub.unsubscribe().catch(() => undefined);
  } catch {
    // Non-blocking sign-out cleanup
  }
}

export async function sendTestPushNotification(): Promise<{sent: number; deviceCount: number}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    sent?: number;
    deviceCount?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not deliver the test push notification.');
  }
  return {
    sent: typeof data.sent === 'number' ? data.sent : 0,
    deviceCount: typeof data.deviceCount === 'number' ? data.deviceCount : 0,
  };
}

export async function dispatchPushEvent(payload: PushDispatchEventPayload): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken().catch(() => null);
    if (!token) return;

    await fetch('/api/push/dispatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking push delivery; primary Firestore record and in-app notification are already saved
  }
}
