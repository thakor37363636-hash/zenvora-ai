import { generateUniversalProject, exportProjectZipBuffer, analyzeProjectDiagnostics } from '../src/server/appBuilder.ts';
import type { AppBuilderProject } from '../src/shared/types.ts';

async function runAndroidAppBuilderTests() {
  console.log('=== ZENVORA AI — ANDROID APP BUILDER AUDIT & UPGRADE TESTS ===');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, desc: string) {
    if (condition) {
      console.log(`[PASS] ${desc}`);
      passed++;
    } else {
      console.error(`[FAIL] ${desc}`);
      failed++;
    }
  }

  // 1. Test Gujarati Android Prompt
  const guPrompt = "મારી દુકાન માટે એન્ડ્રોઇડ એપ બનાવો";
  const guProject = await generateUniversalProject(guPrompt, 'android', 'gu');
  console.log('Generated Files:', Object.keys(guProject.files));
  assert(guProject.projectType === 'android', 'Gujarati prompt correctly classified as android');
  assert(guProject.language === 'gu', 'Gujarati language correctly detected');
  
  const mainActivityKey = Object.keys(guProject.files).find(k => k.endsWith('MainActivity.kt')) || '';
  assert(Boolean(mainActivityKey), 'MainActivity.kt generated for Gujarati app');
  assert(guProject.files[mainActivityKey].includes('NavHost'), 'Multi-screen navigation (NavHost) generated');
  assert(guProject.files[mainActivityKey].includes('FormScreen'), 'Form screen generated');
  assert(guProject.files[mainActivityKey].includes('CartScreen'), 'Cart screen generated');

  // 2. Test Hindi Android Prompt
  const hiPrompt = "मेरे बिजनेस के लिए एंड्रॉइड ऐप बनाओ";
  const hiProject = await generateUniversalProject(hiPrompt, 'android', 'hi');
  assert(hiProject.projectType === 'android', 'Hindi prompt correctly classified as android');
  assert(hiProject.language === 'hi', 'Hindi language correctly detected');
  assert(Boolean(Object.keys(hiProject.files).some(k => k.includes('AndroidManifest.xml'))), 'AndroidManifest.xml generated for Hindi app');

  // 3. Test English Android Prompt
  const enPrompt = "Create a modern Android app for task management";
  const enProject = await generateUniversalProject(enPrompt, 'android', 'en');
  assert(enProject.projectType === 'android', 'English prompt correctly classified as android');
  assert(Boolean(enProject.files['app/build.gradle.kts']), 'App-level build.gradle.kts generated');
  assert(Boolean(enProject.files['build.gradle.kts']), 'Root build.gradle.kts generated');

  // 4. Test Diagnostics Validation
  const diagnostics = analyzeProjectDiagnostics('android', enProject.files);
  const errors = diagnostics.filter(d => d.severity === 'error');
  assert(errors.length === 0, `No diagnostic errors in generated Android project (Found: ${errors.length})`);

  // 5. Test ZIP Export Buffer
  const appBuilderProject: AppBuilderProject = {
    id: 'test_proj_1',
    workspaceId: 'default',
    name: enProject.name,
    prompt: enPrompt,
    projectType: enProject.projectType,
    language: enProject.language,
    files: enProject.files,
    buildStatus: enProject.buildStatus,
    testResults: enProject.diagnostics,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const zipBuffer = await exportProjectZipBuffer(appBuilderProject);
  assert(Buffer.isBuffer(zipBuffer) && zipBuffer.length > 1000, `Android project exported as ZIP buffer successfully (${zipBuffer.length} bytes)`);

  console.log('==============================================================');
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  console.log('==============================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runAndroidAppBuilderTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
