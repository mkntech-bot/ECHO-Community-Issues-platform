const TOOL_PUBLIC_LABELS: Record<string, string> = {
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
  direct_response: 'General platform guidance',
};

const INTERNAL_ERROR_CODE_MAP: Record<string, string> = {
  SCOPE_DENIED: "You don't have access to reports outside your assigned area.",
  NOT_FOUND_OR_OUT_OF_SCOPE:
    "I couldn't find that report or it may be outside your permitted area.",
  PERMISSION_DENIED:
    'That information is restricted to authorized community leaders and administrators.',
  RESOURCE_EXHAUSTED: 'The AI service is temporarily busy. Please try again shortly.',
  QUOTA_EXCEEDED: 'The AI service is temporarily busy. Please try again shortly.',
  UPSTREAM_UNAVAILABLE: 'The service is temporarily unavailable. Please try again shortly.',
  AI_AUTH_ERROR: 'The AI service is temporarily unavailable. Please try again shortly.',
  CONFIG_MISSING: 'The AI assistant is currently unavailable. Please try again later.',
  TOOL_EXECUTION_ERROR:
    'I could not retrieve the requested community information right now. Please try again in a moment.',
  AGENT_FAILED: 'I ran into an unexpected issue completing that request. Please try again shortly.',
  INVALID_INPUT: 'Please provide a bit more detail so I can help with that request.',
  UNKNOWN_TOOL: 'I am not able to perform that action directly.',
};

const INTERNAL_TERM_REPLACEMENTS: Array<[RegExp, string]> = [
  [/<\/?\s*untrusted_community_text\s*>/gi, ''],
  [/\[filtered-tag\]/gi, ''],
  [/\bgetPlatformGuide\b/g, 'the ECHO platform guide'],
  [/\banalyzeDraftReport\b/g, 'the draft report helper'],
  [/\bsearchAuthorizedReports\b/g, 'authorized report search'],
  [/\bgetReportDetails\b/g, 'report details lookup'],
  [/\bcountAndGroupReports\b/g, 'community report summary'],
  [/\banalyzeReportingPatterns\b/g, 'community pattern review'],
  [/\bgenerateCommunitySummary\b/g, 'leadership summary'],
  [/\bprepareDraftAnnouncement\b/g, 'announcement draft builder'],
  [/\bprepareFollowUpReminder\b/g, 'follow-up reminder builder'],
  [/\bgetModerationAndLeaderQueueOverview\b/g, 'verification and moderation overview'],
  [/\brecordAgentAuditLog\b/g, 'activity logging'],
  [/\bresolveAgentCaller\b/g, 'account access check'],
  [/\bfirestoreRunQuery\b|\bfirestoreGetDoc\b/g, 'data lookup'],
  [/\bprivateContact\b/gi, 'private contact details'],
  [/\bhiddenByModeration\b/g, 'moderated report visibility'],
  [/\bqueryCoverage\b|\bmayBeTruncated\b|\bcoverageNote\b/g, 'record window coverage'],
  [/\bescalationTier\b/g, 'escalation level'],
  [/\baiAuditLogs\b/g, 'activity logs'],
  [/\bverifiedLeaders\b/g, 'verified leaders'],
  [/\bleaderApplications\b/g, 'leadership applications'],
  [/\bmoderationReports\b/g, 'moderation reviews'],
  [/\bactorUid\b/g, 'account'],
  [/\bGEMINI_API_KEY\b/g, 'service configuration'],
  [/\bDRAFT_ONLY\b/g, 'draft pending human approval'],
  [/\bINSUFFICIENT_DATA\b/g, 'insufficient data to confirm a trend'],
  [/\bINCREASE_OBSERVED\b/g, 'an observed increase'],
  [/\bDECREASE_OBSERVED\b/g, 'an observed decrease'],
  [/\bSTABLE_OBSERVED\b/g, 'stable activity'],
];

const INTERNAL_CODE_REGEX =
  /\b(SCOPE_DENIED|NOT_FOUND_OR_OUT_OF_SCOPE|PERMISSION_DENIED|RESOURCE_EXHAUSTED|QUOTA_EXCEEDED|UPSTREAM_UNAVAILABLE|AI_AUTH_ERROR|CONFIG_MISSING|TOOL_EXECUTION_ERROR|AGENT_FAILED|INVALID_INPUT|UNKNOWN_TOOL)\b/g;

const PUBLIC_LABEL_SET = new Set(Object.values(TOOL_PUBLIC_LABELS));

export function toHumanToolLabel(toolName: string): string {
  const clean = toolName.trim();
  if (!clean) return 'Community data check';
  if (PUBLIC_LABEL_SET.has(clean)) return clean;
  return TOOL_PUBLIC_LABELS[clean] || 'Community data check';
}

