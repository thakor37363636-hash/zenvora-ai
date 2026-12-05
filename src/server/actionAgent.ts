import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright-core';
import {
  classifyConsequentialAction,
  detectAccessBarrier,
  findChromiumExecutable,
  isPrivateOrReservedIp,
  redactSecrets,
  validateBrowserUrl,
} from './browserAgent.ts';
import {
  createMemory,
  ingestRagDocument,
  listMemories,
  queryKnowledgeGraph,
  queryRagHybrid,
} from './db.ts';
import {
  getProviderStatusReport,
  isProviderConfigured,
  isProviderInCooldown,
  recordProviderCall,
  recordProviderFailure,
  recordProviderLatencyAndCost,
  recordProviderSuccess,
  resolveGeminiApiKey,
} from './modelRouter.ts';
import { extractExplicitUrls, getDomainFromUrl } from './webResearch.ts';
import type {
  ActionAgentLoopStage,
  ActionAgentReport,
  ActionExperienceBridgeSummary,
  ActionExtractedInfo,
  ActionObservation,
  ActionOcrTextBlock,
  ActionPlannedCommand,
  ActionSpatialZone,
  ActionStepTrace,
  ActionUiElement,
  ActionVerificationResult,
  BrowserScreenshot,
  BrowserSecurityEvent,
  LanguageCode,
  SpatialRelationType,
  SupportedVisionImageMimeType,
  VisionHealthStatus,
  VisionImageAnalysisResult,
  VisionImageDimensions,
  VisionMultilingualDescription,
  VisionNormalizedBoundingBox,
  VisionProbeResult,
  VisionSpatialObject,
  VisionSpatialRelation,
} from '../shared/types.ts';

export const VISION_PRIMARY_MODEL = 'gemini-3.1-flash-lite';
export const VISION_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
export const VISION_USER_AGENT_HEADER = 'aistudio-build';

// 1x1 transparent PNG used only when probing Vision multimodal upload without user screenshot
const TINY_VALID_PROBE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

type VisionGenerateContentFn = (
  req: Parameters<GoogleGenAI['models']['generateContent']>[0]
) => ReturnType<GoogleGenAI['models']['generateContent']>;

let customVisionGenerateForTest: VisionGenerateContentFn | null = null;

export function setVisionGenerateOverrideForTest(fn: VisionGenerateContentFn | null): void {
  customVisionGenerateForTest = fn;
}

export function getVisionClientConfigSummary(): {
  configured: boolean;
  keySource: 'process.env.GEMINI_API_KEY' | 'none';
  userAgentHeader: string;
  primaryModel: string;
  fallbackModel: string;
} {
  const { apiKey, keySource } = resolveGeminiApiKey();
  return {
    configured: Boolean(apiKey),
    keySource,
    userAgentHeader: VISION_USER_AGENT_HEADER,
    primaryModel: VISION_PRIMARY_MODEL,
    fallbackModel: VISION_FALLBACK_MODEL,
  };
}

function sanitizeVisionErrorMessage(raw: string): string {
  return raw
    .replace(/AIza[A-Za-z0-9_-]{10,}/g, '[redacted-gemini-key]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/https?:\/\/\S+/g, '[link]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function stripBase64DataUrlPrefix(raw: string): string {
  const trimmed = raw.trim();
  const match = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(trimmed);
  return match ? match[1] : trimmed;
}

function classifyVisionError(err: unknown): {
  code: string;
  httpStatus: number;
  message: string;
  retryableOnFallback: boolean;
  cooldownMs?: number;
} {
  const errObj = (typeof err === 'object' && err !== null ? err : {}) as {
    name?: string;
    code?: string;
    status?: number;
    httpStatus?: number;
    statusCode?: number;
    message?: string;
    response?: { status?: number };
    error?: { code?: number; status?: string; message?: string };
  };

  const status =
    (typeof errObj.status === 'number' && errObj.status) ||
    (typeof errObj.httpStatus === 'number' && errObj.httpStatus) ||
    (typeof errObj.statusCode === 'number' && errObj.statusCode) ||
    (typeof errObj.response?.status === 'number' && errObj.response.status) ||
    (typeof errObj.error?.code === 'number' && errObj.error.code) ||
    0;
  const rawMsg =
    (err instanceof Error ? err.message : '') ||
    errObj.error?.message ||
    (typeof err === 'string' ? err : 'Gemini Vision error');
  const cleanMsg = sanitizeVisionErrorMessage(rawMsg) || 'Gemini Vision error';
  const codeProp = typeof errObj.code === 'string' ? errObj.code : '';

  if (codeProp === 'API_KEY_MISSING') {
    return {
      code: 'API_KEY_MISSING',
      httpStatus: 503,
      message: 'GEMINI_API_KEY is not configured in server environment.',
      retryableOnFallback: false,
    };
  }
  if (
    codeProp === 'GEMINI_AUTH_ERROR' ||
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|invalid api key|authentication failed/i.test(rawMsg)
  ) {
    return {
      code: 'GEMINI_AUTH_ERROR',
      httpStatus: status === 401 ? 401 : 403,
      message: 'Gemini API authentication failed. Verify GEMINI_API_KEY in Settings > Secrets.',
      retryableOnFallback: false,
      cooldownMs: 30_000,
    };
  }
  if (
    codeProp === 'GEMINI_RATE_LIMIT' ||
    status === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate[- ]?limit|too many requests/i.test(rawMsg)
  ) {
    return {
      code: 'GEMINI_RATE_LIMIT',
      httpStatus: 429,
      message: cleanMsg,
      retryableOnFallback: true,
      cooldownMs: 30_000,
    };
  }
  if (
    errObj.name === 'AbortError' ||
    codeProp === 'VISION_TIMEOUT' ||
    status === 504 ||
    /timed out|timeout|aborted/i.test(rawMsg)
  ) {
    return {
      code: 'VISION_TIMEOUT',
      httpStatus: 504,
      message: cleanMsg,
      retryableOnFallback: true,
      cooldownMs: 8_000,
    };
  }
  if (codeProp === 'GEMINI_MODEL_NOT_FOUND' || status === 404 || /NOT_FOUND/i.test(rawMsg)) {
    return {
      code: 'GEMINI_MODEL_NOT_FOUND',
      httpStatus: 404,
      message: cleanMsg,
      retryableOnFallback: true,
      cooldownMs: 10_000,
    };
  }
  return {
    code: 'GEMINI_VISION_ERROR',
    httpStatus: status >= 400 && status < 600 ? status : 500,
    message: cleanMsg,
    retryableOnFallback: true,
    cooldownMs: 8_000,
  };
}

function createVisionGeminiClient(): GoogleGenAI {
  if (customVisionGenerateForTest) {
    return {
      models: {
        generateContent: customVisionGenerateForTest,
      },
    } as unknown as GoogleGenAI;
  }

  const { apiKey } = resolveGeminiApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured in server environment. Add it in Settings > Secrets.'),
      { code: 'API_KEY_MISSING' }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': VISION_USER_AGENT_HEADER,
      },
    },
  });
}

export interface VisionAnalysisInput {
  goal: string;
  screenshotBase64: string;
  mimeType: 'image/png' | 'image/jpeg';
  url: string;
  title: string;
  visibleTextExcerpt: string;
  elements: ActionUiElement[];
  previousSteps: ActionStepTrace[];
  cycleNumber: number;
  priorExperienceHints?: string[];
  failedSelectors?: string[];
}

export interface VisionAnalysisOutput {
  screenSummary: string;
  goalAchieved: boolean;
  verificationEvidence: string;
  understoodSubgoal: string;
  nextAction: ActionPlannedCommand;
  modelUsed?: string;
}

export type VisionAnalyzerFn = (input: VisionAnalysisInput) => Promise<VisionAnalysisOutput>;

export interface ActionAgentOptions {
  workspaceId: string;
  goal: string;
  startUrl?: string;
  language?: LanguageCode;
  allowedDomains?: string[];
  blockedDomains?: string[];
  confirmed?: boolean;
  allowLoopbackForTest?: boolean;
  maxCycles?: number;
  stepTimeoutMs?: number;
  signal?: AbortSignal;
  persistToMemory?: boolean;
  visionAnalyzerForTest?: VisionAnalyzerFn;
}

const ACTION_DOWNLOAD_BLOCK_REGEX =
  /\.(?:exe|msi|dmg|pkg|deb|rpm|apk|ipa|bat|cmd|sh|ps1|zip|tar|gz|7z|iso)(?:$|\?)/i;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeSecurityEvent(
  type: BrowserSecurityEvent['type'],
  detail: string,
  url?: string
): BrowserSecurityEvent {
  return {
    id: makeId('sec'),
    type,
    detail,
    url,
    timestamp: new Date().toISOString(),
  };
}

export function shouldRoutePromptToActionAgent(prompt: string): boolean {
  const lower = (prompt || '').toLowerCase();
  const hasInteractiveVerb =
    /\b(click|press|tap|button|fill|type into|enter text|interact|submit|toggle|select)\b|ક્લિક|બટન|દબાવો|क्लिक|बटन|दबाएं/i.test(
      lower
    );
  const hasVisualObservationVerb =
    /\b(observe\s+(?:the\s+)?(?:screen|screenshot|page|ui)|visual(?:ly)?\s+(?:inspect|observe|identify|verify|check)|screenshot\s+and|changed\s+screen|ui\s+element|sima\s*2|action\s+agent)\b|સ્ક્રીનશોટ|વિઝ્યુઅલ|स्क्रीनशॉट|विज़ुअल/i.test(
      lower
    );
  return hasInteractiveVerb || hasVisualObservationVerb;
}

function parseGoalExpectations(goal: string): {
  targetButtonTerms: string[];
  preferLink: boolean;
  fillTargetTerms: string[];
  fillValue?: string;
  isSearch: boolean;
  wantsExtraction: boolean;
  expectedResultTerms: string[];
} {
  const verifySectionMatch = /\b(?:verify|confirm|check|expect(?:ing)?|ensure)\b([\s\S]{0,160})$/i.exec(goal);
  const verifySegment = verifySectionMatch?.[1] ?? '';

  const fillMatch = /\b(?:fill|type|enter)\s+["'`]([^"'`]{1,80})["'`]\s+(?:into|in)\s+([a-z0-9 _-]{2,45})/i.exec(
    goal
  );
  const searchMatch = /\bsearch\s+(?:for\s+)?["'`]([^"'`]{1,80})["'`]/i.exec(goal);
  const fillTargetTerms: string[] = [];
  let fillValue: string | undefined;
  let isSearch = false;

  if (fillMatch) {
    fillValue = fillMatch[1];
    fillTargetTerms.push(fillMatch[2].trim());
    isSearch = /\bsearch\b/i.test(fillMatch[2]);
  } else if (searchMatch) {
    fillValue = searchMatch[1];
    fillTargetTerms.push('search', 'query', 'q', 'searchbox');
    isSearch = true;
  }

  const allQuoted = Array.from(goal.matchAll(/["'`]([^"'`]{2,60})["'`]/g)).map((m) => m[1].trim());
  const quotedActionTerms = allQuoted.filter(
    (q) => q !== fillValue && (!verifySegment || !verifySegment.includes(q) || goal.indexOf(q) < (verifySectionMatch?.index ?? Infinity))
  );
  const targetButtonTerms: string[] = [...quotedActionTerms];

  const clickMatch = /\b(?:click|press|tap|select|follow)\s+(?:the\s+|on\s+)?([a-z0-9 _-]{2,45}?)(?:\s+(?:button|link|tab)|\.|,|$|\s+and\b|\s+then\b)/i.exec(
    goal
  );
  if (clickMatch?.[1]) {
    targetButtonTerms.push(clickMatch[1].trim());
  }

  const linkIdentifyMatch = /\b(?:identify|find|locate|open|navigate\s+via)\s+(?:the\s+|a\s+)?(?:relevant\s+)?["'`]?([a-z0-9 _-]{2,45}?)["'`]?\s+link\b/i.exec(
    goal
  );
  if (linkIdentifyMatch?.[1]) {
    targetButtonTerms.push(linkIdentifyMatch[1].trim());
  }

  const preferLink = /\b(link|navigate\s+to\s+(?:another|second|next|target)\s+page|follow\s+link)\b/i.test(goal);
  const wantsExtraction = /\b(extract|collect|gather|read|summarize|capture\s+(?:details|info|information|text))\b/i.test(
    goal
  );

  const expectedResultTerms: string[] = [];
  const verifyMatch = /\b(?:verify|confirm|check|expect(?:ing)?|ensure)\s+(?:that\s+)?(?:the\s+)?([^\n.]{4,140})/i.exec(
    goal
  );
  if (verifyMatch?.[1]) {
    const words = verifyMatch[1]
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          ![
            'that',
            'this',
            'with',
            'from',
            'page',
            'screen',
            'changed',
            'result',
            'expected',
            'button',
            'present',
            'visible',
            'exists',
            'info',
            'information',
            'text',
            'save',
            'saved',
            'then',
          ].includes(w)
      );
    expectedResultTerms.push(...words.slice(0, 8));
  }

  return {
    targetButtonTerms: Array.from(new Set(targetButtonTerms.filter(Boolean))),
    preferLink,
    fillTargetTerms,
    fillValue,
    isSearch,
    wantsExtraction,
    expectedResultTerms: Array.from(new Set(expectedResultTerms)),
  };
}

interface RecalledExperienceContext {
  summary: ActionExperienceBridgeSummary;
  preferredTerms: string[];
  avoidSelectors: Set<string>;
}

function recallActionExperienceBridge(params: {
  workspaceId: string;
  targetUrl: string;
  goal: string;
}): RecalledExperienceContext {
  const domain = getDomainFromUrl(params.targetUrl);
  const query = `${domain} ${params.goal}`.slice(0, 240);
  const notes: string[] = [];
  const preferredTerms: string[] = [];
  const avoidSelectors = new Set<string>();

  const memories = listMemories(params.workspaceId)
    .filter((m) => {
      const hay = `${m.title} ${m.content}`.toLowerCase();
      return (
        hay.includes('action agent') ||
        (domain && hay.includes(domain.toLowerCase())) ||
        m.title.toLowerCase().includes('action pattern')
      );
    })
    .slice(0, 5);

  for (const m of memories) {
    const isFailure = /failure record/i.test(m.title);
    if (isFailure) {
      const selMatches = Array.from(m.content.matchAll(/click_(?:selector|coords)\(([^)]+)\)/g));
      for (const sm of selMatches) {
        if (sm[1]) avoidSelectors.add(sm[1].trim());
      }
      notes.push(`Avoid prior failure (${m.title.slice(0, 70)}): ${m.content.slice(0, 130)}`);
    } else {
      const actMatches = Array.from(m.content.matchAll(/click_(?:selector|coords)\(([^)]+)\)/g));
      for (const am of actMatches) {
        if (am[1]) preferredTerms.push(am[1].trim());
      }
      notes.push(`Prior verified experience (${m.title.slice(0, 70)}): ${m.content.slice(0, 130)}`);
    }
  }

  const ragCitations = queryRagHybrid({
    workspaceId: params.workspaceId,
    query,
    topK: 4,
    minScore: 0.05,
  });
  for (const cit of ragCitations) {
    notes.push(`RAG Pattern [${cit.citationId}] (${cit.title.slice(0, 60)}): ${cit.snippet.slice(0, 110)}`);
  }

  const kgResult = queryKnowledgeGraph({
    workspaceId: params.workspaceId,
    query,
    topK: 4,
  });
  for (const ent of kgResult.entities) {
    notes.push(`KG Context [${ent.citationId}] ${ent.name}: ${ent.description.slice(0, 90)}`);
  }

  return {
    summary: {
      recalledCount: memories.length + ragCitations.length + kgResult.entities.length,
      memoryHits: memories.length,
      ragHits: ragCitations.length,
      kgHits: kgResult.entities.length,
      notes: notes.slice(0, 6),
    },
    preferredTerms: Array.from(new Set(preferredTerms)),
    avoidSelectors,
  };
}

function scoreElementMatch(
  el: ActionUiElement,
  terms: string[],
  preferTag?: 'button' | 'input' | 'a',
  options?: {
    goal?: string;
    avoidSelectors?: Set<string>;
    preferredTerms?: string[];
  }
): number {
  const hay = `${el.text} ${el.ariaLabel ?? ''} ${el.nearLabel ?? ''} ${el.id ?? ''} ${el.placeholder ?? ''} ${el.selector}`.toLowerCase();
  let score = 0;
  for (const term of terms) {
    const clean = term.toLowerCase().trim();
    if (!clean) continue;
    if (el.text.toLowerCase() === clean) score += 20;
    else if (hay.includes(clean)) score += 12;
    else {
      const tokens = clean.split(/\s+/).filter((t) => t.length >= 3);
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 5;
      }
    }
  }

  // Spatial zone + proximity scoring from natural language goal cues
  const lowerGoal = (options?.goal || '').toLowerCase();
  if (el.spatialZone) {
    if (/\b(top|header|nav|menu|navbar)\b/i.test(lowerGoal) && (el.spatialZone === 'top_nav' || el.spatialZone === 'header')) {
      score += 8;
    }
    if (/\b(bottom|footer)\b/i.test(lowerGoal) && el.spatialZone === 'footer') {
      score += 8;
    }
    if (/\b(sidebar|left|right)\b/i.test(lowerGoal) && (el.spatialZone === 'sidebar_left' || el.spatialZone === 'sidebar_right')) {
      score += 7;
    }
    if (/\b(main|center|card|content)\b/i.test(lowerGoal) && el.spatialZone === 'main_content') {
      score += 5;
    }
  }
  if (el.nearLabel) {
    const nearLower = el.nearLabel.toLowerCase();
    for (const term of terms) {
      if (term.length >= 3 && nearLower.includes(term.toLowerCase())) {
        score += 7;
      }
    }
    if (/\b(near|next to|beside|under|below|for)\b/i.test(lowerGoal)) {
      const nearTokens = nearLower.split(/\s+/).filter((t) => t.length >= 3);
      for (const tok of nearTokens) {
        if (lowerGoal.includes(tok)) score += 6;
      }
    }
  }

  if (options?.preferredTerms?.some((pt) => pt && (el.selector === pt || el.text.toLowerCase() === pt.toLowerCase()))) {
    score += 4;
  }
  if (options?.avoidSelectors?.has(el.selector)) {
    score -= 40;
  }

  if (preferTag === 'button' && (el.tag === 'button' || el.role === 'button')) score += 6;
  if (preferTag === 'input' && (el.tag === 'input' || el.tag === 'textarea')) score += 6;
  if (preferTag === 'a' && el.tag === 'a') score += 4;
  if (el.disabled) score -= 50;
  if (!el.bbox || el.bbox.width <= 0 || el.bbox.height <= 0) score -= 20;
  return score;
}

