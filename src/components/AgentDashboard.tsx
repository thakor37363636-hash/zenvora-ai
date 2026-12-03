import {
  Activity,
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Network,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import type { FirebaseConfigStatus } from '../lib/firebase.ts';
import type {
  ActivepiecesConfigStatus,
  ActivepiecesDispatchResult,
  AgentId,
  AgentRun,
  AutonomousTask,
  IntegrationStatus,
  KgEntity,
  KgEntityDetail,
  KgEntityType,
  KgRelation,
  KgTrustLevel,
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  MemoryReadBackReport,
  ModelProbeResult,
  ModelProviderId,
  ModelProviderStatus,
  OrchestrationRun,
  RagCitation,
  RagDocument,
  RagDocumentDetail,
  RagQueryResponse,
  RagSourceType,
  RagTrustLevel,
  ResearchDeliveryStatus,
  SpecialistAgentId,
  SystemHealth,
  TaskDispatchAgentId,
  WorkspaceBudgetConfig,
  WorkspaceUsageSummary,
  ZenvoraEvolutionAudit,
} from '../shared/types.ts';
import { AgentDetailsScreen } from './AgentDetailsScreen.tsx';
import { AGENT_VISUALS, SPECIALIST_AGENTS } from './AgentMeta.ts';
import { GlassCard3D } from './GlassCard3D.tsx';
import { HolographicOrb3D } from './HolographicOrb3D.tsx';
import { MarkdownView } from './MarkdownView.tsx';
import { VisualReviewPanel } from './VisualReviewPanel.tsx';

interface AgentDashboardProps {
  t: TranslationBundle;
  language: LanguageCode;
  activeAgent: SpecialistAgentId;
  viewMode: 'fleet' | 'details';
  returnTab: 'home' | 'agents';
  health: SystemHealth | null;
  onSelectAgent: (agentId: SpecialistAgentId) => void;
  onOpenAgentDetails: (agentId: SpecialistAgentId) => void;
  onBackFromDetails: () => void;
  onShowFleet: () => void;
  onOpenAgentInChat: (agentId: AgentId, draftPrompt?: string) => void;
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
    agent?: TaskDispatchAgentId;
    dispatchToActivepieces?: boolean;
    captureScreenshot: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
  }) => Promise<AutonomousTask | null>;
  onDispatchTask?: (
    task: AutonomousTask,
    options?: { testMode?: boolean }
  ) => Promise<ActivepiecesDispatchResult | null>;
  onSendActivepiecesSample?: (payload: {
    agent: TaskDispatchAgentId;
    instruction?: string;
  }) => Promise<ActivepiecesDispatchResult | null>;
  activepiecesStatus?: ActivepiecesConfigStatus | null;
  onPauseTask?: (taskId: string) => Promise<void>;
  onResumeTask?: (taskId: string) => Promise<void>;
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
  workspaceUsage?: WorkspaceUsageSummary | null;
  workspaceBudget?: WorkspaceBudgetConfig | null;
  onUpdateBudget?: (payload: { dailyCallLimit?: number; dailyCostLimitUsd?: number }) => Promise<void>;
  onSaveOpenRouterKey?: (apiKey: string) => Promise<void>;
  onClearOpenRouterKey?: () => Promise<void>;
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
  onRefreshWorkspace?: () => Promise<void> | void;
}

