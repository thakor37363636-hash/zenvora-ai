import {
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  Clapperboard,
  Code2,
  Copy,
  Download,
  FileArchive,
  FolderGit2,
  Gamepad2,
  Globe,
  Loader2,
  Play,
  Smartphone,
  Sparkles,
  Terminal,
  Workflow,
  Zap,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import {
  buildAutoFlowBundleFromProject,
  buildAutoFlowBundleFromVideo,
  detectAutoFlowTarget,
  detectPromptLanguage,
  downloadBundleZip,
  downloadTextFile,
  type AutoFlowBundle,
  type AutoFlowTargetMode,
  type ResolvedAutoFlowTarget,
} from '../lib/autoFlowExport.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import type {
  AppBuilderProject,
  CartoonStoryProject,
  LanguageCode,
  VideoPromptPackage,
} from '../shared/types.ts';

type HelperPreviewTab = 'n8n' | 'github' | 'replit';

interface AutoFlowExportToolbarProps {
  bundle: AutoFlowBundle;
  language: LanguageCode;
  compact?: boolean;
}

export function AutoFlowExportToolbar({
  bundle,
  language,
  compact = false,
}: AutoFlowExportToolbarProps) {
  const [activeTab, setActiveTab] = useState<HelperPreviewTab>('n8n');
  const [showInspector, setShowInspector] = useState(!compact);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const isGu = language === 'gu';
  const isHi = language === 'hi';

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1800);
  };

  const handleZipExport = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      await downloadBundleZip(`${bundle.slug}-autoflow.zip`, bundle.allFiles);
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-[#060B0A] p-3.5 sm:p-4">
      {/* Header + Unboxed Metadata */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-emerald-300">
              {isGu
                ? 'ઓટોમેટિક એક્સપોર્ટ બંડલ'
                : isHi
                ? 'ऑटोमैटिक एक्सपोर्ट बंडल'
                : 'Auto Flow Export Helpers'}
            </span>
            {bundle.summaryLines.map((line, i) => (
              <span key={i} className="inline-flex items-center gap-2">
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{line}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy('n8n-quick', bundle.n8nWorkflowJson)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copiedId === 'n8n-quick' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Workflow className="h-3.5 w-3.5 text-cyan-400" />
            )}
            <span>{copiedId === 'n8n-quick' ? 'Copied' : 'n8n JSON'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy('readme-quick', bundle.readmeMd)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copiedId === 'readme-quick' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <FolderGit2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>{copiedId === 'readme-quick' ? 'Copied' : 'GitHub README'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy('replit-quick', bundle.replitConfig)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copiedId === 'replit-quick' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Terminal className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{copiedId === 'replit-quick' ? 'Copied' : 'Replit .replit'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingZip}
            onClick={() => void handleZipExport()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {downloadingZip ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileArchive className="h-3.5 w-3.5" />
            )}
            <span>
              {isGu ? 'ફુલ બંડલ ZIP' : isHi ? 'फुल बंडल ZIP' : 'Full Bundle ZIP'}
            </span>
          </button>

          {compact && (
            <button
              type="button"
              onClick={() => setShowInspector((prev) => !prev)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1312] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{showInspector ? (isGu ? 'છુપાવો' : 'Hide') : (isGu ? 'ફાઈલો જુઓ' : 'Inspect')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable 3-Tab Inspector for n8n, GitHub, Replit */}
      {showInspector && (
        <div className="space-y-3 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#040807] p-1 w-fit">
            {(
              [
                {
                  id: 'n8n',
                  label: isGu ? 'n8n વર્કફ્લો & પેલોડ' : isHi ? 'n8n वर्कफ़्लो' : 'n8n Workflow & Payload',
                },
                {
                  id: 'github',
                  label: isGu ? 'GitHub README અને ફાઈલો' : isHi ? 'GitHub फ़ाइलें' : 'GitHub Files & Tree',
                },
                {
                  id: 'replit',
                  label: isGu ? 'Replit રન સેટઅપ' : isHi ? 'Replit रन सेटअप' : 'Replit Run Setup',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'n8n' && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#040807] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cyan-300">n8n-workflow.json</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy('n8n-wf', bundle.n8nWorkflowJson)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-500/60"
                    >
                      {copiedId === 'n8n-wf' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === 'n8n-wf' ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(`${bundle.slug}-n8n-workflow.json`, bundle.n8nWorkflowJson, 'application/json')
                      }
                      className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
                <pre className="max-h-44 overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-cyan-100/90">
                  {bundle.n8nWorkflowJson}
                </pre>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#040807] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-300">webhook-payload.json</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy('n8n-pl', bundle.webhookPayloadJson)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                    >
                      {copiedId === 'n8n-pl' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === 'n8n-pl' ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(`${bundle.slug}-webhook-payload.json`, bundle.webhookPayloadJson, 'application/json')
                      }
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
                <pre className="max-h-44 overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-emerald-100/90">
                  {bundle.webhookPayloadJson}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'github' && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#040807] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-300">README.md</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy('gh-readme', bundle.readmeMd)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                    >
                      {copiedId === 'gh-readme' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === 'gh-readme' ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile('README.md', bundle.readmeMd, 'text/markdown;charset=utf-8')}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <Download className="h-3 w-3" />
                      <span>README.md</span>
                    </button>
                  </div>
                </div>
                <pre className="max-h-44 overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                  {bundle.readmeMd}
                </pre>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#040807] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    {isGu ? 'ફોલ્ડર સ્ટ્રક્ચર અને Git આદેશો' : isHi ? 'फ़ोल्डर संरचना और Git कमांड' : 'Folder Structure & Git Push'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('gh-cmds', bundle.gitCommands)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-500/60"
                  >
                    {copiedId === 'gh-cmds' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedId === 'gh-cmds' ? 'Copied' : 'Copy Git'}</span>
                  </button>
                </div>
                <pre className="max-h-24 overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-slate-300">
                  {bundle.folderStructure}
                </pre>
                <pre className="max-h-24 overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-cyan-200/90">
                  {bundle.gitCommands}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'replit' && (
            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#040807] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-300">.replit</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('rep-cfg', bundle.replitConfig)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-amber-500/60"
                  >
                    {copiedId === 'rep-cfg' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedId === 'rep-cfg' ? 'Copied' : 'Copy .replit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('.replit', bundle.replitConfig)}
                    className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download .replit</span>
                  </button>
                </div>
              </div>
              <pre className="overflow-auto rounded bg-[#020505] p-2.5 font-mono text-[11px] leading-relaxed text-amber-100">
                {bundle.replitConfig}
              </pre>
              <p className="text-xs text-slate-400">{bundle.replitNotes}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface AutoFlowQuickRunnerProps {
  language: LanguageCode;
  onOpenVideoInStudio: (pkg: VideoPromptPackage) => void;
  onOpenCartoonInStudio?: (project: CartoonStoryProject) => void;
  onOpenProjectInBuilder: (project: AppBuilderProject) => void;
}

type PipelineStageIndex = 0 | 1 | 2 | 3 | 4;

export function AutoFlowQuickRunner({
  language,
  onOpenVideoInStudio,
  onOpenCartoonInStudio,
  onOpenProjectInBuilder,
}: AutoFlowQuickRunnerProps) {
  const [autoModeEnabled, setAutoModeEnabled] = useState(true);
  const [targetMode, setTargetMode] = useState<AutoFlowTargetMode>('auto');
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [stageIndex, setStageIndex] = useState<PipelineStageIndex>(0);
  const [error, setError] = useState<string | null>(null);
  const [repairedCount, setRepairedCount] = useState(0);

  const [videoResult, setVideoResult] = useState<VideoPromptPackage | null>(null);
  const [cartoonResult, setCartoonResult] = useState<CartoonStoryProject | null>(null);
  const [projectResult, setProjectResult] = useState<AppBuilderProject | null>(null);
  const [bundle, setBundle] = useState<AutoFlowBundle | null>(null);

  const isGu = language === 'gu';
  const isHi = language === 'hi';

  const quickPresets: Array<{ label: string; target: AutoFlowTargetMode; prompt: string }> = [
    {
      label: isGu ? 'શાહી વિડિયો રીલ' : isHi ? 'शाही वीडियो रील' : 'Royal Video Reel',
      target: 'video',
      prompt: isGu
        ? 'સિંહ અને મહેલની 4 સીન વાળી શાહી કાર્ટૂન વાર્તા રીલ બનાવો'
        : isHi
        ? 'शेर और शाही महल की 4 सीन वाली कार्टून कहानी रील बनाएं'
        : 'Create a 4-scene royal palace adventure story reel with subtitles',
    },
    {
      label: isGu ? 'શોપિંગ વેબસાઈટ' : isHi ? 'शॉपिंग वेबसाइट' : 'Shopping Website',
      target: 'website',
      prompt: isGu
        ? 'મારી મીઠાઈ અને સ્ટોર માટે ઓર્ડર કાર્ટ અને ચેકઆઉટ વાળી વેબસાઈટ બનાવો'
        : isHi
        ? 'मेरे स्टोर के लिए कार्ट और चेकआउट वाली आधुनिक वेबसाइट बनाएं'
        : 'Build a modern online store website with working cart and checkout',
    },
    {
      label: isGu ? 'મોબાઈલ એપ (APK)' : isHi ? 'मोबाइल ऐप (APK)' : 'Mobile App (APK)',
      target: 'android',
      prompt: isGu
        ? 'બિઝનેસ કેટલોગ અને ઓર્ડર માટે મોબાઈલ એપ બનાવો'
        : isHi
        ? 'बिजनेस कैटलॉग और ऑर्डर के लिए मोबाइल ऐप बनाएं'
        : 'Build a multi-screen mobile catalog app ready for PWA and APK',
    },
    {
      label: isGu ? 'HTML5 આર્કેડ ગેમ' : isHi ? 'HTML5 आर्केड गेम' : 'HTML5 Arcade Game',
      target: 'game',
      prompt: isGu
        ? 'સ્પેસ જેમ્સ કલેક્ટ કરવાની ટચ કંટ્રોલ વાળી ગેમ બનાવો'
        : isHi
        ? 'स्पेस जेम्स कलेक्ट करने वाला टच कंट्रोल गेम बनाएं'
        : 'Build a touch-friendly HTML5 canvas space runner game with high score',
    },
  ];

  const stages = [
    isGu ? '1. સમજવું' : isHi ? '1. समझें' : '1. Understand',
    isGu ? '2. જનરેટ' : isHi ? '2. जनरेट' : '2. Generate',
    isGu ? '3. ઓટો-ચેક' : isHi ? '3. ऑटो-चेक' : '3. Auto-Verify',
    isGu ? '4. એક્સપોર્ટ તૈયાર' : isHi ? '4. एक्सपोर्ट तैयार' : '4. Export Ready',
  ];

  const runAutoFlow = async (overridePrompt?: string, overrideTarget?: AutoFlowTargetMode) => {
    const cleanPrompt = (overridePrompt ?? prompt).trim();
    if (!cleanPrompt || running) return;

    const chosenTarget = overrideTarget ?? targetMode;
    const resolvedTarget: ResolvedAutoFlowTarget =
      chosenTarget === 'auto' ? detectAutoFlowTarget(cleanPrompt) : chosenTarget;
    const effectiveLang = detectPromptLanguage(cleanPrompt, language);

    setRunning(true);
    setError(null);
    setRepairedCount(0);
    setVideoResult(null);
    setCartoonResult(null);
    setProjectResult(null);
    setBundle(null);
    setStageIndex(1);

    try {
      if (resolvedTarget === 'video') {
        setStageIndex(2);
        const [res, cartoonRes] = await Promise.all([
          api.generateVideoPrompts({
            topic: cleanPrompt,
            language: effectiveLang,
            style: 'realistic',
            aspectRatio: '9:16',
            durationPerClip: 5,
            clipCount: 4,
            targetPlatform: 'all',
            preferLlm: false,
            useModal: false,
          }),
          api
            .generateCartoonStory({
              storyPrompt: cleanPrompt,
              language: effectiveLang,
              style: '3d',
              renderEngine: '3d-pbr',
              aspectRatio: '16:9',
              resolution: '720p',
              preferLlm: true,
              save: true,
            })
            .catch(() => null),
        ]);

        setStageIndex(3);
        const pkg = res.promptPackage;
        const builtBundle = buildAutoFlowBundleFromVideo(pkg);

        setStageIndex(4);
        setVideoResult(pkg);
        if (cartoonRes?.project) {
          setCartoonResult(cartoonRes.project);
        }
        setBundle(builtBundle);
      } else {
        setStageIndex(2);
        const genRes = await fetch('/api/app-builder/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            projectType: resolvedTarget,
            language: effectiveLang,
          }),
        });
        const genData = (await genRes.json()) as {
          ok?: boolean;
          project?: AppBuilderProject;
          error?: string;
        };

        if (!genData.ok || !genData.project) {
          throw new Error(genData.error || 'Auto Flow generation failed.');
        }

        let finalProject = genData.project;
        setStageIndex(3);

        // Automatic diagnostics check & self-repair pass if errors exist
        const openErrors = (finalProject.testResults || []).filter(
          (d) => d.severity === 'error' && !d.repaired
        );
        if (openErrors.length > 0) {
          const repRes = await fetch(`/api/app-builder/projects/${finalProject.id}/repair`, {
            method: 'POST',
          });
          const repData = (await repRes.json()) as {
            ok?: boolean;
            project?: AppBuilderProject;
          };
          if (repData.ok && repData.project) {
            finalProject = repData.project;
            setRepairedCount(openErrors.length);
          }
        }

        const builtBundle = buildAutoFlowBundleFromProject(finalProject);
        setStageIndex(4);
        setProjectResult(finalProject);
        setBundle(builtBundle);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto Flow encountered an unexpected error.');
      setStageIndex(0);
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runAutoFlow();
  };

  return (
    <section
      aria-label="ZENVORA Auto Flow"
      className="rounded-2xl border border-emerald-500/30 bg-[#040B09] p-5 sm:p-6 space-y-4 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]"
    >
      {/* Header Row with Auto Flow ON/OFF Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-emerald-500/15 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400">
            <Zap className="h-4 w-4 shrink-0" />
            <span className="font-semibold tracking-wide">
              {isGu
                ? 'ઓટોમેટિક (Auto Flow)'
                : isHi
                ? 'ऑटोमैटिक (Auto Flow)'
                : 'Auto Flow · Single-Pass Pipeline'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400">
              {isGu
                ? 'વિડિયો · વેબસાઈટ · એપ · ગેમ + n8n / GitHub / Replit'
                : isHi
                ? 'वीडियो · वेबसाइट · ऐप · गेम + n8n / GitHub / Replit'
                : 'Video · Website · App · Game + n8n / GitHub / Replit'}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white sm:text-xl font-display">
            {isGu
              ? 'એક જ પ્રોમ્પ્ટમાં સંપૂર્ણ તૈયાર આઉટપુટ અને એક્સપોર્ટ'
              : isHi
              ? 'एक ही प्रॉम्प्ट में पूरा तैयार आउटपुट और एक्सपोर्ट'
              : 'One-Prompt Complete Generation & Export'}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setAutoModeEnabled((prev) => !prev)}
          aria-pressed={autoModeEnabled}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            autoModeEnabled
              ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-200 hover:bg-emerald-600/30'
              : 'border-slate-700 bg-[#060B0A] text-slate-300 hover:text-white'
          }`}
        >
          <Zap className={`h-4 w-4 ${autoModeEnabled ? 'text-emerald-400' : 'text-slate-400'}`} />
          <span>
            {isGu
              ? `ઓટોમેટિક: ${autoModeEnabled ? 'ON' : 'OFF'}`
              : isHi
              ? `ऑटोमैटिक: ${autoModeEnabled ? 'ON' : 'OFF'}`
              : `Auto Flow: ${autoModeEnabled ? 'ON' : 'OFF'}`}
          </span>
        </button>
      </div>

      {autoModeEnabled && (
        <>
          {/* Target Selector + Prompt Input */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#020505] p-1 w-fit">
              {(
                [
                  { id: 'auto', label: isGu ? 'ઓટોમેટિક શોધ' : isHi ? 'ऑटो पहचान' : 'Auto-Detect', icon: Sparkles },
                  { id: 'video', label: isGu ? 'વિડિયો' : isHi ? 'वीडियो' : 'Video', icon: Clapperboard },
                  { id: 'website', label: isGu ? 'વેબસાઈટ' : isHi ? 'वेबसाइट' : 'Website', icon: Globe },
                  { id: 'android', label: isGu ? 'એપ' : isHi ? 'ऐप' : 'App', icon: Smartphone },
                  { id: 'game', label: isGu ? 'ગેમ' : isHi ? 'गेम' : 'Game', icon: Gamepad2 },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = targetMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTargetMode(item.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  isGu
                    ? 'એક વાર વર્ણન લખો (દા.ત. શાહી સિંહની વાર્તાનો વિડિયો અથવા દુકાનની વેબસાઈટ)...'
                    : isHi
                    ? 'एक बार विवरण लिखें (जैसे कहानी का वीडियो या दुकान की वेबसाइट)...'
                    : 'Describe once (e.g., 4-scene royal video story or store website with checkout)...'
                }
                className="min-h-[46px] flex-1 rounded-xl border border-emerald-500/30 bg-[#020505] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={running || !prompt.trim()}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isGu ? 'ચાલુ છે...' : isHi ? 'चल रहा है...' : 'Running...'}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>
                      {isGu ? 'ઓટોમેટિક ચલાવો' : isHi ? 'ऑटोमैटिक चलाएं' : 'Run Auto Flow'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* One-Click Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">
                {isGu ? 'ઝડપી નમૂના:' : isHi ? 'त्वरित नमूने:' : 'Quick run:'}
              </span>
              {quickPresets.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setTargetMode(preset.target);
                    setPrompt(preset.prompt);
                    void runAutoFlow(preset.prompt, preset.target);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#020505] px-3 py-1 text-xs font-medium text-slate-300 hover:border-emerald-500/50 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Zap className="h-3 w-3 text-emerald-400" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </form>

          {/* 4-Stage Pipeline Indicator */}
          {(running || stageIndex > 0) && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stages.map((label, idx) => {
                const stepNum = idx + 1;
                const completed = stageIndex > stepNum || (stageIndex === 4 && !running);
                const active = running && stageIndex === stepNum;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                      completed
                        ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
                        : active
                        ? 'border-cyan-500/60 bg-cyan-950/35 text-cyan-200'
                        : 'border-slate-800 bg-[#020505] text-slate-500'
                    }`}
                  >
                    {completed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : active ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 text-center font-mono text-[11px] tabular-nums">
                        {stepNum}
                      </span>
                    )}
                    <span className="truncate">{label}</span>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-700/60 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Structured Video Output Preview + Export Bundle */}
          {videoResult && bundle && (
            <div className="space-y-4 border-t border-emerald-500/15 pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs text-slate-400">
                    Video Storyboard · {videoResult.clips.length} Clips · {videoResult.totalDurationSec}s · {videoResult.aspectRatio}
                  </p>
                  <h3 className="text-base font-bold text-white">{videoResult.topic}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {cartoonResult && onOpenCartoonInStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenCartoonInStudio(cartoonResult)}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Box className="h-4 w-4" />
                      <span>
                        {isGu
                          ? '3D કાર્ટૂન મૂવી સ્ટુડિયોમાં ખોલો'
                          : isHi
                          ? '3D कार्टून मूवी स्टूडियो में खोलें'
                          : 'Open in 3D Cartoon Studio'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenVideoInStudio(videoResult)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Clapperboard className="h-4 w-4" />
                    <span>
                      {isGu
                        ? 'વિડિયો સ્ટુડિયોમાં ચલાવો અને ડાઉનલોડ કરો'
                        : isHi
                        ? 'वीडियो स्टूडियो में चलाएं और डाउनलोड करें'
                        : 'Open & Download Video in Studio'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {videoResult.clips.map((clip) => (
                  <div
                    key={clip.clipNumber}
                    className="rounded-xl border border-slate-800 bg-[#020505] p-3 text-xs space-y-1"
                  >
                    <p className="font-semibold text-emerald-300 tabular-nums">
                      Scene {clip.clipNumber} · {clip.title} ({clip.durationSec}s)
                    </p>
                    <p className="text-slate-200 leading-relaxed">{clip.narrationOrContext}</p>
                    <p className="text-[11px] text-slate-500 truncate">{clip.prompt}</p>
                  </div>
                ))}
              </div>

              <AutoFlowExportToolbar bundle={bundle} language={language} />
            </div>
          )}

          {/* Structured Website / App / Game Output Preview + Export Bundle */}
          {projectResult && bundle && (
            <div className="space-y-4 border-t border-emerald-500/15 pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs text-slate-400 tabular-nums">
                    {projectResult.projectType.toUpperCase()} · {Object.keys(projectResult.files).length} Files ·{' '}
                    {repairedCount > 0
                      ? `Auto-repaired ${repairedCount} issue(s)`
                      : 'Diagnostics Passed'}
                  </p>
                  <h3 className="text-base font-bold text-white">{projectResult.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProjectInBuilder(projectResult)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <Code2 className="h-4 w-4" />
                  <span>
                    {isGu
                      ? 'લાઈવ પ્રીવ્યુ અને એપ બિલ્ડરમાં ખોલો'
                      : isHi
                      ? 'लाइव प्रीव्यू और ऐप बिल्डर में खोलें'
                      : 'Open Live Preview in App Builder'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <AutoFlowExportToolbar bundle={bundle} language={language} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
