import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {toHumanToolSummary} from './responseSanitizer.ts';

export const GLOBAL_ADMIN_EMAIL = 'ainooj70@gmail.com';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const currentModuleDir = path.dirname(fileURLToPath(import.meta.url));
const candidateConfigPaths = [
  path.resolve(process.cwd(), 'firebase-applet-config.json'),
  path.resolve(currentModuleDir, '..', 'firebase-applet-config.json'),
  path.resolve(currentModuleDir, '..', '..', 'firebase-applet-config.json'),
];
const configPath =
  candidateConfigPaths.find((candidate) => fs.existsSync(candidate)) || candidateConfigPaths[0];
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? firebaseConfig.firestoreDatabaseId
    : '(default)';

const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
const SECURE_TOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export class AgentAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const res = await fetch(SECURE_TOKEN_CERTS_URL, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new AgentAuthError(503, 'The sign-in verification service is temporarily unavailable. Please try again shortly.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Math.max(60, Math.min(3600, Number(maxAgeMatch[1]))) : 300;
  certCache = {
    certs,
    expiresAt: now + ttlSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new AgentAuthError(401, 'Your sign-in session could not be verified. Please sign in again.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: {alg?: string; kid?: string};
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new AgentAuthError(401, 'Your sign-in session could not be verified. Please sign in again.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new AgentAuthError(401, 'Your sign-in session could not be verified. Please sign in again.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await fetchGooglePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new AgentAuthError(401, 'Your sign-in session has expired. Please sign in again.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) {
    throw new AgentAuthError(401, 'Your sign-in session could not be verified. Please sign in again.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300)
  ) {
    throw new AgentAuthError(401, 'Your sign-in session has expired. Please sign in again.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}

// ---------- Firestore REST Helpers (Strictly Uses Verified Caller Token) ----------

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: {values?: FirestoreValue[]};
  mapValue?: {fields?: Record<string, FirestoreValue>};
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val && val.timestampValue) {
    const ms = Date.parse(val.timestampValue);
    return Number.isFinite(ms) ? ms : val.timestampValue;
  }
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function fromFirestoreDoc<T = Record<string, unknown>>(doc: FirestoreDocument): T {
  const out: Record<string, unknown> = {};
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out as T;
}

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return {nullValue: null};
  if (typeof val === 'boolean') return {booleanValue: val};
  if (typeof val === 'number') {
    return Number.isInteger(val) ? {integerValue: String(val)} : {doubleValue: val};
  }
  if (typeof val === 'string') return {stringValue: val};
  if (Array.isArray(val)) {
    return {arrayValue: {values: val.map((item) => toFirestoreValue(item))}};
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return {mapValue: {fields}};
  }
  return {stringValue: String(val)};
}

function buildAuthHeaders(idToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return headers;
}

export async function firestoreGetDoc<T = Record<string, unknown>>(
  relativePath: string,
  idToken?: string | null,
): Promise<T | null> {
  const safePath = relativePath.replace(/^\/+/, '');
  const res = await fetch(`${FIRESTORE_BASE_URL}/${safePath}`, {
    method: 'GET',
    headers: buildAuthHeaders(idToken),
    signal: AbortSignal.timeout(7000),
  });
  if (res.status === 404 || res.status === 403) {
    return null;
  }
  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(`Firestore read failed (${res.status}): ${msg.slice(0, 180)}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return fromFirestoreDoc<T>(doc);
}

export async function firestoreRunQueryDocs<T = Record<string, unknown>>(
  structuredQuery: Record<string, unknown>,
  idToken?: string | null,
  parentSubpath?: string,
): Promise<Array<{name: string; data: T}>> {
  const parentUrl = parentSubpath
    ? `${FIRESTORE_BASE_URL}/${parentSubpath.replace(/^\/+/, '')}:runQuery`
    : `${FIRESTORE_BASE_URL}:runQuery`;

  const res = await fetch(parentUrl, {
    method: 'POST',
    headers: buildAuthHeaders(idToken),
    body: JSON.stringify({structuredQuery}),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(`Firestore query failed (${res.status}): ${msg.slice(0, 220)}`);
  }
  const rows = (await res.json()) as Array<{document?: FirestoreDocument}>;
  const items: Array<{name: string; data: T}> = [];
  for (const row of rows) {
    if (row.document && typeof row.document.name === 'string') {
      items.push({name: row.document.name, data: fromFirestoreDoc<T>(row.document)});
    }
  }
  return items;
}

export async function firestoreRunQuery<T = Record<string, unknown>>(
  structuredQuery: Record<string, unknown>,
  idToken?: string | null,
  parentSubpath?: string,
): Promise<T[]> {
  const docs = await firestoreRunQueryDocs<T>(structuredQuery, idToken, parentSubpath);
  return docs.map((item) => item.data);
}

// ---------- Authoritative Role & Geographical Scope Resolution ----------

export type AgentAccessLevel = 'public' | 'authorized';
export type AgentCallerRole =
  | 'guest'
  | 'citizen'
  | 'verified_leader'
  | 'country_admin'
  | 'global_admin';

export type AgentScope =
  | {type: 'public'}
  | {
      type: 'leader';
      country: string;
      tier: 'community' | 'district' | 'regional' | 'national';
      areaOfResponsibility: string;
      leadershipTitle: string;
    }
  | {type: 'country_admin'; country: string}
  | {type: 'global_admin'};

export interface AgentCallerContext {
  uid: string | null;
  email: string | null;
  idToken: string | null;
  displayName: string;
  accessLevel: AgentAccessLevel;
  role: AgentCallerRole;
  suspended: boolean;
  scope: AgentScope;
  scopeLabel: string;
  isCreator: boolean;
}

const TIER_HUMAN_LABELS: Record<string, string> = {
  community: 'Community / Electoral Area',
  district: 'District / Municipality',
  regional: 'Regional / State',
  national: 'National',
};

export async function resolveAgentCaller(authHeader: string | undefined): Promise<AgentCallerContext> {
  if (!authHeader || !authHeader.trim()) {
    return {
      uid: null,
      email: null,
      idToken: null,
      displayName: 'Guest Visitor',
      accessLevel: 'public',
      role: 'guest',
      suspended: false,
      scope: {type: 'public'},
      scopeLabel: 'Public Platform Assistant',
      isCreator: false,
    };
  }

  const trimmed = authHeader.trim();
  if (!trimmed.startsWith('Bearer ')) {
    throw new AgentAuthError(401, 'Your sign-in session could not be verified. Please sign in again.');
  }

  const idToken = trimmed.slice('Bearer '.length).trim();
  if (!idToken) {
    throw new AgentAuthError(401, 'Please sign in to access this feature.');
  }

  const token = await verifyFirebaseIdToken(idToken);
  if (!token.emailVerified) {
    return {
      uid: token.uid,
      email: token.email,
      idToken,
      displayName: token.name || 'ECHO User',
      accessLevel: 'public',
      role: 'citizen',
      suspended: false,
      scope: {type: 'public'},
      scopeLabel: 'Public Platform Assistant (Email Verification Pending)',
      isCreator: false,
    };
  }

  const [userDoc, adminDoc, leaderDoc] = await Promise.all([
    firestoreGetDoc<{
      fullName?: string;
      suspended?: boolean;
      country?: string;
      preferredCommunity?: string;
    }>(`users/${token.uid}`, idToken).catch(() => null),
    firestoreGetDoc<{
      active?: boolean;
      role?: string;
      assignedCountry?: string;
      name?: string;
    }>(`admins/${token.uid}`, idToken).catch(() => null),
    firestoreGetDoc<{
      active?: boolean;
      tier?: 'community' | 'district' | 'regional' | 'national';
      country?: string;
      areaOfResponsibility?: string;
      leadershipTitle?: string;
      displayName?: string;
    }>(`verifiedLeaders/${token.uid}`, idToken).catch(() => null),
  ]);

  const suspended = userDoc?.suspended === true;
  const displayName =
    userDoc?.fullName || adminDoc?.name || leaderDoc?.displayName || token.name || 'ECHO User';

  const isGlobalByEmail =
    typeof token.email === 'string' &&
    token.email.toLowerCase() === GLOBAL_ADMIN_EMAIL.toLowerCase();

  if ((adminDoc?.active && adminDoc.role === 'global_admin') || isGlobalByEmail) {
    return {
      uid: token.uid,
      email: token.email,
      idToken,
      displayName,
      accessLevel: 'authorized',
      role: 'global_admin',
      suspended,
      scope: {type: 'global_admin'},
      scopeLabel: 'Global Administrator · All Countries',
      isCreator: isGlobalByEmail,
    };
  }

  if (
    !suspended &&
    adminDoc?.active &&
    adminDoc.role === 'country_admin' &&
    typeof adminDoc.assignedCountry === 'string' &&
    adminDoc.assignedCountry.trim().length >= 2 &&
    adminDoc.assignedCountry.trim().toLowerCase() !== 'all'
  ) {
    const assignedCountry = adminDoc.assignedCountry.trim();
    return {
      uid: token.uid,
      email: token.email,
      idToken,
      displayName,
      accessLevel: 'authorized',
      role: 'country_admin',
      suspended: false,
      scope: {type: 'country_admin', country: assignedCountry},
      scopeLabel: `Country Administrator · ${assignedCountry}`,
      isCreator: false,
    };
  }

  if (
    !suspended &&
    leaderDoc?.active &&
    leaderDoc.tier &&
    leaderDoc.country &&
    leaderDoc.areaOfResponsibility
  ) {
    const tierText = TIER_HUMAN_LABELS[leaderDoc.tier] || leaderDoc.tier;
    return {
      uid: token.uid,
      email: token.email,
      idToken,
      displayName,
      accessLevel: 'authorized',
      role: 'verified_leader',
      suspended: false,
      scope: {
        type: 'leader',
        country: leaderDoc.country,
        tier: leaderDoc.tier,
        areaOfResponsibility: leaderDoc.areaOfResponsibility,
        leadershipTitle: leaderDoc.leadershipTitle || tierText,
      },
      scopeLabel: `Verified Leader · ${tierText} (${leaderDoc.areaOfResponsibility}, ${leaderDoc.country})`,
      isCreator: false,
    };
  }

  return {
    uid: token.uid,
    email: token.email,
    idToken,
    displayName,
    accessLevel: 'public',
    role: 'citizen',
    suspended,
    scope: {type: 'public'},
    scopeLabel: 'Public Platform Assistant',
    isCreator: false,
  };
}

// ---------- Non-PII Audit Trail (In-Memory Ring + Firestore aiAuditLogs) ----------

export interface AgentAuditRecord {
  id: string;
  actorUid?: string;
  actorRole: 'verified_leader' | 'country_admin' | 'global_admin';
  action: string;
  country: string;
  scopeLabel: string;
  toolSummary: string;
  status: 'allowed' | 'denied' | 'error';
  createdAtIso: string;
}

const AUDIT_RING_MAX = 150;
const auditRing: AgentAuditRecord[] = [];

function toSafePublicAuditRecord(record: AgentAuditRecord): AgentAuditRecord {
  return {
    id: record.id,
    actorRole: record.actorRole,
    action: record.action,
    country: record.country,
    scopeLabel: record.scopeLabel,
    toolSummary: toHumanToolSummary(record.toolSummary),
    status: record.status,
    createdAtIso: record.createdAtIso,
  };
}

export async function getRecentAgentAuditLogs(
  caller: AgentCallerContext,
): Promise<AgentAuditRecord[]> {
  if (caller.role !== 'global_admin' && caller.role !== 'country_admin') {
    return [];
  }

  const assignedCountry =
    caller.role === 'country_admin' && caller.scope.type === 'country_admin'
      ? caller.scope.country
      : null;

  const memoryLogs = assignedCountry
    ? auditRing.filter((item) => item.country.toLowerCase() === assignedCountry.toLowerCase())
    : [...auditRing];

  if (!caller.idToken) {
    return memoryLogs.map(toSafePublicAuditRecord);
  }

  try {
    const structuredQuery: Record<string, unknown> = assignedCountry
      ? {
          from: [{collectionId: 'aiAuditLogs'}],
          where: {
            fieldFilter: {
              field: {fieldPath: 'country'},
              op: 'EQUAL',
              value: {stringValue: assignedCountry},
            },
          },
          orderBy: [
            {field: {fieldPath: 'createdAt'}, direction: 'DESCENDING'},
            {field: {fieldPath: '__name__'}, direction: 'DESCENDING'},
          ],
          limit: 50,
        }
      : {
          from: [{collectionId: 'aiAuditLogs'}],
          orderBy: [
            {field: {fieldPath: 'createdAt'}, direction: 'DESCENDING'},
            {field: {fieldPath: '__name__'}, direction: 'DESCENDING'},
          ],
          limit: 50,
        };

    const remoteDocs = await firestoreRunQuery<{
      id?: string;
      actorUid?: string;
      actorRole?: 'verified_leader' | 'country_admin' | 'global_admin';
      action?: string;
      country?: string;
      scopeLabel?: string;
      toolSummary?: string;
      status?: 'allowed' | 'denied' | 'error';
      createdAt?: number | string;
    }>(structuredQuery, caller.idToken);

    const byId = new Map<string, AgentAuditRecord>();
    for (const m of memoryLogs) {
      byId.set(m.id, toSafePublicAuditRecord(m));
    }
    for (const d of remoteDocs) {
      if (!d.id || !d.actorRole) continue;
      if (
        assignedCountry &&
        (d.country || '').toLowerCase() !== assignedCountry.toLowerCase()
      ) {
        continue;
      }
      const createdAtMs =
        typeof d.createdAt === 'number'
          ? d.createdAt
          : typeof d.createdAt === 'string'
            ? Date.parse(d.createdAt)
            : Date.now();
      byId.set(d.id, {
        id: d.id,
        actorRole: d.actorRole,
        action: d.action || 'agent_chat',
        country: d.country || 'Unspecified',
        scopeLabel: d.scopeLabel || '',
        toolSummary: toHumanToolSummary(d.toolSummary || ''),
        status: d.status || 'allowed',
        createdAtIso: Number.isFinite(createdAtMs)
          ? new Date(createdAtMs).toISOString()
          : new Date().toISOString(),
      });
    }

    return Array.from(byId.values())
      .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso))
      .slice(0, 60);
  } catch {
    return memoryLogs.map(toSafePublicAuditRecord);
  }
}

export async function recordAgentAuditLog(params: {
  caller: AgentCallerContext;
  action: string;
  toolNames: string[];
  status: 'allowed' | 'denied' | 'error';
}): Promise<void> {
  const {caller, action, toolNames, status} = params;
  if (
    !caller.uid ||
    !caller.idToken ||
    (caller.role !== 'verified_leader' &&
      caller.role !== 'country_admin' &&
      caller.role !== 'global_admin')
  ) {
    return;
  }

  const logId = `ailog_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const country =
    caller.scope.type === 'global_admin'
      ? 'ALL'
      : caller.scope.type === 'country_admin' || caller.scope.type === 'leader'
        ? caller.scope.country
        : 'UNKNOWN';

  const toolSummary = toHumanToolSummary(
    toolNames.length > 0 ? toolNames.join(', ') : 'direct_response',
  ).slice(0, 240);
  const safeScopeLabel = caller.scopeLabel.slice(0, 140);
  const safeAction = action.slice(0, 80);

  const record: AgentAuditRecord = {
    id: logId,
    actorUid: caller.uid,
    actorRole: caller.role,
    action: safeAction,
    country,
    scopeLabel: safeScopeLabel,
    toolSummary,
    status,
    createdAtIso: new Date().toISOString(),
  };

  auditRing.unshift(record);
  if (auditRing.length > AUDIT_RING_MAX) {
    auditRing.pop();
  }

  // Persist to immutable Firestore aiAuditLogs collection using caller's verified token
  try {
    const docName = `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/aiAuditLogs/${logId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents:commit`;
    await fetch(commitUrl, {
      method: 'POST',
      headers: buildAuthHeaders(caller.idToken),
      body: JSON.stringify({
        writes: [
          {
            currentDocument: {exists: false},
            update: {
              name: docName,
              fields: {
                id: {stringValue: logId},
                actorUid: {stringValue: caller.uid},
                actorRole: {stringValue: caller.role},
                action: {stringValue: safeAction},
                country: {stringValue: country},
                scopeLabel: {stringValue: safeScopeLabel},
                toolSummary: {stringValue: toolSummary},
                status: {stringValue: status},
              },
            },
            updateTransforms: [
              {
                fieldPath: 'createdAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Non-blocking audit persistence; in-memory ring already captured the event
  }
}

export async function persistMediaUploadInFirestore(params: {
  mediaId: string;
  uploaderUid: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
  idToken: string;
}): Promise<void> {
  const {mediaId, uploaderUid, mimeType, sizeBytes, dataBase64, idToken} = params;
  const docName = `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/mediaUploads/${mediaId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents:commit`;

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: buildAuthHeaders(idToken),
    body: JSON.stringify({
      writes: [
        {
          currentDocument: {exists: false},
          update: {
            name: docName,
            fields: {
              id: {stringValue: mediaId},
              uploaderUid: {stringValue: uploaderUid},
              mimeType: {stringValue: mimeType},
              sizeBytes: {integerValue: String(sizeBytes)},
              dataBase64: {stringValue: dataBase64},
            },
          },
          updateTransforms: [
            {
              fieldPath: 'createdAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(9000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    if (res.status === 403) {
      throw new AgentAuthError(403, 'Your account is not authorized to upload files.');
    }
    throw new Error(`Media persistence failed (${res.status}): ${errText.slice(0, 180)}`);
  }
}

export async function fetchMediaUploadFromFirestore(mediaId: string): Promise<{
  mimeType: string;
  dataBase64: string;
} | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) {
    return null;
  }
  const doc = await firestoreGetDoc<{mimeType?: string; dataBase64?: string}>(`mediaUploads/${mediaId}`).catch(
    () => null,
  );
  if (!doc || typeof doc.mimeType !== 'string' || typeof doc.dataBase64 !== 'string') {
    return null;
  }
  return {
    mimeType: doc.mimeType,
    dataBase64: doc.dataBase64,
  };
}

