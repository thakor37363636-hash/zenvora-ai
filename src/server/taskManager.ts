import {
  createAutonomousTask,
  createMemory,
  createTaskApproval,
  decideTaskApproval,
  getAutonomousTask,
  listAutonomousTasks,
  listMemories,
  queryKnowledgeGraph,
  queryRagHybrid,
  updateAutonomousTask,
} from './db.ts';
import type { BrowserDriver, BrowserInstructionStep, BrowserMissionRunner } from './browserAgent.ts';
import {
  buildDeterministicSourceVerification,
  buildLocalizedLocalFallbackReply,
  formatGeminiError,
  generateMasterBrainPlan,
  inspectGeminiError,
  runLocalFirstSpecialistFallback,
  runLocalFirstVerificationAudit,
  runSpecialistAgent,
} from './gemini.ts';
import { generateVideoPromptPackage } from './videoPromptService.ts';
import { extractExplicitUrls, performLiveWebResearch, type LiveWebResearchRunner } from './webResearch.ts';
import type {
  AgentId,
  AutonomousTask,
  AutonomousTaskStatus,
  AutonomousTaskStep,
  BrowserActionLog,
  BrowserScreenshot,
  LanguageCode,
  SpecialistAgentId,
  TaskAuditEntry,
  TaskDispatchAgentId,
  TaskRuntimeOptions,
  VerificationResult,
  WebResearchSource,
} from '../shared/types.ts';

export interface StartAutonomousTaskOptions {
  userId: string;
  instruction: string;
  language?: LanguageCode;
  agent?: TaskDispatchAgentId;
  customTaskId?: string;
  browserActions?: BrowserInstructionStep[];
  allowedDomains?: string[];
  blockedDomains?: string[];
  captureScreenshot?: boolean;
  waitForCompletion?: boolean;
  timeoutMs?: number;
  maxStepRetries?: number;
  learnFromHistory?: boolean;
  allowLoopbackForTest?: boolean;
  browserDriver?: BrowserDriver;
  browserRunner?: BrowserMissionRunner;
  webResearchRunner?: LiveWebResearchRunner;
  synthesizeRunner?: (prompt: string, systemInstruction: string) => Promise<string>;
}

export interface TaskRuntimeConfig {
  browserActions?: BrowserInstructionStep[];
  allowedDomains?: string[];
  blockedDomains?: string[];
  captureScreenshot?: boolean;
  approvedStepKeys: string[];
  timeoutMs: number;
  maxStepRetries: number;
  learnFromHistory: boolean;
  allowLoopbackForTest?: boolean;
  browserDriver?: BrowserDriver;
  browserRunner?: BrowserMissionRunner;
  webResearchRunner?: LiveWebResearchRunner;
  synthesizeRunner?: (prompt: string, systemInstruction: string) => Promise<string>;
}

const activeControllers = new Map<string, AbortController>();
const runtimeConfigs = new Map<string, TaskRuntimeConfig>();
const activeExecutions = new Map<string, Promise<AutonomousTask>>();
const pausedTasks = new Set<string>();

export function getActiveAutonomousTaskIds(): string[] {
  return Array.from(activeControllers.keys());
}

const MAX_DOMAIN_LIST_ITEMS = 25;
const VALID_DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const RESERVED_LOCAL_DOMAINS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
]);

export function validateAndNormalizeDomainList(
  raw: unknown,
  fieldName: 'allowedDomains' | 'blockedDomains'
): { ok: true; domains?: string[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, domains: undefined };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: `${fieldName} must be an array of hostnames.` };
  }
  if (raw.length > MAX_DOMAIN_LIST_ITEMS) {
    return {
      ok: false,
      error: `${fieldName} exceeds maximum limit of ${MAX_DOMAIN_LIST_ITEMS} domains.`,
    };
  }

  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (typeof item !== 'string') {
      return { ok: false, error: `${fieldName} entries must be non-empty strings.` };
    }
    const clean = item.trim().toLowerCase().replace(/\.+$/, '');
    if (!clean) {
      return { ok: false, error: `${fieldName} cannot contain blank entries.` };
    }
    if (
      clean.includes('://') ||
      clean.includes('/') ||
      clean.includes('?') ||
      clean.includes('#') ||
      clean.includes(':') ||
      clean.includes('@') ||
      clean.includes('*') ||
      /\s/.test(clean)
    ) {
      return {
        ok: false,
        error: `Invalid domain "${item}" in ${fieldName}: enter bare hostnames only (e.g., example.com), without schemes, paths, ports, or wildcards.`,
      };
    }
    if (
      RESERVED_LOCAL_DOMAINS.has(clean) ||
      clean.endsWith('.local') ||
      clean.endsWith('.internal') ||
      clean.endsWith('.localhost') ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean)
    ) {
      return {
        ok: false,
        error: `Domain "${item}" in ${fieldName} is a local, internal, or numeric IP host and is not allowed.`,
      };
    }
    if (!VALID_DOMAIN_REGEX.test(clean)) {
      return {
        ok: false,
        error: `Invalid hostname "${item}" in ${fieldName}.`,
      };
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }

  return { ok: true, domains: normalized.length > 0 ? normalized : undefined };
}

export function validateDomainPolicyInputs(
  rawAllowed: unknown,
  rawBlocked: unknown
):
  | { ok: true; allowedDomains?: string[]; blockedDomains?: string[] }
  | { ok: false; error: string } {
  const allowedCheck = validateAndNormalizeDomainList(rawAllowed, 'allowedDomains');
  if (!allowedCheck.ok) return allowedCheck;

  const blockedCheck = validateAndNormalizeDomainList(rawBlocked, 'blockedDomains');
  if (!blockedCheck.ok) return blockedCheck;

  if (allowedCheck.domains && blockedCheck.domains) {
    const blockedSet = new Set(blockedCheck.domains);
    const conflict = allowedCheck.domains.find((d) => blockedSet.has(d));
    if (conflict) {
      return {
        ok: false,
        error: `Domain "${conflict}" cannot be in both allowedDomains and blockedDomains.`,
      };
    }
  }

  return {
    ok: true,
    allowedDomains: allowedCheck.domains,
    blockedDomains: blockedCheck.domains,
  };
}

