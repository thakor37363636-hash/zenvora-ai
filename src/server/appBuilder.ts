import crypto from 'node:crypto';
import JSZip from 'jszip';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { resolveGeminiApiKey } from './modelRouter.ts';
import type {
  AppBuilderBuildStatus,
  AppBuilderDiagnostic,
  AppBuilderProject,
  AppBuilderProjectType,
  LanguageCode,
} from '../shared/types.ts';

export const APP_BUILDER_MODEL = 'gemini-3.1-flash-lite';

/**
 * Normalizes user prompt to detect project type, language, and primary domain
 */
export function parseProjectPrompt(prompt: string, defaultLanguage: LanguageCode = 'en'): {
  projectType: AppBuilderProjectType;
  language: LanguageCode;
  domain: string;
  name: string;
} {
  const p = prompt.toLowerCase();

  // Detect language
  let language: LanguageCode = defaultLanguage;
  if (/[\u0A80-\u0AFF]/.test(prompt) || /ગુજરાતી|વેબસાઇટ|એપ|દુકાન|પ્રોજેક્ટ/i.test(prompt)) {
    language = 'gu';
  } else if (/[\u0900-\u097F]/.test(prompt) || /वेबसाइट|ऐप|दुकान|प्रोजेक्ट/i.test(prompt)) {
    language = 'hi';
  }

  // Detect project type
  let projectType: AppBuilderProjectType = 'website';
  if (/(\b(game|gaming|arcade|canvas|runner|racer|play)\b|ગેમ|રમત|खेल)/i.test(p)) {
    projectType = 'game';
  } else if (/android|kotlin|compose|apk|mobile app|એન્ડ્રોઇડ|એપ|एंड्रॉयड|मोबाइल ऐप/i.test(p)) {
    projectType = 'android';
  } else if (/fullstack|backend|api|server|ડેટાબેઝ|सर्वर/i.test(p)) {
    projectType = 'fullstack';
  }

  // Detect domain
  let domain = 'general';
  if (/(\b(game|gaming|arcade|canvas|runner|racer|play)\b|ગેમ|રમત|खेल)/i.test(p)) {
    domain = 'arcade';
  } else if (/shop|store|ecommerce|e-commerce|cart|checkout|shopping|દુકાન|શોપિંગ|खरीदारी|दुकान/i.test(p)) {
    domain = 'ecommerce';
  } else if (/portfolio|resume|agency|freelance|cv|પોર્ટફોલિયો|बायोडाटा/i.test(p)) {
    domain = 'portfolio';
  } else if (/task|todo|planner|kanban|dashboard|management|કામ|ટાસ્ક|कार्य/i.test(p)) {
    domain = 'dashboard';
  } else if (/food|restaurant|cafe|menu|delivery|ખોરાક|રેસ્ટોરન્ટ|खाना|रेस्टोरेंट/i.test(p)) {
    domain = 'restaurant';
  }

  // Generate clean project name
  const words = prompt
    .replace(/[^\w\s\u0A80-\u0AFF\u0900-\u097F]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  const cleanName = words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Zenvora Project';

  return { projectType, language, domain, name: cleanName };
}

/**
 * Creates a server-side Gemini client using the existing free-tier GEMINI_API_KEY
 */
function createGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey().apiKey;
  if (!apiKey) return null;

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface DomainFeatureCard {
  num: string;
  icon: string;
  title: string;
  description: string;
  tag: string;
}

interface DomainCatalogItem {
  id: number;
  title: string;
  category: string;
  categoryLabel: string;
  price: number;
  badge: string;
  rating: string;
  description: string;
}

interface DomainFaqItem {
  q: string;
  a: string;
}

interface DerivedDomainContent {
  brandTitle: string;
  accentName: 'cyan' | 'amber' | 'emerald' | 'violet';
  accentHex: string;
  accentClass: string;
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  primaryCta: string;
  secondaryCta: string;
  metrics: Array<{ value: string; label: string }>;
  featuresTitle: string;
  featuresSubtitle: string;
  features: DomainFeatureCard[];
  catalogTitle: string;
  categories: Array<{ key: string; label: string }>;
  items: DomainCatalogItem[];
  faqTitle: string;
  faqs: DomainFaqItem[];
  contactTitle: string;
  contactSubtitle: string;
  quickActions: Array<{ icon: string; label: string; screen: string }>;
  tasks: Array<{ id: number; title: string; done: boolean; category: string }>;
}

function deriveDomainContent(
  name: string,
  domain: string,
  language: LanguageCode,
  prompt: string
): DerivedDomainContent {
  const isGu = language === 'gu';
  const isHi = language === 'hi';
  const p = prompt.toLowerCase();

  // Sub-topic cues inside general/ecommerce/portfolio/restaurant/dashboard
  const isFood =
    domain === 'restaurant' ||
    /food|restaurant|cafe|coffee|pizza|bakery|cake|sweet|hotel|menu|chai|ખોરાક|રેસ્ટોરન્ટ|ચા|કેક|મીઠાઈ|खाना|रेस्टोरेंट|चाय/i.test(p);
  const isHealth =
    /clinic|doctor|health|hospital|fitness|gym|yoga|medical|dental|ક્લિનિક|ડોક્ટર|આરોગ્ય|જીમ|યોગ|क्लिनिक|डॉक्टर|स्वास्थ्य|योग/i.test(p);
  const isEdu =
    /school|course|academy|tuition|study|learn|class|coaching|શાળા|કોર્સ|શિક્ષણ|ટ્યુશન|स्कूल|कोर्स|शिक्षा/i.test(p);
  const isPortfolio =
    domain === 'portfolio' ||
    /portfolio|agency|design|studio|photography|freelance|પોર્ટફોલિયો|એજન્સી|સ્ટુડિયો|पोर्टफोलियो|एजेंसी/i.test(p);
  const isDashboard =
    domain === 'dashboard' ||
    /task|todo|planner|crm|invoice|inventory|expense|hisab|કામ|ટાસ્ક|હિસાબ|બિલ|कार्य|हिसाब/i.test(p);

  const brandTitle =
    name ||
    (isGu
      ? isFood
        ? 'રસોઈ સ્ટુડિયો'
        : isHealth
        ? 'આરોગ્ય કેર'
        : 'ઝેનવોરા ડિજિટલ'
      : isHi
      ? isFood
        ? 'रसोई स्टूडियो'
        : isHealth
        ? 'आरोग्य केयर'
        : 'ज़ेनवोरा डिजिटल'
      : isFood
      ? 'Saffron & Hearth'
      : isHealth
      ? 'VitalCare Studio'
      : 'Zenvora Studio');

  const accentName: DerivedDomainContent['accentName'] = isFood
    ? 'amber'
    : isHealth || isDashboard
    ? 'emerald'
    : isPortfolio
    ? 'violet'
    : 'cyan';

  const accentMap = {
    cyan: { hex: '#22d3ee', cls: 'cyan' },
    amber: { hex: '#f59e0b', cls: 'amber' },
    emerald: { hex: '#10b981', cls: 'emerald' },
    violet: { hex: '#a78bfa', cls: 'violet' },
  };

  if (isFood) {
    const cat1 = isGu ? 'સિગ્નેચર' : isHi ? 'सिग्नेचर' : 'Signature';
    const cat2 = isGu ? 'તાજું મેનુ' : isHi ? 'ताज़ा मेनू' : 'Fresh Menu';
    const cat3 = isGu ? 'કોમ્બો' : isHi ? 'कॉम्बो' : 'Combos';
    return {
      brandTitle,
      accentName,
      accentHex: accentMap[accentName].hex,
      accentClass: accentMap[accentName].cls,
      eyebrow: isGu ? 'તાજું કિચન અને ફાસ્ટ ડિલિવરી' : isHi ? 'ताज़ा किचन और फास्ट डिलीवरी' : 'Fresh Kitchen & Express Delivery',
      heroTitle: brandTitle,
      heroSubtitle: isGu
        ? 'શુદ્ધ સામગ્રી, ગરમાગરમ સ્વાદ અને ૩૦ મિનિટમાં ઘરે બેઠા ડિલિવરી માટે બનાવેલ આધુનિક પ્લેટફોર્મ.'
        : isHi
        ? 'शुद्ध सामग्री, गरमागरम स्वाद और 30 मिनट में होम डिलीवरी के लिए बनाया गया आधुनिक प्लेटफॉर्म।'
        : 'Handcrafted recipes, local seasonal ingredients, and warm doorstep delivery in under 30 minutes.',
      primaryCta: isGu ? 'મેનુ જુઓ' : isHi ? 'मेनू देखें' : 'Browse Menu',
      secondaryCta: isGu ? 'ટેબલ બુક કરો' : isHi ? 'टेबल बुक करें' : 'Reserve a Table',
      metrics: [
        { value: '25 min', label: isGu ? 'સરેરાશ ડિલિવરી' : isHi ? 'औसत डिलीवरी' : 'Avg. Delivery' },
        { value: '4.9 ★', label: isGu ? 'ગ્રાહક રેટિંગ' : isHi ? 'ग्राहक रेटिंग' : 'Guest Rating' },
        { value: '100%', label: isGu ? 'તાજું અને શુદ્ધ' : isHi ? 'ताज़ा और शुद्ध' : 'Fresh Daily' },
      ],
      featuresTitle: isGu ? 'અમારી વિશેષતાઓ' : isHi ? 'हमारी विशेषताएं' : 'Crafted for Taste & Speed',
      featuresSubtitle: isGu ? 'દરેક ઓર્ડર પ્રેમ અને સ્વચ્છતા સાથે તૈયાર થાય છે.' : isHi ? 'हर ऑर्डर शुद्धता और स्वाद के साथ तैयार होता है।' : 'Every dish is prepared to order with strict hygiene and bold flavor.',
      features: [
        { num: '01', icon: '🔥', title: isGu ? 'લાઇવ કિચન ટ્રેકિંગ' : isHi ? 'लाइव किचन ट्रैकिंग' : 'Freshly Prepared to Order', description: isGu ? 'ઓર્ડર મળતાં જ તાજું ભોજન બનાવવામાં આવે છે.' : isHi ? 'ऑर्डर मिलते ही ताज़ा खाना तैयार किया जाता है।' : 'Zero pre-cooked batches; dishes hit the pan the moment you order.', tag: isGu ? 'તાજું' : isHi ? 'ताज़ा' : 'Fresh' },
        { num: '02', icon: '🛵', title: isGu ? 'સુપરફાસ્ટ ડિલિવરી' : isHi ? 'सुपरफास्ट डिलीवरी' : 'Express Doorstep Delivery', description: isGu ? 'ગરમાગરમ પેકેજિંગ સાથે ઝડપી ડિલિવરી.' : isHi ? 'गरमागरम पैकेजिंग के साथ तेज़ डिलीवरी।' : 'Insulated packaging keeps every meal piping hot upon arrival.', tag: '25 min' },
        { num: '03', icon: '🥗', title: isGu ? 'શુદ્ધ અને આરોગ્યપ્રદ' : isHi ? 'शुद्ध और पौष्टिक' : '100% Pure Ingredients', description: isGu ? 'કોઈ કૃત્રિમ રંગ કે પ્રિઝર્વેટિવ વગર.' : isHi ? 'बिना किसी कृत्रिम रंग या प्रिजर्वेटिव के।' : 'Cold-pressed oils, farm herbs, and certified daily produce.', tag: 'Pure' },
        { num: '04', icon: '🎉', title: isGu ? 'ફેમિલી અને પાર્ટી કોમ્બો' : isHi ? 'फैमिली और पार्टी कॉम्बो' : 'Party & Catering Boxes', description: isGu ? 'ગ્રુપ ઓર્ડર અને ઉત્સવો માટે ખાસ પેક.' : isHi ? 'ग्रुप ऑर्डर और उत्सव के लिए विशेष पैक।' : 'Curated meal boxes for office lunches, family dinners, and events.', tag: 'Save 20%' },
      ],
      catalogTitle: isGu ? 'ખાસ મેનુ' : isHi ? 'स्पेशल मेनू' : 'Explore the Menu',
      categories: [
        { key: 'signature', label: cat1 },
        { key: 'fresh', label: cat2 },
        { key: 'combo', label: cat3 },
      ],
      items: [
        { id: 1, title: isGu ? 'રોયલ ગુજરાતી થાળી' : isHi ? 'रॉयल स्पेशल थाली' : 'Signature Chef Platter', category: 'signature', categoryLabel: cat1, price: 349, badge: 'BESTSELLER', rating: '4.9', description: isGu ? 'દાળ, શાક, રોટલી, ફરસાણ અને મીઠાઈ સાથે સંપૂર્ણ ભોજન.' : isHi ? 'दाल, सब्जी, रोटी, फरसाण और मिठाई के साथ पूर्ण भोजन।' : 'Complete artisanal platter with spiced mains, sides, and dessert.' },
        { id: 2, title: isGu ? 'મસાલા પનીર ટિક્કા બાઉલ' : isHi ? 'मसाला पनीर टिक्का बाउल' : 'Smoked Herb Paneer Bowl', category: 'fresh', categoryLabel: cat2, price: 279, badge: 'CHEF PICK', rating: '4.8', description: isGu ? 'ચારકોલ ગ્રીલ્ડ પનીર, જીરા રાઇસ અને મિન્ટ ચટણી.' : isHi ? 'चारकोल ग्रिल्ड पनीर, जीरा राइस और मिंट चटनी।' : 'Char-grilled cottage cheese over fragrant rice with house dip.' },
        { id: 3, title: isGu ? 'ક્રિસ્પી વુડ-ફાયર પિઝા' : isHi ? 'क्रिस्पी वुड-फायर पिज़्ज़ा' : 'Artisan Wood-Fired Flatbread', category: 'signature', categoryLabel: cat1, price: 399, badge: 'HOT', rating: '4.9', description: isGu ? 'તાજા મોઝેરેલા, બેસિલ અને ખાસ ટામેટા સોસ.' : isHi ? 'ताज़ा मोज़ेरेला, बेसिल और विशेष टमाटर सॉस।' : 'Hand-stretched sourdough crust topped with roasted peppers and basil.' },
        { id: 4, title: isGu ? 'ફેમિલી ડિનર કોમ્બો' : isHi ? 'फैमिली डिनर कॉम्बो' : 'Family Feast Combo Box', category: 'combo', categoryLabel: cat3, price: 699, badge: 'VALUE', rating: '4.9', description: isGu ? '૪ લોકો માટે ૨ મુખ્ય શાક, ૮ રોટલી, પુલાવ અને છાશ.' : isHi ? '4 लोगों के लिए 2 मुख्य सब्जी, 8 रोटी, पुलाव और छाछ।' : 'Serves 4 with two signature curries, breads, rice, and drinks.' },
        { id: 5, title: isGu ? 'કેસર પિસ્તા લસ્સી અને શેક' : isHi ? 'केसर पिस्ता लस्सी' : 'Saffron Pistachio Cooler', category: 'fresh', categoryLabel: cat2, price: 149, badge: 'CHILLED', rating: '4.8', description: isGu ? 'શુદ્ધ કેસર અને ડ્રાયફ્રૂટથી ભરપૂર ઠંડુ પીણું.' : isHi ? 'शुद्ध केसर और ड्राईफ्रूट से भरपूर ठंडा पेय।' : 'Thick churned yogurt drink finished with saffron strands.' },
        { id: 6, title: isGu ? 'ઓફિસ લંચ મિની બોક્સ' : isHi ? 'ऑफिस लंच मिनी बॉक्स' : 'Express Executive Lunch', category: 'combo', categoryLabel: cat3, price: 229, badge: 'FAST', rating: '4.7', description: isGu ? 'ઝડપી લંચ માટે પરફેક્ટ સંતુલિત મીલ બોક્સ.' : isHi ? 'तेज़ लंच के लिए परफेक्ट संतुलित मील बॉक्स।' : 'Balanced midday meal box packed for instant desk delivery.' },
      ],
      faqTitle: isGu ? 'વારંવાર પૂછાતા પ્રશ્નો' : isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions',
      faqs: [
        { q: isGu ? 'ડિલિવરીમાં કેટલો સમય લાગે છે?' : isHi ? 'डिलीवरी में कितना समय लगता है?' : 'How fast is home delivery?', a: isGu ? 'અમારા મોટાભાગના ઓર્ડર ૨૦ થી ૩૦ મિનિટમાં ગરમાગરમ પહોંચાડવામાં આવે છે.' : isHi ? 'हमारे अधिकांश ऑर्डर 20 से 30 मिनट में गरमागरम पहुंचाए जाते हैं।' : 'Most orders arrive piping hot within 20–30 minutes via dedicated riders.' },
        { q: isGu ? 'શું જૈન કે સ્પેશિયલ કસ્ટમ ઓર્ડર મળી શકે?' : isHi ? 'क्या जैन या कस्टम ऑर्डर मिल सकता है?' : 'Do you support custom dietary preferences?', a: isGu ? 'હા! તમે ચેકઆઉટ સમયે નોટ્સમાં જૈન, ઓછા મસાલા કે એલર્જીની વિગત લખી શકો છો.' : isHi ? 'हाँ! आप चेकआउट के समय नोट्स में जैन या कम मसाले की जानकारी लिख सकते हैं।' : 'Yes! Specify Jain, vegan, nut-free, or mild spice preferences right inside checkout.' },
        { q: isGu ? 'પાર્ટી કે ઓફિસ બલ્ક ઓર્ડર બુક થાય?' : isHi ? 'क्या पार्टी या ऑफिस बल्क ऑर्डर बुक होते हैं?' : 'Can I book bulk catering or party orders?', a: isGu ? 'ચોક્કસ, નીચે સંપર્ક ફોર્મ દ્વારા તારીખ અને મહેમાનોની સંખ્યા મોકલો.' : isHi ? 'बिल्कुल, नीचे संपर्क फॉर्म के माध्यम से तारीख और मेहमानों की संख्या भेजें।' : 'Absolutely—send your event date and guest count using the inquiry form below.' },
        { q: isGu ? 'કયા પેમેન્ટ વિકલ્પો ઉપલબ્ધ છે?' : isHi ? 'कौन से पेमेंट विकल्प उपलब्ध हैं?' : 'Which payment options are supported?', a: isGu ? 'UPI, કાર્ડ્સ અને કેશ ઓન ડિલિવરી (COD) બધું ઉપલબ્ધ છે.' : isHi ? 'UPI, कार्ड और कैश ऑन डिलीवरी (COD) सभी उपलब्ध हैं।' : 'We support UPI, major cards, wallets, and Cash on Delivery.' },
      ],
      contactTitle: isGu ? 'ટેબલ બુકિંગ અથવા ઓર્ડર પૂછપરછ' : isHi ? 'टेबल बुकिंग या ऑर्डर पूछताछ' : 'Book a Table or Catering Inquiry',
      contactSubtitle: isGu ? 'તમારી તારીખ અને જરૂરિયાત લખો — અમારી ટીમ ૧૦ મિનિટમાં સંપર્ક કરશે.' : isHi ? 'अपनी तारीख और आवश्यकता लिखें — हमारी टीम 10 मिनट में संपर्क करेगी।' : 'Share your event details or reservation request and our host will confirm within 10 minutes.',
      quickActions: [
        { icon: '🍽️', label: cat2, screen: 'explore' },
        { icon: '🔖', label: isGu ? 'સાચવેલ' : isHi ? 'सहेजा गया' : 'Saved', screen: 'saved' },
      ],
      tasks: [
        { id: 1, title: isGu ? 'આજનો સ્પેશિયલ લંચ મેનુ ચેક કરો' : isHi ? 'आज का स्पेशल लंच मेनू देखें' : 'Check today’s chef specials', done: false, category: cat1 },
        { id: 2, title: isGu ? 'વીકેન્ડ ડિનર ટેબલ બુક કરો' : isHi ? 'वीकेंड डिनर टेबल बुक करें' : 'Reserve weekend dinner table', done: true, category: cat3 },
      ],
    };
  }

  if (isHealth || isEdu || isPortfolio || isDashboard) {
    const cat1 = isHealth
      ? (isGu ? 'કન્સલ્ટેશન' : isHi ? 'परामर्श' : 'Consultations')
      : isEdu
      ? (isGu ? 'લાઇવ કોર્સ' : isHi ? 'लाइव कोर्स' : 'Live Cohorts')
      : isPortfolio
      ? (isGu ? 'બ્રાન્ડ ડિઝાઇન' : isHi ? 'ब्रांड डिज़ाइन' : 'Brand & UI')
      : (isGu ? 'વર્કફ્લો' : isHi ? 'वर्कफ़्लो' : 'Workflows');
    const cat2 = isHealth
      ? (isGu ? 'ટેસ્ટ & ચેકઅપ' : isHi ? 'टेस्ट और चेकअप' : 'Diagnostics')
      : isEdu
      ? (isGu ? 'પ્રોજેક્ટ લેબ' : isHi ? 'प्रोजेक्ट लैब' : 'Labs')
      : isPortfolio
      ? (isGu ? 'વેબ ડેવલપમેન્ટ' : isHi ? 'वेब डेवलपमेंट' : 'Web Apps')
      : (isGu ? 'ઓટોમેશન' : isHi ? 'ऑटोमेशन' : 'Automation');
    const cat3 = isHealth
      ? (isGu ? 'વેલનેસ પ્લાન' : isHi ? 'वेलनेस प्लान' : 'Wellness')
      : isEdu
      ? (isGu ? 'મેન્ટરશિપ' : isHi ? 'मेंटरशिप' : 'Mentorship')
      : isPortfolio
      ? (isGu ? 'ગ્રોથ પેક' : isHi ? 'ग्रोथ पैक' : 'Growth')
      : (isGu ? 'રિપોર્ટ્સ' : isHi ? 'रिपोर्ट्स' : 'Analytics');

    return {
      brandTitle,
      accentName,
      accentHex: accentMap[accentName].hex,
      accentClass: accentMap[accentName].cls,
      eyebrow: isGu ? 'વિશ્વસનીય ડિજિટલ સેવા પ્લેટફોર્મ' : isHi ? 'विश्वसनीय डिजिटल सेवा प्लेटफॉर्म' : 'Precision Services & Digital Workspace',
      heroTitle: brandTitle,
      heroSubtitle: isGu
        ? `તમારી જરૂરિયાત મુજબ તૈયાર કરાયેલ આધુનિક પ્લેટફોર્મ — સ્પષ્ટ આયોજન, ઝડપી બુકિંગ અને વિશ્વસનીય પરિણામ.`
        : isHi
        ? `आपकी आवश्यकता के अनुसार तैयार आधुनिक प्लेटफॉर्म — स्पष्ट योजना, तेज़ बुकिंग और विश्वसनीय परिणाम।`
        : `Purpose-built around your workflow with transparent plans, instant scheduling, and measurable outcomes.`,
      primaryCta: isGu ? 'સેવાઓ જુઓ' : isHi ? 'सेवाएं देखें' : 'Explore Services',
      secondaryCta: isGu ? 'સંપર્ક કરો' : isHi ? 'संपर्क करें' : 'Schedule Call',
      metrics: [
        { value: '120+', label: isGu ? 'સફળ પ્રોજેક્ટ' : isHi ? 'सफल प्रोजेक्ट' : 'Active Clients' },
        { value: '99.4%', label: isGu ? 'સમયસર કામગીરી' : isHi ? 'समय पर डिलीवरी' : 'On-Time Rate' },
        { value: '24/7', label: isGu ? 'ઓનલાઇન સપોર્ટ' : isHi ? 'ऑनलाइन सपोर्ट' : 'Client Support' },
      ],
      featuresTitle: isGu ? 'મુખ્ય સેવાઓ અને ક્ષમતાઓ' : isHi ? 'मुख्य सेवाएं और क्षमताएं' : 'Core Capabilities',
      featuresSubtitle: isGu ? 'દરેક સેવા ઉચ્ચ ગુણવત્તા અને સરળ અનુભવ સાથે.' : isHi ? 'हर सेवा उच्च गुणवत्ता और सरल अनुभव के साथ।' : 'Structured workflows designed to save hours every single week.',
      features: [
        { num: '01', icon: '⚡', title: isGu ? 'ઇન્સ્ટન્ટ સ્લોટ બુકિંગ' : isHi ? 'इंस्टेंट स्लॉट बुकिंग' : 'Instant Scheduling', description: isGu ? 'તમારા અનુકૂળ સમયે તરત જ એપોઇન્ટમેન્ટ અથવા સેશન બુક કરો.' : isHi ? 'अपने सुविधाजनक समय पर तुरंत अपॉइंटमेंट या सेशन बुक करें।' : 'Pick a package, add to your request cart, and confirm in seconds.', tag: 'Fast' },
        { num: '02', icon: '🛡️', title: isGu ? 'વેરિફાઇડ નિષ્ણાત ટીમ' : isHi ? 'वेरिफाइड विशेषज्ञ टीम' : 'Verified Specialists', description: isGu ? 'અનુભવી નિષ્ણાતો દ્વારા પર્સનલાઇઝ્ડ માર્ગદર્શન.' : isHi ? 'अनुभवी विशेषज्ञों द्वारा पर्सनलाइज्ड मार्गदर्शन।' : 'Dedicated specialists guide every milestone from intake to finish.', tag: 'Pro' },
        { num: '03', icon: '📊', title: isGu ? 'લાઇવ પ્રોગ્રેસ ટ્રેકિંગ' : isHi ? 'लाइव प्रोग्रेस ट्रैकिंग' : 'Clear Progress Tracking', description: isGu ? 'દરેક સ્ટેજ પર પારદર્શક રિપોર્ટ અને અપડેટ્સ.' : isHi ? 'हर चरण पर पारदर्शी रिपोर्ट और अपडेट।' : 'Real-time milestone checklists and downloadable summaries.', tag: 'Live' },
        { num: '04', icon: '🤝', title: isGu ? 'ફ્લેક્સિબલ પેકેજ' : isHi ? 'फ्लेक्सिबल पैकेज' : 'Flexible Custom Plans', description: isGu ? 'તમારા બજેટ અને ધ્યેય મુજબ કસ્ટમાઇઝ્ડ વિકલ્પો.' : isHi ? 'आपके बजट और लक्ष्य के अनुसार कस्टमाइज्ड विकल्प।' : 'Modular packages tailored cleanly for individuals and teams.', tag: 'Custom' },
      ],
      catalogTitle: isGu ? 'સેવાઓ અને પ્લાન્સ' : isHi ? 'सेवाएं और प्लान्स' : 'Packages & Solutions',
      categories: [
        { key: 'core', label: cat1 },
        { key: 'pro', label: cat2 },
        { key: 'growth', label: cat3 },
      ],
      items: [
        { id: 1, title: `${cat1} — ${isGu ? 'સ્ટાર્ટર પેક' : isHi ? 'स्टार्टर पैक' : 'Starter Session'}`, category: 'core', categoryLabel: cat1, price: 499, badge: 'POPULAR', rating: '4.9', description: isGu ? 'પ્રારંભિક તપાસ, માર્ગદર્શન અને સંપૂર્ણ એક્શન પ્લાન.' : isHi ? 'प्रारंभिक जांच, मार्गदर्शन और पूर्ण एक्शन प्लान।' : 'Initial assessment, personalized roadmap, and actionable summary.' },
        { id: 2, title: `${cat2} — ${isGu ? 'કમ્પ્લીટ સ્યુટ' : isHi ? 'कम्प्लीट सूट' : 'Full Pro Suite'}`, category: 'pro', categoryLabel: cat2, price: 1499, badge: 'PRO', rating: '5.0', description: isGu ? 'અત્યાધુનિક ટૂલ્સ, વિગતવાર રિપોર્ટ અને ફોલો-અપ સપોર્ટ.' : isHi ? 'उन्नत टूल्स, विस्तृत रिपोर्ट और फॉलो-अप सपोर्ट।' : 'Deep-dive implementation with priority support and full deliverables.' },
        { id: 3, title: `${cat3} — ${isGu ? 'માસિક મેમ્બરશિપ' : isHi ? 'मासिक मेंबरशिप' : 'Monthly Retainer'}`, category: 'growth', categoryLabel: cat3, price: 2499, badge: 'VALUE', rating: '4.9', description: isGu ? 'સતત મોનિટરિંગ, અપડેટ્સ અને પ્રાથમિકતા સપોર્ટ.' : isHi ? 'निरंतर मॉनिटरिंग, अपडेट और प्राथमिकता सहायता।' : 'Ongoing monthly optimization, reviews, and dedicated concierge access.' },
        { id: 4, title: `${cat1} — ${isGu ? 'એક્સપ્રેસ રિવ્યુ' : isHi ? 'एक्सप्रेस रिव्यू' : 'Express Audit'}`, category: 'core', categoryLabel: cat1, price: 799, badge: 'FAST', rating: '4.8', description: isGu ? '૨૪ કલાકમાં ઝડપી એક્સપર્ટ રિવ્યુ અને સૂચનો.' : isHi ? '24 घंटे में त्वरित एक्सपर्ट रिव्यू और सुझाव।' : '24-hour rapid expert audit with clear priority fixes.' },
        { id: 5, title: `${cat2} — ${isGu ? 'ઓટોમેશન કિટ' : isHi ? 'ऑटोमेशन किट' : 'Smart Automation Kit'}`, category: 'pro', categoryLabel: cat2, price: 1899, badge: 'NEW', rating: '4.9', description: isGu ? 'દૈનિક કામગીરીને ઓટોમેટ કરવા માટે રેડી ટેમ્પ્લેટ્સ.' : isHi ? 'दैनिक कार्यों को ऑटोमेट करने के लिए रेडी टेम्प्लेट्स।' : 'Automated intake, notifications, and streamlined reporting setup.' },
        { id: 6, title: `${cat3} — ${isGu ? 'ટીમ વર્કશોપ' : isHi ? 'टीम वर्कशॉप' : 'Team Workshop'}`, category: 'growth', categoryLabel: cat3, price: 3499, badge: 'TEAM', rating: '5.0', description: isGu ? 'સમગ્ર ટીમ માટે લાઇવ ટ્રેનિંગ અને Q&A સેશન.' : isHi ? 'पूरी टीम के लिए लाइव ट्रेनिंग और प्रश्नोत्तर सत्र।' : 'Interactive 90-minute live session with Q&A and resource kit.' },
      ],
      faqTitle: isGu ? 'મહત્વના પ્રશ્નો (FAQ)' : isHi ? 'सामान्य प्रश्न (FAQ)' : 'Frequently Asked Questions',
      faqs: [
        { q: isGu ? 'બુકિંગ કર્યા પછી આગળની પ્રક્રિયા શું છે?' : isHi ? 'बुकिंग के बाद आगे की प्रक्रिया क्या है?' : 'What happens right after I confirm my request?', a: isGu ? 'તમને તરત જ કન્ફર્મેશન મળે છે અને અમારા નિષ્ણાત ૨ કલાકમાં સ્લોટ કન્ફર્મ કરે છે.' : isHi ? 'आपको तुरंत कन्फर्मेशन मिलता है और हमारे विशेषज्ञ 2 घंटे में स्लॉट पक्का करते हैं।' : 'You receive instant confirmation and our coordinator shares your calendar slot within 2 hours.' },
        { q: isGu ? 'શું પ્લાન કસ્ટમાઇઝ કરી શકાય છે?' : isHi ? 'क्या प्लान को कस्टमाइज़ किया जा सकता है?' : 'Can I customize a package to fit my exact goals?', a: isGu ? 'હા, નીચેના કોન્ટેક્ટ ફોર્મમાં તમારી જરૂરિયાત લખીને મોકલી શકો છો.' : isHi ? 'हाँ, नीचे दिए गए संपर्क फॉर्म में अपनी आवश्यकता लिखकर भेज सकते हैं।' : 'Yes! Describe your exact scope in the contact form below for a tailored proposal.' },
        { q: isGu ? 'શું મોબાઇલ અને ડેસ્કટોપ બંને પર ચાલે છે?' : isHi ? 'क्या यह मोबाइल और डेस्कटॉप दोनों पर चलता है?' : 'Does everything work smoothly on mobile devices?', a: isGu ? 'હા, ૧૦૦% રિસ્પોન્સિવ ડિઝાઇન દરેક ફોન, ટેબ્લેટ અને પીસી પર સરસ ચાલે છે.' : isHi ? 'हाँ, 100% रिस्पॉन्सिव डिज़ाइन हर फोन, टैबलेट और पीसी पर सुचारू रूप से चलता है।' : 'Every screen, booking drawer, and form is responsive across phones, tablets, and desktops.' },
        { q: isGu ? 'રદ કે રિશેડ્યૂલ કરવાની સુવિધા છે?' : isHi ? 'रद्द या रीशेड्यूल करने की सुविधा है?' : 'Is rescheduling free if plans change?', a: isGu ? 'સેશનના ૨૪ કલાક પહેલાં સુધી વિના મૂલ્યે રિશેડ્યૂલ કરી શકાય છે.' : isHi ? 'सेशन से 24 घंटे पहले तक निःशुल्क रीशेड्यूल किया जा सकता है।' : 'Yes, reschedule anytime up to 24 hours before your scheduled session at zero fee.' },
      ],
      contactTitle: isGu ? 'સીધી વાતચીત અથવા કસ્ટમ પ્રસ્તાવ' : isHi ? 'सीधी बातचीत या कस्टम प्रस्ताव' : 'Request a Custom Consultation',
      contactSubtitle: isGu ? 'તમારી વિગતો ભરો — અમારી ટીમ યોગ્ય સોલ્યુશન સાથે જવાબ આપશે.' : isHi ? 'अपना विवरण भरें — हमारी टीम सही समाधान के साथ उत्तर देगी।' : 'Tell us what you are building or looking to solve, and we will reply promptly.',
      quickActions: [
        { icon: '🧭', label: cat1, screen: 'explore' },
        { icon: '✅', label: isGu ? 'ટાસ્ક્સ' : isHi ? 'टास्क' : 'Saved & Tasks', screen: 'saved' },
      ],
      tasks: [
        { id: 1, title: `${cat1}: ${isGu ? 'પ્રાથમિક ચેકલિસ્ટ પૂરી કરો' : isHi ? 'प्राथमिक चेकलिस्ट पूरी करें' : 'Complete initial checklist'}`, done: false, category: cat1 },
        { id: 2, title: `${cat2}: ${isGu ? 'રિપોર્ટ રિવ્યુ કરો' : isHi ? 'रिपोर्ट रिव्यू करें' : 'Review weekly insights'}`, done: true, category: cat2 },
      ],
    };
  }

  // Default: E-commerce / General Brand tailored copy
  const cat1 = isGu ? 'ખાસ કલેક્શન' : isHi ? 'खास कलेक्शन' : 'Featured';
  const cat2 = isGu ? 'નવું આગમન' : isHi ? 'नया आगमन' : 'New Arrivals';
  const cat3 = isGu ? 'બેસ્ટ સેલર' : isHi ? 'बेस्ट सेलर' : 'Bestsellers';

  return {
    brandTitle,
    accentName,
    accentHex: accentMap[accentName].hex,
    accentClass: accentMap[accentName].cls,
    eyebrow: isGu ? 'પ્રીમિયમ ક્વોલિટી • ઝડપી ડિલિવરી' : isHi ? 'प्रीमियम क्वालिटी • तेज़ डिलीवरी' : 'Curated Quality • Express Dispatch',
    heroTitle: brandTitle,
    heroSubtitle: isGu
      ? 'આધુનિક ડિઝાઇન, વિશ્વસનીય ગુણવત્તા અને સરળ ઓનલાઇન શોપિંગ અનુભવ — બધું એક જ જગ્યાએ.'
      : isHi
      ? 'आधुनिक डिज़ाइन, विश्वसनीय गुणवत्ता और सहज ऑनलाइन शॉपिंग अनुभव — सब एक ही जगह।'
      : 'Thoughtfully crafted products, verified quality checks, and effortless online checkout.',
    primaryCta: isGu ? 'શોપિંગ શરૂ કરો' : isHi ? 'शॉपिंग शुरू करें' : 'Shop Collection',
    secondaryCta: isGu ? 'વિશેષતાઓ જુઓ' : isHi ? 'विशेषताएं देखें' : 'Why Choose Us',
    metrics: [
      { value: '10k+', label: isGu ? 'ખુશ ગ્રાહકો' : isHi ? 'खुश ग्राहक' : 'Happy Customers' },
      { value: '4.9 ★', label: isGu ? 'એવરેજ રેટિંગ' : isHi ? 'औसत रेटिंग' : 'Store Rating' },
      { value: '48 hr', label: isGu ? 'ઝડપી ડિસ્પેચ' : isHi ? 'तेज़ डिस्पैच' : 'Express Dispatch' },
    ],
    featuresTitle: isGu ? 'અમારી ખાસ સુવિધાઓ' : isHi ? 'हमारी मुख्य सुविधाएं' : 'Built for Modern Shoppers',
    featuresSubtitle: isGu ? 'દરેક ખરીદી પર શ્રેષ્ઠ મૂલ્ય અને સુરક્ષા.' : isHi ? 'हर खरीदारी पर बेहतरीन मूल्य और सुरक्षा।' : 'Designed from the ground up for reliability, speed, and transparent pricing.',
    features: [
      { num: '01', icon: '🚚', title: isGu ? 'ઝડપી અને સુરક્ષિત ડિલિવરી' : isHi ? 'तेज़ और सुरक्षित डिलीवरी' : 'Insured Fast Shipping', description: isGu ? 'સમગ્ર દેશમાં ટ્રેકિંગ સાથે સમયસર ડિલિવરી.' : isHi ? 'पूरे देश में ट्रैकिंग के साथ समय पर डिलीवरी।' : 'Same-day packing with live shipment updates right to your phone.', tag: '48h' },
      { num: '02', icon: '💎', title: isGu ? '૧૦૦% ઓરિજિનલ ક્વોલિટી' : isHi ? '100% ओरिजिनल क्वालिटी' : 'Verified Craftsmanship', description: isGu ? 'દરેક પ્રોડક્ટ ૩-લેવલ ક્વોલિટી ચેકમાંથી પસાર થાય છે.' : isHi ? 'हर उत्पाद 3-स्तरीय क्वालिटी जांच से गुजरता है।' : 'Every batch undergoes multi-point inspection before dispatch.', tag: 'Tested' },
      { num: '03', icon: '🔒', title: isGu ? 'સુરક્ષિત UPI અને કાર્ડ પેમેન્ટ' : isHi ? 'सुरक्षित UPI और कार्ड पेमेंट' : 'Seamless Checkout', description: isGu ? 'UPI, નેટબેંકિંગ અને કેશ ઓન ડિલિવરી સુવિધા.' : isHi ? 'UPI, नेटबैंकिंग और कैश ऑन डिलीवरी सुविधा।' : 'Instant UPI, cards, and Cash on Delivery with clear pricing.', tag: 'Secure' },
      { num: '04', icon: '🔄', title: isGu ? 'સરળ ૭-દિવસ રિટર્ન પોલિસી' : isHi ? 'आसान 7-दिन रिटर्न पॉलिसी' : 'Easy 7-Day Returns', description: isGu ? 'પસંદ ન આવે તો કોઈ ઝંઝટ વગર એક્સચેન્જ.' : isHi ? 'पसंद न आने पर बिना किसी झंझट के एक्सचेंज।' : 'No-questions-asked doorstep pickup and instant replacement.', tag: '7 Days' },
    ],
    catalogTitle: isGu ? 'લેટેસ્ટ પ્રોડક્ટ કેટલોગ' : isHi ? 'लेटेस्ट प्रोडक्ट कैटलॉग' : 'Explore Our Catalog',
    categories: [
      { key: 'featured', label: cat1 },
      { key: 'new', label: cat2 },
      { key: 'best', label: cat3 },
    ],
    items: [
      { id: 1, title: isGu ? 'સિગ્નેચર પ્રીમિયમ કિટ' : isHi ? 'सिग्नेचर प्रीमियम किट' : 'Signature Essential Pack', category: 'featured', categoryLabel: cat1, price: 999, badge: 'FEATURED', rating: '4.9', description: isGu ? 'દરરોજના ઉપયોગ માટે આકર્ષક અને મજબૂત ડિઝાઇન.' : isHi ? 'दैनिक उपयोग के लिए आकर्षक और मजबूत डिज़ाइन।' : 'Everyday flagship edition crafted with durable finish and warranty.' },
      { id: 2, title: isGu ? 'સ્માર્ટ ડેઇલી કમ્પેનિયન' : isHi ? 'स्मार्ट डेली कम्पैनियन' : 'Smart Everyday Companion', category: 'new', categoryLabel: cat2, price: 1499, badge: 'NEW', rating: '4.8', description: isGu ? 'નવા ફીચર્સ, હલકું વજન અને લાંબી બેટરી/ટકાઉપણું.' : isHi ? 'नए फीचर्स, हल्का वजन और लंबा टिकाऊपन।' : 'Lightweight modern utility built for comfort and travel.' },
      { id: 3, title: isGu ? 'ક્લાસિક એલિટ એડિશન' : isHi ? 'क्लासिक एलीट एडिशन' : 'Classic Elite Collection', category: 'best', categoryLabel: cat3, price: 1999, badge: 'TOP RATED', rating: '5.0', description: isGu ? 'ગ્રાહકોની પ્રથમ પસંદગી — ઉત્તમ ફિનિશિંગ અને ગિફ્ટ બોક્સ.' : isHi ? 'ग्राहकों की पहली पसंद — उत्कृष्ट फिनिशिंग और गिफ्ट बॉक्स।' : 'Customer favorite with luxury matte finish and gift box.' },
      { id: 4, title: isGu ? 'કોમ્પેક્ટ ટ્રાવેલ સેટ' : isHi ? 'कॉम्पैक्ट ट्रैवल सेट' : 'Compact Travel Organizer', category: 'new', categoryLabel: cat2, price: 749, badge: 'LIGHT', rating: '4.7', description: isGu ? 'પ્રવાસ અને ઓફિસ માટે એકદમ વ્યવસ્થિત અને મજબૂત.' : isHi ? 'यात्रा और ऑफिस के लिए बेहद व्यवस्थित और मजबूत।' : 'Water-resistant zip organizer built for daily commute.' },
      { id: 5, title: isGu ? 'ડ્યુઓ ફેમિલી કોમ્બો' : isHi ? 'डुओ फैमिली कॉम्बो' : 'Value Duo Bundle', category: 'best', categoryLabel: cat3, price: 1699, badge: 'SAVE 25%', rating: '4.9', description: isGu ? 'બે પ્રોડક્ટ સાથે ખાસ ડિસ્કાઉન્ટ અને ફ્રી શિપિંગ.' : isHi ? 'दो उत्पादों के साथ विशेष छूट और फ्री शिपिंग।' : 'Twin pack bundle with complimentary express shipping.' },
      { id: 6, title: isGu ? 'લક્ઝરી ગિફ્ટ હેમ્પર' : isHi ? 'लक्जरी गिफ्ट हैम्पर' : 'Curated Gift Edition', category: 'featured', categoryLabel: cat1, price: 1299, badge: 'GIFT', rating: '4.9', description: isGu ? 'તહેવારો અને ખાસ પ્રસંગો માટે રેડી ગિફ્ટ પેક.' : isHi ? 'त्योहारों और खास अवसरों के लिए रेडी गिफ्ट पैक।' : 'Ready-to-gift curated box with personalized note card.' },
    ],
    faqTitle: isGu ? 'વારંવાર પૂછાતા પ્રશ્નો' : isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions',
    faqs: [
      { q: isGu ? 'ઓર્ડર ડિલિવર થવામાં કેટલા દિવસ લાગે?' : isHi ? 'ऑर्डर डिलीवर होने में कितने दिन लगते हैं?' : 'How long does shipping take?', a: isGu ? 'મેટ્રો શહેરોમાં ૨-૩ દિવસ અને અન્ય સ્થળોએ ૩-૫ દિવસમાં ડિલિવરી થાય છે.' : isHi ? 'मेट्रो शहरों में 2-3 दिन और अन्य स्थानों पर 3-5 दिन में डिलीवरी होती है।' : 'Metro orders arrive in 2–3 business days; standard nationwide shipping takes 3–5 days.' },
      { q: isGu ? 'શું કેશ ઓન ડિલિવરી (COD) ઉપલબ્ધ છે?' : isHi ? 'क्या कैश ऑन डिलीवरी (COD) उपलब्ध है?' : 'Is Cash on Delivery available?', a: isGu ? 'હા, ભારતના મોટાભાગના પિનકોડ પર COD અને UPI બંને ઉપલબ્ધ છે.' : isHi ? 'हाँ, अधिकांश पिनकोड पर COD और UPI दोनों उपलब्ध हैं।' : 'Yes, Cash on Delivery and instant UPI payments are supported nationwide.' },
      { q: isGu ? 'પ્રોડક્ટ પર વોરંટી કે રિટર્ન મળે?' : isHi ? 'क्या प्रोडक्ट पर वारंटी या रिटर्न मिलता है?' : 'What is your return & warranty policy?', a: isGu ? 'દરેક આઇટમ પર ૭ દિવસની સરળ રિટર્ન અને ૧ વર્ષની વોરંટી મળે છે.' : isHi ? 'हर आइटम पर 7 दिन का आसान रिटर्न और 1 साल की वारंटी मिलती है।' : 'Every purchase includes a 7-day hassle-free return window and 1-year quality guarantee.' },
      { q: isGu ? 'ઓર્ડર ટ્રેક કેવી રીતે કરવો?' : isHi ? 'ऑर्डर ट्रैक कैसे करें?' : 'How do I track my order?', a: isGu ? 'ઓર્ડર કન્ફર્મ થતાં જ તમને SMS અને ઈમેઈલ પર લાઇવ ટ્રેકિંગ લિંક મળે છે.' : isHi ? 'ऑर्डर कन्फर्म होते ही आपको SMS और ईमेल पर लाइव ट्रैकिंग लिंक मिलता है।' : 'A live tracking link is sent automatically as soon as your order leaves our warehouse.' },
    ],
    contactTitle: isGu ? 'અમારો સંપર્ક કરો' : isHi ? 'हमसे संपर्क करें' : 'Get in Touch',
    contactSubtitle: isGu ? 'ઓર્ડર, બલ્ક ખરીદી કે કોઈ પણ પ્રશ્ન માટે મેસેજ મોકલો.' : isHi ? 'ऑर्डर, बल्क खरीदारी या किसी भी प्रश्न के लिए संदेश भेजें।' : 'Questions about sizing, bulk orders, or delivery? Write to us directly.',
    quickActions: [
      { icon: '🛍️', label: cat1, screen: 'explore' },
      { icon: '❤️', label: isGu ? 'સાચવેલ' : isHi ? 'सहेजा गया' : 'Saved', screen: 'saved' },
    ],
    tasks: [
      { id: 1, title: isGu ? 'નવું કલેક્શન એક્સપ્લોર કરો' : isHi ? 'नया कलेक्शन एक्सप्लोर करें' : 'Browse new arrivals collection', done: false, category: cat2 },
      { id: 2, title: isGu ? 'તમારા પસંદીદા આઇટમ્સ સેવ કરો' : isHi ? 'अपने पसंदीदा आइटम सेव करें' : 'Save favorite items to wishlist', done: true, category: cat1 },
    ],
  };
}

/**
 * Deterministic Website Templates for robust offline/fallback generation
 */
export function buildDeterministicWebsite(
  name: string,
  domain: string,
  language: LanguageCode,
  prompt: string
): Record<string, string> {
  const isGu = language === 'gu';
  const isHi = language === 'hi';
  const info = deriveDomainContent(name, domain, language, prompt);
  const brandTitle = info.brandTitle;

  const tNavHome = isGu ? 'હોમ' : isHi ? 'होम' : 'Home';
  const tNavFeatures = isGu ? 'સુવિધાઓ' : isHi ? 'सुविधाएं' : 'Features';
  const tNavCatalog = isGu ? 'કેટલોગ' : isHi ? 'कैटलॉग' : 'Catalog';
  const tNavFaq = isGu ? 'પ્રશ્નો' : isHi ? 'सवाल' : 'FAQ';
  const tNavContact = isGu ? 'સંપર્ક' : isHi ? 'संपर्क' : 'Contact';
  const tCartLabel = isGu ? 'કાર્ટ' : isHi ? 'कार्ट' : 'Cart';
  const tAllLabel = isGu ? 'બધા' : isHi ? 'सभी' : 'All';
  const tSearchPlaceholder = isGu ? 'નામ અથવા કેટેગરી શોધો...' : isHi ? 'नाम या श्रेणी खोजें...' : 'Search by name or category...';
  const tAddBtn = isGu ? '+ કાર્ટમાં ઉમેરો' : isHi ? '+ कार्ट में जोड़ें' : '+ Add to Cart';
  const tCartTitle = isGu ? 'તમારું કાર્ટ' : isHi ? 'आपकी कार्ट' : 'Your Cart';
  const tEmptyCart = isGu ? 'તમારું કાર્ટ ખાલી છે. કેટલોગમાંથી આઇટમ ઉમેરો.' : isHi ? 'आपका कार्ट खाली है। कैटलॉग से आइटम जोड़ें।' : 'Your cart is empty. Add items from the catalog.';
  const tTotalLabel = isGu ? 'કુલ રકમ' : isHi ? 'कुल राशि' : 'Total';
  const tCheckoutBtn = isGu ? 'ચેકઆઉટ કરો' : isHi ? 'चेकआउट करें' : 'Proceed to Checkout';

  const featuresHtml = info.features
    .map(
      (f, idx) => `
      <article class="group bg-slate-900/90 border border-slate-800 hover:border-cyan-400/50 rounded-2xl p-6 transition-all flex flex-col justify-between ${
        idx === 0 || idx === 3 ? 'lg:col-span-7' : 'lg:col-span-5'
      }">
        <div class="flex items-start justify-between gap-4">
          <div class="flex items-center gap-3">
            <span class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-lg">${f.icon}</span>
            <span class="text-xs font-mono text-cyan-400 font-bold tracking-wider">${f.num}</span>
          </div>
          <span class="px-2.5 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300">${escapeHtml(f.tag)}</span>
        </div>
        <div class="mt-5">
          <h3 class="text-lg font-bold text-white group-hover:text-cyan-300 transition-colors">${escapeHtml(f.title)}</h3>
          <p class="text-sm text-slate-400 mt-1.5 leading-relaxed">${escapeHtml(f.description)}</p>
        </div>
      </article>`
    )
    .join('\n');

  const faqHtml = info.faqs
    .map(
      (faq, idx) => `
      <div class="faq-item bg-slate-900 border border-slate-800 rounded-xl overflow-hidden transition-colors">
        <button type="button" class="faq-trigger w-full px-5 py-4 flex items-center justify-between gap-4 text-left" aria-expanded="${idx === 0 ? 'true' : 'false'}">
          <span class="text-sm font-semibold text-white">${escapeHtml(faq.q)}</span>
          <span class="faq-icon w-6 h-6 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-cyan-400 font-bold shrink-0">${idx === 0 ? '−' : '+'}</span>
        </button>
        <div class="faq-content px-5 pb-4 text-sm text-slate-400 leading-relaxed ${idx === 0 ? '' : 'hidden'}">
          ${escapeHtml(faq.a)}
        </div>
      </div>`
    )
    .join('\n');

  const filterButtonsHtml = [
    `<button type="button" data-category="all" class="filter-tab px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-cyan-400 text-slate-950 transition-colors whitespace-nowrap">${tAllLabel}</button>`,
    ...info.categories.map(
      (c) =>
        `<button type="button" data-category="${escapeHtml(c.key)}" class="filter-tab px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white transition-colors whitespace-nowrap">${escapeHtml(c.label)}</button>`
    ),
  ].join('\n        ');

  const indexHtml = `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(brandTitle)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="styles.css">
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen flex flex-col font-sans antialiased selection:bg-cyan-500 selection:text-slate-950">

  <!-- Sticky Navigation Bar -->
  <header class="sticky top-0 z-50 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
      <a href="#home" class="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 flex items-center justify-center text-sm font-black">${escapeHtml(brandTitle.slice(0, 1).toUpperCase())}</span>
        <span>${escapeHtml(brandTitle)}</span>
      </a>

      <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
        <a href="#home" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${tNavHome}</a>
        <a href="#features" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${tNavFeatures}</a>
        <a href="#catalog" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${tNavCatalog}</a>
        <a href="#faq" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${tNavFaq}</a>
        <a href="#contact" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${tNavContact}</a>
      </nav>

      <div class="flex items-center gap-2.5 shrink-0">
        <button id="cartBtn" type="button" class="relative px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/60 transition-colors flex items-center gap-2">
          <span>🛒 ${tCartLabel}</span>
          <span id="cartCount" class="min-w-[20px] h-5 px-1 rounded-full bg-cyan-400 text-slate-950 text-[11px] font-black flex items-center justify-center">0</span>
        </button>
        <a href="#catalog" class="hidden sm:inline-flex px-4 py-2 text-xs font-bold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0">
          ${escapeHtml(info.primaryCta)}
        </a>
        <button id="mobileMenuBtn" type="button" aria-label="Toggle Menu" class="md:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 hover:text-white">
          ☰
        </button>
      </div>
    </div>

    <!-- Mobile Responsive Menu -->
    <div id="mobileMenuDrawer" class="hidden md:hidden border-t border-slate-800 bg-slate-900 px-4 py-3 space-y-2 text-sm">
      <a href="#home" class="mobile-nav-link block py-1.5 text-slate-200 hover:text-cyan-400">${tNavHome}</a>
      <a href="#features" class="mobile-nav-link block py-1.5 text-slate-200 hover:text-cyan-400">${tNavFeatures}</a>
      <a href="#catalog" class="mobile-nav-link block py-1.5 text-slate-200 hover:text-cyan-400">${tNavCatalog}</a>
      <a href="#faq" class="mobile-nav-link block py-1.5 text-slate-200 hover:text-cyan-400">${tNavFaq}</a>
      <a href="#contact" class="mobile-nav-link block py-1.5 text-slate-200 hover:text-cyan-400">${tNavContact}</a>
    </div>
  </header>

  <main class="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-16">
    <!-- Hero Section -->
    <section id="home" class="relative rounded-3xl bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 border border-slate-800/90 p-7 sm:p-12 overflow-hidden">
      <div class="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none"></div>
      <div class="relative z-10 max-w-3xl space-y-5">
        <div class="text-xs font-mono uppercase tracking-widest text-cyan-400">${escapeHtml(info.eyebrow)}</div>
        <h1 class="text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.12]">
          ${escapeHtml(info.heroTitle)}
        </h1>
        <p class="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
          ${escapeHtml(info.heroSubtitle)}
        </p>
        <div class="flex flex-wrap items-center gap-3 pt-2">
          <a href="#catalog" class="px-6 py-3 text-sm font-bold text-slate-950 bg-cyan-400 rounded-xl hover:bg-cyan-300 transition-colors shadow-lg shadow-cyan-500/20">
            ${escapeHtml(info.primaryCta)} →
          </a>
          <a href="#contact" class="px-6 py-3 text-sm font-semibold text-slate-200 bg-slate-900 border border-slate-700 rounded-xl hover:bg-slate-800 transition-colors">
            ${escapeHtml(info.secondaryCta)}
          </a>
        </div>

        <div class="grid grid-cols-3 gap-3 sm:gap-6 pt-6 border-t border-slate-800/80 max-w-xl">
          ${info.metrics
            .map(
              (m) => `
          <div>
            <div class="text-xl sm:text-2xl font-black text-white font-mono">${escapeHtml(m.value)}</div>
            <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(m.label)}</div>
          </div>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <!-- Features / Services Bento Grid -->
    <section id="features" class="space-y-6">
      <div class="max-w-2xl">
        <h2 class="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">${escapeHtml(info.featuresTitle)}</h2>
        <p class="text-sm text-slate-400 mt-1.5">${escapeHtml(info.featuresSubtitle)}</p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        ${featuresHtml}
      </div>
    </section>

    <!-- Interactive Catalog & Filter Section -->
    <section id="catalog" class="space-y-6">
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 class="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">${escapeHtml(info.catalogTitle)}</h2>
          <p class="text-xs text-slate-400 mt-1">${isGu ? 'શોધો, ફિલ્ટર કરો અને કાર્ટમાં ઉમેરો.' : isHi ? 'खोजें, फ़िल्टर करें और कार्ट में जोड़ें।' : 'Filter by category, save favorites, or add directly to your cart.'}</p>
        </div>
        <div class="text-xs font-mono text-slate-400" id="catalogResultCount"></div>
      </div>

      <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div class="w-full sm:w-72">
          <input id="searchInput" type="text" placeholder="${tSearchPlaceholder}" class="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400">
        </div>
        <div class="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          ${filterButtonsHtml}
        </div>
      </div>

      <div id="catalogGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <!-- Injected dynamically by app.js -->
      </div>
    </section>

    <!-- Interactive FAQ Accordion -->
    <section id="faq" class="space-y-6">
      <div class="max-w-2xl">
        <h2 class="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">${escapeHtml(info.faqTitle)}</h2>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4" id="faqContainer">
        ${faqHtml}
      </div>
    </section>

    <!-- Contact / Lead Form with Live Validation -->
    <section id="contact" class="bg-slate-900 p-6 sm:p-10 rounded-3xl border border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
      <div class="space-y-3">
        <h2 class="text-2xl font-extrabold text-white">${escapeHtml(info.contactTitle)}</h2>
        <p class="text-sm text-slate-400 leading-relaxed">${escapeHtml(info.contactSubtitle)}</p>
        <div class="pt-3 space-y-2 text-xs text-slate-300">
          <div class="flex items-center gap-2"><span>📍</span><span>${isGu ? 'અમદાવાદ • સુરત • ઓનલાઇન સમગ્ર ભારતમાં' : isHi ? 'अहमदाबाद • मुंबई • पूरे भारत में ऑनलाइन' : 'Available Nationwide • Instant Online Desk'}</span></div>
          <div class="flex items-center gap-2"><span>⏱️</span><span>${isGu ? 'સોમ–શનિ • સવારે ૯ થી રાત્રે ૯' : isHi ? 'सोम–शनि • सुबह 9 से रात 9' : 'Mon–Sat • 9:00 AM – 9:00 PM'}</span></div>
        </div>
      </div>

      <form id="contactForm" novalidate class="space-y-3 bg-slate-950/70 p-5 rounded-2xl border border-slate-800">
        <div>
          <label for="contactName" class="block text-xs font-medium text-slate-300 mb-1">${isGu ? 'તમારું નામ' : isHi ? 'आपका नाम' : 'Full Name'}</label>
          <input id="contactName" type="text" placeholder="${isGu ? 'દા.ત. આરવ પટેલ' : isHi ? 'जैसे आरव शर्मा' : 'e.g. Aarav Patel'}" class="w-full px-3.5 py-2.5 text-xs bg-slate-900 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400">
          <p id="errContactName" class="hidden text-[11px] text-rose-400 mt-1"></p>
        </div>
        <div>
          <label for="contactEmail" class="block text-xs font-medium text-slate-300 mb-1">${isGu ? 'ઈમેઈલ સરનામું' : isHi ? 'ईमेल पता' : 'Email Address'}</label>
          <input id="contactEmail" type="email" placeholder="name@example.com" class="w-full px-3.5 py-2.5 text-xs bg-slate-900 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400">
          <p id="errContactEmail" class="hidden text-[11px] text-rose-400 mt-1"></p>
        </div>
        <div>
          <label for="contactMessage" class="block text-xs font-medium text-slate-300 mb-1">${isGu ? 'સંદેશ / વિગત' : isHi ? 'संदेश / विवरण' : 'Message'}</label>
          <textarea id="contactMessage" rows="3" placeholder="${isGu ? 'તમારી જરૂરિયાત લખો...' : isHi ? 'अपनी आवश्यकता लिखें...' : 'Tell us what you need...'}" class="w-full px-3.5 py-2.5 text-xs bg-slate-900 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"></textarea>
          <p id="errContactMessage" class="hidden text-[11px] text-rose-400 mt-1"></p>
        </div>
        <button type="submit" class="w-full py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 rounded-xl hover:bg-cyan-300 transition-colors">
          ${isGu ? 'સંદેશ મોકલો' : isHi ? 'संदेश भेजें' : 'Send Inquiry'}
        </button>
        <div id="contactSuccessBanner" class="hidden p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-medium"></div>
      </form>
    </section>
  </main>

  <!-- Inline Toast Banner -->
  <div id="siteToast" class="hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 border border-cyan-500/50 text-cyan-300 text-xs font-semibold shadow-2xl"></div>

  <!-- Cart Modal Drawer -->
  <aside id="cartDrawer" class="fixed inset-y-0 right-0 w-full max-w-sm bg-slate-900 border-l border-slate-800 p-6 flex flex-col gap-4 transform translate-x-full transition-transform duration-300 z-50 shadow-2xl">
    <div class="flex items-center justify-between border-b border-slate-800 pb-3">
      <h3 class="text-base font-bold text-white">${tCartTitle}</h3>
      <button id="closeCartBtn" type="button" class="text-slate-400 hover:text-white text-xl font-bold px-2">&times;</button>
    </div>
    <div id="cartItemsList" class="flex-1 overflow-y-auto flex flex-col gap-3"></div>
    <div id="cartEmptyWarning" class="hidden text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2"></div>
    <div class="border-t border-slate-800 pt-4 flex flex-col gap-3">
      <div class="flex items-center justify-between text-sm">
        <span class="text-slate-400">${tTotalLabel}:</span>
        <span id="cartTotal" class="text-cyan-400 font-bold font-mono text-base">₹0</span>
      </div>
      <button id="checkoutBtn" type="button" class="w-full py-3 text-xs font-bold text-slate-950 bg-cyan-400 rounded-xl hover:bg-cyan-300 transition-colors">
        ${tCheckoutBtn}
      </button>
    </div>
  </aside>

  <!-- Checkout Modal -->
  <div id="checkoutModal" class="fixed inset-0 bg-slate-950/80 backdrop-blur-sm hidden items-center justify-center z-50 p-4">
    <div class="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 flex flex-col gap-4 shadow-2xl">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <h3 class="text-base font-bold text-white">${isGu ? 'ઓર્ડર કન્ફર્મેશન' : isHi ? 'ऑर्डर कन्फर्मेशन' : 'Confirm Your Order'}</h3>
        <button id="closeCheckoutModal" type="button" class="text-slate-400 hover:text-white text-xl font-bold px-2">&times;</button>
      </div>
      <div id="checkoutSummary" class="text-xs text-slate-300 bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex flex-col gap-1.5"></div>
      <form id="checkoutForm" novalidate class="flex flex-col gap-3">
        <div>
          <label class="text-xs text-slate-400 block mb-1">${isGu ? 'પૂરું નામ' : isHi ? 'पूरा नाम' : 'Full Name'}</label>
          <input type="text" id="customerName" placeholder="${isGu ? 'તમારું નામ દાખલ કરો' : isHi ? 'अपना नाम दर्ज करें' : 'Enter your full name'}" class="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-slate-100 focus:outline-none focus:border-cyan-400">
        </div>
        <div>
          <label class="text-xs text-slate-400 block mb-1">${isGu ? 'સરનામું / નોટ્સ' : isHi ? 'पता / नोट्स' : 'Delivery Address or Notes'}</label>
          <textarea id="customerAddress" rows="2" placeholder="${isGu ? 'સરનામું લખો...' : isHi ? 'पता लिखें...' : 'Enter street, city, or timing preference...'}" class="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-slate-100 focus:outline-none focus:border-cyan-400"></textarea>
        </div>
        <p id="checkoutErrorMsg" class="hidden text-xs text-rose-400"></p>
        <div id="checkoutSuccessMsg" class="hidden p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold"></div>
        <button type="submit" id="confirmOrderBtn" class="mt-1 w-full py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 rounded-xl hover:bg-cyan-300 transition-colors">
          ${isGu ? 'ઓર્ડર કન્ફર્મ કરો' : isHi ? 'ऑर्डर कन्फर्म करें' : 'Confirm Order'}
        </button>
      </form>
    </div>
  </div>

  <!-- Quiet Footer -->
  <footer class="border-t border-slate-900 py-8 px-4 sm:px-6 text-xs text-slate-500">
    <div class="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="font-semibold text-slate-400">&copy; ${new Date().getFullYear()} ${escapeHtml(brandTitle)}</div>
      <div class="flex items-center gap-5">
        <a href="#features" class="hover:text-slate-300">${tNavFeatures}</a>
        <a href="#catalog" class="hover:text-slate-300">${tNavCatalog}</a>
        <a href="#faq" class="hover:text-slate-300">${tNavFaq}</a>
        <a href="#contact" class="hover:text-slate-300">${tNavContact}</a>
      </div>
    </div>
  </footer>

  <script src="app.js"></script>
</body>
</html>`;

  const stylesCss = `/* Custom Styles for ${brandTitle} */
html {
  scroll-behavior: smooth;
}
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: #020617;
}
::-webkit-scrollbar-thumb {
  background: #1e293b;
  border-radius: 3px;
}
::-webkit-scrollbar-thumb:hover {
  background: #334155;
}`;

  const msgInvalidName = isGu ? 'કૃપા કરીને ઓછામાં ઓછા ૨ અક્ષરનું નામ લખો.' : isHi ? 'कृपया कम से कम 2 अक्षर का नाम दर्ज करें।' : 'Please enter your name (at least 2 characters).';
  const msgInvalidEmail = isGu ? 'કૃપા કરીને સાચું ઈમેઈલ સરનામું દાખલ કરો.' : isHi ? 'कृपया सही ईमेल पता दर्ज करें।' : 'Please enter a valid email address.';
  const msgInvalidMsg = isGu ? 'કૃપા કરીને ઓછામાં ઓછા ૮ અક્ષરનો સંદેશ લખો.' : isHi ? 'कृपया कम से कम 8 अक्षर का संदेश लिखें।' : 'Please enter a message (at least 8 characters).';
  const msgContactOk = isGu ? 'આભાર! તમારો સંદેશ સફળતાપૂર્વક મોકલવામાં આવ્યો છે.' : isHi ? 'धन्यवाद! आपका संदेश सफलतापूर्वक भेज दिया गया है।' : 'Thank you! Your inquiry has been received.';
  const msgOrderOk = isGu ? 'ઓર્ડર સફળતાપૂર્વક કન્ફર્મ થઈ ગયો! ધન્યવાદ.' : isHi ? 'ऑर्डर सफलतापूर्वक कन्फर्म हो गया! धन्यवाद।' : 'Order confirmed successfully! Thank you.';
  const msgCheckoutErr = isGu ? 'કૃપા કરીને નામ અને સરનામું બંને ભરો.' : isHi ? 'कृपया नाम और पता दोनों भरें।' : 'Please enter both your name and delivery details.';
  const msgNoMatch = isGu ? 'કોઈ મેચિંગ આઇટમ મળી નથી.' : isHi ? 'कोई मिलान आइटम नहीं मिला।' : 'No items match your search.';
  const msgAdded = isGu ? 'કાર્ટમાં ઉમેરાયું:' : isHi ? 'कार्ट में जोड़ा गया:' : 'Added to cart:';
  const msgShowing = isGu ? 'આઇટમ્સ બતાવી રહ્યા છીએ' : isHi ? 'आइटम दिखाए जा रहे हैं' : 'Showing items';

  const appJs = `// Modular Client-Side App Logic with Safe Sandbox Storage
