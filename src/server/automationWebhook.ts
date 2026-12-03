import type {
  AutomationScenePrompt,
  AutomationWebhookDispatchResult,
  LanguageCode,
  VideoAutomationJsonPayload,
  VideoPromptPackage,
} from '../shared/types.ts';
import { validateBrowserUrl } from './browserAgent.ts';
import { buildSrtSubtitlesFromClips } from './videoPromptGenerator.ts';

const INTERACTIVE_WEB_PORTAL_HOSTS = new Set([
  'klingai.com',
  'app.klingai.com',
  'lumalabs.ai',
  'dream-machine.lumalabs.ai',
  'runwayml.com',
  'app.runwayml.com',
  'pika.art',
  'capcut.com',
  'www.capcut.com',
  'canva.com',
  'www.canva.com',
  'sora.com',
  'hailuoai.video',
  'minimax.io',
]);

const API_OR_WEBHOOK_PATH_RE = /\/(webhook|webhooks|hook|hooks|api|v1|v2|ingest|trigger|runs)\b/i;
const LOGIN_OR_AUTH_PATH_RE = /(\/|^)(login|signin|sign-in|signup|auth|oauth|sso|captcha|challenge)(\/|$)/i;
const LOGIN_REDIRECT_TARGET_RE =
  /(login|signin|sign-in|auth|oauth|sso|accounts\.google\.com|login\.microsoftonline\.com|auth0\.com|okta\.com)/i;
