import React, { useState, useEffect, useRef } from 'react';
import {
  Monitor,
  Tablet,
  Smartphone,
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
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type {
  AppBuilderDiagnostic,
  AppBuilderProject,
  AppBuilderProjectSummary,
  AppBuilderProjectType,
  LanguageCode,
} from '../shared/types.ts';

interface AppBuilderProps {
  language: LanguageCode;
}

export const AppBuilder: React.FC<AppBuilderProps> = ({ language }) => {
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

  const iframeRef = useRef<HTMLIFrameElement>(null);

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
      title: language === 'gu' ? 'એન્ડ્રોઇડ જેટપેક કંપોઝ એપ' : language === 'hi' ? 'एंड्रॉयड जेटपैक कंपोज़ ऐप' : 'Android Jetpack Compose App',
      prompt:
        language === 'gu'
          ? 'એન્ડ્રોઇડ જેટપેક કંપોઝ મોબાઇલ એપ બનાવો જેમાં કેટલોગ સ્ક્રીન, મટીરીયલ ૩ થીમ, બોટમ નેવિગેશન બાર અને કાર્ડ્સ હોય.'
          : language === 'hi'
          ? 'एंड्रॉयड जेटपैक कंपोज़ मोबाइल ऐप बनाएं जिसमें कैटलॉग स्क्रीन, मटेरियल 3 थीम, बॉटम नेविगेशन बार और कार्ड्स हों।'
          : 'Create a full Kotlin & Jetpack Compose Android app with Material 3 design, bottom navigation bar, and stateful catalog cards.',
    },
    {
      type: 'website' as AppBuilderProjectType,
      title: language === 'gu' ? 'ડેવલપર પોર્ટફોલિયો' : language === 'hi' ? 'डेवलपर पोर्टफोलियो' : 'Modern SaaS Dashboard',
      prompt:
        language === 'gu'
          ? 'ડાર્ક મોડ પોર્ટફોલિયો અને સર્વિસ ડેગબોર્ડ બનાવો જેમાં ટેકનોલોજી મેટ્રિક્સ, કેસ સ્ટડીઝ અને સંપર્ક ફોર્મ હોય.'
          : language === 'hi'
          ? 'डार्क मोड पोर्टफोलियो और सर्विस डैशबोर्ड बनाएं जिसमें प्रौद्योगिकी मेट्रिक्स, केस स्टडीज और संपर्क फ़ॉर्म हो।'
          : 'Create a sleek dark-slate developer portfolio and service showcase with responsive navigation, skill cards, case studies, and contact form.',
    },
  ];

  // Load project list on mount
  useEffect(() => {
    fetchProjects();
  }, []);

  // When activeProject changes, synchronize active file and content
  useEffect(() => {
    if (!activeProject || !activeProject.files) return;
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
        // If no active project and projects exist, open the latest
        if (!activeProject && data.projects.length > 0) {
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
        setActiveProject(data.project);
        setStatusNotice(
          data.usedAi
            ? `Generated using Gemini Free API (${data.modelUsed})`
            : 'Generated using ZENVORA High-Speed Engine'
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
        return 'w-[375px] max-w-full h-[667px] shadow-2xl rounded-2xl border-4 border-slate-700';
      case 'tablet':
        return 'w-[768px] max-w-full h-[800px] shadow-2xl rounded-xl border-2 border-slate-700';
      case 'desktop':
      default:
        return 'w-full h-full rounded-lg border border-slate-800';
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

        {/* Zone 3: Primary Actions (ZIP Download & Projects History) */}
        <div className="flex items-center gap-3 shrink-0">
          {activeProject && (
            <button
              onClick={handleExportZip}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.exportZip}</span>
            </button>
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
              {/* Project Type Segmented Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg shrink-0">
                <button
                  onClick={() => setProjectType('website')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    projectType === 'website'
                      ? 'bg-slate-800 text-cyan-400 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.websiteTab}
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
                  onClick={() => setProjectType('fullstack')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    projectType === 'fullstack'
                      ? 'bg-slate-800 text-cyan-400 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.fullstackTab}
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
                  <div className="flex-1 bg-slate-950 p-4 flex items-center justify-center overflow-auto min-h-0">
                    <div className={`${getViewportContainerClass()} overflow-hidden bg-slate-900 transition-all flex flex-col`}>
                      <iframe
                        key={previewKey}
                        ref={iframeRef}
                        src={`/api/app-builder/preview/${activeProject.id}`}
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
                  <span>{activeProject.projectType === 'android' ? t.androidHonestNotice : t.previewNote}</span>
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
