import type { LanguageCode } from '../shared/types.ts';

interface InFlightEntry {
  scope: string;
  startedAt: number;
}

interface RecentEntry {
  fingerprint: string;
  timestamp: number;
}

interface CooldownEntry {
  until: number;
  rawError: string;
  retryAfterSeconds: number;
}

export interface RequestGuardOptions {
  duplicateWindowMs?: number;
  inFlightTimeoutMs?: number;
  nowFn?: () => number;
}

export interface AcquireParams {
  workspaceId: string;
  scope: string;
  fingerprint: string;
  language: LanguageCode;
  duplicateWindowMs?: number;
  staleTimeoutMs?: number;
  ignoreCooldown?: boolean;
}

export interface ReleaseOutcome {
  isRateLimit?: boolean;
  retryAfterMs?: number;
  rawError?: string;
  failed?: boolean;
  clearRecent?: boolean;
}

export interface AcquireResult {
  allowed: boolean;
  status?: number;
  code?: 'CONCURRENT_REQUEST_IN_PROGRESS' | 'DUPLICATE_REQUEST_BLOCKED' | 'GEMINI_RATE_LIMIT';
  retryAfterSeconds?: number;
  message?: string;
  rawError?: string;
  release: (outcome?: ReleaseOutcome) => void;
}

export function getConcurrencyErrorMessage(
  language: LanguageCode,
  scope?: string
): string {
  const isProbe = scope === 'gemini-test';
  switch (language) {
    case 'hi':
      return isProbe
        ? 'Gemini कनेक्शन जाँच पहले से चल रही है। कृपया वर्तमान जाँच पूरी होने दें।'
        : 'आपका एक अनुरोध पहले से चल रहा है। कृपया उसके पूरा होने की प्रतीक्षा करें।';
    case 'gu':
      return isProbe
        ? 'Gemini કનેક્શન તપાસ પહેલેથી જ ચાલુ છે. કૃપા કરીને હાલની તપાસ પૂર્ણ થવા દો.'
        : 'તમારી એક વિનંતી પહેલેથી જ ચાલુ છે. કૃપા કરીને તે પૂર્ણ થાય ત્યાં સુધી રાહ જુઓ.';
    case 'en':
    default:
      return isProbe
        ? 'A Gemini connection check is already in progress. Please wait for the current check to finish.'
        : 'Another request is already in progress for this workspace. Please wait for it to finish.';
  }
}

export function getDuplicateRequestMessage(
  language: LanguageCode,
  waitSeconds?: number
): string {
  const wait = waitSeconds && waitSeconds > 0 ? waitSeconds : 2;
  switch (language) {
    case 'hi':
      return `एक ही उपयोगकर्ता से बार-बार भेजे गए दोहरे अनुरोध को रोका गया है। कृपया ${wait} सेकंड प्रतीक्षा करें। आपकी सहेजी गई चैट और SQLite मेमोरी वॉल्ट अभी भी उपलब्ध हैं।`;
    case 'gu':
      return `એક જ યુઝર તરફથી ઝડપથી મોકલાયેલી ડુપ્લિકેટ વિનંતી અટકાવવામાં આવી છે. કૃપા કરીને ${wait} સેકન્ડ રાહ જુઓ. તમારી સાચવેલી ચેટ્સ અને SQLite મેમરી વોલ્ટ હજી પણ ઉપલબ્ધ છે.`;
    case 'en':
    default:
      return `Duplicate rapid request blocked for this user. Please wait ${wait}s before sending again. Your saved chats and SQLite Memory Vault remain available.`;
  }
}

export function getCooldownRateLimitMessage(
  language: LanguageCode,
  waitSeconds: number
): string {
  switch (language) {
    case 'hi':
      return `Gemini API की दर सीमा (HTTP 429) सक्रिय है। कृपया ${waitSeconds} सेकंड प्रतीक्षा करें। आपकी सहेजी गई चैट और SQLite मेमोरी संचालन पूरी तरह उपलब्ध हैं।`;
    case 'gu':
      return `Gemini API ની દર મર્યાદા (HTTP 429) સક્રિય છે. કૃપા કરીને ${waitSeconds} સેકન્ડ રાહ જુઓ. તમારી સાચવેલી ચેટ્સ અને SQLite મેમરી કામગીરી સંપૂર્ણપણે ઉપલબ્ધ છે.`;
    case 'en':
    default:
      return `Gemini API rate limit active (HTTP 429). Please wait ${waitSeconds}s before retrying. Your saved chats and SQLite Memory Vault operations remain available.`;
  }
}

