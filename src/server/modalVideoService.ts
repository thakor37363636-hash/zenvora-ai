import type {
  LanguageCode,
  ModalConfigStatus,
  ModalDispatchOutcome,
  VideoPromptPackage,
} from '../shared/types.ts';
import { buildAutomationJsonPayload } from './automationWebhook.ts';
import { validateBrowserUrl } from './browserAgent.ts';

interface WorkspaceModalSessionConfig {
  endpointUrl: string;
  endpointHost: string;
  apiKey: string | null;
}

const workspaceModalConfigs = new Map<string, WorkspaceModalSessionConfig>();

function sanitizePreview(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^:\s/@]+:[^@\s]+@/gi, 'https://[REDACTED]@')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

function validateModalApiKeyInput(rawKey: string): {
  ok: boolean;
  trimmed?: string;
  error?: string;
} {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a Modal API key or token.' };
  }
  if (/[\s\r\n\0]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Modal API key must not contain spaces or control characters.',
    };
  }
  if (trimmed === 'MY_MODAL_API_KEY' || trimmed.length < 8 || trimmed.length > 512) {
    return {
      ok: false,
      error: 'Enter a valid Modal API key (at least 8 characters).',
    };
  }
  return { ok: true, trimmed };
}

function resolveActiveModalConfig(workspaceId?: string): {
  endpointUrl: string | null;
  endpointHost?: string;
  apiKey: string | null;
  keySource: 'session' | 'env' | 'none';
} {
  const ws = workspaceId?.trim();
  if (ws) {
    const sessionCfg = workspaceModalConfigs.get(ws);
    if (sessionCfg) {
      return {
        endpointUrl: sessionCfg.endpointUrl,
        endpointHost: sessionCfg.endpointHost,
        apiKey: sessionCfg.apiKey,
        keySource: 'session',
      };
    }
  }

  const envEndpoint = process.env.MODAL_API_ENDPOINT?.trim() || null;
  const envKeyRaw = process.env.MODAL_API_KEY?.trim() || null;
  const envKey = envKeyRaw && envKeyRaw !== 'MY_MODAL_API_KEY' ? envKeyRaw : null;

  if (envEndpoint || envKey) {
    let endpointHost: string | undefined;
    if (envEndpoint) {
      try {
        endpointHost = new URL(envEndpoint).hostname;
      } catch {
        endpointHost = undefined;
      }
    }
    return {
      endpointUrl: envEndpoint,
      endpointHost,
      apiKey: envKey,
      keySource: envKey || envEndpoint ? 'env' : 'none',
    };
  }

  return {
    endpointUrl: null,
    apiKey: null,
    keySource: 'none',
  };
}

export function getModalConfigStatus(workspaceId?: string): ModalConfigStatus {
  const resolved = resolveActiveModalConfig(workspaceId);
  const hasEndpoint = Boolean(resolved.endpointUrl);
  const hasApiKey = Boolean(resolved.apiKey);
  return {
    configured: hasEndpoint && hasApiKey,
    hasEndpoint,
    hasApiKey,
    ...(resolved.endpointHost ? { endpointHost: resolved.endpointHost } : {}),
    keySource: resolved.keySource,
  };
}

export async function setWorkspaceModalConfig(
  workspaceId: string,
  input: {
    endpointUrl?: string;
    apiKey?: string;
    allowLoopbackForTest?: boolean;
  }
): Promise<{
  ok: boolean;
  status: ModalConfigStatus;
  error?: string;
}> {
  const ws = workspaceId.trim();
  if (!ws) {
    return {
      ok: false,
      status: getModalConfigStatus(),
      error: 'Workspace ID is required.',
    };
  }

  const existing = workspaceModalConfigs.get(ws);
  const rawEndpoint = typeof input.endpointUrl === 'string' ? input.endpointUrl.trim() : '';
  const effectiveEndpoint = rawEndpoint || existing?.endpointUrl || '';

  if (!effectiveEndpoint) {
    return {
      ok: false,
      status: getModalConfigStatus(ws),
      error: 'Please enter a valid Modal API endpoint URL (https://...).',
    };
  }

  const urlCheck = await validateBrowserUrl(effectiveEndpoint, {
    allowLoopbackForTest: input.allowLoopbackForTest,
  });
  if (!urlCheck.ok || !urlCheck.url) {
    return {
      ok: false,
      status: getModalConfigStatus(ws),
      error: urlCheck.reason || 'Modal endpoint URL blocked by security policy.',
    };
  }

  const rawKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  let nextApiKey: string | null = existing?.apiKey ?? null;

  if (rawKey) {
    const keyValidation = validateModalApiKeyInput(rawKey);
    if (!keyValidation.ok || !keyValidation.trimmed) {
      return {
        ok: false,
        status: getModalConfigStatus(ws),
        error: keyValidation.error || 'Invalid Modal API key.',
      };
    }
    nextApiKey = keyValidation.trimmed;
  } else if (!nextApiKey) {
    return {
      ok: false,
      status: getModalConfigStatus(ws),
      error: 'Please enter your Modal API key/token (or use the $0 local fallback without saving a key).',
    };
  }

  workspaceModalConfigs.set(ws, {
    endpointUrl: urlCheck.url,
    endpointHost: urlCheck.hostname || new URL(urlCheck.url).hostname,
    apiKey: nextApiKey,
  });

  return {
    ok: true,
    status: getModalConfigStatus(ws),
  };
}