function toPersistedRuntimeOptions(cfg: TaskRuntimeConfig): TaskRuntimeOptions {
  return {
    ...(cfg.allowedDomains?.length ? { allowedDomains: cfg.allowedDomains } : {}),
    ...(cfg.blockedDomains?.length ? { blockedDomains: cfg.blockedDomains } : {}),
    captureScreenshot: Boolean(cfg.captureScreenshot),
    timeoutMs: cfg.timeoutMs,
    maxStepRetries: cfg.maxStepRetries,
    learnFromHistory: cfg.learnFromHistory,
    ...(cfg.approvedStepKeys.length ? { approvedStepKeys: cfg.approvedStepKeys } : {}),
  };
}

function hydrateTaskRuntimeConfig(task: AutonomousTask): TaskRuntimeConfig {
  const inMemory = runtimeConfigs.get(task.task_id);
  if (inMemory) return inMemory;
  const persisted = task.runtimeOptions;
  const hydrated: TaskRuntimeConfig = {
    allowedDomains: persisted?.allowedDomains,
    blockedDomains: persisted?.blockedDomains,
    captureScreenshot: persisted?.captureScreenshot,
    approvedStepKeys: persisted?.approvedStepKeys ? [...persisted.approvedStepKeys] : [],
    timeoutMs: Math.min(90_000, Math.max(2_000, persisted?.timeoutMs ?? 45_000)),
    maxStepRetries: Math.min(2, Math.max(0, persisted?.maxStepRetries ?? 1)),
    learnFromHistory: persisted?.learnFromHistory ?? true,
  };
  runtimeConfigs.set(task.task_id, hydrated);
  return hydrated;
}

export function clearInMemoryTaskRuntimeCache(taskId?: string): void {
  if (taskId) {
    runtimeConfigs.delete(taskId);
  } else {
    runtimeConfigs.clear();
  }
}