(function() {
  const memoryFallback = {};
  function safeGet(key, fallback) {
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? JSON.parse(val) : fallback;
    } catch (e) {
      return Object.prototype.hasOwnProperty.call(memoryFallback, key) ? memoryFallback[key] : fallback;
    }
  }
  function safeSet(key, val) {
    memoryFallback[key] = val;
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // Sandbox fallback active
    }
  }

  const STORAGE_CART_KEY = 'zenvora_site_cart';
  const STORAGE_FAV_KEY = 'zenvora_site_favs';

  const state = {
    cart: safeGet(STORAGE_CART_KEY, []),
    favorites: safeGet(STORAGE_FAV_KEY, []),
    filter: 'all',
    searchQuery: '',
    items: ${JSON.stringify(info.items)}
  };

  let toastTimer = null;
  function showToast(text) {
    const el = document.getElementById('siteToast');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() {
      el.classList.add('hidden');
    }, 2400);
  }

  function renderCatalog() {
    const container = document.getElementById('catalogGrid');
    const countEl = document.getElementById('catalogResultCount');
    if (!container) return;

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.items.filter(function(item) {
      const matchesFilter = state.filter === 'all' || item.category === state.filter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().indexOf(q) !== -1 ||
        item.description.toLowerCase().indexOf(q) !== -1 ||
        item.categoryLabel.toLowerCase().indexOf(q) !== -1;
      return matchesFilter && matchesSearch;
    });

    if (countEl) {
      countEl.textContent = ${JSON.stringify(msgShowing)} + ': ' + filtered.length + ' / ' + state.items.length;
    }

    if (filtered.length === 0) {
      container.innerHTML = '<div class="col-span-full py-12 text-center text-slate-400 text-sm bg-slate-900/50 rounded-2xl border border-slate-800">' + ${JSON.stringify(msgNoMatch)} + '</div>';
      return;
    }

    container.innerHTML = filtered.map(function(item) {
      const isFav = state.favorites.indexOf(item.id) !== -1;
      return '<article class="bg-slate-900 border border-slate-800 hover:border-cyan-500/40 rounded-2xl p-5 flex flex-col justify-between transition-all">' +
        '<div>' +
          '<div class="flex items-center justify-between gap-2 mb-3">' +
            '<span class="px-2.5 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">' + item.categoryLabel + '</span>' +
            '<button type="button" onclick="toggleFavorite(' + item.id + ')" class="text-sm px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-rose-400/50 transition" title="Favorite">' + (isFav ? '❤️' : '🤍') + '</button>' +
          '</div>' +
          '<h3 class="text-base font-bold text-white mb-1.5">' + item.title + '</h3>' +
          '<p class="text-xs text-slate-400 mb-4 leading-relaxed">' + item.description + '</p>' +
        '</div>' +
        '<div class="flex items-center justify-between border-t border-slate-800 pt-3.5 mt-2">' +
          '<div>' +
            '<div class="text-base font-black text-white font-mono">₹' + item.price + '</div>' +
            '<div class="text-[11px] text-amber-400 font-mono">★ ' + item.rating + '</div>' +
          '</div>' +
          '<button type="button" onclick="addToCart(' + item.id + ')" class="px-3.5 py-2 text-xs font-bold text-slate-950 bg-cyan-400 rounded-xl hover:bg-cyan-300 active:scale-95 transition">' +
            ${JSON.stringify(tAddBtn)} +
          '</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  window.toggleFavorite = function(id) {
    const idx = state.favorites.indexOf(id);
    if (idx === -1) state.favorites.push(id);
    else state.favorites.splice(idx, 1);
    safeSet(STORAGE_FAV_KEY, state.favorites);
    renderCatalog();
  };

  window.addToCart = function(id) {
    const item = state.items.find(function(i) { return i.id === id; });
    if (!item) return;
    const existing = state.cart.find(function(c) { return c.id === id; });
    if (existing) existing.qty += 1;
    else state.cart.push({ id: item.id, title: item.title, price: item.price, qty: 1 });
    safeSet(STORAGE_CART_KEY, state.cart);
    updateCartUI();
    showToast(${JSON.stringify(msgAdded)} + ' ' + item.title);
  };

  window.changeCartQty = function(id, delta) {
    const idx = state.cart.findIndex(function(c) { return c.id === id; });
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
    safeSet(STORAGE_CART_KEY, state.cart);
    updateCartUI();
  };

  function updateCartUI() {
    const countBadge = document.getElementById('cartCount');
    const totalCount = state.cart.reduce(function(sum, c) { return sum + (c.qty || 1); }, 0);
    if (countBadge) countBadge.textContent = String(totalCount);

    const list = document.getElementById('cartItemsList');
    const warn = document.getElementById('cartEmptyWarning');
    if (warn) warn.classList.add('hidden');

    if (list) {
      if (state.cart.length === 0) {
        list.innerHTML = '<div class="text-center text-xs text-slate-400 py-10 bg-slate-950/60 rounded-xl border border-slate-800">' + ${JSON.stringify(tEmptyCart)} + '</div>';
      } else {
        list.innerHTML = state.cart.map(function(item) {
          return '<div class="flex items-center justify-between gap-2 p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs">' +
            '<div class="min-w-0">' +
              '<div class="font-semibold text-white truncate">' + item.title + '</div>' +
              '<div class="text-cyan-400 font-mono mt-0.5">₹' + (item.price * (item.qty || 1)) + '</div>' +
            '</div>' +
            '<div class="flex items-center gap-1.5 shrink-0">' +
              '<button type="button" onclick="changeCartQty(' + item.id + ', -1)" class="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold">-</button>' +
              '<span class="w-5 text-center font-mono">' + (item.qty || 1) + '</span>' +
              '<button type="button" onclick="changeCartQty(' + item.id + ', 1)" class="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold">+</button>' +
            '</div>' +
          '</div>';
        }).join('');
      }
    }

    const totalEl = document.getElementById('cartTotal');
    if (totalEl) {
      const total = state.cart.reduce(function(sum, item) { return sum + item.price * (item.qty || 1); }, 0);
      totalEl.textContent = '₹' + total;
    }
  }

  // Mobile Nav Menu Toggle
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileMenuDrawer = document.getElementById('mobileMenuDrawer');
  if (mobileMenuBtn && mobileMenuDrawer) {
    mobileMenuBtn.addEventListener('click', function() {
      mobileMenuDrawer.classList.toggle('hidden');
    });
    document.querySelectorAll('.mobile-nav-link').forEach(function(link) {
      link.addEventListener('click', function() {
        mobileMenuDrawer.classList.add('hidden');
      });
    });
  }

  // FAQ Accordion Logic
  document.querySelectorAll('.faq-trigger').forEach(function(btn) {
    btn.addEventListener('click', function() {
      const parent = btn.closest('.faq-item');
      if (!parent) return;
      const content = parent.querySelector('.faq-content');
      const icon = parent.querySelector('.faq-icon');
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      if (content) content.classList.toggle('hidden', expanded);
      if (icon) icon.textContent = expanded ? '+' : '−';
    });
  });

  // Cart Drawer Toggle
  const cartDrawer = document.getElementById('cartDrawer');
  const cartBtn = document.getElementById('cartBtn');
  const closeCartBtn = document.getElementById('closeCartBtn');
  if (cartBtn && cartDrawer) {
    cartBtn.addEventListener('click', function() {
      cartDrawer.classList.remove('translate-x-full');
    });
  }
  if (closeCartBtn && cartDrawer) {
    closeCartBtn.addEventListener('click', function() {
      cartDrawer.classList.add('translate-x-full');
    });
  }

  // Search Input
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', function(e) {
      state.searchQuery = e.target.value || '';
      renderCatalog();
    });
  }

  // Category Filter Tabs
  document.querySelectorAll('.filter-tab').forEach(function(tab) {
    tab.addEventListener('click', function() {
      document.querySelectorAll('.filter-tab').forEach(function(t) {
        t.className = 'filter-tab px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white transition-colors whitespace-nowrap';
      });
      tab.className = 'filter-tab px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-cyan-400 text-slate-950 transition-colors whitespace-nowrap';
      state.filter = tab.getAttribute('data-category') || 'all';
      renderCatalog();
    });
  });

  // Contact Form with Live Client-Side Validation (No blocking alert)
  const contactForm = document.getElementById('contactForm');
  if (contactForm) {
    contactForm.addEventListener('submit', function(e) {
      e.preventDefault();
      const nameInput = document.getElementById('contactName');
      const emailInput = document.getElementById('contactEmail');
      const msgInput = document.getElementById('contactMessage');
      const errName = document.getElementById('errContactName');
      const errEmail = document.getElementById('errContactEmail');
      const errMsg = document.getElementById('errContactMessage');
      const okBanner = document.getElementById('contactSuccessBanner');

      const nameVal = (nameInput && nameInput.value ? nameInput.value : '').trim();
      const emailVal = (emailInput && emailInput.value ? emailInput.value : '').trim();
      const msgVal = (msgInput && msgInput.value ? msgInput.value : '').trim();

      let valid = true;
      if (errName) {
        if (nameVal.length < 2) {
          errName.textContent = ${JSON.stringify(msgInvalidName)};
          errName.classList.remove('hidden');
          valid = false;
        } else {
          errName.classList.add('hidden');
        }
      }
      if (errEmail) {
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(emailVal)) {
          errEmail.textContent = ${JSON.stringify(msgInvalidEmail)};
          errEmail.classList.remove('hidden');
          valid = false;
        } else {
          errEmail.classList.add('hidden');
        }
      }
      if (errMsg) {
        if (msgVal.length < 8) {
          errMsg.textContent = ${JSON.stringify(msgInvalidMsg)};
          errMsg.classList.remove('hidden');
          valid = false;
        } else {
          errMsg.classList.add('hidden');
        }
      }
      if (!valid) {
        if (okBanner) okBanner.classList.add('hidden');
        return;
      }

      if (okBanner) {
        okBanner.textContent = ${JSON.stringify(msgContactOk)};
        okBanner.classList.remove('hidden');
      }
      showToast(${JSON.stringify(msgContactOk)});
      contactForm.reset();
    });
  }

  // Checkout Flow
  const checkoutModal = document.getElementById('checkoutModal');
  const closeCheckoutModal = document.getElementById('closeCheckoutModal');
  const checkoutSummary = document.getElementById('checkoutSummary');
  const checkoutForm = document.getElementById('checkoutForm');
  const checkoutBtn = document.getElementById('checkoutBtn');

  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', function() {
      const warn = document.getElementById('cartEmptyWarning');
      if (state.cart.length === 0) {
        if (warn) {
          warn.textContent = ${JSON.stringify(tEmptyCart)};
          warn.classList.remove('hidden');
        }
        return;
      }
      const total = state.cart.reduce(function(sum, item) { return sum + item.price * (item.qty || 1); }, 0);
      if (checkoutSummary) {
        checkoutSummary.innerHTML = state.cart.map(function(i) {
          return '<div class="flex justify-between"><span>' + i.title + ' × ' + (i.qty || 1) + '</span><span class="font-mono text-cyan-400">₹' + (i.price * (i.qty || 1)) + '</span></div>';
        }).join('') + '<div class="border-t border-slate-800 pt-2 mt-1 flex justify-between font-bold text-white"><span>' + ${JSON.stringify(tTotalLabel)} + '</span><span class="text-cyan-400 font-mono">₹' + total + '</span></div>';
      }
      const okMsg = document.getElementById('checkoutSuccessMsg');
      const errMsg = document.getElementById('checkoutErrorMsg');
      if (okMsg) okMsg.classList.add('hidden');
      if (errMsg) errMsg.classList.add('hidden');
      if (checkoutModal) {
        checkoutModal.classList.remove('hidden');
        checkoutModal.classList.add('flex');
      }
      if (cartDrawer) cartDrawer.classList.add('translate-x-full');
    });
  }

  if (closeCheckoutModal && checkoutModal) {
    closeCheckoutModal.addEventListener('click', function() {
      checkoutModal.classList.remove('flex');
      checkoutModal.classList.add('hidden');
    });
  }

  if (checkoutForm) {
    checkoutForm.addEventListener('submit', function(e) {
      e.preventDefault();
      const custName = (document.getElementById('customerName')?.value || '').trim();
      const custAddr = (document.getElementById('customerAddress')?.value || '').trim();
      const errMsg = document.getElementById('checkoutErrorMsg');
      const okMsg = document.getElementById('checkoutSuccessMsg');

      if (custName.length < 2 || custAddr.length < 4) {
        if (errMsg) {
          errMsg.textContent = ${JSON.stringify(msgCheckoutErr)};
          errMsg.classList.remove('hidden');
        }
        return;
      }
      if (errMsg) errMsg.classList.add('hidden');
      if (okMsg) {
        okMsg.textContent = ${JSON.stringify(msgOrderOk)};
        okMsg.classList.remove('hidden');
      }
      state.cart = [];
      safeSet(STORAGE_CART_KEY, state.cart);
      updateCartUI();
      showToast(${JSON.stringify(msgOrderOk)});
      setTimeout(function() {
        if (checkoutModal) {
          checkoutModal.classList.remove('flex');
          checkoutModal.classList.add('hidden');
        }
        checkoutForm.reset();
      }, 1100);
    });
  }

  // Initial Render
  renderCatalog();
  updateCartUI();
})();
`;

  const readmeMd = `# ${brandTitle}

