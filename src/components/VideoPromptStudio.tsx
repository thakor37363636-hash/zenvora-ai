import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Box,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Code2,
  Copy,
  CopyPlus,
  Cpu,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  KeyRound,
  Layers,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Server,
  Sparkles,
  Subtitles,
  Sun,
  Trash2,
  Users,
  Video,
  Volume2,
  VolumeX,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { TranslationBundle } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { buildAutoFlowBundleFromVideo } from '../lib/autoFlowExport.ts';
import { CartoonAudioEngine } from '../lib/cartoonAudio.ts';
import {
  Cartoon3dStageRenderer,
  type Cartoon3dDiagnostics,
} from '../lib/cartoon3dEngine.ts';
import {
  instantiateCharacterFromLibrary,
  listAllLibraryCharacters,
  saveCustomCharacterToLibrary,
} from '../lib/cartoonCharacterLibrary.ts';
import {
  buildProjectTimeline,
  findSceneAtTime,
  getCartoonCanvasDimensions,
  renderCartoonFrameAtTime,
} from '../lib/cartoonEngine.ts';
import {
  CARTOON_STORY_PRESETS,
  DEFAULT_CARTOON_PROJECT,
  getCartoonUiStrings,
} from '../lib/cartoonStudioPresets.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import type {
  AutomationScenePrompt,
  AutomationWebhookDispatchResult,
  CartoonAccessory,
  CartoonAction,
  CartoonBackgroundType,
  CartoonBgmStyle,
  CartoonBodyBuild,
  CartoonCameraMotion,
  CartoonCharacterLibraryEntry,
  CartoonCharacterSpec,
  CartoonExpression,
  CartoonHairStyle,
  CartoonRenderEngine,
  CartoonSceneSpec,
  CartoonSoundEffect,
  CartoonSpecies,
  CartoonStoryProject,
  CartoonStoryProjectSummary,
  CartoonTimeOfDay,
  CartoonTransitionType,
  CartoonWeatherType,
  GeminiVoiceName,
  LanguageCode,
  ModalConfigStatus,
  ModalDispatchOutcome,
  VideoAspectRatio,
  VideoAutomationJsonPayload,
  VideoPlatform,
  VideoPlatformSelection,
  VideoPromptClip,
  VideoPromptPackage,
  VideoResolution,
  VideoStyle,
  WanBatchRenderOutcome,
  WanWorkerConfigStatus,
  WanWorkerProbeResult,
} from '../shared/types.ts';
import { AutoFlowExportToolbar } from './AutoFlowPanel.tsx';
import { CartoonCharacterSvg } from './CartoonCharacterSvg.tsx';
import { GlassCard3D } from './GlassCard3D.tsx';

interface VideoPromptStudioProps {
  t: TranslationBundle;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  onCopied: () => void;
  initialPromptPackage?: VideoPromptPackage | null;
  onConsumeInitialPackage?: () => void;
  initialCartoonProject?: CartoonStoryProject | null;
  onConsumeInitialCartoonProject?: () => void;
  initialCartoonRequest?: {
    storyPrompt: string;
    language: LanguageCode;
    renderEngine?: CartoonRenderEngine;
    autoGenerate?: boolean;
  } | null;
  onConsumeInitialCartoonRequest?: () => void;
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

const BACKGROUND_OPTIONS: Array<{ value: CartoonBackgroundType; label: string }> = [
  { value: 'courtroom', label: 'અદાલત / Courtroom' },
  { value: 'darbar', label: 'રાજ દરબાર / Royal Darbar' },
  { value: 'village', label: 'ગામ / Village' },
  { value: 'forest', label: 'જંગલ / Forest' },
  { value: 'river', label: 'નદી કિનારો / River' },
  { value: 'mountain', label: 'પર્વત ખીણ / Mountain Valley' },
  { value: 'school', label: 'શાળા / School' },
  { value: 'city', label: 'શહેર / City' },
  { value: 'night', label: 'રાત / Starry Night' },
  { value: 'space', label: 'અવકાશ / Space' },
];

const ACTION_OPTIONS: Array<{ value: CartoonAction; label: string }> = [
  { value: 'walk', label: 'Walk (ચાલવું)' },
  { value: 'run', label: 'Run (દોડવું)' },
  { value: 'sit', label: 'Sit (બેસવું)' },
  { value: 'jump', label: 'Jump (કૂદવું)' },
  { value: 'dance', label: 'Dance (નાચવું)' },
  { value: 'wave', label: 'Wave (હાથ હલાવવો)' },
  { value: 'talk', label: 'Talk (વાત કરવી)' },
  { value: 'idle', label: 'Idle (શાંત ઊભા રહેવું)' },
];

const EXPRESSION_OPTIONS: Array<{ value: CartoonExpression; label: string }> = [
  { value: 'happy', label: 'Happy (ખુશ)' },
  { value: 'talking', label: 'Talking (બોલતું)' },
  { value: 'surprised', label: 'Surprised (આશ્ચર્ય)' },
  { value: 'angry', label: 'Angry (ગુસ્સો)' },
  { value: 'sad', label: 'Sad (ઉદાસ)' },
  { value: 'thinking', label: 'Thinking (વિચારતું)' },
];

const CAMERA_OPTIONS: Array<{ value: CartoonCameraMotion; label: string }> = [
  { value: 'zoom-in', label: 'Zoom In' },
  { value: 'zoom-out', label: 'Zoom Out' },
  { value: 'pan-left', label: 'Pan Left' },
  { value: 'pan-right', label: 'Pan Right' },
  { value: 'follow-speaker', label: 'Follow Speaker' },
  { value: 'static', label: 'Static Tripod' },
];

const TRANSITION_OPTIONS: Array<{ value: CartoonTransitionType; label: string }> = [
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'slide-left', label: 'Slide Left' },
  { value: 'wipe-right', label: 'Wipe Reveal' },
  { value: 'zoom-crossfade', label: 'Zoom Blend' },
];

const WEATHER_OPTIONS: Array<{ value: CartoonWeatherType; label: string }> = [
  { value: 'clear', label: 'Clear' },
  { value: 'sunbeams', label: 'Sunbeams' },
  { value: 'rain', label: 'Monsoon Rain' },
  { value: 'fireflies', label: 'Fireflies' },
  { value: 'stars', label: 'Twinkle Stars' },
];

const TIME_OF_DAY_OPTIONS: Array<{ value: CartoonTimeOfDay; label: string }> = [
  { value: 'day', label: 'Daylight (દિવસ)' },
  { value: 'dawn', label: 'Dawn (સવાર)' },
  { value: 'golden-hour', label: 'Golden Sunset (સાંજ)' },
  { value: 'night', label: 'Night (રાત)' },
];

const SFX_OPTIONS: Array<{ value: CartoonSoundEffect; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'chime', label: 'Story Chime' },
  { value: 'fanfare', label: 'Royal Fanfare' },
  { value: 'footsteps', label: 'Footsteps' },
  { value: 'gavel', label: 'Courtroom Gavel' },
  { value: 'thunder', label: 'Thunder' },
];

const SPECIES_OPTIONS: Array<{ value: CartoonSpecies; label: string }> = [
  { value: 'human', label: 'Human (માનવ)' },
  { value: 'robot', label: 'Robot (રોબોટ)' },
  { value: 'elephant', label: 'Elephant (હાથી)' },
  { value: 'lion', label: 'Lion (સિંહ)' },
  { value: 'dog', label: 'Dog (કૂતરો)' },
  { value: 'bird', label: 'Bird (પક્ષી)' },
  { value: 'monkey', label: 'Monkey (વાંદરો)' },
  { value: 'deer', label: 'Deer (હરણ)' },
];

const HAIR_OPTIONS: Array<{ value: CartoonHairStyle; label: string }> = [
  { value: 'spiky', label: 'Spiky Hair' },
  { value: 'bob', label: 'Classic Bob' },
  { value: 'ponytail', label: 'Ponytail' },
  { value: 'turban', label: 'Paghdi / Turban' },
  { value: 'crown', label: 'Royal Crown' },
  { value: 'cap', label: 'Police / Sport Cap' },
  { value: 'wig', label: 'Judge Wig' },
  { value: 'bald', label: 'None / Smooth' },
];

const ACCESSORY_OPTIONS: Array<{ value: CartoonAccessory; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'glasses', label: 'Glasses (ચશ્માં)' },
  { value: 'mustache', label: 'Mustache (મૂછ)' },
  { value: 'scarf', label: 'Scarf (દુપટ્ટો/મફલર)' },
  { value: 'crown', label: 'Crown Accent' },
  { value: 'badge', label: 'Chest Core / Badge' },
];

const GEMINI_VOICE_OPTIONS: GeminiVoiceName[] = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];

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

function buildSrtFromCartoonProject(project: CartoonStoryProject): string {
  const { spans } = buildProjectTimeline(project.scenes);
  const charMap = new Map(project.characters.map((c) => [c.id, c.name]));
  return spans
    .map((span, idx) => {
      const speaker = charMap.get(span.scene.speakerCharacterId);
      const line = (span.scene.caption || span.scene.dialogue || span.scene.title).trim();
      const subtitleLine = speaker ? `${speaker}: ${line}` : line;
      return `${idx + 1}\n${formatSrtClock(span.startSec)} --> ${formatSrtClock(span.endSec)}\n${subtitleLine}`;
    })
    .join('\n\n');
}

function cartoonProjectToPromptPackage(project: CartoonStoryProject): VideoPromptPackage {
  const { totalDurationSec } = buildProjectTimeline(project.scenes);
  const avgDur = Math.max(2, Math.round(totalDurationSec / Math.max(1, project.scenes.length)));
  const clips: VideoPromptClip[] = project.scenes.map((scene, idx) => {
    const promptText = `2D animated ${scene.background} scene: ${scene.title}. Camera: ${scene.camera}. Mood/Weather: ${scene.weather}. Dialogue: ${scene.dialogue}`;
    return {
      clipNumber: idx + 1,
      title: scene.title,
      durationSec: scene.durationSec,
      aspectRatio: project.aspectRatio,
      style: project.style,
      cameraMovement: scene.camera,
      lighting: scene.weather,
      narrationOrContext: scene.dialogue,
      prompt: promptText,
      platformPrompts: {
        kling: `${promptText} --ar ${project.aspectRatio} --duration ${scene.durationSec}s`,
        luma: `Continuous ${scene.durationSec}s ${project.aspectRatio} animation: ${promptText}`,
        runway: `[Camera: ${scene.camera}] ${promptText} (${project.aspectRatio}, ${scene.durationSec}s)`,
        pika: `${promptText} -ar ${project.aspectRatio} -duration ${scene.durationSec}s`,
      },
      negativePrompt: 'static frames, grey boxes, distorted anatomy, watermark',
    };
  });

  return {
    id: `pkg_${project.id}`,
    topic: project.storyPrompt,
    language: project.language,
    style: project.style,
    aspectRatio: project.aspectRatio,
    durationPerClip: avgDur,
    clipCount: clips.length,
    totalDurationSec,
    targetPlatform: 'all',
    clips,
    srtSubtitles: buildSrtFromCartoonProject(project),
    providerUsed: project.engineUsed,
    modelUsed: project.modelUsed,
    routeKind: project.engineUsed === 'local-fallback' ? 'local' : 'llm',
    fallbackUsed: project.fallbackUsed,
    fallbackReason: project.fallbackReason,
    disclaimer: 'Generated from live Cartoon Studio storyboard & editable scene timeline.',
    createdAt: project.createdAt,
  };
}

interface SupportedExportCodec {
  id: 'webm-vp9' | 'webm-vp8' | 'webm' | 'mp4';
  label: string;
  mimeType: string;
  extension: 'webm' | 'mp4';
}

