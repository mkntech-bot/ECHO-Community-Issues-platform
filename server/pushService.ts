import crypto from 'node:crypto';
import * as webpushNs from 'web-push';
import type {PushSubscription, RequestOptions, SendResult} from 'web-push';
import {
  AgentAuthError,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  firestoreGetDoc,
  firestoreRunQuery,
  firestoreRunQueryDocs,
  type AgentCallerContext,
} from './firebaseAuthAndRest.ts';

interface WebPushModule {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): Promise<SendResult>;
}

const wp: WebPushModule = (
  (webpushNs as unknown as {default?: WebPushModule}).default ?? webpushNs
) as unknown as WebPushModule;

const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
const FIRESTORE_COMMIT_URL = `${FIRESTORE_BASE_URL}:commit`;

const MAX_DEVICES_PER_USER = 15;
const MAX_PUSH_RECIPIENTS_PER_EVENT = 500;
const PUSH_BATCH_CONCURRENCY = 10;
const REGIONAL_QUERY_PAGE_SIZE = 200;
const LEADER_QUERY_PAGE_SIZE = 100;
const LEADER_QUERY_MAX_SCANNED = 500;
const DEDUPE_TTL_MS = 10 * 60 * 1000;
const WEEKLY_DEDUPE_TTL_MS = 6 * 60 * 60 * 1000;
const sentDedupeMap = new Map<string, number>();

export interface StoredPushDevice {
  id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel: string;
  updatedAtMs: number;
}

export interface PublicPushDeviceSummary {
  id: string;
  deviceLabel: string;
  endpointOrigin: string;
  enabled: boolean;
  updatedAtMs: number;
}

export interface PushDispatchEventInput {
  event:
    | 'issue_confirmed'
    | 'comment_created'
    | 'issue_resolved'
    | 'issue_escalated'
    | 'issue_local'
    | 'weekly_check'
    | 'weekly_response'
    | 'leader_verification'
    | 'moderation_action'
    | 'phone_flagged';
  issueId?: string;
  commentId?: string;
  applicationId?: string;
  moderationAction?: 'hide' | 'restore' | 'remove_comment';
}

interface PushNotificationJob {
  recipientUid: string;
  dedupeKey: string;
  dedupeTtlMs?: number;
  title: string;
  body: string;
  url: string;
  tag: string;
  issueId?: string;
  type: string;
}

function getVapidConfig(): {publicKey: string; privateKey: string; subject: string} | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:notifications@echo-civic.example').trim();

  if (
    !publicKey ||
    !privateKey ||
    publicKey === 'MY_VAPID_PUBLIC_KEY' ||
    privateKey === 'MY_VAPID_PRIVATE_KEY'
  ) {
    return null;
  }

  return {publicKey, privateKey, subject};
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null;
}

export function getVapidPublicKey(): string | null {
  return getVapidConfig()?.publicKey ?? null;
}

let lastConfiguredKey = '';
function ensureWebPushConfigured(): {publicKey: string; privateKey: string; subject: string} {
  const cfg = getVapidConfig();
  if (!cfg) {
    throw new AgentAuthError(
      503,
      'Push notifications are not yet configured on this server (missing VAPID keys).',
    );
  }
  const cacheSig = `${cfg.subject}|${cfg.publicKey}|${cfg.privateKey.slice(0, 8)}`;
  if (lastConfiguredKey !== cacheSig) {
    wp.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    lastConfiguredKey = cacheSig;
  }
  return cfg;
}

function deriveEnvelopeId(uid: string, privateKey: string): string {
  return crypto
    .createHmac('sha256', privateKey)
    .update(`echo-push-envelope-v1:${uid}`)
    .digest('hex')
    .slice(0, 48);
}

function deriveAesKey(privateKey: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`echo-push-aes-v1:${privateKey}`)
    .digest();
}

export function deriveSubscriptionId(endpoint: string): string {
  return `sub_${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}`;
}

function sealSubscriptions(
  uid: string,
  subscriptions: StoredPushDevice[],
  privateKey: string,
): {ciphertext: string; iv: string; authTag: string; keyVersion: number} {
  const iv = crypto.randomBytes(12);
  const key = deriveAesKey(privateKey);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`echo-push-v1:${uid}`, 'utf8'));
  const plaintext = JSON.stringify({subscriptions: subscriptions.slice(0, MAX_DEVICES_PER_USER)});
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: 1,
  };
}

function unsealSubscriptions(
  uid: string,
  doc: {ciphertext?: unknown; iv?: unknown; authTag?: unknown} | null,
  privateKey: string,
): StoredPushDevice[] {
  if (
    !doc ||
    typeof doc.ciphertext !== 'string' ||
    typeof doc.iv !== 'string' ||
    typeof doc.authTag !== 'string'
  ) {
    return [];
  }
  try {
    const key = deriveAesKey(privateKey);
    const iv = Buffer.from(doc.iv, 'base64');
    const authTag = Buffer.from(doc.authTag, 'base64');
    const encrypted = Buffer.from(doc.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(`echo-push-v1:${uid}`, 'utf8'));
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as {subscriptions?: StoredPushDevice[]};
    if (!Array.isArray(parsed.subscriptions)) return [];
    return parsed.subscriptions.filter(
      (s) =>
        s &&
        typeof s.id === 'string' &&
        typeof s.endpoint === 'string' &&
        typeof s.keys?.p256dh === 'string' &&
        typeof s.keys?.auth === 'string',
    );
  } catch {
    return [];
  }
}

function isDisallowedPushHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0'
  ) {
    return true;
  }
  // Reject literal IPv4 / IPv6 addresses to avoid SSRF into internal ranges
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower) || lower.includes(':')) {
    return true;
  }
  return false;
}

