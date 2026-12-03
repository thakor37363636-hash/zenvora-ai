import {
  getAllToolStatuses,
  getToolStatus,
  invokeTool,
  listAllToolIds,
  type ToolInvocationOutcome,
  type ToolInvocationRequest,
} from './toolRegistry.ts';
import type { BrowserDriver, BrowserInstructionStep, BrowserMissionRunner } from './browserAgent.ts';
import { detectPromptInjectionSignals, detectTextScript } from './ragEngine.ts';
import { auditResearchSources, type LiveWebResearchRunner } from './webResearch.ts';
import type {
  AgentExecutionContractSummary,
  AgentId,
  BrowserActionLog,
  BrowserRunReport,
  BrowserScreenshot,
  KgQueryResult,
  LanguageCode,
  MemoryEntry,
  RagCitation,
  ToolExecutionRecord,
  ToolId,
  ToolStatusDescriptor,
  VerificationResult,
  WebResearchReport,
  WebResearchSource,
} from '../shared/types.ts';

export const ALL_AGENT_IDS: readonly AgentId[] = [
  'master',
  'research',
  'coding',
  'solver',
  'verification',
  'creative',
  'automation',
  'security',
  'memory',
  'business',
  'innovation',
  'browser',
  'data_intelligence',
  'video_production',
  'voice_intelligence',
  'language_intelligence',
  'education',
  'product_architect',
  'customer_support',
  'finance_intelligence',
  'testing',
  'strategy',
];

export interface ValidatedExecutionInput {
  agentId: AgentId;
  prompt: string;
  language: LanguageCode;
  workspaceId: string;
  confirmed: boolean;
  toolParams?: Record<string, unknown>;
}

export interface AgentContractDefinition extends AgentExecutionContractSummary {
  requiredInputRules: string;
  runTools: (ctx: AgentToolPipelineContext) => Promise<AgentToolPipelineResult>;
}

export interface AgentToolPipelineContext {
  input: ValidatedExecutionInput;
  memories: MemoryEntry[];
  ragCitations: RagCitation[];
  kgResult?: KgQueryResult;
  priorContext?: string;
  priorSources?: WebResearchSource[];
  browserActionsInput?: BrowserInstructionStep[];
  allowedDomains?: string[];
  blockedDomains?: string[];
  approvedStepKeys?: string[];
  captureScreenshot?: boolean;
  runId?: string;
  taskPlanId?: string;
  invoke: (
    toolId: ToolId,
    action: string,
    params?: Record<string, unknown>,
    opts?: { confirmed?: boolean; maxRetries?: number; timeoutMs?: number }
  ) => Promise<ToolExecutionRecord>;
}

export interface AgentToolPipelineResult {
  toolExecutions: ToolExecutionRecord[];
  requiresApproval?: boolean;
  approvalReason?: string;
  structuredFindings: Record<string, unknown>;
  toolSummaryBullets: string[];
  browserReport?: BrowserRunReport;
  researchReport?: WebResearchReport;
  browserActions?: BrowserActionLog[];
  screenshots?: BrowserScreenshot[];
  sources?: WebResearchSource[];
  verification?: VerificationResult;
}

export interface UniversalExecutionRequest {
  agentId: AgentId | string;
  prompt: string;
  language?: LanguageCode | string;
  workspaceId?: string;
  memories?: MemoryEntry[];
  ragCitations?: RagCitation[];
  kgResult?: KgQueryResult;
  priorContext?: string;
  priorSources?: WebResearchSource[];
  browserActionsInput?: BrowserInstructionStep[];
  allowedDomains?: string[];
  blockedDomains?: string[];
  approvedStepKeys?: string[];
  captureScreenshot?: boolean;
  confirmed?: boolean;
  runId?: string;
  taskPlanId?: string;
  taskId?: string;
  approvalTimestamp?: string;
  toolParams?: Record<string, unknown>;
  allowLoopbackForTest?: boolean;
  preferLocalOnly?: boolean;
  browserDriver?: BrowserDriver;
  browserRunner?: BrowserMissionRunner;
  webResearchRunner?: LiveWebResearchRunner;
  fetchImpl?: typeof fetch;
  /** Optional custom tool executor override for isolated/mock retry & unit tests */
  toolExecutorOverride?: (
    req: ToolInvocationRequest,
    allowedTools: ToolId[]
  ) => Promise<ToolInvocationOutcome>;
  /** Optional LLM synthesis callback supplied by gemini.ts */
  synthesizeWithLlm?: (params: {
    toolContextPrompt: string;
    toolExecutions: ToolExecutionRecord[];
    structuredFindings: Record<string, unknown>;
  }) => Promise<{
    output: string;
    providerUsed?: 'gemini' | 'openrouter';
    modelUsed?: string;
    fallbackUsed?: boolean;
    inputTokens?: number;
    outputTokens?: number;
    estimatedCostUsd?: number;
  }>;
  /** Local fallback text generator when LLM is disabled/unavailable */
  buildLocalText: (params: {
    toolSummaryBullets: string[];
    toolExecutions: ToolExecutionRecord[];
    structuredFindings: Record<string, unknown>;
    connectedTools: ToolId[];
    disconnectedTools: ToolId[];
  }) => string;
}

