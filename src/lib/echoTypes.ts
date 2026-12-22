import type {Timestamp} from 'firebase/firestore';

export const GLOBAL_ADMIN_EMAIL = 'ainooj70@gmail.com';

export const ISSUE_CATEGORIES = [
  'Roads & Bridges',
  'Drainage & Flooding',
  'Streetlights & Public Lighting',
  'Water & Sanitation',
  'Waste & Environmental Hazards',
  'Public Facilities & Safety',
  'Other Community Issue',
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const CATEGORY_HELPERS: Record<IssueCategory, string> = {
  'Roads & Bridges': 'Potholes, washed-out roads, broken culverts, damaged pedestrian bridges',
  'Drainage & Flooding': 'Blocked storm drains, overflowing gutters, persistent street flooding',
  'Streetlights & Public Lighting': 'Unlit poles, exposed wiring, dark public walkways or junctions',
  'Water & Sanitation': 'Burst public mains, broken standpipes/boreholes, damaged public toilets',
  'Waste & Environmental Hazards': 'Overflowing public bins, illegal roadside dumping, fallen trees',
  'Public Facilities & Safety': 'Open manholes, damaged public markets, unsafe parks or civic buildings',
  'Other Community Issue': 'Public-space problems only (no private or household repair requests)',
};

export const ESCALATION_TIERS = ['community', 'district', 'regional', 'national'] as const;
export type EscalationTier = (typeof ESCALATION_TIERS)[number];

export const TIER_LABELS: Record<EscalationTier, string> = {
  community: 'Community / Electoral Area',
  district: 'District / Municipality',
  regional: 'Regional / State',
  national: 'National',
};

export const FLAG_REASONS = [
  'False or Misleading Information',
  'Duplicate Report',
  'Abusive or Offensive Content',
  'Off-Topic / Private Household Issue',
  'Spam',
] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

export const COMMENT_FLAG_REASONS = [
  'Abusive or Offensive Content',
  'Harassment or Threats',
  'False or Misleading Information',
  'Spam or Promotional Content',
  'Off-Topic Content',
] as const;
export type CommentFlagReason = (typeof COMMENT_FLAG_REASONS)[number];

export const LIMITS = {
  MAX_PHOTOS: 8,
  MAX_EVIDENCE_FILES: 3,
  MAX_DAILY_REPORTS: 3,
  RESOLVED_MAP_DAYS: 3,
  ESCALATION_WAIT_DAYS: 14,
  ESCALATION_MIN_CONFIRMATIONS: 5,
  MAX_TITLE_LEN: 140,
  MIN_TITLE_LEN: 3,
  MAX_DESC_LEN: 2000,
  MIN_DESC_LEN: 10,
  MAX_NAME_LEN: 100,
  MAX_AREA_LEN: 120,
  MAX_COUNTRY_LEN: 80,
  MAX_REGION_LEN: 100,
  MAX_PHONE_LEN: 24,
  MIN_PHONE_LEN: 6,
  MAX_NOTE_LEN: 300,
  MAX_REASON_LEN: 500,
  MAX_COMMENT_LEN: 1000,
} as const;

export type LeaderStatus =
  | 'none'
  | 'pending'
  | 'verified'
  | 'more_info'
  | 'not_verified'
  | 'revoked';

export type LeaderTier = 'none' | EscalationTier;
export type PhoneStatus = 'unverified' | 'unreachable_flagged';

export interface UserProfile {
  uid: string;
  fullName: string;
  country: string;
  region: string;
  district: string;
  preferredCommunity: string;
  preferredLat: number;
  preferredLng: number;
  leaderStatus: LeaderStatus;
  leaderTier: LeaderTier;
  leaderTitle?: string;
  leaderCountry?: string;
  leaderArea?: string;
  leaderInstitution?: string;
  avatarUrl?: string | null;
  phoneStatus: PhoneStatus;
  suspended: boolean;
  dailyReportDate?: string;
  dailyReportCount?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserPrivateContact {
  uid: string;
  telephone: string;
  country: string;
  phoneStatus: PhoneStatus;
  updatedAt: Timestamp;
}

export interface CommunityIssue {
  id: string;
  reporterUid: string;
  reporterName: string;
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
  status: 'unresolved' | 'resolved';
  escalationTier: EscalationTier;
  escalationReason?: string;
  escalatedAt?: Timestamp | null;
  confirmationCount: number;
  flagCount: number;
  hiddenByModeration: boolean;
  lastWeeklyPromptAt?: Timestamp | null;
  weeklyUnansweredCount: number;
  likeCount?: number;
  commentCount?: number;
  lastCommentId?: string;
  moderationStatus?: 'none' | 'under_review' | 'action_taken' | 'dismissed';
  moderationNote?: string;
  moderatedByUid?: string;
  moderatedAt?: Timestamp | null;
  resolvedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface IssuePrivateContact {
  issueId: string;
  reporterUid: string;
  telephone: string;
  country: string;
  region: string;
  district: string;
  community: string;
  phoneStatus: PhoneStatus;
  updatedAt: Timestamp;
}

export interface IssueConfirmation {
  uid: string;
  issueId: string;
  userName: string;
  note?: string;
  createdAt: Timestamp;
}

export interface IssueLike {
  uid: string;
  issueId: string;
  userName: string;
  createdAt: Timestamp;
}

export interface IssueComment {
  id: string;
  issueId: string;
  authorUid: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  body: string;
  parentCommentId?: string | null;
  replyToAuthorName?: string;
  likeCount: number;
  flagCount: number;
  removedByModeration: boolean;
  moderationReason?: string;
  moderatedByUid?: string;
  moderatedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CommentLike {
  uid: string;
  issueId: string;
  commentId: string;
  createdAt: Timestamp;
}

export interface CommentFlag {
  uid: string;
  issueId: string;
  commentId: string;
  country: string;
  reason: CommentFlagReason;
  details?: string;
  createdAt: Timestamp;
}

export interface ModerationReport {
  id: string;
  targetType: 'issue' | 'comment';
  issueId: string;
  issueTitle: string;
  commentId?: string | null;
  commentExcerpt?: string;
  targetAuthorUid: string;
  targetAuthorName: string;
  country: string;
  reporterUid: string;
  reporterName: string;
  reason: string;
  details?: string;
  status: 'pending' | 'under_review' | 'removed' | 'hidden' | 'restored' | 'dismissed';
  reviewedByUid?: string;
  reviewedByName?: string;
  moderationNote?: string;
  reviewedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LeaderApplication {
  id: string;
  applicantUid: string;
  applicantName: string;
  leadershipTitle: string;
  tier: EscalationTier;
  country: string;
  areaOfResponsibility: string;
  institution?: string;
  evidenceSummary: string;
  evidenceFileUrls: string[];
  status: 'pending' | 'verified' | 'more_info' | 'not_verified' | 'revoked';
  reviewingAdminUid?: string;
  reviewingAdminName?: string;
  reviewNote?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VerifiedLeaderDirectory {
  uid: string;
  displayName: string;
  leadershipTitle: string;
  tier: EscalationTier;
  country: string;
  areaOfResponsibility: string;
  institution?: string;
  active: boolean;
  verifiedByUid: string;
  updatedAt: Timestamp;
}

export interface AdminRecord {
  uid: string;
  email: string;
  name: string;
  role: 'global_admin' | 'country_admin';
  assignedCountry: string;
  active: boolean;
  appointedByUid: string;
  inviteId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AdminInvite {
  id: string;
  email: string;
  name: string;
  role: 'country_admin';
  assignedCountry: string;
  status: 'pending' | 'accepted' | 'revoked';
  invitedByUid: string;
  acceptedByUid?: string;
  acceptedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  type:
    | 'weekly_check'
    | 'issue_local'
    | 'issue_escalated'
    | 'issue_confirmed'
    | 'issue_resolved'
    | 'issue_comment'
    | 'comment_reply'
    | 'moderation_action'
    | 'leader_verification'
    | 'admin_invite'
    | 'phone_flagged'
    | 'system';
  title: string;
  body: string;
  issueId?: string;
  commentId?: string;
  parentCommentId?: string;
  read: boolean;
  actionTaken?: string;
  createdAt: Timestamp;
}

export interface ContactAccessLog {
  id: string;
  issueId: string;
  leaderUid: string;
  leaderName: string;
  country: string;
  accessedAt: Timestamp;
}

export interface UserPushSubscription {
  id: string;
  uid: string;
  deviceLabel: string;
  endpointOrigin: string;
  enabled: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RegionalRecipientDirectory {
  uid: string;
  countryKey: string;
  regionKey: string;
  emailVerified: boolean;
  active: boolean;
  updatedAt: Timestamp;
}


