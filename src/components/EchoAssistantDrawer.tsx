import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  Copy,
  FileText,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  TrendingUp,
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
import {EchoRobotAvatar} from './EchoRobotAvatar';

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

function getPromptIcon(text: string): ReactNode {
  const lower = text.toLowerCase();
  if (/pattern|trend|repeat|recurring|cluster|spike/.test(lower)) {
    return <TrendingUp className="w-4 h-4 shrink-0" />;
  }
  if (/map|location|area|region|district|community|where|near/.test(lower)) {
    return <MapPin className="w-4 h-4 shrink-0" />;
  }
  if (/summary|summarize|overview|count|how many|stats|breakdown|unresolved/.test(lower)) {
    return <BarChart3 className="w-4 h-4 shrink-0" />;
  }
  if (/draft|announce|reminder|write|message|update|report/.test(lower)) {
    return <FileText className="w-4 h-4 shrink-0" />;
  }
  if (/search|find|check|duplicate|similar|look/.test(lower)) {
    return <Search className="w-4 h-4 shrink-0" />;
  }
  if (/verif|leader|moderat|admin|scope|access|permission|queue/.test(lower)) {
    return <ShieldCheck className="w-4 h-4 shrink-0" />;
  }
  if (/how|guide|work|escalat|help/.test(lower)) {
    return <Compass className="w-4 h-4 shrink-0" />;
  }
  return <MessageSquare className="w-4 h-4 shrink-0" />;
}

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
        <strong key={`b-${keyIdx}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyIdx}`}
          className="px-1.5 py-0.5 rounded-md bg-sky-950/75 border border-sky-400/20 text-sky-200 text-[12px] font-mono"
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
  let codeLines: string[] = [];
  let inCodeBlock = false;
  let codeLang = '';

  const flushList = (keySuffix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keySuffix}`} className="space-y-1.5 my-2 pl-4 list-disc marker:text-sky-400/80">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-[1.6] text-slate-200">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  const flushCode = (keySuffix: number) => {
    if (codeLines.length === 0) return;
    blocks.push(
      <div
        key={`code-${keySuffix}`}
        className="my-2.5 rounded-xl overflow-hidden border border-white/[0.1] bg-[#030916]"
      >
        {codeLang && (
          <div className="px-3 py-1.5 border-b border-white/[0.08] text-[10px] font-mono text-slate-400 tracking-wide">
            {codeLang}
          </div>
        )}
        <pre className="p-3 overflow-x-auto text-[12px] font-mono text-sky-100 leading-relaxed">
          <code>{codeLines.join('\n')}</code>
        </pre>
      </div>,
    );
    codeLines = [];
    codeLang = '';
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushList(idx);
      if (inCodeBlock) {
        flushCode(idx);
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeLang = trimmed.slice(3).trim();
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      return;
    }

    if (!trimmed) {
      flushList(idx);
      return;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      flushList(idx);
      const headingText = trimmed.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="text-[12.5px] font-semibold tracking-tight text-sky-300 pt-2.5 pb-0.5 font-['Outfit',var(--font-display)]"
        >
          {renderInlineMarkdown(headingText)}
        </h4>,
      );
      return;
    }

    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^([-*]|\d+\.)\s+/, ''));
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-[1.65] my-1.5 text-slate-200">
        {renderInlineMarkdown(trimmed)}
      </p>,
    );
  });

  if (inCodeBlock) {
    flushCode(lines.length);
  }
  flushList(lines.length);

  return <div className="text-[13.5px] space-y-0.5 break-words">{blocks}</div>;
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
    <div className="mt-3 rounded-xl border border-amber-400/28 bg-amber-950/20 backdrop-blur-sm p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-medium text-amber-300 flex items-center gap-1.5 flex-wrap">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>
              AI Draft · {draft.draftType === 'announcement' ? 'Community Announcement' : 'Follow-Up Reminder'} · Requires Human Approval
            </span>
          </div>
          <div className="text-[13px] font-semibold text-white">
            {draft.title}
          </div>
          <div className="text-[11px] text-slate-400">
            Audience: {draft.audience}
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-400/35 bg-white/[0.04] hover:bg-white/[0.09] text-[11px] font-medium text-slate-100 inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <pre className="whitespace-pre-wrap font-sans text-[12.5px] text-slate-200 bg-[#040a16]/85 border border-white/[0.08] rounded-lg p-3 leading-relaxed">
        {draft.body}
      </pre>

      <div className="text-[11px] text-amber-200/90 leading-relaxed">
        {draft.recommendedNextStep}
      </div>

      {matchedIssues.length > 0 && (
        <div className="pt-1 flex flex-wrap gap-1.5">
          {matchedIssues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => onOpenIssue(issue)}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-sky-400/25 bg-white/[0.04] hover:bg-sky-500/15 text-[11px] font-medium text-sky-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span className="truncate max-w-[200px]">Open: {issue.title.slice(0, 42)}</span>
              <ArrowUpRight className="w-3 h-3 shrink-0" />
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
  const prefersReducedMotion = useReducedMotion();
  const [contextInfo, setContextInfo] = useState<AgentContextInfo | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedPrompt, setSelectedPrompt] = useState<string | null>(null);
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
      setSelectedPrompt(null);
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
    }, 80);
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
    messagesEndRef.current?.scrollIntoView({behavior: prefersReducedMotion ? 'auto' : 'smooth'});
  }, [messages.length, sending, prefersReducedMotion]);

  if (!open) return null;

  const isAdminViewer =
    contextInfo?.role === 'country_admin' || contextInfo?.role === 'global_admin';
  const isReady = !contextLoading && !error && Boolean(contextInfo);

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

  const submitPrompt = async (promptText: string, fromSuggested = false) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    if (fromSuggested) {
      setSelectedPrompt(trimmed);
    }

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
      setSelectedPrompt(null);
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
    setSelectedPrompt(null);
  };

  const hasSuggestedPrompts =
    Boolean(contextInfo?.suggestedQuestions) && contextInfo!.suggestedQuestions.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ECHO AI Community Intelligence Assistant"
      className="fixed inset-0 z-[495] bg-[#020617]/72 backdrop-blur-[6px] flex justify-end overflow-hidden"
    >
      <div className="flex-1 min-w-0" onClick={onClose} aria-hidden="true" />

      <motion.aside
        initial={prefersReducedMotion ? false : {x: 42, opacity: 0.72}}
        animate={{x: 0, opacity: 1}}
        transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
        className="relative w-full sm:w-[500px] lg:w-[540px] max-w-full h-full supports-[height:100dvh]:h-[100dvh] flex flex-col overflow-hidden text-slate-100 border-l border-sky-300/15 shadow-[-20px_0_60px_-20px_rgba(2,6,23,0.92)]"
        style={{
          background:
            'radial-gradient(ellipse 90% 42% at 50% -8%, rgba(56, 189, 248, 0.14) 0%, rgba(15, 41, 92, 0.18) 38%, transparent 72%), linear-gradient(180deg, #071226 0%, #050d1c 48%, #040915 100%)',
        }}
      >
        {/* Top subtle glass specular edge */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/35 to-transparent z-20"
        />

        {/* Header */}
        <header className="relative z-10 px-4 sm:px-5 py-3.5 bg-[#071329]/72 backdrop-blur-xl border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-sky-300/20 flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <EchoRobotAvatar size="sm" thinking={sending} />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-[15px] font-semibold text-white tracking-tight font-['Outfit',var(--font-display)] truncate">
                ECHO AI
              </h2>
              <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">
                  {contextLoading
                    ? 'Verifying scope...'
                    : contextInfo?.scopeLabel || 'Public Platform Assistant'}
                </span>
              </div>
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
                className={`min-h-[40px] px-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  auditOpen
                    ? 'bg-sky-500/18 border-sky-400/40 text-sky-200'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Audit</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                title="New conversation"
                aria-label="Start new conversation"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ECHO AI"
              className="min-h-[42px] min-w-[42px] -mr-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Quiet Scope & Safety Line */}
        <div className="px-4 sm:px-5 py-2 bg-white/[0.018] border-b border-white/[0.06] text-[11px] text-slate-400 leading-snug shrink-0">
          {contextInfo?.accessLevel === 'authorized'
            ? 'Authorized intelligence mode · Scoped strictly to your verified leadership/admin region. Drafts always require human approval.'
            : 'Public guidance mode · Ask how ECHO works or paste a draft report for suggestions. Leadership analytics require verification.'}
        </div>

        {/* Optional Admin Audit Panel */}
        {auditOpen && isAdminViewer && (
          <div className="px-4 sm:px-5 py-3 bg-[#040a16]/90 backdrop-blur-md border-b border-white/[0.08] max-h-56 overflow-y-auto echo-ai-scroll shrink-0 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-white">
              <span>Recent AI Activity Log (Non-PII)</span>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                {auditLogs.length} entries
              </span>
            </div>
            {auditLoading ? (
              <div className="text-xs text-slate-400 flex items-center gap-2 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>Loading audit records...</span>
              </div>
            ) : auditError ? (
              <p className="text-xs text-red-300">{auditError}</p>
            ) : auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400">
                No AI agent sessions recorded on this server instance yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {auditLogs.slice(0, 12).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-medium text-slate-100">
                      <span>
                        {ROLE_LABELS[entry.actorRole] || entry.actorRole} ·{' '}
                        {entry.country === 'ALL' ? 'Global' : entry.country}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-400">
                        {new Date(entry.createdAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-slate-400 truncate">
                      {ACTION_LABELS[entry.action] || entry.action} · {entry.toolSummary} ·{' '}
                      {entry.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages Scroll Viewport */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain echo-ai-scroll px-4 sm:px-6 py-5 space-y-5">
          {messages.length === 0 ? (
            <motion.div
              initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.35, ease: [0.16, 1, 0.3, 1]}}
              className="flex flex-col items-center justify-start pt-2 sm:pt-5 pb-2 space-y-6"
            >
              {/* Hero Welcome Section */}
              <div className="flex flex-col items-center text-center max-w-md space-y-3 px-2">
                <div className="relative py-2 sm:py-3">
                  <EchoRobotAvatar size="lg" thinking={contextLoading} />
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-white font-['Outfit',var(--font-display)] text-balance">
                    ECHO Intelligence
                  </h3>
                  <p className="text-[13.5px] font-medium text-sky-300/95">
                    Your community intelligence assistant.
                  </p>
                </div>

                <p className="text-[12.5px] sm:text-[13px] text-slate-400 leading-relaxed max-w-sm">
                  {contextInfo?.accessLevel === 'authorized'
                    ? 'Analyse authorized community reports, identify patterns and clusters, and summarize community issues or draft updates for your area.'
                    : 'Analyse how ECHO reporting and escalations work, identify potential duplicate reports, and summarize draft descriptions before submitting.'}
                </p>

                {/* Honest readiness line reflecting real backend context fetch state */}
                {isReady && (
                  <div className="pt-0.5 text-[11px] font-medium text-sky-300/80 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Ready ·{' '}
                      {contextInfo?.accessLevel === 'authorized'
                        ? 'Authorized Intelligence Scope'
                        : 'Public Guidance Scope'}
                    </span>
                  </div>
                )}
              </div>

              {/* Suggested Prompts Grid */}
              {hasSuggestedPrompts && (
                <div className="w-full space-y-2.5 pt-1">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[11.5px] font-medium text-slate-400">
                      Suggested prompts
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {contextInfo!.suggestedQuestions.map((q, qIdx, arr) => {
                      const isSelected = selectedPrompt === q && sending;
                      const spanFull = arr.length % 2 === 1 && qIdx === arr.length - 1;
                      return (
                        <button
                          key={q}
                          type="button"
                          disabled={sending}
                          onClick={() => void submitPrompt(q, true)}
                          className={`group w-full min-h-[56px] text-left p-3.5 rounded-2xl border transition-all duration-200 flex items-start gap-2.5 cursor-pointer disabled:opacity-55 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                            spanFull ? 'sm:col-span-2' : ''
                          } ${
                            isSelected
                              ? 'bg-sky-500/15 border-sky-400/55 shadow-[0_0_20px_-8px_rgba(56,189,248,0.45)]'
                              : 'bg-white/[0.03] hover:bg-white/[0.065] border-white/[0.08] hover:border-sky-400/35 hover:-translate-y-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                          }`}
                        >
                          <span className="mt-0.5 text-sky-400/90 group-hover:text-sky-300 transition-colors shrink-0">
                            {getPromptIcon(q)}
                          </span>
                          <span className="text-[12.5px] leading-snug text-slate-200 group-hover:text-white flex-1 min-w-0">
                            {q}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 mt-0.5 text-slate-500 group-hover:text-sky-300 opacity-0 group-hover:opacity-100 transition-all shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const toolsExpanded = Boolean(expandedTools[idx]);
              return (
                <motion.div
                  key={idx}
                  initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  transition={{duration: 0.24, ease: [0.16, 1, 0.3, 1]}}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  {isUser ? (
                    <div className="max-w-[88%] rounded-2xl rounded-tr-md px-4 py-2.5 bg-gradient-to-br from-blue-600/90 to-[#0f295c] border border-sky-300/25 text-white text-[13.5px] leading-relaxed shadow-[0_8px_24px_-12px_rgba(37,99,235,0.6),inset_0_1px_0_rgba(255,255,255,0.22)]">
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    </div>
                  ) : (
                    <div className="w-full space-y-2">
                      <div className="flex items-center gap-2">
                        <EchoRobotAvatar size="xs" />
                        <span className="text-[11.5px] font-medium text-sky-300/90 font-['Outfit',var(--font-display)]">
                          ECHO Intelligence
                        </span>
                      </div>

                      <div className="pl-8 space-y-1.5">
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
                          <div className="pt-2">
                            <button
                              type="button"
                              aria-expanded={toolsExpanded}
                              onClick={() =>
                                setExpandedTools((prev) => ({
                                  ...prev,
                                  [idx]: !prev[idx],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-sky-300 transition-colors rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                            >
                              {toolsExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span>Sources reviewed ({msg.toolsUsed.length})</span>
                            </button>
                            {toolsExpanded && (
                              <ul className="mt-1.5 pl-4 text-[11.5px] text-slate-400 list-disc marker:text-sky-400/60 space-y-0.5">
                                {msg.toolsUsed.map((toolName) => (
                                  <li key={toolName}>{TOOL_LABELS[toolName] || toolName}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })
          )}

          {sending && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 py-1.5 text-xs text-slate-300"
            >
              <EchoRobotAvatar size="xs" thinking />
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 echo-ai-dot" />
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 echo-ai-dot" />
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 echo-ai-dot" />
                </span>
                <span className="text-slate-400">Analysing authorized records...</span>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-950/45 border border-red-400/30 text-xs text-red-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Premium Dark Liquid-Glass Message Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="relative z-10 px-4 sm:px-5 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#050c1b]/82 backdrop-blur-xl border-t border-white/[0.07] shrink-0 space-y-2"
        >
          <div className="flex items-end gap-2 p-1.5 pl-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.11] transition-all duration-200 focus-within:border-sky-400/55 focus-within:bg-white/[0.055] focus-within:shadow-[0_0_0_3px_rgba(56,189,248,0.12),0_10px_28px_-12px_rgba(14,165,233,0.45)]">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              disabled={sending}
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
              className="flex-1 min-w-0 resize-none py-1.5 text-[13.5px] leading-relaxed bg-transparent text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message to ECHO AI"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:border-white/[0.06] disabled:shadow-none text-slate-950 border border-sky-200/45 shadow-[0_6px_18px_-6px_rgba(56,189,248,0.6),inset_0_1px_0_rgba(255,255,255,0.55)] flex items-center justify-center shrink-0 transition-all duration-150 active:scale-[0.94] cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin text-sky-300" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
          <div className="text-[10.5px] text-slate-500 text-center sm:text-left px-1">
            AI recommendations are advisory only · Never fabricates report data or acts without approval
          </div>
        </form>
      </motion.aside>
    </div>
  );
}
