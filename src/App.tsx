import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clapperboard,
  Clock,
  Home,
  MessageSquare,
  Plus,
  Settings2,
  WifiOff,
  X,
  Code2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentDashboard } from './components/AgentDashboard.tsx';
import { AppBuilder } from './components/AppBuilder.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { HomeDashboard } from './components/HomeDashboard.tsx';
import { SetupModal } from './components/SetupModal.tsx';
import { VideoPromptStudio } from './components/VideoPromptStudio.tsx';
import { TRANSLATIONS } from './i18n/translations.ts';
import { ApiRequestError, api, getLocalWorkspaceId } from './lib/api.ts';
import {
  cacheConversationDetail,
  readOfflineCache,
  removeCachedConversation,
  writeOfflineCache,
} from './lib/offlineCache.ts';
import {
  auth,
  createMemoryInFirestore,
  deleteMemoryFromFirestore,
  fetchMemoriesFromFirestore,
  formatFirestoreErrorMessage,
  getFirebaseConfigStatus,
  signInWithGoogle,
  signOutUser,
  subscribeToUserMemories,
  syncChatTurnToCloud,
  syncConversationToCloud,
  syncTaskPlanToCloud,
  testFirestoreConnection,
  updateMemoryInFirestore,
} from './lib/firebase.ts';
import type {
  ActivepiecesConfigStatus,
  ActivepiecesDispatchResult,
  AgentId,
  AgentRun,
  AppBuilderProject,
  AutonomousTask,
  CartoonRenderEngine,
  CartoonStoryProject,
  ChatMessage,
  Conversation,
  GeminiTestResult,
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
  RagDocument,
  RagDocumentDetail,
  RagQueryResponse,
  RagSourceType,
  RagTrustLevel,
  SpecialistAgentId,
  SystemHealth,
  TaskDispatchAgentId,
  TaskPlan,
  VideoPromptPackage,
  WorkspaceBudgetConfig,
  WorkspaceUsageSummary,
} from './shared/types.ts';

