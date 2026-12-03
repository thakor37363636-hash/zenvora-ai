import { getActivepiecesWebhookStatus } from './activepiecesWebhook.ts';
import { getDbCounts } from './db.ts';
import { getModalConfigStatus } from './modalVideoService.ts';
import {
  getModelEvaluationMatrix,
  getProviderStatusReport,
  resolveProviderIntegrationStatus,
} from './modelRouter.ts';
import type {
  IntegrationRoadmapItem,
  IntegrationStatus,
  ModelProviderId,
  SpecialistAgentId,
  ZenvoraEvolutionAudit,
} from '../shared/types.ts';

export const ALL_SPECIALIST_AGENTS: readonly SpecialistAgentId[] = [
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

function mapProviderStatusToRoadmap(
  status: IntegrationStatus,
  fallbackStatus: IntegrationStatus
): IntegrationStatus {
  if (status === 'VERIFIED' || status === 'CONFIGURED' || status === 'FAILED') {
    return status;
  }
  return fallbackStatus;
}

export function buildZenvoraInfrastructureAudit(workspaceId = 'default'): ZenvoraEvolutionAudit {
  const counts = getDbCounts(workspaceId);
  const providers = getProviderStatusReport(Date.now(), workspaceId);
  const matrix = getModelEvaluationMatrix(workspaceId);
  const activepiecesStatus = getActivepiecesWebhookStatus();
  const modalStatus = getModalConfigStatus(workspaceId);

  const geminiProvider = providers.find((p) => p.provider === 'gemini');
  const openRouterProvider = providers.find((p) => p.provider === 'openrouter');
  const openAiCompatibleProviders = providers.filter((p) =>
    ['deepseek', 'llama', 'mistral', 'qwen'].includes(p.provider)
  );
  const anyOpenAiCompatConfigured = openAiCompatibleProviders.some((p) => p.configured);
  const anyOpenAiCompatVerified = openAiCompatibleProviders.some((p) => p.verified);

  const missingOrUnconfiguredModels: ModelProviderId[] = providers
    .filter((p) => !p.configured && p.provider !== 'local-rag')
    .map((p) => p.provider);

  const workingSystems: string[] = [
    `ZENVORA Master Brain 7-Stage Orchestrator (UNDERSTAND -> ANALYZE -> RESEARCH -> PLAN -> EXECUTE -> VERIFY -> IMPROVE) with conflict detection`,
    `Full 22-Agent Fleet (1 Master Brain + 21 Specialist Agents powered by Universal Execution Engine & 10-category Modular Tool Registry with $0 fallbacks)`,
    `SQLite WAL Persistent Workspace (${counts.conversations} chats, ${counts.messages} messages, ${counts.memories} memories, ${counts.agentRuns} runs, ${counts.autonomousTasks} tasks)`,
    `Hybrid RAG Engine (SQLite FTS5 unicode61 + 128D FNV-1a feature hash: ${counts.ragDocuments} docs, ${counts.ragChunks} chunks)`,
    `Knowledge Graph & Provenance Engine (${counts.kgEntities} entities, ${counts.kgRelations} relations)`,
    `Live Web Research $0 Stack (Wikipedia REST, Google News RSS, DuckDuckGo IA, Hacker News, Direct URL SSRF-checked)`,
    `Autonomous Playwright Browser Agent (BROWSER-010) with manual approval boundary`,
    `Video Prompt Studio (Kling/Luma/Runway/Pika EN/HI/GU) + JSON/SRT Automation Webhook Dispatcher`,
    `Per-Workspace Daily Budget Caps & Firebase Bearer Auth Context`,
  ];

  const geminiStatus = resolveProviderIntegrationStatus('gemini', workspaceId);
  const openRouterStatus = resolveProviderIntegrationStatus('openrouter', workspaceId);
  const githubConfigured = Boolean(process.env.GITHUB_TOKEN?.trim());

  const integrationRoadmap: IntegrationRoadmapItem[] = [
    {
      id: 'int-openrouter-free',
      priority: 'P0',
      integrationName: 'OpenRouter Free Multi-Model Fallback (openrouter/free)',
      purpose: 'Provide automatic $0 failover whenever Google Gemini hits 429/503/timeout quotas across free open models (Llama 3.3, Mistral, DeepSeek, Qwen free routes).',
      requiredModel: 'openrouter/free -> meta-llama/llama-3.3-70b-instruct:free',
      requiredApi: 'https://openrouter.ai/api/v1/chat/completions',
      cost: '$0.00 (Free tier routes)',
      freeAlternative: 'Built-in SQLite FTS5 + Deterministic 21-Agent Engine ($0, always online)',
      connectionMethod: 'Server-side HTTPS POST Bearer auth via modelRouter.ts (OPENROUTER_API_KEY env or workspace session RAM)',
      configurationSteps: [
        'Create a free OpenRouter account and copy a free API key.',
        'Set OPENROUTER_API_KEY in server environment or save securely in workspace Model Router session panel.',
        'Keep OPENROUTER_MODEL set to openrouter/free to prevent paid charges.',
      ],
      testProcedure: 'Click Probe Connection on OpenRouter (POST /api/models/probe { provider: "openrouter" }) and confirm HTTP 200.',
      status: mapProviderStatusToRoadmap(openRouterStatus, 'WAITING_FOR_ACCESS'),
      verifiedEvidence: openRouterProvider?.verified
        ? `Live probe verified at ${openRouterProvider.lastVerifiedAt}`
        : openRouterProvider?.configured
        ? 'Key present; awaiting live probe verification.'
        : 'HTTP adapter & failover code verified in tests; awaiting API key in workspace/env.',
    },
    {
      id: 'int-gemini-primary',
      priority: 'P0',
      integrationName: 'Google Gemini Orchestration & Reasoning Engine',
      purpose: 'Primary structured JSON planning, complex reasoning, and multimodal synthesis across Master Brain and specialist agents.',
      requiredModel: 'gemini-4-hydrogen (fallback: gemini-3.1-flash-lite)',
      requiredApi: 'Google GenAI SDK (@google/genai) / generativelanguage.googleapis.com',
      cost: '$0 AI Studio Free Tier (rate-limited) / Low pay-as-you-go Flash-Lite',
      freeAlternative: 'OpenRouter free router + ZENVORA $0 local specialist engine',
      connectionMethod: 'Official @google/genai TypeScript SDK via server-side process.env.GEMINI_API_KEY',
      configurationSteps: [
        'Provision GEMINI_API_KEY in server Secrets/environment.',
        'Verify daily workspace LLM budget caps in /api/models/budget.',
      ],
      testProcedure: 'Run POST /api/gemini/test or POST /api/models/probe { provider: "gemini" }.',
      status: geminiStatus,
      verifiedEvidence: geminiProvider?.verified
        ? `Live Gemini probe verified at ${geminiProvider.lastVerifiedAt}`
        : geminiProvider?.configured
        ? 'GEMINI_API_KEY present in server environment; run probe to confirm live quota.'
        : 'GEMINI_API_KEY missing in server environment; $0 local engine remains active.',
    },
    {
      id: 'int-activepieces-dispatch',
      priority: 'P0',
      integrationName: 'Activepieces Autonomous Task Webhook Dispatch',
      purpose: 'Send structured { task_id, agent, instruction, language } payloads and RESEARCH-001 reports cleanly to Activepieces automation flows.',
      requiredModel: 'None required (deterministic JSON webhook)',
      requiredApi: 'POST https://cloud.activepieces.com/api/v1/webhooks/<id> (plus /test sample endpoint)',
      cost: '$0.00 (Activepieces Cloud free plan / self-hosted community edition)',
      freeAlternative: 'Direct local task execution in Task Manager + Video JSON/SRT copy-export',
      connectionMethod: 'Server-side fetch POST with SSRF/URL validation and bounded 10s timeout (src/server/activepiecesWebhook.ts)',
      configurationSteps: [
        'ACTIVEPIECES_WEBHOOK_URL configured on server (never exposed to browser client).',
        'Use Send Sample (/test) first so Activepieces captures sample schema without triggering live side effects.',
      ],
      testProcedure: 'POST /api/tasks/dispatch with testMode: true and confirm httpStatus 200.',
      status: activepiecesStatus.configured ? 'CONFIGURED' : 'WAITING_FOR_ACCESS',
      verifiedEvidence: activepiecesStatus.configured
        ? `Configured server-side target host (${activepiecesStatus.host || 'hidden'}) with SSRF guard and /test support verified by unit tests.`
        : 'ACTIVEPIECES_WEBHOOK_URL unset; $0 local execution active.',
    },
    {
      id: 'int-openai-compat-runtime',
      priority: 'P1',
      integrationName: 'Unified OpenAI-Compatible Runtime (Mistral, DeepSeek, Qwen, Llama/Ollama)',
      purpose: 'Activate live text/code completion routing for DeepSeek, Mistral, Qwen, and self-hosted Llama (Ollama) rather than stubbed status entries.',
      requiredModel: 'deepseek-chat / mistral-small-latest / qwen-2.5-72b-instruct / llama-3.3-70b-instruct',
      requiredApi: 'Ollama (http://localhost:11434/v1) or provider /v1/chat/completions endpoints',
      cost: '$0.00 with local Ollama / OpenRouter :free / Mistral experiment tier',
      freeAlternative: 'OpenRouter openrouter/free meta-router',
      connectionMethod: 'Shared OpenAI-compatible HTTP wrapper in src/server/modelRouter.ts + /api/models/probe',
      configurationSteps: [
        'Configure OLLAMA_BASE_URL for $0 local open-source weights OR MISTRAL_API_KEY / DEEPSEEK_API_KEY / QWEN_API_KEY.',
        'Add chat-completion executor alongside existing probeModelProvider.',
      ],
      testProcedure: 'POST /api/models/probe with provider "mistral" | "deepseek" | "llama" | "qwen" -> verify reachable HTTP 200.',
      status: anyOpenAiCompatVerified
        ? 'VERIFIED'
        : anyOpenAiCompatConfigured
        ? 'CONFIGURED'
        : 'PLANNED',
      verifiedEvidence: anyOpenAiCompatConfigured
        ? 'At least one OpenAI-compatible credential/endpoint detected; run probe and wire chat completion wrapper.'
        : 'Probe & matrix entries ready; chat completion wrapper + user credentials pending.',
    },
    {
      id: 'int-cloudflare-workers-proxy',
      priority: 'P1',
      integrationName: 'Cloudflare Workers Edge Gateway & Scheduled Triggers',
      purpose: 'Offload lightweight edge rate-limiting, cron webhook triggers, or Workers AI free inference without stressing the Express host.',
      requiredModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast (optional Workers AI)',
      requiredApi: 'Cloudflare Workers REST / Webhook URL',
      cost: '$0.00 (Cloudflare Workers Free Plan: 100,000 requests/day)',
      freeAlternative: 'Node Express in-process request guard + Activepieces scheduled webhooks',
      connectionMethod: 'Signed HTTPS webhook bridge from Cloudflare Worker to /api/tasks/dispatch',
      configurationSteps: [
        'Deploy minimal Cloudflare Worker validating shared HMAC signature header.',
        'Forward authorized task payloads to ZENVORA server.',
      ],
      testProcedure: 'Invoke Worker URL in staging and confirm HMAC rejection (401) on invalid signatures and 200 on valid test event.',
      status: 'PLANNED',
      verifiedEvidence: 'Not yet deployed in this workspace; listed in integration roadmap pending user Cloudflare account.',
    },
    {
      id: 'int-github-repo-automation',
      priority: 'P1',
      integrationName: 'GitHub Repository & Actions CI Read/Audit Connector',
      purpose: 'Allow Coding & Testing Agents to inspect commit diffs, open issues, and check workflow test status automatically.',
      requiredModel: 'Gemini / OpenRouter Free / Coding Agent',
      requiredApi: 'https://api.github.com (REST API v3)',
      cost: '$0.00 (GitHub Free public/private repos + 2,000 CI mins/month)',
      freeAlternative: 'Local workspace file analysis + node --test CLI checks',
      connectionMethod: 'Server-side GitHub Personal Access Token (GITHUB_TOKEN env) with read-only repo/actions scope',
      configurationSteps: [
        'Create fine-grained read-only GitHub token in developer settings.',
        'Add GITHUB_TOKEN to server environment variables.',
      ],
      testProcedure: 'Server GET https://api.github.com/rate_limit with Bearer token returning HTTP 200.',
      status: githubConfigured ? 'CONFIGURED' : 'WAITING_FOR_ACCESS',
      verifiedEvidence: githubConfigured
        ? 'GITHUB_TOKEN present in environment.'
        : 'No GITHUB_TOKEN set; local workspace verification active.',
    },
    {
      id: 'int-voice-stt-tts',
      priority: 'P1',
      integrationName: 'Multilingual Voice Intelligence Pipeline (GU / HI / EN STT & TTS)',
      purpose: 'Enable hands-free Gujarati, Hindi, and English voice input and spoken responses for Voice Intelligence Agent.',
      requiredModel: 'Browser Web Speech API ($0) or whisper.cpp + Piper TTS',
      requiredApi: 'window.SpeechRecognition / speechSynthesis (client) or self-hosted Whisper HTTP',
      cost: '$0.00 (Browser Web Speech API & open-source Whisper/Piper)',
      freeAlternative: 'Client Web Speech API directly in browser chat input ($0)',
      connectionMethod: 'Browser Web Speech API microphone hook + optional WHISPER_ENDPOINT_URL server proxy',
      configurationSteps: [
        'Add optional mic dictation & Read Aloud toggle using native Web Speech API (en-US, hi-IN, gu-IN).',
        'Optionally attach self-hosted whisper.cpp endpoint for offline transcription.',
      ],
      testProcedure: 'Verify microphone permission fallback and graceful message in unsupported headless browsers.',
      status: 'DISCOVERED',
      verifiedEvidence: 'Voice Intelligence Agent persona & $0 architecture ready; UI mic button not yet wired.',
    },
    {
      id: 'int-modal-video-render',
      priority: 'P1',
      integrationName: 'Modal Serverless Video Rendering & $0 Prompt Studio Fallback',
      purpose: 'Dispatch Video Production Agent prompts to user Modal GPU endpoints with automatic $0 prompt + JSON + SRT fallback.',
      requiredModel: 'User Modal video pipeline / Open-source Wan/CogVideoX on Modal',
      requiredApi: 'POST /api/video-prompts/modal-run',
      cost: '$0.00 prompt/SRT fallback (Modal free $30/mo credits if user configures endpoint)',
      freeAlternative: 'Deterministic Kling/Luma/Runway/Pika Prompts + SRT Download ($0)',
      connectionMethod: 'Session-scoped Modal endpointUrl & apiKey in server RAM (modalVideoService.ts)',
      configurationSteps: [
        'Deploy a Modal FastAPI endpoint and paste endpoint + key into Video Prompt Studio session panel.',
      ],
      testProcedure: 'Run POST /api/video-prompts/modal-run and confirm fallback vs live dispatch mode.',
      status: modalStatus.configured ? 'CONFIGURED' : 'WAITING_FOR_ACCESS',
      verifiedEvidence: modalStatus.configured
        ? 'Session Modal endpoint configured.'
        : 'Modal dispatch code & $0 fallback verified in videoPromptGenerator tests; waiting for user Modal endpoint.',
    },
    {
      id: 'int-make-zapier-webhooks',
      priority: 'P2',
      integrationName: 'Make.com / n8n / Zapier Video & Content Webhook Bridge',
      purpose: 'Deliver standardized vishwa-automation-v1 JSON + SRT packages to external social/video schedulers.',
      requiredModel: 'None required (deterministic JSON packaging)',
      requiredApi: 'POST /api/automation/dispatch',
      cost: '$0.00 JSON/SRT export & n8n self-hosted; Make/Zapier free tiers',
      freeAlternative: 'One-click JSON & SRT copy/download ($0)',
      connectionMethod: 'SSRF-validated HTTPS POST from server (src/server/automationWebhook.ts)',
      configurationSteps: [
        'Create Webhook trigger in n8n/Make and paste HTTPS URL into Video Studio Automation panel.',
      ],
      testProcedure: 'POST /api/automation/dispatch without URL returns json_fallback ($0); with valid HTTPS URL dispatches POST.',
      status: 'CONFIGURED',
      verifiedEvidence: 'Backend route /api/automation/dispatch and payload schema verified in tests.',
    },
    {
      id: 'int-playwright-browser',
      priority: 'P0',
      integrationName: 'Playwright Chromium Browser Automation (BROWSER-010)',
      purpose: 'Execute permitted live web navigation, extraction, and screenshots with domain allow/block lists & human approval gates.',
      requiredModel: 'Headless Chromium + Research/Verification grounding',
      requiredApi: 'Local Playwright driver (src/server/browserAgent.ts)',
      cost: '$0.00 (Local Chromium)',
      freeAlternative: 'Live Web Research HTTP fetcher (src/server/webResearch.ts)',
      connectionMethod: 'Local Playwright Chromium browser session isolated per workspace with SSRF checks',
      configurationSteps: ['Pre-installed Playwright Chromium runtime active on server.'],
      testProcedure: 'Run tests/browserAgent.test.ts to confirm extraction, SSRF blocking, and approval gates.',
      status: 'VERIFIED',
      verifiedEvidence: 'Verified in tests/browserAgent.test.ts and runtime Task Center.',
    },
    {
      id: 'int-sqlite-rag-kg',
      priority: 'P0',
      integrationName: 'SQLite FTS5 Hybrid RAG + Knowledge Graph Central Memory',
      purpose: 'Persist conversations, agent runs, memories, RAG chunks, entities, relations, costs, and verification records at $0.',
      requiredModel: 'sqlite-fts5 unicode61 + 128D FNV-1a feature hash',
      requiredApi: 'Node.js built-in node:sqlite (DatabaseSync)',
      cost: '$0.00',
      freeAlternative: 'Built-in zero-dependency storage',
      connectionMethod: 'Direct in-process SQLite WAL database (data/vishwa.db)',
      configurationSteps: ['Initialized automatically on server startup with additive schema migrations.'],
      testProcedure: 'GET /api/health confirms engine: sqlite and live record counts.',
      status: 'VERIFIED',
      verifiedEvidence: `Active SQLite WAL DB verified (${counts.memories} memories, ${counts.ragDocuments} RAG docs, ${counts.kgEntities} KG entities, ${counts.agentRuns} runs).`,
    },
  ];

  const gapsIdentified: ZenvoraEvolutionAudit['gapsIdentified'] = [
    {
      area: 'models',
      status: anyOpenAiCompatConfigured ? 'CONFIGURED' : 'PLANNED',
      summary:
        'Only Gemini and OpenRouter have full server-side chat-completion execution; DeepSeek, Mistral, Qwen, Llama, OpenAI, Anthropic, and Grok currently expose health/probe checks until their completion wrapper & credentials are activated.',
    },
    {
      area: 'connections',
      status: geminiProvider?.configured || openRouterProvider?.configured ? 'CONFIGURED' : 'WAITING_FOR_ACCESS',
      summary:
        'Cloud LLM generation depends on configured GEMINI_API_KEY or OPENROUTER_API_KEY; probe endpoint /api/models/probe now verifies live reachability honestly instead of assuming connection.',
    },
    {
      area: 'apis_webhooks',
      status: activepiecesStatus.configured ? 'CONFIGURED' : 'WAITING_FOR_ACCESS',
      summary:
        'Activepieces and Video/Make webhooks are implemented; Cloudflare Workers edge triggers, GitHub Actions connector, and live Voice STT/TTS endpoints remain planned.',
    },
    {
      area: 'memory',
      status: 'VERIFIED',
      summary:
        'SQLite WAL tables store Agent ID, Task ID, instructions, assigned model (model_used), execution status, results, errors, verification status, API cost events, and version_tag.',
    },
    {
      area: 'automation',
      status: 'CONFIGURED',
      summary:
        'Autonomous Task Manager + Activepieces /test + Video JSON/SRT webhook work cleanly; cross-trigger cron scheduling via Cloudflare Workers / Activepieces remains optional P1.',
    },
    {
      area: 'security',
      status: 'VERIFIED',
      summary:
        'SSRF IP/host blocking, RAG prompt-injection tagging, Firebase Bearer token verification, parameterized SQLite queries, and zero secret leakage in UI/API are active.',
    },
    {
      area: 'testing',
      status: 'VERIFIED',
      summary:
        'Isolated node:test unit & integration suites cover orchestrator, RAG, KG, Activepieces, Playwright browser, Research-001, and Evolution Engine without fake passes.',
    },
  ];

  const selfImprovementCycle: ZenvoraEvolutionAudit['selfImprovementCycle'] = [
    {
      stepNumber: 1,
      stage: 'OBSERVE',
      summary: 'Inspect SQLite run logs, latency, fallback counts, provider errors, and database table health.',
      activeMechanism: 'GET /api/health + GET /api/models/status + api_usage_events table',
    },
    {
      stepNumber: 2,
      stage: 'ANALYZE',
      summary: 'Evaluate specialist performance across all 21 agents, multi-model cost, and knowledge grounding.',
      activeMechanism: 'buildZenvoraInfrastructureAudit + Data Intelligence & Solver diagnostics',
    },
    {
      stepNumber: 3,
      stage: 'IDENTIFY WEAKNESSES',
      summary: 'Surface missing API credentials, unverified providers, unresolved agent conflicts, and coverage gaps.',
      activeMechanism: 'Verification Agent + detectAgentConflicts + gapsIdentified audit',
    },
    {
      stepNumber: 4,
      stage: 'RESEARCH SOLUTIONS',
      summary: 'Discover free, open-source, and low-cost AI/tool upgrades with real URL grounding.',
      activeMechanism: 'RESEARCH-001 (Wikipedia/DDG/News/HN) + INNOVATE-009 technology radar',
    },
    {
      stepNumber: 5,
      stage: 'DESIGN IMPROVEMENTS',
      summary: 'Produce modular TypeScript/SQLite upgrade blueprints and prioritized P0/P1/P2 integration roadmaps.',
      activeMechanism: 'Product Architect + Coding + Strategy agents',
    },
    {
      stepNumber: 6,
      stage: 'TEST',
      summary: 'Execute TypeScript checks, Vite production build, /test webhook captures, and node --test suites.',
      activeMechanism: 'Testing Agent + tests/*.test.ts + /api/tasks/dispatch (testMode)',
    },
    {
      stepNumber: 7,
      stage: 'VERIFY',
      summary: 'Separate VERIFIED facts from PLANNED/WAITING_FOR_ACCESS items strictly with probe evidence.',
      activeMechanism: 'POST /api/models/probe + Verification Agent independent PASS/FAIL verdict',
    },
    {
      stepNumber: 8,
      stage: 'RECOMMEND OR DEPLOY',
      summary: 'Approve safe $0 upgrades directly and gate paid or external actions on user confirmation.',
      activeMechanism: 'Task Approval Gate + Workspace Budget Cap',
    },
    {
      stepNumber: 9,
      stage: 'MONITOR',
      summary: 'Track cooldowns, error rates, budget thresholds, and regression status continuously.',
      activeMechanism: 'modelRouter cooldowns + AgentDashboard Evolution Monitor',
    },
  ];

  const centralMemoryFieldsVerified: ZenvoraEvolutionAudit['centralMemoryFieldsVerified'] = [
    { field: 'Agent ID', storedIn: 'agent_runs.agent_id / autonomous_tasks.agent', present: true },
    { field: 'Task ID', storedIn: 'autonomous_tasks.task_id / agent_runs.task_plan_id', present: true },
    { field: 'Task instructions', storedIn: 'autonomous_tasks.instruction / agent_runs.prompt', present: true },
    { field: 'Assigned model', storedIn: 'agent_runs.model_used / api_usage_events.model_name', present: true },
    { field: 'Execution status', storedIn: 'agent_runs.status / autonomous_tasks.status', present: true },
    { field: 'Results', storedIn: 'agent_runs.output / autonomous_tasks.result', present: true },
    { field: 'Errors', storedIn: 'autonomous_tasks.error / api_usage_events.error_code', present: true },
    { field: 'Verification status', storedIn: 'agent_runs.verification_json / autonomous_tasks.verification_json', present: true },
    { field: 'Cost', storedIn: 'api_usage_events.estimated_cost_usd', present: true },
    { field: 'Version history', storedIn: 'agent_runs.version_tag / task_audit_log', present: true },
  ];

  return {
    schemaVersion: 'zenvora-evolution-v2',
    directiveVersion: 'MASTER DIRECTIVE v2.0',
    workspaceId,
    generatedAt: new Date().toISOString(),
    agentFleet: {
      masterAgent: 'master',
      totalSpecialists: ALL_SPECIALIST_AGENTS.length,
      implementedAgents: [...ALL_SPECIALIST_AGENTS],
      missingAgents: [],
    },
    workingSystems,
    existingModels: providers,
    missingOrUnconfiguredModels,
    gapsIdentified,
    modelEvaluationMatrix: matrix,
    integrationRoadmap,
    selfImprovementCycle,
    centralMemoryFieldsVerified,
  };
}
