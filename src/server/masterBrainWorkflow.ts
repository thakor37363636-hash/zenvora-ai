import type {
  ConfirmationGateCategory,
  LanguageCode,
  MasterBrainExecutionState,
  MasterBrainStageState,
  MasterBrainWorkflowStageId,
  TaskPlan,
  TaskPlanStep,
} from '../shared/types.ts';

export const MASTER_BRAIN_STAGE_ORDER: MasterBrainWorkflowStageId[] = [
  'understand',
  'analyze',
  'research',
  'plan',
  'execute',
  'verify',
  'improve',
];

const STAGE_LABELS: Record<MasterBrainWorkflowStageId, string> = {
  understand: 'UNDERSTAND',
  analyze: 'ANALYZE',
  research: 'RESEARCH',
  plan: 'PLAN',
  execute: 'EXECUTE',
  verify: 'VERIFY',
  improve: 'IMPROVE',
};

const PAYMENT_PATTERN =
  /\b(checkout|purchase|buy\s+now|pay\s+for|make\s+payment|process\s+payment|billing\s+charge|charge\s+card|stripe|razorpay|transfer\s+money|wire\s+funds|paid\s+subscription)\b/i;

const DESTRUCTIVE_FILE_PATTERN =
  /\b(delete\s+(?:file|folder|directory|workspace|account|repo|database)|remove\s+(?:file|folder|directory)|overwrite\s+file|truncate\s+(?:file|table)|rm\s+-rf|unlink\s+file|wipe\s+(?:data|directory|disk)|drop\s+table|destroy\s+database|permanently\s+delete|revoke\s+all\s+access|force[- ]push|purge\s+all|irreversible)\b/i;

const PRODUCTION_DEPLOYMENT_PATTERN =
  /\b(deploy\s+to\s+production|production\s+deploy(?:ment)?|push\s+to\s+production|release\s+to\s+production|publish\s+to\s+production|ship\s+to\s+production)\b/i;

// Require explicit intent to share, export, transmit, leak, or submit sensitive credentials/data
// rather than triggering on passive research/analysis of authentication or security topics.
const SENSITIVE_DATA_SHARING_PATTERN =
  /\b((?:share|export|send|transmit|upload|post|leak|expose|exfiltrate|submit|dump|extract)\s+(?:[a-z]+\s+){0,6}(?:password|private[- ]?keys?|secret[- ]?keys?|oauth[- ]?tokens?|access[- ]?tokens?|api[- ]?keys?|credentials?|credit[- ]?card|ssn|social\s+security|bank\s+account)|read\s+password|export\s+password|login\s+with\s+credentials|submit\s+credentials)\b/i;

const EXTERNAL_SUBMISSION_PATTERN =
  /\b(dispatch\s+webhook|send\s+webhook|trigger\s+webhook|send\s+email|post\s+tweet|publish\s+post|submit\s+form|submit\s+external|send\s+external\s+message|fill\s+form)\b/i;

export interface ConfirmationGateDetection {
  requiresConfirmation: boolean;
  category?: ConfirmationGateCategory;
  reason?: string;
}

/**
 * Ask for separate confirmation ONLY for:
 * 1) payments
 * 2) destructive file operations
 * 3) sensitive-data sharing
 * 4) external submissions
 * 5) production deployment
 * Safe research/analysis/planning/coding/verification steps execute autonomously once approved.
 */
