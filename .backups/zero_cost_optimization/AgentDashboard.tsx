import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  Globe,
  Layers,
  Loader2,
  Network,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type { FirebaseConfigStatus } from '../lib/firebase.ts';
import type {
  AgentRun,
  AutonomousTask,
  KgEntity,
  KgEntityDetail,
  KgEntityType,
  KgRelation,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  MemoryReadBackReport,
  ModelProviderStatus,
  OrchestrationRun,
  RagCitation,
  RagDocument,
  RagDocumentDetail,
  RagQueryResponse,
  RagSourceType,
  RagTrustLevel,
  SpecialistAgentId,
} from '../shared/types.ts';
import { AGENT_VISUALS, SPECIALIST_AGENTS } from './AgentMeta.ts';
import { MarkdownView } from './MarkdownView.tsx';

interface AgentDashboardProps {
  t: TranslationBundle;
  language: LanguageCode;
  activeAgent: SpecialistAgentId;
  onSelectAgent: (agentId: SpecialistAgentId) => void;
  agentRuns: AgentRun[];
  tasks: AutonomousTask[];
  taskActionLoading: boolean;
  memories: MemoryEntry[];
  memoriesLoading: boolean;
  memoriesError: string | null;
  lastReadBack: MemoryReadBackReport | null;
  workspaceId: string;
  firebaseStatus: FirebaseConfigStatus;
  userEmail: string | null;
  userId: string | null;
  runningAgent: boolean;
  error: string | null;
  onSignInGoogle: () => void;
  onRefreshMemories: () => Promise<void>;
  onVerifyReadBack: (mem: MemoryEntry) => Promise<void>;
  onRunAgent: (agentId: SpecialistAgentId, prompt: string) => Promise<AgentRun | null>;
  onStartTask: (payload: {
    instruction: string;
    captureScreenshot: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
  }) => Promise<AutonomousTask | null>;
  onCancelTask: (taskId: string) => Promise<void>;
  onApproveTask: (taskId: string, approvalId?: string) => Promise<void>;
  onRejectTask: (taskId: string, approvalId?: string) => Promise<void>;
  onCloseBrowserSession: () => Promise<void>;
  onSaveMemory: (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    payload: {
      category: MemoryCategory;
      title: string;
      content: string;
    }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  ragDocuments: RagDocument[];
  modelProviders: ModelProviderStatus[];
  onRefreshRagAndModels: () => Promise<void>;
  onGetRagDocument: (id: string) => Promise<RagDocumentDetail>;
  onIngestRagDocument: (payload: {
    title: string;
    content: string;
    sourceType: RagSourceType;
    sourceUrl?: string | null;
    trustLevel: RagTrustLevel;
  }) => Promise<RagDocumentDetail>;
  onUpdateRagDocument: (
    id: string,
    payload: {
      title?: string;
      content?: string;
      trustLevel?: RagTrustLevel;
    }
  ) => Promise<RagDocumentDetail>;
  onDeleteRagDocument: (id: string) => Promise<void>;
  onQueryRag: (query: string) => Promise<RagQueryResponse>;
  kgEntities: KgEntity[];
  kgRelations: KgRelation[];
  orchestrationRuns: OrchestrationRun[];
  runningOrchestration: boolean;
  onGetKgEntity: (id: string) => Promise<KgEntityDetail>;
  onCreateKgEntity: (payload: {
    name: string;
    aliases?: string[];
    entityType: KgEntityType;
    description: string;
    confidence?: number;
    trustLevel: KgTrustLevel;
    sourceTitle?: string;
  }) => Promise<KgEntity>;
  onUpdateKgEntity: (
    id: string,
    payload: {
      name?: string;
      aliases?: string[];
      entityType?: KgEntityType;
      description?: string;
      confidence?: number;
      trustLevel?: KgTrustLevel;
    }
  ) => Promise<KgEntity>;
  onDeleteKgEntity: (id: string) => Promise<void>;
  onCreateKgRelation: (payload: {
    sourceEntityId: string;
    targetEntityId: string;
    relationType: string;
    description?: string;
    confidence?: number;
  }) => Promise<KgRelation>;
  onDeleteKgRelation: (id: string) => Promise<void>;
  onRunOrchestration: (payload: {
    goal: string;
    useGemini?: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
    approvedStepKeys?: string[];
  }) => Promise<OrchestrationRun | null>;
}

export function AgentDashboard({
  t,
  language,
  activeAgent,
  onSelectAgent,
  agentRuns,
  tasks,
  taskActionLoading,
  memories,
  memoriesLoading,
  memoriesError,
  lastReadBack,
  workspaceId,
  firebaseStatus,
  userEmail,
  userId,
  runningAgent,
  error,
  onSignInGoogle,
  onRefreshMemories,
  onVerifyReadBack,
  onRunAgent,
  onStartTask,
  onCancelTask,
  onApproveTask,
  onRejectTask,
  onCloseBrowserSession,
  onSaveMemory,
  onUpdateMemory,
  onDeleteMemory,
  ragDocuments,
  modelProviders,
  onRefreshRagAndModels,
  onGetRagDocument,
  onIngestRagDocument,
  onUpdateRagDocument,
  onDeleteRagDocument,
  onQueryRag,
  kgEntities,
  kgRelations,
  orchestrationRuns,
  runningOrchestration,
  onGetKgEntity,
  onCreateKgEntity,
  onUpdateKgEntity,
  onDeleteKgEntity,
  onCreateKgRelation,
  onDeleteKgRelation,
  onRunOrchestration,
}: AgentDashboardProps) {
  const [prompt, setPrompt] = useState('');
  const [latestRun, setLatestRun] = useState<AgentRun | null>(null);

  const [taskInstruction, setTaskInstruction] = useState('');
  const [captureScreenshot, setCaptureScreenshot] = useState(true);
  const [allowedDomainsInput, setAllowedDomainsInput] = useState('');
  const [blockedDomainsInput, setBlockedDomainsInput] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('fact');
  const [memSearch, setMemSearch] = useState('');
  const [savingMem, setSavingMem] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryCategory>('fact');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const [ragTitle, setRagTitle] = useState('');
  const [ragContent, setRagContent] = useState('');
  const [ragSourceType, setRagSourceType] = useState<RagSourceType>('document');
  const [ragTrustLevel, setRagTrustLevel] = useState<RagTrustLevel>('user_verified');
  const [ragSourceUrl, setRagSourceUrl] = useState('');
  const [ingestingRag, setIngestingRag] = useState(false);
  const [ragQueryText, setRagQueryText] = useState('');
  const [queryingRag, setQueryingRag] = useState(false);
  const [ragCitations, setRagCitations] = useState<RagCitation[] | null>(null);
  const [ragLocalError, setRagLocalError] = useState<string | null>(null);
  const [editingRagId, setEditingRagId] = useState<string | null>(null);
  const [editRagTitle, setEditRagTitle] = useState('');
  const [editRagContent, setEditRagContent] = useState('');
  const [editRagTrust, setEditRagTrust] = useState<RagTrustLevel>('user_verified');
  const [savingRagEditId, setSavingRagEditId] = useState<string | null>(null);
  const [deletingRagId, setDeletingRagId] = useState<string | null>(null);
  const [refreshingRag, setRefreshingRag] = useState(false);

  // Phase 3: Master Brain Multi-Agent Orchestrator local state
  const [orchGoal, setOrchGoal] = useState('');
  const [orchUseGemini, setOrchUseGemini] = useState(true);
  const [selectedOrchId, setSelectedOrchId] = useState<string | null>(null);

  // Phase 3: Knowledge Graph & Provenance Explorer local state
  const [kgSearch, setKgSearch] = useState('');
  const [kgName, setKgName] = useState('');
  const [kgAliasesInput, setKgAliasesInput] = useState('');
  const [kgType, setKgType] = useState<KgEntityType>('concept');
  const [kgTrust, setKgTrust] = useState<KgTrustLevel>('user_verified');
  const [kgConfidence, setKgConfidence] = useState('0.9');
  const [kgDescription, setKgDescription] = useState('');
  const [savingKgEntity, setSavingKgEntity] = useState(false);
  const [kgLocalError, setKgLocalError] = useState<string | null>(null);
  const [inspectedEntity, setInspectedEntity] = useState<KgEntityDetail | null>(null);
  const [loadingEntityId, setLoadingEntityId] = useState<string | null>(null);
  const [editingKgId, setEditingKgId] = useState<string | null>(null);
  const [editKgDescription, setEditKgDescription] = useState('');
  const [editKgAliases, setEditKgAliases] = useState('');
  const [editKgConfidence, setEditKgConfidence] = useState('0.9');
  const [savingKgEditId, setSavingKgEditId] = useState<string | null>(null);
  const [deletingKgId, setDeletingKgId] = useState<string | null>(null);

  const [relSourceId, setRelSourceId] = useState('');
  const [relTargetId, setRelTargetId] = useState('');
  const [relType, setRelType] = useState('uses');
  const [savingRel, setSavingRel] = useState(false);

  const visual = AGENT_VISUALS[activeAgent];
  const Icon = visual.icon;
  const info = t.agents[activeAgent];

  const filteredRuns = agentRuns.filter((r) => r.agentId === activeAgent);
  const displayedRun =
    latestRun && latestRun.agentId === activeAgent ? latestRun : filteredRuns[0] ?? null;

  const filteredMemories = memories.filter(
    (m) =>
      m.title.toLowerCase().includes(memSearch.trim().toLowerCase()) ||
      m.content.toLowerCase().includes(memSearch.trim().toLowerCase())
  );

  const filteredKgEntities = kgEntities.filter((e) => {
    const q = kgSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.aliases.some((a) => a.toLowerCase().includes(q))
    );
  });

