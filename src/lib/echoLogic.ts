import {auth} from './firebase';
import {
  type CommunityIssue,
  type EscalationTier,
  ESCALATION_TIERS,
  type IssueCategory,
  LIMITS,
  type VerifiedLeaderDirectory,
} from './echoTypes';

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

function tokenize(text: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'this', 'that', 'near', 'from', 'have', 'been',
    'there', 'here', 'road', 'issue', 'problem', 'public', 'area', 'community',
  ]);
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return new Set(words);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  a.forEach((word) => {
    if (b.has(word)) intersection += 1;
  });
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateMatch {
  issue: CommunityIssue;
  distanceMeters: number;
  similarityScore: number;
  reasons: string[];
}

export function findPotentialDuplicates(
  draft: {
    title: string;
    description: string;
    category: IssueCategory;
    lat: number;
    lng: number;
  },
  existingIssues: CommunityIssue[],
): DuplicateMatch[] {
  const draftTokens = tokenize(`${draft.title} ${draft.description}`);
  const matches: DuplicateMatch[] = [];

  for (const issue of existingIssues) {
    if (issue.status !== 'unresolved' || issue.hiddenByModeration) continue;

    const distKm = haversineDistanceKm(draft.lat, draft.lng, issue.lat, issue.lng);
    if (distKm > 2.5) continue;

    const issueTokens = tokenize(`${issue.title} ${issue.description}`);
    const textSim = jaccardSimilarity(draftTokens, issueTokens);
    const sameCategory = issue.category === draft.category;

    const reasons: string[] = [];
    const distanceMeters = Math.round(distKm * 1000);
    reasons.push(distanceMeters < 1000 ? `${distanceMeters}m away` : `${distKm.toFixed(1)}km away`);
    if (sameCategory) reasons.push('Same category');
    if (textSim >= 0.16) reasons.push('Similar description');

    const score = (sameCategory ? 0.4 : 0) + (distKm <= 0.5 ? 0.35 : 0.15) + textSim * 0.5;

    if ((sameCategory && distKm <= 1.2) || textSim >= 0.2 || distKm <= 0.25) {
      matches.push({
        issue,
        distanceMeters,
        similarityScore: score,
        reasons,
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 4);
}

export function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as {toMillis: unknown}).toMillis === 'function') {
    return (ts as {toMillis: () => number}).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as {seconds: unknown}).seconds === 'number') {
    return (ts as {seconds: number}).seconds * 1000;
  }
  return 0;
}

