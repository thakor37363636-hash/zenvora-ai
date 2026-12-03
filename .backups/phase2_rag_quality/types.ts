export type LanguageCode = 'en' | 'hi' | 'gu';

export type AgentId =
  | 'master'
  | 'research'
  | 'browser'
  | 'coding'
  | 'memory'
  | 'verification'
  | 'solver';

export type SpecialistAgentId = Exclude<AgentId, 'master'>;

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
}

export type AutonomousTaskStatus =
  | 'pending'
  | 'planning'
  | 'running'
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

export interface AutonomousTask {
  task_id: string;
  user_id: string;
  instruction: string;
  language: LanguageCode;
  agent: AgentId;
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

export interface TaskPlanStep {
  id: string;
  stepNumber: number;
  title: string;
  agent: SpecialistAgentId;
  action: string;
  rationale: string;
  status: TaskStepStatus;
  output?: string;
  durationMs?: number;
  verification?: VerificationResult;
  sources?: WebResearchSource[];
  researchSummary?: WebResearchSummaryMeta;
  browserActions?: BrowserActionLog[];
}

export interface TaskPlan {
  id: string;
  conversationId: string;
  goal: string;
  language: LanguageCode;
  complexity: 'low' | 'medium' | 'high';
  status: TaskPlanStatus;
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

export interface AgentRun {
  id: string;
  agentId: AgentId;
  conversationId?: string | null;
  taskPlanId?: string | null;
  prompt: string;
  output: string;
  language: LanguageCode;
  status: 'completed' | 'failed';
  durationMs: number;
  verification?: VerificationResult;
  sources?: WebResearchSource[];
  researchSummary?: WebResearchSummaryMeta;
  browserActions?: BrowserActionLog[];
  screenshots?: BrowserScreenshot[];
  ragCitations?: RagCitation[];
  kgFacts?: KgMatchedCitation[];
  routeKind?: 'local' | 'cached' | 'llm';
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

export interface SystemHealth {
  ok: boolean;
  database: {
    engine: string;
    connected: boolean;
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
    model: string;
    fallbackModel?: string;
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

export type ModelProviderId = 'gemini' | 'openai' | 'anthropic' | 'local-rag';

export interface ModelProviderStatus {
  provider: ModelProviderId;
  configured: boolean;
  available: boolean;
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
  finalAnswer: string;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

