import {
  normalizeMasterBrainSteps,
  runLocalFirstSpecialistFallback,
  runSpecialistAgent,
  generateMasterBrainPlan,
} from './gemini.ts';
import {
  isOpenRouterAvailable,
  isProviderConfigured,
  isProviderInCooldown,
} from './modelRouter.ts';
import {
  formatKnowledgeGraphPromptContext,
} from './knowledgeGraph.ts';
import {
  getWorkspaceUsageSummary,
  ingestExtractedKnowledgeIntoGraph,
  insertAgentRun,
  listAgentRuns,
  listMemories,
  queryKnowledgeGraph,
  queryRagHybrid,
  recordApiUsageEvent,
  saveOrchestrationRun,
} from './db.ts';
import { estimateTokensFromText } from './modelRouter.ts';
import { formatRagPromptContext } from './ragEngine.ts';
import { auditResearchSources } from './webResearch.ts';
import type {
  AgentConflict,
  AgentRun,
  KgQueryResult,
  LanguageCode,
  MemoryEntry,
  OrchestrationImprovementReport,
  OrchestrationRun,
  OrchestrationSharedKnowledgeSummary,
  OrchestrationSubtask,
  OrchestrationWorkflowStage,
  RagCitation,
  SpecialistAgentId,
  TaskPlan,
  VerificationResult,
  WebResearchSource,
} from '../shared/types.ts';

export type PlanGeneratorFn = (params: {
  goal: string;
  language: LanguageCode;
  conversationId: string;
  memories: MemoryEntry[];
  ragCitations?: RagCitation[];
  kgResult?: KgQueryResult;
}) => Promise<TaskPlan>;

export type SpecialistRunnerFn = typeof runSpecialistAgent;

export interface OrchestrateTaskInput {
  workspaceId: string;
  goal: string;
  language?: LanguageCode;
  useGemini?: boolean;
  allowedDomains?: string[];
  blockedDomains?: string[];
  approvedStepKeys?: string[];
  stepTimeoutMs?: number;
  totalTimeoutMs?: number;
  persistVerifiedFindings?: boolean;
  planRunner?: PlanGeneratorFn;
  specialistRunner?: SpecialistRunnerFn;
}

const SENSITIVE_ACTION_PATTERN =
  /\b(submit|purchase|checkout|pay|transfer|delete\s+account|post\s+tweet|send\s+email|login\s+with|password|credential|fill\s+form|webhook)\b/i;

function buildTimeoutSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Step exceeded timeout of ${timeoutMs}ms`));
  }, timeoutMs);

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason ?? new Error('Orchestration timeout exceeded'));
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
}

export function buildDeterministicSubtasks(
  goal: string,
  language: LanguageCode,
  shared: {
    memories: MemoryEntry[];
    ragCitations: RagCitation[];
    kgResult: KgQueryResult;
  }
): OrchestrationSubtask[] {
  const lower = goal.toLowerCase();
  const drafts: Array<{
    title: string;
    agent: SpecialistAgentId;
    action: string;
    rationale: string;
  }> = [];

  const hasUrl = /https?:\/\/[^\s]+/i.test(goal);
  const needsBrowser =
    hasUrl ||
    /\b(open|visit|browse|navigate|click|press|tap|button|screenshot|scrape|webpage|website|observe\s+(?:the\s+)?(?:screen|screenshot|ui)|visual(?:ly)?\s+(?:inspect|observe|identify|verify)|ui\s+element|action\s+agent|sima)\b|સ્ક્રીનશોટ|ક્લિક|बटन|स्क्रीनशॉट/i.test(
      lower
    );
  const needsResearch =
    /\b(research|search|latest|news|compare|verify online|discover|web|sources?)\b/i.test(lower);
  const needsCoding =
    /\b(code|typescript|javascript|python|sql|sqlite|react|api|endpoint|bug|fix|refactor|function|architecture|schema)\b/i.test(
      lower
    );
  const needsMemory =
    shared.memories.length > 0 ||
    shared.kgResult.entities.length > 0 ||
    shared.ragCitations.length > 0 ||
    /\b(remember|memory|vault|history|what do you know|my project|preferences?)\b/i.test(lower);

  const needsSecurity =
    /\b(secur(?:e|ity)|audit|risk|vulnerab|secret|ssrf|xss|csrf|injection|privacy|protect(?:\s+data)?|auth|safety)\b|સુરક્ષા|જોખમ|सुरक्षा|जोखिम/i.test(
      lower
    );
  const needsAutomation =
    /\b(automate|automation|workflow|webhook|activepieces|n8n|pipeline|cron|trigger)\b|ઓટોમેશન|વર્કફ્લો|ऑटोमेशन|वर्कफ़्लो/i.test(
      lower
    );
  const needsCreative =
    /\b(creative|script|story|storyboard|cartoon|video\s+prompt|hook|content\s+idea|campaign)\b|સ્ક્રિપ્ટ|વાર્તા|ક્રિએટિવ|स्क्रिप्ट|कहानी|क्रिएटिव/i.test(
      lower
    );
  const needsBusiness =
    /\b(business|income|monetiz|revenue|saas|pricing|client|startup|legal\s+earning)\b|બિઝનેસ|આવક|बिज़नेस|आय/i.test(
      lower
    );
  const needsInnovation =
    /\b(future\s+ai|innovation|world\s+model|self[- ]improv|multi[- ]agent|computer[- ]use|open[- ]source\s+ai|emerging\s+tech|model\s+orchestration)\b|નવીન|ઇનોવેશન|ભવિષ્ય|नवाचार|भविष्य/i.test(
      lower
    );
  const needsDataIntelligence =
    /\b(analytics|telemetry|dataset|kpi|metrics\s+pipeline|etl|data\s+intelligence|data\s+warehouse)\b/i.test(
      lower
    );
  const needsVideoProduction =
    /\b(video\s+production|video\s+prompt|storyboard|kling|luma|runway|pika|srt\s+subtitle)\b/i.test(
      lower
    );
  const needsVoiceIntelligence =
    /\b(voice|speech[- ]to[- ]text|text[- ]to[- ]speech|stt|tts|whisper|piper|audio\s+assistant)\b/i.test(
      lower
    );
  const needsLanguageIntelligence =
    /\b(translat|localiz|gujarati\s+and\s+hindi|multilingual\s+terminology|language\s+intelligence)\b/i.test(
      lower
    );
  const needsEducation =
    /\b(teach|tutorial|course|study\s+roadmap|curriculum|lesson|learn\s+step|education)\b/i.test(
      lower
    );
  const needsProductArchitect =
    /\b(prd|product\s+architect|mvp\s+scope|user\s+journey|system\s+blueprint|wireframe)\b/i.test(
      lower
    );
  const needsCustomerSupport =
    /\b(customer\s+support|helpdesk|faq|support\s+playbook|onboarding\s+triage)\b/i.test(lower);
  const needsFinanceIntelligence =
    /\b(finance|budget\s+cap|unit\s+economics|api\s+cost|roi|pricing\s+analysis)\b/i.test(lower);
  const needsTesting =
    /\b(unit\s+test|integration\s+test|qa\s+plan|regression\s+test|test\s+suite|test\s+coverage)\b/i.test(
      lower
    );
  const needsStrategy =
    /\b(strategy|roadmap|prioritiz|p0\/p1|long[- ]term\s+plan|ecosystem\s+plan)\b/i.test(lower);

  const hasMatchedKnowledge =
    shared.memories.length > 0 ||
    shared.kgResult.entities.length > 0 ||
    shared.ragCitations.length > 0;
  const explicitMemoryPrompt =
    /\b(remember|memory|vault|history|what do you know|my project|preferences?)\b/i.test(lower);

  if (needsBrowser) {
    drafts.push({
      title:
        language === 'hi'
          ? 'सुरक्षित ब्राउज़र निष्पादन'
          : language === 'gu'
          ? 'સુરક્ષિત બ્રાઉઝર અમલીકરણ'
          : 'Safe Browser Inspection',
      agent: 'browser',
      action: goal,
      rationale: 'Inspect live page content safely under domain and security policies.',
    });
  } else if (needsResearch) {
    drafts.push({
      title:
        language === 'hi'
          ? 'लाइव वेब अनुसंधान'
          : language === 'gu'
          ? 'લાઇવ વેબ સંશોધન'
          : 'Conduct Live Research',
      agent: 'research',
      action: goal,
      rationale: 'Gather corroborating evidence from live public web sources.',
    });
  }

  if (needsSecurity) {
    drafts.push({
      title:
        language === 'hi'
          ? 'सुरक्षा एवं जोखिम ऑडिट'
          : language === 'gu'
          ? 'સુરક્ષા અને જોખમ ઓડિટ'
          : 'Security & Risk Audit',
      agent: 'security',
      action: `Audit security risks, secret boundaries, and data protection controls for: ${goal}`,
      rationale: 'Identify vulnerabilities and protect sensitive data before execution.',
    });
  }

  if (needsInnovation && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'भविष्य की AI तकनीक एवं नवाचार शोध'
          : language === 'gu'
          ? 'ભવિષ્યની AI ટેક્નોલોજી અને ઇનોવેશન શોધ'
          : 'Future AI Technology & Innovation Analysis',
      agent: 'innovation',
      action: goal,
      rationale: 'Map emerging AI patterns into practical, verifiable engineering upgrades.',
    });
  }

  if (needsAutomation && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'ऑटोमेशन वर्कफ़्लो योजना'
          : language === 'gu'
          ? 'ઓટોમેશન વર્કફ્લો આયોજન'
          : 'Automation Workflow Blueprint',
      agent: 'automation',
      action: goal,
      rationale: 'Plan reliable webhook/Activepieces triggers, $0 fallbacks, and manual approval gates.',
    });
  }

  if (needsVideoProduction && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'वीडियो प्रोडक्शन और स्टोरीबोर्ड'
          : language === 'gu'
          ? 'વિડિયો પ્રોડક્શન અને સ્ટોરીબોર્ડ'
          : 'Video Production & Scene Prompts',
      agent: 'video_production',
      action: goal,
      rationale: 'Generate multilingual scene prompts, camera pacing, and SRT captions at $0.',
    });
  } else if (needsCreative && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'क्रिएटिव स्क्रिप्ट एवं कॉन्सेप्ट निर्माण'
          : language === 'gu'
          ? 'ક્રિએટિવ સ્ક્રિપ્ટ અને કોન્સેપ્ટ નિર્માણ'
          : 'Creative Concept & Script Design',
      agent: 'creative',
      action: goal,
      rationale: 'Generate clear, multilingual creative scripts, visual hooks, and structured storyboards.',
    });
  }

  if (needsBusiness && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'वैध व्यवसाय एवं आय रणनीति'
          : language === 'gu'
          ? 'કાયદેસર બિઝનેસ અને આવક વ્યૂહરચના'
          : 'Legal Business & Revenue Strategy',
      agent: 'business',
      action: goal,
      rationale: 'Evaluate ethical, legal monetization paths with zero/low-cost validation.',
    });
  }

  if (needsDataIntelligence && drafts.length < 5) {
    drafts.push({
      title: 'Data Intelligence & Telemetry Design',
      agent: 'data_intelligence',
      action: goal,
      rationale: 'Structure verified metrics, SQLite schemas, and KPI pipelines.',
    });
  }
  if (needsVoiceIntelligence && drafts.length < 5) {
    drafts.push({
      title: 'Voice Intelligence & STT/TTS Plan',
      agent: 'voice_intelligence',
      action: goal,
      rationale: 'Design low-cost EN/HI/GU voice workflows with Web Speech & Whisper/Piper.',
    });
  }
  if (needsLanguageIntelligence && drafts.length < 5) {
    drafts.push({
      title: 'Multilingual Localization Alignment',
      agent: 'language_intelligence',
      action: goal,
      rationale: 'Align English, Hindi, and Gujarati scripts cleanly.',
    });
  }
  if (needsEducation && drafts.length < 5) {
    drafts.push({
      title: 'Structured Learning Roadmap',
      agent: 'education',
      action: goal,
      rationale: 'Create progressive study milestones and free exercises.',
    });
  }
  if (needsProductArchitect && drafts.length < 5) {
    drafts.push({
      title: 'Product Architecture & PRD',
      agent: 'product_architect',
      action: goal,
      rationale: 'Define clean MVP boundaries and modular specs.',
    });
  }
  if (needsCustomerSupport && drafts.length < 5) {
    drafts.push({
      title: 'Customer Support Playbook',
      agent: 'customer_support',
      action: goal,
      rationale: 'Prepare diagnostic steps and honest resolution scripts.',
    });
  }
  if (needsFinanceIntelligence && drafts.length < 5) {
    drafts.push({
      title: 'Finance & Zero-Cost Budget Audit',
      agent: 'finance_intelligence',
      action: goal,
      rationale: 'Enforce $0 free-tier boundaries and cost analysis.',
    });
  }
  if (needsTesting && drafts.length < 5) {
    drafts.push({
      title: 'QA & Regression Test Plan',
      agent: 'testing',
      action: goal,
      rationale: 'Verify type safety, edge cases, and non-degraded workflows.',
    });
  }
  if (needsStrategy && drafts.length < 5) {
    drafts.push({
      title: 'Prioritized Execution Strategy',
      agent: 'strategy',
      action: goal,
      rationale: 'Sequence P0/P1/P2 roadmap milestones safely.',
    });
  }

  if (needsCoding && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'तकनीकी और कोड डिज़ाइन'
          : language === 'gu'
          ? 'ટેકનિકલ અને કોડ ડિઝાઇન'
          : 'Engineering & Code Design',
      agent: 'coding',
      action: `Design a clean, secure technical implementation proposal (read-only guidance, no silent file changes) for: ${goal}`,
      rationale: 'Produce maintainable TypeScript/architecture guidance.',
    });
  }

  if ((explicitMemoryPrompt || (hasMatchedKnowledge && drafts.length < 5)) && needsMemory && drafts.length < 5) {
    drafts.push({
      title:
        language === 'hi'
          ? 'स्मृति और ज्ञान ग्राफ़ संदर्भ प्राप्त करें'
          : language === 'gu'
          ? 'મેમરી અને જ્ઞાન ગ્રાફ સંદર્ભ મેળવો'
          : 'Gather Memory, RAG & Knowledge Graph Context',
      agent: 'memory',
      action: `Retrieve and summarize authorized workspace facts from Memory Vault, Hybrid RAG, and Knowledge Graph relevant to: ${goal}`,
      rationale: 'Anchor execution in verified workspace facts before external or analytical work.',
    });
  }

  // Always include Solver synthesis when we haven't covered direct reasoning yet or for short goals
  if (drafts.length === 0 || drafts.length < 3) {
    drafts.push({
      title:
        language === 'hi'
          ? 'विश्लेषण और समाधान संश्लेषण'
          : language === 'gu'
          ? 'વિશ્લેષણ અને ઉકેલ સંશ્લેષણ'
          : 'Synthesize Structured Solution',
      agent: 'solver',
      action: `Synthesize all shared knowledge and specialist findings into a clear, actionable solution for: ${goal}`,
      rationale: 'Combine evidence across domains and resolve gaps.',
    });
  }

  const normalized = normalizeMasterBrainSteps(drafts.slice(0, 5), goal, 'high');
  return normalized.map((s) => ({
    id: s.id,
    stepNumber: s.stepNumber,
    title: s.title,
    agent: s.agent,
    action: s.action,
    rationale: s.rationale,
    status: 'pending',
  }));
}

function extractTopicAssertions(text: string): Array<{
  topic: string;
  value: string;
  polarity?: 'positive' | 'negative';
}> {
  const assertions: Array<{
    topic: string;
    value: string;
    polarity?: 'positive' | 'negative';
  }> = [];
  const lower = text.toLowerCase();

  // Key: value or "topic is/uses/runs on value"
  const metricPatterns: Array<{ topic: string; regex: RegExp }> = [
    { topic: 'port', regex: /\bport(?:\s+number)?\s*(?:is|=|:|on|to)?\s*(\d{2,5})\b/gi },
    { topic: 'version', regex: /\b(?:version|node|nodejs|node\.js|v)\s*(?:is|=|:)?\s*v?(\d+(?:\.\d+){0,2})\b/gi },
    { topic: 'timeout', regex: /\btimeout\s*(?:is|=|:)?\s*(\d+\s*(?:ms|s|sec|seconds|min|minutes)?)\b/gi },
    { topic: 'database', regex: /\b(?:database|storage|db|engine)\s*(?:is|uses|runs\s+on|:)\s*(sqlite|postgres|postgresql|mysql|mongodb|firestore|redis)\b/gi },
    { topic: 'framework', regex: /\b(?:framework|frontend|ui)\s*(?:is|uses|:)\s*(react|vue|angular|svelte|next\.js|vite)\b/gi },
    { topic: 'status', regex: /\b(?:is|status|result)\s+(not\s+supported|unsupported|supported|deprecated|enabled|disabled|recommended|not\s+recommended)\b/gi },
  ];

  for (const { topic, regex } of metricPatterns) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(lower)) !== null) {
      const val = m[1].replace(/\s+/g, ' ').trim();
      let polarity: 'positive' | 'negative' | undefined;
      if (topic === 'status') {
        polarity =
          val.includes('not ') || val === 'unsupported' || val === 'deprecated' || val === 'disabled'
            ? 'negative'
            : 'positive';
      }
      assertions.push({ topic, value: val, polarity });
    }
    regex.lastIndex = 0;
  }

  return assertions;
}

export function detectAgentConflicts(params: {
  subtasks: OrchestrationSubtask[];
  memories: MemoryEntry[];
  kgResult: KgQueryResult;
  ragCitations: RagCitation[];
}): AgentConflict[] {
  const conflicts: AgentConflict[] = [];
  const seenKeys = new Set<string>();

  type ClaimSource = {
    label: string;
    trustLevel: 'user_verified' | 'untrusted_external';
    text: string;
  };

  const sourcesToCompare: ClaimSource[] = [];

  for (const mem of params.memories.slice(0, 12)) {
    sourcesToCompare.push({
      label: `Memory Vault (${mem.title})`,
      trustLevel: 'user_verified',
      text: `${mem.title}: ${mem.content}`,
    });
  }

  for (const entity of params.kgResult.entities) {
    sourcesToCompare.push({
      label: `Knowledge Graph (${entity.name})`,
      trustLevel: entity.trustLevel,
      text: `${entity.name}: ${entity.description}`,
    });
  }

  for (const cit of params.ragCitations) {
    sourcesToCompare.push({
      label: `RAG [${cit.citationId}] (${cit.title})`,
      trustLevel: cit.trustLevel,
      text: cit.snippet,
    });
  }

  for (const st of params.subtasks) {
    if (st.agent === 'verification') continue;
    if ((st.status === 'completed' || st.status === 'recovered') && st.output) {
      const hasUntrustedSources = Boolean(st.sources && st.sources.length > 0);
      sourcesToCompare.push({
        label: `Step ${st.stepNumber} (${st.agent.toUpperCase()})`,
        trustLevel: hasUntrustedSources ? 'untrusted_external' : 'user_verified',
        text: st.output,
      });
    }
  }

  const extractedBySource = sourcesToCompare.map((s) => ({
    source: s,
    assertions: extractTopicAssertions(s.text),
  }));

  for (let i = 0; i < extractedBySource.length; i++) {
    for (let j = i + 1; j < extractedBySource.length; j++) {
      const a = extractedBySource[i];
      const b = extractedBySource[j];
      if (a.source.label === b.source.label) continue;

      for (const assertA of a.assertions) {
        for (const assertB of b.assertions) {
          if (assertA.topic !== assertB.topic) continue;
          const valuesDiffer = assertA.value !== assertB.value;
          const polarityDiffers =
            Boolean(assertA.polarity && assertB.polarity && assertA.polarity !== assertB.polarity);
          if (!valuesDiffer && !polarityDiffers) continue;

          const pairSignature = [
            assertA.topic,
            [assertA.value, assertB.value].sort().join('|'),
          ].join('::');
          if (seenKeys.has(pairSignature)) continue;
          seenKeys.add(pairSignature);

          const isTrustConflict = a.source.trustLevel !== b.source.trustLevel;
          const kind: AgentConflict['kind'] = isTrustConflict
            ? 'policy_or_trust'
            : assertA.topic === 'version'
            ? 'version'
            : /^\d/.test(assertA.value)
            ? 'numerical'
            : 'factual';

          const severity: AgentConflict['severity'] = isTrustConflict
            ? 'high'
            : kind === 'numerical' || kind === 'version'
            ? 'medium'
            : 'high';

          const resolvedByUserPrecedence = isTrustConflict;
          const verifiedLabel =
            a.source.trustLevel === 'user_verified' ? a.source.label : b.source.label;
          const verifiedValue =
            a.source.trustLevel === 'user_verified' ? assertA.value : assertB.value;

          conflicts.push({
            id: `conf_${Date.now()}_${conflicts.length + 1}`,
            topic: assertA.topic,
            severity,
            kind,
            sourceA: {
              label: a.source.label,
              claim: `${assertA.topic}: ${assertA.value}`,
              trustLevel: a.source.trustLevel,
            },
            sourceB: {
              label: b.source.label,
              claim: `${assertB.topic}: ${assertB.value}`,
              trustLevel: b.source.trustLevel,
            },
            resolvedBy: resolvedByUserPrecedence ? 'user_verified_precedence' : 'unresolved',
            resolution: resolvedByUserPrecedence
              ? `Prioritized user-verified record (${verifiedLabel}: "${verifiedValue}") over untrusted external claim; flagged for audit.`
              : `Conflicting values detected ("${assertA.value}" vs "${assertB.value}") — submitted to Verification Agent for resolution.`,
          });
        }
      }
    }
  }

  return conflicts.slice(0, 10);
}

function buildLocalRecoveryOutput(params: {
  subtask: OrchestrationSubtask;
  errorMessage: string;
  language: LanguageCode;
  memories: MemoryEntry[];
  ragCitations: RagCitation[];
  kgResult: KgQueryResult;
}): { output: string; strategy: string } {
  const lines: string[] = [
    `[Recovered Safely after step failure: ${params.errorMessage}]`,
  ];

  if (
    params.subtask.agent === 'creative' ||
    params.subtask.agent === 'automation' ||
    params.subtask.agent === 'security' ||
    params.subtask.agent === 'business' ||
    params.subtask.agent === 'innovation'
  ) {
    const specialistFallback = runLocalFirstSpecialistFallback({
      agentId: params.subtask.agent,
      prompt: params.subtask.action,
      language: params.language,
      memories: params.memories,
      ragCitations: params.ragCitations,
      kgResult: params.kgResult,
      reason: params.errorMessage,
    });
    return {
      output: `${lines[0]}\n\n${specialistFallback}`,
      strategy: `deterministic_${params.subtask.agent}_fallback`,
    };
  }

  if (params.subtask.agent === 'research' || params.subtask.agent === 'browser') {
    lines.push(
      'External live web/browser step was unavailable or timed out. Falling back strictly to authorized local workspace knowledge (no fabricated external URLs):'
    );
  } else {
    lines.push(
      'Model/specialist call encountered an error or rate limit. Falling back to deterministic local knowledge synthesis:'
    );
  }

  if (params.memories.length > 0) {
    lines.push(
      'Relevant Memory Vault Records:',
      ...params.memories.slice(0, 3).map((m) => `- **${m.title}** (${m.category}): ${m.content.slice(0, 220)}`)
    );
  }

  if (params.ragCitations.length > 0) {
    lines.push(
      'Relevant Hybrid RAG Excerpts:',
      ...params.ragCitations.slice(0, 3).map((c) => `- [${c.citationId}] ${c.title}: ${c.snippet.slice(0, 220)}`)
    );
  }

  if (params.kgResult.entities.length > 0) {
    lines.push(
      'Relevant Knowledge Graph Entities:',
      ...params.kgResult.entities
        .slice(0, 4)
        .map((e) => `- [${e.citationId}] ${e.name} (${e.entityType}, conf=${e.confidence.toFixed(2)}): ${e.description.slice(0, 180)}`)
    );
  }

  if (
    params.memories.length === 0 &&
    params.ragCitations.length === 0 &&
    params.kgResult.entities.length === 0
  ) {
    lines.push('No prior workspace memory, RAG document, or Knowledge Graph node matched this query.');
  }

  return {
    output: lines.join('\n'),
    strategy:
      params.subtask.agent === 'research' || params.subtask.agent === 'browser'
        ? 'workspace_knowledge_fallback_without_fabrication'
        : 'deterministic_local_synthesis',
  };
}

function buildDeterministicVerificationAudit(params: {
  subtasks: OrchestrationSubtask[];
  conflicts: AgentConflict[];
  priorSources: WebResearchSource[];
}): VerificationResult {
  const nonVerif = params.subtasks.filter((s) => s.agent !== 'verification');
  const priorOutputsText = nonVerif.map((s) => s.output || '').join('\n');
  const urlAudit = auditResearchSources(priorOutputsText, params.priorSources);

  const failures: string[] = [...urlAudit.failures];
  const checkedItems: string[] = [
    ...urlAudit.checkedItems,
    `Audited ${nonVerif.length} specialist subtask(s).`,
    `Conflict check inspected ${params.conflicts.length} potential contradiction(s).`,
  ];
  const recommendations: string[] = [];

  const failedSteps = nonVerif.filter((s) => s.status === 'failed');
  if (failedSteps.length > 0) {
    failures.push(`${failedSteps.length} specialist step(s) failed without recovery.`);
  }

  const unresolvedConflicts = params.conflicts.filter((c) => c.resolvedBy === 'unresolved');
  if (unresolvedConflicts.length > 0) {
    failures.push(
      `Unresolved agent contradiction(s) on: ${unresolvedConflicts.map((c) => c.topic).join(', ')}.`
    );
    recommendations.push('Review the conflicting specialist outputs and confirm the authoritative value in Memory Vault or Knowledge Graph.');
  }

  const recoveredSteps = nonVerif.filter((s) => s.status === 'recovered');
  if (recoveredSteps.length > 0) {
    recommendations.push(
      `${recoveredSteps.length} step(s) recovered via local fallback; retry when external connectivity/quota is available for live enrichment.`
    );
  }

  const passed = failures.length === 0;
  return {
    passed,
    verdict: passed ? 'PASS' : 'FAIL',
    summary: passed
      ? 'All executed specialist outputs, knowledge boundaries, and source grounding checks passed audit.'
      : `Verification flagged ${failures.length} issue(s) requiring attention.`,
    checkedItems,
    failures,
    recommendations,
    verifiedUrls: urlAudit.verifiedUrls,
    unverifiedUrls: urlAudit.unverifiedUrls,
    sourceAuditStatus: urlAudit.sourceAuditStatus,
  };
}

export function buildContinuousImprovementReport(params: {
  goal: string;
  language: LanguageCode;
  subtasks: OrchestrationSubtask[];
  conflicts: AgentConflict[];
  verification?: VerificationResult;
  sharedKnowledge: OrchestrationSharedKnowledgeSummary;
  degradedMode: boolean;
  usedGemini: boolean;
  usedOpenRouter: boolean;
}): OrchestrationImprovementReport {
  const mistakesAnalyzed: string[] = [];
  const weaknessesIdentified: string[] = [];
  const suggestedImprovements: string[] = [];
  const preDeployChecks: string[] = [
    'Confirm TypeScript build & static checks pass after any code or workflow edit.',
    'Confirm zero secrets or webhook tokens leak into frontend payloads or responses.',
  ];

  const recovered = params.subtasks.filter((s) => s.status === 'recovered');
  const failed = params.subtasks.filter((s) => s.status === 'failed');

  for (const s of failed) {
    mistakesAnalyzed.push(`Step ${s.stepNumber} (${s.agent}) failed: ${s.error || 'unknown failure'}.`);
  }
  for (const s of recovered) {
    mistakesAnalyzed.push(
      `Step ${s.stepNumber} (${s.agent}) required fallback recovery (${s.recoveryStrategy || 'local'}): ${s.recoveredFromError || 'transient issue'}.`
    );
  }
  if (params.verification && !params.verification.passed) {
    for (const f of params.verification.failures) {
      mistakesAnalyzed.push(`Verification flagged: ${f}`);
    }
  }
  if (mistakesAnalyzed.length === 0) {
    mistakesAnalyzed.push('No execution mistakes or verification failures observed in this run.');
  }

  if (params.degradedMode && !params.usedGemini && !params.usedOpenRouter) {
    weaknessesIdentified.push(
      'Executed without external LLM reasoning ($0 deterministic mode active; deep creative/synthesis enrichment requires configured Gemini or OpenRouter key).'
    );
    suggestedImprovements.push(
      'Optional: configure free OpenRouter (openrouter/free) or Gemini API key for richer cross-domain synthesis while keeping $0 fallback.'
    );
  }
  if (params.sharedKnowledge.memoryCount === 0 && params.sharedKnowledge.ragCitationCount === 0) {
    weaknessesIdentified.push('No workspace Memory Vault or RAG records matched this goal yet.');
    suggestedImprovements.push(
      'Save verified outcomes to Memory Vault or ingest reference notes into Hybrid RAG for stronger future grounding.'
    );
  }
  if (params.conflicts.some((c) => c.resolvedBy === 'unresolved')) {
    weaknessesIdentified.push('Unresolved contradiction remained between specialist claims.');
    suggestedImprovements.push('Pin the authoritative value in Memory Vault or Knowledge Graph and re-run verification.');
  }
  if (weaknessesIdentified.length === 0) {
    weaknessesIdentified.push('Grounded knowledge context and verification checks completed cleanly.');
  }
  if (suggestedImprovements.length === 0) {
    suggestedImprovements.push('Continue monitoring source URLs and preserving existing verified integrations.');
  }

  if (params.subtasks.some((s) => s.agent === 'automation' || s.agent === 'coding')) {
    preDeployChecks.push('Test automation triggers in /test sample mode or isolated test suite before live dispatch.');
  }

  return {
    mistakesAnalyzed,
    weaknessesIdentified,
    suggestedImprovements,
    preDeployChecks,
    generatedAt: new Date().toISOString(),
  };
}

function buildWorkflowStages(params: {
  goal: string;
  subtasks: OrchestrationSubtask[];
  sharedKnowledge: OrchestrationSharedKnowledgeSummary;
  sources: WebResearchSource[];
  verification?: VerificationResult;
  improvementReport: OrchestrationImprovementReport;
  usedGemini: boolean;
  degradedMode: boolean;
}): OrchestrationWorkflowStage[] {
  const hasResearchOrBrowser = params.subtasks.some(
    (s) => (s.agent === 'research' || s.agent === 'browser') && s.status !== 'failed'
  );
  const executedCount = params.subtasks.filter(
    (s) => s.agent !== 'verification' && (s.status === 'completed' || s.status === 'recovered')
  ).length;
  const hasFailures = params.subtasks.some((s) => s.status === 'failed');

  return [
    {
      stage: 'understand',
      label: 'UNDERSTAND',
      status: 'completed',
      detail: `Parsed goal (${params.goal.slice(0, 72)}) & loaded ${params.sharedKnowledge.memoryCount} memories.`,
    },
    {
      stage: 'analyze',
      label: 'ANALYZE',
      status: 'completed',
      detail: `Hybrid RAG (${params.sharedKnowledge.ragCitationCount}) + KG (${params.sharedKnowledge.kgEntityCount} entities) inspected.`,
    },
    {
      stage: 'research',
      label: 'RESEARCH',
      status: hasResearchOrBrowser || params.sources.length > 0 ? 'completed' : 'skipped',
      detail:
        params.sources.length > 0
          ? `Retrieved ${params.sources.length} grounded web source(s).`
          : hasResearchOrBrowser
          ? 'Research/Browser specialist checked external context.'
          : 'Local knowledge sufficient; no live web crawl needed.',
    },
    {
      stage: 'plan',
      label: 'PLAN',
      status: 'completed',
      detail: `Decomposed into ${params.subtasks.length} specialist step(s) (${params.usedGemini ? 'LLM plan' : 'deterministic $0 plan'}).`,
    },
    {
      stage: 'execute',
      label: 'EXECUTE',
      status: hasFailures ? 'attention' : 'completed',
      detail: `Executed ${executedCount} specialist step(s)${params.degradedMode ? ' with $0 fallback protection' : ''}.`,
    },
    {
      stage: 'verify',
      label: 'VERIFY',
      status: params.verification?.passed ? 'completed' : 'attention',
      detail: params.verification?.summary || 'Verification audit completed.',
    },
    {
      stage: 'improve',
      label: 'IMPROVE',
      status: 'completed',
      detail: `Analyzed ${params.improvementReport.mistakesAnalyzed.length} finding(s) & ${params.improvementReport.suggestedImprovements.length} improvement(s).`,
    },
  ];
}

function buildCombinedFinalAnswer(params: {
  goal: string;
  language: LanguageCode;
  subtasks: OrchestrationSubtask[];
  conflicts: AgentConflict[];
  verification?: VerificationResult;
  ragCitations: RagCitation[];
  kgResult: KgQueryResult;
  degradedMode: boolean;
  improvementReport?: OrchestrationImprovementReport;
}): string {
  const sections: string[] = [];
  const completedSpecialists = params.subtasks.filter(
    (s) => s.agent !== 'verification' && (s.status === 'completed' || s.status === 'recovered') && s.output
  );

  if (completedSpecialists.length > 0) {
    sections.push(
      ...completedSpecialists.map(
        (s) =>
          `### Step ${s.stepNumber} — ${s.title} (${s.agent.toUpperCase()}${s.status === 'recovered' ? ' · RECOVERED' : ''})\n${s.output}`
      )
    );
  } else {
    sections.push(`No specialist subtasks completed for: ${params.goal}`);
  }

  if (params.conflicts.length > 0) {
    sections.push(
      '### Conflict Audit & Resolution',
      ...params.conflicts.map(
        (c) =>
          `- **${c.topic.toUpperCase()} (${c.severity})**: ${c.sourceA.label} (${c.sourceA.claim}) vs ${c.sourceB.label} (${c.sourceB.claim}) -> *${c.resolution || c.resolvedBy}*`
      )
    );
  }

  if (params.kgResult.entities.length > 0) {
    sections.push(
      '### Knowledge Graph Grounding',
      ...params.kgResult.entities
        .slice(0, 5)
        .map(
          (e) =>
            `- [${e.citationId}] **${e.name}** (${e.entityType}, conf=${Math.round(e.confidence * 100)}%, ${e.trustLevel}) — ${e.sourceSummary}`
        )
    );
  }

  if (params.ragCitations.length > 0) {
    sections.push(
      '### Referenced Knowledge Sources',
      ...params.ragCitations
        .slice(0, 5)
        .map(
          (r) =>
            `- [${r.citationId}] **${r.title}** (${r.sourceType}, ${r.trustLevel})${r.sourceUrl ? ` — ${r.sourceUrl}` : ''}`
        )
    );
  }

  if (params.verification) {
    sections.push(
      `### Verification Verdict: ${params.verification.verdict}`,
      params.verification.summary
    );
    if (params.verification.failures.length > 0) {
      sections.push(...params.verification.failures.map((f) => `- Issue: ${f}`));
    }
  }

  if (params.improvementReport) {
    const improveTitle =
      params.language === 'hi'
        ? '### निरंतर सुधार विश्लेषण (IMPROVE)'
        : params.language === 'gu'
        ? '### સતત સુધારણા વિશ્લેષણ (IMPROVE)'
        : '### Continuous Improvement Analysis (IMPROVE)';
    sections.push(
      improveTitle,
      [
        ...params.improvementReport.weaknessesIdentified.map((w) => `- Weakness: ${w}`),
        ...params.improvementReport.suggestedImprovements.map((imp) => `- Improvement: ${imp}`),
      ].join('\n')
    );
  }

  if (params.degradedMode) {
    sections.push(
      '_Note: Executed in resilient local/fallback orchestration mode without full LLM planning to preserve availability and API quota._'
    );
  }

  return sections.join('\n\n');
}