export function clearWorkspaceModalConfig(workspaceId: string): ModalConfigStatus {
  const ws = workspaceId.trim();
  if (ws) {
    workspaceModalConfigs.delete(ws);
  }
  return getModalConfigStatus(ws);
}

export function clearAllModalConfigsForTest(): void {
  workspaceModalConfigs.clear();
}

function localizedModalMessage(
  language: LanguageCode,
  kind: 'no_config' | 'quota' | 'auth' | 'http_error' | 'network' | 'success',
  detail = ''
): string {
  if (language === 'gu') {
    if (kind === 'no_config') {
      return 'Modal API એન્ડપોઇન્ટ અથવા કી સેટ નથી — $0 Prompt, JSON અને SRT ફોલબેક સક્રિય છે.';
    }
    if (kind === 'quota') {
      return `Modal API ક્વોટા/રેટ મર્યાદા આવી (${detail}) — $0 Prompt, JSON અને SRT ફોલબેક સુરક્ષિત રીતે જનરેટ થયું.`;
    }
    if (kind === 'auth') {
      return `Modal API ઓથેન્ટિકેશન અમાન્ય (${detail}) — $0 Prompt, JSON અને SRT ફોલબેક સક્રિય છે.`;
    }
    if (kind === 'http_error') {
      return `Modal API એન્ડપોઇન્ટ ભૂલ (${detail}) — $0 Prompt, JSON અને SRT ફોલબેક સક્રિય છે.`;
    }
    if (kind === 'network') {
      return `Modal API સાથે કનેક્ટ થઈ શક્યું નહીં (${detail}) — $0 Prompt, JSON અને SRT ફોલબેક સક્રિય છે.`;
    }
    return `Modal API વિનંતી સફળતાપૂર્વક મોકલાઈ (${detail}).`;
  }

  if (language === 'hi') {
    if (kind === 'no_config') {
      return 'Modal API एंडपॉइंट या कुंजी सेट नहीं है — $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय है।';
    }
    if (kind === 'quota') {
      return `Modal API कोटा या दर सीमा पूरी हो गई (${detail}) — $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय है।`;
    }
    if (kind === 'auth') {
      return `Modal API प्रमाणीकरण अस्वीकृत (${detail}) — $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय है।`;
    }
    if (kind === 'http_error') {
      return `Modal API त्रुटि (${detail}) — $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय है।`;
    }
    if (kind === 'network') {
      return `Modal API तक संपर्क नहीं हो सका (${detail}) — $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय है।`;
    }
    return `Modal API अनुरोध सफलतापूर्वक भेजा गया (${detail})।`;
  }

  if (kind === 'no_config') {
    return 'Modal API endpoint/key is not configured — $0 Prompt, JSON, and SRT fallback is active.';
  }
  if (kind === 'quota') {
    return `Modal API quota or rate limit reached (${detail}) — $0 Prompt, JSON, and SRT fallback stayed active.`;
  }
  if (kind === 'auth') {
    return `Modal API key was rejected (${detail}) — $0 Prompt, JSON, and SRT fallback stayed active.`;
  }
  if (kind === 'http_error') {
    return `Modal API returned ${detail} — $0 Prompt, JSON, and SRT fallback stayed active.`;
  }
  if (kind === 'network') {
    return `Could not reach Modal API (${detail}) — $0 Prompt, JSON, and SRT fallback stayed active.`;
  }
  return `Modal API request completed (${detail}).`;
}

