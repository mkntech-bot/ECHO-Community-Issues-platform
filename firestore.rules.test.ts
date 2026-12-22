import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules Verification Spec & Static Contract Checker for ECHO
 * Covers all 6 actor roles across the 6 audited security domains:
 * Global Admin, Country Admin, Verified Leader, Registered User, Suspended User, and Visitor.
 */

export type SecurityActor =
  | 'global_admin'
  | 'country_admin_gh'
  | 'country_admin_ng'
  | 'responsible_leader'
  | 'community_leader'
  | 'district_leader'
  | 'regional_leader'
  | 'national_leader'
  | 'unrelated_leader'
  | 'reporter'
  | 'ordinary_user'
  | 'suspended_user'
  | 'visitor'
  | 'unverified_email_admin';

export interface SecurityTestCase {
  id: string;
  domain:
    | 'admin_authorization'
    | 'notifications'
    | 'community_interactions'
    | 'privacy'
    | 'moderation'
    | 'user_and_issue_management';
  title: string;
  actor: SecurityActor;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const SECURITY_TEST_MATRIX: SecurityTestCase[] = [
  // ---------- 1. Administrative Authorization ----------
  {
    id: 'ADM-01',
    domain: 'admin_authorization',
    title: 'Global Admin can appoint a Country Admin via adminInvites',
    actor: 'global_admin',
    operation: 'create',
    path: '/adminInvites/inv_gh_2',
    payload: {
      id: 'inv_gh_2',
      email: 'second.admin.gh@echo.org',
      name: 'Second Ghana Admin',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      status: 'pending',
    },
    expected: 'ALLOW',
  },
  {
    id: 'ADM-02',
    domain: 'admin_authorization',
    title: 'Global Admin can remove a Country Admin record while keeping others in same country',
    actor: 'global_admin',
    operation: 'delete',
    path: '/admins/gh_admin_1',
    expected: 'ALLOW',
  },
  {
    id: 'ADM-03',
    domain: 'admin_authorization',
    title: 'Country Admin cannot appoint or invite another Country Admin',
    actor: 'country_admin_gh',
    operation: 'create',
    path: '/adminInvites/inv_forged',
    payload: {
      id: 'inv_forged',
      email: 'friend@echo.org',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      status: 'pending',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-04',
    domain: 'admin_authorization',
    title: 'Country Admin cannot self-promote to global_admin',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/admins/gh_admin_uid',
    payload: { role: 'global_admin', assignedCountry: 'ALL' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-05',
    domain: 'admin_authorization',
    title: 'Ghana Country Admin cannot read Nigeria leader application or issues',
    actor: 'country_admin_gh',
    operation: 'get',
    path: '/leaderApplications/app_ng_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-06',
    domain: 'admin_authorization',
    title: 'Ghana Country Admin cannot reassign an issue or verifiedLeader country to Nigeria',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/verifiedLeaders/leader_gh_1',
    payload: { country: 'Nigeria', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-07',
    domain: 'admin_authorization',
    title: 'Ghana Country Admin cannot suspend users or overwrite non-leader user fields',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/users/user_gh_1',
    payload: { suspended: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-08',
    domain: 'admin_authorization',
    title: 'Unverified email spoofing global admin email is denied',
    actor: 'unverified_email_admin',
    operation: 'get',
    path: '/leaderApplications/app_gh_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-09',
    domain: 'admin_authorization',
    title: 'Pending invite alone grants zero admin permissions before acceptance',
    actor: 'ordinary_user',
    operation: 'get',
    path: '/leaderApplications/app_gh_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-10',
    domain: 'admin_authorization',
    title: 'Invited user accepts valid pending invite atomically creating Country Admin record',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/admins/ordinary_uid',
    payload: {
      uid: 'ordinary_uid',
      role: 'country_admin',
      assignedCountry: 'Ghana',
      active: true,
      inviteId: 'inv_gh_pending',
    },
    expected: 'ALLOW',
  },
  {
    id: 'ADM-11',
    domain: 'admin_authorization',
    title: 'Non-invited user with different email cannot accept another user Country Admin invite',
    actor: 'reporter',
    operation: 'update',
    path: '/adminInvites/inv_gh_pending',
    payload: { status: 'accepted' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-12',
    domain: 'admin_authorization',
    title: 'Suspended user cannot accept a Country Admin invitation',
    actor: 'suspended_user',
    operation: 'create',
    path: '/admins/suspended_uid',
    payload: { role: 'country_admin', assignedCountry: 'Ghana', active: true, inviteId: 'inv_susp' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-13',
    domain: 'admin_authorization',
    title: 'User cannot create Country Admin record with mismatched country or without atomic invite acceptance',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/admins/ordinary_uid',
    payload: { role: 'country_admin', assignedCountry: 'Nigeria', active: true, inviteId: 'inv_gh_pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ADM-14',
    domain: 'admin_authorization',
    title: 'Global Admin can suspend and reactivate a Country Admin; Country Admin cannot suspend or reactivate admins',
    actor: 'global_admin',
    operation: 'update',
    path: '/admins/gh_admin_1',
    payload: { active: false },
    expected: 'ALLOW',
  },
  {
    id: 'ADM-15',
    domain: 'admin_authorization',
    title: 'Country Admin cannot revoke or modify adminInvites',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/adminInvites/inv_gh_pending',
    payload: { status: 'revoked' },
    expected: 'PERMISSION_DENIED',
  },

  // ---------- 2. Notifications ----------
  {
    id: 'NTF-01',
    domain: 'notifications',
    title: 'Ordinary user cannot forge a moderation_action notification',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/notifications/forged_mod_1',
    payload: {
      id: 'forged_mod_1',
      recipientUid: 'victim_uid',
      type: 'moderation_action',
      title: 'Fake Ban',
      body: 'Spoofed notice',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-02',
    domain: 'notifications',
    title: 'Ordinary user cannot forge a system or admin_invite notification for another user',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/notifications/forged_sys_1',
    payload: {
      id: 'forged_sys_1',
      recipientUid: 'victim_uid',
      type: 'system',
      title: 'Fake System Notice',
      body: 'Click link',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-03',
    domain: 'notifications',
    title: 'Ghana Country Admin cannot send leader_verification notification to Nigeria user',
    actor: 'country_admin_gh',
    operation: 'create',
    path: '/notifications/cross_country_verif',
    payload: {
      id: 'cross_country_verif',
      recipientUid: 'user_ng_1',
      type: 'leader_verification',
      title: 'Verified',
      body: 'Unauthorized cross-country decision',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-04',
    domain: 'notifications',
    title: 'User can mark their own notification as read',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/notifications/notif_for_ordinary_user',
    payload: { read: true },
    expected: 'ALLOW',
  },
  {
    id: 'NTF-05',
    domain: 'notifications',
    title: 'User cannot read or mark someone else notification as read',
    actor: 'ordinary_user',
    operation: 'get',
    path: '/notifications/notif_for_reporter',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-06',
    domain: 'notifications',
    title: 'Reporter in Central Region can create issue_local notification for active verified ordinary user in Central Region',
    actor: 'reporter',
    operation: 'create',
    path: '/notifications/loc_issue_cc_1_ordinary_uid',
    payload: {
      id: 'loc_issue_cc_1_ordinary_uid',
      recipientUid: 'ordinary_uid',
      type: 'issue_local',
      title: 'New community issue in Cape Coast',
      body: 'Roads & Bridges: Damaged culvert',
      issueId: 'issue_cc_1',
      read: false,
    },
    expected: 'ALLOW',
  },
  {
    id: 'NTF-07',
    domain: 'notifications',
    title: 'Reporter in Central Region cannot create issue_local notification for user in Greater Accra',
    actor: 'reporter',
    operation: 'create',
    path: '/notifications/loc_issue_cc_1_accra_uid',
    payload: {
      id: 'loc_issue_cc_1_accra_uid',
      recipientUid: 'accra_uid',
      type: 'issue_local',
      title: 'New community issue in Cape Coast',
      body: 'Roads & Bridges: Damaged culvert',
      issueId: 'issue_cc_1',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-08',
    domain: 'notifications',
    title: 'Reporter cannot send issue_local notification to themselves',
    actor: 'reporter',
    operation: 'create',
    path: '/notifications/loc_issue_cc_1_reporter_uid',
    payload: {
      id: 'loc_issue_cc_1_reporter_uid',
      recipientUid: 'reporter_uid',
      type: 'issue_local',
      title: 'New community issue in Cape Coast',
      body: 'Roads & Bridges: Self notice',
      issueId: 'issue_cc_1',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-09',
    domain: 'notifications',
    title: 'Reporter cannot send issue_local notification to suspended or unverified user',
    actor: 'reporter',
    operation: 'create',
    path: '/notifications/loc_issue_cc_1_suspended_uid',
    payload: {
      id: 'loc_issue_cc_1_suspended_uid',
      recipientUid: 'suspended_uid',
      type: 'issue_local',
      title: 'New community issue in Cape Coast',
      body: 'Roads & Bridges: Blocked recipient',
      issueId: 'issue_cc_1',
      read: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-10',
    domain: 'privacy',
    title: 'Visitor cannot list regionalRecipients directory',
    actor: 'visitor',
    operation: 'list',
    path: '/regionalRecipients',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'NTF-11',
    domain: 'privacy',
    title: 'Ordinary user cannot forge another user regionalRecipients entry or add PII fields',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/regionalRecipients/other_uid',
    payload: {
      uid: 'other_uid',
      countryKey: 'ghana',
      regionKey: 'central region',
      emailVerified: true,
      active: true,
      email: 'leaked@example.com',
    },
    expected: 'PERMISSION_DENIED',
  },

  // ---------- 3. Community Interactions & Suspension ----------
  {
    id: 'INT-01',
    domain: 'community_interactions',
    title: 'Visitor cannot like an issue or post a comment',
    actor: 'visitor',
    operation: 'create',
    path: '/issues/issue_cc_1/likes/visitor_uid',
    payload: { uid: 'visitor_uid', issueId: 'issue_cc_1', userName: 'Visitor' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'INT-02',
    domain: 'community_interactions',
    title: 'Suspended user cannot confirm an issue, post a comment, like, or flag',
    actor: 'suspended_user',
    operation: 'create',
    path: '/issues/issue_cc_1/comments/cmt_susp_1',
    payload: { id: 'cmt_susp_1', issueId: 'issue_cc_1', authorUid: 'suspended_uid', body: 'Blocked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'INT-03',
    domain: 'community_interactions',
    title: 'Reporter cannot confirm their own issue',
    actor: 'reporter',
    operation: 'create',
    path: '/issues/issue_cc_1/confirmations/reporter_uid',
    payload: { uid: 'reporter_uid', issueId: 'issue_cc_1', userName: 'Self' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'INT-04',
    domain: 'community_interactions',
    title: 'Arbitrary confirmationCount or likeCount jump without subcollection doc is denied',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { confirmationCount: 99, likeCount: 50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'INT-05',
    domain: 'community_interactions',
    title: 'Duplicate confirmation/like/flag overwrite is denied',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/issues/issue_cc_1/likes/ordinary_uid',
    payload: { userName: 'Changed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'INT-06',
    domain: 'community_interactions',
    title: 'Community escalation before 14 days and 5 confirmations is denied',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { escalationTier: 'district' },
    expected: 'PERMISSION_DENIED',
  },

  // ---------- 4. Privacy & Audit Logs ----------
  {
    id: 'PRV-01',
    domain: 'privacy',
    title: 'Ordinary user cannot read private reporter contact',
    actor: 'ordinary_user',
    operation: 'get',
    path: '/issues/issue_cc_1/privateContact/reporter',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'PRV-02',
    domain: 'privacy',
    title: 'Active verified leader can read reporter telephone across issues',
    actor: 'unrelated_leader',
    operation: 'get',
    path: '/issues/issue_cc_1/privateContact/reporter',
    expected: 'ALLOW',
  },
  {
    id: 'PRV-03',
    domain: 'privacy',
    title: 'Responsible verified leader can read private contact for covered issue',
    actor: 'responsible_leader',
    operation: 'get',
    path: '/issues/issue_cc_1/privateContact/reporter',
    expected: 'ALLOW',
  },
  {
    id: 'PRV-04',
    domain: 'privacy',
    title: 'Ordinary user or visitor cannot list likes subcollection to scrape voters',
    actor: 'ordinary_user',
    operation: 'list',
    path: '/issues/issue_cc_1/likes',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'PRV-05',
    domain: 'privacy',
    title: 'Visitor cannot list verifiedLeaders directory or leaderApplications',
    actor: 'visitor',
    operation: 'list',
    path: '/verifiedLeaders',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'PRV-06',
    domain: 'privacy',
    title: 'Ordinary user cannot forge or read contactAccessLogs',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/contactAccessLogs/log_fake',
    payload: { id: 'log_fake', issueId: 'issue_cc_1', leaderUid: 'ordinary_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'PRV-07',
    domain: 'privacy',
    title: 'Contact access audit logs cannot be modified or deleted even by admins',
    actor: 'global_admin',
    operation: 'delete',
    path: '/contactAccessLogs/log_1',
    expected: 'PERMISSION_DENIED',
  },

  // ---------- 5. Moderation & History ----------
  {
    id: 'MOD-01',
    domain: 'moderation',
    title: 'Moderation report with mismatched country or forged targetAuthorUid is denied',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/moderationReports/rep_forged',
    payload: {
      id: 'rep_forged',
      targetType: 'issue',
      issueId: 'issue_gh_1',
      country: 'Nigeria',
      targetAuthorUid: 'someone_else',
      status: 'pending',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'MOD-02',
    domain: 'moderation',
    title: 'Ordinary user cannot remove a comment or hide an issue via moderation fields',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/issues/issue_cc_1/comments/c1',
    payload: { removedByModeration: true, moderationReason: 'Fake moderation' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'MOD-03',
    domain: 'moderation',
    title: 'Ghana Country Admin cannot moderate a Nigeria moderationReport or Nigeria issue',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/moderationReports/rep_ng_1',
    payload: { status: 'dismissed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'MOD-04',
    domain: 'moderation',
    title: 'Moderation reports and comments cannot be deleted (audit history preserved)',
    actor: 'global_admin',
    operation: 'delete',
    path: '/moderationReports/rep_gh_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'MOD-05',
    domain: 'moderation',
    title: 'Global Admin can remove a flagged comment and hide an abusive report',
    actor: 'global_admin',
    operation: 'update',
    path: '/issues/issue_cc_1/comments/c1',
    payload: { removedByModeration: true, moderationReason: 'Abusive language' },
    expected: 'ALLOW',
  },

  // ---------- 6. User & Issue Management ----------
  {
    id: 'USR-01',
    domain: 'user_and_issue_management',
    title: 'User cannot self-assign leaderStatus=verified on profile creation or update',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/users/user_attacker',
    payload: { uid: 'user_attacker', leaderStatus: 'verified', leaderTier: 'national' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'USR-02',
    domain: 'user_and_issue_management',
    title: 'Shadow field rejected on issue creation',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/issues/issue_shadow',
    payload: { id: 'issue_shadow', hiddenByModeration: true, shadowFlag: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'USR-03',
    domain: 'user_and_issue_management',
    title: 'Non-reporter cannot attach or modify issue photoUrls',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { photoUrls: ['/api/uploads/hijack.jpg'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'USR-04',
    domain: 'user_and_issue_management',
    title: 'Reporter cannot remove existing photoUrls when appending new photos',
    actor: 'reporter',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { photoUrls: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'USR-05',
    domain: 'user_and_issue_management',
    title: 'Reporter can append additional photos after submitting a report (up to 8)',
    actor: 'reporter',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { photoUrls: ['/api/uploads/initial.jpg', '/api/uploads/extra.jpg'] },
    expected: 'ALLOW',
  },
  {
    id: 'USR-06',
    domain: 'user_and_issue_management',
    title: 'Reporter can delete their own report when not suspended; suspended reporter cannot',
    actor: 'reporter',
    operation: 'delete',
    path: '/issues/issue_cc_1',
    expected: 'ALLOW',
  },
  {
    id: 'USR-07',
    domain: 'user_and_issue_management',
    title: 'Suspended user cannot delete or create reports',
    actor: 'suspended_user',
    operation: 'delete',
    path: '/issues/issue_susp_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'USR-08',
    domain: 'user_and_issue_management',
    title: 'Oversized document ID (>128 chars) is rejected',
    actor: 'ordinary_user',
    operation: 'get',
    path: `/issues/${'a'.repeat(200)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'LAPP-01',
    domain: 'user_and_issue_management',
    title: 'Applicant cannot change country on an existing leader application',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/leaderApplications/lapp_more_info',
    payload: { country: 'Nigeria', status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'LAPP-02',
    domain: 'user_and_issue_management',
    title: 'Applicant cannot change tier on an existing leader application',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/leaderApplications/lapp_more_info',
    payload: { tier: 'national', status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'LAPP-03',
    domain: 'user_and_issue_management',
    title: 'Applicant can update title, area, evidenceSummary, and valid evidenceFileUrls on more_info application',
    actor: 'ordinary_user',
    operation: 'update',
    path: '/leaderApplications/lapp_more_info',
    payload: {
      leadershipTitle: 'Senior Assembly Member',
      areaOfResponsibility: 'Cape Coast',
      evidenceSummary: 'Updated gazette reference and letter.',
      evidenceFileUrls: ['/api/uploads/1733900001_doc1.pdf', '/api/uploads/1733900002_id.jpg'],
      status: 'pending',
    },
    expected: 'ALLOW',
  },
  {
    id: 'LAPP-04',
    domain: 'admin_authorization',
    title: 'Country Admin cannot review or approve their own leader application',
    actor: 'country_admin_gh',
    operation: 'update',
    path: '/leaderApplications/lapp_gh_admin_self',
    payload: { status: 'verified', reviewingAdminUid: 'gh_admin_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'URL-01',
    domain: 'user_and_issue_management',
    title: 'Issue photoUrls rejects non-HTTPS or unsafe path at non-zero index (photoUrls[1])',
    actor: 'reporter',
    operation: 'update',
    path: '/issues/issue_cc_1',
    payload: { photoUrls: ['/api/uploads/1733900001_valid.jpg', 'javascript:alert(1)'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'URL-02',
    domain: 'user_and_issue_management',
    title: 'Leader application evidenceFileUrls rejects unsafe URL at index > 0 (evidenceFileUrls[1])',
    actor: 'ordinary_user',
    operation: 'create',
    path: '/leaderApplications/lapp_bad_url',
    payload: {
      evidenceFileUrls: ['/api/uploads/1733900001_ok.pdf', 'http://insecure.example/evil.pdf'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'TIER-01',
    domain: 'privacy',
    title: 'Community leader can read private contact in assigned community but not neighboring community',
    actor: 'community_leader',
    operation: 'get',
    path: '/issues/issue_gh_abura/privateContact/reporter',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'TIER-02',
    domain: 'privacy',
    title: 'District leader can read private contact across communities within assigned district',
    actor: 'district_leader',
    operation: 'get',
    path: '/issues/issue_gh_abura/privateContact/reporter',
    expected: 'ALLOW',
  },
  {
    id: 'TIER-03',
    domain: 'privacy',
    title: 'Regional leader can read private contact within assigned region but not another region',
    actor: 'regional_leader',
    operation: 'get',
    path: '/issues/issue_gh_osu/privateContact/reporter',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'TIER-04',
    domain: 'privacy',
    title: 'National leader can read private contact across regions in assigned country but not another country',
    actor: 'national_leader',
    operation: 'get',
    path: '/issues/issue_ng_ikeja/privateContact/reporter',
    expected: 'PERMISSION_DENIED',
  },
];

// Keep original export name for backwards compatibility
export const DIRTY_DOZEN_TESTS = SECURITY_TEST_MATRIX;

interface RuleAssertion {
  name: string;
  pattern: RegExp;
}

const REQUIRED_RULE_INVARIANTS: RuleAssertion[] = [
  { name: 'Global default deny fallback', pattern: /match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/ },
  { name: 'Verified email requirement on signed-in helper', pattern: /function isAuthenticated\(\)[\s\S]*request\.auth != null;[\s\S]*function isSignedIn\(\)[\s\S]*isAuthenticated\(\) &&[\s\S]*request\.auth\.token\.email_verified == true/ },
  { name: 'Suspended user helper enforcement', pattern: /function isNotSuspended\(\)/ },
  { name: 'Country Admin scoped strictly to resource & request country on verifiedLeaders', pattern: /isAdmin\(resource\.data\.country\)\s*&&\s*isAdmin\(request\.resource\.data\.country\)/ },
  { name: 'Global Admin exclusive control over admins update/delete with field validation', pattern: /match \/admins\/\{uid\}[\s\S]*allow update: if isValidId\(uid\) && isAdmin\(''\)/ },
  { name: 'Country Admin invite acceptance enforces email match, pending status, non-suspended user, and atomic admins creation', pattern: /match \/adminInvites\/\{inviteId\}[\s\S]*isNotSuspended\(\)[\s\S]*!exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)[\s\S]*resource\.data\.status == 'pending'[\s\S]*getAfter\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)\.data\.assignedCountry == resource\.data\.assignedCountry/ },
  { name: 'Country Admin creation blocks non-country ALL/all assignments and enforces isValidAdminRecord', pattern: /function isValidAdminRecord\(d\)[\s\S]*d\.assignedCountry\.lower\(\) != 'all'/ },
  { name: 'isAdmin blocks suspended Country Admins and non-country ALL bypasses', pattern: /function isAdmin\(country\)[\s\S]*isNotSuspended\(\)[\s\S]*assignedCountry\.lower\(\) != 'all'/ },
  { name: 'Deterministic notification IDs & getAfter event verification', pattern: /notifId == 'conf_' \+ request\.resource\.data\.issueId/ },
  { name: 'Atomic !exists + existsAfter counter sync for confirmations', pattern: /!exists\(.*\/confirmations\/\$\(request\.auth\.uid\)\)[\s\S]*existsAfter\(.*\/confirmations\/\$\(request\.auth\.uid\)\)/ },
  { name: 'Private issue likes listing blocked for non-admins', pattern: /match \/issues\/\{issueId\}\/likes\/\{uid\}[\s\S]*allow list: if isSignedIn\(\) && resource\.data\.issueId == issueId &&[\s\S]*isAdmin\(/ },
  { name: 'Verified leaders reading restricted to signed-in accounts', pattern: /match \/verifiedLeaders\/\{uid\}[\s\S]*allow get: if isValidId\(uid\) && isSignedIn\(\)/ },
  { name: 'Immutable moderationReports history (delete denied)', pattern: /match \/moderationReports\/\{reportId\}[\s\S]*allow delete: if false;/ },
  { name: 'Immutable contactAccessLogs audit trail (update & delete denied)', pattern: /match \/contactAccessLogs\/\{logId\}[\s\S]*allow update, delete: if false;/ },
  { name: 'Append-only reporter photoUrls validation', pattern: /request\.resource\.data\.photoUrls\.hasAll\(resource\.data\.photoUrls\)/ },
  { name: 'All 8 photoUrls elements validated individually', pattern: /isValidPhotoUrls\(arr\)[\s\S]*isValidPhotoUrl\(arr\[0\]\)[\s\S]*isValidPhotoUrl\(arr\[7\]\)/ },
  { name: 'All 3 evidenceFileUrls elements validated individually', pattern: /isValidEvidenceFileUrls\(arr\)[\s\S]*isValidEvidenceUrl\(arr\[0\]\)[\s\S]*isValidEvidenceUrl\(arr\[2\]\)/ },
  { name: 'Leader application country and tier locked after initial submission', pattern: /match \/leaderApplications\/\{appId\}[\s\S]*request\.resource\.data\.country == resource\.data\.country[\s\S]*request\.resource\.data\.tier == resource\.data\.tier/ },
  { name: 'Applicant edits restricted to pending/more_info applications', pattern: /resource\.data\.status in \['pending', 'more_info'\]/ },
  { name: 'Country Admins blocked from reviewing own leader application', pattern: /isAdmin\(resource\.data\.country\)[\s\S]*\(isAdmin\(''\) \|\| request\.auth\.uid != resource\.data\.applicantUid\)/ },
  { name: 'Verified leader helper enforces non-suspended active status', pattern: /function isActiveVerifiedLeader[\s\S]*isSignedIn\(\) && isNotSuspended\(\)[\s\S]*verifiedLeaders/ },
  { name: 'Verified leader jurisdiction helper delegates to active non-suspended leader check', pattern: /function isLeaderForIssue[\s\S]*isActiveVerifiedLeader\(\)/ },
  { name: 'Reporter issue list access permitted for account anonymization query', pattern: /match \/issues\/\{issueId\}[\s\S]*allow list:[\s\S]*resource\.data\.reporterUid == request\.auth\.uid/ },
  { name: 'User profile validates optional avatarUrl with isValidPhotoUrl', pattern: /function isValidUserProfile\(d\)[\s\S]*isValidPhotoUrl\(d\.avatarUrl\)/ },
  { name: 'Issue comment validates optional authorAvatarUrl with isValidPhotoUrl', pattern: /function isValidComment\(d\)[\s\S]*isValidPhotoUrl\(d\.authorAvatarUrl\)/ },
  { name: 'Persistent mediaUploads forbids list/update/delete and enforces authenticated uploaderUid', pattern: /match \/mediaUploads\/\{mediaId\}[\s\S]*allow list: if false;[\s\S]*isValidMediaUpload\(request\.resource\.data\)[\s\S]*allow update, delete: if false;/ },
  { name: 'PII-free regionalRecipients enforces exact schema keys, normalized keys, and signed-in access', pattern: /match \/regionalRecipients\/\{uid\}[\s\S]*allow list: if isSignedIn\(\) && isNotSuspended\(\)[\s\S]*hasOnly\(\[\s*'uid', 'countryKey', 'regionKey', 'emailVerified', 'active', 'updatedAt'\s*\]\)[\s\S]*isValidRegionalRecipient\(request\.resource\.data\)/ },
  { name: 'issue_local notification rule allows active verified regionalRecipients matching country and region and blocks suspended or deleted accounts', pattern: /request\.resource\.data\.type == 'issue_local'[\s\S]*hiddenByModeration == false[\s\S]*get\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.resource\.data\.recipientUid\)\)\.data\.suspended == false[\s\S]*regionalRecipients\/\$\(request\.resource\.data\.recipientUid\)\)\.data\.countryKey ==[\s\S]*regionalRecipients\/\$\(request\.resource\.data\.recipientUid\)\)\.data\.regionKey ==/ },
];

export function verifySecurityRulesContract(): { passed: number; failed: string[] } {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  const failed: string[] = [];

  for (const inv of REQUIRED_RULE_INVARIANTS) {
    if (!inv.pattern.test(rulesText)) {
      failed.push(`Missing invariant: ${inv.name}`);
    }
  }

  return {
    passed: REQUIRED_RULE_INVARIANTS.length - failed.length,
    failed,
  };
}

// Direct CLI execution guard (`npx tsx firestore.rules.test.ts`)
const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.endsWith('firestore.rules.test.ts'));

if (isCliEntry) {
  const result = verifySecurityRulesContract();
  console.log(`ECHO Security Rules Contract Matrix: ${SECURITY_TEST_MATRIX.length} role/domain test scenarios defined.`);
  console.log(`Static Rule Invariant Verification: ${result.passed}/${REQUIRED_RULE_INVARIANTS.length} passed.`);
  if (result.failed.length > 0) {
    for (const msg of result.failed) {
      console.error(`FAIL: ${msg}`);
    }
    process.exit(1);
  }
}
