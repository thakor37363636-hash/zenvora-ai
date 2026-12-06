import type {
  CartoonStoryProject,
  LanguageCode,
  VideoAspectRatio,
} from '../shared/types.ts';

export interface CartoonStoryPreset {
  id: string;
  labelGu: string;
  labelHi: string;
  labelEn: string;
  storyPrompt: string;
  language: LanguageCode;
  aspectRatio: VideoAspectRatio;
}

export const CARTOON_STORY_PRESETS: CartoonStoryPreset[] = [
  {
    id: 'court-comedy',
    labelGu: '⚖ અદાલતની રમૂજ',
    labelHi: '⚖ अदालत की कॉमेडी',
    labelEn: '⚖ Courtroom Comedy',
    language: 'gu',
    aspectRatio: '9:16',
    storyPrompt:
      'ગામની અદાલતમાં હવાલદાર ભોલુ રાજુને લઈને આવે છે. રાજુ જજ સાહેબને કહે છે કે લાડુ ઉંદર નહીં પણ બિલાડી ખાઈ ગઈ. જજ સાહેબ ચતુર સવાલ પૂછે છે અને બધા ખુશીથી હસી પડે છે.',
  },
  {
    id: 'akbar-birbal',
    labelGu: '👑 રાજા અને બીરબલ',
    labelHi: '👑 राजा और बीरबल',
    labelEn: '👑 King & Birbal',
    language: 'gu',
    aspectRatio: '16:9',
    storyPrompt:
      'એક રાજા અને બીરબલની વાર્તા બનાવો જેમાં રાજા બીરબલને મુશ્કેલ પ્રશ્ન પૂછે છે. ચતુર બીરબલ હસતાં હસતાં દરબારમાં સાચો જવાબ આપે છે અને સૌ ખુશીથી નાચી ઉઠે છે.',
  },
  {
    id: 'elephant-robot',
    labelGu: '🐘 હાથી અને રોબોટ મિત્ર',
    labelHi: '🐘 हाथी और रोबोट दोस्त',
    labelEn: '🐘 Elephant & Robot',
    language: 'hi',
    aspectRatio: '1:1',
    storyPrompt:
      'हरे जंगल में गज्जू हाथी और रोबो दोस्त नदी किनारे दौड़ लगाते हैं। अचानक बारिश आती है और दोनों खुशी से छलांग लगाकर नाचते हैं।',
  },
  {
    id: 'space-adventure',
    labelGu: '🚀 અંતરિક્ષની સફર',
    labelHi: '🚀 अंतरिक्ष का सफ़र',
    labelEn: '🚀 Space Adventure',
    language: 'en',
    aspectRatio: '16:9',
    storyPrompt:
      'Aarav and Robo Buddy land on a glowing starry planet. Robo waves happily, Aarav jumps over moon rocks, and they celebrate under golden starlight.',
  },
];