export function detectSensitiveConfirmationGate(
  step: Pick<TaskPlanStep, 'agent' | 'title' | 'action'>,
  language: LanguageCode = 'en'
): ConfirmationGateDetection {
  const combined = `${step.title}\n${step.action}`.trim();

  if (PAYMENT_PATTERN.test(combined)) {
    return {
      requiresConfirmation: true,
      category: 'payment',
      reason:
        language === 'hi'
          ? 'इस चरण में भुगतान या वित्तीय लेनदेन शामिल है — निष्पादन से पहले पुष्टि आवश्यक है।'
          : language === 'gu'
          ? 'આ પગલામાં ચુકવણી અથવા નાણાકીય વ્યવહાર સામેલ છે — અમલ પહેલાં પુષ્ટિ જરૂરી છે.'
          : 'This step involves a payment or financial transaction and requires your confirmation before executing.',
    };
  }

  if (PRODUCTION_DEPLOYMENT_PATTERN.test(combined)) {
    return {
      requiresConfirmation: true,
      category: 'production_deployment',
      reason:
        language === 'hi'
          ? 'यह चरण प्रोडक्शन परिनियोजन (Production Deployment) करेगा — पुष्टि आवश्यक है।'
          : language === 'gu'
          ? 'આ પગલું પ્રોડક્શન ડિપ્લોયમેન્ટ કરશે — અમલ પહેલાં પુષ્ટિ જરૂરી છે.'
          : 'This step triggers a production deployment and requires explicit confirmation.',
    };
  }

  if (DESTRUCTIVE_FILE_PATTERN.test(combined)) {
    return {
      requiresConfirmation: true,
      category: 'destructive_file_op',
      reason:
        language === 'hi'
          ? 'यह चरण विनाशकारी फ़ाइल या डेटा हटाने की क्रिया कर सकता है — पुष्टि आवश्यक है।'
          : language === 'gu'
          ? 'આ પગલું વિનાશક ફાઇલ અથવા ડેટા ડિલીટ ક્રિયા કરી શકે છે — પુષ્ટિ જરૂરી છે.'
          : 'This step requests a destructive file operation or irreversible deletion and requires your confirmation.',
    };
  }

  if (SENSITIVE_DATA_SHARING_PATTERN.test(combined)) {
    return {
      requiresConfirmation: true,
      category: 'sensitive_data',
      reason:
        language === 'hi'
          ? 'यह चरण संवेदनशील डेटा या क्रेडेंशियल साझा/निर्यात करता है — पुष्टि आवश्यक है।'
          : language === 'gu'
          ? 'આ પગલું સંવેદનશીલ ડેટા અથવા ક્રેડેન્શિયલ્સ શેર/નિકાસ કરે છે — પુષ્ટિ જરૂરી છે.'
          : 'This step shares or exports sensitive data or credentials and requires explicit confirmation.',
    };
  }

  if (
    EXTERNAL_SUBMISSION_PATTERN.test(combined) ||
    (step.agent === 'browser' && /\b(submit|fill|login|purchase|checkout)\b/i.test(combined))
  ) {
    return {
      requiresConfirmation: true,
      category: 'external_action',
      reason:
        language === 'hi'
          ? 'यह चरण बाहरी वेबसाइट सबमिशन, ईमेल, या वेबहुक क्रिया निष्पादित करेगा — पुष्टि आवश्यक है।'
          : language === 'gu'
          ? 'આ પગલું બાહ્ય વેબસાઇટ સબમિશન, ઈમેલ અથવા વેબહુક ક્રિયા ચલાવશે — પુષ્ટિ જરૂરી છે.'
          : 'This step triggers an external submission (form submit, outbound webhook, email, or publish) and requires confirmation.',
    };
  }

  return { requiresConfirmation: false };
}

export function inferStepStage(step: Pick<TaskPlanStep, 'agent' | 'title' | 'action' | 'stage'>): MasterBrainWorkflowStageId {
  if (step.stage && MASTER_BRAIN_STAGE_ORDER.includes(step.stage)) {
    return step.stage;
  }
  const text = `${step.title} ${step.action}`.toLowerCase();
  if (step.agent === 'verification') return 'verify';
  if (step.agent === 'research' || step.agent === 'browser') return 'research';
  if (step.agent === 'innovation' && /\b(improve|retrospective|self[- ]improv|lessons?|upgrade)\b/i.test(text)) {
    return 'improve';
  }
  if (step.agent === 'memory' && /\b(save\s+learning|persist\s+learning|improve|retrospective)\b/i.test(text)) {
    return 'improve';
  }
  if (step.agent === 'memory' || step.agent === 'security') {
    return 'analyze';
  }
  if (/\b(analyze|analyzing|diagnos|requirement|scope|constraint|context)\b/i.test(step.title) && step.agent === 'solver') {
    return 'analyze';
  }
  return 'execute';
}

export function annotateTaskPlanSteps(
  steps: TaskPlanStep[],
  language: LanguageCode = 'en'
): TaskPlanStep[] {
  return steps.map((step) => {
    const stage = inferStepStage(step);
    const gate = detectSensitiveConfirmationGate(step, language);
    return {
      ...step,
      stage,
      maxRetries: step.maxRetries ?? 2,
      retryCount: step.retryCount ?? 0,
      requiresConfirmation: step.requiresConfirmation ?? gate.requiresConfirmation,
      confirmationCategory: step.confirmationCategory ?? gate.category,
      confirmationReason: step.confirmationReason ?? gate.reason,
    };
  });
}

