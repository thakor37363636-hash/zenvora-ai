import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Crosshair,
  Database,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  Loader2,
  Play,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { api } from '../lib/api.ts';
import type {
  ActionAgentReport,
  ActionExperienceBridgeSummary,
  ActionObservation,
  ActionStepTrace,
  ActionUiElement,
  AgentRun,
  BrowserScreenshot,
  LanguageCode,
  SupportedVisionImageMimeType,
  SystemHealth,
  VisionHealthStatus,
  VisionImageAnalysisResult,
  VisionProbeResult,
} from '../shared/types.ts';
import { GlassCard3D } from './GlassCard3D.tsx';

interface UploadedImageDraft {
  fileName: string;
  mimeType: SupportedVisionImageMimeType;
  dataUrl: string;
  base64: string;
  bytes: number;
  width?: number;
  height?: number;
}

const MAX_UPLOAD_BASE64_CHARS = 1_800_000;

function normalizeSupportedMimeType(rawType: string, fileName?: string): SupportedVisionImageMimeType | null {
  const lower = rawType.toLowerCase();
  if (lower === 'image/png') return 'image/png';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'image/jpeg';
  if (lower === 'image/webp') return 'image/webp';
  const ext = fileName?.toLowerCase() ?? '';
  if (ext.endsWith('.png')) return 'image/png';
  if (ext.endsWith('.jpg') || ext.endsWith('.jpeg')) return 'image/jpeg';
  if (ext.endsWith('.webp')) return 'image/webp';
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file from disk.'));
    reader.readAsDataURL(file);
  });
}

async function prepareUploadedImageDraft(file: File): Promise<UploadedImageDraft> {
  const mimeType = normalizeSupportedMimeType(file.type, file.name);
  if (!mimeType) {
    throw new Error('Unsupported image format. Please choose a PNG, JPEG, or WebP image.');
  }

  let dataUrl = await readFileAsDataUrl(file);
  let commaIdx = dataUrl.indexOf(',');
  let base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  let effectiveMime = mimeType;
  let effectiveBytes = file.size;

  let width: number | undefined;
  let height: number | undefined;

  const decoded = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });

  if (decoded && decoded.naturalWidth > 0 && decoded.naturalHeight > 0) {
    width = decoded.naturalWidth;
    height = decoded.naturalHeight;
  }

  // Downscale oversized images smoothly so mobile photos succeed within server payload limits
  if (base64.length > MAX_UPLOAD_BASE64_CHARS && decoded) {
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(decoded.width || 1, decoded.height || 1));
    const resizedW = Math.max(1, Math.round((decoded.width || maxDim) * scale));
    const resizedH = Math.max(1, Math.round((decoded.height || maxDim) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = resizedW;
    canvas.height = resizedH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(decoded, 0, 0, resizedW, resizedH);
      effectiveMime = mimeType === 'image/png' ? 'image/jpeg' : mimeType;
      dataUrl = canvas.toDataURL(effectiveMime, 0.86);
      commaIdx = dataUrl.indexOf(',');
      base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      effectiveBytes = Math.floor((base64.length * 3) / 4);
      width = resizedW;
      height = resizedH;
    }
  }

  if (base64.length > 2_150_000) {
    throw new Error('Image remains too large after optimization. Please choose an image under 1.5MB.');
  }

  return {
    fileName: file.name || 'uploaded-image',
    mimeType: effectiveMime,
    dataUrl,
    base64,
    bytes: effectiveBytes,
    width,
    height,
  };
}

interface VisualReviewPanelProps {
  language: LanguageCode;
  health?: SystemHealth | null;
  initialRun?: AgentRun | null;
  onMissionComplete?: () => Promise<void> | void;
}

type HydratedObservation = Omit<ActionObservation, 'screenshotDataUrl' | 'screenshotMimeType' | 'screenshotBytes'> & {
  screenshotDataUrl?: string;
  screenshotMimeType?: 'image/png' | 'image/jpeg';
  screenshotBytes?: number;
};

interface VisualReviewState {
  ok: boolean;
  executionStatus: string;
  goal: string;
  startUrl: string;
  finalUrl: string;
  finalTitle: string;
  closedLoopCycles: number;
  retriesAttempted: number;
  screenshots: BrowserScreenshot[];
  observations: HydratedObservation[];
  steps: ActionStepTrace[];
  verification: {
    passed: boolean;
    verdict: 'PASS' | 'FAIL';
    summary: string;
    failures: string[];
  };
  experienceBridge?: ActionExperienceBridgeSummary;
  improvementNotes: string[];
  persistedMemoryId?: string;
  persistedRagDocId?: string;
  failureMemoryId?: string;
  visionCapability: ActionAgentReport['visionCapability'];
}