Prompt: "${prompt}"

## Features
- Responsive HTML5 & Tailwind CSS layout with sticky 3-zone navbar and mobile menu drawer
- Domain-tailored Hero, Proof Metrics, and Numbered Bento Capabilities grid
- Interactive Catalog with Live Search, Category Filter Tabs, Favorites, and Sliding Cart Drawer
- Interactive FAQ Accordion & Contact Form with live client-side validation
- Safe storage & sandbox-compatible inline notifications (zero blocking alerts)

## Usage
Open \`index.html\` in any modern browser or deploy to Vercel, Netlify, GitHub Pages, or Replit.
`;

  const replitConfig = `run = "npx serve ."
entrypoint = "index.html"
[nix]
channel = "stable-24_05"
`;

  const n8nWorkflow = JSON.stringify({
    name: `${brandTitle} Contact Automation`,
    nodes: [
      {
        parameters: {
          httpMethod: "POST",
          path: "contact-form",
          responseMode: "lastNode",
          options: {}
        },
        id: "webhook-trigger",
        name: "Webhook Contact Form",
        type: "n8n-nodes-base.webhook",
        typeVersion: 1,
        position: [250, 300]
      },
      {
        parameters: {
          jsCode: "const data = $input.all()[0].json.body || $input.all()[0].json;\nreturn [{\n  json: {\n    status: 'success',\n    receivedAt: new Date().toISOString(),\n    leadName: data.name || 'Visitor',\n    leadEmail: data.email || 'N/A',\n    message: data.message || 'No message'\n  }\n}];"
        },
        id: "process-lead",
        name: "Process Lead",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [480, 300]
      },
      {
        parameters: {
          respondWith: "json",
          responseBody: "={\n  \"ok\": true,\n  \"message\": \"Submission received and recorded successfully!\"\n}"
        },
        id: "respond-webhook",
        name: "Respond to Webhook",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1,
        position: [700, 300]
      }
    ],
    connections: {
      "Webhook Contact Form": {
        main: [[{ node: "Process Lead", type: "main", index: 0 }]]
      },
      "Process Lead": {
        main: [[{ node: "Respond to Webhook", type: "main", index: 0 }]]
      }
    }
  }, null, 2);

  return {
    'index.html': indexHtml,
    'styles.css': stylesCss,
    'app.js': appJs,
    '.replit': replitConfig,
    'n8n-workflow.json': n8nWorkflow,
    'README.md': readmeMd,
  };
}

