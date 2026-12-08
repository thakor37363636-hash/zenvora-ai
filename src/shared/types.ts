export type LanguageCode = 'en' | 'hi' | 'gu';

export type AgentId =
  | 'master'
  | 'research'
  | 'solver'
  | 'coding'
  | 'verification'
  | 'creative'
  | 'automation'
  | 'memory'
  | 'security'
  | 'business'
  | 'innovation'
  | 'browser'
  | 'data_intelligence'
  | 'video_production'
  | 'voice_intelligence'
  | 'language_intelligence'
  | 'education'
  | 'product_architect'
  | 'customer_support'
  | 'finance_intelligence'
  | 'testing'
  | 'strategy';

export type SpecialistAgentId = Exclude<AgentId, 'master'>;

export type TaskDispatchAgentId = AgentId | 'video';

export type TaskStepStatus = 'pending' | 'in_progress' | 'completed' | 'failed';

export type TaskPlanStatus = 'planned' | 'in_progress' | 'completed' | 'failed';

export type MemoryCategory = 'preference' | 'fact' | 'project' | 'instruction';

export type WebResearchProviderId =
  | 'wikipedia'
  | 'google-news-rss'
  | 'duckduckgo-ia'
  | 'hacker-news'
  | 'direct-url';

export type WebSourceFetchStatus =
  | 'fetched'
  | 'snippet_only'
  | 'unavailable'
  | 'timeout'
  | 'rate_limited'
  | 'error';

export interface WebResearchSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  provider: WebResearchProviderId;
  snippet: string;
  extractedContent?: string;
  publishedAt?: string | null;
  retrievedAt: string;
  fetchStatus: WebSourceFetchStatus;
  httpStatus?: number;
  error?: string;
}

export interface WebSearchProviderReport {
  provider: WebResearchProviderId;
  ok: boolean;
  resultCount: number;
  latencyMs: number;
  httpStatus?: number;
  rateLimited?: boolean;
  timedOut?: boolean;
  error?: string;
}

export interface WebResearchSummaryMeta {
  query: string;
  retrievedAt: string;
  totalFound: number;
  fetchedPagesCount: number;
  failedPagesCount: number;
  providersTried: WebSearchProviderReport[];
  warnings: string[];
  ok: boolean;
  failureReason?: string;
}

export interface WebResearchReport extends WebResearchSummaryMeta {
  language: LanguageCode;
  sources: WebResearchSource[];
}

export type BrowserActionType =
  | 'open_url'
  | 'navigate'
  | 'follow_link'
  | 'click'
  | 'scroll'
  | 'fill'
  | 'submit'
  | 'extract'
  | 'screenshot';

export type BrowserActionStatus =
  | 'completed'
  | 'blocked'
  | 'waiting_for_approval'
  | 'failed'
  | 'cancelled';

export interface BrowserElementCandidate {
  tag: string;
  role?: string;
  text: string;
  href?: string;
  selectorHint: string;
  isSensitive?: boolean;
}

export interface BrowserScreenshot {
  id: string;
  url: string;
  title: string;
  dataUrl: string;
  redactedFields: number;
  capturedAt: string;
}

export interface BrowserSecurityEvent {
  id: string;
  type:
    | 'ssrf_blocked'
    | 'domain_blocked'
    | 'download_blocked'
    | 'secret_redacted'
    | 'protection_detected'
    | 'approval_required';
  detail: string;
  url?: string;
  timestamp: string;
}

export interface BrowserActionLog {
  id: string;
  step: number;
  type: BrowserActionType;
  target: string;
  status: BrowserActionStatus;
  summary: string;
  url?: string;
  title?: string;
  requiresApproval?: boolean;
  approvalReason?: string;
  approved?: boolean;
  timestamp: string;
  durationMs: number;
  error?: string;
}

export interface BrowserSessionInfo {
  sessionId: string;
  workspaceId: string;
  currentUrl?: string;
  pageTitle?: string;
  allowedDomains?: string[];
  blockedDomains?: string[];
  active: boolean;
  createdAt: string;
  lastActiveAt: string;
  closedAt?: string;
}

export interface BrowserTaskPlanSummary {
  agentId: 'BROWSER-010';
  identity: 'ZENVORA Browser Agent';
  mode: 'live_browser' | 'plan_only' | 'blocked_or_approval_required';
  capabilitiesApplied: string[];
  automationOpportunities: string[];
  verifiedCompletedActions: string[];
  unexecutedOrPendingActions: string[];
}

export interface BrowserRunReport {
  ok: boolean;
  blocked?: boolean;
  requiresApproval?: boolean;
  approvalAction?: {
    actionType: BrowserActionType;
    target: string;
    value?: string;
    reason: string;
  };
  language: LanguageCode;
  session: BrowserSessionInfo;
  currentUrl?: string;
  pageTitle?: string;
  extractedText?: string;
  elements?: BrowserElementCandidate[];
  actions: BrowserActionLog[];
  screenshots: BrowserScreenshot[];
  securityEvents: BrowserSecurityEvent[];
  sources: WebResearchSource[];
  warnings: string[];
  failureReason?: string;
  browserPlan?: BrowserTaskPlanSummary;
}

export type AutonomousTaskStatus =
  | 'pending'
  | 'planning'
  | 'running'
  | 'paused'
  | 'waiting_for_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ApprovalDecisionStatus = 'pending' | 'approved' | 'rejected';