function hydrateFromAgentRun(run: AgentRun | null | undefined): VisualReviewState | null {
  if (!run || run.agentId !== 'browser') return null;
  const structured = (run.structuredOutput ?? {}) as Record<string, unknown>;
  const rawObs = Array.isArray(structured.observations)
    ? (structured.observations as HydratedObservation[])
    : [];
  const rawSteps = Array.isArray(structured.steps)
    ? (structured.steps as ActionStepTrace[])
    : [];
  const screenshots = run.screenshots ?? [];
  if (rawObs.length === 0 && screenshots.length === 0 && rawSteps.length === 0) {
    return null;
  }

  const visionCap = (structured.visionCapability as ActionAgentReport['visionCapability'] | undefined) ?? {
    configured: false,
    attempted: false,
    succeeded: false,
  };

  return {
    ok: run.status === 'completed',
    executionStatus: String(structured.executionStatus ?? run.executionStatus ?? run.status),
    goal: run.prompt,
    startUrl: screenshots[0]?.url || '',
    finalUrl: screenshots[screenshots.length - 1]?.url || '',
    finalTitle: screenshots[screenshots.length - 1]?.title || '',
    closedLoopCycles: Number(structured.closedLoopCycles ?? rawSteps.length ?? 0),
    retriesAttempted: Number(structured.retriesAttempted ?? run.retriesAttempted ?? 0),
    screenshots,
    observations: rawObs,
    steps: rawSteps,
    verification: {
      passed: Boolean(run.verification?.passed),
      verdict: run.verification?.verdict ?? (run.status === 'completed' ? 'PASS' : 'FAIL'),
      summary: run.verification?.summary ?? '',
      failures: run.verification?.failures ?? [],
    },
    experienceBridge: structured.experienceBridge as ActionExperienceBridgeSummary | undefined,
    improvementNotes: Array.isArray(structured.improvementNotes)
      ? (structured.improvementNotes as string[])
      : [],
    persistedMemoryId:
      typeof structured.persistedMemoryId === 'string' ? structured.persistedMemoryId : undefined,
    persistedRagDocId:
      typeof structured.persistedRagDocId === 'string' ? structured.persistedRagDocId : undefined,
    failureMemoryId:
      typeof structured.failureMemoryId === 'string' ? structured.failureMemoryId : undefined,
    visionCapability: visionCap,
  };
}

function hydrateFromActionReport(report: ActionAgentReport): VisualReviewState {
  return {
    ok: report.ok,
    executionStatus: report.executionStatus,
    goal: report.goal,
    startUrl: report.startUrl,
    finalUrl: report.finalUrl,
    finalTitle: report.finalTitle,
    closedLoopCycles: report.closedLoopCycles,
    retriesAttempted: report.retriesAttempted,
    screenshots: report.screenshots,
    observations: report.observations,
    steps: report.steps,
    verification: {
      passed: report.verification.passed,
      verdict: report.verification.verdict,
      summary: report.verification.summary,
      failures: report.verification.failures,
    },
    experienceBridge: report.experienceBridge,
    improvementNotes: report.improvementNotes,
    persistedMemoryId: report.persistedMemoryId,
    persistedRagDocId: report.persistedRagDocId,
    failureMemoryId: report.failureMemoryId,
    visionCapability: report.visionCapability,
  };
}