async function analyzeWithGeminiVision(
  input: VisionAnalysisInput
): Promise<VisionAnalysisOutput> {
  const ai = createVisionGeminiClient();
  const cleanBase64 = stripBase64DataUrlPrefix(input.screenshotBase64);

  const elementsBrief = input.elements
    .slice(0, 25)
    .map(
      (el) =>
        `#${el.index} <${el.tag}${el.role ? ` role=${el.role}` : ''}> zone=${el.spatialZone ?? 'main_content'} selector="${el.selector}" text="${el.text}"${el.nearLabel ? ` near="${el.nearLabel}"` : ''} bbox=${el.bbox ? `(${el.bbox.centerX},${el.bbox.centerY},${el.bbox.width}x${el.bbox.height})` : 'none'}${el.disabled ? ' DISABLED' : ''}`
    )
    .join('\n');

  const priorBrief =
    input.previousSteps.length > 0
      ? input.previousSteps
          .map(
            (s) =>
              `Cycle ${s.cycleNumber}: ${s.plannedAction.type}(${s.plannedAction.selector || s.plannedAction.target || ''}) -> status=${s.status}, changed=${s.screenChanged}, diff="${s.domDiffSummary}"`
          )
          .join('\n')
      : 'None yet (initial screen observation).';

  const experienceBrief =
    input.priorExperienceHints && input.priorExperienceHints.length > 0
      ? input.priorExperienceHints.join('\n')
      : 'No prior workspace experiences matched.';

  const failedBrief =
    input.failedSelectors && input.failedSelectors.length > 0
      ? `Avoid repeating failed/stalled selectors/targets: ${input.failedSelectors.join(', ')}`
      : 'None.';

  const systemInstruction = [
    'You are ZENVORA-ACTION-01, a SIMA 2-inspired Autonomous Action Intelligence Agent.',
    'Analyze the live browser screenshot image together with detected UI elements, spatial zones, nearby labels, and bounding boxes.',
    'Decide whether the user goal is ALREADY visually verified on screen (goalAchieved=true, nextAction.type="done"), OR select the single safest next atomic UI action.',
    'If a previous action failed or produced no screen change, autonomously replan using an alternative control, spatial coordinates (click_coords), or scroll.',
    'Never fabricate verification: set goalAchieved=true ONLY if the screenshot and text genuinely show the requested outcome has occurred.',
    'Return strictly valid JSON.',
  ].join('\n');

  const promptText = [
    `User Goal: ${input.goal}`,
    `Cycle: ${input.cycleNumber}`,
    `Current URL: ${input.url}`,
    `Page Title: ${input.title}`,
    `Prior Workspace Experience Bridge:\n${experienceBrief}`,
    `Previous Closed-Loop Steps:\n${priorBrief}`,
    `Replanning / Avoidance Constraints: ${failedBrief}`,
    `Visible Interactive Elements:\n${elementsBrief || '(none detected)'}`,
    `Visible Page Text Excerpt:\n${input.visibleTextExcerpt.slice(0, 1500)}`,
  ].join('\n\n');

  const runModel = async (model: string): Promise<VisionAnalysisOutput> => {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        controller.abort(
          Object.assign(new Error(`Vision request timed out after 9000ms for ${model}`), {
            code: 'VISION_TIMEOUT',
            status: 504,
          })
        ),
      9_000
    );
    try {
      recordProviderCall('gemini');
      const res = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: cleanBase64,
                },
              },
              { text: promptText },
            ],
          },
        ],
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: model === VISION_FALLBACK_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
          abortSignal: controller.signal,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              screenSummary: { type: Type.STRING },
              goalAchieved: { type: Type.BOOLEAN },
              verificationEvidence: { type: Type.STRING },
              understoodSubgoal: { type: Type.STRING },
              actionType: { type: Type.STRING },
              selector: { type: Type.STRING },
              target: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              value: { type: Type.STRING },
              reason: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
            },
            required: ['screenSummary', 'goalAchieved', 'verificationEvidence', 'understoodSubgoal', 'actionType', 'reason'],
          },
        },
      });
      const latencyMs = Math.max(1, Date.now() - started);
      const usage = res.usageMetadata;
      recordProviderLatencyAndCost('gemini', {
        latencyMs,
        model,
        inputTokens: typeof usage?.promptTokenCount === 'number' ? usage.promptTokenCount : 0,
        outputTokens: typeof usage?.candidatesTokenCount === 'number' ? usage.candidatesTokenCount : 0,
      });
      recordProviderSuccess('gemini', latencyMs);
      const parsed = JSON.parse((res.text ?? '{}').trim()) as {
        screenSummary?: string;
        goalAchieved?: boolean;
        verificationEvidence?: string;
        understoodSubgoal?: string;
        actionType?: string;
        selector?: string;
        target?: string;
        x?: number;
        y?: number;
        value?: string;
        reason?: string;
        confidence?: number;
      };
      const validTypes = new Set(['navigate', 'click_selector', 'click_coords', 'fill', 'scroll', 'extract', 'done']);
      const cmdType = validTypes.has(String(parsed.actionType))
        ? (parsed.actionType as ActionPlannedCommand['type'])
        : parsed.goalAchieved
          ? 'done'
          : 'extract';
      return {
        screenSummary: parsed.screenSummary || 'Screenshot analyzed by multimodal Gemini Vision.',
        goalAchieved: Boolean(parsed.goalAchieved),
        verificationEvidence: parsed.verificationEvidence || '',
        understoodSubgoal: parsed.understoodSubgoal || input.goal,
        modelUsed: model,
        nextAction: {
          type: cmdType,
          selector: parsed.selector,
          target: parsed.target,
          x: typeof parsed.x === 'number' ? parsed.x : undefined,
          y: typeof parsed.y === 'number' ? parsed.y : undefined,
          value: parsed.value,
          reason: parsed.reason || 'Planned from visual observation.',
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.85,
          source: 'gemini_vision',
        },
      };
    } catch (err) {
      const classified = classifyVisionError(err);
      const latencyMs = Math.max(1, Date.now() - started);
      recordProviderFailure('gemini', {
        code: classified.code,
        message: classified.message,
        cooldownMs: classified.cooldownMs,
        latencyMs,
      });
      throw Object.assign(new Error(classified.message), {
        code: classified.code,
        status: classified.httpStatus,
        retryableOnFallback: classified.retryableOnFallback,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await runModel(VISION_PRIMARY_MODEL);
  } catch (primaryErr) {
    const retryable = (primaryErr as { retryableOnFallback?: boolean })?.retryableOnFallback;
    if (!retryable) {
      throw primaryErr;
    }
    return await runModel(VISION_FALLBACK_MODEL);
  }
}

export async function testGeminiVisionConnection(options?: {
  timeoutMs?: number;
  screenshotBase64?: string;
  mimeType?: 'image/png' | 'image/jpeg';
  signal?: AbortSignal;
}): Promise<VisionProbeResult> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const hasTestOverride = Boolean(customVisionGenerateForTest);
  const { apiKey } = resolveGeminiApiKey();

  if (!apiKey && !hasTestOverride) {
    return {
      ok: false,
      configured: false,
      attempted: false,
      succeeded: false,
      model: VISION_PRIMARY_MODEL,
      fallbackModel: VISION_FALLBACK_MODEL,
      latencyMs: Math.max(1, Date.now() - started),
      code: 'API_KEY_MISSING',
      httpStatus: 503,
      error: 'GEMINI_API_KEY is not configured in server environment. Add it in Google AI Studio Settings > Secrets.',
      checkedAt,
      secretExposed: false,
    };
  }

  const ai = createVisionGeminiClient();
  const imageBase64 = stripBase64DataUrlPrefix(options?.screenshotBase64 || TINY_VALID_PROBE_PNG_BASE64);
  const mimeType = options?.mimeType ?? 'image/png';
  const totalBudgetMs = Math.min(20_000, Math.max(1_500, options?.timeoutMs ?? 9_000));

  const attemptModel = async (model: string, attemptBudgetMs: number): Promise<VisionProbeResult> => {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort(options?.signal?.reason);
    if (options?.signal) {
      options.signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(
      () =>
        controller.abort(
          Object.assign(new Error(`Vision probe timed out after ${attemptBudgetMs}ms for ${model}`), {
            code: 'VISION_TIMEOUT',
            status: 504,
          })
        ),
      attemptBudgetMs
    );
    const attemptStart = Date.now();
    try {
      recordProviderCall('gemini');
      const res = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: 'Inspect this PNG image and reply strictly as JSON: {"readable":true,"summary":"short visual observation"}.',
              },
            ],
          },
        ],
        config: {
          thinkingConfig: {
            thinkingLevel: model === VISION_FALLBACK_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
          abortSignal: controller.signal,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              readable: { type: Type.BOOLEAN },
              summary: { type: Type.STRING },
            },
            required: ['readable', 'summary'],
          },
        },
      });
      const latencyMs = Math.max(1, Date.now() - attemptStart);
      const rawText = (res.text ?? '').trim();
      if (!rawText) {
        recordProviderFailure('gemini', {
          code: 'EMPTY_RESPONSE',
          message: 'Gemini Vision probe returned an empty response.',
          latencyMs,
        });
        throw Object.assign(new Error('Gemini Vision returned an empty response.'), {
          code: 'EMPTY_RESPONSE',
          status: 503,
          retryableOnFallback: true,
        });
      }
      let summary = rawText.slice(0, 140);
      try {
        const parsed = JSON.parse(rawText) as { summary?: string };
        if (parsed.summary) summary = parsed.summary;
      } catch {
        // Keep rawText preview if model returned plain text
      }
      recordProviderSuccess('gemini', latencyMs);
      return {
        ok: true,
        configured: true,
        attempted: true,
        succeeded: true,
        model,
        fallbackModel: VISION_FALLBACK_MODEL,
        latencyMs: Math.max(1, Date.now() - started),
        summary,
        httpStatus: 200,
        checkedAt,
        secretExposed: false,
      };
    } catch (err) {
      const classified = classifyVisionError(err);
      const latencyMs = Math.max(1, Date.now() - attemptStart);
      recordProviderFailure('gemini', {
        code: classified.code,
        message: classified.message,
        cooldownMs: classified.cooldownMs,
        latencyMs,
      });
      throw Object.assign(new Error(classified.message), {
        code: classified.code,
        httpStatus: classified.httpStatus,
        retryableOnFallback: classified.retryableOnFallback,
      });
    } finally {
      clearTimeout(timer);
      if (options?.signal) {
        options.signal.removeEventListener('abort', onParentAbort);
      }
    }
  };

  try {
    return await attemptModel(VISION_PRIMARY_MODEL, Math.max(800, Math.floor(totalBudgetMs * 0.55)));
  } catch (primaryErr) {
    const retryable = (primaryErr as { retryableOnFallback?: boolean })?.retryableOnFallback;
    if (retryable && !options?.signal?.aborted) {
      const elapsed = Date.now() - started;
      const remaining = Math.max(800, totalBudgetMs - elapsed);
      try {
        return await attemptModel(VISION_FALLBACK_MODEL, remaining);
      } catch (fallbackErr) {
        const classified = classifyVisionError(fallbackErr);
        return {
          ok: false,
          configured: true,
          attempted: true,
          succeeded: false,
          model: VISION_FALLBACK_MODEL,
          fallbackModel: VISION_FALLBACK_MODEL,
          latencyMs: Math.max(1, Date.now() - started),
          code: classified.code,
          httpStatus: classified.httpStatus,
          error: classified.message,
          checkedAt,
          secretExposed: false,
        };
      }
    }
    const classified = classifyVisionError(primaryErr);
    return {
      ok: false,
      configured: classified.code !== 'API_KEY_MISSING',
      attempted: classified.code !== 'API_KEY_MISSING',
      succeeded: false,
      model: VISION_PRIMARY_MODEL,
      fallbackModel: VISION_FALLBACK_MODEL,
      latencyMs: Math.max(1, Date.now() - started),
      code: classified.code,
      httpStatus: classified.httpStatus,
      error: classified.message,
      checkedAt,
      secretExposed: false,
    };
  }
}

