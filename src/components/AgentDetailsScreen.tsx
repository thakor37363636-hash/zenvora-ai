import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  BrainCircuit,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type {
  AgentId,
  AgentRun,
  LanguageCode,
  MemoryCategory,
  OrchestrationRun,
  SpecialistAgentId,
  SystemHealth,
} from '../shared/types.ts';
import { SPECIALIST_AGENT_DETAILS } from './AgentDetailsMeta.ts';
import { AGENT_VISUALS } from './AgentMeta.ts';
import { GlassCard3D } from './GlassCard3D.tsx';
import { HolographicOrb3D } from './HolographicOrb3D.tsx';
import { MarkdownView } from './MarkdownView.tsx';
import { VisualReviewPanel } from './VisualReviewPanel.tsx';

interface AgentDetailsScreenProps {
  t: TranslationBundle;
  language: LanguageCode;
  agentId: SpecialistAgentId;
  returnTab: 'home' | 'agents';
  health: SystemHealth | null;
  agentRuns: AgentRun[];
  runningAgent: boolean;
  runningOrchestration: boolean;
  error: string | null;
  onBack: () => void;
  onShowFleet: () => void;
  onRunAgent: (agentId: SpecialistAgentId, prompt: string) => Promise<AgentRun | null>;
  onOpenInMasterBrainChat: (agentId: AgentId, draftPrompt?: string) => void;
  onRunMasterBrainOrchestration?: (payload: {
    goal: string;
    useGemini?: boolean;
  }) => Promise<OrchestrationRun | null>;
  onSaveMemory: (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<void>;
  onRefreshWorkspace?: () => Promise<void> | void;
}

export function AgentDetailsScreen({
  t,
  language,
  agentId,
  returnTab,
  health,
  agentRuns,
  runningAgent,
  runningOrchestration,
  error,
  onBack,
  onShowFleet,
  onRunAgent,
  onOpenInMasterBrainChat,
  onRunMasterBrainOrchestration,
  onSaveMemory,
  onRefreshWorkspace,
}: AgentDetailsScreenProps) {
  const [taskInput, setTaskInput] = useState('');
  const [latestRun, setLatestRun] = useState<AgentRun | null>(null);
  const [latestOrchestration, setLatestOrchestration] = useState<OrchestrationRun | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    setTaskInput('');
    setLatestRun(null);
    setLatestOrchestration(null);
  }, [agentId]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const info = t.agents[agentId];
  const visual = AGENT_VISUALS[agentId];
  const Icon = visual.icon;
  const spec = SPECIALIST_AGENT_DETAILS[agentId];

  const agentHistory = agentRuns.filter((r) => r.agentId === agentId);
  const displayedRun =
    latestRun && latestRun.agentId === agentId ? latestRun : agentHistory[0] ?? null;

  const currentStatusText = !isOnline
    ? 'Offline — Direct execution paused until reconnected'
    : runningAgent
    ? 'Executing live task...'
    : runningOrchestration
    ? 'Coordinating via Master Brain...'
    : spec.executionChannel === 'live_research'
    ? health?.gemini.configured
      ? 'Ready · Live Web Research + Gemini Synthesis'
      : 'Ready · Live Web Research + $0 Structured Fallback'
    : spec.executionChannel === 'browser_driver'
    ? 'Ready · Secure SSRF-Guarded Browser Runner'
    : spec.executionChannel === 'local_first_rag'
    ? 'Ready · $0 Local-First SQLite / RAG + Optional LLM'
    : health?.gemini.configured
    ? 'Ready · Live Gemini / OpenRouter + $0 Fallback'
    : 'Ready · $0 Local Deterministic Fallback Active';

