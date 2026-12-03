import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../shared/types.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function mapLanguageToSpeechLocale(language: LanguageCode): string {
  switch (language) {
    case 'hi':
      return 'hi-IN';
    case 'gu':
      return 'gu-IN';
    case 'en':
    default:
      return 'en-US';
  }
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface UseVoiceAssistantOptions {
  language: LanguageCode;
  onFinalTranscript?: (text: string) => void;
}

export function useVoiceAssistant({ language, onFinalTranscript }: UseVoiceAssistantOptions) {
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const [sttSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );

  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setInterimTranscript('');
  }, []);

  const startListening = useCallback(() => {
    setVoiceError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice input (Web Speech API) is not supported in this browser. Type below or open in Chrome on Android/Desktop.'
      );
      return false;
    }

    if (recognitionRef.current) {
      stopListening();
    }

    try {
      const rec = new Ctor();
      rec.lang = mapLanguageToSpeechLocale(language);
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setListening(true);
        setVoiceError(null);
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += text;
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalChunk.trim()) {
          setInterimTranscript('');
          onFinalRef.current?.(finalChunk.trim());
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Microphone permission denied. Allow mic access in browser settings.');
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Tap microphone and speak clearly.');
        } else if (event.error !== 'aborted') {
          setVoiceError(`Voice recognition error: ${event.error}`);
        }
        setListening(false);
        recognitionRef.current = null;
      };

      rec.onend = () => {
        setListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = rec;
      rec.start();
      return true;
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : 'Unable to start microphone voice recognition.'
      );
      setListening(false);
      recognitionRef.current = null;
      return false;
    }
  }, [language, stopListening]);

  const toggleListening = useCallback(() => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  }, [listening, startListening, stopListening]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    setSpeaking(false);
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    (text: string, messageId?: string, overrideLang?: LanguageCode) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceError('Text-to-speech output is unavailable in this browser.');
        return false;
      }

      const clean = stripMarkdownForSpeech(text);
      if (!clean) return false;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean.slice(0, 3500));
        const locale = mapLanguageToSpeechLocale(overrideLang ?? language);
        utterance.lang = locale;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const langPrefix = locale.slice(0, 2).toLowerCase();
        const matchedVoice =
          voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }

        utterance.onstart = () => {
          setSpeaking(true);
          setSpeakingMessageId(messageId ?? '__custom__');
        };
        utterance.onend = () => {
          setSpeaking(false);
          setSpeakingMessageId(null);
        };
        utterance.onerror = () => {
          setSpeaking(false);
          setSpeakingMessageId(null);
        };

        window.speechSynthesis.speak(utterance);
        setSpeaking(true);
        setSpeakingMessageId(messageId ?? '__custom__');
        return true;
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'Unable to speak text.');
        setSpeaking(false);
        setSpeakingMessageId(null);
        return false;
      }
    },
    [language]
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  return {
    sttSupported,
    ttsSupported,
    listening,
    speaking,
    speakingMessageId,
    interimTranscript,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    startListening,
    stopListening,
    toggleListening,
    speakText,
    stopSpeaking,
  };
}
