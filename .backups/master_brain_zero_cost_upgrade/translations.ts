import type { AgentId, LanguageCode } from '../shared/types.ts';

export interface TranslationBundle {
  brand: string;
  tagline: string;
  nav: {
    home: string;
    chat: string;
    agents: string;
    history: string;
    setup: string;
    newSession: string;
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
    stepCompleted: string;
    stepPending: string;
    stepFailed: string;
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
}

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  en: {
    brand: 'VISHWA AI',
    tagline: 'Universal Master Brain',
    nav: {
      home: 'Home',
      chat: 'Brain Chat',
      agents: 'Agents',
      history: 'History',
      setup: 'System & Setup',
      newSession: 'New Session',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'Universal Master Brain Architecture',
      title: 'One Orchestrated Intelligence Across Five Specialist Agents',
      subtitle:
        'VISHWA AI plans complex requests with the Master Brain, delegates execution across Research, Coding, Memory, Verification, and Problem Solver agents, and persists every insight in English, Hindi, and Gujarati.',
      promptPlaceholder: 'Ask VISHWA AI to plan, research, code, verify, or solve a problem...',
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
        name: 'Research Agent',
        shortName: 'Research',
        role: 'Deep Analysis & Synthesis',
        description:
          'Investigates topics from multiple angles, evaluates technical trade-offs, and produces structured comparative briefs.',
        samplePrompt: 'Compare edge computing vs centralized cloud inference for mobile AI apps.',
      },
      browser: {
        name: 'Browser Agent',
        shortName: 'Browser',
        role: 'Secure Live Web Navigation',
        description:
          'Opens real websites in isolated Chromium sessions, navigates links, extracts visible text, captures redacted screenshots, and gates sensitive actions.',
        samplePrompt: 'Open https://example.com, extract visible content, and take a screenshot.',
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
    },
    chat: {
      conversationsTitle: 'Conversations',
      searchConversations: 'Search history…',
      noConversations: 'No saved conversations yet. Send a message to start.',
      masterBrainToggle: 'Master Brain Plan',
      masterBrainHint: 'Automatically decomposes requests into a step-by-step multi-agent plan',
      inputPlaceholder: 'Message VISHWA AI in English, Hindi, or Gujarati…',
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
      runAllSteps: 'Run All Steps',
      stepCompleted: 'Completed',
      stepPending: 'Pending',
      stepFailed: 'Failed',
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
  },
  hi: {
    brand: 'VISHWA AI',
    tagline: 'यूनिवर्सल मास्टर ब्रेन',
    nav: {
      home: 'होम',
      chat: 'ब्रेन चैट',
      agents: 'एजेंट्स',
      history: 'इतिहास',
      setup: 'सिस्टम और सेटअप',
      newSession: 'नया सत्र',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'यूनिवर्सल मास्टर ब्रेन आर्किटेक्चर',
      title: 'पाँच विशेषज्ञ एजेंट्स के साथ एक समन्वित बुद्धिमत्ता',
      subtitle:
        'VISHWA AI मास्टर ब्रेन के साथ जटिल कार्यों की योजना बनाता है, रिसर्च, कोडिंग, मेमोरी, वेरिफिकेशन और प्रॉब्लम सॉल्वर एजेंट्स को कार्य सौंपता है, और अंग्रेज़ी, हिन्दी तथा गुजराती में डेटा सुरक्षित रखता है।',
      promptPlaceholder: 'VISHWA AI से योजना बनाने, रिसर्च करने, कोड लिखने या समस्या हल करने के लिए पूछें…',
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
        name: 'रिसर्च एजेंट',
        shortName: 'रिसर्च',
        role: 'गहन विश्लेषण और संश्लेषण',
        description:
          'कई दृष्टिकोणों से विषयों का अध्ययन करता है, तकनीकी विकल्पों की तुलना करता है और स्पष्ट रिपोर्ट तैयार करता है।',
        samplePrompt: 'मोबाइल AI ऐप्स के लिए एज कंप्यूटिंग बनाम क्लाउड इन्फ़रेंस की तुलना करें।',
      },
      browser: {
        name: 'ब्राउज़र एजेंट',
        shortName: 'ब्राउज़र',
        role: 'सुरक्षित लाइव वेब नेविगेशन',
        description:
          'पृथक Chromium सत्र में वास्तविक वेबसाइट खोलता है, लिंक नेविगेट करता है, सामग्री निकालता है और संवेदनशील क्रियाओं से पहले अनुमति मांगता है।',
        samplePrompt: 'https://example.com खोलें, पृष्ठ की सामग्री निकालें और स्क्रीनशॉट लें।',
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
    },
    chat: {
      conversationsTitle: 'वार्तालाप इतिहास',
      searchConversations: 'इतिहास खोजें…',
      noConversations: 'अभी कोई सहेजी गई चैट नहीं है। शुरू करने के लिए संदेश भेजें।',
      masterBrainToggle: 'मास्टर ब्रेन प्लान',
      masterBrainHint: 'अनुरोध को स्वतः चरणबद्ध मल्टी-एजेंट योजना में विभाजित करता है',
      inputPlaceholder: 'अंग्रेज़ी, हिन्दी या गुजराती में VISHWA AI को संदेश लिखें…',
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
      runAllSteps: 'सभी चरण चलाएं',
      stepCompleted: 'पूर्ण',
      stepPending: 'लंबित',
      stepFailed: 'विफल',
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
  },
  gu: {
    brand: 'VISHWA AI',
    tagline: 'યુનિવર્સલ માસ્ટર બ્રેઈન',
    nav: {
      home: 'હોમ',
      chat: 'બ્રેઈન ચેટ',
      agents: 'એજન્ટ્સ',
      history: 'ઇતિહાસ',
      setup: 'સિસ્ટમ અને સેટઅપ',
      newSession: 'નવું સત્ર',
    },
    languages: {
      en: 'English',
      hi: 'हिन्दी',
      gu: 'ગુજરાતી',
    },
    hero: {
      kicker: 'યુનિવર્સલ માસ્ટર બ્રેઈન આર્કિટેક્ચર',
      title: 'પાંચ નિષ્ણાત એજન્ટ્સ સાથેની એક સંકલિત બુદ્ધિમત્તા',
      subtitle:
        'VISHWA AI માસ્ટર બ્રેઈન દ્વારા જટિલ વિનંતીઓની યોજના બનાવે છે, Research, Coding, Memory, Verification અને Problem Solver એજન્ટ્સને કાર્ય સોંપે છે, અને અંગ્રેજી, હિન્દી તેમજ ગુજરાતીમાં ડેટા સુરક્ષિત રાખે છે.',
      promptPlaceholder: 'VISHWA AI ને યોજના બનાવવા, સંશોધન કરવા, કોડ લખવા અથવા સમસ્યા ઉકેલવા પૂછો…',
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
        name: 'રિસર્ચ એજન્ટ',
        shortName: 'રિસર્ચ',
        role: 'ઊંડાણપૂર્વક વિશ્લેષણ',
        description:
          'વિવિધ પાસાઓથી વિષયોનું સંશોધન કરે છે, ટેક્નિકલ વિકલ્પોની તુલના કરે છે અને સ્પષ્ટ અહેવાલ આપે છે.',
        samplePrompt: 'મોબાઇલ AI એપ્સ માટે એજ કમ્પ્યુટિંગ અને ક્લાઉડ ઇન્ફરન્સની તુલના કરો.',
      },
      browser: {
        name: 'બ્રાઉઝર એજન્ટ',
        shortName: 'બ્રાઉઝર',
        role: 'સુરક્ષિત લાઇવ વેબ નેવિગેશન',
        description:
          'અલગ Chromium સત્રમાં વાસ્તવિક વેબસાઇટ ખોલે છે, લિંક નેવિગેટ કરે છે, દૃશ્યમાન સામગ્રી કાઢે છે અને સંવેદનશીલ ક્રિયાઓ માટે મંજૂરી માંગે છે.',
        samplePrompt: 'https://example.com ખોલો, સામગ્રી કાઢો અને સ્ક્રીનશોટ લો.',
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
    },
    chat: {
      conversationsTitle: 'વાતચીત ઇતિહાસ',
      searchConversations: 'ઇતિહાસ શોધો…',
      noConversations: 'હજી કોઈ સાચવેલી વાતચીત નથી. શરૂ કરવા માટે સંદેશ મોકલો.',
      masterBrainToggle: 'માસ્ટર બ્રેઈન પ્લાન',
      masterBrainHint: 'વિનંતીને આપમેળે તબક્કાવાર મલ્ટી-એજન્ટ યોજનામાં વહેંચે છે',
      inputPlaceholder: 'અંગ્રેજી, હિન્દી અથવા ગુજરાતીમાં VISHWA AI ને સંદેશ લખો…',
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
      runAllSteps: 'બધાં પગલાં ચલાવો',
      stepCompleted: 'પૂર્ણ',
      stepPending: 'બાકી',
      stepFailed: 'નિષ્ફળ',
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
  },
};