export const DEFAULT_CARTOON_PROJECT: CartoonStoryProject = {
  id: 'cartoon_default_court_gu',
  title: 'જજ સાહેબ અને રાજુની રમૂજી અદાલત',
  storyPrompt: CARTOON_STORY_PRESETS[0].storyPrompt,
  language: 'gu',
  style: '3d',
  renderEngine: '3d-pbr',
  aspectRatio: '9:16',
  resolution: '720p',
  bgMusicStyle: 'cheerful',
  engineUsed: 'local-fallback',
  modelUsed: 'zenvora-local-3d-cartoon-director-v3',
  fallbackUsed: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  characters: [
    {
      id: 'char_judge',
      name: 'જજ સાહેબ',
      role: 'ન્યાયાધીશ',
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
      name: 'રાજુ',
      role: 'મુખ્ય પાત્ર',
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
      voicePitch: 1.15,
      voiceRate: 1.04,
      geminiVoiceName: 'Puck',
    },
    {
      id: 'char_officer',
      name: 'હવાલદાર ભોલુ',
      role: 'પોલીસ',
      species: 'human',
      bodyBuild: 'broad',
      hairStyle: 'cap',
      accessory: 'mustache',
      shirtColor: '#ca8a04',
      pantsColor: '#713f12',
      accentColor: '#38bdf8',
      skinTone: '#e8b388',
      hairColor: '#1f2937',
      scale: 1.02,
      voiceGender: 'male',
      voicePitch: 0.92,
      voiceRate: 1.0,
      geminiVoiceName: 'Fenrir',
    },
  ],
  scenes: [
    {
      id: 'scene_1',
      sceneNumber: 1,
      title: 'દ્રશ્ય ૧: અદાલતમાં પ્રવેશ',
      background: 'courtroom',
      durationSec: 4,
      camera: 'zoom-in',
      transition: 'crossfade',
      weather: 'sunbeams',
      speakerCharacterId: 'char_officer',
      dialogue: 'જજ સાહેબ! આજે ગામના ચાવાળા રાજુનો અનોખો કેસ આવ્યો છે!',
      caption: 'જજ સાહેબ! આજે ગામના ચાવાળા રાજુનો અનોખો કેસ આવ્યો છે!',
      actors: [
        { characterId: 'char_officer', action: 'walk', expression: 'talking', startX: 0.16, targetX: 0.28, yOffset: 0, facing: 1 },
        { characterId: 'char_judge', action: 'idle', expression: 'thinking', startX: 0.5, targetX: 0.5, yOffset: 0, facing: 1 },
        { characterId: 'char_hero', action: 'wave', expression: 'happy', startX: 0.78, targetX: 0.74, yOffset: 0, facing: -1 },
      ],
    },
    {
      id: 'scene_2',
      sceneNumber: 2,
      title: 'દ્રશ્ય ૨: રાજુનો ખુલાસો',
      background: 'courtroom',
      durationSec: 4,
      camera: 'pan-right',
      transition: 'slide-left',
      weather: 'clear',
      speakerCharacterId: 'char_hero',
      dialogue: 'સાહેબ, લાડુ ઉંદર નહીં પણ પેલો ચતુર બિલાડો ખાઈ ગયો છે!',
      caption: 'સાહેબ, લાડુ ઉંદર નહીં પણ પેલો ચતુર બિલાડો ખાઈ ગયો છે!',
      actors: [
        { characterId: 'char_officer', action: 'idle', expression: 'surprised', startX: 0.26, targetX: 0.24, yOffset: 0, facing: 1 },
        { characterId: 'char_judge', action: 'idle', expression: 'surprised', startX: 0.5, targetX: 0.5, yOffset: 0, facing: 1 },
        { characterId: 'char_hero', action: 'talk', expression: 'talking', startX: 0.74, targetX: 0.68, yOffset: 0, facing: -1 },
      ],
    },
    {
      id: 'scene_3',
      sceneNumber: 3,
      title: 'દ્રશ્ય ૩: ગામ તરફ દોડ',
      background: 'village',
      durationSec: 4,
      camera: 'follow-speaker',
      transition: 'wipe-right',
      weather: 'sunbeams',
      speakerCharacterId: 'char_hero',
      dialogue: 'ચાલો બધા બગીચા તરફ દોડીએ અને અસલી સબૂત શોધી કાઢીએ!',
      caption: 'ચાલો બધા બગીચા તરફ દોડીએ અને અસલી સબૂત શોધી કાઢીએ!',
      actors: [
        { characterId: 'char_hero', action: 'run', expression: 'happy', startX: 0.18, targetX: 0.56, yOffset: 0, facing: 1 },
        { characterId: 'char_officer', action: 'run', expression: 'surprised', startX: 0.1, targetX: 0.34, yOffset: 0, facing: 1 },
      ],
    },
    {
      id: 'scene_4',
      sceneNumber: 4,
      title: 'દ્રશ્ય ૪: આનંદનો જશ્ન',
      background: 'forest',
      durationSec: 4,
      camera: 'zoom-out',
      transition: 'zoom-crossfade',
      weather: 'sunbeams',
      speakerCharacterId: 'char_judge',
      dialogue: 'સત્યનો વિજય થયો! બધા મિત્રો ખુશીથી નાચી ઉઠ્યા!',
      caption: 'સત્યનો વિજય થયો! બધા મિત્રો ખુશીથી નાચી ઉઠ્યા!',
      actors: [
        { characterId: 'char_hero', action: 'dance', expression: 'happy', startX: 0.3, targetX: 0.32, yOffset: 0, facing: 1 },
        { characterId: 'char_judge', action: 'jump', expression: 'happy', startX: 0.52, targetX: 0.52, yOffset: 0, facing: 1 },
        { characterId: 'char_officer', action: 'dance', expression: 'happy', startX: 0.72, targetX: 0.74, yOffset: 0, facing: -1 },
      ],
    },
  ],
};

