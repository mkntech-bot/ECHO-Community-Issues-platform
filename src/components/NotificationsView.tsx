import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence, motion} from 'motion/react';
import {Bell, Check, CheckCheck, ExternalLink, MoreVertical, RotateCcw, Trash2} from 'lucide-react';
import type {AdminInvite, AppNotification, CommunityIssue} from '../lib/echoTypes';
import {formatShortDate} from '../lib/echoLogic';
import {
  acceptPendingAdminInvite,
  deleteNotification,
  fetchIssueById,
  markAllNotificationsRead,
  markNotificationRead,
  respondWeeklyCheckIn,
} from '../lib/echoService';
import {formatAuthOrFirestoreError} from '../lib/firebase';
import {ErrorPopupModal} from './ErrorPopupModal';

interface NotificationsViewProps {
  notifications: AppNotification[];
  pendingInvites: AdminInvite[];
  issues: CommunityIssue[];
  currentUid: string;
  currentEmail?: string | null;
  hasMoreNotifications?: boolean;
  onLoadOlder?: () => void;
  onOpenIssue: (issue: CommunityIssue) => void;
  onRefreshData: () => void;
}

const NOTIF_LABELS: Record<AppNotification['type'], string> = {
  weekly_check: 'Weekly Check-In',
  issue_local: 'Local Issue Alert',
  issue_escalated: 'Escalated Issue',
  issue_confirmed: 'Witness Confirmation',
  issue_resolved: 'Issue Resolved',
  issue_comment: 'New Comment',
  comment_reply: 'Comment Reply',
  moderation_action: 'Moderation Notice',
  leader_verification: 'Leader Verification',
  admin_invite: 'Administrator Invite',
  phone_flagged: 'Contact Update Required',
  system: 'System Notice',
};