export function parseImageDimensionsFromBuffer(
  buf: Buffer
): VisionImageDimensions | undefined {
  if (!Buffer.isBuffer(buf) || buf.byteLength < 12) return undefined;

  // PNG: signature + IHDR chunk (bytes 16..23)
  if (
    buf.byteLength >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width > 0 && height > 0 && width <= 65535 && height <= 65535) {
      return { width, height };
    }
    return undefined;
  }

  // JPEG: walk Start-Of-Frame markers (SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15)
  if (buf.byteLength >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 3 < buf.byteLength) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < buf.byteLength && buf[offset] === 0xff) {
        offset++;
      }
      if (offset >= buf.byteLength) break;
      const marker = buf[offset];
      offset++;
      // Standalone markers without length field
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
        continue;
      }
      if (offset + 1 >= buf.byteLength) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.byteLength) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7 && offset + 6 < buf.byteLength) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) {
          return { width, height };
        }
        return undefined;
      }
      offset += segLen;
    }
    return undefined;
  }

  // WebP: RIFF....WEBP followed by VP8 / VP8L / VP8X chunk
  if (
    buf.byteLength >= 30 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunkHeader = buf.subarray(12, 16).toString('ascii');
    if (chunkHeader === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunkHeader === 'VP8L' && buf[20] === 0x2f) {
      const b0 = buf[21];
      const b1 = buf[22];
      const b2 = buf[23];
      const b3 = buf[24];
      const width = (b0 | ((b1 & 0x3f) << 8)) + 1;
      const height = (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)) + 1;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunkHeader === 'VP8X') {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      if (width > 0 && height > 0) return { width, height };
    }
  }

  return undefined;
}

export function normalizeSpatialBoundingBox(
  raw: unknown
): VisionNormalizedBoundingBox | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const x = typeof candidate.x === 'number' ? candidate.x : Number(candidate.x);
  const y = typeof candidate.y === 'number' ? candidate.y : Number(candidate.y);
  const width = typeof candidate.width === 'number' ? candidate.width : Number(candidate.width);
  const height = typeof candidate.height === 'number' ? candidate.height : Number(candidate.height);

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return null;
  }

  if (
    x < 0 ||
    y < 0 ||
    x >= 1000 ||
    y >= 1000 ||
    width <= 0 ||
    height <= 0 ||
    x + width > 1000 ||
    y + height > 1000
  ) {
    return null;
  }

  const rx = Math.max(0, Math.min(999, Math.round(x)));
  const ry = Math.max(0, Math.min(999, Math.round(y)));
  const rWidth = Math.max(1, Math.min(1000 - rx, Math.round(width)));
  const rHeight = Math.max(1, Math.min(1000 - ry, Math.round(height)));

  return {
    x: rx,
    y: ry,
    width: rWidth,
    height: rHeight,
  };
}

const VALID_SPATIAL_RELATIONS = new Set<SpatialRelationType>([
  'left',
  'right',
  'above',
  'below',
  'front',
  'behind',
]);

function isGeometricallyConsistentRelation(
  relation: SpatialRelationType,
  subjectBox?: VisionNormalizedBoundingBox,
  targetBox?: VisionNormalizedBoundingBox
): boolean {
  if (!subjectBox || !targetBox) {
    return VALID_SPATIAL_RELATIONS.has(relation);
  }
  const sCx = subjectBox.x + subjectBox.width / 2;
  const sCy = subjectBox.y + subjectBox.height / 2;
  const tCx = targetBox.x + targetBox.width / 2;
  const tCy = targetBox.y + targetBox.height / 2;

  switch (relation) {
    case 'left':
      return sCx <= tCx + 20;
    case 'right':
      return sCx >= tCx - 20;
    case 'above':
      return sCy <= tCy + 20;
    case 'below':
      return sCy >= tCy - 20;
    case 'front':
    case 'behind':
      return true;
  }
}

export function validateAndNormalizeSpatialOutput(parsed: {
  spatialObjects?: unknown;
  spatialRelations?: unknown;
  uncertaintyNote?: unknown;
}): {
  spatialObjects: VisionSpatialObject[];
  spatialRelations: VisionSpatialRelation[];
  spatialUncertaintyNote?: string;
} {
  const spatialObjects: VisionSpatialObject[] = [];
  const rawObjects = Array.isArray(parsed.spatialObjects) ? parsed.spatialObjects : [];

  for (let i = 0; i < rawObjects.length && spatialObjects.length < 24; i++) {
    const item = rawObjects[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label = String(obj.label ?? '').trim().slice(0, 80);
    if (!label) continue;

    const rawConf = typeof obj.confidence === 'number' ? obj.confidence : Number(obj.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Math.round(Math.max(0, Math.min(1, rawConf)) * 100) / 100
      : 0.7;

    const rawBboxObj =
      obj.bbox && typeof obj.bbox === 'object' ? (obj.bbox as Record<string, unknown>) : null;
    const isZeroSentinel =
      rawBboxObj !== null &&
      Number(rawBboxObj.width) === 0 &&
      Number(rawBboxObj.height) === 0;
    const normalizedBox = normalizeSpatialBoundingBox(obj.bbox);

    // Reject non-sentinel out-of-range / invalid bounding box hallucinations when not flagged uncertain
    if (obj.bbox !== undefined && obj.bbox !== null && !isZeroSentinel && !normalizedBox && !obj.uncertain) {
      continue;
    }

    const uncertainFlag = Boolean(obj.uncertain) || !normalizedBox || confidence < 0.5;

    // Never invent bounding boxes if missing or sentinel; keep entry marked uncertain without coords
    spatialObjects.push({
      id: `obj_${spatialObjects.length + 1}`,
      label,
      confidence,
      ...(uncertainFlag ? { uncertain: true } : {}),
      ...(normalizedBox ? { bbox: normalizedBox } : {}),
    });
  }

  const labelLookup = new Map<string, VisionSpatialObject>();
  for (const obj of spatialObjects) {
    const key = obj.label.toLowerCase();
    if (!labelLookup.has(key)) {
      labelLookup.set(key, obj);
    }
  }

  const spatialRelations: VisionSpatialRelation[] = [];
  const rawRelations = Array.isArray(parsed.spatialRelations) ? parsed.spatialRelations : [];

  for (let i = 0; i < rawRelations.length && spatialRelations.length < 30; i++) {
    const item = rawRelations[i];
    if (!item || typeof item !== 'object') continue;
    const relObj = item as Record<string, unknown>;
    const relationRaw = String(relObj.relation ?? '').trim().toLowerCase() as SpatialRelationType;
    if (!VALID_SPATIAL_RELATIONS.has(relationRaw)) continue;

    const subjectLabel = String(relObj.subjectLabel ?? '').trim();
    const targetLabel = String(relObj.targetLabel ?? '').trim();
    if (!subjectLabel || !targetLabel) continue;
    if (subjectLabel.toLowerCase() === targetLabel.toLowerCase()) continue;

    const subjectMatch =
      labelLookup.get(subjectLabel.toLowerCase()) ??
      spatialObjects.find((o) => o.label.toLowerCase().includes(subjectLabel.toLowerCase()));
    const targetMatch =
      labelLookup.get(targetLabel.toLowerCase()) ??
      spatialObjects.find((o) => o.label.toLowerCase().includes(targetLabel.toLowerCase()));

    if (!subjectMatch || !targetMatch || subjectMatch.id === targetMatch.id) continue;
    if (!isGeometricallyConsistentRelation(relationRaw, subjectMatch.bbox, targetMatch.bbox)) {
      continue;
    }

    const evidence =
      String(relObj.evidence ?? '').trim().slice(0, 140) ||
      `${subjectMatch.label} is ${relationRaw} of ${targetMatch.label}`;

    spatialRelations.push({
      subjectId: subjectMatch.id,
      subjectLabel: subjectMatch.label,
      relation: relationRaw,
      targetId: targetMatch.id,
      targetLabel: targetMatch.label,
      evidence,
    });
  }

  const noteText =
    typeof parsed.uncertaintyNote === 'string' ? parsed.uncertaintyNote.trim().slice(0, 300) : '';

  return {
    spatialObjects,
    spatialRelations,
    ...(noteText ? { spatialUncertaintyNote: noteText } : {}),
  };
}

function validateUploadedImageBinary(
  base64Raw: string,
  mimeType: SupportedVisionImageMimeType
):
  | {
      ok: true;
      cleanBase64: string;
      bytes: number;
      detectedMime: SupportedVisionImageMimeType;
      dimensions?: VisionImageDimensions;
    }
  | { ok: false; error: string } {
  const cleanBase64 = stripBase64DataUrlPrefix(base64Raw).replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return { ok: false, error: 'Uploaded image payload is missing or not valid base64.' };
  }
  const buf = Buffer.from(cleanBase64, 'base64');
  if (buf.byteLength < 24) {
    return { ok: false, error: 'Uploaded image is too small or empty.' };
  }
  const isPng =
    buf.byteLength >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  const isJpeg =
    buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isPng && !isJpeg && !isWebp) {
    return { ok: false, error: 'Unsupported or corrupted image file header.' };
  }
  const detectedMime: SupportedVisionImageMimeType = isPng
    ? 'image/png'
    : isJpeg
    ? 'image/jpeg'
    : 'image/webp';
  const dimensions = parseImageDimensionsFromBuffer(buf);
  return { ok: true, cleanBase64, bytes: buf.byteLength, detectedMime, dimensions };
}

