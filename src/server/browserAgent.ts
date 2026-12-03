import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright-core';
import type {
  BrowserActionLog,
  BrowserActionType,
  BrowserElementCandidate,
  BrowserRunReport,
  BrowserScreenshot,
  BrowserSecurityEvent,
  BrowserSessionInfo,
  BrowserTaskPlanSummary,
  LanguageCode,
  WebResearchSource,
} from '../shared/types.ts';
import {
  extractExplicitUrls,
  getDomainFromUrl,
  isSafePublicUrl,
  performLiveWebResearch,
  type LiveWebResearchRunner,
} from './webResearch.ts';

export interface BrowserInstructionStep {
  type: BrowserActionType;
  target: string;
  value?: string;
}

export interface BrowserExecuteOptions {
  workspaceId: string;
  sessionId?: string;
  prompt?: string;
  language?: LanguageCode;
  actions?: BrowserInstructionStep[];
  allowedDomains?: string[];
  blockedDomains?: string[];
  approvedStepKeys?: string[];
  captureScreenshot?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  allowLoopbackForTest?: boolean;
  driver?: BrowserDriver;
  webResearchRunner?: LiveWebResearchRunner;
}

export type BrowserMissionRunner = (options: BrowserExecuteOptions) => Promise<BrowserRunReport>;

export interface DriverPageState {
  url: string;
  title: string;
  text: string;
  elements: BrowserElementCandidate[];
  hasPasswordInput: boolean;
  hasCaptcha: boolean;
  hasPaywall: boolean;
  screenshotBase64?: string;
  httpStatus?: number;
}

export interface DriverSessionHandle {
  sessionId: string;
  workspaceId: string;
  isAlive?(): boolean;
  goto(url: string, timeoutMs: number): Promise<DriverPageState>;
  click(target: string, timeoutMs: number): Promise<DriverPageState>;
  followLink(target: string, timeoutMs: number): Promise<DriverPageState>;
  scroll(directionOrAmount: string, timeoutMs: number): Promise<DriverPageState>;
  fill(target: string, value: string, timeoutMs: number): Promise<DriverPageState>;
  submit(target: string, timeoutMs: number): Promise<DriverPageState>;
  extract(): Promise<DriverPageState>;
  screenshot(): Promise<{ dataUrl: string; redactedFields: number; url: string; title: string }>;
  close(): Promise<void>;
}

export interface BrowserDriver {
  openSession(params: {
    sessionId: string;
    workspaceId: string;
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest?: boolean;
    onSecurityEvent: (ev: BrowserSecurityEvent) => void;
  }): Promise<DriverSessionHandle>;
}

const DEFAULT_BLOCKED_DOMAINS = [
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  'localhost.localdomain',
];

const DOWNLOAD_EXTENSION_REGEX = /\.(?:exe|msi|dmg|pkg|deb|rpm|apk|ipa|bat|cmd|sh|ps1|zip|tar|gz|7z|iso)(?:$|\?)/i;

const CONSEQUENTIAL_KEYWORD_REGEX =
  /\b(submit|purchase|buy|checkout|pay|payment|order|transfer|send\s+(?:email|message|dm|sms|form)|post\s+comment|publish|delete\s+account|remove\s+account|change\s+password|account\s+settings|confirm\s+order|place\s+order)\b|મોકલો|સબમિટ|ખરીદો|ચુકવણી|भुगतान|सबमिट|खरीदें|भेजें/i;

export function findChromiumExecutable(): string | undefined {
  const candidates: string[] = [];
  if (process.env.CHROMIUM_EXECUTABLE_PATH?.trim()) {
    candidates.push(process.env.CHROMIUM_EXECUTABLE_PATH.trim());
  }
  candidates.push(
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome'
  );

  // Dynamically scan /ms-playwright if present
  try {
    if (fs.existsSync('/ms-playwright')) {
      const entries = fs.readdirSync('/ms-playwright');
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          candidates.push(
            path.join('/ms-playwright', entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell')
          );
        } else if (entry.startsWith('chromium-')) {
          candidates.push(path.join('/ms-playwright', entry, 'chrome-linux', 'chrome'));
          candidates.push(path.join('/ms-playwright', entry, 'chrome-linux64', 'chrome'));
        }
      }
    }
  } catch {
    // Ignore filesystem scan errors
  }

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore stat errors
    }
  }
  return undefined;
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const v4Mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(ip);
  const target = v4Mapped ? v4Mapped[1] : ip;

  if (net.isIPv4(target)) {
    const parts = target.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }

  if (net.isIPv6(target)) {
    return (
      target === '::' ||
      target === '::1' ||
      target.startsWith('fc') ||
      target.startsWith('fd') ||
      target.startsWith('fe80')
    );
  }

  return true;
}

export function normalizeDomainList(domains?: string[]): string[] {
  if (!Array.isArray(domains)) return [];
  return domains
    .map((d) =>
      d
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .replace(/^www\./, '')
        .replace(/\.+$/, '')
    )
    .filter(Boolean);
}

export function canonicalizeDomainPolicy(params: {
  allowedDomains?: string[];
  blockedDomains?: string[];
  allowLoopbackForTest?: boolean;
}): {
  allowedDomains?: string[];
  blockedDomains?: string[];
  allowLoopbackForTest: boolean;
  policyKey: string;
} {
  const allowed = Array.from(new Set(normalizeDomainList(params.allowedDomains))).sort();
  const blocked = Array.from(new Set(normalizeDomainList(params.blockedDomains))).sort();
  const allowLoopbackForTest = Boolean(params.allowLoopbackForTest);
  const policyKey = JSON.stringify({
    allowed,
    blocked,
    loopback: allowLoopbackForTest,
  });
  return {
    allowedDomains: allowed.length > 0 ? allowed : undefined,
    blockedDomains: blocked.length > 0 ? blocked : undefined,
    allowLoopbackForTest,
    policyKey,
  };
}

export function matchesDomainRule(hostname: string, ruleDomain: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  const cleanRule = ruleDomain.toLowerCase().replace(/^www\./, '');
  return cleanHost === cleanRule || cleanHost.endsWith(`.${cleanRule}`);
}

