import type {
  ActivepiecesConfigStatus,
  ActivepiecesDispatchResult,
  LanguageCode,
  TaskDispatchAgentId,
} from '../shared/types.ts';
import { validateBrowserUrl } from './browserAgent.ts';

function readConfiguredWebhookUrl(): string | undefined {
  const raw = process.env.ACTIVEPIECES_WEBHOOK_URL?.trim();
  if (!raw || raw === 'MY_ACTIVEPIECES_WEBHOOK_URL') {
    return undefined;
  }
  return raw;
}

function extractSafeHost(rawUrl: string): string | undefined {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return undefined;
  }
}

export function sanitizeActivepiecesText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(\/webhooks\/)[A-Za-z0-9_-]+/gi, '$1[REDACTED]')
    .replace(/https?:\/\/[^:\s/@]+:[^@\s]+@/gi, 'https://[REDACTED]@')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

export function getActivepiecesWebhookStatus(): ActivepiecesConfigStatus {
  const url = readConfiguredWebhookUrl();
  if (!url) {
    return {
      configured: false,
      source: 'none',
    };
  }
  return {
    configured: true,
    host: extractSafeHost(url),
    source: 'env',
  };
}

function applyActivepiecesTestSuffix(rawUrl: string, testMode?: boolean): string {
  if (!testMode) return rawUrl;
  const parsed = new URL(rawUrl);
  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  if (!trimmedPath.endsWith('/test')) {
    parsed.pathname = `${trimmedPath}/test`;
  }
  return parsed.toString();
}

function localizedNotConfiguredMessage(language: LanguageCode): string {
  if (language === 'hi') {
    return 'Activepieces वेबहुक URL सर्वर पर सेट नहीं है — लोकल $0 टास्क निष्पादन सामान्य रूप से जारी है।';
  }
  if (language === 'gu') {
    return 'સર્વર પર Activepieces વેબહુક URL સેટ નથી — લોકલ $0 ટાસ્ક એક્ઝિક્યુશન સામાન્ય રીતે ચાલુ છે.';
  }
  return 'Activepieces webhook URL is not configured on the server — local $0 task execution continues normally.';
}

function localizedSuccessMessage(
  language: LanguageCode,
  host: string,
  status: number,
  testMode?: boolean
): string {
  if (testMode) {
    if (language === 'hi') {
      return `Activepieces सैंपल डेटा (${host} /test) भेजा गया — लाइव फ़्लो ट्रिगर नहीं हुआ (HTTP ${status})।`;
    }
    if (language === 'gu') {
      return `Activepieces સેમ્પલ ડેટા (${host} /test) મોકલાયો — લાઇવ ફ્લો ટ્રિગર થયો નથી (HTTP ${status}).`;
    }
    return `Sample payload sent to Activepieces (${host} /test) without triggering the live flow (HTTP ${status}).`;
  }
  if (language === 'hi') {
    return `एजेंट टास्क सफलतापूर्वक ${host} पर Activepieces को भेजा गया (HTTP ${status})।`;
  }
  if (language === 'gu') {
    return `એજન્ટ ટાસ્ક સફળતાપૂર્વક ${host} પર Activepieces ને મોકલાયો (HTTP ${status}).`;
  }
  return `Agent task dispatched to Activepieces on ${host} (HTTP ${status}).`;
}

function localizedFailureMessage(
  language: LanguageCode,
  host: string | undefined,
  detail: string
): string {
  const target = host || 'Activepieces webhook';
  if (language === 'hi') {
    return `${target} को डिस्पैच विफल (${detail}); लोकल $0 टास्क डेटा सुरक्षित है।`;
  }
  if (language === 'gu') {
    return `${target} પર ડિસ્પેચ નિષ્ફળ ગયું (${detail}); લોકલ $0 ટાસ્ક ડેટા સુરક્ષિત છે.`;
  }
  return `Activepieces dispatch to ${target} did not succeed (${detail}); local $0 task remains intact.`;
}

