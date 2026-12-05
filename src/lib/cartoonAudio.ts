import { api } from './api.ts';
import type {
  CartoonBgmStyle,
  CartoonCharacterSpec,
  CartoonSceneSpec,
  LanguageCode,
} from '../shared/types.ts';

function langToBcp47(language: LanguageCode): string {
  if (language === 'gu') return 'gu-IN';
  if (language === 'hi') return 'hi-IN';
  return 'en-US';
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class CartoonAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private bgmTimer: number | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private ttsCache = new Map<string, string>(); // key -> base64 wav
  private currentAudioLevel = 0;
  private levelDecayTimer: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    if (!this.ctx) {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
      try {
        this.mediaDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.mediaDest);
      } catch {
        this.mediaDest = null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getLiveAudioLevel(): number {
    return this.currentAudioLevel;
  }

  getCaptureAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest?.stream ?? null;
  }

  startBgm(style: CartoonBgmStyle) {
    this.stopBgm();
    if (style === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const scales: Record<Exclude<CartoonBgmStyle, 'none'>, number[]> = {
      cheerful: [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23],
      epic: [196.0, 246.94, 293.66, 392.0, 329.63, 293.66, 246.94, 220.0],
      calm: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 246.94, 220.0],
    };
    const notes = scales[style];
    const tempoMs = style === 'cheerful' ? 380 : style === 'epic' ? 460 : 640;
    let step = 0;

    const tick = () => {
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = notes[step % notes.length];
      step++;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = style === 'epic' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + tempoMs / 1000);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + tempoMs / 1000 + 0.03);
    };

    tick();
    this.bgmTimer = window.setInterval(tick, tempoMs);
  }

  stopBgm() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  stopSpeech() {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore already stopped
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.levelDecayTimer !== null) {
      window.clearInterval(this.levelDecayTimer);
      this.levelDecayTimer = null;
    }
    this.currentAudioLevel = 0;
  }

  stopAll() {
    this.stopBgm();
    this.stopSpeech();
  }

  async speakSceneDialogue(params: {
    scene: CartoonSceneSpec;
    speaker?: CartoonCharacterSpec;
    language: LanguageCode;
    preferGeminiTts?: boolean;
  }): Promise<'gemini-tts' | 'browser-speech' | 'silent'> {
    this.stopSpeech();
    const text = (params.scene.dialogue || params.scene.caption || '').trim();
    if (!text) return 'silent';

    const voiceName = params.speaker?.geminiVoiceName ?? 'Puck';
    const cacheKey = `${params.language}|${voiceName}|${text}`;

    // 1. Try Gemini TTS when requested/cached so WAV audio enters MediaRecorder too
    if (params.preferGeminiTts !== false) {
      try {
        let base64Wav = this.ttsCache.get(cacheKey);
        if (!base64Wav) {
          const res = await api.synthesizeCartoonSpeech({
            text,
            language: params.language,
            voiceName,
            styleHint: params.speaker ? `Cartoon voice for ${params.speaker.role}` : undefined,
          });
          if (res.ok && res.audioBase64) {
            base64Wav = res.audioBase64;
            this.ttsCache.set(cacheKey, base64Wav);
          }
        }

        if (base64Wav) {
          const ctx = this.ensureContext();
          if (ctx && this.masterGain) {
            const bytes = base64ToUint8Array(base64Wav);
            const arrayBuf = new ArrayBuffer(bytes.byteLength);
            new Uint8Array(arrayBuf).set(bytes);
            const audioBuf = await ctx.decodeAudioData(arrayBuf);
            const source = ctx.createBufferSource();
            source.buffer = audioBuf;
            source.connect(this.masterGain);
            this.activeSource = source;
            this.currentAudioLevel = 0.78;
            this.levelDecayTimer = window.setInterval(() => {
              this.currentAudioLevel = 0.35 + Math.random() * 0.55;
            }, 90);
            source.onended = () => {
              this.activeSource = null;
              if (this.levelDecayTimer !== null) {
                window.clearInterval(this.levelDecayTimer);
                this.levelDecayTimer = null;
              }
              this.currentAudioLevel = 0;
            };
            source.start();
            return 'gemini-tts';
          }
        }
      } catch {
        // Clean fallback to free browser speechSynthesis below
      }
    }

    // 2. Free browser SpeechSynthesis fallback (works offline & at $0)
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = langToBcp47(params.language);
        utter.pitch = params.speaker?.voicePitch ?? 1.05;
        utter.rate = params.speaker?.voiceRate ?? 1.0;

        this.currentAudioLevel = 0.7;
        utter.onboundary = () => {
          this.currentAudioLevel = 0.4 + Math.random() * 0.6;
        };
        utter.onend = () => {
          this.currentAudioLevel = 0;
        };
        utter.onerror = () => {
          this.currentAudioLevel = 0;
        };
        window.speechSynthesis.speak(utter);
        return 'browser-speech';
      } catch {
        return 'silent';
      }
    }

    return 'silent';
  }
}