/**
 * Deterministic Android App Project Templates (Kotlin + Jetpack Compose)
 */
export function buildDeterministicAndroid(
  name: string,
  domain: string,
  language: LanguageCode,
  prompt: string
): Record<string, string> {
  const isGu = language === 'gu';
  const isHi = language === 'hi';
  const appTitle = name || (isGu ? 'ઝેનવોરા એપ' : isHi ? 'ज़ेनवोरा ऐप' : 'Zenvora App');
  const packageName = 'com.zenvora.app';

  const rootBuildGradle = `// Top-level build file where you can add configuration options common to all sub-projects/modules.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}
`;

  const appBuildGradle = `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "${packageName}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${packageName}"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions {
        jvmTarget = "11"
    }
    buildFeatures {
        compose = true
    }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.navigation.compose)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.ui.test.junit4)
    debugImplementation(libs.androidx.ui.tooling)
    debugImplementation(libs.androidx.ui.test.manifest)
}
`;

  const androidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <application
        android:allowBackup="true"
        android:dataExtractionRules="@xml/data_extraction_rules"
        android:fullBackupContent="@xml/backup_rules"
        android:icon="@mipmap/ic_launcher"
        android:label="${appTitle}"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.ZenvoraApp"
        tools:targetApi="31">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:label="${appTitle}"
            android:theme="@style/Theme.ZenvoraApp">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>

</manifest>
`;

  const mainActivity = `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import ${packageName}.ui.theme.ZenvoraAppTheme

data class AppItem(val id: Int, val title: String, val category: String, val price: String)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            ZenvoraAppTheme {
                MainAppNavigation()
            }
        }
    }
}