export function createUserRequestGuard(options: RequestGuardOptions = {}) {
  const defaultDuplicateWindowMs = options.duplicateWindowMs ?? 2500;
  const defaultInFlightTimeoutMs = options.inFlightTimeoutMs ?? 90_000;
  const nowFn = options.nowFn ?? (() => Date.now());

  const inFlightByScope = new Map<string, InFlightEntry>();
  const recentByScope = new Map<string, RecentEntry>();
  const cooldownByUser = new Map<string, CooldownEntry>();

  function acquire(params: AcquireParams): AcquireResult {
    const now = nowFn();
    const { workspaceId, scope, fingerprint, language } = params;
    const scopeKey = `${workspaceId}:${scope}`;
    const staleTimeoutMs = params.staleTimeoutMs ?? defaultInFlightTimeoutMs;
    const duplicateWindowMs = params.duplicateWindowMs ?? defaultDuplicateWindowMs;

    // 1. Prevent concurrent overlapping requests in the same scope for the same user,
    //    auto-recovering stale locks past staleTimeoutMs.
    const active = inFlightByScope.get(scopeKey);
    if (active) {
      if (now - active.startedAt < staleTimeoutMs) {
        return {
          allowed: false,
          status: 409,
          code: 'CONCURRENT_REQUEST_IN_PROGRESS',
          retryAfterSeconds: 2,
          message: getConcurrencyErrorMessage(language, scope),
          rawError: `Concurrent request already in progress (${active.scope}) for user ${workspaceId}.`,
          release: () => {},
        };
      }
      // Recover stale lock automatically
      inFlightByScope.delete(scopeKey);
    }

    // 2. Respect active post-429 Gemini upstream cooldown for this user if set
    //    (skipped for deterministic tool routes that fall back cleanly without Gemini)
    if (!params.ignoreCooldown) {
      const cooldown = cooldownByUser.get(workspaceId);
      if (cooldown) {
        if (now < cooldown.until) {
          const waitSeconds = Math.max(1, Math.ceil((cooldown.until - now) / 1000));
          return {
            allowed: false,
            status: 429,
            code: 'GEMINI_RATE_LIMIT',
            retryAfterSeconds: waitSeconds,
            message: getCooldownRateLimitMessage(language, waitSeconds),
            rawError: cooldown.rawError,
            release: () => {},
          };
        }
        cooldownByUser.delete(workspaceId);
      }
    }

    // 3. Prevent identical rapid repeat bursts from the same user when duplicateWindowMs > 0
    if (duplicateWindowMs > 0) {
      const recent = recentByScope.get(scopeKey);
      if (recent && recent.fingerprint === fingerprint && now - recent.timestamp < duplicateWindowMs) {
        const waitSeconds = Math.max(1, Math.ceil((duplicateWindowMs - (now - recent.timestamp)) / 1000));
        return {
          allowed: false,
          status: 429,
          code: 'DUPLICATE_REQUEST_BLOCKED',
          retryAfterSeconds: waitSeconds,
          message: getDuplicateRequestMessage(language, waitSeconds),
          rawError: `Identical rapid request detected within ${duplicateWindowMs}ms for user ${workspaceId}.`,
          release: () => {},
        };
      }
    }

    inFlightByScope.set(scopeKey, { scope, startedAt: now });
    if (duplicateWindowMs > 0) {
      recentByScope.set(scopeKey, { fingerprint, timestamp: now });
    }

    let released = false;
    return {
      allowed: true,
      release: (outcome?: ReleaseOutcome) => {
        if (released) return;
        released = true;

        const current = inFlightByScope.get(scopeKey);
        if (current && current.startedAt === now) {
          inFlightByScope.delete(scopeKey);
        }

        if (outcome?.failed || outcome?.clearRecent || duplicateWindowMs <= 0) {
          // Ensure a failed check or probe never blocks subsequent consecutive tests
          recentByScope.delete(scopeKey);
        } else {
          recentByScope.set(scopeKey, { fingerprint, timestamp: nowFn() });
        }

        if (outcome?.isRateLimit) {
          const waitMs = outcome.retryAfterMs
            ? Math.min(Math.max(outcome.retryAfterMs, 1000), 15_000)
            : 2500;
          const retryAfterSeconds = Math.max(1, Math.ceil(waitMs / 1000));
          cooldownByUser.set(workspaceId, {
            until: nowFn() + waitMs,
            rawError: outcome.rawError || 'HTTP 429 RESOURCE_EXHAUSTED',
            retryAfterSeconds,
          });
        }
      },
    };
  }

  return { acquire };
}
