import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../lib/api.ts';
import type {
  LanguageCode,
  NextGenExecutionResponse,
  NextGenExecutionStep,
  NextGenModelDescriptor,
} from '../shared/types.ts';

interface NextGenTaskRunnerModalProps {
  model: NextGenModelDescriptor | null;
  isOpen: boolean;
  onClose: () => void;
  language: LanguageCode;
  onSendToChat?: (text: string) => void;
  onOpenVoiceChat?: () => void;
  onOpenAppBuilder?: (prompt: string) => void;
}

export function NextGenTaskRunnerModal({
  model,
  isOpen,
  onClose,
  language,
  onSendToChat,
  onOpenVoiceChat,
  onOpenAppBuilder,
}: NextGenTaskRunnerModalProps) {
  if (!isOpen || !model) return null;

  const defaultPrompt =
    language === 'gu'
      ? model.samplePromptGu
      : model.samplePromptEn;

  const [prompt, setPrompt] = useState(defaultPrompt);
  const [targetUrl, setTargetUrl] = useState('https://news.ycombinator.com');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<NextGenExecutionResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // If Gemini 4 Live is clicked, provide quick jump to Live Voice & Video
  const isLiveVoiceModel = model.id === 'gemini-4-live';
  const isComputerUse = model.id === 'computer-use-agent';
  const isClaudeDesktop = model.id === 'claude-fable-5.2';

  const handleRun = async () => {
    if (!prompt.trim()) return;
    setRunning(true);
    setErrorMsg(null);
    setResult(null);

    try {
      const res = await api.executeNextGenTask({
        modelId: model.id,
        prompt: prompt.trim(),
        language,
        targetUrl: isComputerUse ? targetUrl : undefined,
      });

      setResult(res);
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = () => {
    if (!result?.output) return;
    navigator.clipboard.writeText(result.output);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl rounded-2xl border border-emerald-500/40 bg-[#030907] text-slate-100 shadow-[0_24px_64px_-16px_rgba(16,185,129,0.35)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-emerald-500/20 bg-[#051410] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
              {model.category === 'agent' ? (
                <BrainCircuit className="h-5 w-5" />
              ) : isClaudeDesktop ? (
                <Monitor className="h-5 w-5" />
              ) : (
                <Sparkles className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">{model.name}</h3>
                <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {model.badge}
                </span>
              </div>
              <p className="text-xs text-emerald-400/80 font-medium">{model.provider}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-950/60 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Description & Capabilities */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-4 space-y-2">
            <p className="text-xs text-slate-200 leading-relaxed">
              {language === 'gu'
                ? model.descriptionGu
                : language === 'hi'
                ? model.descriptionHi
                : model.descriptionEn}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {model.capabilities.map((cap, i) => (
                <span
                  key={i}
                  className="rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 text-[10px] text-emerald-300"
                >
                  ✓ {cap}
                </span>
              ))}
            </div>
          </div>

          {/* Quick Voice Mode shortcut if Gemini 4 Live */}
          {isLiveVoiceModel && onOpenVoiceChat && (
            <div className="flex items-center justify-between p-3.5 rounded-xl border border-teal-500/40 bg-teal-950/30">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-teal-200">
                  {language === 'gu'
                    ? 'લાઇવ વૉઇસ & વિડીયો ચેટ ઉપલબ્ધ છે'
                    : 'Live Voice & Video Multimodal Available'}
                </p>
                <p className="text-[11px] text-slate-300">
                  {language === 'gu'
                    ? '૨,૦૦૦+ કુદરતી અવાજો સાથે રીઅલ-ટાઇમ માઇક્રોફોન અને કેમેરા સેશન શરૂ કરો.'
                    : 'Real-time conversational speech with 2,000+ voices and video perception.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVoiceChat();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-teal-400 transition-colors"
              >
                <span>{language === 'gu' ? 'વૉઇસ શરૂ કરો' : 'Open Voice'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Target URL input if Computer Use */}
          {isComputerUse && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  {language === 'gu'
                    ? 'ટાર્ગેટ વેબસાઇટ URL (વેબ ઓટોમેશન માટે)'
                    : 'Target Website URL (For Web Automation)'}
                </span>
              </label>
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl border border-emerald-500/30 bg-black/60 px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          )}

          {/* Goal / Instruction Prompt */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-emerald-300">
                {language === 'gu'
                  ? 'કાર્ય અથવા પ્રશ્ન (Goal / Instruction)'
                  : 'Task Goal or Prompt Instruction'}
              </label>
              <button
                type="button"
                onClick={() => setPrompt(defaultPrompt)}
                className="text-[11px] text-slate-400 hover:text-emerald-300 underline"
              >
                {language === 'gu' ? 'મૂળ પ્રોમ્પ્ટ લોડ કરો' : 'Reset Default'}
              </button>
            </div>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter your instruction..."
              className="w-full rounded-xl border border-emerald-500/30 bg-black/60 p-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {/* Action Trigger Button */}
          <div className="flex items-center justify-between pt-1">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>ZENVORA $0 Free Engine • Real-Time Execution</span>
            </div>
            <button
              type="button"
              onClick={handleRun}
              disabled={running || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-500/25 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{language === 'gu' ? 'કાર્યવાહી ચાલુ છે...' : 'Executing...'}</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>
                    {language === 'gu' ? model.actionLabelGu : model.actionLabelEn}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Step Progress Checklist during/after execution */}
          {result && result.steps && result.steps.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-[#020505] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-400 border-b border-slate-800 pb-2">
                <span>
                  {language === 'gu'
                    ? 'કાર્યવાહીના તબક્કા (Execution Steps)'
                    : 'Execution Steps'}
                </span>
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {(result.durationMs / 1000).toFixed(2)}s
                </span>
              </div>
              <div className="space-y-1.5 pt-1">
                {result.steps.map((s, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-slate-200">{s.step}</span>
                      {s.detail && (
                        <p className="text-[11px] text-slate-400">{s.detail}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Screenshot Display if Computer Use */}
          {result?.screenshotUrl && (
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {language === 'gu' ? 'કેપ્ચર થયેલ સ્ક્રીનશોટ (Visual Proof)' : 'Captured Screen Visual'}
              </span>
              <div className="overflow-hidden rounded-xl border border-emerald-500/30">
                <img
                  src={result.screenshotUrl}
                  alt="Computer Use Screen Visual"
                  className="w-full object-cover max-h-64"
                />
              </div>
            </div>
          )}

          {/* Execution Output Display */}
          {result && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-300">
                  {language === 'gu' ? 'પરિણામ (Execution Result)' : 'Execution Result'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white transition-colors"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                  {result.desktopZipUrl && (
                    <a
                      href={result.desktopZipUrl}
                      download={result.downloadFilename || 'desktop-app.zip'}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-black hover:bg-emerald-400 transition-colors shadow-md shadow-emerald-500/20"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>
                        {language === 'gu'
                          ? 'ડેસ્કટોપ એપ ડાઉનલોડ (.zip)'
                          : 'Download Desktop App (.zip)'}
                      </span>
                    </a>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/25 bg-[#020505] p-4 text-xs text-slate-200 overflow-x-auto max-h-72 overflow-y-auto leading-relaxed prose prose-invert prose-emerald prose-xs max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {result.output}
                </ReactMarkdown>
              </div>

              {/* Hand-off action buttons */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                {onSendToChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSendToChat(
                        `[${model.name}]\n${result.output}`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/40 transition-colors"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    <span>
                      {language === 'gu'
                        ? 'Master Brain માં મોકલો'
                        : 'Send to Master Brain Chat'}
                    </span>
                  </button>
                )}

                {onOpenAppBuilder && isClaudeDesktop && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAppBuilder(prompt);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-500/30 bg-teal-950/40 px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-900/40 transition-colors"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>
                      {language === 'gu'
                        ? 'App Builder માં ખોલો'
                        : 'Open in App Builder'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
