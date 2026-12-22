import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
  setDoc,
  updateDoc,
  deleteDoc,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from './firebase';
import {
  type AdminInvite,
  type AdminRecord,
  type AppNotification,
  type CommentFlagReason,
  type CommunityIssue,
  type ContactAccessLog,
  type EscalationTier,
  type FlagReason,
  GLOBAL_ADMIN_EMAIL,
  type IssueCategory,
  type IssueComment,
  type IssueConfirmation,
  type IssueLike,
  type IssuePrivateContact,
  type LeaderApplication,
  LIMITS,
  type ModerationReport,
  type RegionalRecipientDirectory,
  type UserPrivateContact,
  type UserProfile,
  type VerifiedLeaderDirectory,
} from './echoTypes';
import {
  doesLeaderCoverIssue,
  getNextEscalationTier,
  normalizePlaceKey,
  normalizePlaceText,
  selectEligibleLocalIssueRecipients,
  timestampToMs,
} from './echoLogic';
import {dispatchPushEvent} from './pushClient';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

// ---------- User Profile & Private Contact ----------

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchUserPrivateContact(uid: string): Promise<UserPrivateContact | null> {
  const path = `users/${uid}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
    return snap.exists() ? (snap.data() as UserPrivateContact) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncRegionalRecipientIndex(
  profile: UserProfile,
  emailVerified: boolean,
): Promise<void> {
  if (!emailVerified || !profile.uid) return;
  const cleanCountry = clampStr(normalizePlaceText(profile.country), LIMITS.MAX_COUNTRY_LEN);
  const cleanRegion = clampStr(normalizePlaceText(profile.region), LIMITS.MAX_REGION_LEN);
  const countryKey = normalizePlaceKey(cleanCountry);
  const regionKey = normalizePlaceKey(cleanRegion);
  if (!countryKey || !regionKey) return;

  const expectedActive = profile.suspended !== true;

  try {
    const indexRef = doc(db, 'regionalRecipients', profile.uid);
    const existingSnap = await getDoc(indexRef).catch(() => null);
    if (existingSnap?.exists()) {
      const existing = existingSnap.data() as RegionalRecipientDirectory;
      if (
        existing.countryKey === countryKey &&
        existing.regionKey === regionKey &&
        existing.emailVerified === true &&
        existing.active === expectedActive
      ) {
        return;
      }
    }

    const needsProfileWhitespaceFix =
      profile.country !== cleanCountry || profile.region !== cleanRegion;

    if (needsProfileWhitespaceFix) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', profile.uid), {
        country: cleanCountry,
        region: cleanRegion,
        updatedAt: serverTimestamp(),
      });
      batch.set(indexRef, {
        uid: profile.uid,
        countryKey,
        regionKey,
        emailVerified: true,
        active: expectedActive,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(indexRef, {
        uid: profile.uid,
        countryKey,
        regionKey,
        emailVerified: true,
        active: expectedActive,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('[notifications] failed to sync regional recipient index', {
      code:
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as {code?: unknown}).code)
          : 'unknown',
    });
  }
}

export async function saveNewUserOnboarding(params: {
  uid: string;
  fullName: string;
  country: string;
  region: string;
  district: string;
  preferredCommunity: string;
  preferredLat: number;
  preferredLng: number;
  telephone: string;
  avatarUrl?: string | null;
  emailVerified?: boolean;
}): Promise<void> {
  const batch = writeBatch(db);
  const profileRef = doc(db, 'users', params.uid);
  const contactRef = doc(db, 'users', params.uid, 'private', 'contact');
  const cleanCountry = clampStr(normalizePlaceText(params.country), LIMITS.MAX_COUNTRY_LEN);
  const cleanRegion = clampStr(normalizePlaceText(params.region), LIMITS.MAX_REGION_LEN);

  const profilePayload: Record<string, unknown> = {
    uid: params.uid,
    fullName: clampStr(params.fullName, LIMITS.MAX_NAME_LEN),
    country: cleanCountry,
    region: cleanRegion,
    district: clampStr(params.district, LIMITS.MAX_AREA_LEN),
    preferredCommunity: clampStr(params.preferredCommunity, LIMITS.MAX_AREA_LEN),
    preferredLat: params.preferredLat,
    preferredLng: params.preferredLng,
    leaderStatus: 'none',
    leaderTier: 'none',
    phoneStatus: 'unverified',
    suspended: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.avatarUrl) {
    profilePayload.avatarUrl = clampStr(params.avatarUrl, 500);
  }

  batch.set(profileRef, profilePayload);

  batch.set(contactRef, {
    uid: params.uid,
    telephone: clampStr(params.telephone, LIMITS.MAX_PHONE_LEN),
    country: cleanCountry,
    phoneStatus: 'unverified',
    updatedAt: serverTimestamp(),
  });

  if (params.emailVerified === true) {
    const countryKey = normalizePlaceKey(cleanCountry);
    const regionKey = normalizePlaceKey(cleanRegion);
    if (countryKey && regionKey) {
      batch.set(doc(db, 'regionalRecipients', params.uid), {
        uid: params.uid,
        countryKey,
        regionKey,
        emailVerified: true,
        active: true,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserAccountSettings(params: {
  uid: string;
  fullName: string;
  country: string;
  region: string;
  district: string;
  preferredCommunity: string;
  preferredLat: number;
  preferredLng: number;
  telephone: string;
  avatarUrl?: string | null;
  suspended?: boolean;
}): Promise<void> {
  const batch = writeBatch(db);
  const cleanCountry = clampStr(normalizePlaceText(params.country), LIMITS.MAX_COUNTRY_LEN);
  const cleanRegion = clampStr(normalizePlaceText(params.region), LIMITS.MAX_REGION_LEN);
  const userUpdate: Record<string, unknown> = {
    fullName: clampStr(params.fullName, LIMITS.MAX_NAME_LEN),
    country: cleanCountry,
    region: cleanRegion,
    district: clampStr(params.district, LIMITS.MAX_AREA_LEN),
    preferredCommunity: clampStr(params.preferredCommunity, LIMITS.MAX_AREA_LEN),
    preferredLat: params.preferredLat,
    preferredLng: params.preferredLng,
    updatedAt: serverTimestamp(),
  };

  if (params.avatarUrl !== undefined) {
    userUpdate.avatarUrl = params.avatarUrl ? clampStr(params.avatarUrl, 500) : null;
  }

  batch.update(doc(db, 'users', params.uid), userUpdate);

  batch.update(doc(db, 'users', params.uid, 'private', 'contact'), {
    telephone: clampStr(params.telephone, LIMITS.MAX_PHONE_LEN),
    country: cleanCountry,
    phoneStatus: 'unverified',
    updatedAt: serverTimestamp(),
  });

  const countryKey = normalizePlaceKey(cleanCountry);
  const regionKey = normalizePlaceKey(cleanRegion);
  if (countryKey && regionKey) {
    batch.set(doc(db, 'regionalRecipients', params.uid), {
      uid: params.uid,
      countryKey,
      regionKey,
      emailVerified: true,
      active: params.suspended !== true,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function updateUserAvatar(
  uid: string,
  avatarUrl: string | null,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      avatarUrl: avatarUrl ? clampStr(avatarUrl, 500) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---------- Community Issues ----------

export async function createCommunityIssue(params: {
  reporter: UserProfile;
  telephone: string;
  title: string;
  description: string;
  category: IssueCategory;
  country: string;
  region: string;
  district: string;
  community: string;
  addressNote?: string;
  digitalAddress?: string;
  lat: number;
  lng: number;
  photoUrls: string[];
}): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const currentCount = params.reporter.dailyReportDate === today ? params.reporter.dailyReportCount || 0 : 0;
  if (currentCount >= LIMITS.MAX_DAILY_REPORTS) {
    throw new Error(`Daily reporting limit reached (${LIMITS.MAX_DAILY_REPORTS} issues per day).`);
  }

  const issueId = makeId('issue');
  const batch = writeBatch(db);

  const cleanCountry = clampStr(normalizePlaceText(params.country), LIMITS.MAX_COUNTRY_LEN);
  const cleanRegion = clampStr(normalizePlaceText(params.region), LIMITS.MAX_REGION_LEN);
  const cleanDistrict = clampStr(normalizePlaceText(params.district), LIMITS.MAX_AREA_LEN);
  const cleanCommunity = clampStr(normalizePlaceText(params.community), LIMITS.MAX_AREA_LEN);

  const issuePayload: Record<string, unknown> = {
    id: issueId,
    reporterUid: params.reporter.uid,
    reporterName: clampStr(params.reporter.fullName, LIMITS.MAX_NAME_LEN),
    title: clampStr(params.title, LIMITS.MAX_TITLE_LEN),
    description: clampStr(params.description, LIMITS.MAX_DESC_LEN),
    category: params.category,
    country: cleanCountry,
    region: cleanRegion,
    district: cleanDistrict,
    community: cleanCommunity,
    lat: params.lat,
    lng: params.lng,
    photoUrls: params.photoUrls.slice(0, LIMITS.MAX_PHOTOS),
    status: 'unresolved',
    escalationTier: 'community',
    confirmationCount: 0,
    flagCount: 0,
    hiddenByModeration: false,
    weeklyUnansweredCount: 0,
    likeCount: 0,
    commentCount: 0,
    moderationStatus: 'none',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.addressNote?.trim()) {
    issuePayload.addressNote = clampStr(params.addressNote, 200);
  }
  if (params.digitalAddress?.trim()) {
    issuePayload.digitalAddress = clampStr(params.digitalAddress, 40);
  }

  batch.set(doc(db, 'issues', issueId), issuePayload);
  batch.set(doc(db, 'issues', issueId, 'privateContact', 'reporter'), {
    issueId,
    reporterUid: params.reporter.uid,
    telephone: clampStr(params.telephone, LIMITS.MAX_PHONE_LEN),
    country: cleanCountry,
    region: cleanRegion,
    district: cleanDistrict,
    community: cleanCommunity,
    phoneStatus: params.reporter.phoneStatus || 'unverified',
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', params.reporter.uid), {
    dailyReportDate: today,
    dailyReportCount: currentCount + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `issues/${issueId}`);
  }

  // Notify all eligible verified users registered in the affected region (plus covering non-national verified leaders)
  const REGIONAL_PAGE_SIZE = 200;
  const REGIONAL_MAX_RECIPIENTS = 1000;
  const LEADER_PAGE_SIZE = 100;
  const LEADER_MAX_SCANNED = 500;
  const NOTIF_WRITE_CONCURRENCY = 10;

  try {
    const countryKey = normalizePlaceKey(cleanCountry);
    const regionKey = normalizePlaceKey(cleanRegion);

    const regionalCandidates: RegionalRecipientDirectory[] = [];
    if (countryKey && regionKey) {
      let lastRegionalDoc: QueryDocumentSnapshot<DocumentData> | null = null;
      while (regionalCandidates.length < REGIONAL_MAX_RECIPIENTS) {
        const remaining = REGIONAL_MAX_RECIPIENTS - regionalCandidates.length;
        const pageLimit = Math.min(REGIONAL_PAGE_SIZE, remaining);
        const regionalQ: Query<DocumentData> = lastRegionalDoc
          ? query(
              collection(db, 'regionalRecipients'),
              where('countryKey', '==', countryKey),
              where('regionKey', '==', regionKey),
              where('active', '==', true),
              where('emailVerified', '==', true),
              orderBy(documentId()),
              startAfter(lastRegionalDoc),
              limit(pageLimit),
            )
          : query(
              collection(db, 'regionalRecipients'),
              where('countryKey', '==', countryKey),
              where('regionKey', '==', regionKey),
              where('active', '==', true),
              where('emailVerified', '==', true),
              orderBy(documentId()),
              limit(pageLimit),
            );
        const snap: QuerySnapshot<DocumentData> = await getDocs(regionalQ);
        for (const d of snap.docs) {
          regionalCandidates.push(d.data() as RegionalRecipientDirectory);
        }
        if (snap.docs.length < pageLimit) break;
        lastRegionalDoc = snap.docs[snap.docs.length - 1];
      }
      if (regionalCandidates.length >= REGIONAL_MAX_RECIPIENTS) {
        console.warn('[notifications] regional recipient query reached safety ceiling', {
          issueId,
          ceiling: REGIONAL_MAX_RECIPIENTS,
        });
      }
    }

    const leaderCandidates: VerifiedLeaderDirectory[] = [];
    let lastLeaderDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    while (leaderCandidates.length < LEADER_MAX_SCANNED) {
      const remaining = LEADER_MAX_SCANNED - leaderCandidates.length;
      const pageLimit = Math.min(LEADER_PAGE_SIZE, remaining);
      const leaderQ: Query<DocumentData> = lastLeaderDoc
        ? query(
            collection(db, 'verifiedLeaders'),
            where('active', '==', true),
            orderBy(documentId()),
            startAfter(lastLeaderDoc),
            limit(pageLimit),
          )
        : query(
            collection(db, 'verifiedLeaders'),
            where('active', '==', true),
            orderBy(documentId()),
            limit(pageLimit),
          );
      const snap: QuerySnapshot<DocumentData> | null = await getDocs(leaderQ).catch((err) => {
        console.warn('[notifications] failed to fetch verifiedLeaders page', {
          issueId,
          code:
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as {code?: unknown}).code)
              : 'unknown',
        });
        return null;
      });
      if (!snap) break;
      for (const d of snap.docs) {
        leaderCandidates.push(d.data() as VerifiedLeaderDirectory);
      }
      if (snap.docs.length < pageLimit) break;
      lastLeaderDoc = snap.docs[snap.docs.length - 1];
    }

    const regionalEligibleSet = new Set(regionalCandidates.map((r) => r.uid));
    const issueLoc = {
      country: cleanCountry,
      region: cleanRegion,
      district: cleanDistrict,
      community: cleanCommunity,
    };

    const ineligibleUids = new Set<string>();
    const leadersToCheck = leaderCandidates.filter(
      (leader) =>
        leader.uid !== params.reporter.uid &&
        leader.tier !== 'national' &&
        !regionalEligibleSet.has(leader.uid) &&
        doesLeaderCoverIssue(leader, issueLoc),
    );
    await Promise.all(
      leadersToCheck.map(async (leader) => {
        const idxSnap = await getDoc(doc(db, 'regionalRecipients', leader.uid)).catch(() => null);
        if (idxSnap?.exists()) {
          const idxData = idxSnap.data() as RegionalRecipientDirectory;
          if (idxData.active !== true || idxData.emailVerified !== true) {
            ineligibleUids.add(leader.uid);
          }
        }
      }),
    );

    const recipientUids = selectEligibleLocalIssueRecipients({
      reporterUid: params.reporter.uid,
      issue: issueLoc,
      regionalCandidates,
      leaderCandidates,
      ineligibleUids,
    });

    if (recipientUids.length > 0) {
      const locationLabel = cleanCommunity || cleanRegion;
      const notifTitle = clampStr(`New community issue in ${locationLabel}`, 140);
      const notifBody = clampStr(`${params.category}: ${clampStr(params.title, 90)}`, 600);
      let createdCount = 0;
      let failedCount = 0;

      // Single-doc writes avoid Firestore's 20-call get()/exists() limit across a multi-recipient writeBatch;
      // deterministic notifId ensures retries never create duplicate notifications.
      for (let i = 0; i < recipientUids.length; i += NOTIF_WRITE_CONCURRENCY) {
        const chunk = recipientUids.slice(i, i + NOTIF_WRITE_CONCURRENCY);
        const results = await Promise.allSettled(
          chunk.map(async (recipientUid) => {
            const notifId = `loc_${issueId}_${recipientUid}`.slice(0, 128);
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              recipientUid,
              type: 'issue_local',
              title: notifTitle,
              body: notifBody,
              issueId,
              read: false,
              createdAt: serverTimestamp(),
            });
          }),
        );
        for (let idx = 0; idx < results.length; idx += 1) {
          const res = results[idx];
          if (res.status === 'fulfilled') {
            createdCount += 1;
          } else {
            failedCount += 1;
            const err = res.reason;
            console.warn('[notifications] local notification write failed', {
              issueId,
              code:
                typeof err === 'object' && err !== null && 'code' in err
                  ? String((err as {code?: unknown}).code)
                  : 'unknown',
            });
          }
        }
      }

      if (failedCount > 0) {
        console.warn('[notifications] local notification fanout completed with partial failures', {
          issueId,
          eligibleCount: recipientUids.length,
          createdCount,
          failedCount,
        });
      }

      void dispatchPushEvent({event: 'issue_local', issueId});
    }
  } catch (err) {
    // Notification fanout failure must not block successful issue submission
    console.warn('[notifications] local issue fanout failed', {
      issueId,
      code:
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as {code?: unknown}).code)
          : 'unknown',
    });
  }

  return issueId;
}

export async function fetchIssueById(issueId: string): Promise<CommunityIssue | null> {
  const cleanId = issueId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    return null;
  }
  const path = `issues/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'issues', cleanId));
    return snap.exists() ? (snap.data() as CommunityIssue) : null;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as {code?: unknown}).code)
        : '';
    if (code === 'permission-denied') {
      return null;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchIssueConfirmations(issueId: string): Promise<IssueConfirmation[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'issues', issueId, 'confirmations'),
        where('issueId', '==', issueId),
        limit(50),
      ),
    );
    return snap.docs
      .map((d) => d.data() as IssueConfirmation)
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `issues/${issueId}/confirmations`);
  }
}

