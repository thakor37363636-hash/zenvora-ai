import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express'; 
import { createCartoonWorkerRouter } from './src/routes/cartoonWorker.ts';

import {
  appendTaskAuditEntry,
  checkDatabaseAndRagHealth,
  createConversation,
  createMemory,
  deleteConversation,
  deleteKgEntity,
  deleteKgRelation,
  deleteMemory,
  deleteRagDocument,
  getConversation,
  getDbCounts,
  getKgEntityDetail,
  getMemory,
  getOrchestrationRun,
  getRagDocument,
  getTaskPlan,
  getWorkspaceBudget,
  getWorkspaceRagVersion,
  getWorkspaceUsageSummary,
  ingestExtractedKnowledgeIntoGraph,
  ingestRagDocument,
  insertAgentRun,
  insertMessage,
  insertToolAuditLog,
  isVerifiedWorkspace,
  listAgentRuns,
  listConversations,
  listKgEntities,
  listKgRelations,
  listMemories,
  listMessages,
  listOrchestrationRuns,
  listRagDocuments,
  listTaskPlans,
  listToolAuditLogs,
  markVerifiedWorkspace,
  queryKnowledgeGraph,
  queryRagHybrid,
  queryRagHybridWithMeta,
  reconcileInterruptedTasksOnBoot,
  recordApiUsageEvent,
  saveTaskPlan,
  updateAgentRunVerification,
  updateConversationMeta,
  updateKgEntity,
  updateKgRelation,
  updateMemory,
  updateRagDocument,
  updateWorkspaceBudget,
  upsertKgEntity,
  upsertKgRelation,
  upsertMemory,
  getUserCredits,
  grantTestCredits,
  deductCreditsForOperation,
  listApiUsageLogs,
  createAppBuilderProject,
  getAppBuilderProject,
  listAppBuilderProjects,
  updateAppBuilderProject,
  deleteAppBuilderProject,
  saveCartoonProject,
  getCartoonProject,
  listCartoonProjects,
  deleteCartoonProject,
} from './src/server/db.ts';
import {
  generateUniversalProject,
  analyzeProjectDiagnostics,
  autoRepairProject,
  assembleLivePreviewHtml,
  exportProjectZipBuffer,
} from './src/server/appBuilder.ts';
import {
  buildContinuousImprovementReport,
  buildDeterministicSubtasks,
  orchestrateMultiAgentTask,
  type PlanGeneratorFn,
  type SpecialistRunnerFn,
} from './src/server/orchestrator.ts';
import {
  detectSensitiveConfirmationGate,
  enrichTaskPlanWorkflow,
  inferStepStage,
  isRecoverableExecutionError,
} from './src/server/masterBrainWorkflow.ts';
import {
  ALL_SPECIALIST_AGENTS,
  buildZenvoraInfrastructureAudit,
} from './src/server/evolutionEngine.ts';
import {
  classifyZeroCostChatIntent,
  estimateLlmCostUsd,
  estimateTokensFromText,
  getCachedResult,
  getProviderStatusReport,
  isOpenRouterAvailable,
  isProviderConfigured,
  isProviderInCooldown,
  probeModelProvider,
  recordProviderCall,
  recordProviderSuccess,
  runWithRouterWorkspace,
  setCachedResult,
  setWorkspaceOpenRouterKey,
} from './src/server/modelRouter.ts';
import {
  createDefaultFirebaseTokenVerifier,
  createWorkspaceAuthMiddleware,
  getRequestAuthContext,
  type VerifyIdTokenFn,
} from './src/server/auth.ts';
import {
  buildDeterministicSourceVerification,
  buildLocalizedLocalFallbackReply,
  buildStructuredResearch001Report,
  extractApprovedMemories,
  extractDeterministicMemories,
  formatGeminiError,
  formatStructuredResearch001Report,
  GEMINI_FALLBACK_MODEL,
  GEMINI_MODEL,
  GEMINI_TIMEOUT_CONFIG,
  generateChatReply,
  generateMasterBrainPlanWithMeta,
  runLocalFirstSpecialistFallback,
  runSpecialistAgent,
  testGeminiConnection,
} from './src/server/gemini.ts';
import {
  sharedBrowserSessionManager,
  validateBrowserUrl,
  type BrowserDriver,
  type BrowserInstructionStep,
  type BrowserMissionRunner,
} from './src/server/browserAgent.ts';
import {
  analyzeUploadedImageWithGeminiVision,
  formatActionAgentReportMarkdown,
  getVisionHealthStatus,
  runActionAgentMission,
  testGeminiVisionConnection,
} from './src/server/actionAgent.ts';
import {
  approveTaskPendingAction,
  cancelAutonomousTask,
  getActiveAutonomousTaskIds,
  getTaskForWorkspace,
  listTasksForWorkspace,
  pauseAutonomousTask,
  rejectTaskPendingAction,
  resumeAutonomousTask,
  startAutonomousTask,
  validateDomainPolicyInputs,
} from './src/server/taskManager.ts';
import type { LiveWebResearchRunner } from './src/server/webResearch.ts';
import { createUserRequestGuard } from './src/server/rateLimit.ts';
import { dispatchAutomationWebhook } from './src/server/automationWebhook.ts';
import {
  dispatchTaskToActivepieces,
  getActivepiecesWebhookStatus,
} from './src/server/activepiecesWebhook.ts';
import {
  clearWorkspaceModalConfig,
  dispatchVideoToModal,
  getModalConfigStatus,
  setWorkspaceModalConfig,
} from './src/server/modalVideoService.ts';
import { generateVideoPromptPackage } from './src/server/videoPromptService.ts';
import {
  generateCartoonStoryProject,
  synthesizeCartoonSpeech,
} from './src/server/cartoonStudioService.ts';
import {
  clearWorkspaceWanWorkerConfig,
  getWanWorkerConfigStatus,
  probeWanWorker,
  renderWanScenesBatch,
  setWorkspaceWanWorkerConfig,
  transcodeCartoonVideoToMp4,
} from './src/server/wanVideoService.ts';
import {
  AGENT_EXECUTION_CONTRACTS,
  listAgentExecutionContracts,
  validateExecutionInput,
} from './src/server/executionEngine.ts';
import {
  getAllToolStatuses,
  invokeTool,
} from './src/server/toolRegistry.ts';
import type {
  ActivepiecesDispatchResult,
  AgentId,
  BrowserActionLog,
  BrowserScreenshot,
  CartoonBgmStyle,
  CartoonRenderEngine,
  CartoonStoryProject,
  ExecutionAuditEntry,
  GeminiVoiceName,
  KgEntityType,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  ModelProviderId,
  RagSourceType,
  RagTrustLevel,
  ResearchDeliveryStatus,
  ResearchMasterBrainHandoff,
  SupportedVisionImageMimeType,
  TaskDispatchAgentId,
  TaskPlan,
  ToolId,
  VideoAspectRatio,
  VideoPlatformSelection,
  VideoPromptClip,
  VideoPromptPackage,
  VideoResolution,
  AppBuilderProject,
  VideoStyle,
} from './src/shared/types.ts';

function readCliFlag(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag && args[i + 1]) {
      return args[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const cliPort = Number(readCliFlag('--port'));
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : Number(process.env.PORT || 3000);
const HOST = readCliFlag('--host') || process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
const geminiGuard = createUserRequestGuard({ duplicateWindowMs: 2500 });

function normalizeLanguage(lang: unknown): LanguageCode {
  if (lang === 'hi' || lang === 'gu' || lang === 'en') return lang;
  return 'en';
}

export function detectLanguageFromText(text: string): LanguageCode | null {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 1. Gujarati Unicode script: [\u0A80-\u0AFF]
  if (/[\u0A80-\u0AFF]/.test(trimmed)) {
    return 'gu';
  }

  // 2. Hindi / Devanagari Unicode script: [\u0900-\u097F]
  if (/[\u0900-\u097F]/.test(trimmed)) {
    return 'hi';
  }

  // 3. Gujarati transliteration (Gujlish)
  if (
    /\b(?:kem\s*chho?|su\s*karo\s*chho?|su\s*chale\s*chhe?|maru\s*naam|tame|tamne|tamaro|tamari|kayu\s*che|kai\s*che|kone|aabhar|shukriya|majama|kaho|kem|su\s*che|nathi|karvu|karvo|aapjo|saras)\b/i.test(
      trimmed
    )
  ) {
    return 'gu';
  }

  // 4. Hindi transliteration (Hinglish)
  if (
    /\b(?:kya\s*hal|mera\s*naam|kaise\s*ho|aapka\s*naam|dhanyawad|kripya|nahi\s*hai|karna\s*hai|bataiye|kaun\s*sa)\b/i.test(
      trimmed
    )
  ) {
    return 'hi';
  }

  return null;
}

export function isPlanningOrWorkflowRequest(rawMessage: string): boolean {
  const trimmed = rawMessage.trim();
  if (!trimmed) return false;

  // Simple greetings, farewells, thanks, acknowledgements
  const CASUAL_OR_GREETING_PATTERN =
    /^(?:hello|hi|hey|kem\s*cho|kem\s*chho|su\s*chale\s*chhe?|namaste|pranam|thanks|thank\s*you|aabhar|dhanyavad|shukriya|majama|kya\s*hal|how\s+are\s+you|su\s*karo\s*cho)[?.!]*$/i;
  if (CASUAL_OR_GREETING_PATTERN.test(trimmed)) return false;

  // Personal statement like "My name is ...", "મારું નામ કલ્પેશ છે"
  if (/^(?:maru\s*naam|મારું\s*નામ|मेरा\s*नाम|my\s*name\s+is)\b/i.test(trimmed)) {
    return false;
  }

  // Explicit planning & workflow triggers in English, Gujarati, Hindi, and transliterations
  const PLAN_INTENT_PATTERN =
    /\b(?:(?:create|make|build|generate|prepare|give\s+me)\s+(?:a\s+)?(?:step-by-step\s+)?(?:plan|workflow|roadmap|pipeline|strategy|project\s+plan)|steps?\s+to\s+(?:build|create|develop|implement)|how\s+to\s+build\s+a\s+(?:full|complete)|execute\s+workflow|run\s+(?:all\s+)?(?:steps|workflow))\b|પ્લાન\s*બનાવો|યોજના\s*બનાવો|પગલાંઓ?નો\s*પ્લાન|વર્કફ્લો\s*(?:બનાવો|ચલાવો)|પગલાં\s*તૈયાર|પ્લાન\s*તૈયાર|योजना\s*बनाएं|प्लान\s*बनाओ|वर्कफ़्लो\s*(?:बनाओ|तैयार)|कदमों\s*का\s*प्लान|\b(?:plan\s*banavo|workflow\s*banao|steps\s*plan)\b/i;

  if (PLAN_INTENT_PATTERN.test(trimmed)) {
    return true;
  }

  // Direct questions: "Who is...", "What is...", "સૂર્ય કઈ દિશામાં ઊગે છે?", "પાણીનું રાસાયણિક સૂત્ર શું છે?"
  const DIRECT_QUESTION_PATTERN =
    /^(?:what|who|when|where|why|which|how\s+much|how\s+many|is\s+it|can\s+you\s+tell\s+me|કઈ|કયું|કોણ|શું|કેમ|ક્યારે|ક્યાં|क्या|कौन|कब|कहाँ|कैसे)\b/i;
  if (DIRECT_QUESTION_PATTERN.test(trimmed)) {
    return false;
  }

  return false;
}

function resolveRequestLanguage(req: Request, fallback?: unknown, messageText?: string): LanguageCode {
  if (messageText) {
    const detected = detectLanguageFromText(messageText);
    if (detected) return detected;
  }
  return normalizeLanguage(
    req.body?.language ?? fallback ?? req.header('x-language') ?? req.query?.language
  );
}

function sendGeminiErrorResponse(
  res: Response,
  formatted: ReturnType<typeof formatGeminiError>,
  extra?: Record<string, unknown>
) {
  if (formatted.retryAfterSeconds) {
    res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
  }
  res.status(formatted.status).json({
    error: formatted.message,
    code: formatted.code,
    retryAfterSeconds: formatted.retryAfterSeconds,
    retriesAttempted: formatted.retriesAttempted,
    rawError: formatted.rawError,
    ...(extra ?? {}),
  });
}

function normalizeAgent(agent: unknown): AgentId {
  const valid: AgentId[] = ['master', ...ALL_SPECIALIST_AGENTS];
  if (typeof agent === 'string' && valid.includes(agent as AgentId)) {
    return agent as AgentId;
  }
  return 'master';
}

const VALID_TASK_DISPATCH_AGENTS: readonly TaskDispatchAgentId[] = [
  'master',
  'video',
  ...ALL_SPECIALIST_AGENTS,
];

function isValidTaskDispatchAgent(agent: unknown): agent is TaskDispatchAgentId {
  return (
    typeof agent === 'string' &&
    VALID_TASK_DISPATCH_AGENTS.includes(agent.trim().toLowerCase() as TaskDispatchAgentId)
  );
}

function normalizeTaskAgent(agent: unknown): TaskDispatchAgentId {
  if (typeof agent === 'string') {
    const clean = agent.trim().toLowerCase() as TaskDispatchAgentId;
    if (VALID_TASK_DISPATCH_AGENTS.includes(clean)) {
      return clean;
    }
  }
  return 'master';
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeClientMemories(raw: unknown): MemoryEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const validCategories: MemoryCategory[] = ['preference', 'fact', 'project', 'instruction'];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 50)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 128) : makeId('mem'),
      category: validCategories.includes(item.category as MemoryCategory)
        ? (item.category as MemoryCategory)
        : 'fact',
      title: typeof item.title === 'string' ? item.title.slice(0, 200) : 'Memory',
      content: typeof item.content === 'string' ? item.content.slice(0, 5000) : '',
      language: normalizeLanguage(item.language),
      importance: typeof item.importance === 'number' ? item.importance : 4,
      createdAt:
        typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      updatedAt:
        typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
    }))
    .filter((m) => m.title.trim() && m.content.trim());
}

function loadWorkspaceMemories(workspaceId: string, clientRaw: unknown): MemoryEntry[] {
  const sqliteMemories = listMemories(workspaceId);
  const clientMemories = normalizeClientMemories(clientRaw) ?? [];
  if (clientMemories.length === 0) return sqliteMemories;

  const byId = new Map<string, MemoryEntry>();
  for (const mem of sqliteMemories) {
    byId.set(mem.id, mem);
  }
  for (const mem of clientMemories) {
    if (!byId.has(mem.id)) {
      byId.set(mem.id, mem);
    }
  }
  return Array.from(byId.values()).slice(0, 100);
}

export interface CreateAppOptions {
  verifyIdToken?: VerifyIdTokenFn;
  projectId?: string;
  skipVite?: boolean;
  skipReconcileOnBoot?: boolean;
  webResearchRunner?: LiveWebResearchRunner;
  browserRunner?: BrowserMissionRunner;
  browserDriver?: BrowserDriver;
  allowLoopbackForTest?: boolean;
  automationFetchForTest?: typeof fetch;
  modalFetchForTest?: typeof fetch;
  wanFetchForTest?: typeof fetch;
  activepiecesFetchForTest?: typeof fetch;
  synthesizeRunner?: (prompt: string, systemInstruction: string) => Promise<string>;
  planRunner?: PlanGeneratorFn;
  specialistRunner?: SpecialistRunnerFn;
}

