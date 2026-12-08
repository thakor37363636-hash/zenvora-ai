import {
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Clapperboard,
  Cloud,
  Database,
  Eye,
  Globe,
  Mic,
  Play,
  RefreshCw,
  Settings2,
  Sparkles,
  Terminal,
  XCircle,
  Gamepad2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import type {
  AgentId,
  AppBuilderProject,
  CartoonStoryProject,
  Conversation,
  GeminiTestResult,
  LanguageCode,
  SystemHealth,
  VideoPromptPackage,
} from '../shared/types.ts';
import { AGENT_VISUALS, SPECIALIST_AGENTS } from './AgentMeta.ts';
import { AutoFlowQuickRunner } from './AutoFlowPanel.tsx';
import { GlassCard3D } from './GlassCard3D.tsx';
import { HolographicOrb3D } from './HolographicOrb3D.tsx';
import { NextGenAiSuite } from './NextGenAiSuite.tsx';
import { GamingBotStudioModal } from './GamingBotStudioModal.tsx';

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
  onOpenVideoStudio?: () => void;
  onOpenVoiceChat?: () => void;
  onOpenAppBuilder?: (prompt?: string) => void;
  onOpenVideoFromAutoFlow?: (pkg: VideoPromptPackage) => void;
  onOpenCartoonFromAutoFlow?: (project: CartoonStoryProject) => void;
  onOpenProjectFromAutoFlow?: (project: AppBuilderProject) => void;
}

