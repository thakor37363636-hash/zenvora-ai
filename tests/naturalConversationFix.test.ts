import assert from 'node:assert/strict';
import {
  detectLanguageFromText,
  isPlanningOrWorkflowRequest,
} from '../server.ts';
import { retrieveRelevantMemories } from '../src/server/gemini.ts';

async function runNaturalConversationFixTests() {
  console.log('--- STARTING NATURAL CONVERSATION & FALSE CLAIMS FIX TEST SUITE ---');
  let passedCount = 0;

  // Test 1: Language detection for Gujarati, Hindi, English, and Transliteration
  const gujText = 'નમસ્તે, કેમ છો?';
  assert.equal(detectLanguageFromText(gujText), 'gu', 'Gujarati script detection verified');

  const gujlishText = 'kem cho tame?';
  assert.equal(detectLanguageFromText(gujlishText), 'gu', 'Gujlish transliteration detection verified');

  const hindiText = 'नमस्ते, कैसे हैं आप?';
  assert.equal(detectLanguageFromText(hindiText), 'hi', 'Hindi script detection verified');

  const engText = 'Hello ZENVORA AI';
  assert.equal(detectLanguageFromText(engText), null, 'Default English fallback verified');
  passedCount++;
  console.log('✓ Test 1 Passed: Multilingual language & transliteration detection verified');

  // Test 2: Planning vs Conversational intent distinction
  const casualQuery = 'kem cho';
  assert.equal(isPlanningOrWorkflowRequest(casualQuery), false, 'Casual greeting must not trigger planning');

  const nameQuery = 'મારું નામ કલ્પેશ છે';
  assert.equal(isPlanningOrWorkflowRequest(nameQuery), false, 'Name statement must not trigger planning');

  const integrationQuery = 'આ ટેકનોલોજી આપણા પ્રોજેક્ટમાં કેવી રીતે આવી શકે?';
  assert.equal(isPlanningOrWorkflowRequest(integrationQuery), false, 'Integration conversational query must not trigger unsolicited plans');

  const explicitPlanQuery = 'એક નવી મોબાઇલ એપ્લિકેશન બનાવવા માટે ૫ પગલાંનો પ્લાન બનાવો';
  assert.equal(isPlanningOrWorkflowRequest(explicitPlanQuery), true, 'Explicit plan request must trigger planning');
  passedCount++;
  console.log('✓ Test 2 Passed: Planning vs conversational intent classification verified');

  // Test 3: Memory retrieval precision and avoidance of unrelated record dumps
  const sampleMemories = [
    {
      id: 'mem_1',
      userId: 'ws_test',
      category: 'project' as const,
      title: 'ZENVORA Architecture',
      content: 'ZENVORA AI uses SQLite for local memory vault and Hybrid RAG indexing.',
      language: 'en' as const,
      importance: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'mem_2',
      userId: 'ws_test',
      category: 'preference' as const,
      title: 'User Preference',
      content: 'User prefers responses in Gujarati.',
      language: 'gu' as const,
      importance: 4,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const unrelatedMatches = retrieveRelevantMemories(sampleMemories, 'સૂર્ય કઈ દિશામાં ઊગે છે?');
  assert.equal(unrelatedMatches.length, 0, 'Unrelated queries must yield zero memory matches');

  const relatedMatches = retrieveRelevantMemories(sampleMemories, 'ZENVORA architecture sqlite');
  assert.equal(relatedMatches.length, 1, 'Related query must match exactly 1 memory');
  assert.equal(relatedMatches[0].id, 'mem_1');
  passedCount++;
  console.log('✓ Test 3 Passed: Precise memory retrieval and stopword filtering verified');

  console.log(`\nALL ${passedCount} NATURAL CONVERSATION FIX TESTS PASSED SUCCESSFULLY!`);
}

runNaturalConversationFixTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
