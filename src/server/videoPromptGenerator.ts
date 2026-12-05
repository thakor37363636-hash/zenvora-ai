import type {
  LanguageCode,
  VideoAspectRatio,
  VideoPlatform,
  VideoPlatformSelection,
  VideoPromptClip,
  VideoPromptPackage,
  VideoStyle,
} from '../shared/types.ts';

export interface VideoPromptGenerateInput {
  topic: string;
  language?: LanguageCode;
  style?: VideoStyle;
  aspectRatio?: VideoAspectRatio;
  durationPerClip?: number;
  clipCount?: number;
  targetPlatform?: VideoPlatformSelection;
}

const GUJARATI_SCRIPT_RE = /[\u0A80-\u0AFF]/;
const HINDI_SCRIPT_RE = /[\u0900-\u097F]/;

export function detectPromptInputLanguage(
  text: string,
  fallback: LanguageCode = 'en'
): LanguageCode {
  if (GUJARATI_SCRIPT_RE.test(text)) return 'gu';
  if (HINDI_SCRIPT_RE.test(text)) return 'hi';
  return fallback;
}

const STYLE_VISUAL_DESCRIPTORS: Record<VideoStyle, { label: string; tag: string; negative: string }> = {
  cartoon: {
    label: 'Cartoon / Stylized Animation',
    tag: 'vibrant stylized 2D/3D feature-cartoon animation, expressive character silhouettes, clean bold colors, crisp cel shading, storybook charm',
    negative:
      'photorealistic skin pores, uncanny human texture, extra limbs, distorted faces, frame jitter, blurry background, watermarks, text overlays',
  },
  '3d': {
    label: '3D CGI Animation',
    tag: 'ultra-detailed stylized 3D CGI render, Unreal Engine 5 quality, rich PBR materials, subsurface scattering, volumetric depth, smooth cloth and hair physics',
    negative:
      'flat 2D sketch, low-poly artifacts, muddy textures, flickering shadows, broken anatomy, extra fingers, watermarks, distorted text',
  },
  realistic: {
    label: 'Realistic Cinema',
    tag: 'photorealistic live-action 4K cinematography, 35mm anamorphic lens, natural film grain, authentic skin and fabric textures, lifelike motion physics',
    negative:
      'plastic CGI look, cartoon outlines, oversaturated neon, warped limbs, temporal flicker, artificial lens flare clutter, watermarks, blurry text',
  },
};

const CAMERA_MOVEMENTS_BY_STYLE: Record<VideoStyle, string[]> = {
  cartoon: [
    'Gentle wide crane push-in establishing the colorful world',
    'Smooth lateral tracking dolly following the lead character in stride',
    'Playful low-angle hero arc orbiting around the action',
    'Dynamic over-the-shoulder parallax glide toward the focal discovery',
    'Warm slow pull-back crane reveal framing the full joyful finale',
    'Steady whip-pan transition into a crisp expressive close-up',
  ],
  '3d': [
    'Slow sweeping aerial orbital push-in with shallow depth of field',
    'Smooth gimbal tracking shot gliding parallel to the subject',
    'Low-angle heroic dolly zoom accentuating 3D depth layers',
    'Precision macro rack-focus glide into intricate foreground details',
    'Dramatic ascending crane pull-back revealing the grand environment',
    '360-degree slow arc camera orbit with stabilized motion',
  ],
  realistic: [
    'Slow cinematic Steadicam push-in on a 35mm prime lens',
    'Natural handheld-stabilized lateral tracking shot at eye level',
    'Subtle low-angle dolly-in capturing authentic facial emotion',
    'Smooth over-the-shoulder depth-of-field rack focus glide',
    'Majestic aerial drone pull-back revealing the wider landscape',
    'Locked cinematic medium shot with gentle breathing motion',
  ],
};

