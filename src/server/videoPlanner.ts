import type { LanguageCode } from '../shared/types.ts';

export interface StoryboardScene {
  sceneNumber: number;
  title: string;
  startTime: string;
  endTime: string;
  durationSec: number;
  visualDescription: string;
  videoPrompt: string;
  gujaratiVoiceover: string;
  onScreenGujaratiText: string;
  royaltyFreeMusic: string;
}

export const VISHWA_PROMO_SCENES: StoryboardScene[] = [
  {
    sceneNumber: 1,
    title: 'The Future Begins — Planet Earth',
    startTime: '0:00',
    endTime: '0:20',
    durationSec: 20,
    visualDescription:
      'Dark obsidian cosmos (#060B0A). Slow push-in toward Earth at night as emerald green (#10B981) and electric cyan (#06B6D4) digital arcs illuminate India and the globe.',
    videoPrompt:
      'Ultra-cinematic 4K space shot of planet Earth at night from orbit, deep black cosmos, glowing emerald green and electric cyan-blue light arcs spreading across India and continents, slow majestic push-in, realistic 3D CGI, 16:9, no text.',
    gujaratiVoiceover:
      'દુનિયા ઝડપથી બદલાઈ રહી છે. હવે સમય છે એક નવી બુદ્ધિમત્તાનો — જે માહિતીના પૂરમાંથી સાચી દિશા બતાવે.',
    onScreenGujaratiText: 'એક નવી બુદ્ધિમત્તાની શરૂઆત',
    royaltyFreeMusic:
      'Pixabay Music / Mixkit — Search "futuristic ambient space drone" (85 BPM, soft deep pad, keep at -18 dB under voice).',
  },
  {
    sceneNumber: 2,
    title: 'Global Neural Connectivity',
    startTime: '0:20',
    endTime: '0:40',
    durationSec: 20,
    visualDescription:
      'Camera glides upward from orbit into a dense, pulsing 3D neural mesh floating in dark space, shifting from scattered noise into calm, synchronized geometric light nodes.',
    videoPrompt:
      'Camera gliding smoothly above Earth horizon as luminous emerald green and electric blue 3D neural network nodes form interconnected glowing pathways in dark space, shallow depth of field, 4K futuristic tech animation, 16:9, no text.',
    gujaratiVoiceover:
      'દર સેકન્ડે કરોડો શબ્દો અને ડેટા વહી રહ્યા છે. પરંતુ આપણને માત્ર ઝડપ નહીં, સમજદારી અને વિશ્વાસપાત્ર સાથ જોઈએ છે.',
    onScreenGujaratiText: 'માહિતીથી સમજદારી તરફ',
    royaltyFreeMusic:
      'Pixabay Music — Continue ambient synth pad, blend gentle rhythmic pulse (-18 dB under voice).',
  },
  {
    sceneNumber: 3,
    title: 'Introducing VISHWA AI',
    startTime: '0:40',
    endTime: '1:05',
    durationSec: 25,
    visualDescription:
      'Emerald and electric blue particle streams converge in an obsidian studio to form an abstract crystalline lotus core; crisp "VISHWA AI" title lockup animates cleanly at center (rendered as text overlay in mobile editor).',
    videoPrompt:
      'Minimalist ultra-dark obsidian studio #060B0A, swirling emerald green and electric cyan particle streams converging into an abstract glowing geometric lotus core, reflective dark glass floor, clean center area for title overlay, 4K 3D render, 16:9, no distorted AI text.',
    gujaratiVoiceover:
      'પ્રસ્તુત છે VISHWA AI — એક એવી ભારતીય AI પહેલ, જેનું સ્વપ્ન છે ટેક્નોલોજીને દરેક વ્યક્તિ સુધી સરળ અને સુરક્ષિત રીતે પહોંચાડવાનું.',
    onScreenGujaratiText: 'VISHWA AI — ભારતીય AI પહેલ',
    royaltyFreeMusic:
      'YouTube Audio Library / Mixkit — Search "cinematic logo reveal shimmer + subtle bass drop" (rise to -8 dB at reveal, then duck to -18 dB).',
  },
  {
    sceneNumber: 4,
    title: 'Universal Master Brain',
    startTime: '1:05',
    endTime: '1:35',
    durationSec: 30,
    visualDescription:
      'A central holographic Master Brain sphere with rotating emerald and electric blue rings analyzes a complex goal and divides it smoothly into organized task tracks.',
    videoPrompt:
      '3D holographic Master Brain AI core suspended in deep black void, layered rotating emerald green and electric blue concentric rings breaking a glowing beam into clean parallel task tracks, architectural volumetric lighting, 4K CGI, 16:9, no text.',
    gujaratiVoiceover:
      'એક Master Brain, અનેક નિષ્ણાત એજન્ટ્સ. જ્યારે કોઈ મોટું કાર્ય સામે આવે છે, ત્યારે Master Brain તેને નાના અને સ્પષ્ટ પગલાંઓમાં વહેંચીને યોગ્ય માર્ગ પસંદ કરે છે.',
    onScreenGujaratiText: 'એક Master Brain · સ્પષ્ટ આયોજન',
    royaltyFreeMusic:
      'YouTube Audio Library — Search "minimal corporate tech electronic pulse" (95 BPM, crisp clean arpeggio, -18 dB).',
  },
  {
    sceneNumber: 5,
    title: 'Specialist Agent Ecosystem',
    startTime: '1:35',
    endTime: '2:00',
    durationSec: 25,
    visualDescription:
      'Five glowing emerald/cyan nodes connect sequentially around the Master Brain representing Research, Coding, Memory, Verification, and Problem Solver agents collaborating in harmony.',
    videoPrompt:
      'Futuristic holographic five-node agent constellation orbiting a central emerald AI sphere in dark obsidian space, glowing electric blue code lines, research charts, and verification rings syncing cleanly, 4K tech commercial, 16:9, no text.',
    gujaratiVoiceover:
      'સંશોધનથી લઈને સમસ્યાના ઉકેલ સુધી, દરેક કાર્ય માટે સંકલિત બુદ્ધિમત્તા — Research, Coding, Memory, Verification અને Problem Solver એજન્ટ્સ સાથે મળીને કામ કરે છે.',
    onScreenGujaratiText: 'Research · Coding · Memory · Verification · Problem Solver',
    royaltyFreeMusic:
      'Chosic / Pixabay Music — Search "modern intelligent workflow synth beat" (95–100 BPM, steady subtle percussion, -18 dB).',
  },
  {
    sceneNumber: 6,
    title: 'Knowledge, Memory Vault & Search',
    startTime: '2:00',
    endTime: '2:30',
    durationSec: 30,
    visualDescription:
      'Sleek dark digital archive corridor transitions into translucent hexagonal Memory Vault cubes and interconnected Knowledge Graph citation threads lighting up accurate sources.',
    videoPrompt:
      'Futuristic dark obsidian digital library and hexagonal emerald memory vault matrix, translucent glowing document cards and interconnected knowledge graph nodes lighting up sequentially under an electric cyan scanner beam, 4K 3D animation, 16:9.',
    gujaratiVoiceover:
      'જ્ઞાનને વ્યવસ્થિત રાખવાની, માહિતી શોધવાની અને ઉપયોગી જવાબો તૈયાર કરવાની નવી રીત. તમારા દસ્તાવેજો અને નોંધો સુરક્ષિત Memory Vault માં સચવાય છે અને સચોટ સંદર્ભ સાથે તરત મળે છે.',
    onScreenGujaratiText: 'સુરક્ષિત Memory Vault અને સચોટ શોધ',
    royaltyFreeMusic:
      'Pixabay Music — Search "ambient technology discovery marimba synth" (95 BPM, warm analytical texture, -18 dB).',
  },
  {
    sceneNumber: 7,
    title: 'Three Languages, One Platform',
    startTime: '2:30',
    endTime: '3:00',
    durationSec: 30,
    visualDescription:
      'Three glowing ribbons in emerald green, electric blue, and crisp white flow into one sleek dark AI chat workspace (pair with real screen capture switching between EN, HI, and GU).',
    videoPrompt:
      'Three luminous glowing light ribbons in emerald green, electric cyan, and pure white flowing gracefully through dark space into a sleek dark holographic glass interface showing clean multilingual UI panels, shallow depth of field, 4K photorealistic, 16:9.',
    gujaratiVoiceover:
      'ગુજરાતી, હિન્દી અને અંગ્રેજી — ભાષાની મર્યાદા વગર ટેક્નોલોજીનો ઉપયોગ. હવે તમે તમારી માતૃભાષામાં પ્રશ્ન પૂછી શકો છો અને સરળતાથી કામ આગળ વધારી શકો છો.',
    onScreenGujaratiText: 'ગુજરાતી · हिन्दी · English — એક જ પ્લેટફોર્મ',
    royaltyFreeMusic:
      'YouTube Audio Library — Search "warm hopeful electronic piano" (95 BPM, uplifting tone, -17 dB).',
  },
  {
    sceneNumber: 8,
    title: 'Future Technology Research Vision',
    startTime: '3:00',
    endTime: '3:35',
    durationSec: 35,
    visualDescription:
      'Moody industrial R&D laboratory showcasing robotics calibration, quantum processor hardware, digital world-model grids, and clean Indian solar/wind energy arrays framed honestly as active research horizons.',
    videoPrompt:
      'Cinematic dark research montage: precision robotic arm in sleek lab, glowing quantum cryostat processor, 3D planetary simulation mesh, and twilight Indian solar and wind farms with subtle emerald and cyan telemetry overlays, 4K realism, 16:9.',
    gujaratiVoiceover:
      'આજના જ્ઞાન સાથે આવતીકાલની ટેક્નોલોજીનું સંશોધન. રોબોટિક્સ, ક્વોન્ટમ કમ્પ્યુટિંગ, વર્લ્ડ મોડેલ્સ અને રિન્યુએબલ એનર્જી જેવા ક્ષેત્રોમાં નવી શક્યતાઓ તરફ આ એક સતત અને પ્રામાણિક સફર છે.',
    onScreenGujaratiText: 'ભવિષ્યની ટેક્નોલોજી તરફ સંશોધન સફર',
    royaltyFreeMusic:
      'Mixkit / Pixabay Music — Search "cinematic science documentary strings synth" (100 BPM, inspiring build, -17 dB).',
  },
  {
    sceneNumber: 9,
    title: 'Trust, Privacy & User Control',
    startTime: '3:35',
    endTime: '4:05',
    durationSec: 30,
    visualDescription:
      'Symmetrical titanium digital vault door locks smoothly with emerald hexagonal shields; macro fingertip taps frosted holographic switches controlling isolated workspace privacy.',
    videoPrompt:
      'Futuristic dark titanium vault chamber with glowing emerald hexagonal shields and electric blue encryption rings, transitioning to macro fingertip tapping frosted dark-glass privacy toggle switches, clean symmetrical framing, 4K CGI, 16:9.',
    gujaratiVoiceover:
      'અમારો સિદ્ધાંત છે — વિશ્વાસ પહેલાં, સુરક્ષા હંમેશાં અને ટેક્નોલોજીનો જવાબદાર ઉપયોગ. શું યાદ રાખવું અને શું દૂર કરવું — તેનું પૂરું નિયંત્રણ તમારા હાથમાં રહે છે.',
    onScreenGujaratiText: 'વિશ્વાસ પહેલાં · સુરક્ષા હંમેશાં',
    royaltyFreeMusic:
      'Pixabay Music — Search "calm minimal atmospheric trust pulse" (90 BPM, steady protective bass & soft keys, -18 dB).',
  },
  {
    sceneNumber: 10,
    title: 'Verification & Grounded Accuracy',
    startTime: '4:05',
    endTime: '4:25',
    durationSec: 20,
    visualDescription:
      'Translucent emerald verification shield inspects flowing data streams, highlighting verified source badges while filtering unverified noise cleanly.',
    videoPrompt:
      'Glowing emerald green holographic checkmark inside a translucent geometric shield inspecting calm electric blue encrypted data streams in dark obsidian space, filtering stray orange sparks cleanly, 4K CGI, 16:9, no text.',
    gujaratiVoiceover:
      'દરેક મહત્વપૂર્ણ પરિણામની ચકાસણી અને સ્પષ્ટ સ્રોત સંદર્ભ — જેથી અટકળો નહીં, પરંતુ વિશ્વાસપાત્ર અને ચકાસાયેલી માહિતી તમને મળે.',
    onScreenGujaratiText: 'ચકાસાયેલા પરિણામો · સ્પષ્ટ સંદર્ભ',
    royaltyFreeMusic:
      'YouTube Audio Library — Smooth transitional rise on strings & muted synth (-17 dB).',
  },
  {
    sceneNumber: 11,
    title: 'Real-World Value Across India',
    startTime: '4:25',
    endTime: '4:45',
    durationSec: 20,
    visualDescription:
      'Relatable scenes of an Indian university student studying on a laptop, a small business owner reviewing workflow plans, and a creator holding a smartphone with glowing emerald/cyan UI.',
    videoPrompt:
      'Warm cinematic realism: Indian university student studying on a sleek laptop, small business owner in workshop checking smartphone, and creator outdoors against twilight Mumbai skyline with soft emerald/cyan UI glow on faces, 4K, 16:9.',
    gujaratiVoiceover:
      'અમારું લક્ષ્ય છે AI ને માત્ર વાતચીત માટે નહીં, પરંતુ વિદ્યાર્થીઓ, નાના ઉદ્યોગો અને ક્રિએટર્સના વાસ્તવિક કામમાં સ્માર્ટફોન પર ઉપયોગી બનાવવાનું.',
    onScreenGujaratiText: 'દરેક વ્યક્તિના વાસ્તવિક કામમાં ઉપયોગી AI',
    royaltyFreeMusic:
      'Pixabay Music / Chosic — Search "uplifting inspiring modern India corporate" (108 BPM, warm energetic swell, -16 dB).',
  },
  {
    sceneNumber: 12,
    title: 'Grand Finale & Official VISHWA AI End Screen',
    startTime: '4:45',
    endTime: '5:00',
    durationSec: 15,
    visualDescription:
      'Orbital pull-back showing Earth wrapped in an emerald green and electric blue neural halo, fading smoothly to obsidian black (#060B0A) with the official VISHWA AI lockup rendered via crisp mobile editor typography.',
    videoPrompt:
      'Majestic orbital pull-back from glowing twilight India to full planet Earth wrapped in an emerald green and electric blue neural halo, fading smoothly into pure #060B0A obsidian backdrop with soft emerald-blue center aura for end-card text, 4K, 16:9.',
    gujaratiVoiceover:
      'આ શરૂઆત છે એક નવા વિચારની. એક નવા ભારતની ટેક્નોલોજીની. VISHWA AI — બુદ્ધિ, જે ભવિષ્ય તરફ આગળ વધે છે.',
    onScreenGujaratiText: 'VISHWA AI — Intelligence Without Boundaries | Built with Vision. Driven by Trust.',
    royaltyFreeMusic:
      'YouTube Audio Library / Mixkit — Search "epic hopeful cinematic finale sustain" (swell to -8 dB at 4:53, clean tail fade out at 4:59.5).',
  },
];