export async function analyzeUploadedImageWithGeminiVision(options: {
  imageBase64: string;
  mimeType: SupportedVisionImageMimeType;
  fileName?: string;
  prompt?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<VisionImageAnalysisResult> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const hasTestOverride = Boolean(customVisionGenerateForTest);
  const { apiKey } = resolveGeminiApiKey();
  const fileName = options.fileName?.trim() || undefined;

  const validated = validateUploadedImageBinary(options.imageBase64, options.mimeType);
  if (!validated.ok) {
    return {
      ok: false,
      configured: Boolean(apiKey || hasTestOverride),
      attempted: false,
      succeeded: false,
      model: VISION_PRIMARY_MODEL,
      fallbackModel: VISION_FALLBACK_MODEL,
      latencyMs: Math.max(1, Date.now() - started),
      retriesAttempted: 0,
      ...(fileName ? { fileName } : {}),
      mimeType: options.mimeType,
      imageBytes: 0,
      code: 'INVALID_IMAGE',
      httpStatus: 400,
      error: validated.error,
      retryable: false,
      checkedAt,
      secretExposed: false,
    };
  }

  if (!apiKey && !hasTestOverride) {
    return {
      ok: false,
      configured: false,
      attempted: false,
      succeeded: false,
      model: VISION_PRIMARY_MODEL,
      fallbackModel: VISION_FALLBACK_MODEL,
      latencyMs: Math.max(1, Date.now() - started),
      retriesAttempted: 0,
      ...(fileName ? { fileName } : {}),
      mimeType: options.mimeType,
      imageBytes: validated.bytes,
      ...(validated.dimensions ? { imageDimensions: validated.dimensions } : {}),
      code: 'API_KEY_MISSING',
      httpStatus: 503,
      error:
        'GEMINI_API_KEY is not configured in server environment. Add it in Google AI Studio Settings > Secrets.',
      retryable: false,
      checkedAt,
      secretExposed: false,
    };
  }

  const ai = createVisionGeminiClient();
  const totalBudgetMs = Math.min(28_000, Math.max(250, options.timeoutMs ?? 20_000));
  const userFocus = options.prompt?.trim();
  const dimsHint = validated.dimensions
    ? `Image pixel dimensions: ${validated.dimensions.width}x${validated.dimensions.height}.`
    : '';
  const instructionText = [
    'You are ZENVORA AI Multimodal Visual Intelligence. Analyze this uploaded image with high spatial precision, factual truthfulness, and zero speculation.',
    dimsHint,
    userFocus
      ? `USER QUESTION / GOAL: "${userFocus}"`
      : 'TASK: Provide a comprehensive and truthful visual analysis of this image.',
    '',
    'STRICT ANTI-HALLUCINATION & FACTUAL ACCURACY RULES:',
    '1. IDENTITY & PERSONS: NEVER invent, assume, or guess a person\'s identity, name, occupation, or private personal data. If people are visible, describe only visible physical characteristics (e.g., clothing color, posture, position) without fabricating names or personal claims.',
    '2. GENUINE EVIDENCE ONLY: Describe ONLY what is directly, verifiably visible in the pixels. Do not hallucinate or guess unseen objects, brands, scenery, or backstory.',
    '3. READABLE TEXT: Transcribe readable text into visibleText exactly as written. If text is blurry or partly obscured, transcribe only legible letters and note the uncertainty.',
    '4. UNCERTAINTY REPORTING: If the image or any portion of it is blurry, low resolution, poorly lit, obstructed, or ambiguous, you MUST explicitly state this uncertainty in all language descriptions and in uncertaintyNote. Never fabricate precision when visual evidence is insufficient.',
    '5. DIRECT ANSWER: If the user provided a question or specific request above, directly and thoroughly answer that question in the gujarati, hindi, and english fields using strictly observed visual details.',
    '',
    'Identify clearly visible objects, banners, shapes, UI controls, or subjects in spatialObjects with their approximate normalized 0-1000 bounding box:',
    '  - x, y = top-left corner integer in 0..999 (0=left/top edge, 1000=right/bottom edge)',
    '  - width, height = positive integers where x + width <= 1000 and y + height <= 1000',
    'For partially occluded objects whose overall region is still visible (e.g. an object partly behind another), estimate its approximate visible bounding box and set uncertain=true.',
    'If an object position genuinely cannot be localized at all, set uncertain=true and bbox={x:0,y:0,width:0,height:0} (never invent unseen objects or fake exact detections).',
    'Provide all fields:',
    '- gujarati: Natural, accurate Gujarati (ગુજરાતી લિપિ) explanation including objects and their spatial layout (ડાબે/જમણે/ઉપર/નીચે/આગળ/પાછળ). Directly answer user focus if present.',
    '- hindi: Natural, accurate Hindi (हिन्दी देवनागरी) explanation including objects and their spatial layout (बाएँ/दाएँ/ऊपर/नीचे/आगे/पीछे). Directly answer user focus if present.',
    '- english: Clear, accurate English explanation including objects and relative spatial positions. Directly answer user focus if present.',
    '- detectedElements: Short list of visible objects, colors, UI elements, or scenes.',
    '- visibleText: Exact readable text seen in the image (or empty string if none).',
    '- spatialObjects: Array of detected objects with { label, confidence (0..1), uncertain (boolean), bbox: { x, y, width, height } }.',
    '- spatialRelations: Relative positions supported visually between detected spatialObjects labels using ONLY relation values "left", "right", "above", "below", "front", "behind", plus brief evidence. Include both 2D relations (left/right/above/below) and depth relations (front/behind) when visually supported.',
    '- uncertaintyNote: Empty string if clear, or brief note describing any occlusion or boundary uncertainty.',
    'Return strictly valid JSON matching the schema.',
  ]
    .filter(Boolean)
    .join('\n');

  let retriesAttempted = 0;

  const attemptModel = async (
    model: string,
    attemptBudgetMs: number
  ): Promise<VisionImageAnalysisResult> => {
    const controller = new AbortController();
    let rejectOnAbort: ((reason?: unknown) => void) | null = null;
    const abortPromise = new Promise<never>((_resolve, reject) => {
      rejectOnAbort = reject;
    });
    abortPromise.catch(() => undefined);

    const triggerAbort = (reason: unknown) => {
      if (!controller.signal.aborted) {
        controller.abort(reason);
      }
      rejectOnAbort?.(reason);
    };

    const onParentAbort = () => triggerAbort(options.signal?.reason);
    if (options.signal) {
      if (options.signal.aborted) {
        triggerAbort(options.signal.reason);
      } else {
        options.signal.addEventListener('abort', onParentAbort, { once: true });
      }
    }
    const timer = setTimeout(
      () =>
        triggerAbort(
          Object.assign(
            new Error(`Gemini Vision analysis timed out after ${attemptBudgetMs}ms for ${model}`),
            {
              code: 'VISION_TIMEOUT',
              status: 504,
            }
          )
        ),
      attemptBudgetMs
    );
    const attemptStart = Date.now();
    try {
      recordProviderCall('gemini');
      const res = await Promise.race([
        ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: validated.detectedMime || options.mimeType,
                    data: validated.cleanBase64,
                  },
                },
                { text: instructionText },
              ],
            },
          ],
          config: {
            thinkingConfig: {
              thinkingLevel:
                model === VISION_FALLBACK_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
            },
            abortSignal: controller.signal,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                gujarati: { type: Type.STRING },
                hindi: { type: Type.STRING },
                english: { type: Type.STRING },
                detectedElements: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                visibleText: { type: Type.STRING },
                spatialObjects: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      confidence: { type: Type.NUMBER },
                      uncertain: { type: Type.BOOLEAN },
                      bbox: {
                        type: Type.OBJECT,
                        properties: {
                          x: { type: Type.INTEGER },
                          y: { type: Type.INTEGER },
                          width: { type: Type.INTEGER },
                          height: { type: Type.INTEGER },
                        },
                        required: ['x', 'y', 'width', 'height'],
                      },
                    },
                    required: ['label', 'confidence', 'uncertain', 'bbox'],
                  },
                },
                spatialRelations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      subjectLabel: { type: Type.STRING },
                      relation: { type: Type.STRING },
                      targetLabel: { type: Type.STRING },
                      evidence: { type: Type.STRING },
                    },
                    required: ['subjectLabel', 'relation', 'targetLabel', 'evidence'],
                  },
                },
                uncertaintyNote: { type: Type.STRING },
              },
              required: [
                'gujarati',
                'hindi',
                'english',
                'detectedElements',
                'visibleText',
                'spatialObjects',
                'spatialRelations',
                'uncertaintyNote',
              ],
            },
          },
        }),
        abortPromise,
      ]);
      const latencyMs = Math.max(1, Date.now() - attemptStart);
      const usage = res.usageMetadata;
      recordProviderLatencyAndCost('gemini', {
        latencyMs,
        model,
        inputTokens: typeof usage?.promptTokenCount === 'number' ? usage.promptTokenCount : 0,
        outputTokens:
          typeof usage?.candidatesTokenCount === 'number' ? usage.candidatesTokenCount : 0,
      });

      const rawText = (res.text ?? '').trim();
      if (!rawText) {
        recordProviderFailure('gemini', {
          code: 'EMPTY_RESPONSE',
          message: 'Gemini Vision returned an empty response for uploaded image.',
          latencyMs,
        });
        throw Object.assign(new Error('Gemini Vision returned an empty response.'), {
          code: 'EMPTY_RESPONSE',
          status: 503,
          retryableOnFallback: true,
        });
      }

      const parsed = JSON.parse(rawText) as {
        gujarati?: string;
        hindi?: string;
        english?: string;
        detectedElements?: unknown[];
        visibleText?: string;
        spatialObjects?: unknown;
        spatialRelations?: unknown;
        uncertaintyNote?: unknown;
      };
      const descriptions: VisionMultilingualDescription = {
        gujarati: String(parsed.gujarati ?? '').trim(),
        hindi: String(parsed.hindi ?? '').trim(),
        english: String(parsed.english ?? '').trim(),
      };
      if (!descriptions.gujarati || !descriptions.hindi || !descriptions.english) {
        throw Object.assign(
          new Error('Gemini Vision response omitted one or more required language descriptions.'),
          {
            code: 'INCOMPLETE_VISION_RESPONSE',
            status: 502,
            retryableOnFallback: true,
          }
        );
      }

      const detectedElements = Array.isArray(parsed.detectedElements)
        ? parsed.detectedElements
            .map((item) => String(item ?? '').trim())
            .filter(Boolean)
            .slice(0, 20)
        : [];
      const visibleText = String(parsed.visibleText ?? '').trim();
      const normalizedSpatial = validateAndNormalizeSpatialOutput(parsed);

      recordProviderSuccess('gemini', latencyMs);
      return {
        ok: true,
        configured: true,
        attempted: true,
        succeeded: true,
        model,
        fallbackModel: VISION_FALLBACK_MODEL,
        latencyMs: Math.max(1, Date.now() - started),
        retriesAttempted,
        ...(fileName ? { fileName } : {}),
        mimeType: validated.detectedMime || options.mimeType,
        imageBytes: validated.bytes,
        ...(validated.dimensions ? { imageDimensions: validated.dimensions } : {}),
        descriptions,
        detectedElements,
        visibleText,
        spatialObjects: normalizedSpatial.spatialObjects,
        spatialRelations: normalizedSpatial.spatialRelations,
        ...(normalizedSpatial.spatialUncertaintyNote
          ? { spatialUncertaintyNote: normalizedSpatial.spatialUncertaintyNote }
          : {}),
        httpStatus: 200,
        retryable: false,
        timedOut: false,
        checkedAt,
        secretExposed: false,
      };
    } catch (err) {
      const classified = classifyVisionError(err);
      const latencyMs = Math.max(1, Date.now() - attemptStart);
      recordProviderFailure('gemini', {
        code: classified.code,
        message: classified.message,
        cooldownMs: classified.cooldownMs,
        latencyMs,
      });
      throw Object.assign(new Error(classified.message), {
        code: classified.code,
        httpStatus: classified.httpStatus,
        retryableOnFallback: classified.retryableOnFallback,
      });
    } finally {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onParentAbort);
      }
    }
  };

  try {
    return await attemptModel(VISION_PRIMARY_MODEL, Math.max(120, Math.floor(totalBudgetMs * 0.55)));
  } catch (primaryErr) {
    const retryable = (primaryErr as { retryableOnFallback?: boolean })?.retryableOnFallback;
    if (retryable && !options.signal?.aborted) {
      retriesAttempted = 1;
      await new Promise((resolve) => setTimeout(resolve, 100));
      const elapsed = Date.now() - started;
      const remaining = Math.max(120, totalBudgetMs - elapsed);
      try {
        return await attemptModel(VISION_FALLBACK_MODEL, remaining);
      } catch (fallbackErr) {
        const classified = classifyVisionError(fallbackErr);
        return {
          ok: false,
          configured: true,
          attempted: true,
          succeeded: false,
          model: VISION_FALLBACK_MODEL,
          fallbackModel: VISION_FALLBACK_MODEL,
          latencyMs: Math.max(1, Date.now() - started),
          retriesAttempted,
          ...(fileName ? { fileName } : {}),
          mimeType: options.mimeType,
          imageBytes: validated.bytes,
          ...(validated.dimensions ? { imageDimensions: validated.dimensions } : {}),
          code: classified.code,
          httpStatus: classified.httpStatus,
          error: classified.message,
          retryable: classified.retryableOnFallback,
          timedOut: classified.code === 'VISION_TIMEOUT',
          checkedAt,
          secretExposed: false,
        };
      }
    }
    const classified = classifyVisionError(primaryErr);
    return {
      ok: false,
      configured: classified.code !== 'API_KEY_MISSING',
      attempted: classified.code !== 'API_KEY_MISSING',
      succeeded: false,
      model: VISION_PRIMARY_MODEL,
      fallbackModel: VISION_FALLBACK_MODEL,
      latencyMs: Math.max(1, Date.now() - started),
      retriesAttempted,
      ...(fileName ? { fileName } : {}),
      mimeType: options.mimeType,
      imageBytes: validated.bytes,
      ...(validated.dimensions ? { imageDimensions: validated.dimensions } : {}),
      code: classified.code,
      httpStatus: classified.httpStatus,
      error: classified.message,
      retryable: classified.retryableOnFallback,
      timedOut: classified.code === 'VISION_TIMEOUT',
      checkedAt,
      secretExposed: false,
    };
  }
}

export function getVisionHealthStatus(
  probe?: VisionProbeResult,
  workspaceId?: string
): VisionHealthStatus {
  const { apiKey, keySource } = resolveGeminiApiKey();
  const configured = Boolean(apiKey);
  const inCooldown = isProviderInCooldown('gemini');
  const providerReport = getProviderStatusReport(Date.now(), workspaceId);
  const geminiState = providerReport.find((p) => p.provider === 'gemini');

  const verified = Boolean(probe ? probe.ok : geminiState?.verified);
  const available = Boolean(configured && !inCooldown && (!probe || probe.ok));
  const status: VisionHealthStatus['status'] = !configured
    ? 'unconfigured'
    : probe
      ? probe.ok
        ? 'available'
        : probe.code === 'GEMINI_RATE_LIMIT'
          ? 'blocked'
          : 'failed'
      : inCooldown
        ? 'blocked'
        : geminiState?.verified
          ? 'available'
          : geminiState?.lastErrorCode
            ? 'failed'
            : 'configured_unverified';

  const lastErrorCode = probe && !probe.ok ? probe.code : geminiState?.lastErrorCode;
  const lastErrorMessage = probe && !probe.ok ? probe.error : geminiState?.lastErrorMessage;
  const blockerReason = !configured
    ? 'GEMINI_API_KEY is not configured in server environment (process.env.GEMINI_API_KEY).'
    : probe && !probe.ok
      ? probe.error
      : inCooldown
        ? lastErrorMessage || 'Gemini Vision is in rate-limit/error cooldown.'
        : undefined;

  return {
    ok: true,
    visionReady: available && !blockerReason,
    configured,
    available,
    inCooldown,
    verified,
    status,
    keySource,
    primaryModel: VISION_PRIMARY_MODEL,
    fallbackModel: VISION_FALLBACK_MODEL,
    userAgentHeader: VISION_USER_AGENT_HEADER,
    ...(lastErrorCode ? { lastErrorCode } : {}),
    ...(lastErrorMessage ? { lastErrorMessage } : {}),
    ...(blockerReason ? { blockerReason } : {}),
    platformSecretSupport: {
      supported: true,
      envVarName: 'GEMINI_API_KEY',
      runtimeInjection:
        'Google AI Studio Secrets & Cloud Run Secrets automatically inject GEMINI_API_KEY into server process.env.GEMINI_API_KEY.',
      clientExposed: false,
      localDotEnvFallbackSupported: true,
      manualSetupSteps: [
        'In Google AI Studio, open Settings > Secrets (or Cloud Run -> Edit & Deploy -> Variables & Secrets).',
        'Create a secret named GEMINI_API_KEY containing your Google Gemini API key.',
        'Restart or redeploy the server so process.env.GEMINI_API_KEY is populated server-side.',
        'For local development outside AI Studio, add GEMINI_API_KEY="..." to the gitignored .env file in the project root.',
      ],
    },
    ...(probe ? { probe } : {}),
    checkedAt: new Date().toISOString(),
    secretExposed: false,
  };
}