function extractSafeRemoteVideoUrl(
  candidate: unknown,
  allowLoopbackForTest?: boolean
): string | undefined {
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    if (!allowLoopbackForTest && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function dispatchVideoToModal(params: {
  workspaceId: string;
  promptPackage: VideoPromptPackage;
  language?: LanguageCode;
  allowLoopbackForTest?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  parentSignal?: AbortSignal;
}): Promise<ModalDispatchOutcome> {
  const language: LanguageCode = params.language ?? params.promptPackage.language ?? 'en';
  const resolved = resolveActiveModalConfig(params.workspaceId);

  if (!resolved.endpointUrl || !resolved.apiKey) {
    return {
      attempted: false,
      ok: false,
      fallbackUsed: true,
      ...(resolved.endpointHost ? { endpointHost: resolved.endpointHost } : {}),
      message: localizedModalMessage(language, 'no_config'),
    };
  }

  const urlCheck = await validateBrowserUrl(resolved.endpointUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });
  if (!urlCheck.ok || !urlCheck.url) {
    return {
      attempted: false,
      ok: false,
      fallbackUsed: true,
      ...(resolved.endpointHost ? { endpointHost: resolved.endpointHost } : {}),
      message: localizedModalMessage(language, 'network', urlCheck.reason || 'URL blocked'),
    };
  }

  const endpointHost = urlCheck.hostname || new URL(urlCheck.url).hostname;
  const automationPayload = buildAutomationJsonPayload(params.promptPackage);

  const controller = new AbortController();
  const timeoutMs = Math.min(18_000, Math.max(1_000, params.timeoutMs ?? 12_000));
  const timer = setTimeout(() => {
    controller.abort(new Error(`Modal API request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onParentAbort = () => controller.abort(params.parentSignal?.reason);
  if (params.parentSignal) {
    if (params.parentSignal.aborted) {
      clearTimeout(timer);
      return {
        attempted: false,
        ok: false,
        fallbackUsed: true,
        endpointHost,
        message: localizedModalMessage(language, 'network', 'cancelled'),
      };
    }
    params.parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  const fetchImpl = params.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(urlCheck.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        Authorization: `Bearer ${resolved.apiKey}`,
        'User-Agent': 'VISHWA-AI-Modal-Client/1.0',
      },
      body: JSON.stringify({
        brand: 'VISHWA AI',
        topic: params.promptPackage.topic,
        language: params.promptPackage.language,
        style: params.promptPackage.style,
        aspectRatio: params.promptPackage.aspectRatio,
        durationPerClip: params.promptPackage.durationPerClip,
        clipCount: params.promptPackage.clipCount,
        targetPlatform: params.promptPackage.targetPlatform,
        automationPayload,
      }),
      redirect: 'manual',
      signal: controller.signal,
    });

    const rawText = await response.text().catch(() => '');
    const boundedText = rawText.slice(0, 8192);
    const preview = sanitizePreview(boundedText);

    if (response.status >= 300 && response.status < 400) {
      return {
        attempted: true,
        ok: false,
        fallbackUsed: true,
        endpointHost,
        httpStatus: response.status,
        message: localizedModalMessage(language, 'http_error', `HTTP ${response.status} redirect`),
        ...(preview ? { responsePreview: preview } : {}),
      };
    }

    if (response.status === 402 || response.status === 429) {
      return {
        attempted: true,
        ok: false,
        fallbackUsed: true,
        endpointHost,
        httpStatus: response.status,
        message: localizedModalMessage(language, 'quota', `HTTP ${response.status}`),
        ...(preview ? { responsePreview: preview } : {}),
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        attempted: true,
        ok: false,
        fallbackUsed: true,
        endpointHost,
        httpStatus: response.status,
        message: localizedModalMessage(language, 'auth', `HTTP ${response.status}`),
        ...(preview ? { responsePreview: preview } : {}),
      };
    }

    if (!response.ok) {
      return {
        attempted: true,
        ok: false,
        fallbackUsed: true,
        endpointHost,
        httpStatus: response.status,
        message: localizedModalMessage(language, 'http_error', `HTTP ${response.status}`),
        ...(preview ? { responsePreview: preview } : {}),
      };
    }

    let parsedJson: Record<string, unknown> | null = null;
    try {
      const candidate = JSON.parse(boundedText);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedJson = candidate as Record<string, unknown>;
      }
    } catch {
      parsedJson = null;
    }

    const jobId =
      typeof parsedJson?.jobId === 'string' && parsedJson.jobId.trim()
        ? parsedJson.jobId.trim().slice(0, 128)
        : typeof parsedJson?.job_id === 'string' && parsedJson.job_id.trim()
        ? parsedJson.job_id.trim().slice(0, 128)
        : undefined;

    const statusText =
      typeof parsedJson?.status === 'string' && parsedJson.status.trim()
        ? parsedJson.status.trim().slice(0, 80)
        : undefined;

    const videoUrl = extractSafeRemoteVideoUrl(
      parsedJson?.videoUrl ?? parsedJson?.video_url,
      params.allowLoopbackForTest
    );

    return {
      attempted: true,
      ok: true,
      fallbackUsed: false,
      endpointHost,
      httpStatus: response.status,
      ...(jobId ? { jobId } : {}),
      ...(videoUrl ? { videoUrl } : {}),
      ...(statusText ? { statusText } : {}),
      message: localizedModalMessage(
        language,
        'success',
        `${endpointHost} · HTTP ${response.status}${jobId ? ` · Job ${jobId}` : ''}`
      ),
      ...(preview ? { responsePreview: preview } : {}),
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error calling Modal API';
    return {
      attempted: true,
      ok: false,
      fallbackUsed: true,
      endpointHost,
      message: localizedModalMessage(language, 'network', sanitizePreview(errMsg)),
    };
  } finally {
    clearTimeout(timer);
    if (params.parentSignal) {
      params.parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}
