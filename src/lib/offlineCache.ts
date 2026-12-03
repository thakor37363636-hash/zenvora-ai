import type {
  AgentRun,
  ChatMessage,
  Conversation,
  MemoryEntry,
  TaskPlan,
} from '../shared/types.ts';

export interface WorkspaceOfflineCache {
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  taskPlans: TaskPlan[];
  agentRuns: AgentRun[];
  memories: MemoryEntry[];
  lastSyncedAt: string | null;
}

const EMPTY_CACHE: WorkspaceOfflineCache = {
  conversations: [],
  messagesByConversation: {},
  taskPlans: [],
  agentRuns: [],
  memories: [],
  lastSyncedAt: null,
};

function cacheKey(workspaceId: string): string {
  const safe = workspaceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'default';
  return `vishwa_offline_cache_${safe}`;
}

export function readOfflineCache(workspaceId: string): WorkspaceOfflineCache {
  try {
    const raw = localStorage.getItem(cacheKey(workspaceId));
    if (!raw) return { ...EMPTY_CACHE, messagesByConversation: {} };
    const parsed = JSON.parse(raw) as Partial<WorkspaceOfflineCache>;
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messagesByConversation:
        parsed.messagesByConversation && typeof parsed.messagesByConversation === 'object'
          ? parsed.messagesByConversation
          : {},
      taskPlans: Array.isArray(parsed.taskPlans) ? parsed.taskPlans : [],
      agentRuns: Array.isArray(parsed.agentRuns) ? parsed.agentRuns : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { ...EMPTY_CACHE, messagesByConversation: {} };
  }
}

export function writeOfflineCache(
  workspaceId: string,
  updates: Partial<WorkspaceOfflineCache>
): WorkspaceOfflineCache {
  const current = readOfflineCache(workspaceId);
  const next: WorkspaceOfflineCache = {
    conversations: updates.conversations ?? current.conversations,
    messagesByConversation: updates.messagesByConversation ?? current.messagesByConversation,
    taskPlans: updates.taskPlans ?? current.taskPlans,
    agentRuns: updates.agentRuns ?? current.agentRuns,
    memories: updates.memories ?? current.memories,
    lastSyncedAt: updates.lastSyncedAt ?? new Date().toISOString(),
  };

  try {
    localStorage.setItem(cacheKey(workspaceId), JSON.stringify(next));
  } catch {
    // Trim cached conversation messages if storage quota is tight
    try {
      const convIds = Object.keys(next.messagesByConversation).slice(-15);
      const trimmedMessages: Record<string, ChatMessage[]> = {};
      for (const id of convIds) {
        trimmedMessages[id] = next.messagesByConversation[id];
      }
      localStorage.setItem(
        cacheKey(workspaceId),
        JSON.stringify({ ...next, messagesByConversation: trimmedMessages })
      );
    } catch {
      // Ignore storage quota failure
    }
  }
  return next;
}

export function cacheConversationDetail(
  workspaceId: string,
  conversationId: string,
  messages: ChatMessage[],
  taskPlans?: TaskPlan[]
) {
  const current = readOfflineCache(workspaceId);
  const nextMessages = {
    ...current.messagesByConversation,
    [conversationId]: messages,
  };
  let nextPlans = current.taskPlans;
  if (taskPlans && taskPlans.length > 0) {
    const byId = new Map<string, TaskPlan>();
    for (const p of taskPlans) byId.set(p.id, p);
    for (const p of current.taskPlans) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    nextPlans = Array.from(byId.values()).slice(0, 50);
  }
  writeOfflineCache(workspaceId, {
    messagesByConversation: nextMessages,
    taskPlans: nextPlans,
  });
}

export function removeCachedConversation(workspaceId: string, conversationId: string) {
  const current = readOfflineCache(workspaceId);
  const nextMessages = { ...current.messagesByConversation };
  delete nextMessages[conversationId];
  writeOfflineCache(workspaceId, {
    conversations: current.conversations.filter((c) => c.id !== conversationId),
    messagesByConversation: nextMessages,
    taskPlans: current.taskPlans.filter((p) => p.conversationId !== conversationId),
  });
}