@Composable
fun MainAppNavigation() {
    val navController = rememberNavController()
    val cartItems = remember { mutableStateListOf<AppItem>() }
    val customItems = remember { mutableStateListOf<AppItem>() }

    val sampleItems = remember {
        listOf(
            AppItem(1, "${isGu ? 'પ્રીમિયમ આઇટમ ૧' : isHi ? 'प्रीमियम आइटम १' : 'Enterprise Core'}", "Featured", "₹999"),
            AppItem(2, "${isGu ? 'પ્રો મોડ્યુલ ૨' : isHi ? 'प्रो मॉड्यूल २' : 'Pro Accelerator'}", "New", "₹1499"),
            AppItem(3, "${isGu ? 'ક્લાઉડ સ્કેલ ૩' : isHi ? 'क्लाउड स्केल ३' : 'Cloud Sync'}", "Featured", "₹1999")
        )
    }

    val allItems = sampleItems + customItems

    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = false,
                    onClick = { navController.navigate("home") },
                    icon = { Icon(Icons.Default.Home, contentDescription = "Home") },
                    label = { Text("${isGu ? 'મુખ્ય' : isHi ? 'होम' : 'Home'}") }
                )
                NavigationBarItem(
                    selected = false,
                    onClick = { navController.navigate("form") },
                    icon = { Icon(Icons.Default.Add, contentDescription = "Add Form") },
                    label = { Text("${isGu ? 'ફોર્મ' : isHi ? 'फॉर्म' : 'Add Item'}") }
                )
                NavigationBarItem(
                    selected = false,
                    onClick = { navController.navigate("cart") },
                    icon = { Icon(Icons.Default.ShoppingCart, contentDescription = "Cart") },
                    label = { Text("${isGu ? 'કાર્ટ' : isHi ? 'कार्ट' : 'Cart'} (\${cartItems.size})") }
                )
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = "home",
            modifier = Modifier.padding(innerPadding)
        ) {
            composable("home") {
                HomeScreen(allItems, onAddToCart = { item -> cartItems.add(item) })
            }
            composable("form") {
                FormScreen(onSubmit = { title, cat, price ->
                    customItems.add(AppItem(allItems.size + 1, title, cat, "₹\$price"))
                    navController.navigate("home")
                })
            }
            composable("cart") {
                CartScreen(cartItems, onRemoveFromCart = { item -> cartItems.remove(item) })
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(items: List<AppItem>, onAddToCart: (AppItem) -> Unit) {
    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text(
            text = "${appTitle} - ${isGu ? 'કેટલોગ' : isHi ? 'कैटलॉग' : 'Catalog'}",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(12.dp))
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(items) { item ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(text = item.title, fontWeight = FontWeight.SemiBold)
                            Text(text = item.category, style = MaterialTheme.typography.bodySmall, color = Color.Gray)
                            Text(text = item.price, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        }
                        Button(onClick = { onAddToCart(item) }) {
                            Text("${isGu ? 'ઉમેરો' : isHi ? 'जोड़ें' : 'Add'}")
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FormScreen(onSubmit: (String, String, String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text = "${isGu ? 'નવી આઇટમ ઉમેરો' : isHi ? 'नई आइटम जोड़ें' : 'Add New Item Form'}",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        OutlinedTextField(
            value = title,
            onValueChange = { title = it },
            label = { Text("${isGu ? 'આઇટમ નામ' : isHi ? 'आइटम नाम' : 'Item Name'}") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = category,
            onValueChange = { category = it },
            label = { Text("${isGu ? 'કેટેગરી' : isHi ? 'श्रेणी' : 'Category'}") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = price,
            onValueChange = { price = it },
            label = { Text("${isGu ? 'કિંમત' : isHi ? 'कीमत' : 'Price'}") },
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            onClick = { if (title.isNotBlank()) onSubmit(title, category.ifBlank { "General" }, price.ifBlank { "499" }) },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("${isGu ? 'સેવ કરો' : isHi ? 'सहेजें' : 'Save & Submit'}")
        }
    }
}

@Composable
fun CartScreen(cartItems: List<AppItem>, onRemoveFromCart: (AppItem) -> Unit) {
    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text(
            text = "${isGu ? 'શોપિંગ કાર્ટ' : isHi ? 'शॉपिंग कार्ट' : 'Shopping Cart'}",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(12.dp))
        if (cartItems.isEmpty()) {
            Text(text = "${isGu ? 'કાર્ટ ખાલી છે' : isHi ? 'कार्ट खाली है' : 'Cart is empty'}", color = Color.Gray)
        } else {
            LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(cartItems) { item ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(text = item.title, fontWeight = FontWeight.Medium)
                                Text(text = item.price, color = MaterialTheme.colorScheme.primary)
                            }
                            TextButton(onClick = { onRemoveFromCart(item) }) {
                                Text("${isGu ? 'કાઢી નાખો' : isHi ? 'हटाएं' : 'Remove'}", color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }
}
`;


  const themeColor = `package ${packageName}.ui.theme

import androidx.compose.ui.graphics.Color

val Purple80 = Color(0xFFD0BCFF)
val PurpleGrey80 = Color(0xFFCCC2DC)
val Pink80 = Color(0xFFEFB8C8)

val Purple40 = Color(0xFF6650a4)
val PurpleGrey40 = Color(0xFF625b71)
val Pink40 = Color(0xFF7D5260)
val DarkCyan = Color(0xFF00E5FF)
val DeepNavy = Color(0xFF0A0F1D)
`;

  const themeTheme = `package ${packageName}.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable

private val DarkColorScheme = darkColorScheme(
    primary = Purple80,
    secondary = PurpleGrey80,
    tertiary = Pink80
)

private val LightColorScheme = lightColorScheme(
    primary = Purple40,
    secondary = PurpleGrey40,
    tertiary = Pink40
)

@Composable
fun ZenvoraAppTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        content = content
    )
}
`;

  const readmeMd = `# ${appTitle} (Android Project)

Created with ZENVORA AI Universal App Builder.

## Stack
- Kotlin 1.9+ & Jetpack Compose
- Material 3 Design
- State-managed UI with Navigation & Cart counter

## Honest Notice on Compilation
This archive contains the full production Kotlin and Gradle source files for the Android project.
To build an APK:
1. Extract this ZIP file.
2. Open the directory in **Android Studio Hedgehog / Ladybug** or newer.
3. Allow Gradle to sync.
4. Run:
   \`\`\`bash
   ./gradlew assembleDebug
   \`\`\`
   The resulting APK will be generated at \`app/build/outputs/apk/debug/app-debug.apk\`.
`;

  const manifestJson = JSON.stringify({
    name: appTitle,
    short_name: appTitle.slice(0, 12),
    start_url: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#00E5FF",
    icons: [
      {
        src: "icon-512.png",
        sizes: "512x512",
        type: "image/png"
      }
    ]
  }, null, 2);

  const swJs = `self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open('zenvora-pwa-v1').then((cache) => {
      return cache.addAll(['/', '/index.html', '/manifest.json']);
    })
  );
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((response) => response || fetch(e.request))
  );
});`;

  const githubWorkflowYml = `name: Build Android APK
on:
  push:
    branches: [ main, master ]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v3
      - name: Build APK with Gradle
        run: ./gradlew assembleDebug
      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: app-debug
          path: app/build/outputs/apk/debug/app-debug.apk`;

  const replitConfig = `run = "bash -c 'echo Android Jetpack Compose Project Ready: Use Android Studio or ./gradlew assembleDebug to compile APK.'"
entrypoint = "build.gradle.kts"
[nix]
channel = "stable-24_05"
`;

  const n8nWorkflow = JSON.stringify({
    name: `${appTitle} Event Pipeline`,
    nodes: [
      {
        parameters: {
          httpMethod: "POST",
          path: "android-event",
          responseMode: "lastNode",
          options: {}
        },
        id: "webhook-trigger",
        name: "Android App Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 1,
        position: [250, 300]
      },
      {
        parameters: {
          jsCode: "const event = $input.all()[0].json.body || $input.all()[0].json;\nreturn [{\n  json: {\n    status: 'processed',\n    timestamp: new Date().toISOString(),\n    appId: 'com.zenvora.app',\n    event: event.type || 'app_opened'\n  }\n}];"
        },
        id: "process-event",
        name: "Process Android Event",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [480, 300]
      },
      {
        parameters: {
          respondWith: "json",
          responseBody: "={\n  \"ok\": true,\n  \"status\": \"acknowledged\"\n}"
        },
        id: "respond-webhook",
        name: "Respond to Webhook",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1,
        position: [700, 300]
      }
    ],
    connections: {
      "Android App Webhook": {
        main: [[{ node: "Process Android Event", type: "main", index: 0 }]]
      },
      "Process Android Event": {
        main: [[{ node: "Respond to Webhook", type: "main", index: 0 }]]
      }
    }
  }, null, 2);

  const info = deriveDomainContent(appTitle, domain, language, prompt);

  const tNavHome = isGu ? 'હોમ' : isHi ? 'होम' : 'Home';
  const tNavExplore = isGu ? 'એક્સપ્લોર' : isHi ? 'एक्सप्लोर' : 'Explore';
  const tNavSaved = isGu ? 'સેવ & ટાસ્ક' : isHi ? 'सेव और कार्य' : 'Saved';
  const tNavProfile = isGu ? 'પ્રોફાઇલ' : isHi ? 'प्रोफाइल' : 'Profile';
  const tMobileSearch = isGu ? 'આઇટમ અથવા કેટેગરી શોધો...' : isHi ? 'आइटम या श्रेणी खोजें...' : 'Search items or categories...';
  const tAddBtn = isGu ? '+ ઉમેરો' : isHi ? '+ जोड़ें' : '+ Add';
  const tQuickActions = isGu ? 'ઝડપી ક્રિયાઓ' : isHi ? 'त्वरित क्रियाएं' : 'Quick Actions';
  const tFeatured = isGu ? 'લોકપ્રિય વિકલ્પો' : isHi ? 'लोकप्रिय विकल्प' : 'Featured Highlights';
  const tAllLabel = isGu ? 'બધા' : isHi ? 'सभी' : 'All';
  const tNewItemBtn = isGu ? '+ નવી એન્ટ્રી' : isHi ? '+ नई प्रविष्टि' : '+ New Item';
  const tTitleLabel = isGu ? 'શીર્ષક' : isHi ? 'शीर्षक' : 'Title';
  const tPriceLabel = isGu ? 'કિંમત (₹)' : isHi ? 'कीमत (₹)' : 'Price (₹)';
  const tCategoryLabel = isGu ? 'કેટેગરી' : isHi ? 'श्रेणी' : 'Category';
  const tSaveItem = isGu ? 'એપમાં ઉમેરો' : isHi ? 'ऐप में जोड़ें' : 'Add to App';
  const tTasksHeading = isGu ? 'એક્ટિવિટી અને ટાસ્ક ચેકલિસ્ટ' : isHi ? 'एक्टिविटी और कार्य सूची' : 'Activity & Task Checklist';
  const tAddTaskPlaceholder = isGu ? 'નવું ટાસ્ક લખો...' : isHi ? 'नया कार्य लिखें...' : 'Add a quick task...';
  const tSavedHeading = isGu ? 'સાચવેલ આઇટમ્સ' : isHi ? 'सहेजे गए आइटम' : 'Saved Bookmarks';
  const tCartHeading = isGu ? 'કાર્ટ / ઓર્ડર સારાંશ' : isHi ? 'कार्ट / ऑर्डर सारांश' : 'Active Cart Summary';
  const tCheckoutBtn = isGu ? 'કન્ફર્મ કરો' : isHi ? 'कन्फर्म करें' : 'Confirm Request';
  const tEmptySaved = isGu ? 'કોઈ સાચવેલ આઇટમ નથી. હોમ કે એક્સપ્લોર પર ❤️ ટેપ કરો.' : isHi ? 'कोई सहेजा गया आइटम नहीं है। ❤️ पर टैप करें।' : 'No saved items yet. Tap ❤️ on any card to bookmark it.';
  const tEmptyCart = isGu ? 'કાર્ટ ખાલી છે. એક્સપ્લોરમાંથી ઉમેરો.' : isHi ? 'कार्ट खाली है। एक्सप्लोर से जोड़ें।' : 'Queue is empty. Tap + Add on any item.';
  const tProfileName = isGu ? 'ઝેનવોરા યુઝર' : isHi ? 'ज़ेनवोरा यूज़र' : 'Zenvora Member';
  const tProfileRole = isGu ? 'મોબાઇલ એપ • APK & PWA રેડી' : isHi ? 'मोबाइल ऐप • APK और PWA तैयार' : 'Mobile Workspace • APK & PWA Ready';

  const catOptionsHtml = info.categories
    .map((c) => `<option value="${escapeHtml(c.label)}">${escapeHtml(c.label)}</option>`)
    .join('\n                  ');

  const quickActionsHtml = [
    ...info.quickActions.map(
      (qa) => `
            <button type="button" onclick="switchScreen('${qa.screen}')" class="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/60 text-left transition active:scale-95">
              <div class="text-lg mb-1">${qa.icon}</div>
              <div class="text-xs font-bold text-white truncate">${escapeHtml(qa.label)}</div>
            </button>`
    ),
  ].join('');

  const mobileHtml = `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <meta name="generator" content="Zenvora Jetpack Compose Mobile UI">
  <title>${escapeHtml(appTitle)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="styles.css">
  <link rel="manifest" href="manifest.json">
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen flex items-center justify-center p-0 sm:p-4 font-sans">
  <!-- Mobile App Shell -->
  <div id="mobileShell" class="w-full max-w-[420px] h-[100dvh] sm:h-[740px] bg-slate-950 sm:border-2 sm:border-slate-800 sm:rounded-[2.2rem] shadow-2xl flex flex-col overflow-hidden relative">
    <!-- Status Bar -->
    <div class="px-5 py-2 bg-slate-900/90 border-b border-slate-800/70 flex items-center justify-between text-[11px] font-mono text-slate-400 shrink-0">
      <span>10:30</span>
      <div class="w-16 h-1.5 bg-slate-700 rounded-full"></div>
      <div class="flex items-center gap-2">
        <span>5G</span>
        <span class="text-emerald-400">100%</span>
      </div>
    </div>

    <!-- Top Mobile App Bar -->
    <header class="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-slate-950 font-black text-sm shrink-0">
          ${escapeHtml(appTitle.slice(0, 1).toUpperCase())}
        </div>
        <div class="min-w-0">
          <h1 class="text-sm font-bold text-white truncate">${escapeHtml(appTitle)}</h1>
          <p id="screenSubtitle" class="text-[10px] text-cyan-400 font-medium">${tNavHome}</p>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" onclick="switchScreen('saved')" class="relative px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition">
          🛒 <span id="headerCartCount" class="font-mono font-bold text-cyan-400">0</span>
        </button>
        <button type="button" id="themeToggleBtn" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition" title="Theme">
          ✨
        </button>
      </div>
    </header>

    <!-- Multi-Screen Viewport -->
    <main class="flex-1 overflow-y-auto p-4 space-y-4 pb-20" id="appViewport">
      <!-- SCREEN 1: HOME -->
      <section data-screen="home" class="app-screen space-y-4">
        <div class="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/20 via-slate-900 to-blue-600/20 border border-cyan-500/30">
          <span class="text-[10px] font-mono uppercase tracking-wider text-cyan-300">${escapeHtml(info.eyebrow)}</span>
          <h2 class="text-lg font-extrabold text-white mt-1">${escapeHtml(appTitle)}</h2>
          <p class="text-xs text-slate-300 mt-1 line-clamp-2">${escapeHtml(info.heroSubtitle)}</p>
          <div class="grid grid-cols-3 gap-2 mt-4">
            <div class="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
              <div id="kpiTotalItems" class="text-base font-black text-white">6</div>
              <div class="text-[10px] text-slate-400">${tNavExplore}</div>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
              <div id="kpiSavedCount" class="text-base font-black text-rose-400">0</div>
              <div class="text-[10px] text-slate-400">${tNavSaved}</div>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
              <div id="kpiCartCount" class="text-base font-black text-cyan-400">0</div>
              <div class="text-[10px] text-slate-400">Cart</div>
            </div>
          </div>
        </div>

        <div>
          <h3 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">${tQuickActions}</h3>
          <div class="grid grid-cols-2 gap-2.5">
            ${quickActionsHtml}
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-2">
            <h3 class="text-xs font-bold text-slate-400 uppercase tracking-wider">${tFeatured}</h3>
            <button type="button" onclick="switchScreen('explore')" class="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300">${tNavExplore} →</button>
          </div>
          <div id="homeFeaturedList" class="space-y-2.5"></div>
        </div>
      </section>

      <!-- SCREEN 2: EXPLORE & TOOLS -->
      <section data-screen="explore" class="app-screen hidden space-y-3">
        <div class="flex items-center gap-2">
          <input id="mobileSearchInput" type="text" placeholder="${tMobileSearch}" class="flex-1 px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" />
          <button type="button" id="toggleCreateDrawerBtn" class="px-3 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-[11px] shrink-0 active:scale-95 transition">
            ${tNewItemBtn}
          </button>
        </div>

        <!-- Inline Add Item Panel -->
        <div id="inlineCreateBox" class="hidden p-3.5 rounded-2xl bg-slate-900 border border-cyan-500/40 space-y-2.5">
          <form id="createItemForm" class="space-y-2.5">
            <div>
              <label class="block text-[10px] text-slate-400 mb-1">${tTitleLabel}</label>
              <input id="newItemTitle" type="text" required class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-400" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[10px] text-slate-400 mb-1">${tPriceLabel}</label>
                <input id="newItemPrice" type="number" min="1" value="499" required class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-400" />
              </div>
              <div>
                <label class="block text-[10px] text-slate-400 mb-1">${tCategoryLabel}</label>
                <select id="newItemCategory" class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-400">
                  ${catOptionsHtml}
                </select>
              </div>
            </div>
            <button type="submit" class="w-full py-2 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold rounded-xl text-xs transition active:scale-95">
              ${tSaveItem}
            </button>
          </form>
        </div>

        <div id="categoryChips" class="flex items-center gap-2 overflow-x-auto pb-1 text-xs"></div>
        <div id="exploreCatalogList" class="space-y-2.5"></div>
      </section>

      <!-- SCREEN 3: SAVED & ACTIVITY -->
      <section data-screen="saved" class="app-screen hidden space-y-4">
        <!-- Interactive Tasks / Activity Checklist -->
        <div class="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <h3 class="text-xs font-bold text-white uppercase tracking-wider">${tTasksHeading}</h3>
          <form id="mobileTaskForm" class="flex items-center gap-2">
            <input id="newTaskInput" type="text" placeholder="${tAddTaskPlaceholder}" class="flex-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" />
            <button type="submit" class="px-3 py-2 bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shrink-0">+</button>
          </form>
          <div id="taskChecklist" class="space-y-2"></div>
        </div>

        <!-- Bookmarks Section -->
        <div class="space-y-2">
          <h3 class="text-xs font-bold text-slate-400 uppercase tracking-wider">${tSavedHeading}</h3>
          <div id="savedBookmarksList" class="space-y-2"></div>
        </div>

        <!-- Cart / Request Queue Section -->
        <div class="space-y-2.5">
          <h3 class="text-xs font-bold text-slate-400 uppercase tracking-wider">${tCartHeading}</h3>
          <div id="cartItemsContainer" class="space-y-2"></div>
          <div class="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div class="flex items-center justify-between text-xs">
              <span class="text-slate-400">Total</span>
              <span id="mobileCartTotal" class="text-base font-black text-cyan-400 font-mono">₹0</span>
            </div>
            <button type="button" id="mobileCheckoutBtn" class="w-full py-2.5 bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black rounded-xl text-xs uppercase tracking-wider active:scale-95 transition">
              ${tCheckoutBtn}
            </button>
          </div>
        </div>
      </section>

      <!-- SCREEN 4: PROFILE & SETTINGS -->
      <section data-screen="profile" class="app-screen hidden space-y-4">
        <div class="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
          <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 font-black text-lg flex items-center justify-center shrink-0">
            ${escapeHtml(appTitle.slice(0, 1).toUpperCase())}
          </div>
          <div class="min-w-0">
            <div class="text-sm font-bold text-white truncate">${tProfileName}</div>
            <div class="text-[11px] text-cyan-400 truncate">${tProfileRole}</div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
            <div id="profSavedStat" class="text-base font-black text-white">0</div>
            <div class="text-[10px] text-slate-400">${tNavSaved}</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
            <div id="profTasksDoneStat" class="text-base font-black text-emerald-400">0</div>
            <div class="text-[10px] text-slate-400">Tasks Done</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
            <div id="profOrdersStat" class="text-base font-black text-cyan-400">0</div>
            <div class="text-[10px] text-slate-400">Orders</div>
          </div>
        </div>

        <div class="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
          <div class="flex items-center justify-between">
            <span class="text-slate-200 font-medium">${isGu ? 'ઇન્સ્ટન્ટ એલર્ટ નોટિફિકેશન' : isHi ? 'इंस्टेंट अलर्ट नोटिफिकेशन' : 'Push Notifications'}</span>
            <button type="button" id="prefNotifyBtn" class="px-3 py-1 rounded-full bg-cyan-400 text-slate-950 font-bold text-[10px]">ON</button>
          </div>
          <div class="flex items-center justify-between border-t border-slate-800 pt-3">
            <span class="text-slate-200 font-medium">${isGu ? 'ઓફલાઇન લોકલ સિંક' : isHi ? 'ऑफलाइन लोकल सिंक' : 'Offline Cache Sync'}</span>
            <button type="button" id="prefSyncBtn" class="px-3 py-1 rounded-full bg-emerald-400 text-slate-950 font-bold text-[10px]">ACTIVE</button>
          </div>
          <div class="flex items-center justify-between border-t border-slate-800 pt-3">
            <span class="text-slate-200 font-medium">${isGu ? 'એપ ડેટા રીસેટ કરો' : isHi ? 'ऐप डेटा रीसेट करें' : 'Reset Local Demo State'}</span>
            <button type="button" id="resetMobileDataBtn" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 font-semibold text-[10px]">Reset</button>
          </div>
        </div>

        <div class="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] text-cyan-200 leading-relaxed">
          ${isGu ? 'આ મોબાઇલ એપ Android APK (Jetpack Compose) અને PWA ZIP તરીકે ડાઉનલોડ કરવા માટે સંપૂર્ણ તૈયાર છે.' : isHi ? 'यह मोबाइल ऐप Android APK (Jetpack Compose) और PWA ZIP के रूप में डाउनलोड के लिए तैयार है।' : 'Ready for Android APK build (Jetpack Compose) and PWA ZIP export via ZENVORA Builder.'}
        </div>
      </section>
    </main>

    <!-- Toast Notification -->
    <div id="mobileToast" class="hidden absolute bottom-20 left-4 right-4 px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold text-center shadow-xl z-20"></div>

    <!-- Bottom Tab Navigation Bar -->
    <nav class="px-2 py-2 bg-slate-900/95 border-t border-slate-800 grid grid-cols-4 gap-1 shrink-0 backdrop-blur">
      <button type="button" onclick="switchScreen('home')" data-tab="home" class="nav-tab active flex flex-col items-center py-1 rounded-xl text-cyan-400 transition">
        <span class="text-base">🏠</span>
        <span class="text-[10px] font-semibold">${tNavHome}</span>
      </button>
      <button type="button" onclick="switchScreen('explore')" data-tab="explore" class="nav-tab flex flex-col items-center py-1 rounded-xl text-slate-400 transition">
        <span class="text-base">🧭</span>
        <span class="text-[10px] font-semibold">${tNavExplore}</span>
      </button>
      <button type="button" onclick="switchScreen('saved')" data-tab="saved" class="nav-tab relative flex flex-col items-center py-1 rounded-xl text-slate-400 transition">
        <span class="text-base">🔖</span>
        <span class="text-[10px] font-semibold">${tNavSaved}</span>
        <span id="navCartBadge" class="hidden absolute top-0.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black flex items-center justify-center">0</span>
      </button>
      <button type="button" onclick="switchScreen('profile')" data-tab="profile" class="nav-tab flex flex-col items-center py-1 rounded-xl text-slate-400 transition">
        <span class="text-base">👤</span>
        <span class="text-[10px] font-semibold">${tNavProfile}</span>
      </button>
    </nav>
  </div>

  <script src="app.js"></script>
</body>
</html>`;

  const mobileCss = `/* Multi-screen Mobile App Styling */
.app-screen {
  animation: fadeSlideIn 0.18s ease-out;
}
@keyframes fadeSlideIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
.nav-tab.active {
  background: rgba(6, 182, 212, 0.12);
}
`;

  const msgSavedToast = isGu ? 'સાચવેલ યાદી અપડેટ થઈ' : isHi ? 'सहेजी गई सूची अपडेट हुई' : 'Bookmarks updated';
  const msgTaskAdded = isGu ? 'નવું ટાસ્ક ઉમેરાયું' : isHi ? 'नया कार्य जोड़ा गया' : 'Task added';
  const msgOrderDone = isGu ? 'ઓર્ડર સફળતાપૂર્વક કન્ફર્મ થયો' : isHi ? 'ऑर्डर सफलतापूर्वक कन्फर्म हुआ' : 'Confirmed successfully';
  const msgItemCreated = isGu ? 'નવી આઇટમ ઉમેરાઈ:' : isHi ? 'नया आइटम जोड़ा गया:' : 'Added:';
  const msgResetDone = isGu ? 'ડેમો ડેટા રીસેટ થયો' : isHi ? 'डेमो डेटा रीसेट हुआ' : 'Demo state reset';
  const msgNoMatch = isGu ? 'કોઈ આઇટમ મળી નથી' : isHi ? 'कोई आइटम नहीं मिला' : 'No matching items';

  const mobileItems = info.items.map((item) => ({
    id: item.id,
    title: item.title,
    category: item.categoryLabel,
    price: item.price,
    tag: item.badge,
  }));

  const mobileCats = [tAllLabel, ...info.categories.map((c) => c.label)];

  const mobileJs = `// Multi-Screen Mobile App State & Safe Navigation Engine
(function() {
  const memoryFallback = {};
  function safeGet(key, fallback) {
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? JSON.parse(val) : fallback;
    } catch (e) {
      return Object.prototype.hasOwnProperty.call(memoryFallback, key) ? memoryFallback[key] : fallback;
    }
  }
  function safeSet(key, val) {
    memoryFallback[key] = val;
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // Sandbox fallback
    }
  }

  const STORAGE_KEY = 'zenvora_mobile_app_state_v2';
  const defaultItems = ${JSON.stringify(mobileItems)};
  const defaultTasks = ${JSON.stringify(info.tasks)};
  const categories = ${JSON.stringify(mobileCats)};
  const allCategoryLabel = ${JSON.stringify(tAllLabel)};

  const savedData = safeGet(STORAGE_KEY, null);
  const appState = {
    activeScreen: 'home',
    searchQuery: '',
    activeCategory: allCategoryLabel,
    items: (savedData && Array.isArray(savedData.items)) ? savedData.items : defaultItems.slice(),
    bookmarks: (savedData && Array.isArray(savedData.bookmarks)) ? savedData.bookmarks : [1],
    tasks: (savedData && Array.isArray(savedData.tasks)) ? savedData.tasks : defaultTasks.slice(),
    cart: (savedData && Array.isArray(savedData.cart)) ? savedData.cart : [],
    ordersCount: (savedData && typeof savedData.ordersCount === 'number') ? savedData.ordersCount : 1,
    notifyOn: (savedData && typeof savedData.notifyOn === 'boolean') ? savedData.notifyOn : true,
    accentMode: false
  };

  function persistState() {
    safeSet(STORAGE_KEY, {
      items: appState.items,
      bookmarks: appState.bookmarks,
      tasks: appState.tasks,
      cart: appState.cart,
      ordersCount: appState.ordersCount,
      notifyOn: appState.notifyOn
    });
  }

  const screenTitles = {
    home: ${JSON.stringify(tNavHome)},
    explore: ${JSON.stringify(tNavExplore)},
    saved: ${JSON.stringify(tNavSaved)},
    profile: ${JSON.stringify(tNavProfile)}
  };

  function showToast(msg) {
    const toast = document.getElementById('mobileToast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(function() {
      toast.classList.add('hidden');
    }, 2200);
  }

  window.switchScreen = function(screenName) {
    appState.activeScreen = screenName;
    document.querySelectorAll('.app-screen').forEach(function(el) {
      el.classList.toggle('hidden', el.getAttribute('data-screen') !== screenName);
    });
    document.querySelectorAll('.nav-tab').forEach(function(btn) {
      const isActive = btn.getAttribute('data-tab') === screenName;
      btn.classList.toggle('active', isActive);
      btn.classList.toggle('text-cyan-400', isActive);
      btn.classList.toggle('text-slate-400', !isActive);
    });
    const subtitle = document.getElementById('screenSubtitle');
    if (subtitle) subtitle.textContent = screenTitles[screenName] || screenName;
    renderAll();
  };

  window.toggleBookmark = function(id) {
    const idx = appState.bookmarks.indexOf(id);
    if (idx === -1) appState.bookmarks.push(id);
    else appState.bookmarks.splice(idx, 1);
    persistState();
    showToast(${JSON.stringify(msgSavedToast)});
    renderAll();
  };

  window.addToMobileCart = function(id) {
    const item = appState.items.find(function(i) { return i.id === id; });
    if (!item) return;
    const existing = appState.cart.find(function(c) { return c.id === id; });
    if (existing) existing.qty += 1;
    else appState.cart.push({ id: item.id, title: item.title, category: item.category, price: item.price, qty: 1 });
    persistState();
    showToast(item.title + ' +1');
    renderAll();
  };

  window.updateCartQty = function(id, delta) {
    const idx = appState.cart.findIndex(function(c) { return c.id === id; });
    if (idx === -1) return;
    appState.cart[idx].qty += delta;
    if (appState.cart[idx].qty <= 0) appState.cart.splice(idx, 1);
    persistState();
    renderAll();
  };

  window.setCategoryFilter = function(cat) {
    appState.activeCategory = cat;
    renderAll();
  };

  window.toggleTaskDone = function(id) {
    const task = appState.tasks.find(function(t) { return t.id === id; });
    if (!task) return;
    task.done = !task.done;
    persistState();
    renderAll();
  };

  window.deleteTask = function(id) {
    appState.tasks = appState.tasks.filter(function(t) { return t.id !== id; });
    persistState();
    renderAll();
  };

  function renderItemCard(item) {
    const isFav = appState.bookmarks.indexOf(item.id) !== -1;
    return '<div class="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2.5">' +
      '<div class="min-w-0">' +
        '<div class="flex items-center gap-1.5">' +
          '<span class="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono">' + item.tag + '</span>' +
          '<span class="text-[10px] text-slate-400 truncate">' + item.category + '</span>' +
        '</div>' +
        '<div class="text-xs font-bold text-white mt-1 truncate">' + item.title + '</div>' +
        '<div class="text-xs font-mono text-cyan-400 mt-0.5">₹' + item.price + '</div>' +
      '</div>' +
      '<div class="flex items-center gap-1.5 shrink-0">' +
        '<button type="button" onclick="toggleBookmark(' + item.id + ')" class="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-xs">' + (isFav ? '❤️' : '🤍') + '</button>' +
        '<button type="button" onclick="addToMobileCart(' + item.id + ')" class="px-2.5 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-[11px] active:scale-95 transition">' + ${JSON.stringify(tAddBtn)} + '</button>' +
      '</div>' +
    '</div>';
  }

  function renderAll() {
    const totalCount = appState.cart.reduce(function(sum, c) { return sum + c.qty; }, 0);
    const kpiItems = document.getElementById('kpiTotalItems');
    const kpiSaved = document.getElementById('kpiSavedCount');
    const kpiCart = document.getElementById('kpiCartCount');
    const headerCart = document.getElementById('headerCartCount');
    const navBadge = document.getElementById('navCartBadge');

    if (kpiItems) kpiItems.textContent = String(appState.items.length);
    if (kpiSaved) kpiSaved.textContent = String(appState.bookmarks.length);
    if (kpiCart) kpiCart.textContent = String(totalCount);
    if (headerCart) headerCart.textContent = String(totalCount);
    if (navBadge) {
      const badgeVal = totalCount + appState.bookmarks.length;
      navBadge.textContent = String(badgeVal);
      navBadge.classList.toggle('hidden', badgeVal === 0);
    }

    const homeList = document.getElementById('homeFeaturedList');
    if (homeList) {
      homeList.innerHTML = appState.items.slice(0, 3).map(renderItemCard).join('');
    }

    const chipsEl = document.getElementById('categoryChips');
    if (chipsEl) {
      chipsEl.innerHTML = categories.map(function(cat) {
        const active = appState.activeCategory === cat;
        return '<button type="button" onclick="setCategoryFilter(' + JSON.stringify(cat) + ')" class="px-3 py-1 rounded-full whitespace-nowrap font-semibold transition ' +
          (active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-800') + '">' + cat + '</button>';
      }).join('');
    }

    const exploreList = document.getElementById('exploreCatalogList');
    if (exploreList) {
      const q = appState.searchQuery.toLowerCase();
      const filtered = appState.items.filter(function(item) {
        const matchesCat = appState.activeCategory === allCategoryLabel || item.category === appState.activeCategory;
        const matchesSearch = !q || item.title.toLowerCase().indexOf(q) !== -1 || item.category.toLowerCase().indexOf(q) !== -1;
        return matchesCat && matchesSearch;
      });
      exploreList.innerHTML = filtered.map(renderItemCard).join('') || '<div class="text-center text-xs text-slate-500 py-8">' + ${JSON.stringify(msgNoMatch)} + '</div>';
    }

    const taskEl = document.getElementById('taskChecklist');
    if (taskEl) {
      taskEl.innerHTML = appState.tasks.map(function(t) {
        return '<div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs">' +
          '<button type="button" onclick="toggleTaskDone(' + t.id + ')" class="flex items-center gap-2 text-left min-w-0 flex-1">' +
            '<span>' + (t.done ? '✅' : '⬜') + '</span>' +
            '<span class="truncate ' + (t.done ? 'line-through text-slate-500' : 'text-slate-200') + '">' + t.title + '</span>' +
          '</button>' +
          '<button type="button" onclick="deleteTask(' + t.id + ')" class="text-slate-500 hover:text-rose-400 font-bold px-1">&times;</button>' +
        '</div>';
      }).join('');
    }

    const savedList = document.getElementById('savedBookmarksList');
    if (savedList) {
      const favItems = appState.items.filter(function(i) { return appState.bookmarks.indexOf(i.id) !== -1; });
      if (favItems.length === 0) {
        savedList.innerHTML = '<div class="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-[11px] text-slate-400">' + ${JSON.stringify(tEmptySaved)} + '</div>';
      } else {
        savedList.innerHTML = favItems.map(renderItemCard).join('');
      }
    }

    const cartContainer = document.getElementById('cartItemsContainer');
    const cartTotalEl = document.getElementById('mobileCartTotal');
    if (cartContainer && cartTotalEl) {
      if (appState.cart.length === 0) {
        cartContainer.innerHTML = '<div class="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400">' + ${JSON.stringify(tEmptyCart)} + '</div>';
        cartTotalEl.textContent = '₹0';
      } else {
        cartContainer.innerHTML = appState.cart.map(function(item) {
          return '<div class="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">' +
            '<div class="min-w-0">' +
              '<div class="text-xs font-bold text-white truncate">' + item.title + '</div>' +
              '<div class="text-[11px] font-mono text-cyan-400">₹' + (item.price * item.qty) + '</div>' +
            '</div>' +
            '<div class="flex items-center gap-2 shrink-0">' +
              '<button type="button" onclick="updateCartQty(' + item.id + ', -1)" class="w-7 h-7 rounded-lg bg-slate-800 text-white font-bold">-</button>' +
              '<span class="text-xs font-mono w-4 text-center">' + item.qty + '</span>' +
              '<button type="button" onclick="updateCartQty(' + item.id + ', 1)" class="w-7 h-7 rounded-lg bg-slate-800 text-white font-bold">+</button>' +
            '</div>' +
          '</div>';
        }).join('');
        const total = appState.cart.reduce(function(sum, c) { return sum + c.price * c.qty; }, 0);
        cartTotalEl.textContent = '₹' + total;
      }
    }

    // Profile stats
    const profSaved = document.getElementById('profSavedStat');
    const profTasks = document.getElementById('profTasksDoneStat');
    const profOrders = document.getElementById('profOrdersStat');
    if (profSaved) profSaved.textContent = String(appState.bookmarks.length);
    if (profTasks) profTasks.textContent = String(appState.tasks.filter(function(t) { return t.done; }).length);
    if (profOrders) profOrders.textContent = String(appState.ordersCount);
  }

  document.getElementById('mobileSearchInput')?.addEventListener('input', function(e) {
    appState.searchQuery = e.target.value || '';
    renderAll();
  });

  document.getElementById('toggleCreateDrawerBtn')?.addEventListener('click', function() {
    document.getElementById('inlineCreateBox')?.classList.toggle('hidden');
  });

  document.getElementById('createItemForm')?.addEventListener('submit', function(e) {
    e.preventDefault();
    const titleEl = document.getElementById('newItemTitle');
    const priceEl = document.getElementById('newItemPrice');
    const catEl = document.getElementById('newItemCategory');
    const title = (titleEl?.value || '').trim();
    const price = Number(priceEl?.value || 299);
    const category = catEl?.value || categories[1] || 'Featured';
    if (!title) return;
    appState.items.unshift({
      id: Date.now(),
      title: title,
      price: price,
      category: category,
      tag: 'NEW'
    });
    persistState();
    e.target.reset();
    document.getElementById('inlineCreateBox')?.classList.add('hidden');
    showToast(${JSON.stringify(msgItemCreated)} + ' ' + title);
    renderAll();
  });

  document.getElementById('mobileTaskForm')?.addEventListener('submit', function(e) {
    e.preventDefault();
    const input = document.getElementById('newTaskInput');
    const val = (input?.value || '').trim();
    if (!val) return;
    appState.tasks.unshift({ id: Date.now(), title: val, done: false, category: 'Task' });
    persistState();
    e.target.reset();
    showToast(${JSON.stringify(msgTaskAdded)});
    renderAll();
  });

  document.getElementById('mobileCheckoutBtn')?.addEventListener('click', function() {
    if (appState.cart.length === 0) {
      showToast(${JSON.stringify(tEmptyCart)});
      return;
    }
    const total = appState.cart.reduce(function(sum, c) { return sum + c.price * c.qty; }, 0);
    appState.cart = [];
    appState.ordersCount += 1;
    persistState();
    showToast(${JSON.stringify(msgOrderDone)} + ' (₹' + total + ')');
    renderAll();
  });

  document.getElementById('themeToggleBtn')?.addEventListener('click', function() {
    appState.accentMode = !appState.accentMode;
    const shell = document.getElementById('mobileShell');
    if (shell) shell.classList.toggle('ring-2', appState.accentMode);
    if (shell) shell.classList.toggle('ring-cyan-400/50', appState.accentMode);
    showToast('Theme Updated');
  });

  document.getElementById('prefNotifyBtn')?.addEventListener('click', function(e) {
    appState.notifyOn = !appState.notifyOn;
    e.target.textContent = appState.notifyOn ? 'ON' : 'OFF';
    e.target.className = appState.notifyOn
      ? 'px-3 py-1 rounded-full bg-cyan-400 text-slate-950 font-bold text-[10px]'
      : 'px-3 py-1 rounded-full bg-slate-800 text-slate-300 font-bold text-[10px]';
    persistState();
  });

  document.getElementById('resetMobileDataBtn')?.addEventListener('click', function() {
    appState.items = defaultItems.slice();
    appState.tasks = defaultTasks.slice();
    appState.bookmarks = [1];
    appState.cart = [];
    appState.ordersCount = 1;
    persistState();
    showToast(${JSON.stringify(msgResetDone)});
    renderAll();
  });

  renderAll();
})();
`;

  return {
    'index.html': mobileHtml,
    'styles.css': mobileCss,
    'app.js': mobileJs,
    'build.gradle.kts': rootBuildGradle,
    'app/build.gradle.kts': appBuildGradle,
    'app/src/main/AndroidManifest.xml': androidManifest,
    'app/src/main/java/com/zenvora/app/MainActivity.kt': mainActivity,
    'app/src/main/java/com/zenvora/app/ui/theme/Color.kt': themeColor,
    'app/src/main/java/com/zenvora/app/ui/theme/Theme.kt': themeTheme,
    'manifest.json': manifestJson,
    'sw.js': swJs,
    '.github/workflows/build-apk.yml': githubWorkflowYml,
    '.replit': replitConfig,
    'n8n-workflow.json': n8nWorkflow,
    'README.md': readmeMd,
  };
}

interface GameThemeSpec {
  id: 'racing' | 'forest' | 'catch' | 'ocean' | 'space';
  heroType: 'elephant' | 'lion' | 'bird' | 'car' | 'ninja' | 'basket' | 'sub' | 'starfighter';
  icon: string;
  bgTop: string;
  bgBottom: string;
  accentColor: string;
  superColor: string;
  hazardColor: string;
  actionLabel: string;
  instructions: { gu: string; hi: string; en: string };
}

function deriveGameTheme(prompt: string, name: string): GameThemeSpec {
  const text = `${prompt} ${name}`.toLowerCase();

  if (/elephant|hathi|haathi|jumbo|હાથી|ગજ|हाथी|गज/i.test(text)) {
    return {
      id: 'forest',
      heroType: 'elephant',
      icon: '🐘',
      bgTop: '#022c22',
      bgBottom: '#064e3b',
      accentColor: '#34d399',
      superColor: '#fbbf24',
      hazardColor: '#f97316',
      actionLabel: '⚡ DASH',
      instructions: {
        gu: 'હાથીને ડાબે/જમણે ચલાવો અને કૂદકો લગાવો! સોનાના સિક્કા (+100) પકડો અને કાંટાળા પથ્થરોથી બચો!',
        hi: 'हाथी को बाएं/दाएं चलाएं और कूदें! सोने के सिक्के (+100) पकड़ें और कांटेदार पत्थरों से बचें!',
        en: 'Guide your playful elephant left/right and jump! Collect spinning gold coins (+100) and dodge spiked boulders!',
      },
    };
  }

  if (/lion|tiger|cheetah|monkey|animal|સિંહ|વાઘ|વાંદરો|પ્રાણી|शेर|बाघ|बंदर/i.test(text)) {
    return {
      id: 'forest',
      heroType: 'lion',
      icon: '🦁',
      bgTop: '#022c22',
      bgBottom: '#064e3b',
      accentColor: '#fbbf24',
      superColor: '#f59e0b',
      hazardColor: '#ef4444',
      actionLabel: '⚡ DASH',
      instructions: {
        gu: 'જંગલ ટ્રેક પર દોડો અને કૂદકો લગાવો! સોનાના સિક્કા (+100) પકડો અને ખતરા ટાળો!',
        hi: 'जंगल ट्रैक पर दौड़ें और कूदें! सोने के सिक्के (+100) पकड़ें और खतरों से बचें!',
        en: 'Dash through the wild savanna! Collect gold coins (+100) and leap over spiked obstacles!',
      },
    };
  }

  if (/bird|eagle|dragon|phoenix|sparrow|parrot|fly|wing|પક્ષી|ચકલી|ગરુડ|ડ્રેગન|પોપટ|पक्षी|चिड़िया|ड्रैगन/i.test(text)) {
    return {
      id: 'forest',
      heroType: 'bird',
      icon: '🦅',
      bgTop: '#0c4a6e',
      bgBottom: '#065f46',
      accentColor: '#38bdf8',
      superColor: '#fbbf24',
      hazardColor: '#f97316',
      actionLabel: '⚡ DASH',
      instructions: {
        gu: 'આકાશ અને જંગલ ઉપર ઉડાન ભરો! સોનાના સિક્કા (+100) પકડો અને ખતરા ટાળો!',
        hi: 'आसमान और जंगल के ऊपर उड़ें! सोने के सिक्के (+100) पकड़ें और खतरों से बचें!',
        en: 'Soar above lush valleys! Collect spinning gold coins (+100) and dodge spiked hazards!',
      },
    };
  }

  if (/car|race|racing|highway|traffic|bike|drive|road|speed|કાર|રેસ|ગાડી|હાઇવે|कार|रेस|बाइक/i.test(text)) {
    return {
      id: 'racing',
      heroType: 'car',
      icon: '🏎️',
      bgTop: '#090d16',
      bgBottom: '#1e293b',
      accentColor: '#22d3ee',
      superColor: '#f59e0b',
      hazardColor: '#ef4444',
      actionLabel: '🔥 NITRO',
      instructions: {
        gu: 'કારને ડાબે/જમણે ચલાવવા ટચ બટન અથવા સ્વાઇપ વાપરો. કોઈન્સ (+100) પકડો અને ટ્રાફિક ટાળો!',
        hi: 'कार को बाएं/दाएं चलाने के लिए टच बटन या स्वाइप का उपयोग करें। सिक्के पकड़ें (+100) और ट्रैफिक से बचें!',
        en: 'Steer left/right with touch buttons, swipe, or arrow keys. Grab nitro coins (+100) and dodge traffic!',
      },
    };
  }

  if (/forest|jungle|ninja|temple|run|runner|dash|જંગલ|વન|દોડ|નિન્જા|जंगल|दौड़/i.test(text)) {
    return {
      id: 'forest',
      heroType: 'ninja',
      icon: '🌴',
      bgTop: '#022c22',
      bgBottom: '#064e3b',
      accentColor: '#34d399',
      superColor: '#fbbf24',
      hazardColor: '#f97316',
      actionLabel: '⚡ DASH',
      instructions: {
        gu: 'જંગલ ટ્રેક પર ડાબે/જમણે દોડો! ગોલ્ડન ફળ/જેમ્સ પકડો (+100) અને પથ્થરોથી બચો!',
        hi: 'जंगल ट्रैक पर बाएं/दाएं दौड़ें! गोल्डन जेम्स पकड़ें (+100) और पत्थरों से बचें!',
        en: 'Dash along the jungle trail! Collect golden relics (+100) and dodge rolling obstacles!',
      },
    };
  }

  if (/fruit|catch|basket|sweet|laddu|diwali|apple|coin|rain|ફળ|પકડ|લાડુ|દિવાળી|फल|मिठाई/i.test(text)) {
    return {
      id: 'catch',
      heroType: 'basket',
      icon: '🧺',
      bgTop: '#1e1b4b',
      bgBottom: '#312e81',
      accentColor: '#f472b6',
      superColor: '#fbbf24',
      hazardColor: '#fb7185',
      actionLabel: '⚡ MAGNET',
      instructions: {
        gu: 'બાસ્કેટને ડાબે/જમણે ખસેડીને ફળો અને સ્ટાર પકડો (+100). બોમ્બ/સ્પાર્કથી બચો!',
        hi: 'बास्केट को बाएं/दाएं घुमाकर फल और स्टार पकड़ें (+100)। बम से बचें!',
        en: 'Slide your basket left/right to catch falling fruits & stars (+100) while avoiding bombs!',
      },
    };
  }

  if (/ocean|sea|fish|sub|submarine|water|boat|shark|માછલી|સમુદ્ર|દરિયો|નાવ|मछली|समुद्र/i.test(text)) {
    return {
      id: 'ocean',
      heroType: 'sub',
      icon: '🐠',
      bgTop: '#042f2e',
      bgBottom: '#0c4a6e',
      accentColor: '#38bdf8',
      superColor: '#fde047',
      hazardColor: '#fb7185',
      actionLabel: '💨 TURBO',
      instructions: {
        gu: 'દરિયામાં ડાબે/જમણે તરીને મોતી પકડો (+100) અને ખતરા ટાળો!',
        hi: 'समुद्र में बाएं/दाएं तैरकर मोती इकट्ठा करें (+100) और खतरों से बचें!',
        en: 'Glide through the reef to collect glowing pearls (+100) and dodge deep-sea hazards!',
      },
    };
  }

  return {
    id: 'space',
    heroType: 'starfighter',
    icon: '🚀',
    bgTop: '#020617',
    bgBottom: '#0f172a',
    accentColor: '#22d3ee',
    superColor: '#f59e0b',
    hazardColor: '#f87171',
    actionLabel: '⚡ BOOST',
    instructions: {
      gu: 'ડાબે/જમણે જવા માટે ઓન-સ્ક્રીન બટન, સ્વાઇપ અથવા એરો કી વાપરો. જેમ્સ પકડો (+100) અને એસ્ટરોઇડ ટાળો!',
      hi: 'बाएं/दाएं जाने के लिए ऑन-स्क्रीन बटन, स्वाइप या एरो कीज़ का उपयोग करें। जेम्स पकड़ें (+100) और उल्कापिंड से बचें!',
      en: 'Steer with touch buttons, finger swipe, or arrow keys. Collect cyber-gems (+100) and dodge asteroids!',
    },
  };
}

/**
 * Deterministic Playable HTML5 Canvas Arcade Game Generator
 */
export function buildDeterministicGame(
  name: string,
  domain: string,
  language: LanguageCode,
  prompt: string
): Record<string, string> {
  const isGu = language === 'gu';
  const isHi = language === 'hi';
  const theme = deriveGameTheme(prompt, name);
  const gameTitle =
    name ||
    (isGu
      ? 'સાયબર આર્કેડ: એક્શન રનર'
      : isHi
      ? 'साइबर आर्केड: एक्शन रनर'
      : 'Cyber Arcade Runner');

  const tScore = isGu ? 'સ્કોર' : isHi ? 'स्कोर' : 'Score';
  const tHigh = isGu ? 'હાઈ' : isHi ? 'हाई' : 'High';
  const tWave = isGu ? 'લેવલ' : isHi ? 'लेवल' : 'Lv';
  const tTime = isGu ? 'સમય' : isHi ? 'समय' : 'Time';
  const tStart = isGu ? 'રમત શરૂ કરો' : isHi ? 'खेल शुरू करें' : 'Start Game';
  const tRestart = isGu ? 'ફરી રમો' : isHi ? 'फिर से खेलें' : 'Play Again';
  const tGameOver = isGu ? 'ગેમ સમાપ્ત' : isHi ? 'गेम समाप्त' : 'Game Over';
  const tPaused = isGu ? 'ગેમ થોભાવી' : isHi ? 'गेम रोक दी गई' : 'Game Paused';
  const tResume = isGu ? 'ચાલુ રાખો' : isHi ? 'जारी रखें' : 'Resume';
  const tSound = isGu ? 'સાઉન્ડ' : isHi ? 'साउंड' : 'Sound';
  const tJump = isGu ? 'કૂદકો' : isHi ? 'कूदें' : 'Jump';
  const tLeft = isGu ? 'ડાબે' : isHi ? 'बाएं' : 'Left';
  const tRight = isGu ? 'જમણે' : isHi ? 'दाएं' : 'Right';
  const tInstructions = theme.instructions[language] || theme.instructions.en;
  const tTouchControls = isGu ? 'ટચ બટન / સ્વાઇપ' : isHi ? 'टच बटन / स्वाइप' : 'Touch / Swipe';
  const tWaveUpBanner = isGu ? 'લેવલ અપ!' : isHi ? 'लेवल अप!' : 'WAVE UP!';

  const indexHtml = `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <title>${escapeHtml(gameTitle)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="styles.css">
  <link rel="manifest" href="manifest.json">
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen flex flex-col items-center justify-between p-2 sm:p-4 select-none touch-manipulation font-sans">
  <!-- Top Arcade HUD Header -->
  <header class="w-full max-w-[440px] bg-slate-900/95 border border-slate-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 mb-2 shadow-lg backdrop-blur">
    <div class="min-w-0">
      <h1 class="text-xs font-black tracking-wider text-cyan-400 uppercase truncate">${escapeHtml(gameTitle)}</h1>
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums mt-0.5">
        <span class="text-slate-400">${tScore}: <strong id="hudScore" class="text-white">0</strong></span>
        <span class="text-slate-400">${tHigh}: <strong id="hudHigh" class="text-amber-400">0</strong></span>
        <span class="text-slate-400">${tWave}: <strong id="hudWave" class="text-emerald-400">1</strong></span>
        <span class="text-slate-400">${tTime}: <strong id="hudTimer" class="text-cyan-300">00:00</strong></span>
      </div>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      <span id="hudCombo" class="hidden px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">x1</span>
      <div id="hudLives" class="text-rose-400 text-xs tracking-wider font-mono">❤️❤️❤️</div>
      <button type="button" id="btnSound" class="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition" title="${tSound}">
        🔊
      </button>
      <button type="button" id="btnPause" class="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition" title="${tPaused}">
        ⏸️
      </button>
      <button type="button" id="btnQuickRestart" class="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold transition" title="${tRestart}">
        ↻
      </button>
    </div>
  </header>

  <!-- Arcade Screen Frame & HTML5 Canvas -->
  <main class="relative w-full max-w-[440px] aspect-[2/3] bg-slate-950 rounded-2xl overflow-hidden shadow-2xl border-2 border-cyan-500/30 flex items-center justify-center">
    <canvas id="gameCanvas" width="400" height="600" class="w-full h-full block bg-slate-950"></canvas>

    <!-- Title / Start Overlay Modal -->
    <div id="startModal" class="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-10 transition-opacity">
      <div class="w-16 h-16 rounded-2xl bg-slate-900/95 border border-cyan-400/50 flex items-center justify-center text-3xl mb-3 shadow-lg shadow-cyan-500/20 animate-bounce">
        ${theme.icon}
      </div>
      <h2 class="text-xl font-black text-white tracking-wide mb-2">${escapeHtml(gameTitle)}</h2>
      <p class="text-xs text-slate-200 mb-6 max-w-xs leading-relaxed">${tInstructions}</p>
      <button type="button" id="btnStartGame" class="px-7 py-3 bg-gradient-to-r from-cyan-400 to-blue-600 hover:from-cyan-300 hover:to-blue-500 text-slate-950 font-black rounded-xl text-sm tracking-wide shadow-lg shadow-cyan-500/30 active:scale-95 transition-all">
        ${tStart}
      </button>
      <div class="mt-4 text-[10px] text-slate-300 font-mono">
        ${tTouchControls} · ◀ ▶ / ▲ ${tJump} / Space
      </div>
    </div>

    <!-- Pause Overlay Modal -->
    <div id="pauseModal" class="absolute inset-0 bg-slate-950/85 backdrop-blur-sm hidden flex-col items-center justify-center p-6 text-center z-10">
      <div class="text-3xl mb-2">⏸️</div>
      <h2 class="text-xl font-black text-white uppercase tracking-wider mb-4">${tPaused}</h2>
      <div class="flex items-center gap-3">
        <button type="button" id="btnResumeGame" class="px-6 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold rounded-xl text-xs uppercase tracking-wider active:scale-95 transition-all">
          ${tResume}
        </button>
        <button type="button" id="btnPauseRestart" class="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs uppercase tracking-wider active:scale-95 transition-all border border-slate-700">
          ${tRestart}
        </button>
      </div>
    </div>

    <!-- Game Over Overlay Modal -->
    <div id="gameOverModal" class="absolute inset-0 bg-slate-950/90 backdrop-blur-sm hidden flex-col items-center justify-center p-6 text-center z-10">
      <div class="text-3xl mb-2">🏆</div>
      <h2 class="text-2xl font-black text-rose-400 uppercase tracking-wider mb-3">${tGameOver}</h2>
      <div class="grid grid-cols-3 gap-2 w-full max-w-xs mb-4">
        <div class="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
          <div id="finalScore" class="text-base font-black text-white font-mono tabular-nums">0</div>
          <div class="text-[10px] text-slate-400">${tScore}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
          <div id="finalWave" class="text-base font-black text-emerald-400 font-mono tabular-nums">1</div>
          <div class="text-[10px] text-slate-400">${tWave}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
          <div id="finalTime" class="text-base font-black text-cyan-400 font-mono tabular-nums">00:00</div>
          <div class="text-[10px] text-slate-400">${tTime}</div>
        </div>
      </div>
      <div id="newHighNotice" class="hidden mb-4 px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/40">
        🏆 NEW HIGH SCORE!
      </div>
      <button type="button" id="btnRestartGame" class="px-7 py-3 bg-gradient-to-r from-cyan-400 to-blue-600 hover:from-cyan-300 hover:to-blue-500 text-slate-950 font-black rounded-xl text-sm uppercase tracking-wider shadow-lg active:scale-95 transition-all">
        ${tRestart}
      </button>
    </div>
  </main>

  <!-- Mobile On-Screen Touch Controls (Left / Jump / Dash-Action / Right) -->
  <footer class="w-full max-w-[440px] mt-2 bg-slate-900/95 border border-slate-800 rounded-xl p-2 grid grid-cols-4 gap-2 shadow-lg">
    <button type="button" id="btnLeft" class="min-h-[48px] py-2 bg-slate-800 hover:bg-slate-700 active:bg-cyan-600 active:text-white rounded-xl text-center font-black text-xs text-slate-100 border border-slate-700 select-none shadow touch-manipulation transition whitespace-nowrap flex items-center justify-center gap-1">
      ◀ ${tLeft}
    </button>
    <button type="button" id="btnJump" class="min-h-[48px] py-2 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-300 text-slate-950 rounded-xl text-center font-black text-xs select-none shadow touch-manipulation transition whitespace-nowrap flex items-center justify-center gap-1">
      ⬆ ${tJump}
    </button>
    <button type="button" id="btnAction" class="min-h-[48px] py-2 bg-cyan-400 hover:bg-cyan-300 active:bg-amber-400 text-slate-950 rounded-xl text-center font-black text-[11px] uppercase tracking-wide select-none shadow touch-manipulation transition whitespace-nowrap flex items-center justify-center gap-1">
      ${theme.actionLabel}
    </button>
    <button type="button" id="btnRight" class="min-h-[48px] py-2 bg-slate-800 hover:bg-slate-700 active:bg-cyan-600 active:text-white rounded-xl text-center font-black text-xs text-slate-100 border border-slate-700 select-none shadow touch-manipulation transition whitespace-nowrap flex items-center justify-center gap-1">
      ${tRight} ▶
    </button>
  </footer>

  <script src="game.js"></script>
</body>
</html>`;

  const gameJs = `// Play-Store-Style Multi-Layer HTML5 Canvas Arcade Engine (Parallax World + Multi-Part Illustrated Characters + Web Audio)
(function() {
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const THEME = ${JSON.stringify({
    id: theme.id,
    heroType: theme.heroType,
    bgTop: theme.bgTop,
    bgBottom: theme.bgBottom,
    accentColor: theme.accentColor,
    superColor: theme.superColor,
    hazardColor: theme.hazardColor,
    waveBanner: tWaveUpBanner,
  })};

  // Safe Storage Wrapper for sandboxed iframes
  let memHighScore = 0;
  function getHighScore() {
    try {
      const val = parseInt(window.localStorage.getItem('zenvora_game_high_' + THEME.id) || '0', 10);
      return isNaN(val) ? memHighScore : val;
    } catch (e) {
      return memHighScore;
    }
  }
  function setHighScore(val) {
    memHighScore = val;
    try {
      window.localStorage.setItem('zenvora_game_high_' + THEME.id, String(val));
    } catch (e) {
      // Sandbox fallback
    }
  }

  function drawRound(x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.rect(x, y, w, h);
    }
  }

  // DOM Elements
  const hudScore = document.getElementById('hudScore');
  const hudHigh = document.getElementById('hudHigh');
  const hudLives = document.getElementById('hudLives');
  const hudWave = document.getElementById('hudWave');
  const hudTimer = document.getElementById('hudTimer');
  const hudCombo = document.getElementById('hudCombo');
  const startModal = document.getElementById('startModal');
  const pauseModal = document.getElementById('pauseModal');
  const gameOverModal = document.getElementById('gameOverModal');
  const finalScoreEl = document.getElementById('finalScore');
  const finalWaveEl = document.getElementById('finalWave');
  const finalTimeEl = document.getElementById('finalTime');
  const newHighNotice = document.getElementById('newHighNotice');
  const btnStart = document.getElementById('btnStartGame');
  const btnResume = document.getElementById('btnResumeGame');
  const btnPauseRestart = document.getElementById('btnPauseRestart');
  const btnQuickRestart = document.getElementById('btnQuickRestart');
  const btnRestart = document.getElementById('btnRestartGame');
  const btnPause = document.getElementById('btnPause');
  const btnSound = document.getElementById('btnSound');
  const btnLeft = document.getElementById('btnLeft');
  const btnRight = document.getElementById('btnRight');
  const btnJump = document.getElementById('btnJump');
  const btnAction = document.getElementById('btnAction');

  const STATE_START = 'start';
  const STATE_PLAYING = 'playing';
  const STATE_PAUSED = 'paused';
  const STATE_OVER = 'over';
  let gameState = STATE_START;

  // Web Audio Synthesizer
  let audioCtx = null;
  let soundEnabled = true;

  function initAudio() {
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) audioCtx = new AudioContextClass();
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
    } catch (e) {
      // Ignore audio block
    }
  }

  function playSound(type) {
    if (!soundEnabled) return;
    try {
      initAudio();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      const now = audioCtx.currentTime;

      if (type === 'start') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(360, now);
        osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.22);
      } else if (type === 'jump') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(290, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.13);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (type === 'gem') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (type === 'wave') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.28);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(170, now);
        osc.frequency.linearRampToValueAtTime(48, now + 0.24);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (type === 'over') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.linearRampToValueAtTime(55, now + 0.48);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.5);
        osc.start(now);
        osc.stop(now + 0.5);
      }
    } catch (e) {
      // Silent fallback
    }
  }

  // Game Variables
  let score = 0;
  let highScore = getHighScore();
  if (hudHigh) hudHigh.textContent = String(highScore);
  let lives = 3;
  let wave = 1;
  let combo = 0;
  let comboTimer = 0;
  let speedMultiplier = 1;
  let spawnTimer = 0;
  let frameCount = 0;
  let elapsedFrames = 0;
  let roadOffset = 0;
  let bgScroll = 0;
  let shakeTimer = 0;
  let hitFlashTimer = 0;
  let waveBannerTimer = 0;

  // Ambient Background Elements & Clouds
  const bgParticles = [];
  for (let i = 0; i < 42; i++) {
    bgParticles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() * 2.4 + 0.9,
      speed: Math.random() * 1.4 + 0.5,
      opacity: Math.random() * 0.65 + 0.25,
      phase: Math.random() * Math.PI * 2
    });
  }

  const clouds = [
    { x: 50, y: 74, scale: 1.0, speed: 0.22 },
    { x: 230, y: 112, scale: 0.85, speed: 0.16 },
    { x: 350, y: 62, scale: 1.15, speed: 0.28 }
  ];

  const player = {
    x: 200,
    y: 516,
    width: 40,
    height: 44,
    speed: 6.8,
    vx: 0,
    jumpOffset: 0,
    jumpVy: 0,
    scaleX: 1,
    scaleY: 1,
    tilt: 0,
    runCycle: 0,
    invincibleTimer: 0
  };

  const keys = { left: false, right: false, boost: false };

  let collectibles = [];
  let hazards = [];
  let particles = [];
  let shockwaves = [];
  let floatingTexts = [];

  function formatTimer(frames) {
    const secs = Math.floor(frames / 60);
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({
      x: x,
      y: y,
      text: text,
      color: color,
      alpha: 1,
      vy: -1.6
    });
  }

  function addShockwave(x, y, color, maxR) {
    shockwaves.push({
      x: x,
      y: y,
      radius: 6,
      maxRadius: maxR || 38,
      color: color,
      alpha: 0.9
    });
  }

  function createBurst(x, y, color, count, sparkle) {
    const total = count || 14;
    for (let i = 0; i < total; i++) {
      const angle = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const speed = Math.random() * 4.5 + 1.4;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: Math.random() * 3 + 1.4,
        color: color,
        alpha: 1,
        decay: Math.random() * 0.028 + 0.022,
        sparkle: Boolean(sparkle)
      });
    }
  }

  function triggerJump() {
    if (gameState !== STATE_PLAYING) return;
    if (player.jumpOffset <= 1) {
      player.jumpVy = 10.6;
      player.scaleX = 0.78;
      player.scaleY = 1.28;
      playSound('jump');
      createBurst(player.x, player.y + 18, 'rgba(226, 232, 240, 0.85)', 8, false);
    }
  }

  function spawnCollectible() {
    const isSuper = Math.random() < 0.24;
    collectibles.push({
      x: Math.random() * (canvas.width - 64) + 32,
      y: -26,
      radius: isSuper ? 14 : 11,
      isSuper: isSuper,
      speed: (Math.random() * 1.4 + 2.5) * speedMultiplier,
      rotation: Math.random() * Math.PI,
      color: isSuper ? THEME.superColor : '#fbbf24'
    });
  }

  function spawnHazard() {
    const size = Math.random() * 12 + 16;
    hazards.push({
      x: Math.random() * (canvas.width - 68) + 34,
      y: -34,
      radius: size,
      speed: (Math.random() * 1.8 + 2.9) * speedMultiplier,
      rotation: 0,
      rotSpeed: (Math.random() - 0.5) * 0.07,
      jumpedCleared: false
    });
  }

  function updateHUD() {
    if (hudScore) hudScore.textContent = String(score);
    if (hudWave) hudWave.textContent = String(wave);
    if (hudTimer) hudTimer.textContent = formatTimer(elapsedFrames);
    if (hudLives) {
      let heartIcons = '';
      for (let i = 0; i < lives; i++) heartIcons += '❤️';
      hudLives.textContent = heartIcons || '💀';
    }
    if (hudCombo) {
      if (combo >= 2 && comboTimer > 0) {
        hudCombo.textContent = 'Combo x' + Math.min(combo, 4);
        hudCombo.classList.remove('hidden');
      } else {
        hudCombo.classList.add('hidden');
      }
    }
  }

  function resetGame() {
    score = 0;
    lives = 3;
    wave = 1;
    combo = 0;
    comboTimer = 0;
    speedMultiplier = 1;
    spawnTimer = 0;
    elapsedFrames = 0;
    shakeTimer = 0;
    hitFlashTimer = 0;
    waveBannerTimer = 0;
    collectibles = [];
    hazards = [];
    particles = [];
    shockwaves = [];
    floatingTexts = [];
    player.x = canvas.width / 2;
    player.y = 516;
    player.vx = 0;
    player.jumpOffset = 0;
    player.jumpVy = 0;
    player.scaleX = 1;
    player.scaleY = 1;
    player.tilt = 0;
    player.invincibleTimer = 0;
    updateHUD();
    if (newHighNotice) newHighNotice.classList.add('hidden');
  }

  function startGame() {
    initAudio();
    resetGame();
    gameState = STATE_PLAYING;
    if (startModal) startModal.classList.add('hidden');
    if (pauseModal) {
      pauseModal.classList.add('hidden');
      pauseModal.classList.remove('flex');
    }
    if (gameOverModal) {
      gameOverModal.classList.add('hidden');
      gameOverModal.classList.remove('flex');
    }
    playSound('start');
  }

  function pauseGame() {
    if (gameState === STATE_PLAYING) {
      gameState = STATE_PAUSED;
      if (pauseModal) {
        pauseModal.classList.remove('hidden');
        pauseModal.classList.add('flex');
      }
    } else if (gameState === STATE_PAUSED) {
      gameState = STATE_PLAYING;
      if (pauseModal) {
        pauseModal.classList.add('hidden');
        pauseModal.classList.remove('flex');
      }
    }
  }

  function gameOver() {
    gameState = STATE_OVER;
    playSound('over');
    if (finalScoreEl) finalScoreEl.textContent = String(score);
    if (finalWaveEl) finalWaveEl.textContent = String(wave);
    if (finalTimeEl) finalTimeEl.textContent = formatTimer(elapsedFrames);
    if (score > highScore) {
      highScore = score;
      setHighScore(highScore);
      if (hudHigh) hudHigh.textContent = String(highScore);
      if (newHighNotice) newHighNotice.classList.remove('hidden');
    }
    if (gameOverModal) {
      gameOverModal.classList.remove('hidden');
      gameOverModal.classList.add('flex');
    }
  }

  function update() {
    frameCount++;
    if (gameState !== STATE_PLAYING) {
      bgScroll += 0.35;
      return;
    }

    elapsedFrames++;
    if (elapsedFrames % 15 === 0 && hudTimer) {
      hudTimer.textContent = formatTimer(elapsedFrames);
    }

    const nextWave = 1 + Math.floor(elapsedFrames / 720);
    if (nextWave > wave) {
      wave = nextWave;
      waveBannerTimer = 95;
      playSound('wave');
      updateHUD();
    }

    if (comboTimer > 0) {
      comboTimer--;
      if (comboTimer === 0) {
        combo = 0;
        updateHUD();
      }
    }
    if (shakeTimer > 0) shakeTimer--;
    if (hitFlashTimer > 0) hitFlashTimer--;
    if (waveBannerTimer > 0) waveBannerTimer--;

    speedMultiplier = 1 + (wave - 1) * 0.22 + Math.min(score / 4000, 0.85);
    const moveFlow = (keys.boost ? 8.5 : 4.8) * speedMultiplier;
    roadOffset = (roadOffset + moveFlow) % 60;
    bgScroll += moveFlow * 0.4;

    // Horizontal Player Steering with smooth banking tilt
    const currentSpeed = keys.boost ? player.speed * 1.42 : player.speed;
    let targetTilt = 0;
    if (keys.left && player.x > 28) {
      player.x -= currentSpeed;
      targetTilt = -0.18;
    }
    if (keys.right && player.x < canvas.width - 28) {
      player.x += currentSpeed;
      targetTilt = 0.18;
    }
    player.tilt += (targetTilt - player.tilt) * 0.22;
    player.runCycle += keys.boost ? 0.35 : 0.22;

    // Jump Physics & Squash-and-Stretch Recovery
    if (player.jumpOffset > 0 || player.jumpVy !== 0) {
      player.jumpOffset += player.jumpVy;
      player.jumpVy -= 0.58;
      if (player.jumpOffset <= 0) {
        player.jumpOffset = 0;
        player.jumpVy = 0;
        player.scaleX = 1.24;
        player.scaleY = 0.78;
        createBurst(player.x, player.y + 18, 'rgba(226, 232, 240, 0.75)', 6, false);
      }
    }
    player.scaleX += (1 - player.scaleX) * 0.18;
    player.scaleY += (1 - player.scaleY) * 0.18;

    // Trail / Exhaust Particles
    if (frameCount % 2 === 0) {
      particles.push({
        x: player.x + (Math.random() - 0.5) * 10,
        y: player.y - player.jumpOffset + 20,
        vx: (Math.random() - 0.5) * 1.2,
        vy: Math.random() * 2.4 + 1.6,
        radius: Math.random() * 2.4 + 1.1,
        color: keys.boost ? THEME.superColor : THEME.accentColor,
        alpha: 0.78,
        decay: 0.048,
        sparkle: false
      });
    }

    if (player.invincibleTimer > 0) player.invincibleTimer--;

    // Dynamic Spawning
    spawnTimer++;
    const interval = Math.max(22, Math.floor(52 / speedMultiplier));
    if (spawnTimer % interval === 0) {
      if (Math.random() < 0.6) spawnCollectible();
      else spawnHazard();
    }

    // Drift Clouds & Ambient Particles
    for (let c = 0; c < clouds.length; c++) {
      clouds[c].x += clouds[c].speed;
      if (clouds[c].x > canvas.width + 70) clouds[c].x = -70;
    }
    for (let i = 0; i < bgParticles.length; i++) {
      const s = bgParticles[i];
      s.y += s.speed * (keys.boost ? 2.2 : 1) * speedMultiplier;
      s.x += Math.sin(frameCount * 0.03 + s.phase) * 0.35;
      if (s.y > canvas.height) {
        s.y = -4;
        s.x = Math.random() * canvas.width;
      }
    }

    const activePlayerY = player.y - player.jumpOffset;

    // Update Collectibles
    for (let i = collectibles.length - 1; i >= 0; i--) {
      const g = collectibles[i];
      g.y += g.speed * (keys.boost ? 1.32 : 1);
      g.rotation += 0.075;

      if (keys.boost && g.y > 240) {
        g.x += (player.x - g.x) * 0.07;
      }

      const dx = g.x - player.x;
      const dy = g.y - activePlayerY;
      if (Math.hypot(dx, dy) < g.radius + 24) {
        combo = combo + 1;
        comboTimer = 160;
        const mult = Math.min(combo, 4);
        const pts = (g.isSuper ? 50 : 10) * mult;
        score += pts;
        updateHUD();
        playSound('gem');
        addShockwave(g.x, g.y, g.color, 34);
        createBurst(g.x, g.y, g.color, 16, true);
        addFloatingText(
          g.x,
          g.y - 12,
          '+' + pts + (mult > 1 ? ' Combo x' + mult : ''),
          g.isSuper ? '#fde047' : '#ffffff'
        );
        if (g.isSuper) player.invincibleTimer = 170;
        collectibles.splice(i, 1);
        continue;
      }
      if (g.y > canvas.height + 28) {
        collectibles.splice(i, 1);
      }
    }

    // Update Hazards
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.y += h.speed * (keys.boost ? 1.32 : 1);
      h.rotation += h.rotSpeed;

      const dx = h.x - player.x;
      const dy = h.y - player.y;
      const dist = Math.hypot(dx, dy);

      // Clean mid-air jump dodge over ground hazard!
      if (player.jumpOffset > 26) {
        if (!h.jumpedCleared && Math.abs(dx) < 32 && Math.abs(dy) < 22) {
          h.jumpedCleared = true;
          score += 25;
          updateHUD();
          addFloatingText(player.x, activePlayerY - 26, 'JUMP +25!', '#34d399');
        }
        if (h.y > canvas.height + 36) hazards.splice(i, 1);
        continue;
      }

      if (dist < h.radius + 17) {
        addShockwave(h.x, h.y, THEME.hazardColor, 46);
        createBurst(h.x, h.y, THEME.hazardColor, 20, true);
        hazards.splice(i, 1);

        if (player.invincibleTimer <= 0) {
          lives--;
          combo = 0;
          comboTimer = 0;
          shakeTimer = 14;
          hitFlashTimer = 12;
          updateHUD();
          playSound('hit');
          player.invincibleTimer = 85;
          if (lives <= 0) {
            gameOver();
          }
        } else {
          addFloatingText(player.x, activePlayerY - 24, 'SHIELD!', THEME.accentColor);
        }
        continue;
      }
      if (h.y > canvas.height + 36) {
        hazards.splice(i, 1);
      }
    }

    // Update Shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.radius += 2.6;
      sw.alpha -= 0.055;
      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) shockwaves.splice(i, 1);
    }

    // Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;
      if (p.alpha <= 0) particles.splice(i, 1);
    }

    // Update Floating Popups
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy;
      ft.alpha -= 0.022;
      if (ft.alpha <= 0) floatingTexts.splice(i, 1);
    }
  }

  function renderBackground() {
    const horizonY = 235;
    // Layer 1: Rich Multi-Stop Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    if (THEME.id === 'forest') {
      skyGrad.addColorStop(0, '#042f2e');
      skyGrad.addColorStop(0.35, '#0f766e');
      skyGrad.addColorStop(0.68, '#115e59');
      skyGrad.addColorStop(1, '#022c22');
    } else if (THEME.id === 'racing') {
      skyGrad.addColorStop(0, '#0f172a');
      skyGrad.addColorStop(0.28, '#312e81');
      skyGrad.addColorStop(0.45, '#be185d');
      skyGrad.addColorStop(0.62, '#1e293b');
      skyGrad.addColorStop(1, '#090d16');
    } else if (THEME.id === 'catch') {
      skyGrad.addColorStop(0, '#1e1b4b');
      skyGrad.addColorStop(0.42, '#4338ca');
      skyGrad.addColorStop(0.74, '#be185d');
      skyGrad.addColorStop(1, '#14532d');
    } else if (THEME.id === 'ocean') {
      skyGrad.addColorStop(0, '#0c4a6e');
      skyGrad.addColorStop(0.45, '#0369a1');
      skyGrad.addColorStop(0.85, '#0f766e');
      skyGrad.addColorStop(1, '#042f2e');
    } else {
      skyGrad.addColorStop(0, '#020617');
      skyGrad.addColorStop(0.42, '#1e1b4b');
      skyGrad.addColorStop(0.76, '#0f172a');
      skyGrad.addColorStop(1, '#020617');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Layer 2: Sun / Moon Glow & Clouds or Stars
    const sunX = 310;
    const sunY = 92;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 95);
    sunGlow.addColorStop(0, THEME.id === 'racing' || THEME.id === 'catch' ? 'rgba(253, 224, 71, 0.85)' : 'rgba(125, 211, 252, 0.72)');
    sunGlow.addColorStop(0.4, THEME.id === 'racing' || THEME.id === 'catch' ? 'rgba(244, 114, 182, 0.25)' : 'rgba(56, 189, 248, 0.22)');
    sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 95, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = THEME.id === 'racing' || THEME.id === 'catch' ? '#fef08a' : '#e0f2fe';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
    ctx.fill();

    if (THEME.id === 'space' || THEME.id === 'racing') {
      for (let i = 0; i < 24; i++) {
        const sx = (i * 53) % canvas.width;
        const sy = (i * 37) % 165;
        const tw = 0.35 + Math.abs(Math.sin(frameCount * 0.04 + i)) * 0.65;
        ctx.fillStyle = 'rgba(255,255,255,' + tw + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, i % 3 === 0 ? 1.8 : 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (THEME.id !== 'ocean' && THEME.id !== 'space') {
      for (let c = 0; c < clouds.length; c++) {
        const cl = clouds[c];
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath();
        ctx.arc(cl.x, cl.y, 16 * cl.scale, 0, Math.PI * 2);
        ctx.arc(cl.x + 16 * cl.scale, cl.y - 6 * cl.scale, 20 * cl.scale, 0, Math.PI * 2);
        ctx.arc(cl.x + 34 * cl.scale, cl.y, 15 * cl.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Layer 3: Far Parallax Silhouettes (Hills / City Skyline / Coral Ridge)
    if (THEME.id === 'racing' || THEME.id === 'space') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      const bW = 36;
      for (let i = 0; i < 13; i++) {
        const bx = i * bW - ((bgScroll * 0.12) % bW);
        const bh = 48 + ((i * 29) % 68);
        ctx.fillRect(bx, horizonY - bh, bW - 3, bh + 12);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(251, 191, 36, 0.35)';
        for (let wy = horizonY - bh + 8; wy < horizonY - 8; wy += 12) {
          ctx.fillRect(bx + 6, wy, 5, 6);
          ctx.fillRect(bx + 18, wy, 5, 6);
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      }
    } else {
      ctx.fillStyle = THEME.id === 'forest' ? 'rgba(6, 78, 59, 0.75)' : THEME.id === 'ocean' ? 'rgba(12, 74, 110, 0.65)' : 'rgba(49, 46, 129, 0.65)';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      for (let x = 0; x <= canvas.width; x += 20) {
        const py = horizonY - 38 - Math.sin((x + bgScroll * 0.1) * 0.022) * 26;
        ctx.lineTo(x, py);
      }
      ctx.lineTo(canvas.width, horizonY + 24);
      ctx.closePath();
      ctx.fill();
    }

    // Layer 4: Textured Scrolling Play Surface & Perspective Motion Lines
    if (THEME.id === 'racing') {
      const roadGrad = ctx.createLinearGradient(0, horizonY - 20, 0, canvas.height);
      roadGrad.addColorStop(0, '#1e293b');
      roadGrad.addColorStop(1, '#090d16');
      ctx.fillStyle = roadGrad;
      ctx.fillRect(36, horizonY - 10, canvas.width - 72, canvas.height - horizonY + 20);

      // Guardrails & Rumble Strips
      for (let ry = (roadOffset % 40) - 40; ry < canvas.height + 40; ry += 40) {
        const isRed = Math.floor((ry + 40) / 40) % 2 === 0;
        ctx.fillStyle = isRed ? '#ef4444' : '#f8fafc';
        ctx.fillRect(32, ry, 7, 22);
        ctx.fillRect(canvas.width - 39, ry, 7, 22);
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 3;
      ctx.setLineDash([28, 32]);
      ctx.lineDashOffset = -roadOffset;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 3, horizonY - 10);
      ctx.lineTo(canvas.width / 3, canvas.height);
      ctx.moveTo((canvas.width * 2) / 3, horizonY - 10);
      ctx.lineTo((canvas.width * 2) / 3, canvas.height);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (THEME.id === 'forest') {
      const trailGrad = ctx.createLinearGradient(0, horizonY, 0, canvas.height);
      trailGrad.addColorStop(0, '#065f46');
      trailGrad.addColorStop(1, '#022c22');
      ctx.fillStyle = trailGrad;
      ctx.fillRect(0, horizonY, canvas.width, canvas.height - horizonY);

      const dirtGrad = ctx.createLinearGradient(46, horizonY, 46, canvas.height);
      dirtGrad.addColorStop(0, '#78350f');
      dirtGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = dirtGrad;
      ctx.beginPath();
      drawRound(46, horizonY - 4, canvas.width - 92, canvas.height - horizonY + 12, 16);
      ctx.fill();

      // Scrolling forest trees, grass blades & trail pebbles
      for (let y = (roadOffset % 60) - 60; y < canvas.height + 60; y += 60) {
        if (y > horizonY - 20) {
          ctx.fillStyle = '#573b22';
          ctx.beginPath();
          drawRound(16, y - 4, 8, 22, 3);
          drawRound(canvas.width - 24, y + 20, 8, 22, 3);
          ctx.fill();

          ctx.fillStyle = '#047857';
          ctx.beginPath();
          ctx.arc(20, y - 6, 22, 0, Math.PI * 2);
          ctx.arc(canvas.width - 20, y + 19, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(16, y - 10, 12, 0, Math.PI * 2);
          ctx.arc(canvas.width - 24, y + 15, 12, 0, Math.PI * 2);
          ctx.fill();

          // Grass blades along trail borders
          const sway = Math.sin(frameCount * 0.08 + y) * 3;
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(46, y + 12);
          ctx.quadraticCurveTo(42 + sway, y + 2, 39 + sway, y - 2);
          ctx.moveTo(48, y + 12);
          ctx.quadraticCurveTo(50 + sway, y + 3, 52 + sway, y - 1);
          ctx.moveTo(canvas.width - 46, y + 34);
          ctx.quadraticCurveTo(canvas.width - 42 + sway, y + 24, canvas.width - 39 + sway, y + 20);
          ctx.stroke();

          // Textured path pebbles
          ctx.fillStyle = 'rgba(254, 243, 199, 0.22)';
          ctx.beginPath();
          ctx.ellipse(125 + ((y * 13) % 140), y + 16, 6, 3, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      ctx.setLineDash([20, 40]);
      ctx.lineDashOffset = -roadOffset;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, horizonY);
      ctx.lineTo(canvas.width / 2, canvas.height);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (THEME.id === 'catch') {
      // Cozy evening grass field at ground level
      const lawnGrad = ctx.createLinearGradient(0, 490, 0, canvas.height);
      lawnGrad.addColorStop(0, '#16a34a');
      lawnGrad.addColorStop(1, '#052e16');
      ctx.fillStyle = lawnGrad;
      ctx.fillRect(0, 495, canvas.width, canvas.height - 495);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 495);
      ctx.lineTo(canvas.width, 495);
      ctx.stroke();
    } else if (THEME.id === 'ocean') {
      // Sunlit underwater caustic waves
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.lineWidth = 2;
      for (let w = 0; w < 6; w++) {
        ctx.beginPath();
        const wy = 240 + w * 55;
        for (let x = 0; x <= canvas.width; x += 20) {
          const y = wy + Math.sin(x * 0.04 + frameCount * 0.05 + w) * 8;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 548, canvas.width, 52);
    } else {
      // Cyber Starfield Grid Deck
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.lineWidth = 1.2;
      for (let gx = 0; gx <= canvas.width; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(canvas.width / 2 + (gx - canvas.width / 2) * 0.45, horizonY);
        ctx.lineTo(gx, canvas.height);
        ctx.stroke();
      }
      for (let gy = horizonY + (roadOffset % 30); gy < canvas.height; gy += 30) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(canvas.width, gy);
        ctx.stroke();
      }
    }

    // Ambient Floating Particles (fireflies / bubbles / star streaks)
    for (let i = 0; i < bgParticles.length; i++) {
      const s = bgParticles[i];
      ctx.fillStyle = THEME.id === 'forest'
        ? 'rgba(167, 243, 208, ' + s.opacity + ')'
        : THEME.id === 'ocean'
        ? 'rgba(186, 230, 253, ' + s.opacity + ')'
        : 'rgba(255, 255, 255, ' + s.opacity + ')';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function renderCollectible(g) {
    ctx.save();
    ctx.translate(g.x, g.y);

    // Outer Halo Glow
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, g.radius * 1.9);
    halo.addColorStop(0, g.isSuper ? 'rgba(251, 191, 36, 0.65)' : 'rgba(250, 204, 21, 0.45)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, g.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // 3D Coin Rotation Foreshortening
    const spinScale = Math.max(0.24, Math.abs(Math.cos(g.rotation)));
    ctx.scale(spinScale, 1);

    const coinGrad = ctx.createLinearGradient(-g.radius, -g.radius, g.radius, g.radius);
    if (g.isSuper) {
      coinGrad.addColorStop(0, '#fef08a');
      coinGrad.addColorStop(0.5, '#f59e0b');
      coinGrad.addColorStop(1, '#ec4899');
    } else {
      coinGrad.addColorStop(0, '#fef9c3');
      coinGrad.addColorStop(0.55, '#fbbf24');
      coinGrad.addColorStop(1, '#d97706');
    }

    ctx.fillStyle = coinGrad;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner Embossed Rim & Shine
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, g.radius * 0.65, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-g.radius * 0.28, -g.radius * 0.28, g.radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderHazard(h) {
    ctx.save();
    ctx.translate(h.x, h.y);

    // Subtle ground shadow beneath hazard
    ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, h.radius + 6, h.radius * 0.9, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (THEME.id === 'racing') {
      // Detailed Oncoming Rival Supercar (Zero plain boxes)
      ctx.fillStyle = '#0f172a';
      [[-17, -17], [12, -17], [-17, 8], [12, 8]].forEach(function(pos) {
        ctx.beginPath();
        drawRound(pos[0], pos[1], 5, 11, 2);
        ctx.fill();
      });

      const carGrad = ctx.createLinearGradient(-14, -22, 14, 22);
      carGrad.addColorStop(0, '#f87171');
      carGrad.addColorStop(0.6, '#dc2626');
      carGrad.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = carGrad;
      ctx.strokeStyle = '#1e1b2e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      drawRound(-14, -22, 28, 44, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      drawRound(-10, -7, 20, 14, 4);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(-8, 18, 3.5, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(8, 18, 3.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (THEME.id === 'catch') {
      // Angry Cartoon Bomb with Lit Spark Fuse
      const bGrad = ctx.createRadialGradient(-5, -5, 2, 0, 0, h.radius);
      bGrad.addColorStop(0, '#475569');
      bGrad.addColorStop(0.7, '#1e293b');
      bGrad.addColorStop(1, '#020617');
      ctx.fillStyle = bGrad;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, h.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Angry eyes
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-5, 1, 2.6, 0, Math.PI * 2);
      ctx.arc(5, 1, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -3);
      ctx.lineTo(-2, -1);
      ctx.moveTo(8, -3);
      ctx.lineTo(2, -1);
      ctx.stroke();

      // Fuse & flickering spark
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(2, -h.radius * 0.75);
      ctx.quadraticCurveTo(9, -h.radius - 4, 12, -h.radius + 1);
      ctx.stroke();

      ctx.fillStyle = frameCount % 4 < 2 ? '#fde047' : '#f97316';
      ctx.beginPath();
      ctx.arc(12, -h.radius + 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Spiked Expressive Grumpy Obstacle / Boulder / Reef Mine (with spikes & face!)
      ctx.rotate(h.rotation);

      // Outer Spikes
      ctx.fillStyle = THEME.hazardColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      for (let s = 0; s < 8; s++) {
        const ang = (s / 8) * Math.PI * 2;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-4, -h.radius * 0.78);
        ctx.lineTo(0, -h.radius * 1.24);
        ctx.lineTo(4, -h.radius * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      const rockGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, h.radius);
      if (THEME.id === 'forest') {
        rockGrad.addColorStop(0, '#d97706');
        rockGrad.addColorStop(0.65, '#92400e');
        rockGrad.addColorStop(1, '#451a03');
      } else if (THEME.id === 'ocean') {
        rockGrad.addColorStop(0, '#f43f5e');
        rockGrad.addColorStop(0.7, '#9f1239');
        rockGrad.addColorStop(1, '#4c0519');
      } else {
        rockGrad.addColorStop(0, '#94a3b8');
        rockGrad.addColorStop(0.65, '#475569');
        rockGrad.addColorStop(1, '#0f172a');
      }
      ctx.fillStyle = rockGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Un-rotate face so angry eyes stay upright & expressive!
      ctx.rotate(-h.rotation);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-5, -2, 3.2, 0, Math.PI * 2);
      ctx.arc(5, -2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-5, -2, 1.5, 0, Math.PI * 2);
      ctx.arc(5, -2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(-2, -4);
      ctx.moveTo(8, -6);
      ctx.lineTo(2, -4);
      ctx.moveTo(-5, 5);
      ctx.quadraticCurveTo(0, 2, 5, 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderPlayer() {
    if (gameState !== STATE_PLAYING && gameState !== STATE_PAUSED) return;

    // Dynamic Ground Contact Shadow (shrinks smoothly as player jumps higher)
    const shadowScale = Math.max(0.42, 1 - player.jumpOffset / 130);
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, ' + (0.44 * shadowScale) + ')';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 26, 26 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(player.x, player.y - player.jumpOffset);
    ctx.rotate(player.tilt);
    ctx.scale(player.scaleX, player.scaleY);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (player.invincibleTimer > 0 && Math.floor(player.invincibleTimer / 6) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const ink = '#0f172a';
    const isBlinking = frameCount % 140 < 8;

    if (THEME.heroType === 'elephant') {
      // Expressive Multi-Part Animated Cartoon Elephant (Curved Trunk, Big Flapping Ears, Tusks, Eyes, 4 Walking Legs)
      const legStride = player.jumpOffset > 3 ? 4 : Math.sin(player.runCycle * 1.15) * 6;
      const earFlap = Math.sin(frameCount * 0.16) * 0.18;
      const trunkSwing = Math.sin(frameCount * 0.14) * 5;

      // Tail
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, 6);
      ctx.quadraticCurveTo(-27, 4 + Math.sin(frameCount * 0.2) * 4, -26, 15);
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(-26, 16, 3, 0, Math.PI * 2);
      ctx.fill();

      // Back Legs (2 of 4)
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      drawRound(-15, 8, 9, 17 - legStride * 0.45, 4);
      drawRound(6, 8, 9, 17 + legStride * 0.45, 4);
      ctx.fill();
      ctx.stroke();

      // Big Flapping Ears (Left & Right)
      [-1, 1].forEach(function(side) {
        ctx.save();
        ctx.translate(side * 14, -14);
        ctx.rotate(side * (-0.25 + earFlap));
        ctx.fillStyle = '#94a3b8';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(side * 9, 2, 13, 16, side * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fbcfe8';
        ctx.beginPath();
        ctx.ellipse(side * 9, 3, 7, 10, side * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Shaded Plump Elephant Body
      const elBody = ctx.createRadialGradient(-5, -2, 4, 0, 2, 24);
      elBody.addColorStop(0, '#cbd5e1');
      elBody.addColorStop(0.55, '#94a3b8');
      elBody.addColorStop(1, '#475569');
      ctx.fillStyle = elBody;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 20, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Front Legs (2 of 4) with Cute Toenails
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      drawRound(-12, 10, 9, 17 + legStride * 0.45, 4);
      drawRound(3, 10, 9, 17 - legStride * 0.45, 4);
      ctx.fill();
      ctx.stroke();

      // Head
      const elHead = ctx.createRadialGradient(-4, -18, 3, 0, -14, 18);
      elHead.addColorStop(0, '#e2e8f0');
      elHead.addColorStop(0.55, '#94a3b8');
      elHead.addColorStop(1, '#64748b');
      ctx.fillStyle = elHead;
      ctx.beginPath();
      ctx.arc(0, -14, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cute White Ivory Tusks
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      [-1, 1].forEach(function(side) {
        ctx.beginPath();
        ctx.moveTo(side * 6, -6);
        ctx.quadraticCurveTo(side * 14, -2, side * 12, -9);
        ctx.quadraticCurveTo(side * 10, -7, side * 6, -9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });

      // Expressive Eyes with Bright Catchlights & Blink
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-6.5, -17, 3.8, isBlinking ? 0.8 : 4.4, 0, 0, Math.PI * 2);
      ctx.ellipse(6.5, -17, 3.8, isBlinking ? 0.8 : 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!isBlinking) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(-6.2, -16.8, 2.1, 0, Math.PI * 2);
        ctx.arc(6.8, -16.8, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-7, -17.8, 0.9, 0, Math.PI * 2);
        ctx.arc(6, -17.8, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rosy Cheeks
      ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-10.5, -11, 3.4, 2, 0, 0, Math.PI * 2);
      ctx.ellipse(10.5, -11, 3.4, 2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Curved Swinging Elephant Trunk
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.quadraticCurveTo(trunkSwing * 0.5, 4, 8 + trunkSwing, 10);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.quadraticCurveTo(trunkSwing * 0.5, 4, 8 + trunkSwing, 10);
      ctx.stroke();
      ctx.fillStyle = '#f9a8d4';
      ctx.beginPath();
      ctx.arc(8 + trunkSwing, 10, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (THEME.heroType === 'lion') {
      // Animated Cartoon Jungle Lion (Scalloped Golden Mane, 4 Paws, Tail, Expressive Blinking Eyes)
      const legSwing = Math.sin(player.runCycle * 1.1) * 6;
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-14, 6);
      ctx.quadraticCurveTo(-24, -4 + Math.sin(frameCount * 0.2) * 5, -22, -10);
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      drawRound(-13, 8, 8, 17 + legSwing * 0.4, 4);
      drawRound(5, 8, 8, 17 - legSwing * 0.4, 4);
      ctx.fill();
      ctx.stroke();

      const bodyGr = ctx.createRadialGradient(-4, 0, 3, 0, 2, 18);
      bodyGr.addColorStop(0, '#fde047');
      bodyGr.addColorStop(1, '#d97706');
      ctx.fillStyle = bodyGr;
      ctx.beginPath();
      ctx.ellipse(0, 3, 16, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Fluffy Golden Mane Petals
      ctx.fillStyle = '#b45309';
      for (let m = 0; m < 10; m++) {
        const ang = (m / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 14, -14 + Math.sin(ang) * 14, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Face
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, -14, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-5, -16, 3.4, isBlinking ? 0.8 : 4, 0, 0, Math.PI * 2);
      ctx.ellipse(5, -16, 3.4, isBlinking ? 0.8 : 4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!isBlinking) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(-5, -16, 1.9, 0, Math.PI * 2);
        ctx.arc(5, -16, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(0, -11, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (THEME.heroType === 'bird') {
      // Animated Soaring Bird / Eagle Hero (Flapping Feathered Wings, Tail, Curved Beak, Shine Eyes)
      const wingFlap = Math.sin(frameCount * 0.25) * 12;
      ctx.fillStyle = '#0284c7';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      [-1, 1].forEach(function(side) {
        ctx.beginPath();
        ctx.moveTo(side * 6, -2);
        ctx.quadraticCurveTo(side * 24, -14 + wingFlap, side * 28, 4 + wingFlap * 0.5);
        ctx.quadraticCurveTo(side * 16, 8, side * 6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });

      const bGr = ctx.createRadialGradient(-3, -4, 3, 0, 0, 18);
      bGr.addColorStop(0, '#7dd3fc');
      bGr.addColorStop(1, '#0369a1');
      ctx.fillStyle = bGr;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.lineTo(0, -28);
      ctx.lineTo(4, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-5, -9, 3.2, isBlinking ? 0.8 : 3.8, 0, 0, Math.PI * 2);
      ctx.ellipse(5, -9, 3.2, isBlinking ? 0.8 : 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!isBlinking) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(-5, -9, 1.8, 0, Math.PI * 2);
        ctx.arc(5, -9, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (THEME.id === 'racing') {
      // Headlight beam cones onto track
      const beam = ctx.createLinearGradient(0, -24, 0, -90);
      beam.addColorStop(0, 'rgba(254, 249, 195, 0.45)');
      beam.addColorStop(1, 'rgba(254, 249, 195, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-11, -22);
      ctx.lineTo(-22, -90);
      ctx.lineTo(22, -90);
      ctx.lineTo(11, -22);
      ctx.closePath();
      ctx.fill();

      // Animated Wheels
      ctx.fillStyle = '#020617';
      [[-18, -17], [13, -17], [-18, 7], [13, 7]].forEach(function(pos) {
        ctx.beginPath();
        drawRound(pos[0], pos[1], 5, 11, 2);
        ctx.fill();
      });

      // Metallic Gradient Car Hull
      const hull = ctx.createLinearGradient(-15, -24, 15, 24);
      hull.addColorStop(0, '#22d3ee');
      hull.addColorStop(0.5, '#0284c7');
      hull.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = hull;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      drawRound(-15, -24, 30, 48, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      drawRound(-10, -10, 20, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(-8, -22, 3.5, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(8, -22, 3.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (THEME.id === 'forest') {
      // Expressive Illustrated Jungle Runner (Body, Headband, Blinking Eyes, Animated Legs)
      const legSwing = Math.sin(player.runCycle) * 7;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.fillStyle = '#064e3b';
      ctx.beginPath();
      drawRound(-11, 8, 9, 16 + legSwing * 0.4, 4);
      drawRound(2, 8, 9, 16 - legSwing * 0.4, 4);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-10, -16);
      ctx.quadraticCurveTo(-22, -14 + Math.sin(frameCount * 0.2) * 5, -26, -8);
      ctx.stroke();

      const tGrad = ctx.createLinearGradient(-14, -6, 14, 14);
      tGrad.addColorStop(0, '#34d399');
      tGrad.addColorStop(1, '#047857');
      ctx.fillStyle = tGrad;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      drawRound(-14, -6, 28, 20, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f4c39a';
      ctx.beginPath();
      ctx.arc(0, -15, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      drawRound(-13, -22, 26, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-5, -14, 3.5, isBlinking ? 0.8 : 4, 0, 0, Math.PI * 2);
      ctx.ellipse(5, -14, 3.5, isBlinking ? 0.8 : 4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!isBlinking) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(-5, -14, 1.8, 0, Math.PI * 2);
        ctx.arc(5, -14, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (THEME.id === 'catch') {
      // Expressive Character Peeking Behind Woven Basket
      ctx.fillStyle = '#f4c39a';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -13, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(-4.5, -14, isBlinking ? 1 : 2.3, 0, Math.PI * 2);
      ctx.arc(4.5, -14, isBlinking ? 1 : 2.3, 0, Math.PI * 2);
      ctx.fill();

      const bskGrad = ctx.createLinearGradient(-26, -4, 26, 18);
      bskGrad.addColorStop(0, '#fbbf24');
      bskGrad.addColorStop(1, '#b45309');
      ctx.fillStyle = bskGrad;
      ctx.beginPath();
      drawRound(-26, -3, 52, 21, 9);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.lineTo(22, 4);
      ctx.moveTo(-20, 11);
      ctx.lineTo(20, 11);
      ctx.stroke();
    } else if (THEME.id === 'ocean') {
      // Detailed Reef Explorer Craft with Visible Pilot
      const hullGrad = ctx.createLinearGradient(-16, -24, 16, 24);
      hullGrad.addColorStop(0, '#38bdf8');
      hullGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(0, -6, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(-3, -7, 1.8, 0, Math.PI * 2);
      ctx.arc(3, -7, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Detailed Multi-Part Cyber Starfighter + Pilot Visor
      const wingGrad = ctx.createLinearGradient(-22, -22, 22, 22);
      wingGrad.addColorStop(0, '#38bdf8');
      wingGrad.addColorStop(0.55, '#0ea5e9');
      wingGrad.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(22, 16);
      ctx.lineTo(8, 12);
      ctx.lineTo(0, 18);
      ctx.lineTo(-8, 12);
      ctx.lineTo(-22, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(0, -4, 7, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      drawRound(-5, -8, 10, 4, 2);
      ctx.fill();
    }

    if (player.invincibleTimer > 0) {
      ctx.strokeStyle = THEME.accentColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 31, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTimer > 0) {
      const dx = (Math.random() - 0.5) * 8;
      const dy = (Math.random() - 0.5) * 8;
      ctx.translate(dx, dy);
    }

    ctx.clearRect(-12, -12, canvas.width + 24, canvas.height + 24);
    renderBackground();

    // Shockwave Rings
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles & Sparkles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (p.sparkle) {
        ctx.moveTo(p.x, p.y - p.radius * 1.6);
        ctx.lineTo(p.x + p.radius * 1.1, p.y);
        ctx.lineTo(p.x, p.y + p.radius * 1.6);
        ctx.lineTo(p.x - p.radius * 1.1, p.y);
        ctx.closePath();
      } else {
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    // Collectibles & Hazards
    for (let i = 0; i < collectibles.length; i++) renderCollectible(collectibles[i]);
    for (let i = 0; i < hazards.length; i++) renderHazard(hazards[i]);

    renderPlayer();

    // Floating Score & Combo Popups with High-Contrast Outline
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < floatingTexts.length; i++) {
      const ft = floatingTexts[i];
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Wave Up Banner
    if (waveBannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, waveBannerTimer / 25);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      drawRound(canvas.width / 2 - 90, 95, 180, 42, 12);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(THEME.waveBanner + ' ' + wave, canvas.width / 2, 121);
      ctx.restore();
    }

    if (hitFlashTimer > 0) {
      ctx.fillStyle = 'rgba(239, 68, 68, ' + (hitFlashTimer / 28) + ')';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.restore();
  }

  function loop() {
    update();
    render();
    requestAnimationFrame(loop);
  }

  btnStart?.addEventListener('click', startGame);
  btnResume?.addEventListener('click', pauseGame);
  btnRestart?.addEventListener('click', startGame);
  btnPauseRestart?.addEventListener('click', startGame);
  btnQuickRestart?.addEventListener('click', startGame);
  btnPause?.addEventListener('click', pauseGame);

  btnSound?.addEventListener('click', function() {
    soundEnabled = !soundEnabled;
    btnSound.textContent = soundEnabled ? '🔊' : '🔇';
  });

  function bindTouch(btn, onDown, onUp) {
    if (!btn) return;
    btn.addEventListener('touchstart', function(e) {
      e.preventDefault();
      initAudio();
      onDown();
    }, { passive: false });
    btn.addEventListener('touchend', function(e) {
      e.preventDefault();
      onUp();
    }, { passive: false });
    btn.addEventListener('touchcancel', function() {
      onUp();
    });
    btn.addEventListener('mousedown', function(e) {
      e.preventDefault();
      initAudio();
      onDown();
    });
    btn.addEventListener('mouseup', function() {
      onUp();
    });
    btn.addEventListener('mouseleave', function() {
      onUp();
    });
  }

  bindTouch(btnLeft, function() { keys.left = true; }, function() { keys.left = false; });
  bindTouch(btnRight, function() { keys.right = true; }, function() { keys.right = false; });
  bindTouch(btnJump, triggerJump, function() {});
  bindTouch(btnAction, function() { keys.boost = true; }, function() { keys.boost = false; });

  function movePlayerToClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const scaleX = canvas.width / rect.width;
    const touchX = (clientX - rect.left) * scaleX;
    player.x = Math.max(24, Math.min(canvas.width - 24, touchX));
  }

  let touchStartY = 0;
  canvas.addEventListener('touchstart', function(e) {
    e.preventDefault();
    initAudio();
    if (gameState === STATE_START) {
      startGame();
      return;
    }
    if (e.touches.length > 0) {
      touchStartY = e.touches[0].clientY;
      movePlayerToClientX(e.touches[0].clientX);
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', function(e) {
    e.preventDefault();
    if (gameState !== STATE_PLAYING) return;
    if (e.touches.length > 0) {
      movePlayerToClientX(e.touches[0].clientX);
      if (touchStartY - e.touches[0].clientY > 36) {
        triggerJump();
        touchStartY = e.touches[0].clientY;
      }
    }
  }, { passive: false });

  let mouseDragging = false;
  canvas.addEventListener('mousedown', function(e) {
    mouseDragging = true;
    initAudio();
    if (gameState === STATE_PLAYING) movePlayerToClientX(e.clientX);
  });
  canvas.addEventListener('mousemove', function(e) {
    if (mouseDragging && gameState === STATE_PLAYING) movePlayerToClientX(e.clientX);
  });
  window.addEventListener('mouseup', function() {
    mouseDragging = false;
  });

  window.addEventListener('keydown', function(e) {
    initAudio();
    if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    if (e.code === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      triggerJump();
      e.preventDefault();
    }
    if (e.code === 'Space') {
      keys.boost = true;
      e.preventDefault();
    }
    if (e.code === 'KeyP') pauseGame();
  });

  window.addEventListener('keyup', function(e) {
    if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    if (e.code === 'Space') keys.boost = false;
  });

  requestAnimationFrame(loop);
})();
`;

  const stylesCss = `/* Arcade Retro Styling */
canvas {
  image-rendering: -webkit-optimize-contrast;
  image-rendering: crisp-edges;
  touch-action: none;
}

button {
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}
`;

  const readmeMd = `# ${gameTitle}

Playable HTML5 Canvas Arcade Game generated by ZENVORA AI.

Prompt: "${prompt}"

## Features
- Adaptive Theme Engine (${theme.id}) tailored to your game prompt
- HTML5 Canvas 60 FPS Game Loop with Wave Progression & Combo Multipliers
- Live Score, High Score, Survival Timer, Wave Level, and Lives HUD
- Screen Shake, Hit Flash, Floating Score Popups, and Particle Explosions
- Built-in Web Audio API Sound Synthesizer ($0 external assets, 100% offline)
- Full Touch Buttons, Canvas Swipe/Drag, and Keyboard Controls
- Sandbox-safe High Score persistence

## Controls
- **Mobile Touch**: Hold ◀ / ▶ buttons, or drag/swipe your finger across the canvas. Hold ${theme.actionLabel} for hyper-speed.
- **Desktop Keyboard**: Left/Right Arrow or A/D to steer, Space/Up/W to boost, P to pause.
`;

  const replitConfig = `run = "npx serve ."
entrypoint = "index.html"
[nix]
channel = "stable-24_05"
`;

  const n8nWorkflow = JSON.stringify({
    name: `${gameTitle} Leaderboard Sync`,
    nodes: [
      {
        parameters: {
          httpMethod: "POST",
          path: "game-highscore",
          responseMode: "lastNode",
          options: {}
        },
        id: "webhook-trigger",
        name: "Game Score Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 1,
        position: [250, 300]
      },
      {
        parameters: {
          jsCode: "const data = $input.all()[0].json.body || $input.all()[0].json;\nconst score = Number(data.score) || 0;\nconst player = data.player || 'Player';\nreturn [{\n  json: {\n    status: 'recorded',\n    timestamp: new Date().toISOString(),\n    player: player,\n    score: score,\n    rank: score > 1000 ? 'Master' : 'Challenger'\n  }\n}];"
        },
        id: "record-score",
        name: "Record Score",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [480, 300]
      },
      {
        parameters: {
          respondWith: "json",
          responseBody: "={\n  \"ok\": true,\n  \"message\": \"High score submitted to leaderboard!\"\n}"
        },
        id: "respond-webhook",
        name: "Respond to Webhook",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1,
        position: [700, 300]
      }
    ],
    connections: {
      "Game Score Webhook": {
        main: [[{ node: "Record Score", type: "main", index: 0 }]]
      },
      "Record Score": {
        main: [[{ node: "Respond to Webhook", type: "main", index: 0 }]]
      }
    }
  }, null, 2);

  const manifestJson = JSON.stringify({
    name: gameTitle,
    short_name: gameTitle.slice(0, 12),
    start_url: "./index.html",
    display: "standalone",
    orientation: "portrait",
    background_color: "#020617",
    theme_color: theme.accentColor
  }, null, 2);

  return {
    'index.html': indexHtml,
    'game.js': gameJs,
    'styles.css': stylesCss,
    'manifest.json': manifestJson,
    '.replit': replitConfig,
    'n8n-workflow.json': n8nWorkflow,
    'README.md': readmeMd,
  };
}

/**
 * Executes Automated Diagnostics on any project's files
 */
export function analyzeProjectDiagnostics(
  projectType: AppBuilderProjectType,
  files: Record<string, string>
): AppBuilderDiagnostic[] {
  const diagnostics: AppBuilderDiagnostic[] = [];
  const fileNames = Object.keys(files);

  if (projectType === 'website' || projectType === 'fullstack') {
    // 1. Structure check
    if (!files['index.html']) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'structure',
        severity: 'error',
        file: 'index.html',
        message: 'Missing main entrypoint index.html',
      });
    } else {
      const html = files['index.html'];

      // Tag balance check
      const hasOpenHtml = /<html[\s>]/i.test(html);
      const hasCloseHtml = /<\/html>/i.test(html);
      if (hasOpenHtml && !hasCloseHtml) {
        diagnostics.push({
          id: crypto.randomUUID(),
          type: 'syntax',
          severity: 'error',
          file: 'index.html',
          message: 'Unclosed <html> tag in index.html',
        });
      }

      const hasOpenBody = /<body[\s>]/i.test(html);
      const hasCloseBody = /<\/body>/i.test(html);
      if (hasOpenBody && !hasCloseBody) {
        diagnostics.push({
          id: crypto.randomUUID(),
          type: 'syntax',
          severity: 'error',
          file: 'index.html',
          message: 'Unclosed <body> tag in index.html',
        });
      }

      // Viewport meta check
      if (!/<meta[^>]*name=["']viewport["']/i.test(html)) {
        diagnostics.push({
          id: crypto.randomUUID(),
          type: 'structure',
          severity: 'warning',
          file: 'index.html',
          message: 'Missing viewport meta tag for mobile responsiveness',
        });
      }

      // Tailwind or CSS check
      if (!html.includes('tailwindcss') && !html.includes('styles.css') && !html.includes('<style')) {
        diagnostics.push({
          id: crypto.randomUUID(),
          type: 'resource',
          severity: 'info',
          file: 'index.html',
          message: 'No external or inline CSS/Tailwind framework detected',
        });
      }
    }

    // 2. JS files check
    for (const [filename, content] of Object.entries(files)) {
      if (filename.endsWith('.js')) {
        // Balance check for brackets
        const openBraces = (content.match(/\{/g) || []).length;
        const closeBraces = (content.match(/\}/g) || []).length;
        if (openBraces !== closeBraces) {
          diagnostics.push({
            id: crypto.randomUUID(),
            type: 'syntax',
            severity: 'error',
            file: filename,
            message: `Mismatched curly braces in ${filename} (${openBraces} opened, ${closeBraces} closed)`,
          });
        }
      }
    }
  }

  if (projectType === 'game') {
    if (!files['index.html']) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'structure',
        severity: 'error',
        file: 'index.html',
        message: 'Missing main entrypoint index.html',
      });
    } else {
      const html = files['index.html'];
      if (!html.includes('<canvas')) {
        diagnostics.push({
          id: crypto.randomUUID(),
          type: 'structure',
          severity: 'warning',
          file: 'index.html',
          message: 'No HTML5 <canvas> element found in game entrypoint',
        });
      }
    }
    for (const [filename, content] of Object.entries(files)) {
      if (filename.endsWith('.js')) {
        const openBraces = (content.match(/\{/g) || []).length;
        const closeBraces = (content.match(/\}/g) || []).length;
        if (openBraces !== closeBraces) {
          diagnostics.push({
            id: crypto.randomUUID(),
            type: 'syntax',
            severity: 'error',
            file: filename,
            message: `Mismatched curly braces in ${filename} (${openBraces} opened, ${closeBraces} closed)`,
          });
        }
      }
    }
  }

  if (projectType === 'android') {
    if (files['index.html']) {
      for (const [filename, content] of Object.entries(files)) {
        if (filename.endsWith('.js')) {
          const openBraces = (content.match(/\{/g) || []).length;
          const closeBraces = (content.match(/\}/g) || []).length;
          if (openBraces !== closeBraces) {
            diagnostics.push({
              id: crypto.randomUUID(),
              type: 'syntax',
              severity: 'error',
              file: filename,
              message: `Mismatched curly braces in ${filename} (${openBraces} opened, ${closeBraces} closed)`,
            });
          }
        }
      }
    }

    const hasManifest = fileNames.some(f => f.endsWith('AndroidManifest.xml'));
    if (!hasManifest) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'structure',
        severity: 'error',
        file: 'app/src/main/AndroidManifest.xml',
        message: 'Missing AndroidManifest.xml',
      });
    }

    const hasMainActivity = fileNames.some(f => f.endsWith('MainActivity.kt'));
    if (!hasMainActivity) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'structure',
        severity: 'error',
        file: 'app/src/main/java/.../MainActivity.kt',
        message: 'Missing MainActivity.kt entrypoint',
      });
    }

    const hasGradle = fileNames.some(f => f.includes('build.gradle'));
    if (!hasGradle) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'structure',
        severity: 'error',
        file: 'build.gradle.kts',
        message: 'Missing build.gradle.kts build configuration',
      });
    }
  }

  // Security check across all files
  for (const [filename, content] of Object.entries(files)) {
    if (/AIza[0-9A-Za-z-_]{35}/.test(content) || /sk-[a-zA-Z0-9]{32,}/.test(content)) {
      diagnostics.push({
        id: crypto.randomUUID(),
        type: 'security',
        severity: 'error',
        file: filename,
        message: `Exposed secret or API key pattern detected in ${filename}`,
      });
    }
  }

  return diagnostics;
}

