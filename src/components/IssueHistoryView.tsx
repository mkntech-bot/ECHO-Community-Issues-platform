import {useEffect, useState} from 'react';
import {ExternalLink, EyeOff, Loader2, MoreVertical, RotateCcw, Search, Trash2, X} from 'lucide-react';
import {
  type AdminRecord,
  type CommunityIssue,
  ESCALATION_TIERS,
  ISSUE_CATEGORIES,
  TIER_LABELS,
  type UserProfile,
  type VerifiedLeaderDirectory,
} from '../lib/echoTypes';
import {
  doesLeaderCoverIssue,
  formatShortDate,
  isResolvedRecentlyForMap,
  timestampToMs,
} from '../lib/echoLogic';
import {deleteCommunityIssue} from '../lib/echoService';
import {formatAuthOrFirestoreError} from '../lib/firebase';

const HIDDEN_HISTORY_STORAGE_PREFIX = 'echo_hidden_history_v1:';

interface IssueHistoryViewProps {
  issues: CommunityIssue[];
  currentUser: UserProfile | null;
  myLeaderDir: VerifiedLeaderDirectory | null;
  adminRecord?: AdminRecord | null;
  onSelectIssue: (issue: CommunityIssue) => void;
  onIssueDeleted?: () => void;
}

export function IssueHistoryView({
  issues,
  currentUser,
  myLeaderDir,
  adminRecord = null,
  onSelectIssue,
  onIssueDeleted,
}: IssueHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unresolved' | 'resolved_recent' | 'resolved_archived'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [scopeTab, setScopeTab] = useState<'public' | 'mine' | 'leader_area'>('public');
  const [sortBy, setSortBy] = useState<'newest' | 'confirmations' | 'oldest_unresolved'>('newest');

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteIssue, setConfirmDeleteIssue] = useState<CommunityIssue | null>(null);
  const [deletingIssue, setDeletingIssue] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const hiddenStorageKey = `${HIDDEN_HISTORY_STORAGE_PREFIX}${currentUser?.uid || 'guest'}`;
  const [hiddenHistoryIds, setHiddenHistoryIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(hiddenStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setHiddenHistoryIds(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
    } catch {
      setHiddenHistoryIds([]);
    }
  }, [hiddenStorageKey]);

  useEffect(() => {
    if (!openMenuId) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-history-menu]')) {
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
    if (!confirmDeleteIssue) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingIssue) {
        setConfirmDeleteIssue(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDeleteIssue, deletingIssue]);

  const hiddenIdSet = new Set(hiddenHistoryIds);
  const countries = Array.from(new Set(issues.map((i) => i.country))).sort();

  const canDeleteIssue = (issue: CommunityIssue): boolean => {
    if (!currentUser) return false;
    if (!currentUser.suspended && issue.reporterUid === currentUser.uid) return true;
    if (
      adminRecord?.active &&
      (adminRecord.role === 'global_admin' || adminRecord.assignedCountry === issue.country)
    ) {
      return true;
    }
    return false;
  };

  const persistHiddenIds = (nextIds: string[]) => {
    setHiddenHistoryIds(nextIds);
    try {
      if (nextIds.length === 0) {
        localStorage.removeItem(hiddenStorageKey);
      } else {
        localStorage.setItem(hiddenStorageKey, JSON.stringify(nextIds));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleHideFromHistory = (issue: CommunityIssue) => {
    setOpenMenuId(null);
    setActionError(null);
    if (!hiddenIdSet.has(issue.id)) {
      persistHiddenIds([...hiddenHistoryIds, issue.id]);
    }
    setActionMessage(`"${issue.title}" removed from your history list.`);
  };

  const handleRestoreHiddenHistory = () => {
    persistHiddenIds([]);
    setActionError(null);
    setActionMessage('Hidden history items restored.');
  };

  const handleConfirmDeleteIssue = async () => {
    if (!confirmDeleteIssue || deletingIssue) return;
    setDeletingIssue(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const deletedTitle = confirmDeleteIssue.title;
      await deleteCommunityIssue(confirmDeleteIssue.id);
      setConfirmDeleteIssue(null);
      setActionMessage(`Report "${deletedTitle}" deleted permanently.`);
      onIssueDeleted?.();
    } catch (err) {
      setActionError(formatAuthOrFirestoreError(err, 'Could not delete report.'));
      setConfirmDeleteIssue(null);
    } finally {
      setDeletingIssue(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    countryFilter !== 'all' ||
    tierFilter !== 'all' ||
    sortBy !== 'newest';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setCountryFilter('all');
    setTierFilter('all');
    setSortBy('newest');
  };

  const filtered = issues
    .filter((issue) => {
      if (issue.hiddenByModeration) return false;
      if (hiddenIdSet.has(issue.id)) return false;

      if (scopeTab === 'mine' && currentUser && issue.reporterUid !== currentUser.uid) return false;
      if (scopeTab === 'leader_area' && !doesLeaderCoverIssue(myLeaderDir, issue)) return false;

      if (statusFilter === 'unresolved' && issue.status !== 'unresolved') return false;
      if (statusFilter === 'resolved_recent' && !(issue.status === 'resolved' && isResolvedRecentlyForMap(issue))) {
        return false;
      }
      if (statusFilter === 'resolved_archived' && !(issue.status === 'resolved' && !isResolvedRecentlyForMap(issue))) {
        return false;
      }

      if (categoryFilter !== 'all' && issue.category !== categoryFilter) return false;
      if (countryFilter !== 'all' && issue.country !== countryFilter) return false;
      if (tierFilter !== 'all' && issue.escalationTier !== tierFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${issue.title} ${issue.description} ${issue.community} ${issue.district} ${issue.country}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'confirmations') return b.confirmationCount - a.confirmationCount;
      if (sortBy === 'oldest_unresolved') {
        if (a.status !== b.status) return a.status === 'unresolved' ? -1 : 1;
        return timestampToMs(a.createdAt) - timestampToMs(b.createdAt);
      }
      return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
    });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Issue History &amp; Archive</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Browse active problems and permanently archived resolved issues across communities.
          </p>
        </div>

        {/* Scope Switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0b162c] border border-slate-200/80 dark:border-[#1e3358] rounded-xl self-start max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setScopeTab('public')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
              scopeTab === 'public'
                ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Communities
          </button>
          {currentUser && (
            <button
              type="button"
              onClick={() => setScopeTab('mine')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                scopeTab === 'mine'
                  ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              My Reports
            </button>
          )}
          {myLeaderDir?.active && (
            <button
              type="button"
              onClick={() => setScopeTab('leader_area')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                scopeTab === 'leader_area'
                  ? 'bg-white dark:bg-[#16294d] text-blue-700 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              My Responsibility Area
            </button>
          )}
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, community, district..."
              aria-label="Search issue history"
              className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className={`h-10 px-3 text-xs border rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400 ${
              statusFilter !== 'all'
                ? 'border-blue-500 dark:border-sky-400'
                : 'border-slate-200 dark:border-[#2a436e]'
            }`}
          >
            <option value="all">All statuses (incl. archive)</option>
            <option value="unresolved">Active Unresolved</option>
            <option value="resolved_recent">Resolved (≤3 days)</option>
            <option value="resolved_archived">Archived Resolved (&gt;3 days)</option>
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={`h-10 px-3 text-xs border rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400 ${
              categoryFilter !== 'all'
                ? 'border-blue-500 dark:border-sky-400'
                : 'border-slate-200 dark:border-[#2a436e]'
            }`}
          >
            <option value="all">All categories</option>
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by country"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className={`h-10 px-3 text-xs border rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400 ${
              countryFilter !== 'all'
                ? 'border-blue-500 dark:border-sky-400'
                : 'border-slate-200 dark:border-[#2a436e]'
            }`}
          >
            <option value="all">All countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Filter by escalation tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className={`w-full h-10 px-2.5 text-xs border rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400 ${
                tierFilter !== 'all'
                  ? 'border-blue-500 dark:border-sky-400'
                  : 'border-slate-200 dark:border-[#2a436e]'
              }`}
            >
              <option value="all">All tiers</option>
              {ESCALATION_TIERS.map((t) => (
                <option key={t} value={t}>
                  {TIER_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort results"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full h-10 px-2.5 text-xs border border-slate-200 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            >
              <option value="newest">Newest</option>
              <option value="confirmations">Most confirmed</option>
              <option value="oldest_unresolved">Longest unresolved</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">{filtered.length}</span>{' '}
            {filtered.length === 1 ? 'record' : 'records'}
          </span>
          <div className="flex items-center gap-3">
            {hiddenHistoryIds.length > 0 && (
              <button
                type="button"
                onClick={handleRestoreHiddenHistory}
                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium hover:text-blue-700 dark:hover:text-sky-400 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restore {hiddenHistoryIds.length} hidden</span>
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-blue-700 dark:text-sky-400 font-medium hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset filters</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {actionMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            aria-label="Dismiss message"
            className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {actionError && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="text-red-700 dark:text-red-300 hover:opacity-75 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Results List */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2 rounded-xl">
            <p className="text-sm font-medium text-slate-900 dark:text-white">No matching community issues</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust your search or status filter to inspect archived records.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 border border-blue-200 dark:border-[#2a436e] rounded-lg hover:bg-blue-50 dark:hover:bg-[#11203d] transition-colors"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          filtered.map((issue, idx) => {
            const archived = issue.status === 'resolved' && !isResolvedRecentlyForMap(issue);
            const deletable = canDeleteIssue(issue);
            const isMenuOpen = openMenuId === issue.id;
            const openUpward = filtered.length > 1 && idx >= filtered.length - 1;

            return (
              <div
                key={issue.id}
                className="px-4 sm:px-5 py-4 hover:bg-slate-50 dark:hover:bg-[#11203d] transition-colors flex items-center justify-between gap-3 first:rounded-t-xl last:rounded-b-xl"
              >
                <button
                  type="button"
                  onClick={() => onSelectIssue(issue)}
                  className="flex-1 min-w-0 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 cursor-pointer"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className="flex items-center gap-1.5 font-medium">
                        <span
                          className={`w-2 h-2 rounded-full inline-block ${
                            issue.status === 'unresolved' ? 'bg-red-600' : 'bg-green-600'
                          }`}
                        />
                        <span className={issue.status === 'unresolved' ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'}>
                          {issue.status === 'unresolved'
                            ? 'Unresolved'
                            : archived
                              ? 'Resolved (Archived)'
                              : 'Resolved'}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{issue.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {issue.community}, {issue.district}, {issue.country}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{issue.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Reported <span className="font-mono-tabular">{formatShortDate(issue.createdAt)}</span> · Tier:{' '}
                      {TIER_LABELS[issue.escalationTier]}
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5">
                    <div className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white">
                      {issue.confirmationCount}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">confirmations</div>
                  </div>
                </button>

                <div data-history-menu className="relative shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => setOpenMenuId((cur) => (cur === issue.id ? null : issue.id))}
                    aria-label={`More actions for ${issue.title}`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#172a50] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {isMenuOpen && (
                    <div
                      role="menu"
                      aria-label="History record actions"
                      className={`absolute right-0 w-48 rounded-xl bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] shadow-xl py-1.5 z-[300] ${
                        openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                      }`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          onSelectIssue(issue);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>View details</span>
                      </button>

                      <div className="my-1 border-t border-slate-100 dark:border-[#1e3358]" />

                      {deletable ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setConfirmDeleteIssue(issue);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Delete report</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleHideFromHistory(issue)}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#11203d] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>Remove from my history</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Confirm Permanent Report Delete Modal */}
      {confirmDeleteIssue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-history-title"
          className="fixed inset-0 z-[600] bg-slate-950/55 dark:bg-[#020617]/80 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="space-y-1.5">
              <h2
                id="confirm-delete-history-title"
                className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white"
              >
                Delete community report?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Are you sure you want to permanently delete{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  &ldquo;{confirmDeleteIssue.title}&rdquo;
                </span>
                ? This removes the report from both the live community map and history archive.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingIssue}
                onClick={() => setConfirmDeleteIssue(null)}
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a436e] rounded-lg hover:bg-slate-50 dark:hover:bg-[#11203d] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingIssue}
                onClick={handleConfirmDeleteIssue}
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {deletingIssue ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Delete Report</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
