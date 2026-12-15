# ECHO Security Specification

## 1. Core Data & Authorization Invariants

1. **Administrative Authorization & Country Isolation:**
   - Only the Global Admin (`ainooj70@gmail.com` or active `role == 'global_admin'`) can create Country Admin invitations (`adminInvites`), revoke pending invitations, or update (`active`, `role`, `assignedCountry`, `name`), suspend (`active: false`), reactivate (`active: true`), or remove Country Admins (`admins`), supporting multiple Country Admins per country.
   - An invitation (`status == 'pending'`) grants zero admin privileges. A user becomes a Country Admin (`admins/{uid}`) only when non-suspended, authenticated with a verified email matching the pending invitation, and atomically transitioning `adminInvites/{inviteId}` (`status: 'accepted'`, `acceptedByUid`, `acceptedAt`) alongside creating `admins/{uid}` (`role: 'country_admin'`, `active: true`, matching `assignedCountry`, `appointedByUid`, and `inviteId`) while `!exists(/admins/{uid})`.
   - Country Admins cannot create/modify/revoke invitations or admin records, cannot appoint other admins or self-promote, cannot bypass suspension (`isNotSuspended()` + `active == true`), and cannot hold non-country assignments (`assignedCountry.lower() != 'all'`).
   - Country Admins are strictly bound to their `assignedCountry`. On every read (`get`/`list`) and write (`create`/`update`/`delete`) to `users`, `issues`, `comments`, `flags`, `moderationReports`, `leaderApplications`, `verifiedLeaders`, `notifications`, and `contactAccessLogs`, both existing (`resource.data.country`) and updated (`request.resource.data.country`) records must match the Country Admin's `assignedCountry`.
   - Country Admins cannot mutate user `suspended` flags or `fullName`, cannot approve their own leader applications, and cannot create or modify records in other countries.

2. **Notification Integrity & Anti-Spoofing:**
   - Users can read, mark read/unread, respond to weekly check-ins, and delete only notifications where `recipientUid == request.auth.uid` (or Global Admin).
   - Creation enforces `read == false`, no `actionTaken` field, valid `title`/`body` lengths, `createdAt == request.time`, and strict event-triggered verification:
     - `issue_local` & `issue_escalated`: deterministic ID (`loc_*` / `esc_*`), non-suspended issue reporter/escalator, verified active target leader in the same country/tier.
     - `issue_confirmed`: deterministic ID (`conf_{issueId}_{uid}`), atomic `getAfter` confirmation creation.
     - `issue_resolved`: deterministic ID (`res_{issueId}_{uid}`), issue reporter, resolved issue, recipient actually confirmed the issue.
     - `issue_comment` & `comment_reply`: deterministic ID (`cmt_*` / `rep_*`), atomic `getAfter` comment creation, recipient is the issue reporter or parent comment author.
     - `phone_flagged`: active non-suspended verified leader with atomic `getAfter` `unreachable_flagged` update on `privateContact/reporter`.
     - `moderation_action` (for Country Admins): scoped to issues/comments belonging to the admin's assigned country.
     - `leader_verification` (for Country Admins): scoped atomically via `getAfter(/users/{recipientUid})` to `leaderCountry == admin.assignedCountry`.

3. **Community Interactions & Counter Synchronization:**
   - Issue confirmations, issue likes, comment likes, issue flags, comment flags, and comments require a verified-email signed-in account and `!suspended` (`isNotSuspended()`). Visitors cannot write any interaction.
   - Parent counters (`confirmationCount`, `likeCount`, `flagCount`, `commentCount`) can only increment by `1` when the corresponding subcollection doc (`confirmations/{uid}`, `likes/{uid}`, `flags/{uid}`, `comments/{commentId}`) did not exist before (`!exists`) and exists atomically after (`existsAfter`), and can only decrement by `1` when a like doc existed before (`exists`) and does not exist after (`!existsAfter`) or an admin moderates a comment.
   - Duplicate confirmations, likes, and flags are blocked both by deterministic `{uid}` document IDs and missing `allow update` rules.