function makeTaskId(prefix = 'task'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function appendAudit(
  existing: TaskAuditEntry[],
  event: string,
  detail: string
): TaskAuditEntry[] {
  return [
    ...existing,
    {
      timestamp: new Date().toISOString(),
      event,
      detail,
    },
  ].slice(-80);
}

function detectBrowserIntent(
  instruction: string,
  agent: TaskDispatchAgentId,
  browserActions?: BrowserInstructionStep[]
): boolean {
  if (agent === 'browser' || (browserActions && browserActions.length > 0)) return true;
  if (extractExplicitUrls(instruction).length > 0) return true;
  if (agent !== 'master') return false;
  return /\b(open\s+(?:the\s+)?(?:site|website|page|url|link)|browse|navigate\s+to|click\s+(?:on|the)|fill\s+(?:in|the)|submit\s+(?:the\s+)?form|screenshot|extract\s+page)\b|વેબસાઇટ|બ્રાઉઝ|ખોલો|ક્લિક|वेबसाइट|ब्राउज़|खोलें|क्लिक/i.test(
    instruction
  );
}

function detectCodingIntent(instruction: string, agent: TaskDispatchAgentId): boolean {
  if (agent === 'coding') return true;
  if (agent !== 'master') return false;
  return /\b(code|typescript|javascript|python|sql|api|endpoint|bug|refactor|component|function)\b/i.test(
    instruction
  );
}

function detectResearchIntent(instruction: string, agent: TaskDispatchAgentId): boolean {
  if (agent === 'research') return true;
  if (agent !== 'master') return false;
  return /\b(research|search|latest|news|compare|verify\s+facts|find\s+out|overview)\b|શોધો|સંશોધન|खोज|अनुसंधान/i.test(
    instruction
  );
}

function detectVideoIntent(agent: TaskDispatchAgentId): boolean {
  return agent === 'video';
}

function localizedSpecialistStepTitle(agent: SpecialistAgentId, language: LanguageCode): string {
  if (agent === 'innovation') {
    return language === 'hi'
      ? 'नवाचार तकनीक विश्लेषण (INNOVATE-009)'
      : language === 'gu'
      ? 'ઇનોવેશન ટેક્નોલોજી વિશ્લેષણ (INNOVATE-009)'
      : 'AI Innovation Radar (INNOVATE-009)';
  }
  if (agent === 'security') {
    return language === 'hi'
      ? 'सुरक्षा एवं जोखिम ऑडिट'
      : language === 'gu'
      ? 'સુરક્ષા અને જોખમ ઓડિટ'
      : 'Security & Risk Audit';
  }
  if (agent === 'automation') {
    return language === 'hi'
      ? 'ऑटोमेशन वर्कफ़्लो योजना'
      : language === 'gu'
      ? 'ઓટોમેશન વર્કફ્લો આયોજન'
      : 'Automation Workflow Blueprint';
  }
  if (agent === 'creative') {
    return language === 'hi'
      ? 'क्रिएटिव स्क्रिप्ट एवं कॉन्सेप्ट'
      : language === 'gu'
      ? 'ક્રિએટિવ સ્ક્રિપ્ટ અને કોન્સેપ્ટ'
      : 'Creative Script & Concept';
  }
  if (agent === 'business') {
    return language === 'hi'
      ? 'वैध व्यवसाय एवं आय रणनीति'
      : language === 'gu'
      ? 'કાયદેસર બિઝનેસ અને આવક વ્યૂહરચના'
      : 'Legal Business & Revenue Plan';
  }
  if (agent === 'data_intelligence') {
    return language === 'hi'
      ? 'डेटा इंटेलिजेंस और मेट्रिक्स योजना'
      : language === 'gu'
      ? 'ડેટા ઇન્ટેલિજન્સ અને મેટ્રિક્સ પ્લાન'
      : 'Data Intelligence & Metrics Plan';
  }
  if (agent === 'video_production') {
    return language === 'hi'
      ? 'वीडियो प्रोडक्शन और स्टोरीबोर्ड'
      : language === 'gu'
      ? 'વિડિયો પ્રોડક્શન અને સ્ટોરીબોર્ડ'
      : 'Video Production & Scene Prompts';
  }
  if (agent === 'voice_intelligence') {
    return language === 'hi'
      ? 'वॉइस इंटेलिजेंस और STT/TTS योजना'
      : language === 'gu'
      ? 'વોઇસ ઇન્ટેલિજન્સ અને STT/TTS પ્લાન'
      : 'Voice Intelligence & STT/TTS Plan';
  }
  if (agent === 'language_intelligence') {
    return language === 'hi'
      ? 'भाषा इंटेलिजेंस एवं स्थानीयकरण'
      : language === 'gu'
      ? 'ભાષા ઇન્ટેલિજન્સ અને લોકલાઇઝેશન'
      : 'Language Intelligence & Localization';
  }
  if (agent === 'education') {
    return language === 'hi'
      ? 'शिक्षण एवं अभ्यास रोडमैप'
      : language === 'gu'
      ? 'શિક્ષણ અને અભ્યાસ રોડમેપ'
      : 'Education & Learning Roadmap';
  }
  if (agent === 'product_architect') {
    return language === 'hi'
      ? 'प्रोडक्ट आर्किटेक्चर और PRD'
      : language === 'gu'
      ? 'પ્રોડક્ટ આર્કિટેક્ચર અને PRD'
      : 'Product Architecture & PRD';
  }
  if (agent === 'customer_support') {
    return language === 'hi'
      ? 'ग्राहक सहायता और निवारण'
      : language === 'gu'
      ? 'ગ્રાહક સપોર્ટ અને નિવારણ'
      : 'Customer Support & Triage';
  }
  if (agent === 'finance_intelligence') {
    return language === 'hi'
      ? 'वित्तीय और $0 बजट विश्लेषण'
      : language === 'gu'
      ? 'નાણાકીય અને $0 બજેટ વિશ્લેષણ'
      : 'Finance & Zero-Budget Audit';
  }
  if (agent === 'testing') {
    return language === 'hi'
      ? 'परीक्षण एवं QA सत्यापन'
      : language === 'gu'
      ? 'ટેસ્ટિંગ અને QA ચકાસણી'
      : 'Testing & QA Verification Plan';
  }
  if (agent === 'strategy') {
    return language === 'hi'
      ? 'रणनीतिक प्राथमिकता और रोडमैप'
      : language === 'gu'
      ? 'વ્યૂહાત્મક પ્રાથમિકતા અને રોડમેપ'
      : 'Strategic Priority Roadmap';
  }
  return language === 'hi'
    ? 'समस्या विश्लेषण और समाधान'
    : language === 'gu'
    ? 'સમસ્યા વિશ્લેષણ અને ઉકેલ'
    : 'Analyze & Solve Instruction';
}

export async function buildStructuredTaskSteps(params: {
  instruction: string;
  language: LanguageCode;
  agent: TaskDispatchAgentId;
  userId: string;
  browserActions?: BrowserInstructionStep[];
  useLlmPlanner?: boolean;
}): Promise<AutonomousTaskStep[]> {
  const { instruction, language, agent, browserActions } = params;
  const wantsBrowser = detectBrowserIntent(instruction, agent, browserActions);
  const wantsCoding = detectCodingIntent(instruction, agent);
  const wantsResearch = detectResearchIntent(instruction, agent);
  const wantsVideo = detectVideoIntent(agent);

  if (params.useLlmPlanner && !wantsBrowser && !wantsVideo) {
    try {
      const memories = listMemories(params.userId);
      const ragCitations = queryRagHybrid({
        workspaceId: params.userId,
        query: instruction,
        topK: 4,
      });
      const kgResult = queryKnowledgeGraph({
        workspaceId: params.userId,
        query: instruction,
        topK: 4,
      });
      const plan = await generateMasterBrainPlan({
        goal: instruction,
        language,
        conversationId: 'task_manager',
        memories,
        ragCitations,
        kgResult,
      });
      if (plan.steps.length > 0) {
        return plan.steps.map((s) => ({
          id: s.id,
          stepNumber: s.stepNumber,
          agent: s.agent,
          module:
            s.agent === 'memory'
              ? 'memory'
              : s.agent === 'verification'
              ? 'verifier'
              : s.agent === 'browser'
              ? 'hands'
              : s.agent === 'research'
              ? 'eyes'
              : 'brain',
          title: s.title,
          action: s.action,
          status: 'pending' as const,
          retries: 0,
        }));
      }
    } catch {
      // Deterministic task planner fallback ensures TaskManager operates even when Gemini is rate-limited
    }
  }

  const stamp = Date.now();
  const steps: AutonomousTaskStep[] = [];

  steps.push({
    id: `tstep_${stamp}_1`,
    stepNumber: 1,
    agent: 'memory',
    module: 'memory',
    title:
      language === 'hi'
        ? 'मेमोरी और संदर्भ लोड करें'
        : language === 'gu'
        ? 'મેમરી અને સંદર્ભ લોડ કરો'
        : 'Load Persistent Memory Context',
    action: `Retrieve relevant user preferences and past task history for: ${instruction}`,
    status: 'pending',
    retries: 0,
  });

  if (wantsBrowser) {
    steps.push({
      id: `tstep_${stamp}_2`,
      stepNumber: 2,
      agent: 'browser',
      module: 'hands',
      title:
        language === 'hi'
          ? 'सुरक्षित ब्राउज़र निष्पादन और सामग्री निष्कर्षण'
          : language === 'gu'
          ? 'સુરક્ષિત બ્રાઉઝર અમલ અને સામગ્રી નિષ્કર્ષણ'
          : 'Secure Browser Navigation & Extraction',
      action: instruction,
      status: 'pending',
      retries: 0,
    });
  } else if (wantsVideo) {
    steps.push({
      id: `tstep_${stamp}_2`,
      stepNumber: 2,
      agent: 'solver',
      module: 'brain',
      title:
        language === 'hi'
          ? 'वीडियो प्रॉम्प्ट और स्क्रिप्ट योजना ($0 फॉलबैक)'
          : language === 'gu'
          ? 'વિડિયો પ્રોમ્પ્ટ અને સ્ક્રિપ્ટ આયોજન ($0 ફોલબેક)'
          : 'Video Prompt & Script Planning ($0 Fallback)',
      action: instruction,
      status: 'pending',
      retries: 0,
    });
  } else if (wantsResearch) {
    steps.push({
      id: `tstep_${stamp}_2`,
      stepNumber: 2,
      agent: 'research',
      module: 'eyes',
      title:
        language === 'hi'
          ? 'लाइव वेब अनुसंधान'
          : language === 'gu'
          ? 'લાઇવ વેબ સંશોધન'
          : 'Live Web Research Retrieval',
      action: instruction,
      status: 'pending',
      retries: 0,
    });
  } else if (wantsCoding) {
    steps.push({
      id: `tstep_${stamp}_2`,
      stepNumber: 2,
      agent: 'coding',
      module: 'brain',
      title:
        language === 'hi'
          ? 'कोडिंग और आर्किटेक्चर समाधान'
          : language === 'gu'
          ? 'કોડિંગ અને આર્કિટેક્ચર ઉકેલ'
          : 'Coding & Architecture Execution',
      action: instruction,
      status: 'pending',
      retries: 0,
    });
  } else {
    const resolvedAgent: SpecialistAgentId =
      agent === 'master' ? 'solver' : (agent as SpecialistAgentId);
    steps.push({
      id: `tstep_${stamp}_2`,
      stepNumber: 2,
      agent: resolvedAgent,
      module: resolvedAgent === 'memory' ? 'memory' : resolvedAgent === 'verification' ? 'verifier' : 'brain',
      title: localizedSpecialistStepTitle(resolvedAgent, language),
      action: instruction,
      status: 'pending',
      retries: 0,
    });
  }

  steps.push({
    id: `tstep_${stamp}_3`,
    stepNumber: 3,
    agent: 'verification',
    module: 'verifier',
    title:
      language === 'hi'
        ? 'स्वतंत्र परिणाम सत्यापन'
        : language === 'gu'
        ? 'સ્વતંત્ર પરિણામ ચકાસણી'
        : 'Independent Verification Audit',
    action: `Independently verify actions, retrieved sources, security compliance, and result accuracy for: ${instruction}`,
    status: 'pending',
    retries: 0,
  });

  return steps;
}

function summarizeTaskResult(task: AutonomousTask): string {
  const completedOutputs = task.execution_steps
    .filter((s) => s.status === 'completed' && s.result)
    .map((s) => `### ${s.stepNumber}. ${s.title}\n${s.result}`);
  return completedOutputs.join('\n\n') || task.result || 'Task finished.';
}

async function runTaskLoop(taskId: string, userId: string): Promise<AutonomousTask> {
  const existingTask = getAutonomousTask(taskId, userId);
  if (!existingTask) {
    throw new Error(`Task "${taskId}" not found for user.`);
  }
  if (existingTask.status === 'cancelled' || existingTask.status === 'completed') {
    return existingTask;
  }

  const config = hydrateTaskRuntimeConfig(existingTask);

  const controller = new AbortController();
  activeControllers.set(taskId, controller);

  const timeoutHandle = setTimeout(() => {
    controller.abort(new Error(`Task exceeded ${config.timeoutMs}ms execution timeout.`));
  }, config.timeoutMs);

  let task = updateAutonomousTask(taskId, userId, {
    status: 'running',
    error: null,
    auditLog: appendAudit(existingTask.auditLog, 'task_running', 'Execution loop started.'),
  })!;

  try {
    let steps = [...task.execution_steps];
    const memories = listMemories(userId);
    const ragCitations = queryRagHybrid({
      workspaceId: userId,
      query: task.instruction,
      topK: 5,
    });
    const kgResult = queryKnowledgeGraph({
      workspaceId: userId,
      query: task.instruction,
      topK: 5,
    });
    let accumulatedActions: BrowserActionLog[] = [...task.browserActions];
    let accumulatedScreenshots: BrowserScreenshot[] = [...task.screenshots];
    let accumulatedSources: WebResearchSource[] = [...task.sources];
    let latestVerification: VerificationResult | undefined = task.verification;

    for (let idx = 0; idx < steps.length; idx++) {
      // Check external pause or cancellation before starting step
      const latestCheck = getAutonomousTask(taskId, userId);
      if (latestCheck?.status === 'paused' || pausedTasks.has(taskId)) {
        const pausedSteps = steps.map((s) =>
          s.status === 'running' ? { ...s, status: 'pending' as const } : s
        );
        task = updateAutonomousTask(taskId, userId, {
          status: 'paused',
          execution_steps: pausedSteps,
          auditLog: appendAudit(latestCheck?.auditLog ?? task.auditLog, 'task_paused', 'Execution paused cleanly between steps.'),
        })!;
        return task;
      }
      if (!latestCheck || latestCheck.status === 'cancelled' || controller.signal.aborted) {
        const cancelMsg =
          latestCheck?.error ||
          (controller.signal.reason instanceof Error
            ? controller.signal.reason.message
            : 'Task cancelled by user.');
        const cancelledSteps = steps.map((s) =>
          s.status === 'running' || s.status === 'pending' || s.status === 'waiting_for_approval'
            ? { ...s, status: 'cancelled' as const, error: cancelMsg }
            : s
        );
        task = updateAutonomousTask(taskId, userId, {
          status: 'cancelled',
          execution_steps: cancelledSteps,
          error: cancelMsg,
          auditLog: appendAudit(latestCheck?.auditLog ?? task.auditLog, 'task_cancelled', cancelMsg),
          completed_at: new Date().toISOString(),
        })!;
        return task;
      }

      const step = steps[idx];
      if (step.status === 'completed') {
        continue;
      }

      const stepStarted = Date.now();
      steps = steps.map((s, i) =>
        i === idx ? { ...s, status: 'running' as const, error: undefined } : s
      );
      task = updateAutonomousTask(taskId, userId, {
        currentStep: idx + 1,
        execution_steps: steps,
        auditLog: appendAudit(task.auditLog, 'step_started', `Step ${step.stepNumber}: ${step.title}`),
      })!;

      const priorContext = steps
        .slice(0, idx)
        .filter((s) => s.result)
        .map((s) => `Step ${s.stepNumber} (${s.agent}): ${s.result}`)
        .join('\n\n');

      // Step Type 1: Persistent SQLite Memory Vault Lookup (never fails on Gemini rate-limit)
      if (step.agent === 'memory') {
        const terms = task.instruction
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        const matching = memories.filter((m) =>
          terms.some((t) => `${m.title} ${m.content}`.toLowerCase().includes(t))
        );
        const selected = (matching.length > 0 ? matching : memories).slice(0, 6);
        const memSummary =
          selected.length > 0
            ? selected.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')
            : 'No prior persistent memories matched this instruction.';

        steps = steps.map((s, i) =>
          i === idx
            ? {
                ...s,
                status: 'completed' as const,
                result: `Checked ${memories.length} SQLite Memory Vault record(s):\n${memSummary}`,
                durationMs: Date.now() - stepStarted,
              }
            : s
        );
        task = updateAutonomousTask(taskId, userId, {
          execution_steps: steps,
          auditLog: appendAudit(
            task.auditLog,
            'step_completed',
            `Loaded ${memories.length} Memory Vault record(s).`
          ),
        })!;
        continue;
      }

      // Execute specialist step with bounded retry logic on transient errors
      let attempt = 0;
      let stepResult: Awaited<ReturnType<typeof runSpecialistAgent>> | null = null;
      let stepError: unknown = null;

      if (
        task.agent === 'video' &&
        step.stepNumber === 2 &&
        config.synthesizeRunner === undefined &&
        !controller.signal.aborted
      ) {
        try {
          const genVideo = await generateVideoPromptPackage({
            topic: task.instruction,
            language: task.language,
            preferLlm: true,
            parentSignal: controller.signal,
          });
          const pkg = genVideo.promptPackage;
          const videoMarkdown = [
            `### ${pkg.topic} (${pkg.style} · ${pkg.aspectRatio} · ${pkg.clipCount} clips / ${pkg.totalDurationSec}s)`,
            `Provider: \`${pkg.providerUsed}\` (\`${pkg.modelUsed}\`)`,
            '',
            ...pkg.clips.map(
              (clip) =>
                `#### Clip ${clip.clipNumber}: ${clip.title} (${clip.durationSec}s)\n- Camera: ${clip.cameraMovement}\n- Lighting: ${clip.lighting}\n- Narration: ${clip.narrationOrContext}\n- Master Prompt: ${clip.prompt}`
            ),
            '',
            pkg.disclaimer,
          ].join('\n');
          stepResult = {
            output: videoMarkdown,
            durationMs: Date.now() - stepStarted,
          };
        } catch (err) {
          stepError = err;
        }
      }

      while (!stepResult && !stepError && attempt <= config.maxStepRetries) {
        if (controller.signal.aborted) break;
        try {
          if (step.agent === 'verification' && (config.synthesizeRunner === undefined)) {
            // Try Verification Agent; fall back cleanly to deterministic source/action verification on 429
            try {
              stepResult = await runSpecialistAgent({
                agentId: 'verification',
                prompt: step.action,
                language: task.language,
                memories,
                workspaceId: userId,
                ragCitations,
                kgResult,
                priorContext: priorContext || undefined,
                priorSources: accumulatedSources.length > 0 ? accumulatedSources : undefined,
                taskId,
                approvalTimestamp: task.created_at,
                signal: controller.signal,
              });
            } catch (verErr) {
              const formatted = formatGeminiError(verErr, task.language);
              if (accumulatedSources.length > 0 || accumulatedActions.length > 0) {
                const det = buildDeterministicSourceVerification(
                  priorContext,
                  accumulatedSources,
                  task.language,
                  `Deterministic verification applied (${formatted.code})`
                );
                const passedActions =
                  accumulatedActions.length > 0 &&
                  accumulatedActions.every((a) => a.status === 'completed');
                const mergedPassed =
                  accumulatedSources.length > 0 ? det.passed : passedActions;
                const finalDet: VerificationResult = {
                  ...det,
                  passed: mergedPassed,
                  verdict: mergedPassed ? 'PASS' : 'FAIL',
                  checkedItems: [
                    ...det.checkedItems,
                    `Browser actions verified: ${accumulatedActions.length} action(s), all completed=${passedActions}.`,
                  ],
                };
                stepResult = {
                  output: `${finalDet.verdict}: ${finalDet.summary}`,
                  durationMs: Date.now() - stepStarted,
                  verification: finalDet,
                };
              } else {
                const localVer = runLocalFirstVerificationAudit({
                  prompt: step.action,
                  language: task.language,
                  memories,
                  ragCitations,
                  kgResult,
                  priorContext: priorContext || undefined,
                  priorSources: accumulatedSources.length > 0 ? accumulatedSources : undefined,
                  reason: `Gemini verification timed out/unavailable (${formatted.code}: ${formatted.message}). Deterministic audit completed.`,
                });
                stepResult = {
                  output: localVer.output,
                  durationMs: Date.now() - stepStarted,
                  verification: localVer.verification,
                  fallbackUsed: true,
                  modelUsed: 'local-deterministic-fallback',
                };
              }
            }
          } else {
            stepResult = await runSpecialistAgent({
              agentId: step.agent,
              prompt: step.action,
              language: task.language,
              memories,
              workspaceId: userId,
              ragCitations,
              kgResult,
              priorContext: priorContext || undefined,
              priorSources: accumulatedSources.length > 0 ? accumulatedSources : undefined,
              browserActionsInput: step.agent === 'browser' ? config.browserActions : undefined,
              allowedDomains: config.allowedDomains,
              blockedDomains: config.blockedDomains,
              approvedStepKeys: config.approvedStepKeys,
              captureScreenshot: config.captureScreenshot,
              allowLoopbackForTest: config.allowLoopbackForTest,
              taskId,
              approvalTimestamp: task.created_at,
              signal: controller.signal,
              browserDriver: config.browserDriver,
              browserRunner: config.browserRunner,
              webResearchRunner: config.webResearchRunner,
              synthesizeRunner: config.synthesizeRunner,
            });
          }
          stepError = null;
          break;
        } catch (err) {
          stepError = err;
          attempt += 1;
          const inspectedErr = inspectGeminiError(err);
          if (
            !inspectedErr.isTransient ||
            attempt > config.maxStepRetries ||
            controller.signal.aborted
          ) {
            break;
          }
          await new Promise((r) => setTimeout(r, 150));
        }
      }

      // Dedicated $0-safe Video Agent director synthesis (when task.agent === 'video' and no test synthesizeRunner)
      if (
        task.agent === 'video' &&
        step.stepNumber === 2 &&
        config.synthesizeRunner === undefined &&
        !controller.signal.aborted &&
        (stepError || !stepResult)
      ) {
        try {
          const genVideo = await generateVideoPromptPackage({
            topic: task.instruction,
            language: task.language,
            preferLlm: true,
            parentSignal: controller.signal,
          });
          const pkg = genVideo.promptPackage;
          const videoMarkdown = [
            `### ${pkg.topic} (${pkg.style} · ${pkg.aspectRatio} · ${pkg.clipCount} clips / ${pkg.totalDurationSec}s)`,
            `Provider: \`${pkg.providerUsed}\` (\`${pkg.modelUsed}\`)`,
            '',
            ...pkg.clips.map(
              (clip) =>
                `#### Clip ${clip.clipNumber}: ${clip.title} (${clip.durationSec}s)\n- Camera: ${clip.cameraMovement}\n- Lighting: ${clip.lighting}\n- Narration: ${clip.narrationOrContext}\n- Master Prompt: ${clip.prompt}`
            ),
            '',
            pkg.disclaimer,
          ].join('\n');
          stepResult = {
            output: videoMarkdown,
            durationMs: Date.now() - stepStarted,
          };
          stepError = null;
        } catch {
          // Keep existing error handling if local generation somehow failed
        }
      }

      // Graceful $0 local fallback for research/coding/solver and ZENVORA specialists when Gemini/OpenRouter is unconfigured or rate-limited
      if (
        (stepError || !stepResult) &&
        config.synthesizeRunner === undefined &&
        !controller.signal.aborted &&
        step.agent !== 'browser' &&
        step.agent !== 'verification'
      ) {
        let liveSources: WebResearchSource[] = [];
        if (step.agent === 'research') {
          try {
            const runWebSearch = config.webResearchRunner ?? performLiveWebResearch;
            const liveReport = await runWebSearch({
              query: step.action,
              language: task.language,
            });
            liveSources = liveReport.sources.slice(0, 6);
          } catch {
            liveSources = [];
          }
        }
        const formatted = formatGeminiError(stepError ?? new Error('LLM unavailable'), task.language);
        const localReply = runLocalFirstSpecialistFallback({
          agentId: step.agent,
          prompt: task.instruction,
          language: task.language,
          memories,
          ragCitations,
          kgResult,
          reason: formatted.message,
        });
        const sourceLines =
          liveSources.length > 0
            ? [
                '',
                '#### Live Web Sources ($0 Retrieval)',
                ...liveSources.map(
                  (s) => `- [${s.title}](${s.url}) (${s.domain} · ${s.fetchStatus})`
                ),
              ].join('\n')
            : '';
        stepResult = {
          output: `${localReply}${sourceLines}`,
          durationMs: Date.now() - stepStarted,
          ...(liveSources.length > 0 ? { sources: liveSources } : {}),
        };
        stepError = null;
      }

      if (controller.signal.aborted) {
        const cancelMsg =
          controller.signal.reason instanceof Error
            ? controller.signal.reason.message
            : 'Task cancelled during execution.';
        steps = steps.map((s, i) =>
          i >= idx ? { ...s, status: 'cancelled' as const, error: i === idx ? cancelMsg : undefined } : s
        );
        task = updateAutonomousTask(taskId, userId, {
          status: 'cancelled',
          execution_steps: steps,
          browserActions: accumulatedActions,
          screenshots: accumulatedScreenshots,
          sources: accumulatedSources,
          error: cancelMsg,
          auditLog: appendAudit(task.auditLog, 'task_cancelled', cancelMsg),
          completed_at: new Date().toISOString(),
        })!;
        return task;
      }

      if (stepError || !stepResult) {
        const errMsg = stepError instanceof Error ? stepError.message : 'Step execution failed.';
        steps = steps.map((s, i) =>
          i === idx
            ? {
                ...s,
                status: 'failed' as const,
                retries: attempt,
                error: errMsg,
                durationMs: Date.now() - stepStarted,
              }
            : s
        );
        task = updateAutonomousTask(taskId, userId, {
          status: 'failed',
          execution_steps: steps,
          browserActions: accumulatedActions,
          screenshots: accumulatedScreenshots,
          sources: accumulatedSources,
          error: errMsg,
          auditLog: appendAudit(task.auditLog, 'step_failed', `Step ${step.stepNumber}: ${errMsg}`),
          completed_at: new Date().toISOString(),
        })!;
        return task;
      }

      // Accumulate artifacts produced by this step
      if (stepResult.browserActions?.length) {
        accumulatedActions = [...accumulatedActions, ...stepResult.browserActions];
      }
      if (stepResult.screenshots?.length) {
        accumulatedScreenshots = [...accumulatedScreenshots, ...stepResult.screenshots];
      }
      if (stepResult.sources?.length) {
        const byUrl = new Map(accumulatedSources.map((s) => [s.url, s]));
        for (const src of stepResult.sources) {
          byUrl.set(src.url, src);
        }
        accumulatedSources = Array.from(byUrl.values());
      }
      if (stepResult.verification) {
        latestVerification = stepResult.verification;
      }

      // Handle explicit Approval Gate pause cleanly
      if (stepResult.browserRequiresApproval && stepResult.browserApprovalAction) {
        const approval = createTaskApproval({
          id: makeTaskId('appr'),
          taskId,
          userId,
          stepId: step.id,
          actionType: stepResult.browserApprovalAction.actionType,
          target: stepResult.browserApprovalAction.target,
          reason: stepResult.browserApprovalAction.reason,
          payloadSummary: stepResult.browserApprovalAction.value,
        });

        steps = steps.map((s, i) =>
          i === idx
            ? {
                ...s,
                status: 'waiting_for_approval' as const,
                requiresApproval: true,
                result: stepResult.output,
                browserActions: stepResult.browserActions,
                sources: stepResult.sources,
                durationMs: Date.now() - stepStarted,
              }
            : s
        );

        task = updateAutonomousTask(taskId, userId, {
          status: 'waiting_for_approval',
          execution_steps: steps,
          browserActions: accumulatedActions,
          screenshots: accumulatedScreenshots,
          sources: accumulatedSources,
          result: stepResult.output,
          auditLog: appendAudit(
            task.auditLog,
            'approval_requested',
            `${approval.actionType} on "${approval.target}": ${approval.reason}`
          ),
        })!;
        return task;
      }

      const stepFailed =
        Boolean(stepResult.browserFailed) ||
        Boolean(stepResult.researchFailed) ||
        (step.agent === 'verification' && Boolean(stepResult.verification) && !stepResult.verification?.passed);

      steps = steps.map((s, i) =>
        i === idx
          ? {
              ...s,
              status: stepFailed ? ('failed' as const) : ('completed' as const),
              retries: attempt,
              result: stepResult.output,
              error: stepFailed ? stepResult.output : undefined,
              browserActions: stepResult.browserActions,
              sources: stepResult.sources,
              verification: stepResult.verification,
              durationMs: Date.now() - stepStarted,
            }
          : s
      );

      if (stepFailed) {
        task = updateAutonomousTask(taskId, userId, {
          status: 'failed',
          execution_steps: steps,
          browserActions: accumulatedActions,
          screenshots: accumulatedScreenshots,
          sources: accumulatedSources,
          verification: latestVerification ?? null,
          result: stepResult.output,
          error: `Step ${step.stepNumber} (${step.agent}) reported a failure or security block.`,
          auditLog: appendAudit(
            task.auditLog,
            'step_failed',
            `Step ${step.stepNumber} (${step.agent}) did not pass.`
          ),
          completed_at: new Date().toISOString(),
        })!;
        return task;
      }

      task = updateAutonomousTask(taskId, userId, {
        execution_steps: steps,
        browserActions: accumulatedActions,
        screenshots: accumulatedScreenshots,
        sources: accumulatedSources,
        verification: latestVerification ?? null,
        auditLog: appendAudit(
          task.auditLog,
          'step_completed',
          `Step ${step.stepNumber} (${step.agent}) completed.`
        ),
      })!;
    }

    const finalResult = summarizeTaskResult(task);
    task = updateAutonomousTask(taskId, userId, {
      status: 'completed',
      result: finalResult,
      verification: latestVerification ?? null,
      auditLog: appendAudit(task.auditLog, 'task_completed', 'All execution and verification steps passed.'),
      completed_at: new Date().toISOString(),
    })!;

    // Persist learning summary to SQLite Memory Vault (strip raw URLs so future tasks don't fail URL grounding checks on historical notes)
    if (config.learnFromHistory) {
      try {
        const sanitizedSummary = finalResult
          .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1')
          .replace(/https?:\/\/[^\s)]+/gi, '[archived-source]')
          .slice(0, 600);
        createMemory({
          id: `mem_task_${taskId}`,
          workspaceId: userId,
          category: 'project',
          title: `Task Outcome: ${task.instruction.slice(0, 64)}`,
          content: `Instruction: ${task.instruction}\nStatus: completed\nSummary: ${sanitizedSummary}`,
          language: task.language,
          importance: 3,
        });
      } catch {
        // Non-fatal if memory save hits uniqueness constraint
      }
    }

    return task;
  } finally {
    clearTimeout(timeoutHandle);
    activeControllers.delete(taskId);
  }
}