export interface CartoonStudioUiStrings {
  badge: string;
  studioTitle: string;
  studioSubtitle: string;
  modeCartoon: string;
  modePrompts: string;
  storyLabel: string;
  storyPlaceholder: string;
  presetsLabel: string;
  aspectRatioLabel: string;
  resolutionLabel: string;
  bgmLabel: string;
  aiToggleAi: string;
  aiToggleLocal: string;
  generateCartoonBtn: string;
  generatingBtn: string;
  saveProjectBtn: string;
  savedProjectsLabel: string;
  tabScenes: string;
  tabCharacters: string;
  tabExport: string;
  playAll: string;
  pause: string;
  replay: string;
  previewScene: string;
  voiceLabel: string;
  musicLabel: string;
  addScene: string;
  addCharacter: string;
  testVoice: string;
  exportVideoBtn: string;
  exportingBtn: string;
  cancelExportBtn: string;
  downloadVideoBtn: string;
  downloadSrtBtn: string;
  downloadProjectBtn: string;
  formatLabel: string;
  engine3dLabel: string;
  engine2dLabel: string;
  engineWanLabel: string;
  convertMp4Btn: string;
  convertingMp4Btn: string;
}

const GU_STRINGS: CartoonStudioUiStrings = {
  badge: 'ZENVORA 3D & 2D CARTOON STUDIO',
  studioTitle: 'AI 3D કાર્ટૂન મૂવી સ્ટુડિયો',
  studioSubtitle:
    'ગુજરાતી, હિન્દી કે અંગ્રેજી વાર્તા લખો — બિલ્ટ-ઇન ફ્રી 3D PBR એન્જિન આપોઆપ પાત્રો, એનિમેશન, લાઇટિંગ, અવાજ અને MP4 એક્સપોર્ટ તૈયાર કરશે.',
  modeCartoon: 'કાર્ટૂન સ્ટુડિયો',
  modePrompts: 'AI પ્રોમ્પ્ટ & ઓટોમેશન',
  storyLabel: 'તમારી વાર્તા અથવા દ્રશ્યનો વિચાર લખો (ગુજરાતી / હિન્દી / English)',
  storyPlaceholder:
    'ઉદાહરણ: એક રાજા અને બીરબલની વાર્તા બનાવો જેમાં રાજા બીરબલને મુશ્કેલ પ્રશ્ન પૂછે છે...',
  presetsLabel: 'રેડી વાર્તાઓ',
  aspectRatioLabel: 'વિડિયો સાઇઝ',
  resolutionLabel: 'ક્વોલિટી',
  bgmLabel: 'બેકગ્રાઉન્ડ સંગીત',
  aiToggleAi: 'Gemini AI સ્ટોરી + ફ્રી ફોલબેક',
  aiToggleLocal: 'ફ્રી લોકલ મોડ ($0)',
  generateCartoonBtn: 'કાર્ટૂન બનાવો',
  generatingBtn: '3D દ્રશ્યો બની રહ્યા છે...',
  saveProjectBtn: 'પ્રોજેક્ટ સાચવો',
  savedProjectsLabel: 'સાચવેલા પ્રોજેક્ટ્સ',
  tabScenes: 'દ્રશ્યો (Scenes)',
  tabCharacters: 'પાત્રો (Characters)',
  tabExport: 'વિડિયો એક્સપોર્ટ',
  playAll: 'ચલાવો',
  pause: 'રોકો',
  replay: 'ફરીથી ચલાવો',
  previewScene: 'આ દ્રશ્ય જુઓ',
  voiceLabel: 'અવાજ',
  musicLabel: 'સંગીત',
  addScene: 'નવું દ્રશ્ય ઉમેરો',
  addCharacter: 'નવું પાત્ર ઉમેરો',
  testVoice: 'અવાજ ટેસ્ટ કરો',
  exportVideoBtn: 'વિડિયો એક્સપોર્ટ કરો',
  exportingBtn: 'વિડિયો રેન્ડર થઈ રહ્યો છે...',
  cancelExportBtn: 'રદ કરો',
  downloadVideoBtn: 'વિડિયો ડાઉનલોડ કરો',
  downloadSrtBtn: 'SRT સબટાઈટલ ડાઉનલોડ',
  downloadProjectBtn: 'સ્ટોરી JSON ડાઉનલોડ',
  formatLabel: 'એક્સપોર્ટ ફોર્મેટ',
  engine3dLabel: '3D PBR સ્ટુડિયો (ફ્રી બિલ્ટ-ઇન)',
  engine2dLabel: '2D કાર્ટૂન સ્ટુડિયો',
  engineWanLabel: 'Wan 2.2 / 2.1 AI (Kaggle ફ્રી GPU)',
  convertMp4Btn: 'રિયલ MP4 (H.264) બનાવો',
  convertingMp4Btn: 'FFmpeg MP4 બની રહ્યો છે...',
};

