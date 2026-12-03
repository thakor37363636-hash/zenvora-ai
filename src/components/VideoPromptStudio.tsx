import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Film,
  KeyRound,
  Loader2,
  Send,
  Server,
  Sparkles,
  Subtitles,
  Sun,
  Webhook,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import type {
  AutomationScenePrompt,
  AutomationWebhookDispatchResult,
  LanguageCode,
  ModalConfigStatus,
  ModalDispatchOutcome,
  VideoAspectRatio,
  VideoAutomationJsonPayload,
  VideoPlatform,
  VideoPlatformSelection,
  VideoPromptClip,
  VideoPromptPackage,
  VideoStyle,
} from '../shared/types.ts';
import { GlassCard3D } from './GlassCard3D.tsx';

interface VideoPromptStudioProps {
  t: TranslationBundle;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  onCopied: () => void;
}

const PLATFORM_META: Record<VideoPlatform, { label: string; hint: string }> = {
  kling: { label: 'Kling AI', hint: 'Motion & --ar/--duration flags' },
  luma: { label: 'Luma Dream Machine', hint: 'Continuous keyframe shot grammar' },
  runway: { label: 'Runway Gen-3 / Gen-4', hint: 'Camera-first cinematic syntax' },
  pika: { label: 'Pika Labs', hint: 'Action + -camera / -fps flags' },
};

const ALL_PLATFORMS: VideoPlatform[] = ['kling', 'luma', 'runway', 'pika'];
const CLIP_DURATIONS = [5, 6, 8, 10] as const;
const CLIP_COUNTS = [3, 4, 5, 6] as const;

function formatSrtClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs},000`;
}

function formatScriptClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function buildClientAutomationPayload(pkg: VideoPromptPackage): VideoAutomationJsonPayload {
  let cursorSec = 0;
  const scriptLines: Array<{ sceneNumber: number; timestamp: string; text: string }> = [];
  const sceneVideoPrompts: AutomationScenePrompt[] = [];
  const srtBlocks: string[] = [];

  pkg.clips.forEach((clip, idx) => {
    const dur = Math.max(1, Math.round(clip.durationSec || pkg.durationPerClip || 5));
    const startSec = cursorSec;
    const endSec = cursorSec + dur;
    cursorSec = endSec;

    const startTime = formatScriptClock(startSec);
    const endTime = formatScriptClock(endSec);
    const text = clip.narrationOrContext?.trim() || clip.title;

    scriptLines.push({
      sceneNumber: clip.clipNumber || idx + 1,
      timestamp: `${startTime}-${endTime}`,
      text,
    });

    sceneVideoPrompts.push({
      sceneNumber: clip.clipNumber || idx + 1,
      title: clip.title,
      startTime,
      endTime,
      durationSec: dur,
      aspectRatio: clip.aspectRatio,
      style: clip.style,
      cameraMovement: clip.cameraMovement,
      lighting: clip.lighting,
      narrationOrScript: text,
      masterPrompt: clip.prompt,
      platformPrompts: clip.platformPrompts,
      negativePrompt: clip.negativePrompt,
    });

    srtBlocks.push(
      `${idx + 1}\n${formatSrtClock(startSec)} --> ${formatSrtClock(endSec)}\n${text}`
    );
  });

  return {
    schemaVersion: 'vishwa-automation-v1',
    brand: 'VISHWA AI',
    packageId: pkg.id,
    topic: pkg.topic,
    language: pkg.language,
    style: pkg.style,
    aspectRatio: pkg.aspectRatio,
    durationPerClip: pkg.durationPerClip,
    clipCount: pkg.clips.length,
    totalDurationSec: cursorSec,
    targetPlatform: pkg.targetPlatform,
    routeKind: pkg.routeKind,
    modelUsed: pkg.modelUsed,
    generatedAt: pkg.createdAt,
    script: {
      language: pkg.language,
      lines: scriptLines,
      fullText: scriptLines.map((l) => `[${l.timestamp}] ${l.text}`).join('\n'),
    },
    sceneVideoPrompts,
    srtSubtitles:
      typeof pkg.srtSubtitles === 'string' && pkg.srtSubtitles.trim()
        ? pkg.srtSubtitles
        : srtBlocks.join('\n\n'),
    honestNotice: pkg.disclaimer,
  };
}

export function VideoPromptStudio({
  t,
  language,
  onChangeLanguage,
  onCopied,
}: VideoPromptStudioProps) {
  const vs = t.videoStudio;
  const ap = vs.automationPanel;
  const mp = vs.modalPanel;

  const [topic, setTopic] = useState('');
  const [style, setStyle] = useState<VideoStyle>('cartoon');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('9:16');
  const [durationPerClip, setDurationPerClip] = useState<number>(5);
  const [clipCount, setClipCount] = useState<number>(4);
  const [targetPlatform, setTargetPlatform] = useState<VideoPlatformSelection>('all');
  const [engineMode, setEngineMode] = useState<'local' | 'ai' | 'modal'>('local');

  // Modal API Endpoint & Key session config (stored strictly server-side per workspace)
  const [modalEndpointInput, setModalEndpointInput] = useState('');
  const [modalKeyInput, setModalKeyInput] = useState('');
  const [modalStatus, setModalStatus] = useState<ModalConfigStatus | null>(null);
  const [savingModalConfig, setSavingModalConfig] = useState(false);
  const [clearingModalConfig, setClearingModalConfig] = useState(false);
  const [modalConfigFeedback, setModalConfigFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [runningModalNow, setRunningModalNow] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promptPackage, setPromptPackage] = useState<VideoPromptPackage | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Send to Automation (Webhook / JSON) ephemeral state (never stored in localStorage/SQLite)
  const [webhookUrl, setWebhookUrl] = useState('');
  const [showAuthFields, setShowAuthFields] = useState(false);
  const [authHeaderName, setAuthHeaderName] = useState('');
  const [authHeaderValue, setAuthHeaderValue] = useState('');
  const [dispatchingAutomation, setDispatchingAutomation] = useState(false);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [automationResult, setAutomationResult] =
    useState<AutomationWebhookDispatchResult | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getModalConfig()
      .then((res) => {
        if (active && res.modalStatus) {
          setModalStatus(res.modalStatus);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSaveModalConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (savingModalConfig || clearingModalConfig) return;
    setModalConfigFeedback(null);
    setSavingModalConfig(true);
    try {
      const res = await api.saveModalConfig({
        endpointUrl: modalEndpointInput.trim(),
        apiKey: modalKeyInput.trim(),
      });
      setModalStatus(res.modalStatus);
      setModalKeyInput('');
      setEngineMode('modal');
      setModalConfigFeedback({
        kind: 'success',
        text: `Modal endpoint (${res.modalStatus.endpointHost || 'configured'}) & key saved for this session.`,
      });
    } catch (err) {
      setModalConfigFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Modal endpoint/key.',
      });
    } finally {
      setSavingModalConfig(false);
    }
  };

  const handleClearModalConfig = async () => {
    if (savingModalConfig || clearingModalConfig) return;
    setModalConfigFeedback(null);
    setClearingModalConfig(true);
    try {
      const res = await api.clearModalConfig();
      setModalStatus(res.modalStatus);
      setModalEndpointInput('');
      setModalKeyInput('');
      if (!res.modalStatus.configured && engineMode === 'modal') {
        setEngineMode('local');
      }
      setModalConfigFeedback({
        kind: 'success',
        text: 'Session Modal endpoint/key cleared; $0 prompt, JSON & SRT fallback remains active.',
      });
    } catch (err) {
      setModalConfigFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear Modal configuration.',
      });
    } finally {
      setClearingModalConfig(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedKey(key);
    onCopied();
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const generateWithInput = async (override?: {
    topic?: string;
    style?: VideoStyle;
    aspectRatio?: VideoAspectRatio;
  }) => {
    const finalTopic = (override?.topic ?? topic).trim();
    if (!finalTopic || loading) return;

    setLoading(true);
    setError(null);
    setAutomationResult(null);
    setAutomationError(null);
    try {
      const res = await api.generateVideoPrompts({
        topic: finalTopic,
        language,
        style: override?.style ?? style,
        aspectRatio: override?.aspectRatio ?? aspectRatio,
        durationPerClip,
        clipCount,
        targetPlatform,
        preferLlm: engineMode === 'ai',
        useModal: engineMode === 'modal',
      });
      setPromptPackage(res.promptPackage);
      if (res.modalStatus) {
        setModalStatus(res.modalStatus);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate video prompts.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunModalOnCurrentPackage = async () => {
    if (!promptPackage || runningModalNow) return;
    setRunningModalNow(true);
    try {
      const res = await api.runModalVideoPrompts({
        promptPackage,
        language,
      });
      setModalStatus(res.modalStatus);
      setPromptPackage((prev) =>
        prev
          ? {
              ...prev,
              modalOutcome: res.modalOutcome,
              fallbackUsed: prev.fallbackUsed || res.modalOutcome.fallbackUsed,
              fallbackReason:
                prev.fallbackReason ||
                (res.modalOutcome.fallbackUsed ? res.modalOutcome.message : undefined),
            }
          : prev
      );
    } catch (err) {
      const fallbackOutcome: ModalDispatchOutcome = {
        attempted: true,
        ok: false,
        fallbackUsed: true,
        message:
          err instanceof Error
            ? `${err.message} — $0 prompt, JSON, and SRT fallback remains ready.`
            : 'Modal API call failed — $0 prompt, JSON, and SRT fallback remains ready.',
      };
      setPromptPackage((prev) =>
        prev ? { ...prev, modalOutcome: fallbackOutcome, fallbackUsed: true } : prev
      );
    } finally {
      setRunningModalNow(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void generateWithInput();
  };

  const activeAutomationPayload: VideoAutomationJsonPayload | null = promptPackage
    ? automationResult?.payload ?? buildClientAutomationPayload(promptPackage)
    : null;

  const formattedAutomationJson = activeAutomationPayload
    ? JSON.stringify(activeAutomationPayload, null, 2)
    : '';

  const handleDispatchAutomation = async () => {
    if (!promptPackage || dispatchingAutomation) return;
    setDispatchingAutomation(true);
    setAutomationError(null);
    try {
      const res = await api.dispatchAutomationWebhook({
        promptPackage,
        webhookUrl: webhookUrl.trim() || undefined,
        authHeaderName: showAuthFields ? authHeaderName.trim() || undefined : undefined,
        authHeaderValue: showAuthFields ? authHeaderValue.trim() || undefined : undefined,
        language,
      });
      setAutomationResult(res);
    } catch (err) {
      setAutomationError(
        err instanceof Error ? err.message : 'Failed to prepare or send automation payload.'
      );
    } finally {
      setDispatchingAutomation(false);
    }
  };

  const handleDownloadJson = () => {
    if (!promptPackage || !formattedAutomationJson) return;
    const blob = new Blob([formattedAutomationJson], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vishwa-automation-${promptPackage.style}-${promptPackage.aspectRatio.replace(':', 'x')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatPackageForExport = (pkg: VideoPromptPackage): string => {
    const visiblePlatforms =
      pkg.targetPlatform === 'all' ? ALL_PLATFORMS : [pkg.targetPlatform];
    return [
      `VISHWA AI — Video Prompt Pack`,
      `Topic: ${pkg.topic}`,
      `Style: ${pkg.style} | Aspect Ratio: ${pkg.aspectRatio} | Clips: ${pkg.clipCount} | Duration/Clip: ${pkg.durationPerClip}s | Total: ${pkg.totalDurationSec}s`,
      `Engine: ${pkg.modelUsed} (${pkg.routeKind})`,
      '',
      ...pkg.clips.flatMap((clip) => [
        `=== CLIP ${clip.clipNumber}: ${clip.title} (${clip.durationSec}s · ${clip.aspectRatio}) ===`,
        `Camera Movement: ${clip.cameraMovement}`,
        `Lighting: ${clip.lighting}`,
        `Scene Beat: ${clip.narrationOrContext}`,
        `Master Prompt: ${clip.prompt}`,
        ...visiblePlatforms.map(
          (p) => `${PLATFORM_META[p].label}: ${clip.platformPrompts[p]}`
        ),
        `Negative Prompt: ${clip.negativePrompt}`,
        '',
      ]),
    ].join('\n');
  };

  const handleDownloadTxt = () => {
    if (!promptPackage) return;
    const blob = new Blob([formatPackageForExport(promptPackage)], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vishwa-video-prompts-${promptPackage.style}-${promptPackage.aspectRatio.replace(':', 'x')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const visiblePlatformsForClip = (pkg: VideoPromptPackage): VideoPlatform[] =>
    pkg.targetPlatform === 'all' ? ALL_PLATFORMS : [pkg.targetPlatform];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Studio Header + Language Toggle */}
      <div className="flex flex-col gap-4 border-b border-emerald-950/60 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
            <Clapperboard className="h-4 w-4" />
            <span>Kling · Luma · Runway · Pika</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl font-display">
            {vs.title}
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
            {vs.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 self-start rounded-xl border border-slate-800/80 bg-[#0A1312] p-1 shrink-0">
          {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLanguage(code)}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                language === code
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              {t.languages[code]}
            </button>
          ))}
        </div>
      </div>

      {/* Director Controls Form */}
      <form
        onSubmit={handleSubmit}
        className="zenvora-holo-panel space-y-5 rounded-2xl p-5 sm:p-6"
      >
        <div className="space-y-2">
          <label
            htmlFor="video-topic-input"
            className="block text-xs font-semibold tracking-wide text-slate-200"
          >
            {vs.topicLabel}
          </label>
          <textarea
            id="video-topic-input"
            rows={4}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={vs.topicPlaceholder}
            className="min-h-[112px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-4 py-3 text-sm leading-relaxed text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-400">{vs.sampleLabel}:</span>
            {vs.samples.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                disabled={loading}
                onClick={() => {
                  setTopic(sample.topic);
                  setStyle(sample.style);
                  setAspectRatio(sample.aspectRatio);
                  void generateWithInput({
                    topic: sample.topic,
                    style: sample.style,
                    aspectRatio: sample.aspectRatio,
                  });
                }}
                className="min-h-[38px] rounded-lg border border-slate-800 bg-[#070E0D] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-emerald-600/60 hover:text-white disabled:opacity-50 transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Parameter Grid */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Style */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">{vs.styleLabel}</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#060B0A] p-1">
              {(['cartoon', '3d', 'realistic'] as VideoStyle[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setStyle(item)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors ${
                    style === item
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {vs.styles[item]}
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">{vs.aspectRatioLabel}</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#060B0A] p-1">
              {(['9:16', '16:9'] as VideoAspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={`min-h-[40px] rounded-lg px-3 text-xs font-medium tabular-nums transition-colors ${
                    aspectRatio === ratio
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {ratio} {ratio === '9:16' ? 'Reels' : 'Wide'}
                </button>
              ))}
            </div>
          </div>

          {/* Duration / Clip */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">{vs.durationLabel}</p>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-[#060B0A] p-1">
              {CLIP_DURATIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDurationPerClip(sec)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium tabular-nums transition-colors ${
                    durationPerClip === sec
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Clip Count */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">{vs.clipsLabel}</p>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-[#060B0A] p-1">
              {CLIP_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setClipCount(count)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium tabular-nums transition-colors ${
                    clipCount === count
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Platform Filter & Engine Mode + Generate CTA */}
        <div className="flex flex-col gap-4 border-t border-slate-800/70 pt-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-300">{vs.platformLabel}</p>
              <div className="flex flex-wrap gap-1.5">
                {(['all', ...ALL_PLATFORMS] as VideoPlatformSelection[]).map((plat) => (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => setTargetPlatform(plat)}
                    className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      targetPlatform === plat
                        ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200'
                        : 'border-slate-800 bg-[#060B0A] text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {plat === 'all' ? vs.allPlatforms : PLATFORM_META[plat].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">{vs.modeLabel}:</span>
              <button
                type="button"
                onClick={() => setEngineMode('local')}
                className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                  engineMode === 'local'
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                    : 'border-slate-800 bg-[#060B0A] text-slate-400 hover:text-white'
                }`}
              >
                {vs.modeZeroCost}
              </button>
              <button
                type="button"
                onClick={() => setEngineMode('ai')}
                className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                  engineMode === 'ai'
                    ? 'border-blue-500/70 bg-blue-950/60 text-blue-200'
                    : 'border-slate-800 bg-[#060B0A] text-slate-400 hover:text-white'
                }`}
              >
                {vs.modeAiEnhanced}
              </button>
              <button
                type="button"
                onClick={() => setEngineMode('modal')}
                className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                  engineMode === 'modal'
                    ? 'border-cyan-500/70 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-800 bg-[#060B0A] text-slate-400 hover:text-white'
                }`}
              >
                {mp.modeModal}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={!topic.trim() || loading}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{vs.generating}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>{vs.generateButton}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Modal API Endpoint & Key Session Config Card (never hardcoded, $0 fallback always ready) */}
      <form
        onSubmit={handleSaveModalConfig}
        aria-label={mp.title}
        className="zenvora-holo-panel-subtle space-y-3 rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Server className="h-4 w-4 text-cyan-400 shrink-0" />
              <span>{mp.title}</span>
            </h2>
            <p className="text-xs text-slate-400">{mp.subtitle}</p>
          </div>
          <span
            className={`self-start rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0 ${
              modalStatus?.configured
                ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border border-slate-700 bg-[#060B0A] text-slate-300'
            }`}
          >
            {modalStatus?.configured
              ? `${mp.statusReady}${modalStatus.endpointHost ? ` · ${modalStatus.endpointHost}` : ''}`
              : mp.statusFallback}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="modal-endpoint-url"
              className="block text-[11px] font-medium text-slate-300"
            >
              {mp.endpointLabel}
            </label>
            <input
              id="modal-endpoint-url"
              type="url"
              autoComplete="off"
              spellCheck={false}
              value={modalEndpointInput}
              onChange={(e) => {
                setModalEndpointInput(e.target.value);
                if (modalConfigFeedback) setModalConfigFeedback(null);
              }}
              placeholder={
                modalStatus?.endpointHost
                  ? `Active: https://${modalStatus.endpointHost}/... (enter URL to update)`
                  : mp.endpointPlaceholder
              }
              className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="modal-api-key"
              className="block text-[11px] font-medium text-slate-300"
            >
              {mp.apiKeyLabel}
            </label>
            <input
              id="modal-api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={modalKeyInput}
              onChange={(e) => {
                setModalKeyInput(e.target.value);
                if (modalConfigFeedback) setModalConfigFeedback(null);
              }}
              placeholder={
                modalStatus?.hasApiKey
                  ? 'Key configured in session · enter new key to replace'
                  : mp.apiKeyPlaceholder
              }
              className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-slate-500">{mp.securityNote}</p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={savingModalConfig || clearingModalConfig || (!modalEndpointInput.trim() && !modalKeyInput.trim())}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
            >
              {savingModalConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>{savingModalConfig ? mp.saving : mp.saveButton}</span>
            </button>

            {modalStatus?.keySource === 'session' && (
              <button
                type="button"
                disabled={savingModalConfig || clearingModalConfig}
                onClick={() => void handleClearModalConfig()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs font-medium text-slate-300 hover:border-rose-500/50 hover:text-rose-200 disabled:opacity-50 transition-colors"
              >
                {clearingModalConfig ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <X className="h-3.5 w-3.5" />
                )}
                <span>{mp.clearButton}</span>
              </button>
            )}
          </div>
        </div>

        {modalConfigFeedback && (
          <p
            role={modalConfigFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-[11px] ${
              modalConfigFeedback.kind === 'error' ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {modalConfigFeedback.text}
          </p>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Results Area */}
      {!promptPackage ? (
        <GlassCard3D
          tone="prism"
          glowHex="#10B981"
          interactive={false}
          className="flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
            <Film className="h-6 w-6 text-emerald-300" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-white">{vs.emptyStateTitle}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
            {vs.emptyStateBody}
          </p>
        </GlassCard3D>
      ) : (
        <section className="space-y-5">
          {/* Package Summary & Export Header */}
          <GlassCard3D
            tone="prism"
            glowHex="#38BDF8"
            interactive={false}
            className="flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-white tabular-nums">
                {promptPackage.clipCount} Clips · {promptPackage.totalDurationSec}s Total ·{' '}
                {promptPackage.durationPerClip}s/clip · {promptPackage.aspectRatio} ·{' '}
                {vs.styles[promptPackage.style]}
              </p>
              <p className="text-xs text-slate-400">
                Engine: {promptPackage.modelUsed} ({promptPackage.routeKind === 'local' ? '$0 zero-cost' : promptPackage.providerUsed})
                {promptPackage.fallbackUsed && promptPackage.fallbackReason
                  ? ` · Fallback: ${promptPackage.fallbackReason}`
                  : ''}
              </p>
              <p className="text-xs text-emerald-300/90">{promptPackage.disclaimer}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={runningModalNow}
                onClick={() => void handleRunModalOnCurrentPackage()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-600/50 bg-cyan-600/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-600/25 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {runningModalNow ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
                ) : (
                  <Server className="h-4 w-4 text-cyan-300" />
                )}
                <span>{runningModalNow ? mp.runningModal : mp.runModalButton}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopy('all-pack', formatPackageForExport(promptPackage))}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-600/50 bg-emerald-600/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/25 transition-colors whitespace-nowrap"
              >
                {copiedKey === 'all-pack' ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copiedKey === 'all-pack' ? vs.copied : vs.copyAll}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-700 bg-[#060B0A] px-4 py-2 text-xs font-medium text-slate-200 hover:border-blue-500/60 hover:text-white transition-colors whitespace-nowrap"
              >
                <Download className="h-4 w-4 text-blue-400" />
                <span>{vs.downloadTxt}</span>
              </button>
            </div>
          </GlassCard3D>

          {promptPackage.modalOutcome && (
            <div
              role="status"
              className={`flex flex-col gap-2 rounded-2xl border px-4 py-3.5 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between ${
                promptPackage.modalOutcome.ok
                  ? 'border-emerald-600/50 bg-emerald-950/35 text-emerald-100'
                  : 'border-amber-600/50 bg-amber-950/30 text-amber-100'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {promptPackage.modalOutcome.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                )}
                <div className="space-y-1">
                  <p className="font-medium">{promptPackage.modalOutcome.message}</p>
                  {promptPackage.modalOutcome.responsePreview && (
                    <p className="text-[11px] opacity-80">
                      Response: {promptPackage.modalOutcome.responsePreview}
                    </p>
                  )}
                </div>
              </div>
              {promptPackage.modalOutcome.videoUrl && (
                <a
                  href={promptPackage.modalOutcome.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 self-start rounded-lg border border-emerald-500/60 bg-emerald-600/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/35 whitespace-nowrap shrink-0 sm:self-center"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{mp.openVideoLink}</span>
                </a>
              )}
            </div>
          )}

          {/* Send to Automation (Webhook / JSON) Panel */}
          <div
            aria-label="Send to Automation (Webhook / JSON)"
            className="zenvora-holo-panel space-y-4 rounded-2xl p-5 sm:p-6 border-sky-500/25"
          >
            <div className="flex flex-col gap-2 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                  <Webhook className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span>{ap.title}</span>
                </h2>
                <p className="max-w-3xl text-xs leading-relaxed text-slate-300">
                  {ap.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowJsonPreview((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-slate-700 bg-[#060B0A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Code2 className="h-3.5 w-3.5 text-cyan-400" />
                <span>{showJsonPreview ? ap.hideJsonPreview : ap.showJsonPreview}</span>
                {showJsonPreview ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Webhook Input + Ephemeral Optional Header */}
            <div className="space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                <div className="flex-1 space-y-1.5">
                  <label
                    htmlFor="automation-webhook-url"
                    className="block text-xs font-medium text-slate-200"
                  >
                    {ap.webhookUrlLabel}
                  </label>
                  <input
                    id="automation-webhook-url"
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder={ap.webhookUrlPlaceholder}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={dispatchingAutomation}
                    onClick={() => void handleDispatchAutomation()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {dispatchingAutomation ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{ap.sendingWebhook}</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>
                          {webhookUrl.trim() ? ap.sendWebhookButton : ap.prepareJsonButton}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopy('automation-json', formattedAutomationJson)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-600/50 bg-emerald-600/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/25 transition-colors whitespace-nowrap"
                  >
                    {copiedKey === 'automation-json' ? (
                      <Check className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>
                      {copiedKey === 'automation-json' ? vs.copied : ap.copyJsonButton}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#060B0A] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-blue-500/60 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="h-4 w-4 text-blue-400" />
                    <span>{ap.downloadJsonButton}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'automation-srt',
                        activeAutomationPayload?.srtSubtitles ?? ''
                      )
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#060B0A] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-emerald-500/60 hover:text-white transition-colors whitespace-nowrap"
                  >
                    {copiedKey === 'automation-srt' ? (
                      <Check className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Subtitles className="h-4 w-4 text-amber-300" />
                    )}
                    <span>
                      {copiedKey === 'automation-srt' ? vs.copied : ap.copySrtButton}
                    </span>
                  </button>
                </div>
              </div>

              {/* Optional Ephemeral Custom Header Toggle (never persisted, no default secret) */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowAuthFields((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                  <span>{ap.optionalAuthToggle}</span>
                  {showAuthFields ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {showAuthFields && (
                  <div className="mt-2.5 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-[#060B0A] p-3.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="automation-header-name"
                        className="block text-[11px] font-medium text-slate-300"
                      >
                        {ap.headerNameLabel}
                      </label>
                      <input
                        id="automation-header-name"
                        type="text"
                        value={authHeaderName}
                        onChange={(e) => setAuthHeaderName(e.target.value)}
                        placeholder="Authorization"
                        autoComplete="off"
                        className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="automation-header-value"
                        className="block text-[11px] font-medium text-slate-300"
                      >
                        {ap.headerValueLabel}
                      </label>
                      <input
                        id="automation-header-value"
                        type="password"
                        value={authHeaderValue}
                        onChange={(e) => setAuthHeaderValue(e.target.value)}
                        placeholder="Bearer …"
                        autoComplete="new-password"
                        className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 sm:col-span-2">
                      {ap.headerSecretNote}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Dispatch Result / Manual Browser Action or Login Notice */}
            {automationError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs leading-relaxed text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{automationError}</span>
              </div>
            )}

            {automationResult && automationResult.manualActionRequired && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-amber-600/60 bg-amber-950/35 px-4 py-3.5 text-xs leading-relaxed text-amber-100"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">{ap.manualActionTitle}</p>
                  <p>{automationResult.manualActionReason || automationResult.message}</p>
                  {automationResult.responsePreview && (
                    <p className="text-[11px] text-amber-200/75">
                      Response snippet: {automationResult.responsePreview}
                    </p>
                  )}
                </div>
              </div>
            )}

            {automationResult &&
              !automationResult.manualActionRequired &&
              automationResult.ok && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-600/50 bg-emerald-950/35 px-4 py-3 text-xs leading-relaxed text-emerald-100"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="space-y-1">
                    <p>{automationResult.message}</p>
                    {automationResult.responsePreview && (
                      <p className="text-[11px] text-emerald-200/80">
                        Response: {automationResult.responsePreview}
                      </p>
                    )}
                  </div>
                </div>
              )}

            {automationResult &&
              !automationResult.manualActionRequired &&
              !automationResult.ok && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs leading-relaxed text-rose-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div className="space-y-1">
                    <p>{automationResult.message}</p>
                    {automationResult.responsePreview && (
                      <p className="text-[11px] text-rose-200/80">
                        Response: {automationResult.responsePreview}
                      </p>
                    )}
                  </div>
                </div>
              )}

            {/* Collapsible JSON Payload Preview */}
            {showJsonPreview && activeAutomationPayload && (
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060B0A]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2 text-[11px] text-slate-400">
                  <span>
                    schema: {activeAutomationPayload.schemaVersion} · scenes:{' '}
                    {activeAutomationPayload.sceneVideoPrompts.length} · SRT included
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('json-preview', formattedAutomationJson)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-500/60 hover:text-white"
                  >
                    {copiedKey === 'json-preview' ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedKey === 'json-preview' ? vs.copied : ap.copyJsonButton}</span>
                  </button>
                </div>
                <pre className="max-h-80 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-cyan-100/90">
                  {formattedAutomationJson}
                </pre>
              </div>
            )}
          </div>

          {/* Vertical Clip Cards */}
          <div className="space-y-5">
            {promptPackage.clips.map((clip: VideoPromptClip) => {
              const masterKey = `clip-${clip.clipNumber}-master`;
              const negKey = `clip-${clip.clipNumber}-neg`;
              const platforms = visiblePlatformsForClip(promptPackage);

              return (
                <GlassCard3D
                  key={clip.clipNumber}
                  as="article"
                  tone="prism"
                  glowHex={clip.clipNumber % 2 === 0 ? '#38BDF8' : '#10B981'}
                  className="space-y-4 rounded-2xl p-5 sm:p-6"
                >
                  {/* Clip Header */}
                  <div className="flex flex-col gap-2 border-b border-slate-800/80 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-white sm:text-lg">
                        <span className="text-emerald-400 tabular-nums">
                          Clip {String(clip.clipNumber).padStart(2, '0')}
                        </span>{' '}
                        · {clip.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {clip.durationSec}s · {clip.aspectRatio} · {vs.styles[clip.style]}
                      </p>
                    </div>
                  </div>

                  {/* Camera, Lighting, Beat Context */}
                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-800/80 bg-[#060B0A] p-3">
                      <p className="flex items-center gap-1.5 font-medium text-cyan-300">
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        <span>{vs.cameraLabel}</span>
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-200">{clip.cameraMovement}</p>
                    </div>
                    <div className="rounded-xl border border-slate-800/80 bg-[#060B0A] p-3">
                      <p className="flex items-center gap-1.5 font-medium text-amber-300">
                        <Sun className="h-3.5 w-3.5 shrink-0" />
                        <span>{vs.lightingLabel}</span>
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-200">{clip.lighting}</p>
                    </div>
                  </div>

                  {clip.narrationOrContext && (
                    <div className="rounded-xl border border-slate-800/70 bg-[#070E0D] px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                      <span className="font-semibold text-slate-200">{vs.contextLabel}: </span>
                      <span>{clip.narrationOrContext}</span>
                    </div>
                  )}

                  {/* Master Universal Prompt */}
                  <div className="overflow-hidden rounded-xl border border-emerald-800/50 bg-[#060B0A]">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-2">
                      <span className="text-xs font-semibold text-emerald-300">
                        {vs.masterPromptLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(masterKey, clip.prompt)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600/20 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-600/35 transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === masterKey ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === masterKey ? vs.copied : vs.copyPrompt}</span>
                      </button>
                    </div>
                    <p className="p-3.5 text-xs leading-relaxed text-slate-100 sm:text-[13px]">
                      {clip.prompt}
                    </p>
                  </div>

                  {/* Platform-Formatted Prompts (Kling, Luma, Runway, Pika) */}
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {platforms.map((platform) => {
                      const platKey = `clip-${clip.clipNumber}-${platform}`;
                      const platText = clip.platformPrompts[platform];
                      const meta = PLATFORM_META[platform];
                      return (
                        <div
                          key={platform}
                          className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-800/90 bg-[#060B0A]"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-white">
                                {meta.label}
                              </p>
                              <p className="truncate text-[11px] text-slate-400">{meta.hint}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopy(platKey, platText)}
                              aria-label={`Copy ${meta.label} prompt for Clip ${clip.clipNumber}`}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                            >
                              {copiedKey === platKey ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{copiedKey === platKey ? vs.copied : vs.copyPrompt}</span>
                            </button>
                          </div>
                          <p className="p-3.5 text-xs leading-relaxed text-slate-300 break-words">
                            {platText}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Negative Prompt with Copy */}
                  <div className="flex flex-col gap-2 rounded-xl border border-slate-800/70 bg-[#060B0A] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      <span className="font-semibold text-slate-300">
                        {vs.negativePromptLabel}:{' '}
                      </span>
                      {clip.negativePrompt}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopy(negKey, clip.negativePrompt)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 self-start rounded-lg border border-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0 sm:self-center"
                    >
                      {copiedKey === negKey ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === negKey ? vs.copied : vs.copyPrompt}</span>
                    </button>
                  </div>
                </GlassCard3D>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