export async function startAutonomousTask(
  options: StartAutonomousTaskOptions
): Promise<AutonomousTask> {
  const language: LanguageCode = options.language ?? 'en';
  const agent: TaskDispatchAgentId = options.agent ?? 'master';
  const taskId = options.customTaskId?.trim() || makeTaskId('task');

  const steps = await buildStructuredTaskSteps({
    instruction: options.instruction,
    language,
    agent,
    userId: options.userId,
    browserActions: options.browserActions,
  });

  const initialRuntimeConfig: TaskRuntimeConfig = {
    browserActions: options.browserActions,
    allowedDomains: options.allowedDomains,
    blockedDomains: options.blockedDomains,
    captureScreenshot: options.captureScreenshot,
    approvedStepKeys: [],
    timeoutMs: Math.min(90_000, Math.max(2_000, options.timeoutMs ?? 45_000)),
    maxStepRetries: Math.min(2, Math.max(0, options.maxStepRetries ?? 1)),
    learnFromHistory: options.learnFromHistory ?? true,
    allowLoopbackForTest: options.allowLoopbackForTest,
    browserDriver: options.browserDriver,
    browserRunner: options.browserRunner,
    webResearchRunner: options.webResearchRunner,
    synthesizeRunner: options.synthesizeRunner,
  };

  const created = createAutonomousTask({
    task_id: taskId,
    user_id: options.userId,
    instruction: options.instruction,
    language,
    agent,
    execution_steps: steps,
    status: 'planning',
    runtimeOptions: toPersistedRuntimeOptions(initialRuntimeConfig),
    auditLog: [
      {
        timestamp: new Date().toISOString(),
        event: 'task_planned',
        detail: `Master Brain planned ${steps.length} execution step(s) in ${language}.`,
      },
    ],
  });

  runtimeConfigs.set(taskId, initialRuntimeConfig);

  const executionPromise = runTaskLoop(taskId, options.userId).finally(() => {
    activeExecutions.delete(taskId);
  });
  activeExecutions.set(taskId, executionPromise);

  if (options.waitForCompletion !== false) {
    return executionPromise;
  }

  return getAutonomousTask(taskId, options.userId) ?? created;
}