const HTML_MANUAL_ACTION_RE =
  /(<input[^>]*type=["']password|sign in|log in|captcha|cloudflare|verify you are human|just a moment|enable javascript|attention required)/i;

const FORBIDDEN_HEADER_NAMES = new Set([
  'host',
  'cookie',
  'set-cookie',
  'content-length',
  'transfer-encoding',
  'connection',
  'upgrade',
  'origin',
  'referer',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
]);

function formatScriptTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function buildAutomationJsonPayload(
  pkg: VideoPromptPackage
): VideoAutomationJsonPayload {
  let cursorSec = 0;
  const scriptLines: Array<{ sceneNumber: number; timestamp: string; text: string }> = [];
  const sceneVideoPrompts: AutomationScenePrompt[] = [];

  for (let i = 0; i < pkg.clips.length; i++) {
    const clip = pkg.clips[i];
    const dur = Math.max(1, Math.round(clip.durationSec || pkg.durationPerClip || 5));
    const startTime = formatScriptTime(cursorSec);
    const endTime = formatScriptTime(cursorSec + dur);
    cursorSec += dur;

    const lineText = clip.narrationOrContext?.trim() || clip.title;
    scriptLines.push({
      sceneNumber: clip.clipNumber || i + 1,
      timestamp: `${startTime}-${endTime}`,
      text: lineText,
    });

    sceneVideoPrompts.push({
      sceneNumber: clip.clipNumber || i + 1,
      title: clip.title,
      startTime,
      endTime,
      durationSec: dur,
      aspectRatio: clip.aspectRatio,
      style: clip.style,
      cameraMovement: clip.cameraMovement,
      lighting: clip.lighting,
      narrationOrScript: lineText,
      masterPrompt: clip.prompt,
      platformPrompts: clip.platformPrompts,
      negativePrompt: clip.negativePrompt,
    });
  }

  const srtSubtitles =
    typeof pkg.srtSubtitles === 'string' && pkg.srtSubtitles.trim()
      ? pkg.srtSubtitles
      : buildSrtSubtitlesFromClips(pkg.clips);

  return {
    schemaVersion: 'vishwa-automation-v1',
    brand: 'VISHWA AI',
    packageId: pkg.id,
    topic: pkg.topic,
    language: pkg.language,
    style: pkg.style,
    aspectRatio: pkg.aspectRatio,
    durationPerClip: pkg.durationPerClip,
    clipCount: pkg.clips.length,
    totalDurationSec: cursorSec,
    targetPlatform: pkg.targetPlatform,
    routeKind: pkg.routeKind,
    modelUsed: pkg.modelUsed,
    generatedAt: pkg.createdAt || new Date().toISOString(),
    script: {
      language: pkg.language,
      lines: scriptLines,
      fullText: scriptLines.map((l) => `[${l.timestamp}] ${l.text}`).join('\n'),
    },
    sceneVideoPrompts,
    srtSubtitles,
    honestNotice:
      pkg.disclaimer ||
      'No paid video API was called and no MP4 was generated. Package contains clean script, scene prompts, and SRT subtitles.',
  };
}

function localizedManualMessage(
  language: LanguageCode,
  kind: 'portal' | 'login_path' | 'auth_http' | 'redirect_login' | 'html_wall',
  detail: string
): string {
  if (language === 'hi') {
    if (kind === 'portal') {
      return `मैनुअल ब्राउज़र क्रिया आवश्यक: "${detail}" एक इंटरैक्टिव वेब ऐप पोर्टल है (सीधा Webhook API नहीं)। कृपया ब्राउज़र में स्वयं लॉगिन करें और नीचे दिए JSON / प्रॉम्प्ट्स को कॉपी या डाउनलोड करके पेस्ट करें।`;
    }
    if (kind === 'login_path') {
      return `मैनुअल लॉगिन आवश्यक: यह URL लॉगिन या प्रमाणीकरण पृष्ठ (${detail}) की ओर इशारा करता है। ऑटोमेशन वेबहुक को लॉगिन-मुक्त पोस्ट एंडपॉइंट चाहिए; कृपया नीचे से JSON कॉपी/डाउनलोड करें।`;
    }
    if (kind === 'auth_http') {
      return `प्रमाणीकरण / लॉगिन आवश्यक (${detail}): इस लक्ष्य वेबसाइट ने बिना लॉगिन या वैध क्रेडेंशियल के अनुरोध अस्वीकार किया। कृपया ब्राउज़र में मैनुअल कार्रवाई करें या अपना JSON पैकेज कॉपी/डाउनलोड करें।`;
    }
    if (kind === 'redirect_login') {
      return `लॉगिन रीडायरेक्ट मिला (${detail}): यह एंडपॉइंट साइन-इन या प्रमाणीकरण पृष्ठ पर भेज रहा है। सुरक्षा कारणों से ऑटो-रीडायरेक्ट रोका गया है — कृपया ब्राउज़र में लॉगिन करें या नीचे JSON कॉपी/डाउनलोड करें।`;
    }
    return `मैनुअल ब्राउज़र क्रिया आवश्यक (${detail}): इस URL ने JSON वेबहुक रिसीवर के बजाय वेब लॉगिन/CAPTCHA/HTML पेज लौटाया। कृपया ब्राउज़र में स्वयं चरण पूरे करें या नीचे JSON कॉपी/डाउनलोड करें।`;
  }

  if (language === 'gu') {
    if (kind === 'portal') {
      return `મેન્યુઅલ બ્રાઉઝર ક્રિયા જરૂરી: "${detail}" એક ઇન્ટરેક્ટિવ વેબ પોર્ટલ છે (સીધો Webhook API નથી). કૃપા કરીને બ્રાઉઝરમાં જાતે લૉગિન કરો અને નીચેનું JSON પેકેજ કોપી કે ડાઉનલોડ કરીને ઉપયોગ કરો.`;
    }
    if (kind === 'login_path') {
      return `મેન્યુઅલ લૉગિન જરૂરી: આ URL લૉગિન અથવા ઓથેન્ટિકેશન પેજ (${detail}) દર્શાવે છે. કૃપા કરીને બ્રાઉઝરમાં મેન્યુઅલી આગળ વધો અથવા નીચેથી JSON કોપી/ડાઉનલોડ કરો.`;
    }
    if (kind === 'auth_http') {
      return `ઓથેન્ટિકેશન / લૉગિન જરૂરી (${detail}): ટાર્ગેટ વેબસાઇટે માન્ય એક્સેસ કે બ્રાઉઝર લૉગિન વિના વિનંતી નકારી છે. કૃપા કરીને બ્રાઉઝરમાં મેન્યુઅલ ક્રિયા કરો અથવા નીચેનો JSON પેલોડ કોપી/ડાઉનલોડ કરો.`;
    }
    if (kind === 'redirect_login') {
      return `લૉગિન રીડાયરેક્ટ મળ્યું (${detail}): આ URL સાઇન-ઇન પેજ પર રીડાયરેક્ટ કરે છે. સુરક્ષા માટે ઓટો-રીડાયરેક્ટ બંધ રાખેલ છે — બ્રાઉઝરમાં જાતે લૉગિન કરો અથવા JSON કોપી/ડાઉનલોડ કરો.`;
    }
    return `મેન્યુઅલ બ્રાઉઝર ક્રિયા જરૂરી (${detail}): આ URL એ JSON API ને બદલે HTML લૉગિન/CAPTCHA/વેબ પેજ આપ્યું. કૃપા કરીને બ્રાઉઝરમાં મેન્યુઅલ પગલાં પૂર્ણ કરો અથવા નીચેથી JSON કોપી/ડાઉનલોડ કરો.`;
  }

  if (kind === 'portal') {
    return `Manual browser action required: "${detail}" is an interactive web app portal rather than a JSON webhook endpoint. Sign in manually in your browser, or copy/download the clean JSON package below.`;
  }
  if (kind === 'login_path') {
    return `Manual login required: this URL points to a sign-in or authentication page (${detail}). Webhooks must target a direct automation endpoint; copy or download the JSON package below instead.`;
  }
  if (kind === 'auth_http') {
    return `Authentication or manual login required (${detail}): the target endpoint rejected unauthenticated automation. Complete sign-in in your browser, provide a webhook endpoint/auth header, or copy/download the JSON below.`;
  }
  if (kind === 'redirect_login') {
    return `Manual login redirect detected (${detail}): the endpoint redirected toward a sign-in flow. Automatic cross-domain redirects are disabled for security — sign in manually in your browser or copy/download the JSON below.`;
  }
  return `Manual browser action required (${detail}): the target URL returned an interactive HTML web/login/CAPTCHA page instead of a JSON webhook response. Open it manually in a browser or copy/download the JSON package below.`;
}

function localizedFallbackMessage(language: LanguageCode): string {
  if (language === 'hi') {
    return 'कोई वेबहुक URL सेट नहीं है — $0 लोकल JSON पैकेज (स्क्रिप्ट, सीन प्रॉम्प्ट्स और SRT सबटाइटल्स) कॉपी या डाउनलोड के लिए तैयार है।';
  }
  if (language === 'gu') {
    return 'કોઈ વેબહુક URL સેટ નથી — $0 લોકલ JSON પેકેજ (સ્ક્રિપ્ટ, સીન પ્રોમ્પ્ટ્સ અને SRT સબટાઇટલ્સ) કોપી અથવા ડાઉનલોડ માટે તૈયાર છે.';
  }
  return 'No webhook URL configured — $0 local JSON package (script, scene prompts, and SRT subtitles) is ready to copy or download.';
}

function localizedWebhookSuccessMessage(
  language: LanguageCode,
  host: string,
  status: number
): string {
  if (language === 'hi') {
    return `ऑटोमेशन JSON पैकेज सफलतापूर्वक ${host} पर भेजा गया (HTTP ${status})।`;
  }
  if (language === 'gu') {
    return `ઓટોમેશન JSON પેકેજ સફળતાપૂર્વક ${host} પર મોકલાયું (HTTP ${status}).`;
  }
  return `Automation JSON payload delivered to ${host} (HTTP ${status}).`;
}

export function detectManualActionOrLoginUrl(
  rawUrl: string,
  language: LanguageCode = 'en'
): { manualActionRequired: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { manualActionRequired: false };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const fullPath = `${parsed.pathname}${parsed.search}`;

  if (LOGIN_OR_AUTH_PATH_RE.test(parsed.pathname)) {
    return {
      manualActionRequired: true,
      reason: localizedManualMessage(language, 'login_path', `${host}${parsed.pathname}`),
    };
  }

  const isKnownPortal =
    INTERACTIVE_WEB_PORTAL_HOSTS.has(host) ||
    Array.from(INTERACTIVE_WEB_PORTAL_HOSTS).some((portal) => host.endsWith(`.${portal}`));

  if (isKnownPortal && !API_OR_WEBHOOK_PATH_RE.test(fullPath)) {
    return {
      manualActionRequired: true,
      reason: localizedManualMessage(language, 'portal', host),
    };
  }

  return { manualActionRequired: false };
}

export function sanitizeHeaderInput(
  rawName?: string,
  rawValue?: string
): {
  ok: boolean;
  header?: [string, string];
  error?: string;
} {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  const value = typeof rawValue === 'string' ? rawValue.trim() : '';

  if (!name && !value) {
    return { ok: true };
  }
  if (!name || !value) {
    return {
      ok: false,
      error: 'Provide both custom header name and value, or leave both empty.',
    };
  }
  if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) {
    return { ok: false, error: 'Custom webhook headers cannot contain control or newline characters.' };
  }
  if (!/^[A-Za-z0-9-]{2,64}$/.test(name)) {
    return { ok: false, error: 'Custom webhook header name contains invalid characters.' };
  }
  if (FORBIDDEN_HEADER_NAMES.has(name.toLowerCase())) {
    return { ok: false, error: `Header "${name}" is restricted and cannot be overridden.` };
  }
  if (value.length > 2048) {
    return { ok: false, error: 'Custom webhook header value exceeds 2048 characters.' };
  }
  return { ok: true, header: [name, value] };
}

function sanitizeResponsePreview(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^:\s/@]+:[^@\s]+@/gi, 'https://[REDACTED]@')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
}

