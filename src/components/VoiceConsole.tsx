import { Mic, MicOff, Radio, Volume2, VolumeX, X } from 'lucide-react';
import type { LanguageCode } from '../shared/types.ts';
import { HolographicOrb3D, type OrbAssistantState } from './HolographicOrb3D.tsx';

interface VoiceConsoleProps {
  open: boolean;
  onClose: () => void;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  sttSupported: boolean;
  ttsSupported: boolean;
  listening: boolean;
  speaking: boolean;
  interimTranscript: string;
  autoReadReplies: boolean;
  onToggleAutoRead: (val: boolean) => void;
  autoSendVoice: boolean;
  onToggleAutoSend: (val: boolean) => void;
  voiceError: string | null;
  onClearVoiceError: () => void;
  onToggleListening: () => void;
  onStopSpeaking: () => void;
  thinking?: boolean;
  labels: {
    title: string;
    subtitle: string;
    tapToSpeak: string;
    listeningNow: string;
    speakingNow: string;
    stopSpeaking: string;
    autoReadLabel: string;
    autoSendLabel: string;
    unsupportedHint: string;
    close: string;
  };
  languageNames: Record<LanguageCode, string>;
}

const WAVE_BARS = [
  { heightClass: 'h-2.5', delayClass: '[animation-delay:0ms]' },
  { heightClass: 'h-5', delayClass: '[animation-delay:75ms]' },
  { heightClass: 'h-3.5', delayClass: '[animation-delay:150ms]' },
  { heightClass: 'h-6', delayClass: '[animation-delay:225ms]' },
  { heightClass: 'h-4', delayClass: '[animation-delay:300ms]' },
  { heightClass: 'h-5', delayClass: '[animation-delay:375ms]' },
  { heightClass: 'h-3', delayClass: '[animation-delay:450ms]' },
  { heightClass: 'h-4', delayClass: '[animation-delay:525ms]' },
  { heightClass: 'h-2.5', delayClass: '[animation-delay:600ms]' },
];

export function VoiceConsole({
  open,
  onClose,
  language,
  onChangeLanguage,
  sttSupported,
  ttsSupported,
  listening,
  speaking,
  interimTranscript,
  autoReadReplies,
  onToggleAutoRead,
  autoSendVoice,
  onToggleAutoSend,
  voiceError,
  onClearVoiceError,
  onToggleListening,
  onStopSpeaking,
  thinking = false,
  labels,
  languageNames,
}: VoiceConsoleProps) {
  if (!open) return null;

  const orbState: OrbAssistantState = listening
    ? 'listening'
    : speaking
    ? 'speaking'
    : thinking
    ? 'thinking'
    : 'idle';

  const statusText = listening
    ? labels.listeningNow
    : speaking
    ? labels.speakingNow
    : thinking
    ? 'Master Brain processing...'
    : labels.subtitle;

  return (
    <div className="mx-3 mt-3 zenvora-chat-panel rounded-2xl p-4 sm:mx-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-400/20 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-14 shrink-0 rounded-xl border border-sky-400/35 bg-[#040715]">
            <HolographicOrb3D
              state={orbState}
              interactive={false}
              compact
              className="h-full w-full"
              label={labels.title}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Radio
                className={`h-3.5 w-3.5 shrink-0 ${
                  listening
                    ? 'text-sky-400'
                    : speaking
                    ? 'text-purple-400'
                    : 'text-indigo-300'
                }`}
              />
              <h3 className="text-sm font-semibold text-white truncate">{labels.title}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-300 truncate">{statusText}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-indigo-500/25 bg-[#040715] p-1">
            {(['en', 'hi', 'gu'] as LanguageCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLanguage(code)}
                className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  language === code
                    ? 'bg-gradient-to-r from-sky-500 to-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {languageNames[code]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-indigo-500/25 bg-[#040715] text-slate-300 hover:border-sky-400/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Controls & Live Waveform */}
      <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleListening}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all whitespace-nowrap ${
              listening
                ? 'bg-gradient-to-r from-sky-400 to-indigo-400 text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.5)]'
                : 'border border-sky-400/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{listening ? labels.listeningNow : labels.tapToSpeak}</span>
          </button>

          {speaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-purple-400/50 bg-purple-500/20 px-4 text-xs font-semibold text-purple-200 hover:bg-purple-500/30"
            >
              <VolumeX className="h-4 w-4" />
              <span>{labels.stopSpeaking}</span>
            </button>
          )}

          {/* Waveform Bars (CSS classes, no JSX inline styles) */}
          <div
            className="flex h-10 items-center gap-1 rounded-xl border border-indigo-500/25 bg-[#040715] px-3"
            aria-hidden="true"
          >
            {WAVE_BARS.map((bar, idx) => {
              const active = listening || speaking;
              return (
                <span
                  key={idx}
                  className={`w-1 rounded-full transition-colors ${bar.heightClass} ${bar.delayClass} ${
                    listening
                      ? 'bg-sky-400 zenvora-voice-bar'
                      : speaking
                      ? 'bg-purple-400 zenvora-voice-bar'
                      : 'bg-slate-700 scale-y-50'
                  } ${!active ? 'opacity-60' : ''}`}
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          {ttsSupported && (
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-indigo-500/25 bg-[#040715] px-3 py-1.5">
              <input
                type="checkbox"
                checked={autoReadReplies}
                onChange={(e) => onToggleAutoRead(e.target.checked)}
                className="h-4 w-4 accent-purple-500"
              />
              <Volume2 className="h-3.5 w-3.5 text-purple-400" />
              <span>{labels.autoReadLabel}</span>
            </label>
          )}

          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-indigo-500/25 bg-[#040715] px-3 py-1.5">
            <input
              type="checkbox"
              checked={autoSendVoice}
              onChange={(e) => onToggleAutoSend(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            <span>{labels.autoSendLabel}</span>
          </label>
        </div>
      </div>

      {interimTranscript && (
        <div className="mt-3 rounded-xl border border-sky-400/35 bg-[#040A1C] px-3.5 py-2.5 text-xs text-sky-200">
          <span className="font-semibold text-sky-300">Live transcript: </span>
          <span>{interimTranscript}</span>
        </div>
      )}

      {!sttSupported && (
        <p className="mt-3 rounded-xl border border-indigo-400/30 bg-indigo-950/30 px-3.5 py-2 text-xs text-indigo-200">
          {labels.unsupportedHint}
        </p>
      )}

      {voiceError && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2 text-xs text-rose-200">
          <span>{voiceError}</span>
          <button
            type="button"
            onClick={onClearVoiceError}
            className="min-h-[32px] rounded-lg px-2 text-rose-300 hover:bg-rose-900/40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