export async function confirmCommunityIssue(params: {
  issue: CommunityIssue;
  user: UserProfile;
  note?: string;
}): Promise<void> {
  if (params.user.uid === params.issue.reporterUid) {
    throw new Error('Original reporters cannot confirm their own report.');
  }

  const confRef = doc(db, 'issues', params.issue.id, 'confirmations', params.user.uid);
  const existingSnap = await getDoc(confRef);
  if (existingSnap.exists()) {
    throw new Error('You have already confirmed this issue.');
  }

  const batch = writeBatch(db);
  const confData: Record<string, unknown> = {
    uid: params.user.uid,
    issueId: params.issue.id,
    userName: clampStr(params.user.fullName, LIMITS.MAX_NAME_LEN),
    createdAt: serverTimestamp(),
  };
  if (params.note?.trim()) {
    confData.note = clampStr(params.note, LIMITS.MAX_NOTE_LEN);
  }

  batch.set(confRef, confData);
  batch.update(doc(db, 'issues', params.issue.id), {
    confirmationCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  const notifId = `conf_${params.issue.id}_${params.user.uid}`.slice(0, 128);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: params.issue.reporterUid,
    type: 'issue_confirmed',
    title: 'Community member confirmed your report',
    body: `${clampStr(params.user.fullName, 50)} confirmed "${clampStr(params.issue.title, 80)}".`,
    issueId: params.issue.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void dispatchPushEvent({event: 'issue_confirmed', issueId: params.issue.id});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issues/${params.issue.id}/confirmations`);
  }
}

async function notifyConfirmersIssueResolved(
  issueId: string,
  issueTitle: string,
  community: string,
  resolverUid?: string,
): Promise<void> {
  try {
    const confs = await fetchIssueConfirmations(issueId);
    const recipients = confs.filter((c) => !resolverUid || c.uid !== resolverUid).slice(0, 25);
    if (recipients.length === 0) return;
    const notifBatch = writeBatch(db);
    for (const conf of recipients) {
      const notifId = `res_${issueId}_${conf.uid}`.slice(0, 128);
      notifBatch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: conf.uid,
        type: 'issue_resolved',
        title: 'Community issue marked resolved',
        body: `"${clampStr(issueTitle, 80)}"${community ? ` in ${community}` : ''} was marked resolved.`,
        issueId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await notifBatch.commit();
  } catch {
    // Non-blocking notification fanout
  }
}

export async function resolveCommunityIssue(
  issueOrId: CommunityIssue | string,
  resolverUid?: string,
): Promise<void> {
  const issueId = typeof issueOrId === 'string' ? issueOrId : issueOrId.id;
  try {
    await updateDoc(doc(db, 'issues', issueId), {
      status: 'resolved',
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${issueId}`);
  }

  if (typeof issueOrId !== 'string') {
    await notifyConfirmersIssueResolved(issueOrId.id, issueOrId.title, issueOrId.community, resolverUid);
    void dispatchPushEvent({event: 'issue_resolved', issueId: issueOrId.id});
  } else {
    void dispatchPushEvent({event: 'issue_resolved', issueId});
  }
}