export function toHumanToolLabels(toolNames: string[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const name of toolNames) {
    const label = toHumanToolLabel(name);
    if (!seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

export function toHumanToolSummary(rawSummary: string): string {
  if (!rawSummary || !rawSummary.trim()) return 'General guidance';
  const parts = rawSummary
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return toHumanToolLabels(parts).join(', ') || 'General guidance';
}

export function sanitizeInternalErrorMessage(
  err: unknown,
  context: 'auth' | 'chat' | 'draft' | 'audit' | 'tool' = 'chat',
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const upper = raw.toUpperCase();
  const lower = raw.toLowerCase();

  for (const [code, friendly] of Object.entries(INTERNAL_ERROR_CODE_MAP)) {
    if (upper.includes(code)) {
      return friendly;
    }
  }

  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many')
  ) {
    return 'The AI service is temporarily busy. Please try again shortly.';
  }

  if (
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('502') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('deadline expired') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed')
  ) {
    return 'The service is temporarily unavailable. Please try again shortly.';
  }

  if (
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    if (context === 'auth') {
      return 'Your sign-in session could not be verified. Please sign in again.';
    }
    return 'The service is temporarily unavailable. Please try again shortly.';
  }

  switch (context) {
    case 'auth':
      return 'Unable to verify your sign-in right now. Please sign in again.';
    case 'draft':
      return 'Unable to analyze your report draft right now. Please try again shortly.';
    case 'audit':
      return 'Unable to load the AI activity log right now. Please try again shortly.';
    case 'tool':
      return 'I could not retrieve those community records right now. Please try again shortly.';
    default:
      return 'I ran into an unexpected issue completing that request. Please try again shortly.';
  }
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeUserFacingText(
  rawText: string,
  options?: {
    knownInternalIds?: Iterable<string>;
    fallbackMessage?: string;
  },
): string {
  if (typeof rawText !== 'string') {
    return options?.fallbackMessage || '';
  }

  let text = rawText;

  // 1. Strip fenced JSON/code blocks that look like raw tool or API payloads
  text = text.replace(/```(?:json|js|ts|javascript|typescript)?\s*[\r\n]+[\s\S]*?```/gi, (block) => {
    if (
      /"(?:status|error|queryCoverage|mayBeTruncated|observedTotal|reports|actorUid|toolSummary)"/i.test(
        block,
      )
    ) {
      return '';
    }
    return block;
  });

  // 2. Strip stack-trace lines and raw HTTP error labels
  text = text
    .replace(/^\s*at\s+\S+\s+\([^)]+:\d+:\d+\)\s*$/gm, '')
    .replace(/\bHTTP\s*(?:status\s*)?(4\d{2}|5\d{2})\b/gi, 'temporary service issue');

  // 3. Replace exact known internal identifiers from this request
  if (options?.knownInternalIds) {
    const sortedIds = Array.from(new Set(options.knownInternalIds))
      .map((id) => id.trim())
      .filter((id) => id.length >= 5)
      .sort((a, b) => b.length - a.length);

    for (const id of sortedIds) {
      const re = new RegExp(escapeRegExp(id), 'g');
      text = text.replace(re, 'the referenced record');
    }
  }

  // 4. Scrub explicit internal IDs, UIDs, Firestore paths, tokens, and secrets
  text = text
    .replace(/\b(?:user|issue|report|leader|admin|uid)-[a-zA-Z0-9_-]{4,}\b/gi, 'that record')
    .replace(/\b(?:uid|ailog|draft|usr|mod|app|user|issue|report|admin|leader|doc)_[a-zA-Z0-9_-]{3,}\b/g, 'that record')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, 'that record')
    .replace(/\b[a-z]{2,10}_[a-z0-9]{2,15}_\d{2,}\b/g, 'this report')
    .replace(
      /\b(?:issue|report|user|uid|document|doc|record|actor|admin|leader|application|log)\s*(?:id|uid|#|:)\s*`?[a-zA-Z0-9_-]{6,}`?/gi,
      'that record',
    )
    .replace(/\b(?=[a-zA-Z0-9]{18,36}\b)(?=.*\d)(?=.*[a-zA-Z])[a-zA-Z0-9]+\b/g, 'that record')
    .replace(/projects\/[^\s/]+\/databases\/[^\s/]+(?:\/documents[^\s]*)?/gi, 'the community database')
    .replace(/\b(?:issues|users|admins|verifiedLeaders|aiAuditLogs|privateContact)\/[a-zA-Z0-9_-]+\b/g, 'a community record')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[unavailable]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{15,}\b/gi, '[protected credential]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[protected credential]');

  // 5. Translate any leaked internal error codes into natural sentences
  text = text.replace(INTERNAL_CODE_REGEX, (code) => INTERNAL_ERROR_CODE_MAP[code] || 'an issue occurred');

  // 6. Replace leaked internal function/field/tag names with plain English
  for (const [pattern, replacement] of INTERNAL_TERM_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // 7. Defense-in-depth PII redaction (emails and phone numbers)
  text = text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[protected email]')
    .replace(/(\+?\d[\d\s\-().]{6,18}\d)/g, (match) => {
      if (/^(19|20)\d{2}[-/]\d{1,2}[-/]\d{1,2}$/.test(match.trim())) {
        return match;
      }
      const digits = match.replace(/\D/g, '');
      return digits.length >= 7 ? '[protected phone number]' : match;
    });

  // 8. Clean up dangling punctuation from removed IDs/tags
  text = text
    .replace(/\(\s*(?:ID|UID|Ref)?\s*:?\s*(?:the referenced record|that record|this report)?\s*\)/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!text) {
    return (
      options?.fallbackMessage ||
      'I reviewed the available community information, though I could not format a clear summary. Please try rephrasing your question.'
    );
  }

  return text;
}
