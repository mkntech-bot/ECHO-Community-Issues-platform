import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import {
  AgentAuthError,
  fetchMediaUploadFromFirestore,
  getRecentAgentAuditLogs,
  persistMediaUploadInFirestore,
  recordAgentAuditLog,
  resolveAgentCaller,
  verifyFirebaseIdToken,
} from './firebaseAuthAndRest.ts';
import {
  AgentServiceError,
  getSuggestedQuestionsForCaller,
  runAnalyzeDraftEndpoint,
  runEchoAgentChat,
  type AgentChatMessageInput,
} from './agentRunner.ts';
import {sanitizeInternalErrorMessage} from './responseSanitizer.ts';
import {
  dispatchVerifiedPushEvent,
  getVapidPublicKey,
  isWebPushConfigured,
  listUserPushDevices,
  registerUserPushSubscription,
  sendTestPushToCaller,
  unregisterUserPushSubscription,
  type PushDispatchEventInput,
} from './pushService.ts';

dotenv.config();

const MAX_UPLOAD_BYTES = 700_000; // Fits safely within 1 MiB Firestore document cap (~940 KB base64)

function getUploadsDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'echo-uploads');
  }
  return path.resolve(process.cwd(), 'uploads');
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

interface GeocodeCacheEntry {
  expiresAt: number;
  data: unknown;
}

const geocodeCache = new Map<string, GeocodeCacheEntry>();

function setCachedGeocode(key: string, data: unknown) {
  if (geocodeCache.size > 200) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey) geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, {
    expiresAt: Date.now() + 1000 * 60 * 60, // 1 hour
    data,
  });
}

const UPLOAD_WINDOW_MS = 60 * 1000;
const UPLOAD_MAX_PER_WINDOW = 25;
const uploadRateMap = new Map<string, number[]>();

function isUploadRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (uploadRateMap.get(ip) || []).filter((ts) => now - ts < UPLOAD_WINDOW_MS);
  if (recent.length >= UPLOAD_MAX_PER_WINDOW) {
    uploadRateMap.set(ip, recent);
    return true;
  }
  recent.push(now);
  uploadRateMap.set(ip, recent);
  if (uploadRateMap.size > 1000) {
    const oldest = uploadRateMap.keys().next().value;
    if (oldest) uploadRateMap.delete(oldest);
  }
  return false;
}

const AGENT_WINDOW_MS = 60 * 1000;
const AGENT_MAX_PER_WINDOW = 20;
const agentRateMap = new Map<string, number[]>();

function isAgentRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (agentRateMap.get(key) || []).filter((ts) => now - ts < AGENT_WINDOW_MS);
  if (recent.length >= AGENT_MAX_PER_WINDOW) {
    agentRateMap.set(key, recent);
    return true;
  }
  recent.push(now);
  agentRateMap.set(key, recent);
  if (agentRateMap.size > 1500) {
    const oldest = agentRateMap.keys().next().value;
    if (oldest) agentRateMap.delete(oldest);
  }
  return false;
}

