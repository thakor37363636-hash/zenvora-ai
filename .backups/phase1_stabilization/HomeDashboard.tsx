import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  Play,
  RefreshCw,
  Settings2,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type {
  AgentId,
  Conversation,
  GeminiTestResult,
  LanguageCode,
  SystemHealth,
} from '../shared/types.ts';
import { AGENT_VISUALS, SPECIALIST_AGENTS } from './AgentMeta.ts';

interface HomeDashboardProps {
  t: TranslationBundle;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  health: SystemHealth | null;
  memoriesCount: number;
  geminiTest: GeminiTestResult | null;
  testingGemini: boolean;
  onTestGemini: () => void;
  conversations: Conversation[];
  userEmail: string | null;
  onSignInGoogle: () => void;
  onLaunchPrompt: (prompt: string) => void;
  onOpenAgent: (agentId: AgentId) => void;
  onOpenConversation: (conversationId: string) => void;
  onOpenSetup: () => void;
}

export function HomeDashboard({
  t,
  language,
  onChangeLanguage,
  health,
  memoriesCount,
  geminiTest,
  testingGemini,
  onTestGemini,
  conversations,
  userEmail,
  onSignInGoogle,
  onLaunchPrompt,
  onOpenAgent,
  onOpenConversation,
  onOpenSetup,
}: HomeDashboardProps) {
  const [quickPrompt, setQuickPrompt] = useState('');
  const [imgError, setImgError] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) return;
    onLaunchPrompt(trimmed);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-6 sm:px-6 lg:py-10">
      {/* Workspace Language & System Toolbar (kept out of 3-zone top bar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-950/60 pb-4">
        <div className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-[#0A1312] p-1">
          {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLanguage(code)}
              className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                language === code
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              {t.languages[code]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenSetup}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-800 bg-[#0C1716] px-4 py-2 text-xs font-medium text-slate-200 hover:border-emerald-700/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Settings2 className="h-4 w-4 text-emerald-400" />
          <span>{t.nav.setup}</span>
        </button>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-950/70 bg-[#0A1312] p-6 sm:p-8 lg:col-span-7">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-emerald-400">
              {t.hero.kicker}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.65rem] lg:leading-[1.15] [text-wrap:balance]">
              {t.hero.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              {t.hero.subtitle}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder={t.hero.promptPlaceholder}
                aria-label={t.hero.promptPlaceholder}
                className="min-h-[48px] flex-1 rounded-xl border border-slate-700/80 bg-[#060B0A] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickPrompt.trim()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{t.hero.launchButton}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="pt-2">
              <p className="mb-2 text-xs font-medium text-slate-400">
                {t.hero.samplePromptsLabel}
              </p>
              <div className="flex flex-col gap-2">
                {t.hero.samples.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onLaunchPrompt(sample)}
                    className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#070E0D] px-3.5 py-2.5 text-left text-xs text-slate-300 hover:border-blue-500/40 hover:text-white transition-colors"
                  >
                    <span className="line-clamp-2">{sample}</span>
                    <Play className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  </button>
                ))}
              </div>
            </div>
          </form>
        </div>

        {/* Hero Visual Anchor */}
        <div className="relative flex min-h-[260px] flex-col justify-end overflow-hidden rounded-2xl border border-emerald-950/70 bg-[#081010] lg:col-span-5">
          {!imgError ? (
            <img
              src="/src/assets/images/vishwa_neural_lattice_1794835616515.jpg"
              alt="VISHWA AI geometric neural lattice representing multi-agent orchestration"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-emerald-950/60 via-slate-950 to-violet-950/60">
              <svg
                viewBox="0 0 200 200"
                className="h-44 w-44 text-emerald-400/50"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              >
                <polygon points="100,15 175,58 175,142 100,185 25,142 25,58" />
                <polygon points="100,45 150,73 150,127 100,155 50,127 50,73" />
                <line x1="100" y1="15" x2="100" y2="185" />
                <line x1="25" y1="58" x2="175" y2="142" />
                <line x1="175" y1="58" x2="25" y2="142" />
              </svg>
            </div>
          )}
          <div className="relative z-10 bg-gradient-to-t from-[#050A09] via-[#050A09]/85 to-transparent p-6 pt-16">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>Master Brain</span>
              <span aria-hidden="true">·</span>
              <span>5 Specialist Agents</span>
              <span aria-hidden="true">·</span>
              <span>EN / HI / GU</span>
            </div>
            <p className="mt-1.5 text-lg font-semibold text-white">
              {t.brand} — {t.tagline}
            </p>
            <button
              type="button"
              onClick={() => onOpenAgent('research')}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700/80 bg-[#0A1312]/90 px-4 py-2 text-xs font-medium text-white hover:border-violet-500/60 transition-colors"
            >
              <span>{t.hero.openAgentsButton}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Persistent Database Metrics Row */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1413] p-4">
          <p className="text-xs text-slate-400">{t.metrics.conversations}</p>
          <p className="mt-1 text-2xl font-bold text-white tabular-nums">
            {health?.database.conversations ?? conversations.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1413] p-4">
          <p className="text-xs text-slate-400">{t.metrics.memories}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
            {memoriesCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1413] p-4">
          <p className="text-xs text-slate-400">{t.metrics.taskPlans}</p>
          <p className="mt-1 text-2xl font-bold text-blue-300 tabular-nums">
            {health?.database.taskPlans ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1413] p-4">
          <p className="text-xs text-slate-400">{t.metrics.agentRuns}</p>
          <p className="mt-1 text-2xl font-bold text-violet-300 tabular-nums">
            {health?.database.agentRuns ?? 0}
          </p>
        </div>
      </section>

      {/* Live Infrastructure & Connection Check */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0A1312] p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-white">{t.connectivity.title}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                {health?.gemini.configured ? t.connectivity.geminiReady : t.connectivity.geminiMissing}
                {health?.gemini.model ? ` (${health.gemini.model})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-blue-400" />
                {t.connectivity.sqliteReady}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5 text-violet-400" />
                {userEmail ? `${t.connectivity.cloudSyncOn} (${userEmail})` : t.connectivity.cloudSyncGuest}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!userEmail && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="min-h-[44px] rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                {t.connectivity.signInGoogle}
              </button>
            )}
            <button
              type="button"
              onClick={onTestGemini}
              disabled={testingGemini}
              aria-busy={testingGemini}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingGemini ? 'animate-spin' : ''}`} />
              <span>{testingGemini ? t.connectivity.testing : t.connectivity.testButton}</span>
            </button>
          </div>
        </div>

        {geminiTest && (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              geminiTest.ok
                ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200'
                : geminiTest.code === 'CONCURRENT_REQUEST_IN_PROGRESS'
                ? 'border-amber-700/60 bg-amber-950/30 text-amber-200'
                : 'border-rose-700/60 bg-rose-950/30 text-rose-200'
            }`}
          >
            {geminiTest.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  geminiTest.code === 'CONCURRENT_REQUEST_IN_PROGRESS'
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              />
            )}
            <div className="space-y-0.5">
              <p className="font-medium">
                {geminiTest.ok
                  ? t.feedback.connectionSuccess
                  : geminiTest.code === 'CONCURRENT_REQUEST_IN_PROGRESS'
                  ? t.feedback.connectionConcurrency
                  : geminiTest.code === 'GEMINI_RATE_LIMIT' || geminiTest.httpStatus === 429
                  ? t.feedback.connectionRateLimited
                  : t.feedback.connectionFailed}
              </p>
              <p className="text-slate-300 tabular-nums">
                {geminiTest.ok
                  ? `Model: ${geminiTest.model} · Reply: "${geminiTest.reply}" · Latency: ${geminiTest.latencyMs} ms`
                  : geminiTest.error}
              </p>
              {!geminiTest.ok &&
                geminiTest.rawError &&
                geminiTest.rawError !== geminiTest.error && (
                  <p className="mt-1 font-mono text-[11px] text-rose-300/80 break-all">
                    Raw error: {geminiTest.rawError}
                    {typeof geminiTest.retriesAttempted === 'number'
                      ? ` · Retries: ${geminiTest.retriesAttempted}`
                      : ''}
                  </p>
                )}
            </div>
          </div>
        )}
      </section>

      {/* 01. Specialist Agent Fleet */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">01. {t.agentDashboard.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{t.agentDashboard.subtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(['master', ...SPECIALIST_AGENTS] as AgentId[]).map((agentId) => {
            const info = t.agents[agentId];
            const visual = AGENT_VISUALS[agentId];
            const Icon = visual.icon;
            return (
              <button
                key={agentId}
                type="button"
                onClick={() => onOpenAgent(agentId)}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-[#0A1312] p-5 text-left hover:border-emerald-700/60 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border ${visual.accentSurface} ${visual.accentBorder}`}
                    >
                      <Icon className={`h-5 w-5 ${visual.accentText}`} />
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">{info.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">{info.role}</p>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                    {info.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 02. Recent Conversations */}
      {conversations.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-white">02. {t.chat.conversationsTitle}</h2>
          <div className="divide-y divide-slate-800/70 rounded-2xl border border-slate-800/80 bg-[#0A1312]">
            {conversations.slice(0, 5).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onOpenConversation(conv.id)}
                className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-900/50 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{conv.title}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {t.agents[conv.activeAgent]?.shortName || conv.activeAgent} ·{' '}
                    {t.languages[conv.language]} · {conv.messageCount ?? 0} msgs
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