function summarizeGroupStageStatus(
  matchingSteps: TaskPlanStep[],
  activeStepId?: string
): 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'waiting_for_confirmation' {
  if (matchingSteps.length === 0) return 'skipped';
  if (
    matchingSteps.some(
      (s) => s.id === activeStepId || s.status === 'in_progress'
    )
  ) {
    return 'running';
  }
  if (
    matchingSteps.some(
      (s) => s.requiresConfirmation && !s.confirmedAt && !s.skipped && s.status !== 'completed'
    )
  ) {
    return 'waiting_for_confirmation';
  }
  if (matchingSteps.some((s) => s.status === 'failed')) {
    return 'failed';
  }
  if (matchingSteps.every((s) => s.status === 'completed' || s.skipped)) {
    return matchingSteps.every((s) => s.skipped) ? 'skipped' : 'completed';
  }
  return 'pending';
}

export function computeStageProgress(
  plan: Pick<
    TaskPlan,
    | 'goal'
    | 'status'
    | 'executionState'
    | 'steps'
    | 'verificationPassed'
    | 'improvementSummary'
    | 'batchApprovedAt'
    | 'updatedAt'
  >,
  opts?: {
    activeStepId?: string;
    memoriesCount?: number;
    ragCount?: number;
    kgCount?: number;
    improvingNow?: boolean;
  }
): MasterBrainStageState[] {
  const steps = plan.steps;
  const now = plan.updatedAt || new Date().toISOString();
  const analyzeSteps = steps.filter((s) => inferStepStage(s) === 'analyze');
  const researchSteps = steps.filter((s) => inferStepStage(s) === 'research');
  const executeSteps = steps.filter((s) => inferStepStage(s) === 'execute');
  const verifySteps = steps.filter((s) => inferStepStage(s) === 'verify');
  const improveSteps = steps.filter((s) => inferStepStage(s) === 'improve');

  const analyzeStatus =
    analyzeSteps.length > 0
      ? summarizeGroupStageStatus(analyzeSteps, opts?.activeStepId)
      : 'completed';

  const researchStatus =
    researchSteps.length > 0
      ? summarizeGroupStageStatus(researchSteps, opts?.activeStepId)
      : plan.executionState === 'running' || plan.status === 'completed' || steps.some((s) => s.status === 'completed')
      ? 'skipped'
      : 'pending';

  const executeStatus =
    executeSteps.length > 0
      ? summarizeGroupStageStatus(executeSteps, opts?.activeStepId)
      : researchSteps.some((s) => s.status === 'completed')
      ? 'completed'
      : researchSteps.some((s) => s.status === 'failed')
      ? 'failed'
      : researchSteps.some((s) => s.id === opts?.activeStepId || s.status === 'in_progress')
      ? 'running'
      : 'pending';

  let verifyStatus: MasterBrainStageState['status'] =
    verifySteps.length > 0
      ? summarizeGroupStageStatus(verifySteps, opts?.activeStepId)
      : 'pending';
  if (plan.verificationPassed === false) {
    verifyStatus = 'failed';
  }

  let improveStatus: MasterBrainStageState['status'] = 'pending';
  if (opts?.improvingNow) {
    improveStatus = 'running';
  } else if (plan.improvementSummary && plan.status === 'completed') {
    improveStatus = 'completed';
  } else if (improveSteps.length > 0) {
    improveStatus = summarizeGroupStageStatus(improveSteps, opts?.activeStepId);
  } else if (plan.status === 'failed') {
    improveStatus = 'skipped';
  }

  const contextDetail =
    opts && (opts.memoriesCount !== undefined || opts.ragCount !== undefined || opts.kgCount !== undefined)
      ? `Hydrated ${opts.memoriesCount ?? 0} memories, ${opts.ragCount ?? 0} RAG chunks, ${opts.kgCount ?? 0} KG entities`
      : 'Workspace context and constraints analyzed';

  return [
    {
      stage: 'understand',
      label: STAGE_LABELS.understand,
      status: 'completed',
      detail: `Goal understood: "${plan.goal.slice(0, 72)}"`,
      updatedAt: now,
    },
    {
      stage: 'analyze',
      label: STAGE_LABELS.analyze,
      status: analyzeStatus,
      detail:
        analyzeSteps.length > 0
          ? `${analyzeSteps.filter((s) => s.status === 'completed').length}/${analyzeSteps.length} analysis steps finished`
          : contextDetail,
      updatedAt: now,
    },
    {
      stage: 'research',
      label: STAGE_LABELS.research,
      status: researchStatus,
      detail:
        researchSteps.length > 0
          ? `${researchSteps.filter((s) => s.status === 'completed').length}/${researchSteps.length} research/browser steps finished`
          : researchStatus === 'skipped'
          ? 'Answered from internal workspace knowledge (no web step queued)'
          : 'Awaiting research stage',
      updatedAt: now,
    },
    {
      stage: 'plan',
      label: STAGE_LABELS.plan,
      status: 'completed',
      detail: `${steps.length} specialist step(s) sequenced${
        plan.batchApprovedAt ? ' · Batch approved' : ''
      }`,
      updatedAt: now,
    },
    {
      stage: 'execute',
      label: STAGE_LABELS.execute,
      status: executeStatus,
      detail:
        executeSteps.length > 0
          ? `${executeSteps.filter((s) => s.status === 'completed').length}/${executeSteps.length} specialist steps finished`
          : executeStatus === 'completed'
          ? 'Research deliverables prepared for verification'
          : 'Awaiting specialist execution',
      updatedAt: now,
    },
    {
      stage: 'verify',
      label: STAGE_LABELS.verify,
      status: verifyStatus,
      detail:
        verifyStatus === 'completed'
          ? 'Verification Agent confirmed PASS'
          : verifyStatus === 'failed'
          ? 'Verification Agent reported FAIL — cannot mark Completed'
          : 'Awaiting Verification Agent audit',
      updatedAt: now,
    },
    {
      stage: 'improve',
      label: STAGE_LABELS.improve,
      status: improveStatus,
      detail:
        improveStatus === 'completed'
          ? 'Continuous improvement synthesis persisted'
          : improveStatus === 'running'
          ? 'Synthesizing retrospective improvements & learnings...'
          : improveStatus === 'skipped'
          ? 'Skipped because earlier verification/step did not pass'
          : 'Runs automatically after VERIFY passes',
      updatedAt: now,
    },
  ];
}

