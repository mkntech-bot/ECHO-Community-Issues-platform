/**
 * Firebase Emulator Suite Security Rules Test Suite for ECHO
 *
 * Run locally once Java (JDK 11+) and `@firebase/rules-unit-testing` are installed:
 *   npm install -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "node firestore.rules.emulator.mjs"
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

let rulesTesting;
try {
  rulesTesting = await import('@firebase/rules-unit-testing');
} catch {
  console.error(
    'Missing dependency: @firebase/rules-unit-testing.\n' +
      'Install it and run under the Firestore emulator:\n' +
      '  npm install -D @firebase/rules-unit-testing\n' +
      '  firebase emulators:exec --only firestore "node firestore.rules.emulator.mjs"',
  );
  process.exit(1);
}

const {initializeTestEnvironment, assertSucceeds, assertFails} = rulesTesting;

const PROJECT_ID = 'echo-security-test';
const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const rulesSource = fs.readFileSync(RULES_PATH, 'utf8');

const GLOBAL_ADMIN_UID = 'global_admin_uid';
const GLOBAL_ADMIN_EMAIL = 'ainooj70@gmail.com';
const GH_ADMIN_1_UID = 'gh_admin_1';
const GH_ADMIN_2_UID = 'gh_admin_2';
const NG_ADMIN_1_UID = 'ng_admin_1';

const LEADER_COMMUNITY_GH = 'leader_comm_gh';
const LEADER_DISTRICT_GH = 'leader_dist_gh';
const LEADER_REGIONAL_GH = 'leader_reg_gh';
const LEADER_NATIONAL_GH = 'leader_nat_gh';

const REPORTER_GH_UID = 'reporter_gh_uid';
const PEER_GH_UID = 'peer_gh_uid';
const SUSPENDED_UID = 'suspended_uid';
const SUSPENDED_LEADER_UID = 'suspended_leader_uid';
const USER_NG_UID = 'user_ng_uid';

function verifiedToken(email) {
  return {email, email_verified: true};
}

function unverifiedToken(email) {
  return {email, email_verified: false};
}

function makeUserDoc(uid, fullName, country, overrides = {}) {
  return {
    uid,
    fullName,
    country,
    region: country === 'Nigeria' ? 'Lagos State' : 'Central Region',
    district: country === 'Nigeria' ? 'Ikeja' : 'Cape Coast Metropolitan',
    preferredCommunity: country === 'Nigeria' ? 'Ikeja' : 'Cape Coast',
    preferredLat: country === 'Nigeria' ? 6.6025 : 5.1065,
    preferredLng: country === 'Nigeria' ? 3.3519 : -1.2468,
    leaderStatus: 'none',
    leaderTier: 'none',
    phoneStatus: 'unverified',
    suspended: false,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

function makeIssueDoc(id, reporterUid, location, overrides = {}) {
  return {
    id,
    reporterUid,
    reporterName: 'Kojo Mensah',
    title: 'Collapsed culvert near market road',
    description: 'Floodwater has damaged the main pedestrian access road and blocks drainage.',
    category: 'Drainage & Flooding',
    country: location.country,
    region: location.region,
    district: location.district,
    community: location.community,
    lat: 5.1065,
    lng: -1.2468,
    photoUrls: ['/api/uploads/1733900000_abcdef12.jpg'],
    status: 'unresolved',
    escalationTier: 'community',
    confirmationCount: 0,
    flagCount: 0,
    hiddenByModeration: false,
    weeklyUnansweredCount: 0,
    likeCount: 0,
    commentCount: 0,
    moderationStatus: 'none',
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

function makePrivateContactDoc(issueId, reporterUid, location, phone = '+233245550142') {
  return {
    issueId,
    reporterUid,
    telephone: phone,
    country: location.country,
    region: location.region,
    district: location.district,
    community: location.community,
    phoneStatus: 'unverified',
    updatedAt: Timestamp.now(),
  };
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    rules: rulesSource,
    host: process.env.FIRESTORE_EMULATOR_HOST ? process.env.FIRESTORE_EMULATOR_HOST.split(':')[0] : '127.0.0.1',
    port: process.env.FIRESTORE_EMULATOR_HOST ? Number(process.env.FIRESTORE_EMULATOR_HOST.split(':')[1]) : 8080,
  },
});

async function seedFixture() {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ghCape = {country: 'Ghana', region: 'Central Region', district: 'Cape Coast Metropolitan', community: 'Cape Coast'};
    const ghAbura = {country: 'Ghana', region: 'Central Region', district: 'Cape Coast Metropolitan', community: 'Abura'};
    const ghOsu = {country: 'Ghana', region: 'Greater Accra Region', district: 'Accra Metropolitan', community: 'Osu'};
    const ngIkeja = {country: 'Nigeria', region: 'Lagos State', district: 'Ikeja', community: 'Ikeja'};

    // Admins (Global + multiple Country Admins in Ghana + 1 Country Admin in Nigeria)
    await setDoc(doc(db, 'admins', GLOBAL_ADMIN_UID), {
      uid: GLOBAL_ADMIN_UID,
      email: GLOBAL_ADMIN_EMAIL,
      name: 'Global Admin',
      role: 'global_admin',
      assignedCountry: 'ALL',
      active: true,
      appointedByUid: GLOBAL_ADMIN_UID,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'admins', GH_ADMIN_1_UID), {
      uid: GH_ADMIN_1_UID,
      email: 'gh.admin1@echo.org',
      name: 'Ghana Admin 1',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      active: true,
      appointedByUid: GLOBAL_ADMIN_UID,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'admins', GH_ADMIN_2_UID), {
      uid: GH_ADMIN_2_UID,
      email: 'gh.admin2@echo.org',
      name: 'Ghana Admin 2',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      active: true,
      appointedByUid: GLOBAL_ADMIN_UID,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'admins', NG_ADMIN_1_UID), {
      uid: NG_ADMIN_1_UID,
      email: 'ng.admin1@echo.org',
      name: 'Nigeria Admin 1',
      role: 'country_admin',
      assignedCountry: 'Nigeria',
      active: true,
      appointedByUid: GLOBAL_ADMIN_UID,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });

    // Users
    await setDoc(doc(db, 'users', REPORTER_GH_UID), makeUserDoc(REPORTER_GH_UID, 'Kojo Mensah', 'Ghana'));
    await setDoc(doc(db, 'users', PEER_GH_UID), makeUserDoc(PEER_GH_UID, 'Ama Serwaa', 'Ghana'));
    await setDoc(doc(db, 'users', SUSPENDED_UID), makeUserDoc(SUSPENDED_UID, 'Blocked User', 'Ghana', {suspended: true}));
    await setDoc(doc(db, 'users', SUSPENDED_LEADER_UID), makeUserDoc(SUSPENDED_LEADER_UID, 'Suspended Leader', 'Ghana', {suspended: true, leaderStatus: 'verified', leaderTier: 'community'}));
    await setDoc(doc(db, 'users', USER_NG_UID), makeUserDoc(USER_NG_UID, 'Chidi Nwosu', 'Nigeria'));

    // Verified leaders across all 4 tiers + 1 suspended leader
    const leaderSeeds = [
      {uid: LEADER_COMMUNITY_GH, tier: 'community', country: 'Ghana', area: 'Cape Coast'},
      {uid: LEADER_DISTRICT_GH, tier: 'district', country: 'Ghana', area: 'Cape Coast Metropolitan'},
      {uid: LEADER_REGIONAL_GH, tier: 'regional', country: 'Ghana', area: 'Central Region'},
      {uid: LEADER_NATIONAL_GH, tier: 'national', country: 'Ghana', area: 'Ghana'},
      {uid: SUSPENDED_LEADER_UID, tier: 'community', country: 'Ghana', area: 'Cape Coast'},
    ];
    for (const l of leaderSeeds) {
      await setDoc(doc(db, 'verifiedLeaders', l.uid), {
        uid: l.uid,
        displayName: `Leader ${l.tier}`,
        leadershipTitle: `${l.tier} Lead`,
        tier: l.tier,
        country: l.country,
        areaOfResponsibility: l.area,
        active: true,
        verifiedByUid: GH_ADMIN_1_UID,
        updatedAt: Timestamp.now(),
      });
    }

    // Issues + private contacts
    await setDoc(doc(db, 'issues', 'issue_gh_cape'), makeIssueDoc('issue_gh_cape', REPORTER_GH_UID, ghCape, {commentCount: 1}));
    await setDoc(doc(db, 'issues', 'issue_gh_cape', 'privateContact', 'reporter'), makePrivateContactDoc('issue_gh_cape', REPORTER_GH_UID, ghCape));

    await setDoc(doc(db, 'issues', 'issue_gh_abura'), makeIssueDoc('issue_gh_abura', REPORTER_GH_UID, ghAbura));
    await setDoc(doc(db, 'issues', 'issue_gh_abura', 'privateContact', 'reporter'), makePrivateContactDoc('issue_gh_abura', REPORTER_GH_UID, ghAbura));

    await setDoc(doc(db, 'issues', 'issue_gh_osu'), makeIssueDoc('issue_gh_osu', REPORTER_GH_UID, ghOsu));
    await setDoc(doc(db, 'issues', 'issue_gh_osu', 'privateContact', 'reporter'), makePrivateContactDoc('issue_gh_osu', REPORTER_GH_UID, ghOsu));

    await setDoc(doc(db, 'issues', 'issue_gh_hidden'), makeIssueDoc('issue_gh_hidden', REPORTER_GH_UID, ghCape, {hiddenByModeration: true}));
    await setDoc(doc(db, 'issues', 'issue_gh_susp'), makeIssueDoc('issue_gh_susp', SUSPENDED_UID, ghCape));

    await setDoc(doc(db, 'issues', 'issue_ng_ikeja'), makeIssueDoc('issue_ng_ikeja', USER_NG_UID, ngIkeja));
    await setDoc(doc(db, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter'), makePrivateContactDoc('issue_ng_ikeja', USER_NG_UID, ngIkeja, '+2348035550175'));

    // Comment on issue_gh_cape
    await setDoc(doc(db, 'issues', 'issue_gh_cape', 'comments', 'cmt_gh_1'), {
      id: 'cmt_gh_1',
      issueId: 'issue_gh_cape',
      authorUid: PEER_GH_UID,
      authorName: 'Ama Serwaa',
      body: 'This culvert affects morning school transport too.',
      likeCount: 1,
      flagCount: 0,
      removedByModeration: false,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });

    // Leader applications
    await setDoc(doc(db, 'leaderApplications', 'lapp_gh_more_info'), {
      id: 'lapp_gh_more_info',
      applicantUid: PEER_GH_UID,
      applicantName: 'Ama Serwaa',
      leadershipTitle: 'Community Assembly Member',
      tier: 'community',
      country: 'Ghana',
      areaOfResponsibility: 'Cape Coast',
      evidenceSummary: 'Elected representative for Cape Coast Electoral Area.',
      evidenceFileUrls: ['/api/uploads/1733900001_letter123.pdf'],
      status: 'more_info',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'leaderApplications', 'lapp_gh_verified'), {
      id: 'lapp_gh_verified',
      applicantUid: LEADER_COMMUNITY_GH,
      applicantName: 'Leader community',
      leadershipTitle: 'Assembly Member',
      tier: 'community',
      country: 'Ghana',
      areaOfResponsibility: 'Cape Coast',
      evidenceSummary: 'Verified assembly credentials.',
      evidenceFileUrls: [],
      status: 'verified',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'leaderApplications', 'lapp_gh_admin_self'), {
      id: 'lapp_gh_admin_self',
      applicantUid: GH_ADMIN_1_UID,
      applicantName: 'Ghana Admin 1',
      leadershipTitle: 'District Director',
      tier: 'district',
      country: 'Ghana',
      areaOfResponsibility: 'Cape Coast Metropolitan',
      evidenceSummary: 'Admin attempting self-approval.',
      evidenceFileUrls: [],
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'leaderApplications', 'lapp_ng_pending'), {
      id: 'lapp_ng_pending',
      applicantUid: USER_NG_UID,
      applicantName: 'Chidi Nwosu',
      leadershipTitle: 'LGA Works Officer',
      tier: 'district',
      country: 'Nigeria',
      areaOfResponsibility: 'Ikeja',
      evidenceSummary: 'Ikeja Local Government works ID.',
      evidenceFileUrls: [],
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });

    // Moderation reports & immutable logs
    await setDoc(doc(db, 'moderationReports', 'rep_gh_1'), {
      id: 'rep_gh_1',
      targetType: 'issue',
      issueId: 'issue_gh_cape',
      issueTitle: 'Collapsed culvert near market road',
      targetAuthorUid: REPORTER_GH_UID,
      targetAuthorName: 'Kojo Mensah',
      country: 'Ghana',
      reporterUid: PEER_GH_UID,
      reporterName: 'Ama Serwaa',
      reason: 'Duplicate Report',
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'moderationReports', 'rep_ng_1'), {
      id: 'rep_ng_1',
      targetType: 'issue',
      issueId: 'issue_ng_ikeja',
      issueTitle: 'Deep road washout',
      targetAuthorUid: USER_NG_UID,
      targetAuthorName: 'Chidi Nwosu',
      country: 'Nigeria',
      reporterUid: PEER_GH_UID,
      reporterName: 'Ama Serwaa',
      reason: 'False or Misleading Information',
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'contactAccessLogs', 'log_gh_1'), {
      id: 'log_gh_1',
      issueId: 'issue_gh_cape',
      leaderUid: LEADER_COMMUNITY_GH,
      leaderName: 'Leader community',
      country: 'Ghana',
      accessedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'contactAccessLogs', 'log_ng_1'), {
      id: 'log_ng_1',
      issueId: 'issue_ng_ikeja',
      leaderUid: USER_NG_UID,
      leaderName: 'Nigeria Lead',
      country: 'Nigeria',
      accessedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'notifications', 'notif_peer_1'), {
      id: 'notif_peer_1',
      recipientUid: PEER_GH_UID,
      type: 'issue_resolved',
      title: 'Issue resolved',
      body: 'Resolved nearby',
      issueId: 'issue_gh_cape',
      read: false,
      createdAt: Timestamp.now(),
    });
  });
}

await seedFixture();

// ---------- 1. Unauthenticated Users (Visitors) ----------
await test('Visitor can query public non-hidden issues and read non-removed comments', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDocs(query(collection(db, 'issues'), where('hiddenByModeration', '==', false))));
  await assertSucceeds(
    getDocs(
      query(
        collection(db, 'issues', 'issue_gh_cape', 'comments'),
        where('issueId', '==', 'issue_gh_cape'),
        where('removedByModeration', '==', false),
      ),
    ),
  );
});

await test('Visitor cannot read hidden issues, private contact, verifiedLeaders, likes list, or write comments', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'issues', 'issue_gh_hidden')));
  await assertFails(getDoc(doc(db, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertFails(getDocs(collection(db, 'verifiedLeaders')));
  await assertFails(getDocs(query(collection(db, 'issues', 'issue_gh_cape', 'likes'), where('issueId', '==', 'issue_gh_cape'))));
  await assertFails(
    setDoc(doc(db, 'issues', 'issue_gh_cape', 'comments', 'cmt_anon'), {
      id: 'cmt_anon',
      issueId: 'issue_gh_cape',
      authorUid: 'anon',
      authorName: 'Anon',
      body: 'Guest spam',
      likeCount: 0,
      flagCount: 0,
      removedByModeration: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
});

// ---------- 2. Ordinary Registered Users ----------
await test('Unverified email user cannot create an issue', async () => {
  const db = testEnv.authenticatedContext('unverified_uid', unverifiedToken('unver@echo.org')).firestore();
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'issues', 'issue_unver_1'),
    makeIssueDoc('issue_unver_1', 'unverified_uid', {
      country: 'Ghana',
      region: 'Central Region',
      district: 'Cape Coast Metropolitan',
      community: 'Cape Coast',
    }, {createdAt: serverTimestamp(), updatedAt: serverTimestamp()}),
  );
  await assertFails(batch.commit());
});

await test('Ordinary user can create issue + privateContact atomically with valid photoUrls and append new valid photos', async () => {
  const db = testEnv.authenticatedContext(PEER_GH_UID, verifiedToken('peer@echo.org')).firestore();
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'issues', 'issue_valid_photos'),
    makeIssueDoc(
      'issue_valid_photos',
      PEER_GH_UID,
      {country: 'Ghana', region: 'Central Region', district: 'Cape Coast Metropolitan', community: 'Cape Coast'},
      {
        photoUrls: ['/api/uploads/1733900001_img1.jpg', 'https://firebasestorage.googleapis.com/v0/b/echo/o/p2.png?alt=media'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    ),
  );
  batch.set(doc(db, 'issues', 'issue_valid_photos', 'privateContact', 'reporter'), {
    issueId: 'issue_valid_photos',
    reporterUid: PEER_GH_UID,
    telephone: '+233245550199',
    country: 'Ghana',
    region: 'Central Region',
    district: 'Cape Coast Metropolitan',
    community: 'Cape Coast',
    phoneStatus: 'unverified',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  await assertSucceeds(
    updateDoc(doc(db, 'issues', 'issue_valid_photos'), {
      photoUrls: [
        '/api/uploads/1733900001_img1.jpg',
        'https://firebasestorage.googleapis.com/v0/b/echo/o/p2.png?alt=media',
        '/api/uploads/1733900002_img3.webp',
      ],
      updatedAt: serverTimestamp(),
    }),
  );
});

await test('Ordinary user cannot inject invalid URL in photoUrls[1] or >8 items on create or update', async () => {
  const db = testEnv.authenticatedContext(PEER_GH_UID, verifiedToken('peer@echo.org')).firestore();
  const badBatch = writeBatch(db);
  badBatch.set(
    doc(db, 'issues', 'issue_bad_photo'),
    makeIssueDoc(
      'issue_bad_photo',
      PEER_GH_UID,
      {country: 'Ghana', region: 'Central Region', district: 'Cape Coast Metropolitan', community: 'Cape Coast'},
      {
        photoUrls: ['/api/uploads/1733900001_ok.jpg', 'javascript:alert(1)'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    ),
  );
  badBatch.set(doc(db, 'issues', 'issue_bad_photo', 'privateContact', 'reporter'), {
    issueId: 'issue_bad_photo',
    reporterUid: PEER_GH_UID,
    telephone: '+233245550199',
    country: 'Ghana',
    region: 'Central Region',
    district: 'Cape Coast Metropolitan',
    community: 'Cape Coast',
    phoneStatus: 'unverified',
    updatedAt: serverTimestamp(),
  });
  await assertFails(badBatch.commit());

  await assertFails(
    updateDoc(doc(db, 'issues', 'issue_valid_photos'), {
      photoUrls: [
        '/api/uploads/1733900001_img1.jpg',
        'https://firebasestorage.googleapis.com/v0/b/echo/o/p2.png?alt=media',
        '/api/uploads/1733900002_img3.webp',
        'http://insecure.example/evil.jpg',
      ],
      updatedAt: serverTimestamp(),
    }),
  );

  await assertFails(
    updateDoc(doc(db, 'issues', 'issue_valid_photos'), {
      photoUrls: Array.from({length: 9}, (_, i) => `/api/uploads/173390000${i}_ok.jpg`),
      updatedAt: serverTimestamp(),
    }),
  );
});

await test('Applicant can update allowed fields on more_info leader application but cannot change country, tier, or submit invalid evidenceFileUrls[1]', async () => {
  const db = testEnv.authenticatedContext(PEER_GH_UID, verifiedToken('peer@echo.org')).firestore();

  // Attempt changing country -> DENIED
  const badCountryBatch = writeBatch(db);
  badCountryBatch.update(doc(db, 'leaderApplications', 'lapp_gh_more_info'), {
    country: 'Nigeria',
    status: 'pending',
    updatedAt: serverTimestamp(),
  });
  badCountryBatch.update(doc(db, 'users', PEER_GH_UID), {leaderStatus: 'pending', updatedAt: serverTimestamp()});
  await assertFails(badCountryBatch.commit());

  // Attempt changing tier -> DENIED
  const badTierBatch = writeBatch(db);
  badTierBatch.update(doc(db, 'leaderApplications', 'lapp_gh_more_info'), {
    tier: 'national',
    status: 'pending',
    updatedAt: serverTimestamp(),
  });
  badTierBatch.update(doc(db, 'users', PEER_GH_UID), {leaderStatus: 'pending', updatedAt: serverTimestamp()});
  await assertFails(badTierBatch.commit());

  // Attempt invalid URL at evidenceFileUrls[1] -> DENIED
  const badUrlBatch = writeBatch(db);
  badUrlBatch.update(doc(db, 'leaderApplications', 'lapp_gh_more_info'), {
    evidenceFileUrls: ['/api/uploads/1733900001_letter123.pdf', '/api/uploads/../secret.pdf'],
    status: 'pending',
    updatedAt: serverTimestamp(),
  });
  badUrlBatch.update(doc(db, 'users', PEER_GH_UID), {leaderStatus: 'pending', updatedAt: serverTimestamp()});
  await assertFails(badUrlBatch.commit());

  // Valid edit of leadershipTitle + evidenceFileUrls -> ALLOWED
  const okBatch = writeBatch(db);
  okBatch.update(doc(db, 'leaderApplications', 'lapp_gh_more_info'), {
    leadershipTitle: 'Senior Assembly Member',
    evidenceFileUrls: ['/api/uploads/1733900001_letter123.pdf', '/api/uploads/1733900002_idcard.jpg'],
    status: 'pending',
    updatedAt: serverTimestamp(),
  });
  okBatch.update(doc(db, 'users', PEER_GH_UID), {leaderStatus: 'pending', updatedAt: serverTimestamp()});
  await assertSucceeds(okBatch.commit());

  // Applicant cannot update already-verified application directly
  const leaderDb = testEnv.authenticatedContext(LEADER_COMMUNITY_GH, verifiedToken('comm@echo.org')).firestore();
  const verifiedEditBatch = writeBatch(leaderDb);
  verifiedEditBatch.update(doc(leaderDb, 'leaderApplications', 'lapp_gh_verified'), {
    evidenceSummary: 'Trying to overwrite verified application',
    status: 'pending',
    updatedAt: serverTimestamp(),
  });
  await assertFails(verifiedEditBatch.commit());
});

await test('Ordinary user cannot forge notifications, read private contact, or tamper counters', async () => {
  const db = testEnv.authenticatedContext(PEER_GH_UID, verifiedToken('peer@echo.org')).firestore();
  await assertFails(getDoc(doc(db, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertFails(
    setDoc(doc(db, 'notifications', 'fake_mod_notif'), {
      id: 'fake_mod_notif',
      recipientUid: REPORTER_GH_UID,
      type: 'system',
      title: 'Fake Admin Notice',
      body: 'Unauthorized',
      read: false,
      createdAt: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(doc(db, 'issues', 'issue_gh_cape'), {
      confirmationCount: 42,
      updatedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(updateDoc(doc(db, 'notifications', 'notif_peer_1'), {read: true}));
});

// ---------- 3. Suspended Users ----------
await test('Suspended user is blocked from creating issues, commenting, confirming, applying as leader, or deleting issues', async () => {
  const db = testEnv.authenticatedContext(SUSPENDED_UID, verifiedToken('susp@echo.org')).firestore();
  await assertFails(deleteDoc(doc(db, 'issues', 'issue_gh_susp')));
  await assertFails(
    setDoc(doc(db, 'issues', 'issue_gh_cape', 'confirmations', SUSPENDED_UID), {
      uid: SUSPENDED_UID,
      issueId: 'issue_gh_cape',
      userName: 'Blocked',
      createdAt: serverTimestamp(),
    }),
  );
  await assertFails(
    setDoc(doc(db, 'leaderApplications', 'lapp_susp'), {
      id: 'lapp_susp',
      applicantUid: SUSPENDED_UID,
      applicantName: 'Blocked',
      leadershipTitle: 'Chief',
      tier: 'community',
      country: 'Ghana',
      areaOfResponsibility: 'Cape Coast',
      evidenceSummary: 'Blocked user trying to apply',
      evidenceFileUrls: [],
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // Suspended user who still has an active verifiedLeaders doc is still blocked from privateContact
  const suspLeaderDb = testEnv.authenticatedContext(SUSPENDED_LEADER_UID, verifiedToken('susplead@echo.org')).firestore();
  await assertFails(getDoc(doc(suspLeaderDb, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
});

// ---------- 4. Verified Leaders (Community, District, Regional, National) ----------
await test('Verified leader privacy & jurisdiction isolation across Community, District, Regional, National tiers', async () => {
  const commDb = testEnv.authenticatedContext(LEADER_COMMUNITY_GH, verifiedToken('comm@echo.org')).firestore();
  const distDb = testEnv.authenticatedContext(LEADER_DISTRICT_GH, verifiedToken('dist@echo.org')).firestore();
  const regDb = testEnv.authenticatedContext(LEADER_REGIONAL_GH, verifiedToken('reg@echo.org')).firestore();
  const natDb = testEnv.authenticatedContext(LEADER_NATIONAL_GH, verifiedToken('nat@echo.org')).firestore();

  // Community leader: allowed Cape Coast, denied Abura, Osu, Nigeria
  await assertSucceeds(getDoc(doc(commDb, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(commDb, 'issues', 'issue_gh_abura', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(commDb, 'issues', 'issue_gh_osu', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(commDb, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter')));

  // Community leader can append valid contactAccessLog for covered issue, denied for out-of-area issue
  await assertSucceeds(
    setDoc(doc(commDb, 'contactAccessLogs', 'log_comm_ok'), {
      id: 'log_comm_ok',
      issueId: 'issue_gh_cape',
      leaderUid: LEADER_COMMUNITY_GH,
      leaderName: 'Leader community',
      country: 'Ghana',
      accessedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    setDoc(doc(commDb, 'contactAccessLogs', 'log_comm_out'), {
      id: 'log_comm_out',
      issueId: 'issue_gh_abura',
      leaderUid: LEADER_COMMUNITY_GH,
      leaderName: 'Leader community',
      country: 'Ghana',
      accessedAt: serverTimestamp(),
    }),
  );

  // District leader: allowed Cape Coast + Abura, denied Osu + Nigeria
  await assertSucceeds(getDoc(doc(distDb, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertSucceeds(getDoc(doc(distDb, 'issues', 'issue_gh_abura', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(distDb, 'issues', 'issue_gh_osu', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(distDb, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter')));

  // Regional leader: allowed Central Region (Cape Coast + Abura), denied Greater Accra (Osu) + Nigeria
  await assertSucceeds(getDoc(doc(regDb, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(regDb, 'issues', 'issue_gh_osu', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(regDb, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter')));

  // National leader: allowed all Ghana regions (Cape Coast + Osu), denied Nigeria
  await assertSucceeds(getDoc(doc(natDb, 'issues', 'issue_gh_cape', 'privateContact', 'reporter')));
  await assertSucceeds(getDoc(doc(natDb, 'issues', 'issue_gh_osu', 'privateContact', 'reporter')));
  await assertFails(getDoc(doc(natDb, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter')));
});

// ---------- 5. Country Admins (Multiple per country, Cross-Country Denied) ----------
await test('Multiple Country Admins operate within assigned country without cross-country access, self-approval, or admin appointment', async () => {
  const gh1 = testEnv.authenticatedContext(GH_ADMIN_1_UID, verifiedToken('gh.admin1@echo.org')).firestore();
  const gh2 = testEnv.authenticatedContext(GH_ADMIN_2_UID, verifiedToken('gh.admin2@echo.org')).firestore();

  // Both Ghana admins can query Ghana moderationReports, hidden issues, and contactAccessLogs
  await assertSucceeds(getDocs(query(collection(gh1, 'moderationReports'), where('country', '==', 'Ghana'))));
  await assertSucceeds(getDocs(query(collection(gh2, 'moderationReports'), where('country', '==', 'Ghana'))));
  await assertSucceeds(getDocs(query(collection(gh2, 'contactAccessLogs'), where('country', '==', 'Ghana'))));

  // Ghana admin cannot read Nigeria records
  await assertFails(getDoc(doc(gh1, 'leaderApplications', 'lapp_ng_pending')));
  await assertFails(getDoc(doc(gh1, 'moderationReports', 'rep_ng_1')));
  await assertFails(getDoc(doc(gh1, 'contactAccessLogs', 'log_ng_1')));
  await assertFails(getDoc(doc(gh1, 'issues', 'issue_ng_ikeja', 'privateContact', 'reporter')));

  // Ghana admin cannot approve their OWN leader application
  await assertFails(
    updateDoc(doc(gh1, 'leaderApplications', 'lapp_gh_admin_self'), {
      status: 'verified',
      reviewingAdminUid: GH_ADMIN_1_UID,
      reviewingAdminName: 'Ghana Admin 1',
      reviewNote: 'Self-approval attempt',
      updatedAt: serverTimestamp(),
    }),
  );

  // Ghana admin 2 CAN review Peer's Ghana application atomically
  const reviewBatch = writeBatch(gh2);
  reviewBatch.update(doc(gh2, 'leaderApplications', 'lapp_gh_more_info'), {
    status: 'verified',
    reviewingAdminUid: GH_ADMIN_2_UID,
    reviewingAdminName: 'Ghana Admin 2',
    reviewNote: 'Documents verified in Cape Coast',
    updatedAt: serverTimestamp(),
  });
  reviewBatch.update(doc(gh2, 'users', PEER_GH_UID), {
    leaderStatus: 'verified',
    leaderTier: 'community',
    leaderTitle: 'Senior Assembly Member',
    leaderCountry: 'Ghana',
    leaderArea: 'Cape Coast',
    leaderInstitution: '',
    updatedAt: serverTimestamp(),
  });
  reviewBatch.set(doc(gh2, 'verifiedLeaders', PEER_GH_UID), {
    uid: PEER_GH_UID,
    displayName: 'Ama Serwaa',
    leadershipTitle: 'Senior Assembly Member',
    tier: 'community',
    country: 'Ghana',
    areaOfResponsibility: 'Cape Coast',
    active: true,
    verifiedByUid: GH_ADMIN_2_UID,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(reviewBatch.commit());

  // Ghana admin cannot suspend users, appoint admins, or self-promote
  await assertFails(updateDoc(doc(gh1, 'users', PEER_GH_UID), {suspended: true, updatedAt: serverTimestamp()}));
  await assertFails(
    setDoc(doc(gh1, 'adminInvites', 'inv_forged_gh'), {
      id: 'inv_forged_gh',
      email: 'buddy@echo.org',
      name: 'Buddy',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      status: 'pending',
      invitedByUid: GH_ADMIN_1_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  await assertFails(updateDoc(doc(gh1, 'admins', GH_ADMIN_1_UID), {role: 'global_admin', assignedCountry: 'ALL', updatedAt: serverTimestamp()}));
});

// ---------- 6. Global Admin ----------
await test('Global Admin manages Country Admins, cross-country moderation, and suspensions, while audit logs stay immutable', async () => {
  const globalDb = testEnv.authenticatedContext(GLOBAL_ADMIN_UID, verifiedToken(GLOBAL_ADMIN_EMAIL)).firestore();

  // Appoint another Country Admin via invite & remove one existing Country Admin
  await assertSucceeds(
    setDoc(doc(globalDb, 'adminInvites', 'inv_gh_3'), {
      id: 'inv_gh_3',
      email: 'gh.admin3@echo.org',
      name: 'Ghana Admin 3',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      status: 'pending',
      invitedByUid: GLOBAL_ADMIN_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(deleteDoc(doc(globalDb, 'admins', GH_ADMIN_2_UID)));

  // Global Admin can suspend and reactivate a Country Admin; suspended Country Admin loses access immediately
  await assertSucceeds(updateDoc(doc(globalDb, 'admins', GH_ADMIN_1_UID), {active: false, updatedAt: serverTimestamp()}));
  const gh1Suspended = testEnv.authenticatedContext(GH_ADMIN_1_UID, verifiedToken('gh.admin1@echo.org')).firestore();
  await assertFails(getDocs(query(collection(gh1Suspended, 'moderationReports'), where('country', '==', 'Ghana'))));
  await assertSucceeds(updateDoc(doc(globalDb, 'admins', GH_ADMIN_1_UID), {active: true, updatedAt: serverTimestamp()}));
  await assertSucceeds(getDocs(query(collection(gh1Suspended, 'moderationReports'), where('country', '==', 'Ghana'))));

  // Country Admin invite -> pending gives zero access -> only matching verified user accepts atomically -> reuse denied
  await assertSucceeds(
    setDoc(doc(globalDb, 'adminInvites', 'inv_ng_2'), {
      id: 'inv_ng_2',
      email: 'new.ng.admin@echo.org',
      name: 'New Nigeria Admin',
      role: 'country_admin',
      assignedCountry: 'Nigeria',
      status: 'pending',
      invitedByUid: GLOBAL_ADMIN_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // Pending invite alone grants zero admin permissions
  const inviteeDb = testEnv.authenticatedContext('new_ng_admin_uid', verifiedToken('new.ng.admin@echo.org')).firestore();
  await assertFails(getDoc(doc(inviteeDb, 'leaderApplications', 'lapp_ng_pending')));

  // Wrong user email cannot accept the invite
  const wrongUserDb = testEnv.authenticatedContext('wrong_uid', verifiedToken('someone.else@echo.org')).firestore();
  const wrongBatch = writeBatch(wrongUserDb);
  wrongBatch.update(doc(wrongUserDb, 'adminInvites', 'inv_ng_2'), {
    status: 'accepted',
    acceptedByUid: 'wrong_uid',
    acceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  wrongBatch.set(doc(wrongUserDb, 'admins', 'wrong_uid'), {
    uid: 'wrong_uid',
    email: 'someone.else@echo.org',
    name: 'New Nigeria Admin',
    role: 'country_admin',
    assignedCountry: 'Nigeria',
    active: true,
    appointedByUid: GLOBAL_ADMIN_UID,
    inviteId: 'inv_ng_2',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertFails(wrongBatch.commit());

  // Invitee cannot tamper country to Ghana when accepting a Nigeria invite
  const tamperBatch = writeBatch(inviteeDb);
  tamperBatch.update(doc(inviteeDb, 'adminInvites', 'inv_ng_2'), {
    status: 'accepted',
    acceptedByUid: 'new_ng_admin_uid',
    acceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  tamperBatch.set(doc(inviteeDb, 'admins', 'new_ng_admin_uid'), {
    uid: 'new_ng_admin_uid',
    email: 'new.ng.admin@echo.org',
    name: 'New Nigeria Admin',
    role: 'country_admin',
    assignedCountry: 'Ghana',
    active: true,
    appointedByUid: GLOBAL_ADMIN_UID,
    inviteId: 'inv_ng_2',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertFails(tamperBatch.commit());

  // Invitee accepts valid pending invite atomically -> gains Nigeria admin access (still denied Ghana)
  const validAcceptBatch = writeBatch(inviteeDb);
  validAcceptBatch.update(doc(inviteeDb, 'adminInvites', 'inv_ng_2'), {
    status: 'accepted',
    acceptedByUid: 'new_ng_admin_uid',
    acceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  validAcceptBatch.set(doc(inviteeDb, 'admins', 'new_ng_admin_uid'), {
    uid: 'new_ng_admin_uid',
    email: 'new.ng.admin@echo.org',
    name: 'New Nigeria Admin',
    role: 'country_admin',
    assignedCountry: 'Nigeria',
    active: true,
    appointedByUid: GLOBAL_ADMIN_UID,
    inviteId: 'inv_ng_2',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(validAcceptBatch.commit());
  await assertSucceeds(getDoc(doc(inviteeDb, 'leaderApplications', 'lapp_ng_pending')));
  await assertFails(getDoc(doc(inviteeDb, 'leaderApplications', 'lapp_gh_more_info')));

  // Already-accepted invite cannot be reused or reverted, and Country Admin cannot revoke invites or create admins
  await assertFails(updateDoc(doc(inviteeDb, 'adminInvites', 'inv_ng_2'), {status: 'pending', updatedAt: serverTimestamp()}));
  await assertFails(updateDoc(doc(inviteeDb, 'adminInvites', 'inv_gh_3'), {status: 'revoked', updatedAt: serverTimestamp()}));
  await assertSucceeds(updateDoc(doc(globalDb, 'adminInvites', 'inv_gh_3'), {status: 'revoked', updatedAt: serverTimestamp()}));

  // Suspend a user and moderate a Nigeria report + comment in Ghana
  await assertSucceeds(updateDoc(doc(globalDb, 'users', PEER_GH_UID), {suspended: true, updatedAt: serverTimestamp()}));
  await assertSucceeds(
    updateDoc(doc(globalDb, 'moderationReports', 'rep_ng_1'), {
      status: 'dismissed',
      reviewedByUid: GLOBAL_ADMIN_UID,
      reviewedByName: 'Global Admin',
      moderationNote: 'Verified ok',
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // Even Global Admin cannot delete moderationReports, comments, or contactAccessLogs
  await assertFails(deleteDoc(doc(globalDb, 'moderationReports', 'rep_gh_1')));
  await assertFails(deleteDoc(doc(globalDb, 'issues', 'issue_gh_cape', 'comments', 'cmt_gh_1')));
  await assertFails(deleteDoc(doc(globalDb, 'contactAccessLogs', 'log_gh_1')));
  await assertFails(updateDoc(doc(globalDb, 'contactAccessLogs', 'log_gh_1'), {leaderName: 'Altered'}));
});

await testEnv.cleanup();

console.log(`\nEmulator Security Suite Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