/**
 * Auto-Repair Engine: Fixes defective files and returns updated file dictionary
 */
export function autoRepairProject(
  projectType: AppBuilderProjectType,
  files: Record<string, string>,
  diagnostics: AppBuilderDiagnostic[]
): {
  repairedFiles: Record<string, string>;
  repairedDiagnostics: AppBuilderDiagnostic[];
} {
  const updatedFiles = { ...files };
  const updatedDiagnostics: AppBuilderDiagnostic[] = [];

  for (const diag of diagnostics) {
    let repaired = false;

    if (diag.message.includes('Missing main entrypoint index.html')) {
      if (projectType === 'game') {
        const generated = buildDeterministicGame('Repaired Game', 'arcade', 'en', 'Auto-repaired game');
        updatedFiles['index.html'] = generated['index.html'];
        if (!updatedFiles['game.js']) updatedFiles['game.js'] = generated['game.js'];
        if (!updatedFiles['styles.css']) updatedFiles['styles.css'] = generated['styles.css'];
      } else {
        const generated = buildDeterministicWebsite('Repaired Project', 'general', 'en', 'Auto-repaired website');
        updatedFiles['index.html'] = generated['index.html'];
        if (!updatedFiles['styles.css']) updatedFiles['styles.css'] = generated['styles.css'];
        if (!updatedFiles['app.js']) updatedFiles['app.js'] = generated['app.js'];
      }
      repaired = true;
    } else if (diag.message.includes('Missing viewport meta tag') && updatedFiles['index.html']) {
      let html = updatedFiles['index.html'];
      if (html.includes('<head>')) {
        html = html.replace('<head>', '<head>\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">');
      } else {
        html = `<meta name="viewport" content="width=device-width, initial-scale=1.0">\n` + html;
      }
      updatedFiles['index.html'] = html;
      repaired = true;
    } else if ((diag.message.includes('Unclosed <body>') || diag.message.includes('<body>')) && updatedFiles['index.html']) {
      updatedFiles['index.html'] += '\n</body>';
      repaired = true;
    } else if ((diag.message.includes('Unclosed <html>') || diag.message.includes('<html>')) && updatedFiles['index.html']) {
      updatedFiles['index.html'] += '\n</html>';
      repaired = true;
    } else if (diag.message.includes('No external or inline CSS/Tailwind') && updatedFiles['index.html']) {
      let html = updatedFiles['index.html'];
      if (html.includes('</head>')) {
        html = html.replace('</head>', '  <script src="https://cdn.tailwindcss.com"></script>\n</head>');
      } else {
        html = '<script src="https://cdn.tailwindcss.com"></script>\n' + html;
      }
      updatedFiles['index.html'] = html;
      repaired = true;
    } else if (diag.message.includes('Missing AndroidManifest.xml') && projectType === 'android') {
      const generated = buildDeterministicAndroid('Repaired Android App', 'general', 'en', 'Auto-repaired app');
      updatedFiles['app/src/main/AndroidManifest.xml'] = generated['app/src/main/AndroidManifest.xml'];
      repaired = true;
    } else if (diag.message.includes('Missing MainActivity.kt') && projectType === 'android') {
      const generated = buildDeterministicAndroid('Repaired Android App', 'general', 'en', 'Auto-repaired app');
      updatedFiles['app/src/main/java/com/zenvora/app/MainActivity.kt'] = generated['app/src/main/java/com/zenvora/app/MainActivity.kt'];
      repaired = true;
    }

    updatedDiagnostics.push({
      ...diag,
      repaired,
    });
  }

  return {
    repairedFiles: updatedFiles,
    repairedDiagnostics: updatedDiagnostics,
  };
}