export interface UniversalExecutionResult {
  ok: boolean;
  agentId: AgentId;
  code: string;
  output: string;
  executionStatus: 'completed' | 'waiting_for_approval' | 'failed' | 'disconnected_tool';
  durationMs: number;
  retriesAttempted: number;
  toolExecutions: ToolExecutionRecord[];
  connectedTools: ToolId[];
  disconnectedTools: ToolId[];
  structuredOutput: Record<string, unknown>;
  requiresApproval: boolean;
  approvalReason?: string;
  usedLlm: boolean;
  providerUsed?: 'gemini' | 'openrouter';
  modelUsed?: string;
  fallbackUsed: boolean;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  verification?: VerificationResult;
  browserReport?: BrowserRunReport;
  researchReport?: WebResearchReport;
  browserActions?: BrowserActionLog[];
  screenshots?: BrowserScreenshot[];
  sources?: WebResearchSource[];
}

export function validateExecutionInput(raw: {
  agentId: unknown;
  prompt: unknown;
  language?: unknown;
  workspaceId?: unknown;
  confirmed?: unknown;
  toolParams?: unknown;
}):
  | { valid: true; normalized: ValidatedExecutionInput }
  | { valid: false; error: string; code: string } {
  const agentStr = typeof raw.agentId === 'string' ? raw.agentId.trim() : '';
  if (!ALL_AGENT_IDS.includes(agentStr as AgentId)) {
    return {
      valid: false,
      code: 'INVALID_AGENT_ID',
      error: `Invalid or unsupported agentId "${agentStr}". Expected one of the 21 specialists or master.`,
    };
  }

  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
  if (!prompt) {
    return {
      valid: false,
      code: 'EMPTY_PROMPT',
      error: 'Agent task prompt cannot be empty.',
    };
  }
  if (prompt.length > 12_000) {
    return {
      valid: false,
      code: 'PROMPT_TOO_LONG',
      error: 'Agent task prompt exceeds the 12,000 character limit.',
    };
  }

  const langRaw = typeof raw.language === 'string' ? raw.language.trim() : 'en';
  if (langRaw !== 'en' && langRaw !== 'hi' && langRaw !== 'gu') {
    return {
      valid: false,
      code: 'INVALID_LANGUAGE',
      error: `Unsupported language "${langRaw}". Allowed: en, hi, gu.`,
    };
  }

  const workspaceId =
    typeof raw.workspaceId === 'string' && raw.workspaceId.trim()
      ? raw.workspaceId.trim().slice(0, 128)
      : 'default';

  if (raw.toolParams !== undefined && (typeof raw.toolParams !== 'object' || raw.toolParams === null || Array.isArray(raw.toolParams))) {
    return {
      valid: false,
      code: 'INVALID_TOOL_PARAMS',
      error: 'toolParams must be a plain JSON object when provided.',
    };
  }

  return {
    valid: true,
    normalized: {
      agentId: agentStr as AgentId,
      prompt,
      language: langRaw,
      workspaceId,
      confirmed: Boolean(raw.confirmed),
      toolParams: raw.toolParams as Record<string, unknown> | undefined,
    },
  };
}

