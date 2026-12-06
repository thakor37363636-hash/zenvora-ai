import type {
  CartoonCharacterLibraryEntry,
  CartoonCharacterSpec,
  LanguageCode,
} from '../shared/types.ts';

const CUSTOM_CHAR_STORAGE_KEY = 'zenvora_custom_cartoon_characters_v1';

const label = (lang: LanguageCode, gu: string, hi: string, en: string) =>
  lang === 'gu' ? gu : lang === 'hi' ? hi : en;

export const BUILTIN_CHARACTER_LIBRARY: CartoonCharacterLibraryEntry[] = [
  {
    libraryId: 'lib_king',
    category: 'royal',
    tags: ['king', 'maharaja', 'akbar', 'emperor', 'રાજા', 'મહારાજા', 'અકબર', 'राजा', 'महाराजा', 'अकबर'],
    labelGu: 'મહારાજા (રાજા)',
    labelHi: 'महाराजा (राजा)',
    labelEn: 'Royal King',
    spec: {
      libraryId: 'lib_king',
      name: 'મહારાજા',
      role: 'રાજા',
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
  },
  {
    libraryId: 'lib_queen',
    category: 'royal',
    tags: ['queen', 'rani', 'maharani', 'રાણી', 'મહારાણી', 'रानी', 'महारानी'],
    labelGu: 'મહારાણી',
    labelHi: 'महारानी',
    labelEn: 'Royal Queen',
    spec: {
      libraryId: 'lib_queen',
      name: 'મહારાણી',
      role: 'રાણી',
      species: 'human',
      bodyBuild: 'slim',
      hairStyle: 'crown',
      accessory: 'scarf',
      shirtColor: '#be185d',
      pantsColor: '#831843',
      accentColor: '#fde047',
      skinTone: '#f6cca9',
      hairColor: '#1e1b2e',
      scale: 0.98,
      voiceGender: 'female',
      voicePitch: 1.18,
      voiceRate: 1.0,
      geminiVoiceName: 'Kore',
    },
  },
  {
    libraryId: 'lib_advisor',
    category: 'royal',
    tags: ['birbal', 'tenali', 'minister', 'advisor', 'mantri', 'બિરબલ', 'બીરબલ', 'મંત્રી', 'સલાહકાર', 'बीरबल', 'मंत्री'],
    labelGu: 'ચતુર બીરબલ / મંત્રી',
    labelHi: 'चतुर बीरबल / मंत्री',
    labelEn: 'Wise Advisor (Birbal)',
    spec: {
      libraryId: 'lib_advisor',
      name: 'ચતુર બીરબલ',
      role: 'સલાહકાર',
      species: 'human',
      bodyBuild: 'standard',
      hairStyle: 'turban',
      accessory: 'scarf',
      shirtColor: '#0284c7',
      pantsColor: '#0f172a',
      accentColor: '#f59e0b',
      skinTone: '#f1be93',
      hairColor: '#1e1b2e',
      scale: 1.0,
      voiceGender: 'male',
      voicePitch: 1.05,
      voiceRate: 1.02,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_prince',
    category: 'royal',
    tags: ['prince', 'rajkumar', 'રાજકુમાર', 'કુંવર', 'राजकुमार'],
    labelGu: 'રાજકુમાર',
    labelHi: 'राजकुमार',
    labelEn: 'Prince',
    spec: {
      libraryId: 'lib_prince',
      name: 'રાજકુમાર વીર',
      role: 'રાજકુમાર',
      species: 'human',
      bodyBuild: 'standard',
      hairStyle: 'spiky',
      accessory: 'crown',
      shirtColor: '#2563eb',
      pantsColor: '#1e3a8a',
      accentColor: '#fbbf24',
      skinTone: '#f3c59d',
      hairColor: '#1f2937',
      scale: 1.0,
      voiceGender: 'male',
      voicePitch: 1.08,
      voiceRate: 1.04,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_princess',
    category: 'royal',
    tags: ['princess', 'rajkumari', 'રાજકુમારી', 'राजकुमारी'],
    labelGu: 'રાજકુમારી',
    labelHi: 'राजकुमारी',
    labelEn: 'Princess',
    spec: {
      libraryId: 'lib_princess',
      name: 'રાજકુમારી તારા',
      role: 'રાજકુમારી',
      species: 'human',
      bodyBuild: 'slim',
      hairStyle: 'ponytail',
      accessory: 'crown',
      shirtColor: '#ec4899',
      pantsColor: '#9d174d',
      accentColor: '#fde047',
      skinTone: '#f7cfb0',
      hairColor: '#27201c',
      scale: 0.95,
      voiceGender: 'female',
      voicePitch: 1.26,
      voiceRate: 1.04,
      geminiVoiceName: 'Zephyr',
    },
  },
  {
    libraryId: 'lib_villager',
    category: 'everyday',
    tags: ['villager', 'farmer', 'kisan', 'kaka', 'ગામવાસી', 'ખેડૂત', 'કાકા', 'किसान', 'गाँव'],
    labelGu: 'ખેડૂત / ગ્રામજન',
    labelHi: 'किसान / ग्रामीण',
    labelEn: 'Farmer / Villager',
    spec: {
      libraryId: 'lib_villager',
      name: 'કિસાન કાકા',
      role: 'ગ્રામજન',
      species: 'human',
      bodyBuild: 'broad',
      hairStyle: 'turban',
      accessory: 'mustache',
      shirtColor: '#f97316',
      pantsColor: '#7c2d12',
      accentColor: '#fde047',
      skinTone: '#efc198',
      hairColor: '#e2e8f0',
      scale: 1.03,
      voiceGender: 'male',
      voicePitch: 0.88,
      voiceRate: 0.96,
      geminiVoiceName: 'Fenrir',
    },
  },
  {
    libraryId: 'lib_village_woman',
    category: 'everyday',
    tags: ['village woman', 'kamla', 'mata', 'kaki', 'ગ્રામ્ય મહિલા', 'કાકી', 'કમલા', 'गाँव की महिला', 'कमला'],
    labelGu: 'કમલા કાકી (ગ્રામ્ય મહિલા)',
    labelHi: 'कमला काकी (ग्रामीण महिला)',
    labelEn: 'Village Woman (Kamla)',
    spec: {
      libraryId: 'lib_village_woman',
      name: 'કમલા કાકી',
      role: 'ગ્રામ્ય મહિલા',
      species: 'human',
      bodyBuild: 'standard',
      hairStyle: 'ponytail',
      accessory: 'scarf',
      shirtColor: '#e11d48',
      pantsColor: '#be123c',
      accentColor: '#fbbf24',
      skinTone: '#f1be93',
      hairColor: '#1e1b2e',
      scale: 0.97,
      voiceGender: 'female',
      voicePitch: 1.18,
      voiceRate: 0.98,
      geminiVoiceName: 'Kore',
    },
  },
  {
    libraryId: 'lib_man',
    category: 'everyday',
    tags: ['man', 'raju', 'hero', 'brother', 'friend', 'માણસ', 'રાજુ', 'મિત્ર', 'આદમી', 'राजू', 'दोस्त'],
    labelGu: 'યુવાન મિત્ર (રાજુ)',
    labelHi: 'युवा दोस्त (राजू)',
    labelEn: 'Hero / Man',
    spec: {
      libraryId: 'lib_man',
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
      scale: 1.0,
      voiceGender: 'male',
      voicePitch: 1.1,
      voiceRate: 1.04,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_woman',
    category: 'everyday',
    tags: ['woman', 'mother', 'sister', 'meera', 'lady', 'સ્ત્રી', 'માતા', 'બહેન', 'મીરા', 'महिला', 'मीरा', 'माँ'],
    labelGu: 'મીરા (મહિલા)',
    labelHi: 'मीरा (महिला)',
    labelEn: 'Woman (Meera)',
    spec: {
      libraryId: 'lib_woman',
      name: 'મીરા',
      role: 'કથાકાર',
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
  },
  {
    libraryId: 'lib_boy',
    category: 'school',
    tags: ['boy', 'kid', 'child', 'student', 'aarav', 'છોકરો', 'બાળક', 'વિદ્યાર્થી', 'લડકા', 'लड़का', 'बच्चा', 'छात्र'],
    labelGu: 'બાળક / વિદ્યાર્થી',
    labelHi: 'लड़का / छात्र',
    labelEn: 'Boy / Student',
    spec: {
      libraryId: 'lib_boy',
      name: 'આરવ',
      role: 'વિદ્યાર્થી',
      species: 'human',
      bodyBuild: 'compact',
      hairStyle: 'cap',
      accessory: 'none',
      shirtColor: '#3b82f6',
      pantsColor: '#0f172a',
      accentColor: '#34d399',
      skinTone: '#f4c7a1',
      hairColor: '#1e1b2e',
      scale: 0.88,
      voiceGender: 'child',
      voicePitch: 1.28,
      voiceRate: 1.06,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_girl',
    category: 'school',
    tags: ['girl', 'diya', 'sister', 'daughter', 'છોકરી', 'દીયા', 'બાળકી', 'लड़की', 'दीया'],
    labelGu: 'દીયા (બાળકી)',
    labelHi: 'दीया (लड़की)',
    labelEn: 'Girl (Diya)',
    spec: {
      libraryId: 'lib_girl',
      name: 'દીયા',
      role: 'સાથી',
      species: 'human',
      bodyBuild: 'slim',
      hairStyle: 'bob',
      accessory: 'glasses',
      shirtColor: '#f43f5e',
      pantsColor: '#1e293b',
      accentColor: '#fde047',
      skinTone: '#f6cca9',
      hairColor: '#27201c',
      scale: 0.88,
      voiceGender: 'child',
      voicePitch: 1.32,
      voiceRate: 1.05,
      geminiVoiceName: 'Zephyr',
    },
  },
  {
    libraryId: 'lib_teacher',
    category: 'school',
    tags: ['teacher', 'guru', 'professor', 'sir', 'madam', 'શિક્ષક', 'ગુરુ', 'शिक्षक', 'गुरु'],
    labelGu: 'શિક્ષક / ગુરુજી',
    labelHi: 'शिक्षक / गुरुजी',
    labelEn: 'Teacher / Guru',
    spec: {
      libraryId: 'lib_teacher',
      name: 'ગુરુજી',
      role: 'શિક્ષક',
      species: 'human',
      bodyBuild: 'standard',
      hairStyle: 'bob',
      accessory: 'glasses',
      shirtColor: '#0f766e',
      pantsColor: '#1e293b',
      accentColor: '#fbbf24',
      skinTone: '#f2be94',
      hairColor: '#94a3b8',
      scale: 1.02,
      voiceGender: 'male',
      voicePitch: 0.94,
      voiceRate: 0.96,
      geminiVoiceName: 'Charon',
    },
  },
  {
    libraryId: 'lib_judge',
    category: 'civic',
    tags: ['judge', 'magistrate', 'court', 'જજ', 'ન્યાયાધીશ', 'अदालत', 'जज'],
    labelGu: 'જજ સાહેબ',
    labelHi: 'जज साहब',
    labelEn: 'Judge',
    spec: {
      libraryId: 'lib_judge',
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
  },
  {
    libraryId: 'lib_warrior',
    category: 'civic',
    tags: ['warrior', 'soldier', 'guard', 'police', 'officer', 'સેનાપતિ', 'સિપાહી', 'પોલીસ', 'હવાલદાર', 'सिपाही', 'पुलिस', 'योद्धा'],
    labelGu: 'સૈનિક / રક્ષક',
    labelHi: 'सैनिक / रक्षक',
    labelEn: 'Warrior / Guard',
    spec: {
      libraryId: 'lib_warrior',
      name: 'રક્ષક વીર',
      role: 'અધિકારી',
      species: 'human',
      bodyBuild: 'broad',
      hairStyle: 'cap',
      accessory: 'mustache',
      shirtColor: '#ca8a04',
      pantsColor: '#713f12',
      accentColor: '#38bdf8',
      skinTone: '#e8b388',
      hairColor: '#1f2937',
      scale: 1.04,
      voiceGender: 'male',
      voicePitch: 0.9,
      voiceRate: 1.0,
      geminiVoiceName: 'Fenrir',
    },
  },
  {
    libraryId: 'lib_elephant',
    category: 'animal',
    tags: ['elephant', 'hathi', 'gaju', 'હાથી', 'ગજુ', 'हाथी'],
    labelGu: 'ગજુ હાથી',
    labelHi: 'गज्जू हाथी',
    labelEn: 'Elephant (Gaju)',
    spec: {
      libraryId: 'lib_elephant',
      name: 'ગજુ હાથી',
      role: 'પ્રાણી મિત્ર',
      species: 'elephant',
      bodyBuild: 'broad',
      hairStyle: 'bald',
      accessory: 'none',
      shirtColor: '#94a3b8',
      pantsColor: '#64748b',
      accentColor: '#fbbf24',
      skinTone: '#94a3b8',
      hairColor: '#475569',
      scale: 1.14,
      voiceGender: 'male',
      voicePitch: 0.8,
      voiceRate: 0.96,
      geminiVoiceName: 'Charon',
    },
  },
  {
    libraryId: 'lib_lion',
    category: 'animal',
    tags: ['lion', 'tiger', 'sheru', 'સિંહ', 'વાઘ', 'શેરુ', 'शेर', 'बाघ'],
    labelGu: 'શેરુ સિંહ',
    labelHi: 'शेरू सिंह',
    labelEn: 'Lion (Sheru)',
    spec: {
      libraryId: 'lib_lion',
      name: 'શેરુ સિંહ',
      role: 'જંગલનો રાજા',
      species: 'lion',
      bodyBuild: 'broad',
      hairStyle: 'bald',
      accessory: 'none',
      shirtColor: '#f59e0b',
      pantsColor: '#d97706',
      accentColor: '#b45309',
      skinTone: '#fbbf24',
      hairColor: '#92400e',
      scale: 1.08,
      voiceGender: 'male',
      voicePitch: 0.82,
      voiceRate: 0.98,
      geminiVoiceName: 'Fenrir',
    },
  },
  {
    libraryId: 'lib_dog',
    category: 'animal',
    tags: ['dog', 'puppy', 'moti', 'કૂતરો', 'ગલુડિયું', 'મોતી', 'कुत्ता', 'पिल्ला'],
    labelGu: 'મોતી (કૂતરો)',
    labelHi: 'मोती (कुत्ता)',
    labelEn: 'Friendly Dog',
    spec: {
      libraryId: 'lib_dog',
      name: 'મોતી',
      role: 'વફાદાર મિત્ર',
      species: 'dog',
      bodyBuild: 'compact',
      hairStyle: 'bald',
      accessory: 'scarf',
      shirtColor: '#d97706',
      pantsColor: '#b45309',
      accentColor: '#ef4444',
      skinTone: '#f59e0b',
      hairColor: '#78350f',
      scale: 0.9,
      voiceGender: 'child',
      voicePitch: 1.18,
      voiceRate: 1.08,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_bird',
    category: 'animal',
    tags: ['bird', 'parrot', 'peacock', 'sparrow', 'crow', 'પક્ષી', 'પોપટ', 'મોર', 'ચકલી', 'કાગડો', 'पक्षी', 'तोता', 'मोर', 'चिड़िया'],
    labelGu: 'મીઠુ પક્ષી / પોપટ',
    labelHi: 'मिठ्ठू पक्षी / तोता',
    labelEn: 'Parrot / Bird',
    spec: {
      libraryId: 'lib_bird',
      name: 'મીઠુ પોપટ',
      role: 'ઉડતું પક્ષી',
      species: 'bird',
      bodyBuild: 'compact',
      hairStyle: 'spiky',
      accessory: 'none',
      shirtColor: '#10b981',
      pantsColor: '#059669',
      accentColor: '#fbbf24',
      skinTone: '#34d399',
      hairColor: '#ef4444',
      scale: 0.86,
      voiceGender: 'child',
      voicePitch: 1.35,
      voiceRate: 1.1,
      geminiVoiceName: 'Zephyr',
    },
  },
  {
    libraryId: 'lib_monkey',
    category: 'animal',
    tags: ['monkey', 'bandar', 'vanar', 'bunti', 'વાંદરો', 'વાનર', 'બંટી', 'बंदर', 'वानर'],
    labelGu: 'બંટી વાંદરો',
    labelHi: 'बंटी बंदर',
    labelEn: 'Monkey (Bunti)',
    spec: {
      libraryId: 'lib_monkey',
      name: 'બંટી વાંદરો',
      role: 'ચંચળ વાંદરો',
      species: 'monkey',
      bodyBuild: 'compact',
      hairStyle: 'bald',
      accessory: 'none',
      shirtColor: '#92400e',
      pantsColor: '#78350f',
      accentColor: '#fde68a',
      skinTone: '#fcd34d',
      hairColor: '#451a03',
      scale: 0.9,
      voiceGender: 'child',
      voicePitch: 1.28,
      voiceRate: 1.08,
      geminiVoiceName: 'Puck',
    },
  },
  {
    libraryId: 'lib_deer',
    category: 'animal',
    tags: ['deer', 'fawn', 'stag', 'hiran', 'હરણ', 'મૃગ', 'हिरण', 'मृग'],
    labelGu: 'ચિંટુ હરણ',
    labelHi: 'चिंटू हिरण',
    labelEn: 'Deer (Chintu)',
    spec: {
      libraryId: 'lib_deer',
      name: 'ચિંટુ હરણ',
      role: 'નમણું હરણ',
      species: 'deer',
      bodyBuild: 'slim',
      hairStyle: 'bald',
      accessory: 'none',
      shirtColor: '#d97706',
      pantsColor: '#b45309',
      accentColor: '#fef3c7',
      skinTone: '#f59e0b',
      hairColor: '#78350f',
      scale: 0.95,
      voiceGender: 'female',
      voicePitch: 1.22,
      voiceRate: 1.04,
      geminiVoiceName: 'Kore',
    },
  },
  {
    libraryId: 'lib_robot',
    category: 'scifi',
    tags: ['robot', 'bot', 'ai', 'mech', 'રોબોટ', 'રોબો', 'रोबोट'],
    labelGu: 'રોબો મિત્ર',
    labelHi: 'रोबो दोस्त',
    labelEn: 'Robo Buddy',
    spec: {
      libraryId: 'lib_robot',
      name: 'રોબો મિત્ર',
      role: 'AI સહાયક',
      species: 'robot',
      bodyBuild: 'compact',
      hairStyle: 'bald',
      accessory: 'badge',
      shirtColor: '#06b6d4',
      pantsColor: '#0f172a',
      accentColor: '#34d399',
      skinTone: '#e2e8f0',
      hairColor: '#38bdf8',
      scale: 0.95,
      voiceGender: 'child',
      voicePitch: 1.3,
      voiceRate: 1.05,
      geminiVoiceName: 'Zephyr',
    },
  },
];

export function instantiateCharacterFromLibrary(
  entry: CartoonCharacterLibraryEntry,
  language: LanguageCode,
  customId?: string
): CartoonCharacterSpec {
  const localizedName =
    entry.libraryId === 'lib_king'
      ? label(language, 'મહારાજા', 'महाराजा', 'King')
      : entry.libraryId === 'lib_queen'
      ? label(language, 'મહારાણી', 'महारानी', 'Queen')
      : entry.libraryId === 'lib_advisor'
      ? label(language, 'ચતુર બીરબલ', 'चतुर बीरबल', 'Wise Birbal')
      : entry.libraryId === 'lib_prince'
      ? label(language, 'રાજકુમાર વીર', 'राजकुमार वीर', 'Prince Veer')
      : entry.libraryId === 'lib_princess'
      ? label(language, 'રાજકુમારી તારા', 'राजकुमारी तारा', 'Princess Tara')
      : entry.libraryId === 'lib_villager'
      ? label(language, 'કિસાન કાકા', 'किसान काका', 'Kisan Kaka')
      : entry.libraryId === 'lib_village_woman'
      ? label(language, 'કમલા કાકી', 'कमला काकी', 'Kamla Ben')
      : entry.libraryId === 'lib_man'
      ? label(language, 'રાજુ', 'राजू', 'Raju')
      : entry.libraryId === 'lib_woman'
      ? label(language, 'મીરા', 'मीरा', 'Meera')
      : entry.libraryId === 'lib_boy'
      ? label(language, 'આરવ', 'आरव', 'Aarav')
      : entry.libraryId === 'lib_girl'
      ? label(language, 'દીયા', 'दीया', 'Diya')
      : entry.libraryId === 'lib_teacher'
      ? label(language, 'ગુરુજી', 'गुरुजी', 'Teacher')
      : entry.libraryId === 'lib_judge'
      ? label(language, 'જજ સાહેબ', 'जज साहब', 'Judge')
      : entry.libraryId === 'lib_warrior'
      ? label(language, 'હવાલદાર ભોલુ', 'हवलदार भोलू', 'Officer Bholu')
      : entry.libraryId === 'lib_elephant'
      ? label(language, 'ગજુ હાથી', 'गज्जू हाथी', 'Gaju Elephant')
      : entry.libraryId === 'lib_lion'
      ? label(language, 'શેરુ સિંહ', 'शेरू सिंह', 'Sheru Lion')
      : entry.libraryId === 'lib_dog'
      ? label(language, 'મોતી', 'मोती', 'Moti Dog')
      : entry.libraryId === 'lib_bird'
      ? label(language, 'મીઠુ પોપટ', 'मिठ्ठू तोता', 'Mithu Parrot')
      : entry.libraryId === 'lib_monkey'
      ? label(language, 'બંટી વાંદરો', 'बंटी बंदर', 'Bunti Monkey')
      : entry.libraryId === 'lib_deer'
      ? label(language, 'ચિંટુ હરણ', 'चिंटू हिरण', 'Chintu Deer')
      : entry.libraryId === 'lib_robot'
      ? label(language, 'રોબો મિત્ર', 'रोबो दोस्त', 'Robo Buddy')
      : entry.spec.name;

  return {
    ...entry.spec,
    id: customId || `char_${entry.libraryId.replace(/^lib_/, '')}`,
    libraryId: entry.libraryId,
    name: localizedName,
  };
}

export function loadCustomCharacterLibrary(): CartoonCharacterLibraryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_CHAR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartoonCharacterLibraryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomCharacterToLibrary(
  character: CartoonCharacterSpec
): CartoonCharacterLibraryEntry[] {
  const existing = loadCustomCharacterLibrary();
  const libraryId =
    character.libraryId && character.libraryId.startsWith('custom_')
      ? character.libraryId
      : `custom_${character.id}_${Date.now().toString(36)}`;
  const entry: CartoonCharacterLibraryEntry = {
    libraryId,
    category: 'custom',
    tags: [character.name.toLowerCase(), character.role.toLowerCase(), character.species],
    labelGu: character.name,
    labelHi: character.name,
    labelEn: character.name,
    spec: {
      libraryId,
      name: character.name,
      role: character.role,
      species: character.species,
      bodyBuild: character.bodyBuild,
      hairStyle: character.hairStyle,
      accessory: character.accessory,
      shirtColor: character.shirtColor,
      pantsColor: character.pantsColor,
      accentColor: character.accentColor,
      skinTone: character.skinTone,
      hairColor: character.hairColor,
      scale: character.scale,
      voiceGender: character.voiceGender,
      voicePitch: character.voicePitch,
      voiceRate: character.voiceRate,
      geminiVoiceName: character.geminiVoiceName,
    },
  };
  const next = [entry, ...existing.filter((item) => item.libraryId !== libraryId)].slice(0, 24);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CUSTOM_CHAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function listAllLibraryCharacters(): CartoonCharacterLibraryEntry[] {
  return [...loadCustomCharacterLibrary(), ...BUILTIN_CHARACTER_LIBRARY];
}