4. **Privacy, PII Protection & Audit Logs:**
   - Telephone numbers live exclusively inside `/users/{uid}/private/contact` (owner-only) and `/issues/{issueId}/privateContact/reporter` (readable only by the original reporter, active non-suspended verified leaders, or admins for that country).
   - `contactAccessLogs` are append-only (`update`/`delete` denied), readable only by matching Country Admins and Global Admin, and require an active non-suspended verified leader (`isActiveVerifiedLeader()`) against an existing issue.
   - Issue and comment `likes` subcollections are not publicly listable; users can only check their own `likes/{uid}` record (`get`), while country/global admins can audit `likes`.
   - `verifiedLeaders` documents require a verified signed-in account to read (`get`/`list`), blocking anonymous scraping.

5. **Moderation & Immutable History:**
   - `moderationReports` verify at creation that the referenced `issueId` (and `commentId`, if targeting a comment) exists, has `country` matching the parent issue, has `targetAuthorUid` matching the real author, and is paired atomically with a subcollection `flags/{uid}` write.
   - Only active Global Admin or matching Country Admin may update `moderationReports` (`status`, `reviewedByUid == request.auth.uid`, `reviewedByName`, `moderationNote`, `reviewedAt == request.time`, `updatedAt == request.time`), hide/restore issues, or mark comments `removedByModeration == true`.
   - `moderationReports` and `comments` cannot be deleted (`allow delete: if false`), preserving moderation history. Comments marked `removedByModeration: true` are hidden from public `get` and `list`.

6. **User, Issue & Leader Application Integrity:**
   - Strict schema `hasAll`/`hasOnly` keys and field-type bounds apply to `users`, `issues`, `comments`, `leaderApplications`, `moderationReports`, `admins`, `adminInvites`, `notifications`, and `contactAccessLogs`.
   - Non-admin users cannot alter `suspended`, `leaderStatus: 'verified'`, `reporterUid`, `country`, `region`, `district`, `community`, `category`, `lat`, `lng`, `moderationStatus`, or `hiddenByModeration`.
   - Regular onboarding (`users` `create`) cannot pre-seed optional leader fields or `dailyReportDate`/`dailyReportCount`, and `dailyReportDate` is constrained to `YYYY-MM-DD` format with `dailyReportCount <= 3`.
   - Reporters retain the ability to attach additional `photoUrls` post-submission (`photoUrls.hasAll(resource.data.photoUrls)`, strictly growing up to 8 URLs), mark their issue `resolved` (`resolvedAt == request.time`), respond to weekly check-ins, or delete their own non-suspended report.
   - **URL Array Validation:** Every single element in `photoUrls` (indices `0..7`, max 8, max 500 chars) and `evidenceFileUrls` (indices `0..2`, max 3, max 500 chars) is individually validated on both creation and update against strict `/api/uploads/<safe-filename>.<ext>` or `https://` URL patterns.
   - **Leader Application Protection:** After initial creation, neither `country` nor `tier` can be changed on `leaderApplications` updates; applicants can only edit allowed fields (`leadershipTitle`, `areaOfResponsibility`, `institution`, `evidenceSummary`, `evidenceFileUrls`, `status`, `updatedAt`) when the application is `pending` or `more_info`, while Country Admins cannot review or approve their own applications or create their own `verifiedLeaders` entries.
   - **Verified Leader Suspension Check:** `isActiveVerifiedLeader` (and `isLeaderForIssue`) enforces `isNotSuspended()` so suspended accounts lose private contact access even before directory deactivation completes.

## 2. Adversarial Security Matrix Summary
- Tested across **6 actor roles**: `Global Admin`, `Country Admin` (multiple per country), `Verified Leader` (`community`, `district`, `regional`, `national`), `Registered User` (Reporter / Peer), `Suspended User`, and `Visitor` (Guest + Unverified Email).
- Includes both a static invariant contract suite (`firestore.rules.test.ts`) and a full Firebase Emulator Suite test script (`firestore.rules.emulator.mjs`).