export async function deleteCommunityIssue(issueId: string): Promise<void> {
  const batch = writeBatch(db);
  const privRef = doc(db, 'issues', issueId, 'privateContact', 'reporter');
  try {
    const privSnap = await getDoc(privRef).catch(() => null);
    if (privSnap?.exists()) {
      batch.delete(privRef);
    }
    batch.delete(doc(db, 'issues', issueId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `issues/${issueId}`);
  }
}

export async function attachIssuePhotos(params: {
  issueId: string;
  existingPhotoUrls: string[];
  newPhotoUrls: string[];
}): Promise<string[]> {
  const existingSet = new Set(params.existingPhotoUrls);
  const uniqueNew = params.newPhotoUrls
    .map((url) => url.trim())
    .filter((url) => url.length > 0 && url.length <= 500 && !existingSet.has(url));

  if (uniqueNew.length === 0) {
    throw new Error('Please select at least one new image to attach.');
  }

  const remainingSlots = LIMITS.MAX_PHOTOS - params.existingPhotoUrls.length;
  if (remainingSlots <= 0) {
    throw new Error(`Maximum ${LIMITS.MAX_PHOTOS} photographs allowed per report.`);
  }

  const merged = [...params.existingPhotoUrls, ...uniqueNew.slice(0, remainingSlots)];

  try {
    await updateDoc(doc(db, 'issues', params.issueId), {
      photoUrls: merged,
      updatedAt: serverTimestamp(),
    });
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${params.issueId}`);
  }
}

export async function respondWeeklyCheckIn(params: {
  issueId: string;
  notifId?: string;
  response: 'yes_resolved' | 'still_unresolved' | 'not_sure';
}): Promise<void> {
  const batch = writeBatch(db);
  if (params.response === 'yes_resolved') {
    batch.update(doc(db, 'issues', params.issueId), {
      status: 'resolved',
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'issues', params.issueId), {
      lastWeeklyPromptAt: serverTimestamp(),
      weeklyUnansweredCount: 0,
      updatedAt: serverTimestamp(),
    });
  }

  if (params.notifId) {
    batch.update(doc(db, 'notifications', params.notifId), {
      read: true,
      actionTaken: params.response,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${params.issueId}`);
  }

  if (params.response === 'yes_resolved') {
    try {
      const issueSnap = await getDoc(doc(db, 'issues', params.issueId));
      if (issueSnap.exists()) {
        const issueData = issueSnap.data() as CommunityIssue;
        await notifyConfirmersIssueResolved(issueData.id, issueData.title, issueData.community, issueData.reporterUid);
      }
      void dispatchPushEvent({event: 'issue_resolved', issueId: params.issueId});
    } catch {
      // Non-blocking
    }
  } else {
    void dispatchPushEvent({event: 'weekly_response', issueId: params.issueId});
  }
}