  const activeOrchRun =
    orchestrationRuns.find((r) => r.id === selectedOrchId) ?? orchestrationRuns[0] ?? null;

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || runningAgent) return;
    const run = await onRunAgent(activeAgent, trimmed);
    if (run) {
      setLatestRun(run);
    }
  };

  const handleAddMemory = async (e: FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim() || savingMem) return;
    setSavingMem(true);
    try {
      await onSaveMemory({
        category: memCategory,
        title: memTitle.trim(),
        content: memContent.trim(),
      });
      setMemTitle('');
      setMemContent('');
    } finally {
      setSavingMem(false);
    }
  };

  const startEdit = (mem: MemoryEntry) => {
    setEditingId(mem.id);
    setEditTitle(mem.title);
    setEditContent(mem.content);
    setEditCategory(mem.category);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editTitle.trim() || !editContent.trim() || updatingId) return;
    setUpdatingId(id);
    try {
      await onUpdateMemory(id, {
        category: editCategory,
        title: editTitle.trim(),
        content: editContent.trim(),
      });
      setEditingId(null);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteMemory(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleVerify = async (mem: MemoryEntry) => {
    if (verifyingId) return;
    setVerifyingId(mem.id);
    try {
      await onVerifyReadBack(mem);
    } finally {
      setVerifyingId(null);
    }
  };

  const handleIngestRag = async (e: FormEvent) => {
    e.preventDefault();
    if (!ragTitle.trim() || !ragContent.trim() || ingestingRag) return;
    setIngestingRag(true);
    setRagLocalError(null);
    try {
      await onIngestRagDocument({
        title: ragTitle.trim(),
        content: ragContent.trim(),
        sourceType: ragSourceType,
        sourceUrl: ragSourceUrl.trim() || null,
        trustLevel: ragTrustLevel,
      });
      setRagTitle('');
      setRagContent('');
      setRagSourceUrl('');
    } catch (err) {
      setRagLocalError(err instanceof Error ? err.message : 'Failed to ingest knowledge document.');
    } finally {
      setIngestingRag(false);
    }
  };

  const handleRunRagSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!ragQueryText.trim() || queryingRag) return;
    setQueryingRag(true);
    setRagLocalError(null);
    try {
      const res = await onQueryRag(ragQueryText.trim());
      setRagCitations(res.citations);
    } catch (err) {
      setRagLocalError(err instanceof Error ? err.message : 'Hybrid RAG search failed.');
    } finally {
      setQueryingRag(false);
    }
  };

  const handleStartEditRag = async (doc: RagDocument) => {
    setRagLocalError(null);
    try {
      const detail = await onGetRagDocument(doc.id);
      setEditingRagId(detail.id);
      setEditRagTitle(detail.title);
      setEditRagContent(detail.content);
      setEditRagTrust(detail.trustLevel);
    } catch (err) {
      setRagLocalError(err instanceof Error ? err.message : 'Could not load document for editing.');
    }
  };

  const handleSaveRagEdit = async (id: string) => {
    if (!editRagTitle.trim() || !editRagContent.trim() || savingRagEditId) return;
    setSavingRagEditId(id);
    setRagLocalError(null);
    try {
      await onUpdateRagDocument(id, {
        title: editRagTitle.trim(),
        content: editRagContent.trim(),
        trustLevel: editRagTrust,
      });
      setEditingRagId(null);
    } catch (err) {
      setRagLocalError(err instanceof Error ? err.message : 'Failed to update RAG document.');
    } finally {
      setSavingRagEditId(null);
    }
  };

  const handleDeleteRag = async (id: string) => {
    if (deletingRagId) return;
    setDeletingRagId(id);
    setRagLocalError(null);
    try {
      await onDeleteRagDocument(id);
      if (editingRagId === id) setEditingRagId(null);
    } catch (err) {
      setRagLocalError(err instanceof Error ? err.message : 'Failed to delete RAG document.');
    } finally {
      setDeletingRagId(null);
    }
  };

  const handleRefreshKnowledge = async () => {
    if (refreshingRag) return;
    setRefreshingRag(true);
    setRagLocalError(null);
    try {
      await onRefreshRagAndModels();
    } finally {
      setRefreshingRag(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{t.agentDashboard.title}</h1>
        <p className="mt-1 text-sm text-slate-400">{t.agentDashboard.subtitle}</p>
      </div>

      {/* 5-Agent Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {SPECIALIST_AGENTS.map((agentId) => {
          const itemVisual = AGENT_VISUALS[agentId];
          const ItemIcon = itemVisual.icon;
          const active = activeAgent === agentId;
          return (
            <button
              key={agentId}
              type="button"
              onClick={() => onSelectAgent(agentId)}
              className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? `${itemVisual.accentSurface} ${itemVisual.accentBorder} text-white`
                  : 'border-slate-800/90 bg-[#0A1312] text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              <ItemIcon className={`h-4 w-4 ${active ? itemVisual.accentText : 'text-slate-400'}`} />
              <span>{t.agents[agentId].name}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Specialist Agent Runner */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0A1312] p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border ${visual.accentSurface} ${visual.accentBorder}`}
            >
              <Icon className={`h-5 w-5 ${visual.accentText}`} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">{info.name}</h2>
              <p className="text-xs text-slate-400">
                {info.role} · {t.languages[language]}
              </p>
            </div>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-slate-300">{info.description}</p>

          <form onSubmit={handleRun} className="mt-5 space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              {t.agentDashboard.promptLabel}
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.agentDashboard.promptPlaceholder}
              className="w-full rounded-xl border border-slate-700/80 bg-[#060B0A] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPrompt(info.samplePrompt)}
                className="min-h-[40px] rounded-lg border border-slate-800 px-3 text-xs text-slate-300 hover:border-slate-700 hover:text-white"
              >
                Load Example
              </button>
              <button
                type="submit"
                disabled={!prompt.trim() || runningAgent}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${visual.buttonBg}`}
              >
                {runningAgent ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>{runningAgent ? t.agentDashboard.running : t.agentDashboard.runAgent}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Agent Output Panel */}
        <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-[#0A1312] p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <h3 className="text-sm font-semibold text-white">{t.agentDashboard.latestOutput}</h3>
            {displayedRun && (
              <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
                <span
                  className={`font-semibold uppercase ${
                    displayedRun.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {displayedRun.status}
                </span>
                <span>{(displayedRun.durationMs / 1000).toFixed(2)}s</span>
                <button
                  type="button"
                  onClick={() =>
                    void onSaveMemory({
                      category: 'project',
                      title: `${info.shortName}: ${displayedRun.prompt.slice(0, 50)}`,
                      content: displayedRun.output.slice(0, 1200),
                    })
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 text-xs text-slate-300 hover:border-emerald-600/50 hover:text-white"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>{t.chat.saveToMemory}</span>
                </button>
              </div>
            )}
          </div>

          <div className="mt-4 flex-1 overflow-y-auto">
            {runningAgent ? (
              <div className="flex items-center gap-3 py-10 text-xs text-emerald-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.agentDashboard.running}</span>
              </div>
            ) : displayedRun ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-400">Prompt: {displayedRun.prompt}</p>
                <MarkdownView content={displayedRun.output} />

                {displayedRun.verification && (
                  <div
                    className={`rounded-xl border p-3.5 text-xs ${
                      displayedRun.verification.passed
                        ? 'border-emerald-700/50 bg-emerald-950/25 text-emerald-100'
                        : 'border-rose-700/50 bg-rose-950/25 text-rose-100'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck
                          className={`h-4 w-4 ${
                            displayedRun.verification.passed
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        />
                        <span>
                          Verification Agent: {displayedRun.verification.verdict}
                        </span>
                      </span>
                      {displayedRun.verification.sourceAuditStatus && (
                        <span className="text-[11px] font-medium uppercase text-slate-300">
                          Sources: {displayedRun.verification.sourceAuditStatus}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-slate-200">{displayedRun.verification.summary}</p>
                    {displayedRun.verification.failures.length > 0 && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-rose-200">
                        {displayedRun.verification.failures.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {displayedRun.browserActions && displayedRun.browserActions.length > 0 && (
                  <div className="rounded-xl border border-cyan-900/60 bg-cyan-950/20 p-3.5 text-xs">
                    <p className="font-semibold text-cyan-200">
                      {t.taskCenter.browserActionsTitle} ({displayedRun.browserActions.length})
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {displayedRun.browserActions.map((act) => (
                        <div
                          key={act.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-900/40 pt-1.5 first:border-t-0 first:pt-0"
                        >
                          <span className="text-slate-200">
                            <span className="font-semibold text-cyan-300">
                              {act.step}. [{act.type}]
                            </span>{' '}
                            {act.summary}
                          </span>
                          <span className="text-[11px] uppercase text-slate-400">
                            {act.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {displayedRun.screenshots && displayedRun.screenshots.length > 0 && (
                  <div className="rounded-xl border border-slate-800/80 bg-[#060B0E] p-3.5 text-xs">
                    <p className="mb-2 font-semibold text-slate-200">
                      {t.taskCenter.screenshotsTitle} ({displayedRun.screenshots.length})
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {displayedRun.screenshots.map((shot) => (
                        <div key={shot.id} className="overflow-hidden rounded-lg border border-slate-800">
                          <img
                            src={shot.dataUrl}
                            alt={shot.title}
                            className="max-h-48 w-full object-cover object-top"
                          />
                          <p className="truncate bg-[#0A1312] px-2.5 py-1.5 text-[11px] text-slate-400">
                            {shot.title}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {displayedRun.ragCitations && displayedRun.ragCitations.length > 0 && (
                  <div className="rounded-xl border border-emerald-900/50 bg-[#06100E] p-3.5 text-xs">
                    <p className="font-semibold text-emerald-200">
                      RAG Knowledge Citations ({displayedRun.ragCitations.length})
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {displayedRun.ragCitations.map((cit) => (
                        <div
                          key={cit.chunkId}
                          className="border-t border-emerald-950/60 pt-1.5 first:border-t-0 first:pt-0"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-emerald-300">
                              [{cit.citationId}] {cit.title}
                            </span>
                            <span className="text-slate-400 tabular-nums">
                              score {cit.hybridScore.toFixed(2)} · {cit.sourceType}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                            {cit.snippet}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {displayedRun.sources && displayedRun.sources.length > 0 && (
                  <div className="rounded-xl border border-slate-800/80 bg-[#060B0E] p-3.5 text-xs">
                    <p className="font-semibold text-slate-200">
                      Retrieved Web Sources ({displayedRun.sources.length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {displayedRun.sources.map((src) => (
                        <div
                          key={src.id + src.url}
                          className="flex flex-col gap-0.5 border-t border-slate-800/60 pt-2 first:border-t-0 first:pt-0"
                        >
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-emerald-300 hover:text-emerald-200 hover:underline break-all"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                            <span>{src.domain}</span>
                            <span>·</span>
                            <span>{src.provider}</span>
                            <span>·</span>
                            <span
                              className={
                                src.fetchStatus === 'fetched'
                                  ? 'text-emerald-400'
                                  : src.fetchStatus === 'snippet_only'
                                  ? 'text-sky-300'
                                  : 'text-amber-300'
                              }
                            >
                              {src.fetchStatus}
                            </span>
                            {src.publishedAt && (
                              <>
                                <span>·</span>
                                <span>Published: {src.publishedAt.slice(0, 10)}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>Retrieved: {new Date(src.retrievedAt).toLocaleString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-10 text-sm text-slate-500">{t.agentDashboard.noRuns}</p>
            )}
          </div>
        </div>
      </section>

      {/* Autonomous Task Manager & Secure Browser Center */}
      {(() => {
        const activeTask =
          tasks.find((item) => item.task_id === selectedTaskId) ?? tasks[0] ?? null;
        const pendingApproval =
          activeTask?.approvals.find((appr) => appr.status === 'pending') ?? null;
        const isActiveRunning =
          activeTask &&
          (activeTask.status === 'pending' ||
            activeTask.status === 'planning' ||
            activeTask.status === 'running' ||
            activeTask.status === 'waiting_for_approval');

        const parseDomainList = (raw: string): string[] | undefined => {
          const items = raw
            .split(/[,\n]+/)
            .map((entry) => entry.trim())
            .filter(Boolean);
          return items.length > 0 ? items : undefined;
        };

        const handleLaunchTask = async (e: FormEvent) => {
          e.preventDefault();
          const trimmed = taskInstruction.trim();
          if (!trimmed || taskActionLoading) return;
          const created = await onStartTask({
            instruction: trimmed,
            captureScreenshot,
            allowedDomains: parseDomainList(allowedDomainsInput),
            blockedDomains: parseDomainList(blockedDomainsInput),
          });
          if (created) {
            setSelectedTaskId(created.task_id);
            setTaskInstruction('');
          }
        };

        return (
          <section className="rounded-2xl border border-cyan-900/50 bg-[#0A1312] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                  <Globe className="h-5 w-5 text-cyan-300" />
                  <span>{t.taskCenter.title}</span>
                </h2>
                <p className="mt-1 text-xs text-slate-400">{t.taskCenter.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => void onCloseBrowserSession()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:border-cyan-600/50 hover:text-white shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>{t.taskCenter.closeSession}</span>
              </button>
            </div>

            <form onSubmit={handleLaunchTask} className="space-y-3">
              <textarea
                rows={2}
                value={taskInstruction}
                onChange={(e) => setTaskInstruction(e.target.value)}
                placeholder={t.taskCenter.instructionPlaceholder}
                className="w-full rounded-xl border border-slate-700/80 bg-[#060B0A] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="task-allowed-domains"
                    className="mb-1 block text-[11px] font-medium text-slate-300"
                  >
                    {t.taskCenter.allowedDomainsLabel}
                  </label>
                  <input
                    id="task-allowed-domains"
                    type="text"
                    value={allowedDomainsInput}
                    onChange={(e) => setAllowedDomainsInput(e.target.value)}
                    placeholder={t.taskCenter.allowedDomainsPlaceholder}
                    className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-blocked-domains"
                    className="mb-1 block text-[11px] font-medium text-slate-300"
                  >
                    {t.taskCenter.blockedDomainsLabel}
                  </label>
                  <input
                    id="task-blocked-domains"
                    type="text"
                    value={blockedDomainsInput}
                    onChange={(e) => setBlockedDomainsInput(e.target.value)}
                    placeholder={t.taskCenter.blockedDomainsPlaceholder}
                    className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-400">{t.taskCenter.domainHint}</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={captureScreenshot}
                    onChange={(e) => setCaptureScreenshot(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-700 bg-[#060B0A] accent-cyan-500"
                  />
                  <Camera className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{t.taskCenter.captureScreenshot}</span>
                </label>

                <div className="flex items-center gap-2">
                  {activeTask && isActiveRunning && (
                    <button
                      type="button"
                      disabled={taskActionLoading}
                      onClick={() => void onCancelTask(activeTask.task_id)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-600/60 bg-rose-950/50 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-900/60 disabled:opacity-50"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>{t.taskCenter.stopTask}</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!taskInstruction.trim() || taskActionLoading}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-600 px-5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                  >
                    {taskActionLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span>
                      {taskActionLoading ? t.taskCenter.starting : t.taskCenter.startTask}
                    </span>
                  </button>
                </div>
              </div>
            </form>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500">{t.taskCenter.noTasks}</p>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Recent Persistent Tasks Selector */}
                <div className="space-y-2 lg:col-span-4">
                  {tasks.slice(0, 8).map((item) => {
                    const selected = activeTask?.task_id === item.task_id;
                    return (
                      <button
                        key={item.task_id}
                        type="button"
                        onClick={() => setSelectedTaskId(item.task_id)}
                        className={`w-full rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-cyan-500/50 bg-cyan-950/30'
                            : 'border-slate-800/80 bg-[#060B0E] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold uppercase text-cyan-300">
                            {item.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {new Date(item.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs font-medium text-white">
                          {item.instruction}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Autonomous Task Inspector */}
                {activeTask && (
                  <div className="space-y-4 rounded-xl border border-slate-800/80 bg-[#060B0E] p-4 lg:col-span-8">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-3">
                      <div>
                        <p className="text-xs font-semibold text-white">{activeTask.instruction}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          ID: {activeTask.task_id} · {t.languages[activeTask.language]} ·{' '}
                          {activeTask.execution_steps.filter((s) => s.status === 'completed').length}
                          /{activeTask.execution_steps.length} steps
                        </p>
                        {(activeTask.runtimeOptions?.allowedDomains?.length ||
                          activeTask.runtimeOptions?.blockedDomains?.length) && (
                          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                            {activeTask.runtimeOptions?.allowedDomains?.length ? (
                              <span className="rounded-md border border-emerald-700/50 bg-emerald-950/30 px-2 py-0.5 text-emerald-300">
                                Allow: {activeTask.runtimeOptions.allowedDomains.join(', ')}
                              </span>
                            ) : null}
                            {activeTask.runtimeOptions?.blockedDomains?.length ? (
                              <span className="rounded-md border border-rose-700/50 bg-rose-950/30 px-2 py-0.5 text-rose-300">
                                Block: {activeTask.runtimeOptions.blockedDomains.join(', ')}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase ${
                          activeTask.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : activeTask.status === 'waiting_for_approval'
                            ? 'bg-amber-500/15 text-amber-300'
                            : activeTask.status === 'failed' || activeTask.status === 'cancelled'
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-cyan-500/15 text-cyan-300'
                        }`}
                      >
                        {activeTask.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    {/* Explicit Approval Gate Box */}
                    {pendingApproval && (
                      <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-3.5 text-xs">
                        <div className="flex items-start gap-2.5">
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                          <div className="flex-1 space-y-2">
                            <p className="font-semibold text-amber-200">
                              {t.taskCenter.approvalNeeded}: {pendingApproval.actionType} (
                              {pendingApproval.target})
                            </p>
                            <p className="text-slate-200">{pendingApproval.reason}</p>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={taskActionLoading}
                                onClick={() =>
                                  void onApproveTask(activeTask.task_id, pendingApproval.id)
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{t.taskCenter.approveAction}</span>
                              </button>
                              <button
                                type="button"
                                disabled={taskActionLoading}
                                onClick={() =>
                                  void onRejectTask(activeTask.task_id, pendingApproval.id)
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-600/60 bg-rose-950/60 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/70 disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>{t.taskCenter.rejectAction}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Task Execution Steps */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {activeTask.execution_steps.map((step) => (
                        <div
                          key={step.id}
                          className="rounded-lg border border-slate-800/90 bg-[#0A1312] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-slate-200">
                              {step.stepNumber}. {step.module.toUpperCase()}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase ${
                                step.status === 'completed'
                                  ? 'text-emerald-400'
                                  : step.status === 'waiting_for_approval'
                                  ? 'text-amber-300'
                                  : step.status === 'failed' || step.status === 'cancelled'
                                  ? 'text-rose-400'
                                  : 'text-cyan-300'
                              }`}
                            >
                              {step.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-white">{step.title}</p>
                        </div>
                      ))}
                    </div>

                    {/* Live Browser Actions */}
                    {activeTask.browserActions.length > 0 && (
                      <div className="rounded-xl border border-cyan-900/50 bg-cyan-950/15 p-3 text-xs">
                        <p className="font-semibold text-cyan-200">
                          {t.taskCenter.browserActionsTitle} ({activeTask.browserActions.length})
                        </p>
                        <div className="mt-2 space-y-1">
                          {activeTask.browserActions.map((act) => (
                            <p key={act.id} className="text-slate-300">
                              <span className="font-semibold text-cyan-300">
                                {act.step}. [{act.type}]
                              </span>{' '}
                              <span className="text-slate-400">({act.status})</span> — {act.summary}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Non-sensitive Screenshot Previews */}
                    {activeTask.screenshots.length > 0 && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {activeTask.screenshots.map((shot) => (
                          <div
                            key={shot.id}
                            className="overflow-hidden rounded-lg border border-slate-800"
                          >
                            <img
                              src={shot.dataUrl}
                              alt={shot.title}
                              className="max-h-44 w-full object-cover object-top"
                            />
                            <p className="truncate bg-[#0A1312] px-2.5 py-1 text-[11px] text-slate-400">
                              {shot.title} · {shot.redactedFields} field(s) redacted
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Result / Error Output */}
                    {activeTask.error && (
                      <div className="rounded-lg border border-rose-700/50 bg-rose-950/25 p-3 text-xs text-rose-200">
                        {activeTask.error}
                      </div>
                    )}
                    {activeTask.result && (
                      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-800/80 bg-[#0A1312] p-3 text-xs">
                        <MarkdownView content={activeTask.result} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Real Persistent SQLite + Optional Cloud Firestore Memory Vault */}
      <section className="rounded-2xl border border-slate-800/90 bg-[#0A1312] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {t.agentDashboard.memoryVaultTitle}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <Database className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                SQLite Persistent Vault · User: {userEmail || workspaceId}
                {userId && firebaseStatus.configured
                  ? ` + Cloud Firestore (${firebaseStatus.firestoreDatabaseId})`
                  : ''}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefreshMemories()}
              disabled={memoriesLoading}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:border-indigo-500/50 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${memoriesLoading ? 'animate-spin' : ''}`} />
              <span>Reload DB</span>
            </button>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={memSearch}
                onChange={(e) => setMemSearch(e.target.value)}
                placeholder={t.chat.searchConversations}
                className="min-h-[42px] w-full rounded-xl border border-slate-800 bg-[#060B0A] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Optional Cloud Sync Bar */}
        {firebaseStatus.configured && !userId && (
          <div className="flex flex-col gap-3 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs text-indigo-100">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
              <div>
                <p className="font-semibold">Local SQLite Persistence Active (Optional Cloud Sync)</p>
                <p className="mt-0.5 text-indigo-200/80">
                  Memories are saved immediately to SQLite for user {workspaceId}. Sign in with
                  Google to also mirror memories to Cloud Firestore ({firebaseStatus.projectId}).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignInGoogle}
              className="min-h-[40px] rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
            >
              {t.connectivity.signInGoogle}
            </button>
          </div>
        )}

        {/* Read-Back Confirmation Banner */}
        {lastReadBack && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              lastReadBack.ok
                ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200'
                : 'border-rose-700/60 bg-rose-950/30 text-rose-200'
            }`}
          >
            <CheckCircle2
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                lastReadBack.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {lastReadBack.ok
                  ? `SQLite Read-Back Confirmed: "${lastReadBack.title}"`
                  : 'SQLite Read-Back Failed'}
              </p>
              <p className="text-slate-300 tabular-nums">
                {lastReadBack.ok
                  ? `ID: ${lastReadBack.memoryId} · User: ${lastReadBack.workspaceId} · Latency: ${lastReadBack.latencyMs}ms`
                  : lastReadBack.error}
              </p>
            </div>
          </div>
        )}

        {memoriesError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-700/60 bg-rose-950/40 p-3.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{memoriesError}</span>
          </div>
        )}

        {/* Create Memory Form */}
        <form onSubmit={handleAddMemory} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            value={memTitle}
            disabled={savingMem}
            onChange={(e) => setMemTitle(e.target.value)}
            placeholder={t.agentDashboard.memoryTitlePlaceholder}
            className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#060B0A] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50 md:col-span-3"
          />
          <select
            value={memCategory}
            disabled={savingMem}
            onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
            aria-label={t.agentDashboard.memoryCategory}
            className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50 md:col-span-2"
          >
            <option value="fact">Fact</option>
            <option value="preference">Preference</option>
            <option value="project">Project</option>
            <option value="instruction">Instruction</option>
          </select>
          <input
            type="text"
            value={memContent}
            disabled={savingMem}
            onChange={(e) => setMemContent(e.target.value)}
            placeholder={t.agentDashboard.memoryContentPlaceholder}
            className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#060B0A] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50 md:col-span-5"
          />
          <button
            type="submit"
            disabled={!memTitle.trim() || !memContent.trim() || savingMem}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 md:col-span-2"
          >
            {savingMem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>{savingMem ? 'Saving…' : t.agentDashboard.addMemory}</span>
          </button>
        </form>

        {/* Saved SQLite Memories List with Read-Back Verify / Edit / Update / Delete */}
        {memoriesLoading && memories.length === 0 ? (
          <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            <span>Loading saved memories from SQLite…</span>
          </div>
        ) : filteredMemories.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">{t.agentDashboard.noMemories}</p>
        ) : (
          <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#070E0D]">
            {filteredMemories.map((mem) => {
              const isEditing = editingId === mem.id;
              const isUpdating = updatingId === mem.id;
              const isDeleting = deletingId === mem.id;
              const isVerifying = verifyingId === mem.id;

              return (
                <div key={mem.id} className="px-4 py-3.5">
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none sm:col-span-4"
                        />
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none sm:col-span-3"
                        >
                          <option value="fact">Fact</option>
                          <option value="preference">Preference</option>
                          <option value="project">Project</option>
                          <option value="instruction">Instruction</option>
                        </select>
                        <input
                          type="text"
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none sm:col-span-5"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          disabled={isUpdating || !editTitle.trim() || !editContent.trim()}
                          onClick={() => void handleSaveEdit(mem.id)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          {isUpdating ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Save Update</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-white">{mem.title}</span>
                          <span className="text-xs text-indigo-300">{mem.category}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="text-xs text-slate-400">
                            {t.languages[mem.language]}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {new Date(mem.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">{mem.content}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isVerifying}
                          onClick={() => void handleVerify(mem)}
                          title="Run SQLite read-back test"
                          aria-label={`Verify read-back for ${mem.title}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-emerald-950/50 hover:text-emerald-300 disabled:opacity-50"
                        >
                          {isVerifying ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(mem)}
                          aria-label={`Edit memory ${mem.title}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(mem.id)}
                          aria-label={`Delete memory ${mem.title}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Phase 2: Hybrid RAG Knowledge Index & Model Router Status */}
      <section className="rounded-2xl border border-emerald-900/50 bg-[#0A1312] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
              <BookOpen className="h-5 w-5 text-emerald-400" />
              <span>Knowledge &amp; RAG Index</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              SQLite FTS5 unicode61 + 128D Vector Hybrid Search · {ragDocuments.length} indexed
              document(s) · Workspace: {workspaceId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshKnowledge()}
            disabled={refreshingRag}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:border-emerald-500/50 hover:text-white disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingRag ? 'animate-spin' : ''}`} />
            <span>Refresh Index</span>
          </button>
        </div>

        {/* Model Router & Quota Telemetry */}
        {modelProviders.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {modelProviders.map((prov) => (
              <div
                key={prov.provider}
                className="rounded-xl border border-slate-800/80 bg-[#060B0A] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200 uppercase">
                    <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{prov.provider}</span>
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      prov.available
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : prov.inCooldown
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {prov.available
                      ? 'Ready'
                      : prov.inCooldown
                      ? 'Cooldown'
                      : prov.configured
                      ? 'Paused'
                      : 'Not Set'}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-400">{prov.activeModel}</p>
                <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                  Calls: {prov.totalCalls} · Cache hits: {prov.cacheHits}
                </p>
              </div>
            ))}
          </div>
        )}

        {ragLocalError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-700/60 bg-rose-950/40 p-3.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{ragLocalError}</span>
          </div>
        )}

        {/* Zero-LLM Hybrid Search Bar */}
        <form onSubmit={handleRunRagSearch} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={ragQueryText}
                onChange={(e) => setRagQueryText(e.target.value)}
                placeholder="Query Knowledge & Memories (EN / हिन्दी / ગુજરાતી — 0 Gemini quota)"
                className="min-h-[42px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!ragQueryText.trim() || queryingRag}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 shrink-0"
            >
              {queryingRag ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              <span>Hybrid Search</span>
            </button>
          </div>

          {ragCitations !== null && (
            <div className="rounded-xl border border-emerald-900/40 bg-[#060B0A] p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-300">
                  Retrieved Citations ({ragCitations.length})
                </span>
                <button
                  type="button"
                  onClick={() => setRagCitations(null)}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              </div>
              {ragCitations.length === 0 ? (
                <p className="text-slate-500">No matching chunks found for that query.</p>
              ) : (
                <div className="space-y-2">
                  {ragCitations.map((cit) => (
                    <div
                      key={cit.chunkId}
                      className="rounded-lg border border-slate-800/80 bg-[#091211] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-white">
                          [{cit.citationId}] {cit.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-slate-400 tabular-nums">
                          <span>{cit.sourceType}</span>
                          <span>kw {cit.keywordScore.toFixed(2)}</span>
                          <span>vec {cit.vectorScore.toFixed(2)}</span>
                          <span className="text-emerald-300 font-semibold">
                            hybrid {cit.hybridScore.toFixed(2)}
                          </span>
                          {cit.trustLevel === 'untrusted_external' && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              untrusted
                            </span>
                          )}
                          {cit.injectionFlags.length > 0 && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                              sanitized: {cit.injectionFlags.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-slate-300 leading-relaxed">{cit.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        {/* Ingest Knowledge Document Form */}
        <form
          onSubmit={handleIngestRag}
          className="space-y-3 rounded-xl border border-slate-800/80 bg-[#060B0A] p-4"
        >
          <p className="text-xs font-semibold text-slate-200">Ingest Knowledge Document</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <input
              type="text"
              value={ragTitle}
              disabled={ingestingRag}
              onChange={(e) => setRagTitle(e.target.value)}
              placeholder="Document title"
              className="min-h-[40px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none sm:col-span-5"
            />
            <select
              value={ragSourceType}
              disabled={ingestingRag}
              onChange={(e) => setRagSourceType(e.target.value as RagSourceType)}
              aria-label="Document source type"
              className="min-h-[40px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none sm:col-span-3"
            >
              <option value="document">Document</option>
              <option value="note">Note</option>
              <option value="web_research">Web Research</option>
              <option value="browser_extract">Browser Extract</option>
            </select>
            <select
              value={ragTrustLevel}
              disabled={ingestingRag}
              onChange={(e) => setRagTrustLevel(e.target.value as RagTrustLevel)}
              aria-label="Document trust level"
              className="min-h-[40px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none sm:col-span-4"
            >
              <option value="user_verified">User Verified (Trusted)</option>
              <option value="untrusted_external">Untrusted External (Sanitize)</option>
            </select>
          </div>
          <input
            type="url"
            value={ragSourceUrl}
            disabled={ingestingRag}
            onChange={(e) => setRagSourceUrl(e.target.value)}
            placeholder="Optional source URL (https://...)"
            className="min-h-[38px] w-full rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <textarea
            rows={3}
            value={ragContent}
            disabled={ingestingRag}
            onChange={(e) => setRagContent(e.target.value)}
            placeholder="Paste knowledge text, architecture notes, docs, or external excerpts (automatically chunked & indexed with FTS5 + vector embeddings)..."
            className="w-full rounded-lg border border-slate-700/80 bg-[#0A1312] p-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!ragTitle.trim() || !ragContent.trim() || ingestingRag}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {ingestingRag ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>{ingestingRag ? 'Indexing…' : 'Ingest & Index'}</span>
            </button>
          </div>
        </form>

        {/* Indexed RAG Documents List */}
        {ragDocuments.length === 0 ? (
          <p className="text-xs text-slate-500">
            No indexed documents yet. Saved memories and ingested documents appear here automatically.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#070E0D]">
            {ragDocuments.map((doc) => {
              const isEditingDoc = editingRagId === doc.id;
              const isSavingDoc = savingRagEditId === doc.id;
              const isDeletingDoc = deletingRagId === doc.id;

              return (
                <div key={doc.id} className="px-4 py-3.5">
                  {isEditingDoc ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={editRagTitle}
                          onChange={(e) => setEditRagTitle(e.target.value)}
                          className="min-h-[38px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none sm:col-span-8"
                        />
                        <select
                          value={editRagTrust}
                          onChange={(e) => setEditRagTrust(e.target.value as RagTrustLevel)}
                          className="min-h-[38px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none sm:col-span-4"
                        >
                          <option value="user_verified">User Verified</option>
                          <option value="untrusted_external">Untrusted External</option>
                        </select>
                      </div>
                      <textarea
                        rows={3}
                        value={editRagContent}
                        onChange={(e) => setEditRagContent(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-[#060B0A] p-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingRagId(null)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSavingDoc || !editRagTitle.trim() || !editRagContent.trim()}
                          onClick={() => void handleSaveRagEdit(doc.id)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          {isSavingDoc ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Update Index</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-white">{doc.title}</span>
                          <span className="text-[11px] text-emerald-300">{doc.sourceType}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {doc.chunkCount} chunk(s)
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              doc.trustLevel === 'untrusted_external'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/10 text-emerald-300'
                            }`}
                          >
                            {doc.trustLevel === 'untrusted_external' ? 'Untrusted' : 'Verified'}
                          </span>
                          {doc.injectionFlags.length > 0 && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                              Flagged: {doc.injectionFlags.join(', ')}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                          {doc.contentPreview}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleStartEditRag(doc)}
                          aria-label={`Edit indexed document ${doc.title}`}
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingDoc}
                          onClick={() => void handleDeleteRag(doc.id)}
                          aria-label={`Delete indexed document ${doc.title}`}
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-500 hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-50"
                        >
                          {isDeletingDoc ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* PHASE 3: MASTER BRAIN MULTI-AGENT ORCHESTRATOR */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0A1312] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Layers className="h-4 w-4 text-emerald-400" />
              <span>Master Brain Multi-Agent Orchestrator</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Goal decomposition · Shared Memory + RAG + Knowledge Graph · Conflict audit &amp; safe failure recovery
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {orchestrationRuns.length} run(s)
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!orchGoal.trim() || runningOrchestration) return;
            void onRunOrchestration({
              goal: orchGoal.trim(),
              useGemini: orchUseGemini,
            }).then((run) => {
              if (run) setSelectedOrchId(run.id);
            });
          }}
          className="space-y-3 rounded-xl border border-slate-800/80 bg-[#060B0A] p-4"
        >
          <textarea
            rows={2}
            value={orchGoal}
            disabled={runningOrchestration}
            onChange={(e) => setOrchGoal(e.target.value)}
            placeholder="Describe a complex multi-step goal for Research, Memory, Knowledge Graph, Coding, Solver, and Verification agents..."
            className="w-full rounded-lg border border-slate-700/80 bg-[#0A1312] p-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
              <input
                type="checkbox"
                checked={orchUseGemini}
                onChange={(e) => setOrchUseGemini(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-[#0A1312] accent-emerald-500"
              />
              <span>Use Gemini reasoning when quota is available (auto-recovers locally if offline/rate-limited)</span>
            </label>
            <button
              type="submit"
              disabled={!orchGoal.trim() || runningOrchestration}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {runningOrchestration ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{runningOrchestration ? 'Orchestrating…' : 'Run Multi-Agent Orchestration'}</span>
            </button>
          </div>
        </form>

        {activeOrchRun && (
          <div className="mt-4 space-y-4 rounded-xl border border-slate-800/80 bg-[#070E0D] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">{activeOrchRun.goal}</p>
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  {activeOrchRun.status.toUpperCase()} · {activeOrchRun.durationMs}ms · Shared context: {activeOrchRun.sharedKnowledge.memoryCount} memories · {activeOrchRun.sharedKnowledge.ragCitationCount} RAG · {activeOrchRun.sharedKnowledge.kgEntityCount} KG entities
                  {activeOrchRun.degradedMode ? ' · resilient fallback active' : ''}
                </p>
              </div>
              {activeOrchRun.verification && (
                <span
                  className={`text-xs font-semibold ${
                    activeOrchRun.verification.passed ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  Verification: {activeOrchRun.verification.verdict}
                </span>
              )}
            </div>

            {activeOrchRun.status === 'waiting_for_approval' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200">
                <span>
                  Sensitive step requires human approval before execution.
                </span>
                <button
                  type="button"
                  disabled={runningOrchestration}
                  onClick={() => {
                    const keys = activeOrchRun.subtasks
                      .filter((s) => s.status === 'waiting_for_approval')
                      .map((s) => `${s.stepNumber}:${s.agent}`);
                    void onRunOrchestration({
                      goal: activeOrchRun.goal,
                      useGemini: orchUseGemini,
                      approvedStepKeys: keys.length > 0 ? keys : ['*'],
                    }).then((run) => {
                      if (run) setSelectedOrchId(run.id);
                    });
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Approve &amp; Re-run</span>
                </button>
              </div>
            )}

            <div className="divide-y divide-slate-800/70 rounded-lg border border-slate-800/70 bg-[#060B0A]">
              {activeOrchRun.subtasks.map((st) => (
                <div key={st.id} className="px-3 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-white tabular-nums">
                      Step {st.stepNumber} · {st.agent.toUpperCase()} — {st.title}
                    </span>
                    <span
                      className={`text-[11px] font-medium tabular-nums ${
                        st.status === 'completed'
                          ? 'text-emerald-300'
                          : st.status === 'recovered'
                          ? 'text-cyan-300'
                          : st.status === 'waiting_for_approval'
                          ? 'text-amber-300'
                          : st.status === 'failed'
                          ? 'text-rose-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {st.status}
                      {typeof st.durationMs === 'number' ? ` · ${st.durationMs}ms` : ''}
                    </span>
                  </div>
                  {st.recoveredFromError && (
                    <p className="mt-1 text-[11px] text-cyan-300/90">
                      Recovered ({st.recoveryStrategy}): {st.recoveredFromError}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {activeOrchRun.conflicts.length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-800/60 bg-amber-950/15 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Detected Conflicts ({activeOrchRun.conflicts.length})</span>
                </p>
                <div className="space-y-2 text-xs">
                  {activeOrchRun.conflicts.map((conf) => (
                    <div
                      key={conf.id}
                      className="rounded-lg border border-slate-800/70 bg-[#060B0A] p-2.5"
                    >
                      <p className="font-medium text-white">
                        {conf.topic.toUpperCase()} ({conf.severity} · {conf.resolvedBy})
                      </p>
                      <p className="mt-1 text-[11px] text-slate-300">
                        {conf.sourceA.label}: &ldquo;{conf.sourceA.claim}&rdquo; vs {conf.sourceB.label}: &ldquo;{conf.sourceB.claim}&rdquo;
                      </p>
                      {conf.resolution && (
                        <p className="mt-1 text-[11px] text-emerald-300/90">{conf.resolution}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-slate-800/70 bg-[#060B0A] p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Combined Verified Answer
              </p>
              <MarkdownView content={activeOrchRun.finalAnswer} />
            </div>

            {orchestrationRuns.length > 1 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {orchestrationRuns.slice(0, 5).map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedOrchId(run.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                      run.id === activeOrchRun.id
                        ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200'
                        : 'border-slate-800 bg-[#060B0A] text-slate-400 hover:text-white'
                    }`}
                  >
                    {run.goal.slice(0, 36)} ({run.status})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* PHASE 3: WORKSPACE KNOWLEDGE GRAPH & PROVENANCE EXPLORER */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0A1312] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Network className="h-4 w-4 text-cyan-400" />
              <span>Knowledge Graph &amp; Provenance</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              {kgEntities.length} entities · {kgRelations.length} relationships · Workspace-isolated &amp; duplicate-safe
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={kgSearch}
              onChange={(e) => setKgSearch(e.target.value)}
              placeholder="Search entities or aliases..."
              className="min-h-[38px] w-full rounded-lg border border-slate-700/80 bg-[#060B0A] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {kgLocalError && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-xs text-rose-300">
            {kgLocalError}
          </div>
        )}

        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!kgName.trim() || savingKgEntity) return;
              setKgLocalError(null);
              setSavingKgEntity(true);
              try {
                await onCreateKgEntity({
                  name: kgName.trim(),
                  aliases: kgAliasesInput
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  entityType: kgType,
                  description: kgDescription.trim(),
                  confidence: Math.min(1, Math.max(0.1, Number(kgConfidence) || 0.9)),
                  trustLevel: kgTrust,
                });
                setKgName('');
                setKgAliasesInput('');
                setKgDescription('');
              } catch (err) {
                setKgLocalError(err instanceof Error ? err.message : 'Failed to save entity.');
              } finally {
                setSavingKgEntity(false);
              }
            }}
            className="space-y-3 rounded-xl border border-slate-800/80 bg-[#060B0A] p-4 lg:col-span-7"
          >
            <p className="text-xs font-semibold text-slate-200">Add or Merge Entity</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={kgName}
                onChange={(e) => setKgName(e.target.value)}
                placeholder="Entity name (e.g. VISHWA AI)"
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none sm:col-span-5"
              />
              <input
                type="text"
                value={kgAliasesInput}
                onChange={(e) => setKgAliasesInput(e.target.value)}
                placeholder="Multilingual aliases (comma separated)"
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none sm:col-span-4"
              />
              <select
                value={kgType}
                onChange={(e) => setKgType(e.target.value as KgEntityType)}
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none sm:col-span-3"
              >
                <option value="concept">Concept</option>
                <option value="project">Project</option>
                <option value="technology">Technology</option>
                <option value="person">Person</option>
                <option value="organization">Organization</option>
                <option value="location">Location</option>
                <option value="preference">Preference</option>
                <option value="document">Document</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={kgDescription}
                onChange={(e) => setKgDescription(e.target.value)}
                placeholder="Entity description or verified summary..."
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none sm:col-span-6"
              />
              <select
                value={kgTrust}
                onChange={(e) => setKgTrust(e.target.value as KgTrustLevel)}
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none sm:col-span-3"
              >
                <option value="user_verified">User Verified</option>
                <option value="untrusted_external">External Claim</option>
              </select>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="1"
                value={kgConfidence}
                onChange={(e) => setKgConfidence(e.target.value)}
                aria-label="Entity confidence score"
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white tabular-nums focus:border-cyan-500 focus:outline-none sm:col-span-3"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!kgName.trim() || savingKgEntity}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
              >
                {savingKgEntity ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Save Entity</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!relSourceId || !relTargetId || !relType.trim() || savingRel) return;
              setKgLocalError(null);
              setSavingRel(true);
              try {
                await onCreateKgRelation({
                  sourceEntityId: relSourceId,
                  targetEntityId: relTargetId,
                  relationType: relType.trim(),
                });
                setRelType('uses');
              } catch (err) {
                setKgLocalError(err instanceof Error ? err.message : 'Failed to create relationship.');
              } finally {
                setSavingRel(false);
              }
            }}
            className="space-y-3 rounded-xl border border-slate-800/80 bg-[#060B0A] p-4 lg:col-span-5"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <GitBranch className="h-3.5 w-3.5 text-cyan-400" />
              <span>Link Relationship</span>
            </p>
            <select
              value={relSourceId}
              onChange={(e) => setRelSourceId(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
            >
              <option value="">Select source entity...</option>
              {kgEntities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={relType}
                onChange={(e) => setRelType(e.target.value)}
                placeholder="Relation (e.g. uses, part_of)"
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
              <select
                value={relTargetId}
                onChange={(e) => setRelTargetId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-700/80 bg-[#0A1312] px-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="">Select target entity...</option>
                {kgEntities.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  !relSourceId ||
                  !relTargetId ||
                  relSourceId === relTargetId ||
                  !relType.trim() ||
                  savingRel
                }
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-4 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-50"
              >
                {savingRel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Link Entities</span>
              </button>
            </div>
          </form>
        </div>

        {/* KG Entities List */}
        {filteredKgEntities.length === 0 ? (
          <p className="text-xs text-slate-500">
            No Knowledge Graph entities match yet. Memories and RAG documents automatically populate concepts and relationships here.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#070E0D]">
            {filteredKgEntities.slice(0, 30).map((entity) => {
              const isEditing = editingKgId === entity.id;
              const isSaving = savingKgEditId === entity.id;
              const isDeleting = deletingKgId === entity.id;
              const isInspected = inspectedEntity?.id === entity.id;

              return (
                <div key={entity.id} className="px-4 py-3.5">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={editKgAliases}
                          onChange={(e) => setEditKgAliases(e.target.value)}
                          placeholder="Aliases (comma separated)"
                          className="min-h-[36px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white focus:border-cyan-500 focus:outline-none sm:col-span-8"
                        />
                        <input
                          type="number"
                          step="0.05"
                          min="0.1"
                          max="1"
                          value={editKgConfidence}
                          onChange={(e) => setEditKgConfidence(e.target.value)}
                          className="min-h-[36px] rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-white tabular-nums focus:border-cyan-500 focus:outline-none sm:col-span-4"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editKgDescription}
                        onChange={(e) => setEditKgDescription(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-[#060B0A] p-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingKgId(null)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={async () => {
                            setSavingKgEditId(entity.id);
                            try {
                              await onUpdateKgEntity(entity.id, {
                                description: editKgDescription.trim(),
                                aliases: editKgAliases
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                                confidence: Math.min(
                                  1,
                                  Math.max(0.1, Number(editKgConfidence) || entity.confidence)
                                ),
                              });
                              setEditingKgId(null);
                            } finally {
                              setSavingKgEditId(null);
                            }
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                        >
                          {isSaving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-sm font-medium text-white">{entity.name}</span>
                            <span className="text-cyan-300">{entity.entityType}</span>
                            <span className="text-slate-400 tabular-nums">
                              conf {Math.round(entity.confidence * 100)}% · {entity.provenanceCount} source(s)
                            </span>
                            <span
                              className={
                                entity.trustLevel === 'untrusted_external'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }
                            >
                              {entity.trustLevel === 'untrusted_external' ? 'external claim' : 'verified'}
                            </span>
                          </div>
                          {entity.aliases.length > 0 && (
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Aliases: {entity.aliases.join(' · ')}
                            </p>
                          )}
                          {entity.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-300">
                              {entity.description}
                            </p>
                          )}
                          {entity.primarySourceTitle && (
                            <p className="mt-1 text-[11px] text-slate-500">
                              Provenance: {entity.primarySourceType} — {entity.primarySourceTitle}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              if (isInspected) {
                                setInspectedEntity(null);
                                return;
                              }
                              setLoadingEntityId(entity.id);
                              try {
                                const detail = await onGetKgEntity(entity.id);
                                setInspectedEntity(detail);
                              } finally {
                                setLoadingEntityId(null);
                              }
                            }}
                            aria-label={`Inspect provenance for ${entity.name}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-800 px-2.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
                          >
                            {loadingEntityId === entity.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <BookOpen className="h-3 w-3" />
                            )}
                            <span>{isInspected ? 'Hide' : 'Sources'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKgId(entity.id);
                              setEditKgDescription(entity.description);
                              setEditKgAliases(entity.aliases.join(', '));
                              setEditKgConfidence(String(entity.confidence));
                            }}
                            aria-label={`Edit entity ${entity.name}`}
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={async () => {
                              setDeletingKgId(entity.id);
                              try {
                                await onDeleteKgEntity(entity.id);
                                if (inspectedEntity?.id === entity.id) {
                                  setInspectedEntity(null);
                                }
                              } finally {
                                setDeletingKgId(null);
                              }
                            }}
                            aria-label={`Delete entity ${entity.name}`}
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-slate-500 hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isInspected && inspectedEntity && (
                        <div className="mt-3 space-y-2 rounded-lg border border-slate-800/80 bg-[#060B0A] p-3 text-xs">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                            Where this knowledge came from ({inspectedEntity.provenance.length})
                          </p>
                          {inspectedEntity.provenance.map((prov) => (
                            <div key={prov.id} className="border-t border-slate-800/70 pt-2 text-[11px]">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                                <span className="font-medium">
                                  {prov.sourceType} · {prov.sourceTitle}
                                </span>
                                <span className="text-slate-500 tabular-nums">
                                  {prov.trustLevel} · conf {Math.round(prov.confidence * 100)}%
                                </span>
                              </div>
                              {prov.sourceUrl && (
                                <p className="mt-0.5 truncate text-cyan-400">{prov.sourceUrl}</p>
                              )}
                              {prov.excerpt && (
                                <p className="mt-1 line-clamp-2 text-slate-400">{prov.excerpt}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* KG Relationships List */}
        {kgRelations.length > 0 && (
          <div className="mt-4 divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#070E0D]">
            {kgRelations.slice(0, 20).map((rel) => (
              <div
                key={rel.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-white">{rel.sourceEntityName}</span>
                  <span className="mx-2 text-cyan-300">--[{rel.relationType}]--&gt;</span>
                  <span className="font-medium text-white">{rel.targetEntityName}</span>
                  <span className="ml-2 text-[11px] text-slate-500 tabular-nums">
                    {Math.round(rel.confidence * 100)}% · {rel.sourceType}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteKgRelation(rel.id)}
                  aria-label={`Delete relationship ${rel.relationType}`}
                  className="flex min-h-[30px] min-w-[30px] shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-950/50 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

