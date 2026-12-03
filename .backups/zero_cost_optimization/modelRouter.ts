import type { ModelProviderId, ModelProviderStatus } from '../shared/types.ts';

interface ProviderState {
  activeModel: string;
  fallbackModel?: string;
  cooldownUntilMs: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  totalCalls: number;
  cacheHits: number;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry>();

const providerStates: Record<ModelProviderId, ProviderState> = {
  gemini: {
    activeModel: 'gemini-4-hydrogen',
    fallbackModel: 'gemini-3.1-flash-lite',
    cooldownUntilMs: 0,
    totalCalls: 0,
    cacheHits: 0,
  },
  openai: {
    activeModel: 'gpt-4o-mini',
    cooldownUntilMs: 0,
    totalCalls: 0,
    cacheHits: 0,
  },
  anthropic: {
    activeModel: 'claude-3-5-haiku',
    cooldownUntilMs: 0,
    totalCalls: 0,
    cacheHits: 0,
  },
  'local-rag': {
    activeModel: 'sqlite-fts5-unicode61 + fnv1a-128d-cosine',
    cooldownUntilMs: 0,
    totalCalls: 0,
    cacheHits: 0,
  },
};

export function isProviderConfigured(provider: ModelProviderId): boolean {
  if (provider === 'local-rag') return true;
  if (provider === 'gemini') {
    const key = process.env.GEMINI_API_KEY?.trim();
    return Boolean(key && key !== 'MY_GEMINI_API_KEY');
  }
  if (provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    return Boolean(key && key.startsWith('sk-'));
  }
  if (provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    return Boolean(key && key.startsWith('sk-ant-'));
  }
  return false;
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

export function recordProviderSuccess(provider: ModelProviderId): void {
  const state = providerStates[provider];
  state.cooldownUntilMs = 0;
  state.lastErrorCode = undefined;
  state.lastErrorMessage = undefined;
}

export function recordProviderFailure(
  provider: ModelProviderId,
  info: {
    code: string;
    message: string;
    cooldownMs?: number;
  }
): void {
  const state = providerStates[provider];
  state.lastErrorCode = info.code;
  state.lastErrorMessage = info.message.slice(0, 180);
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

export function clearModelRouterStateForTest(): void {
  responseCache.clear();
  for (const key of Object.keys(providerStates) as ModelProviderId[]) {
    providerStates[key].cooldownUntilMs = 0;
    providerStates[key].lastErrorCode = undefined;
    providerStates[key].lastErrorMessage = undefined;
    providerStates[key].totalCalls = 0;
    providerStates[key].cacheHits = 0;
  }
}

export function getProviderStatusReport(nowMs = Date.now()): ModelProviderStatus[] {
  return (['gemini', 'local-rag', 'openai', 'anthropic'] as ModelProviderId[]).map((provider) => {
    const state = providerStates[provider];
    const configured = isProviderConfigured(provider);
    const inCooldown = isProviderInCooldown(provider, nowMs);
    return {
      provider,
      configured,
      available: configured && !inCooldown,
      activeModel: state.activeModel,
      ...(state.fallbackModel ? { fallbackModel: state.fallbackModel } : {}),
      inCooldown,
      ...(inCooldown ? { cooldownUntil: new Date(state.cooldownUntilMs).toISOString() } : {}),
      ...(state.lastErrorCode ? { lastErrorCode: state.lastErrorCode } : {}),
      ...(state.lastErrorMessage ? { lastErrorMessage: state.lastErrorMessage } : {}),
      totalCalls: state.totalCalls,
      cacheHits: state.cacheHits,
    };
  });
}

export function selectAvailableTextProvider(
  preferredOrder: ModelProviderId[] = ['gemini', 'openai', 'anthropic']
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
