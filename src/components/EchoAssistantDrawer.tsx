import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  FileText,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchAgentAuditLogs,
  fetchAgentContext,
  sendAgentChatMessage,
  type AgentAuditEntry,
  type AgentChatMessage,
  type AgentContextInfo,
  type AgentPreparedDraft,
} from '../lib/echoAgentClient';
import type {CommunityIssue} from '../lib/echoTypes';

interface EchoAssistantDrawerProps {
  open: boolean;
  authIdentityKey: string;
  issues: CommunityIssue[];
  onClose: () => void;
  onOpenIssue: (issue: CommunityIssue) => void;
}

const TOOL_LABELS: Record<string, string> = {
  getPlatformGuide: 'ECHO Platform Guide',
  analyzeDraftReport: 'Draft Report Guidance',
  searchAuthorizedReports: 'Authorized Community Reports',
  getReportDetails: 'Report Details & Comments',
  countAndGroupReports: 'Observed Report Summary',
  analyzeReportingPatterns: 'Community Pattern Review',
  generateCommunitySummary: 'Leadership Intelligence Summary',
  prepareDraftAnnouncement: 'Announcement Draft',
  prepareFollowUpReminder: 'Follow-Up Reminder Draft',
  getModerationAndLeaderQueueOverview: 'Verification & Moderation Overview',
};

const ROLE_LABELS: Record<string, string> = {
  verified_leader: 'Verified Leader',
  country_admin: 'Country Admin',
  global_admin: 'Global Admin',
};

