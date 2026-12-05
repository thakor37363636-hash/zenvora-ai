import { GoogleGenAI } from '@google/genai';
import type {
  CartoonAccessory,
  CartoonAction,
  CartoonBackgroundType,
  CartoonBgmStyle,
  CartoonBodyBuild,
  CartoonCameraMotion,
  CartoonCharacterSpec,
  CartoonExpression,
  CartoonHairStyle,
  CartoonSceneActorState,
  CartoonSceneSpec,
  CartoonSpecies,
  CartoonStoryProject,
  CartoonTransitionType,
  CartoonTtsResult,
  CartoonWeatherType,
  GeminiVoiceName,
  LanguageCode,
  VideoAspectRatio,
  VideoResolution,
  VideoStyle,
} from '../shared/types.ts';
import { generateRoutedJsonText } from './gemini.ts';
import {
  isOpenRouterAvailable,
  isProviderConfigured,
  isProviderInCooldown,
  resolveGeminiApiKey,
} from './modelRouter.ts';
import { detectPromptInputLanguage } from './videoPromptGenerator.ts';

export interface GenerateCartoonStoryInput {
  storyPrompt: string;
  language?: LanguageCode;
  style?: VideoStyle;
  aspectRatio?: VideoAspectRatio;
  resolution?: VideoResolution;
  bgMusicStyle?: CartoonBgmStyle;
  sceneCount?: number;
  durationPerScene?: number;
  preferLlm?: boolean;
  budgetExceeded?: boolean;
  budgetReason?: string;
  parentSignal?: AbortSignal;
}

const VALID_SPECIES: CartoonSpecies[] = ['human', 'robot', 'elephant', 'lion'];
const VALID_BUILDS: CartoonBodyBuild[] = ['slim', 'standard', 'broad', 'compact'];
const VALID_HAIRS: CartoonHairStyle[] = [
  'spiky',
  'bob',
  'turban',
  'cap',
  'crown',
  'wig',
  'ponytail',
  'bald',
];
const VALID_ACCESSORIES: CartoonAccessory[] = [
  'none',
  'glasses',
  'mustache',
  'scarf',
  'crown',
  'badge',
];
const VALID_ACTIONS: CartoonAction[] = ['walk', 'run', 'jump', 'dance', 'wave', 'talk', 'idle'];
const VALID_EXPRESSIONS: CartoonExpression[] = [
  'happy',
  'sad',
  'angry',
  'surprised',
  'talking',
  'thinking',
];
const VALID_BACKGROUNDS: CartoonBackgroundType[] = [
  'village',
  'forest',
  'courtroom',
  'darbar',
  'city',
  'school',
  'river',
  'night',
  'space',
];
const VALID_CAMERAS: CartoonCameraMotion[] = [
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'follow-speaker',
  'static',
];
const VALID_TRANSITIONS: CartoonTransitionType[] = [
  'crossfade',
  'slide-left',
  'wipe-right',
  'zoom-crossfade',
];
const VALID_WEATHERS: CartoonWeatherType[] = ['clear', 'sunbeams', 'rain', 'fireflies', 'stars'];
const VALID_GEMINI_VOICES: GeminiVoiceName[] = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function safeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

function pickEnum<T extends string>(value: unknown, valid: readonly T[], fallback: T): T {
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase() as T;
    if (valid.includes(clean)) return clean;
  }
  return fallback;
}

function detectBackgroundFromText(text: string): CartoonBackgroundType {
  const lower = text.toLowerCase();
  if (/court|judge|lawyer|અદાલત|જજ|કોર્ટ|વકીલ|अदालत|जज|वकील/.test(lower)) return 'courtroom';
  if (/king|queen|palace|darbar|birbal|akbar|રાજા|દરબાર|મહેલ|રાણી|राजा|दरबार|महल/.test(lower)) return 'darbar';
  if (/space|galaxy|planet|rocket|moon|અવકાશ|ગ્રહ|રોકેટ|अंतरिक्ष|चांद|ग्रह/.test(lower)) return 'space';
  if (/night|star|dark|firefly|રાત|ચંદ્ર|તારા|रात|तारे|चाँद/.test(lower)) return 'night';
  if (/river|lake|pond|ocean|boat|monsoon|rain|નદી|તળાવ|વરસાદ|સમુદ્ર|नदी|झील|बारिश/.test(lower)) return 'river';
  if (/school|class|teacher|student|book|શાળા|સ્કૂલ|શિક્ષક|પુસ્તક|स्कूल|शिक्षक|किताब/.test(lower)) return 'school';
  if (/city|town|traffic|office|metro|shop|શહેર|બજાર|ઓફિસ|शहर|बाज़ार|दुकान/.test(lower)) return 'city';
  if (/forest|jungle|tree|lion|elephant|peacock|જંગલ|વૃક્ષ|સિંહ|હાથી|મોર|जंगल|पेड़|शेर|हाथी|मोर/.test(lower)) return 'forest';
  return 'village';
}

