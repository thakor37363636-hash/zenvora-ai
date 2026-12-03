import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  History,
  ListChecks,
  Loader2,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type { FirebaseConfigStatus } from '../lib/firebase.ts';
import type {
  AgentId,
  ChatMessage,
  Conversation,
  LanguageCode,
  MemoryEntry,
  TaskPlan,
} from '../shared/types.ts';
import { AGENT_VISUALS } from './AgentMeta.ts';
import { MarkdownView } from './MarkdownView.tsx';

interface ChatWorkspaceProps {
  t: TranslationBundle;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  conversations: Conversation[];
  activeConversation: Conversation | null;
  messages: ChatMessage[];
  taskPlans: TaskPlan[];
  memories: MemoryEntry[];
  firebaseStatus: FirebaseConfigStatus;
  userEmail: string | null;
  userId: string | null;
  selectedAgent: AgentId;
  onSelectAgent: (agentId: AgentId) => void;
  useMasterBrain: boolean;
  onToggleMasterBrain: (val: boolean) => void;
  sending: boolean;
  planning: boolean;
  executingStepId: string | null;
  error: string | null;
  onDismissError: () => void;
  onSignInGoogle: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (message: string) => Promise<void>;
  onPreparePlanOnly: (goal: string) => Promise<void>;
  onExecutePlanStep: (planId: string, stepId: string) => Promise<unknown>;
  onRunAllPlanSteps: (plan: TaskPlan) => Promise<void>;
  onSaveMemoryFromMessage: (msg: ChatMessage, precedingUserPrompt?: string) => Promise<void>;
}