const LIGHTING_BY_STYLE: Record<VideoStyle, string[]> = {
  cartoon: [
    'Warm golden morning sunlight with soft pastel sky gradients and crisp rim highlights',
    'Bright cheerful daylight with playful dappled leaf shadows and clean bounce fill',
    'Magical twilight cobalt sky with glowing warm lanterns and rim separation',
    'Soft volumetric sunbeams piercing mist with luminous ambient bounce lighting',
    'Radiant sunset amber glow casting gentle elongated storybook shadows',
    'Cool starlit midnight blue bathed in soft firefly and moonbeam highlights',
  ],
  '3d': [
    'Volumetric studio key light with crisp emerald-cyan rim accents and subtle haze',
    'Golden hour directional sunlight with physically accurate global illumination',
    'Moody twilight neon reflections with soft specular highlights on damp surfaces',
    'Clean three-point cinematic studio lighting with delicate ambient occlusion',
    'Dramatic backlit silhouette rays cutting through floating dust motes',
    'Balanced overcast skylight with luminous emissive focal accents',
  ],
  realistic: [
    'Natural golden hour side-lighting with warm skin tones and soft atmospheric haze',
    'Soft diffused window daylight with realistic contrast and subtle catchlights',
    'Cinematic blue-hour twilight balanced against warm practical streetlamps',
    'Dramatic chiaroscuro studio lighting with soft rim separation',
    'Crisp overcast outdoor light with true-to-life color grading',
    'Warm sunset backlight with subtle anamorphic lens bloom',
  ],
};

const PIKA_CAMERA_CUES = [
  'zoom in',
  'pan right',
  'tilt up',
  'rotate cw',
  'zoom out',
  'pan left',
];

/**
 * Curated Gujarati / Hindi / English visual scene lexicon so multilingual storytellers
 * receive accurate, vivid English video-generation prompts for Kling, Luma, Runway, and Pika
 * while keeping their original Gujarati/Hindi story beats attached cleanly.
 */