export function VisualReviewPanel({
  language,
  health,
  initialRun,
  onMissionComplete,
}: VisualReviewPanelProps) {
  const [visionHealth, setVisionHealth] = useState<VisionHealthStatus | null>(
    health?.vision ?? null
  );
  const [probingVision, setProbingVision] = useState(false);
  const [lastProbe, setLastProbe] = useState<VisionProbeResult | null>(null);

  const [startUrl, setStartUrl] = useState('https://example.com');
  const [goal, setGoal] = useState(
    'Open https://example.com, observe screenshot, click the "Learn more" link, extract Example Domains details, and verify Documentation.'
  );
  const [allowedDomainsInput, setAllowedDomainsInput] = useState('example.com, iana.org');
  const [maxCycles, setMaxCycles] = useState(5);
  const [confirmed, setConfirmed] = useState(false);

  const [runningMission, setRunningMission] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [liveReport, setLiveReport] = useState<VisualReviewState | null>(null);

  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(true);
  const [selectedElementIndex, setSelectedElementIndex] = useState<number | null>(null);

  // Uploaded Image Real Gemini Vision Analyzer State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const [uploadedDraft, setUploadedDraft] = useState<UploadedImageDraft | null>(null);
  const [uploadPrompt, setUploadPrompt] = useState('');
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'loading' | 'success' | 'error' | 'timeout'>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<VisionImageAnalysisResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showUploadBoxes, setShowUploadBoxes] = useState(true);
  const [selectedUploadObjectId, setSelectedUploadObjectId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getVisionHealth(false)
      .then((res) => {
        if (active) setVisionHealth(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [health?.vision]);

  useEffect(() => {
    return () => {
      analyzeAbortRef.current?.abort();
    };
  }, []);

  const hydratedInitial = useMemo(() => hydrateFromAgentRun(initialRun), [initialRun]);
  const activeReview = liveReport ?? hydratedInitial;

  const frameCount = activeReview
    ? Math.max(activeReview.screenshots.length, activeReview.observations.length)
    : 0;
  const clampedFrameIndex = frameCount > 0 ? Math.min(selectedFrameIndex, frameCount - 1) : 0;
  const activeShot = activeReview?.screenshots[clampedFrameIndex];
  const activeObs = activeReview?.observations[clampedFrameIndex];
  const activeViewport = activeObs?.viewport ?? { width: 1280, height: 800 };
  const activeElements: ActionUiElement[] = activeObs?.elements ?? [];
  const selectedElement =
    selectedElementIndex !== null
      ? activeElements.find((el) => el.index === selectedElementIndex) ?? null
      : null;

  const handleTestVision = async () => {
    setProbingVision(true);
    setMissionError(null);
    try {
      const res = await api.testVisionConnection();
      setLastProbe(res);
      const nextHealth = res.visionHealth ?? res.vision;
      if (nextHealth) {
        setVisionHealth(nextHealth);
      }
    } catch (err) {
      setMissionError(err instanceof Error ? err.message : 'Vision test request failed.');
    } finally {
      setProbingVision(false);
    }
  };

  const handleSelectedFile = async (file: File | undefined | null) => {
    if (!file) return;
    analyzeAbortRef.current?.abort();
    setUploadError(null);
    setUploadResult(null);
    setSelectedUploadObjectId(null);
    setUploadStatus('idle');
    try {
      const draft = await prepareUploadedImageDraft(file);
      setUploadedDraft(draft);
    } catch (err) {
      setUploadedDraft(null);
      setUploadStatus('error');
      setUploadError(err instanceof Error ? err.message : 'Failed to prepare uploaded image.');
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleSelectedFile(file);
  };

  const handleDropImage = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    void handleSelectedFile(file);
  };

  const handleAnalyzeUploadedImage = async () => {
    if (!uploadedDraft || uploadStatus === 'loading') return;
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    setUploadStatus('loading');
    setUploadError(null);
    setSelectedUploadObjectId(null);

    try {
      const res = await api.analyzeVisionImage(
        {
          imageBase64: uploadedDraft.base64,
          mimeType: uploadedDraft.mimeType,
          fileName: uploadedDraft.fileName,
          prompt: uploadPrompt.trim() || undefined,
        },
        { signal: controller.signal }
      );

      if (res.visionHealth) {
        setVisionHealth(res.visionHealth);
      }
      setUploadResult(res);

      if (res.ok && res.succeeded && res.descriptions) {
        setUploadStatus('success');
        setUploadError(null);
        setShowUploadBoxes(true);
      } else if (res.timedOut || res.code === 'VISION_TIMEOUT' || res.httpStatus === 504) {
        setUploadStatus('timeout');
        setUploadError(
          res.error || 'Gemini Vision analysis timed out. Click Retry Analysis to try again.'
        );
      } else {
        setUploadStatus('error');
        setUploadError(res.error || 'Gemini Vision could not analyze this image.');
      }
    } catch (err) {
      setUploadStatus('error');
      setUploadError(err instanceof Error ? err.message : 'Image upload analysis failed.');
    }
  };

  const handleCancelAnalyze = () => {
    analyzeAbortRef.current?.abort();
    setUploadStatus('error');
    setUploadError('Image analysis was cancelled. Click Retry Analysis to run again.');
  };

  const handleClearUploadedImage = () => {
    analyzeAbortRef.current?.abort();
    setUploadedDraft(null);
    setUploadResult(null);
    setSelectedUploadObjectId(null);
    setUploadError(null);
    setUploadStatus('idle');
    setUploadPrompt('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRunMission = async (e: FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || runningMission) return;
    setRunningMission(true);
    setMissionError(null);
    try {
      const allowedDomains = allowedDomainsInput
        .split(/[,\n]+/)
        .map((d) => d.trim())
        .filter(Boolean);

      const res = await api.runActionAgent({
        goal: goal.trim(),
        startUrl: startUrl.trim() || undefined,
        allowedDomains: allowedDomains.length > 0 ? allowedDomains : undefined,
        confirmed,
        maxCycles,
        language,
      });

      const hydrated = hydrateFromActionReport(res.actionReport);
      setLiveReport(hydrated);
      setSelectedFrameIndex(Math.max(0, hydrated.screenshots.length - 1));
      setSelectedElementIndex(null);

      if (onMissionComplete) {
        await onMissionComplete();
      }
    } catch (err) {
      setMissionError(err instanceof Error ? err.message : 'Visual Action Agent failed.');
    } finally {
      setRunningMission(false);
    }
  };

  const isRealVisionActive = Boolean(
    activeReview?.visionCapability.succeeded || activeObs?.visionSource === 'gemini_vision'
  );

  return (
    <GlassCard3D
      tone="prism"
      glowHex="#06B6D4"
      interactive={false}
      className="rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div
        data-testid="sima2-visual-review-panel"
        className="space-y-5"
      >
        {/* Header & Honest Gemini Vision vs DOM Geometry Fallback Bar */}
        <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <ScanSearch className="h-4 w-4" />
              <span>ZENVORA-ACTION-01 · SIMA 2 VISUAL INTELLIGENCE &amp; SPATIAL REVIEW</span>
            </div>
            <h2 className="text-lg font-bold text-white font-display">
              Closed-Loop Visual Action Agent
            </h2>
            <p className="text-xs text-slate-400">
              Live Playwright PNG screenshot inspection, bounding-box &amp; coordinate grounding,
              autonomous replanning, and SQLite Experience Bridge.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              data-testid="vision-status-summary"
              className={`rounded-xl border px-3.5 py-2 text-xs ${
                visionHealth?.visionReady
                  ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                  : 'border-amber-500/45 bg-amber-950/30 text-amber-200'
              }`}
            >
              <p className="font-semibold">
                {visionHealth?.visionReady
                  ? `Real Gemini Vision Ready (${visionHealth.primaryModel})`
                  : visionHealth?.configured
                    ? `Vision Status: ${visionHealth.status}`
                    : 'Fallback Active: DOM Geometry + Playwright PNG'}
              </p>
              <p className="mt-0.5 text-[11px] opacity-85">
                {visionHealth?.visionReady
                  ? 'Multimodal screenshot analysis enabled server-side'
                  : visionHealth?.blockerReason ||
                    'Set GEMINI_API_KEY in AI Studio Settings > Secrets to enable Gemini Vision'}
              </p>
            </div>

            <button
              type="button"
              data-testid="test-vision-probe-btn"
              disabled={probingVision}
              onClick={() => void handleTestVision()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-500/45 bg-cyan-950/40 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-50 transition-colors"
            >
              {probingVision ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>{probingVision ? 'Probing Vision...' : 'Test Vision Probe'}</span>
            </button>
          </div>
        </div>

        {lastProbe && (
          <div
            data-testid="vision-probe-result"
            className={`rounded-xl border p-3 text-xs ${
              lastProbe.ok
                ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200'
                : 'border-amber-700/60 bg-amber-950/30 text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span>
                Vision Probe ({lastProbe.model}): {lastProbe.ok ? 'PASS' : lastProbe.code || 'UNAVAILABLE'}
              </span>
              <span className="tabular-nums">{lastProbe.latencyMs}ms</span>
            </div>
            <p className="mt-1 text-[11px]">
              {lastProbe.ok
                ? lastProbe.summary || 'Gemini multimodal PNG inspection responded cleanly.'
                : lastProbe.error}
            </p>
          </div>
        )}

        {/* Real Uploaded Image Gemini Vision Analyzer (Gujarati · Hindi · English) */}
        <section
          data-testid="vision-image-upload-section"
          className="rounded-xl border border-slate-800/80 bg-[#04090E] p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ImagePlus className="h-4 w-4 text-cyan-400" />
                <span>Real Image Analysis (ગુજરાતી · हिन्दी · English)</span>
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Upload any PNG, JPEG, or WebP image for server-side Gemini Vision analysis in all three languages.
              </p>
            </div>
            {uploadedDraft && (
              <button
                type="button"
                data-testid="clear-uploaded-image-btn"
                onClick={handleClearUploadedImage}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#020508] px-3 text-xs text-slate-300 hover:border-rose-500/50 hover:text-rose-200 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDropImage}
              className={`lg:col-span-5 rounded-xl border border-dashed p-4 transition-colors ${
                dragActive
                  ? 'border-cyan-400 bg-cyan-950/25'
                  : 'border-slate-700/80 bg-[#020508]'
              }`}
            >
              <input
                ref={fileInputRef}
                id="vision-image-upload-input"
                data-testid="vision-image-upload-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileInputChange}
                className="sr-only"
              />
              {uploadedDraft ? (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#050A0F]">
                    <div className="relative w-full">
                      <img
                        src={uploadedDraft.dataUrl}
                        alt={uploadedDraft.fileName}
                        data-testid="uploaded-image-preview"
                        className="block w-full h-auto select-none"
                      />
                      {showUploadBoxes &&
                        uploadStatus === 'success' &&
                        uploadResult?.spatialObjects?.map((obj, idx) => {
                          if (!obj.bbox) return null;
                          const leftPct = Math.max(0, Math.min(99, obj.bbox.x / 10));
                          const topPct = Math.max(0, Math.min(99, obj.bbox.y / 10));
                          const widthPct = Math.max(
                            1.5,
                            Math.min(100 - leftPct, obj.bbox.width / 10)
                          );
                          const heightPct = Math.max(
                            2,
                            Math.min(100 - topPct, obj.bbox.height / 10)
                          );
                          const isSelected = selectedUploadObjectId === obj.id;
                          return (
                            <button
                              key={obj.id}
                              type="button"
                              data-testid="upload-spatial-bbox"
                              title={`${obj.label} (${Math.round(obj.confidence * 100)}%) [${obj.bbox.x},${obj.bbox.y},${obj.bbox.width}x${obj.bbox.height}]`}
                              onClick={() =>
                                setSelectedUploadObjectId((prev) =>
                                  prev === obj.id ? null : obj.id
                                )
                              }
                              style={{
                                left: `${leftPct}%`,
                                top: `${topPct}%`,
                                width: `${widthPct}%`,
                                height: `${heightPct}%`,
                              }}
                              className={`absolute border-2 transition-colors text-left ${
                                isSelected
                                  ? 'border-emerald-400 bg-emerald-400/20 z-20'
                                  : obj.uncertain
                                    ? 'border-dashed border-amber-400 bg-amber-400/10 z-10'
                                    : 'border-cyan-400 bg-cyan-400/10 hover:border-emerald-300 hover:bg-emerald-400/15 z-10'
                              }`}
                            >
                              <span
                                className={`inline-block max-w-full truncate rounded-br px-1 py-0.5 text-[10px] font-semibold leading-none ${
                                  isSelected
                                    ? 'bg-emerald-500 text-slate-950'
                                    : obj.uncertain
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-cyan-500 text-slate-950'
                                }`}
                              >
                                #{idx + 1} {obj.label}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span className="truncate font-medium min-w-0">{uploadedDraft.fileName}</span>
                    <span className="shrink-0 font-mono text-slate-400 tabular-nums">
                      {uploadedDraft.mimeType.replace('image/', '').toUpperCase()} ·{' '}
                      {(uploadResult?.imageDimensions ?? (uploadedDraft.width && uploadedDraft.height ? { width: uploadedDraft.width, height: uploadedDraft.height } : null))
                        ? `${(uploadResult?.imageDimensions?.width ?? uploadedDraft.width)}x${(uploadResult?.imageDimensions?.height ?? uploadedDraft.height)}px · `
                        : ''}
                      {Math.max(1, Math.round(uploadedDraft.bytes / 1024))} KB
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label
                      htmlFor="vision-image-upload-input"
                      className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-[#050A0E] px-3 text-xs font-medium text-slate-200 hover:border-cyan-400/60 transition-colors"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Replace Image</span>
                    </label>
                    {uploadStatus === 'success' &&
                      (uploadResult?.spatialObjects?.some((o) => Boolean(o.bbox)) ?? false) && (
                        <button
                          type="button"
                          data-testid="toggle-upload-bboxes-btn"
                          onClick={() => setShowUploadBoxes((prev) => !prev)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050A0E] px-3 text-xs font-medium text-slate-200 hover:border-cyan-400/60"
                        >
                          {showUploadBoxes ? (
                            <Eye className="h-3.5 w-3.5 text-cyan-300" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          <span>{showUploadBoxes ? 'Boxes ON' : 'Boxes OFF'}</span>
                        </button>
                      )}
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="vision-image-upload-input"
                  className="flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 text-center"
                >
                  <ImagePlus className="h-7 w-7 text-cyan-400" />
                  <span className="text-xs font-semibold text-white">
                    Choose or drop PNG, JPEG, or WebP image
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Sent securely to /api/vision/analyze (server-side GEMINI_API_KEY only)
                  </span>
                </label>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 lg:col-span-7 min-w-0">
              <div className="space-y-2">
                <label
                  htmlFor="vision-upload-prompt-input"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Optional Focus / Question (English, ગુજરાતી, or हिन्दी)
                </label>
                <input
                  id="vision-upload-prompt-input"
                  data-testid="vision-upload-prompt-input"
                  type="text"
                  value={uploadPrompt}
                  onChange={(e) => setUploadPrompt(e.target.value)}
                  placeholder="e.g. Read visible text, UI controls, colors, and main objects..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-[#020508] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="analyze-uploaded-image-btn"
                  disabled={!uploadedDraft || uploadStatus === 'loading'}
                  onClick={() => void handleAnalyzeUploadedImage()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
                >
                  {uploadStatus === 'loading' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>
                    {uploadStatus === 'loading'
                      ? 'Analyzing Image...'
                      : 'Analyze Image (GU · HI · EN)'}
                  </span>
                </button>

                {uploadStatus === 'loading' && (
                  <button
                    type="button"
                    data-testid="cancel-uploaded-image-btn"
                    onClick={handleCancelAnalyze}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#020508] px-3.5 text-xs font-medium text-slate-200 hover:border-rose-500/50 hover:text-rose-200 transition-colors"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Cancel</span>
                  </button>
                )}

                {uploadedDraft &&
                  (uploadStatus === 'error' || uploadStatus === 'timeout' || uploadStatus === 'success') && (
                    <button
                      type="button"
                      data-testid="retry-uploaded-image-btn"
                      onClick={() => void handleAnalyzeUploadedImage()}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-950/35 px-3.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 transition-colors"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retry Analysis</span>
                    </button>
                  )}
              </div>

              {uploadStatus === 'loading' && (
                <div
                  data-testid="vision-upload-loading"
                  className="flex items-center gap-2.5 rounded-xl border border-cyan-700/50 bg-cyan-950/30 p-3 text-xs text-cyan-200"
                >
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>
                    Analyzing uploaded image with server-side Gemini Vision for Gujarati, Hindi, and English descriptions...
                  </span>
                </div>
              )}

              {uploadStatus === 'timeout' && uploadError && (
                <div
                  role="alert"
                  data-testid="vision-upload-timeout"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-700/60 bg-amber-950/35 p-3 text-xs text-amber-200"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold">
                      Vision Analysis Timed Out ({uploadResult?.code || 'VISION_TIMEOUT'})
                    </p>
                    <p className="break-words">{uploadError}</p>
                  </div>
                </div>
              )}

              {uploadStatus === 'error' && uploadError && (
                <div
                  role="alert"
                  data-testid="vision-upload-error"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/35 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold">
                      Vision Analysis Failed{uploadResult?.code ? ` (${uploadResult.code})` : ''}
                    </p>
                    <p className="break-words">{uploadError}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {uploadStatus === 'success' && uploadResult?.descriptions && (
            <div data-testid="vision-upload-results" className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Gemini Vision Spatial Analysis Verified ({uploadResult.model})
                    {uploadResult.retriesAttempted > 0
                      ? ` · Fallback Retry (${uploadResult.retriesAttempted})`
                      : ''}
                  </span>
                </span>
                <span
                  data-testid="vision-image-dimensions"
                  className="font-mono text-slate-300 tabular-nums"
                >
                  {uploadResult.imageDimensions
                    ? `${uploadResult.imageDimensions.width}x${uploadResult.imageDimensions.height}px · `
                    : ''}
                  {uploadResult.latencyMs}ms · {Math.max(1, Math.round(uploadResult.imageBytes / 1024))} KB
                </span>
              </div>

              {/* Spatial Understanding: Normalized 0-1000 Object Coordinates & Relative Positions */}
              {((uploadResult.spatialObjects && uploadResult.spatialObjects.length > 0) ||
                (uploadResult.spatialRelations && uploadResult.spatialRelations.length > 0) ||
                uploadResult.spatialUncertaintyNote) && (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 text-xs">
                  <div
                    data-testid="vision-spatial-objects"
                    className="rounded-xl border border-cyan-800/45 bg-[#02050A] p-3.5 space-y-2 lg:col-span-6 min-w-0"
                  >
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                      <Crosshair className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Detected Objects &amp; Normalized Boxes (0–1000):{' '}
                        {uploadResult.spatialObjects?.length ?? 0}
                      </span>
                    </p>
                    {uploadResult.spatialObjects && uploadResult.spatialObjects.length > 0 ? (
                      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                        {uploadResult.spatialObjects.map((obj, idx) => {
                          const isSelected = selectedUploadObjectId === obj.id;
                          return (
                            <button
                              key={obj.id}
                              type="button"
                              onClick={() =>
                                setSelectedUploadObjectId((prev) =>
                                  prev === obj.id ? null : obj.id
                                )
                              }
                              className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                                isSelected
                                  ? 'border-emerald-400/75 bg-emerald-950/35 text-white'
                                  : 'border-slate-800 bg-[#050B12] text-slate-200 hover:border-cyan-500/45'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="truncate font-semibold min-w-0">
                                  #{idx + 1} {obj.label}
                                  {obj.uncertain ? ' (uncertain)' : ''}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-cyan-300 tabular-nums">
                                  {Math.round(obj.confidence * 100)}%
                                </span>
                              </div>
                              <p className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums break-words">
                                {obj.bbox
                                  ? `bbox(0–1000): x=${obj.bbox.x}, y=${obj.bbox.y}, w=${obj.bbox.width}, h=${obj.bbox.height}`
                                  : 'bbox omitted (location uncertain)'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        No confident bounding boxes could be isolated without guessing.
                      </p>
                    )}
                  </div>

                  <div
                    data-testid="vision-spatial-relations"
                    className="rounded-xl border border-emerald-800/45 bg-[#02050A] p-3.5 space-y-2 lg:col-span-6 min-w-0"
                  >
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                      <ScanSearch className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Relative Spatial Positions ({uploadResult.spatialRelations?.length ?? 0})
                      </span>
                    </p>
                    {uploadResult.spatialRelations && uploadResult.spatialRelations.length > 0 ? (
                      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                        {uploadResult.spatialRelations.map((rel, idx) => (
                          <div
                            key={`${rel.subjectId}-${rel.relation}-${rel.targetId}-${idx}`}
                            className="rounded-lg border border-slate-800 bg-[#050B12] px-2.5 py-2 text-[11px] space-y-0.5"
                          >
                            <p className="font-medium text-slate-100 break-words">
                              <span>{rel.subjectLabel}</span>{' '}
                              <span className="rounded bg-emerald-950/70 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                                {rel.relation}
                              </span>{' '}
                              <span>{rel.targetLabel}</span>
                            </p>
                            <p className="text-[10px] text-slate-400 break-words">{rel.evidence}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        No multi-object relative positions required for this scene.
                      </p>
                    )}
                  </div>

                  {uploadResult.spatialUncertaintyNote && (
                    <div
                      data-testid="vision-spatial-uncertainty"
                      className="lg:col-span-12 flex items-start gap-2 rounded-xl border border-amber-700/50 bg-amber-950/25 p-3 text-[11px] text-amber-200"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="break-words">{uploadResult.spatialUncertaintyNote}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div
                  data-testid="vision-desc-gujarati"
                  className="rounded-xl border border-cyan-800/50 bg-[#02060B] p-3.5 space-y-1.5 min-w-0"
                >
                  <p className="text-[11px] font-semibold text-cyan-300">ગુજરાતી વર્ણન (Gujarati)</p>
                  <p className="text-xs leading-relaxed text-slate-100 break-words">
                    {uploadResult.descriptions.gujarati}
                  </p>
                </div>

                <div
                  data-testid="vision-desc-hindi"
                  className="rounded-xl border border-emerald-800/50 bg-[#02060B] p-3.5 space-y-1.5 min-w-0"
                >
                  <p className="text-[11px] font-semibold text-emerald-300">हिन्दी विवरण (Hindi)</p>
                  <p className="text-xs leading-relaxed text-slate-100 break-words">
                    {uploadResult.descriptions.hindi}
                  </p>
                </div>

                <div
                  data-testid="vision-desc-english"
                  className="rounded-xl border border-sky-800/50 bg-[#02060B] p-3.5 space-y-1.5 min-w-0"
                >
                  <p className="text-[11px] font-semibold text-sky-300">English Description</p>
                  <p className="text-xs leading-relaxed text-slate-100 break-words">
                    {uploadResult.descriptions.english}
                  </p>
                </div>
              </div>

              {((uploadResult.detectedElements && uploadResult.detectedElements.length > 0) ||
                uploadResult.visibleText) && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  {uploadResult.detectedElements && uploadResult.detectedElements.length > 0 && (
                    <div className="rounded-xl border border-slate-800 bg-[#020508] p-3 space-y-1.5 min-w-0">
                      <p className="text-[11px] font-semibold text-slate-300">
                        Detected Visual Elements ({uploadResult.detectedElements.length})
                      </p>
                      <p className="text-[11px] text-slate-200 break-words">
                        {uploadResult.detectedElements.join(' · ')}
                      </p>
                    </div>
                  )}
                  {uploadResult.visibleText && (
                    <div className="rounded-xl border border-slate-800 bg-[#020508] p-3 space-y-1.5 min-w-0">
                      <p className="text-[11px] font-semibold text-slate-300">Visible Text Read</p>
                      <p className="font-mono text-[11px] text-slate-200 break-words">
                        {uploadResult.visibleText}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Interactive Mission Runner Form */}
        <form onSubmit={handleRunMission} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800/80 bg-[#04090E] p-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            <label htmlFor="sima-start-url" className="block text-[11px] font-medium text-slate-300">
              Start URL (Public HTTPS)
            </label>
            <input
              id="sima-start-url"
              type="url"
              value={startUrl}
              onChange={(e) => setStartUrl(e.target.value)}
              placeholder="https://example.com"
              className="min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-[#020508] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="space-y-2 lg:col-span-4">
            <label htmlFor="sima-allowed-domains" className="block text-[11px] font-medium text-slate-300">
              Allowed Domains (Optional)
            </label>
            <input
              id="sima-allowed-domains"
              type="text"
              value={allowedDomainsInput}
              onChange={(e) => setAllowedDomainsInput(e.target.value)}
              placeholder="example.com, iana.org"
              className="min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-[#020508] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="space-y-2 lg:col-span-3">
            <label htmlFor="sima-max-cycles" className="block text-[11px] font-medium text-slate-300">
              Max Closed-Loop Cycles
            </label>
            <select
              id="sima-max-cycles"
              value={maxCycles}
              onChange={(e) => setMaxCycles(Number(e.target.value))}
              className="min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-[#020508] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
            >
              {[2, 3, 4, 5, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n} cycles
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 lg:col-span-12">
            <label htmlFor="sima-goal-input" className="block text-[11px] font-medium text-slate-300">
              Visual Action Goal (Natural Language)
            </label>
            <textarea
              id="sima-goal-input"
              rows={2}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe the target UI element, click/navigation step, extraction, and verification criteria..."
              className="w-full rounded-xl border border-slate-700/80 bg-[#020508] p-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-12">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-[#020508] accent-cyan-500"
              />
              <span>Confirm consequential form/button mutations cleanly</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStartUrl('https://example.com');
                  setAllowedDomainsInput('example.com, iana.org');
                  setGoal(
                    'Open https://example.com, observe screenshot, click the "Learn more" link, extract Example Domains details, and verify Documentation.'
                  );
                }}
                className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#050A0E] px-4 text-xs font-medium text-slate-300 hover:border-cyan-500/50 hover:text-white transition-colors"
              >
                Load Example
              </button>
              <button
                type="submit"
                data-testid="run-action-agent-btn"
                disabled={!goal.trim() || runningMission}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-cyan-600 px-5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
              >
                {runningMission ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>{runningMission ? 'Executing Visual Loop...' : 'Run Visual Action Agent'}</span>
              </button>
            </div>
          </div>
        </form>

        {missionError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 p-3.5 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{missionError}</span>
          </div>
        )}

        {/* Active / Hydrated Visual Review Results */}
        {activeReview ? (
          <div className="space-y-5" data-testid="visual-review-results">
            {/* Mode Distinction & Telemetry Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3">
                <p className="text-[11px] text-slate-400">Verification Verdict</p>
                <p
                  className={`mt-1 flex items-center gap-1.5 font-semibold ${
                    activeReview.verification.passed ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {activeReview.verification.passed ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  <span>
                    {activeReview.verification.verdict} · {activeReview.executionStatus}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3">
                <p className="text-[11px] text-slate-400">Visual Analysis Engine</p>
                <p
                  data-testid="visual-engine-mode"
                  className={`mt-1 flex items-center gap-1.5 font-semibold ${
                    isRealVisionActive ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {isRealVisionActive
                      ? `Real Gemini Vision (${activeReview.visionCapability.model || 'gemini'})`
                      : 'DOM Geometry + Playwright Fallback'}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3">
                <p className="text-[11px] text-slate-400">Closed-Loop Telemetry</p>
                <p className="mt-1 font-semibold text-white tabular-nums">
                  {activeReview.closedLoopCycles} cycle(s) · {activeReview.screenshots.length} PNG(s) ·{' '}
                  {activeReview.retriesAttempted} retry
                </p>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3">
                <p className="text-[11px] text-slate-400">SQLite Experience Bridge</p>
                <p className="mt-1 flex items-center gap-1.5 font-semibold text-sky-300 tabular-nums">
                  <Database className="h-4 w-4 shrink-0" />
                  <span>
                    Recalled: {activeReview.experienceBridge?.recalledCount ?? 0}
                    {activeReview.persistedMemoryId ? ' · Saved' : ''}
                  </span>
                </p>
              </div>
            </div>

            {/* Screenshot + Spatial Bounding Boxes Grid */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from({ length: frameCount }).map((_, idx) => {
                      const obs = activeReview.observations[idx];
                      const active = idx === clampedFrameIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setSelectedFrameIndex(idx);
                            setSelectedElementIndex(null);
                          }}
                          className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition-colors tabular-nums ${
                            active
                              ? 'border-cyan-400 bg-cyan-950/50 text-white'
                              : 'border-slate-800 bg-[#03070C] text-slate-400 hover:text-white'
                          }`}
                        >
                          #{idx} {obs?.phase ? obs.phase.replace('_', ' ') : 'frame'}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-testid="toggle-bboxes-btn"
                    onClick={() => setShowBoundingBoxes((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#03070C] px-3 text-xs font-medium text-slate-200 hover:border-cyan-400/60"
                  >
                    {showBoundingBoxes ? (
                      <Eye className="h-3.5 w-3.5 text-cyan-300" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>{showBoundingBoxes ? 'Bounding Boxes: ON' : 'Bounding Boxes: OFF'}</span>
                  </button>
                </div>

                {activeShot ? (
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#020508]">
                    <div className="relative w-full">
                      <img
                        src={activeShot.dataUrl}
                        alt={activeShot.title || 'Playwright screenshot'}
                        className="block w-full h-auto select-none"
                      />
                      {showBoundingBoxes &&
                        activeElements.map((el) => {
                          if (!el.bbox || el.bbox.width <= 0 || el.bbox.height <= 0) return null;
                          const leftPct = Math.max(0, Math.min(99, (el.bbox.x / activeViewport.width) * 100));
                          const topPct = Math.max(0, Math.min(99, (el.bbox.y / activeViewport.height) * 100));
                          const widthPct = Math.max(1.5, Math.min(100 - leftPct, (el.bbox.width / activeViewport.width) * 100));
                          const heightPct = Math.max(2, Math.min(100 - topPct, (el.bbox.height / activeViewport.height) * 100));
                          const isSelected = selectedElement?.index === el.index;
                          return (
                            <button
                              key={el.index}
                              type="button"
                              title={`#${el.index} ${el.tag} (${el.bbox.centerX}, ${el.bbox.centerY}) ${el.text}`}
                              onClick={() => setSelectedElementIndex(el.index)}
                              style={{
                                left: `${leftPct}%`,
                                top: `${topPct}%`,
                                width: `${widthPct}%`,
                                height: `${heightPct}%`,
                              }}
                              className={`absolute border transition-colors ${
                                isSelected
                                  ? 'border-2 border-emerald-400 bg-emerald-400/20 z-20'
                                  : 'border-cyan-400/80 bg-cyan-400/10 hover:border-emerald-300 hover:bg-emerald-400/15 z-10'
                              }`}
                            >
                              <span className="sr-only">{el.text}</span>
                            </button>
                          );
                        })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#050B11] px-3 py-2 text-[11px] text-slate-300">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Globe className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        <span className="truncate">{activeShot.url}</span>
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {activeViewport.width}x{activeViewport.height} ·{' '}
                        {activeObs?.visionSource === 'gemini_vision'
                          ? 'Real Gemini Vision'
                          : 'DOM Geometry Fallback'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-800 bg-[#03070C] p-6 text-xs text-slate-400">
                    No PNG screenshot captured for this cycle.
                  </div>
                )}

                {activeObs?.spatialSummary && (
                  <p className="text-[11px] text-slate-400">{activeObs.spatialSummary}</p>
                )}
              </div>

              {/* Right Column: Spatial Element Grounding & OCR Text Blocks */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3.5 text-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-white">
                      <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Detected UI Elements &amp; Coordinates ({activeElements.length})</span>
                    </span>
                  </div>

                  {selectedElement && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-2.5 text-[11px] space-y-1">
                      <p className="font-semibold text-emerald-200">
                        Selected #{selectedElement.index}: &lt;{selectedElement.tag}&gt;{' '}
                        {selectedElement.text}
                      </p>
                      <p className="font-mono text-slate-300 break-all">
                        selector: {selectedElement.selector}
                      </p>
                      <p className="text-slate-300 tabular-nums">
                        center: ({selectedElement.bbox?.centerX ?? 0}, {selectedElement.bbox?.centerY ?? 0}) ·
                        zone: {selectedElement.spatialZone ?? 'main_content'}
                        {selectedElement.nearLabel ? ` · near "${selectedElement.nearLabel}"` : ''}
                      </p>
                    </div>
                  )}

                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {activeElements.length === 0 ? (
                      <p className="text-slate-500">No interactive bounding boxes recorded on this frame.</p>
                    ) : (
                      activeElements.map((el) => {
                        const isSel = selectedElement?.index === el.index;
                        return (
                          <button
                            key={el.index}
                            type="button"
                            onClick={() => setSelectedElementIndex(el.index)}
                            className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                              isSel
                                ? 'border-emerald-400/70 bg-emerald-950/35 text-white'
                                : 'border-slate-800/80 bg-[#050A10] text-slate-300 hover:border-cyan-500/45'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate font-medium">
                                #{el.index} [{el.tag}] {el.text}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-cyan-300 tabular-nums">
                                ({el.bbox?.centerX ?? 0},{el.bbox?.centerY ?? 0})
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[10px] text-slate-400">
                              {el.spatialZone ?? 'main_content'} · {el.selector}
                              {el.nearLabel ? ` · near "${el.nearLabel}"` : ''}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-3.5 text-xs space-y-2">
                  <p className="font-semibold text-white">
                    Extracted Visible Text / OCR Regions ({activeObs?.ocrTextBlocks?.length ?? 0})
                  </p>
                  {activeObs?.ocrTextBlocks && activeObs.ocrTextBlocks.length > 0 ? (
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1 text-[11px]">
                      {activeObs.ocrTextBlocks.map((blk, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 border-t border-slate-800/60 pt-1 first:border-t-0 first:pt-0"
                        >
                          <span className="text-slate-200">{blk.text}</span>
                          <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                            {blk.zone} · y={blk.y}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      {activeObs?.visibleTextExcerpt?.slice(0, 320) || 'No text excerpt captured.'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Closed-Loop Execution Trace & Replanning Timeline */}
            <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-4 text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-white">
                  Closed-Loop Action &amp; Replanning Trace ({activeReview.steps.length})
                </p>
                {activeReview.persistedMemoryId && (
                  <span className="font-mono text-[11px] text-emerald-300">
                    SQLite Memory: {activeReview.persistedMemoryId}
                    {activeReview.persistedRagDocId ? ` · RAG: ${activeReview.persistedRagDocId}` : ''}
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {activeReview.steps.map((step) => (
                  <div
                    key={step.cycleNumber}
                    className="rounded-lg border border-slate-800/80 bg-[#050A10] p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-200">
                        Cycle {step.cycleNumber}: {step.plannedAction.type}{' '}
                        <span className="font-mono text-slate-300">
                          {step.plannedAction.selector || step.plannedAction.target || ''}
                        </span>
                        {typeof step.plannedAction.x === 'number' &&
                          typeof step.plannedAction.y === 'number' && (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                              @({step.plannedAction.x},{step.plannedAction.y})
                            </span>
                          )}
                      </span>
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          step.status === 'completed'
                            ? 'text-emerald-300'
                            : step.status === 'recovered'
                              ? 'text-sky-300'
                              : step.status === 'waiting_for_approval'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                        }`}
                      >
                        {step.status} · {step.durationMs}ms
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Stages: {step.stagesExecuted.join(' → ')} · Diff: {step.domDiffSummary}
                    </p>
                    {step.replanned && step.replanReason && (
                      <p className="text-[11px] text-amber-300">
                        Autonomous Replan: {step.replanReason}
                      </p>
                    )}
                    {step.recoveryNote && (
                      <p className="text-[11px] text-sky-300">Recovery: {step.recoveryNote}</p>
                    )}
                    {step.error && (
                      <p className="text-[11px] text-rose-300">Error: {step.error}</p>
                    )}
                  </div>
                ))}
              </div>

              <div
                className={`rounded-lg border p-3 ${
                  activeReview.verification.passed
                    ? 'border-emerald-700/50 bg-emerald-950/25 text-emerald-100'
                    : 'border-rose-700/50 bg-rose-950/25 text-rose-100'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Final Verification ({activeReview.verification.verdict}):{' '}
                    {activeReview.verification.summary}
                  </span>
                </div>
                {activeReview.experienceBridge && activeReview.experienceBridge.notes.length > 0 && (
                  <p className="mt-1.5 text-[11px] text-sky-200">
                    Experience Bridge: {activeReview.experienceBridge.notes.join(' | ')}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800/80 bg-[#03070C] p-5 text-xs text-slate-400">
            Enter a public target URL and visual goal above, then click{' '}
            <span className="font-semibold text-white">Run Visual Action Agent</span> to inspect real
            Playwright screenshots, interactive bounding boxes, coordinates, and closed-loop
            verification traces.
          </div>
        )}
      </div>
    </GlassCard3D>
  );
}
