import { getCurrentUserIdToken } from './firebase.ts';
import type {
  ActionAgentReport,
  ActionExperienceBridgeSummary,
  ActionExtractedInfo,
  ActivepiecesConfigStatus,
  ActivepiecesDispatchResult,
  AgentExecutionContractSummary,
  AgentId,
  AgentRun,
  AutomationWebhookDispatchResult,
  AutonomousTask,
  BrowserActionLog,
  BrowserActionType,
  BrowserRunReport,
  BrowserScreenshot,
  BrowserSessionInfo,
  CartoonBgmStyle,
  CartoonExportMp4Result,
  CartoonRenderEngine,
  CartoonStoryProject,
  CartoonStoryProjectSummary,
  CartoonTtsResult,
  ChatMessage,
  WanBatchRenderOutcome,
  WanWorkerConfigStatus,
  ConfirmationGateCategory,
  Conversation,
  GeminiTestResult,
  GeminiVoiceName,
  KgEntity,
  KgEntityDetail,
  KgEntityType,
  KgMatchedCitation,
  KgQueryResult,
  KgRelation,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  MemoryPersistenceResponse,
  MemoryReadBackReport,
  ModalConfigStatus,
  ModalDispatchOutcome,
  ModelProbeResult,
  ModelProviderId,
  ModelProviderStatus,
  OrchestrationRun,
  RagCitation,
  RagDocument,
  RagDocumentDetail,
  RagQueryResponse,
  RagSourceType,
  RagTrustLevel,
  ResearchMasterBrainHandoff,
  StructuredResearchReport,
  SupportedVisionImageMimeType,
  SystemHealth,
  TaskDispatchAgentId,
  TaskPlan,
  ToolAuditLogEntry,
  ToolExecutionRecord,
  ToolId,
  ToolStatusDescriptor,
  VerificationResult,
  VideoAspectRatio,
  VideoPlatformSelection,
  VideoPromptPackage,
  VideoResolution,
  VideoStyle,
  VisionHealthStatus,
  VisionImageAnalysisResult,
  VisionProbeResult,
  WebResearchSource,
  WebResearchSummaryMeta,
  WorkspaceBudgetConfig,
  WorkspaceUsageSummary,
  ZenvoraEvolutionAudit,
  NextGenExecutionRequest,
  NextGenExecutionResponse,
  NextGenModelDescriptor,
} from '../shared/types.ts';

function getActiveLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem('vishwa_language');
    if (saved === 'hi' || saved === 'gu' || saved === 'en') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;
  retriesAttempted?: number;
  rawError?: string;
  recoverable?: boolean;
  taskPlan?: TaskPlan;

  constructor(
    message: string,
    opts: {
      status: number;
      code?: string;
      retryAfterSeconds?: number;
      retriesAttempted?: number;
      rawError?: string;
      recoverable?: boolean;
      taskPlan?: TaskPlan;
    }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = opts.status;
    this.code = opts.code;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.retriesAttempted = opts.retriesAttempted;
    this.rawError = opts.rawError;
    this.recoverable = opts.recoverable;
    this.taskPlan = opts.taskPlan;
  }
}