export async function cancelAutonomousTask(
  taskId: string,
  userId: string
): Promise<AutonomousTask | null> {
  const existing = getAutonomousTask(taskId, userId);
  if (!existing) return null;

  if (
    existing.status === 'completed' ||
    existing.status === 'failed' ||
    existing.status === 'cancelled'
  ) {
    return existing;
  }

  const controller = activeControllers.get(taskId);
  if (controller && !controller.signal.aborted) {
    controller.abort(new Error('Task stopped by user.'));
  }

  const cancelledSteps = existing.execution_steps.map((s) =>
    s.status === 'pending' || s.status === 'running' || s.status === 'waiting_for_approval'
      ? { ...s, status: 'cancelled' as AutonomousTaskStatus, error: 'Stopped by user.' }
      : s
  );

  const updated = updateAutonomousTask(taskId, userId, {
    status: 'cancelled',
    execution_steps: cancelledSteps,
    error: 'Task stopped by user.',
    auditLog: appendAudit(existing.auditLog, 'task_cancelled', 'Stop Task requested by user.'),
    completed_at: new Date().toISOString(),
  });

  const inflight = activeExecutions.get(taskId);
  if (inflight) {
    await inflight.catch(() => undefined);
  }

  return getAutonomousTask(taskId, userId) ?? updated;
}