function planNextActionFromDomGeometry(input: {
  goal: string;
  observation: ActionObservation;
  previousSteps: ActionStepTrace[];
  avoidSelectors?: Set<string>;
  preferredTerms?: string[];
}): VisionAnalysisOutput & { replanReason?: string } {
  const { goal, observation, previousSteps } = input;
  const expectations = parseGoalExpectations(goal);

  // Build set of already attempted or failed/no-diff selectors so continuous observation triggers real replanning
  const attemptedOrStalledSelectors = new Set<string>(input.avoidSelectors ?? []);
  const clickedTargets = new Set<string>();
  const filledSelectors = new Set<string>();
  let needsReplanFromLastCycle = false;
  let lastStallCause = '';

  for (const s of previousSteps) {
    if (
      s.plannedAction.type === 'click_selector' ||
      s.plannedAction.type === 'click_coords' ||
      s.plannedAction.type === 'navigate'
    ) {
      if (s.plannedAction.selector) attemptedOrStalledSelectors.add(s.plannedAction.selector);
      if (s.plannedAction.target) clickedTargets.add(s.plannedAction.target);
    }
    if (s.executed && s.plannedAction.type === 'fill' && s.plannedAction.selector) {
      filledSelectors.add(s.plannedAction.selector);
    }
  }

  const lastStep = previousSteps[previousSteps.length - 1];
  if (
    lastStep &&
    lastStep.plannedAction.type !== 'extract' &&
    lastStep.plannedAction.type !== 'done' &&
    (!lastStep.executed || !lastStep.screenChanged)
  ) {
    needsReplanFromLastCycle = true;
    lastStallCause = !lastStep.executed
      ? `Previous action failed (${lastStep.error || 'execution error'})`
      : `Previous ${lastStep.plannedAction.type} on "${lastStep.plannedAction.selector || lastStep.plannedAction.target}" produced no screen change`;
  }

  // Track multi-step progression: interaction/navigation -> optional extract -> verify
  const lastInteractiveStepIndex = [...previousSteps]
    .reverse()
    .findIndex(
      (s) =>
        s.executed &&
        s.screenChanged &&
        (s.plannedAction.type === 'click_selector' ||
          s.plannedAction.type === 'click_coords' ||
          s.plannedAction.type === 'navigate' ||
          s.plannedAction.type === 'fill')
    );
  const hasActionExecuted = lastInteractiveStepIndex !== -1;
  const interactiveIdx =
    lastInteractiveStepIndex === -1 ? -1 : previousSteps.length - 1 - lastInteractiveStepIndex;
  const hasExtractedAfterAction =
    interactiveIdx >= 0 &&
    previousSteps
      .slice(interactiveIdx + 1)
      .some((s) => s.executed && s.plannedAction.type === 'extract');

  const lowerText = observation.visibleTextExcerpt.toLowerCase();
  const matchedExpectations = expectations.expectedResultTerms.filter((t) => lowerText.includes(t));

  // If extraction was requested and we navigated/changed screen, run explicit extract on target screen first
  if (hasActionExecuted && expectations.wantsExtraction && !hasExtractedAfterAction) {
    return {
      screenSummary: `Navigated to "${observation.title}" (${observation.url}); preparing to extract requested information.`,
      goalAchieved: false,
      verificationEvidence: '',
      understoodSubgoal: `Extract structured page content and headings from ${observation.url}.`,
      nextAction: {
        type: 'extract',
        target: 'visible_page',
        reason: 'Extract headings and target information from navigated page before final verification.',
        confidence: 0.92,
        source: 'dom_geometry_planner',
      },
    };
  }

  if (
    hasActionExecuted &&
    (!expectations.wantsExtraction || hasExtractedAfterAction) &&
    (expectations.expectedResultTerms.length === 0 || matchedExpectations.length > 0)
  ) {
    return {
      screenSummary: `Observed changed post-action screen at "${observation.title}" (${observation.elements.length} interactive elements).`,
      goalAchieved: true,
      verificationEvidence:
        matchedExpectations.length > 0
          ? `Observed expected outcome keyword(s) [${matchedExpectations.join(', ')}] in post-action screen.`
          : `Screen DOM/text state updated cleanly after action execution.`,
      understoodSubgoal: 'Verify final screen state against user goal.',
      nextAction: {
        type: 'done',
        reason: 'Post-action screen verified target change and extracted details completed.',
        confidence: 0.92,
        source: 'dom_geometry_planner',
      },
    };
  }

  // Fill input (or search control) first if requested and not yet filled
  if (expectations.fillValue && expectations.fillTargetTerms.length > 0) {
    const inputCandidates = observation.elements
      .filter((el) => (el.tag === 'input' || el.tag === 'textarea') && !el.isSensitive && !filledSelectors.has(el.selector))
      .map((el) => ({
        el,
        score: scoreElementMatch(el, expectations.fillTargetTerms, 'input', {
          goal,
          avoidSelectors: attemptedOrStalledSelectors,
          preferredTerms: input.preferredTerms,
        }),
      }))
      .sort((a, b) => b.score - a.score);
    if (inputCandidates[0] && inputCandidates[0].score > 0) {
      const chosen = inputCandidates[0].el;
      return {
        screenSummary: `Identified input "${chosen.text || chosen.selector}" (${chosen.spatialZone ?? 'main_content'}) at (${chosen.bbox?.centerX ?? 0}, ${chosen.bbox?.centerY ?? 0}).`,
        goalAchieved: false,
        verificationEvidence: '',
        understoodSubgoal: `Fill "${chosen.text || chosen.selector}" with value${expectations.isSearch ? ' and submit search' : ''}.`,
        ...(needsReplanFromLastCycle ? { replanReason: `${lastStallCause}; replanned to fill input "${chosen.selector}".` } : {}),
        nextAction: {
          type: 'fill',
          selector: chosen.selector,
          target: chosen.text || chosen.selector,
          value: expectations.fillValue,
          submitEnter: expectations.isSearch,
          x: chosen.bbox?.centerX,
          y: chosen.bbox?.centerY,
          reason: `Matched input element (${chosen.selector}) in ${chosen.spatialZone ?? 'main_content'} with score ${inputCandidates[0].score}.`,
          confidence: 0.87,
          source: 'dom_geometry_planner',
        },
      };
    }
  }

  const preferCoordsInteraction = /\b(click(?:ing)?\s+(?:by\s+|using\s+|at\s+)?coordinates?|bounding[- ]?box\s+click|spatial\s+coords?)\b/i.test(
    goal
  );

  // Click target button or follow link if not yet completed
  if (!hasActionExecuted) {
    const preferTag: 'button' | 'a' = expectations.preferLink ? 'a' : 'button';
    const clickableCandidates = observation.elements
      .filter(
        (el) =>
          (el.tag === 'button' || el.role === 'button' || el.tag === 'a') &&
          !el.disabled &&
          !attemptedOrStalledSelectors.has(el.selector) &&
          !clickedTargets.has(el.text)
      )
      .map((el) => ({
        el,
        score: scoreElementMatch(
          el,
          expectations.targetButtonTerms.length > 0
            ? expectations.targetButtonTerms
            : ['action', 'test', 'run', 'start', 'open', 'learn more', 'more information'],
          preferTag,
          {
            goal,
            avoidSelectors: attemptedOrStalledSelectors,
            preferredTerms: input.preferredTerms,
          }
        ),
      }))
      .sort((a, b) => b.score - a.score);

    const hasExplicitClickIntent = /\b(click|press|tap|activate|toggle|submit|buy|purchase|checkout|follow|navigate|link)\b/i.test(
      goal
    );
    if (
      clickableCandidates.length > 0 &&
      (clickableCandidates[0].score > 0 ||
        (expectations.targetButtonTerms.length === 0 && hasExplicitClickIntent && clickableCandidates.length >= 1))
    ) {
      const chosen = clickableCandidates[0].el;
      const useCoordsAction =
        Boolean(chosen.bbox && chosen.bbox.centerX > 0 && chosen.bbox.centerY > 0) &&
        (preferCoordsInteraction || chosen.selector.includes(':nth-of-type('));

      return {
        screenSummary: `Identified interactive ${chosen.tag} "${chosen.text}" (${chosen.spatialZone ?? 'main_content'}${chosen.nearLabel ? `, near "${chosen.nearLabel}"` : ''}) at (${chosen.bbox?.centerX ?? 0}, ${chosen.bbox?.centerY ?? 0}).`,
        goalAchieved: false,
        verificationEvidence: '',
        understoodSubgoal: `${useCoordsAction ? 'Click coordinates' : 'Click'} ${chosen.tag === 'a' ? 'link' : 'element'} "${chosen.text || chosen.selector}" at (${chosen.bbox?.centerX ?? 0}, ${chosen.bbox?.centerY ?? 0}).`,
        ...(needsReplanFromLastCycle
          ? { replanReason: `${lastStallCause}; replanned to alternative ${chosen.tag} "${chosen.text || chosen.selector}" in ${chosen.spatialZone ?? 'viewport'}.` }
          : {}),
        nextAction: {
          type: useCoordsAction ? 'click_coords' : 'click_selector',
          selector: chosen.selector,
          target: chosen.text || chosen.href || chosen.selector,
          value: chosen.href,
          x: chosen.bbox?.centerX,
          y: chosen.bbox?.centerY,
          reason: `${needsReplanFromLastCycle ? 'Autonomous replan: ' : ''}Selected visible interactive ${chosen.tag} "${chosen.text}" in zone ${chosen.spatialZone ?? 'main_content'} via spatial bounding-box (${chosen.bbox?.centerX ?? 0},${chosen.bbox?.centerY ?? 0}) & label match.`,
          confidence: Math.min(0.95, 0.55 + clickableCandidates[0].score * 0.02),
          source: 'dom_geometry_planner',
        },
      };
    }

    // If previous cycle stalled/failed and no new interactive candidate is visible yet, scroll once to observe below-the-fold UI
    const alreadyScrolled = previousSteps.some((s) => s.plannedAction.type === 'scroll');
    if (needsReplanFromLastCycle && !alreadyScrolled) {
      return {
        screenSummary: `Autonomous replanning after stalled action: scrolling viewport to discover alternative controls.`,
        goalAchieved: false,
        verificationEvidence: '',
        understoodSubgoal: 'Scroll down and re-observe screen elements for alternative target.',
        replanReason: `${lastStallCause}; no alternative visible candidate matched, scrolling viewport.`,
        nextAction: {
          type: 'scroll',
          target: 'window_scroll_down',
          reason: 'Autonomous replan: scroll down to expose below-the-fold interactive controls.',
          confidence: 0.78,
          source: 'dom_geometry_planner',
        },
      };
    }
  }

  return {
    screenSummary: `Observed "${observation.title}" with ${observation.elements.length} interactive UI elements.`,
    goalAchieved: hasActionExecuted,
    verificationEvidence: hasActionExecuted
      ? 'Action executed and screen updated.'
      : 'No remaining matching interactive actions found on current viewport.',
    understoodSubgoal: 'Finish observation cycle and evaluate final state.',
    ...(needsReplanFromLastCycle ? { replanReason: `${lastStallCause}; exhausted alternative candidates cleanly.` } : {}),
    nextAction: {
      type: previousSteps.length === 0 ? 'extract' : 'done',
      reason:
        previousSteps.length === 0
          ? 'No explicit target matched yet; extract visible screen state.'
          : 'Complete closed loop verification.',
      confidence: 0.72,
      source: 'dom_geometry_planner',
    },
  };
}

async function captureRealObservation(params: {
  page: Page;
  observationIndex: number;
  phase: ActionObservation['phase'];
  securityEvents: BrowserSecurityEvent[];
}): Promise<{ observation: ActionObservation; screenshot: BrowserScreenshot; base64Png: string }> {
  const { page, observationIndex, phase, securityEvents } = params;
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };

  const domData = await page.evaluate((vp) => {
    const title = (document.title || '').trim();
    const visibleText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
    const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
    const hasCaptcha = Boolean(
      document.querySelector(
        '.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="recaptcha"], iframe[src*="hcaptcha"]'
      )
    );
    const hasPaywall = Boolean(
      document.querySelector('[class*="paywall"], [id*="paywall"], [data-paywall]')
    );

    const rawElements: ActionUiElement[] = [];
    const nodes = Array.from(
      document.querySelectorAll('button, a[href], input, textarea, select, [role="button"]')
    ).slice(0, 45);

    let idx = 0;
    for (const node of nodes) {
      const el = node as HTMLElement;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;

      const tag = el.tagName.toLowerCase();
      const id = el.id ? el.id.trim() : undefined;
      const testId = el.getAttribute('data-testid') || undefined;
      const nameAttr = el.getAttribute('name') || undefined;
      const ariaLabel = el.getAttribute('aria-label') || undefined;
      const placeholder = el.getAttribute('placeholder') || undefined;
      const typeAttr = (el.getAttribute('type') || '').toLowerCase();
      const disabled =
        Boolean((el as HTMLButtonElement).disabled) || el.getAttribute('aria-disabled') === 'true';

      const isSensitive =
        typeAttr === 'password' ||
        /password|secret|token|card|cvv/i.test(`${id ?? ''} ${nameAttr ?? ''} ${ariaLabel ?? ''} ${placeholder ?? ''}`);

      let selector = tag;
      if (id && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(id)) {
        selector = `#${id}`;
      } else if (testId) {
        selector = `[data-testid="${testId.replace(/"/g, '')}"]`;
      } else if (nameAttr) {
        selector = `${tag}[name="${nameAttr.replace(/"/g, '')}"]`;
      } else if (ariaLabel) {
        selector = `${tag}[aria-label="${ariaLabel.replace(/"/g, '')}"]`;
      } else {
        const siblings = Array.from(el.parentElement?.children ?? []).filter(
          (c) => c.tagName.toLowerCase() === tag
        );
        const nth = siblings.indexOf(el) + 1;
        selector = siblings.length > 1 ? `${tag}:nth-of-type(${nth})` : tag;
      }

      // Spatial context: associated <label>, closest heading, or nearest preceding sibling text
      let nearLabel: string | undefined;
      if (id) {
        const explicitLabel = document.querySelector(`label[for="${id.replace(/"/g, '')}"]`);
        if (explicitLabel?.textContent?.trim()) {
          nearLabel = explicitLabel.textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
        }
      }
      if (!nearLabel) {
        const parentContainer = el.closest('form, section, article, .card, div');
        const headingOrLabel = parentContainer?.querySelector('h1, h2, h3, h4, label, legend');
        const candidateText = headingOrLabel?.textContent?.replace(/\s+/g, ' ').trim();
        if (candidateText && candidateText !== (el.innerText || '').trim()) {
          nearLabel = candidateText.slice(0, 80);
        }
      }

      const rawText = (
        el.innerText ||
        (el as HTMLInputElement).value ||
        ariaLabel ||
        placeholder ||
        id ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100);

      let spatialZone: ActionSpatialZone = 'main_content';
      if (el.closest('nav')) {
        spatialZone = 'top_nav';
      } else if (el.closest('header')) {
        spatialZone = 'header';
      } else if (el.closest('footer')) {
        spatialZone = 'footer';
      } else if (el.closest('aside')) {
        spatialZone = rect.x + rect.width / 2 > vp.width * 0.5 ? 'sidebar_right' : 'sidebar_left';
      } else if (!el.closest('main')) {
        if (rect.y < Math.min(90, vp.height * 0.12)) spatialZone = 'top_nav';
        else if (rect.y < vp.height * 0.22) spatialZone = 'header';
        else if (rect.y > vp.height * 0.85) spatialZone = 'footer';
      }

      rawElements.push({
        index: idx++,
        tag,
        role: el.getAttribute('role') || undefined,
        id,
        text: isSensitive ? '[sensitive input redacted]' : rawText || selector,
        ariaLabel,
        placeholder,
        href: tag === 'a' ? (el as HTMLAnchorElement).href : undefined,
        selector,
        disabled,
        isSensitive,
        spatialZone,
        ...(nearLabel ? { nearLabel } : {}),
        bbox: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          centerX: Math.round(rect.x + rect.width / 2),
          centerY: Math.round(rect.y + rect.height / 2),
        },
      });
    }

    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 12);

    const ocrTextBlocks: ActionOcrTextBlock[] = [];
    const seenOcr = new Set<string>();
    const textNodes = Array.from(
      document.querySelectorAll('h1, h2, h3, h4, p, label, button, a, [role="status"], [id*="status"], [id*="result"]')
    ).slice(0, 40);
    for (const tn of textNodes) {
      const style = window.getComputedStyle(tn);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = tn.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const txt = ((tn as HTMLElement).innerText || tn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!txt || seenOcr.has(txt)) continue;
      seenOcr.add(txt);
      let blockZone: ActionSpatialZone = 'main_content';
      if (tn.closest('nav')) {
        blockZone = 'top_nav';
      } else if (tn.closest('header')) {
        blockZone = 'header';
      } else if (tn.closest('footer')) {
        blockZone = 'footer';
      } else if (tn.closest('aside')) {
        blockZone = rect.x + rect.width / 2 > vp.width * 0.5 ? 'sidebar_right' : 'sidebar_left';
      } else if (!tn.closest('main')) {
        if (rect.y < Math.min(90, vp.height * 0.12)) blockZone = 'top_nav';
        else if (rect.y < vp.height * 0.22) blockZone = 'header';
        else if (rect.y > vp.height * 0.85) blockZone = 'footer';
      }
      ocrTextBlocks.push({
        text: txt,
        tag: tn.tagName.toLowerCase(),
        zone: blockZone,
        y: Math.round(rect.y),
      });
    }

    return {
      title,
      headings,
      ocrTextBlocks: ocrTextBlocks.slice(0, 24),
      visibleText: visibleText.slice(0, 4000),
      hasPasswordInput,
      hasCaptcha,
      hasPaywall,
      elements: rawElements,
    };
  }, viewport);

  // Mask sensitive inputs visually before taking genuine Playwright PNG screenshot
  const redactedCount = await page.evaluate(() => {
    const inputs = Array.from(
      document.querySelectorAll('input[type="password"], input[autocomplete*="cc-"], [data-sensitive]')
    ) as HTMLInputElement[];
    let count = 0;
    for (const inp of inputs) {
      inp.setAttribute('data-zenvora-blur', inp.style.filter || '');
      inp.style.filter = 'blur(8px)';
      count += 1;
    }
    return count;
  });

  let pngBuffer: Buffer;
  try {
    pngBuffer = await page.screenshot({ type: 'png', fullPage: false });
  } finally {
    await page
      .evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('[data-zenvora-blur]')) as HTMLInputElement[];
        for (const inp of inputs) {
          inp.style.filter = inp.getAttribute('data-zenvora-blur') || '';
          inp.removeAttribute('data-zenvora-blur');
        }
      })
      .catch(() => undefined);
  }

  if (redactedCount > 0) {
    securityEvents.push(
      makeSecurityEvent(
        'secret_redacted',
        `Blurred ${redactedCount} sensitive field(s) before screenshot capture.`,
        page.url()
      )
    );
  }

  const sanitizedText = redactSecrets(domData.visibleText);
  const sanitizedTitle = redactSecrets(domData.title) || getDomainFromUrl(page.url());
  const sanitizedOcrBlocks = (domData.ocrTextBlocks ?? []).map((b) => ({
    ...b,
    text: redactSecrets(b.text),
  }));

  const zoneCounts = domData.elements.reduce<Record<string, number>>((acc, el) => {
    const z = el.spatialZone || 'main_content';
    acc[z] = (acc[z] || 0) + 1;
    return acc;
  }, {});
  const spatialSummary = `Viewport ${viewport.width}x${viewport.height}: ${domData.elements.length} UI element(s) [${Object.entries(zoneCounts)
    .map(([k, v]) => `${k}:${v}`)
    .join(', ') || 'none'}], ${sanitizedOcrBlocks.length} visible text block(s).`;

  const base64Png = pngBuffer.toString('base64');
  const dataUrl = `data:image/png;base64,${base64Png}`;
  const observedAt = new Date().toISOString();

  const observation: ActionObservation = {
    observationIndex,
    phase,
    url: page.url(),
    title: sanitizedTitle,
    screenshotDataUrl: dataUrl,
    screenshotMimeType: 'image/png',
    screenshotBytes: pngBuffer.byteLength,
    viewport,
    visibleTextExcerpt: sanitizedText,
    ocrTextBlocks: sanitizedOcrBlocks,
    spatialSummary,
    elements: domData.elements,
    elementCount: domData.elements.length,
    visionUsed: false,
    visionSource: 'dom_geometry_fallback',
    detectedSummary: `${phase} screenshot captured (${pngBuffer.byteLength} bytes PNG, ${domData.elements.length} visible UI elements).`,
    headings: domData.headings,
    hasPasswordInput: domData.hasPasswordInput,
    hasCaptcha: domData.hasCaptcha,
    hasPaywall: domData.hasPaywall,
    observedAt,
  };

  const screenshot: BrowserScreenshot = {
    id: makeId('actshot'),
    url: page.url(),
    title: sanitizedTitle,
    dataUrl,
    capturedAt: observedAt,
    redactedFields: redactedCount,
  };

  return { observation, screenshot, base64Png };
}