export function getLocalWorkspaceId(): string {
  const override = sessionStorage.getItem('vishwa_uid');
  if (override) return override;
  let stored = localStorage.getItem('vishwa_workspace_id');
  if (!stored) {
    stored = `ws_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('vishwa_workspace_id', stored);
  }
  return stored;
}

async function parseApiResponse(res: Response, endpoint: string): Promise<{
  isHtml: boolean;
  data: Record<string, unknown> | null;
  diagnosticError: string | null;
}> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trimStart();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    return {
      isHtml: true,
      data: null,
      diagnosticError: `Endpoint ${endpoint} returned an HTML page instead of JSON (HTTP ${res.status}). Ensure the Express backend server is running and routing /api/* requests.`,
    };
  }

  if (!trimmed) {
    return {
      isHtml: false,
      data: {},
      diagnosticError: res.ok ? null : `Empty response from ${endpoint} (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return { isHtml: false, data: parsed, diagnosticError: null };
  } catch {
    return {
      isHtml: false,
      data: null,
      diagnosticError: `Invalid JSON response from ${endpoint} (HTTP ${res.status}): ${trimmed.slice(0, 120)}`,
    };
  }
}

async function buildRequestHeaders(
  extraHeaders?: HeadersInit,
  languageOverride?: LanguageCode,
  forceRefreshToken = false
): Promise<{ headers: Record<string, string>; hasBearer: boolean }> {
  const idToken = await getCurrentUserIdToken(forceRefreshToken);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-workspace-id': getLocalWorkspaceId(),
    'x-language': languageOverride ?? getActiveLanguage(),
  };

  if (extraHeaders) {
    const normalized = new Headers(extraHeaders);
    normalized.forEach((value, key) => {
      headers[key] = value;
    });
  }

  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  return { headers, hasBearer: Boolean(idToken) };
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const firstAttempt = await buildRequestHeaders(init?.headers);
  let res = await fetch(url, {
    ...init,
    headers: firstAttempt.headers,
  });

  // If Firebase ID token expired between client reads, refresh once and retry
  if (res.status === 401 && firstAttempt.hasBearer) {
    const retryAuth = await buildRequestHeaders(init?.headers, undefined, true);
    if (retryAuth.hasBearer) {
      res = await fetch(url, {
        ...init,
        headers: retryAuth.headers,
      });
    }
  }

  const parsed = await parseApiResponse(res, url);
  if (parsed.isHtml || !parsed.data) {
    throw new ApiRequestError(
      parsed.diagnosticError || `Request failed with status ${res.status}`,
      { status: res.status, code: parsed.isHtml ? 'HTML_RESPONSE' : 'INVALID_JSON' }
    );
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed.data.error === 'string' && parsed.data.error
        ? parsed.data.error
        : `Request failed with status ${res.status}`;
    const rawError =
      typeof parsed.data.rawError === 'string' ? parsed.data.rawError : undefined;
    const code = typeof parsed.data.code === 'string' ? parsed.data.code : undefined;
    const retryAfterSeconds =
      typeof parsed.data.retryAfterSeconds === 'number'
        ? parsed.data.retryAfterSeconds
        : undefined;
    const retriesAttempted =
      typeof parsed.data.retriesAttempted === 'number'
        ? parsed.data.retriesAttempted
        : undefined;
    const recoverable =
      typeof parsed.data.recoverable === 'boolean' ? parsed.data.recoverable : undefined;
    const taskPlan =
      parsed.data.taskPlan && typeof parsed.data.taskPlan === 'object'
        ? (parsed.data.taskPlan as TaskPlan)
        : undefined;
    throw new ApiRequestError(errMsg, {
      status: res.status,
      code,
      retryAfterSeconds,
      retriesAttempted,
      rawError,
      recoverable,
      taskPlan,
    });
  }

  return parsed.data as T;
}

export const api = {
  getHealth: () => apiFetch<SystemHealth>('/api/health'),

  testGemini: async (language?: LanguageCode): Promise<GeminiTestResult> => {
    const endpoint = '/api/gemini/test';
    const lang = language ?? getActiveLanguage();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18_000);

    try {
      const firstHeaders = await buildRequestHeaders(undefined, lang);
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: firstHeaders.headers,
        body: JSON.stringify({ language: lang }),
        signal: controller.signal,
      });

      if (res.status === 401 && firstHeaders.hasBearer) {
        const retryHeaders = await buildRequestHeaders(undefined, lang, true);
        if (retryHeaders.hasBearer) {
          res = await fetch(endpoint, {
            method: 'POST',
            headers: retryHeaders.headers,
            body: JSON.stringify({ language: lang }),
            signal: controller.signal,
          });
        }
      }

      const parsed = await parseApiResponse(res, endpoint);
      if (parsed.isHtml || !parsed.data) {
        return {
          ok: false,
          model: 'gemini-4-hydrogen',
          latencyMs: 0,
          error:
            parsed.diagnosticError ||
            `Gemini test endpoint returned an invalid response (HTTP ${res.status}).`,
          code: parsed.isHtml ? 'HTML_RESPONSE' : 'INVALID_JSON',
          httpStatus: res.status,
        };
      }

      const body = parsed.data as Partial<GeminiTestResult>;
      return {
        ok: Boolean(body.ok),
        model: typeof body.model === 'string' ? body.model : 'gemini-4-hydrogen',
        reply: typeof body.reply === 'string' ? body.reply : undefined,
        latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : 0,
        error:
          typeof body.error === 'string'
            ? body.error
            : res.ok
            ? undefined
            : `Gemini connection check failed (HTTP ${res.status}).`,
        rawError: typeof body.rawError === 'string' ? body.rawError : undefined,
        code: typeof body.code === 'string' ? body.code : undefined,
        httpStatus: res.status,
        retryAfterSeconds:
          typeof body.retryAfterSeconds === 'number' ? body.retryAfterSeconds : undefined,
        retriesAttempted:
          typeof body.retriesAttempted === 'number' ? body.retriesAttempted : undefined,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        model: 'gemini-4-hydrogen',
        latencyMs: 0,
        error: isAbort
          ? 'Gemini connection check timed out after 18s. Please try again.'
          : err instanceof Error
          ? err.message
          : 'Network error during Gemini connection check.',
        rawError: err instanceof Error ? err.message : String(err),
        code: isAbort ? 'GEMINI_TIMEOUT' : 'NETWORK_ERROR',
        httpStatus: isAbort ? 408 : 0,
      };
    } finally {
      clearTimeout(timer);
    }
  },

  listConversations: () => apiFetch<{ conversations: Conversation[] }>('/api/conversations'),

  createConversation: (payload: {
    title?: string;
    language: LanguageCode;
    activeAgent: AgentId;
  }) =>
    apiFetch<{ conversation: Conversation }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getConversation: (id: string) =>
    apiFetch<{ conversation: Conversation; messages: ChatMessage[]; taskPlans: TaskPlan[] }>(
      `/api/conversations/${encodeURIComponent(id)}`
    ),

  deleteConversation: (id: string) =>
    apiFetch<{ ok: boolean; id: string }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  sendChat: (payload: {
    conversationId?: string;
    message: string;
    language: LanguageCode;
    agentId: AgentId;
    useMasterBrain: boolean;
    memories?: MemoryEntry[];
  }) =>
    apiFetch<{
      conversation: Conversation;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      taskPlan: TaskPlan | null;
      agentRun: AgentRun;
      ragCitations?: RagCitation[];
      kgFacts?: KgMatchedCitation[];
    }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMasterPlan: (payload: {
    goal: string;
    language: LanguageCode;
    conversationId?: string;
    memories?: MemoryEntry[];
  }) =>
    apiFetch<{ taskPlan: TaskPlan; conversationId: string }>('/api/master-brain/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executePlanStep: (
    payload: {
      planId: string;
      stepId: string;
      attempt?: number;
      confirmed?: boolean;
      batchMode?: boolean;
      memories?: MemoryEntry[];
    },
    signal?: AbortSignal
  ) =>
    apiFetch<{
      requiresConfirmation?: boolean;
      confirmationCategory?: ConfirmationGateCategory;
      confirmationReason?: string;
      taskPlan: TaskPlan;
      agentRun?: AgentRun;
      verification?: VerificationResult;
      sources?: WebResearchSource[];
      researchSummary?: WebResearchSummaryMeta;
      browserActions?: BrowserActionLog[];
      screenshots?: BrowserScreenshot[];
      recoverable?: boolean;
    }>('/api/master-brain/execute-step', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  controlMasterPlan: (payload: {
    planId: string;
    action: 'approve_all' | 'pause' | 'resume' | 'stop' | 'confirm_step' | 'skip_step';
    stepId?: string;
  }) =>
    apiFetch<{ ok: boolean; taskPlan: TaskPlan }>('/api/master-brain/plan-control', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeMasterPlanAll: (
    payload: { planId: string; approve?: boolean; memories?: MemoryEntry[] },
    signal?: AbortSignal
  ) =>
    apiFetch<{
      ok: boolean;
      error?: string;
      paused?: boolean;
      stopped?: boolean;
      requiresConfirmation?: boolean;
      confirmationCategory?: ConfirmationGateCategory;
      confirmationReason?: string;
      executedStepIds: string[];
      failedStepIds: string[];
      taskPlan: TaskPlan;
    }>('/api/master-brain/execute-all', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  finalizeImproveMasterPlan: (payload: { planId: string }, signal?: AbortSignal) =>
    apiFetch<{ ok: boolean; error?: string; taskPlan: TaskPlan }>(
      '/api/master-brain/finalize-improve',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      }
    ),

  listTaskPlans: (conversationId?: string) =>
    apiFetch<{ taskPlans: TaskPlan[] }>(
      conversationId
        ? `/api/task-plans?conversationId=${encodeURIComponent(conversationId)}`
        : '/api/task-plans'
    ),

  runAgent: (payload: {
    agentId: AgentId;
    prompt: string;
    language: LanguageCode;
    conversationId?: string;
    memories?: MemoryEntry[];
    captureScreenshot?: boolean;
    allowedDomains?: string[];
    confirmed?: boolean;
    toolParams?: Record<string, unknown>;
  }) =>
    apiFetch<{
      agentRun: AgentRun;
      verification?: VerificationResult;
      verificationRun?: AgentRun;
      sources?: WebResearchSource[];
      researchSummary?: WebResearchSummaryMeta;
      browserActions?: BrowserActionLog[];
      screenshots?: BrowserScreenshot[];
      ragCitations?: RagCitation[];
      toolExecutions?: ToolExecutionRecord[];
      structuredOutput?: Record<string, unknown>;
      executionStatus?: AgentRun['executionStatus'];
      retriesAttempted?: number;
      requiresApproval?: boolean;
      approvalAction?: BrowserRunReport['approvalAction'];
    }>('/api/agents/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAgentRuns: (agentId?: AgentId) =>
    apiFetch<{ runs: AgentRun[] }>(
      agentId ? `/api/agents/runs?agentId=${encodeURIComponent(agentId)}` : '/api/agents/runs'
    ),

  listTasks: () =>
    apiFetch<{ tasks: AutonomousTask[]; workspaceId: string }>('/api/tasks'),

  getTask: (id: string) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}`
    ),

  getActivepiecesStatus: () =>
    apiFetch<{
      ok: boolean;
      status: ActivepiecesConfigStatus;
      workspaceId: string;
    }>('/api/activepieces/status'),

  createTask: (payload: {
    instruction: string;
    language: LanguageCode;
    agent?: TaskDispatchAgentId;
    dispatchToActivepieces?: boolean;
    actions?: Array<{ type: BrowserActionType; target: string; value?: string }>;
    allowedDomains?: string[];
    blockedDomains?: string[];
    captureScreenshot?: boolean;
    waitForCompletion?: boolean;
    timeoutMs?: number;
  }) =>
    apiFetch<{
      task: AutonomousTask;
      activepieces?: ActivepiecesDispatchResult;
      workspaceId: string;
    }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  dispatchAgentTask: (payload: {
    task_id?: string;
    agent?: TaskDispatchAgentId;
    instruction?: string;
    language?: LanguageCode;
    testMode?: boolean;
    runTask?: boolean;
    waitForCompletion?: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
    captureScreenshot?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      task?: AutonomousTask;
      dispatchPayload: {
        task_id: string;
        agent: TaskDispatchAgentId;
        instruction: string;
        language: LanguageCode;
      };
      activepieces: ActivepiecesDispatchResult;
    }>('/api/tasks/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pauseTask: (id: string) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}/pause`,
      { method: 'POST' }
    ),

  resumeTask: (id: string, waitForCompletion = false) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}/resume`,
      {
        method: 'POST',
        body: JSON.stringify({ waitForCompletion }),
      }
    ),

  cancelTask: (id: string) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}/cancel`,
      { method: 'POST' }
    ),

  approveTaskAction: (id: string, approvalId?: string, waitForCompletion = true) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ approvalId, waitForCompletion }),
      }
    ),

  rejectTaskAction: (id: string, approvalId?: string, reason?: string) =>
    apiFetch<{ task: AutonomousTask; workspaceId: string }>(
      `/api/tasks/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ approvalId, reason }),
      }
    ),

  getBrowserSession: () =>
    apiFetch<{ session: BrowserSessionInfo | null; workspaceId: string }>('/api/browser/session'),

  closeBrowserSession: () =>
    apiFetch<{ ok: boolean; closed: boolean; workspaceId: string }>(
      '/api/browser/session/close',
      { method: 'POST' }
    ),

  extractMemories: (payload: {
    text: string;
    userPrompt?: string;
    language: LanguageCode;
  }) =>
    apiFetch<{
      memories: Array<{
        category: MemoryCategory;
        title: string;
        content: string;
        importance: number;
      }>;
    }>('/api/memories/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listMemories: () =>
    apiFetch<{ memories: MemoryEntry[]; workspaceId: string; storage: string }>('/api/memories'),

  getMemory: (id: string) =>
    apiFetch<{ memory: MemoryEntry; workspaceId: string; storage: string }>(
      `/api/memories/${encodeURIComponent(id)}`
    ),

  verifyMemoryReadBack: async (
    id: string,
    expected?: { title?: string; content?: string; category?: MemoryCategory }
  ): Promise<MemoryReadBackReport> => {
    const started = performance.now();
    const readBack = await apiFetch<{ memory: MemoryEntry; workspaceId: string; storage: string }>(
      `/api/memories/${encodeURIComponent(id)}`
    );
    const latencyMs = Math.round(performance.now() - started);
    const mem = readBack.memory;
    if (!mem || mem.id !== id) {
      throw new Error('SQLite read-back verification failed: memory ID mismatch.');
    }
    if (expected?.title !== undefined && mem.title !== expected.title) {
      throw new Error('SQLite read-back verification failed: title mismatch.');
    }
    if (expected?.content !== undefined && mem.content !== expected.content) {
      throw new Error('SQLite read-back verification failed: content mismatch.');
    }
    if (expected?.category !== undefined && mem.category !== expected.category) {
      throw new Error('SQLite read-back verification failed: category mismatch.');
    }
    return {
      ok: true,
      memoryId: mem.id,
      workspaceId: readBack.workspaceId,
      latencyMs,
      verifiedAt: new Date().toISOString(),
      title: mem.title,
    };
  },

  saveMemory: async (payload: {
    id?: string;
    category: MemoryCategory;
    title: string;
    content: string;
    language: LanguageCode;
    sourceConversationId?: string | null;
    importance?: number;
  }): Promise<{ memory: MemoryEntry; readBack: MemoryReadBackReport }> => {
    const created = await apiFetch<MemoryPersistenceResponse>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (!created.confirmed || !created.readBackVerified || !created.memory?.id) {
      throw new Error('Database did not confirm that the memory was saved.');
    }

    const started = performance.now();
    const fetched = await apiFetch<{ memory: MemoryEntry; workspaceId: string; storage: string }>(
      `/api/memories/${encodeURIComponent(created.memory.id)}`
    );
    const latencyMs = Math.round(performance.now() - started);

    if (
      !fetched.memory ||
      fetched.memory.id !== created.memory.id ||
      fetched.memory.title !== created.memory.title ||
      fetched.memory.content !== created.memory.content
    ) {
      throw new Error('Post-save SQLite read-back test failed: saved record could not be verified.');
    }

    return {
      memory: fetched.memory,
      readBack: {
        ok: true,
        memoryId: fetched.memory.id,
        workspaceId: fetched.workspaceId,
        latencyMs,
        verifiedAt: new Date().toISOString(),
        title: fetched.memory.title,
      },
    };
  },

  updateMemory: async (
    id: string,
    payload: {
      category?: MemoryCategory;
      title?: string;
      content?: string;
      language?: LanguageCode;
      importance?: number;
    }
  ): Promise<{ memory: MemoryEntry; readBack: MemoryReadBackReport }> => {
    const updated = await apiFetch<MemoryPersistenceResponse>(
      `/api/memories/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );

    if (!updated.confirmed || !updated.readBackVerified || !updated.memory?.id) {
      throw new Error('Database did not confirm that the memory was updated.');
    }

    const started = performance.now();
    const fetched = await apiFetch<{ memory: MemoryEntry; workspaceId: string; storage: string }>(
      `/api/memories/${encodeURIComponent(id)}`
    );
    const latencyMs = Math.round(performance.now() - started);

    if (
      !fetched.memory ||
      fetched.memory.title !== updated.memory.title ||
      fetched.memory.content !== updated.memory.content ||
      fetched.memory.category !== updated.memory.category
    ) {
      throw new Error('Post-update SQLite read-back test failed.');
    }

    return {
      memory: fetched.memory,
      readBack: {
        ok: true,
        memoryId: fetched.memory.id,
        workspaceId: fetched.workspaceId,
        latencyMs,
        verifiedAt: new Date().toISOString(),
        title: fetched.memory.title,
      },
    };
  },

  deleteMemory: async (id: string) => {
    const res = await apiFetch<{
      ok: boolean;
      id: string;
      confirmed: boolean;
      readBackDeleted: boolean;
      workspaceId: string;
    }>(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok || !res.confirmed || !res.readBackDeleted) {
      throw new Error('Database did not confirm deletion of the memory.');
    }
    return res;
  },

  getModelStatus: () =>
    apiFetch<{
      ok: boolean;
      providers: ModelProviderStatus[];
      usage?: WorkspaceUsageSummary;
      budget?: WorkspaceBudgetConfig;
      timestamp: string;
    }>('/api/models/status'),

  getModelBudget: () =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      budget: WorkspaceBudgetConfig;
      usage: WorkspaceUsageSummary;
    }>('/api/models/budget'),

  updateModelBudget: (payload: { dailyCallLimit?: number; dailyCostLimitUsd?: number }) =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      budget: WorkspaceBudgetConfig;
      usage: WorkspaceUsageSummary;
    }>('/api/models/budget', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  saveOpenRouterKey: (apiKey: string) =>
    apiFetch<{
      ok: boolean;
      configured: boolean;
      available: boolean;
      keySource: 'session' | 'env' | 'none';
      providers: ModelProviderStatus[];
      usage?: WorkspaceUsageSummary;
      budget?: WorkspaceBudgetConfig;
    }>('/api/models/openrouter-key', {
      method: 'POST',
      body: JSON.stringify({ apiKey }),
    }),

  clearOpenRouterKey: () =>
    apiFetch<{
      ok: boolean;
      configured: boolean;
      available: boolean;
      keySource: 'session' | 'env' | 'none';
      providers: ModelProviderStatus[];
      usage?: WorkspaceUsageSummary;
      budget?: WorkspaceBudgetConfig;
    }>('/api/models/openrouter-key', {
      method: 'DELETE',
    }),

  listRagDocuments: () =>
    apiFetch<{ documents: RagDocument[]; workspaceId: string; storage: string }>(
      '/api/rag/documents'
    ),

  getRagDocument: (id: string) =>
    apiFetch<{ document: RagDocumentDetail; workspaceId: string; storage: string }>(
      `/api/rag/documents/${encodeURIComponent(id)}`
    ),

  ingestRagDocument: (payload: {
    title: string;
    content: string;
    sourceType?: RagSourceType;
    sourceUrl?: string | null;
    language?: LanguageCode;
    trustLevel?: RagTrustLevel;
  }) =>
    apiFetch<{
      document: RagDocumentDetail;
      confirmed: boolean;
      readBackVerified: boolean;
      workspaceId: string;
      storage: string;
    }>('/api/rag/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRagDocument: (
    id: string,
    payload: {
      title?: string;
      content?: string;
      sourceType?: RagSourceType;
      trustLevel?: RagTrustLevel;
      language?: LanguageCode;
    }
  ) =>
    apiFetch<{
      document: RagDocumentDetail;
      confirmed: boolean;
      readBackVerified: boolean;
      workspaceId: string;
      storage: string;
    }>(`/api/rag/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteRagDocument: async (id: string) => {
    const res = await apiFetch<{
      ok: boolean;
      id: string;
      confirmed: boolean;
      readBackDeleted: boolean;
      workspaceId: string;
    }>(`/api/rag/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok || !res.confirmed || !res.readBackDeleted) {
      throw new Error('Database did not confirm deletion of the RAG document.');
    }
    return res;
  },

  queryRag: (payload: { query: string; topK?: number; minScore?: number }) =>
    apiFetch<RagQueryResponse>('/api/rag/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listKgEntities: (search = '') =>
    apiFetch<{ entities: KgEntity[]; workspaceId: string }>(
      search.trim()
        ? `/api/kg/entities?search=${encodeURIComponent(search.trim())}`
        : '/api/kg/entities'
    ),

  getKgEntity: (id: string) =>
    apiFetch<{ entity: KgEntityDetail; workspaceId: string }>(
      `/api/kg/entities/${encodeURIComponent(id)}`
    ),

  createKgEntity: (payload: {
    name: string;
    aliases?: string[];
    entityType?: KgEntityType;
    description?: string;
    language?: LanguageCode;
    confidence?: number;
    trustLevel?: KgTrustLevel;
    sourceTitle?: string;
    sourceUrl?: string | null;
  }) =>
    apiFetch<{ entity: KgEntity; confirmed: boolean; workspaceId: string }>('/api/kg/entities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateKgEntity: (
    id: string,
    payload: {
      name?: string;
      aliases?: string[];
      entityType?: KgEntityType;
      description?: string;
      confidence?: number;
      trustLevel?: KgTrustLevel;
    }
  ) =>
    apiFetch<{ entity: KgEntity; confirmed: boolean; workspaceId: string }>(
      `/api/kg/entities/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteKgEntity: (id: string) =>
    apiFetch<{ ok: boolean; deleted: boolean; confirmed: boolean; workspaceId: string }>(
      `/api/kg/entities/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  listKgRelations: () =>
    apiFetch<{ relations: KgRelation[]; workspaceId: string }>('/api/kg/relations'),

  createKgRelation: (payload: {
    sourceEntityId: string;
    targetEntityId: string;
    relationType: string;
    description?: string;
    confidence?: number;
    trustLevel?: KgTrustLevel;
    sourceTitle?: string;
  }) =>
    apiFetch<{ relation: KgRelation; confirmed: boolean; workspaceId: string }>(
      '/api/kg/relations',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteKgRelation: (id: string) =>
    apiFetch<{ ok: boolean; deleted: boolean; confirmed: boolean; workspaceId: string }>(
      `/api/kg/relations/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  queryKnowledgeGraph: (payload: { query: string; topK?: number }) =>
    apiFetch<KgQueryResult>('/api/kg/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  extractIntoKnowledgeGraph: (payload: {
    title: string;
    content: string;
    language?: LanguageCode;
    trustLevel?: KgTrustLevel;
  }) =>
    apiFetch<{
      entitiesCreatedOrUpdated: number;
      relationsCreatedOrUpdated: number;
      confirmed: boolean;
      workspaceId: string;
    }>('/api/kg/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listOrchestrationRuns: () =>
    apiFetch<{ runs: OrchestrationRun[]; workspaceId: string }>('/api/orchestrate'),

  getOrchestrationRun: (id: string) =>
    apiFetch<{ run: OrchestrationRun; workspaceId: string }>(
      `/api/orchestrate/${encodeURIComponent(id)}`
    ),

  runOrchestration: (payload: {
    goal: string;
    language?: LanguageCode;
    useGemini?: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
    approvedStepKeys?: string[];
    persistVerifiedFindings?: boolean;
  }) =>
    apiFetch<{ run: OrchestrationRun; workspaceId: string }>('/api/orchestrate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateVideoPrompts: (payload: {
    topic: string;
    language?: LanguageCode;
    style?: VideoStyle;
    aspectRatio?: VideoAspectRatio;
    durationPerClip?: number;
    clipCount?: number;
    targetPlatform?: VideoPlatformSelection;
    preferLlm?: boolean;
    useModal?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      promptPackage: VideoPromptPackage;
      modalStatus?: ModalConfigStatus;
      usage: WorkspaceUsageSummary;
      workspaceId: string;
    }>('/api/video-prompts/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getModalConfig: () =>
    apiFetch<{
      ok: boolean;
      modalStatus: ModalConfigStatus;
      workspaceId: string;
    }>('/api/video-prompts/modal-config'),

  saveModalConfig: (payload: { endpointUrl: string; apiKey: string }) =>
    apiFetch<{
      ok: boolean;
      modalStatus: ModalConfigStatus;
      workspaceId: string;
    }>('/api/video-prompts/modal-config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearModalConfig: () =>
    apiFetch<{
      ok: boolean;
      modalStatus: ModalConfigStatus;
      workspaceId: string;
    }>('/api/video-prompts/modal-config', {
      method: 'DELETE',
    }),

  runModalVideoPrompts: (payload: {
    promptPackage: VideoPromptPackage;
    language?: LanguageCode;
  }) =>
    apiFetch<{
      ok: boolean;
      modalOutcome: ModalDispatchOutcome;
      modalStatus: ModalConfigStatus;
      fallbackReady: boolean;
      workspaceId: string;
    }>('/api/video-prompts/modal-run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  dispatchAutomationWebhook: (payload: {
    promptPackage: VideoPromptPackage;
    webhookUrl?: string;
    authHeaderName?: string;
    authHeaderValue?: string;
    language?: LanguageCode;
  }) =>
    apiFetch<AutomationWebhookDispatchResult & { workspaceId: string }>('/api/automation/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deliverResearchReport: (payload: {
    runId?: string;
    query?: string;
    language?: LanguageCode;
    saveToMasterBrain?: boolean;
    dispatchActivepieces?: boolean;
    webhookUrl?: string;
    preferLlm?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      agentRun: AgentRun;
      handoff: ResearchMasterBrainHandoff & { structuredReport: StructuredResearchReport };
      workspaceId: string;
    }>('/api/research/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEvolutionAudit: () =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      audit: ZenvoraEvolutionAudit;
    }>('/api/evolution/audit'),

  probeModelProvider: (provider: ModelProviderId) =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      probe: ModelProbeResult;
      providers: ModelProviderStatus[];
      audit: ZenvoraEvolutionAudit;
    }>('/api/models/probe', {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),

  getToolsStatus: () =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      tools: ToolStatusDescriptor[];
      contracts: AgentExecutionContractSummary[];
      timestamp: string;
    }>('/api/tools/status'),

  invokeTool: (payload: {
    toolId: ToolId;
    action: string;
    agentId?: AgentId;
    confirmed?: boolean;
    params?: Record<string, unknown>;
  }) =>
    apiFetch<{
      ok: boolean;
      requiresApproval?: boolean;
      record: ToolExecutionRecord;
      workspaceId: string;
    }>('/api/tools/invoke', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getExecutionAudit: (limit = 50, taskId?: string) =>
    apiFetch<{
      ok: boolean;
      workspaceId: string;
      logs: ToolAuditLogEntry[];
    }>(
      taskId
        ? `/api/execution/audit?limit=${encodeURIComponent(String(limit))}&taskId=${encodeURIComponent(taskId)}`
        : `/api/execution/audit?limit=${encodeURIComponent(String(limit))}`
    ),

  getVisionHealth: (probe = false) =>
    apiFetch<VisionHealthStatus>(
      probe ? '/api/vision/health?probe=true' : '/api/vision/health'
    ),

  testVisionConnection: async (payload?: {
    screenshotBase64?: string;
    mimeType?: 'image/png' | 'image/jpeg';
    timeoutMs?: number;
  }): Promise<
    VisionProbeResult & { visionHealth?: VisionHealthStatus; vision?: VisionHealthStatus }
  > => {
    const endpoint = '/api/vision/test';
    const hdrs = await buildRequestHeaders();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: hdrs.headers,
      body: JSON.stringify(payload ?? {}),
    });
    const parsed = await parseApiResponse(res, endpoint);
    if (parsed.isHtml || !parsed.data) {
      return {
        ok: false,
        configured: false,
        attempted: false,
        succeeded: false,
        model: 'gemini-4-hydrogen',
        fallbackModel: 'gemini-3.1-flash-lite',
        latencyMs: 0,
        code: parsed.isHtml ? 'HTML_RESPONSE' : 'INVALID_JSON',
        httpStatus: res.status,
        error: parsed.diagnosticError || `Vision test returned invalid response (HTTP ${res.status}).`,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      };
    }
    return parsed.data as unknown as VisionProbeResult & {
      visionHealth?: VisionHealthStatus;
      vision?: VisionHealthStatus;
    };
  },

  analyzeVisionImage: async (
    payload: {
      imageBase64: string;
      mimeType: SupportedVisionImageMimeType;
      fileName?: string;
      prompt?: string;
      timeoutMs?: number;
    },
    options?: {
      signal?: AbortSignal;
      clientTimeoutMs?: number;
    }
  ): Promise<VisionImageAnalysisResult & { visionHealth?: VisionHealthStatus }> => {
    const endpoint = '/api/vision/analyze';
    const clientTimeoutMs = options?.clientTimeoutMs ?? 26_000;
    const controller = new AbortController();
    let timedOutLocally = false;

    const onCallerAbort = () => controller.abort(options?.signal?.reason);
    if (options?.signal) {
      if (options.signal.aborted) {
        controller.abort(options.signal.reason);
      } else {
        options.signal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }

    const timer = setTimeout(() => {
      timedOutLocally = true;
      controller.abort();
    }, clientTimeoutMs);

    try {
      const firstHeaders = await buildRequestHeaders();
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: firstHeaders.headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (res.status === 401 && firstHeaders.hasBearer) {
        const retryHeaders = await buildRequestHeaders(undefined, undefined, true);
        if (retryHeaders.hasBearer) {
          res = await fetch(endpoint, {
            method: 'POST',
            headers: retryHeaders.headers,
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
        }
      }

      const parsed = await parseApiResponse(res, endpoint);
      if (parsed.isHtml || !parsed.data) {
        return {
          ok: false,
          configured: false,
          attempted: false,
          succeeded: false,
          model: 'gemini-4-hydrogen',
          fallbackModel: 'gemini-3.1-flash-lite',
          latencyMs: 0,
          retriesAttempted: 0,
          fileName: payload.fileName,
          mimeType: payload.mimeType,
          imageBytes: 0,
          code: parsed.isHtml ? 'HTML_RESPONSE' : 'INVALID_JSON',
          httpStatus: res.status,
          error:
            parsed.diagnosticError ||
            `Vision analysis endpoint returned invalid response (HTTP ${res.status}).`,
          retryable: true,
          timedOut: res.status === 504,
          checkedAt: new Date().toISOString(),
          secretExposed: false,
        };
      }

      return parsed.data as unknown as VisionImageAnalysisResult & {
        visionHealth?: VisionHealthStatus;
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        configured: true,
        attempted: true,
        succeeded: false,
        model: 'gemini-4-hydrogen',
        fallbackModel: 'gemini-3.1-flash-lite',
        latencyMs: 0,
        retriesAttempted: 0,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        imageBytes: 0,
        code: timedOutLocally ? 'VISION_TIMEOUT' : isAbort ? 'REQUEST_CANCELLED' : 'NETWORK_ERROR',
        httpStatus: timedOutLocally ? 504 : isAbort ? 499 : 0,
        error: timedOutLocally
          ? `Image analysis timed out after ${Math.round(clientTimeoutMs / 1000)}s. Click Retry to try again.`
          : isAbort
          ? 'Image analysis request was cancelled.'
          : err instanceof Error
          ? err.message
          : 'Network error during uploaded image analysis.',
        retryable: true,
        timedOut: timedOutLocally,
        checkedAt: new Date().toISOString(),
        secretExposed: false,
      };
    } finally {
      clearTimeout(timer);
      if (options?.signal) {
        options.signal.removeEventListener('abort', onCallerAbort);
      }
    }
  },

  runActionAgent: (payload: {
    goal: string;
    startUrl?: string;
    language?: LanguageCode;
    allowedDomains?: string[];
    blockedDomains?: string[];
    confirmed?: boolean;
    maxCycles?: number;
    conversationId?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      executionStatus: ActionAgentReport['executionStatus'];
      agentRun: AgentRun;
      actionReport: ActionAgentReport;
      screenshotsCount: number;
      extractedInfo?: ActionExtractedInfo;
      experienceBridge?: ActionExperienceBridgeSummary;
      persistedMemoryId?: string;
      persistedRagDocId?: string;
      visionCapability: ActionAgentReport['visionCapability'];
    }>('/api/action-agent/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateCartoonStory: (payload: {
    storyPrompt: string;
    language?: LanguageCode;
    style?: VideoStyle;
    renderEngine?: CartoonRenderEngine;
    aspectRatio?: VideoAspectRatio;
    resolution?: VideoResolution;
    bgMusicStyle?: CartoonBgmStyle;
    sceneCount?: number;
    durationPerScene?: number;
    preferLlm?: boolean;
    save?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      project: CartoonStoryProject;
      workspaceId: string;
    }>('/api/cartoon-studio/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  synthesizeCartoonSpeech: (payload: {
    text: string;
    language?: LanguageCode;
    voiceName?: GeminiVoiceName;
    styleHint?: string;
  }) =>
    apiFetch<CartoonTtsResult>('/api/cartoon-studio/tts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listCartoonProjects: () =>
    apiFetch<{
      ok: boolean;
      projects: CartoonStoryProjectSummary[];
      workspaceId: string;
    }>('/api/cartoon-studio/projects'),

  getCartoonProject: (id: string) =>
    apiFetch<{
      ok: boolean;
      project: CartoonStoryProject;
      workspaceId: string;
    }>(`/api/cartoon-studio/projects/${encodeURIComponent(id)}`),

  saveCartoonProject: (project: CartoonStoryProject) =>
    apiFetch<{
      ok: boolean;
      project: CartoonStoryProject;
      workspaceId: string;
    }>('/api/cartoon-studio/projects', {
      method: 'POST',
      body: JSON.stringify({ project }),
    }),

  deleteCartoonProject: (id: string) =>
    apiFetch<{
      ok: boolean;
      deleted: boolean;
      workspaceId: string;
    }>(`/api/cartoon-studio/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  exportCartoonMp4: (payload: {
    videoBase64: string;
    srtText?: string;
    filenameBase?: string;
  }) =>
    apiFetch<CartoonExportMp4Result>('/api/cartoon-studio/export-mp4', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getWanWorkerConfig: () =>
    apiFetch<{
      ok: boolean;
      workerStatus: WanWorkerConfigStatus;
      workspaceId: string;
    }>('/api/cartoon-studio/worker-config'),

  saveWanWorkerConfig: (payload: {
    workerUrl: string;
    token?: string;
    modelPreference?: 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b';
  }) =>
    apiFetch<{
      ok: boolean;
      workerStatus: WanWorkerConfigStatus;
      workspaceId: string;
    }>('/api/cartoon-studio/worker-config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearWanWorkerConfig: () =>
    apiFetch<{
      ok: boolean;
      workerStatus: WanWorkerConfigStatus;
      workspaceId: string;
    }>('/api/cartoon-studio/worker-config', {
      method: 'DELETE',
    }),

  probeWanWorker: () =>
    apiFetch<
      import('../shared/types').WanWorkerProbeResult & {
        workerStatus: WanWorkerConfigStatus;
        workspaceId: string;
      }
    >('/api/cartoon-studio/worker-probe', {
      method: 'POST',
    }),

  renderWanScenes: (payload: {
    project: CartoonStoryProject;
    sceneKeyframes?: Record<number, string>;
    negativePrompt?: string;
    seed?: number;
  }) =>
    apiFetch<{
      ok: boolean;
      wanOutcome: WanBatchRenderOutcome;
      workerStatus: WanWorkerConfigStatus;
      workspaceId: string;
    }>('/api/cartoon-studio/render-wan-scenes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getNextGenCatalog: () =>
    apiFetch<{
      ok: boolean;
      models: NextGenModelDescriptor[];
    }>('/api/next-gen/catalog'),

  executeNextGenTask: (payload: NextGenExecutionRequest) =>
    apiFetch<NextGenExecutionResponse>('/api/next-gen/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