const CORE_PILLAR_AGENTS: AgentId[] = [
  'research',
  'coding',
  'memory',
  'browser',
  'automation',
  'security',
  'verification',
];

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
  onOpenVideoStudio,
  onOpenVoiceChat,
  onOpenAppBuilder,
  onOpenVideoFromAutoFlow,
  onOpenCartoonFromAutoFlow,
  onOpenProjectFromAutoFlow,
}: HomeDashboardProps) {
  const [quickPrompt, setQuickPrompt] = useState('');
  const [showAllAgents, setShowAllAgents] = useState(true);
  const [gamingModalOpen, setGamingModalOpen] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) return;
    onLaunchPrompt(trimmed);
  };

  const orbState = testingGemini ? 'thinking' : 'idle';
  const displayedSpecialistAgents = showAllAgents
    ? SPECIALIST_AGENTS
    : SPECIALIST_AGENTS.slice(0, 9);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-3.5 py-5 sm:space-y-9 sm:px-6 lg:py-10">
      {/* Workspace Language & System Toolbar (Emerald & Obsidian Black) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-4">
        <div className="flex items-center gap-1 rounded-xl border border-emerald-500/25 bg-[#030807] p-1 shadow-[inset_0_1px_0_rgba(16,185,129,0.16)]">
          {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLanguage(code)}
              className={`min-h-[44px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                language === code
                  ? 'bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.45)]'
                  : 'text-slate-300 hover:bg-emerald-950/60 hover:text-emerald-200'
              }`}
            >
              {t.languages[code]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenVoiceChat && (
            <button
              type="button"
              onClick={onOpenVoiceChat}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2 text-xs font-semibold text-emerald-200 hover:border-emerald-400/70 hover:bg-emerald-500/22 transition-all whitespace-nowrap shrink-0 shadow-[0_6px_18px_-10px_rgba(16,185,129,0.5)]"
            >
              <Mic className="h-4 w-4 text-emerald-400" />
              <span>{t.controlCenter.voiceQuickButton}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSetup}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#040B09] px-4 py-2 text-xs font-medium text-emerald-100 hover:border-emerald-400/60 hover:text-white transition-all whitespace-nowrap shrink-0"
          >
            <Settings2 className="h-4 w-4 text-emerald-400" />
            <span>{t.nav.setup}</span>
          </button>
        </div>
      </div>

      {/* Hero Split: Left Command Launcher + Right Interactive 3D Neural Orb (Emerald & Black) */}
      <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
        <GlassCard3D
          tone="emerald"
          glowHex="#10B981"
          interactive={false}
          className="flex flex-col justify-between rounded-2xl p-5 sm:p-8 lg:col-span-7"
        >
          <div className="space-y-3.5 sm:space-y-4">
            <p className="text-xs font-semibold tracking-wider text-emerald-400">
              {t.hero.kicker}
            </p>
            <h1 className="text-[1.75rem] font-bold leading-[1.16] tracking-tight text-white sm:text-4xl lg:text-[2.55rem] [text-wrap:balance]">
              {t.hero.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-emerald-50/75 sm:text-base">
              {t.hero.subtitle}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder={t.hero.promptPlaceholder}
                aria-label={t.hero.promptPlaceholder}
                className="min-h-[48px] flex-1 rounded-xl border border-emerald-500/30 bg-[#020505] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]"
              />
              <button
                type="submit"
                disabled={!quickPrompt.trim()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 px-5 py-3 text-sm font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 transition-all whitespace-nowrap shrink-0 shadow-[0_10px_28px_-10px_rgba(16,185,129,0.7)]"
              >
                <span>{t.hero.launchButton}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="pt-1.5">
              <p className="mb-2 text-xs font-medium text-emerald-200/70">
                {t.hero.samplePromptsLabel}
              </p>
              <div className="flex flex-col gap-2">
                {t.hero.samples.map((sample, idx) => (
                  <GlassCard3D
                    key={idx}
                    as="button"
                    type="button"
                    tone="emerald"
                    glowHex="#10B981"
                    onClick={() => onLaunchPrompt(sample)}
                    className="flex min-h-[46px] items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs text-slate-200 hover:text-white"
                  >
                    <span className="line-clamp-2 leading-relaxed">{sample}</span>
                    <Play className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  </GlassCard3D>
                ))}
              </div>
            </div>
          </form>
        </GlassCard3D>

        {/* Interactive 3D AI Assistant Orb Stage (WebGL canvas strictly isolated from backdrop-blur) */}
        <div className="relative flex min-h-[360px] flex-col justify-between overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#020505] shadow-[inset_0_1px_0_rgba(52,211,153,0.22),0_22px_48px_-22px_rgba(0,0,0,0.95),0_0_32px_-16px_rgba(16,185,129,0.34)] lg:col-span-5">
          {/* Breathing emerald halo strictly behind WebGL canvas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(16,185,129,0.26),rgba(5,150,105,0.12)_48%,rgba(2,6,5,0.2)_72%,transparent_88%)]"
          />

          <div className="relative z-10 flex items-center justify-between px-5 pt-4 text-xs">
            <span className="font-semibold tracking-wide text-emerald-300">Neural Core 3D</span>
            <span className="text-slate-400">Drag to orbit</span>
          </div>

          <div className="relative z-10 h-[240px] w-full sm:h-[270px]">
            <HolographicOrb3D
              state={orbState}
              interactive
              className="h-full w-full"
              label="ZENVORA AI Interactive 3D Neural Assistant Orb"
            />
          </div>

          <div className="relative z-10 border-t border-emerald-500/20 bg-[#030807]/95 p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200/80">
              <span>Master Brain</span>
              <span aria-hidden="true">·</span>
              <span>21 Specialist Agents</span>
              <span aria-hidden="true">·</span>
              <span>EN / HI / GU</span>
            </div>
            <p className="mt-1 text-base font-semibold text-white">
              {t.brand} — {t.tagline}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenAgent('master')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-all"
              >
                <BrainCircuit className="h-3.5 w-3.5 text-emerald-300" />
                <span>{t.controlCenter.masterBrainButton}</span>
              </button>
              {onOpenVideoStudio && (
                <button
                  type="button"
                  onClick={onOpenVideoStudio}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/35 bg-[#06120F] px-4 py-2 text-xs font-semibold text-emerald-100 hover:border-emerald-400/60 hover:bg-emerald-950/60 transition-all"
                >
                  <Clapperboard className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{t.videoStudio.openStudioAction}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Super AI Technology Launchers: Agentic AI, Multimodal AI, and Autonomous Gaming Bot */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <GlassCard3D
          as="button"
          type="button"
          tone="emerald"
          glowHex="#10B981"
          onClick={() => onOpenAgent('browser')}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-[#061410] via-[#030A08] to-[#020505] p-5 text-left shadow-[0_12px_32px_-16px_rgba(16,185,129,0.35)] transition-all hover:border-emerald-400 hover:shadow-[0_16px_40px_-14px_rgba(16,185,129,0.5)]"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold text-emerald-300">
                <Globe className="h-4 w-4 text-emerald-400" />
                <span>Agentic AI • ઓટોનમસ બ્રાઉઝર</span>
              </div>
              <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h3 className="text-base font-bold text-white group-hover:text-emerald-300 transition-colors">
              {language === 'gu'
                ? 'Autonomous Browser Agent (વેબસાઇટ ઓટોમેશન)'
                : language === 'hi'
                ? 'Autonomous Browser Agent (वेबसाइट ऑटोमेशन)'
                : 'Autonomous Browser Agent (Live Web Automation)'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              {language === 'gu'
                ? 'AI પોતે Chromium બ્રાઉઝર ખોલે છે, વેબસાઇટ વાંચે છે, માહિતી શોધે છે અને સ્ટેપ-બાય-સ્ટેપ કાર્યો પૂર્ણ કરે છે.'
                : language === 'hi'
                ? 'AI खुद ब्राउज़र खोलता है, वेबसाइट पढ़ता है, जानकारी खोजता है और कार्य पूरा करता है।'
                : 'Opens live Chromium browser, extracts content, navigates pages, and automates multi-step tasks.'}
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between pt-3 border-t border-emerald-500/20 text-xs font-semibold text-emerald-400">
            <span>{language === 'gu' ? 'બ્રાઉઝર એજન્ટ શરૂ કરો' : language === 'hi' ? 'ब्राउज़र एजेंट शुरू करें' : 'Launch Browser Agent'}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </GlassCard3D>

        <GlassCard3D
          as="button"
          type="button"
          tone="emerald"
          glowHex="#34D399"
          onClick={() => {
            if (onOpenVoiceChat) {
              onOpenVoiceChat();
            } else {
              onOpenAgent('master');
            }
          }}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-teal-500/40 bg-gradient-to-br from-[#051515] via-[#030A0A] to-[#020505] p-5 text-left shadow-[0_12px_32px_-16px_rgba(20,184,166,0.35)] transition-all hover:border-teal-400 hover:shadow-[0_16px_40px_-14px_rgba(20,184,166,0.5)]"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 rounded-xl bg-teal-500/15 border border-teal-500/30 px-3 py-1.5 text-xs font-bold text-teal-300">
                <Eye className="h-4 w-4 text-teal-400" />
                <span>Multimodal AI • વિઝન & વૉઇસ</span>
              </div>
              <span className="flex h-2 w-2 rounded-full bg-teal-400 animate-pulse" />
            </div>
            <h3 className="text-base font-bold text-white group-hover:text-teal-300 transition-colors">
              {language === 'gu'
                ? 'Multimodal Intelligence (ઈમેજ, ઓડિયો & વિઝન)'
                : language === 'hi'
                ? 'Multimodal Intelligence (इमेज, ऑडियो & विज़न)'
                : 'Multimodal Intelligence (Vision, Audio & Voice)'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              {language === 'gu'
                ? 'માત્ર ટેક્સ્ટ જ નહીં — ફોટો અપલોડ કરો, અવાજથી વાતચીત કરો અને રીઅલ-ટાઇમ ડોક્યુમેન્ટ વિશ્લેષણ મેળવો.'
                : language === 'hi'
                ? 'सिर्फ टेक्स्ट नहीं — फोटो अपलोड करें, आवाज से बात करें और रियल-टाइम डॉक्यूमेंट विश्लेषण प्राप्त करें।'
                : 'Beyond text: upload photos, inspect UI, converse via voice, and extract multimodal insights.'}
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between pt-3 border-t border-teal-500/20 text-xs font-semibold text-teal-400">
            <span>{language === 'gu' ? 'વિઝન & વૉઇસ શરૂ કરો' : language === 'hi' ? 'विज़न & आवाज़ शुरू करें' : 'Open Multimodal Voice & Vision'}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </GlassCard3D>

        {/* 3rd Card: Autonomous Gaming Bot (Free Fire & PUBG Mobile) */}
        <GlassCard3D
          as="button"
          type="button"
          tone="emerald"
          glowHex="#F97316"
          onClick={() => setGamingModalOpen(true)}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-orange-500/40 bg-gradient-to-br from-[#170a04] via-[#0c0502] to-[#040201] p-5 text-left shadow-[0_12px_32px_-16px_rgba(249,115,22,0.35)] transition-all hover:border-orange-400 hover:shadow-[0_16px_40px_-14px_rgba(249,115,22,0.5)]"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 rounded-xl bg-orange-500/20 border border-orange-500/40 px-3 py-1.5 text-xs font-bold text-orange-300">
                <Gamepad2 className="h-4 w-4 text-orange-400" />
                <span>Gaming AI • Free Fire & PUBG</span>
              </div>
              <span className="flex h-2 w-2 rounded-full bg-orange-400 animate-pulse" />
            </div>
            <h3 className="text-base font-bold text-white group-hover:text-orange-300 transition-colors">
              {language === 'gu'
                ? 'Autonomous Game Bot (આપમેળે ગેમ રમે છે)'
                : language === 'hi'
                ? 'Autonomous Game Bot (खुद गेम खेलता है)'
                : 'Autonomous Gaming Bot (Auto Free Fire & PUBG)'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              {language === 'gu'
                ? 'AI કમ્પ્યુટર વિઝનથી સ્ક્રીન જોઈને એનિમી ટ્રેક કરે છે, સેફ ઝોનમાં પહોંચે છે અને આપમેળે ફાયરિંગ કરે છે.'
                : language === 'hi'
                ? 'AI स्क्रीन देखकर दुश्मन ट्रैक करता है, सेफ ज़ोन में जाता है और खुद फायरिंग करता है।'
                : 'Computer vision screen perception, enemy tracking, auto-loot, and BlueStacks ADB emulator controller.'}
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between pt-3 border-t border-orange-500/25 text-xs font-semibold text-orange-400">
            <span>{language === 'gu' ? 'ગેમિંગ બોટ ખોલો' : language === 'hi' ? 'गेमिंग बॉट खोलें' : 'Open Gaming Bot Studio'}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </GlassCard3D>
      </section>

      {/* Autonomous Gaming Bot Studio Modal */}
      <GamingBotStudioModal
        isOpen={gamingModalOpen}
        onClose={() => setGamingModalOpen(false)}
        language={language}
        onSendToChat={onLaunchPrompt}
      />

      {/* Next-Gen AI Models & Multi-Agent Swarm Interactive Suite */}
      <NextGenAiSuite
        language={language}
        onSendToChat={onLaunchPrompt}
        onOpenVoiceChat={onOpenVoiceChat}
        onOpenAppBuilder={onOpenAppBuilder}
        onOpenAgent={onOpenAgent}
      />

      {/* Auto Flow Quick-Run Pipeline (One-Prompt Generation + Export) */}
      {onOpenVideoFromAutoFlow && onOpenProjectFromAutoFlow && (
        <AutoFlowQuickRunner
          language={language}
          onOpenVideoInStudio={onOpenVideoFromAutoFlow}
          onOpenCartoonInStudio={onOpenCartoonFromAutoFlow}
          onOpenProjectInBuilder={onOpenProjectFromAutoFlow}
        />
      )}

      {/* 4-Column Persistent Database Metrics Row */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <GlassCard3D tone="emerald" glowHex="#10B981" className="rounded-xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">{t.metrics.conversations}</p>
          <p className="mt-1 text-2xl font-bold text-white tabular-nums">
            {health?.database.conversations ?? conversations.length}
          </p>
        </GlassCard3D>
        <GlassCard3D tone="emerald" glowHex="#34D399" className="rounded-xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">{t.metrics.memories}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
            {memoriesCount}
          </p>
        </GlassCard3D>
        <GlassCard3D tone="emerald" glowHex="#14B8A6" className="rounded-xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">{t.metrics.taskPlans}</p>
          <p className="mt-1 text-2xl font-bold text-teal-300 tabular-nums">
            {health?.database.taskPlans ?? 0}
          </p>
        </GlassCard3D>
        <GlassCard3D tone="emerald" glowHex="#059669" className="rounded-xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">{t.metrics.agentRuns}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-200 tabular-nums">
            {health?.database.agentRuns ?? 0}
          </p>
        </GlassCard3D>
      </section>

      {/* Master Brain Control Center: Core 7 Neural Pillars + Voice Quick Link */}
      <GlassCard3D
        as="section"
        tone="emerald"
        glowHex="#10B981"
        interactive={false}
        className="rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-emerald-500/20 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span>{t.controlCenter.corePillarsTitle}</span>
            </div>
            <h2 className="mt-1 text-xl font-bold text-white font-display">
              {t.controlCenter.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              {t.controlCenter.subtitle}
            </p>
          </div>
          <p className="text-[11px] font-medium text-emerald-300/90">
            {t.controlCenter.unlimitedChatsNote}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CORE_PILLAR_AGENTS.map((agentId) => {
            const info = t.agents[agentId];
            const visual = AGENT_VISUALS[agentId];
            const Icon = visual.icon;
            return (
              <GlassCard3D
                key={agentId}
                as="button"
                type="button"
                tone="emerald"
                glowHex={visual.glowHex}
                dataAgentId={agentId}
                onClick={() => onOpenAgent(agentId)}
                className="group flex min-h-[116px] flex-col justify-between rounded-xl p-4 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border ${visual.accentSurface} ${visual.accentBorder} shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]`}
                  >
                    <Icon className={`h-4 w-4 ${visual.accentText}`} />
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-emerald-300 transition-colors" />
                </div>
                <div className="mt-3">
                  <p className="text-sm font-semibold text-white">{info.name}</p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">{info.role}</p>
                </div>
              </GlassCard3D>
            );
          })}

          {/* Interactive Voice Neural Link Quick Card */}
          <GlassCard3D
            as="button"
            type="button"
            tone="emerald"
            glowHex="#A855F7"
            onClick={() => (onOpenVoiceChat ? onOpenVoiceChat() : onOpenAgent('voice_intelligence'))}
            className="group flex min-h-[116px] flex-col justify-between rounded-xl p-4 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-purple-400/45 bg-purple-500/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
                <Mic className="h-4 w-4 text-purple-300" />
              </div>
              <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-purple-300 transition-colors" />
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold text-white">{t.voice.title}</p>
              <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
                EN · HI · GU Speech Link
              </p>
            </div>
          </GlassCard3D>
        </div>
      </GlassCard3D>

      {/* Live Infrastructure & Connection Check */}
      <GlassCard3D
        as="section"
        tone="emerald"
        glowHex="#10B981"
        interactive={false}
        className="rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-white">{t.connectivity.title}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                {health?.gemini.configured ? t.connectivity.geminiReady : t.connectivity.geminiMissing}
                {health?.gemini.model ? ` (${health.gemini.model})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-teal-400" />
                {t.connectivity.sqliteReady}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5 text-emerald-300" />
                {userEmail ? `${t.connectivity.cloudSyncOn} (${userEmail})` : t.connectivity.cloudSyncGuest}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!userEmail && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="min-h-[44px] rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/22 transition-colors whitespace-nowrap shrink-0"
              >
                {t.connectivity.signInGoogle}
              </button>
            )}
            <button
              type="button"
              onClick={onTestGemini}
              disabled={testingGemini}
              aria-busy={testingGemini}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 transition-all whitespace-nowrap shrink-0 shadow-[0_8px_22px_-10px_rgba(16,185,129,0.65)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingGemini ? 'animate-spin' : ''}`} />
              <span>{testingGemini ? t.connectivity.testing : t.connectivity.testButton}</span>
            </button>
          </div>
        </div>

        {testingGemini && (
          <div className="mt-3 h-1.5 w-full rounded-full bg-slate-900 zenvora-progress-shimmer" />
        )}

        {geminiTest && (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              geminiTest.ok
                ? 'border-emerald-600/55 bg-emerald-950/35 text-emerald-100'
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
      </GlassCard3D>

      {/* 01. All 21 Specialist Agent 3D Glass Cards (+ Master Brain Launcher) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-emerald-500/15 pb-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wider text-emerald-400 tabular-nums">
              01 · 21 SPECIALIST AGENTS + MASTER BRAIN
            </p>
            <h2 className="text-xl font-bold text-white sm:text-2xl font-display">
              {t.agentDashboard.title}
            </h2>
            <p className="text-sm text-slate-400">{t.agentDashboard.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAgent('master')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-violet-400/45 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 transition-colors whitespace-nowrap"
            >
              <BrainCircuit className="h-4 w-4 text-violet-300" />
              <span>{t.controlCenter.masterBrainButton}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAllAgents((prev) => !prev)}
              className="min-h-[44px] rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
            >
              {showAllAgents ? t.controlCenter.hideExtraAgents : t.controlCenter.showAllAgents}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {displayedSpecialistAgents.map((agentId, index) => {
            const info = t.agents[agentId];
            const visual = AGENT_VISUALS[agentId];
            const Icon = visual.icon;
            const agentCode = String(index + 1).padStart(2, '0');
            return (
              <GlassCard3D
                key={agentId}
                as="button"
                type="button"
                tone="prism"
                glowHex={visual.glowHex}
                dataAgentId={agentId}
                onClick={() => onOpenAgent(agentId)}
                className="group flex min-h-[168px] flex-col justify-between rounded-2xl p-5 text-left"
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${visual.accentSurface} ${visual.accentBorder} shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]`}
                    >
                      <Icon className={`h-5 w-5 ${visual.accentText}`} />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        #{agentCode}
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-500 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-emerald-300" />
                    </div>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">{info.name}</h3>
                  <p className={`mt-0.5 text-xs font-medium ${visual.accentText}`}>{info.role}</p>
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-300">
                    {info.description}
                  </p>
                </div>
              </GlassCard3D>
            );
          })}
        </div>
      </section>

      {/* 02. Recent Conversations */}
      {conversations.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white font-display">
            02 · {t.chat.conversationsTitle}
          </h2>
          <GlassCard3D
            tone="emerald"
            glowHex="#10B981"
            interactive={false}
            className="divide-y divide-emerald-500/15 rounded-2xl"
          >
            {conversations.slice(0, 5).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onOpenConversation(conv.id)}
                className="flex min-h-[58px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-emerald-500/10 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{conv.title}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {t.agents[conv.activeAgent]?.shortName || conv.activeAgent} ·{' '}
                    {t.languages[conv.language]} · {conv.messageCount ?? 0} msgs
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-emerald-400/70" />
              </button>
            ))}
          </GlassCard3D>
        </section>
      )}
    </div>
  );
}
