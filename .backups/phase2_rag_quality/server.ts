import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import {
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
  markVerifiedWorkspace,
  queryKnowledgeGraph,
  queryRagHybrid,
  queryRagHybridWithMeta,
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
} from './src/server/db.ts';
import {
  buildDeterministicSubtasks,
  orchestrateMultiAgentTask,
  type PlanGeneratorFn,
  type SpecialistRunnerFn,
} from './src/server/orchestrator.ts';
import {
  classifyZeroCostChatIntent,
  estimateLlmCostUsd,
  estimateTokensFromText,
  getCachedResult,
  getProviderStatusReport,
  isProviderConfigured,
  isProviderInCooldown,
  recordProviderCall,
  recordProviderSuccess,
  setCachedResult,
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
  extractApprovedMemories,
  extractDeterministicMemories,
  formatGeminiError,
  GEMINI_FALLBACK_MODEL,
  GEMINI_MODEL,
  generateChatReply,
  generateMasterBrainPlan,
  runSpecialistAgent,
  testGeminiConnection,
} from './src/server/gemini.ts';
import {
  sharedBrowserSessionManager,
  type BrowserDriver,
  type BrowserInstructionStep,
  type BrowserMissionRunner,
} from './src/server/browserAgent.ts';
import {
  approveTaskPendingAction,
  cancelAutonomousTask,
  getTaskForWorkspace,
  listTasksForWorkspace,
  rejectTaskPendingAction,
  startAutonomousTask,
  validateDomainPolicyInputs,
} from './src/server/taskManager.ts';
import type { LiveWebResearchRunner } from './src/server/webResearch.ts';
import { createUserRequestGuard } from './src/server/rateLimit.ts';
import type {
  AgentId,
  BrowserActionLog,
  BrowserScreenshot,
  KgEntityType,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  RagSourceType,
  RagTrustLevel,
  TaskPlan,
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

function resolveRequestLanguage(req: Request, fallback?: unknown): LanguageCode {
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
  const valid: AgentId[] = [
    'master',
    'research',
    'browser',
    'coding',
    'memory',
    'verification',
    'solver',
  ];
  if (typeof agent === 'string' && valid.includes(agent as AgentId)) {
    return agent as AgentId;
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
  webResearchRunner?: LiveWebResearchRunner;
  browserRunner?: BrowserMissionRunner;
  browserDriver?: BrowserDriver;
  allowLoopbackForTest?: boolean;
  synthesizeRunner?: (prompt: string, systemInstruction: string) => Promise<string>;
  planRunner?: PlanGeneratorFn;
  specialistRunner?: SpecialistRunnerFn;
}

export async function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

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

  // Health & DB verification
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const authCtx = getRequestAuthContext(res);
      const workspaceId = authCtx.workspaceId;
      const counts = getDbCounts(workspaceId);
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      const configured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
      res.json({
        ok: true,
        database: {
          engine: 'SQLite (node:sqlite)',
          connected: true,
          ...counts,
        },
        gemini: {
          configured,
          model: GEMINI_MODEL,
          fallbackModel: GEMINI_FALLBACK_MODEL,
        },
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
        error: error instanceof Error ? error.message : 'Database health check failed.',
      });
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

    const language = resolveRequestLanguage(req);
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
      const plan: TaskPlan = {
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
      };
      return saveTaskPlan(plan, workspaceId);
    };

    let chatOutcome: { isRateLimit?: boolean; retryAfterMs?: number; rawError?: string; failed?: boolean } = {};
    try {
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
          const taskPlan = useMasterBrain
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
        recordApiUsageEvent({
          workspaceId,
          provider: usedLlm ? 'gemini' : 'local-rag',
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
          usedGemini: usedLlm,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      // 4. Budget / Availability Guard before invoking external LLM
      const currentUsage = getWorkspaceUsageSummary(workspaceId);
      const geminiUnavailable = !isProviderConfigured('gemini') || isProviderInCooldown('gemini');
      if (!isExternalLiveAgent && !options.synthesizeRunner && (currentUsage.budgetExceeded || geminiUnavailable)) {
        const reason = currentUsage.budgetExceeded
          ? currentUsage.budgetReason || 'Workspace daily LLM budget limit reached.'
          : !isProviderConfigured('gemini')
          ? 'GEMINI_API_KEY is not configured.'
          : 'Gemini API is in rate-limit cooldown.';
        const taskPlan = useMasterBrain ? buildDeterministicChatPlan(reason) : null;
        const reply = buildLocalizedLocalFallbackReply({
          message: rawMessage,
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

      if (useMasterBrain) {
        taskPlan = await generateMasterBrainPlan({
          goal: rawMessage,
          language,
          conversationId,
          memories,
          ragCitations,
          kgResult,
        });
        saveTaskPlan(taskPlan, workspaceId);
        usedGeminiCall = true;
        const planIn = estimateTokensFromText(rawMessage);
        const planOut = estimateTokensFromText(JSON.stringify(taskPlan.steps));
        totalInputTokens += planIn;
        totalOutputTokens += planOut;
        totalCostUsd = Number(
          (totalCostUsd + estimateLlmCostUsd('gemini', GEMINI_MODEL, planIn, planOut)).toFixed(6)
        );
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
          usedGeminiCall = true;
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
        usedGeminiCall = true;
        totalInputTokens += generated.inputTokens;
        totalOutputTokens += generated.outputTokens;
        totalCostUsd = Number((totalCostUsd + generated.estimatedCostUsd).toFixed(6));

        if (reply.trim()) {
          setCachedResult('local-rag', chatCacheKey, { reply, model }, 60_000);
        }
      }

      const routeKind: 'local' | 'llm' = usedGeminiCall ? 'llm' : 'local';
      recordApiUsageEvent({
        workspaceId,
        provider: usedGeminiCall ? 'gemini' : 'local-rag',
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
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      chatOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'chat',
        routeKind: 'llm',
        latencyMs: Date.now() - chatStarted,
        status: 'error',
        errorCode: formatted.code,
      });

      // Safe localized local fallback on rate limit / timeout / missing key so chat remains usable at $0
      if (formatted.status === 429 || formatted.status === 503 || formatted.status === 504) {
        const taskPlan = useMasterBrain ? buildDeterministicChatPlan(formatted.message) : null;
        const reply = buildLocalizedLocalFallbackReply({
          message: rawMessage,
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
    try {
      const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
      const ragCitations = queryRagHybrid({ workspaceId, query: goal, topK: 4 });
      const kgResult = queryKnowledgeGraph({ workspaceId, query: goal, topK: 5 });
      const currentUsage = getWorkspaceUsageSummary(workspaceId);
      const geminiUnavailable =
        req.body?.preferLlm === false ||
        currentUsage.budgetExceeded ||
        !isProviderConfigured('gemini') ||
        isProviderInCooldown('gemini');

      if (geminiUnavailable) {
        const nowIso = new Date().toISOString();
        const subSteps = buildDeterministicSubtasks(goal, language, {
          memories,
          ragCitations,
          kgResult,
        });
        const localPlan: TaskPlan = {
          id: makeId('plan'),
          conversationId,
          goal,
          language,
          complexity: 'medium',
          status: 'planned',
          synthesis: currentUsage.budgetExceeded
            ? currentUsage.budgetReason || 'Workspace budget guard: deterministic local plan created.'
            : 'Zero-cost local deterministic plan created.',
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
        };
        const saved = saveTaskPlan(localPlan, workspaceId);
        recordApiUsageEvent({
          workspaceId,
          provider: currentUsage.budgetExceeded ? 'gemini' : 'local-rag',
          model: 'local-zero-cost',
          scope: 'plan',
          routeKind: 'local',
          latencyMs: Date.now() - planStarted,
          status: currentUsage.budgetExceeded ? 'budget_blocked' : 'ok',
          errorCode: currentUsage.budgetExceeded ? 'WORKSPACE_BUDGET_EXCEEDED' : undefined,
        });
        res.status(201).json({
          taskPlan: saved,
          conversationId,
          fallbackUsed: true,
          usedGemini: false,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

      const plan = await generateMasterBrainPlan({
        goal,
        language,
        conversationId,
        memories,
        ragCitations,
        kgResult,
      });
      const saved = saveTaskPlan(plan, workspaceId);
      const inTok = estimateTokensFromText(goal);
      const outTok = estimateTokensFromText(JSON.stringify(saved.steps));
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'plan',
        routeKind: 'llm',
        inputTokensEst: inTok,
        outputTokensEst: outTok,
        estimatedCostUsd: estimateLlmCostUsd('gemini', GEMINI_MODEL, inTok, outTok),
        latencyMs: Date.now() - planStarted,
        status: 'ok',
      });
      res.status(201).json({
        taskPlan: saved,
        conversationId,
        usedGemini: true,
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      planOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'plan',
        routeKind: 'llm',
        latencyMs: Date.now() - planStarted,
        status: 'error',
        errorCode: formatted.code,
      });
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

    const effectiveLang = resolveRequestLanguage(req, plan.language);
    const slot = geminiGuard.acquire({
      workspaceId,
      scope: 'execute-step',
      fingerprint: `${planId}:${stepId}`,
      language: effectiveLang,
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

    const targetStep = plan.steps[stepIndex];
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
      const memories = loadWorkspaceMemories(workspaceId, req.body?.memories);
      const {
        output,
        durationMs,
        verification,
        sources,
        researchSummary,
        researchFailed,
        browserActions,
        screenshots,
        browserFailed,
      } = await runSpecialistAgent({
        agentId: targetStep.agent,
        prompt: `Goal: ${plan.goal}\nStep ${targetStep.stepNumber}: ${targetStep.title}\nAction: ${targetStep.action}`,
        language: plan.language,
        memories,
        workspaceId,
        priorContext: priorContext || undefined,
        priorSources: priorSources.length > 0 ? priorSources : undefined,
        allowLoopbackForTest: options.allowLoopbackForTest,
        browserDriver: options.browserDriver,
        browserRunner: options.browserRunner,
        webResearchRunner: options.webResearchRunner,
        synthesizeRunner: options.synthesizeRunner,
      });

      const verificationFailed =
        targetStep.agent === 'verification' && Boolean(verification) && !verification?.passed;
      const stepFailed = Boolean(researchFailed) || Boolean(browserFailed) || verificationFailed;
      const stepStatus = stepFailed ? ('failed' as const) : ('completed' as const);

      const updatedSteps = plan.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              status: stepStatus,
              output,
              durationMs,
              verification,
              sources,
              researchSummary,
              browserActions,
            }
          : s
      );
      const anyFailed = updatedSteps.some((s) => s.status === 'failed');
      const allCompleted = updatedSteps.every((s) => s.status === 'completed');
      const nextPlanStatus = anyFailed
        ? ('failed' as const)
        : allCompleted
        ? ('completed' as const)
        : ('in_progress' as const);

      const updatedPlan: TaskPlan = {
        ...plan,
        status: nextPlanStatus,
        steps: updatedSteps,
        verificationPassed:
          targetStep.agent === 'verification' && verification
            ? verification.passed
            : plan.verificationPassed,
        synthesis:
          allCompleted || anyFailed
            ? updatedSteps
                .filter((s) => s.output)
                .map((s) => `### ${s.stepNumber}. ${s.title} (${s.status})\n${s.output ?? ''}`)
                .join('\n\n')
            : plan.synthesis,
        updatedAt: new Date().toISOString(),
      };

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
          durationMs,
          verification,
          sources,
          researchSummary,
          browserActions,
          screenshots,
          createdAt: new Date().toISOString(),
        },
        workspaceId
      );

      res.json({
        taskPlan: saved,
        agentRun: run,
        verification,
        sources,
        researchSummary,
        browserActions,
        screenshots,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, requestLang || plan.language);
      stepOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      const failedSteps = plan.steps.map((s) =>
        s.id === stepId ? { ...s, status: 'failed' as const, output: `Error: ${formatted.message}` } : s
      );
      saveTaskPlan(
        { ...plan, status: 'failed', steps: failedSteps, updatedAt: new Date().toISOString() },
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
          createdAt: new Date().toISOString(),
        },
        workspaceId
      );
      sendGeminiErrorResponse(res, formatted);
    } finally {
      slot.release(stepOutcome);
    }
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

      const preferLlm = Boolean(req.body?.preferLlm);
      const isLocalFirstAgent = agentId === 'memory' || agentId === 'verification';
      const usageBefore = getWorkspaceUsageSummary(workspaceId);
      const llmUnavailable =
        usageBefore.budgetExceeded || !isProviderConfigured('gemini') || isProviderInCooldown('gemini');

      if (!isLocalFirstAgent && agentId !== 'research' && agentId !== 'browser' && !options.synthesizeRunner && llmUnavailable) {
        const fallbackReason = usageBefore.budgetExceeded
          ? usageBefore.budgetReason || 'Workspace daily LLM budget reached.'
          : 'Gemini API unavailable or in cooldown.';
        const localOutput = buildLocalizedLocalFallbackReply({
          message: prompt,
          language,
          memories,
          ragCitations,
          kgResult,
          reason: fallbackReason,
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
        recordApiUsageEvent({
          workspaceId,
          provider: usageBefore.budgetExceeded ? 'gemini' : 'local-rag',
          model: 'local-fallback',
          scope: 'agent',
          routeKind: 'local',
          status: usageBefore.budgetExceeded ? 'budget_blocked' : 'ok',
          errorCode: usageBefore.budgetExceeded ? 'WORKSPACE_BUDGET_EXCEEDED' : undefined,
        });
        res.json({
          agentRun: run,
          ragCitations,
          kgFacts: kgResult.entities,
          fallbackUsed: true,
          budgetExceeded: usageBefore.budgetExceeded,
          usage: getWorkspaceUsageSummary(workspaceId),
        });
        return;
      }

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
        browserFailed,
        usedLlm,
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
        preferLlm,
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
                estimatedCostUsd: verResult.estimatedCostUsd ?? 0,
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
        provider: usedLlm ? 'gemini' : 'local-rag',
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
          durationMs,
          verification: finalVerification,
          sources,
          researchSummary,
          browserActions,
          screenshots,
          ragCitations,
          kgFacts: kgResult.entities,
          routeKind,
          estimatedCostUsd: estimatedCostUsd ?? 0,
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
        browserActions,
        screenshots,
        ragCitations,
        kgFacts: kgResult.entities,
        requiresApproval: browserRequiresApproval,
        approvalAction: browserApprovalAction,
        usage: getWorkspaceUsageSummary(workspaceId),
      });
    } catch (error) {
      const formatted = formatGeminiError(error, language);
      agentOutcome = {
        isRateLimit: formatted.status === 429,
        retryAfterMs: formatted.retryAfterSeconds ? formatted.retryAfterSeconds * 1000 : undefined,
        rawError: formatted.rawError,
        failed: true,
      };
      recordApiUsageEvent({
        workspaceId,
        provider: 'gemini',
        model: GEMINI_MODEL,
        scope: 'agent',
        routeKind: 'llm',
        status: 'error',
        errorCode: formatted.code,
      });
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
        !isProviderConfigured('gemini') ||
        isProviderInCooldown('gemini');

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
    res.json({ memories, workspaceId, storage: 'sqlite' });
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
    const agent = normalizeAgent(req.body?.agent ?? 'master');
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

      res.status(waitForCompletion ? 200 : 202).json({ task, workspaceId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Autonomous task execution failed.';
      res.status(500).json({ error: msg, workspaceId });
    }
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

  // ============================================================================
  // PHASE 2: HYBRID RAG & MODEL PROVIDER STATUS ROUTES (Workspace/UID Isolated)
  // ============================================================================

  app.get('/api/models/status', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    res.json({
      ok: true,
      providers: getProviderStatusReport(),
      usage: getWorkspaceUsageSummary(workspaceId),
      budget: getWorkspaceBudget(workspaceId),
      timestamp: new Date().toISOString(),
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

  app.get('/api/rag/documents', (_req: Request, res: Response) => {
    const workspaceId = getRequestAuthContext(res).workspaceId;
    const documents = listRagDocuments(workspaceId);
    res.json({ documents, workspaceId, storage: 'sqlite' });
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

    res.json({
      query,
      citations,
      totalMatches: citations.length,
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
    app.get('/{*path}', (_req: Request, res: Response) => {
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
