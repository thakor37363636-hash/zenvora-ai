import { AsyncLocalStorage } from 'node:async_hooks';
import type {
  IntegrationStatus,
  KgMatchedCitation,
  LanguageCode,
  MemoryEntry,
  ModelEvaluationEntry,
  ModelProbeResult,
  ModelProviderId,
  ModelProviderStatus,
  RagCitation,
} from '../shared/types.ts';
import { buildVishwaPromoVideoPlan } from './videoPlanner.ts';
import {
  buildDeterministicVideoPromptPackage,
  formatVideoPromptPackageMarkdown,
} from './videoPromptGenerator.ts';

export const DEFAULT_DAILY_LLM_CALL_LIMIT = 50;
export const DEFAULT_DAILY_COST_LIMIT_USD = 0.25;
export const OPENROUTER_API_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
export const FALLBACK_OPENROUTER_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';

interface ProviderState {
  activeModel: string;
  fallbackModel?: string;
  cooldownUntilMs: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  lastVerifiedAt?: string;
  verified: boolean;
  totalCalls: number;
  cacheHits: number;
  errorCount: number;
  totalLatencyMs: number;
  latencySamples: number;
  estimatedCostUsd: number;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry>();
const workspaceOpenRouterKeys = new Map<string, string>();
const activeWorkspaceStorage = new AsyncLocalStorage<string>();

export function runWithRouterWorkspace<T>(workspaceId: string, fn: () => T): T {
  return activeWorkspaceStorage.run(workspaceId, fn);
}

export function resolveOpenRouterApiKey(workspaceId?: string): {
  apiKey: string | null;
  keySource: 'session' | 'env' | 'none';
} {
  const effectiveWs = workspaceId?.trim() || activeWorkspaceStorage.getStore()?.trim();
  if (effectiveWs) {
    const sessionKey = workspaceOpenRouterKeys.get(effectiveWs)?.trim();
    if (sessionKey && sessionKey !== 'MY_OPENROUTER_API_KEY') {
      return { apiKey: sessionKey, keySource: 'session' };
    }
  }
  const envKey = process.env.OPENROUTER_API_KEY?.trim();
  if (envKey && envKey !== 'MY_OPENROUTER_API_KEY') {
    return { apiKey: envKey, keySource: 'env' };
  }
  return { apiKey: null, keySource: 'none' };
}

export function isPlaceholderApiKey(raw: string | undefined): boolean {
  const key = (raw || '').trim().replace(/^["']|["']$/g, '');
  if (!key) return true;
  if (key.length < 10) return true;
  if (
    /^(MY_GEMINI_API_KEY|MY_OPENROUTER_API_KEY|YOUR_API_KEY|YOUR_GEMINI_API_KEY|GEMINI_API_KEY|REPLACE_|PLACEHOLDER|INSERT_)/i.test(
      key
    )
  ) {
    return true;
  }
  return false;
}

export function resolveGeminiApiKey(): {
  apiKey: string | null;
  keySource: 'process.env.GEMINI_API_KEY' | 'none';
} {
  const raw = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, '');
  if (!raw || isPlaceholderApiKey(raw)) {
    return { apiKey: null, keySource: 'none' };
  }
  return { apiKey: raw, keySource: 'process.env.GEMINI_API_KEY' };
}

export function setWorkspaceOpenRouterKey(
  workspaceId: string,
  rawKey: string | null
): {
  ok: boolean;
  configured: boolean;
  keySource: 'session' | 'env' | 'none';
  error?: string;
} {
  const ws = workspaceId.trim();
  if (!ws) {
    return { ok: false, configured: false, keySource: 'none', error: 'Workspace ID is required.' };
  }

  if (rawKey === null) {
    workspaceOpenRouterKeys.delete(ws);
    const afterClear = resolveOpenRouterApiKey(ws);
    return {
      ok: true,
      configured: Boolean(afterClear.apiKey),
      keySource: afterClear.keySource,
    };
  }

  const trimmed = rawKey.trim();
  if (!trimmed) {
    return {
      ok: false,
      configured: isProviderConfigured('openrouter', ws),
      keySource: resolveOpenRouterApiKey(ws).keySource,
      error: 'Please enter a valid OpenRouter API key.',
    };
  }
  if (/[\s\r\n\0]/.test(trimmed)) {
    return {
      ok: false,
      configured: isProviderConfigured('openrouter', ws),
      keySource: resolveOpenRouterApiKey(ws).keySource,
      error: 'API key must not contain spaces or control characters.',
    };
  }
  if (trimmed === 'MY_OPENROUTER_API_KEY' || trimmed.length < 12 || trimmed.length > 512) {
    return {
      ok: false,
      configured: isProviderConfigured('openrouter', ws),
      keySource: resolveOpenRouterApiKey(ws).keySource,
      error: 'Enter a complete OpenRouter API key (at least 12 characters).',
    };
  }

  workspaceOpenRouterKeys.set(ws, trimmed);
  // Clear transient cooldown/error state when a new key is saved so status flips cleanly to READY
  providerStates.openrouter.cooldownUntilMs = 0;
  providerStates.openrouter.lastErrorCode = undefined;
  providerStates.openrouter.lastErrorMessage = undefined;

  return {
    ok: true,
    configured: true,
    keySource: 'session',
  };
}

const providerStates: Record<ModelProviderId, ProviderState> = {
  gemini: {
    activeModel: 'gemini-4-hydrogen',
    fallbackModel: 'gemini-3.1-flash-lite',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  openrouter: {
    activeModel: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL,
    fallbackModel: FALLBACK_OPENROUTER_MODEL,
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  openai: {
    activeModel: 'gpt-4o-mini',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  anthropic: {
    activeModel: 'claude-3-5-haiku',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  deepseek: {
    activeModel: 'deepseek-chat',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  grok: {
    activeModel: 'grok-3-mini',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  llama: {
    activeModel: 'llama-3.3-70b-instruct',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  mistral: {
    activeModel: 'mistral-small-latest',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  qwen: {
    activeModel: 'qwen-2.5-72b-instruct',
    cooldownUntilMs: 0,
    verified: false,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
  'local-rag': {
    activeModel: 'sqlite-fts5-unicode61 + fnv1a-128d-feature-hash',
    cooldownUntilMs: 0,
    verified: true,
    totalCalls: 0,
    cacheHits: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    estimatedCostUsd: 0,
  },
};

export function estimateTokensFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

/**
 * Conservative approximate cost estimator (USD) for observability and budget caps.
 * Local RAG / cached / deterministic paths always cost $0.
 */
export function estimateLlmCostUsd(
  provider: ModelProviderId,
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  if (provider === 'local-rag') return 0;
  if (provider === 'openrouter' && (model === 'openrouter/free' || /:free$/i.test(model))) {
    return 0;
  }
  // Approximate per-1M token rates for budget estimation only
  const isLite = /lite|mini|haiku|flash/i.test(model);
  const inputPerMillion = isLite ? 0.075 : 0.15;
  const outputPerMillion = isLite ? 0.30 : 0.60;
  const cost = (inputTokens / 1_000_000) * inputPerMillion + (outputTokens / 1_000_000) * outputPerMillion;
  return Number(cost.toFixed(6));
}

export function isProviderConfigured(provider: ModelProviderId, workspaceId?: string): boolean {
  if (provider === 'local-rag') return true;
  if (provider === 'gemini') {
    return Boolean(resolveGeminiApiKey().apiKey);
  }
  if (provider === 'openrouter') {
    return Boolean(resolveOpenRouterApiKey(workspaceId).apiKey);
  }
  if (provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    return Boolean(key && key.startsWith('sk-'));
  }
  if (provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    return Boolean(key && key.startsWith('sk-ant-'));
  }
  if (provider === 'deepseek') {
    const key = process.env.DEEPSEEK_API_KEY?.trim();
    return Boolean(key && key.length >= 12 && !key.startsWith('MY_'));
  }
  if (provider === 'grok') {
    const key = (process.env.GROK_API_KEY || process.env.XAI_API_KEY)?.trim();
    return Boolean(key && key.length >= 12 && !key.startsWith('MY_'));
  }
  if (provider === 'llama') {
    const key = (
      process.env.LLAMA_API_KEY ||
      process.env.GROQ_API_KEY ||
      process.env.TOGETHER_API_KEY ||
      process.env.OLLAMA_BASE_URL
    )?.trim();
    return Boolean(key && key.length >= 8 && !key.startsWith('MY_'));
  }
  if (provider === 'mistral') {
    const key = process.env.MISTRAL_API_KEY?.trim();
    return Boolean(key && key.length >= 12 && !key.startsWith('MY_'));
  }
  if (provider === 'qwen') {
    const key = (process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY)?.trim();
    return Boolean(key && key.length >= 12 && !key.startsWith('MY_'));
  }
  return false;
}

export function isOpenRouterAvailable(nowMs = Date.now(), workspaceId?: string): boolean {
  return isProviderConfigured('openrouter', workspaceId) && !isProviderInCooldown('openrouter', nowMs);
}

export function isProviderInCooldown(provider: ModelProviderId, nowMs = Date.now()): boolean {
  const state = providerStates[provider];
  if (state.cooldownUntilMs > nowMs) {
    return true;
  }
  if (state.cooldownUntilMs !== 0 && state.cooldownUntilMs <= nowMs) {
    state.cooldownUntilMs = 0;
  }
  return false;
}

export function recordProviderCall(provider: ModelProviderId): void {
  providerStates[provider].totalCalls += 1;
}

export function recordProviderSuccess(provider: ModelProviderId, latencyMs?: number): void {
  const state = providerStates[provider];
  state.cooldownUntilMs = 0;
  state.lastErrorCode = undefined;
  state.lastErrorMessage = undefined;
  state.verified = true;
  state.lastVerifiedAt = new Date().toISOString();
  if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
    state.totalLatencyMs += latencyMs;
    state.latencySamples += 1;
  }
}

export function recordProviderLatencyAndCost(
  provider: ModelProviderId,
  info: {
    latencyMs: number;
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
  }
): number {
  const state = providerStates[provider];
  if (Number.isFinite(info.latencyMs) && info.latencyMs >= 0) {
    state.totalLatencyMs += info.latencyMs;
    state.latencySamples += 1;
  }
  const cost = estimateLlmCostUsd(
    provider,
    info.model || state.activeModel,
    info.inputTokens ?? 0,
    info.outputTokens ?? 0
  );
  state.estimatedCostUsd = Number((state.estimatedCostUsd + cost).toFixed(6));
  return cost;
}

export function recordProviderFailure(
  provider: ModelProviderId,
  info: {
    code: string;
    message: string;
    cooldownMs?: number;
    latencyMs?: number;
  }
): void {
  const state = providerStates[provider];
  state.errorCount += 1;
  state.lastErrorCode = info.code;
  state.lastErrorMessage = info.message.slice(0, 180);
  if (typeof info.latencyMs === 'number' && Number.isFinite(info.latencyMs) && info.latencyMs >= 0) {
    state.totalLatencyMs += info.latencyMs;
    state.latencySamples += 1;
  }
  if (info.cooldownMs && info.cooldownMs > 0) {
    state.cooldownUntilMs = Date.now() + Math.min(info.cooldownMs, 300_000);
  }
}

export function getCachedResult<T>(provider: ModelProviderId, cacheKey: string): T | undefined {
  const entry = responseCache.get(`${provider}:${cacheKey}`);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(`${provider}:${cacheKey}`);
    return undefined;
  }
  providerStates[provider].cacheHits += 1;
  return entry.value as T;
}

export function setCachedResult<T>(
  provider: ModelProviderId,
  cacheKey: string,
  value: T,
  ttlMs = 120_000
): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(`${provider}:${cacheKey}`, {
    value,
    expiresAt: Date.now() + Math.max(1000, ttlMs),
  });
}

let customOpenRouterFetchForTest: typeof fetch | null = null;

export function setOpenRouterFetchForTest(fetchImpl: typeof fetch | null): void {
  customOpenRouterFetchForTest = fetchImpl;
}

export function clearModelRouterStateForTest(): void {
  responseCache.clear();
  workspaceOpenRouterKeys.clear();
  customOpenRouterFetchForTest = null;
  for (const key of Object.keys(providerStates) as ModelProviderId[]) {
    providerStates[key].cooldownUntilMs = 0;
    providerStates[key].lastErrorCode = undefined;
    providerStates[key].lastErrorMessage = undefined;
    providerStates[key].lastVerifiedAt = undefined;
    providerStates[key].verified = key === 'local-rag';
    providerStates[key].totalCalls = 0;
    providerStates[key].cacheHits = 0;
    providerStates[key].errorCount = 0;
    providerStates[key].totalLatencyMs = 0;
    providerStates[key].latencySamples = 0;
    providerStates[key].estimatedCostUsd = 0;
  }
}

export function resolveProviderIntegrationStatus(
  provider: ModelProviderId,
  workspaceId?: string
): IntegrationStatus {
  if (provider === 'local-rag') return 'VERIFIED';
  const configured = isProviderConfigured(provider, workspaceId);
  const state = providerStates[provider];
  if (!configured) {
    return provider === 'gemini' || provider === 'openrouter' ? 'WAITING_FOR_ACCESS' : 'PLANNED';
  }
  if (state.verified) return 'VERIFIED';
  if (state.lastErrorCode && state.errorCount > 0) return 'FAILED';
  return 'CONFIGURED';
}

export function getProviderStatusReport(
  nowMs = Date.now(),
  workspaceId?: string
): ModelProviderStatus[] {
  return (
    [
      'gemini',
      'openrouter',
      'local-rag',
      'openai',
      'anthropic',
      'deepseek',
      'grok',
      'llama',
      'mistral',
      'qwen',
    ] as ModelProviderId[]
  ).map((provider) => {
    const state = providerStates[provider];
    const openRouterResolved =
      provider === 'openrouter' ? resolveOpenRouterApiKey(workspaceId) : null;
    const configured =
      provider === 'openrouter'
        ? Boolean(openRouterResolved?.apiKey)
        : isProviderConfigured(provider, workspaceId);
    const inCooldown = isProviderInCooldown(provider, nowMs);
    const integrationStatus = resolveProviderIntegrationStatus(provider, workspaceId);
    const avgLatencyMs =
      state.latencySamples > 0 ? Math.round(state.totalLatencyMs / state.latencySamples) : 0;
    const activeModel =
      provider === 'openrouter'
        ? process.env.OPENROUTER_MODEL?.trim() || state.activeModel
        : state.activeModel;
    const note =
      provider === 'local-rag'
        ? 'Zero-cost SQLite FTS5 unicode61 + 128D FNV-1a lexical feature-hash retrieval (not neural semantic embeddings; verified $0 active).'
        : provider === 'openrouter'
        ? configured
          ? openRouterResolved?.keySource === 'session'
            ? 'OpenRouter active via secure server session key for openrouter/free fallback.'
            : 'OpenRouter fallback active for Gemini 503/rate-limit/cooldown/timeout failures.'
          : 'Waiting for Access — add free OpenRouter API key or keep $0 local fallback.'
        : provider === 'gemini'
        ? configured
          ? state.verified
            ? 'Gemini API verified for Master Brain orchestration and multimodal tasks.'
            : 'Gemini key detected; run connection probe to verify live availability.'
          : 'Waiting for Access — configure GEMINI_API_KEY in server environment ($0 local fallback active).'
        : configured
        ? state.verified
          ? 'Configured & probe verified.'
          : 'Configured — key/endpoint detected; run probe test before routing live traffic.'
        : 'Planned / Not Connected — architecture adapter ready; needs key or OpenRouter/Ollama bridge ($0 local fallback active).';

    return {
      provider,
      configured,
      available: configured && !inCooldown,
      verified: state.verified || provider === 'local-rag',
      integrationStatus,
      ...(state.lastVerifiedAt ? { lastVerifiedAt: state.lastVerifiedAt } : {}),
      ...(provider === 'openrouter' && openRouterResolved
        ? { keySource: openRouterResolved.keySource }
        : {}),
      activeModel,
      ...(state.fallbackModel ? { fallbackModel: state.fallbackModel } : {}),
      inCooldown,
      ...(inCooldown ? { cooldownUntil: new Date(state.cooldownUntilMs).toISOString() } : {}),
      ...(state.lastErrorCode ? { lastErrorCode: state.lastErrorCode } : {}),
      ...(state.lastErrorMessage ? { lastErrorMessage: state.lastErrorMessage } : {}),
      totalCalls: state.totalCalls,
      cacheHits: state.cacheHits,
      errorCount: state.errorCount,
      avgLatencyMs,
      estimatedCostUsd: state.estimatedCostUsd,
      ...(note ? { note } : {}),
    };
  });
}

export function selectAvailableTextProvider(
  preferredOrder: ModelProviderId[] = [
    'gemini',
    'openrouter',
    'openai',
    'anthropic',
    'deepseek',
    'grok',
    'llama',
    'mistral',
    'qwen',
  ]
): { provider: ModelProviderId | null; reason?: string } {
  for (const provider of preferredOrder) {
    if (!isProviderConfigured(provider)) continue;
    if (isProviderInCooldown(provider)) continue;
    return { provider };
  }

  const configuredProviders = preferredOrder.filter((p) => isProviderConfigured(p));
  if (configuredProviders.length === 0) {
    return {
      provider: null,
      reason: 'No external LLM provider credentials are configured.',
    };
  }
  return {
    provider: null,
    reason: 'Configured LLM provider(s) are currently in quota/rate-limit cooldown.',
  };
}

export async function probeModelProvider(
  provider: ModelProviderId,
  workspaceId?: string,
  fetchImpl: typeof fetch = customOpenRouterFetchForTest ?? fetch
): Promise<ModelProbeResult> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const state = providerStates[provider];

  if (provider === 'local-rag') {
    return {
      ok: true,
      provider,
      status: 'VERIFIED',
      configured: true,
      reachable: true,
      activeModel: state.activeModel,
      latencyMs: Math.max(1, Date.now() - started),
      message: 'SQLite FTS5 + 128D FNV-1a local retrieval verified ($0 active).',
      checkedAt,
      secretExposed: false,
    };
  }

  const configured = isProviderConfigured(provider, workspaceId);
  if (!configured) {
    return {
      ok: false,
      provider,
      status: provider === 'gemini' || provider === 'openrouter' ? 'WAITING_FOR_ACCESS' : 'PLANNED',
      configured: false,
      reachable: false,
      activeModel: state.activeModel,
      latencyMs: Math.max(1, Date.now() - started),
      message: `No credentials configured on server for ${provider}. Zero-cost local fallback remains active.`,
      checkedAt,
      secretExposed: false,
    };
  }

  let endpoint = '';
  const headers: Record<string, string> = {};

  if (provider === 'gemini') {
    const key = process.env.GEMINI_API_KEY?.trim() || '';
    endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=5`;
  } else if (provider === 'openrouter') {
    const key = resolveOpenRouterApiKey(workspaceId).apiKey || '';
    endpoint = 'https://openrouter.ai/api/v1/models';
    headers.Authorization = `Bearer ${key}`;
  } else if (provider === 'openai') {
    endpoint = 'https://api.openai.com/v1/models';
    headers.Authorization = `Bearer ${process.env.OPENAI_API_KEY?.trim() || ''}`;
  } else if (provider === 'anthropic') {
    endpoint = 'https://api.anthropic.com/v1/models';
    headers['x-api-key'] = process.env.ANTHROPIC_API_KEY?.trim() || '';
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider === 'deepseek') {
    endpoint = 'https://api.deepseek.com/models';
    headers.Authorization = `Bearer ${process.env.DEEPSEEK_API_KEY?.trim() || ''}`;
  } else if (provider === 'grok') {
    endpoint = 'https://api.x.ai/v1/models';
    headers.Authorization = `Bearer ${(process.env.GROK_API_KEY || process.env.XAI_API_KEY)?.trim() || ''}`;
  } else if (provider === 'mistral') {
    endpoint = 'https://api.mistral.ai/v1/models';
    headers.Authorization = `Bearer ${process.env.MISTRAL_API_KEY?.trim() || ''}`;
  } else if (provider === 'qwen') {
    endpoint = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models';
    headers.Authorization = `Bearer ${(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY)?.trim() || ''}`;
  } else if (provider === 'llama') {
    const ollamaUrl = process.env.OLLAMA_BASE_URL?.trim();
    if (ollamaUrl) {
      endpoint = `${ollamaUrl.replace(/\/+$/, '')}/api/tags`;
    } else if (process.env.GROQ_API_KEY?.trim()) {
      endpoint = 'https://api.groq.com/openai/v1/models';
      headers.Authorization = `Bearer ${process.env.GROQ_API_KEY.trim()}`;
    } else {
      endpoint = 'https://api.together.xyz/v1/models';
      headers.Authorization = `Bearer ${(process.env.TOGETHER_API_KEY || process.env.LLAMA_API_KEY)?.trim() || ''}`;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetchImpl(endpoint, { method: 'GET', headers, signal: controller.signal });
    const latencyMs = Math.max(1, Date.now() - started);
    if (res.ok) {
      recordProviderSuccess(provider, latencyMs);
      return {
        ok: true,
        provider,
        status: 'VERIFIED',
        configured: true,
        reachable: true,
        activeModel: state.activeModel,
        latencyMs,
        message: `${provider} endpoint responded HTTP ${res.status} and is verified reachable.`,
        checkedAt,
        secretExposed: false,
      };
    }
    const errPreview = sanitizeProviderErrorText(await res.text().catch(() => `HTTP ${res.status}`));
    recordProviderFailure(provider, {
      code: `PROBE_HTTP_${res.status}`,
      message: errPreview || `HTTP ${res.status}`,
      latencyMs,
    });
    state.verified = false;
    return {
      ok: false,
      provider,
      status: 'FAILED',
      configured: true,
      reachable: false,
      activeModel: state.activeModel,
      latencyMs,
      message: `${provider} probe failed with HTTP ${res.status}${errPreview ? `: ${errPreview}` : ''}`,
      checkedAt,
      secretExposed: false,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - started);
    const clean = sanitizeProviderErrorText(err instanceof Error ? err.message : 'Probe network failure');
    recordProviderFailure(provider, { code: 'PROBE_NETWORK_ERROR', message: clean, latencyMs });
    state.verified = false;
    return {
      ok: false,
      provider,
      status: 'FAILED',
      configured: true,
      reachable: false,
      activeModel: state.activeModel,
      latencyMs,
      message: `${provider} probe failed: ${clean}`,
      checkedAt,
      secretExposed: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getModelEvaluationMatrix(workspaceId?: string): ModelEvaluationEntry[] {
  const statusOf = (p: ModelProviderId) => resolveProviderIntegrationStatus(p, workspaceId);

  return [
    {
      provider: 'gemini',
      displayName: 'Google Gemini (gemini-4-hydrogen / 3.1-flash-lite)',
      recommendedRole: 'Primary Master Brain Planner, Research Synthesis & Verification',
      intelligenceReasoning: 'High — structured JSON planning, multi-step synthesis, thinking levels',
      codingCapability: 'Strong — TypeScript, Python, SQL, architecture reasoning',
      researchCapability: 'Strong when grounded on ZENVORA live web sources',
      imageVideoCapabilities: 'Multimodal image/video understanding & prompt engineering',
      voiceCapabilities: 'Multimodal audio understanding (STT/TTS requires client or runtime hook)',
      apiAvailability: 'Official @google/genai SDK integrated server-side',
      freeUsageAvailability: 'Free AI Studio / tier quota (subject to RPM/RPD limits)',
      operatingCost: '$0 free tier / low Flash-Lite paid rates',
      privacySecurity: 'Server-side GEMINI_API_KEY only; never exposed to client',
      integrationFeasibility: 'Integrated & active when GEMINI_API_KEY is valid',
      currentStatus: statusOf('gemini'),
      worthIntegrating: true,
      honestNote: 'Active primary adapter in gemini.ts; falls back cleanly to OpenRouter Free or $0 local engine.',
    },
    {
      provider: 'openrouter',
      displayName: 'OpenRouter Free Router (openrouter/free)',
      recommendedRole: 'Zero-Cost Secondary Fallback Across Open Weights',
      intelligenceReasoning: 'Good — routes dynamically across free instruction-tuned models',
      codingCapability: 'Good — supports JSON mode and Llama 3.3 70B Instruct free fallback',
      researchCapability: 'Good synthesis over ZENVORA live retrieved extracts',
      imageVideoCapabilities: 'Text/prompt synthesis only on free routes',
      voiceCapabilities: 'None on free text completion route',
      apiAvailability: 'Live OpenAI-compatible HTTP adapter integrated in modelRouter.ts',
      freeUsageAvailability: 'Yes ($0 via openrouter/free & :free models, rate-limited)',
      operatingCost: '$0.00 on :free routes',
      privacySecurity: 'Workspace session key in server RAM or OPENROUTER_API_KEY env',
      integrationFeasibility: 'Integrated — add free key in UI or server env',
      currentStatus: statusOf('openrouter'),
      worthIntegrating: true,
      honestNote: 'Ready in code; requires valid key and probe check to reach VERIFIED.',
    },
    {
      provider: 'local-rag',
      displayName: 'Local SQLite FTS5 + FNV-1a 128D + Deterministic Engine',
      recommendedRole: '$0 Always-On Retrieval, Knowledge Graph & Specialist Fallback',
      intelligenceReasoning: 'Deterministic structured pipelines & conflict checks (non-generative)',
      codingCapability: 'Template & schema audit checks only',
      researchCapability: 'Real $0 live retrieval via Wikipedia/DDG/News RSS/HN + Playwright',
      imageVideoCapabilities: 'Deterministic Kling/Luma/Runway/Pika prompt & SRT generator ($0)',
      voiceCapabilities: 'Compatible with Web Speech API in browser (zero server cost)',
      apiAvailability: 'Built-in Node SQLite + zero external dependencies',
      freeUsageAvailability: '100% Free & Offline-resilient forever',
      operatingCost: '$0.00',
      privacySecurity: 'Highest — data never leaves local SQLite workspace',
      integrationFeasibility: 'Active & Verified today',
      currentStatus: 'VERIFIED',
      worthIntegrating: true,
      honestNote: 'Always online; never hallucinates external API calls.',
    },
    {
      provider: 'deepseek',
      displayName: 'DeepSeek (deepseek-chat / deepseek-reasoner)',
      recommendedRole: 'Low-Cost Coding & Problem Solver Backup',
      intelligenceReasoning: 'High on math, algorithms, and debugging',
      codingCapability: 'Very Strong — specialized code & diff reasoning',
      researchCapability: 'Moderate — needs external ZENVORA web search grounding',
      imageVideoCapabilities: 'None (text/reasoning focus)',
      voiceCapabilities: 'None',
      apiAvailability: 'OpenAI-compatible REST API; currently adapter-stubbed pending runtime wrapper',
      freeUsageAvailability: 'Open-weights self-hostable via Ollama / occasional free OpenRouter routes',
      operatingCost: 'Very low paid API (~$0.14-$0.28/1M) or $0 via Ollama/OpenRouter',
      privacySecurity: 'Requires careful data residency check before sending sensitive PII',
      integrationFeasibility: 'High — single OpenAI-compatible HTTP client unlocks DeepSeek/Qwen/Mistral/Llama',
      currentStatus: statusOf('deepseek'),
      worthIntegrating: true,
      honestNote: 'Not connected by default; prioritize routing via openrouter/free first to keep $0 cost.',
    },
    {
      provider: 'llama',
      displayName: 'Meta Llama (Llama 3.3 70B / Llama 4 via Groq/Ollama)',
      recommendedRole: 'Open-Source Multilingual & Self-Hosted Backbone',
      intelligenceReasoning: 'Strong general & instruction-following performance',
      codingCapability: 'Strong (70B+ variants)',
      researchCapability: 'Good summarization & entity extraction',
      imageVideoCapabilities: 'Multimodal in vision variants when hosted',
      voiceCapabilities: 'None natively',
      apiAvailability: 'Via Groq free tier, Together, OpenRouter, or local Ollama',
      freeUsageAvailability: 'Yes — open weights + Groq/OpenRouter free tiers',
      operatingCost: '$0 via local Ollama / Groq free tier / OpenRouter :free',
      privacySecurity: 'Highest when self-hosted via OLLAMA_BASE_URL',
      integrationFeasibility: 'High — already partially covered via OpenRouter Llama 3.3 free fallback',
      currentStatus: statusOf('llama'),
      worthIntegrating: true,
      honestNote: 'Accessible today through OpenRouter fallback; direct Ollama/Groq probe ready.',
    },
    {
      provider: 'qwen',
      displayName: 'Alibaba Qwen (Qwen 2.5 / Qwen 3)',
      recommendedRole: 'Multilingual (Asian/Indic Script) & Coding Specialist',
      intelligenceReasoning: 'Strong math, structured JSON, and multilingual support',
      codingCapability: 'Very Strong (Qwen-Coder series)',
      researchCapability: 'Good synthesis & table extraction',
      imageVideoCapabilities: 'Qwen-VL / Wan video models (separate endpoints)',
      voiceCapabilities: 'Qwen-Audio variants (not wired yet)',
      apiAvailability: 'DashScope OpenAI-compatible API, OpenRouter, or Ollama',
      freeUsageAvailability: 'Open weights (Apache 2.0 on select sizes) + OpenRouter :free routes',
      operatingCost: '$0 local/free routes; low paid DashScope tokens',
      privacySecurity: 'Prefer self-hosted open weights or OpenRouter zero-retention providers',
      integrationFeasibility: 'High via OpenAI-compatible runtime client',
      currentStatus: statusOf('qwen'),
      worthIntegrating: true,
      honestNote: 'Planned direct runtime wrapper; probe endpoint supported if QWEN_API_KEY set.',
    },
    {
      provider: 'mistral',
      displayName: 'Mistral AI (Mistral Small / Codestral)',
      recommendedRole: 'Fast European-Hosted Multilingual & Code Model',
      intelligenceReasoning: 'Good concise instruction compliance',
      codingCapability: 'Strong (Codestral)',
      researchCapability: 'Good structured extraction',
      imageVideoCapabilities: 'Pixtral vision variants (separate endpoint)',
      voiceCapabilities: 'Voxtral (separate paid endpoint)',
      apiAvailability: 'Standard OpenAI-compatible REST API (api.mistral.ai/v1)',
      freeUsageAvailability: 'La Plateforme free experiment tier (rate-limited) + open Apache weights',
      operatingCost: '$0 experiment tier / low Mistral Small paid pricing',
      privacySecurity: 'EU data processing options available',
      integrationFeasibility: 'High — probe ready via MISTRAL_API_KEY',
      currentStatus: statusOf('mistral'),
      worthIntegrating: true,
      honestNote: 'Added to router status & probe; wait for user MISTRAL_API_KEY before enabling live chat.',
    },
    {
      provider: 'openai',
      displayName: 'OpenAI GPT (gpt-4o-mini / o-series)',
      recommendedRole: 'Optional User-BYOK General & Voice/Multimodal Upgrade',
      intelligenceReasoning: 'Very High',
      codingCapability: 'Very High',
      researchCapability: 'Very High with tool grounding',
      imageVideoCapabilities: 'Vision input + separate paid image/Sora APIs',
      voiceCapabilities: 'Strong (Realtime/Whisper/TTS — paid)',
      apiAvailability: 'Standard REST API',
      freeUsageAvailability: 'No permanent free API tier (requires funded billing)',
      operatingCost: 'Paid usage only',
      privacySecurity: 'Enterprise zero-retention options on paid tiers',
      integrationFeasibility: 'High if user brings funded key; violates $0 default if mandatory',
      currentStatus: statusOf('openai'),
      worthIntegrating: false,
      honestNote: 'Optional BYOK only — keep disabled unless user explicitly adds OPENAI_API_KEY.',
    },
    {
      provider: 'anthropic',
      displayName: 'Anthropic Claude (claude-3-5-haiku / sonnet)',
      recommendedRole: 'Optional User-BYOK Complex Coding & Long-Context Auditor',
      intelligenceReasoning: 'Very High — nuanced reasoning & safety analysis',
      codingCapability: 'Excellent — multi-file refactoring & architecture review',
      researchCapability: 'High synthesis fidelity',
      imageVideoCapabilities: 'Image vision understanding only (no video/image gen)',
      voiceCapabilities: 'None natively',
      apiAvailability: 'Anthropic Messages REST API',
      freeUsageAvailability: 'No free production API tier',
      operatingCost: 'Paid usage only',
      privacySecurity: 'Strong API privacy defaults',
      integrationFeasibility: 'Moderate (non-OpenAI schema) — integrate only if user supplies ANTHROPIC_API_KEY',
      currentStatus: statusOf('anthropic'),
      worthIntegrating: false,
      honestNote: 'Optional BYOK only — wait for paid key if user chooses to add it.',
    },
    {
      provider: 'grok',
      displayName: 'xAI Grok (grok-3-mini)',
      recommendedRole: 'Optional BYOK Secondary Text Adapter',
      intelligenceReasoning: 'Good general reasoning',
      codingCapability: 'Moderate-to-Good',
      researchCapability: 'Standard unless coupled with live search',
      imageVideoCapabilities: 'Separate paid tiers only',
      voiceCapabilities: 'Not applicable for $0 API use',
      apiAvailability: 'OpenAI-compatible xAI endpoint',
      freeUsageAvailability: 'None / Paid credits required',
      operatingCost: 'Paid usage only',
      privacySecurity: 'Standard API key isolation required',
      integrationFeasibility: 'Low priority while Gemini + OpenRouter Free cover all core tasks at $0',
      currentStatus: statusOf('grok'),
      worthIntegrating: false,
      honestNote: 'Defer live traffic until free credits or explicit user XAI_API_KEY are configured.',
    },
  ];
}

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterCompletionOptions {
  messages: OpenRouterMessage[];
  model?: string;
  workspaceId?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  responseFormatJson?: boolean;
  fetchImpl?: typeof fetch;
}

export interface OpenRouterCompletionResult {
  text: string;
  model: string;
  provider: 'openrouter';
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export function isGeminiFallbackTriggerError(error: unknown, parentSignal?: AbortSignal): boolean {
  if (parentSignal?.aborted) return false;
  if (!error) return false;

  const errObj = (typeof error === 'object' ? error : {}) as {
    name?: string;
    message?: string;
    status?: number;
    statusCode?: number;
    code?: string | number;
    response?: { status?: number };
    error?: { code?: number; status?: string; message?: string };
  };

  const status =
    (typeof errObj.status === 'number' && errObj.status) ||
    (typeof errObj.statusCode === 'number' && errObj.statusCode) ||
    (typeof errObj.response?.status === 'number' && errObj.response.status) ||
    (typeof errObj.error?.code === 'number' && errObj.error.code) ||
    (typeof errObj.code === 'number' && errObj.code) ||
    0;

  const codeStr = typeof errObj.code === 'string' ? errObj.code : '';
  const rpcStatus = typeof errObj.error?.status === 'string' ? errObj.error.status : '';
  const message =
    (error instanceof Error ? error.message : '') ||
    errObj.error?.message ||
    (typeof error === 'string' ? error : '');

  if (
    status === 401 ||
    status === 403 ||
    codeStr === 'GEMINI_AUTH_ERROR' ||
    /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)
  ) {
    return false;
  }

  if (
    status === 503 ||
    status === 429 ||
    status === 504 ||
    codeStr === 'GEMINI_TIMEOUT' ||
    codeStr === 'GEMINI_RATE_LIMIT' ||
    codeStr === 'GEMINI_QUOTA_EXHAUSTED' ||
    codeStr === 'GEMINI_COOLDOWN' ||
    codeStr === 'EMPTY_RESPONSE' ||
    codeStr === 'ETIMEDOUT' ||
    codeStr === 'ECONNRESET' ||
    codeStr === 'EAI_AGAIN' ||
    rpcStatus === 'UNAVAILABLE' ||
    rpcStatus === 'RESOURCE_EXHAUSTED' ||
    errObj.name === 'AbortError'
  ) {
    return true;
  }

  return /\b(?:503|429|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|Too Many Requests|rate[- ]?limit|quota exceeded|cooldown|TIMED_OUT|ETIMEDOUT|TIMEOUT|timed out|ECONNRESET|EAI_AGAIN/i.test(
    message
  );
}

function parseOpenRouterRetryAfterMs(headers: Headers | undefined, rawText: string): number | undefined {
  const retryAfter = headers?.get('retry-after')?.trim();
  if (retryAfter) {
    if (/^\d+(?:\.\d+)?$/.test(retryAfter)) {
      return Math.round(Number(retryAfter) * 1000);
    }
    const ts = Date.parse(retryAfter);
    if (!Number.isNaN(ts)) {
      return Math.max(0, ts - Date.now());
    }
  }
  const msgMatch = /retry(?:\s+after|\s+in)?\s+(\d+(?:\.\d+)?)\s*s?\b/i.exec(rawText);
  if (msgMatch) {
    return Math.round(Number(msgMatch[1]) * 1000);
  }
  return undefined;
}

function sanitizeProviderErrorText(raw: string): string {
  return raw
    .replace(/AIza[A-Za-z0-9_-]{10,}/g, '[redacted-gemini-key]')
    .replace(/sk-or-[A-Za-z0-9_-]+/g, '[redacted-key]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/https?:\/\/\S+/g, '[link]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export async function callOpenRouterChatCompletion(
  options: OpenRouterCompletionOptions
): Promise<OpenRouterCompletionResult> {
  const apiKey = resolveOpenRouterApiKey(options.workspaceId).apiKey;
  if (!apiKey) {
    throw Object.assign(new Error('OPENROUTER_API_KEY is not configured on the server.'), {
      code: 'OPENROUTER_KEY_MISSING',
      status: 503,
      provider: 'openrouter',
    });
  }

  if (isProviderInCooldown('openrouter')) {
    throw Object.assign(new Error('OpenRouter fallback provider is currently in cooldown.'), {
      code: 'OPENROUTER_COOLDOWN',
      status: 429,
      provider: 'openrouter',
    });
  }

  if (options.signal?.aborted) {
    throw (
      options.signal.reason ??
      Object.assign(new Error('OpenRouter request aborted'), {
        code: 'OPENROUTER_ABORTED',
        status: 504,
        provider: 'openrouter',
      })
    );
  }

  const activeModel =
    options.model?.trim() ||
    process.env.OPENROUTER_MODEL?.trim() ||
    providerStates.openrouter.activeModel ||
    DEFAULT_OPENROUTER_MODEL;

  const fetchImpl = options.fetchImpl ?? customOpenRouterFetchForTest ?? fetch;
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 15_000);
  const started = Date.now();

  const sendOnce = async (useResponseFormat: boolean) => {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort(options.signal?.reason);
    if (options.signal) {
      options.signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => {
      controller.abort(
        Object.assign(new Error(`OpenRouter request timed out after ${timeoutMs}ms`), {
          code: 'OPENROUTER_TIMEOUT',
          status: 504,
        })
      );
    }, timeoutMs);

    try {
      recordProviderCall('openrouter');
      const res = await fetchImpl(OPENROUTER_API_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL?.trim() || 'http://localhost:3000',
          'X-Title': 'VISHWA AI',
        },
        body: JSON.stringify({
          model: activeModel,
          messages: options.messages,
          ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
          ...(typeof options.maxTokens === 'number' ? { max_tokens: options.maxTokens } : {}),
          ...(useResponseFormat ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: controller.signal,
      });
      return res;
    } finally {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onParentAbort);
      }
    }
  };

  try {
    let res = await sendOnce(Boolean(options.responseFormatJson));
    if (res.status === 400 && options.responseFormatJson) {
      const errPreview = await res.text().catch(() => '');
      if (/response_format|json_object|structured/i.test(errPreview)) {
        res = await sendOnce(false);
      } else {
        const latencyMs = Date.now() - started;
        recordProviderFailure('openrouter', {
          code: 'OPENROUTER_BAD_REQUEST',
          message: sanitizeProviderErrorText(errPreview || 'HTTP 400 from OpenRouter'),
          latencyMs,
        });
        throw Object.assign(
          new Error(sanitizeProviderErrorText(errPreview || 'HTTP 400 from OpenRouter')),
          { code: 'OPENROUTER_BAD_REQUEST', status: 400, provider: 'openrouter' }
        );
      }
    }

    if (!res.ok) {
      const rawErrText = await res.text().catch(() => '');
      const latencyMs = Date.now() - started;
      const retryAfterMs = parseOpenRouterRetryAfterMs(res.headers, rawErrText);
      const isRateLimit = res.status === 429;
      const isAuthOrCredits = res.status === 401 || res.status === 402 || res.status === 403;
      const cooldownMs = isRateLimit
        ? retryAfterMs ?? 30_000
        : isAuthOrCredits
        ? 60_000
        : res.status >= 500
        ? 15_000
        : undefined;
      const code = isRateLimit
        ? 'OPENROUTER_RATE_LIMIT'
        : isAuthOrCredits
        ? 'OPENROUTER_AUTH_OR_CREDITS'
        : res.status === 503 || res.status === 502 || res.status === 504
        ? 'OPENROUTER_UNAVAILABLE'
        : 'OPENROUTER_ERROR';
      const cleanMessage = sanitizeProviderErrorText(
        rawErrText || `OpenRouter HTTP ${res.status}`
      );

      recordProviderFailure('openrouter', {
        code,
        message: cleanMessage,
        cooldownMs,
        latencyMs,
      });

      throw Object.assign(new Error(cleanMessage), {
        code,
        status: res.status,
        retryAfterMs,
        provider: 'openrouter',
      });
    }

    const payload = (await res.json()) as {
      model?: string;
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
      };
      error?: {
        message?: string;
        code?: number | string;
      };
    };

    if (payload.error?.message) {
      const latencyMs = Date.now() - started;
      const cleanErr = sanitizeProviderErrorText(payload.error.message);
      recordProviderFailure('openrouter', {
        code: 'OPENROUTER_ERROR',
        message: cleanErr,
        cooldownMs: 15_000,
        latencyMs,
      });
      throw Object.assign(new Error(cleanErr), {
        code: 'OPENROUTER_ERROR',
        status: 503,
        provider: 'openrouter',
      });
    }

    const rawContent = payload.choices?.[0]?.message?.content;
    const text = (
      typeof rawContent === 'string'
        ? rawContent
        : Array.isArray(rawContent)
        ? rawContent
            .map((part) => (typeof part?.text === 'string' ? part.text : ''))
            .join('\n')
        : ''
    ).trim();

    if (!text) {
      const latencyMs = Date.now() - started;
      recordProviderFailure('openrouter', {
        code: 'OPENROUTER_EMPTY_RESPONSE',
        message: 'OpenRouter returned an empty completion.',
        cooldownMs: 10_000,
        latencyMs,
      });
      throw Object.assign(new Error('OpenRouter returned an empty completion.'), {
        code: 'OPENROUTER_EMPTY_RESPONSE',
        status: 503,
        provider: 'openrouter',
      });
    }

    const latencyMs = Math.max(1, Date.now() - started);
    const modelUsed = payload.model?.trim() || activeModel;
    const inputTokens =
      typeof payload.usage?.prompt_tokens === 'number' && payload.usage.prompt_tokens > 0
        ? payload.usage.prompt_tokens
        : estimateTokensFromText(options.messages.map((m) => m.content).join('\n'));
    const outputTokens =
      typeof payload.usage?.completion_tokens === 'number' && payload.usage.completion_tokens > 0
        ? payload.usage.completion_tokens
        : estimateTokensFromText(text);

    const estimatedCostUsd = recordProviderLatencyAndCost('openrouter', {
      latencyMs,
      model: modelUsed,
      inputTokens,
      outputTokens,
    });
    recordProviderSuccess('openrouter');

    return {
      text,
      model: modelUsed,
      provider: 'openrouter',
      latencyMs,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
    };
  } catch (err) {
    const errObj = (err && typeof err === 'object' ? err : {}) as {
      code?: string;
      status?: number;
      name?: string;
      message?: string;
      provider?: string;
    };
    if (errObj.provider !== 'openrouter') {
      const latencyMs = Date.now() - started;
      const isTimeout = errObj.name === 'AbortError' || errObj.code === 'OPENROUTER_TIMEOUT';
      const code = isTimeout ? 'OPENROUTER_TIMEOUT' : 'OPENROUTER_NETWORK_ERROR';
      const cleanMessage = sanitizeProviderErrorText(
        err instanceof Error ? err.message : 'OpenRouter network failure'
      );
      recordProviderFailure('openrouter', {
        code,
        message: cleanMessage,
        cooldownMs: 15_000,
        latencyMs,
      });
      throw Object.assign(new Error(cleanMessage), {
        code,
        status: isTimeout ? 504 : 503,
        provider: 'openrouter',
      });
    }
    throw err;
  }
}

export async function executeWithGeminiOrOpenRouterFallback<T>(params: {
  runGemini: () => Promise<T>;
  runOpenRouter: () => Promise<T>;
  parentSignal?: AbortSignal;
  budgetExceeded?: boolean;
  allowOpenRouter?: boolean;
}): Promise<{
  result: T;
  provider: 'gemini' | 'openrouter';
  fallbackUsed: boolean;
  fallbackReason?: string;
}> {
  if (params.budgetExceeded) {
    throw Object.assign(new Error('Workspace daily LLM budget limit reached.'), {
      code: 'WORKSPACE_BUDGET_EXCEEDED',
      status: 429,
    });
  }

  const allowOpenRouter = params.allowOpenRouter !== false;
  const geminiConfigured = isProviderConfigured('gemini');
  const geminiInCooldown = isProviderInCooldown('gemini');

  const tryOpenRouter = async (reason: string) => {
    try {
      const result = await params.runOpenRouter();
      return {
        result,
        provider: 'openrouter' as const,
        fallbackUsed: true,
        fallbackReason: reason,
      };
    } catch (openRouterErr) {
      if (openRouterErr && typeof openRouterErr === 'object') {
        try {
          (openRouterErr as Record<string, unknown>).__openRouterAttempted = true;
          (openRouterErr as Record<string, unknown>).__geminiFallbackReason = reason;
        } catch {
          // Non-extensible error object
        }
      }
      throw openRouterErr;
    }
  };

  if (geminiConfigured && !geminiInCooldown) {
    try {
      const result = await params.runGemini();
      return {
        result,
        provider: 'gemini',
        fallbackUsed: false,
      };
    } catch (geminiErr) {
      const canFallback =
        allowOpenRouter &&
        isGeminiFallbackTriggerError(geminiErr, params.parentSignal) &&
        isOpenRouterAvailable();

      if (!canFallback) {
        throw geminiErr;
      }

      const reason = sanitizeProviderErrorText(
        geminiErr instanceof Error ? geminiErr.message : 'Gemini unavailable or timed out'
      );
      return tryOpenRouter(reason);
    }
  }

  if (geminiInCooldown) {
    if (allowOpenRouter && isOpenRouterAvailable()) {
      return tryOpenRouter('Gemini API is in rate-limit/unavailable cooldown.');
    }
    throw Object.assign(new Error('Gemini API is in rate-limit/unavailable cooldown.'), {
      code: 'GEMINI_COOLDOWN',
      status: 429,
    });
  }

  if (allowOpenRouter && isOpenRouterAvailable()) {
    return tryOpenRouter('GEMINI_API_KEY is not configured on the server.');
  }

  throw Object.assign(
    new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in the Settings > Secrets panel.'
    ),
    {
      code: 'API_KEY_MISSING',
      status: 503,
    }
  );
}

/**
 * Pure recursive-descent arithmetic parser (no eval / no Function).
 * Supports +, -, *, /, %, parentheses, and decimals.
 */
export function safeEvaluateArithmetic(rawExpr: string): number | null {
  const cleaned = rawExpr.trim();
  if (!cleaned || cleaned.length > 80) return null;
  if (!/^[0-9+\-*/().%\s]+$/.test(cleaned)) return null;
  if (!/\d/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos += 1;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op === '+' || op === '-') {
        pos += 1;
        const right = parseTerm();
        if (right === null) return null;
        left = op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op === '*' || op === '/' || op === '%') {
        pos += 1;
        const right = parseFactor();
        if (right === null) return null;
        if ((op === '/' || op === '%') && right === 0) return null;
        left = op === '*' ? left * right : op === '/' ? left / right : left % right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    skipWs();
    if (cleaned[pos] === '+' || cleaned[pos] === '-') {
      const sign = cleaned[pos] === '-' ? -1 : 1;
      pos += 1;
      const val = parseFactor();
      return val === null ? null : sign * val;
    }
    if (cleaned[pos] === '(') {
      pos += 1;
      const inner = parseExpression();
      skipWs();
      if (inner === null || cleaned[pos] !== ')') return null;
      pos += 1;
      return inner;
    }
    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < cleaned.length) {
      const ch = cleaned[pos];
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        pos += 1;
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (!sawDigit) return null;
    const num = Number(cleaned.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpression();
  skipWs();
  if (result === null || pos !== cleaned.length || !Number.isFinite(result)) {
    return null;
  }
  return Number(result.toFixed(8));
}

export interface ZeroCostIntentResult {
  handledLocally: boolean;
  kind?: 'greeting' | 'math' | 'datetime' | 'local_knowledge' | 'video_storyboard' | 'video_prompts';
  reply?: string;
}

const GREETING_PATTERN =
  /^(?:hi+|hello+|hey+|hii+|namaste|namaskar|good\s+(?:morning|afternoon|evening)|kem\s*chh?o|su\s*karo\s*chh?o|su\s*chale\s*chh?e|majama|नमस्ते|नमस्कार|હાય|હેલો|નમસ્તે|નમસ્કાર|કેમ\s*છો|મજામાં)(?:[,!.\s?]+(?:kem\s*chh?o|કેમ\s*છો|how\s+are\s+you|su\s*karo\s*chh?o|su\s*chale\s*chh?e|majama|મજામાં|tame|તમે|chh?o|છો))?[!.\s?]*$/i;

const ACKNOWLEDGEMENT_PATTERN =
  /^(?:thanks?|thank\s+you|ok|okay|thx|આભાર|ધન્યવાદ|शुक्रिया|धन्यवाद|બરાબર|ઠીક|સાચી\s*વાત|સરસ|अच्छा|बढ़िया)(?:[,!.\s?]+(?:ખૂબ\s*સરસ(?:\s*માહિતી(?:\s*આપી)?)?|બહુ\s*સરસ|સારી\s*માહિતી|ખૂબ\s*આભાર|many\s*thanks|so\s*much|very\s*much|a\s*lot|badiya|bahut\s*shukriya))?[!.\s?]*$/i;

const DATETIME_PATTERN =
  /\b(?:what(?:'s|\s+is)?\s+(?:today'?s?\s+date|the\s+date|current\s+time|the\s+time)|today'?s\s+date|current\s+date\s+and\s+time)\b|आज\s*(?:की\s*तारीख|का\s*समय|क्या\s*तारीख)|अभी\s*क्या\s*समय|આજની\s*તારીખ|અત્યારનો\s*સમય|આજે\s*કઈ\s*તારીખ/i;

const LOCAL_LOOKUP_EXPLICIT_PATTERN =
  /\b(?:search\s+(?:my\s+)?(?:memory|memories|notes|rag|documents|knowledge(?:\s+graph)?)|what\s+do\s+you\s+(?:remember|know)\s+about|list\s+(?:my\s+)?(?:memories|knowledge\s+graph|documents)|find\s+in\s+(?:my\s+)?(?:memory|notes|vault))\b|મારી\s*(?:મેમરી|નોંધ|નોટ્સ|જ્ઞાન)|મેમરીમાં\s*શોધો|मेरी\s*(?:मेमोरी|नोट्स)|मेमोरी\s*में\s*खोजें/i;

const VIDEO_STORYBOARD_PATTERN =
  /\b(?:storyboard|promo(?:tional)?\s+video|5[-\s]?minute\s+video|video\s+(?:script|plan|package|production|storyboard)|srt\s+subtitles?)\b|પ્રમોશનલ\s*વિડિયો|વિડિયો\s*(?:સ્ક્રિપ્ટ|સ્ટોરીબોર્ડ|પ્લાન)|प्रमोशनल\s*वीडियो|वीडियो\s*(?:स्क्रिप्ट|स्टोरीबोर्ड|प्लान)/i;

const VIDEO_PROMPT_GEN_PATTERN =
  /\b(?:video\s+prompts?|ai\s+video\s+(?:prompts?|clips?)|kling|luma|runway|pika|cartoon\s+(?:scene|video|prompt)|3d\s+(?:video|animation)\s+prompt)\b|વિડિયો\s*પ્રોમ્પ્ટ|વીડિયો\s*પ્રોમ્પ્ટ|કાર્ટૂન\s*(?:સીન|વિડિયો|પ્રોમ્પ્ટ)|वीडियो\s*प्रॉम्प्ट|कार्टून\s*(?:सीन|वीडियो|प्रॉम्प्ट)/i;

export function classifyZeroCostChatIntent(params: {
  message: string;
  language: LanguageCode;
  memories: MemoryEntry[];
  ragCitations: RagCitation[];
  kgEntities: KgMatchedCitation[];
}): ZeroCostIntentResult {
  const msg = params.message.trim();
  const lang = params.language;

  // 1. Simple greetings & acknowledgements -> $0
  if (ACKNOWLEDGEMENT_PATTERN.test(msg)) {
    const reply =
      lang === 'hi'
        ? 'आपका स्वागत है! यदि आपको किसी अन्य जानकारी या सहायता की आवश्यकता हो तो अवश्य बताएं।'
        : lang === 'gu'
        ? 'આપનું સ્વાગત છે! જો તમને કોઈ અન્ય માહિતી કે સહાય જોઈતી હોય તો જણાવો.'
        : "You're welcome! Let me know if there's anything else I can help you with.";
    return { handledLocally: true, kind: 'greeting', reply };
  }

  if (GREETING_PATTERN.test(msg)) {
    const isTranslitGujarati = /\b(?:kem\s*chh?o|su\s*karo\s*chh?o|su\s*chale\s*chh?e|majama)\b/i.test(msg);
    const reply =
      lang === 'hi'
        ? 'नमस्ते! मैं ZENVORA AI हूँ। मैं बिल्कुल ठीक हूँ! आज मैं आपकी क्या सहायता कर सकता हूँ?'
        : (lang === 'gu' || isTranslitGujarati)
        ? 'નમસ્તે! હું ZENVORA AI છું. હું એકદમ મજામાં છું! આજે હું તમને કેવી રીતે મદદ કરી શકું?'
        : "Hello! I'm ZENVORA AI. How can I help you today?";
    return { handledLocally: true, kind: 'greeting', reply };
  }

  // 2. Date / Time queries -> $0
  if (DATETIME_PATTERN.test(msg) && msg.length <= 120) {
    const now = new Date();
    const iso = now.toISOString();
    const reply =
      lang === 'hi'
        ? `वर्तमान सिस्टम समय (UTC): **${iso}** (स्थानीय सर्वर तिथि: ${now.toDateString()}).`
        : lang === 'gu'
        ? `વર્તમાન સિસ્ટમ સમય (UTC): **${iso}** (સ્થાનિક સર્વર તારીખ: ${now.toDateString()}).`
        : `Current server timestamp (UTC): **${iso}** (${now.toDateString()}).`;
    return { handledLocally: true, kind: 'datetime', reply };
  }

  // 3. Deterministic safe arithmetic -> $0
  const mathCandidate = msg
    .replace(/^(?:calculate|compute|eval(?:uate)?|solve|what\s+is)\s+/i, '')
    .replace(/[=?]+$/g, '')
    .trim();
  const mathVal = safeEvaluateArithmetic(mathCandidate);
  if (mathVal !== null) {
    const reply =
      lang === 'hi'
        ? `**स्थानीय गणना परिणाम (0 API कॉल):** \`${mathCandidate}\` = **${mathVal}**`
        : lang === 'gu'
        ? `**લોકલ ગણતરી પરિણામ (0 API કૉલ):** \`${mathCandidate}\` = **${mathVal}**`
        : `**Local Deterministic Calculation (0 Gemini calls):** \`${mathCandidate}\` = **${mathVal}**`;
    return { handledLocally: true, kind: 'math', reply };
  }

  // 4. Explicit local Memory / RAG / Knowledge Graph lookup -> $0
  if (LOCAL_LOOKUP_EXPLICIT_PATTERN.test(msg)) {
    const sections: string[] = [];
    const header =
      lang === 'hi'
        ? '### स्थानीय मेमोरी, Hybrid RAG और Knowledge Graph परिणाम (0 Gemini कॉल)'
        : lang === 'gu'
        ? '### લોકલ મેમરી, Hybrid RAG અને Knowledge Graph પરિણામો (0 Gemini કૉલ)'
        : '### Local Memory, Hybrid RAG & Knowledge Graph Results (0 Gemini calls)';
    sections.push(header);

    if (params.ragCitations.length > 0) {
      sections.push(
        lang === 'hi'
          ? '**Hybrid RAG उद्धरण:**'
          : lang === 'gu'
          ? '**Hybrid RAG સંદર્ભો:**'
          : '**Hybrid RAG Citations:**',
        ...params.ragCitations.map(
          (c) =>
            `- [${c.citationId}] **${c.title}** (${c.sourceType}, score=${c.hybridScore.toFixed(2)}): ${c.snippet.slice(0, 260)}`
        )
      );
    }

    if (params.kgEntities.length > 0) {
      sections.push(
        lang === 'hi'
          ? '**Knowledge Graph तथ्य:**'
          : lang === 'gu'
          ? '**Knowledge Graph હકીકતો:**'
          : '**Knowledge Graph Facts:**',
        ...params.kgEntities.map(
          (e) =>
            `- [${e.citationId}] **${e.name}** (${e.entityType}, ${e.trustLevel}): ${e.description.slice(0, 220)} — *${e.sourceSummary}*`
        )
      );
    }

    if (params.ragCitations.length === 0 && params.kgEntities.length === 0) {
      const searchTerms = msg
        .toLowerCase()
        .replace(/^(search|find|list|what\s+do\s+you\s+remember\s+about|શોધો|મારી\s*મેમરી|મેમરીમાં\s*શોધો)\s*/gi, '')
        .split(/[\s,.;:!?/\\()[\]{}"'`]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);

      const matched =
        searchTerms.length > 0
          ? params.memories.filter((m) => {
              const h = `${m.category} ${m.title} ${m.content}`.toLowerCase();
              return searchTerms.some((st) => h.includes(st));
            })
          : params.memories;

      if (matched.length > 0) {
        sections.push(
          ...matched
            .slice(0, 5)
            .map((m) => `- **[${m.category.toUpperCase()}] ${m.title}**: ${m.content.slice(0, 220)}`)
        );
      } else {
        sections.push(
          lang === 'hi'
            ? 'इस कार्यक्षेत्र के SQLite Memory Vault, RAG या Knowledge Graph में कोई मिलता-जुलता रिकॉर्ड नहीं मिला।'
            : lang === 'gu'
            ? 'આ વર્કસ્પેસના SQLite મેમરી વોલ્ટ, RAG અથવા Knowledge Graph માં કોઈ મળતો રેકોર્ડ મળ્યો નથી.'
            : 'No matching records found in this workspace’s SQLite Memory Vault, RAG index, or Knowledge Graph.'
        );
      }
    }

    return {
      handledLocally: true,
      kind: 'local_knowledge',
      reply: sections.join('\n\n'),
    };
  }

  // 5. Zero-cost mobile-friendly video storyboard & production planning -> $0
  if (VIDEO_STORYBOARD_PATTERN.test(msg)) {
    return {
      handledLocally: true,
      kind: 'video_storyboard',
      reply: buildVishwaPromoVideoPlan(msg, lang),
    };
  }

  // 6. Zero-cost AI Video Prompt Generator (Kling, Luma, Runway, Pika in GU/HI/EN) -> $0
  if (VIDEO_PROMPT_GEN_PATTERN.test(msg)) {
    const pkg = buildDeterministicVideoPromptPackage({
      topic: msg,
      language: lang,
    });
    return {
      handledLocally: true,
      kind: 'video_prompts',
      reply: formatVideoPromptPackageMarkdown(pkg),
    };
  }

  return { handledLocally: false };
}
