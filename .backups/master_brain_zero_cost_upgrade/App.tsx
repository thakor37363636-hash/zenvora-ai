import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Home,
  MessageSquare,
  Plus,
  Settings2,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentDashboard } from './components/AgentDashboard.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { HomeDashboard } from './components/HomeDashboard.tsx';
import { SetupModal } from './components/SetupModal.tsx';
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
  getFirebaseConfigStatus,
  signInWithGoogle,
  signOutUser,
  subscribeToUserMemories,
  syncConversationToCloud,
  syncMessageToCloud,
  syncTaskPlanToCloud,
  testFirestoreConnection,
  updateMemoryInFirestore,
} from './lib/firebase.ts';
import type {
  AgentId,
  AgentRun,
  AutonomousTask,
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
  TaskPlan,
} from './shared/types.ts';

type ActiveTab = 'home' | 'chat' | 'agents' | 'history';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('vishwa_language');
    return saved === 'hi' || saved === 'gu' || saved === 'en' ? saved : 'en';
  });

  const t = TRANSLATIONS[language];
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
  const [ragDocuments, setRagDocuments] = useState<RagDocument[]>([]);
  const [modelProviders, setModelProviders] = useState<ModelProviderStatus[]>([]);
  const [kgEntities, setKgEntities] = useState<KgEntity[]>([]);
  const [kgRelations, setKgRelations] = useState<KgRelation[]>([]);
  const [orchestrationRuns, setOrchestrationRuns] = useState<OrchestrationRun[]>([]);
  const [runningOrchestration, setRunningOrchestration] = useState(false);

  const [chatAgent, setChatAgent] = useState<AgentId>('master');
  const [dashboardAgent, setDashboardAgent] = useState<SpecialistAgentId>('research');
  const [useMasterBrain, setUseMasterBrain] = useState(true);

  const [sendingChat, setSendingChat] = useState(false);
  const [planningTask, setPlanningTask] = useState(false);
  const [executingStepId, setExecutingStepId] = useState<string | null>(null);
  const [runningAgent, setRunningAgent] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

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
  const memoriesRef = useRef<MemoryEntry[]>([]);
  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);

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
      const [h, convs, plans, runs, mems, taskRes, ragRes, modelsRes, kgEntRes, kgRelRes, orchRes] =
        await Promise.all([
          api.getHealth(),
          api.listConversations(),
          api.listTaskPlans(),
          api.listAgentRuns(),
          api.listMemories(),
          api.listTasks().catch(() => ({ tasks: [] as AutonomousTask[], workspaceId: wsId })),
          api.listRagDocuments().catch(() => ({ documents: [] as RagDocument[], workspaceId: wsId, storage: 'sqlite' })),
          api.getModelStatus().catch(() => ({ ok: false, providers: [] as ModelProviderStatus[], timestamp: '' })),
          api.listKgEntities().catch(() => ({ entities: [] as KgEntity[], workspaceId: wsId })),
          api.listKgRelations().catch(() => ({ relations: [] as KgRelation[], workspaceId: wsId })),
          api.listOrchestrationRuns().catch(() => ({ runs: [] as OrchestrationRun[], workspaceId: wsId })),
        ]);
      setHealth(h);
      setConversations(convs.conversations);
      setAllTaskPlans(plans.taskPlans);
      setAgentRuns(runs.runs);
      setAutonomousTasks(taskRes.tasks);
      setRagDocuments(ragRes.documents);
      setKgEntities(kgEntRes.entities);
      setKgRelations(kgRelRes.relations);
      setOrchestrationRuns(orchRes.runs);
      if (modelsRes.providers.length > 0) {
        setModelProviders(modelsRes.providers);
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
            const cloudMsg =
              cloudErr instanceof Error ? cloudErr.message : 'Firestore sync unavailable.';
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
        setMemoriesError(`Cloud sync listener: ${err.message}`);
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

  const handleSendMessage = async (text: string) => {
    if (inFlightLocksRef.current.chat) {
      setErrorBanner(t.feedback.duplicateBlocked);
      throw new Error(t.feedback.duplicateBlocked);
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorBanner(t.feedback.offlineWriteBlocked);
      throw new Error(t.feedback.offlineWriteBlocked);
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
      }
      cacheConversationDetail(
        getLocalWorkspaceId(),
        res.conversation.id,
        nextMessages,
        nextPlans
      );

      if (user) {
        void syncConversationToCloud(user.uid, res.conversation);
        void syncMessageToCloud(user.uid, res.userMessage);
        void syncMessageToCloud(user.uid, res.assistantMessage);
        if (res.taskPlan) void syncTaskPlanToCloud(user.uid, res.taskPlan);
      }

      await refreshWorkspace();
      showToast(t.feedback.chatSuccess);
    } catch (err) {
      const msg = formatFrontendError(err, 'Failed to send message.');
      setErrorBanner(msg);
      throw err;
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
      if (!activeConversation) {
        const convData = await api.getConversation(res.conversationId);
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
      if (user) {
        void syncTaskPlanToCloud(user.uid, res.taskPlan);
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

  const handleExecutePlanStep = async (
    planId: string,
    stepId: string
  ): Promise<{ ok: boolean; taskPlan?: TaskPlan }> => {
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
        memories: retrievedMemories,
      });
      const updatedPlans = taskPlans.map((p) => (p.id === planId ? res.taskPlan : p));
      setTaskPlans(updatedPlans);
      if (activeConversation) {
        cacheConversationDetail(
          getLocalWorkspaceId(),
          activeConversation.id,
          messages,
          updatedPlans
        );
      }
      if (user) {
        void syncTaskPlanToCloud(user.uid, res.taskPlan);
      }
      await refreshWorkspace();
      const executedStep = res.taskPlan.steps.find((s) => s.id === stepId);
      if (executedStep?.status === 'failed') {
        const failDetail =
          res.verification?.failures?.[0] ||
          res.verification?.summary ||
          'Verification Agent reported issues.';
        setErrorBanner(`Step ${executedStep.stepNumber} failed verification: ${failDetail}`);
        return { ok: false, taskPlan: res.taskPlan };
      }
      showToast(t.feedback.stepExecuted);
      return { ok: true, taskPlan: res.taskPlan };
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Step execution failed.'));
      await refreshWorkspace();
      return { ok: false };
    } finally {
      inFlightLocksRef.current.plan = false;
      setExecutingStepId(null);
    }
  };

  const handleRunAllPlanSteps = async (plan: TaskPlan) => {
    for (const step of plan.steps) {
      if (step.status !== 'completed') {
        const result = await handleExecutePlanStep(plan.id, step.id);
        if (!result.ok) {
          break;
        }
      }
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

  const handleOpenAgent = (agentId: AgentId) => {
    if (agentId === 'master') {
      setChatAgent('master');
      setUseMasterBrain(true);
      setActiveTab('chat');
      return;
    }
    setDashboardAgent(agentId);
    setActiveTab('agents');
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
        captureScreenshot: payload.captureScreenshot,
        allowedDomains: payload.allowedDomains,
        blockedDomains: payload.blockedDomains,
        waitForCompletion: false,
      });
      setAutonomousTasks((prev) => [
        res.task,
        ...prev.filter((item) => item.task_id !== res.task.task_id),
      ]);
      void refreshWorkspace();
      return res.task;
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to start autonomous task.'));
      return null;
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
            `Saved to SQLite (read-back verified). Cloud Firestore sync skipped: ${
              cloudErr instanceof Error ? cloudErr.message : 'Sync failed'
            }`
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
            `Updated in SQLite (read-back verified). Cloud Firestore sync skipped: ${
              cloudErr instanceof Error ? cloudErr.message : 'Sync failed'
            }`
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
    } catch (err) {
      setErrorBanner(formatFrontendError(err, 'Failed to refresh RAG index & model status.'));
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

  return (
    <div className="min-h-dvh bg-[#060B0A] text-slate-100 pb-16 md:pb-0">
      {/* Desktop 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 hidden h-16 items-center justify-between gap-8 border-b border-emerald-950/80 bg-[#060B0A]/90 px-6 backdrop-blur-md md:flex">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="text-left text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
        >
          {t.brand}
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-300">
          {(
            [
              { id: 'home', label: t.nav.home },
              { id: 'chat', label: t.nav.chat },
              { id: 'agents', label: t.nav.agents },
              { id: 'history', label: t.nav.history },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[40px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'border-emerald-400 text-white'
                  : 'border-transparent text-slate-400 hover:border-slate-700 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t.nav.newSession}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (52px) */}
      <header className="sticky top-0 z-40 flex h-[52px] items-center justify-between border-b border-emerald-950/80 bg-[#060B0A]/95 px-4 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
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

      {/* Main Content Viewport */}
      <main>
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
            onOpenAgent={handleOpenAgent}
            onOpenConversation={(id) => void handleSelectConversation(id)}
            onOpenSetup={() => setSetupOpen(true)}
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
            onSaveMemoryFromMessage={handleSaveMemoryFromMessage}
          />
        )}

        {activeTab === 'agents' && (
          <AgentDashboard
            t={t}
            language={language}
            activeAgent={dashboardAgent}
            onSelectAgent={setDashboardAgent}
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
            onCancelTask={handleCancelAutonomousTask}
            onApproveTask={handleApproveTaskAction}
            onRejectTask={handleRejectTaskAction}
            onCloseBrowserSession={handleCloseBrowserSession}
            onSaveMemory={handleSaveMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            ragDocuments={ragDocuments}
            modelProviders={modelProviders}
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
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-[60px] grid-cols-4 items-center border-t border-emerald-950/80 bg-[#060B0A]/95 backdrop-blur-md pb-safe md:hidden"
      >
        {(
          [
            { id: 'home', label: t.nav.home, icon: Home },
            { id: 'chat', label: t.nav.chat, icon: MessageSquare },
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
              onClick={() => setActiveTab(item.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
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
  );
}