function summarizeDomDiff(before: ActionObservation, after: ActionObservation): {
  screenChanged: boolean;
  domDiffSummary: string;
} {
  const urlChanged = before.url !== after.url;
  const titleChanged = before.title !== after.title;
  const textChanged = before.visibleTextExcerpt !== after.visibleTextExcerpt;
  const screenshotChanged = before.screenshotBytes !== after.screenshotBytes || before.screenshotDataUrl !== after.screenshotDataUrl;
  const elementChanged =
    before.elementCount !== after.elementCount ||
    before.elements.map((e) => `${e.selector}:${e.text}`).join('|') !==
      after.elements.map((e) => `${e.selector}:${e.text}`).join('|');

  const changes: string[] = [];
  if (urlChanged) changes.push(`URL changed (${before.url} -> ${after.url})`);
  if (titleChanged) changes.push(`Title changed ("${before.title}" -> "${after.title}")`);
  if (textChanged) changes.push('Visible page text updated');
  if (elementChanged) changes.push(`UI elements changed (${before.elementCount} -> ${after.elementCount})`);
  if (screenshotChanged && changes.length === 0) changes.push('Screenshot pixels updated');

  return {
    screenChanged: urlChanged || titleChanged || textChanged || elementChanged || screenshotChanged,
    domDiffSummary: changes.length > 0 ? changes.join('; ') : 'No visible screen change detected.',
  };
}