const VISUAL_CONCEPT_LEXICON: Array<{ pattern: RegExp; englishCue: string }> = [
  { pattern: /કાર્ટૂન|કાર્ટુન|कार्टून|cartoon|animated|animation/i, englishCue: 'charming animated cartoon characters' },
  { pattern: /બાળક|છોકરો|છોકરી|बच्चा|लड़का|लड़की|child|kid|boy|girl/i, englishCue: 'a curious young protagonist' },
  { pattern: /ખેડૂત|किसान|farmer/i, englishCue: 'an Indian farmer in traditional attire' },
  { pattern: /મિત્ર|દોસ્ત|दोस्त|मित्र|friend|friends|companion/i, englishCue: 'loyal companions side by side' },
  { pattern: /રોબોટ|રોબો|रोबोट|robot|ai\s+friend/i, englishCue: 'a friendly expressive glowing AI robot companion' },
  { pattern: /સિંહ|शेर|lion/i, englishCue: 'a noble golden lion' },
  { pattern: /હાથી|हाथी|elephant/i, englishCue: 'a gentle majestic elephant' },
  { pattern: /મોર|मोर|peacock/i, englishCue: 'a vibrant iridescent peacock fanning its feathers' },
  { pattern: /વાંદરો|બંદર|बंदर|monkey/i, englishCue: 'a playful agile monkey' },
  { pattern: /ડ્રેગન|ड्रैगन|dragon/i, englishCue: 'a glowing mythical dragon soaring gracefully' },
  { pattern: /પક્ષી|ચકલી|चिड़िया|पक्षी|bird|sparrow/i, englishCue: 'colorful birds gliding smoothly across the sky' },
  { pattern: /જંગલ|વન|जंगल|forest|jungle|woods/i, englishCue: 'a lush sunlit forest filled with tall ancient trees and swaying foliage' },
  { pattern: /ગામ|ગ્રામ|गाँव|गांव|village/i, englishCue: 'a scenic Indian village with warm earthen homes and green fields' },
  { pattern: /શહેર|નગર|शहर|city|metropolis|mumbai|ahmedabad|delhi/i, englishCue: 'a vibrant modern skyline glowing with architectural depth' },
  { pattern: /ખેતર|खेत|field|farm/i, englishCue: 'lush emerald green agricultural fields waving in the breeze' },
  { pattern: /પર્વત|પહાડ|पर्वत|पहाड़|mountain|hills/i, englishCue: 'mist-draped mountain peaks stretching to the horizon' },
  { pattern: /નદી|સમુદ્ર|દરિયો|તળાવ|नदी|समुद्र|झील|river|ocean|sea|lake/i, englishCue: 'rippling crystalline water reflecting sky light' },
  { pattern: /મંદિર|मंदिर|temple/i, englishCue: 'an ornate carved ancient stone temple courtyard' },
  { pattern: /શાળા|સ્કૂલ|स्कूल|विद्यालय|school|classroom/i, englishCue: 'a bright welcoming school classroom' },
  { pattern: /અવકાશ|બ્રહ્માંડ|અંતરિક્ષ|अंतरिक्ष|ब्रह्मांड|space|galaxy|planet|earth/i, englishCue: 'deep starry cosmos and glowing planetary atmosphere' },
  { pattern: /વરસાદ|મેઘ|बारिश|वर्षा|rain|monsoon/i, englishCue: 'gentle monsoon raindrops glistening in golden light' },
  { pattern: /રાત|રાત્રિ|ચંદ્ર|તારા|रात|चाँद|तारे|night|moon|stars/i, englishCue: 'a serene star-filled night sky under soft moonlight' },
  { pattern: /સવાર|સૂર્યોદય|सुबह|सूर्योदय|sunrise|morning/i, englishCue: 'fresh misty dawn light breaking over the horizon' },
  { pattern: /સાંજ|સૂર્યાસ્ત|शाम|सूर्यास्त|sunset|evening/i, englishCue: 'dramatic amber sunset clouds across the sky' },
  { pattern: /શિખવું|શીખ|જ્ઞાન|પુસ્તક|सीख|ज्ञान|किताब|learn|book|study/i, englishCue: 'discovering glowing holographic knowledge pages and open books' },
  { pattern: /ઉડવું|ઉડાન|उड़ान|उड़|fly|flying|soar/i, englishCue: 'soaring upward through sunlit clouds with dynamic wind motion' },
  { pattern: /દોડવું|ચાલવું|दौड़|चल|run|walk|journey/i, englishCue: 'energetic forward movement along a scenic winding path' },
  { pattern: /ખુશ|આનંદ|હસવું|खुश|मुस्कान|happy|joy|celebrate|smile/i, englishCue: 'joyful expressive celebration with warm uplifting energy' },
  { pattern: /ભવિષ્ય|ટેકનોલોજી|ભવિષ્યની|भविष्य|तकनीक|future|futuristic|hologram|cyber/i, englishCue: 'sleek holographic HUD arcs and futuristic glass architecture' },
  { pattern: /ડ્રોન|ड्रोन|drone/i, englishCue: 'a sleek autonomous camera drone hovering steadily' },
];