export async function pauseAutonomousTask(
  taskId: string,
  userId: string
): Promise<AutonomousTask | null> {
  const existing = getAutonomousTask(taskId, userId);
  if (!existing) return null;
  if (
    existing.status === 'completed' ||
    existing.status === 'failed' ||
    existing.status === 'cancelled'
  ) {
    return existing;
  }

  pausedTasks.add(taskId);
  const pausedSteps = existing.execution_steps.map((s) =>
    s.status === 'running' ? { ...s, status: 'pending' as AutonomousTaskStatus } : s
  );
  const updated = updateAutonomousTask(taskId, userId, {
    status: 'paused',
    execution_steps: pausedSteps,
    auditLog: appendAudit(existing.auditLog, 'task_paused', 'Pause Task requested by user.'),
  });
  return getAutonomousTask(taskId, userId) ?? updated;
}

export async function resumeAutonomousTask(
  taskId: string,
  userId: string,
  waitForCompletion = false
): Promise<AutonomousTask | null> {
  const existing = getAutonomousTask(taskId, userId);
  if (!existing) return null;
  if (existing.status === 'completed' || existing.status === 'cancelled') {
    return existing;
  }

  pausedTasks.delete(taskId);
  if (activeExecutions.has(taskId)) {
    return waitForCompletion ? activeExecutions.get(taskId)! : existing;
  }

  const resumedSteps = existing.execution_steps.map((s) =>
    s.status === 'failed' ? { ...s, status: 'pending' as AutonomousTaskStatus, error: undefined } : s
  );
  updateAutonomousTask(taskId, userId, {
    status: 'running',
    error: null,
    execution_steps: resumedSteps,
    auditLog: appendAudit(existing.auditLog, 'task_resumed', 'Resume Task requested by user.'),
  });

  const executionPromise = runTaskLoop(taskId, userId).finally(() => {
    activeExecutions.delete(taskId);
  });
  activeExecutions.set(taskId, executionPromise);

  if (waitForCompletion) {
    return executionPromise;
  }
  return getAutonomousTask(taskId, userId);
}