const HI_STRINGS: CartoonStudioUiStrings = {
  badge: 'ZENVORA 3D & 2D CARTOON STUDIO',
  studioTitle: 'AI 3D कार्टून मूवी स्टूडियो',
  studioSubtitle:
    'गुजराती, हिंदी या अंग्रेज़ी में कहानी लिखें — बिल्ट-इन फ्री 3D PBR इंजन अपने आप पात्र, एनिमेशन, लाइटिंग, आवाज़ और MP4 एक्सपोर्ट तैयार करेगा।',
  modeCartoon: 'कार्टून स्टूडियो',
  modePrompts: 'AI प्रॉम्प्ट & ऑटोमेशन',
  storyLabel: 'अपनी कहानी या दृश्य लिखें (ગુજરાતી / हिन्दी / English)',
  storyPlaceholder:
    'उदाहरण: एक राजा और बीरबल की कहानी बनाएँ जिसमें राजा दरबार में मुश्किल सवाल पूछता है...',
  presetsLabel: 'सैंपल कहानियाँ',
  aspectRatioLabel: 'वीडियो अनुपात',
  resolutionLabel: 'रिज़ॉल्यूशन',
  bgmLabel: 'बैकग्राउंड म्यूज़िक',
  aiToggleAi: 'Gemini AI स्टोरी + फ्री फॉलबैक',
  aiToggleLocal: 'फ्री लोकल मोड ($0)',
  generateCartoonBtn: 'कार्टून बनाएँ',
  generatingBtn: '3D दृश्य तैयार हो रहे हैं...',
  saveProjectBtn: 'प्रोजेक्ट सेव करें',
  savedProjectsLabel: 'सेव किए गए प्रोजेक्ट्स',
  tabScenes: 'दृश्य (Scenes)',
  tabCharacters: 'पात्र (Characters)',
  tabExport: 'वीडियो एक्सपोर्ट',
  playAll: 'चलाएँ',
  pause: 'रोकें',
  replay: 'फिर से चलाएँ',
  previewScene: 'यह दृश्य देखें',
  voiceLabel: 'आवाज़',
  musicLabel: 'संगीत',
  addScene: 'नया दृश्य जोड़ें',
  addCharacter: 'नया पात्र जोड़ें',
  testVoice: 'आवाज़ टेस्ट करें',
  exportVideoBtn: 'वीडियो एक्सपोर्ट करें',
  exportingBtn: 'वीडियो रेंडर हो रहा है...',
  cancelExportBtn: 'रद्द करें',
  downloadVideoBtn: 'वीडियो डाउनलोड करें',
  downloadSrtBtn: 'SRT सबटाइटल डाउनलोड',
  downloadProjectBtn: 'स्टोरी JSON डाउनलोड',
  formatLabel: 'एक्सपोर्ट फॉर्मेट',
  engine3dLabel: '3D PBR स्टूडियो (फ्री बिल्ट-इन)',
  engine2dLabel: '2D कार्टून स्टूडियो',
  engineWanLabel: 'Wan 2.2 / 2.1 AI (Kaggle फ्री GPU)',
  convertMp4Btn: 'असली MP4 (H.264) बनाएँ',
  convertingMp4Btn: 'FFmpeg MP4 बन रहा है...',
};