function extractVisualEnglishContext(rawText: string): {
  visualCues: string[];
  asciiTokens: string[];
} {
  const cues: string[] = [];
  for (const entry of VISUAL_CONCEPT_LEXICON) {
    if (entry.pattern.test(rawText) && !cues.includes(entry.englishCue)) {
      cues.push(entry.englishCue);
    }
  }

  // Also preserve descriptive ASCII keywords (brands, proper nouns, English phrases)
  const asciiMatches = rawText.match(/[A-Za-z0-9][A-Za-z0-9'-]{1,28}/g) ?? [];
  const stopWords = new Set([
    'create', 'make', 'generate', 'video', 'prompt', 'prompts', 'scene', 'scenes',
    'story', 'topic', 'clip', 'clips', 'kling', 'luma', 'runway', 'pika', 'style',
    'cartoon', '3d', 'realistic', 'aspect', 'ratio', 'duration', 'with', 'for', 'and',
    'the', 'this', 'that', 'from', 'into', 'about', 'in', 'on', 'of', 'to', 'a', 'an',
    '16', '9', 'sec', 'seconds', 'second',
  ]);
  const asciiTokens: string[] = [];
  for (const token of asciiMatches) {
    const clean = token.trim();
    if (clean.length < 2) continue;
    if (stopWords.has(clean.toLowerCase())) continue;
    if (!asciiTokens.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      asciiTokens.push(clean);
    }
  }

  return { visualCues: cues, asciiTokens: asciiTokens.slice(0, 12) };
}

export function inferVideoPromptOptions(
  input: VideoPromptGenerateInput
): {
  language: LanguageCode;
  style: VideoStyle;
  aspectRatio: VideoAspectRatio;
  durationPerClip: number;
  clipCount: number;
  targetPlatform: VideoPlatformSelection;
} {
  const raw = input.topic.trim();
  const language = input.language ?? detectPromptInputLanguage(raw, 'en');

  let style: VideoStyle = input.style ?? 'realistic';
  if (!input.style) {
    if (/કાર્ટૂન|કાર્ટુન|कार्टून|cartoon|anime|storybook|pixar/i.test(raw)) {
      style = 'cartoon';
    } else if (/3\s*d|3ડી|3डी|cgi|unreal|blender|holographic/i.test(raw)) {
      style = '3d';
    } else if (/સિંહ|મોર|વાંદરો|ડ્રેગન|બચ્ચા|છોકરો|જંગલનું|शेर|ड्रैगन|बंदर/i.test(raw)) {
      style = 'cartoon';
    }
  }

  let aspectRatio: VideoAspectRatio = input.aspectRatio ?? '16:9';
  if (!input.aspectRatio) {
    if (/1\s*:\s*1|square|instagram|ચોરસ/i.test(raw)) {
      aspectRatio = '1:1';
    } else if (/9\s*:\s*16|vertical|reels|shorts|tiktok|portrait|વર્ટિકલ|રીલ્સ/i.test(raw)) {
      aspectRatio = '9:16';
    } else if (/16\s*:\s*9|widescreen|landscape|youtube|cinema/i.test(raw)) {
      aspectRatio = '16:9';
    }
  }

  let durationPerClip =
    typeof input.durationPerClip === 'number' && Number.isFinite(input.durationPerClip)
      ? Math.min(15, Math.max(3, Math.round(input.durationPerClip)))
      : 5;
  if (!input.durationPerClip) {
    const secMatch = /\b(3|4|5|6|8|10|12)\s*(?:s|sec|seconds?|સેકંડ|સેકન્ડ|सेकंड)\b/i.exec(raw);
    if (secMatch) {
      durationPerClip = Math.min(15, Math.max(3, Number(secMatch[1])));
    }
  }

  let targetPlatform: VideoPlatformSelection = input.targetPlatform ?? 'all';
  if (!input.targetPlatform) {
    const mentionsKling = /\bkling\b/i.test(raw);
    const mentionsLuma = /\bluma\b/i.test(raw);
    const mentionsRunway = /\brunway\b/i.test(raw);
    const mentionsPika = /\bpika\b/i.test(raw);
    const matches = [mentionsKling, mentionsLuma, mentionsRunway, mentionsPika].filter(Boolean).length;
    if (matches === 1) {
      if (mentionsKling) targetPlatform = 'kling';
      else if (mentionsLuma) targetPlatform = 'luma';
      else if (mentionsRunway) targetPlatform = 'runway';
      else if (mentionsPika) targetPlatform = 'pika';
    }
  }

  const candidateBeats = splitStoryIntoBeats(raw);
  let clipCount =
    typeof input.clipCount === 'number' && Number.isFinite(input.clipCount)
      ? Math.min(8, Math.max(2, Math.round(input.clipCount)))
      : candidateBeats.length >= 3 && candidateBeats.length <= 6
      ? candidateBeats.length
      : 4;
  if (!input.clipCount) {
    const countMatch = /\b([2-8])\s*(?:clips?|scenes?|shots?|સીન|ક્લિપ|दृश्य|क्लिप)\b/i.exec(raw);
    if (countMatch) {
      clipCount = Math.min(8, Math.max(2, Number(countMatch[1])));
    }
  }

  return {
    language,
    style,
    aspectRatio,
    durationPerClip,
    clipCount,
    targetPlatform,
  };
}

function splitStoryIntoBeats(raw: string): string[] {
  const parts = raw
    .split(/[\n।.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  return parts;
}

const BEAT_BLUEPRINTS: Array<{
  titleEn: string;
  titleHi: string;
  titleGu: string;
  actionFocus: string;
}> = [
  {
    titleEn: 'Opening World & Atmosphere',
    titleHi: 'प्रारंभिक दृश्य और वातावरण',
    titleGu: 'શરૂઆતનું દ્રશ્ય અને વાતાવરણ',
    actionFocus: 'atmospheric establishing shot introducing the setting and main subject',
  },
  {
    titleEn: 'Character Reveal & Motion',
    titleHi: 'पात्र परिचय और गति',
    titleGu: 'પાત્ર પરિચય અને ગતિ',
    actionFocus: 'fluid character or subject entrance with expressive motion and clear focal framing',
  },
  {
    titleEn: 'Core Story Action & Turning Point',
    titleHi: 'मुख्य घटना और मोड़',
    titleGu: 'મુખ્ય ક્રિયા અને વળાંક',
    actionFocus: 'dynamic central interaction and dramatic storytelling momentum',
  },
  {
    titleEn: 'Emotional Climax & Discovery',
    titleHi: 'भावुक चरमोत्कर्ष और खोज',
    titleGu: 'ભાવનાત્મક પરાકાષ્ઠા અને શોધ',
    actionFocus: 'climactic peak moment with glowing visual emphasis and expressive reaction',
  },
  {
    titleEn: 'Harmonic Resolution',
    titleHi: 'संतुलित समाधान',
    titleGu: 'સુંદર ઉકેલ અને પરિણામ',
    actionFocus: 'uplifting payoff moment showing transformation and unity',
  },
  {
    titleEn: 'Memorable Closing Frame',
    titleHi: 'यादगार अंतिम फ़्रेम',
    titleGu: 'યાદગાર અંતિમ ફ્રેમ',
    actionFocus: 'clean lingering final wide frame ideal for end-title overlay',
  },
  {
    titleEn: 'Transition Detail Insert',
    titleHi: 'विस्तृत ट्रांज़िशन शॉट',
    titleGu: 'વિગતવાર ટ્રાન્ઝિશન શોટ',
    actionFocus: 'crisp close-up insert highlighting texture, motion, and detail continuity',
  },
  {
    titleEn: 'Bonus Establishing B-Roll',
    titleHi: 'अतिरिक्त बी-रोल शॉट',
    titleGu: 'વધારાનો બી-રોલ શોટ',
    actionFocus: 'rich environmental cutaway shot reinforcing pacing and mood',
  },
];

export function buildPlatformPromptsForClip(params: {
  sceneDescription: string;
  cameraMovement: string;
  lighting: string;
  style: VideoStyle;
  aspectRatio: VideoAspectRatio;
  durationSec: number;
  clipIndex: number;
}): {
  masterPrompt: string;
  platformPrompts: Record<VideoPlatform, string>;
  negativePrompt: string;
} {
  const styleInfo = STYLE_VISUAL_DESCRIPTORS[params.style];
  const pikaCue = PIKA_CAMERA_CUES[params.clipIndex % PIKA_CAMERA_CUES.length];

  const masterPrompt = [
    params.sceneDescription,
    `Camera: ${params.cameraMovement}`,
    `Lighting: ${params.lighting}`,
    `Style: ${styleInfo.tag}`,
    `Aspect Ratio: ${params.aspectRatio}`,
    `Duration: ${params.durationSec}s`,
  ].join('. ');

  const platformPrompts: Record<VideoPlatform, string> = {
    kling: `${params.sceneDescription}, camera movement: ${params.cameraMovement}, lighting: ${params.lighting}, style: ${styleInfo.tag}, high temporal stability, smooth natural physics --ar ${params.aspectRatio} --duration ${params.durationSec}s`,
    luma: `Continuous ${params.durationSec}-second ${params.aspectRatio} shot: ${params.sceneDescription}. Camera motion follows ${params.cameraMovement.toLowerCase()}. Illuminated by ${params.lighting.toLowerCase()}. Rendered in ${styleInfo.tag} with seamless keyframe continuity and zero morphing.`,
    runway: `[Camera: ${params.cameraMovement}] ${params.sceneDescription}. Lighting & Mood: ${params.lighting}. Visual Direction: ${styleInfo.tag}. Crisp subject detail, smooth physics, framing ${params.aspectRatio}, ${params.durationSec}s clip.`,
    pika: `${params.sceneDescription}, ${params.lighting}, ${styleInfo.tag} -camera ${pikaCue} -motion 2 -fps 24 -ar ${params.aspectRatio} -duration ${params.durationSec}s`,
  };

  return {
    masterPrompt,
    platformPrompts,
    negativePrompt: styleInfo.negative,
  };
}

function getBeatTitle(blueprint: (typeof BEAT_BLUEPRINTS)[number], language: LanguageCode): string {
  if (language === 'hi') return blueprint.titleHi;
  if (language === 'gu') return blueprint.titleGu;
  return blueprint.titleEn;
}

function buildLocalizedDisclaimer(language: LanguageCode): string {
  if (language === 'hi') {
    return 'अस्वीकरण: ये कॉपी-रेडी वीडियो जनरेशन प्रॉम्प्ट्स हैं। कोई पेड वीडियो API कॉल नहीं किया गया और कोई MP4 फ़ाइल जनरेट नहीं हुई है। इन्हें सीधे Kling, Luma, Runway या Pika में पेस्ट करें।';
  }
  if (language === 'gu') {
    return 'સૂચના: આ કોપી-રેડી વિડિયો જનરેશન પ્રોમ્પ્ટ્સ છે. કોઈ પેઇડ API કૉલ થયો નથી અને કોઈ MP4 ફાઇલ જનરેટ થઈ નથી. આ પ્રોમ્પ્ટ્સ સીધા Kling, Luma, Runway અથવા Pika માં પેસ્ટ કરો.';
  }
  return 'Honest Notice: These are copy-ready external video prompts for Kling, Luma, Runway, and Pika. No paid video API calls were made and no MP4 video file was generated.';
}

function formatSrtTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs},000`;
}

export function buildSrtSubtitlesFromClips(clips: VideoPromptClip[]): string {
  let cursorSec = 0;
  return clips
    .map((clip, index) => {
      const start = formatSrtTime(cursorSec);
      const end = formatSrtTime(cursorSec + Math.max(1, clip.durationSec));
      cursorSec += Math.max(1, clip.durationSec);
      const text = clip.narrationOrContext?.trim() || clip.title;
      return `${index + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n');
}

export function buildDeterministicVideoPromptPackage(
  input: VideoPromptGenerateInput
): VideoPromptPackage {
  const cleanTopic = input.topic.trim();
  const resolved = inferVideoPromptOptions(input);
  const beats = splitStoryIntoBeats(cleanTopic);
  const globalExtraction = extractVisualEnglishContext(cleanTopic);

  const clips: VideoPromptClip[] = [];
  for (let i = 0; i < resolved.clipCount; i++) {
    const blueprint = BEAT_BLUEPRINTS[i % BEAT_BLUEPRINTS.length];
    const beatText = beats.length > 0 ? beats[i % beats.length] : cleanTopic;
    const beatExtraction = extractVisualEnglishContext(beatText);

    const mergedCues = Array.from(
      new Set([...beatExtraction.visualCues, ...globalExtraction.visualCues])
    ).slice(0, 4);
    const mergedAscii = Array.from(
      new Set([...beatExtraction.asciiTokens, ...globalExtraction.asciiTokens])
    ).slice(0, 6);

    const subjectSegments: string[] = [];
    if (mergedCues.length > 0) {
      subjectSegments.push(mergedCues.join(', '));
    }
    if (mergedAscii.length > 0) {
      subjectSegments.push(`featuring ${mergedAscii.join(' ')}`);
    }
    if (subjectSegments.length === 0) {
      subjectSegments.push(
        resolved.style === 'cartoon'
          ? 'an expressive cartoon storyteller hero in a colorful vibrant world'
          : resolved.style === '3d'
          ? 'a sleek futuristic 3D scene with luminous geometric depth'
          : 'an evocative real-world cinematic scene rich with human warmth'
      );
    }

    const sceneDescription = `Scene ${i + 1}: ${blueprint.actionFocus} portraying ${subjectSegments.join(' ')}`;
    const cameraList = CAMERA_MOVEMENTS_BY_STYLE[resolved.style];
    const lightingList = LIGHTING_BY_STYLE[resolved.style];
    const cameraMovement = cameraList[i % cameraList.length];
    const lighting = lightingList[i % lightingList.length];

    const built = buildPlatformPromptsForClip({
      sceneDescription,
      cameraMovement,
      lighting,
      style: resolved.style,
      aspectRatio: resolved.aspectRatio,
      durationSec: resolved.durationPerClip,
      clipIndex: i,
    });

    clips.push({
      clipNumber: i + 1,
      title: getBeatTitle(blueprint, resolved.language),
      durationSec: resolved.durationPerClip,
      aspectRatio: resolved.aspectRatio,
      style: resolved.style,
      cameraMovement,
      lighting,
      narrationOrContext: beatText,
      prompt: built.masterPrompt,
      platformPrompts: built.platformPrompts,
      negativePrompt: built.negativePrompt,
    });
  }

  return {
    id: `vidpack_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    topic: cleanTopic,
    language: resolved.language,
    style: resolved.style,
    aspectRatio: resolved.aspectRatio,
    durationPerClip: resolved.durationPerClip,
    clipCount: clips.length,
    totalDurationSec: clips.reduce((acc, c) => acc + c.durationSec, 0),
    targetPlatform: resolved.targetPlatform,
    clips,
    srtSubtitles: buildSrtSubtitlesFromClips(clips),
    providerUsed: 'local-fallback',
    modelUsed: 'vishwa-local-video-director-v1',
    routeKind: 'local',
    fallbackUsed: false,
    disclaimer: buildLocalizedDisclaimer(resolved.language),
    createdAt: new Date().toISOString(),
  };
}

export function formatVideoPromptPackageMarkdown(pkg: VideoPromptPackage): string {
  const header =
    pkg.language === 'hi'
      ? `### VISHWA AI — वीडियो प्रॉम्प्ट जनरेटर पैकेज (${pkg.clipCount} क्लिप्स · कुल ${pkg.totalDurationSec}s)`
      : pkg.language === 'gu'
      ? `### VISHWA AI — વિડિયો પ્રોમ્પ્ટ જનરેટર પેકેજ (${pkg.clipCount} ક્લિપ્સ · કુલ ${pkg.totalDurationSec}s)`
      : `### VISHWA AI — AI Video Prompt Generator Package (${pkg.clipCount} clips · ${pkg.totalDurationSec}s total)`;

  const summary = [
    `- **Style:** \`${pkg.style}\` · **Aspect Ratio:** \`${pkg.aspectRatio}\` · **Duration per Clip:** \`${pkg.durationPerClip}s\``,
    `- **Platforms:** Kling · Luma · Runway · Pika · **Engine:** \`${pkg.modelUsed}\` (${pkg.routeKind === 'local' ? '$0 zero-cost' : pkg.providerUsed})`,
    `> ${pkg.disclaimer}`,
  ].join('\n');

  const platformsToRender: VideoPlatform[] =
    pkg.targetPlatform === 'all'
      ? ['kling', 'luma', 'runway', 'pika']
      : [pkg.targetPlatform];

  const clipSections = pkg.clips.map((clip) => {
    const blocks = platformsToRender.map(
      (plat) => `**${plat.toUpperCase()} Prompt (Click Copy):**\n\`\`\`${plat}\n${clip.platformPrompts[plat]}\n\`\`\``
    );

    return [
      `#### Clip ${clip.clipNumber}: ${clip.title}`,
      `- **Duration:** ${clip.durationSec}s · **Aspect Ratio:** ${clip.aspectRatio} · **Style:** ${clip.style}`,
      `- **Camera Movement:** ${clip.cameraMovement}`,
      `- **Lighting:** ${clip.lighting}`,
      `- **Story / Scene Context:** ${clip.narrationOrContext}`,
      `**Master Universal Prompt:**\n\`\`\`prompt\n${clip.prompt}\n\`\`\``,
      ...blocks,
      `- **Negative Prompt:** \`${clip.negativePrompt}\``,
    ].join('\n\n');
  });

  return [header, summary, '---', ...clipSections].join('\n\n');
}