export async function escalateCommunityIssue(params: {
  issue: CommunityIssue;
  reason: string;
}): Promise<EscalationTier> {
  const nextTier = getNextEscalationTier(params.issue.escalationTier);
  if (!nextTier) {
    throw new Error('This issue is already at the National tier.');
  }

  try {
    await updateDoc(doc(db, 'issues', params.issue.id), {
      escalationTier: nextTier,
      escalationReason: clampStr(params.reason, LIMITS.MAX_REASON_LEN),
      escalatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${params.issue.id}`);
  }

  // Notify verified leaders at the escalated tier in that country
  try {
    const leadersSnap = await getDocs(
      query(
        collection(db, 'verifiedLeaders'),
        where('active', '==', true),
        limit(50),
      ),
    );
    const matching = leadersSnap.docs
      .map((d) => d.data() as VerifiedLeaderDirectory)
      .filter((l) => l.tier === nextTier && doesLeaderCoverIssue(l, params.issue));

    if (matching.length > 0) {
      const notifBatch = writeBatch(db);
      for (const leader of matching.slice(0, 8)) {
        const notifId = `esc_${params.issue.id}_${nextTier}_${leader.uid}`.slice(0, 128);
        notifBatch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: leader.uid,
          type: 'issue_escalated',
          title: `Issue escalated to ${nextTier} tier`,
          body: `${params.issue.title} (${params.issue.community})`,
          issueId: params.issue.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await notifBatch.commit();
    }
  } catch {
    // Non-blocking notification fanout
  }

  void dispatchPushEvent({event: 'issue_escalated', issueId: params.issue.id});
  return nextTier;
}

export async function flagCommunityIssue(params: {
  issue: CommunityIssue;
  uid: string;
  reporterName: string;
  reason: FlagReason;
  details?: string;
}): Promise<void> {
  const flagRef = doc(db, 'issues', params.issue.id, 'flags', params.uid);
  const existing = await getDoc(flagRef);
  if (existing.exists()) {
    throw new Error('You have already reported this issue.');
  }

  const batch = writeBatch(db);
  const flagPayload: Record<string, unknown> = {
    uid: params.uid,
    issueId: params.issue.id,
    country: params.issue.country,
    reason: params.reason,
    createdAt: serverTimestamp(),
  };
  if (params.details?.trim()) {
    flagPayload.details = clampStr(params.details, 400);
  }
  batch.set(flagRef, flagPayload);

  const issueUpdates: Record<string, unknown> = {
    flagCount: increment(1),
    updatedAt: serverTimestamp(),
  };
  if (params.issue.moderationStatus !== 'action_taken') {
    issueUpdates.moderationStatus = 'under_review';
  }
  batch.update(doc(db, 'issues', params.issue.id), issueUpdates);

  const reportId = `issue_${params.issue.id}_${params.uid}`.slice(0, 128);
  const reportPayload: Record<string, unknown> = {
    id: reportId,
    targetType: 'issue',
    issueId: params.issue.id,
    issueTitle: clampStr(params.issue.title, LIMITS.MAX_TITLE_LEN),
    targetAuthorUid: params.issue.reporterUid,
    targetAuthorName: clampStr(params.issue.reporterName, LIMITS.MAX_NAME_LEN),
    country: clampStr(params.issue.country, LIMITS.MAX_COUNTRY_LEN),
    reporterUid: params.uid,
    reporterName: clampStr(params.reporterName, LIMITS.MAX_NAME_LEN),
    reason: params.reason,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.details?.trim()) {
    reportPayload.details = clampStr(params.details, 400);
  }
  batch.set(doc(db, 'moderationReports', reportId), reportPayload);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issues/${params.issue.id}/flags`);
  }
}

export async function moderateIssueVisibility(issueId: string, hide: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'issues', issueId), {
      hiddenByModeration: hide,
      moderationStatus: hide ? 'action_taken' : 'dismissed',
      moderatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${issueId}`);
  }
}

// ---------- Issue Likes, Comments, Replies & Moderation ----------

export async function fetchViewerLikedIssue(issueId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'issues', issueId, 'likes', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchIssueLikes(issueId: string): Promise<IssueLike[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'issues', issueId, 'likes'),
        where('issueId', '==', issueId),
        limit(150),
      ),
    );
    return snap.docs.map((d) => d.data() as IssueLike);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `issues/${issueId}/likes`);
  }
}

export async function toggleIssueLike(params: {
  issueId: string;
  uid: string;
  userName: string;
}): Promise<boolean> {
  const likeRef = doc(db, 'issues', params.issueId, 'likes', params.uid);
  const issueRef = doc(db, 'issues', params.issueId);
  try {
    const existing = await getDoc(likeRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(likeRef);
      batch.update(issueRef, {
        likeCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    }
    batch.set(likeRef, {
      uid: params.uid,
      issueId: params.issueId,
      userName: clampStr(params.userName, LIMITS.MAX_NAME_LEN),
      createdAt: serverTimestamp(),
    });
    batch.update(issueRef, {
      likeCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issues/${params.issueId}/likes/${params.uid}`);
  }
}

export async function fetchIssueComments(issueId: string): Promise<IssueComment[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'issues', issueId, 'comments'),
        where('issueId', '==', issueId),
        where('removedByModeration', '==', false),
        limit(120),
      ),
    );
    return snap.docs
      .map((d) => d.data() as IssueComment)
      .sort((a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `issues/${issueId}/comments`);
  }
}

export async function fetchViewerLikedCommentIds(
  issueId: string,
  commentIds: string[],
  viewerUid: string,
): Promise<Set<string>> {
  if (commentIds.length === 0) return new Set();
  try {
    const checks = await Promise.all(
      commentIds.slice(0, 80).map(async (commentId) => {
        const snap = await getDoc(doc(db, 'issues', issueId, 'comments', commentId, 'likes', viewerUid));
        return snap.exists() ? commentId : null;
      }),
    );
    return new Set(checks.filter((id): id is string => Boolean(id)));
  } catch {
    return new Set();
  }
}

const VALID_PHOTO_URL_RE =
  /^(\/api\/uploads\/[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp)|https:\/\/[a-zA-Z0-9.\-]+(:[0-9]{1,5})?\/[a-zA-Z0-9_\-./?=&%+~:@!,*()]+)$/;