const EN_STRINGS: CartoonStudioUiStrings = {
  badge: 'ZENVORA 3D & 2D CARTOON STUDIO',
  studioTitle: 'AI 3D Cartoon Movie Studio',
  studioSubtitle:
    'Write any story in Gujarati, Hindi, or English — the built-in free Three.js 3D PBR engine builds consistent characters, keyframed animation, voices, and MP4 export.',
  modeCartoon: 'Cartoon Studio',
  modePrompts: 'AI Prompts & Automation',
  storyLabel: 'Enter Story or Cartoon Idea (Gujarati / Hindi / English)',
  storyPlaceholder:
    'Example: Create a story about King and Birbal where the King asks a tricky question in the royal court...',
  presetsLabel: 'Story Presets',
  aspectRatioLabel: 'Aspect Ratio',
  resolutionLabel: 'Resolution',
  bgmLabel: 'Background Music',
  aiToggleAi: 'Gemini AI Story + Free Fallback',
  aiToggleLocal: 'Free Local Mode ($0)',
  generateCartoonBtn: 'Generate Cartoon',
  generatingBtn: 'Generating 3D Scenes...',
  saveProjectBtn: 'Save Project',
  savedProjectsLabel: 'Saved Projects',
  tabScenes: 'Scenes',
  tabCharacters: 'Characters',
  tabExport: 'Video Export',
  playAll: 'Play',
  pause: 'Pause',
  replay: 'Replay',
  previewScene: 'Preview Scene',
  voiceLabel: 'Voice',
  musicLabel: 'Music',
  addScene: 'Add Scene',
  addCharacter: 'Add Character',
  testVoice: 'Test Voice',
  exportVideoBtn: 'Export Video',
  exportingBtn: 'Rendering Video...',
  cancelExportBtn: 'Cancel',
  downloadVideoBtn: 'Download Video',
  downloadSrtBtn: 'Download SRT Subtitles',
  downloadProjectBtn: 'Download Story JSON',
  formatLabel: 'Export Format',
  engine3dLabel: '3D PBR Studio (Free Built-In)',
  engine2dLabel: '2D Cartoon Studio',
  engineWanLabel: 'Wan 2.2 / 2.1 AI (Optional Kaggle GPU)',
  convertMp4Btn: 'Transcode Real MP4 (H.264)',
  convertingMp4Btn: 'Transcoding MP4 via FFmpeg...',
};

export function getCartoonUiStrings(language: LanguageCode): CartoonStudioUiStrings {
  if (language === 'gu') return GU_STRINGS;
  if (language === 'hi') return HI_STRINGS;
  return EN_STRINGS;
}