export async function orchestrateMultiAgentTask(
  input: OrchestrateTaskInput
): Promise<OrchestrationRun> {
  const started = Date.now();
  const now = new Date().toISOString();
  const language: LanguageCode = input.language ?? 'en';
  const goal = input.goal.trim();
  if (!goal) {
    throw new Error('Goal is required for multi-agent orchestration.');
  }

  const runId = `orch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const stepTimeoutMs = Math.min(45_000, Math.max(500, input.stepTimeoutMs ?? 15_000));
  const totalTimeoutMs = Math.min(90_000, Math.max(stepTimeoutMs, input.totalTimeoutMs ?? 45_000));

  const rootController = new AbortController();
  const rootTimer = setTimeout(() => {
    rootController.abort(new Error(`Orchestration exceeded total timeout of ${totalTimeoutMs}ms`));
  }, totalTimeoutMs);

  try {
    // 1. Hydrate authorized Shared Knowledge ONCE for the workspace
    const memories = listMemories(input.workspaceId);
    const ragCitations = queryRagHybrid({
      workspaceId: input.workspaceId,
      query: goal,
      topK: 6,
    });
    const kgResult = queryKnowledgeGraph({
      workspaceId: input.workspaceId,
      query: goal,
      topK: 6,
    });

    const recentRuns = listAgentRuns(input.workspaceId)
      .filter((r) => r.status === 'completed' && (!r.verification || r.verification.passed))
      .slice(0, 2);

    const untrustedSourceCount =
      ragCitations.filter((c) => c.trustLevel === 'untrusted_external').length +
      kgResult.entities.filter((e) => e.trustLevel === 'untrusted_external').length;

    const sharedKnowledge: OrchestrationSharedKnowledgeSummary = {
      memoryCount: memories.length,
      ragCitationCount: ragCitations.length,
      kgEntityCount: kgResult.entities.length,
      kgRelationCount: kgResult.relations.length,
      recentVerifiedRunsUsed: recentRuns.length,
      untrustedSourceCount,
    };

    // 2. Decompose complex goal into bounded subtasks
    let usedGemini = false;
    let usedOpenRouter = false;
    let degradedMode = false;
    let totalOrchestrationCostUsd = 0;
    let totalOrchestrationInputTokens = 0;
    let totalOrchestrationOutputTokens = 0;
    let subtasks: OrchestrationSubtask[] = [];

    const initialUsage = getWorkspaceUsageSummary(input.workspaceId);
    const llmPlanAvailable =
      !initialUsage.budgetExceeded &&
      ((isProviderConfigured('gemini') && !isProviderInCooldown('gemini')) ||
        isOpenRouterAvailable());
    const canAttemptGeminiPlan =
      Boolean(input.planRunner) || (input.useGemini !== false && llmPlanAvailable);

    if (canAttemptGeminiPlan) {
      try {
        const planFn = input.planRunner ?? generateMasterBrainPlan;
        const plan = await planFn({
          goal,
          language,
          conversationId: runId,
          memories,
          ragCitations,
          kgResult,
        });
        if (!input.planRunner) usedGemini = true;
        subtasks = plan.steps.slice(0, 6).map((s) => ({
          id: s.id,
          stepNumber: s.stepNumber,
          title: s.title,
          agent: s.agent,
          action: s.action,
          rationale: s.rationale,
          status: 'pending',
        }));
      } catch {
        degradedMode = true;
        subtasks = buildDeterministicSubtasks(goal, language, {
          memories,
          ragCitations,
          kgResult,
        });
      }
    } else {
      degradedMode = true;
      subtasks = buildDeterministicSubtasks(goal, language, {
        memories,
        ragCitations,
        kgResult,
      });
    }

    // Guarantee a verification step is present at the end
    if (!subtasks.some((s) => s.agent === 'verification')) {
      subtasks.push({
        id: `step_${Date.now()}_ver`,
        stepNumber: subtasks.length + 1,
        title: 'Independent Verification & Conflict Audit',
        agent: 'verification',
        action: `Verify prior specialist claims, URLs, and resolve any detected conflicts for: ${goal}`,
        rationale: 'Verify factual accuracy and safety before presenting the combined answer.',
        status: 'pending',
      });
    }

    const executeSpecialist = input.specialistRunner ?? runSpecialistAgent;
    const accumulatedSources: WebResearchSource[] = [];
    const approvedSet = new Set(input.approvedStepKeys ?? []);
    let pausedForApproval = false;

    const recentVerifiedRunsContext =
      recentRuns.length > 0
        ? [
            'Verified Prior Workspace Agent Runs (Reference Only):',
            ...recentRuns.map(
              (r) => `- [${r.agentId.toUpperCase()}] ${r.prompt.slice(0, 120)} => ${r.output.slice(0, 260)}`
            ),
          ].join('\n')
        : '';

    // 3. Execute non-verification specialist subtasks sequentially with context passing & recovery
    for (const st of subtasks) {
      if (st.agent === 'verification') continue;
      if (rootController.signal.aborted) {
        st.status = 'failed';
        st.error = 'Total orchestration timeout reached before executing step.';
        continue;
      }

      // Human-approval gate for sensitive external/browser actions (read-only advisory/planning agents do not execute external mutations)
      const approvalKey = `${st.stepNumber}:${st.agent}`;
      const isSensitive =
        st.agent === 'browser' && SENSITIVE_ACTION_PATTERN.test(st.action);

      if (isSensitive && !approvedSet.has(approvalKey) && !approvedSet.has('*')) {
        st.status = 'waiting_for_approval';
        st.requiresApproval = true;
        st.approvalReason = `Sensitive external or state-mutating action requires explicit human approval (${st.agent}).`;
        pausedForApproval = true;
        break;
      }

      st.status = 'running';
      const stepStarted = Date.now();
      const priorContextParts = [
        recentVerifiedRunsContext,
        ...subtasks
          .filter(
            (prev) =>
              prev.stepNumber < st.stepNumber &&
              (prev.status === 'completed' || prev.status === 'recovered') &&
              prev.output
          )
          .map(
            (prev) =>
              `Step ${prev.stepNumber} [${prev.agent.toUpperCase()} - ${prev.title}]:\n${(prev.output || '').slice(0, 1400)}`
          ),
      ].filter(Boolean);

      const safePrompt =
        st.agent === 'coding'
          ? `${st.action}\n[SECURITY RULE: Read-only engineering advice only. Do NOT claim to modify production files or execute destructive shell commands.]`
          : st.action;

      const { signal, cleanup } = buildTimeoutSignal(stepTimeoutMs, rootController.signal);
      try {
        // Guard against firing uninjected live Gemini calls when Gemini isn't configured, over budget, or disabled.
        // Coding & Solver rely on full LLM reasoning (so they recover via local synthesis on missing/blocked LLM);
        // Innovation/Creative/Automation/Business have native $0 specialist blueprints executed via preferLocalOnly.
        const hasNativeLocalBlueprint =
          st.agent === 'creative' ||
          st.agent === 'automation' ||
          st.agent === 'business' ||
          st.agent === 'innovation' ||
          st.agent === 'security' ||
          st.agent === 'memory' ||
          st.agent === 'coding' ||
          st.agent === 'solver' ||
          st.agent === 'data_intelligence' ||
          st.agent === 'video_production' ||
          st.agent === 'voice_intelligence' ||
          st.agent === 'language_intelligence' ||
          st.agent === 'education' ||
          st.agent === 'product_architect' ||
          st.agent === 'customer_support' ||
          st.agent === 'finance_intelligence' ||
          st.agent === 'testing' ||
          st.agent === 'strategy';
        const checksLlmAvailability = hasNativeLocalBlueprint;
        const stepUsage = checksLlmAvailability ? getWorkspaceUsageSummary(input.workspaceId) : null;
        const stepLlmAvailable =
          !(stepUsage?.budgetExceeded ?? false) &&
          ((isProviderConfigured('gemini') && !isProviderInCooldown('gemini')) ||
            isOpenRouterAvailable());
        const shouldPreferLocalOnly =
          !input.specialistRunner &&
          hasNativeLocalBlueprint &&
          (input.useGemini === false || !stepLlmAvailable);

        if (shouldPreferLocalOnly) {
          degradedMode = true;
        }

        const res = await executeSpecialist({
          agentId: st.agent,
          prompt: safePrompt,
          language,
          memories,
          workspaceId: input.workspaceId,
          ragCitations,
          kgResult,
          priorContext: priorContextParts.join('\n\n---\n\n'),
          priorSources: accumulatedSources,
          allowedDomains: input.allowedDomains,
          blockedDomains: input.blockedDomains,
          approvedStepKeys: input.approvedStepKeys,
          preferLocalOnly: shouldPreferLocalOnly,
          signal,
        });

        if (!input.specialistRunner && res.usedLlm) {
          if (res.providerUsed === 'openrouter') {
            usedOpenRouter = true;
          } else {
            usedGemini = true;
          }
          totalOrchestrationInputTokens += res.inputTokens ?? estimateTokensFromText(safePrompt);
          totalOrchestrationOutputTokens += res.outputTokens ?? estimateTokensFromText(res.output);
          totalOrchestrationCostUsd = Number(
            (totalOrchestrationCostUsd + (res.estimatedCostUsd ?? 0)).toFixed(6)
          );
        }

        if (res.browserRequiresApproval) {
          st.status = 'waiting_for_approval';
          st.requiresApproval = true;
          st.approvalReason =
            res.browserApprovalAction?.reason ||
            'Browser step requested human approval before interacting with sensitive target.';
          st.browserActions = res.browserActions;
          st.durationMs = Date.now() - stepStarted;
          pausedForApproval = true;
          break;
        }

        if (res.researchFailed || res.browserFailed || res.browserBlocked) {
          throw new Error(res.output || `${st.agent} agent could not complete external request.`);
        }

        st.status = 'completed';
        st.output = res.output;
        st.durationMs = res.durationMs ?? Date.now() - stepStarted;
        st.sources = res.sources;
        st.browserActions = res.browserActions;
        st.ragCitations = ragCitations;
        if (res.sources && res.sources.length > 0) {
          accumulatedSources.push(...res.sources);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        degradedMode = true;
        const recovery = buildLocalRecoveryOutput({
          subtask: st,
          errorMessage: message,
          language,
          memories,
          ragCitations,
          kgResult,
        });
        st.status = 'recovered';
        st.recoveredFromError = message;
        st.recoveryStrategy = recovery.strategy;
        st.output = recovery.output;
        st.durationMs = Date.now() - stepStarted;
      } finally {
        cleanup();
      }
    }

    if (pausedForApproval) {
      const pausedRun: OrchestrationRun = {
        id: runId,
        workspaceId: input.workspaceId,
        goal,
        language,
        status: 'waiting_for_approval',
        usedGemini,
        degradedMode,
        subtasks,
        conflicts: [],
        sharedKnowledge,
        ragCitations,
        kgFacts: kgResult.entities,
        sources: accumulatedSources,
        finalAnswer:
          'Orchestration paused: an external or state-mutating action requires explicit human approval before proceeding.',
        durationMs: Date.now() - started,
        createdAt: now,
        updatedAt: new Date().toISOString(),
      };
      return saveOrchestrationRun(pausedRun);
    }

    // 4. Detect conflicting outputs / claims across specialists and Memory/KG/RAG
    const conflicts = detectAgentConflicts({
      subtasks,
      memories,
      kgResult,
      ragCitations,
    });

    // 5. Execute Verification Agent to audit prior outputs, URLs, and detected conflicts
    const verificationStep = subtasks.find((s) => s.agent === 'verification');
    let finalVerification: VerificationResult | undefined;

    if (verificationStep) {
      const verStarted = Date.now();
      verificationStep.status = 'running';

      const auditContextParts = [
        ...subtasks
          .filter((s) => s.agent !== 'verification' && s.output)
          .map(
            (s) =>
              `Step ${s.stepNumber} [${s.agent.toUpperCase()} · ${s.status}]:\n${(s.output || '').slice(0, 1400)}`
          ),
        conflicts.length > 0
          ? `Detected Conflicts Under Audit:\n${conflicts
              .map(
                (c) =>
                  `- [${c.severity.toUpperCase()}] ${c.topic}: ${c.sourceA.label} ("${c.sourceA.claim}") VS ${c.sourceB.label} ("${c.sourceB.claim}")`
              )
              .join('\n')}`
          : '',
      ].filter(Boolean);

      const { signal, cleanup } = buildTimeoutSignal(stepTimeoutMs, rootController.signal);
      try {
        // Verification Agent defaults to local-first ($0) deterministic audit unless a custom specialistRunner is injected
        const verRes = await executeSpecialist({
          agentId: 'verification',
          prompt: verificationStep.action,
          language,
          memories,
          workspaceId: input.workspaceId,
          ragCitations,
          kgResult,
          priorContext: auditContextParts.join('\n\n---\n\n'),
          priorSources: accumulatedSources,
          signal,
        });

        if (!input.specialistRunner && verRes.usedLlm) {
          if (verRes.providerUsed === 'openrouter') {
            usedOpenRouter = true;
          } else {
            usedGemini = true;
          }
          totalOrchestrationInputTokens += verRes.inputTokens ?? 0;
          totalOrchestrationOutputTokens += verRes.outputTokens ?? 0;
          totalOrchestrationCostUsd = Number(
            (totalOrchestrationCostUsd + (verRes.estimatedCostUsd ?? 0)).toFixed(6)
          );
        }

        const baseAudit = buildDeterministicVerificationAudit({
          subtasks,
          conflicts,
          priorSources: accumulatedSources,
        });

        const mergedFailures = Array.from(
          new Set([...(verRes.verification?.failures ?? []), ...baseAudit.failures])
        );
        const mergedChecked = Array.from(
          new Set([...baseAudit.checkedItems, ...(verRes.verification?.checkedItems ?? [])])
        );
        const passed = Boolean(verRes.verification?.passed) && baseAudit.passed;

        finalVerification = {
          passed,
          verdict: passed ? 'PASS' : 'FAIL',
          summary: verRes.verification?.summary || baseAudit.summary,
          checkedItems: mergedChecked,
          failures: mergedFailures,
          recommendations: Array.from(
            new Set([
              ...(verRes.verification?.recommendations ?? []),
              ...baseAudit.recommendations,
            ])
          ),
          verifiedUrls: verRes.verification?.verifiedUrls ?? baseAudit.verifiedUrls,
          unverifiedUrls: verRes.verification?.unverifiedUrls ?? baseAudit.unverifiedUrls,
          sourceAuditStatus: verRes.verification?.sourceAuditStatus ?? baseAudit.sourceAuditStatus,
        };

        // Mark unresolved conflicts resolved by Verification Agent if verification passed and explained them
        for (const c of conflicts) {
          if (c.resolvedBy === 'unresolved' && passed) {
            c.resolvedBy = 'verification_agent';
            c.resolution = `Audited and resolved by Verification Agent: ${finalVerification.summary}`;
          }
        }

        verificationStep.status = 'completed';
        verificationStep.output = verRes.output;
        verificationStep.verification = finalVerification;
        verificationStep.durationMs = verRes.durationMs ?? Date.now() - verStarted;
      } catch {
        degradedMode = true;
        finalVerification = buildDeterministicVerificationAudit({
          subtasks,
          conflicts,
          priorSources: accumulatedSources,
        });
        verificationStep.status = 'recovered';
        verificationStep.recoveryStrategy = 'deterministic_conflict_and_url_audit';
        verificationStep.verification = finalVerification;
        verificationStep.output = `${finalVerification.verdict}: ${finalVerification.summary}`;
        verificationStep.durationMs = Date.now() - verStarted;
      } finally {
        cleanup();
      }
    }

    // 6. Continuous Improvement analysis (IMPROVE) & 7-Stage workflow trace
    const improvementReport = buildContinuousImprovementReport({
      goal,
      language,
      subtasks,
      conflicts,
      verification: finalVerification,
      sharedKnowledge,
      degradedMode,
      usedGemini,
      usedOpenRouter,
    });
    const workflowStages = buildWorkflowStages({
      goal,
      subtasks,
      sharedKnowledge,
      sources: accumulatedSources,
      verification: finalVerification,
      improvementReport,
      usedGemini,
      degradedMode,
    });

    // 7. Combine verified findings + continuous improvement into one final unified response
    const finalAnswer = buildCombinedFinalAnswer({
      goal,
      language,
      subtasks,
      conflicts,
      verification: finalVerification,
      ragCitations,
      kgResult,
      degradedMode,
      improvementReport,
    });

    const completedRun: OrchestrationRun = {
      id: runId,
      workspaceId: input.workspaceId,
      goal,
      language,
      status: 'completed',
      usedGemini,
      degradedMode,
      subtasks,
      conflicts,
      verification: finalVerification,
      sharedKnowledge,
      ragCitations,
      kgFacts: kgResult.entities,
      sources: accumulatedSources,
      workflowStages,
      improvementReport,
      finalAnswer,
      durationMs: Date.now() - started,
      createdAt: now,
      updatedAt: new Date().toISOString(),
    };

    const saved = saveOrchestrationRun(completedRun);

    const usedAnyExternalLlm = usedGemini || usedOpenRouter;
    recordApiUsageEvent({
      workspaceId: input.workspaceId,
      provider: usedGemini ? 'gemini' : usedOpenRouter ? 'openrouter' : 'local-rag',
      model: usedGemini
        ? 'gemini-orchestrator'
        : usedOpenRouter
        ? 'openrouter-fallback'
        : 'local-zero-cost',
      scope: 'orchestrate',
      routeKind: usedAnyExternalLlm ? 'llm' : 'local',
      inputTokensEst: totalOrchestrationInputTokens,
      outputTokensEst: totalOrchestrationOutputTokens,
      estimatedCostUsd: totalOrchestrationCostUsd,
      latencyMs: saved.durationMs,
      status: 'ok',
    });

    // Log compact agent run entry for workspace auditability
    const agentRunRecord: AgentRun = {
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      agentId: 'master',
      prompt: goal,
      output: finalAnswer.slice(0, 8000),
      language,
      status: 'completed',
      durationMs: saved.durationMs,
      verification: finalVerification,
      sources: accumulatedSources.slice(0, 10),
      ragCitations,
      kgFacts: kgResult.entities,
      routeKind: usedAnyExternalLlm ? 'llm' : 'local',
      modelUsed: usedGemini
        ? 'gemini-orchestrator'
        : usedOpenRouter
        ? 'openrouter-fallback'
        : 'local-zero-cost',
      estimatedCostUsd: totalOrchestrationCostUsd,
      versionTag: 'v2.0',
      createdAt: now,
    };
    insertAgentRun(agentRunRecord, input.workspaceId);

    // Optionally link verified conclusion back to Knowledge Graph with provenance
    if (input.persistVerifiedFindings && finalVerification?.passed) {
      ingestExtractedKnowledgeIntoGraph({
        workspaceId: input.workspaceId,
        title: goal.slice(0, 120),
        content: finalAnswer.slice(0, 1800),
        language,
        sourceType: 'agent_run',
        sourceId: saved.id,
        trustLevel: 'user_verified',
      });
    }

    return saved;
  } finally {
    clearTimeout(rootTimer);
  }
}

// Re-export helpers for downstream modules
export { formatKnowledgeGraphPromptContext, formatRagPromptContext };
