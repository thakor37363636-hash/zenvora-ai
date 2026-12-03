import type { SpecialistAgentId } from '../shared/types.ts';

export type ExecutionChannelKind =
  | 'live_research'
  | 'browser_driver'
  | 'local_first_rag'
  | 'llm_and_fallback';

export interface SpecialistAgentDetailsSpec {
  id: SpecialistAgentId;
  code: string;
  responsibilities: string[];
  capabilities: string[];
  masterBrainRole: string;
  executionChannel: ExecutionChannelKind;
  executionEndpointLabel: string;
  supportsDirectExecution: boolean;
  supportsMasterBrainOrchestration: boolean;
}

export const SPECIALIST_AGENT_DETAILS: Record<
  SpecialistAgentId,
  SpecialistAgentDetailsSpec
> = {
  research: {
    id: 'research',
    code: 'RESEARCH-001',
    responsibilities: [
      'Discover latest AI models, open-source tools, and autonomous architectures.',
      'Break complex research goals into focused sub-questions.',
      'Verify retrieved facts, separate verified evidence from assumptions, and cite real URLs only.',
      'Identify zero-cost and low-cost alternatives for ZENVORA AI.',
    ],
    capabilities: [
      'Live multi-provider web search (Wikipedia, DuckDuckGo IA, Hacker News, Google News RSS)',
      'Structured 11-section RESEARCH-001 report synthesis with URL verification audit',
      'Hybrid RAG & SQLite Memory Vault grounding before external search',
      'Direct structured report handoff to Master Brain orchestration',
    ],
    masterBrainRole:
      'Executes the RESEARCH stage inside Master Brain workflows (UNDERSTAND → ANALYZE → RESEARCH → PLAN → EXECUTE → VERIFY → IMPROVE) and supplies audited web sources to Verification & Planning steps.',
    executionChannel: 'live_research',
    executionEndpointLabel:
      'POST /api/agents/run · Live Web Research + Gemini/OpenRouter + Verification Agent Audit',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  solver: {
    id: 'solver',
    code: 'SOLVER-002',
    responsibilities: [
      'Diagnose root causes of technical, logical, and operational bottlenecks.',
      'Produce step-by-step deterministic resolution paths with explicit fallback checks.',
      'Validate edge cases, constraints, and failure recovery steps.',
    ],
    capabilities: [
      'Root-cause diagnosis with structured architectural breakdown',
      'RAG & Knowledge Graph context correlation for complex problems',
      'Multilingual reasoning across English, Hindi, and Gujarati',
    ],
    masterBrainRole:
      'Executes ANALYZE and troubleshooting subtasks delegated by Master Brain when goals involve technical diagnosis or system recovery.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Hybrid RAG + Memory Vault + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  coding: {
    id: 'coding',
    code: 'CODING-003',
    responsibilities: [
      'Architect and generate production-grade TypeScript, React, Node.js, Python, and SQL code.',
      'Debug existing modules without breaking working features or introducing secret leaks.',
      'Document interfaces, implementation steps, and defensive error handling.',
    ],
    capabilities: [
      'Modular code generation aligned with project conventions',
      'Edge-case, type-safety, and failure-mode hardening',
      'Context-aware retrieval from saved project Memory Vault notes',
    ],
    masterBrainRole:
      'Handles EXECUTE engineering subtasks orchestrated by Master Brain and collaborates with Verification & Security Agents on code audits.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Hybrid RAG + Memory Vault + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  verification: {
    id: 'verification',
    code: 'VERIFY-004',
    responsibilities: [
      'Independently audit plans, code, and retrieved research claims for factual or logical flaws.',
      'Flag unverified URLs, security risks, or contradictions against Memory Vault records.',
      'Return honest PASS or FAIL verdicts — never rubber-stamping broken outputs.',
    ],
    capabilities: [
      'Deterministic URL grounding & source-status audit at $0 cost',
      'Structured PASS/FAIL audit checklist with failures and recommendations',
      'Automated post-run auditing for Research Agent & Browser Agent missions',
    ],
    masterBrainRole:
      'Acts as the mandatory VERIFY gate at the end of Master Brain task plans and autonomous multi-agent orchestration runs.',
    executionChannel: 'local_first_rag',
    executionEndpointLabel:
      'POST /api/agents/run · $0 Deterministic Auditor + Hybrid RAG + Optional LLM Deep Audit',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  creative: {
    id: 'creative',
    code: 'CREATIVE-005',
    responsibilities: [
      'Generate original concepts, scripts, storyboards, and creative hooks.',
      'Adapt messaging cleanly across Gujarati, Hindi, and English.',
      'Balance originality with practical production constraints.',
    ],
    capabilities: [
      'Multilingual script & campaign ideation (EN / HI / GU)',
      'Structured scene hooks and narrative framing',
      'Memory-aware brand tone consistency',
    ],
    masterBrainRole:
      'Supports creative ideation and content synthesis subtasks inside Master Brain plans.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Hybrid RAG + Memory Vault + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  automation: {
    id: 'automation',
    code: 'AUTO-006',
    responsibilities: [
      'Design resilient webhook, Activepieces, and JSON/SRT automation workflows.',
      'Protect working integrations with idempotency, retries, and manual boundary checks.',
      'Ensure $0 local fallbacks exist when external quotas are unavailable.',
    ],
    capabilities: [
      'Automation pipeline blueprinting with retry & fallback logic',
      'Integration with Activepieces /test sample & production webhook flows',
      'Workflow state & failure-mode planning',
    ],
    masterBrainRole:
      'Plans automated execution pipelines during Master Brain EXECUTE stages and links with the Task & Automation Center.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Automation Planner + Activepieces Dispatch Bridge',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  memory: {
    id: 'memory',
    code: 'MEMORY-007',
    responsibilities: [
      'Organize approved preferences, project facts, and standing instructions.',
      'Recall verified Memory Vault records without fabricating missing facts.',
      'Highlight knowledge gaps clearly when requested facts are not stored yet.',
    ],
    capabilities: [
      '$0 local-first synthesis over SQLite Memory Vault + Firestore Cloud Sync',
      'Hybrid RAG document retrieval and Knowledge Graph entity linking',
      'Strict zero-hallucination recall policy',
    ],
    masterBrainRole:
      'Provides persistent long-term context across sessions for every Master Brain chat, task plan, and specialist run.',
    executionChannel: 'local_first_rag',
    executionEndpointLabel:
      'POST /api/agents/run · $0 Local-First SQLite Memory Vault + Hybrid RAG + Knowledge Graph',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  security: {
    id: 'security',
    code: 'SECURITY-008',
    responsibilities: [
      'Identify SSRF, prompt injection, secret exposure, and auth permission gaps.',
      'Enforce least-privilege recommendations and parameterized server safeguards.',
      'Deliver honest risk assessments with actionable mitigations.',
    ],
    capabilities: [
      'SSRF, domain policy, and secret-leak risk auditing',
      'Firestore rules, auth scope, and API input validation review',
      'Local-first threat analysis backed by workspace RAG/KG context',
    ],
    masterBrainRole:
      'Reviews risk-sensitive Master Brain plans and enforces domain/approval guardrails across browser and automation tasks.',
    executionChannel: 'local_first_rag',
    executionEndpointLabel:
      'POST /api/agents/run · Security Auditor + Hybrid RAG + Gemini / OpenRouter',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  business: {
    id: 'business',
    code: 'BUSINESS-009',
    responsibilities: [
      'Discover legal, ethical, and practical monetization and SaaS opportunities.',
      'Model realistic unit economics and zero/low-cost validation roadmaps.',
      'Filter out speculative or non-compliant schemes.',
    ],
    capabilities: [
      'Zero-cost MVP & service workflow validation planning',
      'Market & cost trade-off structuring in EN / HI / GU',
      'Grounded recommendations tied to available platform capabilities',
    ],
    masterBrainRole:
      'Contributes commercial feasibility, prioritization, and sustainable product strategy to Master Brain plans.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Hybrid RAG + Memory Vault + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  innovation: {
    id: 'innovation',
    code: 'INNOVATE-009',
    responsibilities: [
      'Evaluate Evolutionary AI, World Models, Continual Learning, and new open-source models.',
      'Detail technology, evidence, feasibility, cost, limitations, and implementation roadmap.',
      'Separate verified codebase features from proposed future upgrades honestly.',
    ],
    capabilities: [
      '6-pillar innovation evaluation framework (Evidence, Feasibility, Cost, Limits, Roadmap)',
      'Open-source & $0 model ecosystem comparison',
      'Strict anti-fabrication rule against unimplemented claims',
    ],
    masterBrainRole:
      'Drives the IMPROVE stage of Master Brain by researching and evaluating next-generation upgrades for ZENVORA AI.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Innovation Evaluator + Hybrid RAG + Gemini / OpenRouter',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  browser: {
    id: 'browser',
    code: 'BROWSER-010',
    responsibilities: [
      'Inspect allowed public URLs, extract public content, and compare online services.',
      'Prepare website task plans and identify safe browser automation opportunities.',
      'Respect domain policies, privacy, and approval gates — never faking unconfirmed actions.',
    ],
    capabilities: [
      'SSRF-safe URL inspection & structured page extraction',
      'Interactive human-approval gating for sensitive browser actions',
      'Verified Browser Action Log + post-run Verification Agent audit',
    ],
    masterBrainRole:
      'Serves as the "Hands" module inside Master Brain & Autonomous Task Center for permitted web inspection.',
    executionChannel: 'browser_driver',
    executionEndpointLabel:
      'POST /api/agents/run · Secure Browser Driver + Verification Audit',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  data_intelligence: {
    id: 'data_intelligence',
    code: 'DATA-011',
    responsibilities: [
      'Design SQLite/analytics schemas, KPI structures, and telemetry normalization.',
      'Turn workspace usage and latency data into clear, honest insights.',
      'Prevent fabricated metrics or unsupported statistical claims.',
    ],
    capabilities: [
      'SQLite & analytics schema modeling',
      'Telemetry, cache hit rate, and latency audit design',
      'RAG & Knowledge Graph structured querying',
    ],
    masterBrainRole:
      'Supports analytical structuring and data pipeline tasks coordinated by Master Brain.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Hybrid RAG + Memory Vault + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  video_production: {
    id: 'video_production',
    code: 'VIDEO-012',
    responsibilities: [
      'Create multilingual storyboards, camera/lighting notes, and scene breakdowns.',
      'Format prompts for Kling, Luma, Runway, and Pika with SRT subtitle timing.',
      'Leverage $0 local deterministic prompt generation when external LLM quotas are tight.',
    ],
    capabilities: [
      'Cross-platform video prompt syntax (Kling, Luma, Runway, Pika)',
      'Scene-by-scene timing, SRT subtitles, and negative prompt generation',
      'Direct companion integration with Video Prompts Studio',
    ],
    masterBrainRole:
      'Handles visual production and storyboard planning inside Master Brain and complements the Video Prompt Studio tab.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Video Production Synthesizer + Gemini / OpenRouter / $0 Fallback',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  voice_intelligence: {
    id: 'voice_intelligence',
    code: 'VOICE-013',
    responsibilities: [
      'Design multilingual speech-to-text and text-to-speech interaction flows.',
      'Optimize Gujarati, Hindi, and English voice prompts for low mobile latency.',
      'Recommend $0 Web Speech & open-source Whisper/Piper pipelines.',
    ],
    capabilities: [
      'Gujarati, Hindi, and English voice UX optimization',
      'Speech pipeline latency & fallback architecture planning',
      'Direct alignment with ZENVORA Voice Console',
    ],
    masterBrainRole:
      'Advises Master Brain on multilingual voice workflows and real-time mobile speech ergonomics.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Voice UX & Speech Pipeline Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  language_intelligence: {
    id: 'language_intelligence',
    code: 'LANG-014',
    responsibilities: [
      'Translate, localize, and polish content across Gujarati, Hindi, and English.',
      'Preserve technical accuracy alongside natural Devanagari and Gujarati script.',
      'Align multilingual terminology across UI, voice, and documentation.',
    ],
    capabilities: [
      'High-fidelity EN / HI / GU localization & script verification',
      'Cross-lingual summarization with Memory Vault terminology',
      'Multilingual prompt adaptation',
    ],
    masterBrainRole:
      'Ensures Master Brain responses, plans, and outputs match the user’s preferred language cleanly.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Multilingual Localization Specialist (EN / HI / GU)',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  education: {
    id: 'education',
    code: 'EDU-015',
    responsibilities: [
      'Build structured learning roadmaps, clear tutorials, and practice exercises.',
      'Break difficult engineering or AI topics into beginner-friendly milestones.',
      'Teach effectively in Gujarati, Hindi, or English.',
    ],
    capabilities: [
      'Step-by-step study plans and concept explanations',
      'Hands-on exercises tailored to current skill level',
      'Memory-tracked learning continuity',
    ],
    masterBrainRole:
      'Executes tutoring, curriculum design, and guided explanation tasks routed from Master Brain.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Educational Roadmap & Tutoring Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  product_architect: {
    id: 'product_architect',
    code: 'PRODUCT-016',
    responsibilities: [
      'Define PRDs, MVP scope, user flows, and mobile-first information architecture.',
      'Evaluate build-vs-buy trade-offs optimized for fast, low-cost shipping.',
      'Align UX decisions with real backend capabilities.',
    ],
    capabilities: [
      'End-to-end PRD and user-journey specification',
      'Scope prioritization focused on zero/low-cost delivery',
      'Mobile-first Android UI/UX flow structuring',
    ],
    masterBrainRole:
      'Translates high-level product goals into actionable technical specifications during Master Brain PLAN stages.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Product Discovery & PRD Architect',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  customer_support: {
    id: 'customer_support',
    code: 'SUPPORT-017',
    responsibilities: [
      'Craft empathetic troubleshooting playbooks, FAQs, and onboarding guides.',
      'Design clear escalation triage without making false service guarantees.',
      'Support multilingual user communication in EN, HI, and GU.',
    ],
    capabilities: [
      'Helpdesk triage scripts and step-by-step resolution guides',
      'Knowledge-base grounded customer onboarding copy',
      'Honest issue escalation templates',
    ],
    masterBrainRole:
      'Produces support playbooks and onboarding documentation when Master Brain plans user-facing launches.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Support Playbook & Triage Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  finance_intelligence: {
    id: 'finance_intelligence',
    code: 'FINANCE-018',
    responsibilities: [
      'Model API/cloud infrastructure costs, workspace budgets, and unit economics.',
      'Maximize $0 free-tier utilization before paid routing.',
      'Provide transparent cost comparisons without licensed financial advice.',
    ],
    capabilities: [
      'LLM token/API cost breakdown and free-tier budgeting',
      'Unit-economics sensitivity modeling',
      'Zero-cost fallback prioritization analysis',
    ],
    masterBrainRole:
      'Advises Master Brain on cost control, budget guardrails, and $0 fallback routing efficiency.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Cost Modeling & Unit Economics Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  testing: {
    id: 'testing',
    code: 'TESTING-019',
    responsibilities: [
      'Design unit, integration, and mobile regression test matrices.',
      'Surface failure edge cases and clear pass/fail reproduction steps.',
      'Verify build safety alongside Verification Agent audits.',
    ],
    capabilities: [
      'Automated TypeScript/Node/Playwright test plan generation',
      'Edge-case & boundary condition checklists',
      'Regression reproduction & assertion design',
    ],
    masterBrainRole:
      'Pairs with Coding and Verification Agents inside Master Brain to harden reliability before completion.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · QA Strategy & Test Suite Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
  strategy: {
    id: 'strategy',
    code: 'STRATEGY-020',
    responsibilities: [
      'Sequence long-term roadmaps into P0/P1/P2 execution phases.',
      'Assess trade-offs, dependencies, and cross-agent coordination paths.',
      'Keep technical ambition grounded in verified milestones.',
    ],
    capabilities: [
      'P0/P1/P2 prioritization matrices and dependency mapping',
      'Risk-adjusted ecosystem roadmap design',
      'Multi-agent alignment planning',
    ],
    masterBrainRole:
      'Guides high-level sequencing and multi-milestone planning directly alongside Master Brain.',
    executionChannel: 'llm_and_fallback',
    executionEndpointLabel:
      'POST /api/agents/run · Roadmap & Execution Strategy Specialist',
    supportsDirectExecution: true,
    supportsMasterBrainOrchestration: true,
  },
};
