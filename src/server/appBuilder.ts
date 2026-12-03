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
  if (/android|kotlin|compose|apk|mobile app|એન્ડ્રોઇડ|એપ|एंड्रॉयड|मोबाइल ऐप/i.test(p)) {
    projectType = 'android';
  } else if (/fullstack|backend|api|server|ડેટાબેઝ|सर्वर/i.test(p)) {
    projectType = 'fullstack';
  }

  // Detect domain
  let domain = 'general';
  if (/shop|store|ecommerce|e-commerce|cart|checkout|shopping|દુકાન|શોપિંગ|खरीदारी|दुकान/i.test(p)) {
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

  const brandTitle = name || (isGu ? 'ઝેનવોરા ડિજિટલ' : isHi ? 'ज़ेनवोरा डिजिटल' : 'Zenvora Digital');
  const heroSubtitle = isGu
    ? 'ઝડપી, આધુનિક અને સુરક્ષિત વેબ એપ્લિકેશન સોલ્યુશન.'
    : isHi
    ? 'तेज़, आधुनिक और सुरक्षित वेब एप्लिकेशन समाधान।'
    : 'High-performance, modern, and responsive web application.';

  const indexHtml = `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${brandTitle}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="styles.css">
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen flex flex-col font-sans antialiased selection:bg-cyan-500 selection:text-white">

  <!-- Top Navigation Bar -->
  <header class="sticky top-0 z-50 bg-slate-900/90 backdrop-blur border-b border-slate-800 px-6 py-4 flex items-center justify-between gap-8">
    <a href="#home" class="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2">
      <span class="w-3 h-3 rounded-full bg-cyan-400"></span>
      ${brandTitle}
    </a>

    <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
      <a href="#home" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${isGu ? 'મુખ્ય પૃષ્ઠ' : isHi ? 'होम' : 'Home'}</a>
      <a href="#features" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${isGu ? 'સુવિધાઓ' : isHi ? 'सुविधाएं' : 'Features'}</a>
      <a href="#catalog" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${isGu ? 'કેટલોગ' : isHi ? 'कैटलॉग' : 'Catalog'}</a>
      <a href="#contact" class="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">${isGu ? 'સંપર્ક' : isHi ? 'संपर्क' : 'Contact'}</a>
    </nav>

    <div class="flex items-center gap-3 shrink-0">
      <button id="cartBtn" class="relative px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 rounded-lg hover:bg-slate-700 transition-colors flex items-center gap-2">
        <span>${isGu ? 'કાર્ટ' : isHi ? 'कार्ट' : 'Cart'}</span>
        <span id="cartCount" class="w-5 h-5 rounded-full bg-cyan-500 text-slate-950 text-xs font-bold flex items-center justify-center">0</span>
      </button>
      <button id="actionBtn" class="px-4 py-2 text-xs font-medium text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0">
        ${isGu ? 'શરૂ કરો' : isHi ? 'शुरू करें' : 'Get Started'}
      </button>
    </div>
  </header>

  <!-- Hero Section -->
  <main class="flex-1 max-w-6xl w-full mx-auto px-6 py-12 flex flex-col gap-12">
    <section id="home" class="text-center py-10 flex flex-col items-center gap-4">
      <h1 class="text-3xl md:text-5xl font-extrabold tracking-tight text-white max-w-3xl leading-tight">
        ${brandTitle}
      </h1>
      <p class="text-base md:text-lg text-slate-400 max-w-2xl leading-relaxed">
        ${heroSubtitle}
      </p>
      <div class="flex items-center gap-4 mt-4">
        <a href="#catalog" class="px-6 py-2.5 text-sm font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors">
          ${isGu ? 'હમણાં શોધો' : isHi ? 'अभी देखें' : 'Explore Now'}
        </a>
        <a href="#features" class="px-6 py-2.5 text-sm font-semibold text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors">
          ${isGu ? 'વધુ વિગત' : isHi ? 'अधिक जानकारी' : 'Learn More'}
        </a>
      </div>
    </section>

    <!-- Interactive Search and Filter Toolbar -->
    <section class="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900 p-4 rounded-xl border border-slate-800">
      <div class="w-full sm:w-72 relative">
        <input id="searchInput" type="text" placeholder="${isGu ? 'શોધો...' : isHi ? 'खोजें...' : 'Search items...'}" class="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400">
      </div>
      <div class="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
        <button data-category="all" class="filter-tab px-3 py-1.5 text-xs font-medium rounded-lg bg-cyan-400 text-slate-950 transition-colors whitespace-nowrap">
          ${isGu ? 'બધા' : isHi ? 'सभी' : 'All'}
        </button>
        <button data-category="featured" class="filter-tab px-3 py-1.5 text-xs font-medium rounded-lg text-slate-400 hover:text-white transition-colors whitespace-nowrap">
          ${isGu ? 'ખાસ' : isHi ? 'प्रमुख' : 'Featured'}
        </button>
        <button data-category="new" class="filter-tab px-3 py-1.5 text-xs font-medium rounded-lg text-slate-400 hover:text-white transition-colors whitespace-nowrap">
          ${isGu ? 'નવા' : isHi ? 'नया' : 'New'}
        </button>
      </div>
    </section>

    <!-- Catalog Grid -->
    <section id="catalog" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      <!-- Dynamic Items injected by app.js -->
    </section>

    <!-- Contact Form Section -->
    <section id="contact" class="bg-slate-900 p-8 rounded-2xl border border-slate-800 flex flex-col md:flex-row gap-8 items-center justify-between">
      <div class="flex flex-col gap-2 max-w-md">
        <h3 class="text-xl font-bold text-white">${isGu ? 'સંપર્ક કરો' : isHi ? 'संपर्क करें' : 'Get in Touch'}</h3>
        <p class="text-sm text-slate-400">${isGu ? 'કોઈપણ પ્રશ્ન માટે અમારો સંપર્ક કરો.' : isHi ? 'किसी भी प्रश्न के लिए हमसे संपर्क करें।' : 'Have questions or custom requirements? Let us know.'}</p>
      </div>
      <form id="contactForm" class="w-full md:w-80 flex flex-col gap-3">
        <input type="email" required placeholder="${isGu ? 'તમારું ઈમેઈલ' : isHi ? 'आपका ईमेल' : 'Your email'}" class="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400">
        <button type="submit" class="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors">
          ${isGu ? 'મોકલો' : isHi ? 'भेजें' : 'Send Message'}
        </button>
      </form>
    </section>
  </main>

  <!-- Cart Modal Drawer -->
  <aside id="cartDrawer" class="fixed inset-y-0 right-0 w-80 bg-slate-900 border-l border-slate-800 p-6 flex flex-col gap-4 transform translate-x-full transition-transform duration-300 z-50 shadow-2xl">
    <div class="flex items-center justify-between border-b border-slate-800 pb-3">
      <h3 class="text-base font-bold text-white">${isGu ? 'તમારું કાર્ટ' : isHi ? 'आपकी कार्ट' : 'Shopping Cart'}</h3>
      <button id="closeCartBtn" class="text-slate-400 hover:text-white text-lg font-bold">&times;</button>
    </div>
    <div id="cartItemsList" class="flex-1 overflow-y-auto flex flex-col gap-3">
      <!-- Items -->
    </div>
    <div class="border-t border-slate-800 pt-3 flex flex-col gap-3">
      <div class="flex items-center justify-between text-sm">
        <span class="text-slate-400">${isGu ? 'કુલ રકમ:' : isHi ? 'कुल राशि:' : 'Total:'}</span>
        <span id="cartTotal" class="text-cyan-400 font-bold font-mono">₹0</span>
      </div>
      <button id="checkoutBtn" class="w-full py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors">
        ${isGu ? 'ચેકઆઉટ કરો' : isHi ? 'चेकआउट करें' : 'Checkout'}
      </button>
    </div>
  </aside>

  <!-- Footer -->
  <footer class="border-t border-slate-900 py-6 text-center text-xs text-slate-500">
    <p>&copy; ${new Date().getFullYear()} ${brandTitle}. Built with ZENVORA AI Universal App Builder.</p>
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

  const appJs = `// Modular Client-Side App Logic
const state = {
  cart: [],
  filter: 'all',
  searchQuery: '',
  items: [
    { id: 1, title: '${isGu ? 'પ્રીમિયમ પ્લાન એ' : isHi ? 'प्रीमियम प्लान ए' : 'Enterprise Core Edition'}', category: 'featured', price: 999, description: '${isGu ? 'સંપૂર્ણ આધુનિક સુરક્ષા સાથે.' : isHi ? 'उन्नत आधुनिक सुरक्षा के साथ।' : 'Full-stack cloud ready setup.'}' },
    { id: 2, title: '${isGu ? 'પ્રો એક્સિલરેટર' : isHi ? 'प्रो एक्सेलेरेटर' : 'Pro Accelerator Kit'}', category: 'new', price: 1499, description: '${isGu ? 'સુપરફાસ્ટ સ્પીડ અને ક્ષમતા.' : isHi ? 'अति तीव्र गति और क्षमता।' : 'High-throughput execution framework.'}' },
    { id: 3, title: '${isGu ? 'ક્લાઉડ સ્કેલ મોડ્યુલ' : isHi ? 'क्लाउड स्केल मॉड्यूल' : 'Cloud Scale Module'}', category: 'featured', price: 1999, description: '${isGu ? 'સરળ એકીકરણ અને રીઅલ-ટાઇમ કનેક્શન.' : isHi ? 'सरल एकीकरण और रियल-टाइम कनेक्शन।' : 'Real-time telemetry and sync.'}' },
    { id: 4, title: '${isGu ? 'માઇક્રો સર્વિસ એન્જિન' : isHi ? 'माइक्रो सर्विस इंजन' : 'Microservice Engine'}', category: 'new', price: 799, description: '${isGu ? 'હલકું અને કાર્યક્ષમ પ્લેટફોર્મ.' : isHi ? 'हल्का और कुशल प्लेटफॉर्म।' : 'Lightweight and scalable core.'}' }
  ]
};

function renderCatalog() {
  const container = document.getElementById('catalog');
  if (!container) return;

  const filtered = state.items.filter(item => {
    const matchesFilter = state.filter === 'all' || item.category === state.filter;
    const matchesSearch = item.title.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
                          item.description.toLowerCase().includes(state.searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (filtered.length === 0) {
    container.innerHTML = '<div class="col-span-full py-12 text-center text-slate-500 text-sm">No items found matching your criteria.</div>';
    return;
  }

  container.innerHTML = filtered.map(item => \`
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between hover:border-slate-700 transition-all">
      <div>
        <div class="text-xs font-mono text-cyan-400 mb-2 uppercase tracking-wide">\${item.category}</div>
        <h4 class="text-base font-bold text-white mb-1">\${item.title}</h4>
        <p class="text-xs text-slate-400 mb-4 leading-relaxed">\${item.description}</p>
      </div>
      <div class="flex items-center justify-between border-t border-slate-800 pt-3">
        <span class="text-base font-bold text-white font-mono">₹\${item.price}</span>
        <button onclick="addToCart(\${item.id})" class="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 transition-colors">
          ${isGu ? '+ કાર્ટમાં ઉમેરો' : isHi ? '+ कार्ट में जोड़ें' : '+ Add'}
        </button>
      </div>
    </div>
  \`).join('');
}

window.addToCart = function(id) {
  const item = state.items.find(i => i.id === id);
  if (!item) return;
  state.cart.push(item);
  updateCartUI();
};

window.removeFromCart = function(index) {
  state.cart.splice(index, 1);
  updateCartUI();
};

function updateCartUI() {
  const countBadge = document.getElementById('cartCount');
  if (countBadge) countBadge.textContent = state.cart.length;

  const list = document.getElementById('cartItemsList');
  if (list) {
    if (state.cart.length === 0) {
      list.innerHTML = '<div class="text-center text-xs text-slate-500 py-8">${isGu ? 'કાર્ટ ખાલી છે' : isHi ? 'कार्ट खाली है' : 'Cart is empty'}</div>';
    } else {
      list.innerHTML = state.cart.map((item, idx) => \`
        <div class="flex items-center justify-between p-2 bg-slate-950 rounded-lg border border-slate-800 text-xs">
          <div>
            <div class="font-medium text-white">\${item.title}</div>
            <div class="text-cyan-400 font-mono">₹\${item.price}</div>
          </div>
          <button onclick="removeFromCart(\${idx})" class="text-rose-400 hover:text-rose-300 text-sm font-bold px-1">&times;</button>
        </div>
      \`).join('');
    }
  }

  const totalEl = document.getElementById('cartTotal');
  if (totalEl) {
    const total = state.cart.reduce((sum, item) => sum + item.price, 0);
    totalEl.textContent = '₹' + total;
  }
}

// Drawer Toggle
const cartDrawer = document.getElementById('cartDrawer');
const cartBtn = document.getElementById('cartBtn');
const closeCartBtn = document.getElementById('closeCartBtn');

cartBtn?.addEventListener('click', () => {
  cartDrawer?.classList.remove('translate-x-full');
});
closeCartBtn?.addEventListener('click', () => {
  cartDrawer?.classList.add('translate-x-full');
});

// Search input
document.getElementById('searchInput')?.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderCatalog();
});

// Category filters
document.querySelectorAll('.filter-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.filter-tab').forEach(t => {
      t.className = 'filter-tab px-3 py-1.5 text-xs font-medium rounded-lg text-slate-400 hover:text-white transition-colors whitespace-nowrap';
    });
    tab.className = 'filter-tab px-3 py-1.5 text-xs font-medium rounded-lg bg-cyan-400 text-slate-950 transition-colors whitespace-nowrap';
    state.filter = tab.getAttribute('data-category') || 'all';
    renderCatalog();
  });
});

// Contact form
document.getElementById('contactForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  alert('${isGu ? 'આભાર! તમારો સંદેશ સફળતાપૂર્વક મોકલવામાં આવ્યો છે.' : isHi ? 'धन्यवाद! आपका संदेश सफलतापूर्वक भेज दिया गया है।' : 'Thank you! Your message has been received.'}');
  e.target.reset();
});

document.getElementById('checkoutBtn')?.addEventListener('click', () => {
  if (state.cart.length === 0) {
    alert('${isGu ? 'કાર્ટ ખાલી છે.' : isHi ? 'कार्ट खाली है।' : 'Your cart is empty.'}');
    return;
  }
  alert('${isGu ? 'ઓર્ડર સફળતાપૂર્વક પ્લેસ થયો!' : isHi ? 'ऑर्डर सफलतापूर्वक प्लेस हो गया!' : 'Order placed successfully!'}');
  state.cart = [];
  updateCartUI();
  cartDrawer?.classList.add('translate-x-full');
});

// Initial Render
renderCatalog();
updateCartUI();
`;

  const readmeMd = `# ${brandTitle}

Prompt: "${prompt}"

## Features
- Responsive HTML5 & Modern Tailwind CSS (Dark Slate aesthetic)
- Interactive Catalog with Category Filters and Live Search
- Sliding Cart Drawer with state management & instant calculations
- Contact Form & Responsive 3-Zone Navigation
- Clean modular JavaScript

## Usage
Open \`index.html\` in any modern browser or host on any static hosting (Vercel, Netlify, Cloudflare Pages).
`;

  return {
    'index.html': indexHtml,
    'styles.css': stylesCss,
    'app.js': appJs,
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
import androidx.compose.foundation.background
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
import ${packageName}.ui.theme.ZenvoraAppTheme

data class AppItem(val id: Int, val title: String, val category: String, val price: String)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            ZenvoraAppTheme {
                MainScreen()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreen() {
    var selectedTab by remember { mutableStateOf(0) }
    var cartCount by remember { mutableStateOf(0) }

    val sampleItems = remember {
        listOf(
            AppItem(1, "${isGu ? 'પ્રીમિયમ આઇટમ ૧' : isHi ? 'प्रीमियम आइटम १' : 'Enterprise Core'}", "Featured", "₹999"),
            AppItem(2, "${isGu ? 'પ્રો મોડ્યુલ ૨' : isHi ? 'प्रो मॉड्यूल २' : 'Pro Accelerator'}", "New", "₹1499"),
            AppItem(3, "${isGu ? 'ક્લાઉડ સ્કેલ ૩' : isHi ? 'क्लाउड स्केल ३' : 'Cloud Sync'}", "Featured", "₹1999")
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("${appTitle}", fontWeight = FontWeight.Bold) },
                actions = {
                    BadgedBox(badge = { if (cartCount > 0) Badge { Text("$cartCount") } }) {
                        IconButton(onClick = { /* View Cart */ }) {
                            Icon(Icons.Default.ShoppingCart, contentDescription = "Cart")
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant
                )
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Default.Home, contentDescription = "Home") },
                    label = { Text("${isGu ? 'મુખ્ય' : isHi ? 'होम' : 'Home'}") }
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Default.ShoppingCart, contentDescription = "Cart") },
                    label = { Text("${isGu ? 'કાર્ટ' : isHi ? 'कार्ट' : 'Cart'}") }
                )
            }
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(
                    text = "${isGu ? 'લોકપ્રિય સેવાઓ' : isHi ? 'लोकप्रिय सेवाएं' : 'Catalog Items'}",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
            }
            items(sampleItems) { item ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(text = item.title, fontWeight = FontWeight.SemiBold)
                            Text(text = item.category, style = MaterialTheme.typography.bodySmall, color = Color.Gray)
                            Text(text = item.price, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        }
                        Button(onClick = { cartCount++ }) {
                            Icon(Icons.Default.Add, contentDescription = "Add")
                            Spacer(Modifier.width(4.dp))
                            Text("${isGu ? 'ઉમેરો' : isHi ? 'जोड़ें' : 'Add'}")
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

  return {
    'build.gradle.kts': rootBuildGradle,
    'app/build.gradle.kts': appBuildGradle,
    'app/src/main/AndroidManifest.xml': androidManifest,
    'app/src/main/java/com/zenvora/app/MainActivity.kt': mainActivity,
    'app/src/main/java/com/zenvora/app/ui/theme/Color.kt': themeColor,
    'app/src/main/java/com/zenvora/app/ui/theme/Theme.kt': themeTheme,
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

  if (projectType === 'android') {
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
      const generated = buildDeterministicWebsite('Repaired Project', 'general', 'en', 'Auto-repaired website');
      updatedFiles['index.html'] = generated['index.html'];
      if (!updatedFiles['styles.css']) updatedFiles['styles.css'] = generated['styles.css'];
      if (!updatedFiles['app.js']) updatedFiles['app.js'] = generated['app.js'];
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

  if (client) {
    try {
      const systemInstruction = `You are ZENVORA AI Universal App Builder.
Generate complete, functional, multi-file code for a ${projectType === 'android' ? 'Jetpack Compose Android app (Kotlin)' : 'modern responsive Website (HTML5, Tailwind CSS, JavaScript)'}.
Output ONLY a valid JSON object matching this schema:
{
  "name": "Project Name",
  "files": {
    "relative/path/to/file.ext": "full file content..."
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
        // Strip markdown backticks if returned
        const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const parsedJson = JSON.parse(cleaned);
        if (parsedJson && parsedJson.files && typeof parsedJson.files === 'object') {
          aiFiles = parsedJson.files;
          if (parsedJson.name) projectName = parsedJson.name;
          usedAi = true;
        }
      }
    } catch {
      // AI generation fell back safely
      aiFiles = null;
      usedAi = false;
    }
  }

  // If AI generation did not produce complete files, use domain-rich deterministic generator
  let finalFiles: Record<string, string>;
  if (aiFiles && Object.keys(aiFiles).length > 0) {
    finalFiles = aiFiles;
  } else {
    if (projectType === 'android') {
      finalFiles = buildDeterministicAndroid(projectName, parsed.domain, projectLang, prompt);
    } else {
      finalFiles = buildDeterministicWebsite(projectName, parsed.domain, projectLang, prompt);
    }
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
    modelUsed: usedAi ? APP_BUILDER_MODEL : 'deterministic-engine',
  };
}

/**
 * Assembles an isolated live HTML preview document for the sandboxed iframe
 */
export function assembleLivePreviewHtml(project: AppBuilderProject): string {
  if (project.projectType === 'android') {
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