export function AgentDashboard({
  t,
  language,
  activeAgent,
  viewMode,
  returnTab,
  health,
  onSelectAgent,
  onOpenAgentDetails,
  onBackFromDetails,
  onShowFleet,
  onOpenAgentInChat,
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
  onDispatchTask,
  onSendActivepiecesSample,
  activepiecesStatus,
  onPauseTask,
  onResumeTask,
  onCancelTask,
  onApproveTask,
  onRejectTask,
  onCloseBrowserSession,
  onSaveMemory,
  onUpdateMemory,
  onDeleteMemory,
  ragDocuments,
  modelProviders,
  workspaceUsage,
  workspaceBudget,
  onUpdateBudget,
  onSaveOpenRouterKey,
  onClearOpenRouterKey,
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
  onRefreshWorkspace,
}: AgentDashboardProps) {
  const [prompt, setPrompt] = useState('');
  const [latestRun, setLatestRun] = useState<AgentRun | null>(null);
  const [showSpecialistMatrix, setShowSpecialistMatrix] = useState(true);

  const [taskInstruction, setTaskInstruction] = useState('');
  const [taskAgent, setTaskAgent] = useState<TaskDispatchAgentId>('research');
  const [dispatchToActivepieces, setDispatchToActivepieces] = useState(true);
  const [captureScreenshot, setCaptureScreenshot] = useState(true);
  const [allowedDomainsInput, setAllowedDomainsInput] = useState('');
  const [blockedDomainsInput, setBlockedDomainsInput] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [dispatchingTaskId, setDispatchingTaskId] = useState<string | null>(null);
  const [sendingSample, setSendingSample] = useState(false);
  const [lastSampleResult, setLastSampleResult] = useState<ActivepiecesDispatchResult | null>(null);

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

  const [budgetCallInput, setBudgetCallInput] = useState<string | null>(null);
  const [budgetCostInput, setBudgetCostInput] = useState<string | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [openRouterKeyInput, setOpenRouterKeyInput] = useState('');
  const [savingOpenRouterKey, setSavingOpenRouterKey] = useState(false);
  const [clearingOpenRouterKey, setClearingOpenRouterKey] = useState(false);
  const [openRouterKeyError, setOpenRouterKeyError] = useState<string | null>(null);
  const [researchWebhookInput, setResearchWebhookInput] = useState('');
  const [sendingResearchHandoff, setSendingResearchHandoff] = useState(false);
  const [researchHandoffError, setResearchHandoffError] = useState<string | null>(null);
  const [researchDeliveriesByRun, setResearchDeliveriesByRun] = useState<
    Record<string, ResearchDeliveryStatus[]>
  >({});
  const [copiedResearchState, setCopiedResearchState] = useState<'report' | 'json' | null>(null);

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

  // Master Directive v2.0: Live Model Probe & Infrastructure Evolution Audit state
  const [probingProvider, setProbingProvider] = useState<ModelProviderId | null>(null);
  const [probeResultsByProvider, setProbeResultsByProvider] = useState<
    Partial<Record<ModelProviderId, ModelProbeResult>>
  >({});
  const [evolutionAudit, setEvolutionAudit] = useState<ZenvoraEvolutionAudit | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditTab, setAuditTab] = useState<'roadmap' | 'models' | 'fleet'>('roadmap');

  const handleLoadEvolutionAudit = async () => {
    if (loadingAudit) return;
    setLoadingAudit(true);
    setAuditError(null);
    try {
      const res = await api.getEvolutionAudit();
      setEvolutionAudit(res.audit);
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : 'Failed to load ZENVORA Evolution v2.0 audit.'
      );
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleProbeProvider = async (provider: ModelProviderId) => {
    if (probingProvider) return;
    setProbingProvider(provider);
    setAuditError(null);
    try {
      const res = await api.probeModelProvider(provider);
      setProbeResultsByProvider((prev) => ({ ...prev, [provider]: res.probe }));
      setEvolutionAudit(res.audit);
      await onRefreshRagAndModels();
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : `Failed to probe ${provider} connectivity.`
      );
    } finally {
      setProbingProvider(null);
    }
  };

  const statusTone = (status: IntegrationStatus) => {
    switch (status) {
      case 'VERIFIED':
        return 'text-emerald-300';
      case 'CONFIGURED':
      case 'TESTING':
        return 'text-cyan-300';
      case 'WAITING_FOR_ACCESS':
      case 'PLANNED':
      case 'DISCOVERED':
        return 'text-amber-300';
      case 'FAILED':
      default:
        return 'text-rose-300';
    }
  };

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

  const handleCardOpen = (agentId: SpecialistAgentId) => {
    onSelectAgent(agentId);
    onOpenAgentDetails(agentId);
  };

  if (viewMode === 'details') {
    return (
      <AgentDetailsScreen
        t={t}
        language={language}
        agentId={activeAgent}
        returnTab={returnTab}
        health={health}
        agentRuns={agentRuns}
        runningAgent={runningAgent}
        runningOrchestration={runningOrchestration}
        error={error}
        onBack={onBackFromDetails}
        onShowFleet={onShowFleet}
        onRunAgent={onRunAgent}
        onOpenInMasterBrainChat={onOpenAgentInChat}
        onRunMasterBrainOrchestration={(payload) => onRunOrchestration(payload)}
        onSaveMemory={onSaveMemory}
        onRefreshWorkspace={onRefreshWorkspace}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-3.5 py-5 sm:px-6 lg:py-8">
      <GlassCard3D
        tone="prism"
        glowHex={visual.glowHex}
        interactive={false}
        className="flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white sm:text-3xl font-display">
            {t.agentDashboard.title}
          </h1>
          <p className="text-sm text-slate-300">{t.agentDashboard.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-center shrink-0">
          <div className="h-16 w-16 rounded-full border border-emerald-500/35 bg-[#030608]">
            <HolographicOrb3D
              state={runningAgent || runningOrchestration || taskActionLoading ? 'thinking' : 'idle'}
              interactive={false}
              compact
              className="h-full w-full"
              label="ZENVORA Agent Fleet 3D Core"
            />
          </div>
          <div className="text-xs">
            <p className="font-semibold text-white">
              {runningAgent || runningOrchestration || taskActionLoading
                ? 'Active Neural Execution'
                : '21 Specialists + Master Brain'}
            </p>
            <p className="text-slate-400 tabular-nums">
              {agentRuns.length} runs · {tasks.length} tasks
            </p>
          </div>
        </div>
      </GlassCard3D>

      {/* ZENVORA 21 Specialist Agents 3D Glass Card Selector */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wider text-emerald-300 tabular-nums">
            21 SPECIALIST AGENT 3D CARDS · ACTIVE: {info.name.toUpperCase()}
          </p>
          <button
            type="button"
            onClick={() => setShowSpecialistMatrix((prev) => !prev)}
            className="min-h-[38px] rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
          >
            {showSpecialistMatrix ? 'Compact Strip' : 'Show All 21 3D Cards'}
          </button>
        </div>

        {showSpecialistMatrix ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SPECIALIST_AGENTS.map((agentId, index) => {
              const itemVisual = AGENT_VISUALS[agentId];
              const ItemIcon = itemVisual.icon;
              const active = activeAgent === agentId;
              const agentInfo = t.agents[agentId];
              return (
                <GlassCard3D
                  key={agentId}
                  as="button"
                  type="button"
                  tone="prism"
                  glowHex={itemVisual.glowHex}
                  active={active}
                  dataAgentId={agentId}
                  onClick={() => handleCardOpen(agentId)}
                  className="flex min-h-[104px] items-start gap-3.5 rounded-2xl p-4 text-left"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${itemVisual.accentSurface} ${itemVisual.accentBorder} shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]`}
                  >
                    <ItemIcon className={`h-5 w-5 ${itemVisual.accentText}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {agentInfo.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                        #{String(index + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <p className={`mt-0.5 truncate text-xs font-medium ${itemVisual.accentText}`}>
                      {agentInfo.role}
                    </p>
                    <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                      {agentInfo.description}
                    </p>
                  </div>
                </GlassCard3D>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {SPECIALIST_AGENTS.map((agentId) => {
              const itemVisual = AGENT_VISUALS[agentId];
              const ItemIcon = itemVisual.icon;
              const active = activeAgent === agentId;
              return (
                <button
                  key={agentId}
                  type="button"
                  data-agent-card={agentId}
                  onClick={() => handleCardOpen(agentId)}
                  className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? `${itemVisual.accentSurface} ${itemVisual.accentBorder} text-white shadow-[0_0_20px_-8px_rgba(16,185,129,0.55)]`
                      : 'border-slate-800/90 bg-[#050B0B] text-slate-300 hover:border-sky-500/40 hover:text-white'
                  }`}
                >
                  <ItemIcon className={`h-4 w-4 ${active ? itemVisual.accentText : 'text-slate-400'}`} />
                  <span>{t.agents[agentId].name}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Specialist Agent Runner */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <GlassCard3D
          tone="prism"
          glowHex={visual.glowHex}
          interactive={false}
          className="rounded-2xl p-5 sm:p-6 lg:col-span-5"
        >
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
              className="w-full rounded-xl border border-slate-700/80 bg-[#040809] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPrompt(info.samplePrompt)}
                className="min-h-[42px] rounded-lg border border-slate-800 px-3 text-xs text-slate-300 hover:border-slate-700 hover:text-white"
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
        </GlassCard3D>

        {/* Agent Output Panel */}
        <GlassCard3D
          tone="prism"
          glowHex="#38BDF8"
          interactive={false}
          className="flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-7"
        >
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
              <div className="space-y-3 py-8 text-xs text-emerald-300">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.agentDashboard.running}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-900 zenvora-progress-shimmer" />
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

                {(displayedRun.agentId === 'research' || displayedRun.structuredReport) && (
                  <div className="rounded-xl border border-emerald-900/60 bg-[#071110] p-3.5 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-emerald-200">
                          RESEARCH-001 Report &amp; Master Brain Handoff
                        </p>
                        {displayedRun.structuredReport && (
                          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            Verified facts: {displayedRun.structuredReport.verifiedFacts.length} · Assumptions/Warnings: {displayedRun.structuredReport.assumptions.length} · Focus: {displayedRun.structuredReport.focusAreas.slice(0, 2).join(', ')}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(displayedRun.output).then(() => {
                              setCopiedResearchState('report');
                              setTimeout(() => setCopiedResearchState(null), 1800);
                            });
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-[#060B0A] px-2.5 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                        >
                          {copiedResearchState === 'report' ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedResearchState === 'report' ? 'Copied' : 'Copy Report'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const payload = JSON.stringify(
                              {
                                schemaVersion: 'zenvora-research-001-v1',
                                agentId: 'RESEARCH-001',
                                runId: displayedRun.id,
                                language: displayedRun.language,
                                structuredReport: displayedRun.structuredReport ?? null,
                                verification: displayedRun.verification ?? null,
                                sources: displayedRun.sources ?? [],
                              },
                              null,
                              2
                            );
                            void navigator.clipboard.writeText(payload).then(() => {
                              setCopiedResearchState('json');
                              setTimeout(() => setCopiedResearchState(null), 1800);
                            });
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-[#060B0A] px-2.5 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                        >
                          {copiedResearchState === 'json' ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedResearchState === 'json' ? 'Copied JSON' : 'Copy JSON'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="url"
                        value={researchWebhookInput}
                        onChange={(e) => setResearchWebhookInput(e.target.value)}
                        placeholder="Optional webhook URL for RESEARCH-001 delivery (https://...)"
                        className="min-h-[36px] flex-1 rounded-lg border border-slate-800 bg-[#060B0A] px-3 text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={sendingResearchHandoff}
                        onClick={async () => {
                          setSendingResearchHandoff(true);
                          setResearchHandoffError(null);
                          try {
                            const res = await api.deliverResearchReport({
                              runId: displayedRun.id,
                              language,
                              saveToMasterBrain: true,
                              dispatchActivepieces: Boolean(activepiecesStatus?.configured),
                              webhookUrl: researchWebhookInput.trim() || undefined,
                            });
                            setResearchDeliveriesByRun((prev) => ({
                              ...prev,
                              [displayedRun.id]: res.handoff.deliveries,
                            }));
                            if (
                              res.handoff.deliveries.some(
                                (d) => d.channel === 'master_brain_memory' && d.delivered
                              )
                            ) {
                              await onRefreshMemories();
                            }
                          } catch (err) {
                            setResearchHandoffError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to deliver RESEARCH-001 report.'
                            );
                          } finally {
                            setSendingResearchHandoff(false);
                          }
                        }}
                        className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {sendingResearchHandoff ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {sendingResearchHandoff ? 'Sending…' : 'Send to Master Brain'}
                        </span>
                      </button>
                    </div>

                    {researchHandoffError && (
                      <p className="text-[11px] text-rose-300">{researchHandoffError}</p>
                    )}

                    {(researchDeliveriesByRun[displayedRun.id] ?? []).length > 0 && (
                      <div className="space-y-1 rounded-lg border border-slate-800/80 bg-[#060B0A] p-2.5 text-[11px]">
                        {(researchDeliveriesByRun[displayedRun.id] ?? []).map((del, idx) => (
                          <div key={idx} className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                del.delivered ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              [{del.channel}] {del.delivered ? 'DELIVERED' : 'NOT DELIVERED'}
                            </span>
                            <span className="text-slate-300">{del.message}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {displayedRun.browserActions && displayedRun.browserActions.length > 0 && (() => {
                  const confirmedCount = displayedRun.browserActions.filter(
                    (a) => a.status === 'completed'
                  ).length;
                  const unconfirmedCount = displayedRun.browserActions.length - confirmedCount;
                  return (
                    <div className="rounded-xl border border-cyan-900/60 bg-cyan-950/20 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-cyan-200">
                          BROWSER-010 · {t.taskCenter.browserActionsTitle} ({displayedRun.browserActions.length})
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                          <span className="text-emerald-300">
                            Confirmed: {confirmedCount}
                          </span>
                          {unconfirmedCount > 0 && (
                            <span className="text-amber-300">
                              Not Executed / Pending: {unconfirmedCount}
                            </span>
                          )}
                        </div>
                      </div>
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
                            <span
                              className={`text-[11px] font-semibold uppercase ${
                                act.status === 'completed'
                                  ? 'text-emerald-300'
                                  : act.status === 'waiting_for_approval'
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {act.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {displayedRun.agentId === 'innovation' && (
                  <div className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-amber-200">
                          INNOVATE-009 · Evidence-Grounded Technology Evaluation
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Covers Technology, Evidence, Feasibility, Cost, Limitations &amp; Roadmap without claiming unverified implementations.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(displayedRun.output).then(() => {
                            setCopiedResearchState('report');
                            setTimeout(() => setCopiedResearchState(null), 1800);
                          });
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-[#060B0A] px-2.5 text-[11px] font-medium text-slate-200 hover:border-amber-500/60"
                      >
                        {copiedResearchState === 'report' ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedResearchState === 'report' ? 'Copied' : 'Copy Roadmap'}</span>
                      </button>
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
        </GlassCard3D>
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
            agent: taskAgent,
            dispatchToActivepieces,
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
          <section className="zenvora-holo-panel rounded-2xl p-5 sm:p-6 space-y-5 border-sky-500/25">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                  <Globe className="h-5 w-5 text-cyan-300" />
                  <span>{t.taskCenter.title}</span>
                </h2>
                <p className="mt-1 text-xs text-slate-400">{t.taskCenter.subtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-medium ${
                    activepiecesStatus?.configured
                      ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                      : 'border-slate-700/80 bg-[#060B0A] text-slate-300'
                  }`}
                >
                  <Network className="h-3.5 w-3.5" />
                  <span>
                    {activepiecesStatus?.configured
                      ? `${t.taskCenter.activepiecesReady}${
                          activepiecesStatus.host ? ` · ${activepiecesStatus.host}` : ''
                        }`
                      : t.taskCenter.activepiecesUnconfigured}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void onCloseBrowserSession()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:border-cyan-600/50 hover:text-white shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t.taskCenter.closeSession}</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleLaunchTask} className="space-y-3">
              <textarea
                rows={2}
                value={taskInstruction}
                onChange={(e) => setTaskInstruction(e.target.value)}
                placeholder={t.taskCenter.instructionPlaceholder}
                className="w-full rounded-xl border border-slate-700/80 bg-[#060B0A] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="task-dispatch-agent"
                    className="mb-1 block text-[11px] font-medium text-slate-300"
                  >
                    {t.taskCenter.agentLabel}
                  </label>
                  <select
                    id="task-dispatch-agent"
                    value={taskAgent}
                    onChange={(e) => {
                      const nextAgent = e.target.value as TaskDispatchAgentId;
                      setTaskAgent(nextAgent);
                      if (nextAgent === 'research' || nextAgent === 'video') {
                        setDispatchToActivepieces(true);
                      }
                    }}
                    className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="research">{t.agents.research.name} (research)</option>
                    <option value="video">{t.taskCenter.videoAgentOption}</option>
                    <option value="master">{t.agents.master.name} (master)</option>
                    {SPECIALIST_AGENTS.filter((id) => id !== 'research').map((id) => (
                      <option key={id} value={id}>
                        {t.agents[id].name} ({id})
                      </option>
                    ))}
                  </select>
                </div>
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
                <div className="flex flex-wrap items-center gap-4">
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
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={dispatchToActivepieces}
                      onChange={(e) => setDispatchToActivepieces(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-[#060B0A] accent-emerald-500"
                    />
                    <Network className="h-3.5 w-3.5 text-emerald-300" />
                    <span>{t.taskCenter.dispatchActivepiecesLabel}</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onSendActivepiecesSample && (
                    <button
                      type="button"
                      disabled={taskActionLoading || sendingSample}
                      onClick={() => {
                        setSendingSample(true);
                        void onSendActivepiecesSample({
                          agent: taskAgent,
                          instruction: taskInstruction,
                        })
                          .then((res) => {
                            if (res) setLastSampleResult(res);
                          })
                          .finally(() => setSendingSample(false));
                      }}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-50"
                    >
                      {sendingSample ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Network className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {sendingSample
                          ? t.taskCenter.sendingSampleTest
                          : t.taskCenter.sendSampleTest}
                      </span>
                    </button>
                  )}
                  {activeTask && isActiveRunning && onPauseTask && (
                    <button
                      type="button"
                      disabled={taskActionLoading}
                      onClick={() => void onPauseTask(activeTask.task_id)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/60 bg-amber-950/45 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-900/60 disabled:opacity-50"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>{t.taskCenter.pauseTask}</span>
                    </button>
                  )}
                  {activeTask && activeTask.status === 'paused' && onResumeTask && (
                    <button
                      type="button"
                      disabled={taskActionLoading}
                      onClick={() => void onResumeTask(activeTask.task_id)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{t.taskCenter.resumeTask}</span>
                    </button>
                  )}
                  {activeTask && (isActiveRunning || activeTask.status === 'paused') && (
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
              {lastSampleResult && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    lastSampleResult.ok
                      ? 'border-emerald-700/60 bg-emerald-950/25 text-emerald-200'
                      : 'border-amber-700/60 bg-amber-950/25 text-amber-200'
                  }`}
                >
                  <p className="font-medium">{lastSampleResult.message}</p>
                  <p className="mt-0.5 text-[11px] opacity-80">
                    mode: {lastSampleResult.testMode ? '/test (sample)' : 'live'} · task_id:{' '}
                    {lastSampleResult.task_id} · agent: {lastSampleResult.agent} · language:{' '}
                    {lastSampleResult.language}
                    {lastSampleResult.httpStatus ? ` · HTTP ${lastSampleResult.httpStatus}` : ''}
                  </p>
                </div>
              )}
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
                          {(() => {
                            const completedCount = activeTask.execution_steps.filter(
                              (s) => s.status === 'completed'
                            ).length;
                            const failedCount = activeTask.execution_steps.filter(
                              (s) => s.status === 'failed'
                            ).length;
                            return (
                              <>
                                ID: {activeTask.task_id} · Agent: {activeTask.agent} ·{' '}
                                {t.languages[activeTask.language]} · {completedCount}/
                                {activeTask.execution_steps.length} completed
                                {failedCount > 0 ? ` · ${failedCount} failed` : ''} · Updated{' '}
                                {new Date(activeTask.updated_at).toLocaleTimeString()}
                              </>
                            );
                          })()}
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
                      <div className="flex flex-wrap items-center gap-2">
                        {onDispatchTask && (
                          <>
                            <button
                              type="button"
                              disabled={taskActionLoading || dispatchingTaskId === activeTask.task_id}
                              onClick={() => {
                                setDispatchingTaskId(activeTask.task_id);
                                void onDispatchTask(activeTask, { testMode: true }).finally(() =>
                                  setDispatchingTaskId(null)
                                );
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-cyan-700/60 bg-cyan-950/40 px-2.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-50"
                            >
                              <Network className="h-3 w-3" />
                              <span>{t.taskCenter.sendSampleTest}</span>
                            </button>
                            <button
                              type="button"
                              disabled={taskActionLoading || dispatchingTaskId === activeTask.task_id}
                              onClick={() => {
                                setDispatchingTaskId(activeTask.task_id);
                                void onDispatchTask(activeTask).finally(() =>
                                  setDispatchingTaskId(null)
                                );
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-950/40 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-50"
                            >
                              {dispatchingTaskId === activeTask.task_id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Network className="h-3 w-3" />
                              )}
                              <span>
                                {dispatchingTaskId === activeTask.task_id
                                  ? t.taskCenter.dispatching
                                  : t.taskCenter.dispatchNow}
                              </span>
                            </button>
                          </>
                        )}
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
                    </div>

                    {activeTask.activepiecesDispatch && (
                      <div
                        className={`rounded-xl border p-3 text-xs ${
                          activeTask.activepiecesDispatch.ok
                            ? 'border-emerald-700/60 bg-emerald-950/25 text-emerald-200'
                            : 'border-amber-700/60 bg-amber-950/25 text-amber-200'
                        }`}
                      >
                        <p className="font-medium">{activeTask.activepiecesDispatch.message}</p>
                        <p className="mt-0.5 text-[11px] opacity-80">
                          task_id: {activeTask.activepiecesDispatch.task_id} · agent:{' '}
                          {activeTask.activepiecesDispatch.agent} · language:{' '}
                          {activeTask.activepiecesDispatch.language}
                          {activeTask.activepiecesDispatch.httpStatus
                            ? ` · HTTP ${activeTask.activepiecesDispatch.httpStatus}`
                            : ''}
                        </p>
                      </div>
                    )}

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

      {/* SIMA 2 Closed-Loop Visual Action Agent & Screenshot Review */}
      <VisualReviewPanel
        language={language}
        health={health}
        initialRun={agentRuns.find((r) => r.agentId === 'browser') ?? null}
        onMissionComplete={onRefreshWorkspace}
      />

      {/* Real Persistent SQLite + Optional Cloud Firestore Memory Vault */}
      <section className="zenvora-holo-panel-subtle rounded-2xl p-5 sm:p-6 space-y-5">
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
      <section className="zenvora-holo-panel-subtle rounded-2xl p-5 sm:p-6 space-y-5 border-emerald-500/25">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
              <BookOpen className="h-5 w-5 text-emerald-400" />
              <span>Knowledge &amp; RAG Index</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              SQLite FTS5 unicode61 + 128D FNV-1a Feature-Hash Search (0 LLM cost) ·{' '}
              {ragDocuments.length} indexed document(s) · Workspace: {workspaceId}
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
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {modelProviders.map((prov) => {
                const lastProbe = probeResultsByProvider[prov.provider];
                const isProbing = probingProvider === prov.provider;
                return (
                  <div
                    key={prov.provider}
                    className="rounded-xl border border-slate-800/80 bg-[#060B0A] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200 uppercase">
                        <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{prov.provider}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-semibold uppercase ${
                            prov.verified
                              ? 'text-emerald-300'
                              : prov.inCooldown
                              ? 'text-amber-300'
                              : prov.configured
                              ? 'text-cyan-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {prov.verified
                            ? 'VERIFIED'
                            : prov.inCooldown
                            ? 'COOLDOWN'
                            : prov.configured
                            ? 'CONFIGURED'
                            : 'NOT SET'}
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(probingProvider)}
                          onClick={() => void handleProbeProvider(prov.provider)}
                          className="inline-flex min-h-[24px] items-center gap-1 rounded border border-slate-700/80 px-2 text-[10px] font-medium text-slate-300 hover:border-emerald-500/60 hover:text-white disabled:opacity-50"
                        >
                          {isProbing ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <Activity className="h-2.5 w-2.5" />
                          )}
                          <span>Probe</span>
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-400" title={prov.activeModel}>
                      {prov.activeModel}
                    </p>
                    {lastProbe ? (
                      <p
                        className={`mt-0.5 truncate text-[10px] tabular-nums ${statusTone(
                          lastProbe.status
                        )}`}
                        title={lastProbe.message}
                      >
                        {lastProbe.status} · {lastProbe.latencyMs}ms · {lastProbe.message}
                      </p>
                    ) : (
                      prov.note && (
                        <p className="mt-0.5 truncate text-[10px] text-slate-500" title={prov.note}>
                          {prov.note}
                        </p>
                      )
                    )}
                    <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                      Calls: {prov.totalCalls} · Cache: {prov.cacheHits} · Err: {prov.errorCount ?? 0}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                      Avg: {prov.avgLatencyMs ?? 0}ms · Est: ${(prov.estimatedCostUsd ?? 0).toFixed(4)}
                    </p>
                  </div>
                );
              })}
            </div>

            {onSaveOpenRouterKey && (() => {
              const openRouterProvider = modelProviders.find((p) => p.provider === 'openrouter');
              const isSessionConfigured = openRouterProvider?.keySource === 'session';
              const isConfigured = Boolean(openRouterProvider?.configured);

              return (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (savingOpenRouterKey || clearingOpenRouterKey) return;
                    const trimmed = openRouterKeyInput.trim();
                    if (!trimmed) {
                      setOpenRouterKeyError('Enter your free OpenRouter API key before saving.');
                      return;
                    }
                    setOpenRouterKeyError(null);
                    setSavingOpenRouterKey(true);
                    try {
                      await onSaveOpenRouterKey(trimmed);
                      setOpenRouterKeyInput('');
                    } catch (err) {
                      setOpenRouterKeyError(
                        err instanceof Error ? err.message : 'Failed to save OpenRouter API key.'
                      );
                    } finally {
                      setSavingOpenRouterKey(false);
                    }
                  }}
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-800/80 bg-[#060B0A] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="openrouter-api-key-input"
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-200"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      <span>OpenRouter Free Key (openrouter/free)</span>
                    </label>
                    <span className="text-[11px] text-slate-400">
                      {isSessionConfigured
                        ? 'Session key configured · masked in storage'
                        : isConfigured
                        ? 'Server environment key active'
                        : 'No key set · zero-cost local fallback active'}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      id="openrouter-api-key-input"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={openRouterKeyInput}
                      onChange={(e) => {
                        setOpenRouterKeyInput(e.target.value);
                        if (openRouterKeyError) setOpenRouterKeyError(null);
                      }}
                      placeholder={
                        isConfigured
                          ? 'Enter a new free OpenRouter API key to replace active session key...'
                          : 'Paste free OpenRouter API key (sk-or-v1-...)'
                      }
                      className="min-h-[38px] flex-1 rounded-lg border border-slate-800 bg-[#0B1211] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="submit"
                        disabled={savingOpenRouterKey || clearingOpenRouterKey || !openRouterKeyInput.trim()}
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {savingOpenRouterKey ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>Save</span>
                      </button>
                      {isSessionConfigured && onClearOpenRouterKey && (
                        <button
                          type="button"
                          disabled={savingOpenRouterKey || clearingOpenRouterKey}
                          onClick={async () => {
                            setOpenRouterKeyError(null);
                            setClearingOpenRouterKey(true);
                            try {
                              await onClearOpenRouterKey();
                              setOpenRouterKeyInput('');
                            } catch (err) {
                              setOpenRouterKeyError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to clear OpenRouter API key.'
                              );
                            } finally {
                              setClearingOpenRouterKey(false);
                            }
                          }}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-300 hover:border-rose-500/50 hover:text-rose-200 disabled:opacity-50"
                        >
                          {clearingOpenRouterKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <X className="h-3.5 w-3.5" />
                          )}
                          <span>Clear</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {openRouterKeyError ? (
                    <p className="text-[11px] text-rose-300">{openRouterKeyError}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Stored securely in server memory for your active workspace session only, never exposed in previews, with $0 local fallback active whenever unset.
                    </p>
                  )}
                </form>
              );
            })()}

            {(workspaceUsage || workspaceBudget) && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!onUpdateBudget || savingBudget) return;
                  const parsedCalls = Number(
                    budgetCallInput ?? workspaceBudget?.dailyCallLimit ?? workspaceUsage?.dailyCallLimit ?? 50
                  );
                  const parsedCost = Number(
                    budgetCostInput ?? workspaceBudget?.dailyCostLimitUsd ?? workspaceUsage?.dailyCostLimitUsd ?? 0.25
                  );
                  if (!Number.isFinite(parsedCalls) || !Number.isFinite(parsedCost)) return;
                  setSavingBudget(true);
                  try {
                    await onUpdateBudget({
                      dailyCallLimit: parsedCalls,
                      dailyCostLimitUsd: parsedCost,
                    });
                    setBudgetCallInput(null);
                    setBudgetCostInput(null);
                  } finally {
                    setSavingBudget(false);
                  }
                }}
                className="flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-[#060B0A] p-3.5 text-xs lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-200">
                    Daily Budget &amp; Zero-Cost Guard
                    {workspaceUsage?.budgetExceeded ? (
                      <span className="ml-2 text-amber-300">(Budget Guard Active — Local Only)</span>
                    ) : null}
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Today: {workspaceUsage?.llmCallsToday ?? 0}/
                    {workspaceUsage?.dailyCallLimit ?? workspaceBudget?.dailyCallLimit ?? 50} LLM calls ·{' '}
                    {(workspaceUsage?.localCallsToday ?? 0) + (workspaceUsage?.cacheHitsToday ?? 0)} local/cached ($0) ·{' '}
                    Est. ${(workspaceUsage?.estimatedCostUsdToday ?? 0).toFixed(4)} / $
                    {(workspaceUsage?.dailyCostLimitUsd ?? workspaceBudget?.dailyCostLimitUsd ?? 0.25).toFixed(2)}
                  </p>
                </div>
                {onUpdateBudget && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>Calls/day</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        aria-label="Daily LLM call limit"
                        value={
                          budgetCallInput ??
                          String(workspaceBudget?.dailyCallLimit ?? workspaceUsage?.dailyCallLimit ?? 50)
                        }
                        onChange={(e) => setBudgetCallInput(e.target.value)}
                        className="min-h-[34px] w-20 rounded-lg border border-slate-700/80 bg-[#0A1312] px-2 text-xs text-white tabular-nums focus:border-emerald-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>USD/day</span>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={0.05}
                        aria-label="Daily LLM cost limit USD"
                        value={
                          budgetCostInput ??
                          String(
                            workspaceBudget?.dailyCostLimitUsd ?? workspaceUsage?.dailyCostLimitUsd ?? 0.25
                          )
                        }
                        onChange={(e) => setBudgetCostInput(e.target.value)}
                        className="min-h-[34px] w-20 rounded-lg border border-slate-700/80 bg-[#0A1312] px-2 text-xs text-white tabular-nums focus:border-emerald-500 focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingBudget}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-50"
                    >
                      {savingBudget ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      <span>Save Budget</span>
                    </button>
                  </div>
                )}
              </form>
            )}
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
      <section className="zenvora-holo-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Layers className="h-4 w-4 text-emerald-400" />
              <span>ZENVORA Universal Master Brain Orchestrator</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              7-Stage Loop (UNDERSTAND → ANALYZE → RESEARCH → PLAN → EXECUTE → VERIFY → IMPROVE) · 21 Specialists · Shared Memory + RAG + KG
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
            placeholder="Describe a complex multi-step goal for any of ZENVORA AI's 21 specialist agents (Research, Coding, Data, Video, Voice, Security, Finance, Testing, Strategy, Verification...)..."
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

            {activeOrchRun.workflowStages && activeOrchRun.workflowStages.length > 0 && (
              <div className="space-y-2 rounded-lg border border-emerald-900/50 bg-[#060B0A] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Master Brain 7-Stage Pipeline
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {activeOrchRun.workflowStages.map((stage) => (
                    <div
                      key={stage.stage}
                      className="rounded-lg border border-slate-800/80 bg-[#08100F] p-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{stage.label}</span>
                        <span
                          className={`font-medium uppercase ${
                            stage.status === 'completed'
                              ? 'text-emerald-300'
                              : stage.status === 'attention'
                              ? 'text-amber-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {stage.status}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-slate-400" title={stage.detail}>
                        {stage.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeOrchRun.improvementReport && (
              <div className="space-y-2 rounded-lg border border-cyan-900/50 bg-cyan-950/15 p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                  Continuous Improvement Loop (IMPROVE)
                </p>
                {activeOrchRun.improvementReport.mistakesAnalyzed.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium text-rose-300">Mistakes &amp; Risks Checked</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                      {activeOrchRun.improvementReport.mistakesAnalyzed.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeOrchRun.improvementReport.weaknessesIdentified.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium text-amber-300">Weaknesses Identified</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                      {activeOrchRun.improvementReport.weaknessesIdentified.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeOrchRun.improvementReport.suggestedImprovements.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium text-emerald-300">Suggested Improvements</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                      {activeOrchRun.improvementReport.suggestedImprovements.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeOrchRun.improvementReport.preDeployChecks.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium text-cyan-200">Pre-Deploy Verification Checks</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                      {activeOrchRun.improvementReport.preDeployChecks.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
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
      <section className="zenvora-holo-panel-subtle rounded-2xl p-5 sm:p-6">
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

      {/* ZENVORA AUTONOMOUS EVOLUTION & INTEGRATION ENGINE (MASTER DIRECTIVE v2.0) */}
      <section className="zenvora-holo-panel rounded-2xl p-5 sm:p-6 space-y-5 border-purple-500/30">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" />
              <span>ZENVORA Autonomous Evolution &amp; Integration Engine (v2.0)</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              Live Infrastructure Audit · 22-Agent Fleet (Master + 21 Specialists) · 10-Criteria Model Matrix · Integration Roadmap
            </p>
          </div>
          <button
            type="button"
            disabled={loadingAudit}
            onClick={() => void handleLoadEvolutionAudit()}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-50"
          >
            {loadingAudit ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{evolutionAudit ? 'Refresh Live Audit' : 'Run Infrastructure Audit'}</span>
          </button>
        </div>

        {auditError && (
          <div className="rounded-xl border border-rose-700/60 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
            {auditError}
          </div>
        )}

        {!evolutionAudit ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-4 text-xs text-slate-400">
            <span>
              Run an honest live audit to inspect all 21 specialized agents, verified vs missing model integrations, 10-criteria candidate evaluation matrix, and prioritized $0-first upgrade roadmap.
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 gap-3 border-y border-slate-800/80 py-3 text-xs sm:grid-cols-4 tabular-nums">
              <div>
                <p className="text-slate-400">Specialist Fleet</p>
                <p className="mt-0.5 text-base font-semibold text-white">
                  {evolutionAudit.agentFleet.totalSpecialists} / 21
                  <span className="ml-1.5 text-[11px] font-normal text-emerald-300">
                    ({evolutionAudit.agentFleet.missingAgents.length} missing)
                  </span>
                </p>
              </div>
              <div>
                <p className="text-slate-400">Verified Providers</p>
                <p className="mt-0.5 text-base font-semibold text-white">
                  {evolutionAudit.existingModels.filter((m) => m.verified).length} /{' '}
                  {evolutionAudit.existingModels.length}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Roadmap Items</p>
                <p className="mt-0.5 text-base font-semibold text-white">
                  {evolutionAudit.integrationRoadmap.filter((r) => r.status === 'VERIFIED').length}{' '}
                  verified · {evolutionAudit.integrationRoadmap.length} total
                </p>
              </div>
              <div>
                <p className="text-slate-400">Central Memory Schema</p>
                <p className="mt-0.5 text-base font-semibold text-emerald-300">
                  {evolutionAudit.centralMemoryFieldsVerified.filter((f) => f.present).length} /{' '}
                  {evolutionAudit.centralMemoryFieldsVerified.length} fields
                </p>
              </div>
            </div>

            {/* Sub-view Switcher */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3 text-xs">
              <button
                type="button"
                onClick={() => setAuditTab('roadmap')}
                className={`min-h-[34px] rounded-lg px-3 font-medium transition-colors ${
                  auditTab === 'roadmap'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Integration Roadmap ({evolutionAudit.integrationRoadmap.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditTab('models')}
                className={`min-h-[34px] rounded-lg px-3 font-medium transition-colors ${
                  auditTab === 'models'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                10-Criteria Model Matrix ({evolutionAudit.modelEvaluationMatrix.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditTab('fleet')}
                className={`min-h-[34px] rounded-lg px-3 font-medium transition-colors ${
                  auditTab === 'fleet'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Gaps, Memory &amp; Self-Improvement Loop
              </button>
            </div>

            {auditTab === 'roadmap' && (
              <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#060B0A]">
                {evolutionAudit.integrationRoadmap.map((item) => (
                  <div key={item.id} className="px-4 py-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {item.priority} · {item.integrationName}
                      </span>
                      <span className={`font-semibold tabular-nums ${statusTone(item.status)}`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-slate-300">{item.purpose}</p>
                    <p className="text-[11px] text-slate-400">
                      Model: {item.requiredModel} · Cost: {item.cost} · Free Fallback: {item.freeAlternative}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Evidence: {item.verifiedEvidence}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {auditTab === 'models' && (
              <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#060B0A]">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Model / Provider</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Reasoning / Code / Research</th>
                      <th className="px-3 py-2.5">Vision / Voice</th>
                      <th className="px-3 py-2.5">Free Tier &amp; Cost</th>
                      <th className="px-3 py-2.5">Privacy &amp; Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {evolutionAudit.modelEvaluationMatrix.map((entry) => (
                      <tr key={entry.provider} className="align-top">
                        <td className="px-3 py-2.5 font-medium text-white">
                          <div>{entry.displayName}</div>
                          <div className="text-[11px] font-normal text-slate-400">
                            {entry.recommendedRole}
                          </div>
                        </td>
                        <td className={`px-3 py-2.5 font-semibold ${statusTone(entry.currentStatus)}`}>
                          {entry.currentStatus}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-300 space-y-0.5">
                          <div>Reason: {entry.intelligenceReasoning}</div>
                          <div>Code: {entry.codingCapability}</div>
                          <div>Research: {entry.researchCapability}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-300 space-y-0.5">
                          <div>Media: {entry.imageVideoCapabilities}</div>
                          <div>Voice: {entry.voiceCapabilities}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-300 space-y-0.5">
                          <div>Free: {entry.freeUsageAvailability}</div>
                          <div>Cost: {entry.operatingCost}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-400 space-y-0.5">
                          <div>{entry.privacySecurity}</div>
                          <div className="text-slate-500">{entry.honestNote}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {auditTab === 'fleet' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#060B0A]">
                  {evolutionAudit.gapsIdentified.map((gap) => (
                    <div
                      key={gap.area}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold uppercase text-white">{gap.area}</span>
                        <span className="mx-2 text-slate-600">·</span>
                        <span className="text-slate-300">{gap.summary}</span>
                      </div>
                      <span className={`font-semibold ${statusTone(gap.status)}`}>{gap.status}</span>
                    </div>
                  ))}
                </div>

                <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#060B0A]">
                  {evolutionAudit.selfImprovementCycle.map((step) => (
                    <div key={step.stepNumber} className="px-4 py-2.5 text-xs">
                      <span className="font-semibold text-emerald-300 tabular-nums">
                        {step.stepNumber}. {step.stage}
                      </span>
                      <span className="mx-2 text-slate-600">·</span>
                      <span className="text-slate-200">{step.summary}</span>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Mechanism: {step.activeMechanism}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