export const VISHWA_PROMO_SRT = `1
00:00:01,000 --> 00:00:10,000
The world is changing rapidly. Now is the time for a new intelligence —

2
00:00:10,000 --> 00:00:20,000
one that points us in the right direction amidst an ocean of data.

3
00:00:20,000 --> 00:00:30,000
Every second, billions of words and signals flow around us.

4
00:00:30,000 --> 00:00:40,000
We need more than speed — we need understanding and a trustworthy companion.

5
00:00:40,000 --> 00:00:52,500
Introducing VISHWA AI — an Indian AI initiative built with the dream

6
00:00:52,500 --> 00:01:05,000
of bringing simple, secure technology within reach of every person.

7
00:01:05,000 --> 00:01:19,500
One Master Brain, many specialist agents.

8
00:01:19,500 --> 00:01:35,000
When a complex goal arrives, Master Brain breaks it into clear steps and routes the right path.

9
00:01:35,000 --> 00:01:48,000
Unified intelligence from deep research to solving practical problems —

10
00:01:48,000 --> 00:02:00,000
Research, Coding, Memory, Verification, and Problem Solver agents working together.

11
00:02:00,000 --> 00:02:15,000
A smarter way to organize knowledge, search records, and craft grounded answers.

12
00:02:15,000 --> 00:02:30,000
Your documents and notes stay protected in a Memory Vault and surface instantly with citations.

13
00:02:30,000 --> 00:02:45,000
Gujarati, Hindi, and English — using technology without language barriers.

14
00:02:45,000 --> 00:03:00,000
Ask questions and move real work forward naturally in your own mother tongue.

15
00:03:00,000 --> 00:03:17,500
Researching tomorrow's technology with the knowledge of today.

16
00:03:17,500 --> 00:03:35,000
Robotics, quantum computing, world models, and renewable energy remain an honest, ongoing research journey.

17
00:03:35,000 --> 00:03:50,000
Our principle is clear — trust first, security always, and responsible technology.

18
00:03:50,000 --> 00:04:05,000
What stays in memory and what gets removed remains fully in your control.

19
00:04:05,000 --> 00:04:25,000
Verification checks and clear source references ensure grounded answers instead of guesswork.

20
00:04:25,000 --> 00:04:35,000
Our goal is to make AI useful not just for chat,

21
00:04:35,000 --> 00:04:45,000
but for students, small businesses, and creators working right from their smartphones.

22
00:04:45,000 --> 00:04:53,000
This is the beginning of a new idea. Technology built for a new India.

23
00:04:53,000 --> 00:05:00,000
VISHWA AI — Intelligence Without Boundaries. Built with Vision. Driven by Trust.`;

