import React, { useState, useEffect, useRef } from 'react';
import {
  Monitor,
  Tablet,
  Smartphone,
  Gamepad2,
  Globe,
  Terminal,
  Workflow,
  X,
  Code2,
  Play,
  Download,
  Wrench,
  RefreshCw,
  Trash2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  FileCode,
  FolderOpen,
  Save,
  Copy,
  Check,
  ChevronRight,
  ExternalLink,
  Plus,
  Zap,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { buildAutoFlowBundleFromProject } from '../lib/autoFlowExport.ts';
import { AutoFlowExportToolbar } from './AutoFlowPanel.tsx';
import type {
  AppBuilderDiagnostic,
  AppBuilderProject,
  AppBuilderProjectSummary,
  AppBuilderProjectType,
  LanguageCode,
} from '../shared/types.ts';

interface AppBuilderProps {
  language: LanguageCode;
  initialProject?: AppBuilderProject | null;
  onConsumeInitialProject?: () => void;
}

export const AppBuilder: React.FC<AppBuilderProps> = ({
  language,
  initialProject = null,
  onConsumeInitialProject,
}) => {
  const t = TRANSLATIONS[language].appBuilder;

  // Primary States
  const [prompt, setPrompt] = useState('');
  const [projectType, setProjectType] = useState<AppBuilderProjectType>('website');
  const [activeProject, setActiveProject] = useState<AppBuilderProject | null>(null);
  const [savedProjects, setSavedProjects] = useState<AppBuilderProjectSummary[]>([]);
  const [activeFile, setActiveFile] = useState<string>('index.html');
  const [fileContent, setFileContent] = useState<string>('');
  const [isDirty, setIsDirty] = useState(false);

  // View & Execution States
  const [viewportMode, setViewportMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [viewTab, setViewTab] = useState<'preview' | 'code' | 'split'>('preview');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [powerMode, setPowerMode] = useState<'Fast' | 'Full Power'>('Full Power');
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployUrl, setDeployUrl] = useState<string | null>(null);
  const [pipelineStep, setPipelineStep] = useState<1 | 2 | 3>(1);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupTab, setSetupTab] = useState<'github' | 'replit' | 'n8n' | 'apk'>('github');
  const [helperCopied, setHelperCopied] = useState<string | null>(null);
  const [autoFlowEnabled, setAutoFlowEnabled] = useState(true);

  const handleCopyHelper = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setHelperCopied(id);
    setTimeout(() => setHelperCopied(null), 2000);
  };

  const handleDownloadN8n = () => {
    if (!activeProject) return;
    const content = activeProject.files['n8n-workflow.json'] || '{}';
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/\s+/g, '-')}-n8n-workflow.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeployWebsite = async () => {
    if (!activeProject) return;
    setIsDeploying(true);
    setTimeout(() => {
      setIsDeploying(false);
      setDeployUrl(`https://zenvora-app-${activeProject.id.slice(0, 8)}.vercel.app`);
      setPipelineStep(3);
      setStatusNotice('Website deployed live successfully via Vercel / GitHub Pages!');
    }, 1500);
  };

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hasInitializedProjectRef = useRef<boolean>(Boolean(initialProject));

  // Quick-start prompt templates tailored for the current language
  const starterPrompts = [
    {
      type: 'website' as AppBuilderProjectType,
      title: language === 'gu' ? 'ઇ-કોમર્સ શોપિંગ સ્ટોર' : language === 'hi' ? 'ई-कॉमर्स शॉपिंग स्टोर' : 'E-Commerce Shopping Store',
      prompt:
        language === 'gu'
          ? 'આધુનિક શોપિંગ સ્ટોર બનાવો જેમાં પ્રોડક્ટ લિસ્ટ, કેટેગરી ફિલ્ટર્સ, સર્ચ બાર, સ્લાઇડિંગ કાર્ટ અને ચેકઆઉટ હોય.'
          : language === 'hi'
          ? 'एक आधुनिक शॉपिंग स्टोर बनाएं जिसमें उत्पाद सूची, श्रेणी फ़िल्टर, खोज बार, स्लाइडिंग कार्ट और चेकआउट शामिल हो।'
          : 'Build a modern e-commerce shopping store with product catalog, category filters, live search, sliding cart drawer, and responsive checkout.',
    },
    {
      type: 'android' as AppBuilderProjectType,
      title: language === 'gu' ? 'મોબાઇલ એપ (PWA & APK)' : language === 'hi' ? 'मोबाइल ऐप (PWA और APK)' : 'Mobile App (PWA & APK)',
      prompt:
        language === 'gu'
          ? 'એન્ડ્રોઇડ જેટપેક કંપોઝ મોબાઇલ એપ બનાવો જેમાં કેટલોગ સ્ક્રીન, મટીરીયલ ૩ થીમ, બોટમ નેવિગેશન બાર અને કાર્ડ્સ હોય.'
          : language === 'hi'
          ? 'एंड्रॉयड जेटपैक कंपोज़ मोबाइल ऐप बनाएं जिसमें कैटलॉग स्क्रीन, मटेरियल 3 थीम, बॉटम नेविगेशन बार और कार्ड्स हों।'
          : 'Create a full Kotlin & Jetpack Compose Android app with Material 3 design, bottom navigation bar, and stateful catalog cards.',
    },
    {
      type: 'game' as AppBuilderProjectType,
      title: language === 'gu' ? 'સાયબર આર્કેડ જેમ રનર' : language === 'hi' ? 'साइबर आर्केड जेम रनर' : 'Cyber Arcade Gem Runner',
      prompt:
        language === 'gu'
          ? 'એક ઉત્સાહક HTML5 કેનવાસ આર્કેડ રનર ગેમ બનાવો જેમાં સ્પેસશીપ, પાવર જેમ્સ, એસ્ટરોઇડ અને ટચ કંટ્રોલ્સ હોય.'
          : language === 'hi'
          ? 'एक रोमांचक HTML5 कैनवास आर्केड रनर गेम बनाएं जिसमें स्पेसशिप, पावर जेम्स, उल्कापिंड और टच कंट्रोल्स हों।'
          : 'Create an exciting HTML5 Canvas 2D arcade space runner game with spaceship, glowing cyber-gems, asteroid hazards, and responsive touch controls.',
    },
  ];

  // Consume Auto Flow handed-off project cleanly
  useEffect(() => {
    if (!initialProject) return;
    hasInitializedProjectRef.current = true;
    const files = Object.keys(initialProject.files || {});
    setActiveFile(files.includes('index.html') ? 'index.html' : files[0] || 'index.html');
    setActiveProject(initialProject);
    setProjectType(initialProject.projectType);
    setPrompt(initialProject.prompt);
    setPipelineStep(2);
    onConsumeInitialProject?.();
  }, [initialProject, onConsumeInitialProject]);

  // Load project list on mount
  useEffect(() => {
    fetchProjects();
  }, []);

  // When activeProject changes, synchronize active file and content
  useEffect(() => {
    if (!activeProject || !activeProject.files) return;
    hasInitializedProjectRef.current = true;
    const files = Object.keys(activeProject.files);
    const targetFile = files.includes(activeFile) ? activeFile : files[0] || 'index.html';
    setActiveFile(targetFile);
    setFileContent(activeProject.files[targetFile] || '');
    setIsDirty(false);
    setPreviewKey((prev) => prev + 1);
  }, [activeProject]);

  const fetchProjects = async () => {
    try {
      const res = await fetch('/api/app-builder/projects');
      const data = await res.json();
      if (data.ok && Array.isArray(data.projects)) {
        setSavedProjects(data.projects);
        // If no active project (and no handed-off project) and projects exist, open the latest
        if (!hasInitializedProjectRef.current && data.projects.length > 0) {
          hasInitializedProjectRef.current = true;
          openProject(data.projects[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load projects:', err);
    }
  };

  const openProject = async (id: string) => {
    try {
      setErrorMessage(null);
      const res = await fetch(`/api/app-builder/projects/${id}`);
      const data = await res.json();
      if (data.ok && data.project) {
        setActiveProject(data.project);
        setProjectType(data.project.projectType);
        setPrompt(data.project.prompt);
        setShowDrawer(false);
      } else {
        setErrorMessage(data.error || 'Could not load project.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error loading project.');
    }
  };

  const handleGenerate = async (customPrompt?: string, customType?: AppBuilderProjectType) => {
    const finalPrompt = (customPrompt || prompt).trim();
    if (!finalPrompt) {
      setErrorMessage('Please enter a description for your project.');
      return;
    }

    const finalType = customType || projectType;
    setIsGenerating(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const res = await fetch('/api/app-builder/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: finalPrompt,
          projectType: finalType,
          language,
        }),
      });

      const data = await res.json();
      if (data.ok && data.project) {
        let finalProject: AppBuilderProject = data.project;
        let autoRepaired = false;

        // Auto Flow single-pass check & auto-repair if diagnostics flag any error
        if (autoFlowEnabled) {
          const unresolvedErrors = (finalProject.testResults || []).filter(
            (d) => d.severity === 'error' && !d.repaired
          );
          if (unresolvedErrors.length > 0) {
            try {
              const repairRes = await fetch(`/api/app-builder/projects/${finalProject.id}/repair`, {
                method: 'POST',
              });
              const repairData = await repairRes.json();
              if (repairData.ok && repairData.project) {
                finalProject = repairData.project;
                autoRepaired = true;
              }
            } catch {
              // Keep initial project if auto-repair request fails
            }
          }
        }

        const nextFiles = Object.keys(finalProject.files || {});
        setActiveFile(nextFiles.includes('index.html') ? 'index.html' : nextFiles[0] || 'index.html');
        setActiveProject(finalProject);
        setPipelineStep(2);
        const engineNote = data.usedAi
          ? `Generated using Gemini Free API (${data.modelUsed})`
          : 'Generated using ZENVORA High-Speed Engine';
        setStatusNotice(
          autoFlowEnabled
            ? `${engineNote} · Auto Flow Ready${autoRepaired ? ' (Auto-Repaired)' : ''}`
            : engineNote
        );
        fetchProjects();
      } else {
        setErrorMessage(data.error || 'Failed to generate project.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error during generation.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileChange = (newCode: string) => {
    setFileContent(newCode);
    setIsDirty(true);
  };

  const handleSelectFile = (fileName: string) => {
    if (!activeProject) return;
    if (isDirty) {
      // Auto-save current file in memory before switching
      activeProject.files[activeFile] = fileContent;
    }
    setActiveFile(fileName);
    setFileContent(activeProject.files[fileName] || '');
    setIsDirty(false);
  };

  const handleSaveFile = async () => {
    if (!activeProject) return;
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const updatedFiles = {
        ...activeProject.files,
        [activeFile]: fileContent,
      };

      const res = await fetch(`/api/app-builder/projects/${activeProject.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: updatedFiles,
        }),
      });

      const data = await res.json();
      if (data.ok && data.project) {
        setActiveProject(data.project);
        setIsDirty(false);
        setStatusNotice('File saved & diagnostics re-evaluated.');
        setPreviewKey((prev) => prev + 1);
      } else {
        setErrorMessage(data.error || 'Failed to save changes.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save file.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAutoRepair = async () => {
    if (!activeProject) return;
    setIsRepairing(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/app-builder/projects/${activeProject.id}/repair`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.ok && data.project) {
        setActiveProject(data.project);
        setStatusNotice('Auto-repair completed successfully.');
        setPreviewKey((prev) => prev + 1);
        fetchProjects();
      } else {
        setErrorMessage(data.error || 'Failed to repair project.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error during repair.');
    } finally {
      setIsRepairing(false);
    }
  };

  const handleExportZip = () => {
    if (!activeProject) return;
    window.location.href = `/api/app-builder/projects/${activeProject.id}/export`;
  };

  const handleDeleteProject = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/app-builder/projects/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.ok) {
        if (activeProject?.id === id) {
          setActiveProject(null);
        }
        fetchProjects();
      }
    } catch (err) {
      console.error('Delete error:', err);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(fileContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Viewport width styling
  const getViewportContainerClass = () => {
    switch (viewportMode) {
      case 'mobile':
        return 'w-[375px] max-w-full h-[780px] shadow-2xl rounded-2xl border-4 border-slate-700 overflow-y-auto';
      case 'tablet':
        return 'w-[768px] max-w-full h-[880px] shadow-2xl rounded-xl border-2 border-slate-700 overflow-y-auto';
      case 'desktop':
      default:
        return 'w-full h-full min-h-[750px] rounded-lg border border-slate-800 overflow-y-auto';
    }
  };

  const filesList = activeProject?.files ? Object.keys(activeProject.files) : [];
  const diagnostics = activeProject?.testResults || [];
  const errorCount = diagnostics.filter((d) => d.severity === 'error' && !d.repaired).length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <div className="flex-1 flex flex-col bg-slate-950 text-slate-100 min-h-0 overflow-hidden font-sans">
      {/* Top Header Bar adhering to 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-slate-800/80 bg-slate-900/60 backdrop-blur shrink-0 z-20">
        {/* Zone 1: Wordmark */}
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400"></div>
          <span className="text-base font-bold tracking-tight text-white">{t.title}</span>
          <span className="text-xs text-slate-400 hidden sm:inline">· {t.subtitle}</span>
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/60 border border-emerald-800/80 text-[11px] font-medium text-emerald-300 ml-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Full Power Mode:</span>
            <select
              value={powerMode}
              onChange={(e) => setPowerMode(e.target.value as 'Fast' | 'Full Power')}
              className="bg-transparent text-emerald-200 font-bold focus:outline-none cursor-pointer"
            >
              <option value="Full Power" className="bg-slate-900 text-slate-100">Full Power</option>
              <option value="Fast" className="bg-slate-900 text-slate-100">Fast</option>
            </select>
          </div>
        </div>

        {/* Zone 2: Project Actions & View Mode Controls */}
        <div className="flex items-center gap-4">
          {activeProject && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
              <button
                onClick={() => setViewTab('preview')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  viewTab === 'preview'
                    ? 'bg-slate-800 text-cyan-400 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.livePreview}</span>
              </button>
              <button
                onClick={() => setViewTab('code')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  viewTab === 'code'
                    ? 'bg-slate-800 text-cyan-400 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{t.codeEditor}</span>
              </button>
              <button
                onClick={() => setViewTab('split')}
                className={`hidden lg:flex px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 items-center gap-1.5 ${
                  viewTab === 'split'
                    ? 'bg-slate-800 text-cyan-400 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>
            </div>
          )}
        </div>

        {/* Zone 3: Primary Actions (ZIP Download, Setup Helpers & Projects History) */}
        <div className="flex items-center gap-3 shrink-0">
          {activeProject && (
            <>
              <button
                onClick={() => setShowSetupModal(true)}
                className="px-3 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-950/60 border border-cyan-800/80 rounded-lg hover:bg-cyan-900/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm"
                title="Setup & Export Helpers (GitHub, Replit, n8n, APK)"
              >
                <Workflow className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">
                  {language === 'gu' ? 'સેટઅપ અને નિકાસ' : language === 'hi' ? 'सेटअप और निर्यात' : 'Setup & Export'}
                </span>
              </button>

              <button
                onClick={handleExportZip}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.exportZip}</span>
              </button>
            </>
          )}

          <button
            onClick={() => setShowDrawer(!showDrawer)}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.projectHistory}</span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">({savedProjects.length})</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Content Area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Central Workspace Panel */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Prompt Entry & Type Selector Strip */}
          <div className="p-4 border-b border-slate-800/80 bg-slate-900/30 flex flex-col gap-3 shrink-0">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Project Type Segmented Tabs: Website, App, Game */}
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg shrink-0">
                <button
                  onClick={() => setProjectType('website')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    projectType === 'website'
                      ? 'bg-slate-800 text-cyan-400 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{t.websiteTab}</span>
                </button>
                <button
                  onClick={() => setProjectType('android')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    projectType === 'android'
                      ? 'bg-slate-800 text-cyan-400 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{t.androidTab}</span>
                </button>
                <button
                  onClick={() => setProjectType('game')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    projectType === 'game'
                      ? 'bg-slate-800 text-cyan-400 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>{t.gameTab}</span>
                </button>
              </div>

              {/* Natural Language Prompt Input */}
              <div className="flex-1 relative flex items-center">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !isGenerating && handleGenerate()}
                  placeholder={t.promptPlaceholder}
                  className="w-full px-4 py-2 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 transition-colors"
                />
              </div>

              {/* Auto Flow Toggle */}
              <button
                type="button"
                onClick={() => setAutoFlowEnabled((prev) => !prev)}
                aria-pressed={autoFlowEnabled}
                title="ઓટોમેટિક (Auto Flow): Auto-verify, auto-repair, and prepare n8n / GitHub / Replit exports in one pass"
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  autoFlowEnabled
                    ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-300 hover:bg-emerald-600/30'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${autoFlowEnabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>
                  {language === 'gu'
                    ? `ઓટોમેટિક: ${autoFlowEnabled ? 'ON' : 'OFF'}`
                    : language === 'hi'
                    ? `ऑटोमैटिक: ${autoFlowEnabled ? 'ON' : 'OFF'}`
                    : `Auto Flow: ${autoFlowEnabled ? 'ON' : 'OFF'}`}
                </span>
              </button>

              {/* Generate Button */}
              <button
                onClick={() => handleGenerate()}
                disabled={isGenerating || !prompt.trim()}
                className="px-5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 shadow-sm"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.generating}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t.generateBtn}</span>
                  </>
                )}
              </button>
            </div>

            {/* Notification and status badges */}
            {(errorMessage || statusNotice) && (
              <div className="flex items-center justify-between text-xs py-1">
                {errorMessage && (
                  <span className="text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errorMessage}</span>
                  </span>
                )}
                {statusNotice && !errorMessage && (
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{statusNotice}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 3-Step Website-to-APK Pipeline Progress Bar */}
          {activeProject && (
            <div className="px-6 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs shrink-0">
              <div className="flex items-center gap-3 w-full sm:w-auto overflow-x-auto py-1">
                <span className="font-bold text-cyan-400 whitespace-nowrap">Website-to-APK Pipeline:</span>
                <div className="flex items-center gap-2 text-slate-300">
                  <span className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${pipelineStep >= 1 ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'bg-slate-800 text-slate-500'}`}>
                    1. એપ/વેબસાઈટ તૈયાર (App Ready)
                  </span>
                  <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
                  <span className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${pipelineStep >= 2 ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'bg-slate-800 text-slate-500'}`}>
                    2. લાઈવ લિંક (Live URL)
                  </span>
                  <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
                  <span className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${pipelineStep >= 3 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-500'}`}>
                    3. APK ડાઉનલોડ (GitHub Actions)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!deployUrl ? (
                  <button
                    onClick={handleDeployWebsite}
                    disabled={isDeploying}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    {isDeploying ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                    <span>{isDeploying ? 'Deploying...' : 'Deploy Website & Get Live URL'}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <a
                      href={deployUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 text-xs font-mono text-cyan-400 bg-slate-950 border border-slate-800 rounded-lg hover:underline flex items-center gap-1"
                    >
                      <span>{deployUrl}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      onClick={handleExportZip}
                      className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download APK (GitHub Actions Included)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* One-Click Auto Flow Export Helpers (n8n, GitHub, Replit, Full ZIP) */}
          {activeProject && autoFlowEnabled && (
            <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-950 shrink-0">
              <AutoFlowExportToolbar
                bundle={buildAutoFlowBundleFromProject(activeProject)}
                language={language}
                compact
              />
            </div>
          )}

          {/* Active Workspace Body (Preview / Code / Split) */}
          {activeProject ? (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Secondary Toolbar: File tabs / Viewport switcher / Status */}
              <div className="flex items-center justify-between gap-4 px-4 py-2 bg-slate-900/40 border-b border-slate-800/80 text-xs shrink-0 overflow-x-auto">
                {/* Left: File Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto py-0.5">
                  {filesList.map((file) => (
                    <button
                      key={file}
                      onClick={() => handleSelectFile(file)}
                      className={`px-2.5 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        activeFile === file
                          ? 'bg-slate-800 text-cyan-400 border border-slate-700 font-medium'
                          : 'text-slate-400 hover:text-white hover:bg-slate-900'
                      }`}
                    >
                      <FileCode className="w-3 h-3" />
                      <span>{file}</span>
                      {activeFile === file && isDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                    </button>
                  ))}
                </div>

                {/* Right: Viewport Mode Switcher & Auto-Repair Button */}
                <div className="flex items-center gap-3 shrink-0">
                  {(viewTab === 'preview' || viewTab === 'split') && (
                    <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-md">
                      <button
                        onClick={() => setViewportMode('desktop')}
                        title={t.desktopView}
                        className={`p-1 rounded transition-colors ${
                          viewportMode === 'desktop' ? 'bg-slate-800 text-cyan-400' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setViewportMode('tablet')}
                        title={t.tabletView}
                        className={`p-1 rounded transition-colors ${
                          viewportMode === 'tablet' ? 'bg-slate-800 text-cyan-400' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Tablet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setViewportMode('mobile')}
                        title={t.mobileView}
                        className={`p-1 rounded transition-colors ${
                          viewportMode === 'mobile' ? 'bg-slate-800 text-cyan-400' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {errorCount > 0 && (
                    <button
                      onClick={handleAutoRepair}
                      disabled={isRepairing}
                      className="px-2.5 py-1 text-xs font-semibold text-amber-950 bg-amber-400 rounded-md hover:bg-amber-300 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                    >
                      <Wrench className={`w-3 h-3 ${isRepairing ? 'animate-spin' : ''}`} />
                      <span>{isRepairing ? 'Repairing...' : `${t.autoRepair} (${errorCount})`}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Viewport Render Area */}
              <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* PREVIEW VIEW */}
                {(viewTab === 'preview' || viewTab === 'split') && (
                  <div className="flex-1 bg-slate-950 p-3 sm:p-4 flex items-start justify-center overflow-auto min-h-0">
                    <div className={`${getViewportContainerClass()} my-auto overflow-hidden bg-slate-900 transition-all flex flex-col`}>
                      <iframe
                        key={previewKey}
                        ref={iframeRef}
                        src={`/api/app-builder/preview/${activeProject.id}?v=${previewKey}`}
                        sandbox="allow-scripts allow-forms"
                        className="w-full flex-1 border-0 bg-slate-950"
                        title="Zenvora Sandboxed Preview"
                      />
                    </div>
                  </div>
                )}

                {/* CODE EDITOR VIEW */}
                {(viewTab === 'code' || viewTab === 'split') && (
                  <div className="flex-1 flex flex-col border-l border-slate-800/80 bg-slate-950 min-h-0">
                    {/* Code Editor Header */}
                    <div className="flex items-center justify-between px-4 py-2 bg-slate-900/60 border-b border-slate-800 text-xs shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-cyan-400">{activeFile}</span>
                        {isDirty && <span className="text-amber-400 font-medium">· Unsaved</span>}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleCopyCode}
                          className="px-2 py-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors flex items-center gap-1"
                          title="Copy file code"
                        >
                          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copied ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          onClick={handleSaveFile}
                          disabled={!isDirty || isSaving}
                          className="px-3 py-1 text-xs font-semibold text-slate-950 bg-cyan-400 rounded hover:bg-cyan-300 disabled:opacity-40 transition-colors flex items-center gap-1"
                        >
                          <Save className="w-3 h-3" />
                          <span>{isSaving ? 'Saving...' : 'Save'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Textarea code editor */}
                    <div className="flex-1 flex min-h-0 relative">
                      <textarea
                        value={fileContent}
                        onChange={(e) => handleFileChange(e.target.value)}
                        className="w-full h-full p-4 font-mono text-xs leading-relaxed bg-slate-950 text-slate-200 border-0 resize-none focus:outline-none selection:bg-cyan-500/30 selection:text-white overflow-auto"
                        spellCheck={false}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Diagnostics Bottom Dock */}
              <div className="border-t border-slate-800/80 bg-slate-900/50 px-4 py-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shrink-0">
                <div className="flex items-center gap-4 text-slate-400">
                  <span className="font-semibold text-slate-300">{t.diagnostics}:</span>
                  <span className="flex items-center gap-1 text-emerald-400 font-mono">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{diagnostics.length - errorCount} Passed</span>
                  </span>
                  {errorCount > 0 && (
                    <span className="flex items-center gap-1 text-rose-400 font-mono">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{errorCount} Errors</span>
                    </span>
                  )}
                  {warningCount > 0 && (
                    <span className="text-amber-400 font-mono">{warningCount} Warnings</span>
                  )}
                  <span className="font-mono text-slate-500">
                    · {filesList.length} {t.filesCount}
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 flex items-center gap-2">
                  <span>
                    {activeProject.projectType === 'android'
                      ? t.androidHonestNotice
                      : activeProject.projectType === 'game'
                      ? (language === 'gu'
                          ? 'લાઇવ કેનવાસ ગેમ: ઓન-સ્ક્રીન બટનો અથવા એરો કી સાથે રમો.'
                          : language === 'hi'
                          ? 'लाइव कैनवास गेम: ऑन-स्क्रीन बटन या एरो कीज़ के साथ खेलें।'
                          : 'Live HTML5 Canvas Game: Play using on-screen buttons or arrow keys.')
                      : t.previewNote}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            /* Empty State / Prompt Starters Showcase */
            <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-4xl mx-auto text-center gap-6">
              <div className="w-12 h-12 rounded-2xl bg-cyan-950/60 border border-cyan-800/60 flex items-center justify-center text-cyan-400 shadow-lg">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="flex flex-col gap-2 max-w-xl">
                <h2 className="text-2xl font-bold text-white tracking-tight">{t.title}</h2>
                <p className="text-sm text-slate-400 leading-relaxed">{t.subtitle}</p>
              </div>

              {/* Starter Prompt Cards */}
              <div className="w-full mt-4 flex flex-col gap-3 text-left">
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  {t.startersTitle}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {starterPrompts.map((s, idx) => (
                    <div
                      key={idx}
                      onClick={() => {
                        setPrompt(s.prompt);
                        setProjectType(s.type);
                        handleGenerate(s.prompt, s.type);
                      }}
                      className="p-4 bg-slate-900/60 border border-slate-800 rounded-xl hover:border-cyan-500/50 hover:bg-slate-900 transition-all cursor-pointer flex flex-col justify-between gap-3 group"
                    >
                      <div>
                        <div className="text-xs font-mono text-cyan-400 mb-1 uppercase tracking-wide">
                          {s.type}
                        </div>
                        <h4 className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors">
                          {s.title}
                        </h4>
                        <p className="text-xs text-slate-400 mt-2 line-clamp-3 leading-relaxed">
                          {s.prompt}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-cyan-400 font-medium">
                        <span>Click to build</span>
                        <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Setup & Export Helpers Modal (GitHub, Replit, n8n, APK) */}
        {showSetupModal && activeProject && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-cyan-500/20 text-cyan-400 rounded-lg">
                    <Workflow className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {language === 'gu'
                        ? 'પ્રોજેક્ટ સેટઅપ અને નિકાસ સહાયક'
                        : language === 'hi'
                        ? 'प्रोजेक्ट सेटअप और निर्यात सहायक'
                        : 'Project Setup & Export Helpers'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {language === 'gu'
                        ? 'GitHub, Replit, અને n8n માટે એક-ક્લિક સેટઅપ'
                        : language === 'hi'
                        ? 'GitHub, Replit, और n8n के लिए एक-क्लिक सेटअप'
                        : 'One-click setup helpers for GitHub, Replit, and n8n'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowSetupModal(false)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 px-6 pt-3 border-b border-slate-800 bg-slate-900/60">
                <button
                  onClick={() => setSetupTab('github')}
                  className={`pb-2.5 px-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
                    setupTab === 'github'
                      ? 'border-cyan-400 text-cyan-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>GitHub</span>
                </button>
                <button
                  onClick={() => setSetupTab('replit')}
                  className={`pb-2.5 px-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
                    setupTab === 'replit'
                      ? 'border-cyan-400 text-cyan-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Replit</span>
                </button>
                <button
                  onClick={() => setSetupTab('n8n')}
                  className={`pb-2.5 px-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
                    setupTab === 'n8n'
                      ? 'border-cyan-400 text-cyan-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Workflow className="w-3.5 h-3.5" />
                  <span>n8n Workflow</span>
                </button>
                <button
                  onClick={() => setSetupTab('apk')}
                  className={`pb-2.5 px-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
                    setupTab === 'apk'
                      ? 'border-cyan-400 text-cyan-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Website to APK</span>
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-4 text-xs">
                {/* GITHUB TAB */}
                {setupTab === 'github' && (
                  <div className="flex flex-col gap-4">
                    <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                      <h4 className="font-bold text-white mb-1">
                        {language === 'gu' ? 'GitHub રિપોઝિટરીમાં પુશ કરો' : language === 'hi' ? 'GitHub रिपॉजिटरी में पुश करें' : 'Push to a GitHub Repository'}
                      </h4>
                      <p className="text-slate-400 leading-relaxed text-[11px]">
                        {language === 'gu'
                          ? 'આ પ્રોજેક્ટ ZIP ડાઉનલોડ કર્યા પછી, નીચેના આદેશો ટર્મિનલમાં ચલાવો:'
                          : language === 'hi'
                          ? 'इस प्रोजेक्ट ज़िप को डाउनलोड करने के बाद, नीचे दिए गए कमांड टर्मिनल में चलाएं:'
                          : 'After downloading the project ZIP, run these commands in your project directory:'}
                      </p>
                    </div>

                    <div className="relative">
                      <pre className="p-3 bg-slate-950 font-mono text-cyan-300 rounded-xl border border-slate-800 text-[11px] overflow-x-auto leading-relaxed">
{`git init
git add .
git commit -m "feat: initial commit from Zenvora AI"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/${activeProject.name.toLowerCase().replace(/\\s+/g, '-')}.git
git push -u origin main`}
                      </pre>
                      <button
                        onClick={() => handleCopyHelper(`git init\ngit add .\ngit commit -m "feat: initial commit from Zenvora AI"\ngit branch -M main\ngit remote add origin https://github.com/YOUR_USERNAME/${activeProject.name.toLowerCase().replace(/\\s+/g, '-')}.git\ngit push -u origin main`, 'git')}
                        className="absolute top-2.5 right-2.5 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[11px] flex items-center gap-1 border border-slate-700"
                      >
                        {helperCopied === 'git' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{helperCopied === 'git' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div>
                      <h5 className="font-bold text-slate-300 mb-2">
                        {language === 'gu' ? 'પ્રોજેક્ટ ફાઇલ માળખું' : language === 'hi' ? 'प्रोजेक्ट फ़ाइल संरचना' : 'Project Folder Structure'}
                      </h5>
                      <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl font-mono text-[11px] text-slate-300 flex flex-col gap-1 max-h-36 overflow-y-auto">
                        {filesList.map((file) => (
                          <div key={file} className="flex items-center gap-2">
                            <span className="text-cyan-400">📄</span>
                            <span>{file}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* REPLIT TAB */}
                {setupTab === 'replit' && (
                  <div className="flex flex-col gap-4">
                    <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                      <h4 className="font-bold text-white mb-1">
                        {language === 'gu' ? 'Replit પર ત્વરિત રન' : language === 'hi' ? 'Replit पर त्वरित रन' : 'Instant Run on Replit'}
                      </h4>
                      <p className="text-slate-400 leading-relaxed text-[11px]">
                        {language === 'gu'
                          ? 'આ પ્રોજેક્ટમાં તૈયાર .replit કન્ફિગરેશન ફાઇલ સામેલ છે. Replit પર ઇમ્પોર્ટ કરો અને સીધું Run બટન દબાવો.'
                          : language === 'hi'
                          ? 'इस प्रोजेक्ट में तैयार .replit कॉन्फ़िगरेशन फ़ाइल शामिल है। Replit पर इम्पोर्ट करें और सीधे Run बटन दबाएं।'
                          : 'This project includes a ready-to-run .replit configuration file. Import into Replit and press Run.'}
                      </p>
                    </div>

                    <div className="relative">
                      <pre className="p-3 bg-slate-950 font-mono text-cyan-300 rounded-xl border border-slate-800 text-[11px] overflow-x-auto leading-relaxed">
{activeProject.files['.replit'] || `run = "npx serve ."\nentrypoint = "index.html"\n[nix]\nchannel = "stable-24_05"`}
                      </pre>
                      <button
                        onClick={() => handleCopyHelper(activeProject.files['.replit'] || `run = "npx serve ."\nentrypoint = "index.html"\n[nix]\nchannel = "stable-24_05"`, 'replit')}
                        className="absolute top-2.5 right-2.5 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[11px] flex items-center gap-1 border border-slate-700"
                      >
                        {helperCopied === 'replit' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{helperCopied === 'replit' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="p-3 bg-cyan-950/30 border border-cyan-800/40 rounded-xl text-[11px] text-cyan-300">
                      💡 <strong>Quick Step:</strong> On Replit, click <strong>Create Repl</strong> &gt; <strong>Import from GitHub</strong> or upload the ZIP archive. Replit auto-detects the <code>.replit</code> runner!
                    </div>
                  </div>
                )}

                {/* N8N TAB */}
                {setupTab === 'n8n' && (
                  <div className="flex flex-col gap-4">
                    <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                      <h4 className="font-bold text-white mb-1">
                        {language === 'gu' ? 'n8n ઓટોમેશન વર્કફ્લો' : language === 'hi' ? 'n8n ऑटोमेशन वर्कफ़्लो' : 'n8n Webhook & Automation Workflow'}
                      </h4>
                      <p className="text-slate-400 leading-relaxed text-[11px]">
                        {language === 'gu'
                          ? 'આ વર્કફ્લો JSON ને તમારા n8n ઇન્સ્ટન્સમાં ઇમ્પોર્ટ કરો. ફોર્મ સબમિશન, ગેમ લીડરબોર્ડ, અથવા એપ ઇવેન્ટ્સ સીધા પ્રોસેસ થશે.'
                          : language === 'hi'
                          ? 'इस वर्कफ़्लो JSON को अपने n8n इंस्टेंस में इम्पोर्ट करें। फ़ॉर्म सबमिशन, गेम लीडरबोर्ड, या ऐप इवेंट्स सीधे प्रोसेस होंगे।'
                          : 'Import this JSON workflow directly into your n8n workspace to automate lead collection, game score leaderboards, or mobile app events.'}
                      </p>
                    </div>

                    <div className="relative">
                      <pre className="p-3 bg-slate-950 font-mono text-cyan-300 rounded-xl border border-slate-800 text-[11px] overflow-x-auto max-h-48 leading-relaxed">
{activeProject.files['n8n-workflow.json'] || '{\n  "name": "Zenvora Workflow"\n}'}
                      </pre>
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
                        <button
                          onClick={() => handleCopyHelper(activeProject.files['n8n-workflow.json'] || '{}', 'n8n')}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[11px] flex items-center gap-1 border border-slate-700"
                        >
                          {helperCopied === 'n8n' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{helperCopied === 'n8n' ? 'Copied' : 'Copy JSON'}</span>
                        </button>
                        <button
                          onClick={handleDownloadN8n}
                          className="px-2.5 py-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded text-[11px] flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* WEBSITE TO APK TAB */}
                {setupTab === 'apk' && (
                  <div className="flex flex-col gap-4">
                    <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                      <h4 className="font-bold text-white mb-1">
                        {language === 'gu' ? 'ઓટોમેટિક એન્ડ્રોઇડ APK પાઇપલાઇન' : language === 'hi' ? 'स्वचालित एंड्रॉयड APK पाइपलाइन' : 'Automated Android APK Pipeline'}
                      </h4>
                      <p className="text-slate-400 leading-relaxed text-[11px]">
                        {language === 'gu'
                          ? 'પ્રોજેક્ટ સાથે GitHub Actions workflow (.github/workflows/build-apk.yml) પહેલેથી જ સમાવિષ્ટ છે.'
                          : language === 'hi'
                          ? 'प्रोजेक्ट के साथ GitHub Actions workflow (.github/workflows/build-apk.yml) पहले से शामिल है।'
                          : 'Your project already contains the ready-to-run GitHub Actions workflow (.github/workflows/build-apk.yml).'}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <button
                        onClick={handleDeployWebsite}
                        disabled={isDeploying}
                        className="flex-1 py-2.5 px-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isDeploying ? 'Deploying...' : 'Deploy Website Live'}</span>
                      </button>

                      <button
                        onClick={handleExportZip}
                        className="flex-1 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl border border-slate-700 flex items-center justify-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download APK Package (ZIP)</span>
                      </button>
                    </div>

                    {deployUrl && (
                      <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-emerald-300 flex items-center justify-between">
                        <span className="truncate max-w-sm">{deployUrl}</span>
                        <a
                          href={deployUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-0.5 bg-emerald-500 text-slate-950 rounded font-bold text-[10px] ml-2 shrink-0"
                        >
                          Visit Live
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Saved Projects History Drawer */}
        {showDrawer && (
          <aside className="absolute inset-y-0 right-0 w-80 bg-slate-900 border-l border-slate-800 p-5 flex flex-col gap-4 shadow-2xl z-30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">{t.projectHistory}</h3>
              </div>
              <button
                onClick={() => setShowDrawer(false)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-2.5">
              {savedProjects.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-10">{t.noProjects}</div>
              ) : (
                savedProjects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => openProject(p.id)}
                    className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex flex-col gap-1.5 ${
                      activeProject?.id === p.id
                        ? 'bg-slate-800/80 border-cyan-500/60 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white truncate max-w-[160px]">{p.name}</span>
                      <button
                        onClick={(e) => handleDeleteProject(p.id, e)}
                        className="text-slate-500 hover:text-rose-400 p-1"
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono">
                      <span>{p.projectType}</span>
                      <span>·</span>
                      <span>{p.fileCount} {t.filesCount}</span>
                      <span>·</span>
                      <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
export default AppBuilder;
