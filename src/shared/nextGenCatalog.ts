import type { NextGenModelDescriptor } from './types.ts';

export const NEXT_GEN_MODELS_CATALOG: NextGenModelDescriptor[] = [
  // 1. Google Gemini 4 Series
  {
    id: 'gemini-4-carbon',
    name: 'Google Gemini 4 Carbon',
    category: 'gemini',
    badge: 'Deep Research & Architecture',
    provider: 'Google DeepMind',
    descriptionGu:
      'ખૂબ જ અઘરા રિસર્ચ, જટિલ સોફ્ટવેર આર્કિટેક્ચર અને મોટા પ્રોજેક્ટ્સનું પ્લાનિંગ કરવા માટે ગૂગલનું સૌથી શક્તિશાળી મોડલ.',
    descriptionHi:
      'कठिन रिसर्च, जटिल सॉफ्टवेयर आर्किटेक्चर और बड़े प्रोजेक्ट्स की प्लानिंग के लिए गूगल का सबसे शक्तिशाली मॉडल।',
    descriptionEn:
      'Google flagship model for deep research, multi-layered systems architecture, and complex enterprise planning.',
    actionLabelGu: 'ડીપ રિસર્ચ & આર્કિટેક્ચર શરૂ કરો',
    actionLabelEn: 'Launch Deep Research & Architecture',
    samplePromptGu:
      'એક આધુનિક ઈ-કોમર્સ અને લોજિસ્ટિક્સ પ્લેટફોર્મનું કમ્પ્લીટ એન્ડ-ટુ-એન્ડ સિસ્ટમ આર્કિટેક્ચર અને રિસર્ચ રિપોર્ટ તૈયાર કરો.',
    samplePromptEn:
      'Design a resilient real-time microservices architecture and deep research report for global logistics.',
    capabilities: ['Deep Research', 'System Architecture', 'Multi-Layer Reasoning', 'Security Audits'],
  },
  {
    id: 'gemini-4-neon',
    name: 'Google Gemini 4 Neon',
    category: 'gemini',
    badge: '1M Context • Fast Coding',
    provider: 'Google DeepMind',
    descriptionGu:
      '૧૦ લાખ (1M) ટોકન કન્ટેક્સ્ટ સાથે સુપર-ફાસ્ટ કોડિંગ, બગ ફિક્સિંગ અને આખા કોડબેઝનું એકસાથે વિશ્લેષણ.',
    descriptionHi:
      '10 लाख (1M) टोकन संदर्भ के साथ सुपर-फास्ट कोडिंग, बग फिक्सिंग और पूरे कोडबेस का विश्लेषण।',
    descriptionEn:
      'Ultra-fast coding powerhouse with massive 1 Million token context window for instant full-stack codebase generation.',
    actionLabelGu: '૧૦ લાખ ટોકન્સ કોડિંગ સ્ટુડિયો ખોલો',
    actionLabelEn: 'Launch 1M Context Coder',
    samplePromptGu:
      'એક કમ્પ્લીટ ફૂલ-સ્ટેક CRM એપ્લિકેશન (React, TypeScript, Tailwind, SQLite API) નો કોડ જનરેટ કરો.',
    samplePromptEn:
      'Generate a production-ready React 19 + TypeScript + Tailwind inventory management system.',
    capabilities: ['1M Tokens Context', 'Instant Code Synthesis', 'Full-Stack Gen', 'Refactoring'],
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Google Gemini 4 Hydrogen',
    category: 'gemini',
    badge: 'Instant Daily Execution',
    provider: 'Google DeepMind',
    descriptionGu:
      'રોજિંદા કામ માટે 0 સેકન્ડ લેટન્સીવાળું અત્યંત ઝડપી અને સચોટ AI મોડલ.',
    descriptionHi:
      'दैनिक कार्यों के लिए शून्य लेटेंसी वाला बेहद तेज़ और सटीक AI मॉडल।',
    descriptionEn:
      'Zero-latency lightweight daily driver for lightning-fast answers, translations, and instant operations.',
    actionLabelGu: 'ઇન્સ્ટન્ટ ટાસ્ક એક્ઝિક્યુટ કરો',
    actionLabelEn: 'Run Instant Task',
    samplePromptGu:
      'આજના બજારમાં ઓનલાઇન બિઝનેસ શરૂ કરવા માટે ૩ સૌથી નફાકારક આઈડિયા અને સ્ટેપ-બાય-સ્ટેપ પ્લાન આપો.',
    samplePromptEn:
      'Summarize top 5 actionable strategies to automate customer service with zero-cost tools.',
    capabilities: ['Zero Latency', 'Daily Productivity', 'Fast Reasoning', 'Summarization'],
  },
  {
    id: 'gemini-4-live',
    name: 'Google Gemini 4 Live',
    category: 'gemini',
    badge: 'Real-Time Video & 2,000+ Voices',
    provider: 'Google DeepMind',
    descriptionGu:
      'રીઅલ-ટાઇમમાં વિડીયો અને કેમેરા સમજી શકે છે અને ૨,૦૦૦+ કુદરતી અવાજોમાં વૉઇસ વાતચીત કરે છે.',
    descriptionHi:
      'रियल-टाइम में वीडियो और कैमरा समझता है और 2,000+ प्राकृतिक आवाज़ों में बातचीत करता है।',
    descriptionEn:
      'Real-time streaming multimodal video perception and live conversational speech with 2,000+ natural voice personas.',
    actionLabelGu: 'લાઇવ વિડીયો & વૉઇસ સેશન શરૂ કરો',
    actionLabelEn: 'Start Live Video & Voice Chat',
    samplePromptGu:
      'કેમેરા દ્વારા મારી સ્ક્રીન અને પ્રોડક્ટ જોઈને રીઅલ-ટાઇમ માર્ગદર્શન અને અવાજમાં સલાહ આપો.',
    samplePromptEn:
      'Start live video feed inspection and real-time interactive spoken guidance.',
    capabilities: ['Real-Time Video', '2,000+ Natural Voices', 'Camera Stream Vision', 'Zero-Lag Speech'],
  },

  // 2. OpenAI GPT-6.2 Series
  {
    id: 'gpt-6.2-astra',
    name: 'OpenAI GPT-6.2 Astra',
    category: 'openai',
    badge: 'Large Projects & Spreadsheets',
    provider: 'OpenAI',
    descriptionGu:
      'મોટા પ્રોજેક્ટ્સ, જટિલ સ્પ્રેડશીટ્સ (Excel/CSV), મેથેમેટિકલ મોડેલિંગ અને એન્ટરપ્રાઇઝ કોડિંગ માટે OpenAIનું ફ્લેગશિપ મોડલ.',
    descriptionHi:
      'बड़े प्रोजेक्ट्स, जटिल स्प्रेडशीट्स (Excel/CSV), गणितीय मॉडलिंग और उद्यम कोडिंग के लिए OpenAI का फ्लैगशिप मॉडल।',
    descriptionEn:
      'OpenAI flagship for massive enterprise pipelines, complex spreadsheets modeling, financial formulas, and multi-file architecture.',
    actionLabelGu: 'Astra સ્પ્રેડશીટ & પ્રોજેક્ટ સોલ્વર',
    actionLabelEn: 'Run Astra Project Engine',
    samplePromptGu:
      'એક જટિલ મંથલી બિઝનેસ P&L ફાઇનાન્સિયલ સ્પ્રેડશીટ (ફોર્મ્યુલા, ગ્રોથ પ્રોજેક્શન્સ અને બજેટ કેલ્ક્યુલેશન સાથે) બનાવો.',
    samplePromptEn:
      'Build a comprehensive financial forecasting model with automated spreadsheet formulas, revenue waterfalls, and unit economics.',
    capabilities: ['Spreadsheets & Math', 'Deep Logic', 'Enterprise Architecture', 'Multi-File Synthesis'],
  },
  {
    id: 'gpt-6.2-sol',
    name: 'OpenAI GPT-6.2 Sol',
    category: 'openai',
    badge: 'Fast Daily Workflows',
    provider: 'OpenAI',
    descriptionGu:
      'રોજિંદા ઝડપી ઉપયોગ, ક્વેરી સોલ્વિંગ અને કાર્યક્ષમ વર્કફ્લો માટે OpenAIનું અતિ ઝડપી મોડલ.',
    descriptionHi:
      'दैनिक त्वरित उपयोग, प्रश्नों के समाधान और कुशल वर्कफ़्लो के लिए OpenAI का सुपरफास्ट मॉडल।',
    descriptionEn:
      'Fast, agile model tuned for daily business queries, email drafting, task scheduling, and rapid assistance.',
    actionLabelGu: 'Sol રોજિંદો સહાયક શરૂ કરો',
    actionLabelEn: 'Launch Sol Assistant',
    samplePromptGu:
      'ગ્રાહકો માટે પ્રોફેશનલ પ્રપોઝલ અને સર્વિસ એગ્રીમેન્ટનો સચોટ ડ્રાફ્ટ તૈયાર કરો.',
    samplePromptEn:
      'Draft a high-conversion client proposal and contract terms for software consulting.',
    capabilities: ['Rapid Workflows', 'Business Drafting', 'Customer Interaction', 'Fast Summaries'],
  },

  // 3. Anthropic Claude Fable 5.2
  {
    id: 'claude-fable-5.2',
    name: 'Anthropic Claude Fable 5.2',
    category: 'claude',
    badge: 'Artifacts -> Mac/Windows Desktop Apps',
    provider: 'Anthropic',
    descriptionGu:
      'બનાવેલા પ્રોજેક્ટ્સ (Artifacts) ને સીધા Mac કે Windows ડેસ્કટોપ એપ્લિકેશન (.zip ઇન્સ્ટોલર) તરીકે જનરેટ અને એક્સપોર્ટ કરવાની ક્રાંતિકારી સુવિધા.',
    descriptionHi:
      'बनाए गए प्रोजेक्ट्स (Artifacts) को सीधे Mac या Windows डेस्कटॉप एप्लिकेशन (.zip इंस्टॉलर) के रूप में निर्यात करने की सुविधा।',
    descriptionEn:
      'Artifacts to Desktop Apps: Instantly compile and package web projects into standalone Mac and Windows desktop application bundles.',
    actionLabelGu: 'ડેસ્કટોપ એપ બંડલ બનાવો (Mac/Windows)',
    actionLabelEn: 'Generate Desktop App Bundle',
    samplePromptGu:
      'એક ડેસ્કટોપ પોમોડોરો ટાઈમર અને ટાસ્ક મેનેજર એપ બનાવો જે Mac અને Windows બંને પર સીધી ચાલે.',
    samplePromptEn:
      'Build a standalone desktop Productivity & Task Manager app installable on Mac and Windows.',
    capabilities: ['Artifacts to Desktop', 'Mac .sh Launcher', 'Windows .bat Installer', 'Electron Packaging'],
  },

  // 4. Open-Source Open-Weights Models
  {
    id: 'amazon-ergo-1.1t',
    name: 'Amazon Ergo 1.1T',
    category: 'open-weights',
    badge: '1.1 Trillion Parameters • Open-Weights',
    provider: 'Amazon AGI',
    descriptionGu:
      'એમેઝોનનું પ્રથમ ઓપન-વેઇટ મોડલ (૧.૧ ટ્રિલિયન પેરામીટર્સ) — ઉચ્ચ સ્તરનું રિઝનિંગ અને સ્વતંત્ર ઓપન-સોર્સ ક્ષમતા.',
    descriptionHi:
      'अमेज़ॅन का पहला ओपन-वेट मॉडल (1.1 ट्रिलियन पैरामीटर्स) — उच्च स्तरीय रीज़निंग और स्वतंत्र ओपन-सोर्स क्षमता।',
    descriptionEn:
      'Amazon debut 1.1 Trillion parameter open-weights foundation model for deep analytical reasoning and verifiable open inference.',
    actionLabelGu: 'Ergo 1.1T ઓપન મોડલ એક્ઝિક્યુટ કરો',
    actionLabelEn: 'Run Ergo 1.1T Inference',
    samplePromptGu:
      'મોટા ડેટાસેટ્સ અને આલ્ગોરિધમ્સ માટે ઉચ્ચ-સ્તરીય એનાલિસિસ અને સિસ્ટમ ઑપ્ટિમાઇઝેશન પ્લાન આપો.',
    samplePromptEn:
      'Execute high-parameter benchmark analysis and algorithmic optimization on distributed data pipelines.',
    capabilities: ['1.1T Parameters', 'Open-Weights', 'Mathematical Proofs', 'Verifiable Inference'],
  },
  {
    id: 'qwen4-35b-a3b',
    name: 'Alibaba Qwen4-35B-A3B',
    category: 'open-weights',
    badge: 'Local Text, Vision & Video',
    provider: 'Alibaba Cloud',
    descriptionGu:
      'લોકલ સિસ્ટમ પર ટેક્સ્ટ, ઈમેજ અને વીડિયો એકસાથે પ્રોસેસ કરતું અદ્યતન ઓપન-વેઇટ્સ મલ્ટિમોડલ મોડલ.',
    descriptionHi:
      'लोकल सिस्टम पर टेक्स्ट, इमेज और वीडियो को प्रोसेस करने वाला उन्नत ओपन-वेट्स मल्टीमॉडल मॉडल।',
    descriptionEn:
      'Alibaba versatile open-weights multimodal powerhouse processing text, visual scenes, and video storyboards locally.',
    actionLabelGu: 'Qwen4-35B મલ્ટિમોડલ એન્જિન ચલાવો',
    actionLabelEn: 'Run Qwen4 Multimodal Engine',
    samplePromptGu:
      'એક વીડિયો કોમર્શિયલ માટે વિઝ્યુઅલ સ્ટોરીબોર્ડ, કેમેરા એંગલ્સ અને સ્ક્રિપ્ટનું વિશ્લેષણ કરો.',
    samplePromptEn:
      'Process multimodal inputs and generate a structured video storyboard with camera direction and audio cues.',
    capabilities: ['Local Multimodal', 'Video Analysis', 'Vision Processing', 'Open-Weights'],
  },

  // 5. Autonomous AI Agents
  {
    id: 'computer-use-agent',
    name: 'Computer Use & Gemini Tasks',
    category: 'agent',
    badge: 'Autonomous Screen & Browser Automation',
    provider: 'ZENVORA Autonomous Core',
    descriptionGu:
      'AI પોતે સ્ક્રીન અને બ્રાઉઝર જુએ છે, જાતે બટન ક્લિક કરે છે, ફોર્મ ભરે છે અને એક એપમાંથી બીજી એપમાં ડેટા પહોંચાડે છે.',
    descriptionHi:
      'AI खुद स्क्रीन और ब्राउज़र देखता है, बटन क्लिक करता है, फॉर्म भरता है और ऐप्स के बीच डेटा ट्रांसफर करता है।',
    descriptionEn:
      'Autonomous Computer Use: Visual DOM inspection, automated clicking, intelligent form filling, and cross-application data routing.',
    actionLabelGu: 'Computer Use ટાસ્ક શરૂ કરો',
    actionLabelEn: 'Launch Computer Use Task',
    samplePromptGu:
      'વેબસાઇટ ખોલીને ડેટા એકત્રિત કરો, ફોર્મ ભરો અને પરિણામ સ્ક્રિપ્ટમાં સાચવો.',
    samplePromptEn:
      'Navigate to destination site, extract key structured entities, fill out submission form, and capture visual proof.',
    capabilities: ['Visual Screen Inspection', 'Click & Navigation', 'Form Auto-Fill', 'Cross-App Routing'],
  },
  {
    id: 'multi-agent-swarm',
    name: 'Multi-Agent Swarm (Google Antigravity)',
    category: 'agent',
    badge: 'Stitch Loop • Autonomous AI Team',
    provider: 'Google Antigravity & ZENVORA Swarm',
    descriptionGu:
      'AI એજન્ટ્સની આખી ટીમ (Orchestrator, Research, Coding, Testing, Verification, Strategy) સાથે મળીને આપમેળે કામ કરે છે.',
    descriptionHi:
      'AI एजेंट्स की पूरी टीम (Orchestrator, Research, Coding, Testing, Verification) एक साथ मिलकर काम पूरा करती है।',
    descriptionEn:
      'Google Antigravity / Stitch Loop Swarm: Multi-agent fleet autonomously planning, researching, writing code, testing, and self-improving.',
    actionLabelGu: '7-સ્ટેજ મલ્ટિ-એજન્ટ સ્વોર્મ રન કરો',
    actionLabelEn: 'Run Multi-Agent Swarm',
    samplePromptGu:
      'એક સંપૂર્ણ વેબ એપ્લિકેશનનું આયોજન, કોડિંગ, બગ ફિક્સિંગ અને વેરીફિકેશન આખી એજન્ટ ટીમ દ્વારા આપમેળે કરાવો.',
    samplePromptEn:
      'Launch collaborative 7-stage swarm loop to analyze requirements, generate code, run verification tests, and produce deliverables.',
    capabilities: ['7-Stage Swarm Loop', 'Agent Message Passing', 'Auto Bug Fixing', 'Self-Improving Memory'],
  },

  // 6. Autonomous Gaming Agent (Free Fire & PUBG Mobile / PC)
  {
    id: 'gaming-ai-agent',
    name: 'ZENVORA Gaming AI Bot (Free Fire & PUBG)',
    category: 'gaming',
    badge: 'Auto Game Player & Tactical Co-Pilot',
    provider: 'SIMA 2 Gaming Core & ADB Bridge',
    descriptionGu:
      'Free Fire અને PUBG (BGMI) ગેમ જાતે રમવાની સુવિધા: કમ્પ્યુટર વિઝનથી એનિમી શોધવા, ઓટો-લૂટ, સેફ ઝોન મૂવમેન્ટ અને બ્લુસ્ટેક્સ/એન્ડ્રોઇડ એમ્યુલેટર ઓટોમેશન.',
    descriptionHi:
      'Free Fire और PUBG (BGMI) गेम खुद खेलने की सुविधा: कंप्यूटर विज़न से दुश्मन ढूंढना, ऑटो-लूट, सेफ ज़ोन मूवमेंट और एमुलेटर ऑटोमेशन।',
    descriptionEn:
      'Autonomous Battle Royale Game Bot for Free Fire and PUBG: Visual enemy ESP, safe zone rotation, automated looting, and ADB emulator controller.',
    actionLabelGu: 'Free Fire / PUBG ગેમિંગ બોટ શરૂ કરો',
    actionLabelEn: 'Launch Gaming Bot Studio',
    samplePromptGu:
      'Free Fire ગેમ માટે ઓટોનોમસ ગેમિંગ બોટ સક્રિય કરો: સેફ ઝોનમાં પહોંચો, Lv.3 આર્મર લૂટો અને એનિમી ટ્રેકિંગ સિમ્યુલેશન ચલાવો.',
    samplePromptEn:
      'Deploy autonomous PUBG/Free Fire survival bot: analyze radar coordinates, optimize recoil control, and execute tactical zone rotation.',
    capabilities: ['Auto-Play Bot', 'Enemy Visual ESP', 'Recoil Control Macro', 'ADB Emulator Bridge', 'Safe Zone Pathfinder'],
  },
];