export function validateIncomingPushSubscription(raw: unknown): {
  endpoint: string;
  endpointOrigin: string;
  keys: {p256dh: string; auth: string};
} {
  if (!raw || typeof raw !== 'object') {
    throw new AgentAuthError(400, 'Invalid push subscription payload.');
  }
  const candidate = raw as {
    endpoint?: unknown;
    keys?: {p256dh?: unknown; auth?: unknown};
  };

  if (typeof candidate.endpoint !== 'string') {
    throw new AgentAuthError(400, 'Push subscription endpoint is missing.');
  }
  const endpoint = candidate.endpoint.trim();
  if (endpoint.length < 16 || endpoint.length > 1000) {
    throw new AgentAuthError(400, 'Push subscription endpoint length is invalid.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    throw new AgentAuthError(400, 'Push subscription endpoint URL is invalid.');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.username ||
    parsedUrl.password ||
    isDisallowedPushHost(parsedUrl.hostname)
  ) {
    throw new AgentAuthError(400, 'Push subscription endpoint host is not allowed.');
  }

  const p256dh = typeof candidate.keys?.p256dh === 'string' ? candidate.keys.p256dh.trim() : '';
  const authKey = typeof candidate.keys?.auth === 'string' ? candidate.keys.auth.trim() : '';

  if (
    !/^[A-Za-z0-9_-]{16,300}=*$/.test(p256dh) ||
    !/^[A-Za-z0-9_-]{8,120}=*$/.test(authKey)
  ) {
    throw new AgentAuthError(400, 'Push subscription encryption keys are invalid.');
  }

  return {
    endpoint,
    endpointOrigin: parsedUrl.origin.slice(0, 180),
    keys: {
      p256dh,
      auth: authKey,
    },
  };
}

export function sanitizeDeviceLabel(rawLabel: unknown, userAgent?: string): string {
  if (typeof rawLabel === 'string' && rawLabel.trim()) {
    return rawLabel.trim().replace(/\s+/g, ' ').slice(0, 100);
  }
  const ua = (userAgent || '').toLowerCase();
  const os = /iphone|ipad|ipod/.test(ua)
    ? 'iOS / iPadOS'
    : /android/.test(ua)
      ? 'Android'
      : /mac os x/.test(ua)
        ? 'macOS'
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
  return `${browser} on ${os}`.slice(0, 100);
}

async function commitWrites(idToken: string, writes: Array<Record<string, unknown>>): Promise<void> {
  if (writes.length === 0) return;
  const res = await fetch(FIRESTORE_COMMIT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({writes}),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    if (res.status === 403) {
      throw new AgentAuthError(
        403,
        'Your account is not permitted to update notification subscriptions right now.',
      );
    }
    throw new Error(`Firestore push write failed (${res.status}): ${errText.slice(0, 200)}`);
  }
}

function envelopeDocPath(envelopeId: string): string {
  return `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/pushEnvelopes/${envelopeId}`;
}

function userSubDocPath(uid: string, subId: string): string {
  return `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/users/${uid}/pushSubscriptions/${subId}`;
}

async function loadEnvelopeDevices(
  uid: string,
  idToken: string,
  privateKey: string,
): Promise<{envelopeId: string; exists: boolean; devices: StoredPushDevice[]}> {
  const envelopeId = deriveEnvelopeId(uid, privateKey);
  const doc = await firestoreGetDoc<{ciphertext?: string; iv?: string; authTag?: string}>(
    `pushEnvelopes/${envelopeId}`,
    idToken,
  );
  if (!doc) {
    return {envelopeId, exists: false, devices: []};
  }
  return {
    envelopeId,
    exists: true,
    devices: unsealSubscriptions(uid, doc, privateKey),
  };
}

function buildSaveEnvelopeWrite(
  uid: string,
  envelopeId: string,
  devices: StoredPushDevice[],
  privateKey: string,
): Record<string, unknown> {
  if (devices.length === 0) {
    return {delete: envelopeDocPath(envelopeId)};
  }
  const sealed = sealSubscriptions(uid, devices, privateKey);
  return {
    update: {
      name: envelopeDocPath(envelopeId),
      fields: {
        id: {stringValue: envelopeId},
        ciphertext: {stringValue: sealed.ciphertext},
        iv: {stringValue: sealed.iv},
        authTag: {stringValue: sealed.authTag},
        keyVersion: {integerValue: String(sealed.keyVersion)},
      },
    },
    updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
  };
}

export async function registerUserPushSubscription(params: {
  caller: AgentCallerContext;
  subscription: unknown;
  deviceLabel?: unknown;
  userAgent?: string;
}): Promise<PublicPushDeviceSummary> {
  const {caller} = params;
  if (!caller.uid || !caller.idToken) {
    throw new AgentAuthError(401, 'Please sign in before enabling push notifications.');
  }
  if (caller.suspended && caller.role !== 'global_admin') {
    throw new AgentAuthError(403, 'Suspended accounts cannot register push notifications.');
  }
  if (caller.scopeLabel.includes('Email Verification Pending')) {
    throw new AgentAuthError(403, 'Please verify your email address before enabling push notifications.');
  }

  const cfg = ensureWebPushConfigured();
  const validated = validateIncomingPushSubscription(params.subscription);
  const subId = deriveSubscriptionId(validated.endpoint);
  const deviceLabel = sanitizeDeviceLabel(params.deviceLabel, params.userAgent);
  const nowMs = Date.now();

  const {envelopeId, devices} = await loadEnvelopeDevices(
    caller.uid,
    caller.idToken,
    cfg.privateKey,
  );

  const filtered = devices.filter((d) => d.id !== subId);
  const nextDevice: StoredPushDevice = {
    id: subId,
    endpoint: validated.endpoint,
    keys: validated.keys,
    deviceLabel,
    updatedAtMs: nowMs,
  };
  const nextDevices = [nextDevice, ...filtered].slice(0, MAX_DEVICES_PER_USER);
  const trimmedOffIds = [nextDevice, ...filtered]
    .slice(MAX_DEVICES_PER_USER)
    .map((d) => d.id);

  const existingSubDoc = await firestoreGetDoc<{createdAt?: unknown}>(
    `users/${caller.uid}/pushSubscriptions/${subId}`,
    caller.idToken,
  );

  const subWrite: Record<string, unknown> = {
    update: {
      name: userSubDocPath(caller.uid, subId),
      fields: {
        id: {stringValue: subId},
        uid: {stringValue: caller.uid},
        deviceLabel: {stringValue: deviceLabel},
        endpointOrigin: {stringValue: validated.endpointOrigin},
        enabled: {booleanValue: true},
      },
    },
    updateTransforms: existingSubDoc
      ? [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}]
      : [
          {fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'},
          {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'},
        ],
  };

  const writes: Array<Record<string, unknown>> = [
    subWrite,
    buildSaveEnvelopeWrite(caller.uid, envelopeId, nextDevices, cfg.privateKey),
  ];

  for (const staleId of trimmedOffIds) {
    writes.push({delete: userSubDocPath(caller.uid, staleId)});
  }

  await commitWrites(caller.idToken, writes);

  return {
    id: subId,
    deviceLabel,
    endpointOrigin: validated.endpointOrigin,
    enabled: true,
    updatedAtMs: nowMs,
  };
}

export async function unregisterUserPushSubscription(params: {
  caller: AgentCallerContext;
  endpoint?: unknown;
  subId?: unknown;
  removeAll?: boolean;
}): Promise<{removedCount: number}> {
  const {caller} = params;
  if (!caller.uid || !caller.idToken) {
    throw new AgentAuthError(401, 'Please sign in before managing push notifications.');
  }

  const cfg = ensureWebPushConfigured();
  const {envelopeId, devices} = await loadEnvelopeDevices(
    caller.uid,
    caller.idToken,
    cfg.privateKey,
  );

  const existingMetadataDocs = await firestoreRunQuery<{id?: string}>(
    {
      from: [{collectionId: 'pushSubscriptions'}],
      where: {
        fieldFilter: {
          field: {fieldPath: 'uid'},
          op: 'EQUAL',
          value: {stringValue: caller.uid},
        },
      },
      limit: 30,
    },
    caller.idToken,
    `users/${caller.uid}`,
  ).catch(() => [] as Array<{id?: string}>);

  let targetSubId: string | null = null;
  if (typeof params.endpoint === 'string' && params.endpoint.trim()) {
    targetSubId = deriveSubscriptionId(params.endpoint.trim());
  } else if (typeof params.subId === 'string' && /^sub_[a-f0-9]{32}$/.test(params.subId.trim())) {
    targetSubId = params.subId.trim();
  }

  const writes: Array<Record<string, unknown>> = [];
  let removedCount = 0;

  if (params.removeAll) {
    removedCount = Math.max(devices.length, existingMetadataDocs.length);
    writes.push(buildSaveEnvelopeWrite(caller.uid, envelopeId, [], cfg.privateKey));
    for (const meta of existingMetadataDocs) {
      if (meta.id) {
        writes.push({delete: userSubDocPath(caller.uid, meta.id)});
      }
    }
  } else if (targetSubId) {
    const remaining = devices.filter((d) => d.id !== targetSubId);
    removedCount = devices.length - remaining.length;
    if (remaining.length !== devices.length) {
      writes.push(buildSaveEnvelopeWrite(caller.uid, envelopeId, remaining, cfg.privateKey));
    }
    writes.push({delete: userSubDocPath(caller.uid, targetSubId)});
  }

  if (writes.length > 0) {
    await commitWrites(caller.idToken, writes);
  }

  return {removedCount};
}

export async function listUserPushDevices(
  caller: AgentCallerContext,
): Promise<{configured: boolean; devices: PublicPushDeviceSummary[]}> {
  const configured = isWebPushConfigured();
  if (!caller.uid || !caller.idToken) {
    return {configured, devices: []};
  }

  const docs = await firestoreRunQuery<{
    id?: string;
    deviceLabel?: string;
    endpointOrigin?: string;
    enabled?: boolean;
    updatedAt?: number | string;
  }>(
    {
      from: [{collectionId: 'pushSubscriptions'}],
      where: {
        fieldFilter: {
          field: {fieldPath: 'uid'},
          op: 'EQUAL',
          value: {stringValue: caller.uid},
        },
      },
      limit: 25,
    },
    caller.idToken,
    `users/${caller.uid}`,
  ).catch(() => []);

  const devices: PublicPushDeviceSummary[] = docs
    .flatMap((d): PublicPushDeviceSummary[] => {
      if (typeof d.id !== 'string' || !d.id) {
        return [];
      }
      return [
        {
          id: d.id,
          deviceLabel: d.deviceLabel || 'Registered Device',
          endpointOrigin: d.endpointOrigin || '',
          enabled: d.enabled !== false,
          updatedAtMs:
            typeof d.updatedAt === 'number'
              ? d.updatedAt
              : typeof d.updatedAt === 'string'
                ? Date.parse(d.updatedAt) || Date.now()
                : Date.now(),
        },
      ];
    })
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  // Opportunistically reconcile owner metadata if server-side delivery pruned an expired device
  if (configured && devices.length > 0) {
    const cfg = getVapidConfig();
    if (cfg) {
      const env = await loadEnvelopeDevices(caller.uid, caller.idToken, cfg.privateKey).catch(
        () => null,
      );
      if (env && env.exists) {
        const activeIds = new Set(env.devices.map((d) => d.id));
        const staleDocs = devices.filter((d) => !activeIds.has(d.id));
        if (staleDocs.length > 0) {
          void commitWrites(
            caller.idToken,
            staleDocs.map((d) => ({delete: userSubDocPath(caller.uid!, d.id)})),
          ).catch(() => undefined);
          return {
            configured,
            devices: devices.filter((d) => activeIds.has(d.id)),
          };
        }
      }
    }
  }

  return {configured, devices};
}

function shouldSkipDuplicate(dedupeKey: string, ttlMs = DEDUPE_TTL_MS): boolean {
  const now = Date.now();
  const prev = sentDedupeMap.get(dedupeKey);
  if (prev && now - prev < ttlMs) {
    return true;
  }
  sentDedupeMap.set(dedupeKey, now);
  if (sentDedupeMap.size > 3000) {
    for (const [key, ts] of sentDedupeMap.entries()) {
      if (now - ts > WEEKLY_DEDUPE_TTL_MS) {
        sentDedupeMap.delete(key);
      }
    }
    if (sentDedupeMap.size > 3000) {
      const oldest = sentDedupeMap.keys().next().value;
      if (oldest) sentDedupeMap.delete(oldest);
    }
  }
  return false;
}

async function deliverJobToRecipient(params: {
  job: PushNotificationJob;
  callerIdToken: string;
  callerUid: string;
  privateKey: string;
}): Promise<{sent: number; failed: number; pruned: number; skippedDuplicate: boolean}> {
  const {job, callerIdToken, callerUid, privateKey} = params;

  if (shouldSkipDuplicate(`${job.dedupeKey}:${job.recipientUid}`, job.dedupeTtlMs)) {
    return {sent: 0, failed: 0, pruned: 0, skippedDuplicate: true};
  }

  const {envelopeId, devices} = await loadEnvelopeDevices(
    job.recipientUid,
    callerIdToken,
    privateKey,
  );
  if (devices.length === 0) {
    return {sent: 0, failed: 0, pruned: 0, skippedDuplicate: false};
  }

  const payload = JSON.stringify({
    title: job.title.slice(0, 100),
    body: job.body.slice(0, 220),
    url: job.url.startsWith('/') ? job.url : '/?tab=notifications',
    tag: job.tag.slice(0, 80),
    issueId: job.issueId || null,
    type: job.type,
  });

  const permanentlyInvalidIds = new Set<string>();
  let sent = 0;
  let failed = 0;

  await Promise.all(
    devices.map(async (device) => {
      try {
        await wp.sendNotification(
          {
            endpoint: device.endpoint,
            keys: {
              p256dh: device.keys.p256dh,
              auth: device.keys.auth,
            },
          },
          payload,
          {TTL: 60 * 60 * 24},
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as {statusCode?: unknown}).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          permanentlyInvalidIds.add(device.id);
        } else {
          console.warn('[push] delivery failed', {
            type: job.type,
            issueId: job.issueId || null,
            statusCode: statusCode || 'network_error',
          });
        }
      }
    }),
  );

  if (permanentlyInvalidIds.size > 0) {
    const surviving = devices.filter((d) => !permanentlyInvalidIds.has(d.id));
    const writes: Array<Record<string, unknown>> = [
      buildSaveEnvelopeWrite(job.recipientUid, envelopeId, surviving, privateKey),
    ];
    if (callerUid === job.recipientUid) {
      for (const deadId of permanentlyInvalidIds) {
        writes.push({delete: userSubDocPath(job.recipientUid, deadId)});
      }
    }
    await commitWrites(callerIdToken, writes).catch(() => {
      console.warn('[push] failed to prune expired push subscriptions', {
        type: job.type,
        prunedCount: permanentlyInvalidIds.size,
      });
    });
  }

  return {
    sent,
    failed,
    pruned: permanentlyInvalidIds.size,
    skippedDuplicate: false,
  };
}

export async function sendTestPushToCaller(caller: AgentCallerContext): Promise<{
  sent: number;
  deviceCount: number;
}> {
  if (!caller.uid || !caller.idToken) {
    throw new AgentAuthError(401, 'Please sign in before testing push notifications.');
  }
  const cfg = ensureWebPushConfigured();
  const {devices} = await loadEnvelopeDevices(caller.uid, caller.idToken, cfg.privateKey);
  if (devices.length === 0) {
    throw new AgentAuthError(400, 'No push-enabled devices are currently registered for your account.');
  }

  const {sent} = await deliverJobToRecipient({
    callerIdToken: caller.idToken,
    callerUid: caller.uid,
    privateKey: cfg.privateKey,
    job: {
      recipientUid: caller.uid,
      dedupeKey: `test_${Date.now()}`,
      dedupeTtlMs: 1000,
      title: 'ECHO — Notifications Active',
      body: 'Push notifications are enabled for your ECHO account.',
      url: '/?tab=notifications',
      tag: 'echo-test-notification',
      type: 'system',
    },
  });

  return {sent, deviceCount: devices.length};
}

// ---------- Server-Verified Civic Event Dispatch ----------

interface IssueRecord {
  id: string;
  reporterUid: string;
  title: string;
  category?: string;
  country: string;
  region: string;
  district: string;
  community: string;
  status: 'unresolved' | 'resolved';
  escalationTier: 'community' | 'district' | 'regional' | 'national';
  escalatedAt?: unknown;
  hiddenByModeration?: boolean;
}

interface LeaderDirRecord {
  uid: string;
  tier: 'community' | 'district' | 'regional' | 'national';
  country: string;
  areaOfResponsibility: string;
  active: boolean;
}

interface RegionalRecipientRecord {
  uid: string;
  countryKey: string;
  regionKey: string;
  emailVerified: boolean;
  active: boolean;
}

function normalizePlace(v?: string | null): string {
  return (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function sanitizePlaceDisplay(v?: string | null, maxLen = 60): string {
  return (v || '').trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function leaderCoversIssue(leader: LeaderDirRecord, issue: IssueRecord): boolean {
  if (!leader.active || normalizePlace(leader.country) !== normalizePlace(issue.country)) {
    return false;
  }
  const area = normalizePlace(leader.areaOfResponsibility);
  if (!area) return false;
  if (leader.tier === 'national') return true;
  if (leader.tier === 'regional') return normalizePlace(issue.region) === area;
  if (leader.tier === 'district') return normalizePlace(issue.district) === area;
  return normalizePlace(issue.community) === area;
}

function sanitizeBriefTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 75);
}

async function fetchIssueConfirmers(issueId: string, idToken: string): Promise<string[]> {
  const docs = await firestoreRunQuery<{uid?: string}>(
    {
      from: [{collectionId: 'confirmations'}],
      where: {
        fieldFilter: {
          field: {fieldPath: 'issueId'},
          op: 'EQUAL',
          value: {stringValue: issueId},
        },
      },
      limit: 30,
    },
    idToken,
    `issues/${issueId}`,
  ).catch(() => []);
  return docs.map((d) => d.uid).filter((u): u is string => typeof u === 'string' && u.length > 0);
}

async function fetchEligibleRegionalRecipients(
  countryKey: string,
  regionKey: string,
  idToken: string,
): Promise<RegionalRecipientRecord[]> {
  if (!countryKey || !regionKey) return [];
  const results: RegionalRecipientRecord[] = [];
  let lastDocName: string | null = null;

  while (results.length < MAX_PUSH_RECIPIENTS_PER_EVENT) {
    const pageLimit = Math.min(
      REGIONAL_QUERY_PAGE_SIZE,
      MAX_PUSH_RECIPIENTS_PER_EVENT - results.length,
    );
    const structuredQuery: Record<string, unknown> = {
      from: [{collectionId: 'regionalRecipients'}],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: {fieldPath: 'countryKey'},
                op: 'EQUAL',
                value: {stringValue: countryKey},
              },
            },
            {
              fieldFilter: {
                field: {fieldPath: 'regionKey'},
                op: 'EQUAL',
                value: {stringValue: regionKey},
              },
            },
            {
              fieldFilter: {
                field: {fieldPath: 'active'},
                op: 'EQUAL',
                value: {booleanValue: true},
              },
            },
            {
              fieldFilter: {
                field: {fieldPath: 'emailVerified'},
                op: 'EQUAL',
                value: {booleanValue: true},
              },
            },
          ],
        },
      },
      orderBy: [{field: {fieldPath: '__name__'}, direction: 'ASCENDING'}],
      limit: pageLimit,
    };

    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{referenceValue: lastDocName}],
        before: false,
      };
    }

    const page = await firestoreRunQueryDocs<RegionalRecipientRecord>(
      structuredQuery,
      idToken,
    ).catch((err) => {
      console.warn('[push] failed to query regionalRecipients page', {
        countryKey,
        regionKey,
        error: err instanceof Error ? err.message.slice(0, 120) : 'query_error',
      });
      return null;
    });

    if (!page || page.length === 0) break;
    for (const row of page) {
      if (row.data && typeof row.data.uid === 'string') {
        results.push(row.data);
      }
    }
    if (page.length < pageLimit) break;
    lastDocName = page[page.length - 1].name;
  }

  if (results.length >= MAX_PUSH_RECIPIENTS_PER_EVENT) {
    console.warn('[push] regionalRecipients query reached dispatch ceiling', {
      countryKey,
      regionKey,
      ceiling: MAX_PUSH_RECIPIENTS_PER_EVENT,
    });
  }

  return results;
}