export interface DispatchAutomationWebhookParams {
  promptPackage: VideoPromptPackage;
  webhookUrl?: string;
  authHeaderName?: string;
  authHeaderValue?: string;
  language?: LanguageCode;
  allowLoopbackForTest?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface DispatchAutomationWebhookOutcome {
  httpStatusCode: number;
  result: AutomationWebhookDispatchResult;
}

export async function dispatchAutomationWebhook(
  params: DispatchAutomationWebhookParams
): Promise<DispatchAutomationWebhookOutcome> {
  const language: LanguageCode = params.language ?? params.promptPackage.language ?? 'en';
  const payload = buildAutomationJsonPayload(params.promptPackage);
  const dispatchedAt = new Date().toISOString();
  const trimmedUrl = typeof params.webhookUrl === 'string' ? params.webhookUrl.trim() : '';

  if (!trimmedUrl) {
    return {
      httpStatusCode: 200,
      result: {
        ok: true,
        mode: 'json_fallback',
        message: localizedFallbackMessage(language),
        payload,
        dispatchedAt,
      },
    };
  }

  const headerValidation = sanitizeHeaderInput(params.authHeaderName, params.authHeaderValue);
  if (!headerValidation.ok) {
    return {
      httpStatusCode: 400,
      result: {
        ok: false,
        mode: 'webhook',
        message: headerValidation.error || 'Invalid webhook header.',
        payload,
        dispatchedAt,
      },
    };
  }

  const urlCheck = await validateBrowserUrl(trimmedUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });
  if (!urlCheck.ok || !urlCheck.url) {
    return {
      httpStatusCode: 400,
      result: {
        ok: false,
        mode: 'webhook',
        message: urlCheck.reason || 'Webhook URL blocked by security policy.',
        payload,
        dispatchedAt,
      },
    };
  }