function buildCastForStory(storyPrompt: string, language: LanguageCode): CartoonCharacterSpec[] {
  const lower = storyPrompt.toLowerCase();
  const hasCourt = /court|judge|lawyer|police|અદાલત|જજ|પોલીસ|વકીલ|अदालत|जज|पुलिस/.test(lower);
  const hasDarbar = /king|queen|birbal|akbar|tenali|darbar|રાજા|બિરબલ|દરબાર|મહેલ|राजा|बीरबल|दरबार/.test(lower);
  const hasRobot = /robot|bot|ai|રોબોટ|રોબો|रोबोट/.test(lower);
  const hasElephant = /elephant|hathi|haathi|હાથી|ગજ|हाथी/.test(lower);
  const hasLion = /lion|tiger|સિંહ|વાઘ|शेर/.test(lower);
  const hasGirl = /girl|sister|rani|priya|meera|princess|છોકરી|બહેન|રાણી|મીરા|लड़की|बहन|मीरा/.test(lower);
  const hasFarmer = /farmer|kisan|ખેડૂત|किसान/.test(lower);

  const label = (gu: string, hi: string, en: string) =>
    language === 'gu' ? gu : language === 'hi' ? hi : en;

  if (hasCourt) {
    return [
      {
        id: 'char_judge',
        name: label('જજ સાહેબ', 'जज साहब', 'Judge'),
        role: label('ન્યાયાધીશ', 'न्यायाधीश', 'Magistrate'),
        species: 'human',
        bodyBuild: 'broad',
        hairStyle: 'wig',
        accessory: 'glasses',
        shirtColor: '#1e293b',
        pantsColor: '#0f172a',
        accentColor: '#fbbf24',
        skinTone: '#f4c7a1',
        hairColor: '#e2e8f0',
        scale: 1.05,
        voiceGender: 'male',
        voicePitch: 0.85,
        voiceRate: 0.96,
        geminiVoiceName: 'Charon',
      },
      {
        id: 'char_hero',
        name: label('રાજુ', 'राजू', 'Raju'),
        role: label('મુખ્ય પાત્ર', 'मुख्य पात्र', 'Complainant'),
        species: 'human',
        bodyBuild: 'standard',
        hairStyle: 'spiky',
        accessory: 'scarf',
        shirtColor: '#0ea5e9',
        pantsColor: '#1e3a8a',
        accentColor: '#fde047',
        skinTone: '#f2be94',
        hairColor: '#1e1b2e',
        scale: 1,
        voiceGender: 'male',
        voicePitch: 1.12,
        voiceRate: 1.04,
        geminiVoiceName: 'Puck',
      },
      {
        id: 'char_officer',
        name: label('હવાલદાર ભોલુ', 'हवलदार भोलू', 'Officer Bholu'),
        role: label('પોલીસ અધિકારી', 'पुलिस अधिकारी', 'Guard'),
        species: 'human',
        bodyBuild: 'broad',
        hairStyle: 'cap',
        accessory: 'mustache',
        shirtColor: '#ca8a04',
        pantsColor: '#713f12',
        accentColor: '#38bdf8',
        skinTone: '#e8b388',
        hairColor: '#1f2937',
        scale: 1.03,
        voiceGender: 'male',
        voicePitch: 0.92,
        voiceRate: 1.0,
        geminiVoiceName: 'Fenrir',
      },
    ];
  }

  if (hasDarbar) {
    return [
      {
        id: 'char_king',
        name: label('મહારાજા', 'महाराजा', 'King'),
        role: label('રાજા', 'राजा', 'Monarch'),
        species: 'human',
        bodyBuild: 'broad',
        hairStyle: 'crown',
        accessory: 'mustache',
        shirtColor: '#7e22ce',
        pantsColor: '#4c1d95',
        accentColor: '#fbbf24',
        skinTone: '#f3c59d',
        hairColor: '#1c1917',
        scale: 1.08,
        voiceGender: 'male',
        voicePitch: 0.84,
        voiceRate: 0.95,
        geminiVoiceName: 'Charon',
      },
      {
        id: 'char_birbal',
        name: label('ચતુર બિરબલ', 'चतुर बीरबल', 'Wise Birbal'),
        role: label('સલાહકાર', 'सलाहकार', 'Advisor'),
        species: 'human',
        bodyBuild: 'standard',
        hairStyle: 'turban',
        accessory: 'scarf',
        shirtColor: '#0284c7',
        pantsColor: '#0f172a',
        accentColor: '#f59e0b',
        skinTone: '#f1be93',
        hairColor: '#1e1b2e',
        scale: 1,
        voiceGender: 'male',
        voicePitch: 1.05,
        voiceRate: 1.02,
        geminiVoiceName: 'Puck',
      },
      {
        id: 'char_friend',
        name: label('મીરા', 'मीरा', 'Meera'),
        role: label('દરબારી', 'दरबारी', 'Storyteller'),
        species: 'human',
        bodyBuild: 'slim',
        hairStyle: 'ponytail',
        accessory: 'none',
        shirtColor: '#10b981',
        pantsColor: '#065f46',
        accentColor: '#f43f5e',
        skinTone: '#f5c7a2',
        hairColor: '#27201c',
        scale: 0.96,
        voiceGender: 'female',
        voicePitch: 1.24,
        voiceRate: 1.02,
        geminiVoiceName: 'Kore',
      },
    ];
  }

  const cast: CartoonCharacterSpec[] = [
    {
      id: 'char_lead',
      name: hasElephant
        ? label('ગજુ હાથી', 'गज्जू हाथी', 'Gaju Elephant')
        : hasLion
        ? label('શેરુ સિંહ', 'शेरू सिंह', 'Sheru Lion')
        : hasFarmer
        ? label('કિસાન કાકા', 'किसान काका', 'Kisan Kaka')
        : label('આરવ', 'आरव', 'Aarav'),
      role: label('મુખ્ય હીરો', 'मुख्य नायक', 'Hero'),
      species: hasElephant ? 'elephant' : hasLion ? 'lion' : 'human',
      bodyBuild: hasElephant ? 'broad' : 'standard',
      hairStyle: hasFarmer ? 'turban' : 'spiky',
      accessory: hasFarmer ? 'mustache' : 'scarf',
      shirtColor: hasElephant ? '#94a3b8' : hasLion ? '#f59e0b' : '#10b981',
      pantsColor: '#1e293b',
      accentColor: '#fbbf24',
      skinTone: hasElephant ? '#94a3b8' : hasLion ? '#fbbf24' : '#f4c39a',
      hairColor: '#1e1b2e',
      scale: hasElephant ? 1.12 : 1.0,
      voiceGender: 'male',
      voicePitch: hasElephant ? 0.8 : 1.12,
      voiceRate: 1.02,
      geminiVoiceName: hasElephant ? 'Charon' : 'Puck',
    },
    {
      id: 'char_partner',
      name: hasRobot
        ? label('રોબો મિત્ર', 'रोबो दोस्त', 'Robo Buddy')
        : hasLion && hasElephant
        ? label('શેરુ સિંહ', 'शेरू सिंह', 'Sheru Lion')
        : hasGirl
        ? label('દીયા', 'दीया', 'Diya')
        : label('કબીર', 'कबीर', 'Kabir'),
      role: label('ખાસ મિત્ર', 'खास दोस्त', 'Companion'),
      species: hasRobot ? 'robot' : hasLion && hasElephant ? 'lion' : 'human',
      bodyBuild: hasRobot ? 'compact' : 'slim',
      hairStyle: hasRobot ? 'bald' : hasGirl ? 'ponytail' : 'cap',
      accessory: hasRobot ? 'badge' : 'glasses',
      shirtColor: hasRobot ? '#06b6d4' : hasGirl ? '#ec4899' : '#3b82f6',
      pantsColor: '#0f172a',
      accentColor: '#34d399',
      skinTone: hasRobot ? '#e2e8f0' : '#f5c7a2',
      hairColor: '#1e1b2e',
      scale: hasRobot ? 0.94 : 0.96,
      voiceGender: hasRobot ? 'child' : hasGirl ? 'female' : 'male',
      voicePitch: hasRobot ? 1.32 : hasGirl ? 1.24 : 1.04,
      voiceRate: 1.05,
      geminiVoiceName: hasGirl ? 'Kore' : 'Zephyr',
    },
  ];

  if (!hasElephant && !hasLion) {
    cast.push({
      id: 'char_elder',
      name: label('દાદાજી', 'दादाजी', 'Grandpa'),
      role: label('માર્ગદર્શક', 'मार्गदर्शक', 'Mentor'),
      species: 'human',
      bodyBuild: 'broad',
      hairStyle: 'turban',
      accessory: 'mustache',
      shirtColor: '#f97316',
      pantsColor: '#7c2d12',
      accentColor: '#fde047',
      skinTone: '#efc198',
      hairColor: '#e2e8f0',
      scale: 1.04,
      voiceGender: 'male',
      voicePitch: 0.86,
      voiceRate: 0.94,
      geminiVoiceName: 'Fenrir',
    });
  }

  return cast;
}