async function fetchActiveLeaders(idToken: string): Promise<LeaderDirRecord[]> {
  const results: LeaderDirRecord[] = [];
  let lastDocName: string | null = null;

  while (results.length < LEADER_QUERY_MAX_SCANNED) {
    const pageLimit = Math.min(
      LEADER_QUERY_PAGE_SIZE,
      LEADER_QUERY_MAX_SCANNED - results.length,
    );
    const structuredQuery: Record<string, unknown> = {
      from: [{collectionId: 'verifiedLeaders'}],
      where: {
        fieldFilter: {
          field: {fieldPath: 'active'},
          op: 'EQUAL',
          value: {booleanValue: true},
        },
      },
      orderBy: [{field: {fieldPath: '__name__'}, direction: 'ASCENDING'}],
      limit: pageLimit,
    };
    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{referenceValue: lastDocName}],
        before: false,
      };
    }

    const page = await firestoreRunQueryDocs<LeaderDirRecord>(
      structuredQuery,
      idToken,
    ).catch((err) => {
      console.warn('[push] failed to query verifiedLeaders page', {
        error: err instanceof Error ? err.message.slice(0, 120) : 'query_error',
      });
      return null;
    });
    if (!page || page.length === 0) break;
    for (const row of page) {
      if (row.data && typeof row.data.uid === 'string') {
        results.push(row.data);
      }
    }
    if (page.length < pageLimit) break;
    lastDocName = page[page.length - 1].name;
  }

  return results;
}