export async function runActionAgentMission(options: ActionAgentOptions): Promise<ActionAgentReport> {
  const startedMs = Date.now();
  const language: LanguageCode = options.language ?? 'en';
  const rawGoal = (options.goal || '').trim();
  const goal = rawGoal
    .replace(/^Goal:\s*/i, '')
    .split(/\r?\nStep\s+\d+:/i)[0]
    .trim();
  const maxCycles = Math.min(8, Math.max(1, options.maxCycles ?? 5));
  const stepTimeoutMs = Math.min(15_000, Math.max(1_500, options.stepTimeoutMs ?? 6_000));
  const securityEvents: BrowserSecurityEvent[] = [];
  const observations: ActionObservation[] = [];
  const steps: ActionStepTrace[] = [];
  const screenshots: BrowserScreenshot[] = [];

  const targetUrl = options.startUrl?.trim() || extractExplicitUrls(rawGoal)[0] || '';
  if (!targetUrl) {
    const reason = 'No valid target http(s) URL was provided for visual browser action execution.';
    return {
      ok: false,
      agentCode: 'ZENVORA-ACTION-01',
      executionStatus: 'failed',
      goal,
      language,
      startUrl: '',
      finalUrl: '',
      finalTitle: '',
      closedLoopCycles: 0,
      retriesAttempted: 0,
      observations,
      steps,
      screenshots,
      securityEvents,
      verification: {
        passed: false,
        verdict: 'FAIL',
        summary: reason,
        expectedCondition: goal,
        observedOutcome: 'No browser session launched.',
        evidenceChecks: [],
        failures: [reason],
      },
      improvementNotes: ['Provide an explicit https:// URL or target webpage to observe and interact with.'],
      visionCapability: {
        configured: isProviderConfigured('gemini'),
        attempted: false,
        succeeded: false,
        blockerReason: reason,
      },
      blocked: false,
      failureReason: reason,
      durationMs: Math.max(1, Date.now() - startedMs),
      completedAt: new Date().toISOString(),
    };
  }

  const urlCheck = await validateBrowserUrl(targetUrl, {
    allowedDomains: options.allowedDomains,
    blockedDomains: options.blockedDomains,
    allowLoopbackForTest: options.allowLoopbackForTest,
  });

  if (!urlCheck.ok || !urlCheck.url) {
    const reason = urlCheck.reason || `Target URL "${targetUrl}" blocked by security policy.`;
    securityEvents.push(makeSecurityEvent(urlCheck.securityType ?? 'ssrf_blocked', reason, targetUrl));
    return {
      ok: false,
      agentCode: 'ZENVORA-ACTION-01',
      executionStatus: 'blocked',
      goal,
      language,
      startUrl: targetUrl,
      finalUrl: targetUrl,
      finalTitle: '',
      closedLoopCycles: 0,
      retriesAttempted: 0,
      observations,
      steps,
      screenshots,
      securityEvents,
      verification: {
        passed: false,
        verdict: 'FAIL',
        summary: reason,
        expectedCondition: goal,
        observedOutcome: 'Navigation blocked before browser launch.',
        evidenceChecks: ['SSRF / domain policy validated target URL'],
        failures: [reason],
      },
      improvementNotes: ['Restrict action tasks to authorized public http(s) endpoints or explicitly permitted domains.'],
      visionCapability: {
        configured: isProviderConfigured('gemini'),
        attempted: false,
        succeeded: false,
      },
      blocked: true,
      failureReason: reason,
      durationMs: Math.max(1, Date.now() - startedMs),
      completedAt: new Date().toISOString(),
    };
  }

  const geminiConfigured =
    isProviderConfigured('gemini') ||
    Boolean(options.visionAnalyzerForTest) ||
    Boolean(customVisionGenerateForTest);
  const geminiInCooldown =
    geminiConfigured &&
    !options.visionAnalyzerForTest &&
    !customVisionGenerateForTest &&
    isProviderInCooldown('gemini');
  let visionAttempted = false;
  let visionSucceeded = false;
  let visionModelUsed: string | undefined;
  let visionBlockerReason: string | undefined = !geminiConfigured
    ? 'GEMINI_API_KEY is not configured in server environment — multimodal vision AI is unavailable; running real Playwright PNG screenshots + live DOM bounding-box geometry planner.'
    : geminiInCooldown
      ? 'Gemini Vision is temporarily in cooldown after an earlier API error/rate limit; running real Playwright PNG screenshots + live DOM bounding-box geometry planner.'
      : undefined;
  let retriesAttempted = 0;
  let extractedInfo: ActionExtractedInfo | undefined;
  const missionDeadlineMs = startedMs + Math.min(75_000, stepTimeoutMs * (maxCycles + 3));

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

  try {
    const executablePath = findChromiumExecutable();
    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    });
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      acceptDownloads: false,
      userAgent: 'ZENVORA-ActionAgent/1.0',
    });
    const page = await context.newPage();

    // Enforce SSRF & domain guards on every sub-request inside Chromium
    await page.route('**/*', async (route: Route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
        await route.continue();
        return;
      }
      if (ACTION_DOWNLOAD_BLOCK_REGEX.test(reqUrl)) {
        securityEvents.push(makeSecurityEvent('download_blocked', `Blocked download target: ${reqUrl}`, reqUrl));
        await route.abort('blockedbyclient');
        return;
      }
      const check = await validateBrowserUrl(reqUrl, {
        allowedDomains: options.allowedDomains,
        blockedDomains: options.blockedDomains,
        allowLoopbackForTest: options.allowLoopbackForTest,
      });
      if (!check.ok) {
        securityEvents.push(
          makeSecurityEvent(check.securityType ?? 'domain_blocked', check.reason || 'Blocked navigation', reqUrl)
        );
        await route.abort('blockedbyclient');
        return;
      }
      try {
        const parsed = new URL(reqUrl);
        if (!options.allowLoopbackForTest && !net.isIP(parsed.hostname)) {
          const resolved = await dns.lookup(parsed.hostname, { all: true }).catch(() => []);
          if (resolved.some((r) => isPrivateOrReservedIp(r.address))) {
            securityEvents.push(makeSecurityEvent('ssrf_blocked', `DNS resolved to private IP for ${reqUrl}`, reqUrl));
            await route.abort('blockedbyclient');
            return;
          }
        }
      } catch {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });

    // Navigate to validated initial URL with bounded retry on transient timeout/network jitter
    let navErr: unknown = null;
    let navTimedOut = false;
    for (let navAttempt = 0; navAttempt < 2; navAttempt++) {
      if (options.signal?.aborted) {
        throw new Error('Action Agent aborted by cancellation signal.');
      }
      try {
        await page.goto(urlCheck.url, { waitUntil: 'domcontentloaded', timeout: stepTimeoutMs });
        await page.waitForLoadState('load', { timeout: 2500 }).catch(() => undefined);
        navErr = null;
        break;
      } catch (err) {
        navErr = err;
        const msg = err instanceof Error ? err.message : '';
        if (err instanceof Error && (err.name === 'TimeoutError' || /timeout|timed out/i.test(msg))) {
          navTimedOut = true;
        }
        const hasPolicyBlock = securityEvents.some(
          (e) => e.type === 'domain_blocked' || e.type === 'ssrf_blocked' || e.type === 'download_blocked'
        );
        if (hasPolicyBlock || navAttempt >= 1) {
          break;
        }
        retriesAttempted += 1;
        await page.goto('about:blank', { timeout: 1000 }).catch(() => undefined);
        await page.waitForTimeout(200);
      }
    }
    if (navErr) {
      if (navTimedOut && navErr instanceof Error) {
        Object.assign(navErr, { code: 'ACTION_TIMEOUT' });
      }
      throw navErr;
    }

    // Cycle 0: OBSERVE initial live screenshot
    let currentCap = await captureRealObservation({
      page,
      observationIndex: 0,
      phase: 'initial',
      securityEvents,
    });
    observations.push(currentCap.observation);
    screenshots.push(currentCap.screenshot);

    // Access barrier guard (login / CAPTCHA / paywall)
    const initialBarrier = detectAccessBarrier({
      url: currentCap.observation.url,
      title: currentCap.observation.title,
      text: currentCap.observation.visibleTextExcerpt,
      hasCaptcha: currentCap.observation.hasCaptcha,
      hasPasswordInput: currentCap.observation.hasPasswordInput,
      hasPaywall: currentCap.observation.hasPaywall,
    });

    if (initialBarrier.blocked) {
      const barrierReason =
        initialBarrier.reason ||
        `Blocked safely at ${initialBarrier.barrierType || 'access protection'}.`;
      securityEvents.push(
        makeSecurityEvent('protection_detected', barrierReason, currentCap.observation.url)
      );
      return {
        ok: false,
        agentCode: 'ZENVORA-ACTION-01',
        executionStatus: 'blocked',
        goal,
        language,
        startUrl: urlCheck.url,
        finalUrl: currentCap.observation.url,
        finalTitle: currentCap.observation.title,
        closedLoopCycles: 1,
        retriesAttempted,
        observations,
        steps,
        screenshots,
        securityEvents,
        verification: {
          passed: false,
          verdict: 'FAIL',
          summary: barrierReason,
          expectedCondition: goal,
          observedOutcome: `Stopped safely at ${initialBarrier.barrierType}.`,
          evidenceChecks: ['Real browser screenshot captured', `Detected ${initialBarrier.barrierType}`],
          failures: [barrierReason],
        },
        improvementNotes: ['Complete login/CAPTCHA verification manually before resuming automation.'],
        visionCapability: {
          configured: geminiConfigured,
          attempted: false,
          succeeded: false,
          blockerReason: visionBlockerReason,
        },
        blockerNotice: visionBlockerReason,
        blocked: true,
        failureReason: barrierReason,
        durationMs: Math.max(1, Date.now() - startedMs),
        completedAt: new Date().toISOString(),
      };
    }

    // Recall prior SQLite Experience Memory + Hybrid RAG + Knowledge Graph for target URL & goal
    const experienceContext = recallActionExperienceBridge({
      workspaceId: options.workspaceId,
      targetUrl: urlCheck.url,
      goal,
    });
    const failedSelectorsInMission = new Set<string>(experienceContext.avoidSelectors);

    let finalVerification: ActionVerificationResult = {
      passed: false,
      verdict: 'FAIL',
      summary: 'Closed loop ended without verifying target outcome.',
      expectedCondition: goal,
      observedOutcome: currentCap.observation.visibleTextExcerpt.slice(0, 300),
      evidenceChecks: [],
      failures: [],
    };
    const improvementNotes: string[] = [];
    if (experienceContext.summary.recalledCount > 0) {
      improvementNotes.push(
        `Experience Bridge recalled ${experienceContext.summary.recalledCount} SQLite record(s) (memories=${experienceContext.summary.memoryHits}, rag=${experienceContext.summary.ragHits}, kg=${experienceContext.summary.kgHits}).`
      );
    }

    // Closed-loop OBSERVE -> UNDERSTAND -> PLAN -> ACT -> OBSERVE AGAIN -> VERIFY -> IMPROVE
    for (let cycle = 1; cycle <= maxCycles; cycle++) {
      if (options.signal?.aborted) {
        throw new Error('Action Agent aborted by cancellation signal.');
      }
      if (Date.now() > missionDeadlineMs) {
        throw Object.assign(new Error(`Action Agent exceeded mission timeout deadline (${missionDeadlineMs - startedMs}ms).`), {
          code: 'ACTION_TIMEOUT',
        });
      }

      const cycleStart = Date.now();
      const stagesExecuted: ActionAgentLoopStage[] = ['OBSERVE', 'UNDERSTAND', 'PLAN'];
      let analysis: (VisionAnalysisOutput & { replanReason?: string }) | null = null;

      if (
        options.visionAnalyzerForTest ||
        customVisionGenerateForTest ||
        (isProviderConfigured('gemini') && !isProviderInCooldown('gemini'))
      ) {
        visionAttempted = true;
        try {
          const analyzer = options.visionAnalyzerForTest ?? analyzeWithGeminiVision;
          analysis = await analyzer({
            goal,
            screenshotBase64: currentCap.base64Png,
            mimeType: 'image/png',
            url: currentCap.observation.url,
            title: currentCap.observation.title,
            visibleTextExcerpt: currentCap.observation.visibleTextExcerpt,
            elements: currentCap.observation.elements,
            previousSteps: steps,
            cycleNumber: cycle,
            priorExperienceHints: experienceContext.summary.notes,
            failedSelectors: Array.from(failedSelectorsInMission),
          });
          visionSucceeded = true;
          visionModelUsed = analysis.modelUsed || 'gemini-4-hydrogen';
          currentCap.observation.visionUsed = true;
          currentCap.observation.visionSource = 'gemini_vision';
          currentCap.observation.visionModel = visionModelUsed;
          currentCap.observation.detectedSummary = analysis.screenSummary;
        } catch (visErr) {
          const msg = visErr instanceof Error ? visErr.message : 'Vision model error';
          visionBlockerReason = `Vision AI error (${msg}); switched cleanly to live DOM bounding-box geometry planner.`;
          currentCap.observation.visionError = msg;
        }
      }

      if (!analysis) {
        analysis = planNextActionFromDomGeometry({
          goal,
          observation: currentCap.observation,
          previousSteps: steps,
          avoidSelectors: failedSelectorsInMission,
          preferredTerms: experienceContext.preferredTerms,
        });
        currentCap.observation.detectedSummary = analysis.screenSummary;
      }

      const lastTrace = steps[steps.length - 1];
      const isReplannedCycle =
        Boolean(analysis.replanReason) ||
        Boolean(
          lastTrace &&
            lastTrace.plannedAction.type !== 'extract' &&
            lastTrace.plannedAction.type !== 'done' &&
            (!lastTrace.executed || !lastTrace.screenChanged)
        );
      const cycleReplanReason =
        analysis.replanReason ||
        (isReplannedCycle
          ? `Replanned after Cycle ${lastTrace?.cycleNumber} (${lastTrace?.error || 'no screen change'})`
          : undefined);

      // If goal verified complete on current observation, perform VERIFY + IMPROVE and exit loop
      if (analysis.goalAchieved || analysis.nextAction.type === 'done') {
        stagesExecuted.push('VERIFY', 'IMPROVE');
        const expectations = parseGoalExpectations(goal);
        const lowerNow = currentCap.observation.visibleTextExcerpt.toLowerCase();
        const hadAnyChange = steps.some((s) => s.executed && s.screenChanged);
        const matchedExpects = expectations.expectedResultTerms.filter((t) => lowerNow.includes(t));
        const hasRealVerificationEvidence =
          expectations.expectedResultTerms.length > 0
            ? matchedExpects.length > 0
            : (hadAnyChange && (lowerNow.includes('success') || lowerNow.includes('confirmed') || lowerNow.includes('complete') || lowerNow.includes('result') || lowerNow.length > 100));

        finalVerification = {
          passed: hasRealVerificationEvidence && analysis.goalAchieved,
          verdict: hasRealVerificationEvidence && analysis.goalAchieved ? 'PASS' : 'FAIL',
          summary:
            analysis.verificationEvidence ||
            (hasRealVerificationEvidence
              ? 'Post-action screenshot and DOM observation verified goal completion.'
              : 'Could not confirm expected outcome on live screen.'),
          expectedCondition: goal,
          observedOutcome: currentCap.observation.visibleTextExcerpt.slice(0, 400),
          evidenceChecks: [
            `Captured ${screenshots.length} genuine Playwright PNG screenshot(s).`,
            `Executed ${steps.filter((s) => s.executed).length} UI action cycle(s).`,
            ...(matchedExpects.length > 0
              ? [`Verified visible outcome keywords: ${matchedExpects.join(', ')}`]
              : []),
          ],
          failures: hasRealVerificationEvidence
            ? []
            : ['Target change could not be independently confirmed on the final screen.'],
        };

        improvementNotes.push(
          visionSucceeded
            ? `Multimodal vision (${visionModelUsed}) verified UI state in ${cycle} closed-loop cycle(s).`
            : `Completed via real Playwright PNG screenshots + live DOM geometry (${visionBlockerReason || 'vision fallback'}).`
        );
        break;
      }

      // Safety gate check before ACT (only blocks consequential/destructive/payment/submit actions unless confirmed)
      const planned = analysis.nextAction;
      const legacyActionType =
        planned.type === 'navigate'
          ? 'open_url'
          : planned.type === 'click_selector' || planned.type === 'click_coords'
            ? 'click'
            : planned.type === 'fill'
              ? 'fill'
              : planned.type === 'scroll'
                ? 'scroll'
                : 'extract';
      const safetyCheck = classifyConsequentialAction({
        type: legacyActionType,
        target: `${planned.target || ''} ${planned.selector || ''} ${planned.reason}`,
        value: planned.value,
      });

      if (safetyCheck.requiresApproval && !options.confirmed) {
        steps.push({
          cycleNumber: cycle,
          stagesExecuted,
          understoodSubgoal: analysis.understoodSubgoal,
          plannedAction: planned,
          requiresConfirmation: true,
          executed: false,
          status: 'waiting_for_approval',
          beforeUrl: currentCap.observation.url,
          afterUrl: currentCap.observation.url,
          screenChanged: false,
          domDiffSummary: 'Paused cleanly prior to sensitive action pending explicit confirmation.',
          durationMs: Date.now() - cycleStart,
          timestamp: new Date().toISOString(),
        });
        return {
          ok: false,
          agentCode: 'ZENVORA-ACTION-01',
          executionStatus: 'waiting_for_approval',
          goal,
          language,
          startUrl: urlCheck.url,
          finalUrl: currentCap.observation.url,
          finalTitle: currentCap.observation.title,
          closedLoopCycles: cycle,
          retriesAttempted,
          observations,
          steps,
          screenshots,
          extractedInfo,
          securityEvents,
          verification: {
            passed: false,
            verdict: 'FAIL',
            summary: safetyCheck.reason || 'Explicit user confirmation required before executing action.',
            expectedCondition: goal,
            observedOutcome: 'Paused before consequential action.',
            evidenceChecks: ['Consequential action safety gate triggered cleanly'],
            failures: [safetyCheck.reason || 'Confirmation required.'],
          },
          improvementNotes: ['Re-run with explicit user confirmation if this external mutation is intended.'],
          visionCapability: {
            configured: geminiConfigured,
            attempted: visionAttempted,
            succeeded: visionSucceeded,
            model: visionModelUsed,
            blockerReason: visionBlockerReason,
          },
          blockerNotice: visionBlockerReason,
          requiresApproval: true,
          approvalReason: safetyCheck.reason,
          durationMs: Math.max(1, Date.now() - startedMs),
          completedAt: new Date().toISOString(),
        };
      }

      // ACT phase
      stagesExecuted.push('ACT');
      const beforeObs = currentCap.observation;
      let actionErrMsg: string | undefined;
      let recoveryAttempted = false;
      let recoveryNote: string | undefined;

      try {
        if (planned.type === 'click_selector' && planned.selector) {
          const locator = page.locator(planned.selector).first();
          await locator.click({ timeout: stepTimeoutMs });
          await page.waitForLoadState('domcontentloaded', { timeout: Math.min(5_000, stepTimeoutMs) }).catch(() => undefined);
          await page.waitForLoadState('load', { timeout: 2_000 }).catch(() => undefined);
        } else if (
          planned.type === 'click_coords' &&
          typeof planned.x === 'number' &&
          typeof planned.y === 'number'
        ) {
          await page.mouse.click(planned.x, planned.y);
          await page.waitForLoadState('domcontentloaded', { timeout: Math.min(5_000, stepTimeoutMs) }).catch(() => undefined);
        } else if (planned.type === 'fill' && planned.selector && typeof planned.value === 'string') {
          const inp = page.locator(planned.selector).first();
          await inp.fill(planned.value, { timeout: stepTimeoutMs });
          if (planned.submitEnter) {
            await inp.press('Enter', { timeout: Math.min(3_000, stepTimeoutMs) }).catch(() => undefined);
            await page.waitForLoadState('domcontentloaded', { timeout: Math.min(4_000, stepTimeoutMs) }).catch(() => undefined);
          }
        } else if (planned.type === 'scroll') {
          await page.evaluate(() => window.scrollBy(0, 500));
        } else if (planned.type === 'navigate' && planned.target) {
          const navCheck = await validateBrowserUrl(planned.target, {
            allowedDomains: options.allowedDomains,
            blockedDomains: options.blockedDomains,
            allowLoopbackForTest: options.allowLoopbackForTest,
          });
          if (!navCheck.ok || !navCheck.url) {
            throw new Error(navCheck.reason || 'Navigation URL blocked by security policy.');
          }
          await page.goto(navCheck.url, { waitUntil: 'domcontentloaded', timeout: stepTimeoutMs });
          await page.waitForLoadState('load', { timeout: 2_000 }).catch(() => undefined);
        } else if (planned.type === 'extract') {
          const expectations = parseGoalExpectations(goal);
          const lowerExcerpt = currentCap.observation.visibleTextExcerpt.toLowerCase();
          extractedInfo = {
            url: currentCap.observation.url,
            title: currentCap.observation.title,
            headings: currentCap.observation.headings ?? [],
            excerpt: currentCap.observation.visibleTextExcerpt.slice(0, 1200),
            matchedTerms: expectations.expectedResultTerms.filter((t) => lowerExcerpt.includes(t)),
            extractedAt: new Date().toISOString(),
          };
        }
      } catch (actErr) {
        actionErrMsg = actErr instanceof Error ? actErr.message : 'UI action failed.';
        const policyBlockedDuringAct = securityEvents.some(
          (e) => e.type === 'domain_blocked' || e.type === 'ssrf_blocked' || e.type === 'download_blocked'
        );
        if (!policyBlockedDuringAct && (planned.type === 'click_selector' || planned.type === 'click_coords')) {
          recoveryAttempted = true;
          retriesAttempted += 1;
          // Safe automatic coordinate fallback recovery if bounding box exists
          if (typeof planned.x === 'number' && typeof planned.y === 'number') {
            try {
              await page.mouse.click(planned.x, planned.y);
              await page.waitForLoadState('domcontentloaded', { timeout: Math.min(4_000, stepTimeoutMs) }).catch(() => undefined);
              recoveryNote = `Selector click failed (${actionErrMsg}); recovered using real viewport coordinates (${planned.x}, ${planned.y}).`;
              actionErrMsg = undefined;
            } catch (recErr) {
              recoveryNote = `Coordinate recovery failed: ${recErr instanceof Error ? recErr.message : 'unknown error'}`;
            }
          }
          // Safe validated href recovery if click was on a link (<a href>) and policy permits destination
          if (actionErrMsg && planned.value && /^https?:\/\//i.test(planned.value)) {
            const hrefCheck = await validateBrowserUrl(planned.value, {
              allowedDomains: options.allowedDomains,
              blockedDomains: options.blockedDomains,
              allowLoopbackForTest: options.allowLoopbackForTest,
            });
            if (hrefCheck.ok && hrefCheck.url) {
              try {
                await page.goto(hrefCheck.url, { waitUntil: 'domcontentloaded', timeout: stepTimeoutMs });
                recoveryNote = `Click failed; safely recovered by navigating to policy-verified href ${hrefCheck.url}.`;
                actionErrMsg = undefined;
              } catch (navRecErr) {
                recoveryNote = `Href recovery failed: ${navRecErr instanceof Error ? navRecErr.message : 'unknown error'}`;
              }
            }
          }
        }
      }

      await page.waitForTimeout(200);

      // Stop safely if navigation triggered an access barrier on a newly opened page
      const postPolicyBlock = securityEvents.find(
        (e) => e.type === 'domain_blocked' || e.type === 'ssrf_blocked' || e.type === 'download_blocked'
      );
      if (postPolicyBlock) {
        steps.push({
          cycleNumber: cycle,
          stagesExecuted,
          understoodSubgoal: analysis.understoodSubgoal,
          plannedAction: planned,
          executed: false,
          status: 'blocked',
          beforeUrl: beforeObs.url,
          afterUrl: page.url(),
          screenChanged: false,
          domDiffSummary: postPolicyBlock.detail,
          error: postPolicyBlock.detail,
          durationMs: Date.now() - cycleStart,
          timestamp: new Date().toISOString(),
        });
        return {
          ok: false,
          agentCode: 'ZENVORA-ACTION-01',
          executionStatus: 'blocked',
          goal,
          language,
          startUrl: urlCheck.url,
          finalUrl: page.url(),
          finalTitle: beforeObs.title,
          closedLoopCycles: cycle,
          retriesAttempted,
          observations,
          steps,
          screenshots,
          extractedInfo,
          securityEvents,
          verification: {
            passed: false,
            verdict: 'FAIL',
            summary: postPolicyBlock.detail,
            expectedCondition: goal,
            observedOutcome: `Navigation blocked by ${postPolicyBlock.type}.`,
            evidenceChecks: ['Multi-step route policy enforced during navigation'],
            failures: [postPolicyBlock.detail],
          },
          improvementNotes: ['Restrict multi-step navigation to authorized domain allowlists.'],
          visionCapability: {
            configured: geminiConfigured,
            attempted: visionAttempted,
            succeeded: visionSucceeded,
            model: visionModelUsed,
            blockerReason: visionBlockerReason,
          },
          blockerNotice: visionBlockerReason,
          blocked: true,
          failureReason: postPolicyBlock.detail,
          durationMs: Math.max(1, Date.now() - startedMs),
          completedAt: new Date().toISOString(),
        };
      }

      // OBSERVE AGAIN phase — capture real post-action Playwright PNG screenshot
      stagesExecuted.push('OBSERVE_AGAIN');
      currentCap = await captureRealObservation({
        page,
        observationIndex: observations.length,
        phase: recoveryAttempted ? 'recovery' : 'post_action',
        securityEvents,
      });
      observations.push(currentCap.observation);
      screenshots.push(currentCap.screenshot);

      const postBarrier = detectAccessBarrier({
        url: currentCap.observation.url,
        title: currentCap.observation.title,
        text: currentCap.observation.visibleTextExcerpt,
        hasCaptcha: currentCap.observation.hasCaptcha,
        hasPasswordInput: currentCap.observation.hasPasswordInput,
        hasPaywall: currentCap.observation.hasPaywall,
      });
      if (postBarrier.blocked) {
        const barrierReason =
          postBarrier.reason || `Blocked safely at ${postBarrier.barrierType || 'access protection'}.`;
        securityEvents.push(makeSecurityEvent('protection_detected', barrierReason, currentCap.observation.url));
        steps.push({
          cycleNumber: cycle,
          stagesExecuted,
          understoodSubgoal: analysis.understoodSubgoal,
          plannedAction: planned,
          executed: false,
          status: 'blocked',
          beforeUrl: beforeObs.url,
          afterUrl: currentCap.observation.url,
          screenChanged: beforeObs.url !== currentCap.observation.url,
          domDiffSummary: barrierReason,
          error: barrierReason,
          durationMs: Date.now() - cycleStart,
          timestamp: new Date().toISOString(),
        });
        return {
          ok: false,
          agentCode: 'ZENVORA-ACTION-01',
          executionStatus: 'blocked',
          goal,
          language,
          startUrl: urlCheck.url,
          finalUrl: currentCap.observation.url,
          finalTitle: currentCap.observation.title,
          closedLoopCycles: cycle,
          retriesAttempted,
          observations,
          steps,
          screenshots,
          extractedInfo,
          securityEvents,
          verification: {
            passed: false,
            verdict: 'FAIL',
            summary: barrierReason,
            expectedCondition: goal,
            observedOutcome: `Stopped safely at ${postBarrier.barrierType}.`,
            evidenceChecks: ['Access barrier detector halted navigation'],
            failures: [barrierReason],
          },
          improvementNotes: ['Do not automate past login or CAPTCHA walls.'],
          visionCapability: {
            configured: geminiConfigured,
            attempted: visionAttempted,
            succeeded: visionSucceeded,
            model: visionModelUsed,
            blockerReason: visionBlockerReason,
          },
          blockerNotice: visionBlockerReason,
          blocked: true,
          failureReason: barrierReason,
          durationMs: Math.max(1, Date.now() - startedMs),
          completedAt: new Date().toISOString(),
        };
      }

      const diff = summarizeDomDiff(beforeObs, currentCap.observation);

      // If click succeeded silently without visible screen change, attempt one coordinate recovery retry
      if (
        !actionErrMsg &&
        !diff.screenChanged &&
        !recoveryAttempted &&
        planned.type === 'click_selector' &&
        typeof planned.x === 'number' &&
        typeof planned.y === 'number'
      ) {
        recoveryAttempted = true;
        retriesAttempted += 1;
        await page.mouse.click(planned.x, planned.y).catch(() => undefined);
        await page.waitForLoadState('domcontentloaded', { timeout: Math.min(3_500, stepTimeoutMs) }).catch(() => undefined);
        await page.waitForTimeout(150);
        currentCap = await captureRealObservation({
          page,
          observationIndex: observations.length,
          phase: 'recovery',
          securityEvents,
        });
        observations.push(currentCap.observation);
        screenshots.push(currentCap.screenshot);
        const retryDiff = summarizeDomDiff(beforeObs, currentCap.observation);
        recoveryNote = retryDiff.screenChanged
          ? `Initial selector click produced no DOM diff; coordinate click (${planned.x},${planned.y}) triggered change.`
          : 'Retried click at element center coordinates; screen remained unchanged.';
      }

      const finalDiff =
        planned.type === 'extract'
          ? {
              screenChanged: diff.screenChanged,
              domDiffSummary: `Extracted ${currentCap.observation.headings?.length ?? 0} heading(s) and ${currentCap.observation.visibleTextExcerpt.length} char(s) of content from ${currentCap.observation.url}.`,
            }
          : summarizeDomDiff(beforeObs, currentCap.observation);

      steps.push({
        cycleNumber: cycle,
        stagesExecuted,
        understoodSubgoal: analysis.understoodSubgoal,
        plannedAction: planned,
        executed: !actionErrMsg,
        status: actionErrMsg ? 'failed' : recoveryAttempted ? 'recovered' : 'completed',
        beforeUrl: beforeObs.url,
        afterUrl: currentCap.observation.url,
        screenChanged: finalDiff.screenChanged,
        domDiffSummary: finalDiff.domDiffSummary,
        ...(recoveryAttempted ? { recoveryAttempted, recoveryNote } : {}),
        ...(isReplannedCycle ? { replanned: true, replanReason: cycleReplanReason } : {}),
        ...(actionErrMsg ? { error: actionErrMsg } : {}),
        durationMs: Date.now() - cycleStart,
        timestamp: new Date().toISOString(),
      });

      if ((actionErrMsg || !finalDiff.screenChanged) && planned.selector) {
        failedSelectorsInMission.add(planned.selector);
      }

      if (actionErrMsg) {
        improvementNotes.push(`Cycle ${cycle} failed cleanly (${actionErrMsg}); logged failure for autonomous replanning.`);
      } else if (isReplannedCycle && cycleReplanReason) {
        improvementNotes.push(`Cycle ${cycle} autonomously replanned: ${cycleReplanReason}`);
      }
    }

    // Populate extractedInfo from final screen if explicit extract step wasn't needed
    if (!extractedInfo) {
      const expectations = parseGoalExpectations(goal);
      const lowerFinal = currentCap.observation.visibleTextExcerpt.toLowerCase();
      extractedInfo = {
        url: currentCap.observation.url,
        title: currentCap.observation.title,
        headings: currentCap.observation.headings ?? [],
        excerpt: currentCap.observation.visibleTextExcerpt.slice(0, 1200),
        matchedTerms: expectations.expectedResultTerms.filter((t) => lowerFinal.includes(t)),
        extractedAt: currentCap.observation.observedAt,
      };
    }

    // Final independent verification fallback if maxCycles reached before explicit 'done'
    if (!finalVerification.passed && steps.some((s) => s.executed && s.screenChanged)) {
      const expectations = parseGoalExpectations(goal);
      const lowerFinal = currentCap.observation.visibleTextExcerpt.toLowerCase();
      const matched = expectations.expectedResultTerms.filter((t) => lowerFinal.includes(t));
      if (expectations.expectedResultTerms.length === 0 || matched.length > 0) {
        finalVerification = {
          passed: true,
          verdict: 'PASS',
          summary: 'Verified post-action screen state matches expected task outcome.',
          expectedCondition: goal,
          observedOutcome: currentCap.observation.visibleTextExcerpt.slice(0, 400),
          evidenceChecks: [
            `Captured ${screenshots.length} real Playwright screenshots`,
            `Visited ${Array.from(new Set(observations.map((o) => o.url))).length} page(s)`,
            ...(matched.length > 0 ? [`Observed outcome keywords: ${matched.join(', ')}`] : []),
          ],
          failures: [],
        };
      }
    }

    const executionStatus: ActionAgentReport['executionStatus'] = finalVerification.passed
      ? 'completed'
      : 'failed';

    // IMPROVE + MEMORY PERSISTENCE in SQLite (task, actions, screenshots, extracted info, verified result)
    let persistedMemoryId: string | undefined;
    let persistedRagDocId: string | undefined;
    let failureMemoryId: string | undefined;

    if (options.persistToMemory !== false) {
      const formatShortPageRef = (u: string): string => {
        try {
          const parsed = new URL(u);
          return `${parsed.hostname}${parsed.pathname}`;
        } catch {
          return u;
        }
      };
      const actionTraceSummary = steps
        .map(
          (s) =>
            `Cycle ${s.cycleNumber} [${s.status}] ${s.plannedAction.type}(${s.plannedAction.selector || s.plannedAction.target || ''}) ${formatShortPageRef(s.beforeUrl)} -> ${formatShortPageRef(s.afterUrl)} diff=${s.domDiffSummary}`
        )
        .join('; ');
      const screenshotManifest = screenshots
        .map((shot, idx) => {
          const obs = observations[idx];
          return `${shot.id}(${formatShortPageRef(shot.url)}, bytes=${obs?.screenshotBytes ?? 0}, redacted=${shot.redactedFields})`;
        })
        .join('; ');
      const cleanGoalTitle = (
        goal
          .replace(/^Goal:\s*/i, '')
          .split('\n')[0]
          .replace(/https?:\/\/[^\s]+/gi, '')
          .replace(/,\s*,/g, ',')
          .replace(/\s+/g, ' ')
          .replace(/^[,.\s]+/, '')
          .trim() || getDomainFromUrl(currentCap.observation.url)
      ).slice(0, 90);
      const extractedBrief = extractedInfo
        ? `Title="${extractedInfo.title}" Headings=[${extractedInfo.headings.join(' | ')}] Excerpt="${extractedInfo.excerpt.slice(0, 320)}"`
        : '';

      try {
        if (finalVerification.passed) {
          const mem = createMemory({
            id: makeId('mem_act'),
            workspaceId: options.workspaceId,
            category: 'fact',
            title: redactSecrets(`Action Agent Verified (${getDomainFromUrl(currentCap.observation.url)}): ${cleanGoalTitle}`),
            content: redactSecrets(`Status: ${executionStatus} | Start URL: ${urlCheck.url} | Final URL: ${currentCap.observation.url} | Cycles: ${steps.length} | Retries: ${retriesAttempted} | Screenshots(${screenshots.length}): ${screenshotManifest} | Actions: ${actionTraceSummary} | Extracted: ${extractedBrief} | Outcome: ${finalVerification.summary}`),
            language,
            importance: 4,
          });
          persistedMemoryId = mem.id;
        } else {
          const failMem = createMemory({
            id: makeId('mem_act_fail'),
            workspaceId: options.workspaceId,
            category: 'instruction',
            title: redactSecrets(`Action Agent Failure Record (${getDomainFromUrl(currentCap.observation.url)}): ${cleanGoalTitle}`),
            content: redactSecrets(`Status: ${executionStatus} | Final URL: ${currentCap.observation.url} | Screenshots(${screenshots.length}): ${screenshotManifest} | Failure: ${finalVerification.failures.join('; ') || finalVerification.summary} | Trace: ${actionTraceSummary}`),
            language,
            importance: 4,
          });
          failureMemoryId = failMem.id;
        }
      } catch (memErr) {
        console.warn('Memory persistence warning (non-fatal):', memErr);
      }

      try {
        if (finalVerification.passed) {
          const ragDoc = ingestRagDocument({
            id: makeId('rag_act'),
            workspaceId: options.workspaceId,
            title: redactSecrets(`Action Pattern (${getDomainFromUrl(currentCap.observation.url)}): ${cleanGoalTitle}`),
            content: redactSecrets([
              `Final URL: ${currentCap.observation.url}`,
              `Start URL: ${urlCheck.url}`,
              `Task: ${cleanGoalTitle}`,
              `Execution Status: ${executionStatus}`,
              `Verified Outcome: ${finalVerification.summary}`,
              `Extracted Information: ${extractedBrief}`,
              `Actions Executed: ${actionTraceSummary}`,
              `Screenshots Captured (${screenshots.length}): ${screenshotManifest}`,
              `Notes: ${improvementNotes.join(' ')}`,
            ].join('\n')),
            sourceType: 'browser_extract',
            sourceUrl: currentCap.observation.url,
            language,
            trustLevel: 'user_verified',
          });
          persistedRagDocId = ragDoc.id;
        }
      } catch (ragErr) {
        console.warn('RAG document ingestion warning (non-fatal):', ragErr);
      }
    }

    return {
      ok: finalVerification.passed,
      agentCode: 'ZENVORA-ACTION-01',
      executionStatus,
      goal,
      language,
      startUrl: urlCheck.url,
      finalUrl: currentCap.observation.url,
      finalTitle: currentCap.observation.title,
      closedLoopCycles: steps.length,
      retriesAttempted,
      observations,
      steps,
      screenshots,
      extractedInfo,
      securityEvents,
      verification: finalVerification,
      improvementNotes,
      experienceBridge: experienceContext.summary,
      persistedMemoryId,
      persistedRagDocId,
      failureMemoryId,
      visionCapability: {
        configured: geminiConfigured,
        attempted: visionAttempted,
        succeeded: visionSucceeded,
        model: visionModelUsed,
        blockerReason: visionBlockerReason,
      },
      blockerNotice: visionBlockerReason,
      failureReason: finalVerification.passed
        ? undefined
        : finalVerification.failures[0] || finalVerification.summary,
      durationMs: Math.max(1, Date.now() - startedMs),
      completedAt: new Date().toISOString(),
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Action Agent execution failed.';
    const isTimeout =
      (err as { code?: string })?.code === 'ACTION_TIMEOUT' || /timed out|timeout/i.test(errMsg);
    const isPolicyBlocked = securityEvents.some(
      (e) => e.type === 'domain_blocked' || e.type === 'ssrf_blocked' || e.type === 'download_blocked'
    );
    const executionStatus: ActionAgentReport['executionStatus'] = isPolicyBlocked
      ? 'blocked'
      : isTimeout
        ? 'timed_out'
        : 'failed';
    return {
      ok: false,
      agentCode: 'ZENVORA-ACTION-01',
      executionStatus,
      goal,
      language,
      startUrl: targetUrl,
      finalUrl: targetUrl,
      finalTitle: '',
      closedLoopCycles: steps.length,
      retriesAttempted,
      observations,
      steps,
      screenshots,
      extractedInfo,
      securityEvents,
      verification: {
        passed: false,
        verdict: 'FAIL',
        summary: errMsg,
        expectedCondition: goal,
        observedOutcome: isTimeout
          ? 'Execution stopped cleanly at bounded timeout.'
          : 'Execution interrupted by runtime error.',
        evidenceChecks: [],
        failures: [errMsg],
      },
      improvementNotes: [`Execution stopped (${executionStatus}): ${errMsg}`],
      visionCapability: {
        configured: geminiConfigured,
        attempted: visionAttempted,
        succeeded: visionSucceeded,
        model: visionModelUsed,
        blockerReason: visionBlockerReason || errMsg,
      },
      blockerNotice: visionBlockerReason || errMsg,
      blocked: isPolicyBlocked,
      failureReason: errMsg,
      durationMs: Math.max(1, Date.now() - startedMs),
      completedAt: new Date().toISOString(),
    };
  } finally {
    if (context) {
      await context.close().catch(() => undefined);
    }
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}

