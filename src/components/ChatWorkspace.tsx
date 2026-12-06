import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  Clapperboard,
  Cloud,
  Database,
  Download,
  ExternalLink,
  History,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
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
import { AGENT_VISUALS, SPECIALIST_AGENTS } from './AgentMeta.ts';
import { GlassCard3D } from './GlassCard3D.tsx';
import { HolographicOrb3D, type OrbAssistantState } from './HolographicOrb3D.tsx';
import { MarkdownView } from './MarkdownView.tsx';
import { VoiceConsole } from './VoiceConsole.tsx';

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
  retryingStepInfo: {
    planId: string;
    stepId: string;
    attempt: number;
    maxAttempts: number;
    reason?: string;
  } | null;
  finalizingImprovePlanId: string | null;
  autonomousBatchPlanId: string | null;
  error: string | null;
  onDismissError: () => void;
  onSignInGoogle: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (message: string) => Promise<boolean>;
  onPreparePlanOnly: (goal: string) => Promise<void>;
  onExecutePlanStep: (planId: string, stepId: string) => Promise<unknown>;
  onRunAllPlanSteps: (plan: TaskPlan) => Promise<void>;
  onPausePlan: (planId: string) => Promise<void>;
  onResumePlan: (plan: TaskPlan) => Promise<void>;
  onStopPlan: (planId: string) => Promise<void>;
  onConfirmPlanStep: (plan: TaskPlan, stepId: string) => Promise<void>;
  onSkipPlanStep: (plan: TaskPlan, stepId: string) => Promise<void>;
  onSaveMemoryFromMessage: (msg: ChatMessage, precedingUserPrompt?: string) => Promise<void>;
  initialVoiceOpen?: boolean;
  onConsumeInitialVoiceOpen?: () => void;
  initialDraftPrompt?: string | null;
  onConsumeInitialDraftPrompt?: () => void;
  onOpenCartoonFromPrompt?: (storyPrompt: string, language: LanguageCode) => void;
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
  retryingStepInfo,
  finalizingImprovePlanId,
  autonomousBatchPlanId,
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
  onPausePlan,
  onResumePlan,
  onStopPlan,
  onConfirmPlanStep,
  onSkipPlanStep,
  onSaveMemoryFromMessage,
  initialVoiceOpen = false,
  onConsumeInitialVoiceOpen,
  initialDraftPrompt = null,
  onConsumeInitialDraftPrompt,
  onOpenCartoonFromPrompt,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [showPlanDrawer, setShowPlanDrawer] = useState(true);
  const [voiceConsoleOpen, setVoiceConsoleOpen] = useState(initialVoiceOpen);
  const [autoReadReplies, setAutoReadReplies] = useState(false);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [savingMsgIds, setSavingMsgIds] = useState<Record<string, boolean>>({});
  const [savedMsgIds, setSavedMsgIds] = useState<Record<string, boolean>>({});
  const [lastFailedInput, setLastFailedInput] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastSpokenAssistantIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialVoiceOpen) {
      setVoiceConsoleOpen(true);
      onConsumeInitialVoiceOpen?.();
    }
  }, [initialVoiceOpen, onConsumeInitialVoiceOpen]);

  useEffect(() => {
    if (initialDraftPrompt) {
      setInput(initialDraftPrompt);
      onConsumeInitialDraftPrompt?.();
    }
  }, [initialDraftPrompt, onConsumeInitialDraftPrompt]);

  const [selectedImage, setSelectedImage] = useState<{
    base64: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    name: string;
    size: number;
    previewUrl: string;
  } | null>(null);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      alert(
        language === 'gu'
          ? 'કૃપા કરીને માન્ય JPG, PNG અથવા WEBP છબી પસંદ કરો.'
          : language === 'hi'
          ? 'कृपया एक मान्य JPG, PNG या WEBP छवि चुनें।'
          : 'Please select a valid JPG, PNG, or WEBP image.'
      );
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      alert(
        language === 'gu'
          ? 'છબીનું કદ 15MB કરતાં વધુ છે. કૃપા કરીને નાની છબી પસંદ કરો.'
          : language === 'hi'
          ? 'छवि 15MB से अधिक बड़ी है। कृपया छोटी छवि चुनें।'
          : 'Image exceeds 15MB limit. Please choose a smaller photo.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        const maxDim = 1600;

        // If mobile camera photo is high-res (> 1600px) or > 1.4MB, scale gracefully on canvas
        if (width > maxDim || height > maxDim || file.size > 1.4 * 1024 * 1024) {
          if (width > height) {
            if (width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            const optimizedDataUrl = canvas.toDataURL(targetMime, 0.88);
            const base64 = optimizedDataUrl.split(',')[1];
            setSelectedImage({
              base64,
              mimeType: targetMime as 'image/jpeg' | 'image/png',
              name: file.name,
              size: Math.round((base64.length * 3) / 4),
              previewUrl: optimizedDataUrl,
            });
            setShowAttachmentMenu(false);
            return;
          }
        }

        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        setSelectedImage({
          base64,
          mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
          name: file.name,
          size: file.size,
          previewUrl: dataUrl,
        });
        setShowAttachmentMenu(false);
      };
      img.onerror = () => {
        alert('Could not decode the selected image file.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    if (e.target) e.target.value = '';
  };

  const sendTextDirect = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed && !selectedImage) return;
    if (sending || planning || analyzingImage) return;

    setLastFailedInput(trimmed || 'Uploaded Photo');
    let effectiveText = trimmed;

    if (selectedImage) {
      setAnalyzingImage(true);
      const activeImage = selectedImage;
      try {
        const wsId = localStorage.getItem('zenvora_ws_id') || 'ws_guest';
        const visRes = await fetch('/api/vision/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-workspace-id': wsId,
          },
          body: JSON.stringify({
            imageBase64: activeImage.base64,
            mimeType: activeImage.mimeType,
            fileName: activeImage.name,
            prompt: trimmed || (
              language === 'gu'
                ? 'આ ફોટોનું વિગતવાર અને સચોટ વિશ્લેષણ કરો અને દેખાતી બધી વિગતો જણાવો.'
                : language === 'hi'
                ? 'इस तस्वीर का विस्तृत और सटीक विश्लेषण करें और सभी दृश्य विवरण बताएं।'
                : 'Analyze this photo with high accuracy and explain what is visible.'
            ),
            language,
          }),
        });

        const visData = await visRes.json();
        const visionSummary =
          visData.summary ||
          (language === 'gu'
            ? visData.descriptions?.gujarati
            : language === 'hi'
            ? visData.descriptions?.hindi
            : visData.descriptions?.english) ||
          visData.descriptions?.english ||
          '';

        if (!visRes.ok || !visData.ok || !visionSummary) {
          // Strictly reject text-only fallback to prevent false reporting or hallucinations
          const failMsg =
            visData.error ||
            (language === 'gu'
              ? 'ફોટો વિશ્લેષણ અસફળ રહ્યું. કૃપા કરીને ફરી પ્રયાસ કરો.'
              : language === 'hi'
              ? 'छवि विश्लेषण असफल रहा। कृपया पुनः प्रयास करें।'
              : 'Image analysis failed. Please verify the photo and try again.');
          alert(failMsg);
          return;
        }

        const photoLabel =
          language === 'gu'
            ? `[અપલોડ કરેલો ફોટો: ${activeImage.name}]`
            : language === 'hi'
            ? `[अपलोड की गई फ़ोटो: ${activeImage.name}]`
            : `[Uploaded Photo: ${activeImage.name}]`;

        const textNote = visData.visibleText
          ? `\n\n${
              language === 'gu'
                ? 'ચિત્રમાં વંચાયેલું લખાણ:'
                : language === 'hi'
                ? 'छवि में पढ़ा गया पाठ:'
                : 'Visible Text:'
            } "${visData.visibleText}"`
          : '';

        const uncertaintyNote = visData.spatialUncertaintyNote
          ? `\n\n${
              language === 'gu'
                ? 'અનિશ્ચિતતા નોંધ:'
                : language === 'hi'
                ? 'अनिश्चितता टिप्पणी:'
                : 'Visual Note:'
            } ${visData.spatialUncertaintyNote}`
          : '';

        const visionHeader =
          language === 'gu'
            ? 'ઝેનવોરા જેમિની વિઝન વાસ્તવિક વિશ્લેષણ:'
            : language === 'hi'
            ? 'ज़ेनवोरा जेमिनी विज़न वास्तविक विश्लेषण:'
            : 'Zenvora Gemini Vision Verified Analysis:';

        const userQuestionPart = trimmed
          ? `\n\n${
              language === 'gu'
                ? 'વપરાશકર્તાનો પ્રશ્ન:'
                : language === 'hi'
                ? 'उपयोगकर्ता का प्रश्न:'
                : 'User Question:'
            } ${trimmed}`
          : '';

        effectiveText = `${photoLabel}\n\n${visionHeader}\n${visionSummary}${textNote}${uncertaintyNote}${userQuestionPart}`;
      } catch (err) {
        // Strictly prevent text-only hallucination fallback
        const errMsg =
          language === 'gu'
            ? 'વિઝન સર્વર સાથે સંપર્ક કરવામાં ભૂલ આવી.'
            : language === 'hi'
            ? 'विज़न सर्वर से संपर्क करने में त्रुटि हुई।'
            : 'Unable to reach the vision analysis service. Please check your network and try again.';
        alert(errMsg);
        return;
      } finally {
        setAnalyzingImage(false);
        setSelectedImage(null);
      }
    }

    try {
      const sent = await onSendMessage(effectiveText);
      if (sent) {
        setLastFailedInput(null);
        setInput('');
      }
    } catch {
      // Surfaced via parent error banner
    }
  };

  const voice = useVoiceAssistant({
    language,
    onFinalTranscript: (transcript) => {
      if (autoSendVoice && !sending && !planning) {
        setInput('');
        void sendTextDirect(transcript);
      } else {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      }
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending, planning]);

  // Auto-read newly arrived assistant replies if user enabled autoReadReplies
  useEffect(() => {
    if (!autoReadReplies || sending || planning) return;
    const latest = messages[messages.length - 1];
    if (
      latest &&
      latest.role === 'assistant' &&
      latest.id !== lastSpokenAssistantIdRef.current
    ) {
      lastSpokenAssistantIdRef.current = latest.id;
      voice.speakText(latest.content, latest.id, latest.language);
    }
  }, [autoReadReplies, messages, sending, planning, voice]);

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const latestPlan = taskPlans[0] ?? null;

  const orbState: OrbAssistantState = voice.listening
    ? 'listening'
    : voice.speaking
    ? 'speaking'
    : sending || planning || Boolean(executingStepId)
    ? 'thinking'
    : 'idle';

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !selectedImage) || sending || planning || analyzingImage) return;
    setInput('');
    await sendTextDirect(trimmed);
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
    const title = activeConversation?.title || 'ZENVORA AI Session';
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
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'zenvora-chat'}.md`;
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
      setSavedMsgIds((prev) => ({ ...prev, [msg.id]: false }));
    } finally {
      setSavingMsgIds((prev) => ({ ...prev, [msg.id]: false }));
    }
  };

  const historyList = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-indigo-500/20 p-3.5">
        <span className="text-sm font-semibold text-white">{t.chat.conversationsTitle}</span>
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            setMobileHistoryOpen(false);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 transition-all shadow-[0_8px_20px_-8px_rgba(99,102,241,0.75)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.nav.newSession}</span>
        </button>
      </div>

      <div className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-indigo-300/60" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.chat.searchConversations}
            className="min-h-[40px] w-full rounded-xl border border-indigo-500/25 bg-[#040714] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1.5">
        {filteredConversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">{t.chat.noConversations}</p>
        ) : (
          filteredConversations.map((conv) => {
            const active = activeConversation?.id === conv.id;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition-all ${
                  active
                    ? 'bg-gradient-to-r from-sky-500/18 via-indigo-500/18 to-purple-500/18 border border-sky-400/45 shadow-[inset_0_1px_0_rgba(125,211,252,0.28),0_10px_22px_-14px_rgba(99,102,241,0.6)]'
                    : 'border border-transparent hover:border-indigo-500/25 hover:bg-indigo-950/35'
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
                  <p className="mt-0.5 truncate text-[11px] text-indigo-200/70">
                    {t.agents[conv.activeAgent]?.shortName || conv.activeAgent} ·{' '}
                    {t.languages[conv.language]}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteConversation(conv.id)}
                  aria-label={`${t.chat.deleteConversation} ${conv.title}`}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-950/50 hover:text-rose-300 transition-colors"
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
      {/* Desktop Left Sidebar (Blue-Purple 3D Glass) */}
      <aside className="hidden w-72 shrink-0 border-r border-indigo-500/25 bg-[#040716]/90 lg:block shadow-[inset_-1px_0_0_rgba(99,102,241,0.12)]">
        {historyList}
      </aside>

      {/* Mobile History Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#02030B]/80 backdrop-blur-sm"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-indigo-500/30 bg-[#05081A]">
            <div className="flex items-center justify-end border-b border-indigo-500/20 px-3 py-2">
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-indigo-950/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{historyList}</div>
          </div>
        </div>
      )}

      {/* Main Blue-Purple 3D Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#040714]/70">
        {/* Workspace Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/25 bg-[#06091D]/92 px-3 py-2.5 sm:px-5 shadow-[inset_0_-1px_0_rgba(168,85,247,0.14)]">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label={t.chat.conversationsTitle}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-[#040715] px-3 text-xs font-medium text-indigo-100 hover:border-sky-400/50 lg:hidden whitespace-nowrap shrink-0"
            >
              <History className="h-4 w-4 text-sky-400" />
              <span>{conversations.length}</span>
            </button>

            <div className="flex items-center gap-1 rounded-xl border border-indigo-500/25 bg-[#040715] p-1">
              {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLanguage(code)}
                  className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    language === code
                      ? 'bg-gradient-to-r from-sky-500 to-purple-600 text-white shadow-[0_0_16px_rgba(99,102,241,0.5)]'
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
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                useMasterBrain
                  ? 'border-purple-400/55 bg-purple-500/22 text-purple-100 shadow-[0_0_18px_-6px_rgba(168,85,247,0.65)]'
                  : 'border-indigo-500/25 bg-[#040715] text-slate-400 hover:text-white'
              }`}
            >
              <ListChecks className="h-4 w-4 text-purple-300" />
              <span>{t.chat.masterBrainToggle}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceConsoleOpen((prev) => !prev)}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                voiceConsoleOpen || voice.listening || voice.speaking
                  ? 'border-sky-400/60 bg-sky-500/22 text-sky-100 shadow-[0_0_18px_-6px_rgba(56,189,248,0.6)]'
                  : 'border-indigo-500/25 bg-[#040715] text-slate-300 hover:border-sky-400/50 hover:text-white'
              }`}
            >
              <Mic className="h-4 w-4 text-sky-400" />
              <span>{t.voice.toggleButton}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {latestPlan && (
              <button
                type="button"
                onClick={() => setShowPlanDrawer((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
              >
                <ListChecks className="h-4 w-4" />
                <span>{latestPlan.steps.length} Steps</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-500/25 bg-[#040715] px-3 text-xs font-medium text-indigo-100 hover:border-purple-400/50 hover:text-white whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-sky-300" />
                <span className="hidden sm:inline">{t.chat.exportMarkdown}</span>
              </button>
            )}
          </div>
        </div>

        {/* Blue-Purple 3D Agent Selector Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-indigo-500/20 bg-[#05081B]/95 px-3 py-2 sm:px-5 no-scrollbar">
          {(['master', ...SPECIALIST_AGENTS] as AgentId[]).map((agentId) => {
            const visual = AGENT_VISUALS[agentId];
            const Icon = visual.icon;
            const active = selectedAgent === agentId;
            return (
              <button
                key={agentId}
                type="button"
                onClick={() => onSelectAgent(agentId)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'border-sky-400/55 bg-gradient-to-r from-sky-500/22 via-indigo-500/22 to-purple-500/22 text-white shadow-[inset_0_1px_0_rgba(125,211,252,0.3),0_0_16px_-6px_rgba(99,102,241,0.6)]'
                    : 'border-transparent text-slate-400 hover:border-indigo-500/25 hover:bg-indigo-950/40 hover:text-slate-100'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-sky-300' : visual.accentText}`} />
                <span>{t.agents[agentId].shortName}</span>
              </button>
            );
          })}
        </div>

        {/* Voice Interaction Console Drawer */}
        <VoiceConsole
          open={voiceConsoleOpen}
          onClose={() => setVoiceConsoleOpen(false)}
          language={language}
          onChangeLanguage={onChangeLanguage}
          sttSupported={voice.sttSupported}
          ttsSupported={voice.ttsSupported}
          listening={voice.listening}
          speaking={voice.speaking}
          interimTranscript={voice.interimTranscript}
          autoReadReplies={autoReadReplies}
          onToggleAutoRead={setAutoReadReplies}
          autoSendVoice={autoSendVoice}
          onToggleAutoSend={setAutoSendVoice}
          voiceError={voice.voiceError}
          onClearVoiceError={voice.clearVoiceError}
          onToggleListening={voice.toggleListening}
          onStopSpeaking={voice.stopSpeaking}
          thinking={sending || planning}
          labels={t.voice}
          languageNames={t.languages}
        />

        {/* Persistent Memory Status Strip */}
        {(selectedAgent === 'memory' || userId) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/20 bg-[#050A1F] px-3 py-2 text-xs sm:px-5">
            <span className="inline-flex items-center gap-1.5 text-sky-200 tabular-nums">
              <Database className="h-3.5 w-3.5 text-sky-400" />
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
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-400/45 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>{t.connectivity.signInGoogle}</span>
              </button>
            )}
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-700/60 bg-rose-950/45 px-4 py-3 text-xs text-rose-200 sm:mx-5">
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
                  disabled={sending || planning}
                  onClick={() => {
                    onDismissError();
                    void sendTextDirect(lastFailedInput);
                  }}
                  className="min-h-[36px] rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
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

        {/* Active Master Brain Task Plan Panel (Blue-Purple 3D Glass) */}
        {latestPlan &&
          showPlanDrawer &&
          (() => {
            const isFinalizingImprove = finalizingImprovePlanId === latestPlan.id;
            const isActivelyRunning =
              autonomousBatchPlanId === latestPlan.id ||
              Boolean(executingStepId) ||
              isFinalizingImprove;
            const isPaused = !isActivelyRunning && latestPlan.executionState === 'paused';
            const isStopped = !isActivelyRunning && latestPlan.executionState === 'stopped';
            const isWaitingConfirmation =
              !isActivelyRunning && latestPlan.executionState === 'waiting_for_confirmation';
            const isTrulyCompleted =
              latestPlan.status === 'completed' &&
              latestPlan.executionState === 'completed' &&
              latestPlan.verificationPassed !== false &&
              latestPlan.steps.every((s) => !s.skipped && s.status === 'completed');
            const gatedStep = isWaitingConfirmation
              ? latestPlan.steps.find(
                  (s) =>
                    s.requiresConfirmation &&
                    !s.confirmedAt &&
                    !s.skipped &&
                    s.status !== 'completed'
                )
              : undefined;
            const statusLabel = isActivelyRunning
              ? t.chat.executingAll
              : isPaused
              ? t.chat.pausedLabel
              : isStopped
              ? t.chat.stoppedLabel
              : isWaitingConfirmation
              ? t.chat.waitingConfirmation
              : isTrulyCompleted
              ? t.chat.stepCompleted
              : latestPlan.status === 'failed'
              ? t.chat.stepFailed
              : latestPlan.status;
            const stageList =
              latestPlan.stageProgress && latestPlan.stageProgress.length > 0
                ? latestPlan.stageProgress
                : [
                    { stage: 'understand', label: 'UNDERSTAND', status: 'completed', detail: 'Goal captured' },
                    { stage: 'analyze', label: 'ANALYZE', status: 'completed', detail: 'Complexity analyzed' },
                    { stage: 'research', label: 'RESEARCH', status: 'pending', detail: 'Queued' },
                    { stage: 'plan', label: 'PLAN', status: 'completed', detail: `${latestPlan.steps.length} steps` },
                    { stage: 'execute', label: 'EXECUTE', status: 'pending', detail: 'Ready' },
                    { stage: 'verify', label: 'VERIFY', status: 'pending', detail: 'Verification queued' },
                    { stage: 'improve', label: 'IMPROVE', status: 'pending', detail: 'Awaits verification' },
                  ];

            return (
              <div
                data-testid="master-brain-plan-panel"
                className="mx-3 mt-3 zenvora-chat-panel rounded-2xl p-4 sm:mx-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-400/20 pb-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">{t.chat.taskPlanTitle}</h3>
                      <span
                        data-testid="plan-status-badge"
                        className={`text-xs font-semibold uppercase tracking-wide ${
                          isTrulyCompleted
                            ? 'text-emerald-300'
                            : latestPlan.status === 'failed'
                            ? 'text-rose-300'
                            : isPaused || isWaitingConfirmation
                            ? 'text-amber-300'
                            : isStopped
                            ? 'text-slate-300'
                            : isActivelyRunning || latestPlan.status === 'in_progress'
                            ? 'text-sky-300'
                            : 'text-purple-200'
                        }`}
                      >
                        · {statusLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-300 break-words tabular-nums">
                      {(() => {
                        const completedCount = latestPlan.steps.filter((s) => s.status === 'completed').length;
                        const failedCount = latestPlan.steps.filter((s) => s.status === 'failed').length;
                        const skippedCount = latestPlan.steps.filter((s) => s.skipped).length;
                        const runningCount = latestPlan.steps.filter(
                          (s) => s.status === 'in_progress' || executingStepId === s.id
                        ).length;
                        const pendingCount = Math.max(
                          0,
                          latestPlan.steps.length - completedCount - failedCount - skippedCount - runningCount
                        );
                        const parts = [
                          `${completedCount}/${latestPlan.steps.length} ${t.chat.stepCompleted}`,
                          ...(failedCount > 0 ? [`${failedCount} ${t.chat.stepFailed}`] : []),
                          ...(runningCount > 0 ? [`${runningCount} ${t.chat.stepRunning}`] : []),
                          ...(pendingCount > 0 ? [`${pendingCount} ${t.chat.stepPending}`] : []),
                          ...(skippedCount > 0 ? [`${skippedCount} ${t.chat.stepSkipped}`] : []),
                        ];
                        const authTime = latestPlan.taskAuthorization?.approvedAt ?? latestPlan.batchApprovedAt;
                        return (
                          <>
                            {latestPlan.goal} · {latestPlan.complexity} · {t.languages[latestPlan.language]} ·{' '}
                            {parts.join(' · ')}
                            {authTime ? ` · Approved ${new Date(authTime).toLocaleTimeString()}` : ''}
                            {latestPlan.updatedAt ? ` · Updated ${new Date(latestPlan.updatedAt).toLocaleTimeString()}` : ''}
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isActivelyRunning ? (
                      <>
                        <button
                          type="button"
                          data-testid="pause-plan-btn"
                          onClick={() => void onPausePlan(latestPlan.id)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/60"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          <span>{t.chat.pauseExecution}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="stop-plan-btn"
                          onClick={() => void onStopPlan(latestPlan.id)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/70"
                        >
                          <Square className="h-3.5 w-3.5" />
                          <span>{t.chat.stopExecution}</span>
                        </button>
                      </>
                    ) : isPaused ? (
                      <>
                        <button
                          type="button"
                          data-testid="resume-plan-btn"
                          onClick={() => void onResumePlan(latestPlan)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-110"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>{t.chat.resumeExecution}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="stop-plan-btn"
                          onClick={() => void onStopPlan(latestPlan.id)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/70"
                        >
                          <Square className="h-3.5 w-3.5" />
                          <span>{t.chat.stopExecution}</span>
                        </button>
                      </>
                    ) : (
                      !isTrulyCompleted &&
                      !isWaitingConfirmation && (
                        <button
                          type="button"
                          data-testid="execute-all-btn"
                          onClick={() => void onRunAllPlanSteps(latestPlan)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_6px_20px_-6px_rgba(99,102,241,0.75)] hover:brightness-110"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>{t.chat.runAllSteps}</span>
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPlanDrawer(false)}
                      aria-label="Close Task Plan"
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 hover:bg-indigo-950/70 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Live 7-Stage Progress Strip */}
                <div className="mt-3" data-testid="seven-stage-strip">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-indigo-200/80">
                    <span>{t.chat.stageProgressLabel}</span>
                    {latestPlan.currentStage && (
                      <span className="uppercase tracking-wider text-sky-300">
                        {latestPlan.currentStage}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
                    {stageList.map((st, idx) => {
                      const isImproveRunning = st.stage === 'improve' && isFinalizingImprove;
                      const effStatus = isImproveRunning ? 'running' : st.status;
                      return (
                        <div
                          key={st.stage}
                          data-testid={`stage-tile-${st.stage}`}
                          data-stage-status={effStatus}
                          className={`rounded-lg border px-2 py-1.5 transition-colors ${
                            effStatus === 'completed'
                              ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                              : effStatus === 'running'
                              ? 'border-sky-400/70 bg-sky-950/50 text-sky-100 shadow-[0_0_16px_-4px_rgba(56,189,248,0.55)]'
                              : effStatus === 'waiting_for_confirmation'
                              ? 'border-amber-400/60 bg-amber-950/40 text-amber-200'
                              : effStatus === 'failed'
                              ? 'border-rose-500/60 bg-rose-950/45 text-rose-200'
                              : effStatus === 'skipped'
                              ? 'border-slate-600/50 bg-slate-900/60 text-slate-300'
                              : 'border-indigo-500/20 bg-[#040716]/75 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px] font-bold tracking-wider">
                            <span className="truncate">
                              {idx + 1}. {st.label}
                            </span>
                            {effStatus === 'running' ? (
                              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-300" />
                            ) : effStatus === 'completed' ? (
                              <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                            ) : effStatus === 'waiting_for_confirmation' ? (
                              <ShieldAlert className="h-3 w-3 shrink-0 text-amber-300" />
                            ) : effStatus === 'failed' ? (
                              <AlertCircle className="h-3 w-3 shrink-0 text-rose-400" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate text-[10px] opacity-80">{st.detail}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isActivelyRunning && (
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-900 zenvora-progress-shimmer" />
                )}

                {isFinalizingImprove && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-950/45 px-3 py-2 text-xs text-indigo-100">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
                    <span>{t.chat.finalizingImprove}</span>
                  </div>
                )}

                {/* Selective Confirmation Gate Card (External Actions / Payments / Sensitive Data / Irreversible Changes ONLY) */}
                {gatedStep && (
                  <div
                    data-testid="confirmation-gate-banner"
                    className="mt-3 rounded-xl border border-amber-400/55 bg-amber-950/35 p-3 text-xs text-amber-100"
                  >
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-amber-200">
                            {t.chat.waitingConfirmation}
                          </span>
                          <span className="rounded border border-amber-400/35 bg-amber-900/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                            {(gatedStep.confirmationCategory || 'external_action').replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-white">
                          Step {gatedStep.stepNumber}: {gatedStep.title}
                        </p>
                        <p className="mt-0.5 text-amber-100/85">
                          {gatedStep.confirmationReason || gatedStep.action}
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="confirm-gated-step-btn"
                            onClick={() => void onConfirmPlanStep(latestPlan, gatedStep.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-110"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t.chat.confirmAndContinue}</span>
                          </button>
                          <button
                            type="button"
                            data-testid="skip-gated-step-btn"
                            onClick={() => void onSkipPlanStep(latestPlan, gatedStep.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-500/50 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                          >
                            <SkipForward className="h-3.5 w-3.5" />
                            <span>{t.chat.skipStep}</span>
                          </button>
                          <button
                            type="button"
                            data-testid="stop-gated-plan-btn"
                            onClick={() => void onStopPlan(latestPlan.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/70"
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>{t.chat.stopExecution}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {latestPlan.steps.map((step) => {
                    const visual = AGENT_VISUALS[step.agent];
                    const Icon = visual.icon;
                    const isRetrying =
                      retryingStepInfo?.planId === latestPlan.id &&
                      retryingStepInfo.stepId === step.id;
                    const isRunning = executingStepId === step.id || step.status === 'in_progress';
                    const stepStatusText = isRetrying
                      ? `${t.chat.retryingStep} (${retryingStepInfo.attempt}/${retryingStepInfo.maxAttempts})`
                      : isRunning
                      ? t.chat.stepRunning
                      : step.skipped
                      ? t.chat.stepSkipped
                      : step.status === 'completed'
                      ? t.chat.stepCompleted
                      : step.status === 'failed'
                      ? t.chat.stepFailed
                      : step.requiresConfirmation && !step.confirmedAt
                      ? t.chat.waitingConfirmation
                      : t.chat.stepPending;

                    return (
                      <div
                        key={step.id}
                        data-testid={`plan-step-${step.stepNumber}`}
                        className={`flex flex-col justify-between rounded-xl border p-3 shadow-[inset_0_1px_0_rgba(125,211,252,0.12)] transition-colors ${
                          isRunning || isRetrying
                            ? 'border-sky-400/65 bg-[#060E27]/95'
                            : step.status === 'completed'
                            ? 'border-emerald-500/35 bg-[#041114]/90'
                            : step.status === 'failed'
                            ? 'border-rose-500/45 bg-[#160711]/90'
                            : 'border-indigo-500/25 bg-[#040716]/90'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-100">
                              <Icon className={`h-3.5 w-3.5 ${visual.accentText}`} />
                              <span>
                                {step.stepNumber}. {t.agents[step.agent].shortName}
                              </span>
                              {step.stage && (
                                <span className="rounded border border-indigo-400/25 bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-200/80">
                                  {step.stage}
                                </span>
                              )}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                isRetrying
                                  ? 'text-amber-300'
                                  : isRunning
                                  ? 'text-sky-300'
                                  : step.skipped
                                  ? 'text-slate-400'
                                  : step.status === 'completed'
                                  ? 'text-emerald-400'
                                  : step.status === 'failed'
                                  ? 'text-rose-400'
                                  : step.requiresConfirmation && !step.confirmedAt
                                  ? 'text-amber-300'
                                  : 'text-sky-300/80'
                              }`}
                            >
                              {(isRunning || isRetrying) && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              <span>{stepStatusText}</span>
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-white">{step.title}</p>
                          <p className="mt-1 text-xs text-slate-300">{step.action}</p>
                          {((step.retryCount ?? 0) > 0 || step.durationMs !== undefined) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                              {(step.retryCount ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-950/35 px-1.5 py-0.5 text-amber-200">
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  <span>Retried ×{step.retryCount}</span>
                                </span>
                              )}
                              {step.durationMs !== undefined && (
                                <span>
                                  {step.durationMs >= 1000
                                    ? `${(step.durationMs / 1000).toFixed(1)}s`
                                    : `${step.durationMs}ms`}
                                </span>
                              )}
                            </div>
                          )}
                          {step.lastError && step.status === 'failed' && (
                            <p className="mt-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-200">
                              {step.lastError}
                            </p>
                          )}
                          {step.output && (
                            <div className="mt-2 max-h-28 overflow-y-auto rounded-lg border border-indigo-500/25 bg-[#06091C] p-2 text-xs text-slate-200">
                              <MarkdownView content={step.output} />
                            </div>
                          )}
                          {step.sources && step.sources.length > 0 && (
                            <div className="mt-2 space-y-1 rounded-lg border border-indigo-500/25 bg-[#06091C] p-2 text-[11px] text-slate-300">
                              <p className="font-medium text-sky-200">
                                Web Sources ({step.sources.length})
                              </p>
                              {step.sources.slice(0, 3).map((src) => (
                                <a
                                  key={src.id + src.url}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1 truncate text-sky-300 hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{src.title}</span>
                                  <span className="shrink-0 text-slate-400">
                                    ({src.fetchStatus})
                                  </span>
                                </a>
                              ))}
                            </div>
                          )}
                          {step.browserActions && step.browserActions.length > 0 && (
                            <div className="mt-2 space-y-1 rounded-lg border border-sky-500/35 bg-sky-950/25 p-2 text-[11px] text-sky-200">
                              <p className="font-medium text-sky-100">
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
                        {step.status !== 'completed' && !step.skipped && (
                          <button
                            type="button"
                            disabled={isActivelyRunning || Boolean(executingStepId)}
                            onClick={() => void onExecutePlanStep(latestPlan.id, step.id)}
                            className="mt-2.5 inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-950/60 px-3 py-1 text-xs font-medium text-indigo-100 hover:border-sky-400/60 hover:text-white disabled:opacity-50"
                          >
                            {isRunning ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5 text-sky-400" />
                            )}
                            <span>{t.chat.executeStep}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {latestPlan.improvementSummary && (
                  <div
                    data-testid="improvement-summary-card"
                    className={`mt-3 rounded-xl border p-3 text-xs ${
                      isTrulyCompleted
                        ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                        : 'border-amber-500/35 bg-amber-950/25 text-amber-100'
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                      <span>{t.chat.improvementTitle}</span>
                    </div>
                    <MarkdownView content={latestPlan.improvementSummary} />
                  </div>
                )}
              </div>
            );
          })()}

        {/* Messages Feed (Premium Blue-Purple 3D Chat) */}
        <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-6 text-center sm:py-10">
              <div className="relative flex h-40 w-40 items-center justify-center rounded-full border border-indigo-400/35 bg-[#040717] shadow-[0_0_48px_-14px_rgba(99,102,241,0.65)]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.22),rgba(168,85,247,0.2)_60%,transparent_80%)]"
                />
                <HolographicOrb3D
                  state={orbState}
                  interactive
                  compact
                  className="relative z-10 h-full w-full"
                  label="ZENVORA AI Neural Chat Orb"
                />
              </div>
              <h2 className="mt-4 text-xl font-bold text-white font-display">{t.chat.emptyTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-indigo-100/75">{t.chat.emptyBody}</p>
              <div className="mt-6 flex w-full flex-col gap-2.5">
                {t.hero.samples.map((s, idx) => (
                  <GlassCard3D
                    key={idx}
                    as="button"
                    type="button"
                    tone="bluepurple"
                    glowHex={idx % 2 === 0 ? '#38BDF8' : '#A855F7'}
                    disabled={sending || planning}
                    onClick={() => void sendTextDirect(s)}
                    className="min-h-[48px] rounded-xl px-4 py-3 text-left text-xs text-slate-200 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {s}
                  </GlassCard3D>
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
                const isSpeakingThis = voice.speaking && voice.speakingMessageId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <GlassCard3D
                      as="article"
                      tone="bluepurple"
                      glowHex={isUser ? '#38BDF8' : visual.glowHex}
                      interactive={false}
                      className={`w-full rounded-2xl p-4 sm:p-5 ${
                        isUser ? 'max-w-2xl zenvora-chat-bubble-user' : 'zenvora-chat-panel-subtle'
                      }`}
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-200/75">
                        <div className="flex items-center gap-2">
                          {!isUser && <Icon className={`h-4 w-4 ${visual.accentText}`} />}
                          <span className="font-semibold text-white">
                            {isUser ? 'You' : t.agents[msg.agentId]?.name || msg.agentId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{t.languages[msg.language]}</span>
                          {msg.latencyMs ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums text-sky-300">
                                {(msg.latencyMs / 1000).toFixed(2)}s
                              </span>
                            </>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!isUser && voice.ttsSupported && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isSpeakingThis) {
                                  voice.stopSpeaking();
                                } else {
                                  voice.speakText(msg.content, msg.id, msg.language);
                                }
                              }}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                isSpeakingThis
                                  ? 'border-purple-400/60 bg-purple-500/25 text-purple-100'
                                  : 'border-indigo-500/30 bg-[#05081A]/75 text-slate-300 hover:border-purple-400/50 hover:text-white'
                              }`}
                            >
                              {isSpeakingThis ? (
                                <>
                                  <VolumeX className="h-3.5 w-3.5 text-purple-300" />
                                  <span>{t.voice.stopSpeaking}</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                                  <span>{t.voice.readAloud}</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleSaveMem(msg, idx)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-[#05081A]/75 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400/60 hover:text-white disabled:opacity-60 transition-colors"
                          >
                            {isSaving ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                                <span>Saving &amp; verifying…</span>
                              </>
                            ) : isSaved ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-sky-300" />
                                <span className="text-sky-200">{t.chat.savedToMemory}</span>
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5 text-purple-300" />
                                <span>{t.chat.saveToMemory}</span>
                              </>
                            )}
                          </button>

                          {!isUser && onOpenCartoonFromPrompt && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenCartoonFromPrompt(
                                  msg.content.slice(0, 600),
                                  msg.language
                                )
                              }
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:border-emerald-400/60 hover:text-white transition-colors"
                            >
                              <Clapperboard className="h-3.5 w-3.5 text-emerald-400" />
                              <span>
                                {msg.language === 'gu'
                                  ? '3D કાર્ટૂન બનાવો'
                                  : msg.language === 'hi'
                                  ? '3D कार्टून बनाएँ'
                                  : 'Make 3D Cartoon'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-white">
                          {msg.content}
                        </p>
                      ) : (
                        <>
                          <MarkdownView content={msg.content} />
                          {(() => {
                            const match = msg.content.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
                            if (!match) return null;
                            const projId = match[1];
                            return (
                              <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-indigo-500/20">
                                <a
                                  href={`/api/app-builder/preview/${projId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>Live Preview</span>
                                </a>
                                <a
                                  href={`/api/app-builder/projects/${projId}/export`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 transition-colors"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  <span>Download ZIP</span>
                                </a>
                              </div>
                            );
                          })()}
                        </>
                      )}

                      {!isUser && msg.ragCitations && msg.ragCitations.length > 0 && (
                        <details className="mt-3 rounded-xl border border-indigo-500/30 bg-[#050819]/85 px-3 py-2 text-xs">
                          <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-sky-300 select-none">
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span>RAG Sources ({msg.ragCitations.length})</span>
                          </summary>
                          <div className="mt-2 space-y-2 border-t border-indigo-500/20 pt-2">
                            {msg.ragCitations.map((cit) => (
                              <div
                                key={cit.chunkId}
                                className="rounded-lg border border-indigo-500/20 bg-[#040614] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-sky-200">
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
                        <details className="mt-2 rounded-xl border border-purple-500/30 bg-[#07081C]/85 px-3 py-2 text-xs">
                          <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-purple-300 select-none">
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span>Knowledge Graph Facts ({msg.kgFacts.length})</span>
                          </summary>
                          <div className="mt-2 space-y-2 border-t border-purple-500/20 pt-2">
                            {msg.kgFacts.map((fact) => (
                              <div
                                key={fact.entityId}
                                className="rounded-lg border border-purple-500/20 bg-[#050616] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-purple-200">
                                    [{fact.citationId}] {fact.name}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {fact.entityType} · {Math.round(fact.confidence * 100)}% ·{' '}
                                    {fact.sourceSummary}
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

                      {msg.taskPlan &&
                        (() => {
                          const syncedPlan =
                            taskPlans.find((p) => p.id === msg.taskPlan?.id) || msg.taskPlan;
                          const completedCount = syncedPlan.steps.filter(
                            (s) => s.status === 'completed'
                          ).length;
                          const failedCount = syncedPlan.steps.filter(
                            (s) => s.status === 'failed'
                          ).length;
                          const skippedCount = syncedPlan.steps.filter((s) => s.skipped).length;
                          const pendingCount = Math.max(
                            0,
                            syncedPlan.steps.length - completedCount - failedCount - skippedCount
                          );
                          return (
                            <div className="mt-4 border-t border-indigo-500/20 pt-3">
                              <p
                                className={`flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                                  failedCount > 0 || syncedPlan.status === 'failed'
                                    ? 'text-rose-300'
                                    : syncedPlan.status === 'completed'
                                    ? 'text-emerald-300'
                                    : 'text-purple-300'
                                }`}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>
                                  {t.chat.taskPlanTitle}: {syncedPlan.steps.length} steps ·{' '}
                                  {completedCount}/{syncedPlan.steps.length} {t.chat.stepCompleted}
                                  {failedCount > 0 ? ` · ${failedCount} ${t.chat.stepFailed}` : ''}
                                  {pendingCount > 0 ? ` · ${pendingCount} ${t.chat.stepPending}` : ''}
                                  {skippedCount > 0 ? ` · ${skippedCount} ${t.chat.stepSkipped}` : ''}
                                </span>
                              </p>
                            </div>
                          );
                        })()}
                    </GlassCard3D>
                  </div>
                );
              })}

              {(sending || planning) && (
                <div className="zenvora-chat-panel space-y-2.5 rounded-2xl p-4 text-xs text-sky-200">
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 shrink-0 rounded-full border border-sky-400/40 bg-[#040715]">
                      <HolographicOrb3D
                        state="thinking"
                        interactive={false}
                        compact
                        className="h-full w-full"
                        label="Agent thinking orb"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-white">
                        {t.agents[selectedAgent]?.name || 'Master Brain'}
                      </p>
                      <p className="text-indigo-200">{planning ? t.chat.planning : t.chat.sending}</p>
                    </div>
                    <Loader2 className="h-4 w-4 animate-spin text-sky-400 shrink-0" />
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 zenvora-progress-shimmer" />
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* ChatGPT Style Plus (+) Photo Upload Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-indigo-500/25 bg-[#05081B]/95 px-3 py-3 sm:px-5 shadow-[inset_0_1px_0_rgba(99,102,241,0.2)]"
        >
          <input
            type="file"
            ref={fileInputRef}
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileSelect}
          />
          <div className="mx-auto max-w-4xl">
            {selectedImage && (
              <div className="mb-2.5 flex items-center gap-3 rounded-2xl border border-indigo-500/35 bg-[#040715] p-2.5">
                <img
                  src={selectedImage.previewUrl}
                  alt="Upload preview"
                  className="h-12 w-12 rounded-xl object-cover border border-indigo-500/40"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">{selectedImage.name}</p>
                  <p className="text-[10px] text-slate-400">
                    {(selectedImage.size / 1024).toFixed(1)} KB · Ready for Gemini Vision
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                  aria-label="Remove image"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {analyzingImage && (
              <div className="mb-2.5 flex items-center gap-2 rounded-2xl border border-sky-500/35 bg-sky-500/10 p-3 text-xs text-sky-200">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400 shrink-0" />
                <span>Analyzing uploaded photo with Gemini Free Vision API...</span>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex flex-1 items-end gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowAttachmentMenu((prev) => !prev)}
                    aria-label="Attach photo or file"
                    title="Upload Photo"
                    className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-indigo-500/35 bg-indigo-500/15 text-indigo-300 hover:border-indigo-400 hover:bg-indigo-500/25 transition-all shrink-0"
                  >
                    <Plus className="h-5 w-5" />
                  </button>

                  {showAttachmentMenu && (
                    <div className="absolute bottom-full left-0 mb-2 w-48 rounded-xl border border-indigo-500/35 bg-[#070b1a] p-1.5 shadow-2xl z-50">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachmentMenu(false);
                          fileInputRef.current?.click();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-indigo-500/20 hover:text-white transition-colors"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-500/20 text-sky-300 font-bold text-sm">
                          +
                        </span>
                        <span>Upload Photo</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={voice.toggleListening}
                  aria-label={voice.listening ? t.voice.listeningNow : t.voice.tapToSpeak}
                  title={voice.listening ? t.voice.listeningNow : t.voice.tapToSpeak}
                  className={`flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border transition-all shrink-0 ${
                    voice.listening
                      ? 'border-sky-300 bg-sky-400 text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.65)]'
                      : 'border-sky-400/35 bg-sky-500/15 text-sky-300 hover:border-sky-400 hover:bg-sky-500/25'
                  }`}
                >
                  {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>

                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    voice.interimTranscript ? voice.interimTranscript : t.chat.inputPlaceholder
                  }
                  aria-label={t.chat.inputPlaceholder}
                  className="min-h-[48px] max-h-36 flex-1 resize-none rounded-xl border border-indigo-500/35 bg-[#040614] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePlanOnly}
                  disabled={(!input.trim() && !selectedImage) || sending || planning}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-500/18 px-3.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/28 disabled:opacity-50 sm:flex-none whitespace-nowrap shrink-0 transition-all"
                >
                  <ListChecks className="h-4 w-4 text-purple-300" />
                  <span>{t.chat.preparePlan}</span>
                </button>
                <button
                  type="submit"
                  disabled={(!input.trim() && !selectedImage) || sending || planning || analyzingImage}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 px-5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50 sm:flex-none whitespace-nowrap shrink-0 shadow-[0_10px_26px_-10px_rgba(99,102,241,0.8)] transition-all"
                >
                  {sending || analyzingImage ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{t.chat.send}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
