import {
  AlertCircle,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  Globe,
  Loader2,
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
  LanguageCode,
  MemoryCategory,
  MemoryEntry,
  MemoryReadBackReport,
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
    </div>
  );
}