export function formatShortDate(ts: unknown): string {
  const ms = timestampToMs(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function isResolvedRecentlyForMap(issue: CommunityIssue, nowMs = Date.now()): boolean {
  if (issue.status !== 'resolved') return false;
  const resolvedMs = timestampToMs(issue.resolvedAt || issue.updatedAt);
  if (!resolvedMs) return true;
  const threeDaysMs = LIMITS.RESOLVED_MAP_DAYS * 24 * 60 * 60 * 1000;
  return nowMs - resolvedMs <= threeDaysMs;
}

export function isIssueVisibleOnActiveMap(issue: CommunityIssue, nowMs = Date.now()): boolean {
  if (issue.hiddenByModeration) return false;
  if (issue.status === 'unresolved') return true;
  return isResolvedRecentlyForMap(issue, nowMs);
}

export function getNextEscalationTier(current: EscalationTier): EscalationTier | null {
  const idx = ESCALATION_TIERS.indexOf(current);
  if (idx === -1 || idx >= ESCALATION_TIERS.length - 1) return null;
  return ESCALATION_TIERS[idx + 1];
}

export function canCommunityEscalate(issue: CommunityIssue, nowMs = Date.now()): {
  eligible: boolean;
  daysElapsed: number;
  nextTier: EscalationTier | null;
} {
  const nextTier = getNextEscalationTier(issue.escalationTier);
  const createdMs = timestampToMs(issue.createdAt);
  const daysElapsed = createdMs ? Math.floor((nowMs - createdMs) / (24 * 60 * 60 * 1000)) : 0;
  const eligible =
    issue.status === 'unresolved' &&
    nextTier !== null &&
    issue.confirmationCount >= LIMITS.ESCALATION_MIN_CONFIRMATIONS &&
    daysElapsed >= LIMITS.ESCALATION_WAIT_DAYS;
  return {eligible, daysElapsed, nextTier};
}

export function normalizePlaceText(value?: string | null): string {
  return (value || '').trim().replace(/\s+/g, ' ');
}

export function normalizePlaceKey(value?: string | null): string {
  return normalizePlaceText(value).toLowerCase();
}

export function doesLeaderCoverIssue(
  leader: Pick<VerifiedLeaderDirectory, 'active' | 'country' | 'tier' | 'areaOfResponsibility'> | null | undefined,
  issue: Pick<CommunityIssue, 'country' | 'region' | 'district' | 'community'>,
): boolean {
  if (!leader || !leader.active) return false;
  if (normalizePlaceKey(leader.country) !== normalizePlaceKey(issue.country)) return false;
  const area = normalizePlaceKey(leader.areaOfResponsibility);
  if (!area) return false;
  if (leader.tier === 'national') return true;
  if (leader.tier === 'regional') return area === normalizePlaceKey(issue.region);
  if (leader.tier === 'district') return area === normalizePlaceKey(issue.district);
  if (leader.tier === 'community') return area === normalizePlaceKey(issue.community);
  return false;
}

export interface RegionalRecipientCandidate {
  uid: string;
  countryKey: string;
  regionKey: string;
  emailVerified: boolean;
  active: boolean;
}

/**
 * Selects unique eligible recipient UIDs for `issue_local` notifications:
 * - Includes ordinary active email-verified users registered in the exact normalized country + region
 * - Includes active non-national verified leaders covering the issue (unless flagged inactive/unverified)
 * - Strictly excludes the reporter, suspended/inactive accounts, unverified accounts, and other regions
 */
export function selectEligibleLocalIssueRecipients(params: {
  reporterUid: string;
  issue: Pick<CommunityIssue, 'country' | 'region' | 'district' | 'community'>;
  regionalCandidates: ReadonlyArray<RegionalRecipientCandidate>;
  leaderCandidates: ReadonlyArray<
    Pick<VerifiedLeaderDirectory, 'uid' | 'active' | 'country' | 'tier' | 'areaOfResponsibility'>
  >;
  ineligibleUids?: ReadonlySet<string>;
}): string[] {
  const issueCountryKey = normalizePlaceKey(params.issue.country);
  const issueRegionKey = normalizePlaceKey(params.issue.region);
  if (!issueCountryKey || !issueRegionKey) return [];

  const recipientSet = new Set<string>();
  const blocked = params.ineligibleUids;

  for (const candidate of params.regionalCandidates) {
    if (!candidate.uid || candidate.uid === params.reporterUid) continue;
    if (candidate.active !== true || candidate.emailVerified !== true) continue;
    if (blocked?.has(candidate.uid)) continue;
    if (
      normalizePlaceKey(candidate.countryKey) === issueCountryKey &&
      normalizePlaceKey(candidate.regionKey) === issueRegionKey
    ) {
      recipientSet.add(candidate.uid);
    }
  }

  for (const leader of params.leaderCandidates) {
    if (!leader.uid || leader.uid === params.reporterUid) continue;
    if (leader.tier === 'national') continue;
    if (blocked?.has(leader.uid)) continue;
    if (doesLeaderCoverIssue(leader, params.issue)) {
      recipientSet.add(leader.uid);
    }
  }

  return Array.from(recipientSet);
}


export function validateTelephone(raw: string): {valid: boolean; message?: string; cleaned: string} {
  const cleaned = raw.trim();
  if (cleaned.length < LIMITS.MIN_PHONE_LEN || cleaned.length > LIMITS.MAX_PHONE_LEN) {
    return {valid: false, message: 'Telephone number must be 6 to 24 characters.', cleaned};
  }
  if (!/^\+?[0-9\-\s()]{6,24}$/.test(cleaned)) {
    return {valid: false, message: 'Use digits, spaces, parentheses, dashes, or a leading +.', cleaned};
  }
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 7 || /^(\d)\1{6,}$/.test(digitsOnly)) {
    return {valid: false, message: 'Please enter a valid reachable telephone number.', cleaned};
  }
  return {valid: true, cleaned};
}

export async function compressImageToBase64(file: File): Promise<{mimeType: string; dataBase64: string}> {
  if (file.type === 'application/pdf') {
    if (file.size > 680 * 1024) {
      throw new Error('PDF evidence file must be 680 KB or smaller.');
    }
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return {mimeType: 'application/pdf', dataBase64: btoa(binary)};
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const attempts: Array<{maxDim: number; quality: number}> = [
          {maxDim: 1280, quality: 0.8},
          {maxDim: 1080, quality: 0.72},
          {maxDim: 900, quality: 0.62},
          {maxDim: 720, quality: 0.55},
          {maxDim: 540, quality: 0.48},
        ];

        for (let i = 0; i < attempts.length; i += 1) {
          const {maxDim, quality} = attempts[i];
          let {width, height} = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas compression failed.'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= 880_000) {
            resolve({mimeType: 'image/jpeg', dataBase64: dataUrl});
            return;
          }
          if (i === attempts.length - 1) {
            if (dataUrl.length <= 920_000) {
              resolve({mimeType: 'image/jpeg', dataBase64: dataUrl});
            } else {
              reject(new Error('Image could not be compressed under 680 KB. Please choose a smaller image.'));
            }
            return;
          }
        }
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

async function getUploadAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {'Content-Type': 'application/json'};
  const user = auth.currentUser;
  if (user) {
    try {
      const idToken = await user.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Let server return clean 401 if token unavailable
    }
  }
  return headers;
}

export async function uploadFileToServer(file: File): Promise<string> {
  const payload = await compressImageToBase64(file);
  const headers = await getUploadAuthHeaders();
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(err.error || 'Failed to upload file.');
  }
  const data = (await res.json()) as {url: string};
  return data.url;
}

export async function uploadAvatarToServer(file: File): Promise<string> {
  const allowed = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
  if (!allowed.has(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }

  const payload = await new Promise<{mimeType: string; dataBase64: string}>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 400;
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - side) / 2));
        const sy = Math.max(0, Math.floor((img.height - side) / 2));
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas processing failed.'));
          return;
        }
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve({
          mimeType: 'image/jpeg',
          dataBase64: canvas.toDataURL('image/jpeg', 0.85),
        });
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });

  const headers = await getUploadAuthHeaders();
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(err.error || 'Failed to upload profile picture.');
  }
  const data = (await res.json()) as {url: string};
  return data.url;
}

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lng: number;
  country: string;
  region: string;
  district: string;
  community: string;
}

export async function searchInternationalPlaces(query: string): Promise<GeocodeResult[]> {
  if (query.trim().length < 2) return [];
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const data = (await res.json()) as {results?: GeocodeResult[]};
  return data.results || [];
}

export async function reverseGeocodePoint(lat: number, lng: number): Promise<{
  found: boolean;
  displayName?: string;
  country?: string;
  region?: string;
  district?: string;
  community?: string;
  road?: string;
}> {
  const res = await fetch(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
  if (!res.ok) return {found: false};
  return (await res.json()) as {
    found: boolean;
    displayName?: string;
    country?: string;
    region?: string;
    district?: string;
    community?: string;
    road?: string;
  };
}