export async function validateBrowserUrl(
  rawUrl: string,
  options?: {
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest?: boolean;
  }
): Promise<{
  ok: boolean;
  url?: string;
  hostname?: string;
  securityType?: BrowserSecurityEvent['type'];
  reason?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      ok: false,
      securityType: 'ssrf_blocked',
      reason: `Invalid URL format: ${rawUrl}`,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      securityType: 'ssrf_blocked',
      reason: `Blocked unsupported URL protocol "${parsed.protocol}". Only http/https are allowed.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      securityType: 'ssrf_blocked',
      reason: 'Blocked URL containing embedded credentials.',
    };
  }

  const allowLoopback = Boolean(options?.allowLoopbackForTest);
  if (!isSafePublicUrl(parsed.toString(), allowLoopback)) {
    return {
      ok: false,
      securityType: 'ssrf_blocked',
      reason: `SSRF protection blocked private, loopback, or metadata host "${parsed.hostname}".`,
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const blockedList = [
    ...DEFAULT_BLOCKED_DOMAINS,
    ...normalizeDomainList(options?.blockedDomains),
  ];
  for (const blocked of blockedList) {
    if (matchesDomainRule(hostname, blocked)) {
      return {
        ok: false,
        hostname,
        securityType: 'domain_blocked',
        reason: `Domain "${hostname}" is blocked by browser security policy.`,
      };
    }
  }

  const allowedList = normalizeDomainList(options?.allowedDomains);
  if (allowedList.length > 0 && !allowedList.some((rule) => matchesDomainRule(hostname, rule))) {
    return {
      ok: false,
      hostname,
      securityType: 'domain_blocked',
      reason: `Domain "${hostname}" is outside the approved allowlist (${allowedList.join(', ')}).`,
    };
  }

  // DNS resolution SSRF defense (skip loopback literal only during test loopback mode)
  const isLoopbackLiteral =
    hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
  if (!(allowLoopback && isLoopbackLiteral)) {
    if (net.isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) {
        return {
          ok: false,
          hostname,
          securityType: 'ssrf_blocked',
          reason: `SSRF protection blocked private IP address "${hostname}".`,
        };
      }
    } else {
      try {
        const records = await dns.lookup(hostname, { all: true });
        for (const rec of records) {
          if (isPrivateOrReservedIp(rec.address)) {
            return {
              ok: false,
              hostname,
              securityType: 'ssrf_blocked',
              reason: `SSRF protection blocked "${hostname}" because DNS resolved to private/reserved IP ${rec.address}.`,
            };
          }
        }
      } catch {
        // Let actual navigation surface network/DNS error if DNS is unavailable in mocked test environments
      }
    }
  }

  return { ok: true, url: parsed.toString(), hostname };
}

export function redactSecrets(input: string): string {
  if (!input) return input;
  let sanitized = input;

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && geminiKey.length >= 8) {
    sanitized = sanitized.split(geminiKey).join('[REDACTED_GEMINI_KEY]');
  }

  sanitized = sanitized
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
    .replace(/([?&](?:api_?key|token|access_token|secret|password|auth)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/((?:cookie|set-cookie|authorization)\s*:\s*)[^\r\n]+/gi, '$1[REDACTED]');

  return sanitized;
}

export function classifyConsequentialAction(step: BrowserInstructionStep): {
  requiresApproval: boolean;
  reason?: string;
} {
  if (step.type === 'submit') {
    return {
      requiresApproval: true,
      reason: `Submitting a form or action ("${step.target || 'form'}") requires explicit user approval.`,
    };
  }

  if (step.type === 'fill' && /(password|passcode|pin|cvv|card|credit|ssn|otp|secret)/i.test(step.target)) {
    return {
      requiresApproval: true,
      reason: `Entering sensitive credentials or payment data into "${step.target}" requires explicit user approval.`,
    };
  }

  const combined = `${step.target} ${step.value ?? ''}`.trim();
  if (
    (step.type === 'click' || step.type === 'follow_link' || step.type === 'navigate') &&
    CONSEQUENTIAL_KEYWORD_REGEX.test(combined)
  ) {
    return {
      requiresApproval: true,
      reason: `Consequential action ("${step.target}") may submit data, send messages, alter account state, or initiate a transaction. User approval required.`,
    };
  }

  return { requiresApproval: false };
}

export function detectAccessBarrier(state: {
  url: string;
  title: string;
  text: string;
  hasPasswordInput: boolean;
  hasCaptcha: boolean;
  hasPaywall: boolean;
  httpStatus?: number;
}): { blocked: boolean; barrierType?: string; reason?: string } {
  const combined = `${state.title} ${state.text.slice(0, 1800)}`.toLowerCase();

  if (
    state.hasCaptcha ||
    /\b(verify you are human|checking your browser|cf-turnstile|g-recaptcha|h-captcha|complete the captcha|i'm not a robot)\b/i.test(
      combined
    )
  ) {
    return {
      blocked: true,
      barrierType: 'CAPTCHA / Human Verification',
      reason:
        'Website presented a CAPTCHA or anti-bot verification challenge. Browser Agent will not bypass security controls.',
    };
  }

  if (
    state.hasPaywall ||
    state.httpStatus === 402 ||
    /\b(subscribe to continue reading|subscription required to read|members-only content|unlock this article by subscribing)\b/i.test(
      combined
    )
  ) {
    return {
      blocked: true,
      barrierType: 'Paywall / Subscription Gate',
      reason:
        'Website content is behind a paywall or paid subscription wall. Browser Agent will not bypass paywalls.',
    };
  }

  if (
    state.hasPasswordInput &&
    /\b(sign in to continue|sign in required|log in to continue|login required|log in required|please log in|please sign in|authentication required|enter your password to access)\b/i.test(
      combined
    )
  ) {
    return {
      blocked: true,
      barrierType: 'Login Protection',
      reason:
        'Website requires account login / authentication to view this content. Browser Agent will not bypass login protections.',
    };
  }

  return { blocked: false };
}

function makeSecurityEvent(
  type: BrowserSecurityEvent['type'],
  detail: string,
  url?: string
): BrowserSecurityEvent {
  return {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    detail: redactSecrets(detail),
    url,
    timestamp: new Date().toISOString(),
  };
}

function makeStepKey(index: number, step: BrowserInstructionStep): string {
  return `${index}:${step.type}:${step.target}`;
}

export function parseBrowserPromptToSteps(
  prompt: string,
  explicitUrls: string[]
): BrowserInstructionStep[] {
  const steps: BrowserInstructionStep[] = [];
  const firstUrl = explicitUrls[0];
  if (firstUrl) {
    steps.push({ type: 'open_url', target: firstUrl });
  }

  // Check for additional explicit URLs to navigate sequentially
  for (const extraUrl of explicitUrls.slice(1, 3)) {
    steps.push({ type: 'navigate', target: extraUrl });
  }

  // Parse quoted or explicit natural language interaction cues in EN / HI / GU (SVO & SOV order)
  const clickMatch =
    /(?:click|press|tap|follow|open\s+link|ક્લિક|દબાવો|क्लिक|खोलें)\s+(?:on\s+|link\s+|button\s+)?["']([^"']{1,120})["']/i.exec(
      prompt
    ) ||
    /["']([^"']{1,120})["']\s+(?:પર\s+|ઉપર\s+|पर\s+)?(?:ક્લિક|દબાવો|क्लिक|खोलें)/i.exec(
      prompt
    ) ||
    /(?:follow\s+the\s+link\s+to|click\s+(?:the\s+)?link\s+for|navigate\s+to\s+link)\s+["']?([A-Za-z0-9 _./-]{2,80})["']?/i.exec(
      prompt
    );
  if (clickMatch?.[1]) {
    steps.push({
      type: /link/i.test(clickMatch[0]) ? 'follow_link' : 'click',
      target: clickMatch[1].trim(),
    });
  }

  const fillMatch =
    /(?:type|enter|fill|લખો|ભરો|भरें|लिखें)\s+["']([^"']{1,120})["']\s+(?:into|in|on)\s+["']?([^"'\n]{1,80})["']?/i.exec(
      prompt
    ) ||
    /["']?([^"'\n]{1,80})["']?\s+(?:માં|પર|में|पर)\s+["']([^"']{1,120})["']\s+(?:લખો|ભરો|भरें|लिखें)/i.exec(
      prompt
    );
  if (fillMatch?.[1] && fillMatch?.[2]) {
    const isSov = /(?:માં|પર|में|पर)\s+["']/i.test(fillMatch[0]);
    steps.push({
      type: 'fill',
      target: (isSov ? fillMatch[1] : fillMatch[2]).trim(),
      value: isSov ? fillMatch[2] : fillMatch[1],
    });
  }

  if (/\bscroll\b|સ્ક્રોલ|स्क्रॉल/i.test(prompt)) {
    steps.push({ type: 'scroll', target: 'down' });
  }

  if (
    /\b(submit|purchase|buy|checkout|send\s+(?:message|form|email)|delete\s+account)\b|સબમિટ|ખરીદો|सबमिट|खरीदें/i.test(
      prompt
    )
  ) {
    const submitHint = clickMatch?.[1] || 'submit';
    steps.push({ type: 'submit', target: submitHint });
  }

  // Always finish with visible content extraction if there is at least one URL
  if (steps.length > 0 && steps[steps.length - 1]?.type !== 'submit') {
    steps.push({ type: 'extract', target: 'visible_page' });
  }

  if (/\bscreenshot\b|સ્ક્રીનશોટ|स्क्रीनशॉट|capture/i.test(prompt)) {
    steps.push({ type: 'screenshot', target: 'viewport' });
  }

  return steps;
}

class PlaywrightSessionHandle implements DriverSessionHandle {
  sessionId: string;
  workspaceId: string;
  private context: BrowserContext;
  private page: Page;
  private allowedDomains?: string[];
  private blockedDomains?: string[];
  private allowLoopbackForTest: boolean;
  private onSecurityEvent: (ev: BrowserSecurityEvent) => void;
  private lastHttpStatus: number | undefined;
  private tainted = false;

  constructor(params: {
    sessionId: string;
    workspaceId: string;
    context: BrowserContext;
    page: Page;
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest: boolean;
    onSecurityEvent: (ev: BrowserSecurityEvent) => void;
  }) {
    this.sessionId = params.sessionId;
    this.workspaceId = params.workspaceId;
    this.context = params.context;
    this.page = params.page;
    this.allowedDomains = params.allowedDomains;
    this.blockedDomains = params.blockedDomains;
    this.allowLoopbackForTest = params.allowLoopbackForTest;
    this.onSecurityEvent = params.onSecurityEvent;
  }

  static async create(params: {
    browser: Browser;
    sessionId: string;
    workspaceId: string;
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest: boolean;
    onSecurityEvent: (ev: BrowserSecurityEvent) => void;
  }): Promise<PlaywrightSessionHandle> {
    const context = await params.browser.newContext({
      acceptDownloads: false,
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 VishwaBrowserAgent/1.0',
      ignoreHTTPSErrors: false,
    });

    try {
      const page = await context.newPage();

      // Close unexpected popup/new-tab windows so scripts cannot bypass single-page guards
      context.on('page', async (extraPage) => {
        if (extraPage === page) return;
        const popupUrl = extraPage.url();
        params.onSecurityEvent(
          makeSecurityEvent(
            'domain_blocked',
            `Blocked unexpected popup/new tab opened by page (${popupUrl || 'about:blank'}).`,
            popupUrl || undefined
          )
        );
        await extraPage.close().catch(() => undefined);
      });

      // Cancel any download attempt immediately and log security event
      page.on('download', async (download) => {
        try {
          await download.cancel();
        } catch {
          // Ignore cancel failures
        }
        params.onSecurityEvent(
          makeSecurityEvent(
            'download_blocked',
            `Blocked file download: ${download.suggestedFilename()}`,
            download.url()
          )
        );
      });

      // Block all SSRF targets, forbidden domains, file:// schemes, downloads, AND HTTP 3xx redirects before Chromium connects
      await context.route('**/*', async (route: Route) => {
        try {
          const req = route.request();
          const reqUrl = req.url();
          const reqType = req.resourceType();
          const enforceAllowlist = reqType === 'document' || req.isNavigationRequest();

          if (DOWNLOAD_EXTENSION_REGEX.test(reqUrl)) {
            params.onSecurityEvent(
              makeSecurityEvent(
                'download_blocked',
                `Blocked downloadable binary URL: ${reqUrl}`,
                reqUrl
              )
            );
            await route.abort('blockedbyclient');
            return;
          }

          const check = await validateBrowserUrl(reqUrl, {
            allowedDomains: enforceAllowlist ? params.allowedDomains : undefined,
            blockedDomains: params.blockedDomains,
            allowLoopbackForTest: params.allowLoopbackForTest,
          });

          if (!check.ok) {
            params.onSecurityEvent(
              makeSecurityEvent(
                check.securityType ?? 'ssrf_blocked',
                check.reason || `Blocked unsafe URL ${reqUrl}`,
                reqUrl
              )
            );
            await route.abort('blockedbyclient');
            return;
          }

          const firstRes = await route.fetch({ maxRedirects: 0, timeout: 12_000 });
          let currentRes = firstRes;
          let currentUrl = reqUrl;
          let finalHopUrl = reqUrl;
          let hopCount = 0;

          while (
            currentRes.status() >= 300 &&
            currentRes.status() < 400 &&
            currentRes.headers()['location']
          ) {
            hopCount += 1;
            if (hopCount > 6) {
              params.onSecurityEvent(
                makeSecurityEvent(
                  'ssrf_blocked',
                  `Blocked excessive redirect chain (>6 hops) starting from ${reqUrl}`,
                  currentUrl
                )
              );
              await route.abort('blockedbyclient');
              return;
            }

            let nextUrl: string;
            try {
              nextUrl = new URL(currentRes.headers()['location'], currentUrl).toString();
            } catch {
              params.onSecurityEvent(
                makeSecurityEvent(
                  'ssrf_blocked',
                  `Blocked malformed redirect target from ${currentUrl}`,
                  currentUrl
                )
              );
              await route.abort('blockedbyclient');
              return;
            }

            if (DOWNLOAD_EXTENSION_REGEX.test(nextUrl)) {
              params.onSecurityEvent(
                makeSecurityEvent(
                  'download_blocked',
                  `Blocked redirect to downloadable binary URL: ${nextUrl}`,
                  nextUrl
                )
              );
              await route.abort('blockedbyclient');
              return;
            }

            const hopCheck = await validateBrowserUrl(nextUrl, {
              allowedDomains: enforceAllowlist ? params.allowedDomains : undefined,
              blockedDomains: params.blockedDomains,
              allowLoopbackForTest: params.allowLoopbackForTest,
            });
            if (!hopCheck.ok) {
              params.onSecurityEvent(
                makeSecurityEvent(
                  hopCheck.securityType ?? 'ssrf_blocked',
                  hopCheck.reason || `Blocked redirect target ${nextUrl}`,
                  nextUrl
                )
              );
              await route.abort('blockedbyclient');
              return;
            }

            finalHopUrl = hopCheck.url!;
            const nextMethod =
              currentRes.status() === 307 || currentRes.status() === 308 ? req.method() : 'GET';
            currentUrl = finalHopUrl;
            currentRes = await context.request.fetch(currentUrl, {
              method: nextMethod,
              maxRedirects: 0,
              timeout: 12_000,
            });
          }

          const disp = (currentRes.headers()['content-disposition'] || '').toLowerCase();
          if (disp.includes('attachment')) {
            params.onSecurityEvent(
              makeSecurityEvent(
                'download_blocked',
                `Blocked attachment response from ${finalHopUrl}`,
                finalHopUrl
              )
            );
            await route.abort('blockedbyclient');
            return;
          }

          if (hopCount === 0) {
            await route.fulfill({ response: firstRes });
            return;
          }

          if (enforceAllowlist) {
            // All hops validated; hand back clean redirect to validated non-3xx finalHopUrl so page.url() updates accurately
            if (hopCount === 1) {
              await route.fulfill({ response: firstRes });
            } else {
              await route.fulfill({
                status: 302,
                headers: { location: finalHopUrl },
              });
            }
            return;
          }

          await route.fulfill({ response: currentRes });
        } catch {
          await route.abort('failed').catch(() => undefined);
        }
      });

      const handle = new PlaywrightSessionHandle({
        sessionId: params.sessionId,
        workspaceId: params.workspaceId,
        context,
        page,
        allowedDomains: params.allowedDomains,
        blockedDomains: params.blockedDomains,
        allowLoopbackForTest: params.allowLoopbackForTest,
        onSecurityEvent: params.onSecurityEvent,
      });

      page.on('response', (res) => {
        if (res.request().isNavigationRequest() && res.request().frame() === page.mainFrame()) {
          handle.lastHttpStatus = res.status();
        }
      });

      return handle;
    } catch (err) {
      await context.close().catch(() => undefined);
      throw err;
    }
  }

  private async snapshotState(): Promise<DriverPageState> {
    const raw = await this.page.evaluate(() => {
      const title = (document.title || '').trim();
      const bodyText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();

      const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
      const hasCaptcha = Boolean(
        document.querySelector(
          '.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"]'
        )
      );
      const hasPaywall = Boolean(
        document.querySelector('[class*="paywall"], [id*="paywall"], [data-paywall]')
      );

      const candidates: Array<{
        tag: string;
        role?: string;
        text: string;
        href?: string;
        selectorHint: string;
        isSensitive?: boolean;
      }> = [];

      const els = Array.from(
        document.querySelectorAll('a[href], button, input, textarea, select, [role="button"]')
      ).slice(0, 35);

      for (const el of els) {
        const htmlEl = el as HTMLElement;
        const tag = el.tagName.toLowerCase();
        const typeAttr = (el.getAttribute('type') || '').toLowerCase();
        const nameAttr = el.getAttribute('name') || '';
        const idAttr = el.id || '';
        const ariaLabel = el.getAttribute('aria-label') || '';
        const placeholder = el.getAttribute('placeholder') || '';
        const text =
          (htmlEl.innerText || ariaLabel || placeholder || nameAttr || idAttr || '').trim().slice(0, 90);
        const href = tag === 'a' ? (el as HTMLAnchorElement).href : undefined;
        const isSensitive =
          typeAttr === 'password' ||
          /password|secret|token|card|cvv/i.test(`${nameAttr} ${idAttr} ${ariaLabel} ${placeholder}`);
        const selectorHint = idAttr
          ? `#${idAttr}`
          : nameAttr
          ? `${tag}[name="${nameAttr}"]`
          : ariaLabel
          ? `${tag}[aria-label="${ariaLabel}"]`
          : tag;
        if (text || href || isSensitive) {
          candidates.push({
            tag,
            role: el.getAttribute('role') || undefined,
            text: isSensitive ? `[sensitive field: ${text || 'input'}]` : text || href || tag,
            href,
            selectorHint,
            isSensitive,
          });
        }
      }

      return {
        title,
        text: bodyText.slice(0, 4500),
        hasPasswordInput,
        hasCaptcha,
        hasPaywall,
        elements: candidates,
      };
    });

    const sanitizedText = redactSecrets(raw.text);
    const sanitizedTitle = redactSecrets(raw.title) || getDomainFromUrl(this.page.url());
    if (sanitizedText !== raw.text) {
      this.onSecurityEvent(
        makeSecurityEvent(
          'secret_redacted',
          'Sensitive token or credential pattern redacted from extracted DOM text.',
          this.page.url()
        )
      );
    }

    return {
      url: this.page.url(),
      title: sanitizedTitle,
      text: sanitizedText,
      elements: raw.elements,
      hasPasswordInput: raw.hasPasswordInput,
      hasCaptcha: raw.hasCaptcha,
      hasPaywall: raw.hasPaywall,
      httpStatus: this.lastHttpStatus,
    };
  }

  isAlive(): boolean {
    return !this.tainted && !this.page.isClosed();
  }

  private async recoverAfterNavigationError(): Promise<void> {
    try {
      await this.page
        .waitForURL((u) => u.protocol === 'chrome-error:', { timeout: 350 })
        .catch(() => undefined);
      await this.page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 2000 });
    } catch {
      this.tainted = true;
    }
  }

  private async assertCurrentUrlAllowed(): Promise<void> {
    const currentUrl = this.page.url();
    if (!currentUrl || currentUrl === 'about:blank') return;

    if (DOWNLOAD_EXTENSION_REGEX.test(currentUrl)) {
      const reason = `Download restriction blocked destination "${currentUrl}".`;
      await this.page.goto('about:blank', { timeout: 2000 }).catch(() => undefined);
      this.onSecurityEvent(makeSecurityEvent('download_blocked', reason, currentUrl));
      throw new Error(reason);
    }

    const check = await validateBrowserUrl(currentUrl, {
      allowedDomains: this.allowedDomains,
      blockedDomains: this.blockedDomains,
      allowLoopbackForTest: this.allowLoopbackForTest,
    });
    if (!check.ok) {
      const reason = check.reason || `Destination "${currentUrl}" blocked by domain security policy.`;
      await this.page.goto('about:blank', { timeout: 2000 }).catch(() => undefined);
      this.onSecurityEvent(
        makeSecurityEvent(check.securityType ?? 'domain_blocked', reason, currentUrl)
      );
      throw new Error(reason);
    }
  }

  private async settleNavigationAfterAction(
    action: () => Promise<void>,
    timeoutMs: number
  ): Promise<void> {
    let navStarted = false;
    let navCommitted = false;
    const prevUrl = this.page.url();

    const onRequest = (req: { isNavigationRequest(): boolean; frame(): unknown }) => {
      if (req.isNavigationRequest() && req.frame() === this.page.mainFrame()) {
        navStarted = true;
      }
    };
    const onFrameNavigated = (frame: unknown) => {
      if (frame === this.page.mainFrame()) {
        navCommitted = true;
      }
    };

    this.page.on('request', onRequest);
    this.page.on('framenavigated', onFrameNavigated);
    try {
      await action();
      if (!navStarted) {
        await this.page
          .waitForEvent('request', {
            predicate: (r) => r.isNavigationRequest() && r.frame() === this.page.mainFrame(),
            timeout: 180,
          })
          .catch(() => undefined);
      }
      if (navStarted && !navCommitted) {
        await this.page
          .waitForEvent('framenavigated', {
            predicate: (f) => f === this.page.mainFrame(),
            timeout: Math.min(5000, timeoutMs),
          })
          .catch(() => undefined);
      }
      if (navStarted || navCommitted || this.page.url() !== prevUrl) {
        await this.page
          .waitForLoadState('domcontentloaded', { timeout: Math.min(5000, timeoutMs) })
          .catch(() => undefined);
        await this.page
          .waitForLoadState('load', { timeout: Math.min(4000, timeoutMs) })
          .catch(() => undefined);
      }
    } finally {
      this.page.off('request', onRequest);
      this.page.off('framenavigated', onFrameNavigated);
    }
  }

  async goto(url: string, timeoutMs: number): Promise<DriverPageState> {
    this.lastHttpStatus = undefined;
    try {
      const response = await this.page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      });
      await this.page
        .waitForLoadState('load', { timeout: Math.min(3500, timeoutMs) })
        .catch(() => undefined);
      if (response) {
        this.lastHttpStatus = response.status();
      }
      await this.assertCurrentUrlAllowed();
      return this.snapshotState();
    } catch (err) {
      await this.recoverAfterNavigationError();
      throw err;
    }
  }

  private async resolveLocator(target: string) {
    const trimmed = target.trim();
    if (/^[#.\[]/.test(trimmed) || /^[a-z]+\[/.test(trimmed)) {
      const direct = this.page.locator(trimmed).first();
      if ((await direct.count()) > 0) return direct;
    }

    const byRoleLink = this.page.getByRole('link', { name: trimmed, exact: false }).first();
    if ((await byRoleLink.count()) > 0) return byRoleLink;

    const byRoleButton = this.page.getByRole('button', { name: trimmed, exact: false }).first();
    if ((await byRoleButton.count()) > 0) return byRoleButton;

    const byLabel = this.page.getByLabel(trimmed, { exact: false }).first();
    if ((await byLabel.count()) > 0) return byLabel;

    const byPlaceholder = this.page.getByPlaceholder(trimmed, { exact: false }).first();
    if ((await byPlaceholder.count()) > 0) return byPlaceholder;

    const byText = this.page.getByText(trimmed, { exact: false }).first();
    if ((await byText.count()) > 0) return byText;

    return this.page.locator(`input[name*="${trimmed.replace(/"/g, '')}"], a[href*="${trimmed.replace(/"/g, '')}"]`).first();
  }

  async click(target: string, timeoutMs: number): Promise<DriverPageState> {
    const locator = await this.resolveLocator(target);
    if ((await locator.count()) === 0) {
      throw new Error(`Could not find clickable element matching "${target}".`);
    }
    try {
      await this.settleNavigationAfterAction(() => locator.click({ timeout: timeoutMs }), timeoutMs);
      await this.assertCurrentUrlAllowed();
      return this.snapshotState();
    } catch (err) {
      await this.recoverAfterNavigationError();
      throw err;
    }
  }

  async followLink(target: string, timeoutMs: number): Promise<DriverPageState> {
    if (/^https?:\/\//i.test(target.trim())) {
      const check = await validateBrowserUrl(target.trim(), {
        allowedDomains: this.allowedDomains,
        blockedDomains: this.blockedDomains,
        allowLoopbackForTest: this.allowLoopbackForTest,
      });
      if (!check.ok) {
        this.onSecurityEvent(
          makeSecurityEvent(check.securityType ?? 'ssrf_blocked', check.reason || 'Blocked link', target)
        );
        throw new Error(check.reason || 'Link blocked by browser security policy.');
      }
      return this.goto(check.url!, timeoutMs);
    }

    const byLink = this.page.getByRole('link', { name: target.trim(), exact: false }).first();
    if ((await byLink.count()) > 0) {
      const href = await byLink.getAttribute('href');
      const hasDownloadAttr = (await byLink.getAttribute('download')) !== null;
      if (href) {
        const resolved = new URL(href, this.page.url()).toString();
        if (hasDownloadAttr || DOWNLOAD_EXTENSION_REGEX.test(resolved)) {
          const reason = `Download restriction blocked link "${resolved}". File downloads are disabled.`;
          this.onSecurityEvent(makeSecurityEvent('download_blocked', reason, resolved));
          throw new Error(reason);
        }
        const check = await validateBrowserUrl(resolved, {
          allowedDomains: this.allowedDomains,
          blockedDomains: this.blockedDomains,
          allowLoopbackForTest: this.allowLoopbackForTest,
        });
        if (!check.ok) {
          this.onSecurityEvent(
            makeSecurityEvent(check.securityType ?? 'ssrf_blocked', check.reason || 'Blocked link', resolved)
          );
          throw new Error(check.reason || 'Link target blocked by security policy.');
        }
      }
      try {
        await this.settleNavigationAfterAction(() => byLink.click({ timeout: timeoutMs }), timeoutMs);
        await this.assertCurrentUrlAllowed();
        return this.snapshotState();
      } catch (err) {
        await this.recoverAfterNavigationError();
        throw err;
      }
    }

    return this.click(target, timeoutMs);
  }

  async scroll(directionOrAmount: string, _timeoutMs: number): Promise<DriverPageState> {
    const dy = /up/i.test(directionOrAmount) ? -600 : 600;
    await this.page.evaluate((deltaY) => {
      window.scrollBy(0, deltaY);
    }, dy);
    return this.snapshotState();
  }

  async fill(target: string, value: string, timeoutMs: number): Promise<DriverPageState> {
    const locator = await this.resolveLocator(target);
    if ((await locator.count()) === 0) {
      throw new Error(`Could not find form field matching "${target}".`);
    }
    await locator.fill(value, { timeout: timeoutMs });
    return this.snapshotState();
  }

  async submit(target: string, timeoutMs: number): Promise<DriverPageState> {
    const locator = await this.resolveLocator(target || 'submit');
    if ((await locator.count()) > 0) {
      await this.settleNavigationAfterAction(() => locator.click({ timeout: timeoutMs }), timeoutMs);
      await this.assertCurrentUrlAllowed();
      return this.snapshotState();
    }
    const formSubmit = this.page.locator('button[type="submit"], input[type="submit"]').first();
    if ((await formSubmit.count()) === 0) {
      throw new Error(`Could not find submit control matching "${target}".`);
    }
    await this.settleNavigationAfterAction(() => formSubmit.click({ timeout: timeoutMs }), timeoutMs);
    await this.assertCurrentUrlAllowed();
    return this.snapshotState();
  }

  async extract(): Promise<DriverPageState> {
    await this.assertCurrentUrlAllowed();
    return this.snapshotState();
  }

  async screenshot(): Promise<{ dataUrl: string; redactedFields: number; url: string; title: string }> {
    // Mask any password/card/secret inputs before capturing screenshot
    const redactedFields = await this.page.evaluate(() => {
      const inputs = Array.from(
        document.querySelectorAll('input[type="password"], input[autocomplete*="cc-"], [data-sensitive]')
      ) as HTMLInputElement[];
      let count = 0;
      for (const el of inputs) {
        el.setAttribute('data-vishwa-prev-filter', el.style.filter || '');
        el.style.filter = 'blur(8px)';
        count += 1;
      }
      return count;
    });

    try {
      const buf = await this.page.screenshot({ type: 'jpeg', quality: 65, fullPage: false });
      if (redactedFields > 0) {
        this.onSecurityEvent(
          makeSecurityEvent(
            'secret_redacted',
            `Redacted ${redactedFields} sensitive input field(s) before screenshot capture.`,
            this.page.url()
          )
        );
      }
      return {
        dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`,
        redactedFields,
        url: this.page.url(),
        title: redactSecrets((await this.page.title()) || getDomainFromUrl(this.page.url())),
      };
    } finally {
      await this.page
        .evaluate(() => {
          const inputs = Array.from(
            document.querySelectorAll('[data-vishwa-prev-filter]')
          ) as HTMLInputElement[];
          for (const el of inputs) {
            el.style.filter = el.getAttribute('data-vishwa-prev-filter') || '';
            el.removeAttribute('data-vishwa-prev-filter');
          }
        })
        .catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    await this.context.close().catch(() => undefined);
  }
}

class RealPlaywrightDriver implements BrowserDriver {
  private browserPromise: Promise<Browser> | null = null;

  private async getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      const executablePath = findChromiumExecutable();
      this.browserPromise = chromium
        .launch({
          ...(executablePath ? { executablePath } : {}),
          headless: true,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
          ],
        })
        .catch((err) => {
          this.browserPromise = null;
          throw err;
        });
    }
    const browser = await this.browserPromise;
    if (!browser.isConnected()) {
      this.browserPromise = null;
      return this.getBrowser();
    }
    return browser;
  }

  async openSession(params: {
    sessionId: string;
    workspaceId: string;
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest?: boolean;
    onSecurityEvent: (ev: BrowserSecurityEvent) => void;
  }): Promise<DriverSessionHandle> {
    const browser = await this.getBrowser();
    return PlaywrightSessionHandle.create({
      browser,
      sessionId: params.sessionId,
      workspaceId: params.workspaceId,
      allowedDomains: params.allowedDomains,
      blockedDomains: params.blockedDomains,
      allowLoopbackForTest: Boolean(params.allowLoopbackForTest),
      onSecurityEvent: params.onSecurityEvent,
    });
  }

  async shutdown(): Promise<void> {
    if (this.browserPromise) {
      const b = await this.browserPromise.catch(() => null);
      this.browserPromise = null;
      await b?.close().catch(() => undefined);
    }
  }
}

interface ManagedSession {
  info: BrowserSessionInfo;
  handle: DriverSessionHandle;
  securityEvents: BrowserSecurityEvent[];
  policyKey: string;
  lastActiveAtMs: number;
}

export class BrowserSessionManager {
  private sessionsByWorkspace = new Map<string, ManagedSession>();
  private defaultDriver = new RealPlaywrightDriver();
  private idleTtlMs: number;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options?: { idleTtlMs?: number; cleanupIntervalMs?: number }) {
    this.idleTtlMs = Math.max(250, options?.idleTtlMs ?? 10 * 60_000);
    const cleanupIntervalMs = options?.cleanupIntervalMs ?? 60_000;
    if (cleanupIntervalMs > 0) {
      this.cleanupTimer = setInterval(() => {
        void this.pruneExpiredSessions();
      }, cleanupIntervalMs);
      this.cleanupTimer.unref?.();
    }
  }

  private isSessionStale(sess: ManagedSession, nowMs = Date.now()): boolean {
    if (!sess.info.active) return true;
    if (sess.handle.isAlive && !sess.handle.isAlive()) return true;
    return nowMs - sess.lastActiveAtMs > this.idleTtlMs;
  }

  async pruneExpiredSessions(): Promise<number> {
    const nowMs = Date.now();
    let pruned = 0;
    for (const [ws, sess] of Array.from(this.sessionsByWorkspace.entries())) {
      if (this.isSessionStale(sess, nowMs)) {
        await this.closeWorkspaceSession(ws);
        pruned += 1;
      }
    }
    return pruned;
  }

  async acquireSession(params: {
    workspaceId: string;
    sessionId?: string;
    allowedDomains?: string[];
    blockedDomains?: string[];
    allowLoopbackForTest?: boolean;
    driver?: BrowserDriver;
  }): Promise<{ managed: ManagedSession; reused: boolean }> {
    await this.pruneExpiredSessions();

    // Prevent cross-workspace session hijacking if caller requests someone else's sessionId
    if (params.sessionId) {
      for (const [ownerWs, sess] of this.sessionsByWorkspace.entries()) {
        if (sess.info.sessionId === params.sessionId && ownerWs !== params.workspaceId) {
          const err = new Error(
            'Forbidden: requested browser session belongs to another user or workspace.'
          );
          (err as Error & { code?: string }).code = 'BROWSER_SESSION_FORBIDDEN';
          throw err;
        }
      }
    }

    const canonical = canonicalizeDomainPolicy({
      allowedDomains: params.allowedDomains,
      blockedDomains: params.blockedDomains,
      allowLoopbackForTest: params.allowLoopbackForTest,
    });

    const existing = this.sessionsByWorkspace.get(params.workspaceId);

    // Reuse active session ONLY if using default driver, session is alive, and domain/loopback policy is unchanged
    if (
      existing &&
      !params.driver &&
      !this.isSessionStale(existing) &&
      existing.policyKey === canonical.policyKey
    ) {
      const nowMs = Date.now();
      existing.lastActiveAtMs = nowMs;
      existing.info.lastActiveAt = new Date(nowMs).toISOString();
      return { managed: existing, reused: true };
    }

    // Policy changed, custom test driver requested, or stale session -> cleanly destroy prior BrowserContext
    if (existing) {
      await this.closeWorkspaceSession(params.workspaceId);
    }

    const sessionId = `bsess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const securityEvents: BrowserSecurityEvent[] = [];
    const driver = params.driver ?? this.defaultDriver;

    const handle = await driver.openSession({
      sessionId,
      workspaceId: params.workspaceId,
      allowedDomains: canonical.allowedDomains,
      blockedDomains: canonical.blockedDomains,
      allowLoopbackForTest: canonical.allowLoopbackForTest,
      onSecurityEvent: (ev) => {
        securityEvents.push(ev);
      },
    });

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const managed: ManagedSession = {
      info: {
        sessionId,
        workspaceId: params.workspaceId,
        allowedDomains: canonical.allowedDomains,
        blockedDomains: canonical.blockedDomains,
        active: true,
        createdAt: nowIso,
        lastActiveAt: nowIso,
      },
      handle,
      securityEvents,
      policyKey: canonical.policyKey,
      lastActiveAtMs: nowMs,
    };

    if (!params.driver) {
      this.sessionsByWorkspace.set(params.workspaceId, managed);
    }
    return { managed, reused: false };
  }

  getSessionInfo(workspaceId: string): BrowserSessionInfo | null {
    const sess = this.sessionsByWorkspace.get(workspaceId);
    if (!sess) return null;
    if (this.isSessionStale(sess)) {
      void this.closeWorkspaceSession(workspaceId);
      return null;
    }
    return sess.info;
  }

  async closeWorkspaceSession(workspaceId: string): Promise<boolean> {
    const existing = this.sessionsByWorkspace.get(workspaceId);
    if (!existing) return false;
    this.sessionsByWorkspace.delete(workspaceId);
    existing.info.active = false;
    existing.info.closedAt = new Date().toISOString();
    await existing.handle.close().catch(() => undefined);
    return true;
  }

  async closeAll(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const ws of Array.from(this.sessionsByWorkspace.keys())) {
      await this.closeWorkspaceSession(ws);
    }
    await this.defaultDriver.shutdown();
  }
}

export const sharedBrowserSessionManager = new BrowserSessionManager();

function buildLocalizedBrowserFailure(
  language: LanguageCode,
  reason: string
): string {
  if (language === 'hi') {
    return `ब्राउज़र एजेंट (BROWSER-010) सुरक्षा/पहुँच जांच के कारण रुका: ${reason}`;
  }
  if (language === 'gu') {
    return `બ્રાઉઝર એજન્ટ (BROWSER-010) સુરક્ષા/એક્સેસ તપાસના કારણે અટક્યો: ${reason}`;
  }
  return `ZENVORA Browser Agent (BROWSER-010) stopped: ${reason}`;
}

export function buildBrowser010TaskPlan(params: {
  prompt: string;
  actions: BrowserActionLog[];
  elements?: BrowserElementCandidate[];
  currentUrl?: string;
  requiresApproval?: boolean;
  blocked?: boolean;
}): BrowserTaskPlanSummary {
  const prompt = params.prompt || '';
  const capabilities: string[] = [];

  if (/search|find|lookup|web|site|http|url|ખોલો|શોધો|खोजें|खोलें/i.test(prompt) || params.currentUrl) {
    capabilities.push('Search websites');
  }
  if (/extract|read|summari|scrape|content|text|કાઢો|સારાંશ|निकालें|सारांश/i.test(prompt) || params.actions.some((a) => a.type === 'extract')) {
    capabilities.push('Extract relevant public information');
  }
  if (/compar|vs\b|versus|alternative|pricing|તુલના|तुलना/i.test(prompt)) {
    capabilities.push('Compare online services');
  }
  if (/doc|docs|documentation|reference|api guide|manual|ડૉક્સ|दस्तावेज़/i.test(prompt)) {
    capabilities.push('Find official documentation');
  }
  if (/product|tool|ai tool|software|platform|llm|agent/i.test(prompt)) {
    capabilities.push('Research products and AI tools');
  }
  if (/plan|step|workflow|steps|task plan|યોજના|योजना/i.test(prompt)) {
    capabilities.push('Prepare website task plans');
  }
  if (/automat|webhook|activepieces|rss|api|cron|ઓટોમે|ऑटोमेशन/i.test(prompt) || (params.elements?.length ?? 0) > 0) {
    capabilities.push('Identify website automation opportunities');
  }
  if (capabilities.length === 0) {
    capabilities.push(
      'Search websites',
      'Extract relevant public information',
      'Prepare website task plans'
    );
  }

  const verifiedCompletedActions = params.actions
    .filter((a) => a.status === 'completed')
    .map((a) => `Step ${a.step} [${a.type}] confirmed: ${a.summary}`);

  const unexecutedOrPendingActions = params.actions
    .filter((a) => a.status !== 'completed')
    .map((a) => `Step ${a.step} [${a.type}] NOT executed (${a.status}): ${a.summary}`);

  if (verifiedCompletedActions.length === 0 && unexecutedOrPendingActions.length === 0) {
    unexecutedOrPendingActions.push(
      'No browser clicks, form fills, or submissions were executed or confirmed in this run.'
    );
  }

  const automationOpportunities: string[] = [];
  const elements = params.elements ?? [];
  const hasDocLink = elements.some((el) => /doc|api|guide|reference|rss|feed|webhook/i.test(`${el.text} ${el.href ?? ''}`));
  const hasInteractiveForm = elements.some((el) => el.tag === 'form' || el.tag === 'input' || el.tag === 'button');
  if (hasDocLink) {
    automationOpportunities.push(
      'Documentation / API / feed links detected on page — prefer official API, RSS, or JSON endpoints before UI scraping.'
    );
  }
  if (hasInteractiveForm) {
    automationOpportunities.push(
      'Interactive form/button controls detected — automate safely only with explicit user approval and manual login/CAPTCHA handoff.'
    );
  }
  if (automationOpportunities.length === 0) {
    automationOpportunities.push(
      params.currentUrl
        ? `Public read/extract monitoring on ${params.currentUrl} can feed Activepieces webhooks or ZENVORA Research Agent at $0 cost.`
        : 'Use public HTTPS URLs, official REST/RSS docs, or Activepieces webhook triggers instead of brittle manual clicks.'
    );
  }

  const mode: BrowserTaskPlanSummary['mode'] =
    params.blocked || params.requiresApproval
      ? 'blocked_or_approval_required'
      : verifiedCompletedActions.length > 0
      ? 'live_browser'
      : 'plan_only';

  return {
    agentId: 'BROWSER-010',
    identity: 'ZENVORA Browser Agent',
    mode,
    capabilitiesApplied: capabilities,
    automationOpportunities,
    verifiedCompletedActions,
    unexecutedOrPendingActions,
  };
}

export async function executeBrowserMission(
  options: BrowserExecuteOptions
): Promise<BrowserRunReport> {
  const language: LanguageCode = options.language ?? 'en';
  const timeoutMs = Math.min(25_000, Math.max(2_000, options.timeoutMs ?? 12_000));
  const approvedSet = new Set(options.approvedStepKeys ?? []);

  let plannedSteps: BrowserInstructionStep[] = Array.isArray(options.actions)
    ? [...options.actions]
    : [];

  const prompt = (options.prompt || '').trim();
  if (plannedSteps.length === 0 && prompt) {
    const explicitUrls = extractExplicitUrls(prompt);
    plannedSteps = parseBrowserPromptToSteps(prompt, explicitUrls);

    // If user gave a natural language instruction without an explicit URL, discover a real URL via Web Research Agent first
    if (plannedSteps.length === 0) {
      const researchFn = options.webResearchRunner ?? performLiveWebResearch;
      const discovery = await researchFn({
        query: prompt,
        language,
        maxSources: 3,
        maxPagesToFetch: 1,
        signal: options.signal,
        allowLoopbackForTest: options.allowLoopbackForTest,
      });

      const firstCandidate = discovery.sources.find(
        (s) =>
          (s.fetchStatus === 'fetched' || s.fetchStatus === 'snippet_only') &&
          isSafePublicUrl(s.url, Boolean(options.allowLoopbackForTest))
      );

      if (firstCandidate) {
        plannedSteps = [
          { type: 'open_url', target: firstCandidate.url },
          { type: 'extract', target: 'visible_page' },
        ];
        if (/\bscreenshot\b|સ્ક્રીનશોટ|स्क्रीनशॉट/i.test(prompt)) {
          plannedSteps.push({ type: 'screenshot', target: 'viewport' });
        }
      }
    }
  }

  if (plannedSteps.length === 0) {
    const reason =
      language === 'hi'
        ? 'ब्राउज़र एजेंट को खोलने के लिए कोई वैध सार्वजनिक URL या वेब स्रोत नहीं मिला।'
        : language === 'gu'
        ? 'બ્રાઉઝર એજન્ટ માટે ખોલવા યોગ્ય કોઈ માન્ય જાહેર URL કે વેબ સ્રોત મળ્યો નથી.'
        : 'No valid public URL or accessible web target was provided or discovered for the Browser Agent.';
    return {
      ok: false,
      language,
      session: {
        sessionId: options.sessionId || `bsess_none_${Date.now()}`,
        workspaceId: options.workspaceId,
        allowedDomains: options.allowedDomains,
        blockedDomains: options.blockedDomains,
        active: false,
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
      },
      actions: [],
      screenshots: [],
      securityEvents: [],
      sources: [],
      warnings: [reason],
      failureReason: reason,
      browserPlan: buildBrowser010TaskPlan({
        prompt,
        actions: [],
        blocked: false,
      }),
    };
  }

  const actionsLog: BrowserActionLog[] = [];
  const screenshots: BrowserScreenshot[] = [];
  const warnings: string[] = [];
  const visitedSources = new Map<string, WebResearchSource>();
  let latestState: DriverPageState | null = null;

  const { managed } = await sharedBrowserSessionManager.acquireSession({
    workspaceId: options.workspaceId,
    sessionId: options.sessionId,
    allowedDomains: options.allowedDomains,
    blockedDomains: options.blockedDomains,
    allowLoopbackForTest: options.allowLoopbackForTest,
    driver: options.driver,
  });

  const baseSecurityEventStart = managed.securityEvents.length;

  try {
    for (let i = 0; i < plannedSteps.length; i++) {
      if (options.signal?.aborted) {
        const cancelMsg = 'Browser task cancelled by user or timeout.';
        actionsLog.push({
          id: `bact_${Date.now()}_${i + 1}`,
          step: i + 1,
          type: plannedSteps[i].type,
          target: plannedSteps[i].target,
          status: 'cancelled',
          summary: cancelMsg,
          timestamp: new Date().toISOString(),
          durationMs: 0,
          error: cancelMsg,
        });
        return {
          ok: false,
          language,
          session: managed.info,
          currentUrl: latestState?.url,
          pageTitle: latestState?.title,
          extractedText: latestState?.text,
          elements: latestState?.elements,
          actions: actionsLog,
          screenshots,
          securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
          sources: Array.from(visitedSources.values()),
          warnings,
          failureReason: cancelMsg,
          browserPlan: buildBrowser010TaskPlan({
            prompt,
            actions: actionsLog,
            elements: latestState?.elements,
            currentUrl: latestState?.url,
            blocked: true,
          }),
        };
      }

      const step = plannedSteps[i];
      const stepStarted = Date.now();
      const stepKey = makeStepKey(i, step);

      // 1. Explicit approval gate check BEFORE executing consequential actions
      const consequence = classifyConsequentialAction(step);
      const isApproved =
        approvedSet.has(stepKey) ||
        approvedSet.has(`${step.type}:${step.target}`) ||
        approvedSet.has('*');

      if (consequence.requiresApproval && !isApproved) {
        const approvalEv = makeSecurityEvent(
          'approval_required',
          consequence.reason || `Approval required for ${step.type}`,
          latestState?.url
        );
        managed.securityEvents.push(approvalEv);
        actionsLog.push({
          id: `bact_${Date.now()}_${i + 1}`,
          step: i + 1,
          type: step.type,
          target: step.target,
          status: 'waiting_for_approval',
          summary: consequence.reason || 'Waiting for explicit user approval.',
          url: latestState?.url,
          title: latestState?.title,
          requiresApproval: true,
          approvalReason: consequence.reason,
          approved: false,
          timestamp: new Date().toISOString(),
          durationMs: Date.now() - stepStarted,
        });

        return {
          ok: false,
          requiresApproval: true,
          approvalAction: {
            actionType: step.type,
            target: step.target,
            value: step.type === 'fill' ? '[redacted-input]' : step.value,
            reason:
              consequence.reason ||
              'Explicit user approval required before submitting or modifying external state.',
          },
          language,
          session: managed.info,
          currentUrl: latestState?.url,
          pageTitle: latestState?.title,
          extractedText: latestState?.text,
          elements: latestState?.elements,
          actions: actionsLog,
          screenshots,
          securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
          sources: Array.from(visitedSources.values()),
          warnings,
          failureReason: consequence.reason,
          browserPlan: buildBrowser010TaskPlan({
            prompt,
            actions: actionsLog,
            elements: latestState?.elements,
            currentUrl: latestState?.url,
            requiresApproval: true,
          }),
        };
      }

      // 2. SSRF & domain policy check on URL targets before executing
      if (step.type === 'open_url' || step.type === 'navigate') {
        const urlCheck = await validateBrowserUrl(step.target, {
          allowedDomains: options.allowedDomains,
          blockedDomains: options.blockedDomains,
          allowLoopbackForTest: options.allowLoopbackForTest,
        });
        if (!urlCheck.ok) {
          const reason = urlCheck.reason || `Blocked unsafe URL: ${step.target}`;
          managed.securityEvents.push(
            makeSecurityEvent(urlCheck.securityType ?? 'ssrf_blocked', reason, step.target)
          );
          actionsLog.push({
            id: `bact_${Date.now()}_${i + 1}`,
            step: i + 1,
            type: step.type,
            target: step.target,
            status: 'blocked',
            summary: reason,
            timestamp: new Date().toISOString(),
            durationMs: Date.now() - stepStarted,
            error: reason,
          });
          return {
            ok: false,
            blocked: true,
            language,
            session: managed.info,
            currentUrl: latestState?.url,
            pageTitle: latestState?.title,
            extractedText: latestState?.text,
            elements: latestState?.elements,
            actions: actionsLog,
            screenshots,
            securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
            sources: Array.from(visitedSources.values()),
            warnings: [...warnings, reason],
            failureReason: buildLocalizedBrowserFailure(language, reason),
            browserPlan: buildBrowser010TaskPlan({
              prompt,
              actions: actionsLog,
              elements: latestState?.elements,
              currentUrl: latestState?.url,
              blocked: true,
            }),
          };
        }
      }

      if (DOWNLOAD_EXTENSION_REGEX.test(step.target)) {
        const reason = `Download restriction blocked target "${step.target}". File downloads are disabled.`;
        managed.securityEvents.push(makeSecurityEvent('download_blocked', reason, step.target));
        actionsLog.push({
          id: `bact_${Date.now()}_${i + 1}`,
          step: i + 1,
          type: step.type,
          target: step.target,
          status: 'blocked',
          summary: reason,
          timestamp: new Date().toISOString(),
          durationMs: Date.now() - stepStarted,
          error: reason,
        });
        return {
          ok: false,
          blocked: true,
          language,
          session: managed.info,
          actions: actionsLog,
          screenshots,
          securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
          sources: Array.from(visitedSources.values()),
          warnings: [...warnings, reason],
          failureReason: buildLocalizedBrowserFailure(language, reason),
          browserPlan: buildBrowser010TaskPlan({
            prompt,
            actions: actionsLog,
            elements: latestState?.elements,
            currentUrl: latestState?.url,
            blocked: true,
          }),
        };
      }

      // 3. Execute browser action on isolated Playwright or mocked handle
      try {
        if (step.type === 'screenshot') {
          const shot = await managed.handle.screenshot();
          screenshots.push({
            id: `bshot_${Date.now()}_${screenshots.length + 1}`,
            url: shot.url,
            title: shot.title,
            dataUrl: shot.dataUrl,
            redactedFields: shot.redactedFields,
            capturedAt: new Date().toISOString(),
          });
          actionsLog.push({
            id: `bact_${Date.now()}_${i + 1}`,
            step: i + 1,
            type: 'screenshot',
            target: step.target,
            status: 'completed',
            summary: `Captured viewport screenshot of "${shot.title}" (${shot.redactedFields} sensitive field(s) redacted).`,
            url: shot.url,
            title: shot.title,
            timestamp: new Date().toISOString(),
            durationMs: Date.now() - stepStarted,
          });
          continue;
        }

        if (step.type === 'open_url' || step.type === 'navigate') {
          latestState = await managed.handle.goto(step.target, timeoutMs);
        } else if (step.type === 'follow_link') {
          latestState = await managed.handle.followLink(step.target, timeoutMs);
        } else if (step.type === 'click') {
          latestState = await managed.handle.click(step.target, timeoutMs);
        } else if (step.type === 'scroll') {
          latestState = await managed.handle.scroll(step.target, timeoutMs);
        } else if (step.type === 'fill') {
          latestState = await managed.handle.fill(step.target, step.value ?? '', timeoutMs);
        } else if (step.type === 'submit') {
          latestState = await managed.handle.submit(step.target, timeoutMs);
        } else {
          latestState = await managed.handle.extract();
        }

        const sanitizedText = redactSecrets(latestState.text);
        latestState = {
          ...latestState,
          title: redactSecrets(latestState.title),
          text: sanitizedText,
        };

        managed.info.currentUrl = latestState.url;
        managed.info.pageTitle = latestState.title;
        managed.lastActiveAtMs = Date.now();
        managed.info.lastActiveAt = new Date(managed.lastActiveAtMs).toISOString();

        // Check CAPTCHA / login protection / paywall immediately after page transition
        const barrier = detectAccessBarrier(latestState);
        if (barrier.blocked) {
          const barrierReason = barrier.reason || 'Access protection detected.';
          managed.securityEvents.push(
            makeSecurityEvent('protection_detected', barrierReason, latestState.url)
          );
          actionsLog.push({
            id: `bact_${Date.now()}_${i + 1}`,
            step: i + 1,
            type: step.type,
            target: step.target,
            status: 'blocked',
            summary: `${barrier.barrierType}: ${barrierReason}`,
            url: latestState.url,
            title: latestState.title,
            timestamp: new Date().toISOString(),
            durationMs: Date.now() - stepStarted,
            error: barrierReason,
          });
          return {
            ok: false,
            blocked: true,
            language,
            session: managed.info,
            currentUrl: latestState.url,
            pageTitle: latestState.title,
            extractedText: latestState.text.slice(0, 1200),
            elements: latestState.elements,
            actions: actionsLog,
            screenshots,
            securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
            sources: Array.from(visitedSources.values()),
            warnings: [...warnings, barrierReason],
            failureReason: buildLocalizedBrowserFailure(language, barrierReason),
            browserPlan: buildBrowser010TaskPlan({
              prompt,
              actions: actionsLog,
              elements: latestState.elements,
              currentUrl: latestState.url,
              blocked: true,
            }),
          };
        }

        // Record extracted page as a verified source record for Verification Agent
        if (latestState.url && latestState.url !== 'about:blank') {
          const sourceUrl = latestState.url;
          visitedSources.set(sourceUrl, {
            id: `browser_${visitedSources.size + 1}`,
            title: latestState.title || getDomainFromUrl(sourceUrl),
            url: sourceUrl,
            domain: getDomainFromUrl(sourceUrl),
            provider: 'direct-url',
            snippet: latestState.text.slice(0, 320),
            extractedContent: latestState.text,
            publishedAt: null,
            retrievedAt: new Date().toISOString(),
            fetchStatus: 'fetched',
            httpStatus: latestState.httpStatus ?? 200,
          });
        }

        const safeTargetDisplay =
          step.type === 'fill' && consequence.requiresApproval
            ? `${step.target} (approved sensitive input)`
            : step.target;

        actionsLog.push({
          id: `bact_${Date.now()}_${i + 1}`,
          step: i + 1,
          type: step.type,
          target: safeTargetDisplay,
          status: 'completed',
          summary:
            step.type === 'extract'
              ? `Extracted ${latestState.text.length} chars and ${latestState.elements.length} interactive element(s) from "${latestState.title}".`
              : `${step.type} -> "${latestState.title}" (${latestState.url})`,
          url: latestState.url,
          title: latestState.title,
          approved: consequence.requiresApproval ? true : undefined,
          timestamp: new Date().toISOString(),
          durationMs: Date.now() - stepStarted,
        });
      } catch (err) {
        const msg = redactSecrets(err instanceof Error ? err.message : String(err));
        const newSecurityEvents = managed.securityEvents.slice(baseSecurityEventStart);
        const hasPolicyBlockEvent = newSecurityEvents.some(
          (ev) =>
            ev.type === 'ssrf_blocked' ||
            ev.type === 'domain_blocked' ||
            ev.type === 'download_blocked' ||
            ev.type === 'protection_detected'
        );
        const wasBlocked =
          /Download restriction blocked|security policy|ssrf|domain/i.test(msg) ||
          (/ERR_BLOCKED_BY_CLIENT/i.test(msg) && hasPolicyBlockEvent);
        actionsLog.push({
          id: `bact_${Date.now()}_${i + 1}`,
          step: i + 1,
          type: step.type,
          target: step.target,
          status: wasBlocked ? 'blocked' : 'failed',
          summary: `Action ${step.type} ${wasBlocked ? 'blocked' : 'failed'} on "${step.target}": ${msg}`,
          url: latestState?.url,
          title: latestState?.title,
          timestamp: new Date().toISOString(),
          durationMs: Date.now() - stepStarted,
          error: msg,
        });
        return {
          ok: false,
          blocked: wasBlocked ? true : undefined,
          language,
          session: managed.info,
          currentUrl: latestState?.url,
          pageTitle: latestState?.title,
          extractedText: latestState?.text,
          elements: latestState?.elements,
          actions: actionsLog,
          screenshots,
          securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
          sources: Array.from(visitedSources.values()),
          warnings: [...warnings, msg],
          failureReason: msg,
          browserPlan: buildBrowser010TaskPlan({
            prompt,
            actions: actionsLog,
            elements: latestState?.elements,
            currentUrl: latestState?.url,
            blocked: wasBlocked,
          }),
        };
      }
    }

    // Optional final screenshot if requested via option
    if (options.captureScreenshot && screenshots.length === 0 && latestState) {
      try {
        const shot = await managed.handle.screenshot();
        screenshots.push({
          id: `bshot_${Date.now()}_${screenshots.length + 1}`,
          url: shot.url,
          title: shot.title,
          dataUrl: shot.dataUrl,
          redactedFields: shot.redactedFields,
          capturedAt: new Date().toISOString(),
        });
      } catch (shotErr) {
        warnings.push(
          `Screenshot capture skipped: ${shotErr instanceof Error ? shotErr.message : String(shotErr)}`
        );
      }
    }

    return {
      ok: true,
      language,
      session: managed.info,
      currentUrl: latestState?.url,
      pageTitle: latestState?.title,
      extractedText: latestState?.text,
      elements: latestState?.elements,
      actions: actionsLog,
      screenshots,
      securityEvents: managed.securityEvents.slice(baseSecurityEventStart),
      sources: Array.from(visitedSources.values()),
      warnings,
      browserPlan: buildBrowser010TaskPlan({
        prompt,
        actions: actionsLog,
        elements: latestState?.elements,
        currentUrl: latestState?.url,
      }),
    };
  } finally {
    // Keep persistent real session isolated by workspaceId unless driver is a per-test mock
    if (options.driver) {
      await managed.handle.close().catch(() => undefined);
    }
  }
}