function isSafeId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

export async function dispatchVerifiedPushEvent(params: {
  caller: AgentCallerContext;
  input: PushDispatchEventInput;
}): Promise<{dispatched: number}> {
  const {caller, input} = params;
  if (!caller.uid || !caller.idToken) {
    throw new AgentAuthError(401, 'Please sign in to dispatch notification events.');
  }
  if (caller.suspended && caller.role !== 'global_admin') {
    throw new AgentAuthError(403, 'Account is suspended.');
  }
  if (caller.scopeLabel.includes('Email Verification Pending')) {
    throw new AgentAuthError(403, 'Email verification required.');
  }

  const cfg = getVapidConfig();
  if (!cfg) {
    return {dispatched: 0};
  }
  ensureWebPushConfigured();

  const jobs: PushNotificationJob[] = [];
  const seenRecipients = new Set<string>();
  const addJob = (job: PushNotificationJob) => {
    if (!job.recipientUid || seenRecipients.has(`${job.type}:${job.recipientUid}`)) return;
    seenRecipients.add(`${job.type}:${job.recipientUid}`);
    jobs.push(job);
  };

  const callerUid = caller.uid;
  const idToken = caller.idToken;

  if (input.event === 'issue_confirmed' && isSafeId(input.issueId)) {
    const [issue, conf] = await Promise.all([
      firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken),
      firestoreGetDoc<{uid?: string}>(
        `issues/${input.issueId}/confirmations/${callerUid}`,
        idToken,
      ),
    ]);
    if (issue && conf && conf.uid === callerUid && issue.reporterUid !== callerUid) {
      addJob({
        recipientUid: issue.reporterUid,
        dedupeKey: `conf_${issue.id}_${callerUid}`,
        title: 'ECHO — Community Update',
        body: 'Someone confirmed an issue you reported. Open ECHO to see the update.',
        url: `/?issueId=${encodeURIComponent(issue.id)}`,
        tag: `echo-issue-${issue.id}`,
        issueId: issue.id,
        type: 'issue_confirmed',
      });
    }
  } else if (
    input.event === 'comment_created' &&
    isSafeId(input.issueId) &&
    isSafeId(input.commentId)
  ) {
    const [issue, comment] = await Promise.all([
      firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken),
      firestoreGetDoc<{
        id?: string;
        authorUid?: string;
        parentCommentId?: string | null;
        removedByModeration?: boolean;
      }>(`issues/${input.issueId}/comments/${input.commentId}`, idToken),
    ]);

    if (issue && comment && comment.authorUid === callerUid && !comment.removedByModeration) {
      let parentAuthorUid: string | null = null;
      if (comment.parentCommentId && isSafeId(comment.parentCommentId)) {
        const parent = await firestoreGetDoc<{authorUid?: string}>(
          `issues/${input.issueId}/comments/${comment.parentCommentId}`,
          idToken,
        );
        if (parent?.authorUid && parent.authorUid !== callerUid) {
          parentAuthorUid = parent.authorUid;
          addJob({
            recipientUid: parent.authorUid,
            dedupeKey: `rep_${input.commentId}_${parent.authorUid}`,
            title: 'ECHO — New Reply',
            body: 'Someone replied to your comment on a community issue. Open ECHO to read it.',
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'comment_reply',
          });
        }
      }

      if (issue.reporterUid !== callerUid && issue.reporterUid !== parentAuthorUid) {
        addJob({
          recipientUid: issue.reporterUid,
          dedupeKey: `cmt_${input.commentId}_${issue.reporterUid}`,
          title: 'ECHO — New Comment',
          body: 'Someone commented on an issue you reported. Open ECHO to see the update.',
          url: `/?issueId=${encodeURIComponent(issue.id)}`,
          tag: `echo-issue-${issue.id}`,
          issueId: issue.id,
          type: 'issue_comment',
        });
      }

      // Notify confirmers following this issue (excluding actor, reporter, and parent commenter)
      const confirmerUids = await fetchIssueConfirmers(issue.id, idToken);
      for (const followerUid of confirmerUids.slice(0, 20)) {
        if (
          followerUid !== callerUid &&
          followerUid !== issue.reporterUid &&
          followerUid !== parentAuthorUid
        ) {
          addJob({
            recipientUid: followerUid,
            dedupeKey: `cmt_flw_${input.commentId}_${followerUid}`,
            title: 'ECHO — New Comment',
            body: "Someone commented on a community issue you're following.",
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'issue_comment',
          });
        }
      }
    }
  } else if (input.event === 'issue_resolved' && isSafeId(input.issueId)) {
    const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
    if (
      issue &&
      issue.status === 'resolved' &&
      (issue.reporterUid === callerUid ||
        caller.role === 'global_admin' ||
        caller.role === 'country_admin')
    ) {
      if (issue.reporterUid !== callerUid) {
        addJob({
          recipientUid: issue.reporterUid,
          dedupeKey: `res_${issue.id}_${issue.reporterUid}`,
          title: 'ECHO — Issue Resolved',
          body: `Your reported issue "${sanitizeBriefTitle(issue.title)}" was marked resolved.`,
          url: `/?issueId=${encodeURIComponent(issue.id)}`,
          tag: `echo-issue-${issue.id}`,
          issueId: issue.id,
          type: 'issue_resolved',
        });
      }

      const confirmerUids = await fetchIssueConfirmers(issue.id, idToken);
      for (const uid of confirmerUids.slice(0, 25)) {
        if (uid !== callerUid) {
          addJob({
            recipientUid: uid,
            dedupeKey: `res_${issue.id}_${uid}`,
            title: 'ECHO — Issue Resolved',
            body: "An issue you're following has been marked resolved. Open ECHO for details.",
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'issue_resolved',
          });
        }
      }
    }
  } else if (input.event === 'issue_escalated' && isSafeId(input.issueId)) {
    const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
    const callerIsAuthorizedForIssue =
      Boolean(issue) &&
      (
        issue!.reporterUid === callerUid ||
        caller.role === 'global_admin' ||
        (
          caller.role === 'country_admin' &&
          caller.scope.type === 'country_admin' &&
          normalizePlace(caller.scope.country) === normalizePlace(issue!.country)
        ) ||
        (
          caller.role === 'verified_leader' &&
          caller.scope.type === 'leader' &&
          leaderCoversIssue(
            {
              uid: callerUid,
              tier: caller.scope.tier,
              country: caller.scope.country,
              areaOfResponsibility: caller.scope.areaOfResponsibility,
              active: true,
            },
            issue!,
          )
        )
      );
    if (issue && callerIsAuthorizedForIssue && issue.escalatedAt && issue.escalationTier !== 'community') {
      const [leaders, confirmers] = await Promise.all([
        fetchActiveLeaders(idToken),
        fetchIssueConfirmers(issue.id, idToken),
      ]);

      for (const leader of leaders) {
        if (
          leader.uid !== callerUid &&
          leader.tier === issue.escalationTier &&
          leaderCoversIssue(leader, issue)
        ) {
          addJob({
            recipientUid: leader.uid,
            dedupeKey: `esc_${issue.id}_${issue.escalationTier}_${leader.uid}`,
            title: 'ECHO — Escalated Issue',
            body: `A community issue was escalated to the ${issue.escalationTier} tier in your area.`,
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'issue_escalated',
          });
        }
      }

      if (issue.reporterUid !== callerUid) {
        addJob({
          recipientUid: issue.reporterUid,
          dedupeKey: `esc_rep_${issue.id}_${issue.escalationTier}_${issue.reporterUid}`,
          title: 'ECHO — Status Update',
          body: `Your reported issue was escalated to the ${issue.escalationTier} tier.`,
          url: `/?issueId=${encodeURIComponent(issue.id)}`,
          tag: `echo-issue-${issue.id}`,
          issueId: issue.id,
          type: 'issue_escalated',
        });
      }

      for (const uid of confirmers.slice(0, 20)) {
        if (uid !== callerUid && uid !== issue.reporterUid) {
          addJob({
            recipientUid: uid,
            dedupeKey: `esc_flw_${issue.id}_${issue.escalationTier}_${uid}`,
            title: 'ECHO — Status Update',
            body: `An issue you're following moved to the ${issue.escalationTier} tier.`,
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'issue_escalated',
          });
        }
      }
    }
  } else if (input.event === 'issue_local' && isSafeId(input.issueId)) {
    const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
    if (issue && issue.reporterUid === callerUid && !issue.hiddenByModeration) {
      const countryKey = normalizePlace(issue.country);
      const regionKey = normalizePlace(issue.region);
      const [regionalUsers, leaders] = await Promise.all([
        fetchEligibleRegionalRecipients(countryKey, regionKey, idToken),
        fetchActiveLeaders(idToken),
      ]);

      const locationLabel =
        sanitizePlaceDisplay(issue.community, 48) ||
        sanitizePlaceDisplay(issue.region, 48) ||
        'your area';
      const categoryLabel = sanitizePlaceDisplay(issue.category, 40) || 'Community issue';
      const pushTitle = `ECHO — New issue in ${locationLabel}`;
      const pushBody = `${categoryLabel}: ${sanitizeBriefTitle(issue.title)}`;
      const pushUrl = `/?issueId=${encodeURIComponent(issue.id)}`;

      const eligibleRegionalUids = new Set<string>();
      for (const user of regionalUsers) {
        if (
          !user.uid ||
          user.uid === callerUid ||
          user.uid === issue.reporterUid ||
          user.active !== true ||
          user.emailVerified !== true ||
          normalizePlace(user.countryKey) !== countryKey ||
          normalizePlace(user.regionKey) !== regionKey
        ) {
          continue;
        }
        eligibleRegionalUids.add(user.uid);
        addJob({
          recipientUid: user.uid,
          dedupeKey: `loc_${issue.id}_${user.uid}`,
          title: pushTitle,
          body: pushBody,
          url: pushUrl,
          tag: `echo-issue-${issue.id}`,
          issueId: issue.id,
          type: 'issue_local',
        });
      }

      const coveringLeaders = leaders.filter(
        (leader) =>
          leader.uid !== callerUid &&
          leader.uid !== issue.reporterUid &&
          leader.tier !== 'national' &&
          !eligibleRegionalUids.has(leader.uid) &&
          leaderCoversIssue(leader, issue),
      );

      await Promise.all(
        coveringLeaders.map(async (leader) => {
          const idx = await firestoreGetDoc<RegionalRecipientRecord>(
            `regionalRecipients/${leader.uid}`,
            idToken,
          ).catch(() => null);
          if (idx && (idx.active !== true || idx.emailVerified !== true)) {
            return;
          }
          addJob({
            recipientUid: leader.uid,
            dedupeKey: `loc_${issue.id}_${leader.uid}`,
            title: pushTitle,
            body: pushBody,
            url: pushUrl,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'issue_local',
          });
        }),
      );
    }
  } else if (input.event === 'weekly_check' && isSafeId(input.issueId)) {
    const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
    if (issue && issue.reporterUid === callerUid && issue.status === 'unresolved') {
      addJob({
        recipientUid: callerUid,
        dedupeKey: `wchk_${issue.id}_${callerUid}`,
        dedupeTtlMs: WEEKLY_DEDUPE_TTL_MS,
        title: 'ECHO — Weekly Resolution Check-In',
        body: 'Has a community issue you reported been resolved yet? Open ECHO to update its status.',
        url: '/?tab=notifications',
        tag: `echo-weekly-${issue.id}`,
        issueId: issue.id,
        type: 'weekly_check',
      });
    }
  } else if (input.event === 'weekly_response' && isSafeId(input.issueId)) {
    const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
    if (issue && issue.reporterUid === callerUid) {
      const [leaders, confirmers] = await Promise.all([
        fetchActiveLeaders(idToken),
        fetchIssueConfirmers(issue.id, idToken),
      ]);
      for (const uid of confirmers.slice(0, 15)) {
        if (uid !== callerUid) {
          addJob({
            recipientUid: uid,
            dedupeKey: `wresp_${issue.id}_${Math.floor(Date.now() / 60000)}_${uid}`,
            title: 'ECHO — Resolution Update',
            body: "A resolution check-in was updated for an issue you're following.",
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'weekly_check',
          });
        }
      }
      for (const leader of leaders) {
        if (
          leader.uid !== callerUid &&
          leader.tier !== 'national' &&
          leaderCoversIssue(leader, issue)
        ) {
          addJob({
            recipientUid: leader.uid,
            dedupeKey: `wresp_ldr_${issue.id}_${Math.floor(Date.now() / 60000)}_${leader.uid}`,
            title: 'ECHO — Resolution Update',
            body: 'A reporter updated the status on an active resolution check-in in your area.',
            url: `/?issueId=${encodeURIComponent(issue.id)}`,
            tag: `echo-issue-${issue.id}`,
            issueId: issue.id,
            type: 'weekly_check',
          });
        }
      }
    }
  } else if (input.event === 'leader_verification' && isSafeId(input.applicationId)) {
    if (caller.role === 'global_admin' || caller.role === 'country_admin') {
      const app = await firestoreGetDoc<{applicantUid?: string; status?: string}>(
        `leaderApplications/${input.applicationId}`,
        idToken,
      );
      if (app?.applicantUid && app.applicantUid !== callerUid) {
        addJob({
          recipientUid: app.applicantUid,
          dedupeKey: `lver_${input.applicationId}_${app.status || 'updated'}`,
          title: 'ECHO — Leader Verification Update',
          body: 'Your leader verification application received an update. Open ECHO to view details.',
          url: '/?tab=notifications',
          tag: `echo-leader-app-${input.applicationId}`,
          type: 'leader_verification',
        });
      }
    }
  } else if (input.event === 'moderation_action' && isSafeId(input.issueId)) {
    if (caller.role === 'global_admin' || caller.role === 'country_admin') {
      const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
      if (issue) {
        if (input.moderationAction === 'remove_comment' && isSafeId(input.commentId)) {
          const comment = await firestoreGetDoc<{authorUid?: string; removedByModeration?: boolean}>(
            `issues/${input.issueId}/comments/${input.commentId}`,
            idToken,
          );
          if (comment?.authorUid && comment.authorUid !== callerUid && comment.removedByModeration) {
            addJob({
              recipientUid: comment.authorUid,
              dedupeKey: `modcmt_${input.commentId}_${comment.authorUid}`,
              title: 'ECHO — Moderation Notice',
              body: 'A moderation update applies to one of your comments. Open ECHO Notifications for details.',
              url: '/?tab=notifications',
              tag: `echo-mod-${input.commentId}`,
              issueId: issue.id,
              type: 'moderation_action',
            });
          }
        } else if (issue.reporterUid !== callerUid) {
          addJob({
            recipientUid: issue.reporterUid,
            dedupeKey: `modiss_${issue.id}_${input.moderationAction || 'update'}`,
            title: 'ECHO — Moderation Update',
            body: 'Your community report received a moderation status update. Open ECHO Notifications for details.',
            url: '/?tab=notifications',
            tag: `echo-mod-${issue.id}`,
            issueId: issue.id,
            type: 'moderation_action',
          });
        }
      }
    }
  } else if (input.event === 'phone_flagged' && isSafeId(input.issueId)) {
    if (caller.role === 'verified_leader' || caller.role === 'global_admin' || caller.role === 'country_admin') {
      const issue = await firestoreGetDoc<IssueRecord>(`issues/${input.issueId}`, idToken);
      if (issue && issue.reporterUid !== callerUid) {
        addJob({
          recipientUid: issue.reporterUid,
          dedupeKey: `phflg_${issue.id}_${issue.reporterUid}`,
          title: 'ECHO — Account Action Needed',
          body: 'A verified leader asked you to check your contact details in Account Settings.',
          url: '/?tab=notifications',
          tag: `echo-phone-${issue.id}`,
          issueId: issue.id,
          type: 'phone_flagged',
        });
      }
    }
  }

  if (jobs.length === 0) {
    return {dispatched: 0};
  }

  const jobsToProcess = jobs.slice(0, MAX_PUSH_RECIPIENTS_PER_EVENT);
  if (jobs.length > MAX_PUSH_RECIPIENTS_PER_EVENT) {
    console.warn('[push] dispatch job list capped', {
      event: input.event,
      issueId: input.issueId || null,
      totalJobs: jobs.length,
      cappedTo: MAX_PUSH_RECIPIENTS_PER_EVENT,
    });
  }

  let totalSent = 0;
  let totalFailed = 0;
  let totalPruned = 0;
  let totalSkipped = 0;

  for (let i = 0; i < jobsToProcess.length; i += PUSH_BATCH_CONCURRENCY) {
    const batch = jobsToProcess.slice(i, i + PUSH_BATCH_CONCURRENCY);
    const results = await Promise.all(
      batch.map((job) =>
        deliverJobToRecipient({
          job,
          callerIdToken: idToken,
          callerUid,
          privateKey: cfg.privateKey,
        }).catch(() => {
          console.warn('[push] unexpected delivery error', {
            type: job.type,
            issueId: job.issueId || null,
          });
          return {sent: 0, failed: 1, pruned: 0, skippedDuplicate: false};
        }),
      ),
    );
    for (const result of results) {
      totalSent += result.sent;
      totalFailed += result.failed;
      totalPruned += result.pruned;
      if (result.skippedDuplicate) totalSkipped += 1;
    }
  }

  if (input.event === 'issue_local' || totalFailed > 0 || totalPruned > 0) {
    console.info('[push] dispatch summary', {
      event: input.event,
      issueId: input.issueId || null,
      eligibleCount: jobs.length,
      processedCount: jobsToProcess.length,
      sent: totalSent,
      failed: totalFailed,
      pruned: totalPruned,
      skippedDuplicate: totalSkipped,
    });
  }

  return {dispatched: totalSent};
}