export async function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  app.use('/api/cartoon-studio/export-mp4', express.json({ limit: '50mb' }));
  app.use('/api/cartoon-studio/render-wan-scenes', express.json({ limit: '24mb' }));
  app.use(express.json({ limit: '4mb' }));

  if (!options.skipReconcileOnBoot) {
    reconcileInterruptedTasksOnBoot({
      activeAutonomousTaskIds: getActiveAutonomousTaskIds(),
    });
  }

  // Basic security headers for iframe and Android mobile browser compatibility
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Optional Firebase ID token verification for /api/* routes:
  // - Authenticated callers with Authorization: Bearer <idToken> are verified and bound strictly to decoded.uid.
  // - Invalid/expired tokens always fail with 401.
  // - Unauthenticated callers are isolated strictly to local guest ws_* / default workspaces.
  const defaultAuth = createDefaultFirebaseTokenVerifier();
  app.use(
    '/api',
    createWorkspaceAuthMiddleware({
      verifyIdToken: options.verifyIdToken ?? defaultAuth.verifyIdToken,
      projectId: options.projectId ?? defaultAuth.projectId,
      isVerifiedWorkspace,
      markVerifiedWorkspace,
    })
  );

  // Bind verified workspace context into AsyncLocalStorage so downstream modelRouter calls
  // resolve the active workspace/session OpenRouter key cleanly with zero cross-user leakage.
  app.use('/api', (_req: Request, res: Response, next) => {
    const authCtx = getRequestAuthContext(res);
    runWithRouterWorkspace(authCtx.workspaceId, () => next());
  });

  // Comprehensive Real Health Check: SQLite, RAG index, Gemini availability/timeouts, Tools, and Tasks
  app.get('/api/health', async (req: Request, res: Response) => {
    try {
      const authCtx = getRequestAuthContext(res);
      const workspaceId = authCtx.workspaceId;
      const dbHealth = checkDatabaseAndRagHealth(workspaceId);
      const counts = dbHealth.counts;

      const geminiConfigured = isProviderConfigured('gemini', workspaceId);
      const shouldProbeGemini =
        req.query?.probe === 'gemini' || req.query?.probe === 'all' || req.query?.probe === 'true';
      const shouldProbeVision =
        req.query?.probe === 'vision' || req.query?.probe === 'all';
      const geminiProbe = shouldProbeGemini
        ? await testGeminiConnection(resolveRequestLanguage(req), {
            timeoutMs: GEMINI_TIMEOUT_CONFIG.totalBudgetMs,
            maxRetries: GEMINI_TIMEOUT_CONFIG.maxRetries,
          })
        : undefined;
      const visionProbe = shouldProbeVision
        ? await testGeminiVisionConnection({
            timeoutMs: 9_000,
          })
        : undefined;

      const geminiInCooldown = isProviderInCooldown('gemini');
      const providerReport = getProviderStatusReport(Date.now(), workspaceId);
      const geminiState = providerReport.find((p) => p.provider === 'gemini');

      const geminiBlockedOrFailed = Boolean(
        geminiInCooldown ||
          (geminiProbe && !geminiProbe.ok) ||
          (!geminiProbe && geminiState?.lastErrorCode && !geminiState?.verified)
      );
      const geminiAvailable = Boolean(
        geminiConfigured && !geminiInCooldown && (!geminiProbe || geminiProbe.ok)
      );
      const geminiStatus: 'available' | 'blocked' | 'failed' | 'unconfigured' | 'configured_unverified' =
        !geminiConfigured
          ? 'unconfigured'
          : geminiProbe
            ? geminiProbe.ok
              ? 'available'
              : geminiProbe.code === 'GEMINI_RATE_LIMIT'
                ? 'blocked'
                : 'failed'
            : geminiInCooldown
              ? 'blocked'
              : geminiState?.verified
                ? 'available'
                : geminiState?.lastErrorCode
                  ? 'failed'
                  : 'configured_unverified';

      const emptyMemories = counts.memories === 0;
      const emptyRagIndex = counts.ragDocuments === 0;
      const ragNote = !dbHealth.ftsReady
        ? 'RAG FTS5 index table is not ready.'
        : emptyRagIndex
          ? 'RAG index connected and ready, currently contains 0 indexed documents for this workspace.'
          : `RAG index ready with ${counts.ragDocuments} document(s) and ${counts.ragChunks} chunk(s).`;

      const toolStatuses = getAllToolStatuses(workspaceId);
      const connectedCount = toolStatuses.filter((t) => t.connected).length;
      const approvalRequiredCount = toolStatuses.filter(
        (t) =>
          t.status === 'requires_approval' ||
          t.riskLevel === 'external_paid' ||
          t.riskLevel === 'destructive'
      ).length;

      const overallHealthy = dbHealth.connected && dbHealth.writable && dbHealth.ftsReady && geminiAvailable && !geminiBlockedOrFailed;

      res.json({
        ok: dbHealth.connected && dbHealth.writable,
        status: !dbHealth.connected || !dbHealth.writable ? 'error' : overallHealthy ? 'healthy' : 'degraded',
        database: {
          engine: 'SQLite (node:sqlite)',
          connected: dbHealth.connected,
          writable: dbHealth.writable,
          emptyMemories,
          emptyRagIndex,
          ...counts,
        },
        gemini: {
          configured: geminiConfigured,
          available: geminiAvailable,
          inCooldown: geminiInCooldown,
          verified: Boolean(geminiProbe ? geminiProbe.ok : geminiState?.verified),
          status: geminiStatus,
          model: GEMINI_MODEL,
          fallbackModel: GEMINI_FALLBACK_MODEL,
          lastErrorCode: geminiProbe?.code ?? geminiState?.lastErrorCode,
          lastErrorMessage: geminiProbe?.error ?? geminiState?.lastErrorMessage,
          timeoutConfig: GEMINI_TIMEOUT_CONFIG,
          ...(geminiProbe ? { probe: geminiProbe } : {}),
        },
        vision: getVisionHealthStatus(visionProbe, workspaceId),
        rag: {
          connected: dbHealth.connected,
          ftsReady: dbHealth.ftsReady,
          indexedDocuments: counts.ragDocuments,
          indexedChunks: counts.ragChunks,
          empty: emptyRagIndex,
          indexStatus: emptyRagIndex ? 'empty' : 'populated',
          note: ragNote,
        },
        tools: {
          total: toolStatuses.length,
          connectedCount,
          disconnectedCount: toolStatuses.length - connectedCount,
          approvalRequiredCount,
          items: toolStatuses.map((t) => ({
            toolId: t.toolId,
            name: t.name,
            connected: t.connected,
            status: t.status,
            reason: t.reason,
          })),
        },
        tasks: dbHealth.tasks,
        auth: {
          firebaseTokenVerification: true,
          mode: authCtx.mode,
          verifiedUid: authCtx.uid,
          projectId: authCtx.projectId,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        status: 'error',
        error: error instanceof Error ? error.message : 'Database health check failed.',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Dedicated Vision Configuration & Health Check (never exposes secrets)
  app.get('/api/vision/health', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const shouldProbe = req.query?.probe === 'true' || req.query?.probe === '1';
    const probe = shouldProbe
      ? await testGeminiVisionConnection({
          timeoutMs: 9_000,
        })
      : undefined;
    res.json(getVisionHealthStatus(probe, workspaceId));
  });

  // Live Gemini Multimodal Vision screenshot submission test
  app.post('/api/vision/test', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const language = resolveRequestLanguage(req);
    const screenshotBase64 =
      typeof req.body?.screenshotBase64 === 'string' ? req.body.screenshotBase64.trim() : undefined;
    const mimeType = req.body?.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';

    if (screenshotBase64 && screenshotBase64.length > 750_000) {
      res.status(400).json({
        ok: false,
        error: 'Test screenshot payload is too large (max ~512KB base64).',
        code: 'PAYLOAD_TOO_LARGE',
        secretExposed: false,
      });
      return;
    }

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'vision-test',
      fingerprint: 'probe',
      language,
      duplicateWindowMs: 0,
      staleTimeoutMs: 15_000,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 409).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        error: slot.message,
        code: slot.code,
        httpStatus: slot.status ?? 409,
        retryAfterSeconds: slot.retryAfterSeconds,
        secretExposed: false,
      });
      return;
    }

    const abortController = new AbortController();
    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client disconnected during Vision connection test'));
        slot.release({ failed: true, clearRecent: true });
      }
    };
    res.on('close', handleDisconnect);

    try {
      const probe = await testGeminiVisionConnection({
        timeoutMs: 9_000,
        screenshotBase64,
        mimeType,
        signal: abortController.signal,
      });
      slot.release({
        failed: !probe.ok,
        isRateLimit: probe.code === 'GEMINI_RATE_LIMIT',
      });
      const status = getVisionHealthStatus(probe, workspaceId);
      if (res.writableEnded) return;
      res.status(probe.ok ? 200 : probe.httpStatus ?? 503).json({
        ...probe,
        visionHealth: status,
      });
    } catch (err) {
      slot.release({ failed: true });
      if (res.writableEnded) return;
      res.status(500).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        error: err instanceof Error ? err.message : 'Vision test failed.',
        code: 'GEMINI_VISION_ERROR',
        secretExposed: false,
      });
    } finally {
      res.off('close', handleDisconnect);
    }
  });

  // Real Uploaded Image Multilingual Gemini Vision Analysis (Gujarati, Hindi, English)
  app.post('/api/vision/analyze', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const language = resolveRequestLanguage(req);
    const imageBase64 =
      typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const rawMime =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : 'image/png';
    const fileName =
      typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 120) : undefined;
    const prompt =
      typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 500) : undefined;
    const timeoutMsRaw = Number(req.body?.timeoutMs);
    const timeoutMs = Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0 ? timeoutMsRaw : undefined;

    if (!imageBase64) {
      res.status(400).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        mimeType: 'image/png',
        imageBytes: 0,
        code: 'INVALID_IMAGE',
        httpStatus: 400,
        error: 'Please upload a PNG, JPEG, or WebP image before running Vision analysis.',
        retryable: false,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      });
      return;
    }

    if (rawMime !== 'image/png' && rawMime !== 'image/jpeg' && rawMime !== 'image/webp') {
      res.status(400).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        mimeType: 'image/png',
        imageBytes: 0,
        code: 'UNSUPPORTED_IMAGE_FORMAT',
        httpStatus: 400,
        error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.',
        retryable: false,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      });
      return;
    }
    const mimeType: SupportedVisionImageMimeType = rawMime;

    if (imageBase64.length > 2_200_000) {
      res.status(400).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        mimeType,
        imageBytes: 0,
        code: 'PAYLOAD_TOO_LARGE',
        httpStatus: 400,
        error: 'Uploaded image payload is too large (max ~1.5MB binary / 2.2MB base64).',
        retryable: false,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      });
      return;
    }

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'vision-analyze',
      fingerprint: `${fileName || 'upload'}_${imageBase64.length}`,
      language,
      duplicateWindowMs: 500,
      staleTimeoutMs: 28_000,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 409).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: false,
        succeeded: false,
        mimeType,
        imageBytes: 0,
        error: slot.message,
        code: slot.code,
        httpStatus: slot.status ?? 409,
        retryAfterSeconds: slot.retryAfterSeconds,
        retryable: true,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      });
      return;
    }

    const abortController = new AbortController();
    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client disconnected during Vision image analysis'));
        slot.release({ failed: true, clearRecent: true });
      }
    };
    res.on('close', handleDisconnect);

    try {
      const analysis = await analyzeUploadedImageWithGeminiVision({
        imageBase64,
        mimeType,
        fileName,
        prompt,
        timeoutMs,
        signal: abortController.signal,
      });
      slot.release({
        failed: !analysis.ok,
        clearRecent: !analysis.ok,
        isRateLimit: analysis.code === 'GEMINI_RATE_LIMIT',
      });
      const visionHealth = getVisionHealthStatus(
        analysis.attempted
          ? {
              ok: analysis.ok,
              configured: analysis.configured,
              attempted: analysis.attempted,
              succeeded: analysis.succeeded,
              model: analysis.model,
              fallbackModel: analysis.fallbackModel,
              latencyMs: analysis.latencyMs,
              summary: analysis.descriptions?.english,
              code: analysis.code,
              httpStatus: analysis.httpStatus,
              error: analysis.error,
              checkedAt: analysis.checkedAt,
              secretExposed: false,
            }
          : undefined,
        workspaceId
      );
      if (res.writableEnded) return;
      const localizedSummary =
        (language === 'gu'
          ? analysis.descriptions?.gujarati
          : language === 'hi'
          ? analysis.descriptions?.hindi
          : analysis.descriptions?.english) ||
        analysis.descriptions?.english ||
        analysis.descriptions?.gujarati ||
        '';
      res.status(analysis.ok ? 200 : analysis.httpStatus || 500).json({
        ...analysis,
        summary: localizedSummary,
        visionHealth,
      });
    } catch (err) {
      slot.release({ failed: true, clearRecent: true });
      if (res.writableEnded) return;
      res.status(500).json({
        ok: false,
        configured: isProviderConfigured('gemini', workspaceId),
        attempted: true,
        succeeded: false,
        mimeType,
        imageBytes: 0,
        error: err instanceof Error ? err.message : 'Uploaded image Vision analysis failed.',
        code: 'GEMINI_VISION_ERROR',
        httpStatus: 500,
        retryable: true,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      });
    } finally {
      res.off('close', handleDisconnect);
    }
  });

  // Live Gemini API connection probe
  app.post('/api/gemini/test', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const language = resolveRequestLanguage(req);
    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'gemini-test',
      fingerprint: 'probe',
      language,
      duplicateWindowMs: 0,
      staleTimeoutMs: 20_000,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 409).json({
        ok: false,
        model: GEMINI_MODEL,
        latencyMs: 0,
        error: slot.message,
        rawError: slot.rawError,
        code: slot.code,
        httpStatus: slot.status ?? 409,
        retryAfterSeconds: slot.retryAfterSeconds,
      });
      return;
    }

    const abortController = new AbortController();
    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client disconnected during Gemini connection test'));
        slot.release({ failed: true, clearRecent: true });
      }
    };
    res.on('close', handleDisconnect);

    let releaseOutcome: {
      isRateLimit?: boolean;
      retryAfterMs?: number;
      rawError?: string;
      failed?: boolean;
      clearRecent?: boolean;
    } = { clearRecent: true };

    try {
      const result = await testGeminiConnection(language, {
        timeoutMs: 15_500,
        maxRetries: 1,
        signal: abortController.signal,
      });

      if (!result.ok && result.httpStatus === 429) {
        releaseOutcome = {
          isRateLimit: true,
          retryAfterMs: result.retryAfterSeconds ? result.retryAfterSeconds * 1000 : undefined,
          rawError: result.rawError || result.error,
          failed: true,
          clearRecent: true,
        };
      } else if (!result.ok) {
        releaseOutcome = { failed: true, clearRecent: true };
      }

      if (res.writableEnded) {
        return;
      }

      const status = result.ok
        ? 200
        : result.httpStatus && result.httpStatus !== 502
        ? result.httpStatus
        : 503;
      if (result.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
      }
      res.status(status).json(result);
    } catch (error) {
      releaseOutcome = { failed: true, clearRecent: true };
      if (!res.writableEnded) {
        res.status(500).json({
          ok: false,
          model: GEMINI_MODEL,
          latencyMs: 0,
          error:
            error instanceof Error
              ? error.message
              : 'Unexpected server error during Gemini connection test.',
          code: 'SERVER_ERROR',
          httpStatus: 500,
        });
      }
    } finally {
      res.off('close', handleDisconnect);
      slot.release(releaseOutcome);
    }
  });

  // Conversations CRUD
  app.get('/api/conversations', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const items = listConversations(workspaceId);
    res.json({ conversations: items });
  });

  app.post('/api/conversations', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 200)
        : 'New Master Brain Session';
    const language = normalizeLanguage(req.body?.language);
    const activeAgent = normalizeAgent(req.body?.activeAgent);
    const conversation = createConversation({
      id: makeId('conv'),
      workspaceId,
      title,
      language,
      activeAgent,
    });
    res.status(201).json({ conversation });
  });

  app.get('/api/conversations/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const convId = String(req.params.id);
    const conversation = getConversation(convId, workspaceId);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = listMessages(convId, workspaceId);
    const taskPlans = listTaskPlans(workspaceId, convId);
    res.json({ conversation, messages, taskPlans });
  });

  app.patch('/api/conversations/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const convId = String(req.params.id);
    const updated = updateConversationMeta(
      convId,
      {
        title: typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : undefined,
        language: req.body?.language ? normalizeLanguage(req.body.language) : undefined,
        activeAgent: req.body?.activeAgent ? normalizeAgent(req.body.activeAgent) : undefined,
      },
      workspaceId
    );
    if (!updated) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation: updated });
  });

  app.delete('/api/conversations/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const convId = String(req.params.id);
    const deleted = deleteConversation(convId, workspaceId);
    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true, id: convId });
  });

  // Main Chat endpoint (with optional Master Brain planning + Memory Agent extraction)
  app.post('/api/chat', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }
    if (rawMessage.length > 15000) {
      res.status(400).json({ error: 'Message exceeds 15,000 character limit.' });
      return;
    }

    const language = resolveRequestLanguage(req, undefined, rawMessage);
    const agentId = normalizeAgent(req.body?.agentId);
    const useMasterBrain = Boolean(req.body?.useMasterBrain ?? agentId === 'master');

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'chat',
      fingerprint: `${agentId}:${useMasterBrain}:${rawMessage.toLowerCase()}`,
      language,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
      });
      return;
    }

    let conversationId =
      typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : '';

    let conversation = conversationId ? getConversation(conversationId, workspaceId) : null;
    if (!conversation) {
      const autoTitle = rawMessage.replace(/\s+/g, ' ').slice(0, 56) + (rawMessage.length > 56 ? '…' : '');
      conversation = createConversation({
        id: conversationId || makeId('conv'),
        workspaceId,
        title: autoTitle,
        language,
        activeAgent: agentId,
      });
      conversationId = conversation.id;
    } else {
      updateConversationMeta(conversationId, { language, activeAgent: agentId }, workspaceId);
    }

    const existingHistory = listMessages(conversationId, workspaceId);
    const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
    const ragCitations = queryRagHybrid({
      workspaceId,
      query: rawMessage,
      topK: 4,
    });
    const kgResult = queryKnowledgeGraph({
      workspaceId,
      query: rawMessage,
      topK: 5,
    });
    if (ragCitations.length > 0) {
      recordProviderCall('local-rag');
      recordProviderSuccess('local-rag');
    }

    const chatStarted = Date.now();
    const userMessage = insertMessage({
      id: makeId('msg'),
      conversationId,
      workspaceId,
      role: 'user',
      content: rawMessage,
      agentId,
      language,
    });

    const isExternalLiveAgent = agentId === 'research' || agentId === 'browser';
    const chatCacheKey = `chat:${workspaceId}:v${getWorkspaceRagVersion(workspaceId)}:m${memories.length}:${agentId}:${useMasterBrain}:${language}:${rawMessage.toLowerCase()}`;

    const buildDeterministicChatPlan = (reasonLabel: string): TaskPlan => {
      const nowIso = new Date().toISOString();
      const subSteps = buildDeterministicSubtasks(rawMessage, language, {
        memories,
        ragCitations,
        kgResult,
      });
      const plan: TaskPlan = enrichTaskPlanWorkflow(
        {
          id: makeId('plan'),
          conversationId,
          goal: rawMessage,
          language,
          complexity: 'medium',
          status: 'planned',
          synthesis: reasonLabel,
          steps: subSteps.map((s) => ({
            id: s.id,
            stepNumber: s.stepNumber,
            title: s.title,
            agent: s.agent,
            action: s.action,
            rationale: s.rationale,
            status: 'pending' as const,
          })),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          executionState: 'idle',
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        }
      );
      return saveTaskPlan(plan, workspaceId);
    };

    let chatOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    try {
      // 0. Website Creation Intent Interceptor (App Builder integration)
      const hasWebsiteTerm = /website|वेबसाइट|वेब साइट|वेબસાઇટ|વેબસાઈਟ|पोर्टफोलियो|portfolio|स्टोर|store|दुकान|दुकानें|દુકાન|બિઝનેસ|व्यापार/i.test(rawMessage);
      const hasActionTerm = /create|build|make|generate|बनाओ|बनाएं|बनाना|बना|बनवा|બનાવો|બનાવી|બનાવી આપો|चाहिए|chahiye/i.test(rawMessage);
      const isWebsiteCreationRequest = (hasWebsiteTerm && hasActionTerm) || /वेबसाइट बनाओ|वेबसाइट बनाएं|वेबसाइट बना|वेબસાઇટ બનાવો|બનાવો વેબસાઇટ|create a website|build a website/i.test(rawMessage);

      if (isWebsiteCreationRequest && !isExternalLiveAgent) {
        try {
          const generated = await generateUniversalProject(rawMessage.trim(), 'website', language);
          const nowIso = new Date().toISOString();
          const projId = crypto.randomUUID();
          const project: AppBuilderProject = {
            id: projId,
            workspaceId,
            name: generated.name,
            projectType: generated.projectType,
            language: generated.language,
            prompt: rawMessage.trim(),
            files: generated.files,
            buildStatus: generated.buildStatus,
            testResults: generated.diagnostics,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          createAppBuilderProject(project);

          const replyText = language === 'gu'
            ? `તમારી વેબસાઇટ "${generated.name}" સફળતાપૂર્વક બનાવવામાં આવી છે અને SQLite માં સેવ કરવામાં આવી છે! \n\n• પ્રોજેક્ટ ID: \`${projId}\`\n• લાઈવ પ્રીવ્યુ જુઓ અથવા ZIP ડાઉનલોડ કરો.`
            : language === 'hi'
            ? `आपकी वेबसाइट "${generated.name}" सफलतापूर्वक बना दी गई है और SQLite में सहेज ली गई है!\n\n• प्रोजेक्ट ID: \`${projId}\`\n• लाइव पूर्वावलोकन देखें या ZIP डाउनलोड करें।`
            : `Your website project "${generated.name}" has been successfully generated and saved to SQLite!\n\n• Project ID: \`${projId}\`\n• You can view the Live Preview, edit code in App Builder, or download the ZIP export below.`;

          const latencyMs = Math.max(1, Date.now() - chatStarted);
          const assistantMessage = insertMessage({
            id: makeId('msg'),
            conversationId,
            workspaceId,
            role: 'assistant',
            content: replyText,
            agentId,
            language,
            latencyMs,
            model: 'zenvora-app-builder',
          });

          const agentRun = insertAgentRun(
            {
              id: makeId('run'),
              agentId,
              conversationId,
              prompt: rawMessage.slice(0, 1000),
              output: replyText.slice(0, 4000),
              language,
              status: 'completed',
              durationMs: latencyMs,
              routeKind: 'local',
              estimatedCostUsd: 0,
              createdAt: nowIso,
            },
            workspaceId
          );

          res.json({
            conversation: getConversation(conversationId, workspaceId),
            userMessage,
            assistantMessage,
            taskPlan: null,
            agentRun,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'local',
            usedGemini: true,
            project,
            usage: getWorkspaceUsageSummary(workspaceId),
          });
          return;
        } catch (genErr) {
          console.warn('Chat website generation fallback error:', genErr);
        }
      }

      // 1. Zero-cost deterministic intent router (greetings, datetime, math, explicit memory/RAG/KG queries)
      if (!isExternalLiveAgent) {
        const zeroCost = classifyZeroCostChatIntent({
          message: rawMessage,
          language,
          memories,
          ragCitations,
          kgEntities: kgResult.entities,
        });
        if (zeroCost.handledLocally && zeroCost.reply) {
          const latencyMs = Math.max(1, Date.now() - chatStarted);
          const assistantMessage = insertMessage({
            id: makeId('msg'),
            conversationId,
            workspaceId,
            role: 'assistant',
            content: zeroCost.reply,
            agentId,
            language,
            latencyMs,
            model: 'local-zero-cost',
            ragCitations,
            kgFacts: kgResult.entities,
          });
          const agentRun = insertAgentRun(
            {
              id: makeId('run'),
              agentId,
              conversationId,
              prompt: rawMessage.slice(0, 1000),
              output: zeroCost.reply.slice(0, 4000),
              language,
              status: 'completed',
              durationMs: latencyMs,
              ragCitations,
              kgFacts: kgResult.entities,
              routeKind: 'local',
              estimatedCostUsd: 0,
              createdAt: new Date().toISOString(),
            },
            workspaceId
          );
          recordApiUsageEvent({
            workspaceId,
            provider: 'local-rag',
            model: 'local-zero-cost',
            scope: 'chat',
            routeKind: 'local',
            latencyMs,
            status: 'ok',
          });
          res.json({
            conversation: getConversation(conversationId, workspaceId),
            userMessage,
            assistantMessage,
            taskPlan: null,
            agentRun,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'local',
            usedGemini: false,
            usage: getWorkspaceUsageSummary(workspaceId),
          });
          return;
        }
      }

      // 2. Duplicate / identical query response cache (60s TTL, invalidated when RAG changes)
      if (!isExternalLiveAgent) {
        const cachedChat = getCachedResult<{ reply: string; model: string }>(
          'local-rag',
          chatCacheKey
        );
        if (cachedChat) {
          const latencyMs = Math.max(1, Date.now() - chatStarted);
          const taskPlan =
            (Boolean(req.body?.preparePlanOnly || req.body?.forcePlan) ||
              (useMasterBrain && isPlanningOrWorkflowRequest(rawMessage)))
              ? buildDeterministicChatPlan('Cached local plan prepared ($0 API cost).')
              : null;
          const assistantMessage = insertMessage({
            id: makeId('msg'),
            conversationId,
            workspaceId,
            role: 'assistant',
            content: cachedChat.reply,
            agentId,
            language,
            taskPlanId: taskPlan?.id ?? null,
            latencyMs,
            model: 'local-cache',
            ragCitations,
            kgFacts: kgResult.entities,
          });
          const agentRun = insertAgentRun(
            {
              id: makeId('run'),
              agentId,
              conversationId,
              taskPlanId: taskPlan?.id ?? null,
              prompt: rawMessage.slice(0, 1000),
              output: cachedChat.reply.slice(0, 4000),
              language,
              status: 'completed',
              durationMs: latencyMs,
              ragCitations,
              kgFacts: kgResult.entities,
              routeKind: 'cached',
              estimatedCostUsd: 0,
              createdAt: new Date().toISOString(),
            },
            workspaceId
          );
          recordApiUsageEvent({
            workspaceId,
            provider: 'local-rag',
            model: 'local-cache',
            scope: 'chat',
            routeKind: 'cached',
            latencyMs,
            status: 'ok',
          });
          res.json({
            conversation: getConversation(conversationId, workspaceId),
            userMessage,
            assistantMessage,
            taskPlan,
            agentRun,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'cached',
            cacheHit: true,
            usedGemini: false,
            usage: getWorkspaceUsageSummary(workspaceId),
          });
          return;
        }
      }

      // 3. Direct Memory / Verification specialists without Master Brain always run local-first ($0)
      if ((agentId === 'memory' || agentId === 'verification') && !useMasterBrain) {
        const resLocalSpecialist = await runSpecialistAgent({
          agentId,
          prompt: rawMessage,
          language,
          memories,
          workspaceId,
          ragCitations,
          kgResult,
          synthesizeRunner: options.synthesizeRunner,
        });
        const usedLlm = Boolean(resLocalSpecialist.usedLlm);
        const routeKind: 'local' | 'llm' = usedLlm ? 'llm' : 'local';
        const costUsd = resLocalSpecialist.estimatedCostUsd ?? 0;
        const assistantMessage = insertMessage({
          id: makeId('msg'),
          conversationId,
          workspaceId,
          role: 'assistant',
          content: resLocalSpecialist.output,
          agentId,
          language,
          latencyMs: resLocalSpecialist.durationMs,
          model: resLocalSpecialist.modelUsed || 'local-zero-cost',
          ragCitations,
          kgFacts: kgResult.entities,
        });
        const agentRun = insertAgentRun(
          {
            id: makeId('run'),
            agentId,
            conversationId,
            prompt: rawMessage.slice(0, 1000),
            output: resLocalSpecialist.output.slice(0, 4000),
            language,
            status:
              agentId === 'verification' && resLocalSpecialist.verification && !resLocalSpecialist.verification.passed
                ? 'failed'
                : 'completed',
            durationMs: resLocalSpecialist.durationMs,
            verification: resLocalSpecialist.verification,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind,
            estimatedCostUsd: costUsd,
            createdAt: new Date().toISOString(),
          },
          workspaceId
        );
        const usedGeminiHere = Boolean(usedLlm && resLocalSpecialist.providerUsed !== 'openrouter');
        const usedOpenRouterHere = Boolean(usedLlm && resLocalSpecialist.providerUsed === 'openrouter');
        recordApiUsageEvent({
          workspaceId,
          provider: usedLlm
            ? resLocalSpecialist.providerUsed || 'gemini'
            : 'local-rag',
          model: resLocalSpecialist.modelUsed || 'local-zero-cost',
          scope: 'chat',
          routeKind,
          inputTokensEst: resLocalSpecialist.inputTokens ?? 0,
          outputTokensEst: resLocalSpecialist.outputTokens ?? 0,
          estimatedCostUsd: costUsd,
          latencyMs: resLocalSpecialist.durationMs,
          status: 'ok',
        });
        res.json({
          conversation: getConversation(conversationId, workspaceId),
          userMessage,
          assistantMessage,
          taskPlan: null,
          agentRun,
          ragCitations,
          kgFacts: kgResult.entities,
          routeKind,
          usedGemini: usedGeminiHere,
          ...(usedOpenRouterHere
            ? { fallbackUsed: true, fallbackProvider: 'openrouter' }
            : {}),
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      // 4. Budget / Availability Guard before invoking external LLM
      const currentUsage = getWorkspaceUsageSummary(workspaceId);
      const geminiUnavailable = !isProviderConfigured('gemini') || isProviderInCooldown('gemini');
      const openRouterReady = isOpenRouterAvailable();
      if (
        !isExternalLiveAgent &&
        !options.synthesizeRunner &&
        (currentUsage.budgetExceeded || (geminiUnavailable && !openRouterReady))
      ) {
        const reason = currentUsage.budgetExceeded
          ? currentUsage.budgetReason || 'Workspace daily LLM budget limit reached.'
          : !isProviderConfigured('gemini')
          ? 'GEMINI_API_KEY and OPENROUTER_API_KEY are not configured.'
          : 'Gemini API is in cooldown and OpenRouter fallback is unavailable.';
        const taskPlan = useMasterBrain ? buildDeterministicChatPlan(reason) : null;
        const reply =
          agentId === 'master'
            ? buildLocalizedLocalFallbackReply({
                message: rawMessage,
                language,
                memories,
                ragCitations,
                kgResult,
                reason,
              })
            : runLocalFirstSpecialistFallback({
                agentId,
                prompt: rawMessage,
                language,
                memories,
                ragCitations,
                kgResult,
                reason,
              });
        const latencyMs = Math.max(1, Date.now() - chatStarted);
        const assistantMessage = insertMessage({
          id: makeId('msg'),
          conversationId,
          workspaceId,
          role: 'assistant',
          content: reply,
          agentId,
          language,
          taskPlanId: taskPlan?.id ?? null,
          latencyMs,
          model: 'local-fallback',
          ragCitations,
          kgFacts: kgResult.entities,
        });
        const agentRun = insertAgentRun(
          {
            id: makeId('run'),
            agentId,
            conversationId,
            taskPlanId: taskPlan?.id ?? null,
            prompt: rawMessage.slice(0, 1000),
            output: reply.slice(0, 4000),
            language,
            status: 'completed',
            durationMs: latencyMs,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'local',
            estimatedCostUsd: 0,
            createdAt: new Date().toISOString(),
          },
          workspaceId
        );
        recordApiUsageEvent({
          workspaceId,
          provider: currentUsage.budgetExceeded ? 'gemini' : 'local-rag',
          model: 'local-fallback',
          scope: 'chat',
          routeKind: 'local',
          latencyMs,
          status: currentUsage.budgetExceeded ? 'budget_blocked' : 'ok',
          errorCode: currentUsage.budgetExceeded ? 'WORKSPACE_BUDGET_EXCEEDED' : undefined,
        });
        res.json({
          conversation: getConversation(conversationId, workspaceId),
          userMessage,
          assistantMessage,
          taskPlan,
          agentRun,
          ragCitations,
          kgFacts: kgResult.entities,
          fallbackUsed: true,
          budgetExceeded: currentUsage.budgetExceeded,
          routeKind: 'local',
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      let taskPlan: TaskPlan | null = null;
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let totalCostUsd = 0;
      let usedGeminiCall = false;
      let usedOpenRouterCall = false;
      let fallbackUsed = false;
      let fallbackProvider: 'openrouter' | undefined;

      const shouldCreatePlan =
        Boolean(req.body?.preparePlanOnly || req.body?.forcePlan) ||
        (useMasterBrain && isPlanningOrWorkflowRequest(rawMessage));

      if (shouldCreatePlan) {
        const planMeta = await generateMasterBrainPlanWithMeta({
          goal: rawMessage,
          language,
          conversationId,
          memories,
          ragCitations,
          kgResult,
        });
        taskPlan = enrichTaskPlanWorkflow(planMeta.plan, {
          executionState: 'idle',
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        });
        saveTaskPlan(taskPlan, workspaceId);
        if (planMeta.providerUsed === 'openrouter') {
          usedOpenRouterCall = true;
          fallbackUsed = true;
          fallbackProvider = 'openrouter';
        } else {
          usedGeminiCall = true;
        }
        totalInputTokens += planMeta.inputTokens;
        totalOutputTokens += planMeta.outputTokens;
        totalCostUsd = Number((totalCostUsd + planMeta.estimatedCostUsd).toFixed(6));
      }

      let reply = '';
      let latencyMs = 0;
      let model = GEMINI_MODEL;
      let runStatus: 'completed' | 'failed' = 'completed';
      let runSources: import('./src/shared/types.ts').WebResearchSource[] | undefined;
      let runVerification: import('./src/shared/types.ts').VerificationResult | undefined;
      let runBrowserActions: BrowserActionLog[] | undefined;
      let runScreenshots: BrowserScreenshot[] | undefined;

      if ((agentId === 'research' || agentId === 'browser') && !useMasterBrain) {
        const resAgent = await runSpecialistAgent({
          agentId,
          prompt: rawMessage,
          language,
          memories,
          workspaceId,
          ragCitations,
          kgResult,
          allowLoopbackForTest: options.allowLoopbackForTest,
          browserDriver: options.browserDriver,
          browserRunner: options.browserRunner,
          webResearchRunner: options.webResearchRunner,
          synthesizeRunner: options.synthesizeRunner,
        });
        reply = resAgent.output;
        latencyMs = resAgent.durationMs;
        runSources = resAgent.sources;
        runBrowserActions = resAgent.browserActions;
        runScreenshots = resAgent.screenshots;
        if (resAgent.usedLlm) {
          if (resAgent.providerUsed === 'openrouter') {
            usedOpenRouterCall = true;
            fallbackUsed = true;
            fallbackProvider = 'openrouter';
          } else {
            usedGeminiCall = true;
          }
          totalInputTokens += resAgent.inputTokens ?? 0;
          totalOutputTokens += resAgent.outputTokens ?? 0;
          totalCostUsd = Number((totalCostUsd + (resAgent.estimatedCostUsd ?? 0)).toFixed(6));
          model = resAgent.modelUsed || GEMINI_MODEL;
        } else if (!options.synthesizeRunner && !resAgent.researchFailed && !resAgent.browserFailed) {
          model = resAgent.modelUsed || 'local-zero-cost';
        }
        if (resAgent.researchFailed || resAgent.browserFailed) {
          runStatus = 'failed';
          runVerification = buildDeterministicSourceVerification(
            resAgent.output,
            resAgent.sources ?? [],
            language,
            resAgent.researchSummary?.failureReason || 'Browser/Research execution did not complete'
          );
        } else if (resAgent.sources && resAgent.sources.length > 0) {
          try {
            const ver = await runSpecialistAgent({
              agentId: 'verification',
              prompt: `Verify sources and claims for prompt: ${rawMessage}`,
              language,
              memories,
              workspaceId,
              ragCitations,
              kgResult,
              priorContext: resAgent.output,
              priorSources: resAgent.sources,
              synthesizeRunner: options.synthesizeRunner,
            });
            runVerification = ver.verification;
            if (ver.verification) {
              reply = `${reply}\n\n---\n\n${ver.output}`;
            }
          } catch {
            runVerification = buildDeterministicSourceVerification(
              resAgent.output,
              resAgent.sources,
              language,
              'Deterministic URL audit used'
            );
          }
        }
      } else {
        const generated = await generateChatReply({
          message: rawMessage,
          language,
          agentId,
          history: existingHistory,
          memories,
          taskPlan,
          ragCitations,
          kgResult,
        });
        reply = generated.reply;
        latencyMs = generated.latencyMs;
        model = generated.model;
        if (generated.providerUsed === 'openrouter') {
          usedOpenRouterCall = true;
          fallbackUsed = true;
          fallbackProvider = 'openrouter';
        } else {
          usedGeminiCall = true;
          if (generated.fallbackUsed) fallbackUsed = true;
        }
        totalInputTokens += generated.inputTokens;
        totalOutputTokens += generated.outputTokens;
        totalCostUsd = Number((totalCostUsd + generated.estimatedCostUsd).toFixed(6));

        if (reply.trim()) {
          setCachedResult('local-rag', chatCacheKey, { reply, model }, 60_000);
        }
      }

      const usedExternalLlm = usedGeminiCall || usedOpenRouterCall;
      const routeKind: 'local' | 'llm' = usedExternalLlm ? 'llm' : 'local';
      recordApiUsageEvent({
        workspaceId,
        provider: usedGeminiCall ? 'gemini' : usedOpenRouterCall ? 'openrouter' : 'local-rag',
        model,
        scope: 'chat',
        routeKind,
        inputTokensEst: totalInputTokens,
        outputTokensEst: totalOutputTokens,
        estimatedCostUsd: totalCostUsd,
        latencyMs,
        status: runStatus === 'failed' ? 'error' : 'ok',
      });

      const assistantMessage = insertMessage({
        id: makeId('msg'),
        conversationId,
        workspaceId,
        role: 'assistant',
        content: reply,
        agentId,
        language,
        taskPlanId: taskPlan?.id ?? null,
        latencyMs,
        model,
        ragCitations,
        kgFacts: kgResult.entities,
      });

      const agentRun = insertAgentRun(
        {
          id: makeId('run'),
          agentId,
          conversationId,
          taskPlanId: taskPlan?.id ?? null,
          prompt: rawMessage.slice(0, 1000),
          output: reply.slice(0, 4000),
          language,
          status: runStatus,
          durationMs: latencyMs,
          sources: runSources,
          verification: runVerification,
          browserActions: runBrowserActions,
          screenshots: runScreenshots,
          ragCitations,
          kgFacts: kgResult.entities,
          routeKind,
          estimatedCostUsd: totalCostUsd,
          createdAt: new Date().toISOString(),
        },
        workspaceId
      );

      res.json({
        conversation: getConversation(conversationId, workspaceId),
        userMessage,
        assistantMessage,
        taskPlan,
        agentRun,
        ragCitations,
        kgFacts: kgResult.entities,
        routeKind,
        usedGemini: usedGeminiCall,
        ...(fallbackUsed ? { fallbackUsed: true } : {}),
        ...(fallbackProvider ? { fallbackProvider } : {}),
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      const errMeta = error as { __openRouterAttempted?: boolean; provider?: string };
      const openRouterAttempted = Boolean(errMeta?.__openRouterAttempted || errMeta?.provider === 'openrouter');
      chatOutcome = {
        isRateLimit: !openRouterAttempted && formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: openRouterAttempted ? 'openrouter' : 'gemini',
        model: openRouterAttempted ? 'openrouter-fallback' : GEMINI_MODEL,
        scope: 'chat',
        routeKind: 'llm',
        latencyMs: Date.now() - chatStarted,
        status: 'error',
        errorCode: formatted.code,
      });

      // Safe localized local fallback when Gemini (and optional OpenRouter fallback) fail/unavailable/timeout
      if (
        openRouterAttempted ||
        formatted.status === 429 ||
        formatted.status === 503 ||
        formatted.status === 504
      ) {
        const taskPlan =
          (Boolean(req.body?.preparePlanOnly || req.body?.forcePlan) ||
            (useMasterBrain && isPlanningOrWorkflowRequest(rawMessage)))
            ? buildDeterministicChatPlan(formatted.message)
            : null;
        const reply =
          agentId === 'master'
            ? buildLocalizedLocalFallbackReply({
                message: rawMessage,
                language,
                memories,
                ragCitations,
                kgResult,
                reason: formatted.message,
              })
            : runLocalFirstSpecialistFallback({
                agentId,
                prompt: rawMessage,
                language,
                memories,
                ragCitations,
                kgResult,
                reason: formatted.message,
              });
        const latencyMs = Math.max(1, Date.now() - chatStarted);
        const assistantMessage = insertMessage({
          id: makeId('msg'),
          conversationId,
          workspaceId,
          role: 'assistant',
          content: reply,
          agentId,
          language,
          taskPlanId: taskPlan?.id ?? null,
          latencyMs,
          model: 'local-fallback',
          ragCitations,
          kgFacts: kgResult.entities,
        });
        const agentRun = insertAgentRun(
          {
            id: makeId('run'),
            agentId,
            conversationId,
            taskPlanId: taskPlan?.id ?? null,
            prompt: rawMessage.slice(0, 1000),
            output: reply.slice(0, 4000),
            language,
            status: 'completed',
            durationMs: latencyMs,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'local',
            estimatedCostUsd: 0,
            createdAt: new Date().toISOString(),
          },
          workspaceId
        );
        res.json({
          conversation: getConversation(conversationId, workspaceId),
          userMessage,
          assistantMessage,
          taskPlan,
          agentRun,
          ragCitations,
          kgFacts: kgResult.entities,
          fallbackUsed: true,
          rateLimited: formatted.status === 429,
          routeKind: 'local',
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      sendGeminiErrorResponse(res, formatted, { conversation, userMessage });
    } finally {
      slot.release(chatOutcome);
    }
  });

  // Master Brain: Standalone Task Plan Generation
  app.post('/api/master-brain/plan', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    if (!goal) {
      res.status(400).json({ error: 'Goal description is required to prepare a task plan.' });
      return;
    }
    const language = resolveRequestLanguage(req);
    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'plan',
      fingerprint: goal.toLowerCase(),
      language,
      ignoreCooldown: true,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
      });
      return;
    }

    let conversationId =
      typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : '';

    if (!conversationId || !getConversation(conversationId, workspaceId)) {
      const conv = createConversation({
        id: conversationId || makeId('conv'),
        workspaceId,
        title: `Plan: ${goal.slice(0, 48)}`,
        language,
        activeAgent: 'master',
      });
      conversationId = conv.id;
    }

    let planOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    const planStarted = Date.now();
    const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
    const ragCitations = queryRagHybrid({ workspaceId, query: goal, topK: 4 });
    const kgResult = queryKnowledgeGraph({ workspaceId, query: goal, topK: 5 });
    const currentUsage = getWorkspaceUsageSummary(workspaceId);
    const buildAndSaveDeterministicPlan = (reason: string, budgetBlocked = false) => {
      const nowIso = new Date().toISOString();
      const subSteps = buildDeterministicSubtasks(goal, language, {
        memories,
        ragCitations,
        kgResult,
      });
      const localPlan: TaskPlan = enrichTaskPlanWorkflow(
        {
          id: makeId('plan'),
          conversationId,
          goal,
          language,
          complexity: 'medium',
          status: 'planned',
          synthesis: reason,
          steps: subSteps.map((s) => ({
            id: s.id,
            stepNumber: s.stepNumber,
            title: s.title,
            agent: s.agent,
            action: s.action,
            rationale: s.rationale,
            status: 'pending' as const,
          })),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          executionState: 'idle',
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        }
      );
      const saved = saveTaskPlan(localPlan, workspaceId);
      recordApiUsageEvent({
        workspaceId,
        provider: budgetBlocked ? 'gemini' : 'local-rag',
        model: 'local-zero-cost',
        scope: 'plan',
        routeKind: 'local',
        latencyMs: Date.now() - planStarted,
        status: budgetBlocked ? 'budget_blocked' : 'ok',
        errorCode: budgetBlocked ? 'WORKSPACE_BUDGET_EXCEEDED' : undefined,
      });
      return saved;
    };

    try {
      const llmPlanUnavailable =
        req.body?.preferLlm === false ||
        currentUsage.budgetExceeded ||
        ((!isProviderConfigured('gemini') || isProviderInCooldown('gemini')) &&
          !isOpenRouterAvailable());

      if (llmPlanUnavailable) {
        const saved = buildAndSaveDeterministicPlan(
          currentUsage.budgetExceeded
            ? currentUsage.budgetReason || 'Workspace budget guard: deterministic local plan created.'
            : 'Zero-cost local deterministic plan created.',
          currentUsage.budgetExceeded
        );
        res.status(201).json({
          taskPlan: saved,
          conversationId,
          fallbackUsed: true,
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      const planMeta = await generateMasterBrainPlanWithMeta({
        goal,
        language,
        conversationId,
        memories,
        ragCitations,
        kgResult,
      });
      const enrichedPlan = enrichTaskPlanWorkflow(planMeta.plan, {
        executionState: 'idle',
        memoriesCount: memories.length,
        ragCount: ragCitations.length,
        kgCount: kgResult.entities.length,
      });
      const saved = saveTaskPlan(enrichedPlan, workspaceId);
      const isOpenRouterPlan = planMeta.providerUsed === 'openrouter';
      recordApiUsageEvent({
        workspaceId,
        provider: planMeta.providerUsed,
        model: planMeta.modelUsed,
        scope: 'plan',
        routeKind: 'llm',
        inputTokensEst: planMeta.inputTokens,
        outputTokensEst: planMeta.outputTokens,
        estimatedCostUsd: planMeta.estimatedCostUsd,
        latencyMs: Date.now() - planStarted,
        status: 'ok',
      });
      res.status(201).json({
        taskPlan: saved,
        conversationId,
        usedGemini: !isOpenRouterPlan,
        ...(planMeta.fallbackUsed ? { fallbackUsed: true } : {}),
        ...(isOpenRouterPlan ? { fallbackProvider: 'openrouter' } : {}),
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      const errMeta = error as { __openRouterAttempted?: boolean; provider?: string };
      const openRouterAttempted = Boolean(errMeta?.__openRouterAttempted || errMeta?.provider === 'openrouter');
      planOutcome = {
        isRateLimit: !openRouterAttempted && formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: openRouterAttempted ? 'openrouter' : 'gemini',
        model: openRouterAttempted ? 'openrouter-fallback' : GEMINI_MODEL,
        scope: 'plan',
        routeKind: 'llm',
        latencyMs: Date.now() - planStarted,
        status: 'error',
        errorCode: formatted.code,
      });
      if (
        openRouterAttempted ||
        formatted.status === 429 ||
        formatted.status === 503 ||
        formatted.status === 504
      ) {
        const saved = buildAndSaveDeterministicPlan(
          `Deterministic local plan fallback (${formatted.message})`
        );
        res.status(201).json({
          taskPlan: saved,
          conversationId,
          fallbackUsed: true,
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }
      sendGeminiErrorResponse(res, formatted);
    } finally {
      slot.release(planOutcome);
    }
  });

  // Master Brain: Execute a specific step in a Task Plan using its assigned Specialist Agent
  app.post('/api/master-brain/execute-step', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const planId = typeof req.body?.planId === 'string' ? req.body.planId.trim() : '';
    const stepId = typeof req.body?.stepId === 'string' ? req.body.stepId.trim() : '';
    const attempt = Math.max(1, Math.min(5, Number(req.body?.attempt) || 1));
    const confirmed = Boolean(req.body?.confirmed);
    const batchMode = Boolean(req.body?.batchMode);
    const requestLang = resolveRequestLanguage(req);

    const plan = getTaskPlan(planId, workspaceId);
    if (!plan) {
      res.status(404).json({ error: 'Task plan not found.' });
      return;
    }

    const stepIndex = plan.steps.findIndex((s) => s.id === stepId);
    if (stepIndex === -1) {
      res.status(404).json({ error: 'Task plan step not found.' });
      return;
    }

    const targetStep = plan.steps[stepIndex];
    const effectiveLang = resolveRequestLanguage(req, plan.language);
    const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
    const ragCitations = queryRagHybrid({ workspaceId, query: `${plan.goal} ${targetStep.action}`, topK: 5 });
    const kgResult = queryKnowledgeGraph({ workspaceId, query: `${plan.goal} ${targetStep.action}`, topK: 5 });

    const approvalTimestamp = plan.taskAuthorization?.approvedAt ?? plan.batchApprovedAt;
    const isTaskAuthorized = Boolean(plan.taskAuthorization?.authorized || plan.batchApprovedAt);

    // Ask for confirmation ONLY for payments, destructive file operations,
    // sensitive-data sharing, external submissions, or production deployments.
    const gate = detectSensitiveConfirmationGate(targetStep, plan.language);
    const needsGateConfirmation = gate.requiresConfirmation
      ? true
      : Boolean(targetStep.requiresConfirmation && !isTaskAuthorized);

    if (needsGateConfirmation && !targetStep.confirmedAt && !confirmed) {
      const nowGate = new Date().toISOString();
      const gatedSteps = plan.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              requiresConfirmation: true,
              confirmationCategory: s.confirmationCategory ?? gate.category ?? 'external_action',
              confirmationReason: s.confirmationReason ?? gate.reason,
              stage: inferStepStage(s),
            }
          : s
      );
      const gatedPlan = enrichTaskPlanWorkflow(
        {
          ...plan,
          status: 'in_progress',
          executionState: 'waiting_for_confirmation',
          steps: gatedSteps,
          updatedAt: nowGate,
        },
        {
          executionState: 'waiting_for_confirmation',
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        }
      );
      const savedGated = saveTaskPlan(gatedPlan, workspaceId);
      res.json({
        requiresConfirmation: true,
        confirmationCategory: gate.category ?? targetStep.confirmationCategory ?? 'external_action',
        confirmationReason: gate.reason ?? targetStep.confirmationReason,
        taskPlan: savedGated,
      });
      return;
    }

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'execute-step',
      fingerprint: `${planId}:${stepId}:a${attempt}`,
      language: effectiveLang,
      ignoreCooldown: true,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
        recoverable: true,
      });
      return;
    }

    const nowStarted = new Date().toISOString();
    const runningSteps = plan.steps.map((s) =>
      s.id === stepId
        ? {
            ...s,
            status: 'in_progress' as const,
            stage: inferStepStage(s),
            startedAt: s.startedAt ?? nowStarted,
            retryCount: Math.max(s.retryCount ?? 0, attempt > 1 ? attempt - 1 : 0),
            maxRetries: s.maxRetries ?? 2,
            ...(!gate.requiresConfirmation && isTaskAuthorized ? { requiresConfirmation: false } : {}),
            ...(confirmed && !s.confirmedAt ? { confirmedAt: nowStarted } : {}),
          }
        : s
    );
    saveTaskPlan(
      enrichTaskPlanWorkflow(
        {
          ...plan,
          status: 'in_progress',
          executionState: 'running',
          pausedAt: undefined,
          stoppedAt: undefined,
          steps: runningSteps,
          updatedAt: nowStarted,
        },
        {
          executionState: 'running',
          activeStepId: stepId,
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        }
      ),
      workspaceId
    );

    const priorSteps = plan.steps.slice(0, stepIndex);
    const stepLedger = priorSteps
      .map(
        (s) =>
          `- Step ${s.stepNumber} [${s.agent.toUpperCase()}] "${s.title}": status=${s.status}`
      )
      .join('\n');
    const priorOutputs = priorSteps
      .filter((s) => s.output)
      .map(
        (s) =>
          `Step ${s.stepNumber} (${s.agent} — ${s.title}, status: ${s.status}):\n${s.output}`
      )
      .join('\n\n');
    const priorSources = priorSteps.flatMap((s) => s.sources ?? []);
    const priorContext = [
      stepLedger ? `Prior Step Status Ledger:\n${stepLedger}` : '',
      priorOutputs ? `Prior Specialist Outputs:\n${priorOutputs}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    let stepOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    try {
      const stepApprovedKeys =
        confirmed || targetStep.confirmedAt || isTaskAuthorized
          ? [`${targetStep.stepNumber}:${targetStep.agent}`, '*']
          : undefined;
      const effectiveConfirmed = Boolean(
        confirmed || targetStep.confirmedAt || (isTaskAuthorized && !gate.requiresConfirmation)
      );
      const {
        output,
        durationMs,
        verification,
        sources,
        researchSummary,
        researchFailed,
        browserActions,
        screenshots,
        browserRequiresApproval,
        browserApprovalAction,
        browserBlocked,
        browserFailed,
        toolExecutions,
        structuredOutput,
        executionStatus,
        retriesAttempted,
      } = await runSpecialistAgent({
        agentId: targetStep.agent,
        prompt: `Goal: ${plan.goal}\nStep ${targetStep.stepNumber}: ${targetStep.title}\nAction: ${targetStep.action}`,
        language: plan.language,
        memories,
        workspaceId,
        ragCitations,
        kgResult,
        priorContext: priorContext || undefined,
        priorSources: priorSources.length > 0 ? priorSources : undefined,
        approvedStepKeys: stepApprovedKeys,
        confirmed: effectiveConfirmed,
        taskPlanId: plan.id,
        taskId: plan.id,
        approvalTimestamp: approvalTimestamp ?? targetStep.confirmedAt ?? nowStarted,
        allowLoopbackForTest: options.allowLoopbackForTest,
        browserDriver: options.browserDriver,
        browserRunner: options.browserRunner,
        webResearchRunner: options.webResearchRunner,
        synthesizeRunner: options.synthesizeRunner,
      });

      if (browserRequiresApproval) {
        const nowWait = new Date().toISOString();
        const reason =
          browserApprovalAction?.reason ||
          'Action requires explicit user confirmation before continuing.';
        const waitingSteps = runningSteps.map((s) =>
          s.id === stepId
            ? {
                ...s,
                status: 'pending' as const,
                requiresConfirmation: true,
                confirmationCategory: 'external_action' as const,
                confirmationReason: reason,
                browserActions,
                toolExecutions,
                output,
                durationMs,
              }
            : s
        );
        const waitingPlan = enrichTaskPlanWorkflow(
          {
            ...plan,
            status: 'in_progress',
            executionState: 'waiting_for_confirmation',
            steps: waitingSteps,
            updatedAt: nowWait,
          },
          {
            executionState: 'waiting_for_confirmation',
            memoriesCount: memories.length,
            ragCount: ragCitations.length,
            kgCount: kgResult.entities.length,
          }
        );
        const savedWaiting = saveTaskPlan(waitingPlan, workspaceId);
        res.json({
          requiresConfirmation: true,
          confirmationCategory: 'external_action',
          confirmationReason: reason,
          taskPlan: savedWaiting,
          browserActions,
          screenshots,
          toolExecutions,
        });
        return;
      }

      const verificationFailed =
        targetStep.agent === 'verification' && Boolean(verification) && !verification?.passed;
      const stepFailed =
        Boolean(researchFailed) ||
        Boolean(browserFailed) ||
        Boolean(browserBlocked) ||
        verificationFailed ||
        executionStatus === 'failed';
      const stepStatus = stepFailed ? ('failed' as const) : ('completed' as const);
      const nowDone = new Date().toISOString();
      const failureReasonText = stepFailed
        ? verification?.failures?.[0] || researchSummary?.failureReason || output.slice(0, 240)
        : undefined;

      const updatedSteps = runningSteps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              status: stepStatus,
              output,
              durationMs,
              completedAt: stepFailed ? undefined : nowDone,
              lastError: failureReasonText,
              verification,
              sources,
              researchSummary,
              browserActions,
              toolExecutions,
            }
          : s
      );
      const anyFailed = updatedSteps.some((s) => s.status === 'failed');
      const anyPending = updatedSteps.some((s) => !s.skipped && s.status === 'pending');
      const anySkipped = updatedSteps.some((s) => s.skipped);
      const allCompleted = updatedSteps.every((s) => !s.skipped && s.status === 'completed');
      const latestVerificationPassed =
        targetStep.agent === 'verification' && verification
          ? verification.passed
          : plan.verificationPassed;

      // Never mark plan "completed" if verification failed, any step failed/skipped, or batch workflow still needs IMPROVE finalization.
      const canMarkCompletedHere =
        allCompleted &&
        !anyFailed &&
        !anySkipped &&
        latestVerificationPassed !== false &&
        !batchMode &&
        !plan.batchApprovedAt &&
        !plan.taskAuthorization?.authorized;

      const nextPlanStatus =
        anyFailed && (!batchMode || !anyPending)
          ? ('failed' as const)
          : canMarkCompletedHere
          ? ('completed' as const)
          : ('in_progress' as const);
      const nextExecutionState =
        anyFailed && (!batchMode || !anyPending)
          ? ('failed' as const)
          : canMarkCompletedHere
          ? ('completed' as const)
          : ('running' as const);

      const primaryToolUsed = toolExecutions?.[0]?.toolId;
      const stepAuditEntry: ExecutionAuditEntry = {
        taskId: plan.id,
        stepId: targetStep.id,
        stepNumber: targetStep.stepNumber,
        agentId: targetStep.agent,
        toolId: primaryToolUsed,
        approvalTimestamp: approvalTimestamp ?? targetStep.confirmedAt,
        executionTimestamp: nowDone,
        status: stepFailed ? 'failed' : 'completed',
        result: output.slice(0, 280),
        ...(failureReasonText ? { failureReason: failureReasonText } : {}),
      };

      if (!toolExecutions || toolExecutions.length === 0) {
        insertToolAuditLog({
          id: makeId('taudit'),
          workspaceId,
          taskPlanId: plan.id,
          taskId: plan.id,
          agentId: targetStep.agent,
          toolId: primaryToolUsed ?? 'memory_retrieval',
          action: `${targetStep.title}: ${targetStep.action}`.slice(0, 120),
          status: stepFailed ? 'failed' : 'completed',
          connected: true,
          requiresApproval: false,
          durationMs,
          approvalTimestamp: approvalTimestamp ?? targetStep.confirmedAt,
          executionTimestamp: nowDone,
          summary: output.slice(0, 240),
          result: output.slice(0, 280),
          error: failureReasonText ?? null,
          failureReason: failureReasonText ?? null,
          createdAt: nowDone,
        });
      }

      const updatedPlan: TaskPlan = enrichTaskPlanWorkflow(
        {
          ...plan,
          status: nextPlanStatus,
          executionState: nextExecutionState,
          steps: updatedSteps,
          verificationPassed: latestVerificationPassed,
          executionAudit: [...(plan.executionAudit ?? []), stepAuditEntry].slice(-100),
          synthesis:
            allCompleted || anyFailed
              ? updatedSteps
                  .filter((s) => s.output)
                  .map((s) => `### ${s.stepNumber}. ${s.title} (${s.status})\n${s.output ?? ''}`)
                  .join('\n\n')
              : plan.synthesis,
          updatedAt: nowDone,
        },
        {
          executionState: nextExecutionState,
          memoriesCount: memories.length,
          ragCount: ragCitations.length,
          kgCount: kgResult.entities.length,
        }
      );

      const saved = saveTaskPlan(updatedPlan, workspaceId);
      const run = insertAgentRun(
        {
          id: makeId('run'),
          agentId: targetStep.agent,
          conversationId: plan.conversationId,
          taskPlanId: plan.id,
          prompt: `${targetStep.title}: ${targetStep.action}`,
          output,
          language: plan.language,
          status: stepFailed ? 'failed' : 'completed',
          executionStatus,
          durationMs,
          retriesAttempted,
          verification,
          sources,
          researchSummary,
          browserActions,
          screenshots,
          ragCitations,
          kgFacts: kgResult.entities,
          toolExecutions,
          structuredOutput,
          createdAt: nowDone,
        },
        workspaceId
      );

      if (stepFailed) {
        stepOutcome = { failed: true };
      }

      res.json({
        taskPlan: saved,
        agentRun: run,
        verification,
        sources,
        researchSummary,
        browserActions,
        screenshots,
        toolExecutions,
        structuredOutput,
        executionStatus,
        retriesAttempted,
        recoverable: Boolean(researchFailed),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, requestLang || plan.language);
      const recoverable = isRecoverableExecutionError({
        status: formatted.status,
        code: formatted.code,
        message: formatted.message,
      });
      stepOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      const nowErr = new Date().toISOString();
      const failedSteps = runningSteps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              status: 'failed' as const,
              retryCount: Math.max(s.retryCount ?? 0, attempt > 1 ? attempt - 1 : 0),
              lastError: formatted.message,
              output: `Error: ${formatted.message}`,
            }
          : s
      );
      const anyPendingErr = failedSteps.some((s) => !s.skipped && s.status === 'pending');
      const nextStatusErr = batchMode && anyPendingErr ? ('in_progress' as const) : ('failed' as const);
      const nextExecErr = batchMode && anyPendingErr ? ('running' as const) : ('failed' as const);
      const errAuditEntry: ExecutionAuditEntry = {
        taskId: plan.id,
        stepId: targetStep.id,
        stepNumber: targetStep.stepNumber,
        agentId: targetStep.agent,
        approvalTimestamp: approvalTimestamp ?? targetStep.confirmedAt,
        executionTimestamp: nowErr,
        status: 'failed',
        failureReason: formatted.message,
      };
      insertToolAuditLog({
        id: makeId('taudit'),
        workspaceId,
        taskPlanId: plan.id,
        taskId: plan.id,
        agentId: targetStep.agent,
        toolId: 'memory_retrieval',
        action: `${targetStep.title}: ${targetStep.action}`.slice(0, 120),
        status: 'failed',
        connected: true,
        requiresApproval: false,
        durationMs: 0,
        approvalTimestamp: approvalTimestamp ?? targetStep.confirmedAt,
        executionTimestamp: nowErr,
        summary: formatted.message.slice(0, 240),
        error: formatted.message,
        failureReason: formatted.message,
        createdAt: nowErr,
      });
      const savedErr = saveTaskPlan(
        enrichTaskPlanWorkflow(
          {
            ...plan,
            status: nextStatusErr,
            executionState: nextExecErr,
            steps: failedSteps,
            executionAudit: [...(plan.executionAudit ?? []), errAuditEntry].slice(-100),
            updatedAt: nowErr,
          },
          {
            executionState: nextExecErr,
            memoriesCount: memories.length,
            ragCount: ragCitations.length,
            kgCount: kgResult.entities.length,
          }
        ),
        workspaceId
      );
      insertAgentRun(
        {
          id: makeId('run'),
          agentId: targetStep.agent,
          conversationId: plan.conversationId,
          taskPlanId: plan.id,
          prompt: `${targetStep.title}: ${targetStep.action}`,
          output: `Execution failed (${formatted.code}): ${formatted.message}`,
          language: plan.language,
          status: 'failed',
          durationMs: 0,
          createdAt: nowErr,
        },
        workspaceId
      );
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        rawError: formatted.rawError,
        retryAfterSeconds: formatted.retryAfterSeconds,
        retriesAttempted: formatted.retriesAttempted,
        recoverable,
        taskPlan: savedErr,
      });
    } finally {
      slot.release(stepOutcome);
    }
  });

  // Master Brain: Batch Approval, Pause, Resume, Stop & Confirmation Gate Control
  app.post('/api/master-brain/plan-control', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const planId = typeof req.body?.planId === 'string' ? req.body.planId.trim() : '';
    const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
    const stepId = typeof req.body?.stepId === 'string' ? req.body.stepId.trim() : '';

    const plan = getTaskPlan(planId, workspaceId);
    if (!plan) {
      res.status(404).json({ error: 'Task plan not found.' });
      return;
    }

    const now = new Date().toISOString();
    let updatedSteps = plan.steps;
    let nextStatus = plan.status;
    let nextExecState = plan.executionState ?? 'idle';
    let batchApprovedAt = plan.batchApprovedAt;
    let pausedAt = plan.pausedAt;
    let stoppedAt = plan.stoppedAt;
    let taskAuthorization = plan.taskAuthorization;
    const auditAdditions: ExecutionAuditEntry[] = [];

    if (action === 'approve_all') {
      batchApprovedAt = now;
      nextStatus = 'in_progress';
      nextExecState = 'running';
      pausedAt = undefined;
      stoppedAt = undefined;
      taskAuthorization = {
        authorized: true,
        scope: 'safe_autonomous_execution',
        approvedAt: now,
        approvedBy: workspaceId,
        approvalAction: 'approve_all',
      };
      updatedSteps = updatedSteps.map((s) => {
        const strictGate = detectSensitiveConfirmationGate(s, plan.language);
        return {
          ...s,
          ...(s.status === 'failed' ? { status: 'pending' as const, lastError: undefined } : {}),
          requiresConfirmation: strictGate.requiresConfirmation,
          confirmationCategory: strictGate.requiresConfirmation
            ? s.confirmationCategory ?? strictGate.category
            : undefined,
          confirmationReason: strictGate.requiresConfirmation
            ? s.confirmationReason ?? strictGate.reason
            : undefined,
        };
      });
      auditAdditions.push({
        taskId: plan.id,
        agentId: 'master',
        approvalTimestamp: now,
        executionTimestamp: now,
        status: 'authorized',
        result: 'Persistent task-level authorization saved via APPROVE & EXECUTE.',
      });
      insertToolAuditLog({
        id: makeId('taudit'),
        workspaceId,
        taskPlanId: plan.id,
        taskId: plan.id,
        agentId: 'master',
        toolId: 'workflow_automation',
        action: 'task_approve_and_execute',
        status: 'completed',
        connected: true,
        requiresApproval: false,
        durationMs: 0,
        approvalTimestamp: now,
        executionTimestamp: now,
        summary: 'Task-level safe autonomous execution authorized.',
        result: 'authorized',
        createdAt: now,
      });
    } else if (action === 'pause') {
      nextStatus = plan.status === 'completed' ? 'completed' : 'in_progress';
      nextExecState = 'paused';
      pausedAt = now;
      updatedSteps = updatedSteps.map((s) =>
        s.status === 'in_progress' ? { ...s, status: 'pending' as const } : s
      );
      auditAdditions.push({
        taskId: plan.id,
        agentId: 'master',
        approvalTimestamp: batchApprovedAt,
        executionTimestamp: now,
        status: 'paused',
        result: 'Autonomous execution paused by user.',
      });
    } else if (action === 'resume') {
      batchApprovedAt = batchApprovedAt ?? now;
      nextStatus = 'in_progress';
      nextExecState = 'running';
      pausedAt = undefined;
      stoppedAt = undefined;
      taskAuthorization = {
        authorized: true,
        scope: 'safe_autonomous_execution',
        approvedAt: taskAuthorization?.approvedAt ?? batchApprovedAt,
        approvedBy: workspaceId,
        approvalAction: 'resume',
      };
      updatedSteps = updatedSteps.map((s) => {
        const strictGate = detectSensitiveConfirmationGate(s, plan.language);
        return {
          ...s,
          requiresConfirmation: strictGate.requiresConfirmation,
          confirmationCategory: strictGate.requiresConfirmation
            ? s.confirmationCategory ?? strictGate.category
            : undefined,
          confirmationReason: strictGate.requiresConfirmation
            ? s.confirmationReason ?? strictGate.reason
            : undefined,
        };
      });
      auditAdditions.push({
        taskId: plan.id,
        agentId: 'master',
        approvalTimestamp: taskAuthorization.approvedAt,
        executionTimestamp: now,
        status: 'authorized',
        result: 'Autonomous execution resumed with persistent task authorization.',
      });
    } else if (action === 'stop') {
      const anyFailed = updatedSteps.some((s) => s.status === 'failed');
      // Requirement 15: Never display Completed unless actual operation succeeded
      nextStatus = anyFailed ? 'failed' : plan.steps.some((s) => s.status === 'completed') ? 'in_progress' : 'planned';
      nextExecState = 'stopped';
      stoppedAt = now;
      pausedAt = undefined;
      updatedSteps = updatedSteps.map((s) =>
        s.status === 'in_progress' ? { ...s, status: 'pending' as const } : s
      );
      auditAdditions.push({
        taskId: plan.id,
        agentId: 'master',
        approvalTimestamp: batchApprovedAt,
        executionTimestamp: now,
        status: 'stopped',
        result: 'Autonomous execution stopped by user.',
      });
    } else if (action === 'confirm_step') {
      if (!stepId) {
        res.status(400).json({ error: 'stepId is required for confirm_step.' });
        return;
      }
      updatedSteps = updatedSteps.map((s) =>
        s.id === stepId ? { ...s, confirmedAt: now, status: 'pending' as const } : s
      );
      nextStatus = 'in_progress';
      nextExecState = 'running';
      auditAdditions.push({
        taskId: plan.id,
        stepId,
        agentId: 'master',
        approvalTimestamp: now,
        executionTimestamp: now,
        status: 'authorized',
        result: 'Explicit confirmation granted for critical gated step.',
      });
    } else if (action === 'skip_step') {
      if (!stepId) {
        res.status(400).json({ error: 'stepId is required for skip_step.' });
        return;
      }
      updatedSteps = updatedSteps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              skipped: true,
              status: 'pending' as const,
              output: 'Skipped by user at confirmation gate.',
            }
          : s
      );
      nextStatus = 'in_progress';
      nextExecState = 'running';
      auditAdditions.push({
        taskId: plan.id,
        stepId,
        agentId: 'master',
        approvalTimestamp: batchApprovedAt,
        executionTimestamp: now,
        status: 'skipped',
        result: 'Critical gated step skipped by user.',
      });
    } else {
      res.status(400).json({ error: 'Invalid plan-control action.' });
      return;
    }

    const updatedPlan = enrichTaskPlanWorkflow(
      {
        ...plan,
        status: nextStatus,
        executionState: nextExecState,
        batchApprovedAt,
        taskAuthorization,
        pausedAt,
        stoppedAt,
        steps: updatedSteps,
        executionAudit: [...(plan.executionAudit ?? []), ...auditAdditions].slice(-100),
        updatedAt: now,
      },
      { executionState: nextExecState }
    );
    const saved = saveTaskPlan(updatedPlan, workspaceId);
    res.json({ ok: true, taskPlan: saved });
  });

  // Master Brain: Single-Call Autonomous End-to-End Execution ("APPROVE & EXECUTE")
  app.post('/api/master-brain/execute-all', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const planId = typeof req.body?.planId === 'string' ? req.body.planId.trim() : '';
    const approve = req.body?.approve !== false;

    const initialPlan = getTaskPlan(planId, workspaceId);
    if (!initialPlan) {
      res.status(404).json({ error: 'Task plan not found.' });
      return;
    }

    const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
    const nowApprove = new Date().toISOString();

    if (!approve && !initialPlan.taskAuthorization?.authorized && !initialPlan.batchApprovedAt) {
      res.status(403).json({
        error: 'Task authorization required. Click APPROVE & EXECUTE to authorize execution.',
        code: 'AUTHORIZATION_REQUIRED',
      });
      return;
    }

    let currentPlan: TaskPlan = initialPlan;
    if (approve || !currentPlan.taskAuthorization?.authorized) {
      const approvalTs = currentPlan.taskAuthorization?.approvedAt ?? currentPlan.batchApprovedAt ?? nowApprove;
      const normalizedSteps = currentPlan.steps.map((s) => {
        const strictGate = detectSensitiveConfirmationGate(s, currentPlan.language);
        return {
          ...s,
          ...(s.status === 'failed' ? { status: 'pending' as const, lastError: undefined } : {}),
          requiresConfirmation: strictGate.requiresConfirmation,
          confirmationCategory: strictGate.requiresConfirmation
            ? s.confirmationCategory ?? strictGate.category
            : undefined,
          confirmationReason: strictGate.requiresConfirmation
            ? s.confirmationReason ?? strictGate.reason
            : undefined,
        };
      });
      currentPlan = saveTaskPlan(
        enrichTaskPlanWorkflow(
          {
            ...currentPlan,
            status: 'in_progress',
            executionState: 'running',
            batchApprovedAt: approvalTs,
            pausedAt: undefined,
            stoppedAt: undefined,
            taskAuthorization: {
              authorized: true,
              scope: 'safe_autonomous_execution',
              approvedAt: approvalTs,
              approvedBy: workspaceId,
              approvalAction: currentPlan.executionState === 'paused' ? 'resume' : 'approve_all',
            },
            steps: normalizedSteps,
            executionAudit: [
              ...(currentPlan.executionAudit ?? []),
              {
                taskId: currentPlan.id,
                agentId: 'master' as const,
                approvalTimestamp: approvalTs,
                executionTimestamp: nowApprove,
                status: 'authorized',
                result: 'Single-call autonomous execution authorized.',
              },
            ].slice(-100),
            updatedAt: nowApprove,
          },
          { executionState: 'running', memoriesCount: memories.length }
        ),
        workspaceId
      );
      insertToolAuditLog({
        id: makeId('taudit'),
        workspaceId,
        taskPlanId: currentPlan.id,
        taskId: currentPlan.id,
        agentId: 'master',
        toolId: 'workflow_automation',
        action: 'execute_all_authorized',
        status: 'completed',
        connected: true,
        requiresApproval: false,
        durationMs: 0,
        approvalTimestamp: approvalTs,
        executionTimestamp: nowApprove,
        summary: 'Persistent task authorization granted for autonomous execution.',
        result: 'authorized',
        createdAt: nowApprove,
      });
    }

    const executedStepIds: string[] = [];
    const failedStepIds: string[] = [];

    for (let i = 0; i < currentPlan.steps.length; i++) {
      const freshPlan = getTaskPlan(currentPlan.id, workspaceId);
      if (!freshPlan) break;
      currentPlan = freshPlan;
      if (freshPlan.executionState === 'paused' || freshPlan.executionState === 'stopped') {
        res.json({
          ok: false,
          paused: freshPlan.executionState === 'paused',
          stopped: freshPlan.executionState === 'stopped',
          executedStepIds,
          failedStepIds,
          taskPlan: freshPlan,
        });
        return;
      }

      const step = currentPlan.steps[i];
      if (step.status === 'completed' || step.skipped) continue;

      const gate = detectSensitiveConfirmationGate(step, currentPlan.language);
      if (gate.requiresConfirmation && !step.confirmedAt) {
        const nowGate = new Date().toISOString();
        const waitingSteps = currentPlan.steps.map((s) =>
          s.id === step.id
            ? {
                ...s,
                requiresConfirmation: true,
                confirmationCategory: s.confirmationCategory ?? gate.category ?? 'external_action',
                confirmationReason: s.confirmationReason ?? gate.reason,
              }
            : s
        );
        const savedWaiting = saveTaskPlan(
          enrichTaskPlanWorkflow(
            {
              ...currentPlan,
              status: 'in_progress',
              executionState: 'waiting_for_confirmation',
              steps: waitingSteps,
              updatedAt: nowGate,
            },
            { executionState: 'waiting_for_confirmation', memoriesCount: memories.length }
          ),
          workspaceId
        );
        res.json({
          ok: false,
          requiresConfirmation: true,
          confirmationCategory: gate.category ?? 'external_action',
          confirmationReason: gate.reason,
          executedStepIds,
          failedStepIds,
          taskPlan: savedWaiting,
        });
        return;
      }

      const approvalTs = currentPlan.taskAuthorization?.approvedAt ?? currentPlan.batchApprovedAt ?? nowApprove;
      const ragCitations = queryRagHybrid({ workspaceId, query: `${currentPlan.goal} ${step.action}`, topK: 5 });
      const kgResult = queryKnowledgeGraph({ workspaceId, query: `${currentPlan.goal} ${step.action}`, topK: 5 });
      const maxAttempts = (step.maxRetries ?? 2) + 1;
      let stepCompleted = false;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const recheckPlan = getTaskPlan(currentPlan.id, workspaceId);
        if (recheckPlan && (recheckPlan.executionState === 'paused' || recheckPlan.executionState === 'stopped')) {
          res.json({
            ok: false,
            paused: recheckPlan.executionState === 'paused',
            stopped: recheckPlan.executionState === 'stopped',
            executedStepIds,
            failedStepIds,
            taskPlan: recheckPlan,
          });
          return;
        }

        const nowStepStart = new Date().toISOString();
        currentPlan = saveTaskPlan(
          enrichTaskPlanWorkflow(
            {
              ...currentPlan,
              status: 'in_progress',
              executionState: 'running',
              steps: currentPlan.steps.map((s) =>
                s.id === step.id
                  ? {
                      ...s,
                      status: 'in_progress' as const,
                      startedAt: s.startedAt ?? nowStepStart,
                      retryCount: Math.max(s.retryCount ?? 0, attempt - 1),
                    }
                  : s
              ),
              updatedAt: nowStepStart,
            },
            { executionState: 'running', activeStepId: step.id, memoriesCount: memories.length }
          ),
          workspaceId
        );

        const priorSteps = currentPlan.steps.slice(0, i);
        const priorContext = [
          priorSteps.length > 0
            ? `Prior Step Status Ledger:\n${priorSteps.map((s) => `- Step ${s.stepNumber} [${s.agent.toUpperCase()}] "${s.title}": status=${s.status}`).join('\n')}`
            : '',
          priorSteps.some((s) => s.output)
            ? `Prior Specialist Outputs:\n${priorSteps.filter((s) => s.output).map((s) => `Step ${s.stepNumber} (${s.agent} — ${s.title}, status: ${s.status}):\n${s.output}`).join('\n\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');
        const priorSources = priorSteps.flatMap((s) => s.sources ?? []);

        try {
          const agentRes = await runSpecialistAgent({
            agentId: step.agent,
            prompt: `Goal: ${currentPlan.goal}\nStep ${step.stepNumber}: ${step.title}\nAction: ${step.action}`,
            language: currentPlan.language,
            memories,
            workspaceId,
            ragCitations,
            kgResult,
            priorContext: priorContext || undefined,
            priorSources: priorSources.length > 0 ? priorSources : undefined,
            approvedStepKeys: [`${step.stepNumber}:${step.agent}`, '*'],
            confirmed: Boolean(step.confirmedAt || !gate.requiresConfirmation),
            taskPlanId: currentPlan.id,
            taskId: currentPlan.id,
            approvalTimestamp: approvalTs,
            allowLoopbackForTest: options.allowLoopbackForTest,
            browserDriver: options.browserDriver,
            browserRunner: options.browserRunner,
            webResearchRunner: options.webResearchRunner,
            synthesizeRunner: options.synthesizeRunner,
          });

          const nowStepEnd = new Date().toISOString();
          if (agentRes.browserRequiresApproval) {
            const reason =
              agentRes.browserApprovalAction?.reason ||
              'Action requires explicit user confirmation before continuing.';
            const savedWait = saveTaskPlan(
              enrichTaskPlanWorkflow(
                {
                  ...currentPlan,
                  status: 'in_progress',
                  executionState: 'waiting_for_confirmation',
                  steps: currentPlan.steps.map((s) =>
                    s.id === step.id
                      ? {
                          ...s,
                          status: 'pending' as const,
                          requiresConfirmation: true,
                          confirmationCategory: 'external_action' as const,
                          confirmationReason: reason,
                          browserActions: agentRes.browserActions,
                          toolExecutions: agentRes.toolExecutions,
                          output: agentRes.output,
                          durationMs: agentRes.durationMs,
                        }
                      : s
                  ),
                  updatedAt: nowStepEnd,
                },
                { executionState: 'waiting_for_confirmation' }
              ),
              workspaceId
            );
            res.json({
              ok: false,
              requiresConfirmation: true,
              confirmationCategory: 'external_action',
              confirmationReason: reason,
              executedStepIds,
              failedStepIds,
              taskPlan: savedWait,
            });
            return;
          }

          const verificationFailed =
            step.agent === 'verification' &&
            Boolean(agentRes.verification) &&
            !agentRes.verification?.passed;
          const stepFailed =
            Boolean(agentRes.researchFailed) ||
            Boolean(agentRes.browserFailed) ||
            Boolean(agentRes.browserBlocked) ||
            verificationFailed ||
            agentRes.executionStatus === 'failed';

          const failReason = stepFailed
            ? agentRes.verification?.failures?.[0] ||
              agentRes.researchSummary?.failureReason ||
              agentRes.output.slice(0, 240)
            : undefined;

          if (stepFailed && attempt < maxAttempts && Boolean(agentRes.researchFailed)) {
            continue;
          }

          if (!agentRes.toolExecutions || agentRes.toolExecutions.length === 0) {
            insertToolAuditLog({
              id: makeId('taudit'),
              workspaceId,
              taskPlanId: currentPlan.id,
              taskId: currentPlan.id,
              agentId: step.agent,
              toolId: 'memory_retrieval',
              action: `${step.title}: ${step.action}`.slice(0, 120),
              status: stepFailed ? 'failed' : 'completed',
              connected: true,
              requiresApproval: false,
              durationMs: agentRes.durationMs,
              approvalTimestamp: approvalTs,
              executionTimestamp: nowStepEnd,
              summary: agentRes.output.slice(0, 240),
              result: agentRes.output.slice(0, 280),
              error: failReason ?? null,
              failureReason: failReason ?? null,
              createdAt: nowStepEnd,
            });
          }

          currentPlan = saveTaskPlan(
            enrichTaskPlanWorkflow(
              {
                ...currentPlan,
                status: 'in_progress',
                executionState: 'running',
                verificationPassed:
                  step.agent === 'verification' && agentRes.verification
                    ? agentRes.verification.passed
                    : currentPlan.verificationPassed,
                steps: currentPlan.steps.map((s) =>
                  s.id === step.id
                    ? {
                        ...s,
                        status: stepFailed ? ('failed' as const) : ('completed' as const),
                        output: agentRes.output,
                        durationMs: agentRes.durationMs,
                        completedAt: stepFailed ? undefined : nowStepEnd,
                        lastError: failReason,
                        verification: agentRes.verification,
                        sources: agentRes.sources,
                        researchSummary: agentRes.researchSummary,
                        browserActions: agentRes.browserActions,
                        toolExecutions: agentRes.toolExecutions,
                      }
                    : s
                ),
                executionAudit: [
                  ...(currentPlan.executionAudit ?? []),
                  {
                    taskId: currentPlan.id,
                    stepId: step.id,
                    stepNumber: step.stepNumber,
                    agentId: step.agent,
                    toolId: agentRes.toolExecutions?.[0]?.toolId,
                    approvalTimestamp: approvalTs,
                    executionTimestamp: nowStepEnd,
                    status: stepFailed ? 'failed' : 'completed',
                    result: agentRes.output.slice(0, 280),
                    ...(failReason ? { failureReason: failReason } : {}),
                  },
                ].slice(-100),
                updatedAt: nowStepEnd,
              },
              { executionState: 'running', memoriesCount: memories.length }
            ),
            workspaceId
          );

          insertAgentRun(
            {
              id: makeId('run'),
              agentId: step.agent,
              conversationId: currentPlan.conversationId,
              taskPlanId: currentPlan.id,
              prompt: `${step.title}: ${step.action}`,
              output: agentRes.output,
              language: currentPlan.language,
              status: stepFailed ? 'failed' : 'completed',
              executionStatus: agentRes.executionStatus,
              durationMs: agentRes.durationMs,
              retriesAttempted: agentRes.retriesAttempted,
              verification: agentRes.verification,
              sources: agentRes.sources,
              researchSummary: agentRes.researchSummary,
              browserActions: agentRes.browserActions,
              screenshots: agentRes.screenshots,
              ragCitations,
              kgFacts: kgResult.entities,
              toolExecutions: agentRes.toolExecutions,
              structuredOutput: agentRes.structuredOutput,
              createdAt: nowStepEnd,
            },
            workspaceId
          );

          if (stepFailed) {
            failedStepIds.push(step.id);
          } else {
            executedStepIds.push(step.id);
          }
          stepCompleted = true;
          break;
        } catch (err) {
          const formatted = formatGeminiError(err, currentPlan.language);
          const recoverable = isRecoverableExecutionError({
            status: formatted.status,
            code: formatted.code,
            message: formatted.message,
          });
          if (recoverable && attempt < maxAttempts) {
            continue;
          }
          const nowErr = new Date().toISOString();
          insertToolAuditLog({
            id: makeId('taudit'),
            workspaceId,
            taskPlanId: currentPlan.id,
            taskId: currentPlan.id,
            agentId: step.agent,
            toolId: 'memory_retrieval',
            action: `${step.title}: ${step.action}`.slice(0, 120),
            status: 'failed',
            connected: true,
            requiresApproval: false,
            durationMs: 0,
            approvalTimestamp: approvalTs,
            executionTimestamp: nowErr,
            summary: formatted.message.slice(0, 240),
            error: formatted.message,
            failureReason: formatted.message,
            createdAt: nowErr,
          });
          currentPlan = saveTaskPlan(
            enrichTaskPlanWorkflow(
              {
                ...currentPlan,
                status: 'in_progress',
                executionState: 'running',
                steps: currentPlan.steps.map((s) =>
                  s.id === step.id
                    ? {
                        ...s,
                        status: 'failed' as const,
                        lastError: formatted.message,
                        output: `Error: ${formatted.message}`,
                      }
                    : s
                ),
                executionAudit: [
                  ...(currentPlan.executionAudit ?? []),
                  {
                    taskId: currentPlan.id,
                    stepId: step.id,
                    stepNumber: step.stepNumber,
                    agentId: step.agent,
                    approvalTimestamp: approvalTs,
                    executionTimestamp: nowErr,
                    status: 'failed',
                    failureReason: formatted.message,
                  },
                ].slice(-100),
                updatedAt: nowErr,
              },
              { executionState: 'running', memoriesCount: memories.length }
            ),
            workspaceId
          );
          failedStepIds.push(step.id);
          stepCompleted = true;
          break;
        }
      }

      if (!stepCompleted && !failedStepIds.includes(step.id)) {
        failedStepIds.push(step.id);
      }
    }

    // Finalize Stage 7 (IMPROVE) strictly when all steps completed AND verification passed
    const nowFinal = new Date().toISOString();
    const anyFailedFinal = currentPlan.steps.some((s) => s.status === 'failed');
    const anySkippedFinal = currentPlan.steps.some((s) => s.skipped);
    const allCompletedFinal = currentPlan.steps.every((s) => !s.skipped && s.status === 'completed');
    const verificationStepFinal = currentPlan.steps.find((s) => s.agent === 'verification');
    const verifyPassedFinal = verificationStepFinal
      ? Boolean(verificationStepFinal.verification?.passed ?? currentPlan.verificationPassed)
      : currentPlan.verificationPassed !== false;

    if (anyFailedFinal || !allCompletedFinal || !verifyPassedFinal) {
      const blockedReason = anyFailedFinal
        ? `Execution finished with ${failedStepIds.length || currentPlan.steps.filter((s) => s.status === 'failed').length} failed step(s).`
        : !verifyPassedFinal
        ? 'Verification Agent did not pass — cannot mark Completed.'
        : anySkippedFinal
        ? 'A confirmation-gated step was skipped — workflow finished without full completion.'
        : 'Not all steps completed.';
      const nextExecFinal = anyFailedFinal || !verifyPassedFinal ? ('failed' as const) : ('stopped' as const);
      const nextStatusFinal = anyFailedFinal || !verifyPassedFinal ? ('failed' as const) : ('in_progress' as const);
      const savedFailed = saveTaskPlan(
        enrichTaskPlanWorkflow(
          {
            ...currentPlan,
            status: nextStatusFinal,
            executionState: nextExecFinal,
            verificationPassed: verifyPassedFinal,
            improvementSummary: blockedReason,
            synthesis: currentPlan.steps
              .filter((s) => s.output)
              .map((s) => `### ${s.stepNumber}. ${s.title} (${s.status})\n${s.output ?? ''}`)
              .join('\n\n'),
            updatedAt: nowFinal,
          },
          { executionState: nextExecFinal }
        ),
        workspaceId
      );
      res.json({
        ok: false,
        error: blockedReason,
        executedStepIds,
        failedStepIds,
        taskPlan: savedFailed,
      });
      return;
    }

    const baseSynthesis = currentPlan.steps
      .filter((s) => s.output)
      .map((s) => `### ${s.stepNumber}. ${s.title} (${s.status})\n${s.output ?? ''}`)
      .join('\n\n');
    const improvementMarkdown = [
      '### Stage 7 — Continuous Improvement (IMPROVE)',
      `- **Checks Verified:** All ${currentPlan.steps.length} workflow steps completed and verified.`,
      `- **Audit Trail:** ${executedStepIds.length} steps executed under persistent task authorization.`,
    ].join('\n');

    const savedCompleted = saveTaskPlan(
      enrichTaskPlanWorkflow(
        {
          ...currentPlan,
          status: 'completed',
          executionState: 'completed',
          verificationPassed: true,
          improvementSummary: improvementMarkdown,
          synthesis: [baseSynthesis, improvementMarkdown].filter(Boolean).join('\n\n---\n\n'),
          updatedAt: nowFinal,
        },
        { executionState: 'completed', memoriesCount: memories.length }
      ),
      workspaceId
    );

    res.json({
      ok: true,
      executedStepIds,
      failedStepIds,
      taskPlan: savedCompleted,
    });
  });

  // Master Brain: Finalize Stage 7 (IMPROVE) strictly after all steps and VERIFY pass
  app.post('/api/master-brain/finalize-improve', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const planId = typeof req.body?.planId === 'string' ? req.body.planId.trim() : '';

    const plan = getTaskPlan(planId, workspaceId);
    if (!plan) {
      res.status(404).json({ error: 'Task plan not found.' });
      return;
    }

    const now = new Date().toISOString();
    const anyFailed = plan.steps.some((s) => s.status === 'failed');
    const anySkipped = plan.steps.some((s) => s.skipped);
    const allCompleted = plan.steps.every((s) => !s.skipped && s.status === 'completed');
    const verificationStep = plan.steps.find((s) => s.agent === 'verification');
    const verifyPassed = verificationStep
      ? Boolean(verificationStep.verification?.passed ?? plan.verificationPassed)
      : plan.verificationPassed !== false;

    if (anyFailed || !allCompleted || !verifyPassed) {
      const blockedReason = anyFailed
        ? 'One or more workflow steps failed.'
        : !verifyPassed
        ? 'Verification Agent did not pass — cannot mark Completed.'
        : anySkipped
        ? 'A confirmation-gated step was skipped — workflow finished without full completion.'
        : 'Not all steps have completed.';
      const nextExecState = anyFailed || !verifyPassed ? 'failed' : 'stopped';
      const nextStatus = anyFailed || !verifyPassed ? 'failed' : 'in_progress';
      const uncompletedPlan = enrichTaskPlanWorkflow(
        {
          ...plan,
          status: nextStatus,
          executionState: nextExecState,
          verificationPassed: verifyPassed,
          improvementSummary: blockedReason,
          updatedAt: now,
        },
        { executionState: nextExecState }
      );
      const saved = saveTaskPlan(uncompletedPlan, workspaceId);
      res.json({ ok: false, error: blockedReason, taskPlan: saved });
      return;
    }

    const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
    const ragCitations = queryRagHybrid({ workspaceId, query: plan.goal, topK: 5 });
    const kgResult = queryKnowledgeGraph({ workspaceId, query: plan.goal, topK: 5 });
    const subtasks = plan.steps.map((s) => ({
      id: s.id,
      stepNumber: s.stepNumber,
      title: s.title,
      agent: s.agent,
      action: s.action,
      rationale: s.rationale,
      status: 'completed' as const,
      output: s.output,
      durationMs: s.durationMs,
      sources: s.sources,
      browserActions: s.browserActions,
      verification: s.verification,
    }));

    const improvementReport = buildContinuousImprovementReport({
      goal: plan.goal,
      language: plan.language,
      subtasks,
      conflicts: [],
      verification: verificationStep?.verification,
      sharedKnowledge: {
        memoryCount: memories.length,
        ragCitationCount: ragCitations.length,
        kgEntityCount: kgResult.entities.length,
        kgRelationCount: kgResult.relations.length,
        recentVerifiedRunsUsed: 0,
        untrustedSourceCount: 0,
      },
      degradedMode: false,
      usedGemini: true,
      usedOpenRouter: false,
    });

    const improvementMarkdown = [
      '### Stage 7 — Continuous Improvement (IMPROVE)',
      `- **Checks Verified:** ${improvementReport.mistakesAnalyzed.join(' ')}`,
      `- **Weaknesses & Gaps:** ${improvementReport.weaknessesIdentified.join(' ')}`,
      `- **Next Improvements:** ${improvementReport.suggestedImprovements.join(' ')}`,
      `- **Pre-Deploy Guardrails:** ${improvementReport.preDeployChecks.join(' ')}`,
    ].join('\n');

    const baseSynthesis = plan.steps
      .filter((s) => s.output)
      .map((s) => `### ${s.stepNumber}. ${s.title} (${s.status})\n${s.output ?? ''}`)
      .join('\n\n');

    if (verificationStep?.verification?.passed) {
      ingestExtractedKnowledgeIntoGraph({
        workspaceId,
        title: `Verified Plan: ${plan.goal.slice(0, 100)}`,
        content: baseSynthesis.slice(0, 1600),
        language: plan.language,
        sourceType: 'agent_run',
        sourceId: plan.id,
        trustLevel: 'user_verified',
      });
    }

    const completedPlan = enrichTaskPlanWorkflow(
      {
        ...plan,
        status: 'completed',
        executionState: 'completed',
        pausedAt: undefined,
        stoppedAt: undefined,
        verificationPassed: true,
        improvementSummary: improvementMarkdown,
        synthesis: [baseSynthesis, improvementMarkdown].filter(Boolean).join('\n\n---\n\n'),
        updatedAt: now,
      },
      {
        executionState: 'completed',
        memoriesCount: memories.length,
        ragCount: ragCitations.length,
        kgCount: kgResult.entities.length,
      }
    );

    const saved = saveTaskPlan(completedPlan, workspaceId);
    insertAgentRun(
      {
        id: makeId('run'),
        agentId: 'master',
        conversationId: plan.conversationId,
        taskPlanId: plan.id,
        prompt: `Master Brain IMPROVE Finalization: ${plan.goal}`,
        output: improvementMarkdown,
        language: plan.language,
        status: 'completed',
        durationMs: 1,
        verification: verificationStep?.verification,
        ragCitations,
        kgFacts: kgResult.entities,
        createdAt: now,
      },
      workspaceId
    );

    res.json({
      ok: true,
      taskPlan: saved,
      improvementReport,
    });
  });

  app.get('/api/task-plans', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const conversationId =
      typeof req.query.conversationId === 'string' ? req.query.conversationId : undefined;
    const taskPlans = listTaskPlans(workspaceId, conversationId);
    res.json({ taskPlans });
  });

  // Direct Specialist Agent Execution
  app.post('/api/agents/run', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const agentId = normalizeAgent(req.body?.agentId);
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const language = resolveRequestLanguage(req);
    const conversationId =
      typeof req.body?.conversationId === 'string' ? req.body.conversationId : null;

    if (!prompt) {
      res.status(400).json({ error: 'Agent task prompt is required.' });
      return;
    }

    const inputCheck = validateExecutionInput({
      agentId,
      prompt,
      language,
      workspaceId,
      confirmed: req.body?.confirmed,
      toolParams: req.body?.toolParams,
    });
    if (!inputCheck.valid) {
      res.status(400).json({ error: inputCheck.error, code: inputCheck.code });
      return;
    }

    const domainCheck = validateDomainPolicyInputs(
      req.body?.allowedDomains,
      req.body?.blockedDomains
    );
    if (!domainCheck.ok) {
      res.status(400).json({
        error: domainCheck.error,
        code: 'INVALID_DOMAIN_FILTER',
      });
      return;
    }

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'agent',
      fingerprint: `${agentId}:${prompt.toLowerCase()}`,
      language,
      ignoreCooldown: true,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
      });
      return;
    }

    let agentOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    try {
      const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
      const ragCitations = queryRagHybrid({
        workspaceId,
        query: prompt,
        topK: 4,
      });
      const kgResult = queryKnowledgeGraph({
        workspaceId,
        query: prompt,
        topK: 5,
      });
      if (ragCitations.length > 0) {
        recordProviderCall('local-rag');
        recordProviderSuccess('local-rag');
      }
      const browserActionsInput = Array.isArray(req.body?.actions)
        ? (req.body.actions as BrowserInstructionStep[])
        : undefined;
      const allowedDomains = domainCheck.allowedDomains;
      const blockedDomains = domainCheck.blockedDomains;
      const captureScreenshot = Boolean(req.body?.captureScreenshot);
      const confirmed = Boolean(req.body?.confirmed);
      const toolParams =
        req.body?.toolParams && typeof req.body.toolParams === 'object' && !Array.isArray(req.body.toolParams)
          ? (req.body.toolParams as Record<string, unknown>)
          : undefined;

      const preferLlm = Boolean(req.body?.preferLlm);
      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const llmUnavailable =
        usageBefore.budgetExceeded ||
        ((!isProviderConfigured('gemini') || isProviderInCooldown('gemini')) &&
          !isOpenRouterAvailable());

      const {
        output,
        durationMs,
        verification,
        sources,
        researchSummary,
        researchFailed,
        structuredReport,
        browserActions,
        screenshots,
        browserRequiresApproval,
        browserApprovalAction,
        browserFailed,
        toolExecutions,
        structuredOutput,
        executionStatus,
        retriesAttempted,
        usedLlm,
        providerUsed,
        fallbackUsed: specialistFallbackUsed,
        modelUsed,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
      } = await runSpecialistAgent({
        agentId,
        prompt,
        language,
        memories,
        workspaceId,
        ragCitations,
        kgResult,
        priorSources: Array.isArray(req.body?.priorSources) ? req.body.priorSources : undefined,
        priorContext: typeof req.body?.priorContext === 'string' ? req.body.priorContext : undefined,
        browserActionsInput,
        allowedDomains,
        blockedDomains,
        captureScreenshot,
        confirmed,
        toolParams,
        preferLlm,
        preferLocalOnly: llmUnavailable && !options.synthesizeRunner,
        allowLoopbackForTest: options.allowLoopbackForTest,
        browserDriver: options.browserDriver,
        browserRunner: options.browserRunner,
        webResearchRunner: options.webResearchRunner,
        synthesizeRunner: options.synthesizeRunner,
      });

      let finalVerification = verification;
      let verificationRun: import('./src/shared/types.ts').AgentRun | undefined;
      let finalStatus: 'completed' | 'failed' =
        (agentId === 'verification' && Boolean(verification) && !verification?.passed) ||
        Boolean(researchFailed) ||
        Boolean(browserFailed)
          ? 'failed'
          : 'completed';

      // When Research Agent or Browser Agent runs directly, audit retrieved sources & claims with Verification Agent
      if (agentId === 'research' || agentId === 'browser') {
        if (researchFailed || browserFailed) {
          finalVerification = buildDeterministicSourceVerification(
            output,
            sources ?? [],
            language,
            researchSummary?.failureReason || 'Browser/Research execution blocked or failed'
          );
          finalStatus = 'failed';
        } else if (req.body?.verifySources !== false && sources && sources.length > 0) {
          try {
            const verResult = await runSpecialistAgent({
              agentId: 'verification',
              prompt: `Audit retrieved sources and factual claims for query: ${prompt}`,
              language,
              memories,
              workspaceId,
              ragCitations,
              kgResult,
              priorContext: output,
              priorSources: sources,
              synthesizeRunner: options.synthesizeRunner,
            });
            finalVerification = verResult.verification;
            verificationRun = insertAgentRun(
              {
                id: makeId('run'),
                agentId: 'verification',
                conversationId,
                prompt: `Source & Claim Audit: ${prompt.slice(0, 300)}`,
                output: verResult.output,
                language,
                status: verResult.verification?.passed ? 'completed' : 'failed',
                durationMs: verResult.durationMs,
                verification: verResult.verification,
                sources,
                kgFacts: kgResult.entities,
                routeKind: verResult.usedLlm ? 'llm' : 'local',
                modelUsed: verResult.modelUsed || (verResult.usedLlm ? GEMINI_MODEL : 'local-zero-cost'),
                estimatedCostUsd: verResult.estimatedCostUsd ?? 0,
                versionTag: 'v2.0',
                createdAt: new Date().toISOString(),
              },
              workspaceId
            );
          } catch (verErr) {
            const verFormatted = formatGeminiError(verErr, language);
            finalVerification = buildDeterministicSourceVerification(
              output,
              sources,
              language,
              `LLM verification unavailable (${verFormatted.code}); deterministic URL audit applied`
            );
          }
        }
      }

      const routeKind: 'local' | 'llm' = usedLlm ? 'llm' : 'local';
      recordApiUsageEvent({
        workspaceId,
        provider: usedLlm ? providerUsed || 'gemini' : 'local-rag',
        model: modelUsed || (usedLlm ? GEMINI_MODEL : 'local-zero-cost'),
        scope: 'agent',
        routeKind,
        inputTokensEst: inputTokens ?? 0,
        outputTokensEst: outputTokens ?? 0,
        estimatedCostUsd: estimatedCostUsd ?? 0,
        latencyMs: durationMs,
        status: finalStatus === 'failed' ? 'error' : 'ok',
      });

      const run = insertAgentRun(
        {
          id: makeId('run'),
          agentId,
          conversationId,
          prompt,
          output,
          language,
          status: finalStatus,
          executionStatus,
          durationMs,
          retriesAttempted,
          verification: finalVerification,
          sources,
          researchSummary,
          browserActions,
          screenshots,
          ragCitations,
          kgFacts: kgResult.entities,
          structuredReport,
          toolExecutions,
          structuredOutput,
          routeKind,
          modelUsed: modelUsed || (usedLlm ? GEMINI_MODEL : 'local-zero-cost'),
          estimatedCostUsd: estimatedCostUsd ?? 0,
          versionTag: 'v2.0',
          createdAt: new Date().toISOString(),
        },
        workspaceId
      );

      if (finalVerification && run.verification) {
        updateAgentRunVerification(run.id, finalVerification, workspaceId);
      }

      res.json({
        agentRun: run,
        verification: finalVerification,
        verificationRun,
        sources,
        researchSummary,
        structuredReport,
        browserActions,
        screenshots,
        ragCitations,
        kgFacts: kgResult.entities,
        toolExecutions,
        structuredOutput,
        executionStatus,
        retriesAttempted,
        requiresApproval: browserRequiresApproval,
        approvalAction: browserApprovalAction,
        ...(specialistFallbackUsed || (!usedLlm && llmUnavailable) ? { fallbackUsed: true } : {}),
        ...(usageBefore.budgetExceeded ? { budgetExceeded: true } : {}),
        ...(providerUsed === 'openrouter' ? { fallbackProvider: 'openrouter' } : {}),
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      const errMeta = error as { __openRouterAttempted?: boolean; provider?: string };
      const openRouterAttempted = Boolean(errMeta?.__openRouterAttempted || errMeta?.provider === 'openrouter');
      agentOutcome = {
        isRateLimit: !openRouterAttempted && formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: openRouterAttempted ? 'openrouter' : 'gemini',
        model: openRouterAttempted ? 'openrouter-fallback' : GEMINI_MODEL,
        scope: 'agent',
        routeKind: 'llm',
        status: 'error',
        errorCode: formatted.code,
      });
      if (
        agentId !== 'research' &&
        agentId !== 'browser' &&
        (openRouterAttempted || formatted.status === 429 || formatted.status === 503 || formatted.status === 504)
      ) {
        const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
        const ragCitations = queryRagHybrid({ workspaceId, query: prompt, topK: 4 });
        const kgResult = queryKnowledgeGraph({ workspaceId, query: prompt, topK: 5 });
        const localOutput =
          agentId === 'master'
            ? buildLocalizedLocalFallbackReply({
                message: prompt,
                language,
                memories,
                ragCitations,
                kgResult,
                reason: formatted.message,
              })
            : runLocalFirstSpecialistFallback({
                agentId,
                prompt,
                language,
                memories,
                ragCitations,
                kgResult,
                reason: formatted.message,
              });
        const run = insertAgentRun(
          {
            id: makeId('run'),
            agentId,
            conversationId,
            prompt,
            output: localOutput,
            language,
            status: 'completed',
            durationMs: 1,
            ragCitations,
            kgFacts: kgResult.entities,
            routeKind: 'local',
            estimatedCostUsd: 0,
            createdAt: new Date().toISOString(),
          },
          workspaceId
        );
        res.json({
          agentRun: run,
          ragCitations,
          kgFacts: kgResult.entities,
          fallbackUsed: true,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }
      insertAgentRun(
        {
          id: makeId('run'),
          agentId,
          conversationId,
          prompt,
          output: `Execution failed (${formatted.code}): ${formatted.message}`,
          language,
          status: 'failed',
          durationMs: 0,
          routeKind: 'llm',
          estimatedCostUsd: 0,
          createdAt: new Date().toISOString(),
        },
        workspaceId
      );
      sendGeminiErrorResponse(res, formatted);
    } finally {
      slot.release(agentOutcome);
    }
  });

  app.get('/api/agents/runs', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const agentId = req.query.agentId ? normalizeAgent(req.query.agentId) : undefined;
    const runs = listAgentRuns(workspaceId, agentId);
    res.json({ runs });
  });

  // Extract structured memory candidates from user-approved message text (local-first $0 by default)
  app.post('/api/memories/extract', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const userPrompt =
      typeof req.body?.userPrompt === 'string' ? req.body.userPrompt.trim() : undefined;
    const language = resolveRequestLanguage(req);

    if (!text) {
      res.status(400).json({ error: 'Approved text is required for memory extraction.' });
      return;
    }

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'extract',
      fingerprint: text.slice(0, 200).toLowerCase(),
      language,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
      });
      return;
    }

    let extractOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    const extractStarted = Date.now();
    try {
      const preferLlm = Boolean(req.body?.preferLlm);
      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const useLocalFirst =
        !preferLlm ||
        usageBefore.budgetExceeded ||
        ((!isProviderConfigured('gemini') || isProviderInCooldown('gemini')) &&
          !isOpenRouterAvailable());

      if (useLocalFirst) {
        const extracted = extractDeterministicMemories({ text, userPrompt });
        recordApiUsageEvent({
          workspaceId,
          provider: 'local-rag',
          model: 'local-zero-cost',
          scope: 'extract',
          routeKind: 'local',
          latencyMs: Date.now() - extractStarted,
          status: 'ok',
        });
        res.json({
          memories: extracted,
          routeKind: 'local',
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      const extracted = await extractApprovedMemories({ text, userPrompt, language });
      const inTok = estimateTokensFromText(text);
      const outTok = estimateTokensFromText(JSON.stringify(extracted));
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'extract',
        routeKind: 'llm',
        inputTokensEst: inTok,
        outputTokensEst: outTok,
        estimatedCostUsd: estimateLlmCostUsd('gemini', GEMINI_MODEL, inTok, outTok),
        latencyMs: Date.now() - extractStarted,
        status: 'ok',
      });
      res.json({
        memories: extracted,
        routeKind: 'llm',
        usedGemini: true,
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      extractOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'extract',
        routeKind: 'llm',
        latencyMs: Date.now() - extractStarted,
        status: 'error',
        errorCode: formatted.code,
      });
      sendGeminiErrorResponse(res, formatted);
    } finally {
      slot.release(extractOutcome);
    }
  });

  // Memory Agent Vault CRUD (SQLite persistent storage with strict read-back confirmation)
  app.get('/api/memories', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const memories = listMemories(workspaceId);
    res.json({
      memories,
      count: memories.length,
      empty: memories.length === 0,
      ...(memories.length === 0
        ? { note: 'SQLite Memory Vault has 0 saved memories for this workspace.' }
        : {}),
      workspaceId,
      storage: 'sqlite',
    });
  });

  app.get('/api/memories/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const memId = String(req.params.id);
    const memory = getMemory(memId, workspaceId);
    if (!memory) {
      res.status(404).json({ error: 'Memory entry not found for this user.' });
      return;
    }
    res.json({ memory, workspaceId, storage: 'sqlite' });
  });

  app.post('/api/memories', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const content =
      typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 5000) : '';
    if (!title || !content) {
      res.status(400).json({ error: 'Both memory title and content are required.' });
      return;
    }

    const validCategories: MemoryCategory[] = ['preference', 'fact', 'project', 'instruction'];
    const category = validCategories.includes(req.body?.category) ? req.body.category : 'fact';
    const language = normalizeLanguage(req.body?.language);
    const importance = typeof req.body?.importance === 'number' ? req.body.importance : 4;
    const requestedId =
      typeof req.body?.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(req.body.id.trim())
        ? req.body.id.trim()
        : makeId('mem');

    try {
      const saved = getMemory(requestedId, workspaceId)
        ? upsertMemory({
            id: requestedId,
            workspaceId,
            category,
            title,
            content,
            language,
            sourceConversationId:
              typeof req.body?.sourceConversationId === 'string'
                ? req.body.sourceConversationId
                : null,
            importance,
          })
        : createMemory({
            id: requestedId,
            workspaceId,
            category,
            title,
            content,
            language,
            sourceConversationId:
              typeof req.body?.sourceConversationId === 'string'
                ? req.body.sourceConversationId
                : null,
            importance,
          });

      const readBack = getMemory(saved.id, workspaceId);
      if (
        !readBack ||
        readBack.title !== saved.title ||
        readBack.content !== saved.content ||
        readBack.userId !== workspaceId
      ) {
        res.status(500).json({
          error: 'Database did not confirm saved memory on read-back.',
          confirmed: false,
          readBackVerified: false,
        });
        return;
      }

      res.status(201).json({
        memory: readBack,
        confirmed: true,
        readBackVerified: true,
        storage: 'sqlite',
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to persist memory in SQLite.',
        confirmed: false,
        readBackVerified: false,
      });
    }
  });

  app.patch('/api/memories/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const memId = String(req.params.id);
    const validCategories: MemoryCategory[] = ['preference', 'fact', 'project', 'instruction'];

    const hasTitle = typeof req.body?.title === 'string';
    const hasContent = typeof req.body?.content === 'string';
    const hasCategory = validCategories.includes(req.body?.category);
    const hasLanguage =
      req.body?.language === 'en' || req.body?.language === 'hi' || req.body?.language === 'gu';
    const hasImportance = typeof req.body?.importance === 'number';

    if (!hasTitle && !hasContent && !hasCategory && !hasLanguage && !hasImportance) {
      res.status(400).json({ error: 'At least one valid memory field is required to update.' });
      return;
    }

    if (hasTitle && !req.body.title.trim()) {
      res.status(400).json({ error: 'Memory title cannot be empty.' });
      return;
    }
    if (hasContent && !req.body.content.trim()) {
      res.status(400).json({ error: 'Memory content cannot be empty.' });
      return;
    }

    try {
      const updated = updateMemory(memId, workspaceId, {
        title: hasTitle ? req.body.title : undefined,
        content: hasContent ? req.body.content : undefined,
        category: hasCategory ? (req.body.category as MemoryCategory) : undefined,
        language: hasLanguage ? (req.body.language as LanguageCode) : undefined,
        importance: hasImportance ? req.body.importance : undefined,
      });

      if (!updated) {
        res.status(404).json({ error: 'Memory entry not found for this user.' });
        return;
      }

      const readBack = getMemory(memId, workspaceId);
      if (
        !readBack ||
        readBack.title !== updated.title ||
        readBack.content !== updated.content ||
        readBack.userId !== workspaceId
      ) {
        res.status(500).json({
          error: 'Database did not confirm updated memory on read-back.',
          confirmed: false,
          readBackVerified: false,
        });
        return;
      }

      res.json({
        memory: readBack,
        confirmed: true,
        readBackVerified: true,
        storage: 'sqlite',
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update memory in SQLite.',
        confirmed: false,
        readBackVerified: false,
      });
    }
  });

  app.delete('/api/memories/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const memId = String(req.params.id);
    try {
      const deleted = deleteMemory(memId, workspaceId);
      if (!deleted) {
        res.status(404).json({ error: 'Memory entry not found for this user.' });
        return;
      }
      const readBack = getMemory(memId, workspaceId);
      res.json({
        ok: true,
        id: memId,
        confirmed: true,
        readBackDeleted: readBack === null,
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete memory from SQLite.',
        confirmed: false,
      });
    }
  });

  // ============================================================================
  // AUTONOMOUS TASK MANAGER & BROWSER SESSION ROUTES (Workspace/UID Isolated)
  // ============================================================================

  app.get('/api/tasks', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const tasks = listTasksForWorkspace(workspaceId);
    res.json({ tasks, workspaceId });
  });

  app.get('/api/tasks/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const task = getTaskForWorkspace(taskId, workspaceId);
    if (!task) {
      res.status(404).json({ error: 'Task not found for this user.' });
      return;
    }
    res.json({ task, workspaceId });
  });

  app.get('/api/activepieces/status', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      status: getActivepiecesWebhookStatus(),
      workspaceId,
    });
  });

  app.post('/api/tasks', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const instruction =
      typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    if (!instruction) {
      res.status(400).json({ error: 'Task instruction is required.' });
      return;
    }
    if (instruction.length > 10_000) {
      res.status(400).json({ error: 'Task instruction exceeds 10,000 character limit.' });
      return;
    }

    const domainCheck = validateDomainPolicyInputs(
      req.body?.allowedDomains,
      req.body?.blockedDomains
    );
    if (!domainCheck.ok) {
      res.status(400).json({
        error: domainCheck.error,
        code: 'INVALID_DOMAIN_FILTER',
      });
      return;
    }

    const language = resolveRequestLanguage(req);
    const agent = normalizeTaskAgent(req.body?.agent ?? 'master');
    const browserActions = Array.isArray(req.body?.actions)
      ? (req.body.actions as BrowserInstructionStep[])
      : undefined;
    const allowedDomains = domainCheck.allowedDomains;
    const blockedDomains = domainCheck.blockedDomains;
    const captureScreenshot = Boolean(req.body?.captureScreenshot);
    const waitForCompletion = req.body?.waitForCompletion !== false;
    const timeoutMs =
      typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : undefined;
    const maxStepRetries =
      typeof req.body?.maxStepRetries === 'number' ? req.body.maxStepRetries : undefined;

    const shouldDispatchActivepieces =
      req.body?.dispatchToActivepieces === true ||
      (req.body?.dispatchToActivepieces !== false &&
        (agent === 'research' || agent === 'video'));

    try {
      const task = await startAutonomousTask({
        userId: workspaceId,
        instruction,
        language,
        agent,
        browserActions,
        allowedDomains,
        blockedDomains,
        captureScreenshot,
        waitForCompletion,
        timeoutMs,
        maxStepRetries,
        allowLoopbackForTest: options.allowLoopbackForTest,
        browserDriver: options.browserDriver,
        browserRunner: options.browserRunner,
        webResearchRunner: options.webResearchRunner,
        synthesizeRunner: options.synthesizeRunner,
      });

      let activepieces: ActivepiecesDispatchResult | undefined;
      let latestTask = task;

      if (shouldDispatchActivepieces) {
        activepieces = await dispatchTaskToActivepieces({
          task_id: task.task_id,
          agent: task.agent,
          instruction: task.instruction,
          language: task.language,
          allowLoopbackForTest: options.allowLoopbackForTest,
          fetchImpl: options.activepiecesFetchForTest,
        });

        const updatedWithAudit = appendTaskAuditEntry(task.task_id, workspaceId, {
          timestamp: activepieces.dispatchedAt,
          event: 'activepieces_dispatch',
          detail: `Activepieces dispatch (configured=${activepieces.configured}, attempted=${activepieces.attempted}, ok=${activepieces.ok}, status=${activepieces.httpStatus ?? 'none'}, host=${activepieces.host ?? 'none'}).`,
        });
        latestTask = {
          ...(updatedWithAudit ?? task),
          activepiecesDispatch: activepieces,
        };
      }

      res
        .status(waitForCompletion ? 200 : 202)
        .json({
          task: latestTask,
          ...(activepieces ? { activepieces } : {}),
          workspaceId,
        });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Autonomous task execution failed.';
      res.status(500).json({ error: msg, workspaceId });
    }
  });

  app.post('/api/tasks/dispatch', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;

    const rawTaskId =
      typeof req.body?.task_id === 'string' ? req.body.task_id.trim().slice(0, 128) : '';
    const existingTask = rawTaskId ? getTaskForWorkspace(rawTaskId, workspaceId) : null;

    if (rawTaskId && req.body?.requireExistingTask === true && !existingTask) {
      res.status(404).json({ error: 'Task not found for this user.', workspaceId });
      return;
    }

    if (req.body?.agent !== undefined && req.body?.agent !== null && req.body?.agent !== '') {
      if (!isValidTaskDispatchAgent(req.body.agent)) {
        res.status(400).json({
          error: `Unsupported agent "${String(req.body.agent)}". Allowed agents: ${VALID_TASK_DISPATCH_AGENTS.join(', ')}.`,
          code: 'INVALID_AGENT',
        });
        return;
      }
    }

    const domainCheck = validateDomainPolicyInputs(
      req.body?.allowedDomains,
      req.body?.blockedDomains
    );
    if (!domainCheck.ok) {
      res.status(400).json({
        error: domainCheck.error,
        code: 'INVALID_DOMAIN_FILTER',
      });
      return;
    }

    const instructionInput =
      typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    const instruction = instructionInput || existingTask?.instruction || '';
    if (!instruction) {
      res.status(400).json({ error: 'Task instruction is required.' });
      return;
    }
    if (instruction.length > 10_000) {
      res.status(400).json({ error: 'Task instruction exceeds 10,000 character limit.' });
      return;
    }

    const agent: TaskDispatchAgentId =
      req.body?.agent !== undefined && req.body?.agent !== null && req.body?.agent !== ''
        ? normalizeTaskAgent(req.body.agent)
        : existingTask?.agent ?? 'research';
    const language: LanguageCode = resolveRequestLanguage(req, existingTask?.language);

    try {
      let persistedTask = existingTask;
      const shouldCreateTask = !persistedTask && req.body?.runTask !== false;

      if (shouldCreateTask) {
        persistedTask = await startAutonomousTask({
          userId: workspaceId,
          customTaskId: rawTaskId || undefined,
          instruction,
          language,
          agent,
          allowedDomains: domainCheck.allowedDomains,
          blockedDomains: domainCheck.blockedDomains,
          captureScreenshot: Boolean(req.body?.captureScreenshot),
          waitForCompletion: req.body?.waitForCompletion === true,
          allowLoopbackForTest: options.allowLoopbackForTest,
          browserDriver: options.browserDriver,
          browserRunner: options.browserRunner,
          webResearchRunner: options.webResearchRunner,
          synthesizeRunner: options.synthesizeRunner,
        });
      }

      const testMode = req.body?.testMode === true;

      const dispatchPayload = {
        task_id: persistedTask?.task_id || rawTaskId || makeId('task'),
        agent: persistedTask?.agent ?? agent,
        instruction: persistedTask?.instruction ?? instruction,
        language: persistedTask?.language ?? language,
      };

      const activepieces = await dispatchTaskToActivepieces({
        ...dispatchPayload,
        testMode,
        allowLoopbackForTest: options.allowLoopbackForTest,
        fetchImpl: options.activepiecesFetchForTest,
      });

      if (persistedTask) {
        const updatedWithAudit = appendTaskAuditEntry(persistedTask.task_id, workspaceId, {
          timestamp: activepieces.dispatchedAt,
          event: testMode ? 'activepieces_sample_test' : 'activepieces_dispatch',
          detail: `Activepieces dispatch (testMode=${Boolean(testMode)}, configured=${activepieces.configured}, attempted=${activepieces.attempted}, ok=${activepieces.ok}, status=${activepieces.httpStatus ?? 'none'}, host=${activepieces.host ?? 'none'}).`,
        });
        persistedTask = {
          ...(updatedWithAudit ?? persistedTask),
          activepiecesDispatch: activepieces,
        };
      }

      res.status(200).json({
        ok: true,
        workspaceId,
        ...(persistedTask ? { task: persistedTask } : {}),
        dispatchPayload,
        activepieces,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Agent task dispatch failed.';
      res.status(500).json({ error: msg, workspaceId });
    }
  });

  app.post('/api/tasks/:id/pause', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const paused = await pauseAutonomousTask(taskId, workspaceId);
    if (!paused) {
      res.status(404).json({ error: 'Task not found for this user.' });
      return;
    }
    res.json({ task: paused, workspaceId });
  });

  app.post('/api/tasks/:id/resume', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const waitForCompletion = req.body?.waitForCompletion === true;
    const resumed = await resumeAutonomousTask(taskId, workspaceId, waitForCompletion);
    if (!resumed) {
      res.status(404).json({ error: 'Task not found for this user.' });
      return;
    }
    res.json({ task: resumed, workspaceId });
  });

  app.post('/api/tasks/:id/cancel', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const cancelled = await cancelAutonomousTask(taskId, workspaceId);
    if (!cancelled) {
      res.status(404).json({ error: 'Task not found for this user.' });
      return;
    }
    res.json({ task: cancelled, workspaceId });
  });

  app.post('/api/tasks/:id/approve', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const approvalId =
      typeof req.body?.approvalId === 'string' ? req.body.approvalId.trim() : undefined;
    const waitForCompletion = req.body?.waitForCompletion !== false;

    try {
      const updated = await approveTaskPendingAction({
        taskId,
        userId: workspaceId,
        approvalId,
        waitForCompletion,
      });
      if (!updated) {
        res.status(404).json({ error: 'Task not found for this user.' });
        return;
      }
      res.json({ task: updated, workspaceId });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Approval action failed.',
      });
    }
  });

  app.post('/api/tasks/:id/reject', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const taskId = String(req.params.id);
    const approvalId =
      typeof req.body?.approvalId === 'string' ? req.body.approvalId.trim() : undefined;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;

    try {
      const updated = await rejectTaskPendingAction({
        taskId,
        userId: workspaceId,
        approvalId,
        reason,
      });
      if (!updated) {
        res.status(404).json({ error: 'Task not found for this user.' });
        return;
      }
      res.json({ task: updated, workspaceId });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Rejection action failed.',
      });
    }
  });

  app.get('/api/browser/session', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const session = sharedBrowserSessionManager.getSessionInfo(workspaceId);
    res.json({ session, workspaceId });
  });

  app.post('/api/browser/session/close', async (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const closed = await sharedBrowserSessionManager.closeWorkspaceSession(workspaceId);
    res.json({ ok: true, closed, workspaceId });
  });

  // SIMA 2-Inspired Closed-Loop Action Intelligence Agent
  app.post('/api/action-agent/run', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    const startUrl = typeof req.body?.startUrl === 'string' ? req.body.startUrl.trim() : undefined;
    if (!goal) {
      res.status(400).json({ error: 'Action goal is required.' });
      return;
    }

    const domainCheck = validateDomainPolicyInputs(
      req.body?.allowedDomains,
      req.body?.blockedDomains
    );
    if (!domainCheck.ok) {
      res.status(400).json({ error: domainCheck.error, code: 'INVALID_DOMAIN_FILTER' });
      return;
    }

    const language = resolveRequestLanguage(req);
    const maxCycles =
      typeof req.body?.maxCycles === 'number'
        ? Math.min(8, Math.max(1, Math.round(req.body.maxCycles)))
        : 5;
    const confirmed = Boolean(req.body?.confirmed);

    const actionReport = await runActionAgentMission({
      workspaceId,
      goal,
      startUrl,
      language,
      allowedDomains: domainCheck.allowedDomains,
      blockedDomains: domainCheck.blockedDomains,
      confirmed,
      maxCycles,
      allowLoopbackForTest: options.allowLoopbackForTest,
    });

    const nowIso = new Date().toISOString();
    const output = formatActionAgentReportMarkdown(actionReport);
    const mappedActions = actionReport.steps.map((s) => ({
      id: `act_step_${s.cycleNumber}`,
      step: s.cycleNumber,
      type: (s.plannedAction.type === 'navigate'
        ? 'open_url'
        : s.plannedAction.type === 'fill'
          ? 'fill'
          : s.plannedAction.type === 'scroll'
            ? 'scroll'
            : s.plannedAction.type === 'extract'
              ? 'extract'
              : 'click') as BrowserActionLog['type'],
      target: s.plannedAction.selector || s.plannedAction.target || '',
      value: s.plannedAction.value,
      status: (s.status === 'waiting_for_approval'
        ? 'waiting_for_approval'
        : s.status === 'blocked'
          ? 'blocked'
          : s.status === 'failed'
            ? 'failed'
            : 'completed') as BrowserActionLog['status'],
      summary: `${s.plannedAction.type}: ${s.domDiffSummary}`,
      timestamp: s.timestamp,
      durationMs: s.durationMs,
      error: s.error,
    }));
    const mappedSources = actionReport.observations.map((obs, idx) => ({
      id: `act_src_${idx + 1}`,
      title: obs.title || obs.url,
      url: obs.url,
      domain: (() => {
        try {
          return new URL(obs.url).hostname;
        } catch {
          return obs.url;
        }
      })(),
      provider: 'direct-url' as const,
      snippet: obs.visibleTextExcerpt.slice(0, 320),
      extractedContent: obs.visibleTextExcerpt,
      publishedAt: null,
      retrievedAt: obs.observedAt,
      fetchStatus: 'fetched' as const,
      httpStatus: 200,
    }));

    const agentRun = insertAgentRun(
      {
        id: makeId('run'),
        agentId: 'browser',
        conversationId:
          typeof req.body?.conversationId === 'string' ? req.body.conversationId : null,
        prompt: goal,
        output,
        language,
        status: actionReport.ok ? 'completed' : 'failed',
        executionStatus: actionReport.requiresApproval
          ? 'waiting_for_approval'
          : actionReport.ok
            ? 'completed'
            : 'failed',
        durationMs: actionReport.durationMs,
        retriesAttempted: actionReport.retriesAttempted,
        browserActions: mappedActions,
        sources: mappedSources,
        screenshots: actionReport.screenshots,
        verification: {
          passed: actionReport.verification.passed,
          verdict: actionReport.verification.verdict,
          summary: actionReport.verification.summary,
          checkedItems: actionReport.verification.evidenceChecks,
          failures: actionReport.verification.failures,
          recommendations: actionReport.improvementNotes,
        },
        structuredOutput: {
          agentCode: actionReport.agentCode,
          executionStatus: actionReport.executionStatus,
          closedLoopCycles: actionReport.closedLoopCycles,
          retriesAttempted: actionReport.retriesAttempted,
          extractedInfo: actionReport.extractedInfo,
          experienceBridge: actionReport.experienceBridge,
          improvementNotes: actionReport.improvementNotes,
          steps: actionReport.steps,
          observations: actionReport.observations.map((obs) => ({
            observationIndex: obs.observationIndex,
            phase: obs.phase,
            url: obs.url,
            title: obs.title,
            viewport: obs.viewport,
            spatialSummary: obs.spatialSummary,
            visibleTextExcerpt: obs.visibleTextExcerpt.slice(0, 1200),
            ocrTextBlocks: (obs.ocrTextBlocks ?? []).slice(0, 16),
            headings: obs.headings,
            elements: obs.elements.slice(0, 30),
            elementCount: obs.elementCount,
            visionUsed: obs.visionUsed,
            visionSource: obs.visionSource,
            visionModel: obs.visionModel,
            visionError: obs.visionError,
            detectedSummary: obs.detectedSummary,
            observedAt: obs.observedAt,
          })),
          persistedMemoryId: actionReport.persistedMemoryId,
          persistedRagDocId: actionReport.persistedRagDocId,
          failureMemoryId: actionReport.failureMemoryId,
          visionCapability: actionReport.visionCapability,
          blockerNotice: actionReport.blockerNotice,
        },
        createdAt: nowIso,
      },
      workspaceId
    );

    insertToolAuditLog({
      id: makeId('taudit'),
      workspaceId,
      runId: agentRun.id,
      agentId: 'browser',
      toolId: 'browser_automation',
      action: 'action_agent_run',
      status: actionReport.requiresApproval
        ? 'requires_approval'
        : actionReport.ok
          ? 'completed'
          : 'failed',
      connected: true,
      requiresApproval: Boolean(actionReport.requiresApproval),
      durationMs: actionReport.durationMs,
      executionTimestamp: nowIso,
      summary: `${actionReport.agentCode} (${actionReport.executionStatus}): ${actionReport.approvalReason || actionReport.verification.summary}`.slice(0, 240),
      result: actionReport.verification.verdict,
      failureReason: actionReport.failureReason,
      createdAt: nowIso,
    });

    res.json({
      ok: actionReport.ok,
      executionStatus: actionReport.executionStatus,
      agentRun,
      actionReport,
      screenshotsCount: actionReport.screenshots.length,
      extractedInfo: actionReport.extractedInfo,
      experienceBridge: actionReport.experienceBridge,
      persistedMemoryId: actionReport.persistedMemoryId,
      persistedRagDocId: actionReport.persistedRagDocId,
      visionCapability: actionReport.visionCapability,
    });
  });

  // ============================================================================
  // PHASE 2: HYBRID RAG & MODEL PROVIDER STATUS ROUTES (Workspace/UID Isolated)
  // ============================================================================

  app.get('/api/models/status', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      providers: getProviderStatusReport(Date.now(), workspaceId),
      usage: getWorkspaceUsageSummary(workspaceId),
      budget: getWorkspaceBudget(workspaceId),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/models/openrouter-key', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : '';
    const saved = setWorkspaceOpenRouterKey(workspaceId, rawKey);
    const providers = getProviderStatusReport(Date.now(), workspaceId);

    if (!saved.ok) {
      res.status(400).json({
        ok: false,
        error: saved.error || 'Invalid OpenRouter API key.',
        configured: saved.configured,
        available: isOpenRouterAvailable(Date.now(), workspaceId),
        keySource: saved.keySource,
        providers,
      });
      return;
    }

    res.json({
      ok: true,
      configured: saved.configured,
      available: isOpenRouterAvailable(Date.now(), workspaceId),
      keySource: saved.keySource,
      providers,
      usage: getWorkspaceUsageSummary(workspaceId),
      budget: getWorkspaceBudget(workspaceId),
    });
  });

  app.delete('/api/models/openrouter-key', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const cleared = setWorkspaceOpenRouterKey(workspaceId, null);
    const providers = getProviderStatusReport(Date.now(), workspaceId);

    res.json({
      ok: true,
      configured: cleared.configured,
      available: isOpenRouterAvailable(Date.now(), workspaceId),
      keySource: cleared.keySource,
      providers,
      usage: getWorkspaceUsageSummary(workspaceId),
      budget: getWorkspaceBudget(workspaceId),
    });
  });

  app.get('/api/models/budget', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      workspaceId,
      budget: getWorkspaceBudget(workspaceId),
      usage: getWorkspaceUsageSummary(workspaceId),
    });
  });

  app.put('/api/models/budget', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawCallLimit = req.body?.dailyCallLimit;
    const rawCostLimit = req.body?.dailyCostLimitUsd;

    const hasCallLimit = rawCallLimit !== undefined;
    const hasCostLimit = rawCostLimit !== undefined;
    if (!hasCallLimit && !hasCostLimit) {
      res.status(400).json({ error: 'Provide dailyCallLimit and/or dailyCostLimitUsd.' });
      return;
    }
    if (hasCallLimit && (typeof rawCallLimit !== 'number' || !Number.isFinite(rawCallLimit) || rawCallLimit < 0)) {
      res.status(400).json({ error: 'dailyCallLimit must be a non-negative finite number.' });
      return;
    }
    if (hasCostLimit && (typeof rawCostLimit !== 'number' || !Number.isFinite(rawCostLimit) || rawCostLimit < 0)) {
      res.status(400).json({ error: 'dailyCostLimitUsd must be a non-negative finite number.' });
      return;
    }

    const budget = updateWorkspaceBudget(workspaceId, {
      dailyCallLimit: hasCallLimit ? rawCallLimit : undefined,
      dailyCostLimitUsd: hasCostLimit ? rawCostLimit : undefined,
    });
    res.json({
      ok: true,
      workspaceId,
      budget,
      usage: getWorkspaceUsageSummary(workspaceId),
    });
  });

  // --- Revenue & Billing Subscription Endpoints ---
  app.get('/api/billing/status', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const credits = getUserCredits(workspaceId);
    const usageLogs = listApiUsageLogs(workspaceId, 50);
    res.json({
      ok: true,
      workspaceId,
      credits,
      plans: {
        free: { name: 'Free Plan', priceInr: 0, credits: 50, allowance: 50, features: ['50 monthly AI credits', 'Standard AI models', 'SQLite RAG memory'] },
        pro: { name: 'Pro Subscriber', priceInr: 499, credits: 500, allowance: 500, features: ['500 monthly AI credits', 'Priority Gemini Vision', 'SIMA 2 Browser Automation', 'Cloud RAG backup'] },
        enterprise: { name: 'Enterprise Pro', priceInr: 1999, credits: 5000, allowance: 5000, features: ['5000 monthly AI credits', 'Dedicated support', 'Custom specialist agents'] },
      },
      usageLogs,
    });
  });

  app.post('/api/billing/grant-credits', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const amount = Number(req.body?.amount ?? 50);
    const tier = req.body?.tier as 'free' | 'pro' | 'enterprise' | undefined;

    if (!Number.isFinite(amount)) {
      res.status(400).json({ error: 'Invalid credit amount.' });
      return;
    }

    const updated = grantTestCredits(workspaceId, amount, tier);
    res.json({
      ok: true,
      workspaceId,
      message: `Successfully granted ${amount} credits and updated tier to ${updated.tier}.`,
      credits: updated,
    });
  });

  app.post('/api/billing/consume', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const endpoint = String(req.body?.endpoint ?? '/api/ai/operation');
    const model = String(req.body?.model ?? 'gemini-3.1-flash-lite');
    const promptTokens = Number(req.body?.promptTokens ?? 250);
    const completionTokens = Number(req.body?.completionTokens ?? 150);

    const deduction = deductCreditsForOperation(workspaceId, endpoint, model, promptTokens, completionTokens);
    if (!deduction.allowed) {
      res.status(402).json({
        ok: false,
        error: deduction.error,
        remainingCredits: deduction.remainingCredits,
        costUsd: deduction.costUsd,
      });
      return;
    }

    res.json({
      ok: true,
      workspaceId,
      remainingCredits: deduction.remainingCredits,
      costUsd: deduction.costUsd,
    });
  });

  app.get('/api/evolution/audit', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      workspaceId,
      audit: buildZenvoraInfrastructureAudit(workspaceId),
    });
  });

  app.post('/api/models/probe', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : '';
    const validProviders: ModelProviderId[] = [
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
    ];
    if (!validProviders.includes(rawProvider as ModelProviderId)) {
      res.status(400).json({
        ok: false,
        error: `Unsupported provider "${rawProvider}". Allowed providers: ${validProviders.join(', ')}.`,
      });
      return;
    }

    const probe = await probeModelProvider(rawProvider as ModelProviderId, workspaceId);
    res.json({
      ok: probe.ok,
      workspaceId,
      probe,
      providers: getProviderStatusReport(Date.now(), workspaceId),
      audit: buildZenvoraInfrastructureAudit(workspaceId),
    });
  });

  app.get('/api/rag/documents', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const documents = listRagDocuments(workspaceId);
    res.json({
      documents,
      count: documents.length,
      empty: documents.length === 0,
      ...(documents.length === 0
        ? { note: 'RAG index currently has 0 indexed documents for this workspace.' }
        : {}),
      workspaceId,
      storage: 'sqlite',
    });
  });

  app.get('/api/rag/documents/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const docId = String(req.params.id);
    const document = getRagDocument(docId, workspaceId);
    if (!document) {
      res.status(404).json({ error: 'Indexed RAG document not found for this workspace.' });
      return;
    }
    res.json({ document, workspaceId, storage: 'sqlite' });
  });

  app.post('/api/rag/documents', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const content =
      typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 50_000) : '';
    if (!title || !content) {
      res.status(400).json({ error: 'Both document title and content are required.' });
      return;
    }

    const validSourceTypes: RagSourceType[] = [
      'memory',
      'document',
      'note',
      'web_research',
      'browser_extract',
    ];
    const sourceType: RagSourceType = validSourceTypes.includes(req.body?.sourceType)
      ? req.body.sourceType
      : 'document';
    const trustLevel: RagTrustLevel =
      req.body?.trustLevel === 'untrusted_external' ? 'untrusted_external' : 'user_verified';
    const language = normalizeLanguage(req.body?.language);

    let sourceUrl: string | null = null;
    if (typeof req.body?.sourceUrl === 'string' && req.body.sourceUrl.trim()) {
      try {
        const parsedUrl = new URL(req.body.sourceUrl.trim());
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
          res.status(400).json({ error: 'sourceUrl must use http:// or https:// protocol.' });
          return;
        }
        sourceUrl = parsedUrl.toString();
      } catch {
        res.status(400).json({ error: 'Invalid sourceUrl format.' });
        return;
      }
    }

    const requestedId =
      typeof req.body?.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(req.body.id.trim())
        ? req.body.id.trim()
        : undefined;

    try {
      const saved = ingestRagDocument({
        id: requestedId,
        workspaceId,
        title,
        content,
        sourceType,
        sourceUrl,
        language,
        trustLevel,
      });
      res.status(201).json({
        document: saved,
        confirmed: true,
        readBackVerified: true,
        workspaceId,
        storage: 'sqlite',
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to ingest RAG document.',
        confirmed: false,
        readBackVerified: false,
      });
    }
  });

  app.patch('/api/rag/documents/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const docId = String(req.params.id);

    const hasTitle = typeof req.body?.title === 'string';
    const hasContent = typeof req.body?.content === 'string';
    const validSourceTypes: RagSourceType[] = [
      'memory',
      'document',
      'note',
      'web_research',
      'browser_extract',
    ];
    const hasSourceType = validSourceTypes.includes(req.body?.sourceType);
    const hasTrustLevel =
      req.body?.trustLevel === 'user_verified' || req.body?.trustLevel === 'untrusted_external';
    const hasLanguage =
      req.body?.language === 'en' || req.body?.language === 'hi' || req.body?.language === 'gu';

    if (!hasTitle && !hasContent && !hasSourceType && !hasTrustLevel && !hasLanguage) {
      res.status(400).json({ error: 'At least one valid RAG document field is required to update.' });
      return;
    }
    if (hasTitle && !req.body.title.trim()) {
      res.status(400).json({ error: 'Document title cannot be empty.' });
      return;
    }
    if (hasContent && !req.body.content.trim()) {
      res.status(400).json({ error: 'Document content cannot be empty.' });
      return;
    }

    try {
      const updated = updateRagDocument(docId, workspaceId, {
        title: hasTitle ? req.body.title : undefined,
        content: hasContent ? req.body.content : undefined,
        sourceType: hasSourceType ? (req.body.sourceType as RagSourceType) : undefined,
        trustLevel: hasTrustLevel ? (req.body.trustLevel as RagTrustLevel) : undefined,
        language: hasLanguage ? (req.body.language as LanguageCode) : undefined,
      });

      if (!updated) {
        res.status(404).json({ error: 'Indexed RAG document not found for this workspace.' });
        return;
      }

      res.json({
        document: updated,
        confirmed: true,
        readBackVerified: true,
        workspaceId,
        storage: 'sqlite',
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update RAG document.',
        confirmed: false,
        readBackVerified: false,
      });
    }
  });

  app.delete('/api/rag/documents/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const docId = String(req.params.id);
    try {
      const deleted = deleteRagDocument(docId, workspaceId);
      if (!deleted) {
        res.status(404).json({ error: 'Indexed RAG document not found for this workspace.' });
        return;
      }
      const readBack = getRagDocument(docId, workspaceId);
      res.json({
        ok: true,
        id: docId,
        confirmed: true,
        readBackDeleted: readBack === null,
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete RAG document.',
        confirmed: false,
      });
    }
  });

  app.post('/api/rag/query', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Search query cannot be empty.' });
      return;
    }
    const topK =
      typeof req.body?.topK === 'number'
        ? Math.min(12, Math.max(1, Math.round(req.body.topK)))
        : 5;
    const minScore = typeof req.body?.minScore === 'number' ? req.body.minScore : undefined;

    const started = Date.now();
    recordProviderCall('local-rag');
    const { citations, cacheHit } = queryRagHybridWithMeta({
      workspaceId,
      query,
      topK,
      minScore,
    });
    const latencyMs = Math.max(0, Date.now() - started);
    recordProviderSuccess('local-rag', latencyMs);
    recordApiUsageEvent({
      workspaceId,
      provider: 'local-rag',
      model: 'sqlite-fts5-unicode61 + fnv1a-128d-feature-hash',
      scope: 'rag-query',
      routeKind: cacheHit ? 'cached' : 'local',
      latencyMs,
      status: 'ok',
    });

    const emptyIndex = listRagDocuments(workspaceId).length === 0;
    res.json({
      query,
      citations,
      totalMatches: citations.length,
      emptyIndex,
      ...(emptyIndex
        ? { note: 'RAG index is currently empty (0 indexed documents) for this workspace.' }
        : {}),
      engine: 'sqlite_fts5_hybrid',
      vectorMethod: 'fnv1a_128d_feature_hash',
      cacheHit,
      workspaceId,
    });
  });

  // ============================================================================
  // PHASE 3: KNOWLEDGE GRAPH & MULTI-AGENT ORCHESTRATION API ROUTES
  // ============================================================================

  app.get('/api/kg/entities', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const search = typeof req.query?.search === 'string' ? req.query.search : '';
    const entities = listKgEntities(workspaceId, search);
    res.json({ entities, workspaceId });
  });

  app.get('/api/kg/entities/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const detail = getKgEntityDetail(String(req.params.id), workspaceId);
    if (!detail) {
      res.status(404).json({ error: 'Knowledge Graph entity not found in this workspace.' });
      return;
    }
    res.json({ entity: detail, workspaceId });
  });

  app.post('/api/kg/entities', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Entity name is required.' });
      return;
    }

    const validEntityTypes: KgEntityType[] = [
      'concept',
      'person',
      'organization',
      'project',
      'technology',
      'location',
      'document',
      'preference',
      'other',
    ];
    const entityType: KgEntityType = validEntityTypes.includes(req.body?.entityType)
      ? req.body.entityType
      : 'concept';
    const trustLevel: KgTrustLevel =
      req.body?.trustLevel === 'untrusted_external' ? 'untrusted_external' : 'user_verified';
    const aliases = Array.isArray(req.body?.aliases)
      ? req.body.aliases.map((a: unknown) => String(a).trim()).filter(Boolean)
      : [];

    try {
      const entity = upsertKgEntity({
        workspaceId,
        name,
        aliases,
        entityType,
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        language: resolveRequestLanguage(req),
        confidence: typeof req.body?.confidence === 'number' ? req.body.confidence : undefined,
        trustLevel,
        sourceType: 'manual',
        sourceTitle:
          typeof req.body?.sourceTitle === 'string' && req.body.sourceTitle.trim()
            ? req.body.sourceTitle.trim()
            : `Manual: ${name}`,
        sourceUrl: typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : null,
      });
      res.status(201).json({ entity, confirmed: true, workspaceId });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to save Knowledge Graph entity.',
        confirmed: false,
      });
    }
  });

  app.patch('/api/kg/entities/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const validEntityTypes: KgEntityType[] = [
      'concept',
      'person',
      'organization',
      'project',
      'technology',
      'location',
      'document',
      'preference',
      'other',
    ];
    try {
      const updated = updateKgEntity(String(req.params.id), workspaceId, {
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        aliases: Array.isArray(req.body?.aliases)
          ? req.body.aliases.map((a: unknown) => String(a).trim()).filter(Boolean)
          : undefined,
        entityType: validEntityTypes.includes(req.body?.entityType)
          ? req.body.entityType
          : undefined,
        description:
          typeof req.body?.description === 'string' ? req.body.description : undefined,
        language: req.body?.language ? normalizeLanguage(req.body.language) : undefined,
        confidence: typeof req.body?.confidence === 'number' ? req.body.confidence : undefined,
        trustLevel:
          req.body?.trustLevel === 'user_verified' || req.body?.trustLevel === 'untrusted_external'
            ? req.body.trustLevel
            : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Knowledge Graph entity not found.', confirmed: false });
        return;
      }
      res.json({ entity: updated, confirmed: true, workspaceId });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to update KG entity.',
        confirmed: false,
      });
    }
  });

  app.delete('/api/kg/entities/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    try {
      const deleted = deleteKgEntity(String(req.params.id), workspaceId);
      if (!deleted) {
        res.status(404).json({ error: 'Knowledge Graph entity not found.', confirmed: false });
        return;
      }
      res.json({ ok: true, deleted: true, confirmed: true, workspaceId });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete KG entity.',
        confirmed: false,
      });
    }
  });

  app.get('/api/kg/relations', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const relations = listKgRelations(workspaceId);
    res.json({ relations, workspaceId });
  });

  app.post('/api/kg/relations', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const sourceEntityId =
      typeof req.body?.sourceEntityId === 'string' ? req.body.sourceEntityId.trim() : '';
    const targetEntityId =
      typeof req.body?.targetEntityId === 'string' ? req.body.targetEntityId.trim() : '';
    const relationType =
      typeof req.body?.relationType === 'string' ? req.body.relationType.trim() : '';

    if (!sourceEntityId || !targetEntityId || !relationType) {
      res.status(400).json({
        error: 'sourceEntityId, targetEntityId, and relationType are required.',
      });
      return;
    }

    try {
      const relation = upsertKgRelation({
        workspaceId,
        sourceEntityId,
        targetEntityId,
        relationType,
        description: typeof req.body?.description === 'string' ? req.body.description : undefined,
        confidence: typeof req.body?.confidence === 'number' ? req.body.confidence : undefined,
        trustLevel:
          req.body?.trustLevel === 'untrusted_external' ? 'untrusted_external' : 'user_verified',
        sourceType: 'manual',
        sourceTitle:
          typeof req.body?.sourceTitle === 'string' && req.body.sourceTitle.trim()
            ? req.body.sourceTitle.trim()
            : 'Manual Relationship',
      });
      res.status(201).json({ relation, confirmed: true, workspaceId });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to create KG relation.',
        confirmed: false,
      });
    }
  });

  app.patch('/api/kg/relations/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const updated = updateKgRelation(String(req.params.id), workspaceId, {
      relationType: typeof req.body?.relationType === 'string' ? req.body.relationType : undefined,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
      confidence: typeof req.body?.confidence === 'number' ? req.body.confidence : undefined,
      trustLevel:
        req.body?.trustLevel === 'user_verified' || req.body?.trustLevel === 'untrusted_external'
          ? req.body.trustLevel
          : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Knowledge Graph relation not found.', confirmed: false });
      return;
    }
    res.json({ relation: updated, confirmed: true, workspaceId });
  });

  app.delete('/api/kg/relations/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const deleted = deleteKgRelation(String(req.params.id), workspaceId);
    if (!deleted) {
      res.status(404).json({ error: 'Knowledge Graph relation not found.', confirmed: false });
      return;
    }
    res.json({ ok: true, deleted: true, confirmed: true, workspaceId });
  });

  app.post('/api/kg/query', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Knowledge Graph query cannot be empty.' });
      return;
    }
    const topK =
      typeof req.body?.topK === 'number'
        ? Math.min(12, Math.max(1, Math.round(req.body.topK)))
        : 6;
    const result = queryKnowledgeGraph({ workspaceId, query, topK });
    res.json(result);
  });

  app.post('/api/kg/extract', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!title || !content) {
      res.status(400).json({ error: 'Both title and content are required for extraction.' });
      return;
    }

    const trustLevel: KgTrustLevel =
      req.body?.trustLevel === 'untrusted_external' ? 'untrusted_external' : 'user_verified';
    const summary = ingestExtractedKnowledgeIntoGraph({
      workspaceId,
      title,
      content,
      language: resolveRequestLanguage(req),
      sourceType: 'manual',
      sourceUrl: typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : null,
      trustLevel,
    });
    res.status(201).json({ ...summary, confirmed: true, workspaceId });
  });

  app.get('/api/orchestrate', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const runs = listOrchestrationRuns(workspaceId);
    res.json({ runs, workspaceId });
  });

  app.get('/api/orchestrate/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const run = getOrchestrationRun(String(req.params.id), workspaceId);
    if (!run) {
      res.status(404).json({ error: 'Orchestration run not found in this workspace.' });
      return;
    }
    res.json({ run, workspaceId });
  });

  app.post('/api/orchestrate', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    if (!goal) {
      res.status(400).json({ error: 'Goal cannot be empty.' });
      return;
    }

    const domainCheck = validateDomainPolicyInputs(req.body?.allowedDomains, req.body?.blockedDomains);
    if (!domainCheck.ok) {
      res.status(400).json({ error: domainCheck.error });
      return;
    }

    const language = resolveRequestLanguage(req);
    const useGemini = req.body?.useGemini !== false;

    try {
      const run = await orchestrateMultiAgentTask({
        workspaceId,
        goal,
        language,
        useGemini,
        allowedDomains: domainCheck.allowedDomains,
        blockedDomains: domainCheck.blockedDomains,
        approvedStepKeys: Array.isArray(req.body?.approvedStepKeys)
          ? req.body.approvedStepKeys.map((k: unknown) => String(k))
          : undefined,
        persistVerifiedFindings: req.body?.persistVerifiedFindings !== false,
        planRunner: options.planRunner,
        specialistRunner: options.specialistRunner,
      });
      res.json({ run, workspaceId });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Multi-agent orchestration failed.',
      });
    }
  });

  // ============================================================================
  // ZENVORA RESEARCH-001 REPORT GENERATION & MASTER BRAIN / WEBHOOK DELIVERY
  // ============================================================================

  app.post('/api/research/report', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const language = resolveRequestLanguage(req);
    const rawRunId = typeof req.body?.runId === 'string' ? req.body.runId.trim() : '';
    const promptInput =
      typeof req.body?.query === 'string'
        ? req.body.query.trim()
        : typeof req.body?.prompt === 'string'
        ? req.body.prompt.trim()
        : typeof req.body?.task === 'string'
        ? req.body.task.trim()
        : '';

    const saveToMasterBrain = Boolean(req.body?.saveToMasterBrain);
    const dispatchActivepieces = Boolean(req.body?.dispatchActivepieces);
    const webhookUrl =
      typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim() : '';

    if (!rawRunId && !promptInput) {
      res.status(400).json({
        error: 'Provide either a research query/prompt or an existing research runId.',
      });
      return;
    }

    try {
      const existingRun = rawRunId
        ? listAgentRuns(workspaceId, 'research').find((r) => r.id === rawRunId)
        : undefined;

      if (rawRunId && !existingRun) {
        res.status(404).json({ error: 'Research run not found in this workspace.' });
        return;
      }

      const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
      const effectivePrompt = existingRun?.prompt || promptInput;
      const ragCitations = queryRagHybrid({
        workspaceId,
        query: effectivePrompt,
        topK: 4,
      });
      const kgResult = queryKnowledgeGraph({
        workspaceId,
        query: effectivePrompt,
        topK: 5,
      });

      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const llmUnavailable =
        usageBefore.budgetExceeded ||
        ((!isProviderConfigured('gemini') || isProviderInCooldown('gemini')) &&
          !isOpenRouterAvailable());

      let runObj = existingRun;
      if (!runObj) {
        const execResult = await runSpecialistAgent({
          agentId: 'research',
          prompt: effectivePrompt,
          language,
          memories,
          workspaceId,
          ragCitations,
          kgResult,
          preferLlm: Boolean(req.body?.preferLlm),
          preferLocalOnly: llmUnavailable && !options.synthesizeRunner,
          allowLoopbackForTest: options.allowLoopbackForTest,
          webResearchRunner: options.webResearchRunner,
          synthesizeRunner: options.synthesizeRunner,
        });

        let finalVerification = execResult.verification;
        if (execResult.researchFailed) {
          finalVerification = buildDeterministicSourceVerification(
            execResult.output,
            execResult.sources ?? [],
            language,
            execResult.researchSummary?.failureReason || 'Live web research failed'
          );
        } else if (execResult.sources && execResult.sources.length > 0 && req.body?.verifySources !== false) {
          finalVerification = buildDeterministicSourceVerification(
            execResult.output,
            execResult.sources,
            language
          );
        }

        runObj = insertAgentRun(
          {
            id: makeId('run'),
            agentId: 'research',
            conversationId: null,
            prompt: effectivePrompt,
            output: execResult.output,
            language,
            status: execResult.researchFailed ? 'failed' : 'completed',
            durationMs: execResult.durationMs,
            verification: finalVerification,
            sources: execResult.sources,
            researchSummary: execResult.researchSummary,
            ragCitations,
            kgFacts: kgResult.entities,
            structuredReport: execResult.structuredReport,
            routeKind: execResult.usedLlm ? 'llm' : 'local',
            estimatedCostUsd: execResult.estimatedCostUsd ?? 0,
            createdAt: new Date().toISOString(),
          },
          workspaceId
        );
      }

      const fallbackReport =
        runObj.structuredReport ??
        buildStructuredResearch001Report({
          prompt: runObj.prompt,
          language: runObj.language,
          researchReport: {
            query: runObj.prompt,
            language: runObj.language,
            retrievedAt: runObj.createdAt,
            totalFound: runObj.sources?.length ?? 0,
            fetchedPagesCount: (runObj.sources ?? []).filter((s) => s.fetchStatus === 'fetched').length,
            failedPagesCount: (runObj.sources ?? []).filter(
              (s) => s.fetchStatus !== 'fetched' && s.fetchStatus !== 'snippet_only'
            ).length,
            providersTried: [],
            sources: runObj.sources ?? [],
            warnings: [],
            ok: runObj.status === 'completed' && (runObj.sources?.length ?? 0) > 0,
          },
          memories,
          ragCitations,
        });

      const markdownReport =
        runObj.output || formatStructuredResearch001Report(fallbackReport, runObj.language);
      const taskId = `res001_${runObj.id}`;
      const deliveries: ResearchDeliveryStatus[] = [];

      // 1. Optional internal delivery into ZENVORA Master Brain Memory Vault & RAG
      if (saveToMasterBrain) {
        const checkedAt = new Date().toISOString();
        try {
          const savedMem = createMemory({
            id: makeId('mem'),
            workspaceId,
            category: 'project',
            title: `[RESEARCH-001] ${fallbackReport.task.slice(0, 72)}`,
            content: markdownReport.slice(0, 3600),
            language: runObj.language,
            importance: 4,
          });
          const readBack = getMemory(savedMem.id, workspaceId);
          deliveries.push({
            channel: 'master_brain_memory',
            attempted: true,
            delivered: Boolean(readBack?.id),
            recordId: readBack?.id,
            message: readBack?.id
              ? 'Report verified in SQLite and delivered to ZENVORA Master Brain Memory Vault.'
              : 'Memory persistence check failed; delivery cannot be confirmed.',
            checkedAt,
          });
        } catch (err) {
          deliveries.push({
            channel: 'master_brain_memory',
            attempted: true,
            delivered: false,
            message:
              err instanceof Error
                ? `Master Brain persistence failed: ${err.message}`
                : 'Master Brain persistence failed.',
            checkedAt,
          });
        }
      }

      // 2. Optional Activepieces workflow delivery
      if (dispatchActivepieces) {
        const checkedAt = new Date().toISOString();
        const apSummary = [
          `[RESEARCH-001 Verified Report]`,
          `TASK: ${fallbackReport.task}`,
          `VERIFICATION: ${fallbackReport.verification}`,
          `RECOMMENDATIONS: ${fallbackReport.recommendations.slice(0, 2).join(' | ')}`,
          `NEXT ACTION: ${fallbackReport.nextAction}`,
        ]
          .join('\n')
          .slice(0, 1200);

        const apResult = await dispatchTaskToActivepieces({
          task_id: taskId,
          agent: 'research',
          instruction: apSummary,
          language: runObj.language,
          allowLoopbackForTest: options.allowLoopbackForTest,
          fetchImpl: options.activepiecesFetchForTest,
        });
        deliveries.push({
          channel: 'activepieces',
          attempted: apResult.attempted,
          delivered: Boolean(apResult.ok),
          httpStatus: apResult.httpStatus,
          host: apResult.host,
          message: apResult.message,
          checkedAt,
        });
      }

      // 3. Optional custom external webhook delivery (SSRF-validated, bounded timeout, honest status)
      if (webhookUrl) {
        const checkedAt = new Date().toISOString();
        const urlCheck = await validateBrowserUrl(webhookUrl, {
          allowLoopbackForTest: options.allowLoopbackForTest,
        });
        if (!urlCheck.ok || !urlCheck.url) {
          deliveries.push({
            channel: 'webhook',
            attempted: false,
            delivered: false,
            message: urlCheck.reason || 'Webhook URL rejected by SSRF security policy.',
            checkedAt,
          });
        } else {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(new Error('Webhook request timed out after 10000ms')), 10_000);
          try {
            const resp = await fetch(urlCheck.url, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'ZENVORA-Research-001/1.0',
              },
              body: JSON.stringify({
                schemaVersion: 'zenvora-research-001-v1',
                agentId: 'RESEARCH-001',
                task_id: taskId,
                language: runObj.language,
                structuredReport: fallbackReport,
                verification: runObj.verification,
                sources: runObj.sources ?? [],
                generatedAt: new Date().toISOString(),
              }),
              redirect: 'manual',
              signal: controller.signal,
            });
            const isRedirect = resp.status >= 300 && resp.status < 400;
            const deliveredOk = resp.ok && !isRedirect;
            deliveries.push({
              channel: 'webhook',
              attempted: true,
              delivered: deliveredOk,
              httpStatus: resp.status,
              host: urlCheck.hostname,
              message: deliveredOk
                ? `Delivered RESEARCH-001 report to ${urlCheck.hostname} (HTTP ${resp.status}).`
                : isRedirect
                ? `Webhook redirect blocked on ${urlCheck.hostname} (HTTP ${resp.status}).`
                : `Webhook delivery failed on ${urlCheck.hostname} (HTTP ${resp.status}).`,
              checkedAt,
            });
          } catch (err) {
            deliveries.push({
              channel: 'webhook',
              attempted: true,
              delivered: false,
              host: urlCheck.hostname,
              message:
                err instanceof Error
                  ? `Webhook delivery failed: ${err.message}`
                  : 'Webhook delivery failed.',
              checkedAt,
            });
          } finally {
            clearTimeout(timer);
          }
        }
      }

      const handoffStatus: ResearchMasterBrainHandoff['status'] =
        runObj.status === 'failed'
          ? 'failed'
          : runObj.verification?.passed
          ? 'verified'
          : runObj.sources && runObj.sources.length > 0
          ? 'partial'
          : 'unverified';

      const handoff: ResearchMasterBrainHandoff = {
        schemaVersion: 'zenvora-research-001-v1',
        agentId: 'RESEARCH-001',
        identity: 'ZENVORA Research Agent',
        taskId,
        language: runObj.language,
        status: handoffStatus,
        structuredReport: fallbackReport,
        markdownReport,
        verification: runObj.verification,
        sources: runObj.sources ?? [],
        deliveries,
        generatedAt: new Date().toISOString(),
      };

      res.json({
        ok: true,
        agentRun: runObj,
        handoff,
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'RESEARCH-001 report packaging failed.',
      });
    }
  });

  // ============================================================================
  // AI VIDEO PROMPT GENERATOR (GUJARATI / HINDI / ENGLISH -> KLING / LUMA / RUNWAY / PIKA)
  // ============================================================================

  app.post('/api/video-prompts/generate', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    if (!topic) {
      res.status(400).json({ error: 'Please enter a topic, story, or cartoon scene.' });
      return;
    }
    if (topic.length > 5000) {
      res.status(400).json({ error: 'Topic or story exceeds 5,000 character limit.' });
      return;
    }

    const language = resolveRequestLanguage(req);
    const validStyles: VideoStyle[] = ['cartoon', '3d', 'realistic'];
    const style = validStyles.includes(req.body?.style)
      ? (req.body.style as VideoStyle)
      : undefined;
    const validRatios: VideoAspectRatio[] = ['9:16', '16:9', '1:1'];
    const aspectRatio = validRatios.includes(req.body?.aspectRatio)
      ? (req.body.aspectRatio as VideoAspectRatio)
      : undefined;
    const validPlatforms: VideoPlatformSelection[] = ['all', 'kling', 'luma', 'runway', 'pika'];
    const targetPlatform = validPlatforms.includes(req.body?.targetPlatform)
      ? (req.body.targetPlatform as VideoPlatformSelection)
      : undefined;
    const durationPerClip =
      typeof req.body?.durationPerClip === 'number' && Number.isFinite(req.body.durationPerClip)
        ? req.body.durationPerClip
        : undefined;
    const clipCount =
      typeof req.body?.clipCount === 'number' && Number.isFinite(req.body.clipCount)
        ? req.body.clipCount
        : undefined;
    const preferLlm = req.body?.preferLlm === undefined ? false : Boolean(req.body.preferLlm);
    const useModal = Boolean(req.body?.useModal);

    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'video-prompts',
      fingerprint: `${language}:${style ?? 'auto'}:${aspectRatio ?? 'auto'}:${durationPerClip ?? 5}:${clipCount ?? 4}:${targetPlatform ?? 'all'}:${preferLlm}:${useModal}:${topic.slice(0, 200).toLowerCase()}`,
      language,
      duplicateWindowMs: 1000,
    });
    if (!slot.allowed) {
      if (slot.retryAfterSeconds) {
        res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      }
      res.status(slot.status ?? 429).json({
        error: slot.message,
        code: slot.code,
        retryAfterSeconds: slot.retryAfterSeconds,
        rawError: slot.rawError,
      });
      return;
    }

    const abortController = new AbortController();
    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client disconnected during video prompt generation'));
      }
    };
    res.on('close', handleDisconnect);

    try {
      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const result = await generateVideoPromptPackage({
        topic,
        language: req.body?.language ? language : undefined,
        style,
        aspectRatio,
        durationPerClip,
        clipCount,
        targetPlatform,
        preferLlm,
        budgetExceeded: usageBefore.budgetExceeded,
        budgetReason: usageBefore.budgetReason,
        parentSignal: abortController.signal,
      });

      const pkg = result.promptPackage;
      if (useModal) {
        const modalOutcome = await dispatchVideoToModal({
          workspaceId,
          promptPackage: pkg,
          language: pkg.language,
          allowLoopbackForTest: options.allowLoopbackForTest,
          fetchImpl: options.modalFetchForTest,
          parentSignal: abortController.signal,
        });
        pkg.modalOutcome = modalOutcome;
        if (!modalOutcome.ok && modalOutcome.fallbackUsed) {
          pkg.fallbackUsed = true;
          if (!pkg.fallbackReason) {
            pkg.fallbackReason = modalOutcome.message;
          }
        }
      }

      recordApiUsageEvent({
        workspaceId,
        provider: pkg.providerUsed === 'local-fallback' ? 'local-rag' : pkg.providerUsed,
        model: pkg.modelUsed,
        scope: 'video-prompts',
        routeKind: pkg.routeKind,
        inputTokensEst: result.inputTokens,
        outputTokensEst: result.outputTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        latencyMs: result.latencyMs,
        status: 'ok',
      });

      if (!res.writableEnded) {
        res.json({
          ok: true,
          promptPackage: pkg,
          modalStatus: getModalConfigStatus(workspaceId),
          usage: getWorkspaceUsageSummary(workspaceId),
          workspaceId,
        });
      }
    } catch (error) {
      if (!res.writableEnded) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to generate video prompts.',
        });
      }
    } finally {
      res.off('close', handleDisconnect);
      slot.release({ clearRecent: true });
    }
  });

  app.get('/api/video-prompts/modal-config', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      modalStatus: getModalConfigStatus(workspaceId),
      workspaceId,
    });
  });

  app.post('/api/video-prompts/modal-config', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const endpointUrl = typeof req.body?.endpointUrl === 'string' ? req.body.endpointUrl : '';
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : '';

    const saved = await setWorkspaceModalConfig(workspaceId, {
      endpointUrl,
      apiKey,
      allowLoopbackForTest: options.allowLoopbackForTest,
    });

    if (!saved.ok) {
      res.status(400).json({
        ok: false,
        error: saved.error || 'Invalid Modal endpoint or API key.',
        modalStatus: saved.status,
        workspaceId,
      });
      return;
    }

    res.json({
      ok: true,
      modalStatus: saved.status,
      workspaceId,
    });
  });

  app.delete('/api/video-prompts/modal-config', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const modalStatus = clearWorkspaceModalConfig(workspaceId);
    res.json({
      ok: true,
      modalStatus,
      workspaceId,
    });
  });

  // ============================================================================
  // ZENVORA AI — CARTOON VIDEO CREATION STUDIO (STORY -> SCENES + TTS + SAVE)
  // ============================================================================

  app.post('/api/cartoon-studio/generate', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const storyPrompt = typeof req.body?.storyPrompt === 'string' ? req.body.storyPrompt.trim() : '';
    if (!storyPrompt) {
      res.status(400).json({ error: 'Please enter a story or cartoon scene prompt.' });
      return;
    }
    if (storyPrompt.length > 5000) {
      res.status(400).json({ error: 'Story prompt exceeds 5,000 character limit.' });
      return;
    }

    const language = resolveRequestLanguage(req);
    const validEngines: CartoonRenderEngine[] = ['3d-pbr', '2d-cartoon', 'wan-kaggle-bridge'];
    const renderEngine = validEngines.includes(req.body?.renderEngine)
      ? (req.body.renderEngine as CartoonRenderEngine)
      : undefined;
    const validStyles: VideoStyle[] = ['cartoon', '3d', 'realistic'];
    const style = validStyles.includes(req.body?.style)
      ? (req.body.style as VideoStyle)
      : renderEngine === '2d-cartoon'
      ? 'cartoon'
      : '3d';
    const validRatios: VideoAspectRatio[] = ['9:16', '16:9', '1:1'];
    const aspectRatio = validRatios.includes(req.body?.aspectRatio)
      ? (req.body.aspectRatio as VideoAspectRatio)
      : '9:16';
    const validResolutions: VideoResolution[] = ['720p', '1080p'];
    const resolution = validResolutions.includes(req.body?.resolution)
      ? (req.body.resolution as VideoResolution)
      : '720p';
    const validBgm: CartoonBgmStyle[] = ['cheerful', 'epic', 'calm', 'none'];
    const bgMusicStyle = validBgm.includes(req.body?.bgMusicStyle)
      ? (req.body.bgMusicStyle as CartoonBgmStyle)
      : 'cheerful';

    const sceneCount =
      typeof req.body?.sceneCount === 'number' && Number.isFinite(req.body.sceneCount)
        ? req.body.sceneCount
        : undefined;
    const durationPerScene =
      typeof req.body?.durationPerScene === 'number' && Number.isFinite(req.body.durationPerScene)
        ? req.body.durationPerScene
        : undefined;
    const preferLlm = req.body?.preferLlm === undefined ? true : Boolean(req.body.preferLlm);
    const autoSave = req.body?.save !== false;

    const abortController = new AbortController();
    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client disconnected during cartoon story generation'));
      }
    };
    res.on('close', handleDisconnect);

    try {
      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const result = await generateCartoonStoryProject({
        storyPrompt,
        language: req.body?.language ? language : undefined,
        style,
        renderEngine,
        aspectRatio,
        resolution,
        bgMusicStyle,
        sceneCount,
        durationPerScene,
        preferLlm,
        budgetExceeded: usageBefore.budgetExceeded,
        budgetReason: usageBefore.budgetReason,
        parentSignal: abortController.signal,
      });

      const saved = autoSave
        ? saveCartoonProject(result.project, workspaceId)
        : result.project;

      recordApiUsageEvent({
        workspaceId,
        provider: result.project.engineUsed === 'local-fallback' ? 'local-rag' : result.project.engineUsed,
        model: result.project.modelUsed,
        scope: 'cartoon-studio',
        routeKind: result.project.engineUsed === 'local-fallback' ? 'local' : 'llm',
        inputTokensEst: result.inputTokens,
        outputTokensEst: result.outputTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        latencyMs: result.latencyMs,
        status: 'ok',
      });

      if (!res.writableEnded) {
        res.json({
          ok: true,
          project: saved,
          workspaceId,
        });
      }
    } catch (error) {
      if (!res.writableEnded) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to generate cartoon project.',
        });
      }
    } finally {
      res.off('close', handleDisconnect);
    }
  });

  app.post('/api/cartoon-studio/tts', async (req: Request, res: Response) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    if (text.length > 1000) {
      res.status(400).json({ error: 'Dialogue text exceeds 1,000 character limit.' });
      return;
    }

    const language = resolveRequestLanguage(req);
    const voiceName = typeof req.body?.voiceName === 'string'
      ? (req.body.voiceName as GeminiVoiceName)
      : 'Puck';
    const styleHint = typeof req.body?.styleHint === 'string' ? req.body.styleHint : undefined;

    const result = await synthesizeCartoonSpeech({
      text,
      language,
      voiceName,
      styleHint,
    });

    res.json(result);
  });

  app.get('/api/cartoon-studio/projects', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const projects = listCartoonProjects(workspaceId);
    res.json({
      ok: true,
      projects,
      workspaceId,
    });
  });

  app.get('/api/cartoon-studio/projects/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const project = getCartoonProject(req.params.id, workspaceId);
    if (!project) {
      res.status(404).json({ error: 'Cartoon project not found.' });
      return;
    }
    res.json({
      ok: true,
      project,
      workspaceId,
    });
  });

  app.post('/api/cartoon-studio/projects', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const raw = req.body?.project as CartoonStoryProject | undefined;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.scenes) || !Array.isArray(raw.characters)) {
      res.status(400).json({ error: 'Valid cartoon project with characters and scenes is required.' });
      return;
    }
    const toSave: CartoonStoryProject = {
      ...raw,
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `cartoon_${Date.now()}`,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled Cartoon',
      storyPrompt: typeof raw.storyPrompt === 'string' ? raw.storyPrompt : '',
    };
    const saved = saveCartoonProject(toSave, workspaceId);
    res.json({
      ok: true,
      project: saved,
      workspaceId,
    });
  });

  app.delete('/api/cartoon-studio/projects/:id', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const deleted = deleteCartoonProject(req.params.id, workspaceId);
    res.json({
      ok: true,
      deleted,
      workspaceId,
    });
  });

  app.post('/api/cartoon-studio/export-mp4', async (req: Request, res: Response) => {
    const videoBase64 = typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64 : '';
    const srtText = typeof req.body?.srtText === 'string' ? req.body.srtText.slice(0, 40_000) : undefined;
    const filenameBase = typeof req.body?.filenameBase === 'string' ? req.body.filenameBase : undefined;
    if (!videoBase64.trim()) {
      res.status(400).json({ ok: false, error: 'videoBase64 payload is required.' });
      return;
    }
    try {
      const result = await transcodeCartoonVideoToMp4({
        videoBase64,
        srtText,
        filenameBase,
      });
      res.json(result);
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'FFmpeg MP4 conversion failed.',
      });
    }
  });

  app.get('/api/cartoon-studio/worker-config', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      workerStatus: getWanWorkerConfigStatus(workspaceId),
      workspaceId,
    });
  });

  app.post('/api/cartoon-studio/worker-config', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const saved = await setWorkspaceWanWorkerConfig(workspaceId, {
      workerUrl: typeof req.body?.workerUrl === 'string' ? req.body.workerUrl : '',
      token: typeof req.body?.token === 'string' ? req.body.token : '',
      modelPreference:
        req.body?.modelPreference === 'wan2.1-t2v-1.3b' ? 'wan2.1-t2v-1.3b' : 'wan2.2-ti2v-5b',
      allowLoopbackForTest: options.allowLoopbackForTest,
    });
    if (!saved.ok) {
      res.status(400).json({
        ok: false,
        error: saved.error,
        workerStatus: saved.status,
        workspaceId,
      });
      return;
    }
    res.json({
      ok: true,
      workerStatus: saved.status,
      workspaceId,
    });
  });

  app.delete('/api/cartoon-studio/worker-config', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const workerStatus = clearWorkspaceWanWorkerConfig(workspaceId);
    res.json({
      ok: true,
      workerStatus,
      workspaceId,
    });
  });

  app.post('/api/cartoon-studio/worker-probe', async (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const probe = await probeWanWorker(workspaceId, {
      allowLoopbackForTest: options.allowLoopbackForTest,
      fetchImpl: options.wanFetchForTest,
    });
    res.json({
      ...probe,
      workerStatus: getWanWorkerConfigStatus(workspaceId),
      workspaceId,
    });
  });

  app.post('/api/cartoon-studio/render-wan-scenes', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const project = req.body?.project as CartoonStoryProject | undefined;
    if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) {
      res.status(400).json({ ok: false, error: 'Cartoon project with scenes is required.' });
      return;
    }
    const rawKeyframes =
      req.body?.sceneKeyframes && typeof req.body.sceneKeyframes === 'object'
        ? (req.body.sceneKeyframes as Record<string, unknown>)
        : {};
    const sceneKeyframes: Record<number, string> = {};
    for (const [k, v] of Object.entries(rawKeyframes)) {
      const n = Number(k);
      if (Number.isFinite(n) && typeof v === 'string' && v.length < 4_000_000) {
        sceneKeyframes[n] = v;
      }
    }
    const negativePrompt =
      typeof req.body?.negativePrompt === 'string'
        ? req.body.negativePrompt.slice(0, 1000)
        : undefined;
    const rawSeed = req.body?.seed;
    const seed =
      typeof rawSeed === 'number' && Number.isFinite(rawSeed) && rawSeed >= 0
        ? Math.trunc(rawSeed)
        : undefined;
    const language = resolveRequestLanguage(req, project.language);
    const outcome = await renderWanScenesBatch({
      workspaceId,
      project,
      sceneKeyframes,
      negativePrompt,
      seed,
      language,
      allowLoopbackForTest: options.allowLoopbackForTest,
      fetchImpl: options.wanFetchForTest,
    });
    res.json({
      ok: outcome.ok,
      wanOutcome: outcome,
      workerStatus: getWanWorkerConfigStatus(workspaceId),
      workspaceId,
    });
  });

  app.post('/api/video-prompts/modal-run', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawPkg = req.body?.promptPackage;
    if (!rawPkg || typeof rawPkg !== 'object' || Array.isArray(rawPkg)) {
      res.status(400).json({ ok: false, error: 'promptPackage object is required.' });
      return;
    }

    const r = rawPkg as Record<string, unknown>;
    const rawClips = Array.isArray(r.clips) ? r.clips : null;
    if (!rawClips || rawClips.length === 0) {
      res.status(400).json({ ok: false, error: 'promptPackage.clips must contain at least one scene clip.' });
      return;
    }

    const boundedClips: VideoPromptClip[] = rawClips
      .slice(0, 16)
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
      .map((c, idx) => {
        const platRaw =
          c.platformPrompts && typeof c.platformPrompts === 'object' && !Array.isArray(c.platformPrompts)
            ? (c.platformPrompts as Record<string, unknown>)
            : {};
        const masterPrompt = typeof c.prompt === 'string' ? c.prompt.slice(0, 4000) : '';
        return {
          clipNumber:
            typeof c.clipNumber === 'number' && Number.isFinite(c.clipNumber)
              ? Math.max(1, Math.round(c.clipNumber))
              : idx + 1,
          title: typeof c.title === 'string' && c.title.trim() ? c.title.slice(0, 240) : `Scene ${idx + 1}`,
          durationSec:
            typeof c.durationSec === 'number' && Number.isFinite(c.durationSec)
              ? Math.min(60, Math.max(1, Math.round(c.durationSec)))
              : 5,
          aspectRatio: c.aspectRatio === '9:16' ? '9:16' : '16:9',
          style: c.style === 'cartoon' || c.style === '3d' || c.style === 'realistic' ? c.style : 'realistic',
          cameraMovement: typeof c.cameraMovement === 'string' ? c.cameraMovement.slice(0, 500) : '',
          lighting: typeof c.lighting === 'string' ? c.lighting.slice(0, 500) : '',
          narrationOrContext:
            typeof c.narrationOrContext === 'string' ? c.narrationOrContext.slice(0, 2000) : '',
          prompt: masterPrompt,
          platformPrompts: {
            kling: typeof platRaw.kling === 'string' ? platRaw.kling.slice(0, 4000) : masterPrompt,
            luma: typeof platRaw.luma === 'string' ? platRaw.luma.slice(0, 4000) : masterPrompt,
            runway: typeof platRaw.runway === 'string' ? platRaw.runway.slice(0, 4000) : masterPrompt,
            pika: typeof platRaw.pika === 'string' ? platRaw.pika.slice(0, 4000) : masterPrompt,
          },
          negativePrompt: typeof c.negativePrompt === 'string' ? c.negativePrompt.slice(0, 1000) : '',
        };
      });

    if (boundedClips.length === 0) {
      res.status(400).json({ ok: false, error: 'No valid scene clips provided in promptPackage.' });
      return;
    }

    const sanitizedPkg: VideoPromptPackage = {
      id: typeof r.id === 'string' && r.id.trim() ? r.id.slice(0, 128) : makeId('vidpack'),
      topic: typeof r.topic === 'string' ? r.topic.slice(0, 5000) : 'Untitled Story',
      language: normalizeLanguage(r.language ?? resolveRequestLanguage(req)),
      style: r.style === 'cartoon' || r.style === '3d' || r.style === 'realistic' ? r.style : 'realistic',
      aspectRatio: r.aspectRatio === '9:16' ? '9:16' : '16:9',
      durationPerClip:
        typeof r.durationPerClip === 'number' && Number.isFinite(r.durationPerClip)
          ? Math.min(60, Math.max(1, Math.round(r.durationPerClip)))
          : 5,
      clipCount: boundedClips.length,
      totalDurationSec: boundedClips.reduce((sum, item) => sum + item.durationSec, 0),
      targetPlatform:
        r.targetPlatform === 'kling' ||
        r.targetPlatform === 'luma' ||
        r.targetPlatform === 'runway' ||
        r.targetPlatform === 'pika' ||
        r.targetPlatform === 'all'
          ? r.targetPlatform
          : 'all',
      clips: boundedClips,
      srtSubtitles: typeof r.srtSubtitles === 'string' ? r.srtSubtitles.slice(0, 40000) : undefined,
      providerUsed:
        r.providerUsed === 'gemini' || r.providerUsed === 'openrouter' || r.providerUsed === 'local-fallback'
          ? r.providerUsed
          : 'local-fallback',
      modelUsed: typeof r.modelUsed === 'string' ? r.modelUsed.slice(0, 160) : 'vishwa-local-video-director-v1',
      routeKind: r.routeKind === 'llm' ? 'llm' : 'local',
      fallbackUsed: Boolean(r.fallbackUsed),
      fallbackReason: typeof r.fallbackReason === 'string' ? r.fallbackReason.slice(0, 500) : undefined,
      disclaimer: typeof r.disclaimer === 'string' ? r.disclaimer.slice(0, 1000) : '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 80) : new Date().toISOString(),
    };

    const language = resolveRequestLanguage(req, sanitizedPkg.language);
    const modalOutcome = await dispatchVideoToModal({
      workspaceId,
      promptPackage: sanitizedPkg,
      language,
      allowLoopbackForTest: options.allowLoopbackForTest,
      fetchImpl: options.modalFetchForTest,
    });

    res.json({
      ok: true,
      modalOutcome,
      modalStatus: getModalConfigStatus(workspaceId),
      fallbackReady: true,
      workspaceId,
    });
  });

  app.post('/api/automation/dispatch', async (req: Request, res: Response) => {
    const started = Date.now();
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const rawPkg = req.body?.promptPackage;
    if (!rawPkg || typeof rawPkg !== 'object' || Array.isArray(rawPkg)) {
      res.status(400).json({ ok: false, error: 'promptPackage object is required.' });
      return;
    }

    const rawClips = Array.isArray((rawPkg as { clips?: unknown }).clips)
      ? ((rawPkg as { clips: unknown[] }).clips)
      : null;
    if (!rawClips || rawClips.length === 0) {
      res.status(400).json({ ok: false, error: 'promptPackage.clips must contain at least one scene clip.' });
      return;
    }

    const boundedClips: VideoPromptClip[] = rawClips
      .slice(0, 16)
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
      .map((c, idx) => {
        const platRaw =
          c.platformPrompts && typeof c.platformPrompts === 'object' && !Array.isArray(c.platformPrompts)
            ? (c.platformPrompts as Record<string, unknown>)
            : {};
        const masterPrompt = typeof c.prompt === 'string' ? c.prompt.slice(0, 4000) : '';
        return {
          clipNumber:
            typeof c.clipNumber === 'number' && Number.isFinite(c.clipNumber)
              ? Math.max(1, Math.round(c.clipNumber))
              : idx + 1,
          title: typeof c.title === 'string' && c.title.trim() ? c.title.slice(0, 240) : `Scene ${idx + 1}`,
          durationSec:
            typeof c.durationSec === 'number' && Number.isFinite(c.durationSec)
              ? Math.min(60, Math.max(1, Math.round(c.durationSec)))
              : 5,
          aspectRatio: c.aspectRatio === '9:16' ? '9:16' : '16:9',
          style: c.style === 'cartoon' || c.style === '3d' || c.style === 'realistic' ? c.style : 'realistic',
          cameraMovement: typeof c.cameraMovement === 'string' ? c.cameraMovement.slice(0, 500) : '',
          lighting: typeof c.lighting === 'string' ? c.lighting.slice(0, 500) : '',
          narrationOrContext:
            typeof c.narrationOrContext === 'string' ? c.narrationOrContext.slice(0, 2000) : '',
          prompt: masterPrompt,
          platformPrompts: {
            kling: typeof platRaw.kling === 'string' ? platRaw.kling.slice(0, 4000) : masterPrompt,
            luma: typeof platRaw.luma === 'string' ? platRaw.luma.slice(0, 4000) : masterPrompt,
            runway: typeof platRaw.runway === 'string' ? platRaw.runway.slice(0, 4000) : masterPrompt,
            pika: typeof platRaw.pika === 'string' ? platRaw.pika.slice(0, 4000) : masterPrompt,
          },
          negativePrompt: typeof c.negativePrompt === 'string' ? c.negativePrompt.slice(0, 1000) : '',
        };
      });

    if (boundedClips.length === 0) {
      res.status(400).json({ ok: false, error: 'No valid scene clips provided in promptPackage.' });
      return;
    }

    const r = rawPkg as Record<string, unknown>;
    const sanitizedPkg: VideoPromptPackage = {
      id: typeof r.id === 'string' && r.id.trim() ? r.id.slice(0, 128) : makeId('vidpack'),
      topic: typeof r.topic === 'string' ? r.topic.slice(0, 5000) : 'Untitled Story',
      language: normalizeLanguage(r.language ?? resolveRequestLanguage(req)),
      style: r.style === 'cartoon' || r.style === '3d' || r.style === 'realistic' ? r.style : 'realistic',
      aspectRatio: r.aspectRatio === '9:16' ? '9:16' : '16:9',
      durationPerClip:
        typeof r.durationPerClip === 'number' && Number.isFinite(r.durationPerClip)
          ? Math.min(60, Math.max(1, Math.round(r.durationPerClip)))
          : 5,
      clipCount: boundedClips.length,
      totalDurationSec: boundedClips.reduce((sum, item) => sum + item.durationSec, 0),
      targetPlatform:
        r.targetPlatform === 'kling' ||
        r.targetPlatform === 'luma' ||
        r.targetPlatform === 'runway' ||
        r.targetPlatform === 'pika' ||
        r.targetPlatform === 'all'
          ? r.targetPlatform
          : 'all',
      clips: boundedClips,
      srtSubtitles: typeof r.srtSubtitles === 'string' ? r.srtSubtitles.slice(0, 40000) : undefined,
      providerUsed:
        r.providerUsed === 'gemini' || r.providerUsed === 'openrouter' || r.providerUsed === 'local-fallback'
          ? r.providerUsed
          : 'local-fallback',
      modelUsed: typeof r.modelUsed === 'string' ? r.modelUsed.slice(0, 160) : 'vishwa-local-video-director-v1',
      routeKind: r.routeKind === 'llm' ? 'llm' : 'local',
      fallbackUsed: Boolean(r.fallbackUsed),
      fallbackReason: typeof r.fallbackReason === 'string' ? r.fallbackReason.slice(0, 500) : undefined,
      disclaimer: typeof r.disclaimer === 'string' ? r.disclaimer.slice(0, 1000) : '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 80) : new Date().toISOString(),
    };

    const webhookUrl = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim().slice(0, 2048) : '';
    const authHeaderName =
      typeof req.body?.authHeaderName === 'string' ? req.body.authHeaderName.slice(0, 64) : undefined;
    const authHeaderValue =
      typeof req.body?.authHeaderValue === 'string' ? req.body.authHeaderValue.slice(0, 2048) : undefined;
    const language = resolveRequestLanguage(req, sanitizedPkg.language);

    try {
      const outcome = await dispatchAutomationWebhook({
        promptPackage: sanitizedPkg,
        webhookUrl,
        authHeaderName,
        authHeaderValue,
        language,
        allowLoopbackForTest: options.allowLoopbackForTest,
        fetchImpl: options.automationFetchForTest,
      });

      recordApiUsageEvent({
        workspaceId,
        provider: 'local-rag',
        model: 'vishwa-automation-packager-v1',
        scope: 'automation-dispatch',
        routeKind: 'local',
        inputTokensEst: 0,
        outputTokensEst: 0,
        estimatedCostUsd: 0,
        latencyMs: Math.max(1, Date.now() - started),
        status: outcome.result.ok ? 'ok' : 'error',
        errorCode: outcome.result.manualActionRequired
          ? 'MANUAL_BROWSER_ACTION_REQUIRED'
          : outcome.httpStatusCode === 400
          ? 'INVALID_WEBHOOK_TARGET'
          : outcome.result.ok
          ? undefined
          : 'WEBHOOK_DISPATCH_FAILED',
      });

      if (outcome.httpStatusCode === 400) {
        res.status(400).json({
          ...outcome.result,
          error: outcome.result.message,
          workspaceId,
        });
        return;
      }

      res.status(outcome.httpStatusCode).json({
        ...outcome.result,
        workspaceId,
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to dispatch automation payload.',
      });
    }
  });

  // Modular Tool Registry Status & Agent Execution Contracts
  app.get('/api/tools/status', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      workspaceId,
      tools: getAllToolStatuses(workspaceId),
      contracts: listAgentExecutionContracts(),
      timestamp: new Date().toISOString(),
    });
  });

  // Direct Tool Invocation Endpoint (schema-validated, agent-permission checked, audited)
  app.post('/api/tools/invoke', async (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const language = resolveRequestLanguage(req);
    const toolId = typeof req.body?.toolId === 'string' ? req.body.toolId.trim() : '';
    const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
    const agentId = normalizeAgent(req.body?.agentId || 'master');
    const confirmed = Boolean(req.body?.confirmed);
    const params =
      req.body?.params && typeof req.body.params === 'object' && !Array.isArray(req.body.params)
        ? (req.body.params as Record<string, unknown>)
        : {};

    if (!toolId || !action) {
      res.status(400).json({
        ok: false,
        error: 'Both toolId and action are required.',
        code: 'INVALID_TOOL_REQUEST',
      });
      return;
    }

    const contract = AGENT_EXECUTION_CONTRACTS[agentId];
    const outcome = await invokeTool(
      {
        toolId: toolId as ToolId,
        action,
        agentId,
        workspaceId,
        language,
        confirmed,
        params,
        runtimeHooks: {
          allowLoopbackForTest: options.allowLoopbackForTest,
          browserDriver: options.browserDriver,
          browserRunner: options.browserRunner,
          webResearchRunner: options.webResearchRunner,
        },
      },
      { allowedTools: contract?.allowedTools }
    );

    if (outcome.record.error === 'TOOL_PERMISSION_DENIED') {
      res.status(403).json({
        ok: false,
        error: outcome.record.summary,
        code: 'TOOL_PERMISSION_DENIED',
        record: outcome.record,
      });
      return;
    }

    if (outcome.record.error === 'UNKNOWN_TOOL') {
      res.status(400).json({
        ok: false,
        error: outcome.record.summary,
        code: 'UNKNOWN_TOOL',
        record: outcome.record,
      });
      return;
    }

    res.json({
      ok: outcome.ok,
      requiresApproval: outcome.record.requiresApproval,
      record: outcome.record,
      workspaceId,
    });
  });

  // Persistent Tool Audit Trail
  app.get('/api/execution/audit', (req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const taskId = typeof req.query.taskId === 'string' && req.query.taskId.trim()
      ? req.query.taskId.trim()
      : undefined;
    const logs = listToolAuditLogs(workspaceId, limit, taskId);
    res.json({
      ok: true,
      workspaceId,
      logs,
    });
  });

  // ============================================================================
  // ZENVORA APP BUILDER API ENDPOINTS
  // ============================================================================

  // Generate a project from prompt
  app.post('/api/app-builder/generate', async (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const { prompt, projectType, language } = req.body;

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ ok: false, error: 'Prompt is required.' });
        return;
      }

      const generated = await generateUniversalProject(
        prompt.trim(),
        projectType,
        language || 'en'
      );

      const now = new Date().toISOString();
      const project: AppBuilderProject = {
        id: crypto.randomUUID(),
        workspaceId,
        name: generated.name,
        projectType: generated.projectType,
        language: generated.language,
        prompt: prompt.trim(),
        files: generated.files,
        buildStatus: generated.buildStatus,
        testResults: generated.diagnostics,
        createdAt: now,
        updatedAt: now,
      };

      createAppBuilderProject(project);

      res.json({
        ok: true,
        project,
        usedAi: generated.usedAi,
        modelUsed: generated.modelUsed,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to generate project.',
      });
    }
  });

  // List all projects
  app.get('/api/app-builder/projects', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const projects = listAppBuilderProjects(workspaceId);
      res.json({ ok: true, projects });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to list projects.',
      });
    }
  });

  // Get project by ID
  app.get('/api/app-builder/projects/:id', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const project = getAppBuilderProject(req.params.id, workspaceId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found.' });
        return;
      }
      res.json({ ok: true, project });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to get project.',
      });
    }
  });

  // Update project files or metadata
  app.put('/api/app-builder/projects/:id', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const project = getAppBuilderProject(req.params.id, workspaceId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found.' });
        return;
      }

      const { name, files, language, prompt, projectType } = req.body;
      const newFiles = files || project.files;
      const newProjectType = projectType || project.projectType;

      const diagnostics = analyzeProjectDiagnostics(newProjectType, newFiles);
      const hasErrors = diagnostics.some((d) => d.severity === 'error');

      const updated = updateAppBuilderProject(
        req.params.id,
        {
          name: name ?? project.name,
          files: newFiles,
          language: language ?? project.language,
          prompt: prompt ?? project.prompt,
          projectType: newProjectType,
          testResults: diagnostics,
          buildStatus: hasErrors ? 'error' : 'ready',
        },
        workspaceId
      );

      res.json({ ok: true, project: updated });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update project.',
      });
    }
  });

  // Delete project
  app.delete('/api/app-builder/projects/:id', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const deleted = deleteAppBuilderProject(req.params.id, workspaceId);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'Project not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete project.',
      });
    }
  });

  // Auto-repair project
  app.post('/api/app-builder/projects/:id/repair', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const project = getAppBuilderProject(req.params.id, workspaceId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found.' });
        return;
      }

      const { repairedFiles } = autoRepairProject(
        project.projectType,
        project.files,
        project.testResults
      );

      const newDiagnostics = analyzeProjectDiagnostics(project.projectType, repairedFiles);
      const hasErrors = newDiagnostics.some((d) => d.severity === 'error');

      const updated = updateAppBuilderProject(
        req.params.id,
        {
          files: repairedFiles,
          testResults: newDiagnostics,
          buildStatus: hasErrors ? 'error' : 'repaired',
        },
        workspaceId
      );

      res.json({ ok: true, project: updated });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to auto-repair project.',
      });
    }
  });

  // Export project as ZIP
  app.get('/api/app-builder/projects/:id/export', async (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const project = getAppBuilderProject(req.params.id, workspaceId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found.' });
        return;
      }

      const zipBuffer = await exportProjectZipBuffer(project);
      const safeName = (project.name || 'zenvora-project')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_');

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);
      res.setHeader('Content-Length', zipBuffer.length);
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to export project.',
      });
    }
  });

  // Sandboxed Live Preview HTML
  app.get('/api/app-builder/preview/:id', (req: Request, res: Response) => {
    try {
      const workspaceId = getRequestAuthContext(res).workspaceId;
      const project = getAppBuilderProject(req.params.id, workspaceId);
      if (!project) {
        res.status(404).send('<!DOCTYPE html><html><body><h1>Project not found</h1></body></html>');
        return;
      }

      const previewHtml = assembleLivePreviewHtml(project);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.send(previewHtml);
    } catch (err) {
      res.status(500).send(`<!DOCTYPE html><html><body><h1>Preview error: ${err instanceof Error ? err.message : 'Unknown'}</h1></body></html>`);
    }
  });

  // Ensure unmatched /api/* routes always return JSON, never HTML SPA fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  // Ensure Express errors on /api/* always return JSON, never default HTML error pages
  app.use((err: unknown, req: Request, res: Response, next: (e?: unknown) => void) => {
    if (req.path.startsWith('/api')) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error.',
      });
      return;
    }
    next(err);
  });

  // Vite dev middleware or production static assets
  if (!IS_PROD && !options.skipVite) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      const noWsViteClientShim = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
  }
  sheetsMap.delete(id);
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const qIndex = url.indexOf('?');
  const hIndex = url.indexOf('#');
  const search = qIndex !== -1 ? url.slice(qIndex + 1, hIndex !== -1 && hIndex > qIndex ? hIndex : undefined) : '';
  const hash = hIndex !== -1 ? url.slice(hIndex) : '';
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay {}
`;
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript; charset=utf-8').send(noWsViteClientShim);
      });
    }

    let viteInitError: Error | null = null;

    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: disableHmr ? false : { server: httpServer },
            ...(disableHmr ? { ws: false } : {}),
          },
          appType: 'spa',
        })
      )
      .catch((err) => {
        viteInitError = err instanceof Error ? err : new Error(String(err));
        console.error('Failed to initialize Vite dev middleware:', viteInitError);
        return null;
      });

    app.use(async (req, res, next) => {
      const vite = await viteReadyPromise;
      if (vite) {
        vite.middlewares(req, res, next);
        return;
      }
      if (viteInitError) {
        res.status(500).send(`Vite middleware failed to initialize: ${viteInitError.message}`);
        return;
      }
      next();
    });
  } else if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir)); 
    app.use(createCartoonWorkerRouter());
    
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found.' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  return { app, httpServer };
}

const isDirectEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  createApp()
    .then(({ httpServer }) => {
      httpServer.listen(PORT, HOST, () => {
        console.log(`VISHWA AI server listening on http://${HOST}:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start VISHWA AI server:', err);
      process.exit(1);
    });
}
