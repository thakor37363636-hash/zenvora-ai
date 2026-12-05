import type { AgentId, LanguageCode } from '../shared/types.ts';

export interface TranslationBundle {
  brand: string;
  tagline: string;
  nav: {
    home: string;
    chat: string;
    prompts: string;
    agents: string;
    history: string;
    setup: string;
    newSession: string;
    appBuilder: string;
  };
  languages: {
    en: string;
    hi: string;
    gu: string;
  };
  hero: {
    kicker: string;
    title: string;
    subtitle: string;
    promptPlaceholder: string;
    launchButton: string;
    openAgentsButton: string;
    samplePromptsLabel: string;
    samples: string[];
  };
  metrics: {
    conversations: string;
    memories: string;
    taskPlans: string;
    agentRuns: string;
  };
  connectivity: {
    title: string;
    testButton: string;
    testing: string;
    geminiReady: string;
    geminiMissing: string;
    sqliteReady: string;
    cloudSyncOn: string;
    cloudSyncGuest: string;
    signInGoogle: string;
    signOut: string;
  };
  agents: Record<
    AgentId,
    {
      name: string;
      shortName: string;
      role: string;
      description: string;
      samplePrompt: string;
    }
  >;
  chat: {
    conversationsTitle: string;
    searchConversations: string;
    noConversations: string;
    masterBrainToggle: string;
    masterBrainHint: string;
    inputPlaceholder: string;
    send: string;
    preparePlan: string;
    sending: string;
    planning: string;
    emptyTitle: string;
    emptyBody: string;
    saveToMemory: string;
    savedToMemory: string;
    exportMarkdown: string;
    deleteConversation: string;
    taskPlanTitle: string;
    executeStep: string;
    runAllSteps: string;
    executingAll: string;
    pauseExecution: string;
    resumeExecution: string;
    stopExecution: string;
    confirmAndContinue: string;
    skipStep: string;
    retryingStep: string;
    pausedLabel: string;
    stoppedLabel: string;
    waitingConfirmation: string;
    stageProgressLabel: string;
    finalizingImprove: string;
    improvementTitle: string;
    stepCompleted: string;
    stepPending: string;
    stepFailed: string;
    stepRunning: string;
    stepSkipped: string;
    retry: string;
  };
  agentDashboard: {
    title: string;
    subtitle: string;
    promptLabel: string;
    promptPlaceholder: string;
    runAgent: string;
    running: string;
    latestOutput: string;
    recentRuns: string;
    noRuns: string;
    memoryVaultTitle: string;
    memoryVaultSubtitle: string;
    addMemory: string;
    memoryTitlePlaceholder: string;
    memoryContentPlaceholder: string;
    memoryCategory: string;
    noMemories: string;
  };
  taskCenter: {
    title: string;
    subtitle: string;
    instructionPlaceholder: string;
    startTask: string;
    starting: string;
    pauseTask: string;
    resumeTask: string;
    stopTask: string;
    approveAction: string;
    rejectAction: string;
    approvalNeeded: string;
    browserActionsTitle: string;
    screenshotsTitle: string;
    noTasks: string;
    closeSession: string;
    captureScreenshot: string;
    allowedDomainsLabel: string;
    allowedDomainsPlaceholder: string;
    blockedDomainsLabel: string;
    blockedDomainsPlaceholder: string;
    domainHint: string;
    agentLabel: string;
    videoAgentOption: string;
    dispatchActivepiecesLabel: string;
    activepiecesReady: string;
    activepiecesUnconfigured: string;
    dispatchNow: string;
    dispatching: string;
    sendSampleTest: string;
    sendingSampleTest: string;
  };
  historyView: {
    title: string;
    subtitle: string;
    conversationsTab: string;
    plansTab: string;
    runsTab: string;
    openInChat: string;
    noPlans: string;
  };
  setupModal: {
    title: string;
    subtitle: string;
    cloudSyncSection: string;
    diagnosticsSection: string;
    deploymentSection: string;
    close: string;
  };
  feedback: {
    chatSuccess: string;
    planCreated: string;
    stepExecuted: string;
    agentExecuted: string;
    memorySaved: string;
    memoryDeleted: string;
    conversationDeleted: string;
    connectionSuccess: string;
    connectionFailed: string;
    connectionConcurrency: string;
    connectionRateLimited: string;
    copied: string;
    offlineModeBanner: string;
    offlineWriteBlocked: string;
    duplicateBlocked: string;
    rateLimitFallbackSaved: string;
  };
  videoStudio: {
    title: string;
    subtitle: string;
    topicLabel: string;
    topicPlaceholder: string;
    sampleLabel: string;
    samples: Array<{ label: string; topic: string; style: 'cartoon' | '3d' | 'realistic'; aspectRatio: '9:16' | '16:9' }>;
    styleLabel: string;
    styles: { cartoon: string; '3d': string; realistic: string };
    aspectRatioLabel: string;
    durationLabel: string;
    clipsLabel: string;
    platformLabel: string;
    allPlatforms: string;
    modeLabel: string;
    modeZeroCost: string;
    modeAiEnhanced: string;
    generateButton: string;
    generating: string;
    copyPrompt: string;
    copied: string;
    copyAll: string;
    downloadTxt: string;
    openStudioAction: string;
    cameraLabel: string;
    lightingLabel: string;
    contextLabel: string;
    masterPromptLabel: string;
    negativePromptLabel: string;
    emptyStateTitle: string;
    emptyStateBody: string;
    automationPanel: {
      title: string;
      subtitle: string;
      webhookUrlLabel: string;
      webhookUrlPlaceholder: string;
      optionalAuthToggle: string;
      headerNameLabel: string;
      headerValueLabel: string;
      headerSecretNote: string;
      sendWebhookButton: string;
      prepareJsonButton: string;
      sendingWebhook: string;
      copyJsonButton: string;
      downloadJsonButton: string;
      copySrtButton: string;
      showJsonPreview: string;
      hideJsonPreview: string;
      manualActionTitle: string;
    };
    modalPanel: {
      title: string;
      subtitle: string;
      endpointLabel: string;
      endpointPlaceholder: string;
      apiKeyLabel: string;
      apiKeyPlaceholder: string;
      saveButton: string;
      saving: string;
      clearButton: string;
      modeModal: string;
      runModalButton: string;
      runningModal: string;
      statusReady: string;
      statusFallback: string;
      securityNote: string;
      openVideoLink: string;
    };
  };
  voice: {
    title: string;
    subtitle: string;
    toggleButton: string;
    tapToSpeak: string;
    listeningNow: string;
    speakingNow: string;
    stopSpeaking: string;
    readAloud: string;
    autoReadLabel: string;
    autoSendLabel: string;
    unsupportedHint: string;
    close: string;
  };
  controlCenter: {
    title: string;
    subtitle: string;
    corePillarsTitle: string;
    voiceQuickButton: string;
    masterBrainButton: string;
    showAllAgents: string;
    hideExtraAgents: string;
    unlimitedChatsNote: string;
  };
  appBuilder: {
    title: string;
    subtitle: string;
    websiteTab: string;
    androidTab: string;
    gameTab: string;
    fullstackTab: string;
    promptPlaceholder: string;
    generateBtn: string;
    generating: string;
    desktopView: string;
    tabletView: string;
    mobileView: string;
    codeEditor: string;
    livePreview: string;
    diagnostics: string;
    autoRepair: string;
    repaired: string;
    exportZip: string;
    projectHistory: string;
    noProjects: string;
    startersTitle: string;
    readyStatus: string;
    errorStatus: string;
    filesCount: string;
    previewNote: string;
    androidHonestNotice: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  en: {
    brand: 'ZENVORA AI',
    tagline: 'Universal Master Brain · Core v1.0',
    nav: {
      home: 'Home',
      chat: 'Brain Chat',
      prompts: 'Video Prompts',
      agents: 'Agents',
      history: 'History',
      setup: 'System & Setup',
      newSession: 'New Session',
      appBuilder: 'App Builder',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'ZENVORA AI · 3D Neural Ecosystem',
      title: 'One Orchestrated Master Brain Across 21 Specialist Agents',
      subtitle:
        'ZENVORA AI executes UNDERSTAND → ANALYZE → RESEARCH → PLAN → EXECUTE → VERIFY → IMPROVE across Research, Coding, Memory, Browser, Automation, Security, Verification, and 14 more specialists in English, Hindi, and Gujarati.',
      promptPlaceholder: 'Ask ZENVORA AI to research, plan, verify, automate, code, or solve...',
      launchButton: 'Ask Master Brain',
      openAgentsButton: 'Open Agent Fleet',
      samplePromptsLabel: 'Try a live Master Brain prompt',
      samples: [
        'Design a scalable offline-first Android note app architecture with sync conflict resolution',
        'Research the best open-source databases for high-write IoT telemetry and compare trade-offs',
        'Create a 4-week study roadmap to master TypeScript, Express APIs, and system design',
      ],
    },
    metrics: {
      conversations: 'Saved Chats',
      memories: 'Memory Vault',
      taskPlans: 'Task Plans',
      agentRuns: 'Agent Runs',
    },
    connectivity: {
      title: 'Live Infrastructure & Connection Check',
      testButton: 'Test Gemini Connection',
      testing: 'Testing Gemini…',
      geminiReady: 'Gemini Ready',
      geminiMissing: 'Key Missing',
      sqliteReady: 'SQLite Persistent DB Active',
      cloudSyncOn: 'Firestore Cloud Sync Active',
      cloudSyncGuest: 'Local SQLite Mode (Sign in for Cloud Sync)',
      signInGoogle: 'Sign in with Google',
      signOut: 'Sign Out',
    },
    agents: {
      master: {
        name: 'Master Brain',
        shortName: 'Master',
        role: 'Orchestrator & Planner',
        description:
          'Understands intent, decomposes complex goals into ordered steps, assigns specialist agents, and synthesizes final answers.',
        samplePrompt: 'Create a complete launch plan for a multilingual customer support portal.',
      },
      research: {
        name: 'Research Agent (RESEARCH-001)',
        shortName: 'RESEARCH-001',
        role: 'Autonomous AI Research & Verified Reports',
        description:
          'Discovers new AI technologies, breaks objectives into sub-questions, verifies sources, compares free alternatives, and prepares 11-section RESEARCH-001 reports for Master Brain.',
        samplePrompt: 'Research self-improving AI agents, multi-model orchestration, and free open-source alternatives for ZENVORA AI.',
      },
      browser: {
        name: 'Browser Agent (BROWSER-010)',
        shortName: 'BROWSER-010',
        role: 'Website Research & Permitted Browser Tasks',
        description:
          'Searches websites, extracts public info, compares online services, finds official docs, researches AI tools, prepares task plans, identifies automation opportunities, respects privacy/rules, and never claims unconfirmed actions.',
        samplePrompt: 'Open https://example.com, extract public documentation links, and identify automation opportunities.',
      },
      coding: {
        name: 'Coding Agent',
        shortName: 'Coding',
        role: 'Architecture & Engineering',
        description:
          'Writes clean, production-ready TypeScript, Python, APIs, and SQL schemas with edge-case protection.',
        samplePrompt: 'Write a rate-limited Express middleware in TypeScript with clean error handling.',
      },
      memory: {
        name: 'Memory Agent',
        shortName: 'Memory',
        role: 'Persistent Context Vault',
        description:
          'Stores durable user preferences, project facts, and standing instructions across conversations and devices.',
        samplePrompt: 'Summarize the key architectural decisions I should standardize across my apps.',
      },
      verification: {
        name: 'Verification Agent',
        shortName: 'Verify',
        role: 'Audit & Logic Validation',
        description:
          'Audits plans, code, and claims for logical flaws, security vulnerabilities, and missing edge cases.',
        samplePrompt: 'Audit a JWT authentication flow for common security pitfalls on mobile browsers.',
      },
      solver: {
        name: 'Problem Solver',
        shortName: 'Solver',
        role: 'Root-Cause & Math Reasoning',
        description:
          'Diagnoses hard technical or operational bottlenecks and maps step-by-step deterministic solutions.',
        samplePrompt: 'Diagnose why a WebSocket reconnect loop drains mobile battery and propose a fix.',
      },
      creative: {
        name: 'Creative Agent',
        shortName: 'Creative',
        role: 'Ideas, Scripts & Content',
        description:
          'Generates original ideas, multilingual scripts, hooks, storyboards, and production-ready content concepts.',
        samplePrompt: 'Write a 30-second Gujarati & English product launch script with 3 visual scene hooks.',
      },
      automation: {
        name: 'Automation Agent',
        shortName: 'Automate',
        role: 'Automated Workflows & Webhooks',
        description:
          'Plans reliable webhook, Activepieces, JSON/SRT, and low-cost automation pipelines with manual boundary checks.',
        samplePrompt: 'Design a resilient Activepieces webhook dispatch flow with /test sample verification and $0 fallback.',
      },
      security: {
        name: 'Security Agent',
        shortName: 'Security',
        role: 'Risk & Data Protection',
        description:
          'Identifies vulnerabilities, secret leaks, SSRF/injection risks, and data-protection gaps with concrete defenses.',
        samplePrompt: 'Audit a multi-tenant AI API server for secret exposure, SSRF, and prompt injection risks.',
      },
      business: {
        name: 'Business Agent',
        shortName: 'Business',
        role: 'Legal Income & Strategy',
        description:
          'Discovers legal, ethical income opportunities, practical SaaS monetization models, and zero-cost validation plans.',
        samplePrompt: 'Propose 3 legal, zero-cost AI workflow services small local businesses would pay for.',
      },
      innovation: {
        name: 'Innovation Agent (INNOVATE-009)',
        shortName: 'INNOVATE-009',
        role: 'Future AI Technologies & Evidence Roadmaps',
        description:
          'Evaluates Evolutionary AI, Self-Improving Architectures, AI Scientists, World Models, Multi-Agent Intelligence, Continual Learning, Autonomous Research, Advanced Reasoning, Open-Source Models, and Future Computing with evidence, cost, limitations, and roadmaps.',
        samplePrompt: 'Evaluate Evolutionary AI, World Models, Continual Learning, and New Open-Source Models for ZENVORA AI.',
      },
      data_intelligence: {
        name: 'Data Intelligence Agent',
        shortName: 'Data Intel',
        role: 'Analytics, Metrics & Telemetry Pipelines',
        description:
          'Audits schemas, KPI tracking, structured datasets, and SQLite/RAG retrieval metrics without inventing numbers.',
        samplePrompt: 'Design a zero-cost SQLite metrics schema to measure agent latency, cache hit rate, and verification pass rate.',
      },
      video_production: {
        name: 'Video Production Agent',
        shortName: 'Video Prod',
        role: 'Video Prompts, Scenes, SRT & Storyboards',
        description:
          'Builds structured 6-scene video production packages with camera framing, voiceover scripts, SRT timing cues, and zero-cost ffmpeg/OpenShot fallbacks.',
        samplePrompt: 'Create a 30-second 9:16 cyberpunk vertical reel storyboard with Gujarati & English voiceover cues.',
      },
      voice_intelligence: {
        name: 'Voice Intelligence Agent',
        shortName: 'Voice Intel',
        role: 'STT/TTS Pipelines & Multilingual Speech',
        description:
          'Plans Whisper, Coqui XTTS, Piper TTS, and browser Web Speech voice architectures for English, Hindi, and Gujarati.',
        samplePrompt: 'Design a $0 Gujarati, Hindi, and English voice pipeline comparing Web Speech API vs Whisper + Piper.',
      },
      language_intelligence: {
        name: 'Language Intelligence Agent',
        shortName: 'Lang Intel',
        role: 'EN / HI / GU Script & Cultural Localization',
        description:
          'Translates and adapts technical, UI, and script copy cleanly across English, Hindi (Devanagari), and Gujarati (ગુજરાતી) scripts.',
        samplePrompt: 'Localize an onboarding workflow cleanly across English, Hindi, and Gujarati with accurate script formatting.',
      },
      education: {
        name: 'Education Agent',
        shortName: 'Education',
        role: 'Curriculum, Step-by-Step Tutoring & Quizzes',
        description:
          'Builds structured learning paths, clear analogies, hands-on exercises, and mastery checkpoints for learners at any level.',
        samplePrompt: 'Create a 5-step beginner curriculum in Gujarati & English on how RAG and Knowledge Graphs work together.',
      },
      product_architect: {
        name: 'Product Architect Agent',
        shortName: 'Product Arch',
        role: 'UX Flows, System Specs & MVP Roadmaps',
        description:
          'Translates ambiguous user goals into clean UI flows, API contracts, data models, and phased MVP architecture specs.',
        samplePrompt: 'Architect a single-page dashboard UX and API contract for real-time multi-agent status auditing.',
      },
      customer_support: {
        name: 'Customer Support Agent',
        shortName: 'Support',
        role: 'Empathetic Troubleshooting & Runbooks',
        description:
          'Resolves user blockers quickly with calm diagnostics, clear step-by-step troubleshooting, and concise escalation notes.',
        samplePrompt: 'Write a calm diagnostic checklist for users seeing 429 rate limits or offline fallback mode.',
      },
      finance_intelligence: {
        name: 'Finance Intelligence Agent',
        shortName: 'Finance',
        role: 'Unit Economics, API Budgets & Cost Controls',
        description:
          'Models token spend, free-tier quotas, caching ROI, and $0-first architectural cost controls with strict compliance disclaimers.',
        samplePrompt: 'Calculate monthly token cost savings from prompt caching and local $0 fallbacks at 1,000 tasks/day.',
      },
      testing: {
        name: 'Testing Agent',
        shortName: 'Testing',
        role: 'Automated QA, Edge Cases & Regression Suites',
        description:
          'Designs unit, integration, contract, and failure-injection test plans to catch regressions before release.',
        samplePrompt: 'Write an edge-case QA checklist for webhook timeouts, invalid JSON, and SQLite persistence read-backs.',
      },
      strategy: {
        name: 'Strategy Agent',
        shortName: 'Strategy',
        role: 'Prioritized Execution & Competitive Positioning',
        description:
          'Ranks high-impact initiatives by leverage, cost, risk, and dependencies to guide autonomous platform evolution.',
        samplePrompt: 'Prioritize the top 5 free AI integrations to upgrade ZENVORA AI capabilities over the next 30 days.',
      },
    },
    chat: {
      conversationsTitle: 'Conversations',
      searchConversations: 'Search history…',
      noConversations: 'No saved conversations yet. Send a message to start.',
      masterBrainToggle: 'Master Brain Plan',
      masterBrainHint: 'Automatically decomposes requests into a step-by-step multi-agent plan',
      inputPlaceholder: 'Message ZENVORA AI in English, Hindi, or Gujarati…',
      send: 'Send',
      preparePlan: 'Plan Only',
      sending: 'Master Brain is thinking and coordinating agents…',
      planning: 'Preparing structured Master Brain task plan…',
      emptyTitle: 'Start a Master Brain Session',
      emptyBody:
        'Choose a language and an agent, or keep Master Brain active to generate structured task plans automatically.',
      saveToMemory: 'Save to Memory',
      savedToMemory: 'Saved to Memory',
      exportMarkdown: 'Export',
      deleteConversation: 'Delete',
      taskPlanTitle: 'Master Brain Task Plan',
      executeStep: 'Execute Step',
      runAllSteps: 'APPROVE & EXECUTE',
      executingAll: 'Executing Workflow…',
      pauseExecution: 'Pause',
      resumeExecution: 'Resume',
      stopExecution: 'Stop',
      confirmAndContinue: 'Confirm & Continue',
      skipStep: 'Skip Step',
      retryingStep: 'Retrying',
      pausedLabel: 'Paused',
      stoppedLabel: 'Stopped',
      waitingConfirmation: 'Confirmation Required',
      stageProgressLabel: 'Autonomous 7-Stage Pipeline',
      finalizingImprove: 'Finalizing Stage 7 (IMPROVE)…',
      improvementTitle: 'Stage 7 — Continuous Improvement',
      stepCompleted: 'Completed',
      stepPending: 'Pending',
      stepFailed: 'Failed',
      stepRunning: 'Running',
      stepSkipped: 'Skipped',
      retry: 'Retry',
    },
    agentDashboard: {
      title: 'Multi-Agent Command Fleet',
      subtitle:
        'Invoke any specialist agent directly or manage long-term knowledge inside the Memory Vault.',
      promptLabel: 'Specialist Task Prompt',
      promptPlaceholder: 'Describe the task for this specialist agent…',
      runAgent: 'Run Agent',
      running: 'Executing specialist agent…',
      latestOutput: 'Agent Output',
      recentRuns: 'Recent Agent Executions',
      noRuns: 'No executions recorded for this agent yet.',
      memoryVaultTitle: 'Persistent Memory Vault',
      memoryVaultSubtitle:
        'Every entry saved here is injected into Master Brain and specialist prompts automatically.',
      addMemory: 'Save Memory',
      memoryTitlePlaceholder: 'Memory title (e.g., Primary Stack)',
      memoryContentPlaceholder: 'Fact, preference, or standing instruction…',
      memoryCategory: 'Category',
      noMemories: 'Your Memory Vault is empty. Add preferences or project context above.',
    },
    taskCenter: {
      title: 'Autonomous Task & Browser Center',
      subtitle:
        'Execute natural-language missions across Master Brain, Secure Browser Agent, Memory Vault, and Verification Agent with persistent states, approvals, and Stop Task control.',
      instructionPlaceholder:
        'Enter an autonomous mission in English, Hindi, or Gujarati (e.g., Open https://example.com and summarize the page)…',
      startTask: 'Start Task',
      starting: 'Running…',
      pauseTask: 'Pause',
      resumeTask: 'Resume',
      stopTask: 'Stop Task',
      approveAction: 'Approve & Continue',
      rejectAction: 'Reject & Stop',
      approvalNeeded: 'Explicit User Approval Required',
      browserActionsTitle: 'Live Browser Actions',
      screenshotsTitle: 'Browser Screenshots (Redacted)',
      noTasks: 'No autonomous tasks executed yet. Start a mission above.',
      closeSession: 'Close Browser Session',
      captureScreenshot: 'Include screenshot',
      allowedDomainsLabel: 'Allowed Domains (optional)',
      allowedDomainsPlaceholder: 'e.g., example.com, docs.python.org',
      blockedDomainsLabel: 'Blocked Domains (optional)',
      blockedDomainsPlaceholder: 'e.g., tracker.example, ads.example',
      domainHint: 'Comma-separated hostnames (no http:// or paths). Enforced by SSRF/domain policy.',
      agentLabel: 'Agent',
      videoAgentOption: 'Video Agent (video)',
      dispatchActivepiecesLabel: 'Dispatch via Activepieces webhook',
      activepiecesReady: 'Activepieces Connected',
      activepiecesUnconfigured: '$0 Local Mode (Activepieces unset)',
      dispatchNow: 'Dispatch to Activepieces',
      dispatching: 'Dispatching…',
      sendSampleTest: 'Send Sample (/test)',
      sendingSampleTest: 'Sending Sample…',
    },
    historyView: {
      title: 'Persistent Workspace Archive',
      subtitle: 'Browse saved conversations, Master Brain task plans, and specialist agent logs.',
      conversationsTab: 'Conversations',
      plansTab: 'Task Plans',
      runsTab: 'Agent Runs',
      openInChat: 'Open Chat',
      noPlans: 'No Master Brain task plans recorded yet.',
    },
    setupModal: {
      title: 'System Diagnostics & Deployment',
      subtitle: 'Verify Gemini connectivity, Cloud Firestore sync, and server setup.',
      cloudSyncSection: 'Cloud Persistence (Firebase Auth & Firestore)',
      diagnosticsSection: 'Live Server & Gemini Health',
      deploymentSection: 'Setup & Deployment Instructions',
      close: 'Close',
    },
    feedback: {
      chatSuccess: 'Response received and saved to database.',
      planCreated: 'Master Brain task plan prepared.',
      stepExecuted: 'Step executed by specialist agent.',
      agentExecuted: 'Agent task completed and logged.',
      memorySaved: 'Memory saved persistently.',
      memoryDeleted: 'Memory removed.',
      conversationDeleted: 'Conversation deleted.',
      connectionSuccess: 'Gemini API connection verified.',
      connectionFailed: 'Gemini connection check failed.',
      connectionConcurrency: 'Connection check already in progress (concurrency lock).',
      connectionRateLimited: 'Gemini API rate limit reached (HTTP 429).',
      copied: 'Copied to clipboard.',
      offlineModeBanner:
        'Offline mode active — saved chats and stored memories remain readable from local cache.',
      offlineWriteBlocked:
        'You are currently offline. Saved chats and memories are readable, and new Gemini or server DB writes require a connection.',
      duplicateBlocked:
        'A request is already in progress. Please wait a moment before submitting again.',
      rateLimitFallbackSaved:
        'Gemini extraction hit rate limit (429); saved your approved note directly to SQLite Memory Vault.',
    },
    videoStudio: {
      title: 'AI Video Prompt Generator',
      subtitle:
        'Turn any topic, story, or cartoon scene in Gujarati, Hindi, or English into copy-ready video prompts formatted for Kling, Luma, Runway, and Pika — with zero-cost fallback.',
      topicLabel: 'Topic, Story, or Cartoon Scene (English / हिन्दी / ગુજરાતી)',
      topicPlaceholder:
        'Describe a story, topic, or cartoon scene in English, Hindi, or Gujarati…',
      sampleLabel: 'Try a multilingual starter scene',
      samples: [
        {
          label: 'Gujarati Cartoon (9:16)',
          topic:
            'એક નાનકડો છોકરો અને તેનો રોબોટ મિત્ર સવારના સૂર્યોદય સમયે જંગલમાં ખોવાયેલા મંદિર તરફ ચાલે છે. અચાનક એક મોર નાચે છે અને આકાશમાં તારાઓ જેવો પ્રકાશ ફેલાય છે.',
          style: 'cartoon',
          aspectRatio: '9:16',
        },
        {
          label: 'Hindi Village Drone (16:9)',
          topic:
            'एक छोटा किसान बारिश के बाद अपने हरे खेत में ड्रोन उड़ाता है और पूरा गाँव खुश होकर मुस्कुराता है।',
          style: '3d',
          aspectRatio: '16:9',
        },
        {
          label: 'English Sci-Fi (16:9)',
          topic:
            'An Indian aerospace engineer activates a holographic solar satellite over twilight Mumbai harbor as futuristic ships glide across glowing ocean waves.',
          style: 'realistic',
          aspectRatio: '16:9',
        },
      ],
      styleLabel: 'Visual Style',
      styles: { cartoon: 'Cartoon', '3d': '3D CGI', realistic: 'Realistic' },
      aspectRatioLabel: 'Aspect Ratio',
      durationLabel: 'Duration / Clip',
      clipsLabel: 'Clips',
      platformLabel: 'Target AI Video Generator',
      allPlatforms: 'All Platforms',
      modeLabel: 'Generation Engine',
      modeZeroCost: 'Zero-Cost Local ($0)',
      modeAiEnhanced: 'AI-Enhanced (with $0 fallback)',
      generateButton: 'Generate Copy-Ready Prompts',
      generating: 'Directing scenes & camera prompts…',
      copyPrompt: 'Copy',
      copied: 'Copied',
      copyAll: 'Copy All Prompts',
      downloadTxt: 'Download .txt',
      openStudioAction: 'Video Prompt Studio',
      cameraLabel: 'Camera Movement',
      lightingLabel: 'Lighting',
      contextLabel: 'Scene Beat',
      masterPromptLabel: 'Master Universal Prompt',
      negativePromptLabel: 'Negative Prompt',
      emptyStateTitle: 'Direct Your Scenes in Any Language',
      emptyStateBody:
        'Enter a Gujarati, Hindi, or English story above and pick cartoon, 3D, or realistic style. Every clip gets camera motion, lighting, and one-click copy prompts for Kling, Luma, Runway, and Pika.',
      automationPanel: {
        title: 'Send to Automation (Webhook / JSON)',
        subtitle:
          'Package the generated script, scene video prompts, and timed SRT subtitles into clean JSON. Post to your own webhook URL, or copy/download the JSON at $0 cost when no webhook is set.',
        webhookUrlLabel: 'Webhook URL (Optional — leave empty for $0 JSON Copy / Download)',
        webhookUrlPlaceholder: 'https://hook.example.com/your-automation-webhook',
        optionalAuthToggle: 'Optional Auth Header (session-only, never saved)',
        headerNameLabel: 'Header Name',
        headerValueLabel: 'Header Value / Token',
        headerSecretNote:
          'Never stored in database or browser storage. Sent only with this webhook request.',
        sendWebhookButton: 'Send to Webhook',
        prepareJsonButton: 'Verify & Package JSON ($0)',
        sendingWebhook: 'Sending JSON payload…',
        copyJsonButton: 'Copy JSON',
        downloadJsonButton: 'Download .json',
        copySrtButton: 'Copy SRT',
        showJsonPreview: 'Inspect JSON Payload',
        hideJsonPreview: 'Hide JSON Preview',
        manualActionTitle: 'Manual Browser Action or Login Required',
      },
      modalPanel: {
        title: 'Modal API Endpoint & Key (Optional)',
        subtitle:
          'Connect your own Modal endpoint and API key/token for this session. If no Modal key/quota is available or an error occurs, $0 prompt, JSON, and SRT fallback stays active.',
        endpointLabel: 'Modal Endpoint URL',
        endpointPlaceholder: 'https://your-workspace--vishwa-video.modal.run',
        apiKeyLabel: 'Modal API Key / Token',
        apiKeyPlaceholder: 'Paste Modal API key/token (session-only, never hardcoded)',
        saveButton: 'Save Modal Config',
        saving: 'Saving…',
        clearButton: 'Clear',
        modeModal: 'Modal API ($0 Fallback)',
        runModalButton: 'Run on Modal API',
        runningModal: 'Calling Modal…',
        statusReady: 'Modal Ready',
        statusFallback: '$0 Fallback Active',
        securityNote:
          'Stored only in server memory for your active session, validated against unsafe internal URLs, and never echoed in previews.',
        openVideoLink: 'Open Modal Output Video',
      },
    },
    voice: {
      title: 'ZENVORA Voice Neural Link',
      subtitle: 'Speak in English, Hindi, or Gujarati with real-time browser speech synthesis',
      toggleButton: 'Voice',
      tapToSpeak: 'Tap to Speak',
      listeningNow: 'Listening…',
      speakingNow: 'Speaking…',
      stopSpeaking: 'Stop Audio',
      readAloud: 'Read Aloud',
      autoReadLabel: 'Auto-read replies',
      autoSendLabel: 'Auto-send voice',
      unsupportedHint:
        'Speech recognition is unavailable in this browser context. Text chat and speech playback remain active.',
      close: 'Close Voice Console',
    },
    controlCenter: {
      title: 'Master Brain Control Center',
      subtitle: 'Direct neural routing to core execution pillars, 3D voice mode, and 21 specialist agents',
      corePillarsTitle: 'Core Neural Modules',
      voiceQuickButton: 'Launch Voice Mode',
      masterBrainButton: 'Open Master Brain',
      showAllAgents: 'View All 22 Agents',
      hideExtraAgents: 'Show Core Pillars',
      unlimitedChatsNote: 'Unlimited conversation turns · Respects live provider quotas & $0 local resilience',
    },
    appBuilder: {
      title: 'ZENVORA App Builder',
      subtitle: 'One-prompt autonomous Website and Android App creation, live preview, diagnostics, and export',
      websiteTab: 'Website',
      androidTab: 'App',
      gameTab: 'Game',
      fullstackTab: 'Full Project',
      promptPlaceholder: 'Describe your website or Android app in English, Hindi, or Gujarati...',
      generateBtn: 'Build Project',
      generating: 'Building Project...',
      desktopView: 'Desktop (1440px)',
      tabletView: 'Tablet (768px)',
      mobileView: 'Mobile (375px)',
      codeEditor: 'Code Editor',
      livePreview: 'Live Sandbox Preview',
      diagnostics: 'Diagnostics & Tests',
      autoRepair: 'Auto-Repair',
      repaired: 'Repaired',
      exportZip: 'Download ZIP',
      projectHistory: 'Saved Projects',
      noProjects: 'No generated projects yet. Enter a prompt above to create one.',
      startersTitle: 'Quick-Start Prompts',
      readyStatus: 'Ready',
      errorStatus: 'Issues Detected',
      filesCount: 'Files',
      previewNote: 'Isolated sandboxed runtime preview with responsive viewport switching',
      androidHonestNotice: 'Full Kotlin & Jetpack Compose project source. Run in Android Studio to build APK.',
    },
  },
  hi: {
    brand: 'ZENVORA AI',
    tagline: 'यूनिवर्सल मास्टर ब्रेन · Core v1.0',
    nav: {
      home: 'होम',
      chat: 'ब्रेन चैट',
      prompts: 'वीडियो प्रॉम्प्ट',
      agents: 'एजेंट्स',
      history: 'इतिहास',
      setup: 'सिस्टम और सेटअप',
      newSession: 'नया सत्र',
      appBuilder: 'ऐप बिल्डर',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'ZENVORA AI · 3D न्यूरल इकोसिस्टम',
      title: '21 विशेषज्ञ एजेंट्स के साथ एक समन्वित मास्टर ब्रेन',
      subtitle:
        'ZENVORA AI UNDERSTAND → ANALYZE → RESEARCH → PLAN → EXECUTE → VERIFY → IMPROVE चक्र द्वारा Research, Solver, Coding, Verification, Creative, Automation, Memory, Security, Business और Innovation एजेंट्स को अंग्रेज़ी, हिन्दी और गुजराती में समन्वित करता है।',
      promptPlaceholder: 'ZENVORA AI से शोध, योजना, ऑटोमेशन, सुरक्षा, कोडिंग या समस्या हल करने को कहें…',
      launchButton: 'मास्टर ब्रेन से पूछें',
      openAgentsButton: 'एजेंट फ्लीट खोलें',
      samplePromptsLabel: 'मास्टर ब्रेन के लिए उदाहरण प्रश्न चुनें',
      samples: [
        'ऑफ़लाइन-फ़र्स्ट एंड्रॉइड नोट्स ऐप के लिए सिंक और डेटाबेस आर्किटेक्चर डिज़ाइन करें',
        'हाई-राइट IoT डेटा के लिए सर्वश्रेष्ठ ओपन-सोर्स डेटाबेस की तुलना करें',
        'TypeScript, Express API और सिस्टम डिज़ाइन सीखने का 4-सप्ताह का रोडमैप बनाएं',
      ],
    },
    metrics: {
      conversations: 'सहेजी गई चैट',
      memories: 'मेमोरी वॉल्ट',
      taskPlans: 'कार्य योजनाएँ',
      agentRuns: 'एजेंट रन',
    },
    connectivity: {
      title: 'लाइव इन्फ्रास्ट्रक्चर और कनेक्शन जाँच',
      testButton: 'Gemini कनेक्शन जाँचें',
      testing: 'Gemini जाँच जारी…',
      geminiReady: 'Gemini तैयार है',
      geminiMissing: 'API कुंजी अनुपलब्ध',
      sqliteReady: 'SQLite डेटाबेस सक्रिय',
      cloudSyncOn: 'Firestore क्लाउड सिंक सक्रिय',
      cloudSyncGuest: 'लोकल SQLite मोड (क्लाउड सिंक के लिए साइन इन करें)',
      signInGoogle: 'Google से साइन इन करें',
      signOut: 'साइन आउट',
    },
    agents: {
      master: {
        name: 'मास्टर ब्रेन',
        shortName: 'मास्टर',
        role: 'ऑर्केस्ट्रेटर और प्लानर',
        description:
          'उपयोगकर्ता के उद्देश्य को समझता है, जटिल लक्ष्यों को चरणबद्ध योजना में बदलता है और विशेषज्ञ एजेंट्स को निर्देश देता है।',
        samplePrompt: 'बहुभाषी ग्राहक सहायता पोर्टल के लिए संपूर्ण लॉन्च योजना तैयार करें।',
      },
      research: {
        name: 'रिसर्च एजेंट (RESEARCH-001)',
        shortName: 'RESEARCH-001',
        role: 'स्वायत्त AI अनुसंधान और सत्यापित रिपोर्ट',
        description:
          'नई AI तकनीकों की खोज करता है, तथ्यों को सत्यापित करता है, $0 मुफ़्त विकल्प पहचानता है और Master Brain के लिए 11-भाग वाली RESEARCH-001 रिपोर्ट तैयार करता है।',
        samplePrompt: 'ZENVORA AI के लिए स्व-सुधार AI एजेंट, मल्टी-मॉडल ऑर्केस्ट्रेशन और मुफ़्त ओपन-सोर्स विकल्पों पर शोध करें।',
      },
      browser: {
        name: 'ब्राउज़र एजेंट (BROWSER-010)',
        shortName: 'BROWSER-010',
        role: 'वेबसाइट शोध एवं अनुमत ब्राउज़र कार्य',
        description:
          'वेबसाइट खोजता है, सार्वजनिक जानकारी निकालता है, सेवाओं की तुलना करता है, आधिकारिक दस्तावेज़ ढूंढता है, ऑटोमेशन अवसर पहचानता है और बिना वास्तविक पुष्टि के किसी क्लिक या सबमिट का दावा नहीं करता।',
        samplePrompt: 'https://example.com खोलें, सार्वजनिक सामग्री निकालें और ऑटोमेशन अवसर पहचानें।',
      },
      coding: {
        name: 'कोडिंग एजेंट',
        shortName: 'कोडिंग',
        role: 'आर्किटेक्चर और इंजीनियरिंग',
        description:
          'TypeScript, Python, Express API और डेटाबेस स्कीमा के लिए सुरक्षित, प्रोडक्शन-स्तरीय कोड लिखता है।',
        samplePrompt: 'क्लीन एरर हैंडलिंग के साथ TypeScript में रेट-लिमिटेड Express मिडलवेयर लिखें।',
      },
      memory: {
        name: 'मेमोरी एजेंट',
        shortName: 'मेमोरी',
        role: 'स्थायी संदर्भ वॉल्ट',
        description:
          'उपयोगकर्ता की प्राथमिकताओं, प्रोजेक्ट तथ्यों और स्थायी निर्देशों को सभी सत्रों में सुरक्षित रखता है।',
        samplePrompt: 'मेरे ऐप्स में मानकीकरण के लिए प्रमुख आर्किटेक्चर निर्णयों का सारांश बनाएं।',
      },
      verification: {
        name: 'वेरिफिकेशन एजेंट',
        shortName: 'वेरिफाई',
        role: 'ऑडिट और लॉजिक जाँच',
        description:
          'योजनाओं, कोड और तथ्यों की तार्किक त्रुटियों, सुरक्षा जोखिमों और एज-केस के लिए जाँच करता है।',
        samplePrompt: 'मोबाइल ब्राउज़र पर JWT ऑथेंटिकेशन फ़्लो की सामान्य सुरक्षा कमियों का ऑडिट करें।',
      },
      solver: {
        name: 'प्रॉब्लम सॉल्वर',
        shortName: 'सॉल्वर',
        role: 'मूल कारण और समाधान',
        description:
          'कठिन तकनीकी या गणितीय समस्याओं का मूल कारण पहचानकर चरणबद्ध समाधान प्रदान करता है।',
        samplePrompt: 'WebSocket रीकनेक्ट लूप मोबाइल बैटरी क्यों ख़त्म करता है और इसका समाधान क्या है?',
      },
      creative: {
        name: 'क्रिएटिव एजेंट',
        shortName: 'क्रिएटिव',
        role: 'विचार, स्क्रिप्ट और सामग्री',
        description:
          'मौलिक विचार, बहुभाषी स्क्रिप्ट, स्टोरीबोर्ड हुक और उपयोगी कंटेंट संरचना तैयार करता है।',
        samplePrompt: '3 विज़ुअल हुक के साथ 30-सेकंड की हिन्दी व अंग्रेज़ी उत्पाद स्क्रिप्ट लिखें।',
      },
      automation: {
        name: 'ऑटोमेशन एजेंट',
        shortName: 'ऑटोमेट',
        role: 'स्वचालित वर्कफ़्लो योजना',
        description:
          'वेबहुक, Activepieces फ़्लो, JSON/SRT और शून्य-लागत ऑटोमेशन पाइपलाइन की विश्वसनीय योजना बनाता है।',
        samplePrompt: '/test सैंपल जाँच और $0 फ़ॉलबैक के साथ Activepieces वेबहुक वर्कफ़्लो डिज़ाइन करें।',
      },
      security: {
        name: 'सुरक्षा एजेंट',
        shortName: 'सुरक्षा',
        role: 'जोखिम और डेटा सुरक्षा',
        description:
          'सीक्रेट लीक, SSRF/इंजेक्शन जोखिम और डेटा सुरक्षा कमियों की पहचान कर ठोस सुरक्षा उपाय सुझाता है।',
        samplePrompt: 'API कुंजी सुरक्षा, SSRF और प्रॉम्प्ट इंजेक्शन के लिए मल्टी-टेनेंट AI सर्वर का ऑडिट करें।',
      },
      business: {
        name: 'बिज़नेस एजेंट',
        shortName: 'बिज़नेस',
        role: 'वैध आय और रणनीति',
        description:
          'वैध, नैतिक आय के अवसर, व्यावहारिक SaaS मॉडल और शून्य-लागत सत्यापन योजनाएँ खोजता है।',
        samplePrompt: 'स्थानीय व्यवसायों के लिए 3 वैध, शून्य-लागत AI वर्कफ़्लो सेवाओं का प्रस्ताव दें।',
      },
      innovation: {
        name: 'नवाचार एजेंट (INNOVATE-009)',
        shortName: 'INNOVATE-009',
        role: 'भविष्य की AI तकनीक व साक्ष्य रोडमैप',
        description:
          'Evolutionary AI, Self-Improving Architectures, AI Scientists, World Models, Multi-Agent Intelligence, Continual Learning, Autonomous Research, Advanced Reasoning और Open-Source Models का साक्ष्य, लागत, सीमाएँ व रोडमैप विश्लेषित करता है।',
        samplePrompt: 'ZENVORA AI के लिए Evolutionary AI, World Models, Continual Learning और नए Open-Source Models का मूल्यांकन करें।',
      },
      data_intelligence: {
        name: 'डेटा इंटेलिजेंस एजेंट',
        shortName: 'डेटा',
        role: 'एनालिटिक्स, मेट्रिक्स और टेलीमेट्री',
        description:
          'बिना काल्पनिक आंकड़ों के डेटाबेस स्कीमा, KPI ट्रैकिंग और SQLite/RAG पुनर्प्राप्ति मेट्रिक्स का विश्लेषण करता है।',
        samplePrompt: 'एजेंट लेटेंसी, कैश हिट रेट और सत्यापन दर मापने के लिए $0 SQLite मेट्रिक्स स्कीमा डिज़ाइन करें।',
      },
      video_production: {
        name: 'वीडियो प्रोडक्शन एजेंट',
        shortName: 'वीडियो',
        role: 'वीडियो प्रॉम्प्ट, दृश्य, SRT व स्टोरीबोर्ड',
        description:
          'कैमरा फ़्रेमिंग, वॉइसओवर स्क्रिप्ट, SRT टाइमिंग और $0 ffmpeg/OpenShot फ़ॉलबैक के साथ संरचित वीडियो पैकेज बनाता है।',
        samplePrompt: 'हिन्दी व अंग्रेज़ी वॉइसओवर के साथ 30-सेकंड का 9:16 साइबरपंक रील स्टोरीबोर्ड तैयार करें।',
      },
      voice_intelligence: {
        name: 'वॉइस इंटेलिजेंस एजेंट',
        shortName: 'वॉइस',
        role: 'STT/TTS पाइपलाइन और बहुभाषी आवाज़',
        description:
          'अंग्रेज़ी, हिन्दी और गुजराती के लिए Whisper, Coqui XTTS, Piper TTS और Web Speech API की योजना बनाता है।',
        samplePrompt: 'गुजराती, हिन्दी और अंग्रेज़ी के लिए Web Speech बनाम Whisper + Piper की $0 वॉइस पाइपलाइन डिज़ाइन करें।',
      },
      language_intelligence: {
        name: 'लैंग्वेज इंटेलिजेंस एजेंट',
        shortName: 'भाषा',
        role: 'EN / HI / GU लिपि और सांस्कृतिक अनुवाद',
        description:
          'अंग्रेज़ी, हिन्दी (देवनागरी) और गुजराती (ગુજરાતી) के बीच तकनीकी, UI और स्क्रिप्ट सामग्री का सटीक अनुवाद करता है।',
        samplePrompt: 'एक ऑनबोर्डिंग वर्कफ़्लो को अंग्रेज़ी, हिन्दी और गुजराती लिपि में सटीक रूप से स्थानीयकृत करें।',
      },
      education: {
        name: 'एजुकेशन एजेंट',
        shortName: 'शिक्षा',
        role: 'पाठ्यक्रम, चरणबद्ध ट्यूटरिंग और क्विज़',
        description:
          'सरल उदाहरणों, अभ्यास और मूल्यांकन बिंदुओं के साथ किसी भी विषय का संरचित शिक्षण पथ तैयार करता है।',
        samplePrompt: 'RAG और Knowledge Graph कैसे साथ काम करते हैं, इस पर हिन्दी व अंग्रेज़ी में 5-चरणीय पाठ्यक्रम बनाएं।',
      },
      product_architect: {
        name: 'प्रोडक्ट आर्किटेक्ट एजेंट',
        shortName: 'आर्किटेक्ट',
        role: 'UX फ़्लो, सिस्टम स्पेक्स और MVP रोडमैप',
        description:
          'उपयोगकर्ता लक्ष्यों को स्पष्ट UI फ़्लो, API कॉन्ट्रैक्ट, डेटा मॉडल और चरणबद्ध MVP आर्किटेक्चर में बदलता है।',
        samplePrompt: 'रीयल-टाइम मल्टी-एजेंट स्थिति ऑडिट के लिए एक सिंगल-पेज डैशबोर्ड UX और API कॉन्ट्रैक्ट डिज़ाइन करें।',
      },
      customer_support: {
        name: 'कस्टमर सपोर्ट एजेंट',
        shortName: 'सपोर्ट',
        role: 'समस्या निवारण और हेल्प रनबुक',
        description:
          'शांत निदान, स्पष्ट चरणबद्ध ट्रबलशूटिंग और संक्षिप्त एस्केलेशन नोट्स के साथ उपयोगकर्ता समस्याओं को हल करता है।',
        samplePrompt: '429 रेट लिमिट या ऑफ़लाइन फ़ॉलबैक मोड दिखने पर उपयोगकर्ताओं के लिए निदान चेकलिस्ट लिखें।',
      },
      finance_intelligence: {
        name: 'फाइनेंस इंटेलिजेंस एजेंट',
        shortName: 'फाइनेंस',
        role: 'यूनिट इकोनॉमिक्स, API बजट व लागत नियंत्रण',
        description:
          'टोकन खर्च, मुफ़्त कोटा, कैशिंग ROI और $0-प्रथम लागत नियंत्रण का मॉडल तैयार करता है।',
        samplePrompt: '1,000 कार्य/दिन पर प्रॉम्प्ट कैशिंग और $0 फ़ॉलबैक से मासिक टोकन बचत की गणना करें।',
      },
      testing: {
        name: 'टेस्टिंग एजेंट',
        shortName: 'टेस्टिंग',
        role: 'स्वचालित QA, एज-केस और रिग्रेशन सूट',
        description:
          'रिलीज़ से पहले बग पकड़ने के लिए यूनिट, इंटीग्रेशन, कॉन्ट्रैक्ट और फेल्योर-इंजेक्शन टेस्ट प्लान बनाता है।',
        samplePrompt: 'वेबहुक टाइमआउट, अमान्य JSON और SQLite रीड-बैक जाँच के लिए QA एज-केस चेकलिस्ट लिखें।',
      },
      strategy: {
        name: 'स्ट्रैटेजी एजेंट',
        shortName: 'रणनीति',
        role: 'प्राथमिकता निष्पादन और विकास रणनीति',
        description:
          'प्लेटफ़ॉर्म विकास का मार्गदर्शन करने के लिए प्रभाव, लागत, जोखिम और निर्भरता के आधार पर पहलों को रैंक करता है।',
        samplePrompt: 'अगले 30 दिनों में ZENVORA AI को अपग्रेड करने के लिए शीर्ष 5 मुफ़्त AI एकीकरणों को प्राथमिकता दें।',
      },
    },
    chat: {
      conversationsTitle: 'वार्तालाप इतिहास',
      searchConversations: 'इतिहास खोजें…',
      noConversations: 'अभी कोई सहेजी गई चैट नहीं है। शुरू करने के लिए संदेश भेजें।',
      masterBrainToggle: 'मास्टर ब्रेन प्लान',
      masterBrainHint: 'अनुरोध को स्वतः चरणबद्ध मल्टी-एजेंट योजना में विभाजित करता है',
      inputPlaceholder: 'अंग्रेज़ी, हिन्दी या गुजराती में ZENVORA AI को संदेश लिखें…',
      send: 'भेजें',
      preparePlan: 'केवल योजना',
      sending: 'मास्टर ब्रेन सोच रहा है और एजेंट्स के साथ समन्वय कर रहा है…',
      planning: 'संरचित मास्टर ब्रेन कार्य योजना तैयार हो रही है…',
      emptyTitle: 'मास्टर ब्रेन सत्र शुरू करें',
      emptyBody:
        'भाषा और एजेंट चुनें, या स्वचालित कार्य योजना बनाने के लिए मास्टर ब्रेन सक्रिय रखें।',
      saveToMemory: 'मेमोरी में सहेजें',
      savedToMemory: 'मेमोरी में सहेजा गया',
      exportMarkdown: 'निर्यात',
      deleteConversation: 'हटाएं',
      taskPlanTitle: 'मास्टर ब्रेन कार्य योजना',
      executeStep: 'चरण चलाएं',
      runAllSteps: 'APPROVE & EXECUTE (मंज़ूर करें और चलाएं)',
      executingAll: 'स्वायत्त निष्पादन जारी…',
      pauseExecution: 'रोकें (Pause)',
      resumeExecution: 'फिर शुरू करें (Resume)',
      stopExecution: 'बंद करें (Stop)',
      confirmAndContinue: 'पुष्टि करें और आगे बढ़ें',
      skipStep: 'चरण छोड़ें',
      retryingStep: 'पुनः प्रयास',
      pausedLabel: 'रुका हुआ',
      stoppedLabel: 'रोका गया',
      waitingConfirmation: 'पुष्टि आवश्यक',
      stageProgressLabel: '7-चरणीय स्वायत्त पाइपलाइन',
      finalizingImprove: 'चरण 7 (IMPROVE) पूर्ण किया जा रहा है…',
      improvementTitle: 'चरण 7 — निरंतर सुधार (IMPROVE)',
      stepCompleted: 'पूर्ण',
      stepPending: 'लंबित',
      stepFailed: 'विफल',
      stepRunning: 'चल रहा है',
      stepSkipped: 'छोड़ा गया',
      retry: 'पुनः प्रयास',
    },
    agentDashboard: {
      title: 'मल्टी-एजेंट कमांड फ्लीट',
      subtitle:
        'किसी भी विशेषज्ञ एजेंट को सीधे कार्य दें या मेमोरी वॉल्ट में दीर्घकालिक ज्ञान प्रबंधित करें।',
      promptLabel: 'विशेषज्ञ कार्य निर्देश',
      promptPlaceholder: 'इस विशेषज्ञ एजेंट के लिए कार्य लिखें…',
      runAgent: 'एजेंट चलाएं',
      running: 'विशेषज्ञ एजेंट कार्य कर रहा है…',
      latestOutput: 'एजेंट आउटपुट',
      recentRuns: 'हाल के एजेंट निष्पादन',
      noRuns: 'इस एजेंट के लिए अभी कोई निष्पादन दर्ज नहीं है।',
      memoryVaultTitle: 'स्थायी मेमोरी वॉल्ट',
      memoryVaultSubtitle:
        'यहाँ सहेजी गई प्रत्येक जानकारी मास्टर ब्रेन और सभी एजेंट्स को स्वतः उपलब्ध होती है।',
      addMemory: 'मेमोरी सहेजें',
      memoryTitlePlaceholder: 'मेमोरी शीर्षक (जैसे, मुख्य टेक स्टैक)',
      memoryContentPlaceholder: 'तथ्य, प्राथमिकता या स्थायी निर्देश…',
      memoryCategory: 'श्रेणी',
      noMemories: 'आपका मेमोरी वॉल्ट खाली है। ऊपर प्राथमिकताएं या प्रोजेक्ट संदर्भ जोड़ें।',
    },
    taskCenter: {
      title: 'स्वायत्त कार्य एवं ब्राउज़र केंद्र',
      subtitle:
        'मास्टर ब्रेन, सुरक्षित ब्राउज़र एजेंट, मेमोरी और वेरिफिकेशन एजेंट के साथ स्थायी कार्य चलाएं, अनुमतियां नियंत्रित करें और कार्य रोकें।',
      instructionPlaceholder:
        'अंग्रेज़ी, हिन्दी या गुजराती में कार्य निर्देश लिखें (जैसे: https://example.com खोलें और सारांश निकालें)…',
      startTask: 'कार्य शुरू करें',
      starting: 'प्रगति पर…',
      pauseTask: 'रोकें (Pause)',
      resumeTask: 'फिर शुरू करें (Resume)',
      stopTask: 'कार्य रोकें',
      approveAction: 'स्वीकृत करें और जारी रखें',
      rejectAction: 'अस्वीकार करें और रोकें',
      approvalNeeded: 'उपयोगकर्ता की स्पष्ट स्वीकृति आवश्यक है',
      browserActionsTitle: 'लाइव ब्राउज़र क्रियाएँ',
      screenshotsTitle: 'ब्राउज़र स्क्रीनशॉट',
      noTasks: 'अभी कोई स्वायत्त कार्य नहीं चलाया गया है।',
      closeSession: 'ब्राउज़र सत्र बंद करें',
      captureScreenshot: 'स्क्रीनशॉट शामिल करें',
      allowedDomainsLabel: 'अनुमत डोमेन (वैकल्पिक)',
      allowedDomainsPlaceholder: 'उदा., example.com, docs.python.org',
      blockedDomainsLabel: 'अवरुद्ध डोमेन (वैकल्पिक)',
      blockedDomainsPlaceholder: 'उदा., tracker.example, ads.example',
      domainHint: 'कॉमा से अलग डोमेन नाम लिखें (http:// या पाथ नहीं)। सर्वर सुरक्षा नीति लागू होगी।',
      agentLabel: 'एजेंट',
      videoAgentOption: 'वीडियो एजेंट (video)',
      dispatchActivepiecesLabel: 'Activepieces वेबहुक पर भेजें',
      activepiecesReady: 'Activepieces कनेक्टेड',
      activepiecesUnconfigured: '$0 लोकल मोड (Activepieces सेट नहीं)',
      dispatchNow: 'Activepieces पर भेजें',
      dispatching: 'भेजा जा रहा है…',
      sendSampleTest: 'सैंपल भेजें (/test)',
      sendingSampleTest: 'सैंपल भेज रहे हैं…',
    },
    historyView: {
      title: 'स्थायी कार्यक्षेत्र संग्रह',
      subtitle: 'सहेजे गए वार्तालाप, मास्टर ब्रेन योजनाएँ और एजेंट लॉग देखें।',
      conversationsTab: 'वार्तालाप',
      plansTab: 'कार्य योजनाएँ',
      runsTab: 'एजेंट रन',
      openInChat: 'चैट खोलें',
      noPlans: 'अभी कोई कार्य योजना सहेजी नहीं गई है।',
    },
    setupModal: {
      title: 'सिस्टम डायग्नोस्टिक्स और डिप्लॉयमेंट',
      subtitle: 'Gemini कनेक्शन, Firestore सिंक और सर्वर सेटअप सत्यापित करें।',
      cloudSyncSection: 'क्लाउड सिंक (Firebase Auth और Firestore)',
      diagnosticsSection: 'लाइव सर्वर और Gemini स्थिति',
      deploymentSection: 'सेटअप और डिप्लॉयमेंट निर्देश',
      close: 'बंद करें',
    },
    feedback: {
      chatSuccess: 'उत्तर प्राप्त हुआ और डेटाबेस में सहेजा गया।',
      planCreated: 'मास्टर ब्रेन कार्य योजना तैयार है।',
      stepExecuted: 'विशेषज्ञ एजेंट द्वारा चरण पूरा हुआ।',
      agentExecuted: 'एजेंट कार्य पूर्ण और लॉग किया गया।',
      memorySaved: 'मेमोरी स्थायी रूप से सहेजी गई।',
      memoryDeleted: 'मेमोरी हटाई गई।',
      conversationDeleted: 'वार्तालाप हटाया गया।',
      connectionSuccess: 'Gemini API कनेक्शन सत्यापित हुआ।',
      connectionFailed: 'Gemini कनेक्शन जाँच विफल रही।',
      connectionConcurrency: 'कनेक्शन जाँच पहले से चल रही है (कॉनकरेंसी लॉक)।',
      connectionRateLimited: 'Gemini API दर सीमा (HTTP 429) पहुँच गई है।',
      copied: 'क्लिपबोर्ड पर कॉपी किया गया।',
      offlineModeBanner:
        'ऑफ़लाइन मोड सक्रिय है — आपकी सहेजी गई चैट और संग्रहीत मेमोरी स्थानीय कैश से पढ़ी जा सकती हैं।',
      offlineWriteBlocked:
        'आप वर्तमान में ऑफ़लाइन हैं। सहेजी गई चैट और मेमोरी पढ़ी जा सकती हैं, लेकिन नए Gemini अनुरोधों के लिए इंटरनेट कनेक्शन आवश्यक है।',
      duplicateBlocked:
        'एक अनुरोध पहले से चल रहा है। कृपया दोबारा भेजने से पहले थोड़ा प्रतीक्षा करें।',
      rateLimitFallbackSaved:
        'Gemini एक्सट्रैक्शन में दर सीमा (429) आई; आपका स्वीकृत नोट सीधे SQLite मेमोरी वॉल्ट में सहेजा गया।',
    },
    videoStudio: {
      title: 'AI वीडियो प्रॉम्प्ट जनरेटर',
      subtitle:
        'गुजराती, हिन्दी या अंग्रेज़ी में किसी भी विषय, कहानी या कार्टून दृश्य को Kling, Luma, Runway और Pika के लिए कॉपी-रेडी वीडियो प्रॉम्प्ट में बदलें — ज़ीरो-कॉस्ट फ़ॉलबैक के साथ।',
      topicLabel: 'विषय, कहानी या कार्टून दृश्य (हिन्दी / ગુજરાતી / English)',
      topicPlaceholder: 'हिन्दी, गुजराती या अंग्रेज़ी में अपनी कहानी या दृश्य लिखें…',
      sampleLabel: 'बहुभाषी उदाहरण चुनें',
      samples: [
        {
          label: 'हिन्दी कार्टून (9:16)',
          topic:
            'एक छोटा लड़का और उसका रोबोट दोस्त सुबह जंगल में चमकते मंदिर की खोज करते हैं। बारिश के बाद मोर नाचता है और दोनों खुश होते हैं।',
          style: 'cartoon',
          aspectRatio: '9:16',
        },
        {
          label: 'गुजराती कहानी (9:16)',
          topic:
            'એક નાનકડો છોકરો અને તેનો રોબોટ મિત્ર સવારના સૂર્યોદય સમયે જંગલમાં ખોવાયેલા મંદિર તરફ ચાલે છે.',
          style: '3d',
          aspectRatio: '9:16',
        },
        {
          label: 'अंग्रेज़ी 3D दृश्य (16:9)',
          topic:
            'A miniature glowing peacock made of emerald glass awakens inside a futuristic night garden.',
          style: '3d',
          aspectRatio: '16:9',
        },
      ],
      styleLabel: 'वीडियो स्टाइल',
      styles: { cartoon: 'कार्टून', '3d': '3D CGI', realistic: 'रियलिस्टिक' },
      aspectRatioLabel: 'आस्पेक्ट रेशियो',
      durationLabel: 'क्लिप अवधि',
      clipsLabel: 'क्लिप्स',
      platformLabel: 'AI वीडियो प्लेटफ़ॉर्म',
      allPlatforms: 'सभी प्लेटफ़ॉर्म',
      modeLabel: 'जनरेशन इंजन',
      modeZeroCost: 'ज़ीरो-कॉस्ट लोकल ($0)',
      modeAiEnhanced: 'AI-संवर्धित ($0 फ़ॉलबैक सहित)',
      generateButton: 'कॉपी-रेडी प्रॉम्प्ट बनाएं',
      generating: 'दृश्य और कैमरा प्रॉम्प्ट तैयार हो रहे हैं…',
      copyPrompt: 'कॉपी करें',
      copied: 'कॉपी हो गया',
      copyAll: 'सभी प्रॉम्प्ट कॉपी करें',
      downloadTxt: '.txt डाउनलोड करें',
      openStudioAction: 'वीडियो प्रॉम्प्ट स्टूडियो',
      cameraLabel: 'कैमरा मूवमेंट',
      lightingLabel: 'लाइटिंग',
      contextLabel: 'दृश्य संदर्भ',
      masterPromptLabel: 'मास्टर यूनिवर्सल प्रॉम्प्ट',
      negativePromptLabel: 'नेगेटिव प्रॉम्प्ट',
      emptyStateTitle: 'किसी भी भाषा में वीडियो दृश्य निर्देशित करें',
      emptyStateBody:
        'ऊपर गुजराती, हिन्दी या अंग्रेज़ी में कहानी लिखें और कार्टून, 3D या रियलिस्टिक चुनें। हर क्लिप के लिए कैमरा, लाइटिंग और Kling, Luma, Runway, Pika के वन-क्लिक कॉपी प्रॉम्प्ट मिलेंगे।',
      automationPanel: {
        title: 'ऑटोमेशन पर भेजें — Send to Automation (Webhook / JSON)',
        subtitle:
          'तैयार स्क्रिप्ट, सीन वीडियो प्रॉम्प्ट्स और SRT सबटाइटल्स को साफ़ JSON में पैक करें। अपना वेबहुक URL दें या बिना वेबहुक के $0 लागत पर JSON कॉपी/डाउनलोड करें।',
        webhookUrlLabel: 'वेबहुक URL (वैकल्पिक — $0 JSON कॉपी/डाउनलोड के लिए खाली छोड़ें)',
        webhookUrlPlaceholder: 'https://hook.example.com/your-automation-webhook',
        optionalAuthToggle: 'वैकल्पिक ऑथ हेडर (केवल इस सत्र में, कभी सेव नहीं होता)',
        headerNameLabel: 'हेडर नाम',
        headerValueLabel: 'हेडर मान / टोकन',
        headerSecretNote: 'डेटाबेस या ब्राउज़र स्टोरेज में कभी सेव नहीं होता।',
        sendWebhookButton: 'वेबहुक पर भेजें',
        prepareJsonButton: 'JSON पैक तैयार करें ($0)',
        sendingWebhook: 'JSON पैलोड भेजा जा रहा है…',
        copyJsonButton: 'JSON कॉपी करें',
        downloadJsonButton: '.json डाउनलोड करें',
        copySrtButton: 'SRT कॉपी करें',
        showJsonPreview: 'JSON पूर्वावलोकन देखें',
        hideJsonPreview: 'JSON पूर्वावलोकन छिपाएं',
        manualActionTitle: 'मैनुअल ब्राउज़र क्रिया या लॉगिन आवश्यक',
      },
      modalPanel: {
        title: 'Modal API एंडपॉइंट और कुंजी (वैकल्पिक)',
        subtitle:
          'इस सत्र के लिए अपना Modal एंडपॉइंट और API कुंजी जोड़ें। यदि Modal कुंजी/कोटा नहीं है या त्रुटि आती है, तो $0 प्रॉम्प्ट, JSON और SRT फ़ॉलबैक सक्रिय रहता है।',
        endpointLabel: 'Modal एंडपॉइंट URL',
        endpointPlaceholder: 'https://your-workspace--vishwa-video.modal.run',
        apiKeyLabel: 'Modal API कुंजी / टोकन',
        apiKeyPlaceholder: 'Modal API कुंजी पेस्ट करें (केवल इस सत्र के लिए)',
        saveButton: 'Modal सहेजें',
        saving: 'सहेजा जा रहा है…',
        clearButton: 'हटाएं',
        modeModal: 'Modal API ($0 फ़ॉलबैक)',
        runModalButton: 'Modal API पर चलाएं',
        runningModal: 'Modal से जुड़ रहे हैं…',
        statusReady: 'Modal तैयार',
        statusFallback: '$0 फ़ॉलबैक सक्रिय',
        securityNote:
          'केवल सक्रिय सत्र के लिए सर्वर मेमोरी में सुरक्षित रहता है और कभी भी प्रीव्यू में प्रदर्शित नहीं होता।',
        openVideoLink: 'Modal आउटपुट वीडियो खोलें',
      },
    },
    voice: {
      title: 'ZENVORA वॉइस न्यूरल लिंक',
      subtitle: 'अंग्रेजी, हिन्दी या गुजराती में बोलकर संवाद करें और उत्तर सुनें',
      toggleButton: 'वॉइस',
      tapToSpeak: 'बोलने के लिए टैप करें',
      listeningNow: 'सुन रहे हैं…',
      speakingNow: 'बोल रहे हैं…',
      stopSpeaking: 'आवाज़ रोकें',
      readAloud: 'सुनें',
      autoReadLabel: 'उत्तर अपने आप बोलें',
      autoSendLabel: 'बोलते ही भेजें',
      unsupportedHint:
        'इस ब्राउज़र वातावरण में वॉइस इनपुट उपलब्ध नहीं है। टेक्स्ट चैट और वॉइस प्लेबैक सक्रिय हैं।',
      close: 'वॉइस पैनल बंद करें',
    },
    controlCenter: {
      title: 'मास्टर ब्रेन कंट्रोल सेंटर',
      subtitle: 'मुख्य एजेंट्स, 3D वॉइस इंटरफ़ेस और सभी 21 विशेषज्ञ मॉड्यूल का त्वरित नियंत्रण',
      corePillarsTitle: 'मुख्य न्यूरल मॉड्यूल',
      voiceQuickButton: 'वॉइस मोड शुरू करें',
      masterBrainButton: 'मास्टर ब्रेन खोलें',
      showAllAgents: 'सभी 22 एजेंट्स देखें',
      hideExtraAgents: 'मुख्य मॉड्यूल दिखाएं',
      unlimitedChatsNote: 'असीमित चैट संदेश · सक्रिय AI प्रोवाइडर कोटा और $0 लोकल फ़ॉलबैक का सम्मान',
    },
    appBuilder: {
      title: 'ज़ेनवोरा ऐप बिल्डर',
      subtitle: 'एक प्रॉम्प्ट से वेबसाइट और एंड्रॉयड ऐप निर्माण, लाइव प्रीव्यू, जांच और ZIP डाउनलोड',
      websiteTab: 'वेबसाइट',
      androidTab: 'ऐप',
      gameTab: 'गेम',
      fullstackTab: 'फुल प्रोजेक्ट',
      promptPlaceholder: 'अपनी वेबसाइट या ऐप का विवरण हिन्दी, गुजराती या अंग्रेजी में लिखें...',
      generateBtn: 'प्रोजेक्ट बनाएं',
      generating: 'प्रोजेक्ट बन रहा है...',
      desktopView: 'डेस्कटॉप (1440px)',
      tabletView: 'टैबलेट (768px)',
      mobileView: 'मोबाइल (375px)',
      codeEditor: 'कोड एडिटर',
      livePreview: 'लाइव सैंडबॉक्स प्रीव्यू',
      diagnostics: 'जांच और टेस्ट',
      autoRepair: 'ऑटो-रिपेयर',
      repaired: 'सुधार पूर्ण',
      exportZip: 'ZIP डाउनलोड',
      projectHistory: 'सहेजे गए प्रोजेक्ट',
      noProjects: 'अभी कोई प्रोजेक्ट नहीं है। ऊपर प्रॉम्प्ट दर्ज करके शुरुआत करें।',
      startersTitle: 'त्वरित शुरुआत प्रॉम्प्ट',
      readyStatus: 'तैयार',
      errorStatus: 'त्रुटि मिली',
      filesCount: 'फाइलें',
      previewNote: 'रेस्पॉन्सिव व्यूपोर्ट के साथ सुरक्षित सैंडबॉक्स प्रीव्यू',
      androidHonestNotice: 'पूर्ण कोटलिन और जेटपैक कंपोज़ सोर्स कोड। APK बनाने के लिए एंड्रॉयड स्टूडियो में चलाएं।',
    },
  },
  gu: {
    brand: 'ZENVORA AI',
    tagline: 'યુનિવર્સલ માસ્ટર બ્રેઈન · Core v1.0',
    nav: {
      home: 'હોમ',
      chat: 'બ્રેઈન ચેટ',
      prompts: 'વિડિયો પ્રોમ્પ્ટ',
      agents: 'એજન્ટ્સ',
      history: 'ઇતિહાસ',
      setup: 'સિસ્ટમ અને સેટઅપ',
      newSession: 'નવું સત્ર',
      appBuilder: 'એપ બિલ્ડર',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'ZENVORA AI · 3D ન્યુરલ ઇકોસિસ્ટમ',
      title: '21 નિષ્ણાત એજન્ટ્સ સાથેનું એક સંકલિત માસ્ટર બ્રેઈન',
      subtitle:
        'ZENVORA AI UNDERSTAND → ANALYZE → RESEARCH → PLAN → EXECUTE → VERIFY → IMPROVE ચક્ર દ્વારા Research, Solver, Coding, Verification, Creative, Automation, Memory, Security, Business અને Innovation એજન્ટ્સને ગુજરાતી, હિન્દી અને અંગ્રેજીમાં સંચાલિત કરે છે.',
      promptPlaceholder: 'ZENVORA AI ને સંશોધન, પ્લાનિંગ, ઓટોમેશન, સુરક્ષા, કોડિંગ કે ઉકેલ માટે પૂછો…',
      launchButton: 'માસ્ટર બ્રેઈનને પૂછો',
      openAgentsButton: 'એજન્ટ ફ્લીટ ખોલો',
      samplePromptsLabel: 'માસ્ટર બ્રેઈન માટે ઉદાહરણ પસંદ કરો',
      samples: [
        'ઓફલાઇન-ફર્સ્ટ એન્ડ્રોઇડ નોટ્સ એપ માટે સિંક અને ડેટાબેઝ આર્કિટેક્ચર ડિઝાઇન કરો',
        'હાઇ-રાઇટ IoT ટેલિમેટ્રી માટે શ્રેષ્ઠ ઓપન-સોર્સ ડેટાબેઝની તુલના કરો',
        'TypeScript, Express API અને સિસ્ટમ ડિઝાઇન શીખવા માટે 4-અઠવાડિયાનો રોડમેપ બનાવો',
      ],
    },
    metrics: {
      conversations: 'સાચવેલી ચેટ્સ',
      memories: 'મેમરી વોલ્ટ',
      taskPlans: 'કાર્ય યોજનાઓ',
      agentRuns: 'એજન્ટ રન્સ',
    },
    connectivity: {
      title: 'લાઇવ ઇન્ફ્રાસ્ટ્રક્ચર અને કનેક્શન તપાસ',
      testButton: 'Gemini કનેક્શન તપાસો',
      testing: 'Gemini તપાસ ચાલુ…',
      geminiReady: 'Gemini તૈયાર છે',
      geminiMissing: 'API કી ખૂટે છે',
      sqliteReady: 'SQLite ડેટાબેઝ સક્રિય',
      cloudSyncOn: 'Firestore ક્લાઉડ સિંક સક્રિય',
      cloudSyncGuest: 'લોકલ SQLite મોડ (ક્લાઉડ સિંક માટે સાઇન ઇન કરો)',
      signInGoogle: 'Google વડે સાઇન ઇન કરો',
      signOut: 'સાઇન આઉટ',
    },
    agents: {
      master: {
        name: 'માસ્ટર બ્રેઈન',
        shortName: 'માસ્ટર',
        role: 'ઓર્કેસ્ટ્રેટર અને પ્લાનર',
        description:
          'યુઝરનો હેતુ સમજે છે, જટિલ લક્ષ્યોને તબક્કાવાર યોજનામાં વહેંચે છે અને નિષ્ણાત એજન્ટ્સને કાર્ય સોંપે છે.',
        samplePrompt: 'બહુભાષી ગ્રાહક સપોર્ટ પોર્ટલ માટે સંપૂર્ણ લોન્ચ પ્લાન તૈયાર કરો.',
      },
      research: {
        name: 'રિસર્ચ એજન્ટ (RESEARCH-001)',
        shortName: 'RESEARCH-001',
        role: 'સ્વાયત્ત AI સંશોધન અને ચકાસાયેલ અહેવાલ',
        description:
          'નવી AI ટેક્નોલોજીઓ શોધે છે, હકીકતો ચકાસે છે, $0 મફત વિકલ્પો ઓળખે છે અને Master Brain માટે 11-વિભાગનો RESEARCH-001 અહેવાલ તૈયાર કરે છે.',
        samplePrompt: 'ZENVORA AI માટે સેલ્ફ-ઇમ્પ્રુવિંગ AI એજન્ટ્સ, મલ્ટી-મોડેલ ઓર્કેસ્ટ્રેશન અને મફત ઓપન-સોર્સ વિકલ્પો પર સંશોધન કરો.',
      },
      browser: {
        name: 'બ્રાઉઝર એજન્ટ (BROWSER-010)',
        shortName: 'BROWSER-010',
        role: 'વેબસાઇટ સંશોધન અને માન્ય બ્રાઉઝર કાર્યો',
        description:
          'વેબસાઇટ્સ શોધે છે, જાહેર માહિતી કાઢે છે, સેવાઓની તુલના કરે છે, સત્તાવાર ડોક્સ શોધે છે, ઓટોમેશન તકો ઓળખે છે અને વાસ્તવિક પુષ્ટિ વગર ક્યારેય ક્લિક કે સબમિટનો દાવો કરતો નથી.',
        samplePrompt: 'https://example.com ખોલો, જાહેર માહિતી કાઢો અને ઓટોમેશન તકો ઓળખો.',
      },
      coding: {
        name: 'કોડિંગ એજન્ટ',
        shortName: 'કોડિંગ',
        role: 'આર્કિટેક્ચર અને એન્જિનિયરિંગ',
        description:
          'TypeScript, Python, Express API અને ડેટાબેઝ માટે સુરક્ષિત, પ્રોડક્શન-ગ્રેડ કોડ લખે છે.',
        samplePrompt: 'સ્પષ્ટ એરર હેન્ડલિંગ સાથે TypeScript માં રેટ-લિમિટેડ Express મિડલવેર લખો.',
      },
      memory: {
        name: 'મેમરી એજન્ટ',
        shortName: 'મેમરી',
        role: 'કાયમી સંદર્ભ વોલ્ટ',
        description:
          'યુઝરની પસંદગીઓ, પ્રોજેક્ટ હકીકતો અને કાયમી સૂચનાઓને તમામ સત્રોમાં સાચવી રાખે છે.',
        samplePrompt: 'મારી એપ્સમાં એકસમાનતા માટે મુખ્ય આર્કિટેક્ચર નિર્ણયોનો સારાંશ બનાવો.',
      },
      verification: {
        name: 'વેરિફિકેશન એજન્ટ',
        shortName: 'વેરિફાય',
        role: 'ઓડિટ અને તર્ક ચકાસણી',
        description:
          'યોજનાઓ, કોડ અને દાવાઓમાં તાર્કિક ભૂલો, સુરક્ષા જોખમો અને એજ-કેસની ચકાસણી કરે છે.',
        samplePrompt: 'મોબાઇલ બ્રાઉઝરમાં JWT ઓથેન્ટિકેશન ફ્લોની સામાન્ય સુરક્ષા ખામીઓ તપાસો.',
      },
      solver: {
        name: 'પ્રોબ્લેમ સોલ્વર',
        shortName: 'સોલ્વર',
        role: 'મૂળ કારણ અને ઉકેલ',
        description:
          'જટિલ ટેક્નિકલ કે ગણિતીય અવરોધોનું મૂળ કારણ શોધીને તબક્કાવાર ઉકેલ આપે છે.',
        samplePrompt: 'WebSocket રિકનેક્ટ લૂપ મોબાઇલ બેટરી કેમ ઘટાડે છે અને તેનો ઉકેલ શું છે?',
      },
      creative: {
        name: 'ક્રિએટિવ એજન્ટ',
        shortName: 'ક્રિએટિવ',
        role: 'આઇડિયા, સ્ક્રિપ્ટ અને કન્ટેન્ટ',
        description:
          'નવા વિચારો, ગુજરાતી/હિન્દી/અંગ્રેજી સ્ક્રિપ્ટ્સ, સ્ટોરીબોર્ડ હુક્સ અને ઉત્પાદન-તૈયાર કન્ટેન્ટ બનાવે છે.',
        samplePrompt: '3 વિઝ્યુઅલ હુક્સ સાથે 30-સેકન્ડની ગુજરાતી પ્રોડક્ટ લોન્ચ સ્ક્રિપ્ટ લખો.',
      },
      automation: {
        name: 'ઓટોમેશન એજન્ટ',
        shortName: 'ઓટોમેટ',
        role: 'સ્વચાલિત વર્કફ્લો આયોજન',
        description:
          'વેબહુક, Activepieces ફ્લો, JSON/SRT અને ઝીરો-કોસ્ટ ઓટોમેશન પાઇપલાઇનનું વિશ્વસનીય આયોજન કરે છે.',
        samplePrompt: '/test સેમ્પલ ચકાસણી અને $0 ફોલબેક સાથે Activepieces વેબહુક વર્કફ્લો ડિઝાઇન કરો.',
      },
      security: {
        name: 'સુરક્ષા એજન્ટ',
        shortName: 'સુરક્ષા',
        role: 'જોખમ અને ડેટા સુરક્ષા',
        description:
          'સીક્રેટ લીક, SSRF/ઇન્જેક્શન જોખમો અને ડેટા સુરક્ષા ખામીઓ ઓળખીને મજબૂત બચાવ ઉપાયો સૂચવે છે.',
        samplePrompt: 'API કી સુરક્ષા, SSRF અને પ્રોમ્પ્ટ ઇન્જેક્શન માટે AI સર્વરનું સુરક્ષા ઓડિટ કરો.',
      },
      business: {
        name: 'બિઝનેસ એજન્ટ',
        shortName: 'બિઝનેસ',
        role: 'કાયદેસર આવક અને વ્યૂહરચના',
        description:
          'કાયદેસર અને નૈતિક આવકની તકો, પ્રેક્ટિકલ SaaS મોડેલ અને ઝીરો-કોસ્ટ MVP પ્લાન શોધે છે.',
        samplePrompt: 'સ્થાનિક વ્યવસાયો માટે 3 કાયદેસર, ઝીરો-કોસ્ટ AI વર્કફ્લો સેવાઓ સૂચવો.',
      },
      innovation: {
        name: 'ઇનોવેશન એજન્ટ (INNOVATE-009)',
        shortName: 'INNOVATE-009',
        role: 'ભવિષ્યની AI ટેક્નોલોજી અને પુરાવા રોડમેપ',
        description:
          'Evolutionary AI, Self-Improving Architectures, AI Scientists, World Models, Multi-Agent Intelligence, Continual Learning, Autonomous Research, Advanced Reasoning અને Open-Source Models નો પુરાવા, ખર્ચ, મર્યાદા અને રોડમેપ સાથે અભ્યાસ કરે છે.',
        samplePrompt: 'ZENVORA AI માટે Evolutionary AI, World Models, Continual Learning અને નવા Open-Source Models નું મૂલ્યાંકન કરો.',
      },
      data_intelligence: {
        name: 'ડેટા ઇન્ટેલિજન્સ એજન્ટ',
        shortName: 'ડેટા',
        role: 'એનાલિટિક્સ, મેટ્રિક્સ અને ટેલિમેટ્રી',
        description:
          'કાલ્પનિક આંકડા વિના સ્કીમા, KPI ટ્રેકિંગ અને SQLite/RAG રિટ્રીવલ મેટ્રિક્સનું સચોટ વિશ્લેષણ કરે છે.',
        samplePrompt: 'એજન્ટ લેટન્સી, કેશ હિટ રેટ અને વેરિફિકેશન દર માપવા માટે $0 SQLite મેટ્રિક્સ સ્કીમા બનાવો.',
      },
      video_production: {
        name: 'વિડિયો પ્રોડક્શન એજન્ટ',
        shortName: 'વિડિયો',
        role: 'વિડિયો પ્રોમ્પ્ટ, દ્રશ્યો, SRT અને સ્ટોરીબોર્ડ',
        description:
          'કેમેરા ફ્રેમિંગ, વોઇસઓવર સ્ક્રિપ્ટ, SRT ટાઇમિંગ અને $0 ffmpeg/OpenShot ફોલબેક સાથે સંપૂર્ણ વિડિયો પેકેજ બનાવે છે.',
        samplePrompt: 'ગુજરાતી અને અંગ્રેજી વોઇસઓવર સાથે 30-સેકન્ડની 9:16 સાયબરપંક રીલનું સ્ટોરીબોર્ડ બનાવો.',
      },
      voice_intelligence: {
        name: 'વોઇસ ઇન્ટેલિજન્સ એજન્ટ',
        shortName: 'વોઇસ',
        role: 'STT/TTS પાઇપલાઇન અને બહુભાષી સ્પીચ',
        description:
          'અંગ્રેજી, હિન્દી અને ગુજરાતી માટે Whisper, Coqui XTTS, Piper TTS અને Web Speech વોઇસ આર્કિટેક્ચરની યોજના બનાવે છે.',
        samplePrompt: 'ગુજરાતી, હિન્દી અને અંગ્રેજી માટે Web Speech વિરુદ્ધ Whisper + Piper ની $0 વોઇસ પાઇપલાઇન બનાવો.',
      },
      language_intelligence: {
        name: 'લેંગ્વેજ ઇન્ટેલિજન્સ એજન્ટ',
        shortName: 'ભાષા',
        role: 'EN / HI / GU લિપિ અને સાંસ્કૃતિક અનુવાદ',
        description:
          'અંગ્રેજી, હિન્દી (દેવનાગરી) અને ગુજરાતી (ગુજરાતી લિપિ) વચ્ચે ટેક્નિકલ, UI અને સ્ક્રિપ્ટ કન્ટેન્ટનો સચોટ અનુવાદ કરે છે.',
        samplePrompt: 'ઓનબોર્ડિંગ વર્કફ્લોને અંગ્રેજી, હિન્દી અને શુદ્ધ ગુજરાતી લિપિમાં સ્થાનિકીકરણ (localize) કરો.',
      },
      education: {
        name: 'એજ્યુકેશન એજન્ટ',
        shortName: 'શિક્ષણ',
        role: 'અભ્યાસક્રમ, તબક્કાવાર ટ્યુટરિંગ અને ક્વિઝ',
        description:
          'સરળ ઉદાહરણો, પ્રેક્ટિકલ અભ્યાસ અને ચકાસણી પ્રશ્નો સાથે કોઈપણ વિષયનો સંરચિત અભ્યાસક્રમ તૈયાર કરે છે.',
        samplePrompt: 'RAG અને Knowledge Graph સાથે મળીને કેવી રીતે કામ કરે છે તેનો ગુજરાતીમાં 5-પગલાંનો કોર્સ બનાવો.',
      },
      product_architect: {
        name: 'પ્રોડક્ટ આર્કિટેક્ટ એજન્ટ',
        shortName: 'આર્કિટેક્ટ',
        role: 'UX ફ્લો, સિસ્ટમ સ્પેક્સ અને MVP રોડમેપ',
        description:
          'યુઝરના ધ્યેયોને સ્પષ્ટ UI ફ્લો, API કોન્ટ્રાક્ટ, ડેટા મોડેલ અને તબક્કાવાર MVP આર્કિટેક્ચરમાં રૂપાંતરિત કરે છે.',
        samplePrompt: 'રીયલ-ટાઇમ મલ્ટી-એજન્ટ સ્ટેટસ ઓડિટ માટે સિંગલ-પેજ ડેશબોર્ડ UX અને API કોન્ટ્રાક્ટ ડિઝાઇન કરો.',
      },
      customer_support: {
        name: 'કસ્ટમર સપોર્ટ એજન્ટ',
        shortName: 'સપોર્ટ',
        role: 'સહાનુભૂતિપૂર્ણ સમસ્યા નિવારણ અને રનબુક',
        description:
          'શાંત નિદાન, સ્પષ્ટ તબક્કાવાર ટ્રબલશૂટિંગ અને સંક્ષિપ્ત એસ્કેલેશન નોંધો સાથે યુઝરની અડચણો દૂર કરે છે.',
        samplePrompt: '429 રેટ લિમિટ અથવા ઓફલાઇન ફોલબેક મોડ દેખાય ત્યારે યુઝર્સ માટે નિદાન ચેકલિસ્ટ લખો.',
      },
      finance_intelligence: {
        name: 'ફાઇનાન્સ ઇન્ટેલિજન્સ એજન્ટ',
        shortName: 'ફાઇનાન્સ',
        role: 'યુનિટ ઇકોનોમિક્સ, API બજેટ અને ખર્ચ નિયંત્રણ',
        description:
          'ટોકન ખર્ચ, ફ્રી-ટિયર ક્વોટા, કેશિંગ ROI અને $0-પ્રથમ ખર્ચ નિયંત્રણનું મોડેલિંગ કરે છે.',
        samplePrompt: 'રોજના 1,000 કાર્યો પર પ્રોમ્પ્ટ કેશિંગ અને $0 ફોલબેકથી માસિક ટોકન બચતની ગણતરી કરો.',
      },
      testing: {
        name: 'ટેસ્ટિંગ એજન્ટ',
        shortName: 'ટેસ્ટિંગ',
        role: 'ઓટોમેટેડ QA, એજ-કેસ અને રીગ્રેશન સ્યુટ',
        description:
          'રિલીઝ પહેલાં ભૂલો પકડવા માટે યુનિટ, ઇન્ટિગ્રेशन, કોન્ટ્રાક્ટ અને ફેલ્યોર-ઇન્જેક્શન ટેસ્ટ પ્લાન બનાવે છે.',
        samplePrompt: 'વેબહુક ટાઇમઆઉટ, અમાન્ય JSON અને SQLite રીડ-બેક ચકાસણી માટે QA એજ-કેસ ચેકલિસ્ટ લખો.',
      },
      strategy: {
        name: 'સ્ટ્રેટેજી એજન્ટ',
        shortName: 'વ્યૂહરચના',
        role: 'પ્રાથમિકતા અમલીકરણ અને વિકાસ વ્યૂહરચના',
        description:
          'પ્લેટફોર્મ વિકાસને માર્ગદર્શન આપવા માટે અસર, ખર્ચ, જોખમ અને નિર્ભરતાના આધારે પહેલોને ક્રમ આપે છે.',
        samplePrompt: 'આગામી 30 દિવસમાં ZENVORA AI ને અપગ્રેડ કરવા માટે ટોચના 5 ફ્રી AI ઇન્ટિગ્રેશનને પ્રાથમિકતા આપો.',
      },
    },
    chat: {
      conversationsTitle: 'વાતચીત ઇતિહાસ',
      searchConversations: 'ઇતિહાસ શોધો…',
      noConversations: 'હજી કોઈ સાચવેલી વાતચીત નથી. શરૂ કરવા માટે સંદેશ મોકલો.',
      masterBrainToggle: 'માસ્ટર બ્રેઈન પ્લાન',
      masterBrainHint: 'વિનંતીને આપમેળે તબક્કાવાર મલ્ટી-એજન્ટ યોજનામાં વહેંચે છે',
      inputPlaceholder: 'અંગ્રેજી, હિન્દી અથવા ગુજરાતીમાં ZENVORA AI ને સંદેશ લખો…',
      send: 'મોકલો',
      preparePlan: 'માત્ર પ્લાન',
      sending: 'માસ્ટર બ્રેઈન વિચારી રહ્યું છે અને એજન્ટ્સ સાથે સંકલન કરી રહ્યું છે…',
      planning: 'માસ્ટર બ્રેઈન કાર્ય યોજના તૈયાર થઈ રહી છે…',
      emptyTitle: 'માસ્ટર બ્રેઈન સત્ર શરૂ કરો',
      emptyBody:
        'ભાષા અને એજન્ટ પસંદ કરો, અથવા આપમેળે કાર્ય યોજના બનાવવા માટે માસ્ટર બ્રેઈન ચાલુ રાખો.',
      saveToMemory: 'મેમરીમાં સાચવો',
      savedToMemory: 'મેમરીમાં સાચવાયું',
      exportMarkdown: 'નિકાસ',
      deleteConversation: 'કાઢી નાખો',
      taskPlanTitle: 'માસ્ટર બ્રેઈન કાર્ય યોજના',
      executeStep: 'પગલું ચલાવો',
      runAllSteps: 'APPROVE & EXECUTE (મંજૂર કરો અને ચલાવો)',
      executingAll: 'સ્વાયત્ત અમલ ચાલુ છે…',
      pauseExecution: 'થોભાવો (Pause)',
      resumeExecution: 'ફરી શરૂ કરો (Resume)',
      stopExecution: 'બંધ કરો (Stop)',
      confirmAndContinue: 'મંજૂર કરો અને આગળ વધો',
      skipStep: 'પગલું છોડો',
      retryingStep: 'ફરી પ્રયાસ',
      pausedLabel: 'થોભાવેલ',
      stoppedLabel: 'રોકાયેલ',
      waitingConfirmation: 'મંજૂરી જરૂરી',
      stageProgressLabel: '7-તબક્કાની સ્વાયત્ત પાઇપલાઇન',
      finalizingImprove: 'તબક્કો 7 (IMPROVE) પૂર્ણ થઈ રહ્યો છે…',
      improvementTitle: 'તબક્કો 7 — સતત સુધારો (IMPROVE)',
      stepCompleted: 'પૂર્ણ',
      stepPending: 'બાકી',
      stepFailed: 'નિષ્ફળ',
      stepRunning: 'ચાલુ છે',
      stepSkipped: 'છોડેલું',
      retry: 'ફરી પ્રયાસ',
    },
    agentDashboard: {
      title: 'મલ્ટી-એજન્ટ કમાન્ડ ફ્લીટ',
      subtitle:
        'કોઈપણ નિષ્ણાત એજન્ટને સીધું કાર્ય સોંપો અથવા મેમરી વોલ્ટમાં કાયમી માહિતી સાચવો.',
      promptLabel: 'નિષ્ણાત કાર્ય સૂચના',
      promptPlaceholder: 'આ નિષ્ણાત એજન્ટ માટે કાર્ય લખો…',
      runAgent: 'એજન્ટ ચલાવો',
      running: 'નિષ્ણાત એજન્ટ કાર્ય કરી રહ્યો છે…',
      latestOutput: 'એજન્ટ આઉટપુટ',
      recentRuns: 'તાજેતરના એજન્ટ કાર્યો',
      noRuns: 'આ એજન્ટ માટે હજી કોઈ કાર્ય નોંધાયેલું નથી.',
      memoryVaultTitle: 'કાયમી મેમરી વોલ્ટ',
      memoryVaultSubtitle:
        'અહીં સાચવેલી દરેક માહિતી માસ્ટર બ્રેઈન અને તમામ એજન્ટ્સને આપમેળે ઉપલબ્ધ થાય છે.',
      addMemory: 'મેમરી સાચવો',
      memoryTitlePlaceholder: 'મેમરી શીર્ષક (દા.ત., મુખ્ય ટેક સ્ટેક)',
      memoryContentPlaceholder: 'હકીકત, પસંદગી અથવા કાયમી સૂચના…',
      memoryCategory: 'શ્રેણી',
      noMemories: 'તમારો મેમરી વોલ્ટ ખાલી છે. ઉપર પસંદગીઓ અથવા પ્રોજેક્ટ સંદર્ભ ઉમેરો.',
    },
    taskCenter: {
      title: 'સ્વાયત્ત કાર્ય અને બ્રાઉઝર કેન્દ્ર',
      subtitle:
        'માસ્ટર બ્રેઈન, સુરક્ષિત બ્રાઉઝર એજન્ટ, મેમરી અને વેરિફિકેશન એજન્ટ સાથે કાયમી કાર્યો ચલાવો, મંજૂરી આપો અથવા Stop Task કરો.',
      instructionPlaceholder:
        'અંગ્રેજી, હિન્દી અથવા ગુજરાતીમાં સૂચના લખો (દા.ત., https://example.com ખોલો અને સારાંશ આપો)…',
      startTask: 'કાર્ય શરૂ કરો',
      starting: 'ચાલુ છે…',
      pauseTask: 'થોભાવો (Pause)',
      resumeTask: 'ફરી શરૂ કરો (Resume)',
      stopTask: 'કાર્ય રોકો',
      approveAction: 'મંજૂર કરો અને આગળ વધો',
      rejectAction: 'નામંજૂર કરો અને રોકો',
      approvalNeeded: 'વપરાશકર્તાની સ્પષ્ટ મંજૂરી જરૂરી છે',
      browserActionsTitle: 'લાઇવ બ્રાઉઝર ક્રિયાઓ',
      screenshotsTitle: 'બ્રાઉઝર સ્ક્રીનશોટ',
      noTasks: 'હજી કોઈ સ્વાયત્ત કાર્ય ચલાવ્યું નથી.',
      closeSession: 'બ્રાઉઝર સત્ર બંધ કરો',
      captureScreenshot: 'સ્ક્રીનશોટ સામેલ કરો',
      allowedDomainsLabel: 'માન્ય ડોમેન્સ (વૈકલ્પિક)',
      allowedDomainsPlaceholder: 'દા.ત., example.com, docs.python.org',
      blockedDomainsLabel: 'બ્લોક કરેલ ડોમેન્સ (વૈકલ્પિક)',
      blockedDomainsPlaceholder: 'દા.ત., tracker.example, ads.example',
      domainHint: 'કોમા વડે અલગ ડોમેન નામ લખો (http:// કે પાથ વગર). સર્વર સુરક્ષા નીતિ લાગુ થશે.',
      agentLabel: 'એજન્ટ',
      videoAgentOption: 'વિડિયો એજન્ટ (video)',
      dispatchActivepiecesLabel: 'Activepieces વેબહુક પર મોકલો',
      activepiecesReady: 'Activepieces કનેક્ટેડ',
      activepiecesUnconfigured: '$0 લોકલ મોડ (Activepieces સેટ નથી)',
      dispatchNow: 'Activepieces પર મોકલો',
      dispatching: 'મોકલાઈ રહ્યું છે…',
      sendSampleTest: 'સેમ્પલ મોકલો (/test)',
      sendingSampleTest: 'સેમ્પલ મોકલાઈ રહ્યું છે…',
    },
    historyView: {
      title: 'કાયમી વર્કસ્પેસ સંગ્રહ',
      subtitle: 'સાચવેલી વાતચીતો, માસ્ટર બ્રેઈન યોજનાઓ અને એજન્ટ લોગ જુઓ.',
      conversationsTab: 'વાતચીતો',
      plansTab: 'કાર્ય યોજનાઓ',
      runsTab: 'એજન્ટ રન્સ',
      openInChat: 'ચેટ ખોલો',
      noPlans: 'હજી કોઈ કાર્ય યોજના સાચવેલી નથી.',
    },
    setupModal: {
      title: 'સિસ્ટમ ડાયગ્નોસ્ટિક્સ અને ડિપ્લોયમેન્ટ',
      subtitle: 'Gemini કનેક્શન, Firestore સિંક અને સર્વર સેટઅપ ચકાસો.',
      cloudSyncSection: 'ક્લાઉડ સિંક (Firebase Auth અને Firestore)',
      diagnosticsSection: 'લાઇવ સર્વર અને Gemini સ્થિતિ',
      deploymentSection: 'સેટઅપ અને ડિપ્લોયમેન્ટ સૂચનાઓ',
      close: 'બંધ કરો',
    },
    feedback: {
      chatSuccess: 'જવાબ મળ્યો અને ડેટાબેઝમાં સાચવાયો.',
      planCreated: 'માસ્ટર બ્રેઈન કાર્ય યોજના તૈયાર છે.',
      stepExecuted: 'નિષ્ણાત એજન્ટ દ્વારા પગલું પૂર્ણ થયું.',
      agentExecuted: 'એજન્ટ કાર્ય પૂર્ણ અને લોગ થયું.',
      memorySaved: 'મેમરી કાયમી ધોરણે સાચવાઈ.',
      memoryDeleted: 'મેમરી દૂર કરવામાં આવી.',
      conversationDeleted: 'વાતચીત કાઢી નાખવામાં આવી.',
      connectionSuccess: 'Gemini API કનેક્શન ચકાસાયું.',
      connectionFailed: 'Gemini કનેક્શન તપાસ નિષ્ફળ ગઈ.',
      connectionConcurrency: 'કનેક્શન તપાસ પહેલેથી જ ચાલુ છે (કોન્કરન્સી લોક).',
      connectionRateLimited: 'Gemini API દર મર્યાદા (HTTP 429) આવી ગઈ છે.',
      copied: 'ક્લિપબોર્ડ પર કોપી થયું.',
      offlineModeBanner:
        'ઓફલાઇન મોડ સક્રિય છે — તમારી સાચવેલી ચેટ્સ અને સંગ્રહિત મેમરી લોકલ કેશમાંથી વાંચી શકાય છે.',
      offlineWriteBlocked:
        'તમે હાલમાં ઓફલાઇન છો. સાચવેલી ચેટ્સ અને મેમરી જોઈ શકાય છે, પરંતુ નવા Gemini અથવા સર્વર અપડેટ માટે કનેક્શન જરૂરી છે.',
      duplicateBlocked:
        'એક વિનંતી પહેલેથી જ ચાલુ છે. કૃપા કરીને ફરી મોકલતા પહેલા થોડી રાહ જુઓ.',
      rateLimitFallbackSaved:
        'Gemini એક્સ્ટ્રેક્શનમાં દર મર્યાદા (429) આવી; તમારી મંજૂર નોંધ સીધી SQLite મેમરી વોલ્ટમાં સાચવવામાં આવી.',
    },
    videoStudio: {
      title: 'AI વિડિયો પ્રોમ્પ્ટ જનરેટર',
      subtitle:
        'ગુજરાતી, હિન્દી અથવા અંગ્રેજીમાં કોઈ પણ વિષય, વાર્તા કે કાર્ટૂન સીન માટે Kling, Luma, Runway અને Pika મુજબ કોપી-રેડી વિડિયો પ્રોમ્પ્ટ બનાવો — ઝીરો-કોસ્ટ ફોલબેક સાથે.',
      topicLabel: 'વિષય, વાર્તા અથવા કાર્ટૂન સીન (ગુજરાતી / हिन्दी / English)',
      topicPlaceholder: 'ગુજરાતી, હિન્દી કે અંગ્રેજીમાં તમારી વાર્તા અથવા સીન લખો…',
      sampleLabel: 'બહુભાષી ઉદાહરણ પસંદ કરો',
      samples: [
        {
          label: 'ગુજરાતી કાર્ટૂન (9:16)',
          topic:
            'એક નાનકડો છોકરો અને તેનો રોબોટ મિત્ર સવારના સૂર્યોદય સમયે જંગલમાં ખોવાયેલા મંદિર તરફ ચાલે છે. અચાનક એક મોર નાચે છે અને બંને મિત્રો ખુશ થઈ જાય છે.',
          style: 'cartoon',
          aspectRatio: '9:16',
        },
        {
          label: 'હિન્દી વાર્તા (16:9)',
          topic:
            'एक छोटा किसान बारिश के बाद अपने हरे खेत में ड्रोन उड़ाता है और पूरा गाँव खुश होकर मुस्कुराता है।',
          style: '3d',
          aspectRatio: '16:9',
        },
        {
          label: 'અંગ્રેજી રિયાલિસ્ટિક (16:9)',
          topic:
            'An Indian aerospace engineer activates a glowing emerald solar satellite over twilight Mumbai harbor.',
          style: 'realistic',
          aspectRatio: '16:9',
        },
      ],
      styleLabel: 'વિઝ્યુઅલ સ્ટાઇલ',
      styles: { cartoon: 'કાર્ટૂન', '3d': '3D CGI', realistic: 'રિયાલિસ્ટિક' },
      aspectRatioLabel: 'આસ્પેક્ટ રેશિયો',
      durationLabel: 'ક્લિપ સમય',
      clipsLabel: 'ક્લિપ્સ',
      platformLabel: 'AI વિડિયો પ્લેટફોર્મ',
      allPlatforms: 'બધા પ્લેટફોર્મ',
      modeLabel: 'જનરેશન એન્જિન',
      modeZeroCost: 'ઝીરો-કોસ્ટ લોકલ ($0)',
      modeAiEnhanced: 'AI-એન્હાન્સ્ડ ($0 ફોલબેક સાથે)',
      generateButton: 'કોપી-રેડી પ્રોમ્પ્ટ બનાવો',
      generating: 'સીન અને કેમેરા પ્રોમ્પ્ટ તૈયાર થઈ રહ્યા છે…',
      copyPrompt: 'કોપી કરો',
      copied: 'કોપી થયું',
      copyAll: 'બધા પ્રોમ્પ્ટ કોપી કરો',
      downloadTxt: '.txt ડાઉનલોડ કરો',
      openStudioAction: 'વિડિયો પ્રોમ્પ્ટ સ્ટુડિયો',
      cameraLabel: 'કેમેરા મૂવમેન્ટ',
      lightingLabel: 'લાઇટિંગ',
      contextLabel: 'સીન સંદર્ભ',
      masterPromptLabel: 'માસ્ટર યુનિવર્સલ પ્રોમ્પ્ટ',
      negativePromptLabel: 'નેગેટિવ પ્રોમ્પ્ટ',
      emptyStateTitle: 'કોઈ પણ ભાષામાં વિડિયો સીન ડિઝાઇન કરો',
      emptyStateBody:
        'ઉપર ગુજરાતી, હિન્દી કે અંગ્રેજીમાં વાર્તા લખો અને Cartoon, 3D કે Realistic પસંદ કરો. દરેક ક્લિપ માટે કેમેરા, લાઇટિંગ અને Kling, Luma, Runway, Pika ના વન-ક્લિક કોપી પ્રોમ્પ્ટ મળશે.',
      automationPanel: {
        title: 'ઓટોમેશનમાં મોકલો — Send to Automation (Webhook / JSON)',
        subtitle:
          'જનરેટ કરેલી સ્ક્રિપ્ટ, સીન વિડિયો પ્રોમ્પ્ટ્સ અને SRT સબટાઇટલ્સને ક્લીન JSON માં પેક કરો. તમારું વેબહુક URL આપો અથવા વેબહુક વગર $0 ખર્ચે JSON કોપી/ડાઉનલોડ કરો.',
        webhookUrlLabel: 'વેબહુક URL (વૈકલ્પિક — $0 JSON કોપી/ડાઉનલોડ માટે ખાલી રાખો)',
        webhookUrlPlaceholder: 'https://hook.example.com/your-automation-webhook',
        optionalAuthToggle: 'વૈકલ્પિક Auth Header (માત્ર આ સત્ર માટે, ક્યારેય સેવ થતું નથી)',
        headerNameLabel: 'હેડર નામ',
        headerValueLabel: 'હેડર કિંમત / ટોકન',
        headerSecretNote: 'ડેટાબેઝ કે બ્રાઉઝર સ્ટોરેજમાં ક્યારેય સાચવવામાં આવતું નથી.',
        sendWebhookButton: 'વેબહુક પર મોકલો',
        prepareJsonButton: 'JSON પેકેજ તૈયાર કરો ($0)',
        sendingWebhook: 'JSON પેલોડ મોકલાઈ રહ્યું છે…',
        copyJsonButton: 'JSON કોપી કરો',
        downloadJsonButton: '.json ડાઉનલોડ કરો',
        copySrtButton: 'SRT કોપી કરો',
        showJsonPreview: 'JSON પ્રીવ્યૂ જુઓ',
        hideJsonPreview: 'JSON પ્રીવ્યૂ છુપાવો',
        manualActionTitle: 'મેન્યુઅલ બ્રાઉઝર ક્રિયા અથવા લૉગિન જરૂરી છે',
      },
      modalPanel: {
        title: 'Modal API એન્ડપોઇન્ટ અને કી (વૈકલ્પિક)',
        subtitle:
          'તમારા સત્ર માટે Modal API એન્ડપોઇન્ટ અને કી અહીં ઉમેરો. જો Modal કી/ક્વોટા ન હોય અથવા ભૂલ આવે, તો $0 પ્રોમ્પ્ટ, JSON અને SRT ફોલબેક ચાલુ રહેશે.',
        endpointLabel: 'Modal એન્ડપોઇન્ટ URL',
        endpointPlaceholder: 'https://your-workspace--vishwa-video.modal.run',
        apiKeyLabel: 'Modal API કી / ટોકન',
        apiKeyPlaceholder: 'Modal API કી પેસ્ટ કરો (માત્ર આ સત્ર માટે, ક્યારેય હાર્ડકોડ નહીં)',
        saveButton: 'Modal સેવ કરો',
        saving: 'સેવ થઈ રહ્યું છે…',
        clearButton: 'સાફ કરો',
        modeModal: 'Modal API ($0 ફોલબેક)',
        runModalButton: 'Modal API પર મોકલો',
        runningModal: 'Modal કૉલ થઈ રહ્યો છે…',
        statusReady: 'Modal તૈયાર',
        statusFallback: '$0 ફોલબેક સક્રિય',
        securityNote:
          'માત્ર તમારા સક્રિય સત્ર માટે સર્વર મેમરીમાં સુરક્ષિત રીતે રહે છે અને ક્યારેય પ્રીવ્યૂમાં દેખાડવામાં આવતું નથી.',
        openVideoLink: 'Modal આઉટપુટ વિડિયો ખોલો',
      },
    },
    voice: {
      title: 'ZENVORA વૉઇસ ન્યુરલ લિંક',
      subtitle: 'અંગ્રેજી, હિન્દી અથવા ગુજરાતીમાં બોલીને વાતચીત કરો અને જવાબ સાંભળો',
      toggleButton: 'વૉઇસ',
      tapToSpeak: 'બોલવા માટે ટૅપ કરો',
      listeningNow: 'સાંભળી રહ્યું છે…',
      speakingNow: 'બોલી રહ્યું છે…',
      stopSpeaking: 'અવાજ બંધ કરો',
      readAloud: 'સાંભળો',
      autoReadLabel: 'જવાબ આપોઆપ વાંચો',
      autoSendLabel: 'બોલતા જ મોકલો',
      unsupportedHint:
        'આ બ્રાઉઝરમાં વૉઇસ ઇનપુટ ઉપલબ્ધ નથી. ટેક્સ્ટ ચેટ અને વૉઇસ પ્લેબેક ચાલુ છે.',
      close: 'વૉઇસ પેનલ બંધ કરો',
    },
    controlCenter: {
      title: 'માસ્ટર બ્રેઈન કંટ્રોલ સેન્ટર',
      subtitle: 'મુખ્ય એજન્ટ્સ, 3D વૉઇસ મોડ અને તમામ 21 નિષ્ણાત મોડ્યુલ્સનું સીધું સંચાલન',
      corePillarsTitle: 'મુખ્ય ન્યુરલ મોડ્યુલ્સ',
      voiceQuickButton: 'વૉઇસ મોડ શરૂ કરો',
      masterBrainButton: 'માસ્ટર બ્રેઈન ખોલો',
      showAllAgents: 'તમામ 22 એજન્ટ્સ જુઓ',
      hideExtraAgents: 'મુખ્ય મોડ્યુલ્સ જુઓ',
      unlimitedChatsNote: 'અમર્યાદિત ચેટ સંદેશા · AI પ્રોવાઇડર ક્વોટા અને $0 લોકલ ફોલબેક સુરક્ષા',
    },
    appBuilder: {
      title: 'ઝેનવોરા એપ બિલ્ડર',
      subtitle: 'એક પ્રોમ્પ્ટથી વેબસાઇટ અને એન્ડ્રોઇડ એપ નિર્માણ, લાઇવ પ્રિવ્યુ, ખામી નિવારણ અને ZIP ડાઉનલોડ',
      websiteTab: 'વેબસાઈટ',
      androidTab: 'એપ',
      gameTab: 'ગેમ',
      fullstackTab: 'સંપૂર્ણ પ્રોજેક્ટ',
      promptPlaceholder: 'તમારી વેબસાઇટ અથવા એપનું વર્ણન ગુજરાતી, હિન્દી કે અંગ્રેજીમાં લખો...',
      generateBtn: 'પ્રોજેક્ટ બનાવો',
      generating: 'પ્રોજેક્ટ બની રહ્યો છે...',
      desktopView: 'ડેસ્કટોપ (1440px)',
      tabletView: 'ટેબ્લેટ (768px)',
      mobileView: 'મોબાઇલ (375px)',
      codeEditor: 'કોડ એડિટર',
      livePreview: 'લાઇવ સેન્ડબોક્સ પ્રિવ્યુ',
      diagnostics: 'ચકાસણી અને ટેસ્ટ',
      autoRepair: 'ઓટો-રિપેર',
      repaired: 'સુધારેલ',
      exportZip: 'ZIP ડાઉનલોડ',
      projectHistory: 'સાચવેલા પ્રોજેક્ટ્સ',
      noProjects: 'હજુ સુધી કોઈ પ્રોજેક્ટ બનાવ્યો નથી. ઉપર પ્રોમ્પ્ટ દાખલ કરીને શરૂ કરો.',
      startersTitle: 'ઝડપી શરૂઆત પ્રોમ્પ્ટ્સ',
      readyStatus: 'તૈયાર',
      errorStatus: 'ખામી જણાઈ',
      filesCount: 'ફાઇલો',
      previewNote: 'રિસ્પોન્સિવ વ્યુપોર્ટ સાથે સુરક્ષિત સેન્ડબોક્સ પ્રિવ્યુ',
      androidHonestNotice: 'સંપૂર્ણ કોટલિન અને જેટપેક કંપોઝ સોર્સ કોડ. APK બનાવવા માટે એન્ડ્રોઇડ સ્ટુડિયોમાં ખોલો.',
    },
  },
};