  const normalizedUrl = urlCheck.url;
  const webhookHost = urlCheck.hostname || new URL(normalizedUrl).hostname;

  const preflightManual = detectManualActionOrLoginUrl(normalizedUrl, language);
  if (preflightManual.manualActionRequired && preflightManual.reason) {
    return {
      httpStatusCode: 200,
      result: {
        ok: false,
        mode: 'webhook',
        webhookHost,
        manualActionRequired: true,
        manualActionReason: preflightManual.reason,
        message: preflightManual.reason,
        payload,
        dispatchedAt,
      },
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
    'User-Agent': 'VISHWA-AI-Automation-Webhook/1.0',
  };
  if (headerValidation.header) {
    headers[headerValidation.header[0]] = headerValidation.header[1];
  }

  const controller = new AbortController();
  const timeoutMs = Math.min(15_000, Math.max(1000, params.timeoutMs ?? 10_000));
  const timer = setTimeout(() => {
    controller.abort(new Error(`Webhook request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const fetchImpl = params.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(normalizedUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: controller.signal,
    });

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const location = response.headers.get('location') || '';
    const rawBody = await response.text().catch(() => '');
    const boundedBody = rawBody.slice(0, 4096);
    const responsePreview = sanitizeResponsePreview(boundedBody);

    if (response.status >= 300 && response.status < 400) {
      const targetDetail = location ? `HTTP ${response.status} -> ${sanitizeResponsePreview(location)}` : `HTTP ${response.status}`;
      const reason = LOGIN_REDIRECT_TARGET_RE.test(location)
        ? localizedManualMessage(language, 'redirect_login', targetDetail)
        : localizedManualMessage(language, 'html_wall', targetDetail);
      return {
        httpStatusCode: 200,
        result: {
          ok: false,
          mode: 'webhook',
          webhookHost,
          httpStatus: response.status,
          manualActionRequired: true,
          manualActionReason: reason,
          message: reason,
          payload,
          responsePreview,
          dispatchedAt,
        },
      };
    }

    if (response.status === 401 || response.status === 403 || response.status === 407) {
      const reason = localizedManualMessage(language, 'auth_http', `HTTP ${response.status}`);
      return {
        httpStatusCode: 200,
        result: {
          ok: false,
          mode: 'webhook',
          webhookHost,
          httpStatus: response.status,
          manualActionRequired: true,
          manualActionReason: reason,
          message: reason,
          payload,
          responsePreview,
          dispatchedAt,
        },
      };
    }

    const looksHtml =
      contentType.includes('text/html') ||
      /^\s*(<!doctype|<html|<head|<body)/i.test(boundedBody);
    if (looksHtml && (!response.ok || HTML_MANUAL_ACTION_RE.test(boundedBody) || contentType.includes('text/html'))) {
      const reason = localizedManualMessage(language, 'html_wall', `HTTP ${response.status} HTML`);
      return {
        httpStatusCode: 200,
        result: {
          ok: false,
          mode: 'webhook',
          webhookHost,
          httpStatus: response.status,
          manualActionRequired: true,
          manualActionReason: reason,
          message: reason,
          payload,
          responsePreview,
          dispatchedAt,
        },
      };
    }

    if (response.ok) {
      return {
        httpStatusCode: 200,
        result: {
          ok: true,
          mode: 'webhook',
          webhookHost,
          httpStatus: response.status,
          manualActionRequired: false,
          message: localizedWebhookSuccessMessage(language, webhookHost, response.status),
          payload,
          ...(responsePreview ? { responsePreview } : {}),
          dispatchedAt,
        },
      };
    }

    return {
      httpStatusCode: 200,
      result: {
        ok: false,
        mode: 'webhook',
        webhookHost,
        httpStatus: response.status,
        manualActionRequired: false,
        message: `Webhook endpoint returned HTTP ${response.status}. You can still copy or download the clean JSON payload below.`,
        payload,
        ...(responsePreview ? { responsePreview } : {}),
        dispatchedAt,
      },
    };
  } catch (err) {
    const errText = err instanceof Error ? err.message : 'Network error sending webhook.';
    return {
      httpStatusCode: 200,
      result: {
        ok: false,
        mode: 'webhook',
        webhookHost,
        manualActionRequired: false,
        message: `Could not reach ${webhookHost}: ${sanitizeResponsePreview(errText)}. Copy or download the clean JSON payload below.`,
        payload,
        dispatchedAt,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
