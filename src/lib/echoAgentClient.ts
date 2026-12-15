import {auth} from './firebase';
import type {IssueCategory} from './echoTypes';

export interface AgentContextInfo {
  accessLevel: 'public' | 'authorized';
  role: 'guest' | 'citizen' | 'verified_leader' | 'country_admin' | 'global_admin';
  scopeLabel: string;
  displayName: string;
  suspended: boolean;
  suggestedQuestions: string[];
}

export interface AgentPreparedDraft {
  id: string;
  draftType: 'announcement' | 'follow_up_reminder';
  title: string;
  audience: string;
  body: string;
  recommendedNextStep: string;
  relatedIssueIds: string[];
  requiresHumanApproval: true;
  status: 'DRAFT_ONLY';
  createdAtIso: string;
}

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  text: string;
  toolsUsed?: string[];
  draftsPrepared?: AgentPreparedDraft[];
}

export interface AgentChatResponse {
  reply: string;
  toolsUsed: string[];
  draftsPrepared: AgentPreparedDraft[];
  accessLevel: 'public' | 'authorized';
  role: string;
  scopeLabel: string;
}

export interface SimilarDraftIssueMatch {
  id: string;
  title: string;
  category: string;
  community: string;
  district: string;
  country: string;
  status: 'unresolved' | 'resolved';
  confirmationCount: number;
  distanceMeters: number | null;
  reasons: string[];
  createdAtIso: string | null;
}

export interface DraftAnalysisResponse {
  suggestedCategory: IssueCategory;
  categoryConfidenceNote: string;
  missingInformation: string[];
  conciseSummary: string | null;
  similarUnresolvedReports: SimilarDraftIssueMatch[];
  guidanceNote: string;
}

export interface AgentAuditEntry {
  id: string;
  actorUid?: string;
  actorRole: 'verified_leader' | 'country_admin' | 'global_admin';
  action: string;
  country: string;
  scopeLabel: string;
  toolSummary: string;
  status: 'allowed' | 'denied' | 'error';
  createdAtIso: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Proceed without token; server treats caller as public guest
    }
  }
  return headers;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {error?: string};
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAgentContext(): Promise<AgentContextInfo> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/agent/context', {method: 'GET', headers});
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not load ECHO AI access profile.'));
  }
  return (await res.json()) as AgentContextInfo;
}

export async function sendAgentChatMessage(params: {
  message: string;
  history: Array<{role: 'user' | 'assistant'; text: string}>;
}): Promise<AgentChatResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/agent/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'ECHO AI could not respond right now.'));
  }
  return (await res.json()) as AgentChatResponse;
}

export async function analyzeIssueDraftWithAi(payload: {
  title: string;
  description: string;
  category?: string;
  community?: string;
  district?: string;
  region?: string;
  country?: string;
  lat?: number;
  lng?: number;
  hasPhotos?: boolean;
  hasAddressNote?: boolean;
}): Promise<DraftAnalysisResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/agent/analyze-report', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Unable to analyze your report draft right now.'));
  }
  return (await res.json()) as DraftAnalysisResponse;
}

export async function fetchAgentAuditLogs(): Promise<{
  scopeLabel: string;
  logs: AgentAuditEntry[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/agent/audit', {method: 'GET', headers});
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Unable to load AI activity audit trail.'));
  }
  return (await res.json()) as {scopeLabel: string; logs: AgentAuditEntry[]};
}
