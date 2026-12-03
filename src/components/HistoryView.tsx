import { ArrowRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type { AgentRun, Conversation, TaskPlan } from '../shared/types.ts';
import { AGENT_VISUALS } from './AgentMeta.ts';
import { GlassCard3D } from './GlassCard3D.tsx';

interface HistoryViewProps {
  t: TranslationBundle;
  conversations: Conversation[];
  taskPlans: TaskPlan[];
  agentRuns: AgentRun[];
  onOpenConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
}

export function HistoryView({
  t,
  conversations,
  taskPlans,
  agentRuns,
  onOpenConversation,
  onDeleteConversation,
}: HistoryViewProps) {
  const [tab, setTab] = useState<'conversations' | 'plans' | 'runs'>('conversations');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-3.5 py-5 sm:px-6 lg:py-8">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl font-display">
          {t.historyView.title}
        </h1>
        <p className="mt-1 text-sm text-slate-400">{t.historyView.subtitle}</p>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-emerald-500/20 bg-[#050B0B] p-1">
        <button
          type="button"
          onClick={() => setTab('conversations')}
          className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all tabular-nums ${
            tab === 'conversations'
              ? 'bg-emerald-600 text-white shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {t.historyView.conversationsTab} ({conversations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('plans')}
          className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all tabular-nums ${
            tab === 'plans'
              ? 'bg-purple-600 text-white shadow-[0_0_18px_-4px_rgba(168,85,247,0.55)]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {t.historyView.plansTab} ({taskPlans.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('runs')}
          className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all tabular-nums ${
            tab === 'runs'
              ? 'bg-sky-600 text-white shadow-[0_0_18px_-4px_rgba(56,189,248,0.55)]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {t.historyView.runsTab} ({agentRuns.length})
        </button>
      </div>

      {tab === 'conversations' && (
        <div className="space-y-3">
          {conversations.length === 0 ? (
            <GlassCard3D
              tone="emerald"
              glowHex="#10B981"
              interactive={false}
              className="rounded-2xl p-8 text-center text-sm text-slate-400"
            >
              {t.chat.noConversations}
            </GlassCard3D>
          ) : (
            conversations.map((conv) => (
              <GlassCard3D
                key={conv.id}
                tone="emerald"
                glowHex="#10B981"
                className="flex flex-col gap-3 rounded-2xl px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{conv.title}</p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {t.agents[conv.activeAgent]?.name || conv.activeAgent} ·{' '}
                    {t.languages[conv.language]} · {conv.messageCount ?? 0} messages
                  </p>
                  {conv.lastMessagePreview && (
                    <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                      {conv.lastMessagePreview}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenConversation(conv.id)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 px-3.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/30 transition-colors"
                  >
                    <span>{t.historyView.openInChat}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    aria-label={t.chat.deleteConversation}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 text-slate-400 hover:border-rose-700/60 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </GlassCard3D>
            ))
          )}
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-3">
          {taskPlans.length === 0 ? (
            <GlassCard3D
              tone="bluepurple"
              glowHex="#A855F7"
              interactive={false}
              className="rounded-2xl p-8 text-center text-sm text-slate-400"
            >
              {t.historyView.noPlans}
            </GlassCard3D>
          ) : (
            taskPlans.map((plan) => (
              <GlassCard3D
                key={plan.id}
                tone="bluepurple"
                glowHex="#A855F7"
                className="rounded-2xl p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{plan.goal}</p>
                  <span className="text-xs text-purple-300 tabular-nums">
                    {plan.status} · {plan.steps.length} steps · {t.languages[plan.language]}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {plan.steps.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-indigo-500/20 bg-[#040714] px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-200">
                        {s.stepNumber}. {s.title}
                      </span>
                      <span className="ml-2 text-slate-400">
                        ({t.agents[s.agent]?.shortName || s.agent})
                      </span>
                    </div>
                  ))}
                </div>
              </GlassCard3D>
            ))
          )}
        </div>
      )}

      {tab === 'runs' && (
        <div className="space-y-3">
          {agentRuns.length === 0 ? (
            <GlassCard3D
              tone="prism"
              glowHex="#38BDF8"
              interactive={false}
              className="rounded-2xl p-8 text-center text-sm text-slate-400"
            >
              {t.agentDashboard.noRuns}
            </GlassCard3D>
          ) : (
            agentRuns.map((run) => {
              const visual = AGENT_VISUALS[run.agentId] || AGENT_VISUALS.master;
              const Icon = visual.icon;
              return (
                <GlassCard3D
                  key={run.id}
                  tone="prism"
                  glowHex={visual.glowHex}
                  className="space-y-1.5 rounded-2xl px-5 py-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <Icon className={`h-4 w-4 ${visual.accentText}`} />
                      <span>{t.agents[run.agentId]?.name || run.agentId}</span>
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      <span
                        className={`mr-2 font-semibold uppercase ${
                          run.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {run.status}
                      </span>
                      {t.languages[run.language]} · {(run.durationMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-200">{run.prompt}</p>
                  <p className="line-clamp-2 text-xs text-slate-400">{run.output}</p>
                </GlassCard3D>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