const ACTION_LABELS: Record<string, string> = {
  agent_chat: 'Assistant Inquiry',
  analyze_report_draft: 'Draft Check',
};

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null = regex.exec(text);
  let keyIdx = 0;

  while (match !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyIdx}`} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyIdx}`}
          className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-[#172a50] text-[12px] font-mono"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    keyIdx += 1;
    lastIdx = regex.lastIndex;
    match = regex.exec(text);
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

function SafeAgentMarkdown({content}: {content: string}) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keySuffix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keySuffix}`} className="list-disc pl-4 space-y-1 my-1.5">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      flushList(idx);
      const headingText = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <div
          key={`h-${idx}`}
          className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-sky-400 pt-2 pb-0.5"
        >
          {renderInlineMarkdown(headingText)}
        </div>,
      );
      return;
    }

    if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^([-*]|\d+\.)\s+/, ''));
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed my-1">
        {renderInlineMarkdown(line)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className="text-[13px] text-slate-700 dark:text-slate-200 space-y-0.5">{blocks}</div>;
}

function DraftApprovalCard({
  draft,
  issues,
  onOpenIssue,
}: {
  draft: AgentPreparedDraft;
  issues: CommunityIssue[];
  onOpenIssue: (issue: CommunityIssue) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in sandbox; ignore silently
    }
  };

  const matchedIssues = draft.relatedIssueIds
    .map((id) => issues.find((i) => i.id === id))
    .filter((i): i is CommunityIssue => Boolean(i));

  return (
    <div className="mt-2.5 rounded-lg border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>
              AI Draft · {draft.draftType === 'announcement' ? 'Community Announcement' : 'Follow-Up Reminder'} · Requires Human Approval
            </span>
          </div>
          <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
            {draft.title}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Audience: {draft.audience}
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[32px] px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-600/50 bg-white dark:bg-[#0b162c] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#11203d] inline-flex items-center gap-1 shrink-0"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-[#081124] border border-amber-200/70 dark:border-amber-800/40 rounded-md p-2.5 leading-relaxed">
        {draft.body}
      </pre>

      <div className="text-[11px] text-amber-900 dark:text-amber-200">
        {draft.recommendedNextStep}
      </div>

      {matchedIssues.length > 0 && (
        <div className="pt-1 flex flex-wrap gap-1.5">
          {matchedIssues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => onOpenIssue(issue)}
              className="px-2 py-1 rounded border border-slate-300 dark:border-[#2a436e] bg-white dark:bg-[#0b162c] text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:underline"
            >
              Open: {issue.title.slice(0, 42)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function EchoAssistantDrawer({
  open,
  authIdentityKey,
  issues,
  onClose,
  onOpenIssue,
}: EchoAssistantDrawerProps) {
  const [contextInfo, setContextInfo] = useState<AgentContextInfo | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedTools, setExpandedTools] = useState<Record<number, boolean>>({});
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AgentAuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAuthKeyRef = useRef<string>(authIdentityKey);

  // Reset conversation cleanly when auth role/user changes
  useEffect(() => {
    if (lastAuthKeyRef.current !== authIdentityKey) {
      lastAuthKeyRef.current = authIdentityKey;
      setMessages([]);
      setExpandedTools({});
      setError(null);
      setAuditOpen(false);
      setAuditLogs([]);
    }
  }, [authIdentityKey]);

  // Load authoritative access context whenever opened or auth identity updates
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setContextLoading(true);
    fetchAgentContext()
      .then((info) => {
        if (!cancelled) {
          setContextInfo(info);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to connect to ECHO AI.');
        }
      })
      .finally(() => {
        if (!cancelled) setContextLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, authIdentityKey]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length, sending]);

  if (!open) return null;

  const isAdminViewer =
    contextInfo?.role === 'country_admin' || contextInfo?.role === 'global_admin';

  const handleToggleAudit = async () => {
    if (auditOpen) {
      setAuditOpen(false);
      return;
    }
    setAuditOpen(true);
    setAuditLoading(true);
    setAuditError(null);
    try {
      const data = await fetchAgentAuditLogs();
      setAuditLogs(data.logs);
    } catch (err) {
      setAuditLogs([]);
      setAuditError(err instanceof Error ? err.message : 'Unable to load AI activity audit trail.');
    } finally {
      setAuditLoading(false);
    }
  };

  const submitPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    setError(null);
    const historySnapshot = messages.slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, {role: 'user', text: trimmed}]);
    setInput('');
    setSending(true);

    try {
      const res = await sendAgentChatMessage({
        message: trimmed,
        history: historySnapshot,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          toolsUsed: res.toolsUsed,
          draftsPrepared: res.draftsPrepared,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ECHO AI could not process that request.');
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt(input);
  };

  const handleResetChat = () => {
    setMessages([]);
    setExpandedTools({});
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ECHO AI Community Intelligence Assistant"
      className="fixed inset-0 z-[495] bg-slate-950/35 dark:bg-[#020617]/75 flex justify-end"
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />

      <aside className="w-full sm:w-[460px] max-w-full h-full supports-[height:100dvh]:h-[100dvh] bg-white dark:bg-[#0b162c] border-l border-slate-200 dark:border-[#1e3358] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 dark:border-[#1e3358] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
                ECHO AI
              </h2>
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>
                {contextLoading
                  ? 'Verifying scope...'
                  : contextInfo?.scopeLabel || 'Public Platform Assistant'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isAdminViewer && (
              <button
                type="button"
                onClick={handleToggleAudit}
                title="View recent AI activity audit log"
                aria-label="Toggle AI audit trail"
                aria-expanded={auditOpen}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400 ${
                  auditOpen
                    ? 'bg-blue-50 dark:bg-[#172a50] text-blue-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#11203d]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Audit</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                title="New conversation"
                aria-label="Start new conversation"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#11203d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ECHO AI"
              className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#11203d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Access & Safety Notice */}
        <div className="px-4 sm:px-5 py-2 bg-slate-50 dark:bg-[#081124] border-b border-slate-200 dark:border-[#1e3358] text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
          {contextInfo?.accessLevel === 'authorized'
            ? 'Authorized intelligence mode · Scoped strictly to your verified leadership/admin region. Drafts always require human approval.'
            : 'Public guidance mode · Ask how ECHO works or paste a draft report for suggestions. Leadership analytics require verification.'}
        </div>

        {/* Optional Admin Audit Panel */}
        {auditOpen && isAdminViewer && (
          <div className="px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-[#081124] border-b border-slate-200 dark:border-[#1e3358] max-h-52 overflow-y-auto shrink-0 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
              <span>Recent AI Activity Log (Non-PII)</span>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {auditLogs.length} entries
              </span>
            </div>
            {auditLoading ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading audit records...</span>
              </div>
            ) : auditError ? (
              <p className="text-xs text-red-700 dark:text-red-300">{auditError}</p>
            ) : auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No AI agent sessions recorded on this server instance yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {auditLogs.slice(0, 12).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2 rounded-lg bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <span>
                        {ROLE_LABELS[entry.actorRole] || entry.actorRole} · {entry.country === 'ALL' ? 'Global' : entry.country}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                        {new Date(entry.createdAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">
                      {ACTION_LABELS[entry.action] || entry.action} · {entry.toolSummary} · {entry.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages Scroll Viewport */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#11203d]/60 border border-slate-200 dark:border-[#1e3358] space-y-1.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  <span>ECHO Community Intelligence Agent</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {contextInfo?.accessLevel === 'authorized'
                    ? 'Ask natural-language questions about unresolved reports, recurring categories, location clusters, or draft community announcements within your authorized area.'
                    : 'Ask how ECHO reporting and escalations work, or paste a draft issue description to get category recommendations and duplicate checks.'}
                </p>
              </div>

              {contextInfo?.suggestedQuestions && contextInfo.suggestedQuestions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Suggested Prompts
                  </div>
                  <div className="space-y-2">
                    {contextInfo.suggestedQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={sending}
                        onClick={() => void submitPrompt(q)}
                        className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#081124] hover:border-blue-500 dark:hover:border-sky-400 hover:bg-slate-50 dark:hover:bg-[#11203d] text-xs text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const toolsExpanded = Boolean(expandedTools[idx]);
              return (
                <div
                  key={idx}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                      isUser
                        ? 'bg-[#0f295c] text-white dark:bg-sky-400 dark:text-slate-950 text-[13px] leading-relaxed'
                        : 'bg-slate-50 dark:bg-[#11203d]/75 border border-slate-200 dark:border-[#1e3358] w-full'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : (
                      <>
                        <SafeAgentMarkdown content={msg.text} />

                        {msg.draftsPrepared &&
                          msg.draftsPrepared.map((draft) => (
                            <DraftApprovalCard
                              key={draft.id}
                              draft={draft}
                              issues={issues}
                              onOpenIssue={(issue) => {
                                onOpenIssue(issue);
                                onClose();
                              }}
                            />
                          ))}

                        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-[#1e3358]">
                            <button
                              type="button"
                              aria-expanded={toolsExpanded}
                              onClick={() =>
                                setExpandedTools((prev) => ({
                                  ...prev,
                                  [idx]: !prev[idx],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
                            >
                              {toolsExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                              <span>
                                Sources reviewed ({msg.toolsUsed.length})
                              </span>
                            </button>
                            {toolsExpanded && (
                              <ul className="mt-1 pl-4 text-[11px] text-slate-500 dark:text-slate-400 list-disc space-y-0.5">
                                {msg.toolsUsed.map((toolName) => (
                                  <li key={toolName}>{TOOL_LABELS[toolName] || toolName}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-1">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-sky-400" />
              <span>Querying authorized records and reasoning...</span>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-[#1e3358] bg-white dark:bg-[#0b162c] shrink-0 space-y-1.5"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              aria-label="Message ECHO AI"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitPrompt(input);
                }
              }}
              placeholder={
                contextInfo?.accessLevel === 'authorized'
                  ? 'Ask about patterns, unresolved reports, or draft an update...'
                  : 'Ask how ECHO works or paste a draft issue report...'
              }
              maxLength={2500}
              className="flex-1 resize-none px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message to ECHO AI"
              className="min-h-[44px] min-w-[44px] px-3.5 rounded-lg bg-[#0f295c] dark:bg-sky-400 text-white dark:text-slate-950 hover:bg-[#173b82] dark:hover:bg-sky-300 disabled:opacity-45 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-sky-400"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500">
            AI recommendations are advisory only · Never fabricates report data or acts without approval
          </div>
        </form>
      </aside>
    </div>
  );
}