export function ChatWorkspace({
  t,
  language,
  onChangeLanguage,
  conversations,
  activeConversation,
  messages,
  taskPlans,
  memories,
  firebaseStatus,
  userEmail,
  userId,
  selectedAgent,
  onSelectAgent,
  useMasterBrain,
  onToggleMasterBrain,
  sending,
  planning,
  executingStepId,
  error,
  onDismissError,
  onSignInGoogle,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onSendMessage,
  onPreparePlanOnly,
  onExecutePlanStep,
  onRunAllPlanSteps,
  onSaveMemoryFromMessage,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [showPlanDrawer, setShowPlanDrawer] = useState(true);
  const [savingMsgIds, setSavingMsgIds] = useState<Record<string, boolean>>({});
  const [savedMsgIds, setSavedMsgIds] = useState<Record<string, boolean>>({});
  const [lastFailedInput, setLastFailedInput] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const latestPlan = taskPlans[0] ?? null;

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending || planning) return;
    setInput('');
    setLastFailedInput(trimmed);
    try {
      await onSendMessage(trimmed);
      setLastFailedInput(null);
    } catch {
      // Error surfaced via parent error banner
    }
  };

  const handlePlanOnly = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending || planning) return;
    setInput('');
    await onPreparePlanOnly(trimmed);
    setShowPlanDrawer(true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleExportMarkdown = () => {
    if (!messages.length) return;
    const title = activeConversation?.title || 'VISHWA AI Session';
    const md = [
      `# ${title}`,
      '',
      ...messages.map(
        (m) =>
          `## ${m.role === 'user' ? 'User' : t.agents[m.agentId]?.name || m.agentId}\n\n${m.content}`
      ),
    ].join('\n\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'vishwa-chat'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveMem = async (msg: ChatMessage, idx: number) => {
    if (savingMsgIds[msg.id]) return;
    const precedingUser =
      msg.role === 'assistant' && idx > 0 && messages[idx - 1]?.role === 'user'
        ? messages[idx - 1].content
        : undefined;

    setSavingMsgIds((prev) => ({ ...prev, [msg.id]: true }));
    try {
      await onSaveMemoryFromMessage(msg, precedingUser);
      setSavedMsgIds((prev) => ({ ...prev, [msg.id]: true }));
    } catch {
      // Do NOT mark as saved if Firestore did not confirm success!
      setSavedMsgIds((prev) => ({ ...prev, [msg.id]: false }));
    } finally {
      setSavingMsgIds((prev) => ({ ...prev, [msg.id]: false }));
    }
  };

  const historyList = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 p-3.5">
        <span className="text-sm font-semibold text-white">{t.chat.conversationsTitle}</span>
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            setMobileHistoryOpen(false);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.nav.newSession}</span>
        </button>
      </div>

      <div className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.chat.searchConversations}
            className="min-h-[40px] w-full rounded-lg border border-slate-800 bg-[#060B0A] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
        {filteredConversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">{t.chat.noConversations}</p>
        ) : (
          filteredConversations.map((conv) => {
            const active = activeConversation?.id === conv.id;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                  active
                    ? 'bg-emerald-500/12 border border-emerald-500/30'
                    : 'border border-transparent hover:bg-slate-900/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    setMobileHistoryOpen(false);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-xs font-medium text-white">{conv.title}</p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {t.agents[conv.activeAgent]?.shortName || conv.activeAgent} ·{' '}
                    {t.languages[conv.language]}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteConversation(conv.id)}
                  aria-label={`${t.chat.deleteConversation} ${conv.title}`}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-rose-950/50 hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex h-[calc(100dvh-118px)] w-full max-w-7xl overflow-hidden md:h-[calc(100dvh-65px)]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-emerald-950/70 bg-[#08100F] lg:block">
        {historyList}
      </aside>

      {/* Mobile History Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-slate-800 bg-[#08100F]">
            <div className="flex items-center justify-end border-b border-slate-800/80 px-3 py-2">
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{historyList}</div>
          </div>
        </div>
      )}

      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#060B0A]">
        {/* Workspace Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-950/60 bg-[#091211] px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label={t.chat.conversationsTitle}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-200 hover:border-emerald-700/60 lg:hidden whitespace-nowrap shrink-0"
            >
              <History className="h-4 w-4 text-emerald-400" />
              <span>{conversations.length}</span>
            </button>

            <div className="flex items-center gap-1 rounded-xl border border-slate-800/90 bg-[#060B0A] p-1">
              {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLanguage(code)}
                  className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    language === code
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.languages[code]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onToggleMasterBrain(!useMasterBrain)}
              title={t.chat.masterBrainHint}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                useMasterBrain
                  ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                  : 'border-slate-800 bg-[#060B0A] text-slate-400 hover:text-white'
              }`}
            >
              <ListChecks className="h-4 w-4" />
              <span>{t.chat.masterBrainToggle}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {latestPlan && (
              <button
                type="button"
                onClick={() => setShowPlanDrawer((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/10 px-3 text-xs font-medium text-blue-200 hover:bg-blue-500/20 whitespace-nowrap shrink-0"
              >
                <ListChecks className="h-4 w-4" />
                <span>{latestPlan.steps.length} Steps</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.chat.exportMarkdown}</span>
              </button>
            )}
          </div>
        </div>

        {/* Agent Selector Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-900 bg-[#070E0D] px-3 py-2 sm:px-5 no-scrollbar">
          {(
            ['master', 'research', 'browser', 'coding', 'memory', 'verification', 'solver'] as AgentId[]
          ).map((agentId) => {
              const visual = AGENT_VISUALS[agentId];
              const Icon = visual.icon;
              const active = selectedAgent === agentId;
              return (
                <button
                  key={agentId}
                  type="button"
                  onClick={() => onSelectAgent(agentId)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? `${visual.accentSurface} ${visual.accentBorder} text-white`
                      : 'border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? visual.accentText : ''}`} />
                  <span>{t.agents[agentId].shortName}</span>
                </button>
              );
            }
          )}
        </div>

        {/* Persistent Memory Status Strip */}
        {(selectedAgent === 'memory' || userId) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900 bg-[#081014] px-3 py-2 text-xs sm:px-5">
            <span className="inline-flex items-center gap-1.5 text-emerald-200 tabular-nums">
              <Database className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                SQLite Memory Vault Active
                {userId && firebaseStatus.configured
                  ? ` + Cloud Sync (${userEmail || userId})`
                  : ''}
                {' · '}
                {memories.length} saved record(s) loaded
              </span>
            </span>
            {firebaseStatus.configured && !userId && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>{t.connectivity.signInGoogle}</span>
              </button>
            )}
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200 sm:mx-5">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!userId && firebaseStatus.configured && (
                <button
                  type="button"
                  onClick={() => {
                    onDismissError();
                    onSignInGoogle();
                  }}
                  className="min-h-[36px] rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {t.connectivity.signInGoogle}
                </button>
              )}
              {lastFailedInput && (
                <button
                  type="button"
                  onClick={() => {
                    onDismissError();
                    void onSendMessage(lastFailedInput);
                  }}
                  className="min-h-[36px] rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  {t.chat.retry}
                </button>
              )}
              <button
                type="button"
                onClick={onDismissError}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-rose-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Master Brain Task Plan Panel */}
        {latestPlan && showPlanDrawer && (
          <div className="mx-3 mt-3 rounded-2xl border border-violet-500/30 bg-[#0A1217] p-4 sm:mx-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">{t.chat.taskPlanTitle}</h3>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      latestPlan.status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : latestPlan.status === 'failed'
                        ? 'bg-rose-500/15 text-rose-300'
                        : latestPlan.status === 'in_progress'
                        ? 'bg-blue-500/15 text-blue-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {latestPlan.status}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  {latestPlan.goal} · {latestPlan.complexity} · {t.languages[latestPlan.language]} ·{' '}
                  {latestPlan.steps.filter((s) => s.status === 'completed').length}/
                  {latestPlan.steps.length} {t.chat.stepCompleted}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {latestPlan.steps.some((s) => s.status !== 'completed') && (
                  <button
                    type="button"
                    disabled={Boolean(executingStepId)}
                    onClick={() => void onRunAllPlanSteps(latestPlan)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{t.chat.runAllSteps}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPlanDrawer(false)}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {latestPlan.steps.map((step) => {
                const visual = AGENT_VISUALS[step.agent];
                const Icon = visual.icon;
                const isRunning = executingStepId === step.id;
                return (
                  <div
                    key={step.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#060B0E] p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                          <Icon className={`h-3.5 w-3.5 ${visual.accentText}`} />
                          <span>
                            {step.stepNumber}. {t.agents[step.agent].shortName}
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            step.status === 'completed'
                              ? 'text-emerald-400'
                              : step.status === 'failed'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {step.status === 'completed'
                            ? t.chat.stepCompleted
                            : step.status === 'failed'
                            ? t.chat.stepFailed
                            : t.chat.stepPending}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-white">{step.title}</p>
                      <p className="mt-1 text-xs text-slate-400">{step.action}</p>
                      {step.output && (
                        <div className="mt-2 max-h-28 overflow-y-auto rounded-lg border border-slate-800/80 bg-[#081012] p-2 text-xs text-slate-300">
                          <MarkdownView content={step.output} />
                        </div>
                      )}
                      {step.sources && step.sources.length > 0 && (
                        <div className="mt-2 space-y-1 rounded-lg border border-slate-800/80 bg-[#070E12] p-2 text-[11px] text-slate-400">
                          <p className="font-medium text-slate-300">
                            Web Sources ({step.sources.length})
                          </p>
                          {step.sources.slice(0, 3).map((src) => (
                            <a
                              key={src.id + src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 truncate text-emerald-300 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.title}</span>
                              <span className="shrink-0 text-slate-500">({src.fetchStatus})</span>
                            </a>
                          ))}
                        </div>
                      )}
                      {step.browserActions && step.browserActions.length > 0 && (
                        <div className="mt-2 space-y-1 rounded-lg border border-cyan-900/60 bg-cyan-950/20 p-2 text-[11px] text-cyan-200">
                          <p className="font-medium text-cyan-100">
                            {t.taskCenter.browserActionsTitle} ({step.browserActions.length})
                          </p>
                          {step.browserActions.slice(0, 3).map((act) => (
                            <p key={act.id} className="truncate text-slate-300">
                              {act.step}. [{act.type}] {act.status} — {act.target}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                    {step.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={Boolean(executingStepId)}
                        onClick={() => void onExecutePlanStep(latestPlan.id, step.id)}
                        className="mt-2.5 inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
                      >
                        {isRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        <span>{t.chat.executeStep}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
                <AGENT_VISUALS.master.icon className="h-7 w-7 text-emerald-400" />
              </div>
              <h2 className="mt-4 text-xl font-semibold text-white">{t.chat.emptyTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{t.chat.emptyBody}</p>
              <div className="mt-6 flex w-full flex-col gap-2">
                {t.hero.samples.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void onSendMessage(s)}
                    className="min-h-[44px] rounded-xl border border-slate-800 bg-[#0A1312] px-4 py-2.5 text-left text-xs text-slate-300 hover:border-emerald-500/50 hover:text-white transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-5">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const visual = AGENT_VISUALS[msg.agentId] || AGENT_VISUALS.master;
                const Icon = visual.icon;
                const isSaving = Boolean(savingMsgIds[msg.id]);
                const isSaved = Boolean(savedMsgIds[msg.id]);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`w-full rounded-2xl border p-4 sm:p-5 ${
                        isUser
                          ? 'max-w-2xl border-emerald-800/50 bg-[#0D1E1B]'
                          : 'border-slate-800/90 bg-[#0A1214]'
                      }`}
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <div className="flex items-center gap-2">
                          {!isUser && <Icon className={`h-4 w-4 ${visual.accentText}`} />}
                          <span className="font-medium text-slate-200">
                            {isUser ? 'You' : t.agents[msg.agentId]?.name || msg.agentId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{t.languages[msg.language]}</span>
                          {msg.latencyMs ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {(msg.latencyMs / 1000).toFixed(2)}s
                              </span>
                            </>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleSaveMem(msg, idx)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-emerald-600/50 hover:text-white disabled:opacity-60 transition-colors"
                        >
                          {isSaving ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                              <span>Saving &amp; verifying…</span>
                            </>
                          ) : isSaved ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-300">{t.chat.savedToMemory}</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="h-3.5 w-3.5" />
                              <span>{t.chat.saveToMemory}</span>
                            </>
                          )}
                        </button>
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-white">
                          {msg.content}
                        </p>
                      ) : (
                        <MarkdownView content={msg.content} />
                      )}

                      {!isUser && msg.ragCitations && msg.ragCitations.length > 0 && (
                        <details className="mt-3 rounded-xl border border-emerald-900/50 bg-[#07100F] px-3 py-2 text-xs">
                          <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-emerald-300 select-none">
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              RAG Sources ({msg.ragCitations.length})
                            </span>
                          </summary>
                          <div className="mt-2 space-y-2 border-t border-slate-800/80 pt-2">
                            {msg.ragCitations.map((cit) => (
                              <div
                                key={cit.chunkId}
                                className="rounded-lg border border-slate-800/70 bg-[#060B0A] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-emerald-200">
                                    [{cit.citationId}] {cit.title}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {cit.sourceType} · score {cit.hybridScore.toFixed(2)}
                                    {cit.trustLevel === 'untrusted_external'
                                      ? ' · untrusted'
                                      : ''}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                                  {cit.snippet}
                                </p>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}

                      {!isUser && msg.kgFacts && msg.kgFacts.length > 0 && (
                        <details className="mt-2 rounded-xl border border-cyan-900/50 bg-[#07100F] px-3 py-2 text-xs">
                          <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-cyan-300 select-none">
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Knowledge Graph Facts ({msg.kgFacts.length})
                            </span>
                          </summary>
                          <div className="mt-2 space-y-2 border-t border-slate-800/80 pt-2">
                            {msg.kgFacts.map((fact) => (
                              <div
                                key={fact.entityId}
                                className="rounded-lg border border-slate-800/70 bg-[#060B0A] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-cyan-200">
                                    [{fact.citationId}] {fact.name}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {fact.entityType} · {Math.round(fact.confidence * 100)}% · {fact.sourceSummary}
                                  </span>
                                </div>
                                {fact.description && (
                                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                                    {fact.description}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}

                      {msg.taskPlan && (() => {
                        const syncedPlan =
                          taskPlans.find((p) => p.id === msg.taskPlan?.id) || msg.taskPlan;
                        const completedCount = syncedPlan.steps.filter(
                          (s) => s.status === 'completed'
                        ).length;
                        const failedCount = syncedPlan.steps.filter(
                          (s) => s.status === 'failed'
                        ).length;
                        return (
                          <div className="mt-4 border-t border-slate-800/80 pt-3">
                            <p
                              className={`flex items-center gap-1.5 text-xs font-medium ${
                                failedCount > 0 || syncedPlan.status === 'failed'
                                  ? 'text-rose-300'
                                  : syncedPlan.status === 'completed'
                                  ? 'text-emerald-300'
                                  : 'text-violet-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>
                                {t.chat.taskPlanTitle}: {syncedPlan.steps.length} steps ·{' '}
                                {completedCount}/{syncedPlan.steps.length} {t.chat.stepCompleted}
                                {failedCount > 0 ? ` · ${failedCount} ${t.chat.stepFailed}` : ''}
                              </span>
                            </p>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}

              {(sending || planning) && (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-800/50 bg-[#0A1412] p-4 text-xs text-emerald-200">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  <span>{planning ? t.chat.planning : t.chat.sending}</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-emerald-950/70 bg-[#08100F] px-3 py-3 sm:px-5"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.chat.inputPlaceholder}
              aria-label={t.chat.inputPlaceholder}
              className="min-h-[48px] max-h-36 flex-1 resize-none rounded-xl border border-slate-700/80 bg-[#060B0A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePlanOnly}
                disabled={!input.trim() || sending || planning}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/12 px-3.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 disabled:opacity-50 sm:flex-none whitespace-nowrap shrink-0"
              >
                <ListChecks className="h-4 w-4" />
                <span>{t.chat.preparePlan}</span>
              </button>
              <button
                type="submit"
                disabled={!input.trim() || sending || planning}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 sm:flex-none whitespace-nowrap shrink-0"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>{t.chat.send}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