  const handleRunSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = taskInput.trim();
    if (!trimmed || runningAgent || !isOnline || !spec.supportsDirectExecution) return;
    const result = await onRunAgent(agentId, trimmed);
    if (result) {
      setLatestRun(result);
    }
  };

  const handleOrchestrateGoal = async () => {
    if (!onRunMasterBrainOrchestration || runningOrchestration || !isOnline) return;
    const goal = taskInput.trim() || info.samplePrompt;
    const run = await onRunMasterBrainOrchestration({
      goal,
      useGemini: Boolean(health?.gemini.configured),
    });
    if (run) {
      setLatestOrchestration(run);
    }
  };

  return (
    <div
      data-testid="agent-details-screen"
      data-agent-id={agentId}
      className="mx-auto w-full max-w-6xl space-y-6 px-3.5 py-5 sm:px-6 lg:py-8"
    >
      {/* Top Navigation Row: Working Back Button + Quick Fleet Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          data-testid="agent-details-back"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/35 bg-[#040B09] px-4 py-2 text-xs font-semibold text-emerald-200 hover:border-emerald-400/70 hover:bg-emerald-950/50 hover:text-white transition-all"
        >
          <ArrowLeft className="h-4 w-4 text-emerald-400" />
          <span>{returnTab === 'home' ? 'Back to Home' : 'Back to All 21 Agents'}</span>
        </button>

        {returnTab === 'home' && (
          <button
            type="button"
            onClick={onShowFleet}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-500/35 bg-[#040914] px-4 py-2 text-xs font-semibold text-sky-200 hover:border-sky-400/70 hover:text-white transition-all"
          >
            <Layers className="h-4 w-4 text-sky-400" />
            <span>Browse All 21 Agents</span>
          </button>
        )}
      </div>

      {/* Dedicated Agent 3D Glass Identity Header Card */}
      <GlassCard3D
        tone="prism"
        glowHex={visual.glowHex}
        interactive={false}
        className="rounded-2xl p-5 sm:p-7"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border ${visual.accentSurface} ${visual.accentBorder} shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]`}
            >
              <Icon className={`h-7 w-7 ${visual.accentText}`} />
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-300">{spec.code}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className={`font-semibold ${visual.accentText}`}>{info.role}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-400">{t.languages[language]}</span>
              </div>
              <h1 className="text-2xl font-bold text-white sm:text-3xl font-display">
                {info.name}
              </h1>
              <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
                {info.description}
              </p>
              <p className="pt-1 text-xs font-medium text-emerald-300">
                Status: {currentStatusText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start rounded-2xl border border-slate-800/80 bg-[#03070A]/90 px-4 py-3 sm:self-center shrink-0">
            <div className="h-14 w-14 shrink-0 rounded-full border border-emerald-500/30 bg-[#020506]">
              <HolographicOrb3D
                state={runningAgent || runningOrchestration ? 'thinking' : 'idle'}
                interactive={false}
                compact
                className="h-full w-full"
                label={`${info.name} Status Core`}
              />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-white">Agent Telemetry</p>
              <p className="text-slate-400 tabular-nums">{agentHistory.length} saved run(s)</p>
              {displayedRun && (
                <p
                  className={`mt-0.5 font-medium tabular-nums ${
                    displayedRun.status === 'failed' ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  Last: {displayedRun.status} ({(displayedRun.durationMs / 1000).toFixed(2)}s)
                </p>
              )}
            </div>
          </div>
        </div>
      </GlassCard3D>

      {/* Responsibilities & Verified Capabilities */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <GlassCard3D
          tone="emerald"
          glowHex={visual.glowHex}
          interactive={false}
          className="rounded-2xl p-5 sm:p-6 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Sparkles className={`h-4 w-4 ${visual.accentText}`} />
            <span>Core Responsibilities</span>
          </h2>
          <ul className="space-y-2 text-sm leading-relaxed text-slate-300">
            {spec.responsibilities.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current ${visual.accentText}`} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </GlassCard3D>

        <GlassCard3D
          tone="bluepurple"
          glowHex="#38BDF8"
          interactive={false}
          className="rounded-2xl p-5 sm:p-6 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Terminal className="h-4 w-4 text-sky-300" />
            <span>Verified Capabilities</span>
          </h2>
          <ul className="space-y-2 text-sm leading-relaxed text-slate-300">
            {spec.capabilities.map((cap, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-sky-400" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </GlassCard3D>
      </section>

      {/* Master Brain Architecture Connection */}
      {spec.supportsMasterBrainOrchestration && (
        <GlassCard3D
          tone="bluepurple"
          glowHex="#A855F7"
          interactive={false}
          className="rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-purple-300">
                <BrainCircuit className="h-4 w-4" />
                <span>MASTER BRAIN INTEGRATION · UNIVERSAL WORKFLOW v1.0</span>
              </div>
              <p className="text-sm leading-relaxed text-slate-200 max-w-3xl">
                {spec.masterBrainRole}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenInMasterBrainChat(agentId, taskInput.trim() || undefined)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-400/45 bg-sky-500/18 px-4 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-500/28 transition-colors"
              >
                <BrainCircuit className="h-4 w-4 text-sky-300" />
                <span>Open in Brain Chat</span>
              </button>

              {onRunMasterBrainOrchestration && (
                <button
                  type="button"
                  disabled={runningOrchestration || !isOnline}
                  onClick={() => void handleOrchestrateGoal()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50 transition-all"
                >
                  {runningOrchestration ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Workflow className="h-4 w-4" />
                  )}
                  <span>
                    {runningOrchestration ? 'Orchestrating...' : 'Orchestrate via Master Brain'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {latestOrchestration && (
            <div className="rounded-xl border border-purple-500/35 bg-[#050716] p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-purple-200">
                  Master Brain Orchestration Result · {latestOrchestration.status}
                </span>
                <span className="text-slate-400 tabular-nums">
                  {latestOrchestration.subtasks.length} steps ·{' '}
                  {(latestOrchestration.durationMs / 1000).toFixed(2)}s
                </span>
              </div>
              <MarkdownView content={latestOrchestration.finalAnswer} />
            </div>
          )}
        </GlassCard3D>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Real Execution Connection: Task Input + Run Agent + Verified Output */}
      {spec.supportsDirectExecution && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <GlassCard3D
            tone="prism"
            glowHex={visual.glowHex}
            interactive={false}
            className="rounded-2xl p-5 sm:p-6 lg:col-span-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-white">Execute {info.shortName}</h2>
              <p className="mt-1 text-xs text-emerald-300/90">{spec.executionEndpointLabel}</p>
            </div>

            <form onSubmit={handleRunSubmit} className="space-y-3">
              <label
                htmlFor={`agent-task-input-${agentId}`}
                className="block text-xs font-medium text-slate-300"
              >
                {t.agentDashboard.promptLabel}
              </label>
              <textarea
                id={`agent-task-input-${agentId}`}
                rows={5}
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                placeholder={info.samplePrompt}
                className="w-full rounded-xl border border-slate-700/80 bg-[#030709] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTaskInput(info.samplePrompt)}
                  className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#050A0D] px-3.5 text-xs font-medium text-slate-300 hover:border-emerald-500/50 hover:text-white transition-colors"
                >
                  Load Example
                </button>
                <button
                  type="submit"
                  disabled={!taskInput.trim() || runningAgent || !isOnline}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${visual.buttonBg}`}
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

          <GlassCard3D
            tone="prism"
            glowHex="#38BDF8"
            interactive={false}
            className="flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
              <h2 className="text-sm font-semibold text-white">{t.agentDashboard.latestOutput}</h2>
              {displayedRun && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
                  <span
                    className={`font-semibold uppercase ${
                      displayedRun.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {displayedRun.status}
                  </span>
                  <span>{(displayedRun.durationMs / 1000).toFixed(2)}s</span>
                  {displayedRun.modelUsed && (
                    <span className="text-sky-300">{displayedRun.modelUsed}</span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveMemory({
                        category: 'project',
                        title: `${info.shortName}: ${displayedRun.prompt.slice(0, 50)}`,
                        content: displayedRun.output.slice(0, 1200),
                      })
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#050A0D] px-2.5 text-xs text-slate-300 hover:border-emerald-500/50 hover:text-white"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>{t.chat.saveToMemory}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 flex-1">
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
                          <span>Verification Agent: {displayedRun.verification.verdict}</span>
                        </span>
                        {displayedRun.verification.sourceAuditStatus && (
                          <span className="text-[11px] uppercase text-slate-300">
                            Sources: {displayedRun.verification.sourceAuditStatus}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-slate-200">{displayedRun.verification.summary}</p>
                    </div>
                  )}

                  {displayedRun.sources && displayedRun.sources.length > 0 && (
                    <div className="rounded-xl border border-slate-800/80 bg-[#050A0E] p-3.5 text-xs space-y-2">
                      <p className="font-semibold text-slate-200">
                        Retrieved Web Sources ({displayedRun.sources.length})
                      </p>
                      {displayedRun.sources.slice(0, 6).map((src) => (
                        <a
                          key={src.id + src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 truncate text-emerald-300 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate">{src.title}</span>
                          <span className="shrink-0 text-slate-400">({src.fetchStatus})</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {displayedRun.toolExecutions && displayedRun.toolExecutions.length > 0 && (
                    <div
                      data-testid="agent-tool-executions"
                      className="rounded-xl border border-sky-900/60 bg-[#040911] p-3.5 text-xs space-y-2"
                    >
                      <p className="font-semibold text-sky-200">
                        Executed Tool Pipeline ({displayedRun.toolExecutions.length})
                      </p>
                      <div className="space-y-1.5">
                        {displayedRun.toolExecutions.map((toolRec, idx) => (
                          <div
                            key={`${toolRec.toolId}-${toolRec.action}-${idx}`}
                            className="flex flex-col gap-0.5 rounded-lg border border-slate-800/70 bg-[#03070D] px-3 py-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-slate-200">
                                {toolRec.toolId}.{toolRec.action}
                              </span>
                              <span
                                className={`font-semibold uppercase text-[10px] ${
                                  toolRec.status === 'completed'
                                    ? 'text-emerald-400'
                                    : toolRec.status === 'disconnected'
                                    ? 'text-amber-300'
                                    : toolRec.status === 'requires_approval'
                                    ? 'text-sky-300'
                                    : 'text-rose-400'
                                }`}
                              >
                                {toolRec.status} · {toolRec.durationMs}ms
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400">{toolRec.summary}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="py-10 text-sm text-slate-400">
                  No runs recorded yet for {info.name}. Enter a real task on the left and tap{' '}
                  <span className="font-semibold text-white">{t.agentDashboard.runAgent}</span> to
                  execute via {spec.code}.
                </p>
              )}
            </div>
          </GlassCard3D>
        </section>
      )}
      {/* SIMA 2 Visual Review & Closed-Loop Action Agent Inspector (BROWSER-010) */}
      {agentId === 'browser' && (
        <VisualReviewPanel
          language={language}
          health={health}
          initialRun={displayedRun}
          onMissionComplete={onRefreshWorkspace}
        />
      )}
    </div>
  );
}
