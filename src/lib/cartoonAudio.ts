import { api } from './api.ts';
import type {
  CartoonBgmStyle,
  CartoonCharacterSpec,
  CartoonSceneSpec,
  CartoonSoundEffect,
  CartoonStoryProject,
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
  private voiceGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private bgmTimer: number | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private ttsCache = new Map<string, string>(); // key -> base64 wav
  private decodedCache = new Map<string, AudioBuffer>();
  private currentAudioLevel = 0;
  private levelDecayTimer: number | null = null;

  private muted = false;
  private voiceVol = 0.92;
  private musicVol = 0.45;
  private sfxVol = 0.65;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    if (!this.ctx) {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceVol;
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

      this.voiceGain.connect(this.analyser);
      this.analyser.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);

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

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.9, this.ctx.currentTime);
    }
  }

  setVoiceVolume(vol: number) {
    this.voiceVol = Math.max(0, Math.min(1, vol));
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setValueAtTime(this.voiceVol, this.ctx.currentTime);
    }
  }

  setMusicVolume(vol: number) {
    this.musicVol = Math.max(0, Math.min(1, vol));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(this.musicVol, this.ctx.currentTime);
    }
  }

  getLiveAudioLevel(): number {
    if (this.activeSource && this.analyser && this.analyserData) {
      this.analyser.getByteTimeDomainData(this.analyserData);
      let sumSq = 0;
      for (let i = 0; i < this.analyserData.length; i++) {
        const centered = (this.analyserData[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / this.analyserData.length);
      return Math.min(1, rms * 3.8);
    }
    return this.currentAudioLevel;
  }

  getCaptureAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest?.stream ?? null;
  }

  playSceneSfx(sfx?: CartoonSoundEffect) {
    if (!sfx || sfx === 'none' || this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const playTone = (freq: number, delay: number, dur: number, type: OscillatorType, gainPeak = 0.14) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + dur);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    if (sfx === 'chime') {
      playTone(659.25, 0, 0.25, 'sine', 0.12);
      playTone(880, 0.11, 0.35, 'sine', 0.1);
    } else if (sfx === 'fanfare') {
      playTone(523.25, 0, 0.22, 'triangle', 0.14);
      playTone(659.25, 0.14, 0.22, 'triangle', 0.14);
      playTone(783.99, 0.28, 0.42, 'triangle', 0.16);
    } else if (sfx === 'gavel') {
      playTone(170, 0, 0.14, 'square', 0.15);
      playTone(135, 0.18, 0.16, 'square', 0.15);
    } else if (sfx === 'footsteps') {
      playTone(120, 0, 0.08, 'triangle', 0.12);
      playTone(110, 0.24, 0.08, 'triangle', 0.12);
      playTone(125, 0.48, 0.08, 'triangle', 0.12);
    } else if (sfx === 'thunder') {
      playTone(68, 0, 0.65, 'sawtooth', 0.16);
    }
  }

  startBgm(style: CartoonBgmStyle) {
    this.stopBgm();
    if (style === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    const scales: Record<Exclude<CartoonBgmStyle, 'none'>, number[]> = {
      cheerful: [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23],
      epic: [196.0, 246.94, 293.66, 392.0, 329.63, 293.66, 246.94, 220.0],
      calm: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 246.94, 220.0],
    };
    const notes = scales[style];
    const tempoMs = style === 'cheerful' ? 380 : style === 'epic' ? 460 : 640;
    let step = 0;

    const tick = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = notes[step % notes.length];
      step++;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = style === 'epic' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.075, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + tempoMs / 1000);
      osc.connect(gain);
      gain.connect(this.musicGain);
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

  async prefetchProjectAudio(project: CartoonStoryProject, preferGeminiTts = true): Promise<void> {
    if (!preferGeminiTts) return;
    const deadlineMs = Date.now() + 2000;
    const ctx = this.ensureContext();
    const charMap = new Map(project.characters.map((c) => [c.id, c]));

    for (const scene of project.scenes) {
      if (Date.now() > deadlineMs) break;
      const text = (scene.dialogue || scene.caption || '').trim();
      if (!text) continue;
      const speaker = charMap.get(scene.speakerCharacterId);
      const voiceName = speaker?.geminiVoiceName ?? 'Puck';
      const cacheKey = `${project.language}|${voiceName}|${text}`;
      if (this.decodedCache.has(cacheKey)) continue;

      try {
        let base64Wav = this.ttsCache.get(cacheKey);
        if (!base64Wav) {
          const res = await Promise.race([
            api.synthesizeCartoonSpeech({
              text,
              language: project.language,
              voiceName,
              styleHint: speaker ? `Cartoon voice for ${speaker.role}` : undefined,
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
          ]);
          if (!res) break;
          if (res.ok && res.audioBase64) {
            base64Wav = res.audioBase64;
            this.ttsCache.set(cacheKey, base64Wav);
          } else if (res.fallbackToBrowserSpeech) {
            break;
          }
        }
        if (base64Wav && ctx) {
          const bytes = base64ToUint8Array(base64Wav);
          const arrayBuf = new ArrayBuffer(bytes.byteLength);
          new Uint8Array(arrayBuf).set(bytes);
          const decoded = await ctx.decodeAudioData(arrayBuf);
          this.decodedCache.set(cacheKey, decoded);
        }
      } catch {
        break;
      }
    }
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

    // 1. Play decoded / fetched Gemini TTS WAV so audio enters MediaRecorder cleanly at t=0
    if (params.preferGeminiTts !== false) {
      try {
        const ctx = this.ensureContext();
        let audioBuf = this.decodedCache.get(cacheKey);
        if (!audioBuf) {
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
          if (base64Wav && ctx) {
            const bytes = base64ToUint8Array(base64Wav);
            const arrayBuf = new ArrayBuffer(bytes.byteLength);
            new Uint8Array(arrayBuf).set(bytes);
            audioBuf = await ctx.decodeAudioData(arrayBuf);
            this.decodedCache.set(cacheKey, audioBuf);
          }
        }

        if (audioBuf && ctx && this.voiceGain) {
          const source = ctx.createBufferSource();
          source.buffer = audioBuf;
          source.connect(this.voiceGain);
          this.activeSource = source;
          this.currentAudioLevel = 0.78;
          source.onended = () => {
            this.activeSource = null;
            this.currentAudioLevel = 0;
          };
          source.start();
          return 'gemini-tts';
        }
      } catch {
        // Clean fallback to free browser speechSynthesis below
      }
    }

    // 2. Free browser SpeechSynthesis fallback (works offline & at $0)
    if (!this.muted && this.voiceVol > 0.02 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = langToBcp47(params.language);
        utter.pitch = params.speaker?.voicePitch ?? 1.05;
        utter.rate = params.speaker?.voiceRate ?? 1.0;
        utter.volume = Math.min(1, this.voiceVol);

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
