import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {CheckCircle, Eye, EyeOff, MessageSquareWarning, ShieldCheck, Trash2, UserPlus} from 'lucide-react';
import {
  type AdminInvite,
  type AdminRecord,
  type CommunityIssue,
  type ContactAccessLog,
  GLOBAL_ADMIN_EMAIL,
  type LeaderApplication,
  LIMITS,
  type ModerationReport,
  TIER_LABELS,
  type UserProfile,
} from '../lib/echoTypes';
import {formatShortDate} from '../lib/echoLogic';
import {
  claimApplicationForReview,
  deleteCommunityIssue,
  dismissModerationReport,
  fetchContactAccessLogs,
  inviteCountryAdmin,
  moderateIssueReport,
  moderateRemoveComment,
  removeAdminOrInvite,
  reviewLeaderApplication,
  revokeAdminInvite,
  seedCompetitionDemoData,
  setCountryAdminActive,
} from '../lib/echoService';
import {formatAuthOrFirestoreError} from '../lib/firebase';
import {WORLD_COUNTRIES} from '../lib/locations';

interface AdminVerificationViewProps {
  currentUser: UserProfile;
  adminRecord: AdminRecord;
  applications: LeaderApplication[];
  issues: CommunityIssue[];
  hiddenIssues?: CommunityIssue[];
  moderationReports?: ModerationReport[];
  adminsList: AdminRecord[];
  invitesList: AdminInvite[];
  onRefresh: () => void;
  onSelectIssue: (issue: CommunityIssue) => void;
}