function detectSupportedRecordingCodecs(): SupportedExportCodec[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const candidates: SupportedExportCodec[] = [
    {
      id: 'webm-vp9',
      label: 'WebM HD (VP9 + Audio)',
      mimeType: 'video/webm;codecs=vp9',
      extension: 'webm',
    },
    {
      id: 'webm-vp8',
      label: 'WebM Standard (VP8)',
      mimeType: 'video/webm;codecs=vp8',
      extension: 'webm',
    },
    {
      id: 'webm',
      label: 'WebM Compatible',
      mimeType: 'video/webm',
      extension: 'webm',
    },
    {
      id: 'mp4',
      label: 'MP4 (H.264 Native)',
      mimeType: 'video/mp4;codecs=avc1',
      extension: 'mp4',
    },
    {
      id: 'mp4',
      label: 'MP4 (Native Browser)',
      mimeType: 'video/mp4',
      extension: 'mp4',
    },
  ];

  const found: SupportedExportCodec[] = [];
  const seenIds = new Set<string>();
  for (const cand of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(cand.mimeType) && !seenIds.has(cand.id)) {
        seenIds.add(cand.id);
        found.push(cand);
      }
    } catch {
      // ignore invalid codec check
    }
  }
  return found;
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
  initialPromptPackage = null,
  onConsumeInitialPackage,
  initialCartoonProject = null,
  onConsumeInitialCartoonProject,
  initialCartoonRequest = null,
  onConsumeInitialCartoonRequest,
}: VideoPromptStudioProps) {
  const vs = t.videoStudio;
  const ap = vs.automationPanel;
  const mp = vs.modalPanel;
  const ui = getCartoonUiStrings(language);

  // Studio Top-Level Mode ('cartoon' interactive 3D/2D animation studio vs 'prompts' external video prompts)
  const [studioMode, setStudioMode] = useState<'cartoon' | 'prompts'>('cartoon');
  const [editorTab, setEditorTab] = useState<'scenes' | 'characters' | 'export'>('scenes');

  // ============================================================================
  // CARTOON STUDIO STATE (STORY -> CHARACTERS -> SCENES -> TIMELINE -> EXPORT)
  // ============================================================================
  const [project, setProject] = useState<CartoonStoryProject>(DEFAULT_CARTOON_PROJECT);
  const [storyInput, setStoryInput] = useState<string>(DEFAULT_CARTOON_PROJECT.storyPrompt);
  const [preferAiStory, setPreferAiStory] = useState<boolean>(true);
  const [generatingCartoon, setGeneratingCartoon] = useState<boolean>(false);
  const [cartoonError, setCartoonError] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<CartoonStoryProjectSummary[]>([]);
  const [savingProject, setSavingProject] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [diagnostics3d, setDiagnostics3d] = useState<Cartoon3dDiagnostics | null>(null);

  // Reusable Character Library state
  const [libraryEntries, setLibraryEntries] = useState<CartoonCharacterLibraryEntry[]>(() =>
    listAllLibraryCharacters()
  );
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);

  // Playback & Timeline state
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(
    DEFAULT_CARTOON_PROJECT.characters[0].id
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSingleSceneOnly, setPlaySingleSceneOnly] = useState<boolean>(false);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [musicEnabled, setMusicEnabled] = useState<boolean>(true);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [voiceVolume, setVoiceVolume] = useState<number>(0.92);
  const [musicVolume, setMusicVolume] = useState<number>(0.45);
  const [preferGeminiTts, setPreferGeminiTts] = useState<boolean>(true);
  const [speechStatusText, setSpeechStatusText] = useState<string | null>(null);
  const [imageFailedOrTimedOut, setImageFailedOrTimedOut] = useState<boolean>(false);

  useEffect(() => {
    setImageFailedOrTimedOut(false);
    const timer = setTimeout(() => {
      setImageFailedOrTimedOut(true);
    }, 6000);
    return () => clearTimeout(timer);
  }, [activeSceneIndex, project.scenes[activeSceneIndex]?.aiImageUrl]);

  // Export State (MediaRecorder real-time rendering + Host FFmpeg H.264 MP4)
  const supportedCodecs = useMemo(() => detectSupportedRecordingCodecs(), []);
  const [selectedCodecId, setSelectedCodecId] = useState<SupportedExportCodec['id']>(
    () => supportedCodecs[0]?.id ?? 'webm-vp9'
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [transcodingMp4, setTranscodingMp4] = useState<boolean>(false);
  const [exportProgressPct, setExportProgressPct] = useState<number>(0);
  const [exportStatusNote, setExportStatusNote] = useState<string | null>(null);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportedMimeType, setExportedMimeType] = useState<string>('video/webm');
  const [exportedExtension, setExportedExtension] = useState<'webm' | 'mp4'>('webm');
  const [exportedSizeKb, setExportedSizeKb] = useState<number>(0);

  // Track 2: Optional Free Kaggle Wan 2.2 / 2.1 GPU Bridge
  const [wanPanelOpen, setWanPanelOpen] = useState<boolean>(false);
  const [wanStatus, setWanStatus] = useState<WanWorkerConfigStatus | null>(null);
  const [wanProbeInfo, setWanProbeInfo] = useState<WanWorkerProbeResult | null>(null);
  const [wanUrlInput, setWanUrlInput] = useState<string>('');
  const [wanTokenInput, setWanTokenInput] = useState<string>('');
  const [wanModelPref, setWanModelPref] = useState<'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b'>(
    'wan2.2-ti2v-5b'
  );
  const [wanSeedInput, setWanSeedInput] = useState<string>('');
  const [wanNegativePromptInput, setWanNegativePromptInput] = useState<string>(
    'blurry, watermark, static image, distorted faces, text overlay'
  );
  const [savingWanConfig, setSavingWanConfig] = useState<boolean>(false);
  const [probingWan, setProbingWan] = useState<boolean>(false);
  const [renderingWan, setRenderingWan] = useState<boolean>(false);
  const [wanProgressNote, setWanProgressNote] = useState<string | null>(null);
  const [wanFeedback, setWanFeedback] = useState<string | null>(null);
  const [wanOutcome, setWanOutcome] = useState<WanBatchRenderOutcome | null>(null);

  // Canvas, 3D Renderer & Audio Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderer3dRef = useRef<Cartoon3dStageRenderer | null>(null);
  const audioEngineRef = useRef<CartoonAudioEngine | null>(null);
  const animRafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const playbackTimeRef = useRef<number>(0);
  const lastPaintedSceneIdxRef = useRef<number>(0);
  const stopAtTimeRef = useRef<number>(16);
  const lastSpokenSceneIdRef = useRef<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const exportChunksRef = useRef<BlobPart[]>([]);
  const exportCancelledRef = useRef<boolean>(false);
  const lastExportedBlobRef = useRef<Blob | null>(null);

  if (!audioEngineRef.current && typeof window !== 'undefined') {
    audioEngineRef.current = new CartoonAudioEngine();
  }
  if (!renderer3dRef.current && typeof window !== 'undefined') {
    renderer3dRef.current = new Cartoon3dStageRenderer();
  }

  const timeline = useMemo(() => buildProjectTimeline(project.scenes), [project.scenes]);
  const canvasDims = useMemo(
    () => getCartoonCanvasDimensions(project.aspectRatio, project.resolution),
    [project.aspectRatio, project.resolution]
  );
  const activeRenderEngine: CartoonRenderEngine =
    project.renderEngine ?? (project.style === 'cartoon' ? '2d-cartoon' : '3d-pbr');

  // Prompt Package state (existing AI Video Prompts / AutoFlow / Webhook / Modal GPU)
  const [topic, setTopic] = useState('');
  const [style, setStyle] = useState<VideoStyle>('cartoon');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('9:16');
  const [durationPerClip, setDurationPerClip] = useState<number>(5);
  const [clipCount, setClipCount] = useState<number>(4);
  const [targetPlatform, setTargetPlatform] = useState<VideoPlatformSelection>('all');
  const [engineMode, setEngineMode] = useState<'local' | 'ai' | 'modal'>('local');
  const [autoFlowEnabled, setAutoFlowEnabled] = useState(true);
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
  const [promptPackage, setPromptPackage] = useState<VideoPromptPackage | null>(() =>
    cartoonProjectToPromptPackage(DEFAULT_CARTOON_PROJECT)
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [showAuthFields, setShowAuthFields] = useState(false);
  const [authHeaderName, setAuthHeaderName] = useState('');
  const [authHeaderValue, setAuthHeaderValue] = useState('');
  const [dispatchingAutomation, setDispatchingAutomation] = useState(false);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [automationResult, setAutomationResult] =
    useState<AutomationWebhookDispatchResult | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);

  // Sync saved cartoon projects & modal status on mount
  const refreshSavedProjects = useCallback(async () => {
    try {
      const res = await api.listCartoonProjects();
      if (res.ok && Array.isArray(res.projects)) {
        setSavedProjects(res.projects);
      }
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    void refreshSavedProjects();
    let active = true;
    if (renderer3dRef.current) {
      setDiagnostics3d(renderer3dRef.current.getDiagnostics());
    }
    api
      .getModalConfig()
      .then((res) => {
        if (active && res.modalStatus) {
          setModalStatus(res.modalStatus);
        }
      })
      .catch(() => undefined);
    api
      .getWanWorkerConfig()
      .then((res) => {
        if (active && res.workerStatus) {
          setWanStatus(res.workerStatus);
          setWanModelPref(res.workerStatus.modelPreference);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      audioEngineRef.current?.stopAll();
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
      renderer3dRef.current?.dispose();
      renderer3dRef.current = null;
    };
  }, [refreshSavedProjects]);

  useEffect(() => {
    audioEngineRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  useEffect(() => {
    audioEngineRef.current?.setVoiceVolume(voiceVolume);
  }, [voiceVolume]);

  useEffect(() => {
    audioEngineRef.current?.setMusicVolume(musicVolume);
  }, [musicVolume]);

  useEffect(() => {
    if (!initialPromptPackage) return;
    setPromptPackage(initialPromptPackage);
    setTopic(initialPromptPackage.topic);
    setStyle(initialPromptPackage.style);
    setAspectRatio(initialPromptPackage.aspectRatio);
    setDurationPerClip(initialPromptPackage.durationPerClip);
    setClipCount(initialPromptPackage.clipCount);
    onConsumeInitialPackage?.();
  }, [initialPromptPackage, onConsumeInitialPackage]);

  useEffect(() => {
    if (!initialCartoonProject) return;
    setStudioMode('cartoon');
    setIsPlaying(false);
    setProject(initialCartoonProject);
    setStoryInput(initialCartoonProject.storyPrompt);
    setCurrentTimeSec(0);
    playbackTimeRef.current = 0;
    setActiveSceneIndex(0);
    setSelectedCharacterId(initialCartoonProject.characters[0]?.id ?? '');
    setPromptPackage(cartoonProjectToPromptPackage(initialCartoonProject));
    onConsumeInitialCartoonProject?.();
  }, [initialCartoonProject, onConsumeInitialCartoonProject]);

  // Draw current frame cleanly using Three.js 3D PBR stage or 2D Canvas engine
  const paintAtTime = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const audioLvl = audioEngineRef.current?.getLiveAudioLevel() ?? 0;
      const use3d = activeRenderEngine !== '2d-cartoon';
      const info =
        use3d && renderer3dRef.current
          ? renderer3dRef.current.renderFrame(ctx, project, timeSec, audioLvl)
          : renderCartoonFrameAtTime(ctx, project, timeSec, audioLvl);

      if (use3d && renderer3dRef.current) {
        const diag = renderer3dRef.current.getDiagnostics();
        setDiagnostics3d((prev) =>
          prev?.fallbackTo2d === diag.fallbackTo2d && prev?.notice === diag.notice ? prev : diag
        );
      }

      if (info.currentSceneIndex !== lastPaintedSceneIdxRef.current) {
        lastPaintedSceneIdxRef.current = info.currentSceneIndex;
        setActiveSceneIndex(info.currentSceneIndex);
      }
    },
    [project, activeRenderEngine]
  );

  // Redraw canvas immediately when paused and user edits scenes/characters/scrubs
  useEffect(() => {
    if (!isPlaying && !isExporting) {
      playbackTimeRef.current = currentTimeSec;
      paintAtTime(currentTimeSec);
    }
  }, [paintAtTime, currentTimeSec, canvasDims.width, canvasDims.height, isPlaying, isExporting]);

  // Trigger scene speech narration whenever entering a new scene during playback
  const triggerSpeechForScene = useCallback(
    async (scene: CartoonSceneSpec) => {
      if (!voiceEnabled || !audioEngineRef.current) return;
      const speaker = project.characters.find((c) => c.id === scene.speakerCharacterId);
      const sourceUsed = await audioEngineRef.current.speakSceneDialogue({
        scene,
        speaker,
        language: project.language,
        preferGeminiTts,
      });
      if (sourceUsed === 'gemini-tts') {
        setSpeechStatusText('Gemini Audio Active');
      } else if (sourceUsed === 'browser-speech') {
        setSpeechStatusText('Browser Voice Active');
      }
    },
    [voiceEnabled, project.characters, project.language, preferGeminiTts]
  );

  // Main RequestAnimationFrame Loop (Continuous smooth preview / 30fps capture)
  useEffect(() => {
    if (!isPlaying && !isExporting) {
      if (animRafRef.current) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
      audioEngineRef.current?.stopAll();
      lastSpokenSceneIdRef.current = null;
      return;
    }

    if (musicEnabled && project.bgMusicStyle !== 'none') {
      audioEngineRef.current?.startBgm(project.bgMusicStyle);
    }

    lastFrameTimeRef.current = performance.now();
    let uiSyncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.25, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;
      uiSyncAccum += dt;

      const next = playbackTimeRef.current + dt;
      playbackTimeRef.current = next;

      const { span } = findSceneAtTime(timeline.spans, next);
      if (span.scene.id !== lastSpokenSceneIdRef.current) {
        lastSpokenSceneIdRef.current = span.scene.id;
        void triggerSpeechForScene(span.scene);
        if (!audioMuted && (musicEnabled || voiceEnabled)) {
          audioEngineRef.current?.playSceneSfx(span.scene.soundEffect);
        }
      }

      paintAtTime(next);

      if (uiSyncAccum >= 0.08 || next >= stopAtTimeRef.current) {
        uiSyncAccum = 0;
        setCurrentTimeSec(Math.min(next, timeline.totalDurationSec));
        if (isExporting) {
          setExportProgressPct(Math.min(99, Math.round((next / timeline.totalDurationSec) * 100)));
        }
      }

      if (next >= stopAtTimeRef.current) {
        if (isExporting && mediaRecorderRef.current?.state === 'recording') {
          try {
            mediaRecorderRef.current.requestData();
          } catch {
            // ignore if unsupported
          }
          mediaRecorderRef.current.stop();
        }
        setIsPlaying(false);
        setPlaySingleSceneOnly(false);
        audioEngineRef.current?.stopAll();
        return;
      }

      animRafRef.current = requestAnimationFrame(tick);
    };

    animRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (animRafRef.current) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
    };
  }, [
    isPlaying,
    isExporting,
    musicEnabled,
    voiceEnabled,
    audioMuted,
    project.bgMusicStyle,
    timeline.spans,
    timeline.totalDurationSec,
    paintAtTime,
    triggerSpeechForScene,
  ]);

  // ============================================================================
  // CARTOON STUDIO HANDLERS
  // ============================================================================

  const handleGenerateCartoonStory = useCallback(
    async (
      e?: FormEvent,
      override?: {
        prompt?: string;
        language?: LanguageCode;
        aspectRatio?: VideoAspectRatio;
        renderEngine?: CartoonRenderEngine;
      }
    ) => {
      e?.preventDefault();
      const finalPrompt = (override?.prompt ?? storyInput).trim();
      if (!finalPrompt || generatingCartoon) return;

      const engineToUse = override?.renderEngine ?? activeRenderEngine;
      const styleToUse: VideoStyle = engineToUse === '2d-cartoon' ? 'cartoon' : '3d';

      setGeneratingCartoon(true);
      setCartoonError(null);
      setIsPlaying(false);
      audioEngineRef.current?.stopAll();

      try {
        const res = await api.generateCartoonStory({
          storyPrompt: finalPrompt,
          language: override?.language ?? language,
          style: styleToUse,
          renderEngine: engineToUse,
          aspectRatio: override?.aspectRatio ?? project.aspectRatio,
          resolution: project.resolution,
          bgMusicStyle: project.bgMusicStyle,
          preferLlm: preferAiStory,
          save: true,
        });

        if (res.project) {
          setProject(res.project);
          setPromptPackage(cartoonProjectToPromptPackage(res.project));
          setTopic(finalPrompt);
          setCurrentTimeSec(0);
          playbackTimeRef.current = 0;
          setActiveSceneIndex(0);
          setSelectedCharacterId(res.project.characters[0]?.id ?? '');
          lastExportedBlobRef.current = null;
          setExportedVideoUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          void refreshSavedProjects();
        }
      } catch (err) {
        setCartoonError(
          err instanceof Error ? err.message : 'Failed to generate cartoon storyboard.'
        );
      } finally {
        setGeneratingCartoon(false);
      }
    },
    [
      storyInput,
      generatingCartoon,
      activeRenderEngine,
      language,
      project.aspectRatio,
      project.resolution,
      project.bgMusicStyle,
      preferAiStory,
      refreshSavedProjects,
    ]
  );

  useEffect(() => {
    if (!initialCartoonRequest) return;
    setStudioMode('cartoon');
    setStoryInput(initialCartoonRequest.storyPrompt);
    if (initialCartoonRequest.renderEngine) {
      const nextEngine = initialCartoonRequest.renderEngine;
      setProject((prev) => ({
        ...prev,
        renderEngine: nextEngine,
        style: nextEngine === '2d-cartoon' ? 'cartoon' : '3d',
      }));
    }
    if (initialCartoonRequest.autoGenerate) {
      void handleGenerateCartoonStory(undefined, {
        prompt: initialCartoonRequest.storyPrompt,
        language: initialCartoonRequest.language,
        renderEngine: initialCartoonRequest.renderEngine ?? '3d-pbr',
      });
    }
    onConsumeInitialCartoonRequest?.();
  }, [initialCartoonRequest, handleGenerateCartoonStory, onConsumeInitialCartoonRequest]);

  const handleSaveProject = async () => {
    if (savingProject) return;
    setSavingProject(true);
    setSaveFeedback(null);
    try {
      const res = await api.saveCartoonProject(project);
      setProject(res.project);
      setPromptPackage(cartoonProjectToPromptPackage(res.project));
      await refreshSavedProjects();
      setSaveFeedback(language === 'gu' ? 'પ્રોજેક્ટ સાચવાયો!' : language === 'hi' ? 'प्रोजेक्ट सेव हो गया!' : 'Project saved!');
      setTimeout(() => setSaveFeedback(null), 2200);
    } catch (err) {
      setCartoonError(err instanceof Error ? err.message : 'Failed to save cartoon project.');
    } finally {
      setSavingProject(false);
    }
  };

  const handleLoadSavedProject = async (id: string) => {
    if (!id) return;
    try {
      const res = await api.getCartoonProject(id);
      if (res.project) {
        setIsPlaying(false);
        setProject(res.project);
        setStoryInput(res.project.storyPrompt);
        setCurrentTimeSec(0);
        setActiveSceneIndex(0);
        setSelectedCharacterId(res.project.characters[0]?.id ?? '');
        setPromptPackage(cartoonProjectToPromptPackage(res.project));
      }
    } catch (err) {
      setCartoonError(err instanceof Error ? err.message : 'Failed to load saved project.');
    }
  };

  const handlePlayToggle = () => {
    if (isExporting) return;
    if (isPlaying) {
      setIsPlaying(false);
      setPlaySingleSceneOnly(false);
      audioEngineRef.current?.stopAll();
      return;
    }
    if (playbackTimeRef.current >= timeline.totalDurationSec - 0.08) {
      playbackTimeRef.current = 0;
      setCurrentTimeSec(0);
      lastSpokenSceneIdRef.current = null;
    }
    stopAtTimeRef.current = timeline.totalDurationSec;
    setPlaySingleSceneOnly(false);
    setIsPlaying(true);
  };

  const handleReplay = () => {
    if (isExporting) return;
    audioEngineRef.current?.stopAll();
    lastSpokenSceneIdRef.current = null;
    playbackTimeRef.current = 0;
    stopAtTimeRef.current = timeline.totalDurationSec;
    setPlaySingleSceneOnly(false);
    setCurrentTimeSec(0);
    lastPaintedSceneIdxRef.current = 0;
    setActiveSceneIndex(0);
    setIsPlaying(true);
  };

  const handleJumpToScene = (idx: number, autoPreview = false) => {
    if (isExporting) return;
    const span = timeline.spans[idx];
    if (!span) return;
    audioEngineRef.current?.stopAll();
    lastSpokenSceneIdRef.current = null;
    lastPaintedSceneIdxRef.current = idx;
    setActiveSceneIndex(idx);
    playbackTimeRef.current = span.startSec + 0.01;
    setCurrentTimeSec(span.startSec + 0.01);
    if (autoPreview) {
      stopAtTimeRef.current = span.endSec;
      setPlaySingleSceneOnly(true);
      setIsPlaying(true);
    } else {
      setPlaySingleSceneOnly(false);
      setIsPlaying(false);
    }
  };

  const handleScrubTimeline = (newTime: number) => {
    if (isExporting) return;
    setIsPlaying(false);
    audioEngineRef.current?.stopAll();
    const clamped = Math.max(0, Math.min(timeline.totalDurationSec, newTime));
    playbackTimeRef.current = clamped;
    setCurrentTimeSec(clamped);
  };

  // Scene Editors
  const activeScene = project.scenes[activeSceneIndex] ?? project.scenes[0];

  const updateScene = (sceneIdx: number, patch: Partial<CartoonSceneSpec>) => {
    setProject((prev) => {
      const nextScenes = prev.scenes.map((sc, i) => (i === sceneIdx ? { ...sc, ...patch } : sc));
      return { ...prev, scenes: nextScenes, updatedAt: new Date().toISOString() };
    });
  };

  const handleAddScene = () => {
    const newNum = project.scenes.length + 1;
    const defaultSpeaker = project.characters[0]?.id ?? '';
    const newScene: CartoonSceneSpec = {
      id: `scene_${Date.now()}`,
      sceneNumber: newNum,
      title:
        language === 'gu'
          ? `દ્રશ્ય ${newNum}: નવું દ્રશ્ય`
          : language === 'hi'
          ? `दृश्य ${newNum}: नया दृश्य`
          : `Scene ${newNum}: New Action`,
      background: activeScene?.background ?? 'village',
      durationSec: 5,
      camera: 'zoom-in',
      transition: 'crossfade',
      weather: 'sunbeams',
      speakerCharacterId: defaultSpeaker,
      dialogue:
        language === 'gu'
          ? 'વાહ! આ નવું દ્રશ્ય ખૂબ સુંદર લાગે છે!'
          : language === 'hi'
          ? 'वाह! यह नया दृश्य बहुत सुंदर लग रहा है!'
          : 'Look! Everyone is excited for this brand new scene!',
      caption:
        language === 'gu'
          ? 'વાહ! આ નવું દ્રશ્ય ખૂબ સુંદર લાગે છે!'
          : language === 'hi'
          ? 'वाह! यह नया दृश्य बहुत सुंदर लग रहा है!'
          : 'Look! Everyone is excited for this brand new scene!',
      actors: project.characters.slice(0, 3).map((ch, i) => ({
        characterId: ch.id,
        action: i === 0 ? 'walk' : 'wave',
        expression: 'happy',
        startX: 0.2 + i * 0.28,
        targetX: 0.28 + i * 0.22,
        yOffset: 0,
        facing: i % 2 === 0 ? 1 : -1,
      })),
    };
    setProject((prev) => ({
      ...prev,
      scenes: [...prev.scenes, newScene],
      updatedAt: new Date().toISOString(),
    }));
    setActiveSceneIndex(project.scenes.length);
  };

  const handleDuplicateScene = (idx: number) => {
    const source = project.scenes[idx];
    if (!source) return;
    const copy: CartoonSceneSpec = {
      ...source,
      id: `scene_${Date.now()}`,
      title: `${source.title} (Copy)`,
      actors: source.actors.map((a) => ({ ...a })),
    };
    setProject((prev) => {
      const next = [...prev.scenes];
      next.splice(idx + 1, 0, copy);
      return {
        ...prev,
        scenes: next.map((s, i) => ({ ...s, sceneNumber: i + 1 })),
        updatedAt: new Date().toISOString(),
      };
    });
    setActiveSceneIndex(idx + 1);
  };

  const handleDeleteScene = (idx: number) => {
    if (project.scenes.length <= 1) return;
    setProject((prev) => {
      const next = prev.scenes
        .filter((_, i) => i !== idx)
        .map((s, i) => ({ ...s, sceneNumber: i + 1 }));
      return { ...prev, scenes: next, updatedAt: new Date().toISOString() };
    });
    setActiveSceneIndex((prev) => Math.max(0, Math.min(prev, project.scenes.length - 2)));
  };

  const handleMoveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= project.scenes.length) return;
    setProject((prev) => {
      const next = [...prev.scenes];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        scenes: next.map((s, i) => ({ ...s, sceneNumber: i + 1 })),
        updatedAt: new Date().toISOString(),
      };
    });
    setActiveSceneIndex(target);
  };

  const updateActorInScene = (
    sceneIdx: number,
    charId: string,
    patch: Partial<CartoonSceneSpec['actors'][number]>
  ) => {
    const sc = project.scenes[sceneIdx];
    if (!sc) return;
    const exists = sc.actors.some((a) => a.characterId === charId);
    const updatedActors = exists
      ? sc.actors.map((a) => (a.characterId === charId ? { ...a, ...patch } : a))
      : [
          ...sc.actors,
          {
            characterId: charId,
            action: 'idle' as CartoonAction,
            expression: 'happy' as CartoonExpression,
            startX: 0.5,
            targetX: 0.5,
            yOffset: 0,
            facing: 1 as const,
            ...patch,
          },
        ];
    updateScene(sceneIdx, { actors: updatedActors });
  };

  const toggleActorInScene = (sceneIdx: number, charId: string) => {
    const sc = project.scenes[sceneIdx];
    if (!sc) return;
    const present = sc.actors.some((a) => a.characterId === charId);
    if (present && sc.actors.length > 1) {
      updateScene(sceneIdx, { actors: sc.actors.filter((a) => a.characterId !== charId) });
    } else if (!present) {
      updateScene(sceneIdx, {
        actors: [
          ...sc.actors,
          {
            characterId: charId,
            action: 'wave',
            expression: 'happy',
            startX: 0.5,
            targetX: 0.5,
            yOffset: 0,
            facing: 1,
          },
        ],
      });
    }
  };

  // Character Editors (Consistent across all scenes!)
  const selectedCharacter =
    project.characters.find((c) => c.id === selectedCharacterId) ?? project.characters[0];

  const updateCharacter = (charId: string, patch: Partial<CartoonCharacterSpec>) => {
    setProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) => (c.id === charId ? { ...c, ...patch } : c)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleAddCharacter = () => {
    const newId = `char_${Date.now()}`;
    const num = project.characters.length + 1;
    const newChar: CartoonCharacterSpec = {
      id: newId,
      name: language === 'gu' ? `પાત્ર ${num}` : language === 'hi' ? `पात्र ${num}` : `Character ${num}`,
      role: language === 'gu' ? 'મિત્ર' : language === 'hi' ? 'दोस्त' : 'Friend',
      species: 'human',
      bodyBuild: 'standard',
      hairStyle: 'spiky',
      accessory: 'scarf',
      shirtColor: '#10b981',
      pantsColor: '#1e293b',
      accentColor: '#fbbf24',
      skinTone: '#f4c39a',
      hairColor: '#1e1b2e',
      scale: 1,
      voiceGender: 'male',
      voicePitch: 1.05,
      voiceRate: 1.0,
      geminiVoiceName: 'Zephyr',
    };
    setProject((prev) => ({
      ...prev,
      characters: [...prev.characters, newChar],
      updatedAt: new Date().toISOString(),
    }));
    setSelectedCharacterId(newId);
  };

  const handleDeleteCharacter = (charId: string) => {
    if (project.characters.length <= 1) return;
    const remaining = project.characters.filter((c) => c.id !== charId);
    const fallbackId = remaining[0].id;
    setProject((prev) => ({
      ...prev,
      characters: remaining,
      scenes: prev.scenes.map((sc) => ({
        ...sc,
        speakerCharacterId:
          sc.speakerCharacterId === charId ? fallbackId : sc.speakerCharacterId,
        actors: sc.actors.filter((a) => a.characterId !== charId),
      })),
    }));
    setSelectedCharacterId(fallbackId);
  };

  const handleTestCharacterVoice = async (char: CartoonCharacterSpec) => {
    if (!audioEngineRef.current) return;
    const sampleLine =
      project.language === 'gu'
        ? `નમસ્તે! હું ${char.name} છું અને આ મારો અવાજ છે.`
        : project.language === 'hi'
        ? `नमस्ते! मैं ${char.name} हूँ और यह मेरी आवाज़ है।`
        : `Hello! I am ${char.name}, ready for our cartoon story!`;
    await audioEngineRef.current.speakSceneDialogue({
      scene: {
        ...activeScene,
        dialogue: sampleLine,
        caption: sampleLine,
      },
      speaker: char,
      language: project.language,
      preferGeminiTts,
    });
  };

  // ============================================================================
  // HONEST REAL-TIME VIDEO EXPORT (MediaRecorder 30 FPS + Web Audio Stream)
  // ============================================================================

  const handleStartExport = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setExportStatusNote(
        'Video export requires MediaRecorder & Canvas captureStream (Chrome, Edge, or Android Chrome).'
      );
      return;
    }

    const chosenCodec =
      supportedCodecs.find((c) => c.id === selectedCodecId) ?? supportedCodecs[0];
    if (!chosenCodec) {
      setExportStatusNote('No supported video recording codec detected in this browser.');
      return;
    }

    setExportStatusNote(null);
    setExportProgressPct(0);
    exportChunksRef.current = [];
    exportCancelledRef.current = false;
    lastExportedBlobRef.current = null;
    setExportedVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    try {
      if (voiceEnabled && audioEngineRef.current) {
        await Promise.race([
          audioEngineRef.current.prefetchProjectAudio(project, preferGeminiTts),
          new Promise<void>((resolve) => setTimeout(resolve, 2200)),
        ]);
      }
      const videoStream = canvas.captureStream(30);
      const audioStream = audioEngineRef.current?.getCaptureAudioStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if ((musicEnabled || voiceEnabled) && audioStream && audioStream.getAudioTracks().length > 0) {
        audioStream.getAudioTracks().forEach((tr) => tracks.push(tr));
      }
      const combinedStream = new MediaStream(tracks);

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: chosenCodec.mimeType,
        videoBitsPerSecond: project.resolution === '1080p' ? 5_000_000 : 2_800_000,
      });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          exportChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        setIsExporting(false);
        setIsPlaying(false);
        audioEngineRef.current?.stopAll();
        if (exportCancelledRef.current) {
          setExportProgressPct(0);
          setExportStatusNote('Export cancelled.');
          return;
        }
        const blob = new Blob(exportChunksRef.current, { type: chosenCodec.mimeType });
        lastExportedBlobRef.current = blob;
        const url = URL.createObjectURL(blob);
        setExportedVideoUrl(url);
        setExportedMimeType(chosenCodec.mimeType);
        setExportedExtension(chosenCodec.extension);
        setExportedSizeKb(Math.max(1, Math.round(blob.size / 1024)));
        setExportProgressPct(100);
        setExportStatusNote(
          `Video rendered honestly (${chosenCodec.extension.toUpperCase()} · ${Math.max(1, Math.round(blob.size / 1024))} KB). Preview, transcode to H.264 MP4, or download below.`
        );
      };

      // Reset to start and record full storyboard cleanly
      audioEngineRef.current?.stopAll();
      lastSpokenSceneIdRef.current = null;
      playbackTimeRef.current = 0;
      stopAtTimeRef.current = timeline.totalDurationSec;
      lastPaintedSceneIdxRef.current = 0;
      setPlaySingleSceneOnly(false);
      setCurrentTimeSec(0);
      setActiveSceneIndex(0);
      paintAtTime(0);

      recorder.start(150);
      setIsExporting(true);
      setIsPlaying(true);
    } catch (err) {
      setIsExporting(false);
      setIsPlaying(false);
      setExportStatusNote(
        err instanceof Error ? err.message : 'Unable to start browser MediaRecorder export.'
      );
    }
  };

  const handleTranscodeToMp4 = async () => {
    const blob = lastExportedBlobRef.current;
    if (!blob || transcodingMp4) return;
    setTranscodingMp4(true);
    setExportStatusNote('Transcoding WebM to H.264 + AAC MP4 via host FFmpeg...');
    try {
      const videoBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          const idx = res.indexOf(',');
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => reject(new Error('Failed to read rendered video blob.'));
        reader.readAsDataURL(blob);
      });

      const srtText = buildSrtFromCartoonProject(project);
      const mp4Res = await api.exportCartoonMp4({
        videoBase64,
        srtText,
        filenameBase: `zenvora-cartoon-${project.aspectRatio.replace(':', 'x')}-${project.resolution}`,
      });

      const binary = atob(mp4Res.videoBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const mp4Blob = new Blob([bytes], { type: 'video/mp4' });
      lastExportedBlobRef.current = mp4Blob;
      const mp4Url = URL.createObjectURL(mp4Blob);
      setExportedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return mp4Url;
      });
      setExportedMimeType('video/mp4');
      setExportedExtension('mp4');
      setExportedSizeKb(Math.max(1, Math.round(mp4Res.bytes / 1024)));
      setExportStatusNote(
        `Real MP4 ready via ${mp4Res.encoder} (${Math.max(1, Math.round(mp4Res.bytes / 1024))} KB).`
      );
    } catch (err) {
      setExportStatusNote(
        err instanceof Error ? err.message : 'FFmpeg MP4 transcoding failed; WebM remains downloadable.'
      );
    } finally {
      setTranscodingMp4(false);
    }
  };

  const handleAddFromLibrary = (entry: CartoonCharacterLibraryEntry) => {
    const charSpec = instantiateCharacterFromLibrary(
      entry,
      language,
      `char_${entry.libraryId}_${Date.now()}`
    );
    setProject((prev) => ({
      ...prev,
      characters: [...prev.characters, charSpec],
      updatedAt: new Date().toISOString(),
    }));
    setSelectedCharacterId(charSpec.id);
    setLibraryNotice(`Added "${charSpec.name}" from Character Library.`);
    setTimeout(() => setLibraryNotice(null), 2200);
  };

  const handleSaveCharacterToLibrary = (char: CartoonCharacterSpec) => {
    const updated = saveCustomCharacterToLibrary(char);
    setLibraryEntries(updated);
    setLibraryNotice(`Saved "${char.name}" to Reusable Character Library.`);
    setTimeout(() => setLibraryNotice(null), 2400);
  };

  const handleSaveWanConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (savingWanConfig) return;
    const cleanedUrl = wanUrlInput.trim();
    const cleanedToken = wanTokenInput.trim();
    if (!cleanedUrl.startsWith('https://')) {
      setWanFeedback('Please enter an https:// Kaggle tunnel URL (plain HTTP and internal URLs are blocked).');
      return;
    }
    if (!cleanedToken && wanStatus?.keySource !== 'env') {
      setWanFeedback('WAN_WORKER_TOKEN is required to authenticate with your Kaggle worker.');
      return;
    }
    setSavingWanConfig(true);
    setWanFeedback(null);
    try {
      const res = await api.saveWanWorkerConfig({
        workerUrl: cleanedUrl,
        token: cleanedToken || undefined,
        modelPreference: wanModelPref,
      });
      setWanStatus(res.workerStatus);
      setWanProbeInfo(null);
      setWanTokenInput('');
      setWanFeedback(
        `Saved session worker host (${res.workerStatus.workerHost || 'configured'}). Click "Test Worker" to verify GPU & dependencies.`
      );
    } catch (err) {
      setWanFeedback(err instanceof Error ? err.message : 'Failed to save Wan worker configuration.');
    } finally {
      setSavingWanConfig(false);
    }
  };

  const handleProbeWanWorker = async () => {
    if (probingWan) return;
    setProbingWan(true);
    setWanFeedback(null);
    try {
      const res = await api.probeWanWorker();
      setWanStatus(res.workerStatus);
      setWanProbeInfo(res);
      setWanFeedback(res.message);
    } catch (err) {
      setWanProbeInfo({
        ok: false,
        connected: false,
        ready: false,
        message: err instanceof Error ? err.message : 'Unable to test Kaggle Wan worker.',
      });
      setWanFeedback(err instanceof Error ? err.message : 'Unable to test Kaggle Wan worker.');
    } finally {
      setProbingWan(false);
    }
  };

  const handleClearWanConfig = async () => {
    try {
      const res = await api.clearWanWorkerConfig();
      setWanStatus(res.workerStatus);
      setWanProbeInfo(null);
      setWanUrlInput('');
      setWanTokenInput('');
      setWanOutcome(null);
      setWanProgressNote(null);
      setWanFeedback('Cleared external Wan Kaggle worker session configuration. Track 1 local 3D PBR remains ready.');
    } catch (err) {
      setWanFeedback(err instanceof Error ? err.message : 'Failed to clear Wan configuration.');
    }
  };

  const handleRenderViaWan = async () => {
    if (renderingWan) return;
    setRenderingWan(true);
    setWanOutcome(null);
    setWanFeedback(null);
    setWanProgressNote(
      `Capturing ${project.scenes.length} 3D keyframe(s) and sending authenticated scene requests to ${wanStatus?.workerHost || 'worker'}...`
    );
    try {
      const sceneKeyframes: Record<number, string> = {};
      if (renderer3dRef.current) {
        project.scenes.forEach((sc, idx) => {
          const png = renderer3dRef.current?.captureSceneKeyframePng(project, idx, 640, 360);
          if (png) sceneKeyframes[sc.sceneNumber] = png;
        });
      }
      const parsedSeed = wanSeedInput.trim() !== '' ? Number(wanSeedInput.trim()) : undefined;
      const validSeed =
        typeof parsedSeed === 'number' && Number.isFinite(parsedSeed) && parsedSeed >= 0
          ? Math.trunc(parsedSeed)
          : undefined;
      const res = await api.renderWanScenes({
        project,
        sceneKeyframes,
        negativePrompt: wanNegativePromptInput.trim() || undefined,
        seed: validSeed,
      });
      setWanStatus(res.workerStatus);
      setWanOutcome(res.wanOutcome);
      setWanFeedback(res.wanOutcome.message);
    } catch (err) {
      setWanFeedback(err instanceof Error ? err.message : 'Wan AI clip rendering failed.');
    } finally {
      setRenderingWan(false);
      setWanProgressNote(null);
    }
  };

  const handleCancelExport = () => {
    exportCancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else {
      setIsExporting(false);
      setIsPlaying(false);
    }
  };

  const handleDownloadSrt = () => {
    const srt = buildSrtFromCartoonProject(project);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenvora-cartoon-subtitles-${project.aspectRatio.replace(':', 'x')}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadStoryJson = () => {
    const { wanOutcome: _transientWan, ...cleanProject } = project;
    const blob = new Blob([JSON.stringify(cleanProject, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenvora-cartoon-project-${project.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ============================================================================
  // EXISTING PROMPT STUDIO & AUTOMATION HANDLERS (PRESERVED)
  // ============================================================================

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

  const mp4Supported = supportedCodecs.some((c) => c.extension === 'mp4');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-5 sm:px-6 lg:py-7">
      {/* Studio Top Bar: Brand Title + Mode Switcher + GU/HI/EN Switcher */}
      <div className="flex flex-col gap-4 border-b border-emerald-950/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-400">
            <Clapperboard className="h-4 w-4 shrink-0" />
            <span>{ui.badge}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl font-display">
            {studioMode === 'cartoon' ? ui.studioTitle : vs.title}
          </h1>
          <p className="max-w-3xl text-xs leading-relaxed text-slate-300 sm:text-sm">
            {studioMode === 'cartoon' ? ui.studioSubtitle : vs.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Studio Mode Toggle */}
          <div className="flex items-center gap-1 rounded-xl border border-emerald-500/25 bg-[#060C0B] p-1">
            <button
              type="button"
              onClick={() => setStudioMode('cartoon')}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'cartoon'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {ui.modeCartoon}
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('prompts')}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'prompts'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {ui.modePrompts}
            </button>
          </div>

          {/* Language Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-[#0A1312] p-1">
            {(['gu', 'hi', 'en'] as LanguageCode[]).map((code) => (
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
      </div>

      {studioMode === 'cartoon' ? (
        <div className="space-y-6">
          {/* ================================================================ */}
          {/* TWO-TRACK ENGINE SELECTOR (BUILT-IN 3D PBR / 2D / KAGGLE WAN)    */}
          {/* ================================================================ */}
          <div className="flex flex-col gap-2 rounded-2xl border border-emerald-500/25 bg-[#040908] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  setProject((prev) => ({
                    ...prev,
                    renderEngine: '3d-pbr',
                    style: '3d',
                  }))
                }
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeRenderEngine === '3d-pbr'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-slate-800 bg-[#070E0D] text-slate-300 hover:text-white'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                <span>{ui.engine3dLabel}</span>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  setProject((prev) => ({
                    ...prev,
                    renderEngine: '2d-cartoon',
                    style: 'cartoon',
                  }))
                }
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeRenderEngine === '2d-cartoon'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-slate-800 bg-[#070E0D] text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{ui.engine2dLabel}</span>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  setProject((prev) => ({
                    ...prev,
                    renderEngine: 'wan-kaggle-bridge',
                    style: '3d',
                  }));
                  setWanPanelOpen(true);
                  setEditorTab('export');
                }}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeRenderEngine === 'wan-kaggle-bridge'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-slate-800 bg-[#070E0D] text-slate-300 hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>{ui.engineWanLabel}</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-400">
              {activeRenderEngine === '2d-cartoon'
                ? 'Track 1 · 2D Vector Canvas Engine ($0 Built-In)'
                : activeRenderEngine === 'wan-kaggle-bridge'
                ? 'Track 2 · Optional External Kaggle GPU (Fallback: Local 3D PBR)'
                : diagnostics3d?.fallbackTo2d
                ? `3D WebGL unavailable (${diagnostics3d.notice || '2D fallback active'})`
                : `Track 1 · Built-In Three.js 3D PBR ($0 Local · ${diagnostics3d?.isSoftwareWebGL ? 'SwiftShader Safe Mode' : 'Hardware WebGL'})`}
            </div>
          </div>

          {/* ================================================================ */}
          {/* SECTION 1: STORY TO CARTOON GENERATOR PANEL                      */}
          {/* ================================================================ */}
          <form
            onSubmit={(e) => void handleGenerateCartoonStory(e)}
            className="zenvora-holo-panel space-y-4 rounded-2xl border border-emerald-500/25 bg-[#050B0A] p-4 sm:p-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor="cartoon-story-input"
                className="text-xs font-semibold tracking-wide text-emerald-300 sm:text-sm"
              >
                {ui.storyLabel}
              </label>

              {savedProjects.length > 0 && (
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-emerald-400 shrink-0" />
                  <select
                    aria-label={ui.savedProjectsLabel}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) void handleLoadSavedProject(e.target.value);
                    }}
                    className="min-h-[38px] max-w-[220px] rounded-lg border border-slate-700 bg-[#070E0D] px-2.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">{ui.savedProjectsLabel} ({savedProjects.length})</option>
                    {savedProjects.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.title} ({sp.sceneCount} scenes · {sp.aspectRatio})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <textarea
              id="cartoon-story-input"
              rows={3}
              value={storyInput}
              onChange={(e) => setStoryInput(e.target.value)}
              placeholder={ui.storyPlaceholder}
              className="min-h-[92px] w-full rounded-xl border border-slate-700/80 bg-[#030706] px-4 py-3 text-sm leading-relaxed text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />

            {/* Story Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-400">{ui.presetsLabel}:</span>
              {CARTOON_STORY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={generatingCartoon}
                  onClick={() => {
                    setStoryInput(preset.storyPrompt);
                    setProject((prev) => ({
                      ...prev,
                      aspectRatio: preset.aspectRatio,
                      language: preset.language,
                    }));
                    void handleGenerateCartoonStory(undefined, {
                      prompt: preset.storyPrompt,
                      language: preset.language,
                      aspectRatio: preset.aspectRatio,
                    });
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-800 bg-[#070E0D] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60 hover:text-white disabled:opacity-50 transition-colors"
                >
                  {language === 'gu'
                    ? preset.labelGu
                    : language === 'hi'
                    ? preset.labelHi
                    : preset.labelEn}
                </button>
              ))}
            </div>

            {/* Aspect Ratio + Resolution + Music + AI Engine + Generate CTA */}
            <div className="grid grid-cols-1 gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Aspect Ratio: 9:16, 16:9, 1:1 */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-300">{ui.aspectRatioLabel}</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#030706] p-1">
                  {(['9:16', '16:9', '1:1'] as VideoAspectRatio[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={isExporting}
                      onClick={() =>
                        setProject((prev) => ({ ...prev, aspectRatio: r }))
                      }
                      className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors ${
                        project.aspectRatio === r
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Resolution: 720p / 1080p */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-300">{ui.resolutionLabel}</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#030706] p-1">
                  {(['720p', '1080p'] as VideoResolution[]).map((res) => (
                    <button
                      key={res}
                      type="button"
                      disabled={isExporting}
                      onClick={() =>
                        setProject((prev) => ({ ...prev, resolution: res }))
                      }
                      className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors ${
                        project.resolution === res
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Music */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-300">{ui.bgmLabel}</p>
                <select
                  aria-label={ui.bgmLabel}
                  value={project.bgMusicStyle}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      bgMusicStyle: e.target.value as CartoonBgmStyle,
                    }))
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="cheerful">Cheerful Comedy</option>
                  <option value="epic">Royal / Adventure</option>
                  <option value="calm">Calm Storytelling</option>
                  <option value="none">No Music</option>
                </select>
              </div>

              {/* Engine Mode */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-300">Story Engine</p>
                <button
                  type="button"
                  onClick={() => setPreferAiStory((p) => !p)}
                  className={`min-h-[44px] w-full rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    preferAiStory
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-[#030706] text-slate-300'
                  }`}
                >
                  {preferAiStory ? ui.aiToggleAi : ui.aiToggleLocal}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-400">
                <span>
                  {project.characters.length} Characters · {project.scenes.length} Scenes ·{' '}
                  {timeline.totalDurationSec}s Total · {canvasDims.width}×{canvasDims.height}
                </span>
                {project.fallbackUsed && project.fallbackReason && (
                  <span className="ml-2 text-amber-300">({project.fallbackReason})</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingProject}
                  onClick={() => void handleSaveProject()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#070E0D] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/60 hover:text-white transition-colors"
                >
                  {savingProject ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  ) : (
                    <Save className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>{saveFeedback || ui.saveProjectBtn}</span>
                </button>

                <button
                  type="submit"
                  disabled={!storyInput.trim() || generatingCartoon || isExporting}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors shadow-[0_0_24px_rgba(16,185,129,0.28)]"
                >
                  {generatingCartoon ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{ui.generatingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>{ui.generateCartoonBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {cartoonError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{cartoonError}</span>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 2: LIVE ANIMATION STAGE + INTERACTIVE SCENE TIMELINE     */}
          {/* ================================================================ */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Stage & Timeline Column */}
            <div className="lg:col-span-6 space-y-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-[#050B0A] p-4 shadow-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-emerald-400" />
                    <span className="text-sm font-bold text-white truncate max-w-[220px] sm:max-w-[300px]">
                      {project.title}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-emerald-300 tabular-nums">
                    {project.aspectRatio} · {project.resolution} · {currentTimeSec.toFixed(1)}s /{' '}
                    {timeline.totalDurationSec}s
                  </span>
                </div>

                {/* Responsive Canvas Container */}
                <div className="relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#020505] p-2">
                  <canvas
                    ref={canvasRef}
                    data-testid="cartoon-animation-canvas"
                    width={canvasDims.width}
                    height={canvasDims.height}
                    className="max-h-[460px] w-auto max-w-full rounded-lg object-contain shadow-2xl"
                  />
                </div>

                {/* Interactive Timeline Scrub Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>
                      Scene {activeSceneIndex + 1}/{project.scenes.length} ·{' '}
                      {activeScene?.title ?? ''}
                    </span>
                    <span>{speechStatusText || `${Math.round((currentTimeSec / timeline.totalDurationSec) * 100)}%`}</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Animation Timeline Scrubber"
                    min={0}
                    max={timeline.totalDurationSec}
                    step={0.05}
                    value={Math.min(currentTimeSec, timeline.totalDurationSec)}
                    onChange={(e) => handleScrubTimeline(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-emerald-500"
                  />

                  {/* Clickable Scene Timeline Clips Bar */}
                  <div className="flex w-full gap-1 overflow-x-auto pb-1">
                    {timeline.spans.map((span) => {
                      const active = span.index === activeSceneIndex;
                      const widthPct = Math.max(
                        18,
                        Math.round((span.durationSec / timeline.totalDurationSec) * 100)
                      );
                      return (
                        <button
                          key={span.scene.id}
                          type="button"
                          onClick={() => handleJumpToScene(span.index, false)}
                          style={{ minWidth: `${Math.max(84, widthPct * 2)}px` }}
                          className={`flex flex-1 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/20 text-white'
                              : 'border-slate-800 bg-[#070D0C] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                          }`}
                        >
                          <span className="text-[10px] font-bold text-emerald-400">
                            S{span.index + 1} · {span.durationSec}s
                          </span>
                          <span className="truncate w-full text-[11px] font-medium">
                            {span.scene.background}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Playback & Audio Controls */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handlePlayToggle}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>{isPlaying ? ui.pause : ui.playAll}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleReplay}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#08100F] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-emerald-500/60 disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4 text-slate-400" />
                    <span>{ui.replay}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleJumpToScene(activeSceneIndex, true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#08100F] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-emerald-500/60 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{ui.previewScene}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setVoiceEnabled((v) => !v)}
                    aria-pressed={voiceEnabled}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      voiceEnabled
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 bg-[#070D0C] text-slate-400'
                    }`}
                  >
                    {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                    <span>{ui.voiceLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMusicEnabled((m) => !m)}
                    aria-pressed={musicEnabled}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      musicEnabled
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 bg-[#070D0C] text-slate-400'
                    }`}
                  >
                    <Music className="h-4 w-4" />
                    <span>{ui.musicLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAudioMuted((m) => !m)}
                    aria-pressed={audioMuted}
                    aria-label="Mute All Audio"
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      audioMuted
                        ? 'border-rose-500/60 bg-rose-950/40 text-rose-200'
                        : 'border-slate-800 bg-[#070D0C] text-slate-300'
                    }`}
                  >
                    {audioMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    <span>{audioMuted ? 'Muted' : 'Audio On'}</span>
                  </button>
                </div>

                {/* Voice & Music Mixer Sliders */}
                <div className="grid grid-cols-1 gap-3 border-t border-slate-800/70 pt-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="shrink-0">Voice Vol ({Math.round(voiceVolume * 100)}%)</span>
                    <input
                      type="range"
                      aria-label="Voice Volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={voiceVolume}
                      onChange={(e) => setVoiceVolume(Number(e.target.value))}
                      className="h-1.5 w-full accent-emerald-500"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="shrink-0">Music Vol ({Math.round(musicVolume * 100)}%)</span>
                    <input
                      type="range"
                      aria-label="Music Volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number(e.target.value))}
                      className="h-1.5 w-full accent-cyan-400"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* ================================================================ */}
            {/* SECTION 3: SCENE EDITOR / CHARACTER EDITOR / VIDEO EXPORT PANEL  */}
            {/* ================================================================ */}
            <div className="lg:col-span-6 space-y-4">
              {/* Workspace Tab Bar */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-800 bg-[#050B0A] p-1.5">
                <button
                  type="button"
                  onClick={() => setEditorTab('scenes')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
                    editorTab === 'scenes'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Layers className="h-4 w-4 shrink-0" />
                  <span className="truncate">{ui.tabScenes}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditorTab('characters')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
                    editorTab === 'characters'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span className="truncate">{ui.tabCharacters}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditorTab('export')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
                    editorTab === 'export'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Video className="h-4 w-4 shrink-0" />
                  <span className="truncate">{ui.tabExport}</span>
                </button>
              </div>

              {/* ---------------- TAB 1: SCENE EDITOR ---------------- */}
              {editorTab === 'scenes' && activeScene && (
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#050B0A] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Scene {activeSceneIndex + 1} / {project.scenes.length}
                      </span>
                      <button
                        type="button"
                        disabled={activeSceneIndex === 0}
                        onClick={() => handleMoveScene(activeSceneIndex, -1)}
                        aria-label="Move scene earlier"
                        className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-800 bg-[#08100F] text-slate-300 disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={activeSceneIndex >= project.scenes.length - 1}
                        onClick={() => handleMoveScene(activeSceneIndex, 1)}
                        aria-label="Move scene later"
                        className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-800 bg-[#08100F] text-slate-300 disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAddScene}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{ui.addScene}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateScene(activeSceneIndex)}
                        aria-label="Duplicate scene"
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-700 bg-[#08100F] text-slate-300 hover:text-white"
                      >
                        <CopyPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={project.scenes.length <= 1}
                        onClick={() => handleDeleteScene(activeSceneIndex)}
                        aria-label="Delete scene"
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-700 bg-[#08100F] text-rose-300 hover:border-rose-500/60 disabled:opacity-35"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Scene Basic Fields */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-medium text-slate-300">Scene Title</label>
                      <input
                        type="text"
                        value={activeScene.title}
                        onChange={(e) => updateScene(activeSceneIndex, { title: e.target.value })}
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Background Setting</label>
                      <select
                        aria-label="Scene Background"
                        value={activeScene.background}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            background: e.target.value as CartoonBackgroundType,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {BACKGROUND_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">
                        Duration ({activeScene.durationSec}s)
                      </label>
                      <input
                        type="range"
                        aria-label="Scene Duration"
                        min={2}
                        max={15}
                        step={1}
                        value={activeScene.durationSec}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, { durationSec: Number(e.target.value) })
                        }
                        className="mt-2 h-2 w-full accent-emerald-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Camera Motion</label>
                      <select
                        aria-label="Scene Camera Motion"
                        value={activeScene.camera}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            camera: e.target.value as CartoonCameraMotion,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {CAMERA_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Scene Transition</label>
                      <select
                        aria-label="Scene Transition"
                        value={activeScene.transition}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            transition: e.target.value as CartoonTransitionType,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {TRANSITION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Speaking Character</label>
                      <select
                        aria-label="Speaking Character"
                        value={activeScene.speakerCharacterId}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, { speakerCharacterId: e.target.value })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {project.characters.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.name} ({ch.role})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Atmosphere / Weather</label>
                      <select
                        aria-label="Scene Atmosphere"
                        value={activeScene.weather}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            weather: e.target.value as CartoonWeatherType,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {WEATHER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-amber-300" />
                          <span>Time of Day</span>
                        </span>
                      </label>
                      <select
                        aria-label="Scene Time of Day"
                        value={activeScene.timeOfDay ?? 'day'}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            timeOfDay: e.target.value as CartoonTimeOfDay,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {TIME_OF_DAY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">Scene Sound Effect (SFX)</label>
                      <select
                        aria-label="Scene Sound Effect"
                        value={activeScene.soundEffect ?? 'none'}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            soundEffect: e.target.value as CartoonSoundEffect,
                          })
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {SFX_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-medium text-slate-300">
                        Dialogue & Lip-Sync Subtitle (GU / HI / EN)
                      </label>
                      <textarea
                        rows={2}
                        aria-label="Scene Dialogue"
                        value={activeScene.dialogue}
                        onChange={(e) =>
                          updateScene(activeSceneIndex, {
                            dialogue: e.target.value,
                            caption: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#030706] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    {/* AI 3D Cartoon Scene Artwork (Pollinations.ai Free Generator with Three.js Fallback) */}
                    <div className="space-y-2 sm:col-span-2 rounded-xl border border-emerald-500/35 bg-[#030706] p-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                          <span>AI 3D Cartoon Scene Artwork ($0 Free Generator)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const subjectTerms = project.characters.map((c) => `${c.species} ${c.name}`).join(' and ');
                            const bgDesc = activeScene.background === 'darbar' ? 'royal Indian darbar palace throne room' : activeScene.background === 'courtroom' ? 'grand royal courtroom with judge and lawyers' : activeScene.background === 'river' ? 'flowing river with stones and green banks' : activeScene.background === 'mountain' ? 'snowy mountain valley with a cascading waterfall' : activeScene.background === 'forest' ? 'lush magical green forest with trees and fireflies' : 'traditional Indian village with dirt path and mud houses';
                            const artPrompt = `High quality 3D animated cartoon movie still, ${subjectTerms}, ${bgDesc}, cinematic lighting, vibrant colors, Pixar Disney 3D render style, 4k`;
                            const encodedPrompt = encodeURIComponent(artPrompt);
                            const newUrl = `https://pollinations.ai/p/${encodedPrompt}?width=1280&height=720&seed=${Date.now() % 9999}&nologo=true`;
                            updateScene(activeSceneIndex, { aiArtPrompt: artPrompt, aiImageUrl: newUrl });
                          }}
                          className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/35"
                        >
                          Regenerate Scene Art
                        </button>
                      </div>

                      <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-[#020505] aspect-video flex items-center justify-center">
                        {activeScene.aiImageUrl && !imageFailedOrTimedOut ? (
                          <img
                            src={activeScene.aiImageUrl}
                            alt={activeScene.title}
                            referrerPolicy="no-referrer"
                            onLoad={() => setImageFailedOrTimedOut(false)}
                            onError={() => setImageFailedOrTimedOut(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-2 p-4 text-center text-emerald-300 text-xs bg-gradient-to-br from-emerald-950/40 to-[#030706]">
                            <Box className="h-6 w-6 text-emerald-400 animate-bounce" />
                            <span className="font-semibold">Built-In Three.js 3D PBR Scene Active</span>
                            <span className="text-[10px] text-slate-400">Scene {activeSceneIndex + 1}: {activeScene.title}</span>
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 truncate">
                        <strong className="text-slate-300">Prompt:</strong> {activeScene.aiArtPrompt || activeScene.title}
                      </p>
                    </div>
                  </div>

                  {/* Character Actions & Positions inside this Scene */}
                  <div className="space-y-2.5 border-t border-slate-800 pt-3">
                    <p className="text-xs font-semibold text-emerald-300">
                      Characters in This Scene (Action · Expression · Walk Path)
                    </p>
                    <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
                      {project.characters.map((char) => {
                        const actor = activeScene.actors.find((a) => a.characterId === char.id);
                        return (
                          <div
                            key={char.id}
                            className="rounded-xl border border-slate-800 bg-[#030706] p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white">
                                {char.name}{' '}
                                <span className="text-[11px] font-normal text-slate-400">
                                  ({char.role})
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleActorInScene(activeSceneIndex, char.id)}
                                className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium border ${
                                  actor
                                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                    : 'border-slate-700 bg-[#070D0C] text-slate-400'
                                }`}
                              >
                                {actor ? 'On Stage' : '+ Add to Scene'}
                              </button>
                            </div>

                            {actor && (
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <select
                                  aria-label={`${char.name} action`}
                                  value={actor.action}
                                  onChange={(e) =>
                                    updateActorInScene(activeSceneIndex, char.id, {
                                      action: e.target.value as CartoonAction,
                                    })
                                  }
                                  className="min-h-[36px] rounded-lg border border-slate-700 bg-[#070E0D] px-2 text-[11px] text-white"
                                >
                                  {ACTION_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>

                                <select
                                  aria-label={`${char.name} expression`}
                                  value={actor.expression}
                                  onChange={(e) =>
                                    updateActorInScene(activeSceneIndex, char.id, {
                                      expression: e.target.value as CartoonExpression,
                                    })
                                  }
                                  className="min-h-[36px] rounded-lg border border-slate-700 bg-[#070E0D] px-2 text-[11px] text-white"
                                >
                                  {EXPRESSION_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActorInScene(activeSceneIndex, char.id, {
                                      facing: actor.facing === 1 ? -1 : 1,
                                    })
                                  }
                                  className="min-h-[36px] rounded-lg border border-slate-700 bg-[#070E0D] px-2 text-[11px] text-slate-200"
                                >
                                  Face: {actor.facing === 1 ? 'Right →' : '← Left'}
                                </button>

                                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                                  <span>X:</span>
                                  <input
                                    type="range"
                                    aria-label={`${char.name} start X`}
                                    min={0.12}
                                    max={0.88}
                                    step={0.04}
                                    value={actor.startX}
                                    onChange={(e) =>
                                      updateActorInScene(activeSceneIndex, char.id, {
                                        startX: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-emerald-500"
                                  />
                                  <input
                                    type="range"
                                    aria-label={`${char.name} target X`}
                                    min={0.12}
                                    max={0.88}
                                    step={0.04}
                                    value={actor.targetX}
                                    onChange={(e) =>
                                      updateActorInScene(activeSceneIndex, char.id, {
                                        targetX: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-cyan-400"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ---------------- TAB 2: CHARACTER EDITOR ---------------- */}
              {editorTab === 'characters' && selectedCharacter && (
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#050B0A] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <span className="text-xs font-semibold text-emerald-300">
                      Consistent Character Roster (Shared Across All Scenes)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddCharacter}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{ui.addCharacter}</span>
                    </button>
                  </div>

                  {/* Reusable Character Library Quick-Add */}
                  <div className="space-y-2 rounded-xl border border-slate-800/80 bg-[#030706] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-cyan-300">
                        Reusable 3D/2D Character Library ({libraryEntries.length})
                      </span>
                      {libraryNotice && (
                        <span className="text-[11px] text-emerald-300">{libraryNotice}</span>
                      )}
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {libraryEntries.map((entry) => (
                        <button
                          key={entry.libraryId}
                          type="button"
                          onClick={() => handleAddFromLibrary(entry)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-[#070E0D] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white"
                        >
                          <Plus className="h-3 w-3 text-cyan-400" />
                          <span>
                            {language === 'gu'
                              ? entry.labelGu
                              : language === 'hi'
                              ? entry.labelHi
                              : entry.labelEn}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Character Selector Strip */}
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {project.characters.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSelectedCharacterId(ch.id)}
                        className={`flex shrink-0 items-center gap-2 rounded-xl border p-2 text-left transition-colors ${
                          ch.id === selectedCharacter.id
                            ? 'border-emerald-400 bg-emerald-500/15'
                            : 'border-slate-800 bg-[#030706] hover:border-slate-700'
                        }`}
                      >
                        <CartoonCharacterSvg character={ch} size={46} />
                        <div className="pr-1">
                          <p className="text-xs font-semibold text-white">{ch.name}</p>
                          <p className="text-[10px] text-slate-400">{ch.role}</p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Live SVG Character Preview + Attribute Controls */}
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-800 bg-[#030706] p-3 shrink-0">
                      <CartoonCharacterSvg character={selectedCharacter} size={118} />
                      <button
                        type="button"
                        onClick={() => void handleTestCharacterVoice(selectedCharacter)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>{ui.testVoice}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveCharacterToLibrary(selectedCharacter)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20"
                      >
                        <Save className="h-3 w-3" />
                        <span>Save to Library</span>
                      </button>
                      {project.characters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCharacter(selectedCharacter.id)}
                          className="text-[11px] text-rose-400 hover:text-rose-300"
                        >
                          Remove Character
                        </button>
                      )}
                    </div>

                    <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Name</label>
                        <input
                          type="text"
                          value={selectedCharacter.name}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, { name: e.target.value })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Role</label>
                        <input
                          type="text"
                          value={selectedCharacter.role}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, { role: e.target.value })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Species</label>
                        <select
                          value={selectedCharacter.species}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              species: e.target.value as CartoonSpecies,
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        >
                          {SPECIES_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Body Build</label>
                        <select
                          value={selectedCharacter.bodyBuild}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              bodyBuild: e.target.value as CartoonBodyBuild,
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        >
                          <option value="standard">Standard</option>
                          <option value="slim">Slim</option>
                          <option value="broad">Broad</option>
                          <option value="compact">Compact</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Hair / Headgear</label>
                        <select
                          value={selectedCharacter.hairStyle}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              hairStyle: e.target.value as CartoonHairStyle,
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        >
                          {HAIR_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Accessory</label>
                        <select
                          value={selectedCharacter.accessory}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              accessory: e.target.value as CartoonAccessory,
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        >
                          {ACCESSORY_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Outfit Colors */}
                      <div className="grid grid-cols-4 gap-2 sm:col-span-2">
                        {(
                          [
                            ['shirtColor', 'Outfit'],
                            ['pantsColor', 'Pants'],
                            ['accentColor', 'Accent'],
                            ['skinTone', 'Skin'],
                          ] as const
                        ).map(([field, lbl]) => (
                          <label key={field} className="flex flex-col items-center gap-1 text-[10px] text-slate-300">
                            <span>{lbl}</span>
                            <input
                              type="color"
                              value={selectedCharacter[field]}
                              onChange={(e) =>
                                updateCharacter(selectedCharacter.id, { [field]: e.target.value })
                              }
                              className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-transparent"
                            />
                          </label>
                        ))}
                      </div>

                      {/* Voice Pitch / Rate / Gemini Voice */}
                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">
                          Voice Pitch ({selectedCharacter.voicePitch.toFixed(2)})
                        </label>
                        <input
                          type="range"
                          min={0.75}
                          max={1.5}
                          step={0.05}
                          value={selectedCharacter.voicePitch}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              voicePitch: Number(e.target.value),
                            })
                          }
                          className="h-2 w-full accent-emerald-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-300">Gemini Voice</label>
                        <select
                          value={selectedCharacter.geminiVoiceName}
                          onChange={(e) =>
                            updateCharacter(selectedCharacter.id, {
                              geminiVoiceName: e.target.value as GeminiVoiceName,
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#030706] px-2.5 text-xs text-white"
                        >
                          {GEMINI_VOICE_OPTIONS.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ---------------- TAB 3: HONEST VIDEO EXPORT PANEL ---------------- */}
              {editorTab === 'export' && (
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#050B0A] p-4 sm:p-5">
                  <div className="space-y-1 border-b border-slate-800 pb-3">
                    <h2 className="text-sm font-bold text-white">
                      Real-Time Video Exporter (30 FPS · {canvasDims.width}×{canvasDims.height})
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {mp4Supported
                        ? 'Your browser supports native MP4 & WebM MediaRecorder encoding. Audio tracks from Web Audio BGM and Gemini TTS WAV voices are muxed directly into the file.'
                        : 'Your browser MediaRecorder natively encodes WebM (VP9/VP8). To avoid corrupt containers, MP4 is disabled when not natively supported by the browser codec engine.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">
                        {ui.formatLabel}
                      </label>
                      <select
                        aria-label={ui.formatLabel}
                        value={selectedCodecId}
                        disabled={isExporting}
                        onChange={(e) =>
                          setSelectedCodecId(e.target.value as SupportedExportCodec['id'])
                        }
                        className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#030706] px-3 text-xs text-white"
                      >
                        {supportedCodecs.length === 0 ? (
                          <option value="webm">MediaRecorder Unavailable</option>
                        ) : (
                          supportedCodecs.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-300">
                        Dialogue Voice Source
                      </label>
                      <button
                        type="button"
                        onClick={() => setPreferGeminiTts((v) => !v)}
                        className={`min-h-[42px] w-full rounded-xl border px-3 text-xs font-semibold ${
                          preferGeminiTts
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-[#030706] text-slate-300'
                        }`}
                      >
                        {preferGeminiTts
                          ? 'Gemini TTS WAV + Browser Speech Fallback'
                          : 'Free Browser Speech Only ($0)'}
                      </button>
                    </div>
                  </div>

                  {/* Export Action + Progress Bar */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {!isExporting ? (
                        <button
                          type="button"
                          disabled={supportedCodecs.length === 0}
                          onClick={() => void handleStartExport()}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Video className="h-4 w-4" />
                          <span>{ui.exportVideoBtn}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleCancelExport}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/50 px-5 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-900/50"
                        >
                          <X className="h-4 w-4" />
                          <span>{ui.cancelExportBtn} ({exportProgressPct}%)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleDownloadSrt}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#08100F] px-3.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60"
                      >
                        <Subtitles className="h-4 w-4 text-emerald-400" />
                        <span>{ui.downloadSrtBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadStoryJson}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#08100F] px-3.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60"
                      >
                        <Code2 className="h-4 w-4 text-cyan-400" />
                        <span>{ui.downloadProjectBtn}</span>
                      </button>
                    </div>

                    {(isExporting || exportProgressPct > 0) && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono text-slate-400">
                          <span>
                            {isExporting
                              ? `${ui.exportingBtn} (Scene ${activeSceneIndex + 1}/${project.scenes.length})`
                              : 'Export Complete'}
                          </span>
                          <span>{exportProgressPct}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-150"
                            style={{ width: `${exportProgressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {exportStatusNote && (
                      <p role="status" className="text-xs text-emerald-300">
                        {exportStatusNote}
                      </p>
                    )}

                    {/* Real Playable Exported Video Preview + Download + FFmpeg H.264 MP4 Transcode */}
                    {exportedVideoUrl && (
                      <div className="space-y-3 rounded-2xl border border-emerald-500/40 bg-[#030706] p-3.5">
                        <video
                          data-testid="exported-cartoon-video"
                          controls
                          playsInline
                          src={exportedVideoUrl}
                          className="max-h-[300px] w-full rounded-xl bg-black object-contain"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-mono text-slate-300">
                            {exportedMimeType} · {exportedSizeKb} KB
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {exportedExtension === 'webm' && (
                              <button
                                type="button"
                                disabled={transcodingMp4}
                                onClick={() => void handleTranscodeToMp4()}
                                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-500/60 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                              >
                                {transcodingMp4 ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-4 w-4" />
                                )}
                                <span>{transcodingMp4 ? ui.convertingMp4Btn : ui.convertMp4Btn}</span>
                              </button>
                            )}
                            <a
                              href={exportedVideoUrl}
                              download={`zenvora-cartoon-${project.aspectRatio.replace(':', 'x')}-${project.resolution}.${exportedExtension}`}
                              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                            >
                              <Download className="h-4 w-4" />
                              <span>
                                {ui.downloadVideoBtn} (.{exportedExtension})
                              </span>
                            </a>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Track 2: Optional External Free Kaggle Wan 2.2 / 2.1 GPU Worker */}
                    <div
                      data-testid="track2-wan-panel"
                      className="rounded-2xl border border-cyan-500/30 bg-[#030909] p-3.5 space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => setWanPanelOpen((o) => !o)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white">
                              Track 2 (Optional External GPU): Wan 2.2 / Wan 2.1 Kaggle Bridge
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {wanStatus?.configured
                                ? `Configured: ${wanStatus.workerHost || 'HTTPS Worker'} · ${
                                    wanProbeInfo?.ready
                                      ? `Ready (${wanProbeInfo.gpuName || 'CUDA GPU'})`
                                      : wanProbeInfo?.connected
                                      ? 'Reachable (Not Ready)'
                                      : 'Unverified — Run Test Worker'
                                  }`
                                : 'Not connected · Track 1 Built-In 3D PBR Studio works 100% locally without a GPU'}
                            </p>
                          </div>
                        </div>
                        {wanPanelOpen ? (
                          <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                        )}
                      </button>

                      {wanPanelOpen && (
                        <div className="space-y-3 border-t border-slate-800 pt-3">
                          {!wanStatus?.configured && (
                            <div className="rounded-xl border border-slate-800 bg-[#050C0B] p-3 text-[11px] leading-relaxed text-slate-300 space-y-1.5">
                              <p className="font-semibold text-cyan-300">
                                Track 2 Setup (External Kaggle GPU — Separate from Track 1 Local 3D):
                              </p>
                              <p>
                                1. Open a free Kaggle Notebook (when <strong>GPU T4 x2</strong> / <strong>P100</strong> quota is available), enable Internet, and follow <code className="text-cyan-300">workers/README.md</code> to run <code className="text-cyan-300">workers/kaggle_wan22_worker.py</code>.
                              </p>
                              <p>
                                2. Set <code className="text-cyan-300">WAN_WORKER_TOKEN</code> in Kaggle Secrets, expose port 7860 over <strong>https://</strong> via Cloudflare Tunnel or ngrok, and treat the temporary tunnel URL + token as secrets.
                              </p>
                            </div>
                          )}

                          <form onSubmit={(e) => void handleSaveWanConfig(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              type="url"
                              aria-label="Kaggle Wan Worker HTTPS URL"
                              value={wanUrlInput}
                              onChange={(e) => setWanUrlInput(e.target.value)}
                              placeholder="https://your-kaggle-tunnel.trycloudflare.com"
                              className="min-h-[38px] rounded-lg border border-slate-700 bg-[#050B0A] px-2.5 text-xs text-white sm:col-span-2"
                            />
                            <select
                              aria-label="Wan Model Preference"
                              value={wanModelPref}
                              onChange={(e) =>
                                setWanModelPref(e.target.value as 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b')
                              }
                              className="min-h-[38px] rounded-lg border border-slate-700 bg-[#050B0A] px-2.5 text-xs text-white"
                            >
                              <option value="wan2.2-ti2v-5b">Wan 2.2 TI2V-5B (I2V Keyframes)</option>
                              <option value="wan2.1-t2v-1.3b">Wan 2.1 T2V-1.3B (7.5GB+ VRAM)</option>
                            </select>
                            <input
                              type="password"
                              aria-label="WAN_WORKER_TOKEN Bearer Secret"
                              value={wanTokenInput}
                              onChange={(e) => setWanTokenInput(e.target.value)}
                              placeholder="Required: WAN_WORKER_TOKEN"
                              autoComplete="off"
                              className="min-h-[38px] rounded-lg border border-slate-700 bg-[#050B0A] px-2.5 text-xs text-white sm:col-span-2"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="submit"
                                disabled={savingWanConfig || !wanUrlInput.trim()}
                                className="flex-1 min-h-[38px] rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                {savingWanConfig ? 'Saving...' : 'Save URL'}
                              </button>
                              {wanStatus?.configured && (
                                <button
                                  type="button"
                                  onClick={() => void handleClearWanConfig()}
                                  className="min-h-[38px] rounded-lg border border-slate-700 bg-[#050B0A] px-2.5 text-xs text-slate-300"
                                >
                                  Clear
                                </button>
                              )}
                            </div>

                            <input
                              type="text"
                              aria-label="Wan Negative Prompt"
                              value={wanNegativePromptInput}
                              onChange={(e) => setWanNegativePromptInput(e.target.value)}
                              placeholder="Negative prompt (optional)"
                              className="min-h-[36px] rounded-lg border border-slate-800 bg-[#050B0A] px-2.5 text-[11px] text-slate-200 sm:col-span-2"
                            />
                            <input
                              type="number"
                              min={0}
                              max={2147483647}
                              aria-label="Wan Render Seed"
                              value={wanSeedInput}
                              onChange={(e) => setWanSeedInput(e.target.value)}
                              placeholder="Seed (optional)"
                              className="min-h-[36px] rounded-lg border border-slate-800 bg-[#050B0A] px-2.5 text-[11px] text-slate-200"
                            />
                          </form>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={probingWan || !wanStatus?.configured}
                              onClick={() => void handleProbeWanWorker()}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#050B0A] px-3 text-xs font-medium text-slate-200 disabled:opacity-50"
                            >
                              {probingWan ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                              ) : (
                                <Server className="h-3.5 w-3.5 text-cyan-400" />
                              )}
                              <span>{probingWan ? 'Testing Worker...' : 'Test Worker'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={renderingWan || !wanStatus?.configured}
                              onClick={() => void handleRenderViaWan()}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-50"
                            >
                              {renderingWan ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5" />
                              )}
                              <span>{renderingWan ? 'Rendering AI Clips...' : 'Render AI Clips'}</span>
                            </button>
                          </div>

                          {wanProgressNote && (
                            <p className="text-[11px] text-amber-300">{wanProgressNote}</p>
                          )}

                          {wanProbeInfo && (
                            <div
                              data-testid="wan-health-result"
                              className={`rounded-xl border px-3 py-2 text-[11px] space-y-1 ${
                                wanProbeInfo.ready
                                  ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
                                  : 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                <span>
                                  {wanProbeInfo.ready
                                    ? 'Worker Ready for Wan Inference'
                                    : wanProbeInfo.connected
                                    ? 'Worker Reachable — Not Ready'
                                    : 'Worker Connection Failed'}
                                </span>
                                {wanProbeInfo.gpuName && (
                                  <span className="font-mono text-[10px]">
                                    {wanProbeInfo.gpuName}
                                    {typeof wanProbeInfo.vramTotalGb === 'number' && wanProbeInfo.vramTotalGb > 0
                                      ? ` (${wanProbeInfo.vramTotalGb} GB VRAM)`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              {wanProbeInfo.supportedModels && wanProbeInfo.supportedModels.length > 0 && (
                                <p className="text-[10px] text-slate-300">
                                  Supported models: {wanProbeInfo.supportedModels.join(', ')}
                                </p>
                              )}
                              {wanProbeInfo.missingDependencies && wanProbeInfo.missingDependencies.length > 0 && (
                                <p className="text-[10px] text-rose-300">
                                  Missing packages: {wanProbeInfo.missingDependencies.join(', ')}
                                </p>
                              )}
                            </div>
                          )}

                          {wanFeedback && (
                            <p role="status" className="text-[11px] text-cyan-200">
                              {wanFeedback}
                            </p>
                          )}

                          {wanOutcome && wanOutcome.sceneResults.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-slate-800 bg-[#050B0A] p-2.5 text-[11px]">
                              {wanOutcome.sceneResults.map((sr) => (
                                <div key={sr.sceneNumber} className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-slate-300">Scene {sr.sceneNumber}</span>
                                  <span className={sr.ok ? 'text-emerald-300' : 'text-rose-300'}>
                                    {sr.ok
                                      ? `MP4 Ready (${Math.max(1, Math.round((sr.bytes || 0) / 1024))} KB · ${Math.round((sr.latencyMs || 0) / 100) / 10}s)`
                                      : sr.error || 'Failed'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {wanOutcome?.stitchedVideoUrl && (
                            <div className="space-y-2 rounded-xl border border-cyan-500/40 bg-black/60 p-2.5">
                              <video
                                data-testid="wan-rendered-video"
                                controls
                                playsInline
                                src={wanOutcome.stitchedVideoUrl}
                                className="max-h-[240px] w-full rounded-lg bg-black object-contain"
                              />
                              <a
                                href={wanOutcome.stitchedVideoUrl}
                                download="zenvora-wan-cartoon.mp4"
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-cyan-500 px-3 text-xs font-bold text-slate-950"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Download Kaggle Wan MP4</span>
                              </a>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ================================================================== */
        /* EXTERNAL VIDEO PROMPT GENERATOR + AUTOFLOW + WEBHOOK + MODAL GPU   */
        /* (Preserved 100% intact for Kling, Luma, Runway, Pika & Automation) */
        /* ================================================================== */
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void generateWithInput();
            }}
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

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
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

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-300">{vs.aspectRatioLabel}</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#060B0A] p-1">
                  {(['9:16', '16:9', '1:1'] as VideoAspectRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`min-h-[40px] rounded-lg px-2 text-xs font-medium tabular-nums transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>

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
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 border-t border-slate-800/70 pt-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-3">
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

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoFlowEnabled((prev) => !prev)}
                  aria-pressed={autoFlowEnabled}
                  className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    autoFlowEnabled
                      ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-200'
                      : 'border-slate-700 bg-[#060B0A] text-slate-300'
                  }`}
                >
                  <Zap className="h-4 w-4 text-emerald-400" />
                  <span>Auto Flow: {autoFlowEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="submit"
                  disabled={!topic.trim() || loading}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
            </div>
          </form>

          {promptPackage && autoFlowEnabled && (
            <AutoFlowExportToolbar
              bundle={buildAutoFlowBundleFromVideo(promptPackage)}
              language={language}
              compact
            />
          )}

          {/* Modal API Endpoint Config */}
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
              <span className="self-start rounded-lg border border-slate-700 bg-[#060B0A] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                {modalStatus?.configured
                  ? `${mp.statusReady}${modalStatus.endpointHost ? ` · ${modalStatus.endpointHost}` : ''}`
                  : mp.statusFallback}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <input
                id="modal-endpoint-url"
                type="url"
                value={modalEndpointInput}
                onChange={(e) => setModalEndpointInput(e.target.value)}
                placeholder={mp.endpointPlaceholder}
                className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 py-2 text-xs text-white"
              />
              <input
                id="modal-api-key"
                type="password"
                value={modalKeyInput}
                onChange={(e) => setModalKeyInput(e.target.value)}
                placeholder={mp.apiKeyPlaceholder}
                className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#060B0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">{mp.securityNote}</p>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingModalConfig || clearingModalConfig}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 text-xs font-semibold text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{savingModalConfig ? mp.saving : mp.saveButton}</span>
                </button>
                {modalStatus?.keySource === 'session' && (
                  <button
                    type="button"
                    onClick={() => void handleClearModalConfig()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060B0A] px-3 text-xs text-slate-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>{mp.clearButton}</span>
                  </button>
                )}
              </div>
            </div>
            {modalConfigFeedback && (
              <p className="text-xs text-emerald-300">{modalConfigFeedback.text}</p>
            )}
          </form>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {promptPackage && (
            <section className="space-y-5">
              <GlassCard3D
                tone="prism"
                glowHex="#38BDF8"
                interactive={false}
                className="flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-white tabular-nums">
                    {promptPackage.clipCount} Clips · {promptPackage.totalDurationSec}s Total ·{' '}
                    {promptPackage.aspectRatio} · {vs.styles[promptPackage.style]}
                  </p>
                  <p className="text-xs text-emerald-300/90">{promptPackage.disclaimer}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={runningModalNow}
                    onClick={() => void handleRunModalOnCurrentPackage()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-600/50 bg-cyan-600/15 px-4 py-2 text-xs font-semibold text-cyan-200"
                  >
                    <Server className="h-4 w-4 text-cyan-300" />
                    <span>{runningModalNow ? mp.runningModal : mp.runModalButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('all-pack', formatPackageForExport(promptPackage))}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-600/50 bg-emerald-600/15 px-4 py-2 text-xs font-semibold text-emerald-200"
                  >
                    {copiedKey === 'all-pack' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedKey === 'all-pack' ? vs.copied : vs.copyAll}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTxt}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-700 bg-[#060B0A] px-4 py-2 text-xs font-medium text-slate-200"
                  >
                    <Download className="h-4 w-4 text-blue-400" />
                    <span>{vs.downloadTxt}</span>
                  </button>
                </div>
              </GlassCard3D>

              {promptPackage.modalOutcome && (
                <div className="flex items-center justify-between rounded-2xl border border-emerald-600/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-100">
                  <span>{promptPackage.modalOutcome.message}</span>
                  {promptPackage.modalOutcome.videoUrl && (
                    <a
                      href={promptPackage.modalOutcome.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-300 underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{mp.openVideoLink}</span>
                    </a>
                  )}
                </div>
              )}

              {/* Automation Webhook Card */}
              <div className="zenvora-holo-panel space-y-4 rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                    <Webhook className="h-4 w-4 text-cyan-400" />
                    <span>{ap.title}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowJsonPreview((p) => !p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060B0A] px-3 py-1.5 text-xs text-slate-200"
                  >
                    <Code2 className="h-3.5 w-3.5 text-cyan-400" />
                    <span>{showJsonPreview ? ap.hideJsonPreview : ap.showJsonPreview}</span>
                    {showJsonPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                  <input
                    id="automation-webhook-url"
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder={ap.webhookUrlPlaceholder}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-700/80 bg-[#060B0A] px-3.5 py-2 text-xs text-white"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={dispatchingAutomation}
                      onClick={() => void handleDispatchAutomation()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white"
                    >
                      <Send className="h-4 w-4" />
                      <span>{webhookUrl.trim() ? ap.sendWebhookButton : ap.prepareJsonButton}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy('automation-json', formattedAutomationJson)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-600/50 bg-emerald-600/15 px-3.5 text-xs font-semibold text-emerald-200"
                    >
                      <Copy className="h-4 w-4" />
                      <span>{ap.copyJsonButton}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadJson}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#060B0A] px-3.5 text-xs text-slate-200"
                    >
                      <Download className="h-4 w-4 text-blue-400" />
                      <span>{ap.downloadJsonButton}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowAuthFields((p) => !p)}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>{ap.optionalAuthToggle}</span>
                  </button>
                  {showAuthFields && (
                    <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={authHeaderName}
                        onChange={(e) => setAuthHeaderName(e.target.value)}
                        placeholder="Authorization"
                        className="min-h-[40px] rounded-lg border border-slate-700 bg-[#0A1312] px-3 text-xs text-white"
                      />
                      <input
                        type="password"
                        value={authHeaderValue}
                        onChange={(e) => setAuthHeaderValue(e.target.value)}
                        placeholder="Bearer ..."
                        className="min-h-[40px] rounded-lg border border-slate-700 bg-[#0A1312] px-3 text-xs text-white"
                      />
                    </div>
                  )}
                </div>

                {automationError && <p className="text-xs text-rose-300">{automationError}</p>}
                {automationResult && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-600/50 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-100">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>{automationResult.message}</span>
                  </div>
                )}

                {showJsonPreview && activeAutomationPayload && (
                  <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-[#060B0A] p-3.5 font-mono text-[11px] text-cyan-100/90">
                    {formattedAutomationJson}
                  </pre>
                )}
              </div>

              {/* Clip Prompt Cards */}
              <div className="space-y-4">
                {promptPackage.clips.map((clip: VideoPromptClip) => {
                  const platforms = visiblePlatformsForClip(promptPackage);
                  return (
                    <GlassCard3D
                      key={clip.clipNumber}
                      as="article"
                      tone="prism"
                      glowHex="#10B981"
                      className="space-y-4 rounded-2xl p-5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <h3 className="text-base font-semibold text-white">
                          Clip {String(clip.clipNumber).padStart(2, '0')} · {clip.title}
                        </h3>
                        <span className="text-xs text-slate-400">
                          {clip.durationSec}s · {clip.aspectRatio}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-800 bg-[#060B0A] p-3">
                          <p className="flex items-center gap-1.5 font-medium text-cyan-300">
                            <Camera className="h-3.5 w-3.5" />
                            <span>{vs.cameraLabel}</span>
                          </p>
                          <p className="mt-1 text-slate-200">{clip.cameraMovement}</p>
                        </div>
                        <div className="rounded-xl border border-slate-800 bg-[#060B0A] p-3">
                          <p className="flex items-center gap-1.5 font-medium text-amber-300">
                            <Sun className="h-3.5 w-3.5" />
                            <span>{vs.lightingLabel}</span>
                          </p>
                          <p className="mt-1 text-slate-200">{clip.lighting}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {platforms.map((platform) => {
                          const platKey = `clip-${clip.clipNumber}-${platform}`;
                          return (
                            <div
                              key={platform}
                              className="rounded-xl border border-slate-800 bg-[#060B0A] p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-white">
                                  {PLATFORM_META[platform].label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(platKey, clip.platformPrompts[platform])}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200"
                                >
                                  {copiedKey === platKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                                  <span>{copiedKey === platKey ? vs.copied : vs.copyPrompt}</span>
                                </button>
                              </div>
                              <p className="text-xs text-slate-300 break-words">
                                {clip.platformPrompts[platform]}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </GlassCard3D>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