export async function approveTaskPendingAction(params: {
  taskId: string;
  userId: string;
  approvalId?: string;
  waitForCompletion?: boolean;
}): Promise<AutonomousTask | null> {
  const existing = getAutonomousTask(params.taskId, params.userId);
  if (!existing) return null;

  const targetApproval = params.approvalId
    ? existing.approvals.find((a) => a.id === params.approvalId && a.status === 'pending')
    : existing.approvals.find((a) => a.status === 'pending');

  if (!targetApproval) {
    throw new Error('No pending approval request found for this task.');
  }

  decideTaskApproval({
    approvalId: targetApproval.id,
    taskId: params.taskId,
    userId: params.userId,
    decision: 'approved',
    decidedBy: params.userId,
  });

  const cfg = hydrateTaskRuntimeConfig(existing);
  cfg.approvedStepKeys = Array.from(
    new Set([...cfg.approvedStepKeys, `${targetApproval.actionType}:${targetApproval.target}`])
  );
  runtimeConfigs.set(params.taskId, cfg);

  const updatedSteps = existing.execution_steps.map((s) =>
    s.id === targetApproval.stepId ? { ...s, status: 'pending' as const } : s
  );

  updateAutonomousTask(params.taskId, params.userId, {
    status: 'running',
    execution_steps: updatedSteps,
    runtimeOptions: toPersistedRuntimeOptions(cfg),
    auditLog: appendAudit(
      existing.auditLog,
      'approval_granted',
      `User approved ${targetApproval.actionType} on "${targetApproval.target}". Resuming task.`
    ),
  });

  const executionPromise = runTaskLoop(params.taskId, params.userId).finally(() => {
    activeExecutions.delete(params.taskId);
  });
  activeExecutions.set(params.taskId, executionPromise);

  if (params.waitForCompletion !== false) {
    return executionPromise;
  }

  return getAutonomousTask(params.taskId, params.userId);
}