export function buildVishwaPromoVideoPlan(prompt: string, language: LanguageCode): string {
  const totalSeconds = VISHWA_PROMO_SCENES.reduce((acc, s) => acc + s.durationSec, 0);
  const mins = Math.floor(totalSeconds / 60);
  const secs = String(totalSeconds % 60).padStart(2, '0');

  const headerNote =
    language === 'hi'
      ? `### VISHWA AI — 5-मिनट मोबाइल वीडियो स्टोरीबोर्ड पैकेज (0 Paid API कॉल)\n\n> **ध्यान दें:** यह एक **जीरो-कॉस्ट प्रोडक्शन प्लान** है। कोई पेड Veo, म्यूज़िक या TTS API कॉल नहीं की गई है और **कोई MP4 वीडियो फ़ाइल जनरेट नहीं की गई है**।`
      : language === 'gu'
      ? `### VISHWA AI — 5-મિનિટ મોબાઇલ વિડિયો સ્ટોરીબોર્ડ પેકેજ (0 Paid API કૉલ્સ)\n\n> **નોંધ:** આ **ઝીરો-કોસ્ટ પ્રોડક્શન પ્લાન** છે. કોઈ પેઇડ Veo, મ્યુઝિક કે TTS API કૉલ કરવામાં આવ્યો નથી અને **કોઈ MP4 વિડિયો ફાઇલ જનરેટ થઈ નથી**.`
      : `### VISHWA AI — 5-Minute Mobile Video Storyboard Package (0 Paid API Calls)\n\n> **Honest Status Notice:** This is a **zero-cost production planning package** for **"${prompt.slice(0, 80)}"**. No paid Veo, music, or TTS API calls were made, and **no MP4 video file has been generated**.`;

  const sceneCards = VISHWA_PROMO_SCENES.map((s) =>
    [
      `#### Scene ${s.sceneNumber}: ${s.title}`,
      `- **Duration:** ${s.startTime} – ${s.endTime} (${s.durationSec}s)`,
      `- **Visual Description:** ${s.visualDescription}`,
      `- **Video-Generation Prompt:** \`${s.videoPrompt}\``,
      `- **Gujarati Voiceover Narration:** "${s.gujaratiVoiceover}"`,
      `- **On-Screen Gujarati Text:** **${s.onScreenGujaratiText}**`,
      `- **Royalty-Free Background Music:** ${s.royaltyFreeMusic}`,
    ].join('\n')
  ).join('\n\n---\n\n');

  const fullGujaratiScript = VISHWA_PROMO_SCENES.map(
    (s) => `- **[${s.startTime}–${s.endTime}] (Scene ${s.sceneNumber}):** ${s.gujaratiVoiceover}`
  ).join('\n');

  const mobileEditingGuide = [
    `### Free Mobile Editing & Assembly Sequence (Android)`,
    `- **Step 1 — Record Gujarati Voiceover ($0):** Use **Dolby On** (free, no ads) in a quiet room to record Scenes 1–12 in clean \`.wav\`/\`.m4a\` clips, or use free Android/Edge Read-Aloud (\`gu-IN\`).`,
    `- **Step 2 — Collect Visual Clips ($0):** Generate short \`16:9\` clips with free tiers (Kling/Hailuo/Luma/Pika) using each scene's prompt, and record short screen captures of the live **VISHWA AI** web app for Scenes 5, 6, 7, and 9.`,
    `- **Step 3 — Assemble in VN Video Editor (Free, Watermark-Free 1080p/4K):** Create a \`16:9\` \`30fps\` project with dark background \`#060B0A\`. Drop Scenes 1–12 in order and adjust speed slightly (\`0.75x–0.9x\`) so total length hits **exactly ${mins}:${secs} (${totalSeconds}s)**.`,
    `- **Step 4 — Add Gujarati Text & Subtitles:** Add crisp **On-Screen Gujarati Text** overlays directly in VN (and **VISHWA AI** + taglines on Scene 3 & Scene 12 so spelling stays exact). Tap **Subtitle → Import SRT** to load the SRT block below.`,
    `- **Step 5 — Mix Royalty-Free Music & Export:** Download free tracks labeled *"No Attribution / Free Commercial Use"* from **Pixabay Music**, **YouTube Audio Library**, or **Mixkit**. Keep voice at \`100%\`, music at \`15%–20%\` (\`-18 dB\`), swell briefly on Scene 3 and Scene 12, fade out at \`4:59\`, and export \`MP4 (H.264)\`.`,
  ].join('\n');

  return [
    headerNote,
    `**Total Scenes:** ${VISHWA_PROMO_SCENES.length} vertical mobile cards · **Total Duration:** **${mins}:${secs} (${totalSeconds} seconds exact)** · **Brand:** **VISHWA AI** · **Theme:** \`#060B0A\` / \`#10B981\` / \`#06B6D4\``,
    `---`,
    `### Mobile-Friendly Storyboard (12 Vertical Scenes)`,
    sceneCards,
    `---`,
    `### Complete 5-Minute Gujarati Narration Script`,
    fullGujaratiScript,
    `---`,
    `### English Subtitles (SRT Format — ${mins}:${secs})`,
    '```srt\n' + VISHWA_PROMO_SRT + '\n```',
    `---`,
    mobileEditingGuide,
  ].join('\n\n');
}