export function AdminVerificationView({
  currentUser,
  adminRecord,
  applications,
  issues,
  hiddenIssues = [],
  moderationReports = [],
  adminsList,
  invitesList,
  onRefresh,
  onSelectIssue,
}: AdminVerificationViewProps) {
  const isGlobal = adminRecord.role === 'global_admin';
  const [activeTab, setActiveTab] = useState<'applications' | 'moderation' | 'audit' | 'teams'>(
    'applications',
  );
  const [demoCountryScope, setDemoCountryScope] = useState<'ALL' | 'Ghana' | 'Nigeria'>(
    isGlobal ? 'ALL' : (adminRecord.assignedCountry as 'Ghana' | 'Nigeria'),
  );

  const effectiveCountry = isGlobal ? demoCountryScope : adminRecord.assignedCountry;

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [modNotes, setModNotes] = useState<Record<string, string>>({});
  const [confirmDeleteIssueId, setConfirmDeleteIssueId] = useState<string | null>(null);
  const [showModHistory, setShowModHistory] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Team appointment state (Global Admin only)
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteCountry, setInviteCountry] = useState('Ghana');

  const [auditLogs, setAuditLogs] = useState<ContactAccessLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    let cancelled = false;
    setLoadingLogs(true);
    fetchContactAccessLogs(effectiveCountry)
      .then((logs) => {
        if (!cancelled) setAuditLogs(logs);
      })
      .catch(() => {
        if (!cancelled) setAuditLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLogs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, effectiveCountry]);

  const inCountryScope = (country: string) =>
    effectiveCountry === 'ALL' || country.toLowerCase() === effectiveCountry.toLowerCase();

  const allIssuesById = useMemo(() => {
    const map = new Map<string, CommunityIssue>();
    for (const iss of issues) map.set(iss.id, iss);
    for (const iss of hiddenIssues) map.set(iss.id, iss);
    return map;
  }, [issues, hiddenIssues]);

  const scopedApps = applications.filter((app) => inCountryScope(app.country));

  const scopedReports = moderationReports.filter((rep) => inCountryScope(rep.country));
  const commentReports = scopedReports.filter((rep) => rep.targetType === 'comment');
  const activeCommentReports = commentReports.filter(
    (rep) => rep.status === 'pending' || rep.status === 'under_review',
  );
  const resolvedCommentReports = commentReports.filter(
    (rep) => rep.status !== 'pending' && rep.status !== 'under_review',
  );

  const issueReports = scopedReports.filter((rep) => rep.targetType === 'issue');
  const activeIssueReportsByIssueId = useMemo(() => {
    const map = new Map<string, ModerationReport[]>();
    for (const rep of issueReports) {
      const list = map.get(rep.issueId) || [];
      list.push(rep);
      map.set(rep.issueId, list);
    }
    return map;
  }, [issueReports]);

  const moderationIssues = useMemo(() => {
    const list: CommunityIssue[] = [];
    for (const iss of allIssuesById.values()) {
      if (!inCountryScope(iss.country)) continue;
      const hasReports = activeIssueReportsByIssueId.has(iss.id);
      if (
        iss.flagCount > 0 ||
        iss.hiddenByModeration ||
        iss.moderationStatus === 'under_review' ||
        hasReports
      ) {
        list.push(iss);
      }
    }
    return list;
  }, [allIssuesById, activeIssueReportsByIssueId, effectiveCountry]);

  const pendingModerationCount =
    activeCommentReports.length +
    moderationIssues.filter((iss) => {
      const reps = activeIssueReportsByIssueId.get(iss.id) || [];
      const hasPendingRep = reps.some(
        (r) => r.status === 'pending' || r.status === 'under_review',
      );
      return hasPendingRep || iss.moderationStatus === 'under_review' || iss.hiddenByModeration;
    }).length;

  const handleDecision = async (
    app: LeaderApplication,
    decision: 'verified' | 'more_info' | 'not_verified' | 'revoked',
  ) => {
    const note = (reviewNotes[app.id] || '').trim();
    if ((decision === 'more_info' || decision === 'not_verified' || decision === 'revoked') && !note) {
      setErrorMessage('Please enter a brief review note explaining your human verification decision.');
      return;
    }

    setBusyId(app.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await reviewLeaderApplication({
        application: app,
        decision,
        reviewNote: note,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
      });
      setStatusMessage(`Application for ${app.applicantName} updated to ${decision.replace('_', ' ')}.`);
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Review action failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveCommentReport = async (rep: ModerationReport) => {
    if (!rep.commentId) return;
    const note = (modNotes[rep.id] || '').trim();
    if (!note) {
      setErrorMessage('Please enter a moderation reason before removing the comment.');
      return;
    }
    setBusyId(rep.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await moderateRemoveComment({
        issueId: rep.issueId,
        issueTitle: rep.issueTitle,
        country: rep.country,
        commentId: rep.commentId,
        commentAuthorUid: rep.targetAuthorUid,
        moderationReason: note,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        reportId: rep.id,
      });
      setStatusMessage(
        `Comment by ${rep.targetAuthorName} removed from public view and author notified.`,
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not remove comment.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissReport = async (rep: ModerationReport) => {
    const note = (modNotes[rep.id] || '').trim();
    setBusyId(rep.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await dismissModerationReport({
        reportId: rep.id,
        moderationNote: note || undefined,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
      });
      setStatusMessage('Moderation report dismissed.');
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not dismiss report.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateIssue = async (
    issue: CommunityIssue,
    action: 'under_review' | 'hide' | 'restore' | 'dismiss',
    primaryReportId?: string,
  ) => {
    const note = (modNotes[issue.id] || '').trim();
    if ((action === 'hide' || action === 'under_review') && !note) {
      setErrorMessage('Please enter a moderation reason or internal review note.');
      return;
    }
    setBusyId(issue.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await moderateIssueReport({
        issue,
        action,
        moderationNote: note,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        reportId: primaryReportId,
      });
      setStatusMessage(
        action === 'hide'
          ? `Report "${issue.title}" hidden from map and reporter notified.`
          : action === 'restore'
            ? `Report "${issue.title}" restored to public map.`
            : action === 'under_review'
              ? `Report "${issue.title}" marked Under Review internally.`
              : `Flags dismissed for "${issue.title}".`,
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Moderation action failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteIssueModeration = async (issue: CommunityIssue) => {
    setBusyId(issue.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await deleteCommunityIssue(issue.id);
      setConfirmDeleteIssueId(null);
      setStatusMessage(`Report "${issue.title}" permanently deleted from map and database.`);
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not delete report.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAppointAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!isGlobal) return;
    setErrorMessage(null);
    setStatusMessage(null);

    const normalizedEmail = inviteEmail.trim().toLowerCase();
    const trimmedCountry = inviteCountry.trim();
    if (!trimmedCountry || trimmedCountry.length < 2 || trimmedCountry.toLowerCase() === 'all') {
      setErrorMessage('Please specify a valid assigned country (cannot be ALL).');
      return;
    }
    if (normalizedEmail === GLOBAL_ADMIN_EMAIL.toLowerCase()) {
      setErrorMessage('The Global Administrator account cannot be invited as a Country Administrator.');
      return;
    }
    const existingAdmin = adminsList.find((adm) => adm.email.toLowerCase() === normalizedEmail);
    if (existingAdmin) {
      setErrorMessage(
        existingAdmin.active
          ? `${existingAdmin.email} is already an active administrator (${existingAdmin.assignedCountry}).`
          : `${existingAdmin.email} already has a suspended Country Admin record. Use Reactivate or Remove below.`,
      );
      return;
    }
    const existingPending = invitesList.find(
      (inv) => inv.email.toLowerCase() === normalizedEmail && inv.status === 'pending',
    );
    if (existingPending) {
      setErrorMessage(
        `A pending invitation already exists for ${existingPending.email} (${existingPending.assignedCountry}). Revoke it first to send a new one.`,
      );
      return;
    }

    setBusyId('appoint');
    try {
      await inviteCountryAdmin({
        email: normalizedEmail,
        name: inviteName,
        assignedCountry: trimmedCountry,
        invitedByUid: currentUser.uid,
      });
      setInviteName('');
      setInviteEmail('');
      setStatusMessage(
        `Country Verification Administrator invitation created for ${trimmedCountry}. When ${normalizedEmail} signs in to ECHO, they can accept their role in Notifications.`,
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not create invitation.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCountryAdminActive = async (adm: AdminRecord) => {
    if (!isGlobal || adm.role === 'global_admin') return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyId(adm.uid);
    try {
      const nextActive = !adm.active;
      await setCountryAdminActive(adm.uid, nextActive);
      setStatusMessage(
        nextActive
          ? `Reactivated Country Admin ${adm.name} (${adm.assignedCountry}).`
          : `Suspended Country Admin ${adm.name} (${adm.assignedCountry}).`,
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not update administrator status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveCountryAdmin = async (adm: AdminRecord) => {
    if (!isGlobal || adm.role === 'global_admin') return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyId(adm.uid);
    try {
      await removeAdminOrInvite('admin', adm.uid);
      setStatusMessage(`Removed Country Admin ${adm.name} (${adm.assignedCountry}).`);
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not remove administrator.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeOrRemoveInvite = async (inv: AdminInvite) => {
    if (!isGlobal) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyId(inv.id);
    try {
      if (inv.status === 'pending') {
        await revokeAdminInvite(inv.id);
        setStatusMessage(`Revoked pending Country Admin invitation for ${inv.email}.`);
      } else {
        await removeAdminOrInvite('invite', inv.id);
        setStatusMessage(`Removed invitation record for ${inv.email}.`);
      }
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Could not update invitation.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedDemo = async () => {
    if (!isGlobal) return;
    setBusyId('seed');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const count = await seedCompetitionDemoData(currentUser.uid);
      setStatusMessage(
        count > 0
          ? `Loaded ${count} demonstration issues (Ghana, Nigeria, UK) plus sample Ghana & Nigeria leader verification applications.`
          : 'Demonstration records already exist in the database.',
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(formatAuthOrFirestoreError(err, 'Demo seeding failed.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            {isGlobal
              ? 'Global Verification & Moderation'
              : `${adminRecord.assignedCountry} Verification & Moderation`}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Human-only verification of community leaders, moderation of reported issues and comments, and contact privacy auditing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGlobal && (
            <>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b162c] border border-slate-200/80 dark:border-[#1e3358] rounded-xl">
                {(['ALL', 'Ghana', 'Nigeria'] as const).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setDemoCountryScope(scope)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                      demoCountryScope === scope
                        ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {scope === 'ALL' ? 'All Countries' : `${scope} View`}
                  </button>
                ))}
              </div>
              {issues.length === 0 && (
                <button
                  type="button"
                  disabled={busyId === 'seed'}
                  onClick={handleSeedDemo}
                  className="px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {busyId === 'seed' ? 'Loading Demo...' : 'Load Demo Data'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b162c] border border-slate-200/80 dark:border-[#1e3358] rounded-xl w-fit overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('applications')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            activeTab === 'applications'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Leader Applications (<span className="font-mono-tabular">{scopedApps.length}</span>)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            activeTab === 'moderation'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Moderation Queue (<span className="font-mono-tabular">{pendingModerationCount}</span>)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            activeTab === 'audit'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Contact Access Log
        </button>
        {isGlobal && (
          <button
            type="button"
            onClick={() => setActiveTab('teams')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              activeTab === 'teams'
                ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Manage Verification Teams
          </button>
        )}
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
          {errorMessage}
        </div>
      )}

      {/* Tab 1: Human Leader Verification Queue */}
      {activeTab === 'applications' && (
        <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
          {scopedApps.length === 0 ? (
            <div className="p-10 text-center space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No leader applications in this country scope
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submitted applications for human verification appear here.
              </p>
            </div>
          ) : (
            scopedApps.map((app) => (
              <div key={app.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {app.status === 'verified'
                          ? 'Verified'
                          : app.status === 'more_info'
                            ? 'More Information Required'
                            : app.status === 'not_verified'
                              ? 'Not Verified'
                              : app.status === 'revoked'
                                ? 'Revoked'
                                : 'Pending Human Review'}
                      </span>{' '}
                      · {app.country} · {TIER_LABELS[app.tier]} · Submitted{' '}
                      <span className="font-mono-tabular">{formatShortDate(app.createdAt)}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {app.applicantName} — {app.leadershipTitle}
                    </h3>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      Responsibility area:{' '}
                      <span className="font-medium">{app.areaOfResponsibility}</span>
                      {app.institution ? ` · Institution: ${app.institution}` : ''}
                    </div>
                  </div>

                  {app.reviewingAdminName ? (
                    <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      In review by {app.reviewingAdminName}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        claimApplicationForReview(app.id, currentUser.uid, currentUser.fullName).then(
                          onRefresh,
                        )
                      }
                      className="min-h-[36px] text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] px-3 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] self-start whitespace-nowrap shrink-0"
                    >
                      Claim Review
                    </button>
                  )}
                </div>

                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] rounded-xl p-3.5 space-y-2">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Supporting evidence:{' '}
                    </span>
                    {app.evidenceSummary}
                  </div>
                  {app.evidenceFileUrls.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      {app.evidenceFileUrls.map((url, idx) => (
                        <a
                          key={`${url}-${idx}`}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-blue-700 dark:text-sky-400 underline"
                        >
                          Inspect Evidence File {idx + 1}
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <input
                    type="text"
                    maxLength={500}
                    value={reviewNotes[app.id] ?? app.reviewNote ?? ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({...prev, [app.id]: e.target.value}))
                    }
                    placeholder="Reviewer note (required for More Info / Not Verified / Revoke)"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === app.id}
                      onClick={() => handleDecision(app, 'verified')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg disabled:opacity-50"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={busyId === app.id}
                      onClick={() => handleDecision(app, 'more_info')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-[#11203d] border border-slate-300 dark:border-[#2a436e] hover:bg-slate-50 dark:hover:bg-[#172a50] rounded-lg disabled:opacity-50"
                    >
                      More Info
                    </button>
                    <button
                      type="button"
                      disabled={busyId === app.id}
                      onClick={() => handleDecision(app, 'not_verified')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 bg-white dark:bg-[#11203d] border border-red-200 dark:border-red-900/80 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg disabled:opacity-50"
                    >
                      Not Verified
                    </button>
                    {app.status === 'verified' && (
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => handleDecision(app, 'revoked')}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Comment & Issue Moderation Queue */}
      {activeTab === 'moderation' && (
        <div className="space-y-6">
          {/* Section A: Reported Comments */}
          <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareWarning className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Reported Comments (
                  <span className="font-mono-tabular">{activeCommentReports.length}</span> pending)
                </h2>
              </div>
              {resolvedCommentReports.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowModHistory((v) => !v)}
                  className="text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline"
                >
                  {showModHistory
                    ? 'Hide past actions'
                    : `Show moderation log (${resolvedCommentReports.length})`}
                </button>
              )}
            </div>

            {activeCommentReports.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  No pending comment reports
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Community-reported comments appear here for review and removal.
                </p>
              </div>
            ) : (
              activeCommentReports.map((rep) => {
                const parentIssue = allIssuesById.get(rep.issueId);
                return (
                  <div key={rep.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-red-700 dark:text-red-400">
                            {rep.reason}
                          </span>{' '}
                          · {rep.country} · Reported by {rep.reporterName} ·{' '}
                          <span className="font-mono-tabular">{formatShortDate(rep.createdAt)}</span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          Comment by {rep.targetAuthorName} on &ldquo;{rep.issueTitle}&rdquo;
                        </div>
                      </div>
                      {parentIssue && (
                        <button
                          type="button"
                          onClick={() => onSelectIssue(parentIssue)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] shrink-0 self-start"
                        >
                          Inspect Issue
                        </button>
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] text-xs text-slate-800 dark:text-slate-200 space-y-1">
                      <div className="font-medium text-slate-600 dark:text-slate-400">
                        Comment excerpt:
                      </div>
                      <p className="whitespace-pre-line">{rep.commentExcerpt || '(No excerpt)'}</p>
                      {rep.details && (
                        <p className="text-slate-500 dark:text-slate-400 pt-1">
                          Reporter note: {rep.details}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <input
                        type="text"
                        maxLength={LIMITS.MAX_REASON_LEN}
                        value={modNotes[rep.id] || ''}
                        onChange={(e) =>
                          setModNotes((prev) => ({...prev, [rep.id]: e.target.value}))
                        }
                        placeholder="Moderation reason (required to remove comment & notify author)"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => handleRemoveCommentReport(rep)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                        >
                          Remove Comment
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => handleDismissReport(rep)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {showModHistory && resolvedCommentReports.length > 0 && (
              <div className="p-5 bg-slate-50/70 dark:bg-[#081124] space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recorded Comment Moderation Actions
                </div>
                {resolvedCommentReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="text-xs text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-1.5 border-b border-slate-200/70 dark:border-[#1e3358] last:border-b-0"
                  >
                    <span>
                      <span className="font-semibold text-slate-900 dark:text-white uppercase">
                        {rep.status}
                      </span>{' '}
                      · Comment by {rep.targetAuthorName} ({rep.reason})
                      {rep.moderationNote ? ` — "${rep.moderationNote}"` : ''}
                    </span>
                    <span className="font-mono-tabular shrink-0">
                      {rep.reviewedByName || 'Admin'} ·{' '}
                      {formatShortDate(rep.reviewedAt || rep.updatedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section B: Reported Community Issues */}
          <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
            <div className="px-5 py-4 space-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Reported Community Issues &amp; Visibility (
                <span className="font-mono-tabular">{moderationIssues.length}</span>)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                &ldquo;Under Review&rdquo; is an internal moderation status only; the public map displays only Red (unresolved) and Green (resolved) markers.
              </p>
            </div>

            {moderationIssues.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  No flagged or moderated issues in this scope
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Issues reported for misleading, duplicate, abusive, or off-topic content appear here.
                </p>
              </div>
            ) : (
              moderationIssues.map((issue) => {
                const reps = activeIssueReportsByIssueId.get(issue.id) || [];
                const primaryReport = reps.find(
                  (r) => r.status === 'pending' || r.status === 'under_review',
                ) || reps[0];

                return (
                  <div key={issue.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Flags:{' '}
                          <span className="font-mono-tabular font-semibold text-red-700 dark:text-red-400">
                            {issue.flagCount}
                          </span>{' '}
                          · {issue.community}, {issue.country} · Internal status:{' '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {issue.hiddenByModeration
                              ? 'Hidden from public map'
                              : issue.moderationStatus === 'under_review'
                                ? 'Under Review (internal)'
                                : issue.moderationStatus === 'dismissed'
                                  ? 'Reviewed — Dismissed'
                                  : 'Visible'}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {issue.title}
                        </div>
                        {reps.length > 0 && (
                          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5 pt-0.5">
                            {reps.slice(0, 3).map((r) => (
                              <div key={r.id}>
                                • <span className="font-medium">{r.reason}</span> by{' '}
                                {r.reporterName}
                                {r.details ? `: "${r.details}"` : ''}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectIssue(issue)}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] shrink-0 self-start"
                      >
                        Inspect
                      </button>
                    </div>

                    <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                      <input
                        type="text"
                        maxLength={LIMITS.MAX_REASON_LEN}
                        value={modNotes[issue.id] ?? issue.moderationNote ?? ''}
                        onChange={(e) =>
                          setModNotes((prev) => ({...prev, [issue.id]: e.target.value}))
                        }
                        placeholder="Moderation note / reason (required for Under Review or Hide)"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                      />

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!issue.hiddenByModeration && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === issue.id}
                              onClick={() =>
                                handleModerateIssue(issue, 'under_review', primaryReport?.id)
                              }
                              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] disabled:opacity-50"
                            >
                              Mark Under Review
                            </button>
                            <button
                              type="button"
                              disabled={busyId === issue.id}
                              onClick={() =>
                                handleModerateIssue(issue, 'hide', primaryReport?.id)
                              }
                              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Hide from Map</span>
                            </button>
                          </>
                        )}

                        {issue.hiddenByModeration && (
                          <button
                            type="button"
                            disabled={busyId === issue.id}
                            onClick={() =>
                              handleModerateIssue(issue, 'restore', primaryReport?.id)
                            }
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Restore to Map</span>
                          </button>
                        )}

                        {!issue.hiddenByModeration && issue.moderationStatus !== 'dismissed' && (
                          <button
                            type="button"
                            disabled={busyId === issue.id}
                            onClick={() =>
                              handleModerateIssue(issue, 'dismiss', primaryReport?.id)
                            }
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Dismiss Flags</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busyId === issue.id}
                          onClick={() =>
                            setConfirmDeleteIssueId(
                              confirmDeleteIssueId === issue.id ? null : issue.id,
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 bg-white dark:bg-[#11203d] rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    {confirmDeleteIssueId === issue.id && (
                      <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-red-900 dark:text-red-200">
                          Permanently delete this report from the map, public list, and confirmation records?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteIssueId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyId === issue.id}
                            onClick={() => handleDeleteIssueModeration(issue)}
                            className="px-3 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                          >
                            Confirm Permanent Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Contact Privacy Audit Log */}
      {activeTab === 'audit' && (
        <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
          {loadingLogs ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading contact access logs...
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="p-10 text-center space-y-1">
              <ShieldCheck className="w-6 h-6 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No private contact views recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Whenever a responsible verified leader views a reporter&apos;s telephone number, an audit entry is logged here.
              </p>
            </div>
          ) : (
            auditLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 text-xs"
              >
                <div className="text-slate-700 dark:text-slate-300 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {log.leaderName}
                  </span>{' '}
                  accessed contact for issue{' '}
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400 break-all">
                    {log.issueId}
                  </span>{' '}
                  ({log.country})
                </div>
                <div className="text-slate-500 dark:text-slate-400 font-mono-tabular shrink-0">
                  {formatShortDate(log.accessedAt)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 4: Manage Verification Teams (Global Admin Only) */}
      {activeTab === 'teams' && isGlobal && (
        <div className="space-y-6">
          <form
            onSubmit={handleAppointAdmin}
            className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              <span>Appoint Country Verification Administrator</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Country administrators review leader applications and flagged issues strictly within their assigned country. They cannot appoint other administrators or promote themselves.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Administrator name *
                </label>
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email address *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assigned country *
                </label>
                <input
                  type="text"
                  required
                  list="echo-country-options"
                  value={inviteCountry}
                  onChange={(e) => setInviteCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
                <datalist id="echo-country-options">
                  {WORLD_COUNTRIES.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyId === 'appoint'}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
              >
                {busyId === 'appoint' ? 'Sending...' : 'Send Country Admin Invitation'}
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
            <div className="px-5 py-3.5 text-sm font-semibold text-slate-900 dark:text-white">
              Active Country Administrators &amp; Invitations
            </div>
            {adminsList.map((adm) => (
              <div
                key={adm.uid}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {adm.name} ·{' '}
                    {adm.role === 'global_admin'
                      ? 'Global Admin'
                      : `${adm.assignedCountry} Admin (${adm.active ? 'Active' : 'Suspended'})`}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 break-all">{adm.email}</div>
                </div>
                {adm.role !== 'global_admin' && (
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === adm.uid}
                      onClick={() => handleToggleCountryAdminActive(adm)}
                      className="text-blue-700 dark:text-sky-400 hover:underline disabled:opacity-50"
                    >
                      {adm.active ? 'Suspend' : 'Reactivate'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === adm.uid}
                      onClick={() => handleRemoveCountryAdmin(adm)}
                      className="text-red-700 dark:text-red-400 hover:underline flex items-center gap-1 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
            {invitesList.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs bg-slate-50/50 dark:bg-[#081124]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-white">
                    {inv.name} · {inv.assignedCountry} Admin Invitation ({inv.status})
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 break-all">{inv.email}</div>
                </div>
                <button
                  type="button"
                  disabled={busyId === inv.id}
                  onClick={() => handleRevokeOrRemoveInvite(inv)}
                  className="text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 flex items-center gap-1 disabled:opacity-50 shrink-0 self-start sm:self-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{inv.status === 'pending' ? 'Revoke' : 'Remove'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