function splitStorySentences(storyPrompt: string): string[] {
  return storyPrompt
    .split(/[\n।.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

export function buildDeterministicCartoonStory(
  input: GenerateCartoonStoryInput
): CartoonStoryProject {
  const cleanPrompt = input.storyPrompt.trim();
  const language = input.language ?? detectPromptInputLanguage(cleanPrompt, 'gu');
  const style: VideoStyle = input.style ?? 'cartoon';
  const aspectRatio: VideoAspectRatio = input.aspectRatio ?? '9:16';
  const resolution: VideoResolution = input.resolution ?? '720p';
  const bgMusicStyle: CartoonBgmStyle = input.bgMusicStyle ?? 'cheerful';
  const sceneCount = clamp(Math.round(input.sceneCount ?? 4), 2, 8);
  const durationPerScene = clamp(Math.round(input.durationPerScene ?? 5), 2, 15);

  const characters = buildCastForStory(cleanPrompt, language);
  const sentences = splitStorySentences(cleanPrompt);
  const defaultBackground = detectBackgroundFromText(cleanPrompt);

  const sceneBlueprints: Array<{
    titleGu: string;
    titleHi: string;
    titleEn: string;
    dialogueGu: (c0: string, c1: string) => string;
    dialogueHi: (c0: string, c1: string) => string;
    dialogueEn: (c0: string, c1: string) => string;
    primaryAction: CartoonAction;
    secondaryAction: CartoonAction;
    primaryExpr: CartoonExpression;
    secondaryExpr: CartoonExpression;
    camera: CartoonCameraMotion;
    transition: CartoonTransitionType;
    weather: CartoonWeatherType;
    startX0: number;
    targetX0: number;
    startX1: number;
    targetX1: number;
  }> = [
    {
      titleGu: 'દ્રશ્ય ૧: વાર્તાની શરૂઆત અને મિલન',
      titleHi: 'दृश्य 1: कहानी की शुरुआत और मुलाक़ात',
      titleEn: 'Scene 1: Opening Arrival & Greeting',
      dialogueGu: (c0, c1) => `નમસ્તે ${c1}! ચાલો આજે એક નવી અને મજેદાર સફરની શરૂઆત કરીએ!`,
      dialogueHi: (c0, c1) => `नमस्ते ${c1}! चलो आज एक नए और मज़ेदार सफ़र की शुरुआत करें!`,
      dialogueEn: (_c0, c1) => `Hello ${c1}! Let us start our exciting new adventure today!`,
      primaryAction: 'walk',
      secondaryAction: 'wave',
      primaryExpr: 'happy',
      secondaryExpr: 'happy',
      camera: 'zoom-in',
      transition: 'crossfade',
      weather: 'sunbeams',
      startX0: 0.16,
      targetX0: 0.34,
      startX1: 0.72,
      targetX1: 0.66,
    },
    {
      titleGu: 'દ્રશ્ય ૨: ઝડપી દોડ અને આશ્ચર્ય',
      titleHi: 'दृश्य 2: तेज़ दौड़ और बड़ा आश्चर्य',
      titleEn: 'Scene 2: Energetic Chase & Surprise',
      dialogueGu: () => `અરે વાહ! જરા જુઓ તો ખરા, સામે કંઈક અનોખું અને ચોંકાવનારું બની રહ્યું છે!`,
      dialogueHi: () => `अरे वाह! ज़रा उधर देखो, सामने कुछ बहुत ही अनोखा और हैरान करने वाला हो रहा है!`,
      dialogueEn: () => `Whoa! Look over there—something unexpected and amazing is happening!`,
      primaryAction: 'run',
      secondaryAction: 'jump',
      primaryExpr: 'surprised',
      secondaryExpr: 'angry',
      camera: 'pan-right',
      transition: 'slide-left',
      weather: 'clear',
      startX0: 0.18,
      targetX0: 0.52,
      startX1: 0.68,
      targetX1: 0.80,
    },
    {
      titleGu: 'દ્રશ્ય ૩: મુખ્ય સંવાદ અને સમજદારી',
      titleHi: 'दृश्य 3: मुख्य संवाद और समझदारी',
      titleEn: 'Scene 3: Crucial Dialogue & Problem Solving',
      dialogueGu: () => `ચિંતા ન કરો, આપણે સાથે મળીને હિંમત અને સમજદારીથી રસ્તો કાઢીશું!`,
      dialogueHi: () => `चिंता मत करो, हम सब मिलकर हिम्मत और समझदारी से रास्ता निकाल लेंगे!`,
      dialogueEn: () => `Do not worry—together with courage and wisdom, we will solve this!`,
      primaryAction: 'talk',
      secondaryAction: 'idle',
      primaryExpr: 'sad',
      secondaryExpr: 'talking',
      camera: 'follow-speaker',
      transition: 'wipe-right',
      weather: defaultBackground === 'night' || defaultBackground === 'forest' ? 'fireflies' : 'sunbeams',
      startX0: 0.32,
      targetX0: 0.36,
      startX1: 0.70,
      targetX1: 0.64,
    },
    {
      titleGu: 'દ્રશ્ય ૪: ખુશીનો વિજય અને નૃત્ય',
      titleHi: 'दृश्य 4: खुशी की जीत और जश्न',
      titleEn: 'Scene 4: Joyful Victory & Celebration',
      dialogueGu: () => `આખરે સત્ય અને મિત્રતાનો વિજય થયો! સૌ સાથે મળીને આનંદથી નાચી ઉઠ્યા!`,
      dialogueHi: () => `आखिरकार सच्चाई और दोस्ती की जीत हुई! सब मिलकर खुशी से झूम उठे!`,
      dialogueEn: () => `Truth and friendship won at last! Everyone danced together in pure joy!`,
      primaryAction: 'dance',
      secondaryAction: 'dance',
      primaryExpr: 'happy',
      secondaryExpr: 'happy',
      camera: 'zoom-out',
      transition: 'zoom-crossfade',
      weather: defaultBackground === 'night' || defaultBackground === 'space' ? 'stars' : 'sunbeams',
      startX0: 0.34,
      targetX0: 0.38,
      startX1: 0.66,
      targetX1: 0.62,
    },
  ];

  const scenes: CartoonSceneSpec[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const bp = sceneBlueprints[i % sceneBlueprints.length];
    const speaker = characters[i % characters.length];
    const partner = characters[(i + 1) % characters.length] || speaker;
    const rawSentence = sentences[i];
    const fallbackDialogue =
      language === 'gu'
        ? bp.dialogueGu(speaker.name, partner.name)
        : language === 'hi'
        ? bp.dialogueHi(speaker.name, partner.name)
        : bp.dialogueEn(speaker.name, partner.name);

    const dialogue =
      rawSentence && rawSentence.length >= 6
        ? rawSentence
        : fallbackDialogue;

    const sceneBackground =
      i === 1 && defaultBackground === 'village'
        ? 'forest'
        : i === 2 && defaultBackground === 'forest'
        ? 'river'
        : defaultBackground;

    const actors: CartoonSceneActorState[] = characters.map((char, cIdx) => {
      if (cIdx === 0) {
        return {
          characterId: char.id,
          action: i % characters.length === 0 ? bp.primaryAction : bp.secondaryAction,
          expression: i % characters.length === 0 ? 'talking' : bp.primaryExpr,
          startX: bp.startX0,
          targetX: bp.targetX0,
          yOffset: 0,
          facing: bp.targetX0 >= bp.startX0 ? 1 : -1,
        };
      }
      if (cIdx === 1) {
        return {
          characterId: char.id,
          action: i % characters.length === 1 ? 'talk' : bp.secondaryAction,
          expression: i % characters.length === 1 ? 'talking' : bp.secondaryExpr,
          startX: bp.startX1,
          targetX: bp.targetX1,
          yOffset: 0,
          facing: -1,
        };
      }
      return {
        characterId: char.id,
        action: i === sceneCount - 1 ? 'dance' : 'idle',
        expression: i === 2 ? 'thinking' : 'happy',
        startX: 0.5,
        targetX: 0.5,
        yOffset: 0,
        facing: 1,
      };
    });

    const title =
      language === 'gu'
        ? bp.titleGu
        : language === 'hi'
        ? bp.titleHi
        : bp.titleEn;

    scenes.push({
      id: `scene_${i + 1}`,
      sceneNumber: i + 1,
      title: i >= 4 ? `${title} (${i + 1})` : title,
      background: sceneBackground,
      durationSec: durationPerScene,
      camera: bp.camera,
      transition: bp.transition,
      weather: bp.weather,
      speakerCharacterId: speaker.id,
      dialogue,
      caption: dialogue,
      actors,
    });
  }

  const shortTitle =
    cleanPrompt.length > 48 ? `${cleanPrompt.slice(0, 45).trim()}...` : cleanPrompt;

  const now = new Date().toISOString();
  return {
    id: `cartoon_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: shortTitle,
    storyPrompt: cleanPrompt,
    language,
    style,
    aspectRatio,
    resolution,
    bgMusicStyle,
    characters,
    scenes,
    engineUsed: 'local-fallback',
    modelUsed: 'zenvora-local-cartoon-director-v2',
    fallbackUsed: false,
    createdAt: now,
    updatedAt: now,
  };
}

function parseJsonObjectFromText(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(candidate.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function generateCartoonStoryProject(
  input: GenerateCartoonStoryInput
): Promise<{
  project: CartoonStoryProject;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}> {
  const started = Date.now();
  const baseProject = buildDeterministicCartoonStory(input);

  const geminiReady = isProviderConfigured('gemini') && !isProviderInCooldown('gemini');
  const openRouterReady = isOpenRouterAvailable();
  const shouldUseLlm =
    input.preferLlm !== false &&
    !input.budgetExceeded &&
    (geminiReady || openRouterReady);

  if (!shouldUseLlm) {
    const reason = input.budgetExceeded
      ? input.budgetReason || 'Workspace daily LLM budget reached; using zero-cost local Cartoon Director.'
      : input.preferLlm === false
      ? undefined
      : 'No external LLM API key configured; using free local Cartoon Story Director.';
    return {
      project: {
        ...baseProject,
        ...(reason ? { fallbackReason: reason } : {}),
      },
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Math.max(1, Date.now() - started),
    };
  }

  const systemInstruction = [
    'You are the ZENVORA AI 2D Cartoon Animation Director.',
    'Convert the user story into a consistent multi-character 2D cartoon storyboard JSON object.',
    'CRITICAL: Characters must keep consistent `id`, `species`, `hairStyle`, `shirtColor`, `pantsColor`, `skinTone`, `voicePitch` across EVERY scene.',
    'Write `title`, `character.name`, `character.role`, `scene.title`, `scene.dialogue`, and `scene.caption` naturally in the requested language (`gu`, `hi`, or `en`).',
    'Output strictly valid JSON matching the exact schema keys and enum values.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    storyPrompt: input.storyPrompt.trim(),
    language: baseProject.language,
    style: baseProject.style,
    aspectRatio: baseProject.aspectRatio,
    sceneCount: baseProject.scenes.length,
    durationPerSceneSec: input.durationPerScene ?? 5,
    allowedEnums: {
      species: VALID_SPECIES,
      bodyBuild: VALID_BUILDS,
      hairStyle: VALID_HAIRS,
      accessory: VALID_ACCESSORIES,
      action: VALID_ACTIONS,
      expression: VALID_EXPRESSIONS,
      background: VALID_BACKGROUNDS,
      camera: VALID_CAMERAS,
      transition: VALID_TRANSITIONS,
      weather: VALID_WEATHERS,
      geminiVoiceName: VALID_GEMINI_VOICES,
    },
    requiredSchema: {
      title: 'string in user language',
      characters: [
        {
          id: 'char_1',
          name: 'string',
          role: 'string',
          species: 'human',
          bodyBuild: 'standard',
          hairStyle: 'spiky',
          accessory: 'none',
          shirtColor: '#10b981',
          pantsColor: '#1e293b',
          accentColor: '#fbbf24',
          skinTone: '#f4c39a',
          hairColor: '#1e1b2e',
          scale: 1.0,
          voiceGender: 'male',
          voicePitch: 1.05,
          voiceRate: 1.0,
          geminiVoiceName: 'Puck',
        },
      ],
      scenes: [
        {
          sceneNumber: 1,
          title: 'string in user language',
          background: 'village',
          durationSec: 5,
          camera: 'zoom-in',
          transition: 'crossfade',
          weather: 'sunbeams',
          speakerCharacterId: 'char_1',
          dialogue: 'spoken line in user language',
          caption: 'subtitle line in user language',
          actors: [
            {
              characterId: 'char_1',
              action: 'walk',
              expression: 'happy',
              startX: 0.18,
              targetX: 0.42,
              yOffset: 0,
              facing: 1,
            },
          ],
        },
      ],
    },
  });

  try {
    const routed = await generateRoutedJsonText({
      systemInstruction,
      userPrompt,
      parentSignal: input.parentSignal,
    });

    const parsed = parseJsonObjectFromText(routed.text);
    const rawChars = Array.isArray(parsed?.characters) ? parsed.characters : null;
    const rawScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : null;
    if (!rawChars || rawChars.length === 0 || !rawScenes || rawScenes.length === 0) {
      throw new Error('LLM returned empty cartoon characters or scenes.');
    }

    const normalizedCharacters: CartoonCharacterSpec[] = rawChars
      .slice(0, 5)
      .map((item, idx) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const fb = baseProject.characters[idx % baseProject.characters.length];
        const rawId =
          typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `char_${idx + 1}`;
        const voiceGender =
          rec.voiceGender === 'female' || rec.voiceGender === 'child' ? rec.voiceGender : 'male';
        return {
          id: rawId,
          name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : fb.name,
          role: typeof rec.role === 'string' && rec.role.trim() ? rec.role.trim() : fb.role,
          species: pickEnum(rec.species, VALID_SPECIES, fb.species),
          bodyBuild: pickEnum(rec.bodyBuild, VALID_BUILDS, fb.bodyBuild),
          hairStyle: pickEnum(rec.hairStyle, VALID_HAIRS, fb.hairStyle),
          accessory: pickEnum(rec.accessory, VALID_ACCESSORIES, fb.accessory),
          shirtColor: safeHexColor(rec.shirtColor, fb.shirtColor),
          pantsColor: safeHexColor(rec.pantsColor, fb.pantsColor),
          accentColor: safeHexColor(rec.accentColor, fb.accentColor),
          skinTone: safeHexColor(rec.skinTone, fb.skinTone),
          hairColor: safeHexColor(rec.hairColor, fb.hairColor),
          scale:
            typeof rec.scale === 'number' && Number.isFinite(rec.scale)
              ? clamp(rec.scale, 0.75, 1.3)
              : fb.scale,
          voiceGender,
          voicePitch:
            typeof rec.voicePitch === 'number' && Number.isFinite(rec.voicePitch)
              ? clamp(rec.voicePitch, 0.7, 1.55)
              : fb.voicePitch,
          voiceRate:
            typeof rec.voiceRate === 'number' && Number.isFinite(rec.voiceRate)
              ? clamp(rec.voiceRate, 0.75, 1.35)
              : fb.voiceRate,
          geminiVoiceName: pickEnum(rec.geminiVoiceName, VALID_GEMINI_VOICES, fb.geminiVoiceName),
        };
      });

    const validCharIds = new Set(normalizedCharacters.map((c) => c.id));
    const normalizedScenes: CartoonSceneSpec[] = rawScenes
      .slice(0, 8)
      .map((item, idx) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const fbScene = baseProject.scenes[idx % baseProject.scenes.length];
        const rawSpeaker =
          typeof rec.speakerCharacterId === 'string' && validCharIds.has(rec.speakerCharacterId)
            ? rec.speakerCharacterId
            : normalizedCharacters[idx % normalizedCharacters.length].id;

        const rawActors = Array.isArray(rec.actors) ? rec.actors : [];
        const actors: CartoonSceneActorState[] = [];
        const seenActorIds = new Set<string>();

        for (const a of rawActors) {
          const aRec = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>;
          const cid = typeof aRec.characterId === 'string' ? aRec.characterId.trim() : '';
          if (!validCharIds.has(cid) || seenActorIds.has(cid)) continue;
          seenActorIds.add(cid);
          const startX =
            typeof aRec.startX === 'number' && Number.isFinite(aRec.startX)
              ? clamp(aRec.startX, 0.08, 0.92)
              : 0.25 + actors.length * 0.28;
          const targetX =
            typeof aRec.targetX === 'number' && Number.isFinite(aRec.targetX)
              ? clamp(aRec.targetX, 0.08, 0.92)
              : startX;
          actors.push({
            characterId: cid,
            action: pickEnum(aRec.action, VALID_ACTIONS, cid === rawSpeaker ? 'talk' : 'idle'),
            expression: pickEnum(
              aRec.expression,
              VALID_EXPRESSIONS,
              cid === rawSpeaker ? 'talking' : 'happy'
            ),
            startX,
            targetX,
            yOffset:
              typeof aRec.yOffset === 'number' && Number.isFinite(aRec.yOffset)
                ? clamp(aRec.yOffset, -60, 40)
                : 0,
            facing: aRec.facing === -1 ? -1 : 1,
          });
        }

        // Ensure every scene includes at least up to 3 cast actors cleanly
        if (actors.length === 0) {
          normalizedCharacters.slice(0, 3).forEach((char, cIdx) => {
            actors.push({
              characterId: char.id,
              action: char.id === rawSpeaker ? 'talk' : 'idle',
              expression: char.id === rawSpeaker ? 'talking' : 'happy',
              startX: clamp(0.22 + cIdx * 0.28, 0.12, 0.88),
              targetX: clamp(0.28 + cIdx * 0.24, 0.12, 0.88),
              yOffset: 0,
              facing: cIdx % 2 === 0 ? 1 : -1,
            });
          });
        }

        const dialogue =
          typeof rec.dialogue === 'string' && rec.dialogue.trim()
            ? rec.dialogue.trim()
            : fbScene.dialogue;

        return {
          id: `scene_${idx + 1}`,
          sceneNumber: idx + 1,
          title:
            typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : fbScene.title,
          background: pickEnum(rec.background, VALID_BACKGROUNDS, fbScene.background),
          durationSec:
            typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec)
              ? clamp(Math.round(rec.durationSec), 2, 15)
              : fbScene.durationSec,
          camera: pickEnum(rec.camera, VALID_CAMERAS, fbScene.camera),
          transition: pickEnum(rec.transition, VALID_TRANSITIONS, fbScene.transition),
          weather: pickEnum(rec.weather, VALID_WEATHERS, fbScene.weather),
          speakerCharacterId: rawSpeaker,
          dialogue,
          caption:
            typeof rec.caption === 'string' && rec.caption.trim() ? rec.caption.trim() : dialogue,
          actors,
        };
      });

    return {
      project: {
        ...baseProject,
        title:
          typeof parsed?.title === 'string' && parsed.title.trim()
            ? parsed.title.trim()
            : baseProject.title,
        characters: normalizedCharacters,
        scenes: normalizedScenes,
        engineUsed: routed.providerUsed,
        modelUsed: routed.modelUsed,
        fallbackUsed: routed.fallbackUsed,
        ...(routed.fallbackReason ? { fallbackReason: routed.fallbackReason } : {}),
        updatedAt: new Date().toISOString(),
      },
      inputTokens: routed.inputTokens,
      outputTokens: routed.outputTokens,
      estimatedCostUsd: routed.estimatedCostUsd,
      latencyMs: Math.max(1, Date.now() - started),
    };
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : 'External LLM unavailable; zero-cost local Cartoon Story Director used.';
    return {
      project: {
        ...baseProject,
        engineUsed: 'local-fallback',
        fallbackUsed: true,
        fallbackReason: reason,
      },
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Math.max(1, Date.now() - started),
    };
  }
}

// ============================================================================
// FREE-TIER GEMINI TTS (v1beta `gemini-3.8-flash-lite-tts`) WITH CLEAN FALLBACK
// ============================================================================

type CartoonTtsOverrideFn = (params: {
  text: string;
  voiceName: GeminiVoiceName;
  language: LanguageCode;
}) => Promise<{ audioBase64?: string } | null>;

let customCartoonTtsForTest: CartoonTtsOverrideFn | null = null;
let cachedTtsClient: { apiKey: string; client: GoogleGenAI } | null = null;

export function setCartoonTtsOverrideForTest(fn: CartoonTtsOverrideFn | null): void {
  customCartoonTtsForTest = fn;
}

function getTtsClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey().apiKey;
  if (!apiKey) return null;
  if (cachedTtsClient && cachedTtsClient.apiKey === apiKey) {
    return cachedTtsClient.client;
  }
  // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedTtsClient = { apiKey, client };
  return client;
}

export async function synthesizeCartoonSpeech(params: {
  text: string;
  language?: LanguageCode;
  voiceName?: GeminiVoiceName;
  styleHint?: string;
}): Promise<CartoonTtsResult> {
  const text = params.text.trim();
  const language = params.language ?? 'gu';
  const voiceName = pickEnum(params.voiceName, VALID_GEMINI_VOICES, 'Puck');

  if (!text) {
    return {
      ok: false,
      fallbackToBrowserSpeech: true,
      reason: 'Empty dialogue text.',
    };
  }

  try {
    if (customCartoonTtsForTest) {
      const mocked = await customCartoonTtsForTest({ text, voiceName, language });
      if (mocked?.audioBase64) {
        return {
          ok: true,
          audioBase64: mocked.audioBase64,
          mimeType: 'audio/wav',
          modelUsed: 'gemini-3.8-flash-lite-tts',
          voiceName,
          fallbackToBrowserSpeech: false,
        };
      }
      return {
        ok: false,
        fallbackToBrowserSpeech: true,
        reason: 'Mock TTS returned empty audio; falling back to browser SpeechSynthesis.',
      };
    }

    const ttsAi = getTtsClient();
    if (!ttsAi) {
      return {
        ok: false,
        fallbackToBrowserSpeech: true,
        reason: 'GEMINI_API_KEY not configured; using free browser SpeechSynthesis.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                ...(params.styleHint ? { speechMetadata: { style: params.styleHint } } : {}),
              } as { text: string },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          abortSignal: controller.signal,
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return {
          ok: false,
          fallbackToBrowserSpeech: true,
          reason: 'Gemini TTS returned no inline WAV data; using browser SpeechSynthesis.',
        };
      }

      return {
        ok: true,
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        modelUsed: 'gemini-3.8-flash-lite-tts',
        voiceName,
        fallbackToBrowserSpeech: false,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      fallbackToBrowserSpeech: true,
      reason:
        err instanceof Error
          ? `${err.message} — using free browser SpeechSynthesis fallback.`
          : 'Gemini TTS unavailable — using free browser SpeechSynthesis fallback.',
    };
  }
}
