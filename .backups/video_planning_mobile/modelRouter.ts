import type {
  KgMatchedCitation,
  LanguageCode,
  MemoryEntry,
  ModelProviderId,
  ModelProviderStatus,
  RagCitation,
} from '../shared/types.ts';

export const DEFAULT_DAILY_LLM_CALL_LIMIT = 50;
export const DEFAULT_DAILY_COST_LIMIT_USD = 0.25;

interface ProviderState {
  activeModel: string;
  fallbackModel?: string;
  cooldownUntilMs: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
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

const providerStates: Record<ModelProviderId, ProviderState> = {
  gemini: {
    activeModel: 'gemini-4-hydrogen',
    fallbackModel: 'gemini-3.1-flash-lite',
    cooldownUntilMs: 0,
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
  // Approximate per-1M token rates for budget estimation only
  const isLite = /lite|mini|haiku/i.test(model);
  const inputPerMillion = isLite ? 0.075 : 0.15;
  const outputPerMillion = isLite ? 0.30 : 0.60;
  const cost = (inputTokens / 1_000_000) * inputPerMillion + (outputTokens / 1_000_000) * outputPerMillion;
  return Number(cost.toFixed(6));
}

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

export function recordProviderSuccess(provider: ModelProviderId, latencyMs?: number): void {
  const state = providerStates[provider];
  state.cooldownUntilMs = 0;
  state.lastErrorCode = undefined;
  state.lastErrorMessage = undefined;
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

export function clearModelRouterStateForTest(): void {
  responseCache.clear();
  for (const key of Object.keys(providerStates) as ModelProviderId[]) {
    providerStates[key].cooldownUntilMs = 0;
    providerStates[key].lastErrorCode = undefined;
    providerStates[key].lastErrorMessage = undefined;
    providerStates[key].totalCalls = 0;
    providerStates[key].cacheHits = 0;
    providerStates[key].errorCount = 0;
    providerStates[key].totalLatencyMs = 0;
    providerStates[key].latencySamples = 0;
    providerStates[key].estimatedCostUsd = 0;
  }
}

export function getProviderStatusReport(nowMs = Date.now()): ModelProviderStatus[] {
  return (['gemini', 'local-rag', 'openai', 'anthropic'] as ModelProviderId[]).map((provider) => {
    const state = providerStates[provider];
    const configured = isProviderConfigured(provider);
    const inCooldown = isProviderInCooldown(provider, nowMs);
    const avgLatencyMs =
      state.latencySamples > 0 ? Math.round(state.totalLatencyMs / state.latencySamples) : 0;
    const note =
      provider === 'local-rag'
        ? 'Zero-cost SQLite FTS5 unicode61 + 128D FNV-1a lexical feature-hash retrieval (not neural semantic embeddings).'
        : provider === 'openai' || provider === 'anthropic'
        ? configured
          ? 'Key detected; optional secondary adapter placeholder.'
          : 'Optional adapter (key not configured; not required).'
        : undefined;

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
      errorCount: state.errorCount,
      avgLatencyMs,
      estimatedCostUsd: state.estimatedCostUsd,
      ...(note ? { note } : {}),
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
  kind?: 'greeting' | 'math' | 'datetime' | 'local_knowledge';
  reply?: string;
}

const GREETING_PATTERN =
  /^(?:hi+|hello+|hey+|hii+|namaste|namaskar|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|ok|okay|नमस्ते|नमस्कार|धन्यवाद|शुक्रिया|હાય|હેલો|નમસ્તે|નમસ્કાર|કેમ\s*છો|આભાર|ધન્યવાદ)[!.\s?]*$/i;

const DATETIME_PATTERN =
  /\b(?:what(?:'s|\s+is)?\s+(?:today'?s?\s+date|the\s+date|current\s+time|the\s+time)|today'?s\s+date|current\s+date\s+and\s+time)\b|आज\s*(?:की\s*तारीख|का\s*समय|क्या\s*तारीख)|अभी\s*क्या\s*समय|આજની\s*તારીખ|અત્યારનો\s*સમય|આજે\s*કઈ\s*તારીખ/i;

const LOCAL_LOOKUP_EXPLICIT_PATTERN =
  /\b(?:search\s+(?:my\s+)?(?:memory|memories|notes|rag|documents|knowledge(?:\s+graph)?)|what\s+do\s+you\s+(?:remember|know)\s+about|list\s+(?:my\s+)?(?:memories|knowledge\s+graph|documents)|find\s+in\s+(?:my\s+)?(?:memory|notes|vault))\b|મારી\s*(?:મેમરી|નોંધ|નોટ્સ|જ્ઞાન)|મેમરીમાં\s*શોધો|मेरी\s*(?:मेमोरी|नोट्स)|मेमोरी\s*में\s*खोजें/i;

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
  if (GREETING_PATTERN.test(msg)) {
    const reply =
      lang === 'hi'
        ? `नमस्ते! मैं **VISHWA AI** हूँ (शून्य-लागत लोकल मोड सक्रिय — SQLite Memory: ${params.memories.length}, RAG उद्धरण: ${params.ragCitations.length}). आप मुझसे दस्तावेज़ खोज, योजना, कोडिंग या शोध के बारे में पूछ सकते हैं।`
        : lang === 'gu'
        ? `નમસ્તે! હું **VISHWA AI** છું (ઝીરો-કોસ્ટ લોકલ મોડ સક્રિય — SQLite મેમરી: ${params.memories.length}, RAG સ્રોત: ${params.ragCitations.length}). તમે મને દસ્તાવેજ શોધ, પ્લાનિંગ, કોડિંગ અથવા સંશોધન વિશે પૂછી શકો છો.`
        : `Hello! I'm **VISHWA AI** (answered via zero-cost local router — Memory Vault: ${params.memories.length}, Knowledge Graph: ${params.kgEntities.length}). Ask me to search your local knowledge, plan tasks, research, or solve engineering problems.`;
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
      if (params.memories.length > 0) {
        sections.push(
          ...params.memories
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

  return { handledLocally: false };
}
