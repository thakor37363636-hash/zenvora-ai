import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  Globe,
  Layers,
  Mic,
  Monitor,
  Play,
  Sparkles,
  Zap,
  Gamepad2,
  Flame,
  Crosshair,
} from 'lucide-react';
import { useState } from 'react';
import type { AgentId, LanguageCode, NextGenModelDescriptor } from '../shared/types.ts';
import { GlassCard3D } from './GlassCard3D.tsx';
import { NEXT_GEN_MODELS_CATALOG } from '../shared/nextGenCatalog.ts';
import { NextGenTaskRunnerModal } from './NextGenTaskRunnerModal.tsx';
import { GamingBotStudioModal } from './GamingBotStudioModal.tsx';

interface NextGenAiSuiteProps {
  language: LanguageCode;
  onSendToChat?: (text: string) => void;
  onOpenVoiceChat?: () => void;
  onOpenAppBuilder?: (prompt: string) => void;
  onOpenAgent?: (agentId: AgentId) => void;
}

type CategoryFilter = 'all' | 'gemini' | 'openai' | 'claude' | 'open-weights' | 'agent' | 'gaming';

export function NextGenAiSuite({
  language,
  onSendToChat,
  onOpenVoiceChat,
  onOpenAppBuilder,
  onOpenAgent,
}: NextGenAiSuiteProps) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [activeModel, setActiveModel] = useState<NextGenModelDescriptor | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [gamingModalOpen, setGamingModalOpen] = useState(false);

  const handleOpenRunner = (model: NextGenModelDescriptor) => {
    if (model.id === 'gaming-ai-agent') {
      setGamingModalOpen(true);
      return;
    }
    setActiveModel(model);
    setModalOpen(true);
  };

  const filteredModels =
    selectedCategory === 'all'
      ? NEXT_GEN_MODELS_CATALOG
      : NEXT_GEN_MODELS_CATALOG.filter((m) => m.category === selectedCategory);

  return (
    <section className="space-y-5 rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-[#04120E] via-[#020705] to-[#010403] p-5 sm:p-7 shadow-[0_16px_48px_-16px_rgba(16,185,129,0.25)]">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-emerald-500/20 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              {language === 'gu'
                ? 'સૌથી શક્તિશાળી AI મોડલ્સ & ઓટોનમસ એજન્ટ સ્વોર્મ'
                : 'Next-Gen AI Models & Autonomous Agent Swarm'}
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
            {language === 'gu'
              ? 'અદ્યતન AI પ્લેટફોર્મ (કામ કરતા બટનો સાથે)'
              : 'Next-Gen AI Suite (Live Interactive Action Buttons)'}
          </h2>
          <p className="mt-1 text-xs text-slate-300 max-w-2xl">
            {language === 'gu'
              ? 'Google Gemini 4 સિરીઝ, OpenAI GPT-6.2, Claude Fable 5.2 (ડેસ્કટોપ એપ્સ), ઓપન-વેઇટ્સ અને Computer Use / Multi-Agent Swarm — દરેક મોડલ સીધા કામ કરતા બટન સાથે ઉપલબ્ધ છે.'
              : 'Gemini 4 Series, GPT-6.2, Claude Fable 5.2 Desktop Apps, Open-Weights, and Autonomous Swarm — all with live working execution buttons.'}
          </p>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-500/20 bg-black/50 p-1">
          {[
            { id: 'all', labelGu: 'બધા મોડલ્સ', labelEn: 'All' },
            { id: 'gaming', labelGu: '🎮 ગેમિંગ બોટ (Free Fire & PUBG)', labelEn: 'Gaming Bot' },
            { id: 'gemini', labelGu: 'Gemini 4', labelEn: 'Gemini 4' },
            { id: 'openai', labelGu: 'GPT-6.2', labelEn: 'GPT-6.2' },
            { id: 'claude', labelGu: 'Claude Fable', labelEn: 'Claude Fable' },
            { id: 'open-weights', labelGu: 'ઓપન-વેઇટ્સ', labelEn: 'Open-Weights' },
            { id: 'agent', labelGu: 'AI એજન્ટ્સ & Swarm', labelEn: 'Agents & Swarm' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id as CategoryFilter)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                selectedCategory === cat.id
                  ? 'bg-emerald-500 text-black shadow-md shadow-emerald-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-emerald-950/40'
              }`}
            >
              {language === 'gu' ? cat.labelGu : cat.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of Model & Agent Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredModels.map((m) => {
          const isGaming = m.category === 'gaming';
          const isAgent = m.category === 'agent';
          const isClaude = m.category === 'claude';
          const isGeminiLive = m.id === 'gemini-4-live';

          return (
            <GlassCard3D
              key={m.id}
              tone="emerald"
              glowHex={isGaming ? '#F97316' : isAgent ? '#10B981' : isClaude ? '#06B6D4' : '#34D399'}
              className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                isGaming
                  ? 'border-orange-500/40 bg-[#070402] hover:border-orange-400 hover:shadow-[0_12px_32px_-12px_rgba(249,115,22,0.4)]'
                  : 'border-emerald-500/30 bg-[#030907] hover:border-emerald-400/80 hover:shadow-[0_12px_32px_-12px_rgba(16,185,129,0.4)]'
              }`}
            >
              <div className="space-y-3">
                {/* Card Top: Provider & Badge */}
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                    {m.provider}
                  </span>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    {m.badge}
                  </span>
                </div>

                {/* Title & Icon */}
                <div className="flex items-start gap-2.5">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    isGaming
                      ? 'bg-orange-500/20 border-orange-500/40 text-orange-400'
                      : 'bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                  }`}>
                    {isGaming ? (
                      <Gamepad2 className="h-4 w-4" />
                    ) : isAgent ? (
                      <BrainCircuit className="h-4 w-4" />
                    ) : isClaude ? (
                      <Monitor className="h-4 w-4" />
                    ) : isGeminiLive ? (
                      <Mic className="h-4 w-4" />
                    ) : (
                      <Zap className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{m.name}</h3>
                    <p className="text-[11px] text-slate-300 line-clamp-2 mt-0.5 leading-relaxed">
                      {language === 'gu'
                        ? m.descriptionGu
                        : language === 'hi'
                        ? m.descriptionHi
                        : m.descriptionEn}
                    </p>
                  </div>
                </div>

                {/* Capability tags */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {m.capabilities.slice(0, 3).map((cap, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-black/60 border border-emerald-500/20 px-2 py-0.5 text-[10px] text-slate-300"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              {/* Working Action Button ("બટન સાથે બનાવજો. કામ કરે.") */}
              <div className="mt-4 pt-3 border-t border-emerald-500/20 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenRunner(m)}
                  className="inline-flex min-h-[42px] w-full items-center justify-between rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-emerald-500/25 hover:brightness-110 transition-all"
                >
                  <div className="flex items-center gap-1.5">
                    {isClaude ? (
                      <Download className="h-3.5 w-3.5" />
                    ) : isGeminiLive ? (
                      <Mic className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {language === 'gu' ? m.actionLabelGu : m.actionLabelEn}
                    </span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                {/* Secondary Fast Action */}
                {isGeminiLive && onOpenVoiceChat && (
                  <button
                    type="button"
                    onClick={onOpenVoiceChat}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-teal-500/30 bg-teal-950/30 py-1.5 text-[11px] font-semibold text-teal-300 hover:bg-teal-900/40 transition-colors"
                  >
                    <Eye className="h-3 w-3" />
                    <span>{language === 'gu' ? 'કેમેરા & વૉઇસ લાઇવ' : 'Camera & Live Voice'}</span>
                  </button>
                )}

                {isClaude && onOpenAppBuilder && (
                  <button
                    type="button"
                    onClick={() => onOpenAppBuilder(m.samplePromptGu)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-teal-500/30 bg-teal-950/30 py-1.5 text-[11px] font-semibold text-teal-300 hover:bg-teal-900/40 transition-colors"
                  >
                    <Monitor className="h-3 w-3" />
                    <span>{language === 'gu' ? 'App Builder માં ખોલો' : 'Open in App Builder'}</span>
                  </button>
                )}

                {isAgent && onOpenAgent && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAgent(m.id === 'computer-use-agent' ? 'browser' : 'master')
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-950/30 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/40 transition-colors"
                  >
                    <Globe className="h-3 w-3" />
                    <span>{language === 'gu' ? 'એજન્ટ ડેશબોર્ડ ખોલો' : 'Open Agent Dashboard'}</span>
                  </button>
                )}
              </div>
            </GlassCard3D>
          );
        })}
      </div>

      {/* Task Execution Modal */}
      <NextGenTaskRunnerModal
        model={activeModel}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        language={language}
        onSendToChat={onSendToChat}
        onOpenVoiceChat={onOpenVoiceChat}
        onOpenAppBuilder={onOpenAppBuilder}
      />

      {/* Autonomous Gaming Bot Studio Modal (Free Fire & PUBG) */}
      <GamingBotStudioModal
        isOpen={gamingModalOpen}
        onClose={() => setGamingModalOpen(false)}
        language={language}
        onSendToChat={onSendToChat}
      />
    </section>
  );
}