/**
 * Universal Project Generation Core:
 * Uses Gemini FREE API (gemini-3.1-flash-lite) with graceful deterministic fallback
 */
export async function generateUniversalProject(
  prompt: string,
  preferredType?: AppBuilderProjectType,
  language: LanguageCode = 'en'
): Promise<{
  name: string;
  projectType: AppBuilderProjectType;
  language: LanguageCode;
  files: Record<string, string>;
  diagnostics: AppBuilderDiagnostic[];
  buildStatus: AppBuilderBuildStatus;
  usedAi: boolean;
  modelUsed: string;
}> {
  const parsed = parseProjectPrompt(prompt, language);
  const projectType = preferredType || parsed.projectType;
  const projectLang = parsed.language;

  const client = createGeminiClient();
  let aiFiles: Record<string, string> | null = null;
  let projectName = parsed.name;
  let usedAi = false;

  // Note: For Game Mode, we always preserve our Play-Store-style multi-layered Canvas engine
  // so LLM calls never downgrade game.js into bare fillRect boxes.
  if (client && projectType !== 'game') {
    try {
      const modeSpec =
        projectType === 'android'
          ? `an interactive Multi-Screen Mobile App UI in HTML/CSS/JS ("index.html", "styles.css", "app.js" with a mobile phone shell, top app bar, 4 interactive switchable screens via bottom navigation bar—Home, Explore, Saved/Activity, Profile/Settings—with data-screen="home", data-screen="explore", switchScreen(), search/filter, bookmarks, tasks/cart local state wrapped in try/catch, and zero alert()/confirm()) PLUS Jetpack Compose Android / PWA files`
          : `a complete, modern, responsive multi-section Website ("index.html", "styles.css", "app.js" using Tailwind CSS CDN with sticky navigation + mobile menu drawer, tailored Hero with CTA & metrics, numbered Feature/Service cards, interactive searchable/filterable Catalog with Cart drawer, interactive FAQ accordion, Contact form with live validation & inline confirmation, and zero window.alert/confirm calls)`;

      const systemInstruction = `You are ZENVORA AI Universal App Builder.
Generate complete, polished, functional, multi-file code for ${modeSpec}.
Never use window.alert, window.confirm, or window.prompt; wrap localStorage access in try/catch for sandboxed iframe compatibility.
Output ONLY a valid JSON object matching this schema:
{
  "name": "Project Name",
  "files": {
    "index.html": "...",
    "styles.css": "...",
    "app.js": "..."
  }
}
Do NOT wrap in markdown code blocks if possible, or wrap in \`\`\`json ... \`\`\`.
Every file must have complete, working code with NO placeholders or ellipses.`;

      const userMessage = `User Request in ${projectLang === 'gu' ? 'Gujarati' : projectLang === 'hi' ? 'Hindi' : 'English'}: "${prompt}".
Generate complete project files.`;

      const response = await client.models.generateContent({
        model: APP_BUILDER_MODEL,
        contents: userMessage,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const text = response.text?.trim() || '';
      if (text) {
        const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const parsedJson = JSON.parse(cleaned);
        if (parsedJson && parsedJson.files && typeof parsedJson.files === 'object') {
          aiFiles = parsedJson.files;
          if (parsedJson.name) projectName = parsedJson.name;
          usedAi = true;
        }
      }
    } catch {
      aiFiles = null;
      usedAi = false;
    }
  }

  // Build deterministic baseline for completeness & offline fallback
  const fallbackFiles =
    projectType === 'android'
      ? buildDeterministicAndroid(projectName, parsed.domain, projectLang, prompt)
      : projectType === 'game'
      ? buildDeterministicGame(projectName, parsed.domain, projectLang, prompt)
      : buildDeterministicWebsite(projectName, parsed.domain, projectLang, prompt);

  // Merge AI files with required baseline files (Game Mode always uses the authoritative Play-Store Canvas engine)
  let finalFiles: Record<string, string>;
  if (projectType !== 'game' && aiFiles && Object.keys(aiFiles).length > 0 && aiFiles['index.html']) {
    finalFiles = {
      ...fallbackFiles,
      ...aiFiles,
    };
  } else {
    finalFiles = fallbackFiles;
  }

  // Run automated diagnostics
  const diagnostics = analyzeProjectDiagnostics(projectType, finalFiles);
  const hasErrors = diagnostics.some(d => d.severity === 'error');

  return {
    name: projectName,
    projectType,
    language: projectLang,
    files: finalFiles,
    diagnostics,
    buildStatus: hasErrors ? 'error' : 'ready',
    usedAi,
    modelUsed: usedAi ? APP_BUILDER_MODEL : 'playstore-canvas-engine',
  };
}

/**
 * Assembles an isolated live HTML preview document for the sandboxed iframe
 */
export function assembleLivePreviewHtml(project: AppBuilderProject): string {
  if (project.projectType === 'android' && !project.files['index.html']) {
    // Return high-fidelity Android Mobile Simulator
    const mainActivityCode = project.files['app/src/main/java/com/zenvora/app/MainActivity.kt'] ||
      Object.entries(project.files).find(([k]) => k.endsWith('MainActivity.kt'))?.[1] || '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Android Simulated Preview</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen p-6 flex flex-col items-center justify-center font-sans">
  <div class="w-full max-w-sm bg-slate-900 border-2 border-slate-700 rounded-[2.5rem] p-4 shadow-2xl flex flex-col items-center">
    <!-- Phone Ear speaker -->
    <div class="w-20 h-1.5 bg-slate-700 rounded-full mb-4"></div>

    <!-- Screen frame -->
    <div class="w-full bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden flex flex-col min-h-[460px]">
      <!-- Status bar -->
      <div class="bg-slate-900/80 px-4 py-1.5 flex items-center justify-between text-[10px] text-slate-400 font-mono">
        <span>10:30</span>
        <div class="flex items-center gap-1.5">
          <span>5G</span>
          <span>100%</span>
        </div>
      </div>

      <!-- App Bar -->
      <div class="bg-slate-900 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <span class="text-sm font-bold text-white">${project.name}</span>
        <span class="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-400 font-mono">Jetpack Compose</span>
      </div>

      <!-- Content -->
      <div class="p-4 flex-1 flex flex-col gap-3 overflow-y-auto text-xs">
        <div class="p-3 bg-slate-900/60 rounded-xl border border-slate-800">
          <div class="text-[11px] font-bold text-white mb-1">Android Project Preview</div>
          <p class="text-[11px] text-slate-400">Kotlin Jetpack Compose code generated successfully.</p>
        </div>

        <div class="text-[11px] font-semibold text-slate-300 mt-2">Source Highlights:</div>
        <pre class="bg-slate-900 p-2.5 rounded-lg text-[10px] font-mono text-cyan-300 overflow-x-auto max-h-48 border border-slate-800">${escapeHtml(mainActivityCode.slice(0, 500))}...</pre>

        <div class="mt-auto p-3 bg-cyan-950/40 border border-cyan-800/60 rounded-xl text-[10px] text-cyan-200">
          Ready for APK build via Android Studio. Export as ZIP to run on physical Android device.
        </div>
      </div>

      <!-- Android Navigation Bar -->
      <div class="py-2 bg-slate-900 flex justify-center">
        <div class="w-28 h-1 bg-slate-600 rounded-full"></div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  // Website preview: inject or inline styles & scripts
  let indexHtml = project.files['index.html'];
  if (!indexHtml) {
    return `<!DOCTYPE html><html><body style="background:#020617;color:#94a3b8;font-family:sans-serif;padding:2rem;text-align:center;"><h2>No index.html found</h2><p>Please click Auto-Repair to generate the entrypoint.</p></body></html>`;
  }

  // If styles.css exists, ensure it is inlined or linked
  const css = project.files['styles.css'] || '';
  if (css && !indexHtml.includes(css)) {
    indexHtml = indexHtml.replace('</head>', `<style>\n${css}\n</style>\n</head>`);
  }

  // If app.js exists, ensure it is inlined or linked
  const js = project.files['app.js'] || '';
  if (js && !indexHtml.includes(js)) {
    indexHtml = indexHtml.replace('</body>', `<script>\n${js}\n</script>\n</body>`);
  }

  // If game.js exists, ensure it is inlined or linked
  const gameJs = project.files['game.js'] || '';
  if (gameJs && !indexHtml.includes(gameJs)) {
    indexHtml = indexHtml.replace('</body>', `<script>\n${gameJs}\n</script>\n</body>`);
  }

  return indexHtml;
}

/**
 * Creates a ZIP archive containing all project files
 */
export async function exportProjectZipBuffer(project: AppBuilderProject): Promise<Buffer> {
  const zip = new JSZip();

  for (const [filePath, content] of Object.entries(project.files)) {
    zip.file(filePath, content);
  }

  return await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
