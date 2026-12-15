import {useEffect, useMemo, useState, type ChangeEvent} from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  CornerDownRight,
  Flag,
  Heart,
  ImageOff,
  ImagePlus,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  ShieldAlert,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import {
  type AdminRecord,
  COMMENT_FLAG_REASONS,
  type CommentFlagReason,
  type CommunityIssue,
  FLAG_REASONS,
  type FlagReason,
  type IssueComment,
  type IssueConfirmation,
  type IssuePrivateContact,
  LIMITS,
  TIER_LABELS,
  type UserProfile,
  type VerifiedLeaderDirectory,
} from '../lib/echoTypes';
import {
  canCommunityEscalate,
  doesLeaderCoverIssue,
  formatShortDate,
  isResolvedRecentlyForMap,
  timestampToMs,
  uploadFileToServer,
} from '../lib/echoLogic';
import {
  attachIssuePhotos,
  confirmCommunityIssue,
  createIssueComment,
  deleteCommunityIssue,
  escalateCommunityIssue,
  fetchIssueComments,
  fetchIssueConfirmations,
  fetchPrivateReporterContact,
  fetchViewerLikedCommentIds,
  fetchViewerLikedIssue,
  flagCommunityIssue,
  flagIssueComment,
  flagReporterPhoneUnreachable,
  moderateIssueReport,
  moderateRemoveComment,
  resolveCommunityIssue,
  toggleCommentLike,
  toggleIssueLike,
} from '../lib/echoService';
import {formatAuthOrFirestoreError} from '../lib/firebase';
import {UserAvatar} from './UserAvatar';

interface IssueDetailsDrawerProps {
  issue: CommunityIssue | null;
  currentUser: UserProfile | null;
  myLeaderDir: VerifiedLeaderDirectory | null;
  adminRecord: AdminRecord | null;
  onClose: () => void;
  onRequireAuth: (message: string) => void;
  onIssueUpdated: () => void;
}