export function formatActionAgentReportMarkdown(report: ActionAgentReport): string {
  const lines: string[] = [
    `### ZENVORA Action Intelligence Agent (${report.agentCode})`,
    `- **Goal:** ${report.goal}`,
    `- **Status:** ${report.ok ? 'VERIFIED COMPLETED' : report.requiresApproval ? 'APPROVAL REQUIRED' : report.blocked ? 'BLOCKED' : report.executionStatus === 'timed_out' ? 'TIMED OUT' : 'FAILED'} (\`${report.executionStatus}\`)`,
    `- **Start URL:** ${report.startUrl || 'None'}`,
    `- **Final URL:** ${report.finalUrl || 'None'} (${report.finalTitle || 'Untitled'})`,
    `- **Closed-Loop Cycles Executed:** ${report.closedLoopCycles} (Screenshots captured: ${report.screenshots.length}, Retries: ${report.retriesAttempted})`,
    `- **Visual Capability:** ${
      report.visionCapability.succeeded
        ? `Gemini Multimodal Vision (${report.visionCapability.model})`
        : `DOM Geometry + Real Playwright Screenshots (${report.visionCapability.blockerReason || 'Vision unavailable'})`
    }`,
  ];

  if (report.extractedInfo) {
    lines.push(
      `- **Extracted Info (${report.extractedInfo.title}):** ${report.extractedInfo.excerpt.slice(0, 220)}`
    );
  }

  if (report.steps.length > 0) {
    lines.push('', '#### Closed-Loop Action Trace (OBSERVE → UNDERSTAND → PLAN → ACT → OBSERVE AGAIN → VERIFY → IMPROVE)');
    for (const step of report.steps) {
      lines.push(
        `${step.cycleNumber}. **${step.plannedAction.type}** \`${step.plannedAction.selector || step.plannedAction.target || ''}\` (${step.status}) — ${step.domDiffSummary}`
      );
    }
  }

  lines.push(
    '',
    '#### Verification',
    `- **Verdict:** ${report.verification.verdict}`,
    `- **Summary:** ${report.verification.summary}`
  );

  if (report.persistedMemoryId) {
    lines.push(
      `- **SQLite Persistence:** Memory \`${report.persistedMemoryId}\`${report.persistedRagDocId ? ` + RAG \`${report.persistedRagDocId}\`` : ''}`
    );
  }
  if (report.failureMemoryId) {
    lines.push(`- **Failure Record Saved:** Memory \`${report.failureMemoryId}\``);
  }

  return lines.join('\n');
}
