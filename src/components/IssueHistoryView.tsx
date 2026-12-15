import {useState} from 'react';
import {RotateCcw, Search} from 'lucide-react';
import {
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

interface IssueHistoryViewProps {
  issues: CommunityIssue[];
  currentUser: UserProfile | null;
  myLeaderDir: VerifiedLeaderDirectory | null;
  onSelectIssue: (issue: CommunityIssue) => void;
}

export function IssueHistoryView({
  issues,
  currentUser,
  myLeaderDir,
  onSelectIssue,
}: IssueHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unresolved' | 'resolved_recent' | 'resolved_archived'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [scopeTab, setScopeTab] = useState<'public' | 'mine' | 'leader_area'>('public');
  const [sortBy, setSortBy] = useState<'newest' | 'confirmations' | 'oldest_unresolved'>('newest');

  const countries = Array.from(new Set(issues.map((i) => i.country))).sort();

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

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">{filtered.length}</span>{' '}
            {filtered.length === 1 ? 'record' : 'records'}
          </span>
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

      {/* Results List */}
      <div className="bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl divide-y divide-slate-200 dark:divide-[#1e3358] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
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
          filtered.map((issue) => {
            const archived = issue.status === 'resolved' && !isResolvedRecentlyForMap(issue);
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => onSelectIssue(issue)}
                className="w-full text-left px-5 py-4 hover:bg-slate-50 dark:hover:bg-[#11203d] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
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
            );
          })
        )}
      </div>
    </div>
  );
}