export function IssueDetailsDrawer({
  issue,
  currentUser,
  myLeaderDir,
  adminRecord,
  onClose,
  onRequireAuth,
  onIssueUpdated,
}: IssueDetailsDrawerProps) {
  const [confirmations, setConfirmations] = useState<IssueConfirmation[]>([]);
  const [loadingConf, setLoadingConf] = useState(false);
  const [confirmNote, setConfirmNote] = useState('');
  const [showConfirmForm, setShowConfirmForm] = useState(false);

  const [userLikedIssue, setUserLikedIssue] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);

  const [comments, setComments] = useState<IssueComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(new Set());
  const [newCommentBody, setNewCommentBody] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const [replyTarget, setReplyTarget] = useState<IssueComment | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const [flagCommentTarget, setFlagCommentTarget] = useState<IssueComment | null>(null);
  const [commentFlagReason, setCommentFlagReason] = useState<CommentFlagReason>(
    COMMENT_FLAG_REASONS[0],
  );
  const [commentFlagDetails, setCommentFlagDetails] = useState('');

  const [removeCommentTarget, setRemoveCommentTarget] = useState<IssueComment | null>(null);
  const [removeCommentReason, setRemoveCommentReason] = useState('');

  const [showEscalateForm, setShowEscalateForm] = useState(false);
  const [escalateReason, setEscalateReason] = useState('');

  const [showFlagForm, setShowFlagForm] = useState(false);
  const [flagReason, setFlagReason] = useState<FlagReason>(FLAG_REASONS[0]);
  const [flagDetails, setFlagDetails] = useState('');

  const [showAdminModForm, setShowAdminModForm] = useState(false);
  const [adminModNote, setAdminModNote] = useState('');

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [privateContact, setPrivateContact] = useState<IssuePrivateContact | null>(null);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const [showAttachForm, setShowAttachForm] = useState(false);
  const [stagedPhotoUrls, setStagedPhotoUrls] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);
  const [enlargedPhotoFailed, setEnlargedPhotoFailed] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});

  const loadInteractions = async (issueId: string, viewerUid?: string) => {
    setLoadingConf(true);
    setLoadingComments(true);
    try {
      const [confRows, likedByViewer, commentRows] = await Promise.all([
        fetchIssueConfirmations(issueId).catch(() => [] as IssueConfirmation[]),
        viewerUid ? fetchViewerLikedIssue(issueId, viewerUid) : Promise.resolve(false),
        fetchIssueComments(issueId).catch(() => [] as IssueComment[]),
      ]);
      setConfirmations(confRows);
      setUserLikedIssue(likedByViewer);
      setComments(commentRows);
      if (viewerUid && commentRows.length > 0) {
        const likedSet = await fetchViewerLikedCommentIds(
          issueId,
          commentRows.map((c) => c.id),
          viewerUid,
        );
        setLikedCommentIds(likedSet);
      } else {
        setLikedCommentIds(new Set());
      }
    } finally {
      setLoadingConf(false);
      setLoadingComments(false);
    }
  };

  useEffect(() => {
    setPrivateContact(null);
    setContactError(null);
    setCopiedPhone(false);
    setActionError(null);
    setActionSuccess(null);
    setShowConfirmForm(false);
    setShowEscalateForm(false);
    setShowFlagForm(false);
    setShowAdminModForm(false);
    setAdminModNote('');
    setShowDeleteConfirm(false);
    setShowAttachForm(false);
    setStagedPhotoUrls([]);
    setUploadingPhotos(false);
    setEnlargedPhoto(null);
    setEnlargedPhotoFailed(false);
    setFailedPhotos({});
    setNewCommentBody('');
    setReplyTarget(null);
    setReplyBody('');
    setFlagCommentTarget(null);
    setCommentFlagDetails('');
    setRemoveCommentTarget(null);
    setRemoveCommentReason('');

    if (!issue) {
      setConfirmations([]);
      setUserLikedIssue(false);
      setComments([]);
      setLikedCommentIds(new Set());
      return;
    }

    let cancelled = false;
    setLoadingConf(true);
    setLoadingComments(true);

    Promise.all([
      fetchIssueConfirmations(issue.id).catch(() => [] as IssueConfirmation[]),
      currentUser?.uid ? fetchViewerLikedIssue(issue.id, currentUser.uid) : Promise.resolve(false),
      fetchIssueComments(issue.id).catch(() => [] as IssueComment[]),
    ])
      .then(async ([confRows, likedByViewer, commentRows]) => {
        if (cancelled) return;
        setConfirmations(confRows);
        setUserLikedIssue(likedByViewer);
        setComments(commentRows);
        if (currentUser?.uid && commentRows.length > 0) {
          const likedSet = await fetchViewerLikedCommentIds(
            issue.id,
            commentRows.map((c) => c.id),
            currentUser.uid,
          );
          if (!cancelled) setLikedCommentIds(likedSet);
        } else if (!cancelled) {
          setLikedCommentIds(new Set());
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingConf(false);
          setLoadingComments(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [issue?.id, currentUser?.uid]);

  useEffect(() => {
    if (!issue) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (enlargedPhoto) {
          setEnlargedPhoto(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [issue, enlargedPhoto, onClose]);

  const {topComments, repliesByParent} = useMemo(() => {
    const visibleIds = new Set(comments.map((c) => c.id));
    const top: IssueComment[] = [];
    const byParent: Record<string, IssueComment[]> = {};
    for (const c of comments) {
      if (!c.parentCommentId) {
        top.push(c);
      } else if (visibleIds.has(c.parentCommentId)) {
        if (!byParent[c.parentCommentId]) byParent[c.parentCommentId] = [];
        byParent[c.parentCommentId].push(c);
      }
    }
    return {topComments: top, repliesByParent: byParent};
  }, [comments]);

  if (!issue) return null;

  const isReporter = Boolean(currentUser && currentUser.uid === issue.reporterUid);
  const alreadyConfirmed = Boolean(
    currentUser && confirmations.some((c) => c.uid === currentUser.uid),
  );
  const displayedLikeCount = Math.max(0, issue.likeCount || 0);
  const displayedCommentCount =
    comments.length > 0 ? comments.length : Math.max(0, issue.commentCount || 0);

  const isVerifiedLeader = Boolean(
    currentUser && (myLeaderDir?.active || currentUser.leaderStatus === 'verified'),
  );
  const isResponsibleLeader = doesLeaderCoverIssue(myLeaderDir, issue);
  const isAdminForCountry = Boolean(
    adminRecord &&
      adminRecord.active &&
      (adminRecord.role === 'global_admin' ||
        adminRecord.assignedCountry.toLowerCase() === issue.country.toLowerCase()),
  );
  const canDeleteIssue = Boolean(
    (isReporter && !currentUser?.suspended) || isAdminForCountry,
  );
  const canAccessContact = isVerifiedLeader || isAdminForCountry;
  const showAboutReporter = isVerifiedLeader || isAdminForCountry;
  const escalationCheck = canCommunityEscalate(issue);
  const canLeaderEscalate =
    isResponsibleLeader && issue.status === 'unresolved' && escalationCheck.nextTier !== null;

  const resolvedRecent = isResolvedRecentlyForMap(issue);
  const daysUntilArchive =
    issue.status === 'resolved' && resolvedRecent
      ? Math.max(
          0,
          LIMITS.RESOLVED_MAP_DAYS -
            Math.floor(
              (Date.now() - timestampToMs(issue.resolvedAt || issue.updatedAt)) /
                (24 * 60 * 60 * 1000),
            ),
        )
      : 0;

  const handleConfirmClick = () => {
    if (!currentUser) {
      onRequireAuth(
        'You need an account to confirm a community issue.\nPlease sign in or register to continue.',
      );
      return;
    }
    setShowConfirmForm(true);
  };

  const handleSubmitConfirmation = async () => {
    if (!currentUser) return;
    setActionError(null);
    setBusy(true);
    try {
      await confirmCommunityIssue({issue, user: currentUser, note: confirmNote});
      setConfirmNote('');
      setShowConfirmForm(false);
      setActionSuccess('Witness confirmation recorded.');
      const updated = await fetchIssueConfirmations(issue.id);
      setConfirmations(updated);
      onIssueUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not confirm issue.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleIssueLike = async () => {
    if (!currentUser) {
      onRequireAuth(
        'You need an account to like community reports.\nPlease sign in or register to continue.',
      );
      return;
    }
    if (likeBusy) return;
    setActionError(null);
    setLikeBusy(true);
    try {
      const nowLiked = await toggleIssueLike({
        issueId: issue.id,
        uid: currentUser.uid,
        userName: currentUser.fullName,
      });
      setUserLikedIssue(nowLiked);
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not update like.'));
    } finally {
      setLikeBusy(false);
    }
  };

  const handlePostComment = async (parentComment: IssueComment | null = null) => {
    if (!currentUser) {
      onRequireAuth(
        'You need an account to comment on community reports.\nPlease sign in or register to continue.',
      );
      return;
    }
    const text = (parentComment ? replyBody : newCommentBody).trim();
    if (!text) {
      setActionError('Please enter a comment before posting.');
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setCommentBusy(true);
    try {
      await createIssueComment({
        issue,
        authorUid: currentUser.uid,
        authorName: currentUser.fullName,
        authorAvatarUrl: currentUser.avatarUrl ?? null,
        body: text,
        parentComment,
      });
      if (parentComment) {
        setReplyBody('');
        setReplyTarget(null);
      } else {
        setNewCommentBody('');
      }
      await loadInteractions(issue.id, currentUser.uid);
      setActionSuccess(parentComment ? 'Reply posted.' : 'Comment posted.');
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not post comment.'));
    } finally {
      setCommentBusy(false);
    }
  };

  const handleToggleCommentLike = async (comment: IssueComment) => {
    if (!currentUser) {
      onRequireAuth(
        'You need an account to like comments.\nPlease sign in or register to continue.',
      );
      return;
    }
    setActionError(null);
    try {
      const nowLiked = await toggleCommentLike({
        issueId: issue.id,
        commentId: comment.id,
        uid: currentUser.uid,
      });
      setLikedCommentIds((prev) => {
        const next = new Set(prev);
        if (nowLiked) next.add(comment.id);
        else next.delete(comment.id);
        return next;
      });
      setComments((prev) =>
        prev.map((c) =>
          c.id === comment.id
            ? {...c, likeCount: Math.max(0, (c.likeCount || 0) + (nowLiked ? 1 : -1))}
            : c,
        ),
      );
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not update comment like.'));
    }
  };

  const handleSubmitCommentFlag = async () => {
    if (!currentUser || !flagCommentTarget) {
      onRequireAuth(
        'You need an account to report an inappropriate comment.\nPlease sign in or register to continue.',
      );
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await flagIssueComment({
        issue,
        comment: flagCommentTarget,
        uid: currentUser.uid,
        reporterName: currentUser.fullName,
        reason: commentFlagReason,
        details: commentFlagDetails,
      });
      setFlagCommentTarget(null);
      setCommentFlagDetails('');
      setActionSuccess('Comment reported for administrator review.');
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not report comment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdminRemoveComment = async () => {
    if (!currentUser || !adminRecord?.active || !removeCommentTarget) return;
    if (!removeCommentReason.trim()) {
      setActionError('Please enter a moderation reason before removing this comment.');
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await moderateRemoveComment({
        issueId: issue.id,
        issueTitle: issue.title,
        country: issue.country,
        commentId: removeCommentTarget.id,
        commentAuthorUid: removeCommentTarget.authorUid,
        moderationReason: removeCommentReason,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
      });
      setRemoveCommentTarget(null);
      setRemoveCommentReason('');
      await loadInteractions(issue.id, currentUser.uid);
      setActionSuccess('Comment removed from public view and author notified.');
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not remove comment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleMarkResolved = async () => {
    setActionError(null);
    setBusy(true);
    try {
      await resolveCommunityIssue(issue, currentUser?.uid);
      setActionSuccess(
        'Issue marked as resolved. Marker turns green for 3 days before moving to archive.',
      );
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not mark issue resolved.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteIssue = async () => {
    setActionError(null);
    setBusy(true);
    try {
      await deleteCommunityIssue(issue.id);
      onIssueUpdated();
      onClose();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not delete report.'));
      setBusy(false);
    }
  };

  const handleEscalate = async () => {
    if (!escalateReason.trim()) {
      setActionError('Please enter a brief reason for escalating this issue.');
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      const next = await escalateCommunityIssue({issue, reason: escalateReason});
      setShowEscalateForm(false);
      setEscalateReason('');
      setActionSuccess(`Issue escalated to ${TIER_LABELS[next]}.`);
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not escalate issue.'));
    } finally {
      setBusy(false);
    }
  };

  const handleFlagSubmit = async () => {
    if (!currentUser) {
      onRequireAuth(
        'You need an account to report a community issue.\nPlease sign in or register to continue.',
      );
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await flagCommunityIssue({
        issue,
        uid: currentUser.uid,
        reporterName: currentUser.fullName,
        reason: flagReason,
        details: flagDetails,
      });
      setShowFlagForm(false);
      setFlagDetails('');
      setActionSuccess('Issue reported for moderation review.');
      onIssueUpdated();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not submit report.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdminVisibilityAction = async (action: 'under_review' | 'hide' | 'restore') => {
    if (!currentUser || !adminRecord?.active) return;
    if ((action === 'hide' || action === 'under_review') && !adminModNote.trim()) {
      setActionError('Please provide a moderation reason or review note.');
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await moderateIssueReport({
        issue,
        action,
        moderationNote: adminModNote.trim() || 'Reviewed and restored to the public map.',
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
      });
      setShowAdminModForm(false);
      setAdminModNote('');
      setActionSuccess(
        action === 'hide'
          ? 'Report hidden from public map and reporter notified.'
          : action === 'restore'
            ? 'Report restored to public map.'
            : 'Internal moderation status set to Under Review.',
      );
      onIssueUpdated();
      if (action === 'hide') {
        onClose();
      }
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Moderation action failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRevealContact = async () => {
    if (!currentUser) return;
    setContactError(null);
    setContactLoading(true);
    try {
      const data = await fetchPrivateReporterContact({
        issue,
        viewerUid: currentUser.uid,
        viewerName: currentUser.fullName,
        isLeader: isVerifiedLeader,
      });
      if (!data) {
        setContactError('No reporter contact record was found for this issue.');
      } else {
        setPrivateContact(data);
      }
    } catch (err) {
      setContactError(
        err instanceof Error
          ? 'Access denied by database security rules.'
          : 'Could not load contact.',
      );
    } finally {
      setContactLoading(false);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleFlagPhoneUnreachable = async () => {
    setContactError(null);
    setBusy(true);
    try {
      await flagReporterPhoneUnreachable(issue);
      setPrivateContact((prev) =>
        prev ? {...prev, phoneStatus: 'unreachable_flagged'} : prev,
      );
      setActionSuccess(
        'Reporter has been notified to update their unreachable telephone number.',
      );
    } catch (err) {
      setContactError(formatAuthOrFirestoreError(err, 'Could not flag phone number.'));
    } finally {
      setBusy(false);
    }
  };

  const remainingPhotoSlots = Math.max(
    0,
    LIMITS.MAX_PHOTOS - issue.photoUrls.length - stagedPhotoUrls.length,
  );

  const handleAdditionalPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setActionError(null);
    setActionSuccess(null);

    const available = LIMITS.MAX_PHOTOS - issue.photoUrls.length - stagedPhotoUrls.length;
    if (available <= 0) {
      setActionError(`Maximum ${LIMITS.MAX_PHOTOS} photographs allowed per report.`);
      e.target.value = '';
      return;
    }

    const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    const validFiles = files.filter((file) => allowedTypes.has(file.type));
    if (validFiles.length === 0) {
      setActionError('Please select JPEG, PNG, or WebP image files.');
      e.target.value = '';
      return;
    }

    setUploadingPhotos(true);
    try {
      const uploaded: string[] = [];
      for (const file of validFiles.slice(0, available)) {
        const url = await uploadFileToServer(file);
        uploaded.push(url);
      }
      setStagedPhotoUrls((prev) =>
        [...prev, ...uploaded].slice(0, Math.max(0, LIMITS.MAX_PHOTOS - issue.photoUrls.length)),
      );
      if (validFiles.length > available) {
        setActionError(
          `Only ${available} more image${available === 1 ? '' : 's'} can be added (limit ${LIMITS.MAX_PHOTOS}).`,
        );
      }
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Image upload failed.'));
    } finally {
      setUploadingPhotos(false);
      e.target.value = '';
    }
  };

  const handleSaveAttachedPhotos = async () => {
    if (stagedPhotoUrls.length === 0) {
      setActionError('Select at least one image before saving.');
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setBusy(true);
    try {
      await attachIssuePhotos({
        issueId: issue.id,
        existingPhotoUrls: issue.photoUrls,
        newPhotoUrls: stagedPhotoUrls,
      });
      const count = stagedPhotoUrls.length;
      setStagedPhotoUrls([]);
      setShowAttachForm(false);
      setActionSuccess(
        `${count} additional ${count === 1 ? 'image' : 'images'} attached to this report.`,
      );
      onIssueUpdated();
    } catch (err) {
      setActionError(
        formatAuthOrFirestoreError(err, 'Could not attach images to report.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const renderCommentCard = (comment: IssueComment, isReply = false) => {
    const liked = likedCommentIds.has(comment.id);
    const isReplyingHere = replyTarget?.id === comment.id;
    const isFlaggingHere = flagCommentTarget?.id === comment.id;
    const isRemovingHere = removeCommentTarget?.id === comment.id;
    const isAuthorCurrentUser = Boolean(currentUser && currentUser.uid === comment.authorUid);
    const displayAuthorName = isAuthorCurrentUser ? currentUser!.fullName : comment.authorName;
    const displayAuthorAvatar = isAuthorCurrentUser
      ? (currentUser!.avatarUrl ?? null)
      : (comment.authorAvatarUrl ?? null);

    return (
      <div
        key={comment.id}
        className={
          isReply
            ? 'pl-3.5 ml-3 border-l border-slate-200 dark:border-[#1e3358] space-y-2 py-2'
            : 'p-3.5 rounded-xl bg-slate-50/80 dark:bg-[#11203d]/70 border border-slate-200/80 dark:border-[#1e3358] space-y-2'
        }
      >
        <div className="flex items-start justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <UserAvatar
              size={isReply ? 'xs' : 'sm'}
              name={displayAuthorName}
              avatarUrl={displayAuthorAvatar}
            />
            <div className="min-w-0 leading-snug">
              <span className="font-semibold text-slate-900 dark:text-white break-words">
                {displayAuthorName}
              </span>
              {comment.authorUid === issue.reporterUid && (
                <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                  (Reporter)
                </span>
              )}
              {isReply && comment.replyToAuthorName && (
                <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                  replied to {comment.replyToAuthorName}
                </span>
              )}
            </div>
          </div>
          <span className="text-slate-400 dark:text-slate-400 font-mono-tabular shrink-0 pt-0.5">
            {formatShortDate(comment.createdAt)}
          </span>
        </div>

        <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
          {comment.body}
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs">
          <button
            type="button"
            onClick={() => handleToggleCommentLike(comment)}
            className={`min-h-[32px] inline-flex items-center gap-1 transition-colors rounded px-1 -ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              liked
                ? 'font-semibold text-red-600 dark:text-red-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
            <span className="font-mono-tabular">{Math.max(0, comment.likeCount || 0)}</span>
          </button>

          {!isReply && (
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth(
                    'You need an account to reply to comments.\nPlease sign in or register to continue.',
                  );
                  return;
                }
                setFlagCommentTarget(null);
                setRemoveCommentTarget(null);
                setReplyTarget(isReplyingHere ? null : comment);
                setReplyBody('');
              }}
              className="min-h-[32px] inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <CornerDownRight className="w-3.5 h-3.5" />
              <span>Reply</span>
            </button>
          )}

          {currentUser?.uid !== comment.authorUid && (
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth(
                    'You need an account to report an inappropriate comment.\nPlease sign in or register to continue.',
                  );
                  return;
                }
                setReplyTarget(null);
                setRemoveCommentTarget(null);
                setFlagCommentTarget(isFlaggingHere ? null : comment);
                setCommentFlagReason(COMMENT_FLAG_REASONS[0]);
                setCommentFlagDetails('');
              }}
              className="min-h-[32px] inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <Flag className="w-3 h-3" />
              <span>Report</span>
            </button>
          )}

          {isAdminForCountry && (
            <button
              type="button"
              onClick={() => {
                setReplyTarget(null);
                setFlagCommentTarget(null);
                setRemoveCommentTarget(isRemovingHere ? null : comment);
                setRemoveCommentReason('');
              }}
              className="min-h-[32px] inline-flex items-center gap-1 text-red-700 dark:text-red-400 hover:underline ml-auto rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>

        {/* Inline Reply Box */}
        {isReplyingHere && (
          <div className="pt-2 space-y-2">
            <textarea
              rows={2}
              maxLength={LIMITS.MAX_COMMENT_LEN}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={`Reply to ${displayAuthorName}...`}
              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReplyTarget(null);
                  setReplyBody('');
                }}
                className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={commentBusy}
                onClick={() => handlePostComment(comment)}
                className="px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
              >
                {commentBusy ? 'Posting...' : 'Post Reply'}
              </button>
            </div>
          </div>
        )}

        {/* Inline Comment Flag Form */}
        {isFlaggingHere && (
          <div className="p-3 rounded-lg bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Reason for reporting comment
            </label>
            <select
              value={commentFlagReason}
              onChange={(e) => setCommentFlagReason(e.target.value as CommentFlagReason)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            >
              {COMMENT_FLAG_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              maxLength={400}
              value={commentFlagDetails}
              onChange={(e) => setCommentFlagDetails(e.target.value)}
              placeholder="Optional details for the Global Administrator"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFlagCommentTarget(null)}
                className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmitCommentFlag}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                Submit Report
              </button>
            </div>
          </div>
        )}

        {/* Inline Admin Comment Removal */}
        {isRemovingHere && isAdminForCountry && (
          <div className="p-3 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2">
            <label className="block text-xs font-medium text-red-800 dark:text-red-300">
              Moderation reason (sent to comment author)
            </label>
            <input
              type="text"
              maxLength={LIMITS.MAX_REASON_LEN}
              value={removeCommentReason}
              onChange={(e) => setRemoveCommentReason(e.target.value)}
              placeholder="Explain why this comment violates community guidelines"
              className="w-full px-2.5 py-1.5 text-xs border border-red-200 dark:border-red-800 rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveCommentTarget(null)}
                className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleAdminRemoveComment}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                Confirm Removal
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      role="dialog"
      aria-label={`Issue details: ${issue.title}`}
      className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:left-auto sm:right-0 sm:top-16 z-[450] w-full sm:w-[440px] max-h-[86dvh] sm:max-h-none rounded-t-2xl sm:rounded-none bg-white dark:bg-[#0b162c] border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-[#1e3358] shadow-2xl flex flex-col"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1e3358] flex items-start justify-between gap-3 shrink-0">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium">
            <span
              className={`inline-block w-2.5 h-2.5 rounded-full ${
                issue.status === 'unresolved' ? 'bg-red-600' : 'bg-green-600'
              }`}
            />
            <span
              className={
                issue.status === 'unresolved'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-green-700 dark:text-green-400'
              }
            >
              {issue.status === 'unresolved' ? 'Unresolved' : 'Resolved'}
            </span>
            <span className="text-slate-300 dark:text-[#2a436e]" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600 dark:text-slate-400 truncate">{issue.category}</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white leading-snug">
            {issue.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close issue details"
          className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-[#11203d] shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {actionError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
            {actionSuccess}
          </div>
        )}

        {/* Quiet inline metadata */}
        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
          <div className="flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
            <span>
              {issue.community} · {issue.district} · {issue.region} · {issue.country}
            </span>
          </div>
          {(issue.addressNote || issue.digitalAddress) && (
            <div className="pl-5 text-slate-500 dark:text-slate-400">
              {[
                issue.addressNote,
                issue.digitalAddress ? `Digital address: ${issue.digitalAddress}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <div className="pl-5 text-slate-500 dark:text-slate-400">
            Reported <span className="font-mono-tabular">{formatShortDate(issue.createdAt)}</span>{' '}
            by {issue.reporterName} · Tier:{' '}
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              {TIER_LABELS[issue.escalationTier]}
            </span>
          </div>
          {issue.status === 'resolved' && (
            <div className="pl-5 text-green-700 dark:text-green-400">
              Resolved{' '}
              <span className="font-mono-tabular">
                {formatShortDate(issue.resolvedAt || issue.updatedAt)}
              </span>
              {resolvedRecent
                ? ` · Active on map for ${daysUntilArchive} more day${daysUntilArchive === 1 ? '' : 's'}`
                : ' · Archived from active map'}
            </div>
          )}
          {isAdminForCountry && issue.moderationStatus && issue.moderationStatus !== 'none' && (
            <div className="pl-5 text-amber-800 dark:text-amber-300 font-medium">
              Internal moderation status:{' '}
              {issue.hiddenByModeration
                ? 'Hidden from public map'
                : issue.moderationStatus === 'under_review'
                  ? 'Under Review (internal only)'
                  : issue.moderationStatus === 'dismissed'
                    ? 'Reviewed — Dismissed'
                    : 'Action Taken'}
            </div>
          )}
        </div>

        {/* Description */}
        <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
          {issue.description}
        </div>

        {/* Compact Engagement Strip: Likes & Comments count */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            disabled={likeBusy}
            onClick={handleToggleIssueLike}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              userLikedIssue
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                : 'border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#11203d] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#172a50]'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${userLikedIssue ? 'fill-current' : ''}`} />
            <span>{userLikedIssue ? 'Liked' : 'Like'}</span>
            <span className="font-mono-tabular">({displayedLikeCount})</span>
          </button>

          <a
            href="#echo-issue-comments"
            className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#11203d] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#172a50] flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Comments</span>
            <span className="font-mono-tabular">({displayedCommentCount})</span>
          </a>
        </div>

        {/* About Reporter (Visible to Verified Leaders & Admins) */}
        {showAboutReporter && (
          <section
            aria-label="About reporter"
            className="p-4 rounded-xl bg-slate-50/90 dark:bg-[#11203d]/75 border border-slate-200 dark:border-[#1e3358] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <User className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                <span>About Reporter</span>
              </div>
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {isResponsibleLeader
                  ? 'Area Leader Access'
                  : isVerifiedLeader
                    ? 'Verified Leader Access'
                    : 'Administrator Access'}
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Reporter</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {issue.reporterName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Reported On</dt>
                <dd className="font-mono-tabular font-medium text-slate-900 dark:text-white mt-0.5">
                  {formatShortDate(issue.createdAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Community &amp; Location</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {issue.community} · {issue.district} · {issue.region} · {issue.country}
                </dd>
              </div>
              {(issue.addressNote || issue.digitalAddress) && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">Landmark / Digital Address</dt>
                  <dd className="text-slate-800 dark:text-slate-200 mt-0.5">
                    {[
                      issue.addressNote,
                      issue.digitalAddress ? `Digital address: ${issue.digitalAddress}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-3 border-t border-slate-200/80 dark:border-[#1e3358] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                  <span>Contact Information</span>
                </div>
                {canAccessContact && !privateContact && (
                  <button
                    type="button"
                    disabled={contactLoading}
                    onClick={handleRevealContact}
                    className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                  >
                    {contactLoading ? 'Checking access...' : 'View Contact Information'}
                  </button>
                )}
              </div>

              {!privateContact && !contactError && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reveal the reporter&apos;s telephone number for official follow-up. Access is logged for auditing.
                </p>
              )}

              {contactError && (
                <p className="text-xs text-red-700 dark:text-red-400">{contactError}</p>
              )}

              {privateContact && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={`tel:${privateContact.telephone.replace(/\s+/g, '')}`}
                      className="font-mono-tabular text-sm font-semibold text-blue-700 dark:text-sky-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 rounded"
                    >
                      {privateContact.telephone}
                    </a>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(privateContact.telephone)}
                        className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] rounded-lg hover:bg-slate-100 dark:hover:bg-[#16294d] inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                      >
                        {copiedPhone ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      {privateContact.phoneStatus === 'unreachable_flagged'
                        ? 'Flagged unreachable'
                        : 'Self-reported (Not OTP verified)'}
                    </span>
                    {privateContact.phoneStatus !== 'unreachable_flagged' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleFlagPhoneUnreachable}
                        className="text-xs font-medium text-amber-800 dark:text-amber-400 hover:underline flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Mark Unreachable / Wrong Number</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Optional Photos & Reporter Post-Submission Image Attachments */}
        {(issue.photoUrls.length > 0 || isReporter) && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Attached photographs ({issue.photoUrls.length}
                {isReporter ? `/${LIMITS.MAX_PHOTOS}` : ''})
              </div>
              {isReporter && issue.photoUrls.length < LIMITS.MAX_PHOTOS && !showAttachForm && (
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setShowAttachForm(true);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Attach Images</span>
                </button>
              )}
            </div>

            {issue.photoUrls.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {issue.photoUrls.map((url, idx) =>
                  failedPhotos[url] ? (
                    <div
                      key={`${url}-${idx}`}
                      className="aspect-[4/3] rounded-lg border border-slate-200 dark:border-[#1e3358] bg-slate-100 dark:bg-[#11203d] flex flex-col items-center justify-center gap-1.5 p-3 text-center"
                    >
                      <ImageOff className="w-5 h-5 text-slate-400 dark:text-slate-500" />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Image unavailable
                      </span>
                    </div>
                  ) : (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => {
                        setEnlargedPhotoFailed(false);
                        setEnlargedPhoto(url);
                      }}
                      className="aspect-[4/3] rounded-lg border border-slate-200 dark:border-[#1e3358] overflow-hidden bg-slate-100 dark:bg-[#11203d] hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                    >
                      <img
                        src={url}
                        alt={`${issue.title} photograph ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedPhotos((prev) => ({...prev, [url]: true}))}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ),
                )}
              </div>
            ) : (
              isReporter &&
              !showAttachForm && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No photographs attached yet. You can attach photographic evidence at any time.
                </p>
              )
            )}

            {isReporter && issue.photoUrls.length >= LIMITS.MAX_PHOTOS && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Maximum {LIMITS.MAX_PHOTOS} photographs attached to this report.
              </p>
            )}

            {isReporter && showAttachForm && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Attach additional photographic evidence
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {issue.photoUrls.length + stagedPhotoUrls.length}/{LIMITS.MAX_PHOTOS}
                  </span>
                </div>

                {stagedPhotoUrls.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {stagedPhotoUrls.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative aspect-square rounded-lg border border-slate-200 dark:border-[#2a436e] overflow-hidden bg-slate-100 dark:bg-[#0b162c]"
                      >
                        {failedPhotos[url] ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center">
                            <ImageOff className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Unavailable
                            </span>
                          </div>
                        ) : (
                          <img
                            src={url}
                            alt={`Pending attachment ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            onError={() => setFailedPhotos((prev) => ({...prev, [url]: true}))}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          disabled={busy || uploadingPhotos}
                          onClick={() =>
                            setStagedPhotoUrls((prev) =>
                              prev.filter((_, itemIdx) => itemIdx !== idx),
                            )
                          }
                          aria-label={`Remove pending image ${idx + 1}`}
                          className="absolute top-1 right-1 p-1 bg-slate-900/80 text-white rounded-md hover:bg-slate-900 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {remainingPhotoSlots > 0 && (
                  <label className="flex items-center justify-center gap-2 py-2.5 px-3 border border-dashed border-slate-300 dark:border-[#2a436e] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0b162c] hover:bg-slate-50 dark:hover:bg-[#16294d] cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>
                      {uploadingPhotos
                        ? 'Uploading image...'
                        : `Choose images (JPEG, PNG, WebP · ${remainingPhotoSlots} left)`}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingPhotos || busy}
                      onChange={handleAdditionalPhotoUpload}
                      className="hidden"
                    />
                  </label>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy || uploadingPhotos}
                    onClick={() => {
                      setShowAttachForm(false);
                      setStagedPhotoUrls([]);
                    }}
                    className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy || uploadingPhotos || stagedPhotoUrls.length === 0}
                    onClick={handleSaveAttachedPhotos}
                    className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
                  >
                    {busy ? 'Attaching...' : 'Save Attached Images'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {enlargedPhoto && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Enlarged issue photograph"
            className="fixed inset-0 z-[600] bg-slate-950/85 dark:bg-[#020617]/92 flex items-center justify-center p-4"
            onClick={() => setEnlargedPhoto(null)}
          >
            <button
              type="button"
              onClick={() => setEnlargedPhoto(null)}
              aria-label="Close enlarged photograph"
              className="fixed top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <X className="w-5 h-5" />
            </button>
            {enlargedPhotoFailed ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="px-6 py-8 rounded-xl border border-slate-700 dark:border-[#2a436e] bg-slate-900 text-slate-200 flex flex-col items-center justify-center gap-2 text-center shadow-2xl"
              >
                <ImageOff className="w-7 h-7 text-slate-400" />
                <p className="text-sm font-medium">Image unavailable</p>
              </div>
            ) : (
              <img
                src={enlargedPhoto}
                alt="Enlarged issue photograph"
                referrerPolicy="no-referrer"
                onClick={(e) => e.stopPropagation()}
                onError={() => setEnlargedPhotoFailed(true)}
                className="max-h-[85vh] max-w-full rounded-xl border border-slate-700 dark:border-[#2a436e] shadow-2xl"
              />
            )}
          </div>
        )}

        {/* Confirmations Section */}
        <div className="pt-4 border-t border-slate-200 dark:border-[#1e3358] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Community Confirmations (
              <span className="font-mono-tabular">{issue.confirmationCount}</span>)
            </div>
            {!isReporter && !alreadyConfirmed && issue.status === 'unresolved' && !showConfirmForm && (
              <button
                type="button"
                onClick={handleConfirmClick}
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                I Witnessed This
              </button>
            )}
          </div>

          {isReporter && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You reported this issue. Other community members can confirm if they have witnessed it.
            </p>
          )}
          {alreadyConfirmed && (
            <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              <span>You confirmed witnessing this issue.</span>
            </div>
          )}

          {showConfirmForm && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-2.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Optional witness observation
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={confirmNote}
                onChange={(e) => setConfirmNote(e.target.value)}
                placeholder="Briefly describe what you witnessed (optional)"
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmForm(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSubmitConfirmation}
                  className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
                >
                  {busy ? 'Confirming...' : 'Submit Confirmation'}
                </button>
              </div>
            </div>
          )}

          {loadingConf ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading confirmations...</p>
          ) : confirmations.length > 0 ? (
            <div className="space-y-2">
              {confirmations.map((c) => (
                <div
                  key={c.uid}
                  className="text-xs text-slate-700 dark:text-slate-300 py-1.5 border-b border-slate-100 dark:border-[#1e3358] last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-white">{c.userName}</span>
                    <span className="text-slate-400 dark:text-slate-400 font-mono-tabular">
                      {formatShortDate(c.createdAt)}
                    </span>
                  </div>
                  {c.note && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{c.note}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No community confirmations recorded yet.
            </p>
          )}
        </div>

        {/* Comments & Replies Section */}
        <div
          id="echo-issue-comments"
          className="pt-4 border-t border-slate-200 dark:border-[#1e3358] space-y-3"
        >
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Community Discussion (<span className="font-mono-tabular">{displayedCommentCount}</span>)
          </div>

          {currentUser ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <UserAvatar
                  size="xs"
                  name={currentUser.fullName}
                  avatarUrl={currentUser.avatarUrl}
                />
                <span className="truncate">
                  Commenting as <span className="font-medium text-slate-900 dark:text-white">{currentUser.fullName}</span>
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={LIMITS.MAX_COMMENT_LEN}
                value={newCommentBody}
                onChange={(e) => setNewCommentBody(e.target.value)}
                placeholder="Share a factual update or helpful community observation..."
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={commentBusy || !newCommentBody.trim()}
                  onClick={() => handlePostComment(null)}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{commentBusy ? 'Posting...' : 'Post Comment'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-3">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Sign in to post comments, reply, or like updates.
              </span>
              <button
                type="button"
                onClick={() =>
                  onRequireAuth(
                    'You need an account to comment or like community reports.\nPlease sign in or register to continue.',
                  )
                }
                className="px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            </div>
          )}

          {loadingComments ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading comments...</p>
          ) : topComments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No comments yet. Start the discussion if you have local information.
            </p>
          ) : (
            <div className="space-y-3">
              {topComments.map((comment) => {
                const replies = repliesByParent[comment.id] || [];
                return (
                  <div key={comment.id} className="space-y-1.5">
                    {renderCommentCard(comment, false)}
                    {replies.length > 0 && (
                      <div className="space-y-1.5">
                        {replies.map((reply) => renderCommentCard(reply, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Reporter Resolution Action */}
        {isReporter && issue.status === 'unresolved' && (
          <div className="pt-4 border-t border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Has this problem been fixed in your community?
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkResolved}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Resolved</span>
            </button>
          </div>
        )}

        {/* Issue Escalation Section */}
        {issue.status === 'unresolved' && escalationCheck.nextTier && (
          <div className="pt-4 border-t border-slate-200 dark:border-[#1e3358] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Escalation ({TIER_LABELS[issue.escalationTier]})
              </div>
              {(canLeaderEscalate || (currentUser && escalationCheck.eligible)) &&
                !showEscalateForm && (
                  <button
                    type="button"
                    onClick={() => setShowEscalateForm(true)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#11203d] rounded-lg hover:bg-slate-50 dark:hover:bg-[#172a50] flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Escalate to {TIER_LABELS[escalationCheck.nextTier]}</span>
                  </button>
                )}
            </div>

            {issue.escalationReason && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Latest escalation note: {issue.escalationReason}
              </p>
            )}

            {!canLeaderEscalate && !escalationCheck.eligible && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                Community-backed escalation unlocks at {LIMITS.ESCALATION_MIN_CONFIRMATIONS}{' '}
                confirmations &amp; {LIMITS.ESCALATION_WAIT_DAYS} days unresolved (
                {issue.confirmationCount}/{LIMITS.ESCALATION_MIN_CONFIRMATIONS} confirmations ·{' '}
                {escalationCheck.daysElapsed}/{LIMITS.ESCALATION_WAIT_DAYS} days).
              </p>
            )}

            {showEscalateForm && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-2.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason for escalating to {TIER_LABELS[escalationCheck.nextTier]}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={escalateReason}
                  onChange={(e) => setEscalateReason(e.target.value)}
                  placeholder="Explain why higher-level attention is needed"
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEscalateForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEscalate}
                    className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-50"
                  >
                    Confirm Escalation
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Moderation, Report Flagging & Authorized Deletion */}
        <div className="pt-4 border-t border-slate-200 dark:border-[#1e3358] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!isReporter && (
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth(
                      'You need an account to report a community issue.\nPlease sign in or register to continue.',
                    );
                    return;
                  }
                  setShowFlagForm(!showFlagForm);
                }}
                className="min-h-[32px] text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report issue</span>
              </button>
            )}

            <div className="flex items-center gap-3 ml-auto">
              {isAdminForCountry && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setShowAdminModForm(!showAdminModForm);
                  }}
                  className="min-h-[32px] text-xs font-medium text-amber-800 dark:text-amber-300 hover:underline flex items-center gap-1"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{issue.hiddenByModeration ? 'Moderate / Restore' : 'Moderate Report'}</span>
                </button>
              )}

              {canDeleteIssue && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setShowAdminModForm(false);
                    setShowDeleteConfirm(!showDeleteConfirm);
                  }}
                  className="min-h-[32px] text-xs font-medium text-red-700 dark:text-red-400 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Report</span>
                </button>
              )}
            </div>
          </div>

          {showDeleteConfirm && canDeleteIssue && (
            <div className="p-3.5 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2.5">
              <p className="text-xs text-red-900 dark:text-red-200 leading-relaxed">
                Deleting this report permanently removes it from the active map, public visibility,
                and community confirmations. This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowDeleteConfirm(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteIssue}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          {showAdminModForm && isAdminForCountry && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-2.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Administrator moderation note (required for Under Review / Hide)
              </label>
              <textarea
                rows={2}
                maxLength={LIMITS.MAX_REASON_LEN}
                value={adminModNote}
                onChange={(e) => setAdminModNote(e.target.value)}
                placeholder="Explain the moderation review or removal reason"
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminModForm(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                {!issue.hiddenByModeration && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdminVisibilityAction('under_review')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] rounded-lg hover:bg-slate-100 dark:hover:bg-[#16294d]"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdminVisibilityAction('hide')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                    >
                      Hide from Map
                    </button>
                  </>
                )}
                {issue.hiddenByModeration && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAdminVisibilityAction('restore')}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg"
                  >
                    Restore to Map
                  </button>
                )}
              </div>
            </div>
          )}

          {showFlagForm && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/70 border border-slate-200 dark:border-[#1e3358] space-y-2.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reason for reporting this issue
              </label>
              <select
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value as FlagReason)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              >
                {FLAG_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                maxLength={400}
                value={flagDetails}
                onChange={(e) => setFlagDetails(e.target.value)}
                placeholder="Optional explanation for moderators"
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#0b162c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFlagForm(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFlagSubmit}
                  className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300"
                >
                  Submit Report
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