export function NotificationsView({
  notifications,
  pendingInvites,
  issues,
  currentUid,
  currentEmail,
  hasMoreNotifications = false,
  onLoadOlder,
  onOpenIssue,
  onRefreshData,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread' | 'older'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [openingNotifId, setOpeningNotifId] = useState<string | null>(null);
  const [fetchedIssuesMap, setFetchedIssuesMap] = useState<Record<string, CommunityIssue | null>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-notif-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 2600);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const readCount = notifications.filter((n) => n.read).length;

  const filteredNotifications = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'older') return n.read;
    return true;
  });

  const handleMarkAllRead = async () => {
    if (unreadIds.length === 0 || markingAll) return;
    setMarkingAll(true);
    setFeedback(null);
    setNoticeError(null);
    try {
      await markAllNotificationsRead(unreadIds);
      setFeedback(`Marked ${unreadIds.length} notification${unreadIds.length === 1 ? '' : 's'} as read.`);
    } catch (err) {
      setNoticeError(formatAuthOrFirestoreError(err, 'Could not mark notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggleRead = async (notif: AppNotification) => {
    setNoticeError(null);
    setOpenMenuId(null);
    try {
      await markNotificationRead(notif.id, !notif.read);
    } catch (err) {
      setNoticeError(formatAuthOrFirestoreError(err, 'Could not update notification status.'));
    }
  };

  const handleDeleteNotification = async (notif: AppNotification) => {
    setOpenMenuId(null);
    setFeedback(null);
    setNoticeError(null);
    setDeletingId(notif.id);
    try {
      await deleteNotification(notif.id);
      setFeedback('Notification deleted');
    } catch (err) {
      setNoticeError(formatAuthOrFirestoreError(err, 'Could not delete notification.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenNotifTarget = async (notif: AppNotification) => {
    setNoticeError(null);
    if (!notif.read) {
      markNotificationRead(notif.id, true).catch(() => undefined);
    }
    if (!notif.issueId) return;

    const issueId = notif.issueId;
    const inMemoryIssue = issues.find((i) => i.id === issueId);
    if (inMemoryIssue) {
      onOpenIssue(inMemoryIssue);
      return;
    }

    if (Object.prototype.hasOwnProperty.call(fetchedIssuesMap, issueId)) {
      const cached = fetchedIssuesMap[issueId];
      if (cached) {
        onOpenIssue(cached);
      } else {
        setNoticeError('The referenced community report is no longer publicly available or was deleted.');
      }
      return;
    }

    if (openingNotifId === notif.id) return;
    setOpeningNotifId(notif.id);
    try {
      const remoteIssue = await fetchIssueById(issueId);
      setFetchedIssuesMap((prev) => ({...prev, [issueId]: remoteIssue}));
      if (remoteIssue) {
        onOpenIssue(remoteIssue);
      } else {
        setNoticeError('The referenced community report is no longer publicly available or was deleted.');
      }
    } catch (err) {
      setNoticeError(
        formatAuthOrFirestoreError(err, 'Could not load the referenced community report. Please try again.'),
      );
    } finally {
      setOpeningNotifId((cur) => (cur === notif.id ? null : cur));
    }
  };

  const handleWeeklyReply = async (
    notif: AppNotification,
    response: 'yes_resolved' | 'still_unresolved' | 'not_sure',
  ) => {
    if (!notif.issueId) return;
    setBusyId(notif.id);
    setFeedback(null);
    setNoticeError(null);
    try {
      await respondWeeklyCheckIn({
        issueId: notif.issueId,
        notifId: notif.id,
        response,
      });
      setFeedback(
        response === 'yes_resolved'
          ? 'Issue marked as resolved. Its marker turns green for 3 days before archiving.'
          : 'Response recorded. Thank you for updating the community record.',
      );
      onRefreshData();
    } catch (err) {
      setNoticeError(formatAuthOrFirestoreError(err, 'Could not submit response.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptInvite = async (invite: AdminInvite) => {
    setBusyId(invite.id);
    setFeedback(null);
    setNoticeError(null);
    try {
      await acceptPendingAdminInvite(invite, currentUid, currentEmail);
      setFeedback(
        `You are now active as Country Verification Administrator for ${invite.assignedCountry}.`,
      );
      onRefreshData();
    } catch (err) {
      setNoticeError(formatAuthOrFirestoreError(err, 'Could not accept invitation.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Notification Centre
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Alerts for confirmations, comments, replies, moderation decisions, resolution check-ins, and area reports.
          </p>
        </div>

        {unreadIds.length > 0 && (
          <button
            type="button"
            disabled={markingAll}
            onClick={handleMarkAllRead}
            className="min-h-[38px] px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{markingAll ? 'Updating...' : 'Mark all as read'}</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b162c] border border-slate-200/80 dark:border-[#1e3358] rounded-xl w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            filter === 'all'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          All (<span className="font-mono-tabular">{notifications.length}</span>)
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            filter === 'unread'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Unread (<span className="font-mono-tabular">{unreadIds.length}</span>)
        </button>
        <button
          type="button"
          onClick={() => setFilter('older')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
            filter === 'older'
              ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Read &amp; Older (<span className="font-mono-tabular">{readCount}</span>)
        </button>
      </div>

      <ErrorPopupModal
        message={noticeError}
        onClose={() => setNoticeError(null)}
      />

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {feedback && (
              <div className="fixed bottom-5 inset-x-0 z-[740] flex justify-center px-4 pointer-events-none">
                <motion.div
                  role="status"
                  aria-live="polite"
                  initial={{opacity: 0, y: 10, scale: 0.96}}
                  animate={{opacity: 1, y: 0, scale: 1}}
                  exit={{opacity: 0, y: 8, scale: 0.96}}
                  transition={{duration: 0.16, ease: 'easeOut'}}
                  className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/95 dark:bg-[#0f2347] text-white border border-slate-700/70 dark:border-sky-400/30 shadow-lg text-xs font-medium w-fit max-w-full"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{feedback}</span>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {/* Pending Country Admin Invitations */}
      {pendingInvites.length > 0 && (
        <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Verification Administrator Invitations
          </h2>
          {pendingInvites.map((invite) => (
            <div
              key={invite.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#1e3358] first:border-t-0 first:pt-0"
            >
              <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Appointed as {invite.assignedCountry} Verification Administrator
                </div>
                <div>Invited for {invite.email}</div>
              </div>
              <button
                type="button"
                disabled={busyId === invite.id}
                onClick={() => handleAcceptInvite(invite)}
                className="min-h-[38px] px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {busyId === invite.id ? 'Activating...' : 'Accept Role'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Notification List */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
        {filteredNotifications.length === 0 ? (
          <div className="p-10 text-center space-y-2 rounded-xl">
            <Bell className="w-6 h-6 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              {filter === 'unread'
                ? 'All caught up — no unread notifications'
                : filter === 'older'
                  ? 'No read notifications yet'
                  : 'No notifications yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Activity on your reports, comments, confirmations, and area alerts will appear here.
            </p>
          </div>
        ) : (
          filteredNotifications.map((notif, idx) => {
            const linkedIssue = notif.issueId
              ? issues.find((i) => i.id === notif.issueId) ?? fetchedIssuesMap[notif.issueId] ?? undefined
              : undefined;
            const confirmedMissing = Boolean(
              notif.issueId &&
                !linkedIssue &&
                Object.prototype.hasOwnProperty.call(fetchedIssuesMap, notif.issueId) &&
                fetchedIssuesMap[notif.issueId] === null,
            );
            const isOpening = openingNotifId === notif.id;
            const isClickable = Boolean(notif.issueId);
            const canToggleRead = !(notif.type === 'weekly_check' && !notif.actionTaken && !notif.read);
            const isMenuOpen = openMenuId === notif.id;
            const openUpward =
              filteredNotifications.length > 1 && idx >= filteredNotifications.length - 1;

            return (
              <div
                key={notif.id}
                className={`p-5 space-y-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl ${
                  notif.read
                    ? 'bg-white dark:bg-[#0b162c]'
                    : 'bg-blue-50/55 dark:bg-[#102246]/75 border-l-2 border-l-blue-600 dark:border-l-sky-400'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    role={isClickable ? 'button' : undefined}
                    tabIndex={isClickable ? 0 : undefined}
                    onClick={() => {
                      if (isClickable) handleOpenNotifTarget(notif);
                    }}
                    onKeyDown={(e) => {
                      if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        handleOpenNotifTarget(notif);
                      }
                    }}
                    className={`space-y-1 flex-1 min-w-0 ${isClickable ? 'cursor-pointer group' : ''}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {NOTIF_LABELS[notif.type] || 'Notification'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatShortDate(notif.createdAt)}</span>
                      {!notif.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-700 dark:text-sky-400">Unread</span>
                        </>
                      )}
                    </div>
                    <h3
                      className={`text-sm font-semibold text-slate-900 dark:text-white ${
                        isClickable ? 'group-hover:underline' : ''
                      }`}
                    >
                      {notif.title}
                    </h3>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {notif.body}
                    </p>
                  </div>

                  <div data-notif-menu className="relative shrink-0">
                    <button
                      type="button"
                      disabled={deletingId === notif.id}
                      onClick={() => setOpenMenuId((cur) => (cur === notif.id ? null : notif.id))}
                      aria-label={`More actions for ${notif.title}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#172a50] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Notification actions"
                        className={`absolute right-0 w-48 rounded-xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] shadow-xl py-1.5 z-[300] ${
                          openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                        }`}
                      >
                        {canToggleRead && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleToggleRead(notif)}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            {notif.read ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                <span>Mark as unread</span>
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                <span>Mark as read</span>
                              </>
                            )}
                          </button>
                        )}

                        {notif.issueId && !confirmedMissing && (
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isOpening}
                            onClick={() => {
                              setOpenMenuId(null);
                              void handleOpenNotifTarget(notif);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span>{isOpening ? 'Loading report...' : 'Open report'}</span>
                          </button>
                        )}

                        <div className="my-1 border-t border-slate-100 dark:border-[#1e3358]" />

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleDeleteNotification(notif)}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Delete notification</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Weekly Reporter Resolution Actions */}
                {notif.type === 'weekly_check' && notif.issueId && !notif.actionTaken && (
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === notif.id}
                      onClick={() => handleWeeklyReply(notif, 'yes_resolved')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg"
                    >
                      Yes, resolved
                    </button>
                    <button
                      type="button"
                      disabled={busyId === notif.id}
                      onClick={() => handleWeeklyReply(notif, 'still_unresolved')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-[#11203d] border border-slate-300 dark:border-[#2a436e] hover:bg-slate-50 dark:hover:bg-[#172a50] rounded-lg"
                    >
                      No, still unresolved
                    </button>
                    <button
                      type="button"
                      disabled={busyId === notif.id}
                      onClick={() => handleWeeklyReply(notif, 'not_sure')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    >
                      I&apos;m not sure
                    </button>
                  </div>
                )}

                {notif.actionTaken && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Response recorded: {notif.actionTaken.replace('_', ' ')}
                  </div>
                )}

                {notif.issueId && (
                  <div className="pt-0.5">
                    {!confirmedMissing ? (
                      <button
                        type="button"
                        disabled={isOpening}
                        onClick={() => void handleOpenNotifTarget(notif)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 rounded cursor-pointer disabled:opacity-60"
                      >
                        <span>
                          {isOpening
                            ? 'Loading report...'
                            : notif.commentId
                              ? 'Open report & discussion'
                              : 'Open report details'}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        Referenced report is no longer available
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {hasMoreNotifications && onLoadOlder && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onLoadOlder}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] rounded-lg hover:bg-slate-50 dark:hover:bg-[#11203d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            Load older notifications
          </button>
        </div>
      )}
    </div>
  );
}