export async function rejectTaskPendingAction(params: {
  taskId: string;
  userId: string;
  approvalId?: string;
  reason?: string;
}): Promise<AutonomousTask | null> {
  const existing = getAutonomousTask(params.taskId, params.userId);
  if (!existing) return null;

  const targetApproval = params.approvalId
    ? existing.approvals.find((a) => a.id === params.approvalId && a.status === 'pending')
    : existing.approvals.find((a) => a.status === 'pending');

  if (!targetApproval) {
    throw new Error('No pending approval request found for this task.');
  }

  decideTaskApproval({
    approvalId: targetApproval.id,
    taskId: params.taskId,
    userId: params.userId,
    decision: 'rejected',
    decidedBy: params.userId,
  });

  const rejectReason =
    params.reason ||
    `User rejected consequential action (${targetApproval.actionType} on "${targetApproval.target}").`;

  const updatedSteps = existing.execution_steps.map((s) =>
    s.id === targetApproval.stepId || s.status === 'pending'
      ? { ...s, status: 'cancelled' as const, error: rejectReason }
      : s
  );

  return updateAutonomousTask(params.taskId, params.userId, {
    status: 'cancelled',
    execution_steps: updatedSteps,
    error: rejectReason,
    auditLog: appendAudit(existing.auditLog, 'approval_rejected', rejectReason),
    completed_at: new Date().toISOString(),
  });
}

export function getTaskForWorkspace(taskId: string, userId: string): AutonomousTask | null {
  return getAutonomousTask(taskId, userId);
}

export function listTasksForWorkspace(userId: string, limit = 40): AutonomousTask[] {
  return listAutonomousTasks(userId, limit);
}