function verifyMagicBytes(mimeType: string, buffer: Buffer): boolean {
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export function createEchoApiApp(): express.Express {
  const uploadsDir = getUploadsDir();
  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, {recursive: true});
    }
  } catch {
    // Non-fatal on read-only serverless filesystems; Firestore holds the durable copy
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({limit: '4mb'}));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // Safe media & evidence upload endpoint (persisted in Firestore + local disk cache)
  app.post('/api/uploads', async (req, res) => {
    try {
      const authHeader = req.headers.authorization?.trim() || '';
      if (!authHeader.startsWith('Bearer ')) {
        res.status(401).json({error: 'Please sign in before uploading photographs or files.'});
        return;
      }
      const idToken = authHeader.slice('Bearer '.length).trim();
      const verifiedToken = await verifyFirebaseIdToken(idToken);
      if (!verifiedToken.emailVerified) {
        res.status(403).json({error: 'Please verify your email address before uploading files.'});
        return;
      }

      const rateKey = `uid:${verifiedToken.uid}`;
      if (isUploadRateLimited(rateKey)) {
        res.status(429).json({error: 'Too many upload requests. Please wait a minute and try again.'});
        return;
      }

      const {mimeType, dataBase64} = req.body as {
        mimeType?: unknown;
        dataBase64?: unknown;
      };

      if (typeof mimeType !== 'string' || !MIME_TO_EXT[mimeType]) {
        res.status(400).json({error: 'Unsupported file type. Allowed: JPEG, PNG, WebP, PDF.'});
        return;
      }

      if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
        res.status(400).json({error: 'Missing file payload.'});
        return;
      }

      const cleanedBase64 = dataBase64.includes(',')
        ? dataBase64.split(',').pop() || ''
        : dataBase64;
      const buffer = Buffer.from(cleanedBase64, 'base64');

      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({error: 'File must be between 1 byte and 680 KB.'});
        return;
      }

      if (!verifyMagicBytes(mimeType, buffer)) {
        res.status(400).json({error: 'File contents do not match the declared file type.'});
        return;
      }

      const ext = MIME_TO_EXT[mimeType];
      const randomToken = crypto.randomBytes(16).toString('hex');
      const safeFileName = `${Date.now()}_${randomToken}.${ext}`;
      const mediaId = safeFileName.replace('.', '_');
      const targetPath = path.resolve(uploadsDir, safeFileName);

      if (!targetPath.startsWith(uploadsDir + path.sep)) {
        res.status(400).json({error: 'Invalid upload path.'});
        return;
      }

      await persistMediaUploadInFirestore({
        mediaId,
        uploaderUid: verifiedToken.uid,
        mimeType,
        sizeBytes: buffer.length,
        dataBase64: buffer.toString('base64'),
        idToken,
      });

      try {
        fs.writeFileSync(targetPath, buffer);
      } catch {
        // Non-fatal if container filesystem is transient; Firestore holds the durable copy
      }

      res.status(201).json({url: `/api/uploads/${safeFileName}`});
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      console.error('Upload error:', err);
      res.status(500).json({error: 'Failed to store uploaded file.'});
    }
  });

  // Serve uploaded files from local cache or persistent Firestore storage
  app.get('/api/uploads/:filename', async (req, res) => {
    const rawName = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$/.test(rawName)) {
      res.status(400).json({error: 'Invalid file name.'});
      return;
    }

    const resolvedPath = path.resolve(uploadsDir, rawName);
    if (!resolvedPath.startsWith(uploadsDir + path.sep)) {
      res.status(403).json({error: 'Access denied.'});
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';

    if (fs.existsSync(resolvedPath)) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(resolvedPath);
      return;
    }

    try {
      const mediaId = rawName.replace('.', '_');
      const persisted = await fetchMediaUploadFromFirestore(mediaId);
      if (!persisted) {
        res.status(404).json({error: 'File not found.'});
        return;
      }

      const buffer = Buffer.from(persisted.dataBase64, 'base64');
      if (buffer.length === 0) {
        res.status(404).json({error: 'File not found.'});
        return;
      }

      try {
        fs.writeFileSync(resolvedPath, buffer);
      } catch {
        // Ignore cache write errors
      }

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', persisted.mimeType || contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(buffer);
    } catch (err) {
      console.error('Upload fetch error:', err);
      res.status(500).json({error: 'Failed to retrieve file.'});
    }
  });

  // International place search proxy (OpenStreetMap Nominatim with caching)
  app.get('/api/geocode', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 140) {
      res.status(400).json({error: 'Query must be between 2 and 140 characters.'});
      return;
    }

    const cacheKey = `search:${q.toLowerCase()}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({results: cached.data});
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', q);
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('limit', '6');

      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'ECHO-Community-Issues-Platform/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        res.json({results: []});
        return;
      }

      const raw = (await response.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string>;
      }>;

      const normalized = raw.map((item) => ({
        displayName: item.display_name || '',
        lat: Number(item.lat),
        lng: Number(item.lon),
        country: item.address?.country || '',
        region: item.address?.state || item.address?.region || '',
        district:
          item.address?.county ||
          item.address?.state_district ||
          item.address?.city_district ||
          item.address?.municipality ||
          item.address?.city ||
          '',
        community:
          item.address?.suburb ||
          item.address?.town ||
          item.address?.village ||
          item.address?.neighbourhood ||
          item.address?.city ||
          '',
      }));

      setCachedGeocode(cacheKey, normalized);
      res.json({results: normalized});
    } catch {
      res.json({results: []});
    }
  });

  // Reverse geocoding proxy for map pin placement
  app.get('/api/reverse-geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({error: 'Invalid coordinates.'});
      return;
    }

    const cacheKey = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lng));
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('addressdetails', '1');

      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'ECHO-Community-Issues-Platform/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        res.json({found: false});
        return;
      }

      const item = (await response.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };

      const result = {
        found: true,
        displayName: item.display_name || '',
        country: item.address?.country || '',
        region: item.address?.state || item.address?.region || '',
        district:
          item.address?.county ||
          item.address?.state_district ||
          item.address?.city_district ||
          item.address?.municipality ||
          item.address?.city ||
          '',
        community:
          item.address?.suburb ||
          item.address?.town ||
          item.address?.village ||
          item.address?.neighbourhood ||
          item.address?.city ||
          '',
        road: item.address?.road || item.address?.pedestrian || '',
      };

      setCachedGeocode(cacheKey, result);
      res.json(result);
    } catch {
      res.json({found: false});
    }
  });

  // ---------- ECHO Community Intelligence Agent Routes ----------

  app.get('/api/agent/context', async (req, res) => {
    try {
      const caller = await resolveAgentCaller(req.headers.authorization);
      res.json({
        accessLevel: caller.accessLevel,
        role: caller.role,
        scopeLabel: caller.scopeLabel,
        displayName: caller.displayName,
        suspended: caller.suspended,
        suggestedQuestions: getSuggestedQuestionsForCaller(caller),
      });
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      res.status(500).json({error: sanitizeInternalErrorMessage(err, 'auth')});
    }
  });

  app.post('/api/agent/chat', async (req, res) => {
    let caller;
    try {
      caller = await resolveAgentCaller(req.headers.authorization);
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      res.status(401).json({error: 'Your sign-in session could not be verified. Please sign in again.'});
      return;
    }

    if (caller.suspended && caller.role !== 'global_admin') {
      res.status(403).json({
        error: 'Your account is currently suspended and cannot use ECHO AI.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = caller.uid ? `uid:${caller.uid}` : `ip:${clientIp}`;
    if (isAgentRateLimited(rateKey)) {
      res.status(429).json({
        error: 'The AI service is receiving too many requests right now. Please wait a minute and try again.',
      });
      return;
    }

    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
    };

    if (typeof body.message !== 'string' || !body.message.trim() || body.message.trim().length > 2500) {
      res.status(400).json({error: 'Please enter a message between 1 and 2,500 characters.'});
      return;
    }

    const sanitizedHistory: AgentChatMessageInput[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (item): item is {role: 'user' | 'assistant'; text: string} =>
              typeof item === 'object' &&
              item !== null &&
              ((item as {role?: unknown}).role === 'user' || (item as {role?: unknown}).role === 'assistant') &&
              typeof (item as {text?: unknown}).text === 'string' &&
              (item as {text: string}).text.trim().length > 0,
          )
          .slice(-8)
          .map((item) => ({
            role: item.role,
            text: item.text.trim().slice(0, 2000),
          }))
      : [];

    try {
      const {accessDeniedAttempt, ...publicPayload} = await runEchoAgentChat({
        caller,
        message: body.message.trim(),
        history: sanitizedHistory,
      });

      void recordAgentAuditLog({
        caller,
        action: 'agent_chat',
        toolNames: publicPayload.toolsUsed,
        status: accessDeniedAttempt ? 'denied' : 'allowed',
      });

      res.json(publicPayload);
    } catch (err) {
      void recordAgentAuditLog({
        caller,
        action: 'agent_chat',
        toolNames: [],
        status: 'error',
      });

      if (err instanceof AgentServiceError) {
        res.status(err.status).json({error: sanitizeInternalErrorMessage(err.code, 'chat')});
        return;
      }
      console.error('ECHO AI chat error:', err);
      res.status(500).json({error: sanitizeInternalErrorMessage(err, 'chat')});
    }
  });

  app.post('/api/agent/analyze-report', async (req, res) => {
    let caller;
    try {
      caller = await resolveAgentCaller(req.headers.authorization);
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      res.status(401).json({error: 'Your sign-in session could not be verified. Please sign in again.'});
      return;
    }

    if (caller.suspended && caller.role !== 'global_admin') {
      res.status(403).json({
        error: 'Your account is currently suspended and cannot analyze reports with ECHO AI.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = caller.uid ? `uid:${caller.uid}` : `ip:${clientIp}`;
    if (isAgentRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Too many draft analysis requests in a short time. Please wait a minute and try again.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';

    if (title.length < 3 || title.length > 160) {
      res.status(400).json({error: 'Please enter a draft title (3–160 characters) before analyzing.'});
      return;
    }
    if (description.length < 5 || description.length > 2500) {
      res.status(400).json({error: 'Please enter a draft description (5–2,500 characters) before analyzing.'});
      return;
    }

    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined;
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : undefined;

    try {
      const analysis = await runAnalyzeDraftEndpoint({
        title,
        description,
        category: typeof body.category === 'string' ? body.category.slice(0, 80) : undefined,
        community: typeof body.community === 'string' ? body.community.slice(0, 120) : undefined,
        district: typeof body.district === 'string' ? body.district.slice(0, 120) : undefined,
        region: typeof body.region === 'string' ? body.region.slice(0, 100) : undefined,
        country: typeof body.country === 'string' ? body.country.slice(0, 80) : undefined,
        lat,
        lng,
        hasPhotos: body.hasPhotos === true,
        hasAddressNote: body.hasAddressNote === true,
      });

      void recordAgentAuditLog({
        caller,
        action: 'analyze_report_draft',
        toolNames: ['analyzeDraftReport'],
        status: 'allowed',
      });

      res.json(analysis);
    } catch (err) {
      if (err instanceof AgentServiceError) {
        res.status(err.status).json({error: sanitizeInternalErrorMessage(err.code, 'draft')});
        return;
      }
      console.error('ECHO AI draft analyzer error:', err);
      res.status(500).json({error: sanitizeInternalErrorMessage(err, 'draft')});
    }
  });

  app.get('/api/agent/audit', async (req, res) => {
    let caller;
    try {
      caller = await resolveAgentCaller(req.headers.authorization);
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      res.status(401).json({error: 'Your sign-in session could not be verified. Please sign in again.'});
      return;
    }

    if (!caller.uid) {
      res.status(401).json({error: 'Please sign in to view AI activity logs.'});
      return;
    }

    if (caller.role !== 'country_admin' && caller.role !== 'global_admin') {
      res.status(403).json({
        error: 'AI activity logs are only available to Country and Global Administrators.',
      });
      return;
    }

    try {
      const logs = await getRecentAgentAuditLogs(caller);
      res.json({
        scopeLabel: caller.scopeLabel,
        logs,
      });
    } catch (err) {
      console.error('ECHO AI audit log error:', err);
      res.status(500).json({error: sanitizeInternalErrorMessage(err, 'audit')});
    }
  });

  // ---------- Web Push Notification Endpoints ----------

  const PUSH_WINDOW_MS = 60 * 1000;
  const PUSH_MAX_PER_WINDOW = 30;
  const pushRateMap = new Map<string, number[]>();

  function isPushRateLimited(key: string): boolean {
    const now = Date.now();
    const recent = (pushRateMap.get(key) || []).filter((ts) => now - ts < PUSH_WINDOW_MS);
    if (recent.length >= PUSH_MAX_PER_WINDOW) {
      pushRateMap.set(key, recent);
      return true;
    }
    recent.push(now);
    pushRateMap.set(key, recent);
    if (pushRateMap.size > 1500) {
      const oldest = pushRateMap.keys().next().value;
      if (oldest) pushRateMap.delete(oldest);
    }
    return false;
  }

  app.get('/api/push/vapid-public-key', (_req, res) => {
    const publicKey = getVapidPublicKey();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: Boolean(publicKey),
      publicKey,
    });
  });

  app.get('/api/push/status', async (req, res) => {
    try {
      const caller = await resolveAgentCaller(req.headers.authorization);
      if (!caller.uid) {
        res.status(401).json({error: 'Please sign in to view notification device status.'});
        return;
      }
      const status = await listUserPushDevices(caller);
      res.json(status);
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      res.status(500).json({error: 'Failed to load push notification status.'});
    }
  });

  app.post('/api/push/subscribe', async (req, res) => {
    try {
      const caller = await resolveAgentCaller(req.headers.authorization);
      if (!caller.uid) {
        res.status(401).json({error: 'Please sign in before enabling push notifications.'});
        return;
      }
      if (isPushRateLimited(`sub:${caller.uid}`)) {
        res.status(429).json({error: 'Too many subscription requests. Please wait a minute.'});
        return;
      }
      const body = (req.body || {}) as {subscription?: unknown; deviceLabel?: unknown};
      const device = await registerUserPushSubscription({
        caller,
        subscription: body.subscription,
        deviceLabel: body.deviceLabel,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
      });
      res.status(201).json({ok: true, device});
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      console.error('Push subscribe error:', err);
      res.status(500).json({error: 'Could not enable push notifications right now.'});
    }
  });

  app.post('/api/push/unsubscribe', async (req, res) => {
    try {
      const caller = await resolveAgentCaller(req.headers.authorization);
      if (!caller.uid) {
        res.status(401).json({error: 'Please sign in to disable push notifications.'});
        return;
      }
      const body = (req.body || {}) as {endpoint?: unknown; subId?: unknown; removeAll?: unknown};
      const result = await unregisterUserPushSubscription({
        caller,
        endpoint: body.endpoint,
        subId: body.subId,
        removeAll: body.removeAll === true,
      });
      res.json({ok: true, removedCount: result.removedCount});
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      console.error('Push unsubscribe error:', err);
      res.status(500).json({error: 'Could not disable push notifications right now.'});
    }
  });

  app.post('/api/push/test', async (req, res) => {
    try {
      const caller = await resolveAgentCaller(req.headers.authorization);
      if (!caller.uid) {
        res.status(401).json({error: 'Please sign in to send a test notification.'});
        return;
      }
      if (isPushRateLimited(`test:${caller.uid}`)) {
        res.status(429).json({error: 'Too many test notifications in a short time. Please wait a minute.'});
        return;
      }
      const result = await sendTestPushToCaller(caller);
      res.json({ok: true, ...result});
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      console.error('Push test error:', err);
      res.status(500).json({error: 'Could not deliver the test push notification.'});
    }
  });

  const ALLOWED_PUSH_EVENTS = new Set<PushDispatchEventInput['event']>([
    'issue_confirmed',
    'comment_created',
    'issue_resolved',
    'issue_escalated',
    'issue_local',
    'weekly_check',
    'weekly_response',
    'leader_verification',
    'moderation_action',
    'phone_flagged',
  ]);

  app.post('/api/push/dispatch', async (req, res) => {
    try {
      if (!isWebPushConfigured()) {
        res.json({ok: true});
        return;
      }
      const caller = await resolveAgentCaller(req.headers.authorization);
      if (!caller.uid) {
        res.status(401).json({error: 'Authentication required.'});
        return;
      }
      if (isPushRateLimited(`dispatch:${caller.uid}`)) {
        res.status(429).json({error: 'Too many notification dispatch requests.'});
        return;
      }

      const raw = (req.body || {}) as Record<string, unknown>;
      const event = typeof raw.event === 'string' ? raw.event : '';
      if (!ALLOWED_PUSH_EVENTS.has(event as PushDispatchEventInput['event'])) {
        res.status(400).json({error: 'Unsupported notification event.'});
        return;
      }

      await dispatchVerifiedPushEvent({
        caller,
        input: {
          event: event as PushDispatchEventInput['event'],
          issueId: typeof raw.issueId === 'string' ? raw.issueId : undefined,
          commentId: typeof raw.commentId === 'string' ? raw.commentId : undefined,
          applicationId: typeof raw.applicationId === 'string' ? raw.applicationId : undefined,
          moderationAction:
            raw.moderationAction === 'hide' ||
            raw.moderationAction === 'restore' ||
            raw.moderationAction === 'remove_comment'
              ? raw.moderationAction
              : undefined,
        },
      });

      // Return opaque acknowledgement so callers never learn recipient device details
      res.json({ok: true});
    } catch (err) {
      if (err instanceof AgentAuthError) {
        res.status(err.status).json({error: err.message});
        return;
      }
      console.error('Push dispatch error:', err);
      res.status(200).json({ok: true});
    }
  });

  return app;
}