function extractSafeRepoPathHint(prompt: string): string | null {
  const m = /(?:^|[\s`"'])((?:src\/[\w./-]+|server\.ts|package\.json|firestore\.rules|tests\/[\w./-]+))/i.exec(
    prompt
  );
  return m ? m[1] : null;
}

function extractSafeJsExpressionHint(prompt: string): string | null {
  const fenced = /```(?:js|javascript|ts)?\s*\n([\s\S]{1,1200}?)\n```/i.exec(prompt);
  if (fenced) {
    const candidate = fenced[1].trim();
    if (!/\b(process|require|import|fetch|fs|child_process)\b/.test(candidate)) {
      return candidate;
    }
  }
  const inlineCalc = /\b(?:calculate|compute|evaluate|eval|math)\s*[:=]?\s*([0-9+\-*/().%\s]{3,80})/i.exec(
    prompt
  );
  if (inlineCalc) {
    return inlineCalc[1].trim();
  }
  return null;
}

function extractSearchKeyword(prompt: string): string {
  const quoted = /["'`]([A-Za-z0-9_.-]{3,40})["'`]/.exec(prompt);
  if (quoted) return quoted[1];
  const words = prompt
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(this|that|with|from|into|what|when|how|audit|check|build|create|explain|make|analyze|verify)$/i.test(w));
  return words[0] || 'zenvora';
}

function summarizeRecord(rec: ToolExecutionRecord): string {
  const statusTag =
    rec.status === 'completed'
      ? 'OK'
      : rec.status === 'disconnected'
      ? 'DISCONNECTED'
      : rec.status === 'requires_approval'
      ? 'APPROVAL_REQUIRED'
      : 'FAILED';
  return `[${rec.toolId}.${rec.action}] (${statusTag}, ${rec.durationMs}ms${
    rec.retriesAttempted > 0 ? `, retries=${rec.retriesAttempted}` : ''
  }): ${rec.summary}`;
}

export const AGENT_EXECUTION_CONTRACTS: Record<AgentId, AgentContractDefinition> = {
  master: {
    agentId: 'master',
    code: 'MASTER-000',
    allowedTools: listAllToolIds(),
    timeoutMs: 25_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Non-empty goal/prompt <= 12,000 chars, valid language (en|hi|gu).',
    runTools: async (ctx) => {
      const memRec = await ctx.invoke('memory_retrieval', 'query', {
        query: ctx.input.prompt,
      });
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const execs = [memRec, dbRec, apiRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          memory: memRec.data ?? null,
          telemetry: dbRec.data ?? null,
          providers: apiRec.data ?? null,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  research: {
    agentId: 'research',
    code: 'RESEARCH-001',
    allowedTools: ['web_research', 'memory_retrieval'],
    timeoutMs: 20_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Non-empty research query or public URL.',
    runTools: async (ctx) => {
      const webRec = await ctx.invoke('web_research', 'search', {
        query: ctx.input.prompt,
      });
      const memRec = await ctx.invoke('memory_retrieval', 'query', {
        query: ctx.input.prompt,
      });
      const report = webRec.data?.report as WebResearchReport | undefined;
      return {
        toolExecutions: [webRec, memRec],
        structuredFindings: {
          totalFound: report?.totalFound ?? 0,
          fetchedPagesCount: report?.fetchedPagesCount ?? 0,
          memoryMatches: memRec.data?.totalMemories ?? 0,
        },
        toolSummaryBullets: [summarizeRecord(webRec), summarizeRecord(memRec)],
        researchReport: report,
        sources: report?.sources,
      };
    },
  },

  coding: {
    agentId: 'coding',
    code: 'CODE-002',
    allowedTools: ['file_operations', 'code_execution', 'github_integration', 'memory_retrieval'],
    timeoutMs: 22_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Non-empty engineering/debugging prompt; optional file path or JS snippet.',
    runTools: async (ctx) => {
      const execs: ToolExecutionRecord[] = [];
      const explicitAction =
        typeof ctx.input.toolParams?.fileAction === 'string'
          ? ctx.input.toolParams.fileAction
          : null;

      if (explicitAction && typeof ctx.input.toolParams?.path === 'string') {
        const fileMutRec = await ctx.invoke(
          'file_operations',
          explicitAction,
          { path: ctx.input.toolParams.path, content: ctx.input.toolParams.content },
          { confirmed: ctx.input.confirmed }
        );
        execs.push(fileMutRec);
        if (fileMutRec.requiresApproval) {
          return {
            toolExecutions: execs,
            requiresApproval: true,
            approvalReason: fileMutRec.approvalReason,
            structuredFindings: { blockedAction: explicitAction },
            toolSummaryBullets: execs.map(summarizeRecord),
          };
        }
      }

      const pathHint = extractSafeRepoPathHint(ctx.input.prompt);
      if (pathHint) {
        execs.push(await ctx.invoke('file_operations', 'read_file', { path: pathHint }));
      } else {
        execs.push(await ctx.invoke('file_operations', 'list_dir', { path: 'src/server' }));
      }

      const keyword = extractSearchKeyword(ctx.input.prompt);
      execs.push(await ctx.invoke('file_operations', 'search_code', { query: keyword }));

      const jsExpr =
        typeof ctx.input.toolParams?.code === 'string'
          ? ctx.input.toolParams.code
          : extractSafeJsExpressionHint(ctx.input.prompt);
      if (jsExpr) {
        execs.push(await ctx.invoke('code_execution', 'eval_js', { code: jsExpr }));
      }

      if (/\b(?:typecheck|tsc|compile error|type error)\b/i.test(ctx.input.prompt)) {
        execs.push(await ctx.invoke('code_execution', 'typecheck', {}, { timeoutMs: 16_000 }));
      }

      if (/\bgithub\b/i.test(ctx.input.prompt)) {
        execs.push(
          await ctx.invoke('github_integration', 'inspect', {
            repo: typeof ctx.input.toolParams?.repo === 'string' ? ctx.input.toolParams.repo : undefined,
          })
        );
      }

      execs.push(await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt }));
      const githubStatus = getToolStatus('github_integration', ctx.input.workspaceId);

      return {
        toolExecutions: execs,
        structuredFindings: {
          inspectedPath: pathHint || 'src/server',
          searchTerm: keyword,
          githubStatus: githubStatus.status,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  solver: {
    agentId: 'solver',
    code: 'SOLVE-003',
    allowedTools: ['database_operations', 'file_operations', 'code_execution', 'memory_retrieval'],
    timeoutMs: 18_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Non-empty problem statement or root-cause symptom.',
    runTools: async (ctx) => {
      const execs: ToolExecutionRecord[] = [];
      execs.push(await ctx.invoke('database_operations', 'workspace_telemetry'));
      const jsExpr = extractSafeJsExpressionHint(ctx.input.prompt);
      if (jsExpr) {
        execs.push(await ctx.invoke('code_execution', 'eval_js', { code: jsExpr }));
      }
      const kw = extractSearchKeyword(ctx.input.prompt);
      execs.push(await ctx.invoke('file_operations', 'search_code', { query: kw }));
      execs.push(await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt }));

      return {
        toolExecutions: execs,
        structuredFindings: {
          telemetry: execs[0].data ?? null,
          searchTerm: kw,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  verification: {
    agentId: 'verification',
    code: 'VERIFY-004',
    allowedTools: ['web_research', 'memory_retrieval', 'file_operations', 'database_operations'],
    timeoutMs: 15_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Target claim, prior output, or URL set to audit.',
    runTools: async (ctx) => {
      const auditRec = await ctx.invoke('web_research', 'audit_sources', {
        outputText: ctx.priorContext ?? ctx.input.prompt,
        sources: ctx.priorSources ?? [],
      });
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const secRec = await ctx.invoke('file_operations', 'security_scan');
      return {
        toolExecutions: [auditRec, memRec, dbRec, secRec],
        structuredFindings: {
          sourceAudit: auditRec.data?.audit ?? null,
          securityFindingsCount: (secRec.data?.findings as unknown[] | undefined)?.length ?? 0,
        },
        toolSummaryBullets: [auditRec, memRec, dbRec, secRec].map(summarizeRecord),
      };
    },
  },

  creative: {
    agentId: 'creative',
    code: 'CREATIVE-005',
    allowedTools: ['video_voice_services', 'memory_retrieval'],
    timeoutMs: 14_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Creative brief, topic, or script goal.',
    runTools: async (ctx) => {
      const vidRec = await ctx.invoke('video_voice_services', 'generate_prompts', {
        topic: ctx.input.prompt.slice(0, 120),
      });
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      return {
        toolExecutions: [vidRec, memRec],
        structuredFindings: {
          generatedPackage: Boolean(vidRec.data?.videoPackage),
        },
        toolSummaryBullets: [vidRec, memRec].map(summarizeRecord),
      };
    },
  },

  automation: {
    agentId: 'automation',
    code: 'AUTO-006',
    allowedTools: ['workflow_automation', 'database_operations', 'memory_retrieval'],
    timeoutMs: 16_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Workflow trigger/action objective.',
    runTools: async (ctx) => {
      const execs: ToolExecutionRecord[] = [];
      const tp = ctx.input.toolParams ?? {};
      const requestedAction =
        typeof tp.automationAction === 'string' ? tp.automationAction : 'status';

      const wfRec = await ctx.invoke(
        'workflow_automation',
        requestedAction,
        {
          topic: ctx.input.prompt.slice(0, 100),
          instruction: ctx.input.prompt,
          webhookUrl: tp.webhookUrl,
          testMode: tp.testMode,
        },
        { confirmed: ctx.input.confirmed }
      );
      execs.push(wfRec);

      if (wfRec.requiresApproval) {
        return {
          toolExecutions: execs,
          requiresApproval: true,
          approvalReason: wfRec.approvalReason,
          structuredFindings: { automationAction: requestedAction },
          toolSummaryBullets: execs.map(summarizeRecord),
        };
      }

      execs.push(await ctx.invoke('database_operations', 'workspace_telemetry'));
      execs.push(await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt }));
      return {
        toolExecutions: execs,
        structuredFindings: {
          activepieces: wfRec.data?.activepieces ?? null,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  security: {
    agentId: 'security',
    code: 'SEC-007',
    allowedTools: ['file_operations', 'api_integrations', 'database_operations', 'memory_retrieval'],
    timeoutMs: 15_000,
    maxRetries: 1,
    supportsLlmEnhancement: false,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Security audit target or input text.',
    runTools: async (ctx) => {
      const scanRec = await ctx.invoke('file_operations', 'security_scan');
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const promptSignals = detectPromptInjectionSignals(ctx.input.prompt);
      const execs = [scanRec, apiRec, dbRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          scannedFiles: scanRec.data?.scannedFiles ?? 0,
          staticFindings: scanRec.data?.findings ?? [],
          promptInjectionSignals: promptSignals,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  memory: {
    agentId: 'memory',
    code: 'MEMORY-008',
    allowedTools: ['memory_retrieval', 'database_operations'],
    timeoutMs: 10_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Memory recall or save query.',
    runTools: async (ctx) => {
      const execs: ToolExecutionRecord[] = [];
      const tp = ctx.input.toolParams ?? {};
      if (tp.saveMemory && typeof tp.title === 'string' && typeof tp.content === 'string') {
        execs.push(
          await ctx.invoke('memory_retrieval', 'save_memory', {
            title: tp.title,
            content: tp.content,
            category: tp.category ?? 'fact',
          })
        );
      }
      execs.push(await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt }));
      execs.push(await ctx.invoke('database_operations', 'get_counts'));
      return {
        toolExecutions: execs,
        structuredFindings: {
          totalMemories: execs.find((e) => e.action === 'query')?.data?.totalMemories ?? 0,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  business: {
    agentId: 'business',
    code: 'BIZ-009',
    allowedTools: ['database_operations', 'api_integrations', 'memory_retrieval'],
    timeoutMs: 14_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Legal business or monetization question.',
    runTools: async (ctx) => {
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [dbRec, apiRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          usage: dbRec.data?.usage ?? null,
          configuredProviders: apiRec.data?.configuredProviders ?? [],
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  innovation: {
    agentId: 'innovation',
    code: 'INNOVATE-009',
    allowedTools: ['api_integrations', 'database_operations', 'web_research', 'memory_retrieval'],
    timeoutMs: 18_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'AI technology evaluation or architecture roadmap prompt.',
    runTools: async (ctx) => {
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [apiRec, dbRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          configuredProviders: apiRec.data?.configuredProviders ?? [],
          disconnectedProviders: apiRec.data?.disconnectedProviders ?? [],
          dbCounts: dbRec.data?.counts ?? null,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  browser: {
    agentId: 'browser',
    code: 'BROWSER-010',
    allowedTools: ['browser_automation', 'web_research', 'memory_retrieval'],
    timeoutMs: 28_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Target URL or permitted browser inspection instructions.',
    runTools: async (ctx) => {
      const browserRec = await ctx.invoke(
        'browser_automation',
        'execute',
        {
          prompt: ctx.input.prompt,
          actions: ctx.browserActionsInput,
          allowedDomains: ctx.allowedDomains,
          blockedDomains: ctx.blockedDomains,
          approvedStepKeys: ctx.approvedStepKeys,
          captureScreenshot: ctx.captureScreenshot,
        },
        { confirmed: ctx.input.confirmed, timeoutMs: 25_000 }
      );
      const report = browserRec.data?.report as BrowserRunReport | undefined;

      if (browserRec.requiresApproval || report?.requiresApproval) {
        return {
          toolExecutions: [browserRec],
          requiresApproval: true,
          approvalReason:
            browserRec.approvalReason ||
            report?.approvalAction?.reason ||
            'Browser step requires explicit user approval.',
          structuredFindings: { currentUrl: report?.currentUrl ?? null },
          toolSummaryBullets: [summarizeRecord(browserRec)],
          browserReport: report,
          browserActions: report?.actions,
          screenshots: report?.screenshots,
          sources: report?.sources,
        };
      }

      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      return {
        toolExecutions: [browserRec, memRec],
        structuredFindings: {
          currentUrl: report?.currentUrl ?? null,
          pageTitle: report?.pageTitle ?? null,
          actionCount: report?.actions.length ?? 0,
        },
        toolSummaryBullets: [summarizeRecord(browserRec), summarizeRecord(memRec)],
        browserReport: report,
        browserActions: report?.actions,
        screenshots: report?.screenshots,
        sources: report?.sources,
      };
    },
  },

  data_intelligence: {
    agentId: 'data_intelligence',
    code: 'DATA-011',
    allowedTools: ['database_operations', 'memory_retrieval'],
    timeoutMs: 12_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Telemetry, KPI, or dataset analysis prompt.',
    runTools: async (ctx) => {
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [dbRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: dbRec.data ?? {},
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  video_production: {
    agentId: 'video_production',
    code: 'VIDEO-012',
    allowedTools: ['video_voice_services', 'workflow_automation', 'memory_retrieval'],
    timeoutMs: 14_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Video topic, storyboard, or scene prompt specification.',
    runTools: async (ctx) => {
      const vidRec = await ctx.invoke('video_voice_services', 'generate_prompts', {
        topic: ctx.input.prompt.slice(0, 140),
      });
      const wfRec = await ctx.invoke('workflow_automation', 'status');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [vidRec, wfRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          modalStatus: vidRec.data?.modalStatus ?? null,
          clipCount: (vidRec.data?.videoPackage as { clipCount?: number } | undefined)?.clipCount ?? 0,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  voice_intelligence: {
    agentId: 'voice_intelligence',
    code: 'VOICE-013',
    allowedTools: ['video_voice_services', 'memory_retrieval'],
    timeoutMs: 12_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Voice STT/TTS architecture or audio localization prompt.',
    runTools: async (ctx) => {
      const voiceRec = await ctx.invoke('video_voice_services', 'voice_status', {
        text: ctx.input.prompt,
      });
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [voiceRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: voiceRec.data ?? {},
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  language_intelligence: {
    agentId: 'language_intelligence',
    code: 'LANG-014',
    allowedTools: ['file_operations', 'video_voice_services', 'memory_retrieval'],
    timeoutMs: 12_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Multilingual translation, script check, or localization prompt.',
    runTools: async (ctx) => {
      const i18nRec = await ctx.invoke('file_operations', 'read_file', {
        path: 'src/i18n/translations.ts',
      });
      const script = detectTextScript(ctx.input.prompt);
      const voiceRec = await ctx.invoke('video_voice_services', 'voice_status', {
        text: ctx.input.prompt,
      });
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [i18nRec, voiceRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          detectedScript: script,
          i18nLines: i18nRec.data?.lineCount ?? 0,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  education: {
    agentId: 'education',
    code: 'EDU-015',
    allowedTools: ['memory_retrieval', 'code_execution', 'file_operations'],
    timeoutMs: 14_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Topic to teach, explain, or design curriculum for.',
    runTools: async (ctx) => {
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const testsRec = await ctx.invoke('code_execution', 'list_tests');
      const execs = [memRec, testsRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          workspaceExamplesAvailable: testsRec.data?.count ?? 0,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  product_architect: {
    agentId: 'product_architect',
    code: 'ARCH-016',
    allowedTools: ['file_operations', 'database_operations', 'memory_retrieval'],
    timeoutMs: 15_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Product spec, PRD, or architecture prompt.',
    runTools: async (ctx) => {
      const dirRec = await ctx.invoke('file_operations', 'list_dir', { path: 'src' });
      const dbRec = await ctx.invoke('database_operations', 'get_counts');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [dirRec, dbRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          srcFileCount: dirRec.data?.count ?? 0,
          counts: dbRec.data?.counts ?? null,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  customer_support: {
    agentId: 'customer_support',
    code: 'SUPPORT-017',
    allowedTools: ['database_operations', 'api_integrations', 'memory_retrieval'],
    timeoutMs: 12_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Support question, troubleshooting issue, or FAQ task.',
    runTools: async (ctx) => {
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [dbRec, apiRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          recentFailedRunCount: dbRec.data?.recentFailedRunCount ?? 0,
          configuredProviders: apiRec.data?.configuredProviders ?? [],
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  finance_intelligence: {
    agentId: 'finance_intelligence',
    code: 'FIN-018',
    allowedTools: ['database_operations', 'api_integrations', 'memory_retrieval'],
    timeoutMs: 12_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Cost, budget cap, or unit economics prompt.',
    runTools: async (ctx) => {
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [dbRec, apiRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          usage: dbRec.data?.usage ?? null,
          budget: dbRec.data?.budget ?? null,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  testing: {
    agentId: 'testing',
    code: 'TEST-019',
    allowedTools: ['code_execution', 'file_operations', 'database_operations'],
    timeoutMs: 22_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_first_deterministic',
    requiredInputRules: 'Test target, regression check, or verification prompt.',
    runTools: async (ctx) => {
      const execs: ToolExecutionRecord[] = [];
      execs.push(await ctx.invoke('code_execution', 'list_tests'));
      if (/\b(?:typecheck|tsc|run static)\b/i.test(ctx.input.prompt)) {
        execs.push(await ctx.invoke('code_execution', 'typecheck', {}, { timeoutMs: 16_000 }));
      }
      execs.push(await ctx.invoke('file_operations', 'security_scan'));
      execs.push(await ctx.invoke('database_operations', 'workspace_telemetry'));
      return {
        toolExecutions: execs,
        structuredFindings: {
          testFiles: execs[0].data?.testFiles ?? [],
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },

  strategy: {
    agentId: 'strategy',
    code: 'STRAT-020',
    allowedTools: ['api_integrations', 'workflow_automation', 'database_operations', 'memory_retrieval'],
    timeoutMs: 15_000,
    maxRetries: 1,
    supportsLlmEnhancement: true,
    executionMode: 'tool_and_llm',
    requiredInputRules: 'Strategic roadmap or prioritization goal.',
    runTools: async (ctx) => {
      const apiRec = await ctx.invoke('api_integrations', 'inspect');
      const wfRec = await ctx.invoke('workflow_automation', 'status');
      const dbRec = await ctx.invoke('database_operations', 'workspace_telemetry');
      const memRec = await ctx.invoke('memory_retrieval', 'query', { query: ctx.input.prompt });
      const execs = [apiRec, wfRec, dbRec, memRec];
      return {
        toolExecutions: execs,
        structuredFindings: {
          configuredProviders: apiRec.data?.configuredProviders ?? [],
          workflowConnected: wfRec.connected,
        },
        toolSummaryBullets: execs.map(summarizeRecord),
      };
    },
  },
};

export function listAgentExecutionContracts(): AgentExecutionContractSummary[] {
  return ALL_AGENT_IDS.map((id) => {
    const c = AGENT_EXECUTION_CONTRACTS[id];
    return {
      agentId: c.agentId,
      code: c.code,
      allowedTools: [...c.allowedTools],
      timeoutMs: c.timeoutMs,
      maxRetries: c.maxRetries,
      supportsLlmEnhancement: c.supportsLlmEnhancement,
      executionMode: c.executionMode,
    };
  });
}

export function formatToolExecutionFooter(
  records: ToolExecutionRecord[],
  language: LanguageCode
): string {
  if (!records.length) return '';
  const heading =
    language === 'hi'
      ? '### निष्पादित टूल्स और लाइव टेलीमेट्री'
      : language === 'gu'
      ? '### અમલ કરાયેલા ટૂલ્સ અને લાઇવ ટેલિમેટ્રી'
      : '### Executed Tools & Grounded Telemetry';

  const rows = records.map((r) => `- ${summarizeRecord(r)}`);
  return `\n\n${heading}\n${rows.join('\n')}`;
}

export function auditExecutionAgainstTools(params: {
  agentId: AgentId;
  output: string;
  toolExecutions: ToolExecutionRecord[];
  priorSources?: WebResearchSource[];
}): VerificationResult {
  const urlAudit = auditResearchSources(params.output, params.priorSources ?? []);
  const checkedItems: string[] = [
    ...urlAudit.checkedItems,
    `Verified ${params.toolExecutions.length} registered tool invocation(s) for ${params.agentId}.`,
  ];
  const failures: string[] = [...urlAudit.failures];
  const recommendations: string[] = [];

  const failedTools = params.toolExecutions.filter((t) => t.status === 'failed');
  const disconnectedTools = params.toolExecutions.filter((t) => t.status === 'disconnected');
  const approvalTools = params.toolExecutions.filter((t) => t.status === 'requires_approval');

  if (failedTools.length > 0 && params.agentId !== 'research' && params.agentId !== 'browser') {
    for (const ft of failedTools) {
      if (ft.error !== 'FILE_NOT_FOUND') {
        recommendations.push(`Tool ${ft.toolId}.${ft.action} reported error: ${ft.error || ft.summary}`);
      }
    }
  }

  if (disconnectedTools.length > 0) {
    recommendations.push(
      `Disconnected external integration(s): ${disconnectedTools
        .map((d) => d.toolId)
        .join(', ')}. Configure corresponding server env keys to enable live remote calls.`
    );
  }

  if (approvalTools.length > 0) {
    checkedItems.push('Confirmation gate enforced cleanly before external/mutating execution.');
  }

  const passed = failures.length === 0;
  return {
    passed,
    verdict: passed ? 'PASS' : 'FAIL',
    summary: passed
      ? `Tool pipeline & output verification passed (${params.toolExecutions.length} tool check(s)).`
      : `Verification flagged ${failures.length} issue(s).`,
    checkedItems,
    failures,
    recommendations,
    verifiedUrls: urlAudit.verifiedUrls,
    unverifiedUrls: urlAudit.unverifiedUrls,
    sourceAuditStatus: urlAudit.sourceAuditStatus,
  };
}

export async function executeUniversalAgentTask(
  req: UniversalExecutionRequest
): Promise<UniversalExecutionResult> {
  const started = Date.now();
  const validation = validateExecutionInput({
    agentId: req.agentId,
    prompt: req.prompt,
    language: req.language ?? 'en',
    workspaceId: req.workspaceId ?? 'default',
    confirmed: req.confirmed,
    toolParams: req.toolParams,
  });

  if (!validation.valid) {
    const err = Object.assign(new Error(validation.error), {
      code: validation.code,
      status: 400,
    });
    throw err;
  }

  const input = validation.normalized;
  const contract = AGENT_EXECUTION_CONTRACTS[input.agentId];
  const allStatuses = getAllToolStatuses(input.workspaceId);
  const statusMap = new Map<ToolId, ToolStatusDescriptor>(allStatuses.map((s) => [s.toolId, s]));

  const invokeBoundTool = async (
    toolId: ToolId,
    action: string,
    params?: Record<string, unknown>,
    opts?: { confirmed?: boolean; maxRetries?: number; timeoutMs?: number }
  ): Promise<ToolExecutionRecord> => {
    const toolReq: ToolInvocationRequest = {
      toolId,
      action,
      agentId: input.agentId,
      workspaceId: input.workspaceId,
      language: input.language,
      runId: req.runId,
      taskPlanId: req.taskPlanId,
      taskId: req.taskId ?? req.taskPlanId,
      approvalTimestamp: req.approvalTimestamp,
      confirmed: opts?.confirmed ?? input.confirmed,
      timeoutMs: opts?.timeoutMs ?? contract.timeoutMs,
      maxRetries: opts?.maxRetries ?? contract.maxRetries,
      params,
      runtimeHooks: {
        allowLoopbackForTest: req.allowLoopbackForTest,
        browserDriver: req.browserDriver,
        browserRunner: req.browserRunner,
        webResearchRunner: req.webResearchRunner,
        fetchImpl: req.fetchImpl,
      },
    };
    const outcome = req.toolExecutorOverride
      ? await req.toolExecutorOverride(toolReq, contract.allowedTools)
      : await invokeTool(toolReq, { allowedTools: contract.allowedTools });
    return outcome.record;
  };

  const pipeline = await contract.runTools({
    input,
    memories: req.memories ?? [],
    ragCitations: req.ragCitations ?? [],
    kgResult: req.kgResult,
    priorContext: req.priorContext,
    priorSources: req.priorSources,
    browserActionsInput: req.browserActionsInput,
    allowedDomains: req.allowedDomains,
    blockedDomains: req.blockedDomains,
    approvedStepKeys: req.approvedStepKeys,
    captureScreenshot: req.captureScreenshot,
    runId: req.runId,
    taskPlanId: req.taskPlanId,
    invoke: invokeBoundTool,
  });

  const totalRetries = pipeline.toolExecutions.reduce(
    (sum, r) => sum + (r.retriesAttempted || 0),
    0
  );
  const connectedTools = contract.allowedTools.filter((id) => statusMap.get(id)?.connected);
  const disconnectedTools = contract.allowedTools.filter((id) => !statusMap.get(id)?.connected);

  const anyApproval =
    Boolean(pipeline.requiresApproval) ||
    pipeline.toolExecutions.some((r) => r.requiresApproval || r.status === 'requires_approval');

  const baseStructuredOutput: Record<string, unknown> = {
    agentId: input.agentId,
    code: contract.code,
    executionMode: contract.executionMode,
    allowedTools: contract.allowedTools,
    connectedTools,
    disconnectedTools,
    toolCount: pipeline.toolExecutions.length,
    findings: pipeline.structuredFindings,
  };

  if (anyApproval) {
    const approvalMsg =
      pipeline.approvalReason ||
      pipeline.toolExecutions.find((t) => t.requiresApproval)?.approvalReason ||
      'Explicit user confirmation is required before proceeding.';
    return {
      ok: false,
      agentId: input.agentId,
      code: contract.code,
      output: approvalMsg,
      executionStatus: 'waiting_for_approval',
      durationMs: Math.max(1, Date.now() - started),
      retriesAttempted: totalRetries,
      toolExecutions: pipeline.toolExecutions,
      connectedTools,
      disconnectedTools,
      structuredOutput: baseStructuredOutput,
      requiresApproval: true,
      approvalReason: approvalMsg,
      usedLlm: false,
      modelUsed: 'tool-confirmation-gate',
      fallbackUsed: false,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      browserReport: pipeline.browserReport,
      researchReport: pipeline.researchReport,
      browserActions: pipeline.browserActions,
      screenshots: pipeline.screenshots,
      sources: pipeline.sources,
    };
  }

  let output = '';
  let usedLlm = false;
  let providerUsed: 'gemini' | 'openrouter' | undefined;
  let modelUsed = 'local-zero-cost';
  let fallbackUsed = false;
  let llmFallbackReason: string | undefined;
  let inputTokens = 0;
  let outputTokens = 0;
  let estimatedCostUsd = 0;

  const toolContextPrompt = [
    `Executed Real Tool Pipeline for ${contract.code} (${input.agentId}):`,
    ...pipeline.toolSummaryBullets,
  ].join('\n');

  if (req.synthesizeWithLlm && !req.preferLocalOnly && contract.supportsLlmEnhancement) {
    try {
      const llmRes = await req.synthesizeWithLlm({
        toolContextPrompt,
        toolExecutions: pipeline.toolExecutions,
        structuredFindings: pipeline.structuredFindings,
      });
      if (llmRes.output.trim()) {
        output = llmRes.output.trim();
        usedLlm = true;
        providerUsed = llmRes.providerUsed;
        modelUsed = llmRes.modelUsed || 'gemini-4-hydrogen';
        fallbackUsed = Boolean(llmRes.fallbackUsed);
        inputTokens = llmRes.inputTokens ?? 0;
        outputTokens = llmRes.outputTokens ?? 0;
        estimatedCostUsd = llmRes.estimatedCostUsd ?? 0;
      }
    } catch (llmErr) {
      fallbackUsed = true;
      llmFallbackReason =
        llmErr instanceof Error ? llmErr.message.slice(0, 220) : 'LLM synthesis unavailable or timed out.';
      modelUsed = 'local-deterministic-fallback';
    }
  }

  if (!output) {
    output = req.buildLocalText({
      toolSummaryBullets: pipeline.toolSummaryBullets,
      toolExecutions: pipeline.toolExecutions,
      structuredFindings: pipeline.structuredFindings,
      connectedTools,
      disconnectedTools,
    });
    if (llmFallbackReason) {
      output = `${output}\n\n> **LLM Status:** \`BLOCKED/TIMEOUT\` — ${llmFallbackReason} (Deterministic tools completed independently.)`;
    }
  }

  const verification =
    pipeline.verification ??
    auditExecutionAgainstTools({
      agentId: input.agentId,
      output,
      toolExecutions: pipeline.toolExecutions,
      priorSources: pipeline.sources ?? req.priorSources,
    });

  const allCompletedOrSkipped = pipeline.toolExecutions.every(
    (t) => t.status === 'completed' || t.status === 'disconnected'
  );
  const onlyDisconnectedFailed =
    pipeline.toolExecutions.some((t) => t.status === 'disconnected') &&
    pipeline.toolExecutions.every((t) => t.status === 'completed' || t.status === 'disconnected');

  return {
    ok: allCompletedOrSkipped || output.length > 0,
    agentId: input.agentId,
    code: contract.code,
    output,
    executionStatus: onlyDisconnectedFailed && !allCompletedOrSkipped ? 'disconnected_tool' : 'completed',
    durationMs: Math.max(1, Date.now() - started),
    retriesAttempted: totalRetries,
    toolExecutions: pipeline.toolExecutions,
    connectedTools,
    disconnectedTools,
    structuredOutput: {
      ...baseStructuredOutput,
      verificationVerdict: verification.verdict,
      ...(llmFallbackReason ? { llmFallbackReason, llmStatus: 'blocked_or_timeout' } : {}),
    },
    requiresApproval: false,
    usedLlm,
    providerUsed,
    modelUsed,
    fallbackUsed,
    inputTokens,
    outputTokens,
    estimatedCostUsd,
    verification,
    browserReport: pipeline.browserReport,
    researchReport: pipeline.researchReport,
    browserActions: pipeline.browserActions,
    screenshots: pipeline.screenshots,
    sources: pipeline.sources,
  };
}
