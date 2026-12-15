import type {GenerateContentParameters, GenerateContentResponse, GoogleGenAI} from '@google/genai';

export const ECHO_AGENT_MODEL = 'gemini-4-hydrogen';
export const ECHO_AGENT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

let primaryCooldownUntil = 0;

export function resetEchoPrimaryModelCooldown() {
  primaryCooldownUntil = 0;
}

export function isQuotaOrUpstreamTransientError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as {status?: unknown}).status)
      : 0;
  const errName = err instanceof Error ? err.name.toLowerCase() : '';
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  // Never fall back on authentication or invalid API key errors
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    return false;
  }

  return (
    status === 429 ||
    status === 503 ||
    status === 504 ||
    status === 502 ||
    status === 500 ||
    errName === 'aborterror' ||
    errName === 'timeouterror' ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('502') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('deadline expired') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset')
  );
}

export async function generateEchoContentWithFallback(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, 'model'> & {model?: string},
): Promise<{response: GenerateContentResponse; modelUsed: string}> {
  const now = Date.now();
  const preferredPrimary = params.model || ECHO_AGENT_MODEL;
  const modelsToTry =
    now < primaryCooldownUntil && preferredPrimary === ECHO_AGENT_MODEL
      ? [ECHO_AGENT_FALLBACK_MODEL]
      : preferredPrimary === ECHO_AGENT_FALLBACK_MODEL
        ? [ECHO_AGENT_FALLBACK_MODEL]
        : [preferredPrimary, ECHO_AGENT_FALLBACK_MODEL];

  let lastErr: unknown;

  for (const model of modelsToTry) {
    const configCopy = params.config ? {...params.config} : undefined;
    if (model === ECHO_AGENT_FALLBACK_MODEL && configCopy && 'thinkingConfig' in configCopy) {
      delete configCopy.thinkingConfig;
    }

    const maxAttempts = model === ECHO_AGENT_FALLBACK_MODEL ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          ...params,
          model,
          ...(configCopy ? {config: configCopy} : {}),
        });
        return {response, modelUsed: model};
      } catch (err) {
        lastErr = err;
        if (!isQuotaOrUpstreamTransientError(err)) {
          throw err;
        }
        if (model === ECHO_AGENT_MODEL) {
          primaryCooldownUntil = Date.now() + 90_000;
          break;
        }
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }
    }
  }

  throw lastErr;
}
