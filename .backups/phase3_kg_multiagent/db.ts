import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  buildSafeFts5MatchQuery,
  chunkDocumentText,
  computeLocalEmbedding,
  cosineSimilarity,
  sanitizeRagContent,
} from './ragEngine.ts';
import type {
  AgentId,
  AgentRun,
  AutonomousTask,
  AutonomousTaskStatus,
  AutonomousTaskStep,
  BrowserActionLog,
  BrowserScreenshot,
  ChatMessage,
  Conversation,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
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

const messageCols = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
const existingMessageCols = new Set(messageCols.map((c) => c.name));
if (!existingMessageCols.has('rag_citations_json')) {
  db.exec('ALTER TABLE messages ADD COLUMN rag_citations_json TEXT');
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

  return {
    conversations,
    messages,
    taskPlans,
    memories,
    agentRuns,
    autonomousTasks,
    ragDocuments,
    ragChunks,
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
      `SELECT m.id, m.conversation_id, m.role, m.content, m.agent_id, m.language, m.task_plan_id, m.latency_ms, m.model, m.rag_citations_json, m.created_at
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
  createdAt?: string;
}): ChatMessage {
  const workspaceId = input.workspaceId ?? 'default';
  const createdAt = input.createdAt ?? new Date().toISOString();

  db.prepare(
    `INSERT INTO messages (id, conversation_id, workspace_id, role, content, agent_id, language, task_plan_id, latency_ms, model, rag_citations_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
  return true;
}

export function insertAgentRun(run: AgentRun, workspaceId = 'default'): AgentRun {
  db.prepare(
    `INSERT INTO agent_runs (id, workspace_id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          `SELECT id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, created_at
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
        created_at: string;
      }>)
    : (db
        .prepare(
          `SELECT id, agent_id, conversation_id, task_plan_id, prompt, output, language, status, duration_ms, sources_json, verification_json, browser_actions_json, screenshots_json, rag_citations_json, created_at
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
        created_at: string;
      }>);

  return rows.map((r) => {
    let sources: WebResearchSource[] | undefined;
    let verification: VerificationResult | undefined;
    let browserActions: BrowserActionLog[] | undefined;
    let screenshots: BrowserScreenshot[] | undefined;
    let ragCitations: RagCitation[] | undefined;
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

export function queryRagHybrid(params: {
  workspaceId: string;
  query: string;
  topK?: number;
  minScore?: number;
}): RagCitation[] {
  const query = params.query.trim();
  if (!query) return [];
  const topK = Math.min(12, Math.max(1, params.topK ?? 5));
  const minScore = params.minScore ?? 0.05;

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

  if (chunkRows.length === 0) return [];

  // 1. Keyword Retrieval via SQLite FTS5 unicode61 + bm25()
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
           LIMIT 30`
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
      // Fall back cleanly to dense vector similarity if FTS5 query parsing fails
    }
  }

  // 2. Dense Local Vector Similarity (128-dim L2-normalized multilingual hash embeddings)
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

  // 3. Hybrid Fusion (weighted keyword + dense cosine + Reciprocal Rank Fusion)
  const candidates = vectorScored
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
    .sort((a, b) => b.hybridScore - a.hybridScore)
    .slice(0, topK);

  return candidates.map((item, idx) => ({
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
}

backfillMemoriesToRag();