export interface DispatchTaskToActivepiecesParams {
  task_id: string;
  agent: TaskDispatchAgentId;
  instruction: string;
  language: LanguageCode;
  testMode?: boolean;
  allowLoopbackForTest?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function dispatchTaskToActivepieces(
  params: DispatchTaskToActivepiecesParams
): Promise<ActivepiecesDispatchResult> {
  const dispatchedAt = new Date().toISOString();
  const configuredUrl = readConfiguredWebhookUrl();

  if (!configuredUrl) {
    return {
      configured: false,
      attempted: false,
      ok: false,
      testMode: Boolean(params.testMode),
      task_id: params.task_id,
      agent: params.agent,
      language: params.language,
      message: localizedNotConfiguredMessage(params.language),
      dispatchedAt,
    };
  }

  const targetUrl = applyActivepiecesTestSuffix(configuredUrl, params.testMode);
  const urlCheck = await validateBrowserUrl(targetUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });

  if (!urlCheck.ok || !urlCheck.url) {
    const safeHost = extractSafeHost(configuredUrl);
    return {
      configured: true,
      attempted: false,
      ok: false,
      testMode: Boolean(params.testMode),
      ...(safeHost ? { host: safeHost } : {}),
      task_id: params.task_id,
      agent: params.agent,
      language: params.language,
      message: localizedFailureMessage(
        params.language,
        safeHost,
        sanitizeActivepiecesText(urlCheck.reason || 'blocked by security policy')
      ),
      dispatchedAt,
    };
  }

  const normalizedUrl = urlCheck.url;
  const host = urlCheck.hostname || extractSafeHost(normalizedUrl) || 'activepieces';

  const payload = {
    task_id: params.task_id,
    agent: params.agent,
    instruction: params.instruction,
    language: params.language,
  };

  const controller = new AbortController();
  const timeoutMs = Math.min(15_000, Math.max(1000, params.timeoutMs ?? 10_000));
  const timer = setTimeout(() => {
    controller.abort(new Error(`Activepieces request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const fetchImpl = params.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(normalizedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'VISHWA-AI-Task-Dispatch/1.0',
      },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: controller.signal,
    });

    const rawBody = await response.text().catch(() => '');
    const responsePreview = sanitizeActivepiecesText(rawBody.slice(0, 2048));

    if (response.status >= 300 && response.status < 400) {
      return {
        configured: true,
        attempted: true,
        ok: false,
        testMode: Boolean(params.testMode),
        host,
        httpStatus: response.status,
        task_id: params.task_id,
        agent: params.agent,
        language: params.language,
        message: localizedFailureMessage(
          params.language,
          host,
          `HTTP ${response.status} redirect blocked`
        ),
        ...(responsePreview ? { responsePreview } : {}),
        dispatchedAt,
      };
    }

    if (response.ok) {
      return {
        configured: true,
        attempted: true,
        ok: true,
        testMode: Boolean(params.testMode),
        host,
        httpStatus: response.status,
        task_id: params.task_id,
        agent: params.agent,
        language: params.language,
        message: localizedSuccessMessage(params.language, host, response.status, params.testMode),
        ...(responsePreview ? { responsePreview } : {}),
        dispatchedAt,
      };
    }

    return {
      configured: true,
      attempted: true,
      ok: false,
      testMode: Boolean(params.testMode),
      host,
      httpStatus: response.status,
      task_id: params.task_id,
      agent: params.agent,
      language: params.language,
      message: localizedFailureMessage(params.language, host, `HTTP ${response.status}`),
      ...(responsePreview ? { responsePreview } : {}),
      dispatchedAt,
    };
  } catch (err) {
    const detail = sanitizeActivepiecesText(
      err instanceof Error ? err.message : 'network error'
    );
    return {
      configured: true,
      attempted: true,
      ok: false,
      testMode: Boolean(params.testMode),
      host,
      task_id: params.task_id,
      agent: params.agent,
      language: params.language,
      message: localizedFailureMessage(params.language, host, detail || 'network error'),
      dispatchedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