type ActiveTab = 'home' | 'chat' | 'builder' | 'prompts' | 'agents' | 'history';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('vishwa_language');
    return saved === 'hi' || saved === 'gu' || saved === 'en' ? saved : 'en';
  });

  const t = TRANSLATIONS[language];
  const prefersReducedMotion = useReducedMotion();
  const firebaseStatus = getFirebaseConfigStatus();

  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [geminiTest, setGeminiTest] = useState<GeminiTestResult | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [taskPlans, setTaskPlans] = useState<TaskPlan[]>([]);
  const [allTaskPlans, setAllTaskPlans] = useState<TaskPlan[]>([]);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [memoriesError, setMemoriesError] = useState<string | null>(null);
  const [lastReadBack, setLastReadBack] = useState<MemoryReadBackReport | null>(null);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [autonomousTasks, setAutonomousTasks] = useState<AutonomousTask[]>([]);
  const [taskActionLoading, setTaskActionLoading] = useState(false);
  const [activepiecesStatus, setActivepiecesStatus] = useState<ActivepiecesConfigStatus | null>(
    null
  );
  const [ragDocuments, setRagDocuments] = useState<RagDocument[]>([]);
  const [modelProviders, setModelProviders] = useState<ModelProviderStatus[]>([]);
  const [workspaceUsage, setWorkspaceUsage] = useState<WorkspaceUsageSummary | null>(null);
  const [workspaceBudget, setWorkspaceBudget] = useState<WorkspaceBudgetConfig | null>(null);
  const [kgEntities, setKgEntities] = useState<KgEntity[]>([]);
  const [kgRelations, setKgRelations] = useState<KgRelation[]>([]);
  const [orchestrationRuns, setOrchestrationRuns] = useState<OrchestrationRun[]>([]);
  const [runningOrchestration, setRunningOrchestration] = useState(false);

  const [chatAgent, setChatAgent] = useState<AgentId>('master');
  const [dashboardAgent, setDashboardAgent] = useState<SpecialistAgentId>('research');
  const [agentViewMode, setAgentViewMode] = useState<'fleet' | 'details'>('fleet');
  const [agentReturnTab, setAgentReturnTab] = useState<'home' | 'agents'>('agents');
  const [useMasterBrain, setUseMasterBrain] = useState(true);

  const [sendingChat, setSendingChat] = useState(false);
  const [planningTask, setPlanningTask] = useState(false);
  const [executingStepId, setExecutingStepId] = useState<string | null>(null);
  const [retryingStepInfo, setRetryingStepInfo] = useState<{
    planId: string;
    stepId: string;
    attempt: number;
    maxAttempts: number;
    reason?: string;
  } | null>(null);
  const [finalizingImprovePlanId, setFinalizingImprovePlanId] = useState<string | null>(null);
  const [autonomousBatchPlanId, setAutonomousBatchPlanId] = useState<string | null>(null);
  const [runningAgent, setRunningAgent] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [openVoiceOnChat, setOpenVoiceOnChat] = useState(false);
  const [chatDraftPrompt, setChatDraftPrompt] = useState<string | null>(null);
  const [autoFlowVideoPackage, setAutoFlowVideoPackage] = useState<VideoPromptPackage | null>(null);
  const [autoFlowCartoonProject, setAutoFlowCartoonProject] = useState<CartoonStoryProject | null>(null);
  const [pendingCartoonRequest, setPendingCartoonRequest] = useState<{
    storyPrompt: string;
    language: LanguageCode;
    renderEngine?: CartoonRenderEngine;
    autoGenerate?: boolean;
  } | null>(null);
  const [autoFlowBuilderProject, setAutoFlowBuilderProject] = useState<AppBuilderProject | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const inFlightLocksRef = useRef({
    chat: false,
    plan: false,
    agent: false,
    geminiTest: false,
  });
  const autonomousControlRef = useRef<{
    activePlanId: string | null;
    paused: boolean;
    stopped: boolean;
    abortController: AbortController | null;
  }>({
    activePlanId: null,
    paused: false,
    stopped: false,
    abortController: null,
  });
  const memoriesRef = useRef<MemoryEntry[]>([]);
  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);
  const taskPlansRef = useRef<TaskPlan[]>([]);
  useEffect(() => {
    taskPlansRef.current = taskPlans;
  }, [taskPlans]);
  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const formatFrontendError = useCallback((err: unknown, fallback: string): string => {
    if (err instanceof ApiRequestError) {
      if (err.rawError && !err.message.includes(err.rawError)) {
        return `${err.message} (${err.rawError})`;
      }
      return err.message || fallback;
    }
    if (err instanceof Error && err.message) {
      return err.message;
    }
    return fallback;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const mergeMemoriesById = useCallback(
    (primary: MemoryEntry[], secondary: MemoryEntry[]): MemoryEntry[] => {
      const byId = new Map<string, MemoryEntry>();
      for (const item of primary) byId.set(item.id, item);
      for (const item of secondary) {
        if (!byId.has(item.id)) byId.set(item.id, item);
      }
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    },
    []
  );

  const hydrateFromOfflineCache = useCallback(() => {
    const wsId = getLocalWorkspaceId();
    const cached = readOfflineCache(wsId);
    if (cached.conversations.length > 0) {
      setConversations((prev) => (prev.length > 0 ? prev : cached.conversations));
    }
    if (cached.taskPlans.length > 0) {
      setAllTaskPlans((prev) => (prev.length > 0 ? prev : cached.taskPlans));
    }
    if (cached.agentRuns.length > 0) {
      setAgentRuns((prev) => (prev.length > 0 ? prev : cached.agentRuns));
    }
    if (cached.memories.length > 0) {
      setMemories((prev) => mergeMemoriesById(prev, cached.memories));
    }
  }, [mergeMemoriesById]);

  const refreshWorkspace = useCallback(async () => {
    const wsId = getLocalWorkspaceId();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      hydrateFromOfflineCache();
      return;
    }

    try {
      const [
        h,
        convs,
        plans,
        runs,
        mems,
        taskRes,
        ragRes,
        modelsRes,
        kgEntRes,
        kgRelRes,
        orchRes,
        apStatusRes,
      ] = await Promise.all([
        api.getHealth(),
        api.listConversations(),
        api.listTaskPlans(),
        api.listAgentRuns(),
        api.listMemories(),
        api.listTasks().catch(() => ({ tasks: [] as AutonomousTask[], workspaceId: wsId })),
        api.listRagDocuments().catch(() => ({ documents: [] as RagDocument[], workspaceId: wsId, storage: 'sqlite' })),
        api.getModelStatus().catch(() => ({
          ok: false,
          providers: [] as ModelProviderStatus[],
          usage: undefined as WorkspaceUsageSummary | undefined,
          budget: undefined as WorkspaceBudgetConfig | undefined,
          timestamp: '',
        })),
        api.listKgEntities().catch(() => ({ entities: [] as KgEntity[], workspaceId: wsId })),
        api.listKgRelations().catch(() => ({ relations: [] as KgRelation[], workspaceId: wsId })),
        api.listOrchestrationRuns().catch(() => ({ runs: [] as OrchestrationRun[], workspaceId: wsId })),
        api.getActivepiecesStatus().catch(() => null),
      ]);
      setHealth(h);
      setConversations(convs.conversations);
      setAllTaskPlans(plans.taskPlans);
      setAgentRuns(runs.runs);
      setAutonomousTasks(taskRes.tasks);
      if (apStatusRes?.status) {
        setActivepiecesStatus(apStatusRes.status);
      }
      setRagDocuments(ragRes.documents);
      setKgEntities(kgEntRes.entities);
      setKgRelations(kgRelRes.relations);
      setOrchestrationRuns(orchRes.runs);
      if (modelsRes.providers.length > 0) {
        setModelProviders(modelsRes.providers);
      }
      if (modelsRes.usage) {
        setWorkspaceUsage(modelsRes.usage);
      }
      if (modelsRes.budget) {
        setWorkspaceBudget(modelsRes.budget);
      }
      const mergedMems = mergeMemoriesById(
        mems.memories,
        memoriesRef.current.filter((m) => m.userId === wsId)
      );
      setMemories(mergedMems);
      writeOfflineCache(wsId, {
        conversations: convs.conversations,
        taskPlans: plans.taskPlans,
        agentRuns: runs.runs,
        memories: mergedMems,
      });
    } catch (err) {
      hydrateFromOfflineCache();
      if (typeof navigator === 'undefined' || navigator.onLine) {
        setErrorBanner(formatFrontendError(err, 'Failed to load workspace data.'));
      }
    }
  }, [formatFrontendError, hydrateFromOfflineCache, mergeMemoriesById]);

  const refreshMemoriesFromStores = useCallback(
    async (uid: string | null) => {
      const wsId = uid || getLocalWorkspaceId();
      setMemoriesLoading(true);
      setMemoriesError(null);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cached = readOfflineCache(wsId);
        setMemories(cached.memories);
        setMemoriesLoading(false);
        return cached.memories;
      }

      try {
        const sqliteRes = await api.listMemories();
        let combined = sqliteRes.memories;
        if (uid && firebaseStatus.configured) {
          try {
            const cloudItems = await fetchMemoriesFromFirestore(uid);
            combined = mergeMemoriesById(sqliteRes.memories, cloudItems);
          } catch (cloudErr) {
            const cloudMsg = formatFirestoreErrorMessage(cloudErr, 'Firestore sync unavailable.');
            setMemoriesError(`SQLite loaded (${sqliteRes.memories.length}). Cloud sync note: ${cloudMsg}`);
          }
        }
        setMemories(combined);
        writeOfflineCache(wsId, { memories: combined });
        return combined;
      } catch (err) {
        const cached = readOfflineCache(wsId);
        if (cached.memories.length > 0) {
          setMemories(cached.memories);
        }
        const msg = formatFrontendError(err, 'Failed to load memories from SQLite.');
        setMemoriesError(msg);
        return cached.memories.length > 0 ? cached.memories : memoriesRef.current;
      } finally {
        setMemoriesLoading(false);
      }
    },
    [firebaseStatus.configured, formatFrontendError, mergeMemoriesById]
  );

  // Track online/offline browser transitions and sync immediately when returning online
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void refreshWorkspace();
    };
    const handleOffline = () => {
      setIsOnline(false);
      hydrateFromOfflineCache();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [hydrateFromOfflineCache, refreshWorkspace]);

  // Auth listener
  useEffect(() => {
    hydrateFromOfflineCache();
    if (!auth) {
      setAuthReady(true);
      setFirestoreConnected(false);
      void refreshWorkspace();
      return;
    }

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        sessionStorage.setItem('vishwa_uid', nextUser.uid);
      } else {
        sessionStorage.removeItem('vishwa_uid');
        setMemoriesError(null);
      }
      setLastReadBack(null);
      hydrateFromOfflineCache();
      void refreshWorkspace();
    });

    void testFirestoreConnection().then((res) => setFirestoreConnected(res.ok));
    return () => unsub();
  }, [hydrateFromOfflineCache, refreshWorkspace]);

  // Real-time Firestore memories subscription merged with SQLite when authenticated
  const userUid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !userUid || !firebaseStatus.configured) {
      return;
    }

    void refreshMemoriesFromStores(userUid);

    const unsubMemories = subscribeToUserMemories(
      userUid,
      (cloudItems) => {
        setMemories((prev) => {
          const merged = mergeMemoriesById(
            prev.filter((m) => m.userId === userUid),
            cloudItems
          );
          writeOfflineCache(userUid, { memories: merged });
          return merged;
        });
        setMemoriesLoading(false);
      },
      (err) => {
        setMemoriesError(`Cloud sync listener: ${formatFirestoreErrorMessage(err, 'Firestore listener error.')}`);
        setMemoriesLoading(false);
      }
    );

    return () => unsubMemories();
  }, [authReady, userUid, firebaseStatus.configured, refreshMemoriesFromStores, mergeMemoriesById]);

  // Retrieve latest memories directly from SQLite (+ Firestore if signed in) before answering any AI query
  const retrieveLatestMemoriesForAI = useCallback(async (): Promise<MemoryEntry[]> => {
    const wsId = getLocalWorkspaceId();
    try {
      const sqliteRes = await api.listMemories();
      let combined = sqliteRes.memories;
      if (firebaseStatus.configured && userUid) {
        try {
          const cloudLatest = await fetchMemoriesFromFirestore(userUid);
          combined = mergeMemoriesById(sqliteRes.memories, cloudLatest);
        } catch {
          // Keep SQLite records if cloud read fails
        }
      }
      setMemories(combined);
      writeOfflineCache(wsId, { memories: combined });
      return combined;
    } catch (err) {
      const cached = readOfflineCache(wsId).memories;
      const msg = formatFrontendError(err, 'Could not retrieve memories from SQLite.');
      setMemoriesError(msg);
      return cached.length > 0 ? cached : memoriesRef.current;
    }
  }, [firebaseStatus.configured, formatFrontendError, userUid, mergeMemoriesById]);

  const handleChangeLanguage = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    localStorage.setItem('vishwa_language', nextLang);
  };

  const handleTestGemini = async () => {
    if (inFlightLocksRef.current.geminiTest || testingGemini) {
      setErrorBanner(t.feedback.connectionConcurrency);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return;
    }

    inFlightLocksRef.current.geminiTest = true;
    setTestingGemini(true);
    setErrorBanner(null);
    try {
      const result = await api.testGemini(language);
      setGeminiTest(result);
      if (result.ok) {
        showToast(t.feedback.connectionSuccess);
      } else {
        const displayMsg =
          result.rawError && result.error && !result.error.includes(result.rawError)
            ? `${result.error} (${result.rawError})`
            : result.error || t.feedback.connectionFailed;
        setErrorBanner(displayMsg);
      }
    } catch (err) {
      const msg = formatFrontendError(err, t.feedback.connectionFailed);
      setGeminiTest({
        ok: false,
        model: 'gemini-4-hydrogen',
        latencyMs: 0,
        error: msg,
        rawError: err instanceof Error ? err.message : String(err),
      });
      setErrorBanner(msg);
    } finally {
      inFlightLocksRef.current.geminiTest = false;
      setTestingGemini(false);
    }
  };

  const handleSelectConversation = async (id: string) => {
    setErrorBanner(null);
    const wsId = getLocalWorkspaceId();

    const loadFromOfflineCache = (): boolean => {
      const cached = readOfflineCache(wsId);
      const conv =
        conversations.find((c) => c.id === id) ||
        cached.conversations.find((c) => c.id === id);
      const cachedMsgs = cached.messagesByConversation[id];
      if (!conv && !cachedMsgs) return false;

      if (conv) {
        setActiveConversation(conv);
        setChatAgent(conv.activeAgent);
      }
      setMessages(cachedMsgs || []);
      setTaskPlans(cached.taskPlans.filter((p) => p.conversationId === id));
      setActiveTab('chat');
      return true;
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!loadFromOfflineCache()) {
        setErrorBanner(t.feedback.offlineWriteBlocked);
      }
      return;
    }

    try {
      const data = await api.getConversation(id);
      setActiveConversation(data.conversation);
      setMessages(data.messages);
      setTaskPlans(data.taskPlans);
      setChatAgent(data.conversation.activeAgent);
      cacheConversationDetail(wsId, id, data.messages, data.taskPlans);
      setActiveTab('chat');
    } catch (err) {
      if (loadFromOfflineCache()) {
        return;
      }
      setErrorBanner(formatFrontendError(err, 'Could not load conversation.'));
    }
  };

  const handleNewConversation = () => {
    setActiveConversation(null);
    setMessages([]);
    setTaskPlans([]);
    setErrorBanner(null);
    setActiveTab('chat');
  };

  const handleDeleteConversation = async (id: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return;
    }

    try {
      await api.deleteConversation(id);
      removeCachedConversation(getLocalWorkspaceId(), id);
      if (activeConversation?.id === id) {
        setActiveConversation(null);
        setMessages([]);
        setTaskPlans([]);
      }
      await refreshWorkspace();
      showToast(t.feedback.conversationDeleted);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Could not delete conversation.'));
    }
  };

  const handleSendMessage = async (text: string): Promise<boolean> => {
    if (inFlightLocksRef.current.chat) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return false;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return false;
    }

    inFlightLocksRef.current.chat = true;
    setErrorBanner(null);
    setSendingChat(true);
    try {
      const retrievedMemories = await retrieveLatestMemoriesForAI();
      const res = await api.sendChat({
        conversationId: activeConversation?.id,
        message: text,
        language,
        agentId: chatAgent,
        useMasterBrain,
        memories: retrievedMemories,
      });

      const nextMessages = [...messages, res.userMessage, res.assistantMessage];
      const nextPlans = res.taskPlan ? [res.taskPlan, ...taskPlans] : taskPlans;
      setActiveConversation(res.conversation);
      setMessages(nextMessages);
      if (res.taskPlan) {
        setTaskPlans(nextPlans);
        if (res.taskPlan.status !== 'completed' && res.taskPlan.executionState !== 'running') {
          void handleRunAllPlanSteps(res.taskPlan);
        }
      }
      cacheConversationDetail(
        getLocalWorkspaceId(),
        res.conversation.id,
        nextMessages,
        nextPlans
      );

      if (user) {
        void syncChatTurnToCloud(user.uid, {
          conversation: res.conversation,
          userMessage: res.userMessage,
          assistantMessage: res.assistantMessage,
          taskPlan: res.taskPlan,
        });
      }

      await refreshWorkspace();
      showToast(t.feedback.chatSuccess);
      return true;
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to send message.');
      setErrorBanner(msg);
      return false;
    } finally {
      inFlightLocksRef.current.chat = false;
      setSendingChat(false);
    }
  };

  const handlePreparePlanOnly = async (goal: string) => {
    if (inFlightLocksRef.current.plan) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return;
    }

    inFlightLocksRef.current.plan = true;
    setErrorBanner(null);
    setPlanningTask(true);
    try {
      const retrievedMemories = await retrieveLatestMemoriesForAI();
      const res = await api.createMasterPlan({
        goal,
        language,
        conversationId: activeConversation?.id,
        memories: retrievedMemories,
      });
      let planConversation = activeConversation;
      if (!activeConversation) {
        const convData = await api.getConversation(res.conversationId);
        planConversation = convData.conversation;
        setActiveConversation(convData.conversation);
        setMessages(convData.messages);
        cacheConversationDetail(
          getLocalWorkspaceId(),
          res.conversationId,
          convData.messages,
          [res.taskPlan, ...taskPlans]
        );
      }
      setTaskPlans((prev) => [res.taskPlan, ...prev]);
      if (res.taskPlan.status !== 'completed' && res.taskPlan.executionState !== 'running') {
        void handleRunAllPlanSteps(res.taskPlan);
      }
      if (user) {
        void (async () => {
          if (planConversation) {
            await syncConversationToCloud(user.uid, planConversation);
          }
          await syncTaskPlanToCloud(user.uid, res.taskPlan);
        })();
      }
      await refreshWorkspace();
      showToast(t.feedback.planCreated);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to prepare Master Brain plan.'));
    } finally {
      inFlightLocksRef.current.plan = false;
      setPlanningTask(false);
    }
  };

  const syncUpdatedPlan = useCallback(
    (updated: TaskPlan) => {
      const nextConversationPlans = taskPlansRef.current.some((p) => p.id === updated.id)
        ? taskPlansRef.current.map((p) => (p.id === updated.id ? updated : p))
        : [updated, ...taskPlansRef.current];
      taskPlansRef.current = nextConversationPlans;
      setTaskPlans(nextConversationPlans);
      setAllTaskPlans((prev) =>
        prev.some((p) => p.id === updated.id)
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : [updated, ...prev]
      );
      if (activeConversation && activeConversation.id === updated.conversationId) {
        cacheConversationDetail(
          getLocalWorkspaceId(),
          activeConversation.id,
          messagesRef.current,
          nextConversationPlans
        );
      }
      if (user) {
        void syncTaskPlanToCloud(user.uid, updated);
      }
    },
    [activeConversation, user]
  );

  const isClientErrorRecoverable = (err: unknown): boolean => {
    if (err instanceof ApiRequestError) {
      if (typeof err.recoverable === 'boolean') return err.recoverable;
      if (
        err.status === 408 ||
        err.status === 409 ||
        err.status === 429 ||
        err.status >= 500 ||
        err.status === 0
      ) {
        return true;
      }
      return false;
    }
    if (err instanceof Error && err.name === 'AbortError') return false;
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    return /network|timeout|temporarily|rate limit|429|503|502|504|fetch/.test(msg);
  };

  const waitRetryDelay = (ms: number, signal?: AbortSignal) =>
    new Promise<boolean>((resolve) => {
      if (signal?.aborted) {
        resolve(false);
        return;
      }
      const onAbort = () => {
        window.clearTimeout(timer);
        resolve(false);
      };
      const timer = window.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve(true);
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });

  const handleExecutePlanStep = async (
    planId: string,
    stepId: string,
    opts?: { confirmed?: boolean; batchMode?: boolean; attempt?: number }
  ): Promise<{
    ok: boolean;
    requiresConfirmation?: boolean;
    recoverable?: boolean;
    taskPlan?: TaskPlan;
  }> => {
    if (inFlightLocksRef.current.plan) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return { ok: false };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return { ok: false };
    }

    inFlightLocksRef.current.plan = true;
    setErrorBanner(null);
    setExecutingStepId(stepId);
    try {
      const retrievedMemories = await retrieveLatestMemoriesForAI();
      const res = await api.executePlanStep({
        planId,
        stepId,
        attempt: opts?.attempt ?? 1,
        confirmed: opts?.confirmed,
        batchMode: opts?.batchMode,
        memories: retrievedMemories,
      });
      syncUpdatedPlan(res.taskPlan);
      if (res.requiresConfirmation) {
        return {
          ok: false,
          requiresConfirmation: true,
          taskPlan: res.taskPlan,
        };
      }
      await refreshWorkspace();
      const executedStep = res.taskPlan.steps.find((s) => s.id === stepId);
      if (executedStep?.status === 'failed') {
        const failDetail =
          res.verification?.failures?.[0] ||
          res.verification?.summary ||
          executedStep.lastError ||
          'Verification Agent reported issues.';
        setErrorBanner(`Step ${executedStep.stepNumber} failed: ${failDetail}`);
        return { ok: false, recoverable: res.recoverable, taskPlan: res.taskPlan };
      }
      showToast(t.feedback.stepExecuted);
      return { ok: true, taskPlan: res.taskPlan };
    } catch (err) {
      if (err instanceof ApiRequestError && err.taskPlan) {
        syncUpdatedPlan(err.taskPlan);
      }
      setErrorBanner(formatFrontendError(err, 'Step execution failed.'));
      await refreshWorkspace();
      return {
        ok: false,
        recoverable: isClientErrorRecoverable(err),
        taskPlan: err instanceof ApiRequestError ? err.taskPlan : undefined,
      };
    } finally {
      inFlightLocksRef.current.plan = false;
      setExecutingStepId(null);
    }
  };

  const runAutonomousSequence = async (
    initialPlan: TaskPlan,
    options?: { resume?: boolean }
  ) => {
    if (inFlightLocksRef.current.plan) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return;
    }

    inFlightLocksRef.current.plan = true;
    setErrorBanner(null);
    const abortController = new AbortController();
    autonomousControlRef.current = {
      activePlanId: initialPlan.id,
      paused: false,
      stopped: false,
      abortController,
    };
    setAutonomousBatchPlanId(initialPlan.id);

    let currentPlan = initialPlan;
    let awaitingConfirmation = false;
    let lastFailureMessage: string | null = null;

    try {
      const controlAction = options?.resume ? 'resume' : 'approve_all';
      const approvedRes = await api.controlMasterPlan({
        planId: currentPlan.id,
        action: controlAction,
      });
      currentPlan = approvedRes.taskPlan;
      syncUpdatedPlan(currentPlan);

      const retrievedMemories = await retrieveLatestMemoriesForAI();

      for (let i = 0; i < currentPlan.steps.length; i++) {
        if (autonomousControlRef.current.stopped || autonomousControlRef.current.paused) {
          break;
        }
        const step = currentPlan.steps[i];
        if (step.status === 'completed' || step.skipped) {
          continue;
        }

        const maxAttempts = (step.maxRetries ?? 2) + 1;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (autonomousControlRef.current.stopped || autonomousControlRef.current.paused) {
            break;
          }
          if (attempt > 1) {
            const backoffMs = attempt === 2 ? 600 : 1200;
            const waited = await waitRetryDelay(backoffMs, abortController.signal);
            if (!waited || autonomousControlRef.current.stopped || autonomousControlRef.current.paused) {
              break;
            }
          }

          setExecutingStepId(step.id);
          try {
            const res = await api.executePlanStep(
              {
                planId: currentPlan.id,
                stepId: step.id,
                attempt,
                confirmed: Boolean(step.confirmedAt),
                batchMode: true,
                memories: retrievedMemories,
              },
              abortController.signal
            );
            currentPlan = res.taskPlan;
            syncUpdatedPlan(currentPlan);

            if (res.requiresConfirmation) {
              awaitingConfirmation = true;
              setRetryingStepInfo(null);
              break;
            }

            const executedStep = res.taskPlan.steps.find((s) => s.id === step.id);
            if (executedStep?.status === 'completed') {
              setRetryingStepInfo(null);
              break;
            }

            const failMsg =
              res.verification?.failures?.[0] ||
              res.verification?.summary ||
              executedStep?.lastError ||
              `Step ${step.stepNumber} failed execution.`;
            if (
              res.recoverable &&
              attempt < maxAttempts &&
              !autonomousControlRef.current.stopped &&
              !autonomousControlRef.current.paused
            ) {
              setRetryingStepInfo({
                planId: currentPlan.id,
                stepId: step.id,
                attempt: attempt + 1,
                maxAttempts,
                reason: failMsg,
              });
              continue;
            }
            setRetryingStepInfo(null);
            lastFailureMessage = failMsg;
            setErrorBanner(failMsg);
            // Continue executing remaining independent steps instead of abandoning them
            break;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              setRetryingStepInfo(null);
              break;
            }
            if (err instanceof ApiRequestError && err.taskPlan) {
              currentPlan = err.taskPlan;
              syncUpdatedPlan(currentPlan);
            }
            const recoverable = isClientErrorRecoverable(err);
            const errMsg = formatFrontendError(err, `Step ${step.stepNumber} failed.`);
            if (
              recoverable &&
              attempt < maxAttempts &&
              !autonomousControlRef.current.stopped &&
              !autonomousControlRef.current.paused
            ) {
              setRetryingStepInfo({
                planId: currentPlan.id,
                stepId: step.id,
                attempt: attempt + 1,
                maxAttempts,
                reason: errMsg,
              });
              continue;
            }
            setRetryingStepInfo(null);
            lastFailureMessage = errMsg;
            setErrorBanner(errMsg);
            // Continue executing remaining independent steps instead of abandoning them
            break;
          }
        }

        if (
          awaitingConfirmation ||
          autonomousControlRef.current.stopped ||
          autonomousControlRef.current.paused
        ) {
          break;
        }
      }

      if (autonomousControlRef.current.stopped) {
        const stopRes = await api.controlMasterPlan({
          planId: currentPlan.id,
          action: 'stop',
        });
        syncUpdatedPlan(stopRes.taskPlan);
      } else if (autonomousControlRef.current.paused && !awaitingConfirmation) {
        const pauseRes = await api.controlMasterPlan({
          planId: currentPlan.id,
          action: 'pause',
        });
        syncUpdatedPlan(pauseRes.taskPlan);
      } else if (!awaitingConfirmation) {
        setExecutingStepId(null);
        setFinalizingImprovePlanId(currentPlan.id);
        const improveRes = await api.finalizeImproveMasterPlan(
          { planId: currentPlan.id },
          abortController.signal
        );
        syncUpdatedPlan(improveRes.taskPlan);
        if (improveRes.ok && improveRes.taskPlan.status === 'completed') {
          showToast(t.feedback.stepExecuted);
        } else {
          setErrorBanner(
            improveRes.error ||
              lastFailureMessage ||
              'Workflow finished without completing all steps.'
          );
        }
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setErrorBanner(formatFrontendError(err, 'Autonomous workflow execution failed.'));
      }
    } finally {
      inFlightLocksRef.current.plan = false;
      autonomousControlRef.current.abortController = null;
      setExecutingStepId(null);
      setRetryingStepInfo(null);
      setFinalizingImprovePlanId(null);
      setAutonomousBatchPlanId(null);
      await refreshWorkspace();
    }
  };

  const handleRunAllPlanSteps = async (plan: TaskPlan) => {
    const isResuming = plan.executionState === 'paused';
    await runAutonomousSequence(plan, { resume: isResuming });
  };

  const handlePausePlan = async (planId: string) => {
    autonomousControlRef.current.paused = true;
    try {
      const res = await api.controlMasterPlan({ planId, action: 'pause' });
      syncUpdatedPlan(res.taskPlan);
      showToast(t.chat.pausedLabel);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to pause workflow.'));
    }
  };

  const handleResumePlan = async (plan: TaskPlan) => {
    await runAutonomousSequence(plan, { resume: true });
  };

  const handleStopPlan = async (planId: string) => {
    autonomousControlRef.current.stopped = true;
    autonomousControlRef.current.paused = false;
    autonomousControlRef.current.abortController?.abort();
    setRetryingStepInfo(null);
    setExecutingStepId(null);
    setFinalizingImprovePlanId(null);
    try {
      const res = await api.controlMasterPlan({ planId, action: 'stop' });
      syncUpdatedPlan(res.taskPlan);
      showToast(t.chat.stoppedLabel);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to stop workflow.'));
    }
  };

  const handleConfirmPlanStep = async (plan: TaskPlan, stepId: string) => {
    setErrorBanner(null);
    try {
      const res = await api.controlMasterPlan({
        planId: plan.id,
        action: 'confirm_step',
        stepId,
      });
      syncUpdatedPlan(res.taskPlan);
      await runAutonomousSequence(res.taskPlan, { resume: true });
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to confirm step.'));
    }
  };

  const handleSkipPlanStep = async (plan: TaskPlan, stepId: string) => {
    setErrorBanner(null);
    try {
      const res = await api.controlMasterPlan({
        planId: plan.id,
        action: 'skip_step',
        stepId,
      });
      syncUpdatedPlan(res.taskPlan);
      await runAutonomousSequence(res.taskPlan, { resume: true });
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to skip step.'));
    }
  };

  const handleLaunchFromHome = async (prompt: string) => {
    if (inFlightLocksRef.current.chat) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return;
    }
    setActiveConversation(null);
    setMessages([]);
    setTaskPlans([]);
    setChatAgent('master');
    setUseMasterBrain(true);
    setActiveTab('chat');
    try {
      await handleSendMessage(prompt);
    } catch {
      // errorBanner already updated inside handleSendMessage
    }
  };

  const handleOpenAgent = (agentId: AgentId, fromTab: 'home' | 'agents' = 'home') => {
    if (agentId === 'master') {
      setChatAgent('master');
      setUseMasterBrain(true);
      setActiveTab('chat');
      return;
    }
    setDashboardAgent(agentId);
    setAgentReturnTab(fromTab);
    setAgentViewMode('details');
    setActiveTab('agents');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenAgentInChat = (agentId: AgentId, draftPrompt?: string) => {
    setChatAgent(agentId);
    setUseMasterBrain(true);
    if (draftPrompt) {
      setChatDraftPrompt(draftPrompt);
    }
    setActiveTab('chat');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRunSpecialistAgent = async (
    agentId: SpecialistAgentId,
    prompt: string
  ): Promise<AgentRun | null> => {
    if (inFlightLocksRef.current.agent) {
      setErrorBanner(t.feedback.duplicateBlocked);
      return null;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return null;
    }

    inFlightLocksRef.current.agent = true;
    setErrorBanner(null);
    setRunningAgent(true);
    try {
      const retrievedMemories = await retrieveLatestMemoriesForAI();
      const res = await api.runAgent({
        agentId,
        prompt,
        language,
        conversationId: activeConversation?.id,
        memories: retrievedMemories,
      });
      await refreshWorkspace();
      if (res.agentRun.status === 'failed') {
        const failDetail =
          res.verification?.failures?.[0] ||
          res.verification?.summary ||
          'Agent reported verification failures.';
        setErrorBanner(failDetail);
      } else {
        showToast(t.feedback.agentExecuted);
      }
      return res.agentRun;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Agent execution failed.'));
      await refreshWorkspace();
      return null;
    } finally {
      inFlightLocksRef.current.agent = false;
      setRunningAgent(false);
    }
  };

  // Poll active autonomous tasks only while an execution is actively running
  const hasActiveAutonomousTask = autonomousTasks.some(
    (task) => task.status === 'pending' || task.status === 'planning' || task.status === 'running'
  );

  useEffect(() => {
    if (!hasActiveAutonomousTask) {
      return;
    }
    const timer = window.setInterval(() => {
      void api
        .listTasks()
        .then((res) => {
          setAutonomousTasks(res.tasks);
          const stillActive = res.tasks.some(
            (task) => task.status === 'pending' || task.status === 'planning' || task.status === 'running'
          );
          if (!stillActive) {
            void refreshWorkspace();
          }
        })
        .catch(() => {
          // Keep current task state on transient network glitch
        });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [hasActiveAutonomousTask, refreshWorkspace]);

  const handleStartAutonomousTask = async (payload: {
    instruction: string;
    agent?: TaskDispatchAgentId;
    dispatchToActivepieces?: boolean;
    captureScreenshot: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
  }): Promise<AutonomousTask | null> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return null;
    }
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.createTask({
        instruction: payload.instruction,
        language,
        agent: payload.agent,
        dispatchToActivepieces: payload.dispatchToActivepieces,
        captureScreenshot: payload.captureScreenshot,
        allowedDomains: payload.allowedDomains,
        blockedDomains: payload.blockedDomains,
        waitForCompletion: false,
      });
      setAutonomousTasks((prev) => [
        res.task,
        ...prev.filter((item) => item.task_id !== res.task.task_id),
      ]);
      if (res.activepieces?.ok) {
        showToast(res.activepieces.message);
      } else if (res.activepieces && res.activepieces.attempted && !res.activepieces.ok) {
        setErrorBanner(res.activepieces.message);
      }
      void refreshWorkspace();
      return res.task;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to start autonomous task.'));
      return null;
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleDispatchTaskToActivepieces = async (
    task: AutonomousTask,
    dispatchOptions?: { testMode?: boolean }
  ): Promise<ActivepiecesDispatchResult | null> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return null;
    }
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.dispatchAgentTask({
        task_id: task.task_id,
        agent: task.agent,
        instruction: task.instruction,
        language: task.language,
        testMode: dispatchOptions?.testMode,
      });
      setAutonomousTasks((prev) =>
        prev.map((item) =>
          item.task_id === task.task_id
            ? {
                ...(res.task ?? item),
                activepiecesDispatch: res.activepieces,
              }
            : item
        )
      );
      if (res.activepieces.ok) {
        showToast(res.activepieces.message);
      } else {
        setErrorBanner(res.activepieces.message);
      }
      return res.activepieces;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to dispatch task to Activepieces.'));
      return null;
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleSendActivepiecesSample = async (payload: {
    agent: TaskDispatchAgentId;
    instruction?: string;
  }): Promise<ActivepiecesDispatchResult | null> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      return null;
    }
    setErrorBanner(null);
    setTaskActionLoading(true);
    const defaultInstruction =
      language === 'gu'
        ? 'ZENVORA AI ગુજરાતી એજન્ટ સેમ્પલ ટેસ્ટ વિનંતી'
        : language === 'hi'
        ? 'ZENVORA AI हिंदी एजेंट सैंपल टेस्ट अनुरोध'
        : 'ZENVORA AI sample agent trigger test payload';
    try {
      const res = await api.dispatchAgentTask({
        agent: payload.agent,
        instruction: payload.instruction?.trim() || defaultInstruction,
        language,
        testMode: true,
        runTask: false,
      });
      if (res.activepieces.ok) {
        showToast(res.activepieces.message);
      } else {
        setErrorBanner(res.activepieces.message);
      }
      return res.activepieces;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to send Activepieces sample payload.'));
      return null;
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handlePauseAutonomousTask = async (taskId: string) => {
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.pauseTask(taskId);
      setAutonomousTasks((prev) =>
        prev.map((item) => (item.task_id === taskId ? res.task : item))
      );
      await refreshWorkspace();
      showToast(t.chat.pausedLabel);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to pause task.'));
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleResumeAutonomousTask = async (taskId: string) => {
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.resumeTask(taskId, false);
      setAutonomousTasks((prev) =>
        prev.map((item) => (item.task_id === taskId ? res.task : item))
      );
      await refreshWorkspace();
      showToast(t.chat.resumeExecution);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to resume task.'));
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleCancelAutonomousTask = async (taskId: string) => {
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.cancelTask(taskId);
      setAutonomousTasks((prev) =>
        prev.map((item) => (item.task_id === taskId ? res.task : item))
      );
      await refreshWorkspace();
      showToast('Task stopped.');
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to stop task.'));
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleApproveTaskAction = async (taskId: string, approvalId?: string) => {
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.approveTaskAction(taskId, approvalId, true);
      setAutonomousTasks((prev) =>
        prev.map((item) => (item.task_id === taskId ? res.task : item))
      );
      await refreshWorkspace();
      showToast('Approved and continued task.');
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to approve action.'));
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleRejectTaskAction = async (taskId: string, approvalId?: string) => {
    setErrorBanner(null);
    setTaskActionLoading(true);
    try {
      const res = await api.rejectTaskAction(taskId, approvalId);
      setAutonomousTasks((prev) =>
        prev.map((item) => (item.task_id === taskId ? res.task : item))
      );
      await refreshWorkspace();
      showToast('Action rejected and task stopped.');
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to reject action.'));
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleCloseBrowserSession = async () => {
    setErrorBanner(null);
    try {
      await api.closeBrowserSession();
      showToast('Browser session closed.');
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to close browser session.'));
    }
  };

  // Direct Memory Vault Create -> strictly confirmed by SQLite write + GET read-back test
  // Independent of Gemini rate limits and always works directly against SQLite
  const handleSaveMemory = async (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = t.feedback.offlineWriteBlocked;
      setMemoriesError(offlineMsg);
      setErrorBanner(offlineMsg);
      throw new Error(offlineMsg);
    }

    setErrorBanner(null);
    setMemoriesError(null);
    try {
      const { memory: saved, readBack } = await api.saveMemory({
        ...payload,
        language,
        sourceConversationId: activeConversation?.id ?? null,
      });

      setLastReadBack(readBack);
      setMemories((prev) => {
        const next = [saved, ...prev.filter((m) => m.id !== saved.id)];
        writeOfflineCache(getLocalWorkspaceId(), { memories: next });
        return next;
      });

      if (user && firebaseStatus.configured) {
        try {
          await createMemoryInFirestore(user.uid, {
            id: saved.id,
            category: saved.category,
            title: saved.title,
            content: saved.content,
            language: saved.language,
          });
        } catch (cloudErr) {
          setMemoriesError(
            `Saved to SQLite (read-back verified). Cloud Firestore sync skipped: ${formatFirestoreErrorMessage(
              cloudErr,
              'Sync failed'
            )}`
          );
        }
      }

      await refreshWorkspace();
      showToast(`Confirmed in SQLite (${readBack.latencyMs}ms read-back): ${saved.title}`);
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to save memory to SQLite.');
      setMemoriesError(msg);
      setErrorBanner(msg);
      throw err;
    }
  };

  // Extract approved info from chat message and persist to SQLite with read-back verification.
  // If Gemini extraction hits HTTP 429, fall back cleanly to saving the approved text directly in SQLite
  // while preserving the real 429 error notice.
  const handleSaveMemoryFromMessage = async (
    msg: ChatMessage,
    precedingUserPrompt?: string
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = t.feedback.offlineWriteBlocked;
      setMemoriesError(offlineMsg);
      setErrorBanner(offlineMsg);
      throw new Error(offlineMsg);
    }

    setErrorBanner(null);
    setMemoriesError(null);
    let rateLimitNotice: string | null = null;
    let extractedMemories: Array<{
      category: MemoryCategory;
      title: string;
      content: string;
      importance: number;
    }> = [];

    try {
      const extracted = await api.extractMemories({
        text: msg.content,
        userPrompt: precedingUserPrompt,
        language,
      });
      extractedMemories = extracted.memories;
    } catch (extractErr) {
      const canFallbackToDirectSave =
        extractErr instanceof ApiRequestError &&
        (extractErr.status === 429 ||
          extractErr.status === 503 ||
          extractErr.status === 504 ||
          extractErr.code === 'GEMINI_RATE_LIMIT' ||
          extractErr.code === 'DUPLICATE_REQUEST_BLOCKED' ||
          extractErr.code === 'GEMINI_TIMEOUT' ||
          extractErr.code === 'GEMINI_ERROR');

      if (!canFallbackToDirectSave) {
        const msgText = formatFrontendError(extractErr, 'Failed to extract memory.');
        setMemoriesError(msgText);
        setErrorBanner(msgText);
        throw extractErr;
      }

      rateLimitNotice = formatFrontendError(extractErr, 'Gemini extraction unavailable.');
      const fallbackContent = [
        precedingUserPrompt ? `Prompt: ${precedingUserPrompt}` : '',
        msg.content.trim(),
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 4500);
      extractedMemories = [
        {
          category: 'fact',
          title: (precedingUserPrompt || msg.content).trim().slice(0, 80) || 'Saved Note',
          content: fallbackContent,
          importance: 4,
        },
      ];
    }

    try {
      if (!extractedMemories.length) {
        throw new Error('No durable memory facts could be extracted from that message.');
      }

      const savedEntries: MemoryEntry[] = [];
      let latestReport: MemoryReadBackReport | null = null;
      for (const candidate of extractedMemories) {
        const { memory: confirmed, readBack } = await api.saveMemory({
          category: candidate.category,
          title: candidate.title,
          content: candidate.content,
          language,
          sourceConversationId: msg.conversationId,
          importance: candidate.importance,
        });
        savedEntries.push(confirmed);
        latestReport = readBack;

        if (user && firebaseStatus.configured) {
          try {
            await createMemoryInFirestore(user.uid, {
              id: confirmed.id,
              category: confirmed.category,
              title: confirmed.title,
              content: confirmed.content,
              language: confirmed.language,
            });
          } catch {
            // SQLite persistence is already confirmed via read-back
          }
        }
      }

      if (latestReport) setLastReadBack(latestReport);
      setMemories((prev) => {
        const ids = new Set(savedEntries.map((s) => s.id));
        const next = [...savedEntries, ...prev.filter((m) => !ids.has(m.id))];
        writeOfflineCache(getLocalWorkspaceId(), { memories: next });
        return next;
      });
      await refreshWorkspace();
      if (rateLimitNotice) {
        setMemoriesError(rateLimitNotice);
        showToast(t.feedback.rateLimitFallbackSaved);
      } else {
        showToast(`Confirmed ${savedEntries.length} memory record(s) in SQLite (read-back verified).`);
      }
    } catch (err) {
      const msgText = formatFrontendError(err, 'Failed to save memory to SQLite.');
      setMemoriesError(msgText);
      setErrorBanner(msgText);
      throw err;
    }
  };

  const handleUpdateMemory = async (
    id: string,
    payload: {
      category: MemoryCategory;
      title: string;
      content: string;
    }
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = t.feedback.offlineWriteBlocked;
      setMemoriesError(offlineMsg);
      setErrorBanner(offlineMsg);
      throw new Error(offlineMsg);
    }

    setErrorBanner(null);
    setMemoriesError(null);
    try {
      const { memory: updated, readBack } = await api.updateMemory(id, {
        ...payload,
        language,
      });

      setLastReadBack(readBack);
      setMemories((prev) => {
        const next = prev.map((m) => (m.id === id ? updated : m));
        writeOfflineCache(getLocalWorkspaceId(), { memories: next });
        return next;
      });

      if (user && firebaseStatus.configured) {
        try {
          await updateMemoryInFirestore(user.uid, id, {
            ...payload,
            language,
          });
        } catch (cloudErr) {
          setMemoriesError(
            `Updated in SQLite (read-back verified). Cloud Firestore sync skipped: ${formatFirestoreErrorMessage(
              cloudErr,
              'Sync failed'
            )}`
          );
        }
      }

      await refreshWorkspace();
      showToast(`Updated in SQLite (${readBack.latencyMs}ms read-back): ${updated.title}`);
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to update memory in SQLite.');
      setMemoriesError(msg);
      setErrorBanner(msg);
      throw err;
    }
  };

  const handleDeleteMemory = async (id: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = t.feedback.offlineWriteBlocked;
      setMemoriesError(offlineMsg);
      setErrorBanner(offlineMsg);
      throw new Error(offlineMsg);
    }

    setErrorBanner(null);
    setMemoriesError(null);
    try {
      await api.deleteMemory(id);
      setMemories((prev) => {
        const next = prev.filter((m) => m.id !== id);
        writeOfflineCache(getLocalWorkspaceId(), { memories: next });
        return next;
      });
      if (lastReadBack?.memoryId === id) {
        setLastReadBack(null);
      }

      if (user && firebaseStatus.configured) {
        try {
          await deleteMemoryFromFirestore(user.uid, id);
        } catch {
          // SQLite deletion already confirmed
        }
      }

      await refreshWorkspace();
      showToast(t.feedback.memoryDeleted);
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to delete memory from SQLite.');
      setMemoriesError(msg);
      setErrorBanner(msg);
      throw err;
    }
  };

  const handleVerifyMemoryReadBack = async (mem: MemoryEntry) => {
    setMemoriesError(null);
    try {
      const report = await api.verifyMemoryReadBack(mem.id, {
        title: mem.title,
        content: mem.content,
        category: mem.category,
      });
      setLastReadBack(report);
      showToast(`SQLite read-back passed for "${mem.title}" (${report.latencyMs}ms).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Read-back verification failed.';
      setLastReadBack({
        ok: false,
        memoryId: mem.id,
        workspaceId: getLocalWorkspaceId(),
        latencyMs: 0,
        verifiedAt: new Date().toISOString(),
        title: mem.title,
        error: msg,
      });
      setMemoriesError(msg);
    }
  };

  const handleRefreshRagAndModels = async () => {
    setErrorBanner(null);
    try {
      const [ragRes, modelRes] = await Promise.all([
        api.listRagDocuments(),
        api.getModelStatus(),
      ]);
      setRagDocuments(ragRes.documents);
      setModelProviders(modelRes.providers);
      if (modelRes.usage) setWorkspaceUsage(modelRes.usage);
      if (modelRes.budget) setWorkspaceBudget(modelRes.budget);
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to refresh RAG index & model status.'));
    }
  };

  const handleUpdateBudget = async (payload: {
    dailyCallLimit?: number;
    dailyCostLimitUsd?: number;
  }) => {
    setErrorBanner(null);
    try {
      const res = await api.updateModelBudget(payload);
      setWorkspaceBudget(res.budget);
      setWorkspaceUsage(res.usage);
      showToast(
        `Saved workspace daily budget (${res.budget.dailyCallLimit} calls · $${res.budget.dailyCostLimitUsd.toFixed(2)}).`
      );
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to update workspace budget.'));
    }
  };

  const handleSaveOpenRouterKey = async (apiKey: string) => {
    setErrorBanner(null);
    try {
      const res = await api.saveOpenRouterKey(apiKey);
      if (res.providers) setModelProviders(res.providers);
      if (res.usage) setWorkspaceUsage(res.usage);
      if (res.budget) setWorkspaceBudget(res.budget);
      showToast('OpenRouter key saved for active session (openrouter/free READY).');
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to save OpenRouter API key.');
      setErrorBanner(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleClearOpenRouterKey = async () => {
    setErrorBanner(null);
    try {
      const res = await api.clearOpenRouterKey();
      if (res.providers) setModelProviders(res.providers);
      if (res.usage) setWorkspaceUsage(res.usage);
      if (res.budget) setWorkspaceBudget(res.budget);
      showToast('Session OpenRouter key cleared; zero-cost local fallback remains active.');
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to clear OpenRouter API key.');
      setErrorBanner(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleGetRagDocument = async (id: string): Promise<RagDocumentDetail> => {
    const res = await api.getRagDocument(id);
    return res.document;
  };

  const handleIngestRagDocument = async (payload: {
    title: string;
    content: string;
    sourceType: RagSourceType;
    sourceUrl?: string | null;
    trustLevel: RagTrustLevel;
  }): Promise<RagDocumentDetail> => {
    setErrorBanner(null);
    const res = await api.ingestRagDocument({
      ...payload,
      language,
    });
    setRagDocuments((prev) => [
      res.document,
      ...prev.filter((d) => d.id !== res.document.id),
    ]);
    await refreshWorkspace();
    showToast(`Indexed "${res.document.title}" (${res.document.chunkCount} chunks).`);
    return res.document;
  };

  const handleUpdateRagDocument = async (
    id: string,
    payload: {
      title?: string;
      content?: string;
      trustLevel?: RagTrustLevel;
    }
  ): Promise<RagDocumentDetail> => {
    setErrorBanner(null);
    const res = await api.updateRagDocument(id, {
      ...payload,
      language,
    });
    setRagDocuments((prev) =>
      prev.map((d) => (d.id === id ? res.document : d))
    );
    await refreshWorkspace();
    showToast(`Updated RAG index: "${res.document.title}".`);
    return res.document;
  };

  const handleDeleteRagDocument = async (id: string) => {
    setErrorBanner(null);
    await api.deleteRagDocument(id);
    setRagDocuments((prev) => prev.filter((d) => d.id !== id));
    await refreshWorkspace();
    showToast('Deleted document from RAG index.');
  };

  const handleQueryRag = async (query: string): Promise<RagQueryResponse> => {
    setErrorBanner(null);
    const res = await api.queryRag({ query, topK: 5 });
    const modelRes = await api.getModelStatus().catch(() => null);
    if (modelRes?.providers) {
      setModelProviders(modelRes.providers);
    }
    if (modelRes?.usage) setWorkspaceUsage(modelRes.usage);
    if (modelRes?.budget) setWorkspaceBudget(modelRes.budget);
    return res;
  };

  const handleGetKgEntity = async (id: string): Promise<KgEntityDetail> => {
    const res = await api.getKgEntity(id);
    return res.entity;
  };

  const handleCreateKgEntity = async (payload: {
    name: string;
    aliases?: string[];
    entityType: KgEntityType;
    description: string;
    confidence?: number;
    trustLevel: KgTrustLevel;
    sourceTitle?: string;
  }): Promise<KgEntity> => {
    setErrorBanner(null);
    const res = await api.createKgEntity({ ...payload, language });
    setKgEntities((prev) => [res.entity, ...prev.filter((e) => e.id !== res.entity.id)]);
    await refreshWorkspace();
    showToast(`Saved Knowledge Graph entity "${res.entity.name}".`);
    return res.entity;
  };

  const handleUpdateKgEntity = async (
    id: string,
    payload: {
      name?: string;
      aliases?: string[];
      entityType?: KgEntityType;
      description?: string;
      confidence?: number;
      trustLevel?: KgTrustLevel;
    }
  ): Promise<KgEntity> => {
    setErrorBanner(null);
    const res = await api.updateKgEntity(id, payload);
    setKgEntities((prev) => prev.map((e) => (e.id === id ? res.entity : e)));
    await refreshWorkspace();
    showToast(`Updated KG entity "${res.entity.name}".`);
    return res.entity;
  };

  const handleDeleteKgEntity = async (id: string) => {
    setErrorBanner(null);
    await api.deleteKgEntity(id);
    setKgEntities((prev) => prev.filter((e) => e.id !== id));
    setKgRelations((prev) =>
      prev.filter((r) => r.sourceEntityId !== id && r.targetEntityId !== id)
    );
    await refreshWorkspace();
    showToast('Deleted Knowledge Graph entity.');
  };

  const handleCreateKgRelation = async (payload: {
    sourceEntityId: string;
    targetEntityId: string;
    relationType: string;
    description?: string;
    confidence?: number;
  }): Promise<KgRelation> => {
    setErrorBanner(null);
    const res = await api.createKgRelation(payload);
    setKgRelations((prev) => [res.relation, ...prev.filter((r) => r.id !== res.relation.id)]);
    await refreshWorkspace();
    showToast(`Linked relationship "${res.relation.relationType}".`);
    return res.relation;
  };

  const handleDeleteKgRelation = async (id: string) => {
    setErrorBanner(null);
    await api.deleteKgRelation(id);
    setKgRelations((prev) => prev.filter((r) => r.id !== id));
    await refreshWorkspace();
    showToast('Deleted Knowledge Graph relationship.');
  };

  const handleRunOrchestration = async (payload: {
    goal: string;
    useGemini?: boolean;
    allowedDomains?: string[];
    blockedDomains?: string[];
    approvedStepKeys?: string[];
  }): Promise<OrchestrationRun | null> => {
    setErrorBanner(null);
    setRunningOrchestration(true);
    try {
      const res = await api.runOrchestration({
        ...payload,
        language,
      });
      setOrchestrationRuns((prev) => [res.run, ...prev.filter((r) => r.id !== res.run.id)]);
      await refreshWorkspace();
      showToast(
        res.run.status === 'waiting_for_approval'
          ? 'Orchestration paused awaiting approval.'
          : `Orchestration finished (${res.run.subtasks.length} steps).`
      );
      return res.run;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Multi-agent orchestration failed.'));
      return null;
    } finally {
      setRunningOrchestration(false);
    }
  };

  const handleSignInGoogle = async () => {
    setErrorBanner(null);
    setMemoriesError(null);
    try {
      await signInWithGoogle();
      showToast('Google Cloud Sync connected.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    sessionStorage.removeItem('vishwa_uid');
    await refreshMemoriesFromStores(null);
    showToast('Signed out. Switched to local SQLite workspace.');
  };

  const isChatTab = activeTab === 'chat';
  const isHomeTab = activeTab === 'home';

  return (
    <div
      className={`relative min-h-dvh text-slate-100 pb-16 md:pb-0 ${
        isChatTab ? 'bg-[#030510]' : isHomeTab ? 'bg-[#020404]' : 'bg-[#030607]'
      }`}
    >
      <div
        aria-hidden="true"
        className={`zenvora-ambient-bg ${
          isChatTab
            ? 'zenvora-ambient-chat'
            : isHomeTab
            ? 'zenvora-ambient-emerald'
            : ''
        }`}
      />
      <div
        aria-hidden="true"
        className={`zenvora-aura-drift ${
          isChatTab ? 'zenvora-aura-drift-chat' : 'zenvora-aura-drift-emerald'
        }`}
      />
      <div
        aria-hidden="true"
        className={`zenvora-holo-grid ${isChatTab ? 'zenvora-holo-grid-chat' : ''}`}
      />
      <div className="relative z-10 flex min-h-dvh flex-col">
      {/* Desktop 3-Zone Top Bar */}
      <header
        className={`sticky top-0 z-40 hidden h-16 items-center justify-between gap-8 border-b px-6 backdrop-blur-md transition-colors duration-300 md:flex ${
          isChatTab
            ? 'border-indigo-500/25 bg-[#040615]/88'
            : 'border-emerald-500/20 bg-[#030706]/88'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`bg-clip-text text-left text-lg font-bold tracking-tight text-transparent whitespace-nowrap shrink-0 font-display ${
            isChatTab
              ? 'bg-gradient-to-r from-sky-300 via-indigo-300 to-purple-300'
              : 'bg-gradient-to-r from-emerald-300 via-teal-200 to-sky-300'
          }`}
        >
          {t.brand}
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-300">
          {(
            [
              { id: 'home', label: t.nav.home },
              { id: 'chat', label: t.nav.chat },
              { id: 'builder', label: t.nav.appBuilder },
              { id: 'prompts', label: t.nav.prompts },
              { id: 'agents', label: t.nav.agents },
              { id: 'history', label: t.nav.history },
            ] as const
          ).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'agents') {
                    setAgentViewMode('fleet');
                  }
                  setActiveTab(item.id);
                }}
                className={`relative min-h-[40px] px-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="desktopNavUnderline"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={`absolute inset-x-0 -bottom-[1px] h-[2px] rounded-full ${
                      isChatTab
                        ? 'bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 shadow-[0_0_12px_rgba(99,102,241,0.9)]'
                        : 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_12px_rgba(16,185,129,0.9)]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleNewConversation}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap shrink-0 ${
              isChatTab
                ? 'bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 shadow-[0_6px_20px_-6px_rgba(99,102,241,0.75)]'
                : 'bg-gradient-to-r from-emerald-600 to-teal-500 shadow-[0_6px_18px_-8px_rgba(16,185,129,0.7)]'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{t.nav.newSession}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (52px) */}
      <header
        className={`sticky top-0 z-40 flex h-[52px] items-center justify-between border-b px-4 backdrop-blur-md transition-colors duration-300 md:hidden ${
          isChatTab
            ? 'border-indigo-500/25 bg-[#040615]/92'
            : 'border-emerald-500/20 bg-[#030706]/92'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="bg-gradient-to-r from-emerald-300 via-sky-300 to-purple-300 bg-clip-text text-base font-bold tracking-tight text-transparent whitespace-nowrap shrink-0 font-display"
        >
          {t.brand}
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const order: LanguageCode[] = ['en', 'hi', 'gu'];
              const next = order[(order.indexOf(language) + 1) % order.length];
              handleChangeLanguage(next);
            }}
            className="min-h-[44px] min-w-[44px] rounded-lg px-2.5 text-xs font-medium text-emerald-300"
          >
            {t.languages[language]}
          </button>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            aria-label={t.nav.setup}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-300"
          >
            <Settings2 className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Toast Confirmation */}
      {toastMessage && (
        <div className="fixed right-4 top-16 z-50 flex items-center gap-2 rounded-xl border border-emerald-600/60 bg-[#0B1C18] px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Offline Status Banner (saved chats and stored memories remain readable offline) */}
      {!isOnline && (
        <div
          role="status"
          className="mx-auto mt-3 flex w-full max-w-6xl items-center gap-2.5 px-4 sm:px-6"
        >
          <div className="flex w-full items-center gap-2.5 rounded-xl border border-amber-600/60 bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-200">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.feedback.offlineModeBanner}</span>
          </div>
        </div>
      )}

      {/* Global Error Banner on Home & History tabs (Chat and Agents render their own error banners) */}
      {errorBanner && (activeTab === 'home' || activeTab === 'history') && (
        <div
          role="alert"
          className="mx-auto mt-3 flex w-full max-w-6xl items-center px-4 sm:px-6"
        >
          <div className="flex w-full items-start justify-between gap-3 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span className="break-words">{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Dismiss error"
              className="flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-lg text-rose-300 hover:bg-rose-900/40"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport with Animated Tab Transitions */}
      <main className="flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.994 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.995 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {activeTab === 'home' && (
              <HomeDashboard
                t={t}
                language={language}
                onChangeLanguage={handleChangeLanguage}
                health={health}
                memoriesCount={memories.length}
                geminiTest={geminiTest}
                testingGemini={testingGemini}
                onTestGemini={() => void handleTestGemini()}
                conversations={conversations}
                userEmail={user?.email || null}
                onSignInGoogle={() => void handleSignInGoogle()}
                onLaunchPrompt={(p) => void handleLaunchFromHome(p)}
                onOpenAgent={(id) => handleOpenAgent(id, 'home')}
                onOpenConversation={(id) => void handleSelectConversation(id)}
                onOpenSetup={() => setSetupOpen(true)}
                onOpenVideoStudio={() => setActiveTab('prompts')}
                onOpenVoiceChat={() => {
                  setOpenVoiceOnChat(true);
                  setActiveTab('chat');
                }}
                onOpenAppBuilder={() => {
                  setActiveTab('builder');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onOpenVideoFromAutoFlow={(pkg) => {
                  setAutoFlowVideoPackage(pkg);
                  setActiveTab('prompts');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onOpenCartoonFromAutoFlow={(cartoonProj) => {
                  setAutoFlowCartoonProject(cartoonProj);
                  setActiveTab('prompts');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onOpenProjectFromAutoFlow={(proj) => {
                  setAutoFlowBuilderProject(proj);
                  setActiveTab('builder');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
              />
            )}

            {activeTab === 'prompts' && (
              <VideoPromptStudio
                t={t}
                language={language}
                onChangeLanguage={handleChangeLanguage}
                onCopied={() => showToast(t.feedback.copied)}
                initialPromptPackage={autoFlowVideoPackage}
                onConsumeInitialPackage={() => setAutoFlowVideoPackage(null)}
                initialCartoonProject={autoFlowCartoonProject}
                onConsumeInitialCartoonProject={() => setAutoFlowCartoonProject(null)}
                initialCartoonRequest={pendingCartoonRequest}
                onConsumeInitialCartoonRequest={() => setPendingCartoonRequest(null)}
              />
            )}

            {activeTab === 'builder' && (
              <AppBuilder
                language={language}
                initialProject={autoFlowBuilderProject}
                onConsumeInitialProject={() => setAutoFlowBuilderProject(null)}
              />
            )}

            {activeTab === 'chat' && (
              <ChatWorkspace
                t={t}
                language={language}
                onChangeLanguage={handleChangeLanguage}
                conversations={conversations}
                activeConversation={activeConversation}
                messages={messages}
                taskPlans={taskPlans}
                memories={memories}
                firebaseStatus={firebaseStatus}
                userEmail={user?.email || null}
                userId={user?.uid || null}
                selectedAgent={chatAgent}
                onSelectAgent={setChatAgent}
                useMasterBrain={useMasterBrain}
                onToggleMasterBrain={setUseMasterBrain}
                sending={sendingChat}
                planning={planningTask}
                executingStepId={executingStepId}
                retryingStepInfo={retryingStepInfo}
                finalizingImprovePlanId={finalizingImprovePlanId}
                autonomousBatchPlanId={autonomousBatchPlanId}
                error={errorBanner}
                onDismissError={() => setErrorBanner(null)}
                onSignInGoogle={() => void handleSignInGoogle()}
                onSelectConversation={(id) => void handleSelectConversation(id)}
                onNewConversation={handleNewConversation}
                onDeleteConversation={(id) => void handleDeleteConversation(id)}
                onSendMessage={handleSendMessage}
                onPreparePlanOnly={handlePreparePlanOnly}
                onExecutePlanStep={handleExecutePlanStep}
                onRunAllPlanSteps={handleRunAllPlanSteps}
                onPausePlan={handlePausePlan}
                onResumePlan={handleResumePlan}
                onStopPlan={handleStopPlan}
                onConfirmPlanStep={handleConfirmPlanStep}
                onSkipPlanStep={handleSkipPlanStep}
                onSaveMemoryFromMessage={handleSaveMemoryFromMessage}
                initialVoiceOpen={openVoiceOnChat}
                onConsumeInitialVoiceOpen={() => setOpenVoiceOnChat(false)}
                initialDraftPrompt={chatDraftPrompt}
                onConsumeInitialDraftPrompt={() => setChatDraftPrompt(null)}
                onOpenCartoonFromPrompt={(storyPrompt, msgLang) => {
                  setPendingCartoonRequest({
                    storyPrompt,
                    language: msgLang,
                    renderEngine: '3d-pbr',
                    autoGenerate: true,
                  });
                  setActiveTab('prompts');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
              />
            )}

            {activeTab === 'agents' && (
              <AgentDashboard
                t={t}
                language={language}
                activeAgent={dashboardAgent}
                viewMode={agentViewMode}
                returnTab={agentReturnTab}
                health={health}
                onSelectAgent={setDashboardAgent}
                onOpenAgentDetails={(id) => handleOpenAgent(id, 'agents')}
                onBackFromDetails={() => {
                  if (agentReturnTab === 'home') {
                    setActiveTab('home');
                  } else {
                    setAgentViewMode('fleet');
                  }
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onShowFleet={() => {
                  setAgentViewMode('fleet');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onOpenAgentInChat={handleOpenAgentInChat}
                agentRuns={agentRuns}
                tasks={autonomousTasks}
                taskActionLoading={taskActionLoading}
                memories={memories}
                memoriesLoading={memoriesLoading}
                memoriesError={memoriesError}
                lastReadBack={lastReadBack}
                workspaceId={user?.uid || getLocalWorkspaceId()}
                firebaseStatus={firebaseStatus}
                userEmail={user?.email || null}
                userId={user?.uid || null}
                runningAgent={runningAgent}
                error={errorBanner}
                onSignInGoogle={() => void handleSignInGoogle()}
                onRefreshMemories={async () => {
                  await refreshMemoriesFromStores(user?.uid ?? null);
                }}
                onVerifyReadBack={handleVerifyMemoryReadBack}
                onRunAgent={handleRunSpecialistAgent}
                onStartTask={handleStartAutonomousTask}
                onDispatchTask={handleDispatchTaskToActivepieces}
                onSendActivepiecesSample={handleSendActivepiecesSample}
                activepiecesStatus={activepiecesStatus}
                onPauseTask={handlePauseAutonomousTask}
                onResumeTask={handleResumeAutonomousTask}
                onCancelTask={handleCancelAutonomousTask}
                onApproveTask={handleApproveTaskAction}
                onRejectTask={handleRejectTaskAction}
                onCloseBrowserSession={handleCloseBrowserSession}
                onSaveMemory={handleSaveMemory}
                onUpdateMemory={handleUpdateMemory}
                onDeleteMemory={handleDeleteMemory}
                ragDocuments={ragDocuments}
                modelProviders={modelProviders}
                workspaceUsage={workspaceUsage}
                workspaceBudget={workspaceBudget}
                onUpdateBudget={handleUpdateBudget}
                onSaveOpenRouterKey={handleSaveOpenRouterKey}
                onClearOpenRouterKey={handleClearOpenRouterKey}
                onRefreshRagAndModels={handleRefreshRagAndModels}
                onGetRagDocument={handleGetRagDocument}
                onIngestRagDocument={handleIngestRagDocument}
                onUpdateRagDocument={handleUpdateRagDocument}
                onDeleteRagDocument={handleDeleteRagDocument}
                onQueryRag={handleQueryRag}
                kgEntities={kgEntities}
                kgRelations={kgRelations}
                orchestrationRuns={orchestrationRuns}
                runningOrchestration={runningOrchestration}
                onGetKgEntity={handleGetKgEntity}
                onCreateKgEntity={handleCreateKgEntity}
                onUpdateKgEntity={handleUpdateKgEntity}
                onDeleteKgEntity={handleDeleteKgEntity}
                onCreateKgRelation={handleCreateKgRelation}
                onDeleteKgRelation={handleDeleteKgRelation}
                onRunOrchestration={handleRunOrchestration}
                onRefreshWorkspace={refreshWorkspace}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                t={t}
                conversations={conversations}
                taskPlans={allTaskPlans}
                agentRuns={agentRuns}
                onOpenConversation={(id) => void handleSelectConversation(id)}
                onDeleteConversation={(id) => void handleDeleteConversation(id)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className={`fixed bottom-0 left-0 right-0 z-40 grid h-[60px] grid-cols-6 items-center border-t backdrop-blur-md pb-safe transition-colors duration-300 md:hidden ${
          isChatTab
            ? 'border-indigo-500/30 bg-[#040616]/95'
            : 'border-emerald-500/20 bg-[#030706]/95'
        }`}
      >
        {(
          [
            { id: 'home', label: t.nav.home, icon: Home },
            { id: 'chat', label: t.nav.chat, icon: MessageSquare },
            { id: 'builder', label: t.nav.appBuilder, icon: Code2 },
            { id: 'prompts', label: t.nav.prompts, icon: Clapperboard },
            { id: 'agents', label: t.nav.agents, icon: Bot },
            { id: 'history', label: t.nav.history, icon: Clock },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'agents') {
                  setAgentViewMode('fleet');
                }
                setActiveTab(item.id);
              }}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? isChatTab
                    ? 'text-sky-300'
                    : 'text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobileNavGlow"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className={`absolute top-0 h-[2px] w-8 rounded-full ${
                    isChatTab
                      ? 'bg-gradient-to-r from-sky-400 to-purple-400'
                      : 'bg-emerald-400'
                  }`}
                />
              )}
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <SetupModal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        t={t}
        health={health}
        geminiTest={geminiTest}
        testingGemini={testingGemini}
        onTestGemini={() => void handleTestGemini()}
        userEmail={user?.email || null}
        firestoreConnected={firestoreConnected}
        onSignInGoogle={() => void handleSignInGoogle()}
        onSignOut={() => void handleSignOut()}
      />
      </div>
    </div>
  );
}