export interface TaskApprovalRequest {
  id: string;
  taskId: string;
  stepId: string;
  actionType: BrowserActionType | 'sensitive_action';
  target: string;
  reason: string;
  payloadSummary?: string;
  status: ApprovalDecisionStatus;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface AutonomousTaskStep {
  id: string;
  stepNumber: number;
  agent: SpecialistAgentId;
  module: 'eyes' | 'brain' | 'hands' | 'memory' | 'verifier';
  title: string;
  action: string;
  status: AutonomousTaskStatus;
  requiresApproval?: boolean;
  result?: string;
  error?: string;
  retries?: number;
  durationMs?: number;
  browserActions?: BrowserActionLog[];
  sources?: WebResearchSource[];
  verification?: VerificationResult;
}

export interface TaskAuditEntry {
  timestamp: string;
  event: string;
  detail: string;
}

export interface TaskRuntimeOptions {
  allowedDomains?: string[];
  blockedDomains?: string[];
  captureScreenshot?: boolean;
  timeoutMs?: number;
  maxStepRetries?: number;
  learnFromHistory?: boolean;
  approvedStepKeys?: string[];
}

export interface ActivepiecesConfigStatus {
  configured: boolean;
  host?: string;
  source: 'env' | 'none';
}

export interface ActivepiecesDispatchResult {
  configured: boolean;
  attempted: boolean;
  ok: boolean;
  testMode?: boolean;
  host?: string;
  httpStatus?: number;
  task_id: string;
  agent: TaskDispatchAgentId;
  language: LanguageCode;
  message: string;
  responsePreview?: string;
  dispatchedAt: string;
}

export interface AutonomousTask {
  task_id: string;
  user_id: string;
  instruction: string;
  language: LanguageCode;
  agent: TaskDispatchAgentId;
  execution_steps: AutonomousTaskStep[];
  status: AutonomousTaskStatus;
  currentStep: number;
  result?: string;
  error?: string;
  browserActions: BrowserActionLog[];
  screenshots: BrowserScreenshot[];
  approvals: TaskApprovalRequest[];
  sources: WebResearchSource[];
  verification?: VerificationResult;
  auditLog: TaskAuditEntry[];
  runtimeOptions?: TaskRuntimeOptions;
  activepiecesDispatch?: ActivepiecesDispatchResult;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

export interface VerificationResult {
  passed: boolean;
  verdict: 'PASS' | 'FAIL';
  summary: string;
  checkedItems: string[];
  failures: string[];
  recommendations: string[];
  verifiedUrls?: string[];
  unverifiedUrls?: string[];
  sourceAuditStatus?: 'verified' | 'partial' | 'unverified' | 'not_applicable';
}

export type ConfirmationGateCategory =
  | 'external_action'
  | 'payment'
  | 'sensitive_data'
  | 'irreversible_change'
  | 'destructive_file_op'
  | 'production_deployment';

export interface TaskAuthorization {
  authorized: boolean;
  scope: 'safe_autonomous_execution';
  approvedAt: string;
  approvedBy: string;
  approvalAction: 'approve_all' | 'execute_all' | 'resume';
}

export interface ExecutionAuditEntry {
  taskId: string;
  stepId?: string;
  stepNumber?: number;
  agentId?: AgentId;
  toolId?: ToolId;
  approvalTimestamp?: string;
  executionTimestamp: string;
  status: string;
  result?: string;
  failureReason?: string;
}

export type MasterBrainExecutionState =
  | 'idle'
  | 'running'
  | 'paused'
  | 'waiting_for_confirmation'
  | 'stopped'
  | 'completed'
  | 'failed';

export interface MasterBrainStageState {
  stage: MasterBrainWorkflowStageId;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'waiting_for_confirmation';
  detail: string;
  updatedAt?: string;
}

export interface TaskPlanStep {
  id: string;
  stepNumber: number;
  title: string;
  agent: SpecialistAgentId;
  stage?: MasterBrainWorkflowStageId;
  action: string;
  rationale: string;
  status: TaskStepStatus;
  output?: string;
  durationMs?: number;
  retryCount?: number;
  maxRetries?: number;
  lastError?: string;
  requiresConfirmation?: boolean;
  confirmationCategory?: ConfirmationGateCategory;
  confirmationReason?: string;
  confirmedAt?: string;
  skipped?: boolean;
  startedAt?: string;
  completedAt?: string;
  verification?: VerificationResult;
  sources?: WebResearchSource[];
  researchSummary?: WebResearchSummaryMeta;
  browserActions?: BrowserActionLog[];
  toolExecutions?: ToolExecutionRecord[];
}

export interface TaskPlan {
  id: string;
  conversationId: string;
  goal: string;
  language: LanguageCode;
  complexity: 'low' | 'medium' | 'high';
  status: TaskPlanStatus;
  executionState?: MasterBrainExecutionState;
  currentStage?: MasterBrainWorkflowStageId;
  stageProgress?: MasterBrainStageState[];
  batchApprovedAt?: string;
  taskAuthorization?: TaskAuthorization;
  executionAudit?: ExecutionAuditEntry[];
  pausedAt?: string;
  stoppedAt?: string;
  improvementSummary?: string;
  steps: TaskPlanStep[];
  synthesis?: string;
  verificationPassed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  agentId: AgentId;
  language: LanguageCode;
  taskPlan?: TaskPlan | null;
  latencyMs?: number;
  model?: string;
  ragCitations?: RagCitation[];
  kgFacts?: KgMatchedCitation[];
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  language: LanguageCode;
  activeAgent: AgentId;
  messageCount?: number;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryEntry {
  id: string;
  userId?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  language: LanguageCode;
  sourceConversationId?: string | null;
  importance: number;
  createdAt: string;
  updatedAt: string;
}

export type ToolId =
  | 'browser_automation'
  | 'web_research'
  | 'code_execution'
  | 'github_integration'
  | 'file_operations'
  | 'database_operations'
  | 'memory_retrieval'
  | 'api_integrations'
  | 'video_voice_services'
  | 'workflow_automation';

export type ToolConnectionStatus = 'connected' | 'disconnected' | 'requires_approval' | 'error';

export type ToolRiskLevel = 'read_only' | 'mutating' | 'external_paid' | 'destructive';

export interface ToolStatusDescriptor {
  toolId: ToolId;
  name: string;
  category: string;
  connected: boolean;
  status: ToolConnectionStatus;
  riskLevel: ToolRiskLevel;
  reason: string;
  missingConfig?: string[];
  details?: Record<string, unknown>;
}

export interface ToolExecutionRecord {
  toolId: ToolId;
  action: string;
  status: 'completed' | 'disconnected' | 'requires_approval' | 'failed';
  connected: boolean;
  requiresApproval: boolean;
  approvalReason?: string;
  durationMs: number;
  retriesAttempted: number;
  summary: string;
  data?: Record<string, unknown>;
  error?: string;
  executedAt: string;
}

export interface ToolAuditLogEntry {
  id: string;
  workspaceId: string;
  runId?: string | null;
  taskPlanId?: string | null;
  taskId?: string | null;
  agentId: AgentId;
  toolId: ToolId;
  action: string;
  status: 'completed' | 'disconnected' | 'requires_approval' | 'failed';
  connected: boolean;
  requiresApproval: boolean;
  approvalTimestamp?: string | null;
  executionTimestamp?: string | null;
  durationMs: number;
  summary: string;
  result?: string | null;
  error?: string | null;
  failureReason?: string | null;
  createdAt: string;
}

export interface AgentExecutionContractSummary {
  agentId: AgentId;
  code: string;
  allowedTools: ToolId[];
  timeoutMs: number;
  maxRetries: number;
  supportsLlmEnhancement: boolean;
  executionMode: 'tool_and_llm' | 'tool_first_deterministic' | 'local_and_hybrid';
}

export interface AgentRun {
  id: string;
  agentId: AgentId;
  conversationId?: string | null;
  taskPlanId?: string | null;
  prompt: string;
  output: string;
  language: LanguageCode;
  status: 'completed' | 'failed';
  executionStatus?: 'completed' | 'waiting_for_approval' | 'failed' | 'disconnected_tool';
  durationMs: number;
  retriesAttempted?: number;
  verification?: VerificationResult;
  sources?: WebResearchSource[];
  researchSummary?: WebResearchSummaryMeta;
  browserActions?: BrowserActionLog[];
  screenshots?: BrowserScreenshot[];
  ragCitations?: RagCitation[];
  kgFacts?: KgMatchedCitation[];
  structuredReport?: StructuredResearchReport;
  toolExecutions?: ToolExecutionRecord[];
  structuredOutput?: Record<string, unknown>;
  routeKind?: 'local' | 'cached' | 'llm';
  modelUsed?: string;
  versionTag?: string;
  estimatedCostUsd?: number;
  createdAt: string;
}

export interface GeminiTestResult {
  ok: boolean;
  model: string;
  reply?: string;
  latencyMs: number;
  error?: string;
  rawError?: string;
  code?: string;
  httpStatus?: number;
  retryAfterSeconds?: number;
  retriesAttempted?: number;
}

export interface VisionProbeResult {
  ok: boolean;
  configured: boolean;
  attempted: boolean;
  succeeded: boolean;
  model: string;
  fallbackModel: string;
  latencyMs: number;
  summary?: string;
  code?: string;
  httpStatus?: number;
  error?: string;
  checkedAt: string;
  secretExposed: false;
}

export interface VisionHealthStatus {
  ok: boolean;
  visionReady: boolean;
  configured: boolean;
  available: boolean;
  inCooldown: boolean;
  verified: boolean;
  status: 'available' | 'blocked' | 'failed' | 'unconfigured' | 'configured_unverified';
  keySource: 'process.env.GEMINI_API_KEY' | 'none';
  primaryModel: string;
  fallbackModel: string;
  userAgentHeader: string;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  blockerReason?: string;
  platformSecretSupport: {
    supported: boolean;
    envVarName: 'GEMINI_API_KEY';
    runtimeInjection: string;
    clientExposed: false;
    localDotEnvFallbackSupported: boolean;
    manualSetupSteps: string[];
  };
  probe?: VisionProbeResult;
  checkedAt: string;
  secretExposed: false;
}

export interface SystemHealth {
  ok: boolean;
  status?: 'healthy' | 'degraded' | 'error';
  database: {
    engine: string;
    connected: boolean;
    writable?: boolean;
    emptyMemories?: boolean;
    emptyRagIndex?: boolean;
    conversations: number;
    messages: number;
    taskPlans: number;
    memories: number;
    agentRuns: number;
    autonomousTasks?: number;
    ragDocuments?: number;
    ragChunks?: number;
    kgEntities?: number;
    kgRelations?: number;
    orchestrationRuns?: number;
  };
  gemini: {
    configured: boolean;
    available?: boolean;
    inCooldown?: boolean;
    verified?: boolean;
    status?: 'available' | 'blocked' | 'failed' | 'unconfigured' | 'configured_unverified';
    model: string;
    fallbackModel?: string;
    lastErrorCode?: string;
    lastErrorMessage?: string;
    timeoutConfig?: {
      primaryAttemptTimeoutMs: number;
      fallbackAttemptTimeoutMs: number;
      totalBudgetMs: number;
      maxRetries: number;
      baseDelayMs: number;
      maxWaitMs: number;
    };
    probe?: GeminiTestResult;
  };
  vision?: VisionHealthStatus;
  rag?: {
    connected: boolean;
    ftsReady: boolean;
    indexedDocuments: number;
    indexedChunks: number;
    empty: boolean;
    indexStatus: 'empty' | 'populated';
    note: string;
  };
  tools?: {
    total: number;
    connectedCount: number;
    disconnectedCount: number;
    approvalRequiredCount: number;
    items: Array<{
      toolId: string;
      name: string;
      connected: boolean;
      status: string;
      reason?: string;
    }>;
  };
  tasks?: {
    planned: number;
    inProgress: number;
    completed: number;
    failed: number;
    autonomousRunning: number;
  };
  auth?: {
    firebaseTokenVerification: boolean;
    mode: 'firebase' | 'guest';
    verifiedUid: string | null;
    projectId: string;
  };
  timestamp: string;
}

export interface MemoryPersistenceResponse {
  memory: MemoryEntry;
  confirmed: boolean;
  readBackVerified: boolean;
  storage: 'sqlite';
  workspaceId: string;
}

export interface MemoryReadBackReport {
  ok: boolean;
  memoryId: string;
  workspaceId: string;
  latencyMs: number;
  verifiedAt: string;
  title?: string;
  error?: string;
}

export type RagSourceType =
  | 'memory'
  | 'document'
  | 'note'
  | 'web_research'
  | 'browser_extract';

export type RagTrustLevel = 'user_verified' | 'untrusted_external';

export interface RagDocument {
  id: string;
  workspaceId: string;
  title: string;
  sourceType: RagSourceType;
  sourceUrl?: string | null;
  language: LanguageCode;
  trustLevel: RagTrustLevel;
  injectionFlags: string[];
  contentPreview: string;
  chunkCount: number;
  memoryId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RagDocumentDetail extends RagDocument {
  content: string;
}

export interface RagChunk {
  id: string;
  documentId: string;
  workspaceId: string;
  chunkIndex: number;
  charStart: number;
  charEnd: number;
  tokenCount: number;
  content: string;
  title: string;
  sourceType: RagSourceType;
  sourceUrl?: string | null;
  trustLevel: RagTrustLevel;
  injectionFlags: string[];
  updatedAt: string;
}

export interface RagCitation {
  citationId: string;
  documentId: string;
  chunkId: string;
  chunkIndex: number;
  title: string;
  sourceType: RagSourceType;
  sourceUrl?: string | null;
  trustLevel: RagTrustLevel;
  injectionFlags: string[];
  snippet: string;
  keywordScore: number;
  vectorScore: number;
  hybridScore: number;
}

export interface RagQueryResponse {
  query: string;
  citations: RagCitation[];
  totalMatches: number;
  engine: 'sqlite_fts5_hybrid';
  vectorMethod?: 'fnv1a_128d_feature_hash';
  cacheHit?: boolean;
  workspaceId: string;
}

export type ModelProviderId =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'grok'
  | 'llama'
  | 'mistral'
  | 'qwen'
  | 'local-rag';

export type IntegrationStatus =
  | 'DISCOVERED'
  | 'PLANNED'
  | 'WAITING_FOR_ACCESS'
  | 'CONFIGURED'
  | 'TESTING'
  | 'VERIFIED'
  | 'FAILED';

export interface ModelProviderStatus {
  provider: ModelProviderId;
  configured: boolean;
  available: boolean;
  verified?: boolean;
  integrationStatus?: IntegrationStatus;
  lastVerifiedAt?: string;
  keySource?: 'session' | 'env' | 'none';
  activeModel: string;
  fallbackModel?: string;
  inCooldown: boolean;
  cooldownUntil?: string;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  totalCalls: number;
  cacheHits: number;
  errorCount?: number;
  avgLatencyMs?: number;
  estimatedCostUsd?: number;
  note?: string;
}

export interface WorkspaceBudgetConfig {
  workspaceId: string;
  dailyCallLimit: number;
  dailyCostLimitUsd: number;
  updatedAt: string;
}

export interface WorkspaceUsageSummary {
  workspaceId: string;
  windowDateUtc: string;
  llmCallsToday: number;
  localCallsToday: number;
  cacheHitsToday: number;
  errorsToday: number;
  totalInputTokensEst: number;
  totalOutputTokensEst: number;
  estimatedCostUsdToday: number;
  avgLatencyMs: number;
  dailyCallLimit: number;
  dailyCostLimitUsd: number;
  remainingCalls: number;
  remainingCostUsd: number;
  budgetExceeded: boolean;
  budgetReason?: string;
}

// ============================================================================
// PHASE 3: KNOWLEDGE GRAPH & ADVANCED MULTI-AGENT ORCHESTRATION
// ============================================================================

export type KgEntityType =
  | 'concept'
  | 'person'
  | 'organization'
  | 'project'
  | 'technology'
  | 'location'
  | 'document'
  | 'preference'
  | 'other';

export type KgSourceType =
  | 'manual'
  | 'memory'
  | 'rag_document'
  | 'web_research'
  | 'browser_extract'
  | 'agent_run';

export type KgTrustLevel = 'user_verified' | 'untrusted_external';

export interface KgEntity {
  id: string;
  workspaceId: string;
  canonicalKey: string;
  name: string;
  aliases: string[];
  entityType: KgEntityType;
  description: string;
  language: LanguageCode;
  confidence: number;
  trustLevel: KgTrustLevel;
  injectionFlags: string[];
  provenanceCount: number;
  primarySourceTitle?: string;
  primarySourceType?: KgSourceType;
  createdAt: string;
  updatedAt: string;
}

export interface KgRelation {
  id: string;
  workspaceId: string;
  sourceEntityId: string;
  sourceEntityName: string;
  targetEntityId: string;
  targetEntityName: string;
  relationType: string;
  description: string;
  confidence: number;
  trustLevel: KgTrustLevel;
  sourceType: KgSourceType;
  sourceId?: string | null;
  sourceUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KgProvenanceEntry {
  id: string;
  workspaceId: string;
  entityId?: string | null;
  relationId?: string | null;
  sourceType: KgSourceType;
  sourceId?: string | null;
  sourceTitle: string;
  sourceUrl?: string | null;
  excerpt: string;
  trustLevel: KgTrustLevel;
  confidence: number;
  extractedAt: string;
}

export interface KgEntityDetail extends KgEntity {
  outgoingRelations: KgRelation[];
  incomingRelations: KgRelation[];
  provenance: KgProvenanceEntry[];
}

export interface KgMatchedCitation {
  citationId: string;
  entityId: string;
  name: string;
  entityType: KgEntityType;
  aliases: string[];
  description: string;
  confidence: number;
  trustLevel: KgTrustLevel;
  sourceSummary: string;
  score: number;
}

export interface KgQueryResult {
  query: string;
  workspaceId: string;
  entities: KgMatchedCitation[];
  relations: KgRelation[];
  provenance: KgProvenanceEntry[];
  totalMatched: number;
}

export type OrchestrationSubtaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'recovered'
  | 'failed'
  | 'waiting_for_approval';

export interface OrchestrationSubtask {
  id: string;
  stepNumber: number;
  title: string;
  agent: SpecialistAgentId;
  action: string;
  rationale: string;
  status: OrchestrationSubtaskStatus;
  output?: string;
  error?: string;
  recoveredFromError?: string;
  recoveryStrategy?: string;
  durationMs?: number;
  sources?: WebResearchSource[];
  ragCitations?: RagCitation[];
  browserActions?: BrowserActionLog[];
  verification?: VerificationResult;
  requiresApproval?: boolean;
  approvalReason?: string;
}

export interface AgentConflict {
  id: string;
  topic: string;
  severity: 'low' | 'medium' | 'high';
  kind: 'factual' | 'numerical' | 'version' | 'policy_or_trust';
  sourceA: {
    label: string;
    claim: string;
    trustLevel: KgTrustLevel;
  };
  sourceB: {
    label: string;
    claim: string;
    trustLevel: KgTrustLevel;
  };
  resolution?: string;
  resolvedBy: 'verification_agent' | 'user_verified_precedence' | 'unresolved';
}

export interface OrchestrationSharedKnowledgeSummary {
  memoryCount: number;
  ragCitationCount: number;
  kgEntityCount: number;
  kgRelationCount: number;
  recentVerifiedRunsUsed: number;
  untrustedSourceCount: number;
}

export type MasterBrainWorkflowStageId =
  | 'understand'
  | 'analyze'
  | 'research'
  | 'plan'
  | 'execute'
  | 'verify'
  | 'improve';

export interface OrchestrationWorkflowStage {
  stage: MasterBrainWorkflowStageId;
  label: string;
  status: 'completed' | 'skipped' | 'attention';
  detail: string;
}

export interface OrchestrationImprovementReport {
  mistakesAnalyzed: string[];
  weaknessesIdentified: string[];
  suggestedImprovements: string[];
  preDeployChecks: string[];
  generatedAt: string;
}

export interface OrchestrationRun {
  id: string;
  workspaceId: string;
  goal: string;
  language: LanguageCode;
  status: 'completed' | 'waiting_for_approval' | 'failed';
  usedGemini: boolean;
  degradedMode: boolean;
  subtasks: OrchestrationSubtask[];
  conflicts: AgentConflict[];
  verification?: VerificationResult;
  sharedKnowledge: OrchestrationSharedKnowledgeSummary;
  ragCitations: RagCitation[];
  kgFacts: KgMatchedCitation[];
  sources: WebResearchSource[];
  workflowStages?: OrchestrationWorkflowStage[];
  improvementReport?: OrchestrationImprovementReport;
  finalAnswer: string;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// AI VIDEO PROMPT GENERATOR (GUJARATI / HINDI / ENGLISH -> KLING / LUMA / RUNWAY / PIKA)
// ============================================================================

export type VideoStyle = 'cartoon' | '3d' | 'realistic';

export type VideoAspectRatio = '9:16' | '16:9' | '1:1';

export type VideoResolution = '720p' | '1080p';

export type VideoPlatform = 'kling' | 'luma' | 'runway' | 'pika';

export type VideoPlatformSelection = VideoPlatform | 'all';

export type CartoonExpression =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'talking'
  | 'thinking';

export type CartoonAction =
  | 'walk'
  | 'run'
  | 'sit'
  | 'jump'
  | 'dance'
  | 'wave'
  | 'talk'
  | 'idle';

export type CartoonSpecies =
  | 'human'
  | 'robot'
  | 'elephant'
  | 'lion'
  | 'bird'
  | 'dog'
  | 'monkey'
  | 'deer';

export type CartoonBodyBuild = 'slim' | 'standard' | 'broad' | 'compact';

export type CartoonHairStyle =
  | 'spiky'
  | 'bob'
  | 'turban'
  | 'cap'
  | 'crown'
  | 'wig'
  | 'ponytail'
  | 'bald';

export type CartoonAccessory =
  | 'none'
  | 'glasses'
  | 'mustache'
  | 'scarf'
  | 'crown'
  | 'badge';

export type CartoonBackgroundType =
  | 'village'
  | 'forest'
  | 'river'
  | 'mountain'
  | 'courtroom'
  | 'darbar'
  | 'city'
  | 'school'
  | 'night'
  | 'space';

export type CartoonTimeOfDay = 'dawn' | 'day' | 'golden-hour' | 'night';

export type CartoonRenderEngine = '3d-pbr' | '2d-cartoon' | 'wan-kaggle-bridge';

export type CartoonSoundEffect = 'none' | 'chime' | 'footsteps' | 'fanfare' | 'gavel' | 'thunder';

export type CartoonCameraMotion =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'follow-speaker'
  | 'static';

export type CartoonTransitionType =
  | 'crossfade'
  | 'slide-left'
  | 'wipe-right'
  | 'zoom-crossfade';

export type CartoonWeatherType = 'clear' | 'sunbeams' | 'rain' | 'fireflies' | 'stars';

export type CartoonBgmStyle = 'cheerful' | 'epic' | 'calm' | 'none';

export type GeminiVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export interface CartoonCharacterSpec {
  id: string;
  libraryId?: string;
  name: string;
  role: string;
  species: CartoonSpecies;
  bodyBuild: CartoonBodyBuild;
  hairStyle: CartoonHairStyle;
  accessory: CartoonAccessory;
  shirtColor: string;
  pantsColor: string;
  accentColor: string;
  skinTone: string;
  hairColor: string;
  scale: number;
  voiceGender: 'male' | 'female' | 'child';
  voicePitch: number;
  voiceRate: number;
  geminiVoiceName: GeminiVoiceName;
}

export interface CartoonCharacterLibraryEntry {
  libraryId: string;
  category: 'royal' | 'everyday' | 'school' | 'civic' | 'animal' | 'scifi' | 'custom';
  tags: string[];
  labelGu: string;
  labelHi: string;
  labelEn: string;
  spec: Omit<CartoonCharacterSpec, 'id'>;
}

export interface CartoonSceneActorState {
  characterId: string;
  action: CartoonAction;
  expression: CartoonExpression;
  startX: number; // Normalized 0.08 to 0.92 across stage width
  targetX: number; // Normalized 0.08 to 0.92 across stage width
  yOffset: number; // Pixel offset from ground plane
  facing: -1 | 1; // 1 = right, -1 = left
}

export interface CartoonSceneSpec {
  id: string;
  sceneNumber: number;
  title: string;
  background: CartoonBackgroundType;
  timeOfDay?: CartoonTimeOfDay;
  durationSec: number;
  camera: CartoonCameraMotion;
  transition: CartoonTransitionType;
  weather: CartoonWeatherType;
  soundEffect?: CartoonSoundEffect;
  speakerCharacterId: string;
  dialogue: string;
  caption: string;
  actors: CartoonSceneActorState[];
  aiImageUrl?: string;
  aiArtPrompt?: string;
  aiClipUrl?: string;
  aiClipModel?: string;
  aiClipStatus?: 'idle' | 'rendering' | 'ready' | 'error';
  aiClipError?: string;
}

export interface CartoonExportMp4Result {
  ok: boolean;
  mimeType: 'video/mp4';
  filename: string;
  videoBase64: string;
  bytes: number;
  encoder: string;
}

export interface WanWorkerConfigStatus {
  configured: boolean;
  hasWorkerUrl: boolean;
  hasToken: boolean;
  workerHost?: string;
  modelPreference: 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b';
  keySource: 'session' | 'env' | 'none';
}

export interface WanWorkerProbeResult {
  ok: boolean;
  connected: boolean;
  ready?: boolean;
  gpuAvailable?: boolean;
  workerHost?: string;
  gpuName?: string;
  vramTotalGb?: number;
  vramFreeGb?: number;
  dependenciesReady?: boolean;
  missingDependencies?: string[];
  supportedModels?: string[];
  modelLoaded?: string;
  reason?: string;
  statusCode?: number;
  message: string;
}

export interface WanSceneRenderResult {
  sceneNumber: number;
  ok: boolean;
  modelUsed?: string;
  videoUrl?: string;
  durationSec?: number;
  resolution?: string;
  seed?: number;
  bytes?: number;
  latencyMs?: number;
  error?: string;
}

export interface WanBatchRenderOutcome {
  ok: boolean;
  connected: boolean;
  workerHost?: string;
  modelUsed?: string;
  stitchedVideoUrl?: string;
  readyClipCount?: number;
  failedClipCount?: number;
  durationMs?: number;
  sceneResults: WanSceneRenderResult[];
  message: string;
  fallbackNotice: string;
}

export interface CartoonStoryProject {
  id: string;
  workspaceId?: string;
  title: string;
  storyPrompt: string;
  language: LanguageCode;
  style: VideoStyle;
  renderEngine?: CartoonRenderEngine;
  aspectRatio: VideoAspectRatio;
  resolution: VideoResolution;
  bgMusicStyle: CartoonBgmStyle;
  characters: CartoonCharacterSpec[];
  scenes: CartoonSceneSpec[];
  engineUsed: 'gemini' | 'openrouter' | 'local-fallback';
  modelUsed: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  wanOutcome?: WanBatchRenderOutcome;
  createdAt: string;
  updatedAt: string;
}

export interface CartoonStoryProjectSummary {
  id: string;
  workspaceId: string;
  title: string;
  storyPrompt: string;
  language: LanguageCode;
  aspectRatio: VideoAspectRatio;
  resolution: VideoResolution;
  sceneCount: number;
  characterCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartoonTtsResult {
  ok: boolean;
  audioBase64?: string;
  mimeType?: 'audio/wav';
  modelUsed?: string;
  voiceName?: GeminiVoiceName;
  fallbackToBrowserSpeech: boolean;
  reason?: string;
}

export interface VideoPromptClip {
  clipNumber: number;
  title: string;
  durationSec: number;
  aspectRatio: VideoAspectRatio;
  style: VideoStyle;
  cameraMovement: string;
  lighting: string;
  narrationOrContext: string;
  prompt: string;
  platformPrompts: Record<VideoPlatform, string>;
  negativePrompt: string;
}

export interface ModalConfigStatus {
  configured: boolean;
  hasEndpoint: boolean;
  hasApiKey: boolean;
  endpointHost?: string;
  keySource: 'session' | 'env' | 'none';
}

export interface ModalDispatchOutcome {
  attempted: boolean;
  ok: boolean;
  fallbackUsed: boolean;
  endpointHost?: string;
  httpStatus?: number;
  jobId?: string;
  videoUrl?: string;
  statusText?: string;
  message: string;
  responsePreview?: string;
}

export interface VideoPromptPackage {
  id: string;
  topic: string;
  language: LanguageCode;
  style: VideoStyle;
  aspectRatio: VideoAspectRatio;
  durationPerClip: number;
  clipCount: number;
  totalDurationSec: number;
  targetPlatform: VideoPlatformSelection;
  clips: VideoPromptClip[];
  srtSubtitles?: string;
  providerUsed: 'local-fallback' | 'gemini' | 'openrouter';
  modelUsed: string;
  routeKind: 'local' | 'llm';
  fallbackUsed: boolean;
  fallbackReason?: string;
  modalOutcome?: ModalDispatchOutcome;
  disclaimer: string;
  createdAt: string;
}

export interface AutomationScenePrompt {
  sceneNumber: number;
  title: string;
  startTime: string;
  endTime: string;
  durationSec: number;
  aspectRatio: VideoAspectRatio;
  style: VideoStyle;
  cameraMovement: string;
  lighting: string;
  narrationOrScript: string;
  masterPrompt: string;
  platformPrompts: Record<VideoPlatform, string>;
  negativePrompt: string;
}

export interface VideoAutomationJsonPayload {
  schemaVersion: 'vishwa-automation-v1';
  brand: 'VISHWA AI';
  packageId: string;
  topic: string;
  language: LanguageCode;
  style: VideoStyle;
  aspectRatio: VideoAspectRatio;
  durationPerClip: number;
  clipCount: number;
  totalDurationSec: number;
  targetPlatform: VideoPlatformSelection;
  routeKind: 'local' | 'llm';
  modelUsed: string;
  generatedAt: string;
  script: {
    language: LanguageCode;
    lines: Array<{ sceneNumber: number; timestamp: string; text: string }>;
    fullText: string;
  };
  sceneVideoPrompts: AutomationScenePrompt[];
  srtSubtitles: string;
  honestNotice: string;
}

export interface AutomationWebhookDispatchResult {
  ok: boolean;
  mode: 'webhook' | 'json_fallback';
  webhookHost?: string;
  httpStatus?: number;
  manualActionRequired?: boolean;
  manualActionReason?: string;
  message: string;
  payload: VideoAutomationJsonPayload;
  responsePreview?: string;
  dispatchedAt: string;
}

// ============================================================================
// ZENVORA AI — AUTONOMOUS RESEARCH AGENT (RESEARCH-001)
// ============================================================================

export interface StructuredResearchReport {
  agentId: 'RESEARCH-001';
  task: string;
  researchObjective: string;
  subQuestions: string[];
  discoveries: string[];
  technologyDetails: string[];
  advantages: string[];
  limitations: string[];
  cost: string;
  freeAlternatives: string[];
  verification: string;
  verifiedFacts: string[];
  assumptions: string[];
  recommendations: string[];
  nextAction: string;
  focusAreas: string[];
  sourcesUsed: Array<{
    title: string;
    url: string;
    provider: string;
    fetchStatus: WebSourceFetchStatus;
    publishedAt?: string | null;
    retrievedAt: string;
  }>;
  generatedAt: string;
}

export interface ResearchDeliveryStatus {
  channel: 'master_brain_memory' | 'activepieces' | 'webhook';
  attempted: boolean;
  delivered: boolean;
  httpStatus?: number;
  host?: string;
  recordId?: string;
  message: string;
  checkedAt: string;
}

export interface ResearchMasterBrainHandoff {
  schemaVersion: 'zenvora-research-001-v1';
  agentId: 'RESEARCH-001';
  identity: 'ZENVORA Research Agent';
  taskId: string;
  language: LanguageCode;
  status: 'verified' | 'partial' | 'unverified' | 'failed';
  structuredReport: StructuredResearchReport;
  markdownReport: string;
  verification?: VerificationResult;
  sources: WebResearchSource[];
  deliveries: ResearchDeliveryStatus[];
  generatedAt: string;
}

// ============================================================================
// ZENVORA AI — MASTER DIRECTIVE v2.0 EVOLUTION & INTEGRATION ENGINE
// ============================================================================

export interface ModelEvaluationEntry {
  provider: ModelProviderId;
  displayName: string;
  recommendedRole: string;
  intelligenceReasoning: string;
  codingCapability: string;
  researchCapability: string;
  imageVideoCapabilities: string;
  voiceCapabilities: string;
  apiAvailability: string;
  freeUsageAvailability: string;
  operatingCost: string;
  privacySecurity: string;
  integrationFeasibility: string;
  currentStatus: IntegrationStatus;
  worthIntegrating: boolean;
  honestNote: string;
}

export interface IntegrationRoadmapItem {
  id: string;
  priority: 'P0' | 'P1' | 'P2';
  integrationName: string;
  purpose: string;
  requiredModel: string;
  requiredApi: string;
  cost: string;
  freeAlternative: string;
  connectionMethod: string;
  configurationSteps: string[];
  testProcedure: string;
  status: IntegrationStatus;
  verifiedEvidence: string;
}

export interface ModelProbeResult {
  ok: boolean;
  provider: ModelProviderId;
  status: IntegrationStatus;
  configured: boolean;
  reachable: boolean;
  activeModel: string;
  latencyMs: number;
  message: string;
  checkedAt: string;
  secretExposed: false;
}

export interface ZenvoraEvolutionAudit {
  schemaVersion: 'zenvora-evolution-v2';
  directiveVersion: 'MASTER DIRECTIVE v2.0';
  workspaceId: string;
  generatedAt: string;
  agentFleet: {
    masterAgent: 'master';
    totalSpecialists: number;
    implementedAgents: SpecialistAgentId[];
    missingAgents: string[];
  };
  workingSystems: string[];
  existingModels: ModelProviderStatus[];
  missingOrUnconfiguredModels: ModelProviderId[];
  gapsIdentified: Array<{
    area: 'models' | 'connections' | 'apis_webhooks' | 'memory' | 'automation' | 'security' | 'testing';
    status: IntegrationStatus;
    summary: string;
  }>;
  modelEvaluationMatrix: ModelEvaluationEntry[];
  integrationRoadmap: IntegrationRoadmapItem[];
  selfImprovementCycle: Array<{
    stepNumber: number;
    stage:
      | 'OBSERVE'
      | 'ANALYZE'
      | 'IDENTIFY WEAKNESSES'
      | 'RESEARCH SOLUTIONS'
      | 'DESIGN IMPROVEMENTS'
      | 'TEST'
      | 'VERIFY'
      | 'RECOMMEND OR DEPLOY'
      | 'MONITOR';
    summary: string;
    activeMechanism: string;
  }>;
  centralMemoryFieldsVerified: Array<{
    field: string;
    storedIn: string;
    present: boolean;
  }>;
}

// ============================================================================
// ZENVORA AI — SIMA 2 INSPIRED AUTONOMOUS ACTION INTELLIGENCE AGENT
// ============================================================================

export type ActionAgentLoopStage =
  | 'OBSERVE'
  | 'UNDERSTAND'
  | 'PLAN'
  | 'ACT'
  | 'OBSERVE_AGAIN'
  | 'VERIFY'
  | 'IMPROVE';

export type ActionCommandType =
  | 'navigate'
  | 'click_selector'
  | 'click_coords'
  | 'fill'
  | 'scroll'
  | 'extract'
  | 'done';

export interface ActionUiBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export type ActionSpatialZone =
  | 'top_nav'
  | 'header'
  | 'main_content'
  | 'sidebar_left'
  | 'sidebar_right'
  | 'footer';

export interface ActionUiElement {
  index: number;
  tag: string;
  role?: string;
  id?: string;
  text: string;
  ariaLabel?: string;
  placeholder?: string;
  href?: string;
  selector: string;
  disabled?: boolean;
  isSensitive?: boolean;
  bbox?: ActionUiBoundingBox;
  spatialZone?: ActionSpatialZone;
  nearLabel?: string;
}

export interface ActionOcrTextBlock {
  text: string;
  tag: string;
  zone: ActionSpatialZone;
  y: number;
}

export interface ActionObservation {
  observationIndex: number;
  phase: 'initial' | 'post_action' | 'recovery' | 'final';
  url: string;
  title: string;
  screenshotDataUrl: string;
  screenshotMimeType: 'image/png' | 'image/jpeg';
  screenshotBytes: number;
  viewport: { width: number; height: number };
  visibleTextExcerpt: string;
  ocrTextBlocks?: ActionOcrTextBlock[];
  spatialSummary?: string;
  elements: ActionUiElement[];
  elementCount: number;
  visionUsed: boolean;
  visionSource: 'gemini_vision' | 'dom_geometry_fallback';
  visionModel?: string;
  visionError?: string;
  detectedSummary: string;
  headings?: string[];
  hasPasswordInput: boolean;
  hasCaptcha: boolean;
  hasPaywall: boolean;
  observedAt: string;
}

export interface ActionExtractedInfo {
  url: string;
  title: string;
  headings: string[];
  excerpt: string;
  matchedTerms: string[];
  extractedAt: string;
}

export interface ActionPlannedCommand {
  type: ActionCommandType;
  target?: string;
  selector?: string;
  x?: number;
  y?: number;
  value?: string;
  submitEnter?: boolean;
  reason: string;
  confidence: number;
  source: 'gemini_vision' | 'dom_geometry_planner';
}

export interface ActionStepTrace {
  cycleNumber: number;
  stagesExecuted: ActionAgentLoopStage[];
  understoodSubgoal: string;
  plannedAction: ActionPlannedCommand;
  requiresConfirmation?: boolean;
  executed: boolean;
  status: 'completed' | 'recovered' | 'failed' | 'waiting_for_approval' | 'blocked';
  beforeUrl: string;
  afterUrl: string;
  screenChanged: boolean;
  domDiffSummary: string;
  recoveryAttempted?: boolean;
  recoveryNote?: string;
  replanned?: boolean;
  replanReason?: string;
  error?: string;
  durationMs: number;
  timestamp: string;
}

export interface ActionVerificationResult {
  passed: boolean;
  verdict: 'PASS' | 'FAIL';
  summary: string;
  expectedCondition: string;
  observedOutcome: string;
  evidenceChecks: string[];
  failures: string[];
}

export interface ActionExperienceBridgeSummary {
  recalledCount: number;
  memoryHits: number;
  ragHits: number;
  kgHits: number;
  notes: string[];
}

export interface ActionAgentReport {
  ok: boolean;
  agentCode: 'ZENVORA-ACTION-01';
  executionStatus: 'completed' | 'failed' | 'blocked' | 'waiting_for_approval' | 'timed_out';
  goal: string;
  language: LanguageCode;
  startUrl: string;
  finalUrl: string;
  finalTitle: string;
  closedLoopCycles: number;
  retriesAttempted: number;
  observations: ActionObservation[];
  steps: ActionStepTrace[];
  screenshots: BrowserScreenshot[];
  extractedInfo?: ActionExtractedInfo;
  securityEvents: BrowserSecurityEvent[];
  verification: ActionVerificationResult;
  improvementNotes: string[];
  experienceBridge?: ActionExperienceBridgeSummary;
  persistedMemoryId?: string;
  persistedRagDocId?: string;
  failureMemoryId?: string;
  visionCapability: {
    configured: boolean;
    attempted: boolean;
    succeeded: boolean;
    model?: string;
    blockerReason?: string;
  };
  blockerNotice?: string;
  requiresApproval?: boolean;
  approvalReason?: string;
  blocked?: boolean;
  failureReason?: string;
  durationMs: number;
  completedAt: string;
}

export type SupportedVisionImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export type SpatialRelationType = 'left' | 'right' | 'above' | 'below' | 'front' | 'behind';

export interface VisionImageDimensions {
  width: number;
  height: number;
}

export interface VisionNormalizedBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisionSpatialObject {
  id: string;
  label: string;
  confidence: number;
  uncertain?: boolean;
  bbox?: VisionNormalizedBoundingBox;
}

export interface VisionSpatialRelation {
  subjectId: string;
  subjectLabel: string;
  relation: SpatialRelationType;
  targetId: string;
  targetLabel: string;
  evidence: string;
}

export interface VisionMultilingualDescription {
  gujarati: string;
  hindi: string;
  english: string;
}

export interface VisionImageAnalysisResult {
  ok: boolean;
  configured: boolean;
  attempted: boolean;
  succeeded: boolean;
  model: string;
  fallbackModel: string;
  latencyMs: number;
  retriesAttempted: number;
  fileName?: string;
  mimeType: SupportedVisionImageMimeType;
  imageBytes: number;
  imageDimensions?: VisionImageDimensions;
  descriptions?: VisionMultilingualDescription;
  detectedElements?: string[];
  visibleText?: string;
  spatialObjects?: VisionSpatialObject[];
  spatialRelations?: VisionSpatialRelation[];
  spatialUncertaintyNote?: string;
  code?: string;
  httpStatus: number;
  error?: string;
  retryable?: boolean;
  timedOut?: boolean;
  checkedAt: string;
  secretExposed: false;
}

export type AppBuilderProjectType = 'website' | 'android' | 'fullstack' | 'game';
export type AppBuilderBuildStatus = 'ready' | 'generating' | 'error' | 'repaired';

export interface AppBuilderDiagnostic {
  id: string;
  type: 'structure' | 'syntax' | 'import' | 'resource' | 'security';
  severity: 'error' | 'warning' | 'info';
  file?: string;
  message: string;
  repaired?: boolean;
}

export interface AppBuilderProject {
  id: string;
  workspaceId: string;
  name: string;
  projectType: AppBuilderProjectType;
  language: LanguageCode;
  prompt: string;
  files: Record<string, string>;
  buildStatus: AppBuilderBuildStatus;
  testResults: AppBuilderDiagnostic[];
  createdAt: string;
  updatedAt: string;
}

export interface AppBuilderProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  projectType: AppBuilderProjectType;
  language: LanguageCode;
  prompt: string;
  fileCount: number;
  buildStatus: AppBuilderBuildStatus;
  createdAt: string;
  updatedAt: string;
}

export type NextGenModelId =
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-4-hydrogen'
  | 'gemini-4-live'
  | 'gpt-6.2-astra'
  | 'gpt-6.2-sol'
  | 'claude-fable-5.2'
  | 'amazon-ergo-1.1t'
  | 'qwen4-35b-a3b'
  | 'computer-use-agent'
  | 'multi-agent-swarm'
  | 'gaming-ai-agent';

export interface NextGenModelDescriptor {
  id: NextGenModelId;
  name: string;
  category: 'gemini' | 'openai' | 'claude' | 'open-weights' | 'agent' | 'gaming';
  badge: string;
  provider: string;
  descriptionGu: string;
  descriptionHi: string;
  descriptionEn: string;
  actionLabelGu: string;
  actionLabelEn: string;
  samplePromptGu: string;
  samplePromptEn: string;
  capabilities: string[];
}

export interface NextGenExecutionRequest {
  modelId: NextGenModelId;
  prompt: string;
  language?: LanguageCode;
  taskType?: string;
  targetUrl?: string;
  desktopPlatform?: 'mac' | 'windows' | 'all';
  useGemini?: boolean;
  gameType?: 'free_fire' | 'pubg';
  gameMode?: 'autonomous_play' | 'tactical_copilot' | 'auto_loot_zone' | 'aim_assist';
}

export interface NextGenExecutionStep {
  step: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  detail?: string;
  timestamp: string;
}

export interface NextGenExecutionResponse {
  ok: boolean;
  modelId: NextGenModelId;
  modelName: string;
  output: string;
  steps: NextGenExecutionStep[];
  durationMs: number;
  costUsd: number;
  engineUsed: string;
  desktopZipUrl?: string;
  downloadFilename?: string;
  screenshotUrl?: string;
  gamingSimulation?: GameBotSimulationReport;
  error?: string;
}

export type GameBotType = 'free_fire' | 'pubg';

export type GameBotMode =
  | 'autonomous_play'
  | 'tactical_copilot'
  | 'auto_loot_zone'
  | 'aim_assist';

export interface GameBotConfig {
  game: GameBotType;
  mode: GameBotMode;
  emulatorType: 'bluestacks' | 'ldplayer' | 'gameloop' | 'direct_screen';
  adbHost: string;
  adbPort: number;
  sensitivity: number;
  autoHealThreshold: number;
  recoilCompensation: boolean;
  safeZonePriority: boolean;
}

export interface GameBotActionTelemetry {
  actionType: 'move' | 'fire' | 'aim' | 'reload' | 'heal' | 'loot' | 'rotate_zone';
  targetCoordinates?: { x: number; y: number };
  detectedEntities?: Array<{ type: 'enemy' | 'loot' | 'vehicle' | 'cover'; confidence: number; distanceMeters: number }>;
  healthPercentage: number;
  currentZone: 'safe' | 'warning' | 'danger';
  killCount: number;
  timestamp: string;
  commandExecuted: string;
}

export interface GameBotSimulationReport {
  ok: boolean;
  game: GameBotType;
  gameName: string;
  mode: GameBotMode;
  matchDurationSeconds: number;
  kills: number;
  damageDealt: number;
  survivalRank: number;
  matchOutcome: 'Booyah!' | 'Winner Winner Chicken Dinner!' | 'Top 3 Finisher' | 'Defeated in Combat';
  tacticalLog: string[];
  telemetry: GameBotActionTelemetry[];
  macroScriptAdb: string;
  keymapJson: string;
}