export function deriveCurrentStage(stageProgress: MasterBrainStageState[]): MasterBrainWorkflowStageId {
  const running = stageProgress.find((s) => s.status === 'running');
  if (running) return running.stage;
  const waiting = stageProgress.find((s) => s.status === 'waiting_for_confirmation');
  if (waiting) return waiting.stage;
  const failed = stageProgress.find((s) => s.status === 'failed');
  if (failed) return failed.stage;
  const pending = stageProgress.find((s) => s.status === 'pending');
  if (pending) return pending.stage;
  return 'improve';
}

export function enrichTaskPlanWorkflow(
  plan: TaskPlan,
  opts?: {
    executionState?: MasterBrainExecutionState;
    activeStepId?: string;
    memoriesCount?: number;
    ragCount?: number;
    kgCount?: number;
    improvingNow?: boolean;
  }
): TaskPlan {
  const annotatedSteps = annotateTaskPlanSteps(plan.steps, plan.language);
  const nextExecutionState: MasterBrainExecutionState =
    opts?.executionState ??
    plan.executionState ??
    (plan.status === 'completed'
      ? 'completed'
      : plan.status === 'failed'
      ? 'failed'
      : plan.status === 'in_progress'
      ? 'running'
      : 'idle');

  const stageProgress = computeStageProgress(
    {
      ...plan,
      executionState: nextExecutionState,
      steps: annotatedSteps,
    },
    opts
  );

  return {
    ...plan,
    executionState: nextExecutionState,
    steps: stageProgress ? annotatedSteps : annotatedSteps,
    currentStage: deriveCurrentStage(stageProgress),
    stageProgress,
  };
}

export function isRecoverableExecutionError(params: {
  status?: number;
  code?: string;
  message?: string;
}): boolean {
  const msg = (params.message || '').toLowerCase();
  const code = (params.code || '').toUpperCase();
  const status = params.status;

  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  if (
    code === 'CONCURRENT_REQUEST_IN_PROGRESS' ||
    code === 'DUPLICATE_REQUEST_BLOCKED' ||
    code === 'GEMINI_RATE_LIMIT' ||
    code === 'GEMINI_TIMEOUT' ||
    code === 'NETWORK_ERROR'
  ) {
    return true;
  }
  if (status === 408 || status === 409 || status === 429 || (status !== undefined && status >= 500)) {
    return true;
  }
  if (
    /timeout|timed out|rate limit|quota|temporarily|unavailable|network|failed to fetch|econnreset|socket/i.test(
      msg
    )
  ) {
    return true;
  }
  return false;
}