export async function createIssueComment(params: {
  issue: CommunityIssue;
  authorUid: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  body: string;
  parentComment?: IssueComment | null;
}): Promise<string> {
  const commentId = makeId('cmt');
  const trimmedBody = clampStr(params.body, LIMITS.MAX_COMMENT_LEN);
  if (!trimmedBody) {
    throw new Error('Please enter a comment before posting.');
  }

  const cleanAvatar = params.authorAvatarUrl?.trim() || '';
  const safeAvatarUrl =
    cleanAvatar && cleanAvatar.length <= 500 && VALID_PHOTO_URL_RE.test(cleanAvatar)
      ? cleanAvatar
      : null;

  const batch = writeBatch(db);
  const commentPayload: Record<string, unknown> = {
    id: commentId,
    issueId: params.issue.id,
    authorUid: params.authorUid,
    authorName: clampStr(params.authorName, LIMITS.MAX_NAME_LEN),
    body: trimmedBody,
    likeCount: 0,
    flagCount: 0,
    removedByModeration: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (safeAvatarUrl) {
    commentPayload.authorAvatarUrl = safeAvatarUrl;
  }

  if (params.parentComment) {
    commentPayload.parentCommentId = params.parentComment.id;
    commentPayload.replyToAuthorName = clampStr(params.parentComment.authorName, LIMITS.MAX_NAME_LEN);
  }

  batch.set(doc(db, 'issues', params.issue.id, 'comments', commentId), commentPayload);
  batch.update(doc(db, 'issues', params.issue.id), {
    commentCount: increment(1),
    lastCommentId: commentId,
    updatedAt: serverTimestamp(),
  });

  if (params.parentComment && params.parentComment.authorUid !== params.authorUid) {
    const replyNotifId = `rep_${commentId}_${params.parentComment.authorUid}`.slice(0, 128);
    batch.set(doc(db, 'notifications', replyNotifId), {
      id: replyNotifId,
      recipientUid: params.parentComment.authorUid,
      type: 'comment_reply',
      title: `${clampStr(params.authorName, 50)} replied to your comment`,
      body: `"${clampStr(trimmedBody, 110)}" — on "${clampStr(params.issue.title, 55)}"`,
      issueId: params.issue.id,
      commentId,
      parentCommentId: params.parentComment.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  const shouldNotifyReporter =
    params.issue.reporterUid !== params.authorUid &&
    (!params.parentComment || params.parentComment.authorUid !== params.issue.reporterUid);

  if (shouldNotifyReporter) {
    const commentNotifId = `cmt_${commentId}_${params.issue.reporterUid}`.slice(0, 128);
    batch.set(doc(db, 'notifications', commentNotifId), {
      id: commentNotifId,
      recipientUid: params.issue.reporterUid,
      type: 'issue_comment',
      title: `${clampStr(params.authorName, 50)} commented on your report`,
      body: `"${clampStr(trimmedBody, 110)}" — on "${clampStr(params.issue.title, 55)}"`,
      issueId: params.issue.id,
      commentId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    void dispatchPushEvent({
      event: 'comment_created',
      issueId: params.issue.id,
      commentId,
    });
    return commentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `issues/${params.issue.id}/comments/${commentId}`);
  }
}

export async function toggleCommentLike(params: {
  issueId: string;
  commentId: string;
  uid: string;
}): Promise<boolean> {
  const likeRef = doc(db, 'issues', params.issueId, 'comments', params.commentId, 'likes', params.uid);
  const commentRef = doc(db, 'issues', params.issueId, 'comments', params.commentId);
  try {
    const existing = await getDoc(likeRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(likeRef);
      batch.update(commentRef, {
        likeCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    }
    batch.set(likeRef, {
      uid: params.uid,
      issueId: params.issueId,
      commentId: params.commentId,
      createdAt: serverTimestamp(),
    });
    batch.update(commentRef, {
      likeCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issues/${params.issueId}/comments/${params.commentId}/likes/${params.uid}`);
  }
}

export async function flagIssueComment(params: {
  issue: CommunityIssue;
  comment: IssueComment;
  uid: string;
  reporterName: string;
  reason: CommentFlagReason;
  details?: string;
}): Promise<void> {
  const flagRef = doc(db, 'issues', params.issue.id, 'comments', params.comment.id, 'flags', params.uid);
  const existing = await getDoc(flagRef);
  if (existing.exists()) {
    throw new Error('You have already reported this comment.');
  }

  const batch = writeBatch(db);
  const flagPayload: Record<string, unknown> = {
    uid: params.uid,
    issueId: params.issue.id,
    commentId: params.comment.id,
    country: clampStr(params.issue.country, LIMITS.MAX_COUNTRY_LEN),
    reason: params.reason,
    createdAt: serverTimestamp(),
  };
  if (params.details?.trim()) {
    flagPayload.details = clampStr(params.details, 400);
  }
  batch.set(flagRef, flagPayload);
  batch.update(doc(db, 'issues', params.issue.id, 'comments', params.comment.id), {
    flagCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  const reportId = `cmt_${params.issue.id}_${params.comment.id}_${params.uid}`.slice(0, 128);
  const reportPayload: Record<string, unknown> = {
    id: reportId,
    targetType: 'comment',
    issueId: params.issue.id,
    issueTitle: clampStr(params.issue.title, LIMITS.MAX_TITLE_LEN),
    commentId: params.comment.id,
    commentExcerpt: clampStr(params.comment.body, 300),
    targetAuthorUid: params.comment.authorUid,
    targetAuthorName: clampStr(params.comment.authorName, LIMITS.MAX_NAME_LEN),
    country: clampStr(params.issue.country, LIMITS.MAX_COUNTRY_LEN),
    reporterUid: params.uid,
    reporterName: clampStr(params.reporterName, LIMITS.MAX_NAME_LEN),
    reason: params.reason,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.details?.trim()) {
    reportPayload.details = clampStr(params.details, 400);
  }
  batch.set(doc(db, 'moderationReports', reportId), reportPayload);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issues/${params.issue.id}/comments/${params.comment.id}/flags`);
  }
}

export async function fetchModerationReports(country?: string): Promise<ModerationReport[]> {
  try {
    const q = country && country !== 'ALL'
      ? query(collection(db, 'moderationReports'), where('country', '==', country), limit(100))
      : query(collection(db, 'moderationReports'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ModerationReport)
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'moderationReports');
  }
}

export async function moderateRemoveComment(params: {
  issueId: string;
  issueTitle: string;
  country?: string;
  commentId: string;
  commentAuthorUid: string;
  moderationReason: string;
  adminUid: string;
  adminName: string;
  reportId?: string;
}): Promise<void> {
  const reason = clampStr(params.moderationReason, LIMITS.MAX_REASON_LEN);
  if (!reason) {
    throw new Error('Please provide a moderation reason before removing a comment.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'issues', params.issueId, 'comments', params.commentId), {
    removedByModeration: true,
    moderationReason: reason,
    moderatedByUid: params.adminUid,
    moderatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const issueSnap = await getDoc(doc(db, 'issues', params.issueId)).catch(() => null);
  const effectiveCountry =
    params.country || (issueSnap?.exists() ? (issueSnap.data() as CommunityIssue).country : undefined);
  if (issueSnap?.exists()) {
    const currentCount = (issueSnap.data() as CommunityIssue).commentCount || 0;
    if (currentCount > 0) {
      batch.update(doc(db, 'issues', params.issueId), {
        commentCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (params.reportId) {
    batch.update(doc(db, 'moderationReports', params.reportId), {
      status: 'removed',
      reviewedByUid: params.adminUid,
      reviewedByName: clampStr(params.adminName, LIMITS.MAX_NAME_LEN),
      moderationNote: reason,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const notifId = `modcmt_${params.commentId}_${params.commentAuthorUid}`.slice(0, 128);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: params.commentAuthorUid,
    type: 'moderation_action',
    title: 'Your comment was removed by moderation',
    body: `Comment on "${clampStr(params.issueTitle, 65)}" was removed. Reason: ${clampStr(reason, 300)}`,
    issueId: params.issueId,
    commentId: params.commentId,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void dispatchPushEvent({
      event: 'moderation_action',
      issueId: params.issueId,
      commentId: params.commentId,
      moderationAction: 'remove_comment',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${params.issueId}/comments/${params.commentId}`);
  }

  // Mark any additional moderation reports on the same comment as resolved
  try {
    const relatedConstraints = [
      where('commentId', '==', params.commentId),
      ...(effectiveCountry ? [where('country', '==', effectiveCountry)] : []),
      limit(25),
    ];
    const relatedSnap = await getDocs(query(collection(db, 'moderationReports'), ...relatedConstraints));
    const extraBatch = writeBatch(db);
    let hasUpdates = false;
    for (const d of relatedSnap.docs) {
      const rep = d.data() as ModerationReport;
      if (d.id !== params.reportId && (rep.status === 'pending' || rep.status === 'under_review')) {
        extraBatch.update(d.ref, {
          status: 'removed',
          reviewedByUid: params.adminUid,
          reviewedByName: clampStr(params.adminName, LIMITS.MAX_NAME_LEN),
          moderationNote: reason,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        hasUpdates = true;
      }
    }
    if (hasUpdates) await extraBatch.commit();
  } catch {
    // Non-blocking sibling report sync
  }
}

export async function moderateIssueReport(params: {
  issue: CommunityIssue;
  action: 'under_review' | 'hide' | 'restore' | 'dismiss';
  moderationNote: string;
  adminUid: string;
  adminName: string;
  reportId?: string;
}): Promise<void> {
  const note = clampStr(params.moderationNote || '', LIMITS.MAX_REASON_LEN);
  if ((params.action === 'hide' || params.action === 'under_review') && !note) {
    throw new Error('Please enter a moderation reason or note.');
  }

  const batch = writeBatch(db);
  const issueUpdates: Record<string, unknown> = {
    moderatedByUid: params.adminUid,
    moderatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (note) issueUpdates.moderationNote = note;

  if (params.action === 'under_review') {
    issueUpdates.moderationStatus = 'under_review';
  } else if (params.action === 'hide') {
    issueUpdates.hiddenByModeration = true;
    issueUpdates.moderationStatus = 'action_taken';
  } else if (params.action === 'restore') {
    issueUpdates.hiddenByModeration = false;
    issueUpdates.moderationStatus = 'dismissed';
  } else {
    issueUpdates.moderationStatus = 'dismissed';
  }

  batch.update(doc(db, 'issues', params.issue.id), issueUpdates);

  const reportStatusMap: Record<typeof params.action, ModerationReport['status']> = {
    under_review: 'under_review',
    hide: 'hidden',
    restore: 'restored',
    dismiss: 'dismissed',
  };

  if (params.reportId) {
    batch.update(doc(db, 'moderationReports', params.reportId), {
      status: reportStatusMap[params.action],
      reviewedByUid: params.adminUid,
      reviewedByName: clampStr(params.adminName, LIMITS.MAX_NAME_LEN),
      moderationNote: note || `Action: ${params.action}`,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (params.action === 'hide' || params.action === 'restore') {
    const notifId = makeId('modiss');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.issue.reporterUid,
      type: 'moderation_action',
      title:
        params.action === 'hide'
          ? 'Your report was hidden by moderation'
          : 'Your report was restored to the public map',
      body:
        params.action === 'hide'
          ? `"${clampStr(params.issue.title, 70)}" was removed from public view. Reason: ${clampStr(note, 280)}`
          : `"${clampStr(params.issue.title, 70)}" was reviewed and restored to the public map.`,
      issueId: params.issue.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    if (params.action === 'hide' || params.action === 'restore') {
      void dispatchPushEvent({
        event: 'moderation_action',
        issueId: params.issue.id,
        moderationAction: params.action,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${params.issue.id}`);
  }

  // Sync remaining pending reports on the same issue
  try {
    const relatedSnap = await getDocs(
      query(
        collection(db, 'moderationReports'),
        where('issueId', '==', params.issue.id),
        where('country', '==', params.issue.country),
        limit(30),
      ),
    );
    const extraBatch = writeBatch(db);
    let hasUpdates = false;
    for (const d of relatedSnap.docs) {
      const rep = d.data() as ModerationReport;
      if (
        rep.targetType === 'issue' &&
        d.id !== params.reportId &&
        (rep.status === 'pending' || rep.status === 'under_review')
      ) {
        extraBatch.update(d.ref, {
          status: reportStatusMap[params.action],
          reviewedByUid: params.adminUid,
          reviewedByName: clampStr(params.adminName, LIMITS.MAX_NAME_LEN),
          moderationNote: note || `Action: ${params.action}`,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        hasUpdates = true;
      }
    }
    if (hasUpdates) await extraBatch.commit();
  } catch {
    // Non-blocking
  }
}

export async function dismissModerationReport(params: {
  reportId: string;
  moderationNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'moderationReports', params.reportId), {
      status: 'dismissed',
      reviewedByUid: params.adminUid,
      reviewedByName: clampStr(params.adminName, LIMITS.MAX_NAME_LEN),
      moderationNote: clampStr(params.moderationNote || 'Reviewed — no policy violation found.', LIMITS.MAX_REASON_LEN),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `moderationReports/${params.reportId}`);
  }
}

// ---------- Private Contact Access (Verified Leaders & Admins Only) ----------

export async function fetchPrivateReporterContact(params: {
  issue: CommunityIssue;
  viewerUid: string;
  viewerName: string;
  isLeader: boolean;
}): Promise<IssuePrivateContact | null> {
  const path = `issues/${params.issue.id}/privateContact/reporter`;
  try {
    const snap = await getDoc(doc(db, 'issues', params.issue.id, 'privateContact', 'reporter'));
    if (!snap.exists()) return null;

    if (params.isLeader) {
      const logId = makeId('log');
      await setDoc(doc(db, 'contactAccessLogs', logId), {
        id: logId,
        issueId: params.issue.id,
        leaderUid: params.viewerUid,
        leaderName: clampStr(params.viewerName, LIMITS.MAX_NAME_LEN),
        country: params.issue.country,
        accessedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    return snap.data() as IssuePrivateContact;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function flagReporterPhoneUnreachable(issue: CommunityIssue): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'issues', issue.id, 'privateContact', 'reporter'), {
    phoneStatus: 'unreachable_flagged',
    updatedAt: serverTimestamp(),
  });

  const notifId = makeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: issue.reporterUid,
    type: 'phone_flagged',
    title: 'Please update your telephone number',
    body: `A verified leader could not reach your phone number for "${clampStr(issue.title, 70)}". Please update your contact in Account Settings.`,
    issueId: issue.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void dispatchPushEvent({event: 'phone_flagged', issueId: issue.id});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issues/${issue.id}/privateContact/reporter`);
  }
}

// ---------- Leader Registration & Human Verification ----------

export async function submitLeaderApplication(params: {
  user: UserProfile;
  leadershipTitle: string;
  tier: EscalationTier;
  country: string;
  areaOfResponsibility: string;
  institution?: string;
  evidenceSummary: string;
  evidenceFileUrls: string[];
  existingApplicationId?: string;
}): Promise<string> {
  const appId = params.existingApplicationId || makeId('lapp');
  const batch = writeBatch(db);

  const updatePayload: Record<string, unknown> = {
    leadershipTitle: clampStr(params.leadershipTitle, 100),
    areaOfResponsibility: clampStr(params.areaOfResponsibility, LIMITS.MAX_AREA_LEN),
    evidenceSummary: clampStr(params.evidenceSummary, 1000),
    evidenceFileUrls: params.evidenceFileUrls.slice(0, LIMITS.MAX_EVIDENCE_FILES),
    status: 'pending',
    updatedAt: serverTimestamp(),
  };
  if (params.institution?.trim()) {
    updatePayload.institution = clampStr(params.institution, 120);
  }

  if (params.existingApplicationId) {
    batch.update(doc(db, 'leaderApplications', appId), updatePayload);
  } else {
    batch.set(doc(db, 'leaderApplications', appId), {
      ...updatePayload,
      id: appId,
      applicantUid: params.user.uid,
      applicantName: clampStr(params.user.fullName, LIMITS.MAX_NAME_LEN),
      tier: params.tier,
      country: clampStr(params.country, LIMITS.MAX_COUNTRY_LEN),
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', params.user.uid), {
    leaderStatus: 'pending',
    leaderTier: params.tier,
    leaderTitle: clampStr(params.leadershipTitle, 100),
    leaderCountry: clampStr(params.country, LIMITS.MAX_COUNTRY_LEN),
    leaderArea: clampStr(params.areaOfResponsibility, LIMITS.MAX_AREA_LEN),
    leaderInstitution: clampStr(params.institution || '', 120),
    updatedAt: serverTimestamp(),
  });

  // If previously verified, deactivate directory entry until human re-verification succeeds
  if (params.user.leaderStatus === 'verified') {
    batch.update(doc(db, 'verifiedLeaders', params.user.uid), {
      active: false,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leaderApplications/${appId}`);
  }

  return appId;
}

export async function claimApplicationForReview(appId: string, adminUid: string, adminName: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'leaderApplications', appId), {
      reviewingAdminUid: adminUid,
      reviewingAdminName: clampStr(adminName, LIMITS.MAX_NAME_LEN),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leaderApplications/${appId}`);
  }
}

export async function reviewLeaderApplication(params: {
  application: LeaderApplication;
  decision: 'verified' | 'more_info' | 'not_verified' | 'revoked';
  reviewNote: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const batch = writeBatch(db);
  const {application, decision, reviewNote, adminUid, adminName} = params;

  batch.update(doc(db, 'leaderApplications', application.id), {
    status: decision,
    reviewingAdminUid: adminUid,
    reviewingAdminName: clampStr(adminName, LIMITS.MAX_NAME_LEN),
    reviewNote: clampStr(reviewNote, 500),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', application.applicantUid), {
    leaderStatus: decision,
    leaderTier: decision === 'verified' ? application.tier : 'none',
    leaderTitle: application.leadershipTitle,
    leaderCountry: application.country,
    leaderArea: application.areaOfResponsibility,
    leaderInstitution: application.institution || '',
    updatedAt: serverTimestamp(),
  });

  const dirPayload: Record<string, unknown> = {
    uid: application.applicantUid,
    displayName: application.applicantName,
    leadershipTitle: application.leadershipTitle,
    tier: application.tier,
    country: application.country,
    areaOfResponsibility: application.areaOfResponsibility,
    active: decision === 'verified',
    verifiedByUid: adminUid,
    updatedAt: serverTimestamp(),
  };
  if (application.institution) {
    dirPayload.institution = application.institution;
  }
  batch.set(doc(db, 'verifiedLeaders', application.applicantUid), dirPayload);

  const statusLabels: Record<typeof decision, string> = {
    verified: 'Verified',
    more_info: 'More Information Required',
    not_verified: 'Not Verified',
    revoked: 'Verification Revoked',
  };
  const notifId = makeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: application.applicantUid,
    type: 'leader_verification',
    title: `Leader application: ${statusLabels[decision]}`,
    body: reviewNote.trim()
      ? `${statusLabels[decision]} — ${clampStr(reviewNote, 360)}`
      : `Your leader verification application for ${application.areaOfResponsibility} (${application.country}) was marked as ${statusLabels[decision]}.`,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void dispatchPushEvent({event: 'leader_verification', applicationId: application.id});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leaderApplications/${application.id}`);
  }
}

// ---------- Global & Country Administration ----------

export async function fetchMyAdminRecord(uid: string, email: string | null | undefined): Promise<AdminRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (snap.exists()) {
      const rec = snap.data() as AdminRecord;
      return rec.active ? rec : null;
    }
    if (email && email.toLowerCase() === GLOBAL_ADMIN_EMAIL.toLowerCase()) {
      return {
        uid,
        email,
        name: 'Global Administrator',
        role: 'global_admin',
        assignedCountry: 'ALL',
        active: true,
        appointedByUid: uid,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admins/${uid}`);
  }
}

export async function inviteCountryAdmin(params: {
  email: string;
  name: string;
  assignedCountry: string;
  invitedByUid: string;
}): Promise<string> {
  const normalizedEmail = clampStr(params.email.toLowerCase(), 160);
  const trimmedName = clampStr(params.name, LIMITS.MAX_NAME_LEN);
  const trimmedCountry = clampStr(params.assignedCountry, LIMITS.MAX_COUNTRY_LEN);

  if (!trimmedName) {
    throw new Error('Administrator name is required.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (normalizedEmail === GLOBAL_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('The Global Administrator account cannot be invited as a Country Administrator.');
  }
  if (!trimmedCountry || trimmedCountry.length < 2 || trimmedCountry.toLowerCase() === 'all') {
    throw new Error('Please assign a specific valid country.');
  }

  const inviteId = makeId('inv');
  try {
    await setDoc(doc(db, 'adminInvites', inviteId), {
      id: inviteId,
      email: normalizedEmail,
      name: trimmedName,
      role: 'country_admin',
      assignedCountry: trimmedCountry,
      status: 'pending',
      invitedByUid: params.invitedByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminInvites/${inviteId}`);
  }
  return inviteId;
}

export async function acceptPendingAdminInvite(
  invite: AdminInvite,
  uid: string,
  viewerEmail?: string | null,
): Promise<void> {
  if (invite.status !== 'pending') {
    throw new Error('This administrator invitation is no longer pending.');
  }
  if (invite.role !== 'country_admin' || !invite.assignedCountry || invite.assignedCountry.toLowerCase() === 'all') {
    throw new Error('Invalid Country Administrator invitation.');
  }
  if (viewerEmail && viewerEmail.trim().toLowerCase() !== invite.email.toLowerCase()) {
    throw new Error('This invitation belongs to a different email address.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'adminInvites', invite.id), {
    status: 'accepted',
    acceptedByUid: uid,
    acceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'admins', uid), {
    uid,
    email: invite.email.toLowerCase(),
    name: invite.name,
    role: 'country_admin',
    assignedCountry: invite.assignedCountry,
    active: true,
    appointedByUid: invite.invitedByUid,
    inviteId: invite.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
  }
}

export async function setCountryAdminActive(uid: string, active: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'admins', uid), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admins/${uid}`);
  }
}

export async function revokeAdminInvite(inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'adminInvites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminInvites/${inviteId}`);
  }
}

export async function removeAdminOrInvite(kind: 'admin' | 'invite', id: string): Promise<void> {
  const col = kind === 'admin' ? 'admins' : 'adminInvites';
  try {
    await deleteDoc(doc(db, col, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${col}/${id}`);
  }
}

export async function setUserSuspended(uid: string, suspended: boolean): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      suspended,
      updatedAt: serverTimestamp(),
    });
    const idxRef = doc(db, 'regionalRecipients', uid);
    const idxSnap = await getDoc(idxRef).catch(() => null);
    if (idxSnap?.exists()) {
      batch.update(idxRef, {
        active: !suspended,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---------- Notifications & Weekly Check-Ins ----------

export async function ensureOverdueWeeklyCheckNotifications(
  userUid: string,
  myIssues: CommunityIssue[],
  existingNotifs: AppNotification[],
): Promise<void> {
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const pendingWeeklyIssues = myIssues.filter((issue) => {
    if (issue.reporterUid !== userUid || issue.status !== 'unresolved' || issue.hiddenByModeration) return false;
    const lastPromptMs = timestampToMs(issue.lastWeeklyPromptAt || issue.createdAt);
    const interval = (issue.weeklyUnansweredCount || 0) >= 4 ? thirtyDaysMs : sevenDaysMs;
    if (nowMs - lastPromptMs < interval) return false;
    const alreadyOpenNotif = existingNotifs.some(
      (n) => n.type === 'weekly_check' && n.issueId === issue.id && !n.actionTaken,
    );
    return !alreadyOpenNotif;
  });

  if (pendingWeeklyIssues.length === 0) return;

  const target = pendingWeeklyIssues[0];
  const notifId = makeId('wchk');
  const batch = writeBatch(db);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: userUid,
    type: 'weekly_check',
    title: 'Weekly Check-In: Has this issue been resolved?',
    body:
      pendingWeeklyIssues.length > 1
        ? `"${clampStr(target.title, 70)}" (+${pendingWeeklyIssues.length - 1} more open reports) — Has this issue been resolved?`
        : `"${clampStr(target.title, 90)}" — Has this issue been resolved?`,
    issueId: target.id,
    read: false,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'issues', target.id), {
    lastWeeklyPromptAt: serverTimestamp(),
    weeklyUnansweredCount: (target.weeklyUnansweredCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void dispatchPushEvent({event: 'weekly_check', issueId: target.id});
  } catch {
    // Silent background check-in guard
  }
}

export async function markNotificationRead(notifId: string, read = true): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), {read});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function markAllNotificationsRead(notifIds: string[]): Promise<void> {
  if (notifIds.length === 0) return;
  try {
    for (let i = 0; i < notifIds.length; i += 400) {
      const chunk = notifIds.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.update(doc(db, 'notifications', id), {read: true});
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications/markAllRead');
  }
}

export async function deleteNotification(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notifications/${notifId}`);
  }
}

// ---------- Competition Demonstration Seeder (Global Admin Only, <= 10 Docs) ----------

export async function seedCompetitionDemoData(adminUid: string): Promise<number> {
  const existingIssues = await getDocs(query(collection(db, 'issues'), where('hiddenByModeration', '==', false), limit(5)));
  if (!existingIssues.empty) {
    return 0;
  }

  const now = Date.now();
  const daysAgo = (d: number) => Timestamp.fromMillis(now - d * 24 * 60 * 60 * 1000);

  const batch = writeBatch(db);

  const demoIssues: Array<{
    id: string;
    reporterName: string;
    title: string;
    description: string;
    category: IssueCategory;
    country: string;
    region: string;
    district: string;
    community: string;
    lat: number;
    lng: number;
    status: 'unresolved' | 'resolved';
    escalationTier: EscalationTier;
    confirmationCount: number;
    createdAt: Timestamp;
    resolvedAt?: Timestamp;
    phone: string;
  }> = [
    {
      id: 'demo_gh_capecoast_1',
      reporterName: 'Kojo Mensah',
      title: 'Collapsed culvert causing street flooding near Cape Coast market',
      description: 'Heavy rain has collapsed the concrete culvert along the main market access road, leaving stagnant floodwater and blocking ambulances and commuters.',
      category: 'Drainage & Flooding',
      country: 'Ghana',
      region: 'Central Region',
      district: 'Cape Coast Metropolitan',
      community: 'Cape Coast',
      lat: 5.1065,
      lng: -1.2468,
      status: 'unresolved',
      escalationTier: 'community',
      confirmationCount: 7,
      createdAt: daysAgo(17),
      phone: '+233 24 555 0142',
    },
    {
      id: 'demo_gh_capecoast_2',
      reporterName: 'Abena Osei',
      title: 'Six public streetlights dark along Abura junction',
      description: 'Streetlights along the Abura pedestrian crossing have been out for three weeks, creating severe visibility hazards at night.',
      category: 'Streetlights & Public Lighting',
      country: 'Ghana',
      region: 'Central Region',
      district: 'Cape Coast Metropolitan',
      community: 'Abura',
      lat: 5.134,
      lng: -1.241,
      status: 'resolved',
      escalationTier: 'community',
      confirmationCount: 4,
      createdAt: daysAgo(12),
      resolvedAt: daysAgo(1), // Green marker still active for 3 days!
      phone: '+233 20 555 0198',
    },
    {
      id: 'demo_gh_accra_archive',
      reporterName: 'Yaw Boateng',
      title: 'Burst public water standpipe repaired near Osu Oxford Street',
      description: 'Main community standpipe valve leaked continuously into the gutter. Municipal water crew replaced the valve.',
      category: 'Water & Sanitation',
      country: 'Ghana',
      region: 'Greater Accra Region',
      district: 'Accra Metropolitan',
      community: 'Osu',
      lat: 5.5568,
      lng: -0.1755,
      status: 'resolved',
      escalationTier: 'district',
      confirmationCount: 6,
      createdAt: daysAgo(21),
      resolvedAt: daysAgo(6), // >3 days -> Archived in Issue History!
      phone: '+233 24 555 0111',
    },
    {
      id: 'demo_ng_ikeja_1',
      reporterName: 'Chidi Nwosu',
      title: 'Deep road washout and open manhole on Allen Avenue feeder',
      description: 'Severe asphalt washout next to an uncovered storm manhole poses daily danger to motorists and pedestrians in Ikeja.',
      category: 'Roads & Bridges',
      country: 'Nigeria',
      region: 'Lagos State',
      district: 'Ikeja',
      community: 'Ikeja',
      lat: 6.6025,
      lng: 3.3519,
      status: 'unresolved',
      escalationTier: 'district',
      confirmationCount: 9,
      createdAt: daysAgo(19),
      phone: '+234 803 555 0175',
    },
    {
      id: 'demo_uk_manchester_1',
      reporterName: 'Hannah Patel',
      title: 'Overflowing public waste bins along Ancoats canal walkway',
      description: 'Four municipal bins along the canal towpath have remained uncollected for 10 days, scattering litter into the waterway.',
      category: 'Waste & Environmental Hazards',
      country: 'United Kingdom',
      region: 'Greater Manchester',
      district: 'Manchester City Council',
      community: 'Ancoats',
      lat: 53.4836,
      lng: -2.2249,
      status: 'unresolved',
      escalationTier: 'community',
      confirmationCount: 3,
      createdAt: daysAgo(4),
      phone: '+44 7700 900123',
    },
  ];

  for (const item of demoIssues) {
    batch.set(doc(db, 'issues', item.id), {
      id: item.id,
      reporterUid: adminUid,
      reporterName: item.reporterName,
      title: item.title,
      description: item.description,
      category: item.category,
      country: item.country,
      region: item.region,
      district: item.district,
      community: item.community,
      lat: item.lat,
      lng: item.lng,
      photoUrls: [],
      status: item.status,
      escalationTier: item.escalationTier,
      confirmationCount: item.confirmationCount,
      flagCount: 0,
      hiddenByModeration: false,
      weeklyUnansweredCount: 0,
      resolvedAt: item.resolvedAt || null,
      createdAt: item.createdAt,
      updatedAt: item.resolvedAt || item.createdAt,
    });
    batch.set(doc(db, 'issues', item.id, 'privateContact', 'reporter'), {
      issueId: item.id,
      reporterUid: adminUid,
      telephone: item.phone,
      country: item.country,
      region: item.region,
      district: item.district,
      community: item.community,
      phoneStatus: 'unverified',
      updatedAt: item.createdAt,
    });
  }

  // Sample Leader Applications for Ghana & Nigeria Competition Demonstration
  batch.set(doc(db, 'leaderApplications', 'demo_lapp_ghana_1'), {
    id: 'demo_lapp_ghana_1',
    applicantUid: 'demo_applicant_gh_1',
    applicantName: 'Nana Kobina Arhin',
    leadershipTitle: 'Assembly Member',
    tier: 'community',
    country: 'Ghana',
    areaOfResponsibility: 'Cape Coast',
    institution: 'Cape Coast Metropolitan Assembly',
    evidenceSummary: 'Gazetted Assembly Member ID and Metropolitan Assembly appointment letter for Cape Coast Electoral Area (Demo Record).',
    evidenceFileUrls: [],
    status: 'pending',
    createdAt: daysAgo(2),
    updatedAt: daysAgo(2),
  });

  batch.set(doc(db, 'leaderApplications', 'demo_lapp_nigeria_1'), {
    id: 'demo_lapp_nigeria_1',
    applicantUid: 'demo_applicant_ng_1',
    applicantName: 'Amina Bello',
    leadershipTitle: 'Local Government Works Officer',
    tier: 'district',
    country: 'Nigeria',
    areaOfResponsibility: 'Ikeja',
    institution: 'Ikeja Local Government Council',
    evidenceSummary: 'Official Ikeja LGA civil works directorate ID card and municipal confirmation letter (Demo Record).',
    evidenceFileUrls: [],
    status: 'pending',
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
  });

  // Sample Country Admin Invitations for Competition Demonstration (Ghana & Nigeria)
  batch.set(doc(db, 'adminInvites', 'demo_inv_ghana'), {
    id: 'demo_inv_ghana',
    email: 'ghana.demo.admin@echo-civic.example',
    name: 'Ghana Demo Verification Admin',
    role: 'country_admin',
    assignedCountry: 'Ghana',
    status: 'pending',
    invitedByUid: adminUid,
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
  });

  batch.set(doc(db, 'adminInvites', 'demo_inv_nigeria'), {
    id: 'demo_inv_nigeria',
    email: 'nigeria.demo.admin@echo-civic.example',
    name: 'Nigeria Demo Verification Admin',
    role: 'country_admin',
    assignedCountry: 'Nigeria',
    status: 'pending',
    invitedByUid: adminUid,
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
  });

  try {
    await batch.commit();
    return demoIssues.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_seed');
  }
}

export async function fetchContactAccessLogs(country?: string): Promise<ContactAccessLog[]> {
  try {
    const q = country && country !== 'ALL'
      ? query(collection(db, 'contactAccessLogs'), where('country', '==', country), limit(40))
      : query(collection(db, 'contactAccessLogs'), orderBy('accessedAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ContactAccessLog)
      .sort((a, b) => timestampToMs(b.accessedAt) - timestampToMs(a.accessedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'contactAccessLogs');
  }
}
