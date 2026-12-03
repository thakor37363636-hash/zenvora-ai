import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  buildSafeFts5MatchQuery,
  chunkDocumentText,
  computeLocalEmbedding,
  cosineSimilarity,
  normalizeRagQueryKey,
  sanitizeRagContent,
  tokenizeMultilingual,
} from './ragEngine.ts';
import {
  DEFAULT_DAILY_COST_LIMIT_USD,
  DEFAULT_DAILY_LLM_CALL_LIMIT,
} from './modelRouter.ts';
import {
  canonicalizeEntityKey,
  extractEntitiesAndRelationsFromText,
  normalizeAliases,
  normalizeRelationType,
  sanitizeKgEntityInput,
} from './knowledgeGraph.ts';
import type {
  AgentConflict,
  AgentId,
  AgentRun,
  AutonomousTask,
  AutonomousTaskStatus,
  AutonomousTaskStep,
  BrowserActionLog,
  BrowserScreenshot,
  ChatMessage,
  Conversation,
  KgEntity,
  KgEntityDetail,
  KgEntityType,
  KgMatchedCitation,
  KgProvenanceEntry,
  KgQueryResult,
  KgRelation,
  KgSourceType,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  OrchestrationRun,
  OrchestrationSharedKnowledgeSummary,
  OrchestrationSubtask,
  RagCitation,
  RagDocument,
  RagDocumentDetail,
  RagSourceType,
  RagTrustLevel,
  TaskApprovalRequest,
  TaskAuditEntry,
  TaskPlan,
  TaskPlanStatus,
  TaskPlanStep,
  TaskRuntimeOptions,
  VerificationResult,
  WebResearchSource,
  WorkspaceBudgetConfig,
  WorkspaceUsageSummary,
} from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'vishwa.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    title TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    active_agent TEXT NOT NULL DEFAULT 'master',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    agent_id TEXT NOT NULL DEFAULT 'master',
    language TEXT NOT NULL DEFAULT 'en',
    task_plan_id TEXT,
    latency_ms INTEGER,
    model TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS task_plans (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    goal TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    complexity TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'planned',
    steps_json TEXT NOT NULL,
    synthesis TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    category TEXT NOT NULL DEFAULT 'fact',
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    source_conversation_id TEXT,
    importance INTEGER NOT NULL DEFAULT 3,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    agent_id TEXT NOT NULL,
    conversation_id TEXT,
    task_plan_id TEXT,
    prompt TEXT NOT NULL,
    output TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'completed',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    sources_json TEXT,
    verification_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS verified_workspaces (
    workspace_id TEXT PRIMARY KEY,
    first_verified_at TEXT NOT NULL,
    last_verified_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS autonomous_tasks (
    task_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT 'default',
    instruction TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    agent TEXT NOT NULL DEFAULT 'master',
    execution_steps_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    current_step INTEGER NOT NULL DEFAULT 0,
    result TEXT,
    error TEXT,
    browser_actions_json TEXT,
    screenshots_json TEXT,
    sources_json TEXT,
    verification_json TEXT,
    audit_log_json TEXT,
    runtime_options_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS task_approvals (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    user_id TEXT NOT NULL DEFAULT 'default',
    step_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    target TEXT NOT NULL,
    reason TEXT NOT NULL,
    payload_summary TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    requested_at TEXT NOT NULL,
    decided_at TEXT,
    decided_by TEXT,
    FOREIGN KEY (task_id) REFERENCES autonomous_tasks(task_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rag_documents (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    title TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'document',
    source_url TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    trust_level TEXT NOT NULL DEFAULT 'user_verified',
    injection_flags_json TEXT NOT NULL DEFAULT '[]',
    content TEXT NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    memory_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rag_chunks (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    chunk_index INTEGER NOT NULL,
    char_start INTEGER NOT NULL,
    char_end INTEGER NOT NULL,
    token_count INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES rag_documents(id) ON DELETE CASCADE
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS rag_chunks_fts USING fts5(
    chunk_id UNINDEXED,
    workspace_id UNINDEXED,
    title,
    content,
    tokenize='unicode61'
  );

  CREATE TABLE IF NOT EXISTS embedding_cache (
    text_hash TEXT PRIMARY KEY,
    embedding_json TEXT NOT NULL,
    dims INTEGER NOT NULL DEFAULT 128,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kg_entities (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    canonical_key TEXT NOT NULL,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL DEFAULT '[]',
    entity_type TEXT NOT NULL DEFAULT 'concept',
    description TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'en',
    confidence REAL NOT NULL DEFAULT 0.8,
    trust_level TEXT NOT NULL DEFAULT 'user_verified',
    injection_flags_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(workspace_id, canonical_key)
  );

  CREATE TABLE IF NOT EXISTS kg_relations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    source_entity_id TEXT NOT NULL,
    target_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 0.8,
    trust_level TEXT NOT NULL DEFAULT 'user_verified',
    source_type TEXT NOT NULL DEFAULT 'manual',
    source_id TEXT,
    source_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(workspace_id, source_entity_id, target_entity_id, relation_type),
    FOREIGN KEY (source_entity_id) REFERENCES kg_entities(id) ON DELETE CASCADE,
    FOREIGN KEY (target_entity_id) REFERENCES kg_entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kg_provenance (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    entity_id TEXT,
    relation_id TEXT,
    source_type TEXT NOT NULL,
    source_id TEXT,
    source_title TEXT NOT NULL,
    source_url TEXT,
    excerpt TEXT NOT NULL DEFAULT '',
    trust_level TEXT NOT NULL DEFAULT 'user_verified',
    confidence REAL NOT NULL DEFAULT 0.8,
    extracted_at TEXT NOT NULL,
    FOREIGN KEY (entity_id) REFERENCES kg_entities(id) ON DELETE CASCADE,
    FOREIGN KEY (relation_id) REFERENCES kg_relations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orchestration_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    goal TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL,
    used_gemini INTEGER NOT NULL DEFAULT 0,
    degraded_mode INTEGER NOT NULL DEFAULT 0,
    subtasks_json TEXT NOT NULL,
    conflicts_json TEXT NOT NULL DEFAULT '[]',
    verification_json TEXT,
    shared_knowledge_json TEXT NOT NULL,
    rag_citations_json TEXT NOT NULL DEFAULT '[]',
    kg_facts_json TEXT NOT NULL DEFAULT '[]',
    sources_json TEXT NOT NULL DEFAULT '[]',
    final_answer TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS api_usage_events (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    scope TEXT NOT NULL,
    route_kind TEXT NOT NULL,
    input_tokens_est INTEGER NOT NULL DEFAULT 0,
    output_tokens_est INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ok',
    error_code TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspace_budgets (
    workspace_id TEXT PRIMARY KEY,
    daily_call_limit INTEGER NOT NULL DEFAULT 50,
    daily_cost_limit_usd REAL NOT NULL DEFAULT 0.25,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_conversations_ws_updated ON conversations(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_task_plans_ws_updated ON task_plans(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_memories_ws_updated ON memories(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_agent_runs_ws_created ON agent_runs(workspace_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_autonomous_tasks_user_updated ON autonomous_tasks(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_task_approvals_task_req ON task_approvals(task_id, requested_at ASC);
  CREATE INDEX IF NOT EXISTS idx_rag_docs_ws_updated ON rag_documents(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_rag_docs_memory ON rag_documents(workspace_id, memory_id);
  CREATE INDEX IF NOT EXISTS idx_rag_chunks_ws_doc ON rag_chunks(workspace_id, document_id, chunk_index ASC);
  CREATE INDEX IF NOT EXISTS idx_kg_entities_ws_updated ON kg_entities(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_kg_relations_ws_src ON kg_relations(workspace_id, source_entity_id);
  CREATE INDEX IF NOT EXISTS idx_kg_relations_ws_tgt ON kg_relations(workspace_id, target_entity_id);
  CREATE INDEX IF NOT EXISTS idx_kg_provenance_ws_entity ON kg_provenance(workspace_id, entity_id);
  CREATE INDEX IF NOT EXISTS idx_kg_provenance_ws_src ON kg_provenance(workspace_id, source_type, source_id);
  CREATE INDEX IF NOT EXISTS idx_orchestration_ws_updated ON orchestration_runs(workspace_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_api_usage_ws_created ON api_usage_events(workspace_id, created_at DESC);
`);

const agentRunCols = db.prepare('PRAGMA table_info(agent_runs)').all() as Array<{ name: string }>;
const existingAgentRunCols = new Set(agentRunCols.map((c) => c.name));
if (!existingAgentRunCols.has('sources_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN sources_json TEXT');
}
if (!existingAgentRunCols.has('verification_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN verification_json TEXT');
}
if (!existingAgentRunCols.has('browser_actions_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN browser_actions_json TEXT');
}
if (!existingAgentRunCols.has('screenshots_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN screenshots_json TEXT');
}
if (!existingAgentRunCols.has('rag_citations_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN rag_citations_json TEXT');
}
if (!existingAgentRunCols.has('kg_facts_json')) {
  db.exec('ALTER TABLE agent_runs ADD COLUMN kg_facts_json TEXT');
}

const messageCols = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
const existingMessageCols = new Set(messageCols.map((c) => c.name));
if (!existingMessageCols.has('rag_citations_json')) {
  db.exec('ALTER TABLE messages ADD COLUMN rag_citations_json TEXT');
}
if (!existingMessageCols.has('kg_facts_json')) {
  db.exec('ALTER TABLE messages ADD COLUMN kg_facts_json TEXT');
}

const autonomousTaskCols = db
  .prepare('PRAGMA table_info(autonomous_tasks)')
  .all() as Array<{ name: string }>;
const existingAutonomousTaskCols = new Set(autonomousTaskCols.map((c) => c.name));
if (!existingAutonomousTaskCols.has('runtime_options_json')) {
  db.exec('ALTER TABLE autonomous_tasks ADD COLUMN runtime_options_json TEXT');
}

export function markVerifiedWorkspace(workspaceId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO verified_workspaces (workspace_id, first_verified_at, last_verified_at)
     VALUES (?, ?, ?)
     ON CONFLICT(workspace_id) DO UPDATE SET last_verified_at = excluded.last_verified_at`
  ).run(workspaceId, now, now);
}

export function isVerifiedWorkspace(workspaceId: string): boolean {
  const row = db
    .prepare('SELECT 1 AS found FROM verified_workspaces WHERE workspace_id = ?')
    .get(workspaceId) as { found: number } | undefined;
  return Boolean(row?.found);
}

export function getDbCounts(workspaceId = 'default') {
  db.prepare('SELECT 1 AS ok').get();
  const conversations = (
    db.prepare('SELECT COUNT(*) AS count FROM conversations WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const messages = (
    db.prepare('SELECT COUNT(*) AS count FROM messages WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const taskPlans = (
    db.prepare('SELECT COUNT(*) AS count FROM task_plans WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const memories = (
    db.prepare('SELECT COUNT(*) AS count FROM memories WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const agentRuns = (
    db.prepare('SELECT COUNT(*) AS count FROM agent_runs WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const autonomousTasks = (
    db.prepare('SELECT COUNT(*) AS count FROM autonomous_tasks WHERE user_id = ?').get(workspaceId) as { count: number }
  ).count;
  const ragDocuments = (
    db.prepare('SELECT COUNT(*) AS count FROM rag_documents WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const ragChunks = (
    db.prepare('SELECT COUNT(*) AS count FROM rag_chunks WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const kgEntities = (
    db.prepare('SELECT COUNT(*) AS count FROM kg_entities WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const kgRelations = (
    db.prepare('SELECT COUNT(*) AS count FROM kg_relations WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;
  const orchestrationRuns = (
    db.prepare('SELECT COUNT(*) AS count FROM orchestration_runs WHERE workspace_id = ?').get(workspaceId) as { count: number }
  ).count;

  return {
    conversations,
    messages,
    taskPlans,
    memories,
    agentRuns,
    autonomousTasks,
    ragDocuments,
    ragChunks,
    kgEntities,
    kgRelations,
    orchestrationRuns,
  };
}

export function listConversations(workspaceId = 'default'): Conversation[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.title, c.language, c.active_agent, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT m2.content FROM messages m2 WHERE m2.conversation_id = c.id ORDER BY m2.created_at DESC LIMIT 1) AS last_preview
       FROM conversations c
       WHERE c.workspace_id = ?
       ORDER BY c.updated_at DESC
       LIMIT 100`
    )
    .all(workspaceId) as Array<{
    id: string;
    title: string;
    language: LanguageCode;
    active_agent: AgentId;
    created_at: string;
    updated_at: string;
    message_count: number;
    last_preview: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    language: r.language,
    activeAgent: r.active_agent,
    messageCount: r.message_count,
    lastMessagePreview: r.last_preview ? r.last_preview.slice(0, 120) : '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function getConversation(id: string, workspaceId = 'default'): Conversation | null {
  const row = db
    .prepare(
      `SELECT id, title, language, active_agent, created_at, updated_at
       FROM conversations
       WHERE id = ? AND workspace_id = ?`
    )
    .get(id, workspaceId) as
    | {
        id: string;
        title: string;
        language: LanguageCode;
        active_agent: AgentId;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    language: row.language,
    activeAgent: row.active_agent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createConversation(input: {
  id: string;
  workspaceId?: string;
  title: string;
  language: LanguageCode;
  activeAgent: AgentId;
}): Conversation {
  const workspaceId = input.workspaceId ?? 'default';
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO conversations (id, workspace_id, title, language, active_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(input.id, workspaceId, input.title, input.language, input.activeAgent, now, now);

  return {
    id: input.id,
    title: input.title,
    language: input.language,
    activeAgent: input.activeAgent,
    messageCount: 0,
    lastMessagePreview: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function updateConversationMeta(
  id: string,
  updates: { title?: string; language?: LanguageCode; activeAgent?: AgentId },
  workspaceId = 'default'
) {
  const current = getConversation(id, workspaceId);
  if (!current) return null;
  const now = new Date().toISOString();
  const title = updates.title ?? current.title;
  const language = updates.language ?? current.language;
  const activeAgent = updates.activeAgent ?? current.activeAgent;

  db.prepare(
    `UPDATE conversations
     SET title = ?, language = ?, active_agent = ?, updated_at = ?
     WHERE id = ? AND workspace_id = ?`
  ).run(title, language, activeAgent, now, id, workspaceId);

  return getConversation(id, workspaceId);
}

export function deleteConversation(id: string, workspaceId = 'default'): boolean {
  const info = db
    .prepare('DELETE FROM conversations WHERE id = ? AND workspace_id = ?')
    .run(id, workspaceId);
  return info.changes > 0;
}

export function listMessages(conversationId: string, workspaceId = 'default'): ChatMessage[] {
  const rows = db
    .prepare(
      `SELECT m.id, m.conversation_id, m.role, m.content, m.agent_id, m.language, m.task_plan_id, m.latency_ms, m.model, m.rag_citations_json, m.kg_facts_json, m.created_at
       FROM messages m
       WHERE m.conversation_id = ? AND m.workspace_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(conversationId, workspaceId) as Array<{
    id: string;
    conversation_id: string;
    role: 'user' | 'assistant';
    content: string;
    agent_id: AgentId;
    language: LanguageCode;
    task_plan_id: string | null;
    latency_ms: number | null;
    model: string | null;
    rag_citations_json: string | null;
    kg_facts_json: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    agentId: r.agent_id,
    language: r.language,
    taskPlan: r.task_plan_id ? getTaskPlan(r.task_plan_id, workspaceId) : null,
    latencyMs: r.latency_ms ?? undefined,
    model: r.model ?? undefined,
    ragCitations: safeJsonParse<RagCitation[] | undefined>(r.rag_citations_json, undefined),
    kgFacts: safeJsonParse<KgMatchedCitation[] | undefined>(r.kg_facts_json, undefined),
    createdAt: r.created_at,
  }));
}

export function insertMessage(input: {
  id: string;
  conversationId: string;
  workspaceId?: string;
  role: 'user' | 'assistant';
  content: string;
  agentId: AgentId;
  language: LanguageCode;
  taskPlanId?: string | null;
  latencyMs?: number;
  model?: string;
  ragCitations?: RagCitation[];
  kgFacts?: KgMatchedCitation[];
  createdAt?: string;
}): ChatMessage {
  const workspaceId = input.workspaceId ?? 'default';
  const createdAt = input.createdAt ?? new Date().toISOString();

  db.prepare(
    `INSERT INTO messages (id, conversation_id, workspace_id, role, content, agent_id, language, task_plan_id, latency_ms, model, rag_citations_json, kg_facts_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.id,
    input.conversationId,
    workspaceId,
    input.role,
    input.content,
    input.agentId,
    input.language,
    input.taskPlanId ?? null,
    input.latencyMs ?? null,
    input.model ?? null,
    input.ragCitations && input.ragCitations.length > 0 ? JSON.stringify(input.ragCitations) : null,
    input.kgFacts && input.kgFacts.length > 0 ? JSON.stringify(input.kgFacts) : null,
    createdAt
  );

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND workspace_id = ?').run(
    createdAt,
    input.conversationId,
    workspaceId
  );

  return {
    id: input.id,
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    agentId: input.agentId,
    language: input.language,
    taskPlan: input.taskPlanId ? getTaskPlan(input.taskPlanId, workspaceId) : null,
    latencyMs: input.latencyMs,
    model: input.model,
    ragCitations: input.ragCitations,
    kgFacts: input.kgFacts,
    createdAt,
  };
}

function mapTaskPlanRow(row: {
  id: string;
  conversation_id: string;
  goal: string;
  language: LanguageCode;
  complexity: 'low' | 'medium' | 'high';
  status: TaskPlanStatus;
  steps_json: string;
  synthesis: string | null;
  created_at: string;
  updated_at: string;
}): TaskPlan {
  let steps: TaskPlanStep[] = [];
  try {
    steps = JSON.parse(row.steps_json) as TaskPlanStep[];
  } catch {
    steps = [];
  }
  const verifiedSteps = steps.filter(
    (s) => s.agent === 'verification' && s.verification !== undefined
  );
  const verificationPassed =
    verifiedSteps.length > 0
      ? verifiedSteps.every((s) => Boolean(s.verification?.passed))
      : undefined;

  return {
    id: row.id,
    conversationId: row.conversation_id,
    goal: row.goal,
    language: row.language,
    complexity: row.complexity,
    status: row.status,
    steps,
    synthesis: row.synthesis ?? undefined,
    verificationPassed,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getTaskPlan(id: string, workspaceId = 'default'): TaskPlan | null {
  const row = db
    .prepare(
      `SELECT id, conversation_id, goal, language, complexity, status, steps_json, synthesis, created_at, updated_at
       FROM task_plans
       WHERE id = ? AND workspace_id = ?`
    )
    .get(id, workspaceId) as Parameters<typeof mapTaskPlanRow>[0] | undefined;

  return row ? mapTaskPlanRow(row) : null;
}

export function listTaskPlans(workspaceId = 'default', conversationId?: string): TaskPlan[] {
  const rows = conversationId
    ? (db
        .prepare(
          `SELECT id, conversation_id, goal, language, complexity, status, steps_json, synthesis, created_at, updated_at
           FROM task_plans
           WHERE workspace_id = ? AND conversation_id = ?
           ORDER BY updated_at DESC
           LIMIT 50`
        )
        .all(workspaceId, conversationId) as Array<Parameters<typeof mapTaskPlanRow>[0]>)
    : (db
        .prepare(
          `SELECT id, conversation_id, goal, language, complexity, status, steps_json, synthesis, created_at, updated_at
           FROM task_plans
           WHERE workspace_id = ?
           ORDER BY updated_at DESC
           LIMIT 50`
        )
        .all(workspaceId) as Array<Parameters<typeof mapTaskPlanRow>[0]>);

  return rows.map(mapTaskPlanRow);
}

export function saveTaskPlan(plan: TaskPlan, workspaceId = 'default'): TaskPlan {
  const existing = getTaskPlan(plan.id, workspaceId);
  if (existing) {
    db.prepare(
      `UPDATE task_plans
       SET status = ?, steps_json = ?, synthesis = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      plan.status,
      JSON.stringify(plan.steps),
      plan.synthesis ?? null,
      plan.updatedAt,
      plan.id,
      workspaceId
    );
  } else {
    db.prepare(
      `INSERT INTO task_plans (id, conversation_id, workspace_id, goal, language, complexity, status, steps_json, synthesis, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      plan.id,
      plan.conversationId,
      workspaceId,
      plan.goal,
      plan.language,
      plan.complexity,
      plan.status,
      JSON.stringify(plan.steps),
      plan.synthesis ?? null,
      plan.createdAt,
      plan.updatedAt
    );
  }
  return getTaskPlan(plan.id, workspaceId) ?? plan;
}

interface MemoryRow {
  id: string;
  workspace_id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  language: LanguageCode;
  source_conversation_id: string | null;
  importance: number;
  created_at: string;
  updated_at: string;
}

function mapMemoryRow(row: MemoryRow): MemoryEntry {
  return {
    id: row.id,
    userId: row.workspace_id,
    category: row.category,
    title: row.title,
    content: row.content,
    language: row.language,
    sourceConversationId: row.source_conversation_id,
    importance: row.importance,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listMemories(workspaceId = 'default'): MemoryEntry[] {
  const rows = db
    .prepare(
      `SELECT id, workspace_id, category, title, content, language, source_conversation_id, importance, created_at, updated_at
       FROM memories
       WHERE workspace_id = ?
       ORDER BY importance DESC, updated_at DESC
       LIMIT 100`
    )
    .all(workspaceId) as unknown as MemoryRow[];

  return rows.map(mapMemoryRow);
}

export function getMemory(id: string, workspaceId = 'default'): MemoryEntry | null {
  const row = db
    .prepare(
      `SELECT id, workspace_id, category, title, content, language, source_conversation_id, importance, created_at, updated_at
       FROM memories
       WHERE id = ? AND workspace_id = ?`
    )
    .get(id, workspaceId) as unknown as MemoryRow | undefined;

  return row ? mapMemoryRow(row) : null;
}

export function createMemory(input: {
  id: string;
  workspaceId?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  language: LanguageCode;
  sourceConversationId?: string | null;
  importance?: number;
}): MemoryEntry {
  const workspaceId = input.workspaceId ?? 'default';
  const now = new Date().toISOString();
  const importance = Math.min(5, Math.max(1, Math.round(input.importance ?? 3)));
  const title = input.title.trim().slice(0, 200);
  const content = input.content.trim().slice(0, 5000);

  if (!title || !content) {
    throw new Error('Both memory title and content are required.');
  }

  const info = db
    .prepare(
      `INSERT INTO memories (id, workspace_id, category, title, content, language, source_conversation_id, importance, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.id,
      workspaceId,
      input.category,
      title,
      content,
      input.language,
      input.sourceConversationId ?? null,
      importance,
      now,
      now
    );

  if (info.changes !== 1) {
    throw new Error('SQLite insert did not confirm a newly created memory row.');
  }

  const readBack = getMemory(input.id, workspaceId);
  if (
    !readBack ||
    readBack.title !== title ||
    readBack.content !== content ||
    readBack.category !== input.category ||
    readBack.userId !== workspaceId
  ) {
    throw new Error('SQLite read-back verification failed after saving memory.');
  }

  syncMemoryToRagDocument(readBack);
  syncMemoryToKnowledgeGraph(readBack);
  return readBack;
}

export function updateMemory(
  id: string,
  workspaceId = 'default',
  updates: {
    category?: MemoryCategory;
    title?: string;
    content?: string;
    language?: LanguageCode;
    importance?: number;
  }
): MemoryEntry | null {
  const existing = getMemory(id, workspaceId);
  if (!existing) {
    return null;
  }

  const nextCategory = updates.category ?? existing.category;
  const nextTitle =
    typeof updates.title === 'string' ? updates.title.trim().slice(0, 200) : existing.title;
  const nextContent =
    typeof updates.content === 'string' ? updates.content.trim().slice(0, 5000) : existing.content;
  const nextLanguage = updates.language ?? existing.language;
  const nextImportance =
    typeof updates.importance === 'number'
      ? Math.min(5, Math.max(1, Math.round(updates.importance)))
      : existing.importance;

  if (!nextTitle || !nextContent) {
    throw new Error('Both memory title and content are required.');
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `UPDATE memories
       SET category = ?, title = ?, content = ?, language = ?, importance = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    )
    .run(
      nextCategory,
      nextTitle,
      nextContent,
      nextLanguage,
      nextImportance,
      now,
      id,
      workspaceId
    );

  if (info.changes !== 1) {
    throw new Error('SQLite update did not confirm modification of the memory row.');
  }

  const readBack = getMemory(id, workspaceId);
  if (
    !readBack ||
    readBack.title !== nextTitle ||
    readBack.content !== nextContent ||
    readBack.category !== nextCategory ||
    readBack.language !== nextLanguage ||
    readBack.updatedAt !== now
  ) {
    throw new Error('SQLite read-back verification failed after updating memory.');
  }

  syncMemoryToRagDocument(readBack);
  syncMemoryToKnowledgeGraph(readBack);
  return readBack;
}

export function upsertMemory(input: {
  id: string;
  workspaceId?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  language: LanguageCode;
  sourceConversationId?: string | null;
  importance?: number;
}): MemoryEntry {
  const workspaceId = input.workspaceId ?? 'default';
  const existing = getMemory(input.id, workspaceId);
  if (existing) {
    const updated = updateMemory(input.id, workspaceId, {
      category: input.category,
      title: input.title,
      content: input.content,
      language: input.language,
      importance: input.importance,
    });
    if (!updated) {
      throw new Error('SQLite upsert could not update existing memory.');
    }
    return updated;
  }
  return createMemory(input);
}

export function deleteMemory(id: string, workspaceId = 'default'): boolean {
  const info = db
    .prepare('DELETE FROM memories WHERE id = ? AND workspace_id = ?')
    .run(id, workspaceId);
  if (info.changes === 0) {
    return false;
  }
  const readBack = getMemory(id, workspaceId);
  if (readBack) {
    throw new Error('SQLite delete verification failed: memory record still exists.');
  }
  deleteMemoryRagDocument(id, workspaceId);
  deleteKgBySource('memory', id, workspaceId);
  return true;
}

export function insertAgentRun(run: AgentRun, workspaceId = 'default'): AgentRun {
  db.prepare(
    `INSERT INTO agent_runs (id, workspace_id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, kg_facts_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    run.id,
    workspaceId,
    run.agentId,
    run.conversationId ?? null,
    run.taskPlanId ?? null,
    run.prompt,
    run.output,
    run.language,
    run.status,
    run.durationMs,
    run.sources ? JSON.stringify(run.sources) : null,
    run.verification ? JSON.stringify(run.verification) : null,
    run.browserActions ? JSON.stringify(run.browserActions) : null,
    run.screenshots ? JSON.stringify(run.screenshots) : null,
    run.ragCitations && run.ragCitations.length > 0 ? JSON.stringify(run.ragCitations) : null,
    run.kgFacts && run.kgFacts.length > 0 ? JSON.stringify(run.kgFacts) : null,
    run.createdAt
  );
  return run;
}

export function updateAgentRunVerification(
  runId: string,
  verification: VerificationResult,
  workspaceId = 'default'
): void {
  db.prepare(
    `UPDATE agent_runs
     SET verification_json = ?
     WHERE id = ? AND workspace_id = ?`
  ).run(JSON.stringify(verification), runId, workspaceId);
}

export function listAgentRuns(workspaceId = 'default', agentId?: AgentId): AgentRun[] {
  const rows = agentId
    ? (db
        .prepare(
          `SELECT id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, kg_facts_json, created_at
           FROM agent_runs
           WHERE workspace_id = ? AND agent_id = ?
           ORDER BY created_at DESC
           LIMIT 50`
        )
        .all(workspaceId, agentId) as Array<{
        id: string;
        agent_id: AgentId;
        conversation_id: string | null;
        task_plan_id: string | null;
        prompt: string;
        output: string;
        language: LanguageCode;
        status: 'completed' | 'failed';
        duration_ms: number;
        sources_json: string | null;
        verification_json: string | null;
        browser_actions_json: string | null;
        screenshots_json: string | null;
        rag_citations_json: string | null;
        kg_facts_json: string | null;
        created_at: string;
      }>)
    : (db
        .prepare(
          `SELECT id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, kg_facts_json, created_at
           FROM agent_runs
           WHERE workspace_id = ?
           ORDER BY created_at DESC
           LIMIT 50`
        )
        .all(workspaceId) as Array<{
        id: string;
        agent_id: AgentId;
        conversation_id: string | null;
        task_plan_id: string | null;
        prompt: string;
        output: string;
        language: LanguageCode;
        status: 'completed' | 'failed';
        duration_ms: number;
        sources_json: string | null;
        verification_json: string | null;
        browser_actions_json: string | null;
        screenshots_json: string | null;
        rag_citations_json: string | null;
        kg_facts_json: string | null;
        created_at: string;
      }>);

  return rows.map((r) => {
    let sources: WebResearchSource[] | undefined;
    let verification: VerificationResult | undefined;
    let browserActions: BrowserActionLog[] | undefined;
    let screenshots: BrowserScreenshot[] | undefined;
    let ragCitations: RagCitation[] | undefined;
    let kgFacts: KgMatchedCitation[] | undefined;
    if (r.sources_json) {
      try {
        sources = JSON.parse(r.sources_json) as WebResearchSource[];
      } catch {
        sources = undefined;
      }
    }
    if (r.verification_json) {
      try {
        verification = JSON.parse(r.verification_json) as VerificationResult;
      } catch {
        verification = undefined;
      }
    }
    if (r.browser_actions_json) {
      try {
        browserActions = JSON.parse(r.browser_actions_json) as BrowserActionLog[];
      } catch {
        browserActions = undefined;
      }
    }
    if (r.screenshots_json) {
      try {
        screenshots = JSON.parse(r.screenshots_json) as BrowserScreenshot[];
      } catch {
        screenshots = undefined;
      }
    }
    if (r.rag_citations_json) {
      try {
        ragCitations = JSON.parse(r.rag_citations_json) as RagCitation[];
      } catch {
        ragCitations = undefined;
      }
    }
    if (r.kg_facts_json) {
      try {
        kgFacts = JSON.parse(r.kg_facts_json) as KgMatchedCitation[];
      } catch {
        kgFacts = undefined;
      }
    }

    return {
      id: r.id,
      agentId: r.agent_id,
      conversationId: r.conversation_id,
      taskPlanId: r.task_plan_id,
      prompt: r.prompt,
      output: r.output,
      language: r.language,
      status: r.status,
      durationMs: r.duration_ms,
      sources,
      verification,
      browserActions,
      screenshots,
      ragCitations,
      kgFacts,
      createdAt: r.created_at,
    };
  });
}

// ============================================================================
// PERSISTENT AUTONOMOUS TASK MANAGER STORAGE (SQLite)
// ============================================================================

interface AutonomousTaskRow {
  task_id: string;
  user_id: string;
  instruction: string;
  language: LanguageCode;
  agent: AgentId;
  execution_steps_json: string;
  status: AutonomousTaskStatus;
  current_step: number;
  result: string | null;
  error: string | null;
  browser_actions_json: string | null;
  screenshots_json: string | null;
  sources_json: string | null;
  verification_json: string | null;
  audit_log_json: string | null;
  runtime_options_json: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface TaskApprovalRow {
  id: string;
  task_id: string;
  user_id: string;
  step_id: string;
  action_type: TaskApprovalRequest['actionType'];
  target: string;
  reason: string;
  payload_summary: string | null;
  status: TaskApprovalRequest['status'];
  requested_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function listTaskApprovals(taskId: string, userId = 'default'): TaskApprovalRequest[] {
  const rows = db
    .prepare(
      `SELECT id, task_id, user_id, step_id, action_type, target, reason, payload_summary, status, requested_at, decided_at, decided_by
       FROM task_approvals
       WHERE task_id = ? AND user_id = ?
       ORDER BY requested_at ASC`
    )
    .all(taskId, userId) as unknown as TaskApprovalRow[];

  return rows.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    stepId: r.step_id,
    actionType: r.action_type,
    target: r.target,
    reason: r.reason,
    payloadSummary: r.payload_summary ?? undefined,
    status: r.status,
    requestedAt: r.requested_at,
    decidedAt: r.decided_at ?? undefined,
    decidedBy: r.decided_by ?? undefined,
  }));
}

function mapAutonomousTaskRow(row: AutonomousTaskRow): AutonomousTask {
  return {
    task_id: row.task_id,
    user_id: row.user_id,
    instruction: row.instruction,
    language: row.language,
    agent: row.agent,
    execution_steps: safeJsonParse<AutonomousTaskStep[]>(row.execution_steps_json, []),
    status: row.status,
    currentStep: row.current_step,
    result: row.result ?? undefined,
    error: row.error ?? undefined,
    browserActions: safeJsonParse<BrowserActionLog[]>(row.browser_actions_json, []),
    screenshots: safeJsonParse<BrowserScreenshot[]>(row.screenshots_json, []),
    approvals: listTaskApprovals(row.task_id, row.user_id),
    sources: safeJsonParse<WebResearchSource[]>(row.sources_json, []),
    verification: safeJsonParse<VerificationResult | undefined>(row.verification_json, undefined),
    auditLog: safeJsonParse<TaskAuditEntry[]>(row.audit_log_json, []),
    runtimeOptions: safeJsonParse<TaskRuntimeOptions | undefined>(
      row.runtime_options_json,
      undefined
    ),
    created_at: row.created_at,
    updated_at: row.updated_at,
    completed_at: row.completed_at ?? undefined,
  };
}

export function createAutonomousTask(input: {
  task_id: string;
  user_id: string;
  instruction: string;
  language: LanguageCode;
  agent: AgentId;
  execution_steps?: AutonomousTaskStep[];
  status?: AutonomousTaskStatus;
  auditLog?: TaskAuditEntry[];
  runtimeOptions?: TaskRuntimeOptions;
}): AutonomousTask {
  const now = new Date().toISOString();
  const steps = input.execution_steps ?? [];
  const auditLog = input.auditLog ?? [
    {
      timestamp: now,
      event: 'task_created',
      detail: `Task queued for ${input.agent} in ${input.language}.`,
    },
  ];
  const status = input.status ?? 'pending';

  db.prepare(
    `INSERT INTO autonomous_tasks (
      task_id, user_id, instruction, language, agent, execution_steps_json,
      status, current_step, result, error, browser_actions_json, screenshots_json,
      sources_json, verification_json, audit_log_json, runtime_options_json, created_at, updated_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, '[]', '[]', '[]', NULL, ?, ?, ?, ?, NULL)`
  ).run(
    input.task_id,
    input.user_id,
    input.instruction,
    input.language,
    input.agent,
    JSON.stringify(steps),
    status,
    0,
    JSON.stringify(auditLog),
    input.runtimeOptions ? JSON.stringify(input.runtimeOptions) : null,
    now,
    now
  );

  return getAutonomousTask(input.task_id, input.user_id)!;
}

export function getAutonomousTask(taskId: string, userId = 'default'): AutonomousTask | null {
  const row = db
    .prepare(
      `SELECT task_id, user_id, instruction, language, agent, execution_steps_json, status, current_step, result, error, browser_actions_json, screenshots_json, sources_json, verification_json, audit_log_json, runtime_options_json, created_at, updated_at, completed_at
       FROM autonomous_tasks
       WHERE task_id = ? AND user_id = ?`
    )
    .get(taskId, userId) as unknown as AutonomousTaskRow | undefined;

  return row ? mapAutonomousTaskRow(row) : null;
}

export function listAutonomousTasks(userId = 'default', limit = 40): AutonomousTask[] {
  const rows = db
    .prepare(
      `SELECT task_id, user_id, instruction, language, agent, execution_steps_json, status, current_step, result, error, browser_actions_json, screenshots_json, sources_json, verification_json, audit_log_json, runtime_options_json, created_at, updated_at, completed_at
       FROM autonomous_tasks
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(userId, Math.min(100, Math.max(1, limit))) as unknown as AutonomousTaskRow[];

  return rows.map(mapAutonomousTaskRow);
}

export function updateAutonomousTask(
  taskId: string,
  userId: string,
  updates: {
    execution_steps?: AutonomousTaskStep[];
    status?: AutonomousTaskStatus;
    currentStep?: number;
    result?: string | null;
    error?: string | null;
    browserActions?: BrowserActionLog[];
    screenshots?: BrowserScreenshot[];
    sources?: WebResearchSource[];
    verification?: VerificationResult | null;
    auditLog?: TaskAuditEntry[];
    runtimeOptions?: TaskRuntimeOptions | null;
    completed_at?: string | null;
  }
): AutonomousTask | null {
  const existing = getAutonomousTask(taskId, userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextSteps = updates.execution_steps ?? existing.execution_steps;
  const nextStatus = updates.status ?? existing.status;
  const nextCurrentStep = updates.currentStep ?? existing.currentStep;
  const nextResult = updates.result === undefined ? existing.result ?? null : updates.result;
  const nextError = updates.error === undefined ? existing.error ?? null : updates.error;
  const nextActions = updates.browserActions ?? existing.browserActions;
  const nextShots = updates.screenshots ?? existing.screenshots;
  const nextSources = updates.sources ?? existing.sources;
  const nextVerification =
    updates.verification === undefined ? existing.verification ?? null : updates.verification;
  const nextAudit = updates.auditLog ?? existing.auditLog;
  const nextRuntimeOptions =
    updates.runtimeOptions === undefined
      ? existing.runtimeOptions ?? null
      : updates.runtimeOptions;
  const nextCompletedAt =
    updates.completed_at === undefined ? existing.completed_at ?? null : updates.completed_at;

  db.prepare(
    `UPDATE autonomous_tasks
     SET execution_steps_json = ?,
         status = ?,
         current_step = ?,
         result = ?,
         error = ?,
         browser_actions_json = ?,
         screenshots_json = ?,
         sources_json = ?,
         verification_json = ?,
         audit_log_json = ?,
         runtime_options_json = ?,
         updated_at = ?,
         completed_at = ?
     WHERE task_id = ? AND user_id = ?`
  ).run(
    JSON.stringify(nextSteps),
    nextStatus,
    nextCurrentStep,
    nextResult,
    nextError,
    JSON.stringify(nextActions),
    JSON.stringify(nextShots),
    JSON.stringify(nextSources),
    nextVerification ? JSON.stringify(nextVerification) : null,
    JSON.stringify(nextAudit),
    nextRuntimeOptions ? JSON.stringify(nextRuntimeOptions) : null,
    now,
    nextCompletedAt,
    taskId,
    userId
  );

  return getAutonomousTask(taskId, userId);
}

export function createTaskApproval(input: {
  id: string;
  taskId: string;
  userId: string;
  stepId: string;
  actionType: TaskApprovalRequest['actionType'];
  target: string;
  reason: string;
  payloadSummary?: string;
}): TaskApprovalRequest {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO task_approvals (id, task_id, user_id, step_id, action_type, target, reason, payload_summary, status, requested_at, decided_at, decided_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`
  ).run(
    input.id,
    input.taskId,
    input.userId,
    input.stepId,
    input.actionType,
    input.target,
    input.reason,
    input.payloadSummary ?? null,
    now
  );

  const created = listTaskApprovals(input.taskId, input.userId).find((a) => a.id === input.id);
  if (!created) {
    throw new Error('Failed to create task approval record in SQLite.');
  }
  return created;
}

export function decideTaskApproval(input: {
  approvalId: string;
  taskId: string;
  userId: string;
  decision: 'approved' | 'rejected';
  decidedBy: string;
}): TaskApprovalRequest | null {
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `UPDATE task_approvals
       SET status = ?, decided_at = ?, decided_by = ?
       WHERE id = ? AND task_id = ? AND user_id = ? AND status = 'pending'`
    )
    .run(input.decision, now, input.decidedBy, input.approvalId, input.taskId, input.userId);

  if (info.changes === 0) return null;
  return listTaskApprovals(input.taskId, input.userId).find((a) => a.id === input.approvalId) ?? null;
}

// ============================================================================
// PHASE 2: HYBRID RAG KNOWLEDGE ENGINE (SQLite FTS5 + 128D Vector Search)
// ============================================================================

interface RagDocumentRow {
  id: string;
  workspace_id: string;
  title: string;
  source_type: RagSourceType;
  source_url: string | null;
  language: LanguageCode;
  trust_level: RagTrustLevel;
  injection_flags_json: string;
  content: string;
  chunk_count: number;
  memory_id: string | null;
  created_at: string;
  updated_at: string;
}

function getCachedOrComputeEmbedding(text: string): number[] {
  const normalized = text.trim();
  const hash = crypto.createHash('sha256').update(normalized).digest('hex');
  const cached = db
    .prepare('SELECT embedding_json FROM embedding_cache WHERE text_hash = ?')
    .get(hash) as { embedding_json: string } | undefined;

  if (cached?.embedding_json) {
    try {
      const parsed = JSON.parse(cached.embedding_json) as number[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Recompute on corrupt cache entry
    }
  }

  const vec = computeLocalEmbedding(normalized);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO embedding_cache (text_hash, embedding_json, dims, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(text_hash) DO UPDATE SET embedding_json = excluded.embedding_json, updated_at = excluded.updated_at`
  ).run(hash, JSON.stringify(vec), vec.length, now);
  return vec;
}

function mapRagDocumentRow(row: RagDocumentRow): RagDocument {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    language: row.language,
    trustLevel: row.trust_level,
    injectionFlags: safeJsonParse<string[]>(row.injection_flags_json, []),
    contentPreview: row.content.slice(0, 220),
    chunkCount: row.chunk_count,
    memoryId: row.memory_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRagDocumentDetailRow(row: RagDocumentRow): RagDocumentDetail {
  return {
    ...mapRagDocumentRow(row),
    content: row.content,
  };
}

function indexDocumentChunks(params: {
  documentId: string;
  workspaceId: string;
  title: string;
  content: string;
  updatedAt: string;
}): number {
  const existingChunks = db
    .prepare('SELECT id FROM rag_chunks WHERE document_id = ? AND workspace_id = ?')
    .all(params.documentId, params.workspaceId) as Array<{ id: string }>;

  if (existingChunks.length > 0) {
    const deleteFts = db.prepare('DELETE FROM rag_chunks_fts WHERE chunk_id = ?');
    for (const c of existingChunks) {
      deleteFts.run(c.id);
    }
    db.prepare('DELETE FROM rag_chunks WHERE document_id = ? AND workspace_id = ?').run(
      params.documentId,
      params.workspaceId
    );
  }

  const drafts = chunkDocumentText(params.content);
  const insertChunk = db.prepare(
    `INSERT INTO rag_chunks (id, document_id, workspace_id, chunk_index, char_start, char_end, token_count, content, embedding_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertFts = db.prepare(
    `INSERT INTO rag_chunks_fts (chunk_id, workspace_id, title, content)
     VALUES (?, ?, ?, ?)`
  );

  for (const draft of drafts) {
    const chunkId = `${params.documentId}_chk_${draft.chunkIndex}`;
    const embedding = getCachedOrComputeEmbedding(`${params.title}\n${draft.content}`);
    insertChunk.run(
      chunkId,
      params.documentId,
      params.workspaceId,
      draft.chunkIndex,
      draft.charStart,
      draft.charEnd,
      draft.tokenCount,
      draft.content,
      JSON.stringify(embedding),
      params.updatedAt
    );
    insertFts.run(chunkId, params.workspaceId, params.title, draft.content);
  }

  return drafts.length;
}

export function listRagDocuments(workspaceId = 'default'): RagDocument[] {
  const rows = db
    .prepare(
      `SELECT id, workspace_id, title, source_type, source_url, language, trust_level, injection_flags_json, content, chunk_count, memory_id, created_at, updated_at
       FROM rag_documents
       WHERE workspace_id = ?
       ORDER BY updated_at DESC
       LIMIT 200`
    )
    .all(workspaceId) as unknown as RagDocumentRow[];

  return rows.map(mapRagDocumentRow);
}

export function getRagDocument(id: string, workspaceId = 'default'): RagDocumentDetail | null {
  const row = db
    .prepare(
      `SELECT id, workspace_id, title, source_type, source_url, language, trust_level, injection_flags_json, content, chunk_count, memory_id, created_at, updated_at
       FROM rag_documents
       WHERE id = ? AND workspace_id = ?`
    )
    .get(id, workspaceId) as unknown as RagDocumentRow | undefined;

  return row ? mapRagDocumentDetailRow(row) : null;
}

export function ingestRagDocument(input: {
  id?: string;
  workspaceId?: string;
  title: string;
  content: string;
  sourceType?: RagSourceType;
  sourceUrl?: string | null;
  language?: LanguageCode;
  trustLevel?: RagTrustLevel;
  memoryId?: string | null;
}): RagDocumentDetail {
  const workspaceId = input.workspaceId ?? 'default';
  const sourceType: RagSourceType = input.sourceType ?? 'document';
  const trustLevel: RagTrustLevel = input.trustLevel ?? 'user_verified';
  const language: LanguageCode = input.language ?? 'en';

  const sanitized = sanitizeRagContent(input.title, input.content, trustLevel);
  if (!sanitized.cleanContent) {
    throw new Error('Document content cannot be empty.');
  }

  const now = new Date().toISOString();
  const docId =
    input.id ?? `rag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  db.exec('BEGIN');
  try {
    const existing = getRagDocument(docId, workspaceId);
    if (existing) {
      db.prepare(
        `UPDATE rag_documents
         SET title = ?, source_type = ?, source_url = ?, language = ?, trust_level = ?, injection_flags_json = ?, content = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`
      ).run(
        sanitized.cleanTitle,
        sourceType,
        input.sourceUrl ?? null,
        language,
        trustLevel,
        JSON.stringify(sanitized.injectionFlags),
        sanitized.cleanContent,
        now,
        docId,
        workspaceId
      );
    } else {
      db.prepare(
        `INSERT INTO rag_documents (id, workspace_id, title, source_type, source_url, language, trust_level, injection_flags_json, content, chunk_count, memory_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(
        docId,
        workspaceId,
        sanitized.cleanTitle,
        sourceType,
        input.sourceUrl ?? null,
        language,
        trustLevel,
        JSON.stringify(sanitized.injectionFlags),
        sanitized.cleanContent,
        input.memoryId ?? null,
        now,
        now
      );
    }

    const chunkCount = indexDocumentChunks({
      documentId: docId,
      workspaceId,
      title: sanitized.cleanTitle,
      content: sanitized.cleanContent,
      updatedAt: now,
    });

    db.prepare(
      'UPDATE rag_documents SET chunk_count = ? WHERE id = ? AND workspace_id = ?'
    ).run(chunkCount, docId, workspaceId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const readBack = getRagDocument(docId, workspaceId);
  if (!readBack) {
    throw new Error('SQLite read-back verification failed after ingesting RAG document.');
  }
  if (sourceType !== 'memory') {
    syncRagDocToKnowledgeGraph(readBack);
  }
  invalidateWorkspaceRagCache(workspaceId);
  return readBack;
}

export function updateRagDocument(
  id: string,
  workspaceId = 'default',
  updates: {
    title?: string;
    content?: string;
    sourceType?: RagSourceType;
    sourceUrl?: string | null;
    language?: LanguageCode;
    trustLevel?: RagTrustLevel;
  }
): RagDocumentDetail | null {
  const existing = getRagDocument(id, workspaceId);
  if (!existing) return null;

  const nextTrustLevel = updates.trustLevel ?? existing.trustLevel;
  const nextRawTitle = typeof updates.title === 'string' ? updates.title : existing.title;
  const nextRawContent = typeof updates.content === 'string' ? updates.content : existing.content;
  const sanitized = sanitizeRagContent(nextRawTitle, nextRawContent, nextTrustLevel);
  if (!sanitized.cleanContent) {
    throw new Error('Document content cannot be empty.');
  }

  const nextSourceType = updates.sourceType ?? existing.sourceType;
  const nextSourceUrl =
    updates.sourceUrl === undefined ? existing.sourceUrl ?? null : updates.sourceUrl;
  const nextLanguage = updates.language ?? existing.language;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE rag_documents
       SET title = ?, source_type = ?, source_url = ?, language = ?, trust_level = ?, injection_flags_json = ?, content = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      sanitized.cleanTitle,
      nextSourceType,
      nextSourceUrl,
      nextLanguage,
      nextTrustLevel,
      JSON.stringify(sanitized.injectionFlags),
      sanitized.cleanContent,
      now,
      id,
      workspaceId
    );

    const chunkCount = indexDocumentChunks({
      documentId: id,
      workspaceId,
      title: sanitized.cleanTitle,
      content: sanitized.cleanContent,
      updatedAt: now,
    });

    db.prepare(
      'UPDATE rag_documents SET chunk_count = ? WHERE id = ? AND workspace_id = ?'
    ).run(chunkCount, id, workspaceId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const readBack = getRagDocument(id, workspaceId);
  if (!readBack || readBack.updatedAt !== now) {
    throw new Error('SQLite read-back verification failed after updating RAG document.');
  }
  if (readBack.sourceType !== 'memory') {
    syncRagDocToKnowledgeGraph(readBack);
  }
  invalidateWorkspaceRagCache(workspaceId);
  return readBack;
}

export function deleteRagDocument(id: string, workspaceId = 'default'): boolean {
  const existingChunks = db
    .prepare('SELECT id FROM rag_chunks WHERE document_id = ? AND workspace_id = ?')
    .all(id, workspaceId) as Array<{ id: string }>;

  db.exec('BEGIN');
  let changes = 0;
  try {
    if (existingChunks.length > 0) {
      const delFts = db.prepare('DELETE FROM rag_chunks_fts WHERE chunk_id = ?');
      for (const c of existingChunks) {
        delFts.run(c.id);
      }
      db.prepare('DELETE FROM rag_chunks WHERE document_id = ? AND workspace_id = ?').run(
        id,
        workspaceId
      );
    }
    const info = db
      .prepare('DELETE FROM rag_documents WHERE id = ? AND workspace_id = ?')
      .run(id, workspaceId);
    changes = Number(info.changes);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (changes === 0) return false;
  const readBack = getRagDocument(id, workspaceId);
  if (readBack) {
    throw new Error('SQLite delete verification failed: RAG document still exists.');
  }
  deleteKgBySource('rag_document', id, workspaceId);
  invalidateWorkspaceRagCache(workspaceId);
  return true;
}

export function syncMemoryToRagDocument(memory: MemoryEntry): void {
  const workspaceId = memory.userId || 'default';
  const existing = db
    .prepare('SELECT id FROM rag_documents WHERE workspace_id = ? AND memory_id = ?')
    .get(workspaceId, memory.id) as { id: string } | undefined;

  ingestRagDocument({
    id: existing?.id ?? `rag_mem_${memory.id}`,
    workspaceId,
    title: memory.title,
    content: `[${memory.category.toUpperCase()}] ${memory.content}`,
    sourceType: 'memory',
    language: memory.language,
    trustLevel: 'user_verified',
    memoryId: memory.id,
  });
}

export function deleteMemoryRagDocument(memoryId: string, workspaceId = 'default'): void {
  const rows = db
    .prepare('SELECT id FROM rag_documents WHERE workspace_id = ? AND memory_id = ?')
    .all(workspaceId, memoryId) as Array<{ id: string }>;

  for (const row of rows) {
    deleteRagDocument(row.id, workspaceId);
  }
}

export function backfillMemoriesToRag(): number {
  const missing = db
    .prepare(
      `SELECT m.id, m.workspace_id, m.category, m.title, m.content, m.language, m.source_conversation_id, m.importance, m.created_at, m.updated_at
       FROM memories m
       LEFT JOIN rag_documents d
         ON d.memory_id = m.id AND d.workspace_id = m.workspace_id
       WHERE d.id IS NULL`
    )
    .all() as unknown as MemoryRow[];

  for (const row of missing) {
    syncMemoryToRagDocument(mapMemoryRow(row));
  }
  return missing.length;
}

interface JoinedChunkRow {
  id: string;
  document_id: string;
  workspace_id: string;
  chunk_index: number;
  content: string;
  embedding_json: string;
  title: string;
  source_type: RagSourceType;
  source_url: string | null;
  trust_level: RagTrustLevel;
  injection_flags_json: string;
}

interface RagQueryCacheEntry {
  citations: RagCitation[];
  expiresAt: number;
}

const RAG_QUERY_CACHE_TTL_MS = 60_000;
const RAG_QUERY_CACHE_MAX = 200;
const ragQueryCache = new Map<string, RagQueryCacheEntry>();
const workspaceRagVersion = new Map<string, number>();

export function getWorkspaceRagVersion(workspaceId: string): number {
  return workspaceRagVersion.get(workspaceId) ?? 0;
}

export function invalidateWorkspaceRagCache(workspaceId: string): void {
  workspaceRagVersion.set(workspaceId, (workspaceRagVersion.get(workspaceId) ?? 0) + 1);
  const prefix = `${workspaceId}::`;
  for (const key of ragQueryCache.keys()) {
    if (key.startsWith(prefix)) {
      ragQueryCache.delete(key);
    }
  }
}

export function queryRagHybridWithMeta(params: {
  workspaceId: string;
  query: string;
  topK?: number;
  minScore?: number;
}): { citations: RagCitation[]; cacheHit: boolean } {
  const query = params.query.trim();
  if (!query) return { citations: [], cacheHit: false };
  const topK = Math.min(12, Math.max(1, params.topK ?? 5));
  const minScore = params.minScore ?? 0.05;

  const normKey = normalizeRagQueryKey(query);
  const cacheKey = `${params.workspaceId}::${normKey}::${topK}::${minScore}`;
  const cached = ragQueryCache.get(cacheKey);
  const nowMs = Date.now();
  if (cached && cached.expiresAt > nowMs) {
    return { citations: cached.citations, cacheHit: true };
  }
  if (cached) {
    ragQueryCache.delete(cacheKey);
  }

  const chunkRows = db
    .prepare(
      `SELECT c.id, c.document_id, c.workspace_id, c.chunk_index, c.content, c.embedding_json,
              d.title, d.source_type, d.source_url, d.trust_level, d.injection_flags_json
       FROM rag_chunks c
       INNER JOIN rag_documents d
         ON d.id = c.document_id AND d.workspace_id = c.workspace_id
       WHERE c.workspace_id = ?
       ORDER BY c.updated_at DESC
       LIMIT 600`
    )
    .all(params.workspaceId) as unknown as JoinedChunkRow[];

  if (chunkRows.length === 0) return { citations: [], cacheHit: false };

  // 1. Keyword Retrieval via SQLite FTS5 unicode61 + bm25() (exact + prefix stem matches)
  const ftsRankByChunk = new Map<string, { rankIdx: number; normScore: number }>();
  const ftsExpr = buildSafeFts5MatchQuery(query);
  if (ftsExpr) {
    try {
      const ftsRows = db
        .prepare(
          `SELECT chunk_id, bm25(rag_chunks_fts) AS raw_bm25
           FROM rag_chunks_fts
           WHERE workspace_id = ? AND rag_chunks_fts MATCH ?
           ORDER BY raw_bm25 ASC
           LIMIT 40`
        )
        .all(params.workspaceId, ftsExpr) as Array<{ chunk_id: string; raw_bm25: number }>;

      ftsRows.forEach((row, idx) => {
        // bm25() in SQLite FTS5 is negative (more negative = stronger match)
        const magnitude = Math.abs(Number(row.raw_bm25) || 0);
        const normScore = magnitude > 0 ? magnitude / (1 + magnitude) : 1 / (idx + 1);
        ftsRankByChunk.set(row.chunk_id, {
          rankIdx: idx + 1,
          normScore: Math.min(1, Math.max(0.1, normScore)),
        });
      });
    } catch {
      // Fall back cleanly to 128D FNV-1a feature-hash similarity if FTS5 query parsing fails
    }
  }

  // 2. Dense Local Feature-Hash Similarity (128-dim L2-normalized FNV-1a lexical/3gram hash, NOT semantic embedding)
  const queryVec = getCachedOrComputeEmbedding(query);
  const vectorScored = chunkRows.map((row) => {
    let vec: number[] = [];
    try {
      vec = JSON.parse(row.embedding_json) as number[];
    } catch {
      vec = [];
    }
    const sim = Math.max(0, cosineSimilarity(queryVec, vec));
    return { row, vectorScore: sim };
  });

  const vectorSorted = [...vectorScored].sort((a, b) => b.vectorScore - a.vectorScore);
  const vecRankByChunk = new Map<string, number>();
  vectorSorted.forEach((entry, idx) => {
    if (entry.vectorScore > 0.05) {
      vecRankByChunk.set(entry.row.id, idx + 1);
    }
  });

  // 3. Hybrid Fusion (weighted FTS5 keyword + 128D feature-hash cosine + RRF)
  const scoredCandidates = vectorScored
    .map(({ row, vectorScore }) => {
      const ftsInfo = ftsRankByChunk.get(row.id);
      const keywordScore = ftsInfo ? ftsInfo.normScore : 0;
      const ftsRrf = ftsInfo ? 1 / (40 + ftsInfo.rankIdx) : 0;
      const vecRank = vecRankByChunk.get(row.id);
      const vecRrf = vecRank ? 1 / (40 + vecRank) : 0;
      const trustBoost = row.trust_level === 'user_verified' ? 1.0 : 0.9;
      const hybridScore = Number(
        (
          (0.45 * keywordScore + 0.45 * vectorScore + 4.0 * (ftsRrf + vecRrf)) *
          trustBoost
        ).toFixed(4)
      );
      return {
        row,
        keywordScore: Number(keywordScore.toFixed(4)),
        vectorScore: Number(vectorScore.toFixed(4)),
        hybridScore,
      };
    })
    .filter((item) => item.keywordScore > 0 || item.vectorScore >= minScore)
    .sort((a, b) => b.hybridScore - a.hybridScore);

  // Deduplicate near-identical overlapping chunks from the same document
  const deduped: typeof scoredCandidates = [];
  const seenSnippetSignatures = new Set<string>();
  for (const item of scoredCandidates) {
    const sig = `${item.row.document_id}::${item.row.content.slice(0, 120).trim().toLowerCase()}`;
    if (seenSnippetSignatures.has(sig)) continue;
    seenSnippetSignatures.add(sig);
    deduped.push(item);
    if (deduped.length >= topK) break;
  }

  const citations = deduped.map((item, idx) => ({
    citationId: `R${idx + 1}`,
    documentId: item.row.document_id,
    chunkId: item.row.id,
    chunkIndex: item.row.chunk_index,
    title: item.row.title,
    sourceType: item.row.source_type,
    sourceUrl: item.row.source_url,
    trustLevel: item.row.trust_level,
    injectionFlags: safeJsonParse<string[]>(item.row.injection_flags_json, []),
    snippet: item.row.content.slice(0, 700),
    keywordScore: item.keywordScore,
    vectorScore: item.vectorScore,
    hybridScore: item.hybridScore,
  }));

  if (ragQueryCache.size >= RAG_QUERY_CACHE_MAX) {
    const firstKey = ragQueryCache.keys().next().value;
    if (firstKey) ragQueryCache.delete(firstKey);
  }
  ragQueryCache.set(cacheKey, {
    citations,
    expiresAt: nowMs + RAG_QUERY_CACHE_TTL_MS,
  });

  return { citations, cacheHit: false };
}

export function queryRagHybrid(params: {
  workspaceId: string;
  query: string;
  topK?: number;
  minScore?: number;
}): RagCitation[] {
  return queryRagHybridWithMeta(params).citations;
}

// ============================================================================
// PHASE 3: WORKSPACE-ISOLATED KNOWLEDGE GRAPH & ORCHESTRATION PERSISTENCE
// ============================================================================

interface KgEntityRow {
  id: string;
  workspace_id: string;
  canonical_key: string;
  name: string;
  aliases_json: string;
  entity_type: KgEntityType;
  description: string;
  language: LanguageCode;
  confidence: number;
  trust_level: KgTrustLevel;
  injection_flags_json: string;
  created_at: string;
  updated_at: string;
}

interface KgRelationRow {
  id: string;
  workspace_id: string;
  source_entity_id: string;
  target_entity_id: string;
  relation_type: string;
  description: string;
  confidence: number;
  trust_level: KgTrustLevel;
  source_type: KgSourceType;
  source_id: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
}

interface KgProvenanceRow {
  id: string;
  workspace_id: string;
  entity_id: string | null;
  relation_id: string | null;
  source_type: KgSourceType;
  source_id: string | null;
  source_title: string;
  source_url: string | null;
  excerpt: string;
  trust_level: KgTrustLevel;
  confidence: number;
  extracted_at: string;
}

function mapKgProvenanceRow(row: KgProvenanceRow): KgProvenanceEntry {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    entityId: row.entity_id,
    relationId: row.relation_id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    sourceTitle: row.source_title,
    sourceUrl: row.source_url,
    excerpt: row.excerpt,
    trustLevel: row.trust_level,
    confidence: Number(row.confidence),
    extractedAt: row.extracted_at,
  };
}

function mapKgEntityRow(row: KgEntityRow): KgEntity {
  const provMeta = db
    .prepare(
      `SELECT COUNT(*) AS cnt,
              (SELECT source_title FROM kg_provenance p2 WHERE p2.workspace_id = ? AND p2.entity_id = ? ORDER BY p2.extracted_at DESC LIMIT 1) AS primary_title,
              (SELECT source_type FROM kg_provenance p3 WHERE p3.workspace_id = ? AND p3.entity_id = ? ORDER BY p3.extracted_at DESC LIMIT 1) AS primary_type
       FROM kg_provenance
       WHERE workspace_id = ? AND entity_id = ?`
    )
    .get(row.workspace_id, row.id, row.workspace_id, row.id, row.workspace_id, row.id) as {
    cnt: number;
    primary_title: string | null;
    primary_type: KgSourceType | null;
  };

  return {
    id: row.id,
    workspaceId: row.workspace_id,
    canonicalKey: row.canonical_key,
    name: row.name,
    aliases: safeJsonParse<string[]>(row.aliases_json, []),
    entityType: row.entity_type,
    description: row.description,
    language: row.language,
    confidence: Number(row.confidence),
    trustLevel: row.trust_level,
    injectionFlags: safeJsonParse<string[]>(row.injection_flags_json, []),
    provenanceCount: Number(provMeta?.cnt ?? 0),
    primarySourceTitle: provMeta?.primary_title ?? undefined,
    primarySourceType: provMeta?.primary_type ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getEntityNameLookup(workspaceId: string): Map<string, string> {
  const rows = db
    .prepare('SELECT id, name FROM kg_entities WHERE workspace_id = ?')
    .all(workspaceId) as Array<{ id: string; name: string }>;
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.id, r.name);
  }
  return map;
}

function mapKgRelationRow(row: KgRelationRow, nameLookup?: Map<string, string>): KgRelation {
  const lookup = nameLookup ?? getEntityNameLookup(row.workspace_id);
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceEntityId: row.source_entity_id,
    sourceEntityName: lookup.get(row.source_entity_id) ?? row.source_entity_id,
    targetEntityId: row.target_entity_id,
    targetEntityName: lookup.get(row.target_entity_id) ?? row.target_entity_id,
    relationType: row.relation_type,
    description: row.description,
    confidence: Number(row.confidence),
    trustLevel: row.trust_level,
    sourceType: row.source_type,
    sourceId: row.source_id,
    sourceUrl: row.source_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function findExistingKgEntityByNameOrAlias(
  workspaceId: string,
  candidateNames: string[]
): KgEntityRow | undefined {
  const candidateKeys = new Set(
    candidateNames.map((n) => canonicalizeEntityKey(n)).filter(Boolean)
  );
  if (candidateKeys.size === 0) return undefined;

  for (const key of candidateKeys) {
    const direct = db
      .prepare('SELECT * FROM kg_entities WHERE workspace_id = ? AND canonical_key = ?')
      .get(workspaceId, key) as unknown as KgEntityRow | undefined;
    if (direct) return direct;
  }

  const allInWorkspace = db
    .prepare('SELECT * FROM kg_entities WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 500')
    .all(workspaceId) as unknown as KgEntityRow[];

  for (const row of allInWorkspace) {
    const aliases = safeJsonParse<string[]>(row.aliases_json, []);
    for (const alias of aliases) {
      const aliasKey = canonicalizeEntityKey(alias);
      if (aliasKey && candidateKeys.has(aliasKey)) {
        return row;
      }
    }
  }
  return undefined;
}

function recordKgProvenance(input: {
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
}): void {
  const now = new Date().toISOString();
  const safeTitle = input.sourceTitle.replace(/[<>]/g, '').trim().slice(0, 200) || 'Knowledge Source';
  const safeExcerpt = input.excerpt.trim().slice(0, 500);
  const srcId = input.sourceId ?? null;

  const existing = input.entityId
    ? (db
        .prepare(
          `SELECT id FROM kg_provenance
           WHERE workspace_id = ? AND entity_id = ? AND source_type = ? AND COALESCE(source_id, '') = ?`
        )
        .get(input.workspaceId, input.entityId, input.sourceType, srcId ?? '') as
        | { id: string }
        | undefined)
    : input.relationId
    ? (db
        .prepare(
          `SELECT id FROM kg_provenance
           WHERE workspace_id = ? AND relation_id = ? AND source_type = ? AND COALESCE(source_id, '') = ?`
        )
        .get(input.workspaceId, input.relationId, input.sourceType, srcId ?? '') as
        | { id: string }
        | undefined)
    : undefined;

  if (existing) {
    db.prepare(
      `UPDATE kg_provenance
       SET source_title = ?, source_url = ?, excerpt = ?, trust_level = ?, confidence = ?, extracted_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      safeTitle,
      input.sourceUrl ?? null,
      safeExcerpt,
      input.trustLevel,
      input.confidence,
      now,
      existing.id,
      input.workspaceId
    );
    return;
  }

  const provId = `kgp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    `INSERT INTO kg_provenance (id, workspace_id, entity_id, relation_id, source_type, source_id, source_title, source_url, excerpt, trust_level, confidence, extracted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    provId,
    input.workspaceId,
    input.entityId ?? null,
    input.relationId ?? null,
    input.sourceType,
    srcId,
    safeTitle,
    input.sourceUrl ?? null,
    safeExcerpt,
    input.trustLevel,
    input.confidence,
    now
  );
}

export function getKgEntity(id: string, workspaceId = 'default'): KgEntity | null {
  const row = db
    .prepare('SELECT * FROM kg_entities WHERE id = ? AND workspace_id = ?')
    .get(id, workspaceId) as unknown as KgEntityRow | undefined;
  return row ? mapKgEntityRow(row) : null;
}

export function getKgEntityDetail(id: string, workspaceId = 'default'): KgEntityDetail | null {
  const base = getKgEntity(id, workspaceId);
  if (!base) return null;

  const nameLookup = getEntityNameLookup(workspaceId);
  const outgoingRows = db
    .prepare(
      'SELECT * FROM kg_relations WHERE workspace_id = ? AND source_entity_id = ? ORDER BY confidence DESC, updated_at DESC'
    )
    .all(workspaceId, id) as unknown as KgRelationRow[];
  const incomingRows = db
    .prepare(
      'SELECT * FROM kg_relations WHERE workspace_id = ? AND target_entity_id = ? ORDER BY confidence DESC, updated_at DESC'
    )
    .all(workspaceId, id) as unknown as KgRelationRow[];
  const provRows = db
    .prepare(
      'SELECT * FROM kg_provenance WHERE workspace_id = ? AND entity_id = ? ORDER BY extracted_at DESC'
    )
    .all(workspaceId, id) as unknown as KgProvenanceRow[];

  return {
    ...base,
    outgoingRelations: outgoingRows.map((r) => mapKgRelationRow(r, nameLookup)),
    incomingRelations: incomingRows.map((r) => mapKgRelationRow(r, nameLookup)),
    provenance: provRows.map(mapKgProvenanceRow),
  };
}

export function listKgEntities(workspaceId = 'default', search = ''): KgEntity[] {
  const rows = db
    .prepare('SELECT * FROM kg_entities WHERE workspace_id = ? ORDER BY confidence DESC, updated_at DESC LIMIT 300')
    .all(workspaceId) as unknown as KgEntityRow[];

  const mapped = rows.map(mapKgEntityRow);
  const q = search.trim().toLowerCase();
  if (!q) return mapped;

  const qKey = canonicalizeEntityKey(q);
  return mapped.filter((e) => {
    if (e.canonicalKey.includes(qKey) && qKey.length > 0) return true;
    if (e.name.toLowerCase().includes(q)) return true;
    if (e.description.toLowerCase().includes(q)) return true;
    return e.aliases.some(
      (a) => a.toLowerCase().includes(q) || (qKey.length > 0 && canonicalizeEntityKey(a).includes(qKey))
    );
  });
}

export function upsertKgEntity(input: {
  workspaceId?: string;
  name: string;
  aliases?: string[];
  entityType?: KgEntityType;
  description?: string;
  language?: LanguageCode;
  confidence?: number;
  trustLevel?: KgTrustLevel;
  sourceType?: KgSourceType;
  sourceId?: string | null;
  sourceTitle?: string;
  sourceUrl?: string | null;
  excerpt?: string;
}): KgEntity {
  const workspaceId = input.workspaceId ?? 'default';
  const trustLevel: KgTrustLevel = input.trustLevel ?? 'user_verified';
  const sourceType: KgSourceType = input.sourceType ?? 'manual';
  const language: LanguageCode = input.language ?? 'en';
  const confidence = Math.min(1, Math.max(0.1, Number(input.confidence ?? (trustLevel === 'user_verified' ? 0.88 : 0.6))));

  const sanitized = sanitizeKgEntityInput({
    name: input.name,
    description: input.description ?? '',
    aliases: input.aliases ?? [],
    trustLevel,
  });

  const canonicalKey = canonicalizeEntityKey(sanitized.cleanName);
  if (!canonicalKey) {
    throw new Error('Entity name must contain at least one letter or number.');
  }

  const now = new Date().toISOString();
  const existing = findExistingKgEntityByNameOrAlias(workspaceId, [
    sanitized.cleanName,
    ...sanitized.cleanAliases,
  ]);

  let entityId = '';
  if (existing) {
    entityId = existing.id;
    const existingAliases = safeJsonParse<string[]>(existing.aliases_json, []);
    const incomingAliases = [
      ...existingAliases,
      ...(canonicalizeEntityKey(existing.name) !== canonicalKey ? [sanitized.cleanName] : []),
      ...sanitized.cleanAliases,
    ];
    const mergedAliases = normalizeAliases(incomingAliases, existing.name);
    const existingFlags = safeJsonParse<string[]>(existing.injection_flags_json, []);
    const mergedFlags = Array.from(new Set([...existingFlags, ...sanitized.injectionFlags]));

    // Security policy: untrusted_external claims MUST NOT silently overwrite user_verified descriptions or trust level
    const preserveVerifiedCore =
      existing.trust_level === 'user_verified' && trustLevel === 'untrusted_external';

    const nextDescription = preserveVerifiedCore
      ? existing.description
      : sanitized.cleanDescription.length >= existing.description.length || sourceType === 'manual'
      ? sanitized.cleanDescription || existing.description
      : existing.description;

    const nextType = preserveVerifiedCore
      ? existing.entity_type
      : input.entityType ?? existing.entity_type;

    const nextConfidence = preserveVerifiedCore
      ? Number(existing.confidence)
      : Math.max(Number(existing.confidence), confidence);

    const nextTrustLevel: KgTrustLevel =
      existing.trust_level === 'user_verified' || trustLevel === 'user_verified'
        ? 'user_verified'
        : 'untrusted_external';

    db.prepare(
      `UPDATE kg_entities
       SET aliases_json = ?, entity_type = ?, description = ?, confidence = ?, trust_level = ?, injection_flags_json = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      JSON.stringify(mergedAliases),
      nextType,
      nextDescription,
      nextConfidence,
      nextTrustLevel,
      JSON.stringify(mergedFlags),
      now,
      existing.id,
      workspaceId
    );
  } else {
    entityId = `kge_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    db.prepare(
      `INSERT INTO kg_entities (id, workspace_id, canonical_key, name, aliases_json, entity_type, description, language, confidence, trust_level, injection_flags_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entityId,
      workspaceId,
      canonicalKey,
      sanitized.cleanName,
      JSON.stringify(sanitized.cleanAliases),
      input.entityType ?? 'concept',
      sanitized.cleanDescription,
      language,
      confidence,
      trustLevel,
      JSON.stringify(sanitized.injectionFlags),
      now,
      now
    );
  }

  recordKgProvenance({
    workspaceId,
    entityId,
    sourceType,
    sourceId: input.sourceId ?? null,
    sourceTitle: input.sourceTitle ?? sanitized.cleanName,
    sourceUrl: input.sourceUrl ?? null,
    excerpt: input.excerpt ?? (sanitized.cleanDescription || sanitized.cleanName),
    trustLevel,
    confidence,
  });

  const readBack = getKgEntity(entityId, workspaceId);
  if (!readBack) {
    throw new Error('SQLite read-back verification failed after upserting KG entity.');
  }
  return readBack;
}

export function updateKgEntity(
  id: string,
  workspaceId = 'default',
  updates: {
    name?: string;
    aliases?: string[];
    entityType?: KgEntityType;
    description?: string;
    language?: LanguageCode;
    confidence?: number;
    trustLevel?: KgTrustLevel;
  }
): KgEntity | null {
  const existing = db
    .prepare('SELECT * FROM kg_entities WHERE id = ? AND workspace_id = ?')
    .get(id, workspaceId) as unknown as KgEntityRow | undefined;
  if (!existing) return null;

  const nextTrustLevel = updates.trustLevel ?? existing.trust_level;
  const rawName = typeof updates.name === 'string' ? updates.name : existing.name;
  const rawDesc = typeof updates.description === 'string' ? updates.description : existing.description;
  const rawAliases = updates.aliases ?? safeJsonParse<string[]>(existing.aliases_json, []);

  const sanitized = sanitizeKgEntityInput({
    name: rawName,
    description: rawDesc,
    aliases: rawAliases,
    trustLevel: nextTrustLevel,
  });

  const nextCanonicalKey = canonicalizeEntityKey(sanitized.cleanName);
  if (!nextCanonicalKey) {
    throw new Error('Entity name must contain at least one letter or number.');
  }

  // Prevent colliding with a different entity in the same workspace
  const collision = db
    .prepare('SELECT id FROM kg_entities WHERE workspace_id = ? AND canonical_key = ? AND id != ?')
    .get(workspaceId, nextCanonicalKey, id) as { id: string } | undefined;
  if (collision) {
    throw new Error(`Another Knowledge Graph entity already uses "${sanitized.cleanName}".`);
  }

  const nextConfidence =
    typeof updates.confidence === 'number'
      ? Math.min(1, Math.max(0.1, Number(updates.confidence)))
      : Number(existing.confidence);
  const nextType = updates.entityType ?? existing.entity_type;
  const nextLanguage = updates.language ?? existing.language;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE kg_entities
     SET canonical_key = ?, name = ?, aliases_json = ?, entity_type = ?, description = ?, language = ?, confidence = ?, trust_level = ?, injection_flags_json = ?, updated_at = ?
     WHERE id = ? AND workspace_id = ?`
  ).run(
    nextCanonicalKey,
    sanitized.cleanName,
    JSON.stringify(sanitized.cleanAliases),
    nextType,
    sanitized.cleanDescription,
    nextLanguage,
    nextConfidence,
    nextTrustLevel,
    JSON.stringify(sanitized.injectionFlags),
    now,
    id,
    workspaceId
  );

  const readBack = getKgEntity(id, workspaceId);
  if (!readBack || readBack.updatedAt !== now) {
    throw new Error('SQLite read-back verification failed after updating KG entity.');
  }
  return readBack;
}

export function deleteKgEntity(id: string, workspaceId = 'default'): boolean {
  db.exec('BEGIN');
  let changes = 0;
  try {
    db.prepare('DELETE FROM kg_provenance WHERE workspace_id = ? AND entity_id = ?').run(workspaceId, id);
    db.prepare(
      'DELETE FROM kg_relations WHERE workspace_id = ? AND (source_entity_id = ? OR target_entity_id = ?)'
    ).run(workspaceId, id, id);
    const info = db
      .prepare('DELETE FROM kg_entities WHERE id = ? AND workspace_id = ?')
      .run(id, workspaceId);
    changes = Number(info.changes);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (changes === 0) return false;
  if (getKgEntity(id, workspaceId)) {
    throw new Error('SQLite delete verification failed: KG entity still exists.');
  }
  return true;
}

export function getKgRelation(id: string, workspaceId = 'default'): KgRelation | null {
  const row = db
    .prepare('SELECT * FROM kg_relations WHERE id = ? AND workspace_id = ?')
    .get(id, workspaceId) as unknown as KgRelationRow | undefined;
  return row ? mapKgRelationRow(row) : null;
}

export function listKgRelations(workspaceId = 'default'): KgRelation[] {
  const nameLookup = getEntityNameLookup(workspaceId);
  const rows = db
    .prepare('SELECT * FROM kg_relations WHERE workspace_id = ? ORDER BY confidence DESC, updated_at DESC LIMIT 300')
    .all(workspaceId) as unknown as KgRelationRow[];
  return rows.map((r) => mapKgRelationRow(r, nameLookup));
}

export function upsertKgRelation(input: {
  workspaceId?: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationType: string;
  description?: string;
  confidence?: number;
  trustLevel?: KgTrustLevel;
  sourceType?: KgSourceType;
  sourceId?: string | null;
  sourceTitle?: string;
  sourceUrl?: string | null;
}): KgRelation {
  const workspaceId = input.workspaceId ?? 'default';
  if (input.sourceEntityId === input.targetEntityId) {
    throw new Error('Source and target entities must be different.');
  }

  const src = getKgEntity(input.sourceEntityId, workspaceId);
  const tgt = getKgEntity(input.targetEntityId, workspaceId);
  if (!src || !tgt) {
    throw new Error('Both source and target entities must exist inside this workspace.');
  }

  const relationType = normalizeRelationType(input.relationType);
  const trustLevel: KgTrustLevel = input.trustLevel ?? 'user_verified';
  const sourceType: KgSourceType = input.sourceType ?? 'manual';
  const confidence = Math.min(1, Math.max(0.1, Number(input.confidence ?? (trustLevel === 'user_verified' ? 0.85 : 0.6))));
  const cleanDesc = sanitizeRagContent(
    `${src.name} ${relationType} ${tgt.name}`,
    (input.description ?? `${src.name} ${relationType.replace(/_/g, ' ')} ${tgt.name}`).trim(),
    trustLevel
  ).cleanContent.slice(0, 500);

  const now = new Date().toISOString();
  const existing = db
    .prepare(
      `SELECT * FROM kg_relations
       WHERE workspace_id = ? AND source_entity_id = ? AND target_entity_id = ? AND relation_type = ?`
    )
    .get(workspaceId, input.sourceEntityId, input.targetEntityId, relationType) as
    | KgRelationRow
    | undefined;

  let relationId = '';
  if (existing) {
    relationId = existing.id;
    const preserveVerified =
      existing.trust_level === 'user_verified' && trustLevel === 'untrusted_external';
    db.prepare(
      `UPDATE kg_relations
       SET description = ?, confidence = ?, trust_level = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      preserveVerified ? existing.description : cleanDesc || existing.description,
      preserveVerified ? Number(existing.confidence) : Math.max(Number(existing.confidence), confidence),
      existing.trust_level === 'user_verified' || trustLevel === 'user_verified'
        ? 'user_verified'
        : 'untrusted_external',
      now,
      existing.id,
      workspaceId
    );
  } else {
    relationId = `kgr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    db.prepare(
      `INSERT INTO kg_relations (id, workspace_id, source_entity_id, target_entity_id, relation_type, description, confidence, trust_level, source_type, source_id, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      relationId,
      workspaceId,
      input.sourceEntityId,
      input.targetEntityId,
      relationType,
      cleanDesc,
      confidence,
      trustLevel,
      sourceType,
      input.sourceId ?? null,
      input.sourceUrl ?? null,
      now,
      now
    );
  }

  recordKgProvenance({
    workspaceId,
    relationId,
    sourceType,
    sourceId: input.sourceId ?? null,
    sourceTitle: input.sourceTitle ?? `${src.name} -> ${tgt.name}`,
    sourceUrl: input.sourceUrl ?? null,
    excerpt: cleanDesc,
    trustLevel,
    confidence,
  });

  const readBack = getKgRelation(relationId, workspaceId);
  if (!readBack) {
    throw new Error('SQLite read-back verification failed after saving KG relation.');
  }
  return readBack;
}

export function updateKgRelation(
  id: string,
  workspaceId = 'default',
  updates: {
    relationType?: string;
    description?: string;
    confidence?: number;
    trustLevel?: KgTrustLevel;
  }
): KgRelation | null {
  const existing = db
    .prepare('SELECT * FROM kg_relations WHERE id = ? AND workspace_id = ?')
    .get(id, workspaceId) as unknown as KgRelationRow | undefined;
  if (!existing) return null;

  const nextType = updates.relationType ? normalizeRelationType(updates.relationType) : existing.relation_type;
  const nextTrustLevel = updates.trustLevel ?? existing.trust_level;
  const nextDesc =
    typeof updates.description === 'string'
      ? sanitizeRagContent(nextType, updates.description, nextTrustLevel).cleanContent.slice(0, 500)
      : existing.description;
  const nextConfidence =
    typeof updates.confidence === 'number'
      ? Math.min(1, Math.max(0.1, Number(updates.confidence)))
      : Number(existing.confidence);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE kg_relations
     SET relation_type = ?, description = ?, confidence = ?, trust_level = ?, updated_at = ?
     WHERE id = ? AND workspace_id = ?`
  ).run(nextType, nextDesc, nextConfidence, nextTrustLevel, now, id, workspaceId);

  return getKgRelation(id, workspaceId);
}

export function deleteKgRelation(id: string, workspaceId = 'default'): boolean {
  db.exec('BEGIN');
  let changes = 0;
  try {
    db.prepare('DELETE FROM kg_provenance WHERE workspace_id = ? AND relation_id = ?').run(
      workspaceId,
      id
    );
    const info = db
      .prepare('DELETE FROM kg_relations WHERE id = ? AND workspace_id = ?')
      .run(id, workspaceId);
    changes = Number(info.changes);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return changes > 0;
}

export function ingestExtractedKnowledgeIntoGraph(params: {
  workspaceId: string;
  title: string;
  content: string;
  language: LanguageCode;
  sourceType: KgSourceType;
  sourceId?: string | null;
  sourceUrl?: string | null;
  trustLevel: KgTrustLevel;
}): { entitiesCreatedOrUpdated: number; relationsCreatedOrUpdated: number } {
  const extracted = extractEntitiesAndRelationsFromText({
    title: params.title,
    content: params.content,
    language: params.language,
    sourceType: params.sourceType,
    trustLevel: params.trustLevel,
  });

  const entityByName = new Map<string, KgEntity>();
  let entityCount = 0;
  let relationCount = 0;

  for (const candidate of extracted.entities) {
    try {
      const saved = upsertKgEntity({
        workspaceId: params.workspaceId,
        name: candidate.name,
        aliases: candidate.aliases,
        entityType: candidate.entityType,
        description: candidate.description,
        language: params.language,
        confidence: candidate.confidence,
        trustLevel: params.trustLevel,
        sourceType: params.sourceType,
        sourceId: params.sourceId ?? null,
        sourceTitle: params.title,
        sourceUrl: params.sourceUrl ?? null,
        excerpt: params.content.slice(0, 320),
      });
      entityByName.set(canonicalizeEntityKey(candidate.name), saved);
      entityCount += 1;
    } catch {
      // Skip invalid candidate gracefully
    }
  }

  for (const rel of extracted.relations) {
    const src = entityByName.get(canonicalizeEntityKey(rel.sourceName));
    const tgt = entityByName.get(canonicalizeEntityKey(rel.targetName));
    if (!src || !tgt || src.id === tgt.id) continue;
    try {
      upsertKgRelation({
        workspaceId: params.workspaceId,
        sourceEntityId: src.id,
        targetEntityId: tgt.id,
        relationType: rel.relationType,
        description: rel.description,
        confidence: rel.confidence,
        trustLevel: params.trustLevel,
        sourceType: params.sourceType,
        sourceId: params.sourceId ?? null,
        sourceTitle: params.title,
        sourceUrl: params.sourceUrl ?? null,
      });
      relationCount += 1;
    } catch {
      // Skip invalid relation candidate
    }
  }

  return {
    entitiesCreatedOrUpdated: entityCount,
    relationsCreatedOrUpdated: relationCount,
  };
}

export function deleteKgBySource(
  sourceType: KgSourceType,
  sourceId: string,
  workspaceId = 'default'
): void {
  const affectedEntities = db
    .prepare(
      `SELECT DISTINCT entity_id FROM kg_provenance
       WHERE workspace_id = ? AND source_type = ? AND source_id = ? AND entity_id IS NOT NULL`
    )
    .all(workspaceId, sourceType, sourceId) as Array<{ entity_id: string }>;

  db.exec('BEGIN');
  try {
    db.prepare(
      `DELETE FROM kg_provenance
       WHERE workspace_id = ? AND source_type = ? AND source_id = ?`
    ).run(workspaceId, sourceType, sourceId);

    db.prepare(
      `DELETE FROM kg_relations
       WHERE workspace_id = ? AND source_type = ? AND source_id = ?`
    ).run(workspaceId, sourceType, sourceId);

    for (const row of affectedEntities) {
      const remaining = db
        .prepare('SELECT COUNT(*) AS cnt FROM kg_provenance WHERE workspace_id = ? AND entity_id = ?')
        .get(workspaceId, row.entity_id) as { cnt: number };
      if (Number(remaining.cnt) === 0) {
        db.prepare(
          'DELETE FROM kg_relations WHERE workspace_id = ? AND (source_entity_id = ? OR target_entity_id = ?)'
        ).run(workspaceId, row.entity_id, row.entity_id);
        db.prepare('DELETE FROM kg_entities WHERE workspace_id = ? AND id = ?').run(
          workspaceId,
          row.entity_id
        );
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function syncMemoryToKnowledgeGraph(memory: MemoryEntry): void {
  const workspaceId = memory.userId || 'default';
  deleteKgBySource('memory', memory.id, workspaceId);
  ingestExtractedKnowledgeIntoGraph({
    workspaceId,
    title: memory.title,
    content: `[${memory.category.toUpperCase()}] ${memory.content}`,
    language: memory.language,
    sourceType: 'memory',
    sourceId: memory.id,
    trustLevel: 'user_verified',
  });
}

export function syncRagDocToKnowledgeGraph(doc: RagDocumentDetail): void {
  deleteKgBySource('rag_document', doc.id, doc.workspaceId);
  ingestExtractedKnowledgeIntoGraph({
    workspaceId: doc.workspaceId,
    title: doc.title,
    content: doc.content,
    language: doc.language,
    sourceType: 'rag_document',
    sourceId: doc.id,
    sourceUrl: doc.sourceUrl ?? null,
    trustLevel: doc.trustLevel,
  });
}

export function queryKnowledgeGraph(params: {
  workspaceId: string;
  query: string;
  topK?: number;
}): KgQueryResult {
  const query = params.query.trim();
  const topK = Math.min(12, Math.max(1, params.topK ?? 6));
  const entities = listKgEntities(params.workspaceId);
  if (!query || entities.length === 0) {
    return {
      query,
      workspaceId: params.workspaceId,
      entities: [],
      relations: [],
      provenance: [],
      totalMatched: 0,
    };
  }

  const queryTokens = tokenizeMultilingual(query);
  const queryKey = canonicalizeEntityKey(query);

  const scored = entities
    .map((e) => {
      let score = 0;
      const haystack = `${e.name} ${e.aliases.join(' ')} ${e.description}`.toLowerCase();
      if (queryKey && e.canonicalKey === queryKey) score += 1.0;
      else if (queryKey && (e.canonicalKey.includes(queryKey) || queryKey.includes(e.canonicalKey))) {
        score += 0.65;
      }

      if (e.aliases.some((a) => queryKey && canonicalizeEntityKey(a) === queryKey)) {
        score += 0.9;
      }

      let tokenHits = 0;
      for (const tok of queryTokens) {
        if (e.name.toLowerCase().includes(tok) || e.canonicalKey.includes(tok)) {
          tokenHits += 1.4;
        } else if (e.aliases.some((a) => a.toLowerCase().includes(tok))) {
          tokenHits += 1.2;
        } else if (haystack.includes(tok)) {
          tokenHits += 0.65;
        }
      }
      if (queryTokens.length > 0) {
        score += Math.min(0.8, tokenHits / Math.max(1, queryTokens.length));
      }

      const trustWeight = e.trustLevel === 'user_verified' ? 1.0 : 0.78;
      const finalScore = Number((score * (0.65 + 0.35 * e.confidence) * trustWeight).toFixed(4));
      return { entity: e, score: finalScore };
    })
    .filter((entry) => entry.score >= 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  if (scored.length === 0) {
    return {
      query,
      workspaceId: params.workspaceId,
      entities: [],
      relations: [],
      provenance: [],
      totalMatched: 0,
    };
  }

  const matchedIds = new Set(scored.map((s) => s.entity.id));
  const allRelations = listKgRelations(params.workspaceId);
  const matchedRelations = allRelations
    .filter((r) => matchedIds.has(r.sourceEntityId) || matchedIds.has(r.targetEntityId))
    .slice(0, 16);

  const provIds = Array.from(matchedIds);
  const placeholders = provIds.map(() => '?').join(', ');
  const provRows = db
    .prepare(
      `SELECT * FROM kg_provenance
       WHERE workspace_id = ? AND entity_id IN (${placeholders})
       ORDER BY extracted_at DESC LIMIT 20`
    )
    .all(params.workspaceId, ...provIds) as unknown as KgProvenanceRow[];

  const citations: KgMatchedCitation[] = scored.map((entry, idx) => ({
    citationId: `KG${idx + 1}`,
    entityId: entry.entity.id,
    name: entry.entity.name,
    entityType: entry.entity.entityType,
    aliases: entry.entity.aliases,
    description: entry.entity.description.slice(0, 320),
    confidence: entry.entity.confidence,
    trustLevel: entry.entity.trustLevel,
    sourceSummary: entry.entity.primarySourceTitle
      ? `${entry.entity.primarySourceType ?? 'manual'}: ${entry.entity.primarySourceTitle}`
      : 'manual entry',
    score: entry.score,
  }));

  return {
    query,
    workspaceId: params.workspaceId,
    entities: citations,
    relations: matchedRelations,
    provenance: provRows.map(mapKgProvenanceRow),
    totalMatched: scored.length,
  };
}

export function backfillKnowledgeGraph(): number {
  let synced = 0;
  const missingMemories = db
    .prepare(
      `SELECT m.*
       FROM memories m
       WHERE NOT EXISTS (
         SELECT 1 FROM kg_provenance p
         WHERE p.workspace_id = m.workspace_id AND p.source_type = 'memory' AND p.source_id = m.id
       )`
    )
    .all() as unknown as MemoryRow[];
  for (const row of missingMemories) {
    syncMemoryToKnowledgeGraph(mapMemoryRow(row));
    synced += 1;
  }

  const missingDocs = db
    .prepare(
      `SELECT d.*
       FROM rag_documents d
       WHERE d.source_type != 'memory'
         AND NOT EXISTS (
           SELECT 1 FROM kg_provenance p
           WHERE p.workspace_id = d.workspace_id AND p.source_type = 'rag_document' AND p.source_id = d.id
         )`
    )
    .all() as unknown as RagDocumentRow[];
  for (const row of missingDocs) {
    syncRagDocToKnowledgeGraph(mapRagDocumentDetailRow(row));
    synced += 1;
  }
  return synced;
}

interface OrchestrationRunRow {
  id: string;
  workspace_id: string;
  goal: string;
  language: LanguageCode;
  status: 'completed' | 'waiting_for_approval' | 'failed';
  used_gemini: number;
  degraded_mode: number;
  subtasks_json: string;
  conflicts_json: string;
  verification_json: string | null;
  shared_knowledge_json: string;
  rag_citations_json: string;
  kg_facts_json: string;
  sources_json: string;
  final_answer: string;
  duration_ms: number;
  created_at: string;
  updated_at: string;
}

function mapOrchestrationRunRow(row: OrchestrationRunRow): OrchestrationRun {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    goal: row.goal,
    language: row.language,
    status: row.status,
    usedGemini: Boolean(row.used_gemini),
    degradedMode: Boolean(row.degraded_mode),
    subtasks: safeJsonParse<OrchestrationSubtask[]>(row.subtasks_json, []),
    conflicts: safeJsonParse<AgentConflict[]>(row.conflicts_json, []),
    verification: row.verification_json
      ? safeJsonParse<VerificationResult | undefined>(row.verification_json, undefined)
      : undefined,
    sharedKnowledge: safeJsonParse<OrchestrationSharedKnowledgeSummary>(row.shared_knowledge_json, {
      memoryCount: 0,
      ragCitationCount: 0,
      kgEntityCount: 0,
      kgRelationCount: 0,
      recentVerifiedRunsUsed: 0,
      untrustedSourceCount: 0,
    }),
    ragCitations: safeJsonParse<RagCitation[]>(row.rag_citations_json, []),
    kgFacts: safeJsonParse<KgMatchedCitation[]>(row.kg_facts_json, []),
    sources: safeJsonParse<WebResearchSource[]>(row.sources_json, []),
    finalAnswer: row.final_answer,
    durationMs: Number(row.duration_ms),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function saveOrchestrationRun(run: OrchestrationRun): OrchestrationRun {
  const existing = db
    .prepare('SELECT id FROM orchestration_runs WHERE id = ? AND workspace_id = ?')
    .get(run.id, run.workspaceId) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE orchestration_runs
       SET status = ?, used_gemini = ?, degraded_mode = ?, subtasks_json = ?, conflicts_json = ?, verification_json = ?,
           shared_knowledge_json = ?, rag_citations_json = ?, kg_facts_json = ?, sources_json = ?, final_answer = ?, duration_ms = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      run.status,
      run.usedGemini ? 1 : 0,
      run.degradedMode ? 1 : 0,
      JSON.stringify(run.subtasks),
      JSON.stringify(run.conflicts),
      run.verification ? JSON.stringify(run.verification) : null,
      JSON.stringify(run.sharedKnowledge),
      JSON.stringify(run.ragCitations),
      JSON.stringify(run.kgFacts),
      JSON.stringify(run.sources),
      run.finalAnswer,
      run.durationMs,
      run.updatedAt,
      run.id,
      run.workspaceId
    );
  } else {
    db.prepare(
      `INSERT INTO orchestration_runs (id, workspace_id, goal, language, status, used_gemini, degraded_mode, subtasks_json, conflicts_json, verification_json, shared_knowledge_json, rag_citations_json, kg_facts_json, sources_json, final_answer, duration_ms, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      run.id,
      run.workspaceId,
      run.goal,
      run.language,
      run.status,
      run.usedGemini ? 1 : 0,
      run.degradedMode ? 1 : 0,
      JSON.stringify(run.subtasks),
      JSON.stringify(run.conflicts),
      run.verification ? JSON.stringify(run.verification) : null,
      JSON.stringify(run.sharedKnowledge),
      JSON.stringify(run.ragCitations),
      JSON.stringify(run.kgFacts),
      JSON.stringify(run.sources),
      run.finalAnswer,
      run.durationMs,
      run.createdAt,
      run.updatedAt
    );
  }

  return getOrchestrationRun(run.id, run.workspaceId) ?? run;
}

export function getOrchestrationRun(id: string, workspaceId = 'default'): OrchestrationRun | null {
  const row = db
    .prepare('SELECT * FROM orchestration_runs WHERE id = ? AND workspace_id = ?')
    .get(id, workspaceId) as unknown as OrchestrationRunRow | undefined;
  return row ? mapOrchestrationRunRow(row) : null;
}

export function listOrchestrationRuns(workspaceId = 'default'): OrchestrationRun[] {
  const rows = db
    .prepare('SELECT * FROM orchestration_runs WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 30')
    .all(workspaceId) as unknown as OrchestrationRunRow[];
  return rows.map(mapOrchestrationRunRow);
}

// ============================================================================
// WORKSPACE API USAGE TRACKING & BUDGET CONTROL (PERSISTENT SQLITE)
// ============================================================================

export function getWorkspaceBudget(workspaceId = 'default'): WorkspaceBudgetConfig {
  const row = db
    .prepare(
      'SELECT workspace_id, daily_call_limit, daily_cost_limit_usd, updated_at FROM workspace_budgets WHERE workspace_id = ?'
    )
    .get(workspaceId) as
    | {
        workspace_id: string;
        daily_call_limit: number;
        daily_cost_limit_usd: number;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    return {
      workspaceId,
      dailyCallLimit: DEFAULT_DAILY_LLM_CALL_LIMIT,
      dailyCostLimitUsd: DEFAULT_DAILY_COST_LIMIT_USD,
      updatedAt: new Date(0).toISOString(),
    };
  }
  return {
    workspaceId: row.workspace_id,
    dailyCallLimit: Number(row.daily_call_limit),
    dailyCostLimitUsd: Number(row.daily_cost_limit_usd),
    updatedAt: row.updated_at,
  };
}

export function updateWorkspaceBudget(
  workspaceId: string,
  updates: { dailyCallLimit?: number; dailyCostLimitUsd?: number }
): WorkspaceBudgetConfig {
  const current = getWorkspaceBudget(workspaceId);
  const dailyCallLimit =
    typeof updates.dailyCallLimit === 'number' && Number.isFinite(updates.dailyCallLimit)
      ? Math.min(1000, Math.max(0, Math.round(updates.dailyCallLimit)))
      : current.dailyCallLimit;
  const dailyCostLimitUsd =
    typeof updates.dailyCostLimitUsd === 'number' && Number.isFinite(updates.dailyCostLimitUsd)
      ? Number(Math.min(50, Math.max(0, updates.dailyCostLimitUsd)).toFixed(4))
      : current.dailyCostLimitUsd;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO workspace_budgets (workspace_id, daily_call_limit, daily_cost_limit_usd, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(workspace_id) DO UPDATE SET
       daily_call_limit = excluded.daily_call_limit,
       daily_cost_limit_usd = excluded.daily_cost_limit_usd,
       updated_at = excluded.updated_at`
  ).run(workspaceId, dailyCallLimit, dailyCostLimitUsd, now);

  return getWorkspaceBudget(workspaceId);
}

export function recordApiUsageEvent(input: {
  workspaceId: string;
  provider: string;
  model: string;
  scope: string;
  routeKind: 'local' | 'cached' | 'llm';
  inputTokensEst?: number;
  outputTokensEst?: number;
  estimatedCostUsd?: number;
  latencyMs?: number;
  status?: 'ok' | 'error' | 'budget_blocked';
  errorCode?: string;
}): void {
  const id = `use_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO api_usage_events (
       id, workspace_id, provider, model, scope, route_kind,
       input_tokens_est, output_tokens_est, estimated_cost_usd,
       latency_ms, status, error_code, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.workspaceId,
    input.provider,
    input.model,
    input.scope,
    input.routeKind,
    Math.max(0, Math.round(input.inputTokensEst ?? 0)),
    Math.max(0, Math.round(input.outputTokensEst ?? 0)),
    Number((input.estimatedCostUsd ?? 0).toFixed(6)),
    Math.max(0, Math.round(input.latencyMs ?? 0)),
    input.status ?? 'ok',
    input.errorCode ?? null,
    now
  );
}

export function getWorkspaceUsageSummary(workspaceId = 'default'): WorkspaceUsageSummary {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const budget = getWorkspaceBudget(workspaceId);
  const rows = db
    .prepare(
      `SELECT route_kind, input_tokens_est, output_tokens_est, estimated_cost_usd, latency_ms, status
       FROM api_usage_events
       WHERE workspace_id = ? AND created_at >= ?`
    )
    .all(workspaceId, `${todayUtc}T00:00:00.000Z`) as Array<{
    route_kind: string;
    input_tokens_est: number;
    output_tokens_est: number;
    estimated_cost_usd: number;
    latency_ms: number;
    status: string;
  }>;

  let llmCallsToday = 0;
  let localCallsToday = 0;
  let cacheHitsToday = 0;
  let errorsToday = 0;
  let totalInputTokensEst = 0;
  let totalOutputTokensEst = 0;
  let estimatedCostUsdToday = 0;
  let totalLatency = 0;

  for (const r of rows) {
    if (r.route_kind === 'llm' && r.status !== 'budget_blocked') llmCallsToday += 1;
    if (r.route_kind === 'local') localCallsToday += 1;
    if (r.route_kind === 'cached') cacheHitsToday += 1;
    if (r.status === 'error') errorsToday += 1;
    totalInputTokensEst += Number(r.input_tokens_est) || 0;
    totalOutputTokensEst += Number(r.output_tokens_est) || 0;
    estimatedCostUsdToday += Number(r.estimated_cost_usd) || 0;
    totalLatency += Number(r.latency_ms) || 0;
  }

  estimatedCostUsdToday = Number(estimatedCostUsdToday.toFixed(6));
  const avgLatencyMs = rows.length > 0 ? Math.round(totalLatency / rows.length) : 0;
  const remainingCalls = Math.max(0, budget.dailyCallLimit - llmCallsToday);
  const remainingCostUsd = Number(Math.max(0, budget.dailyCostLimitUsd - estimatedCostUsdToday).toFixed(6));
  const callsExceeded = llmCallsToday >= budget.dailyCallLimit;
  const costExceeded = estimatedCostUsdToday >= budget.dailyCostLimitUsd;
  const budgetExceeded = callsExceeded || costExceeded;

  let budgetReason: string | undefined;
  if (callsExceeded) {
    budgetReason = `Daily LLM call limit (${budget.dailyCallLimit}) reached for this workspace.`;
  } else if (costExceeded) {
    budgetReason = `Daily estimated cost cap ($${budget.dailyCostLimitUsd.toFixed(2)}) reached for this workspace.`;
  }

  return {
    workspaceId,
    windowDateUtc: todayUtc,
    llmCallsToday,
    localCallsToday,
    cacheHitsToday,
    errorsToday,
    totalInputTokensEst,
    totalOutputTokensEst,
    estimatedCostUsdToday,
    avgLatencyMs,
    dailyCallLimit: budget.dailyCallLimit,
    dailyCostLimitUsd: budget.dailyCostLimitUsd,
    remainingCalls,
    remainingCostUsd,
    budgetExceeded,
    ...(budgetReason ? { budgetReason } : {}),
  };
}

backfillMemoriesToRag();
backfillKnowledgeGraph();


