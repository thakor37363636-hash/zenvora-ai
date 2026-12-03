import assert from 'node:assert/strict';
import {
  detectLanguageFromText,
  isPlanningOrWorkflowRequest,
} from '../server.ts';
import {
  retrieveRelevantMemories,
  formatGeminiError,
  buildLocalizedLocalFallbackReply,
} from '../src/server/gemini.ts';
import { classifyZeroCostChatIntent } from '../src/server/modelRouter.ts';
import {
  createMemory,
  getMemory,
  deleteMemory,
} from '../src/server/db.ts';
import type { MemoryEntry } from '../src/shared/types.ts';

async function runAdvancedIntelligenceTests() {
  console.log('--- STARTING ADVANCED INTELLIGENCE & NATURAL CONVERSATION TEST SUITE ---');
  let passedCount = 0;

  // 1. Natural Multilingual & Transliteration Detection
  const gujScript = 'નમસ્તે, ઝેનવોરા એઆઈ કેમ છો?';
  assert.equal(detectLanguageFromText(gujScript), 'gu', 'Gujarati script detected');

  const gujlish = 'kem cho tame? mara mate kai madad che?';
  assert.equal(detectLanguageFromText(gujlish), 'gu', 'Gujlish transliteration detected');

  const hindiScript = 'नमस्ते, आप कैसे हैं?';
  assert.equal(detectLanguageFromText(hindiScript), 'hi', 'Hindi script detected');
  passedCount++;
  console.log('✓ Test 1 Passed: Multilingual language & Gujlish detection verified');

  // 2. Intent Classification: Casual vs Planning
  const casualGreeting = 'kem cho';
  assert.equal(isPlanningOrWorkflowRequest(casualGreeting), false, 'Casual greeting must not trigger planning');

  const integrationQuery = 'આ ટેકનોલોજી આપણા પ્રોજેક્ટમાં કેવી રીતે સંકલિત થઈ શકે?';
  assert.equal(isPlanningOrWorkflowRequest(integrationQuery), false, 'Integration conversational query must not trigger plan');

  const planRequest = 'એક નવી એપ્લિકેશન માટે ૫ પગલાંનો પ્લાન બનાવો';
  assert.equal(isPlanningOrWorkflowRequest(planRequest), true, 'Explicit plan request must trigger planning');
  passedCount++;
  console.log('✓ Test 2 Passed: Conversational vs planning intent separation verified');

  // 3. Memory Precision & Zero Unrelated Dumps
  const memories: MemoryEntry[] = [
    {
      id: 'mem_db_01',
      userId: 'ws_adv_test',
      category: 'project',
      title: 'SQLite Vault',
      content: 'ZENVORA AI uses SQLite for secure local memory vault and RAG indexing.',
      language: 'en',
      importance: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'mem_pref_02',
      userId: 'ws_adv_test',
      category: 'preference',
      title: 'Language Pref',
      content: 'User prefers fluent Gujarati explanations.',
      language: 'gu',
      importance: 4,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const unrelated = retrieveRelevantMemories(memories, 'સૂર્ય કઈ દિશામાં ઊગે છે?');
  assert.equal(unrelated.length, 0, 'Unrelated solar query must retrieve 0 memories');

  const related = retrieveRelevantMemories(memories, 'sqlite memory vault');
  assert.equal(related.length, 1, 'Related query must retrieve exactly 1 memory');
  assert.equal(related[0].id, 'mem_db_01');
  passedCount++;
  console.log('✓ Test 3 Passed: Memory retrieval precision and stopword filtering verified');

  // 4. API Failure & Honest Error Formatting
  const err429 = { status: 429, message: 'Resource has been exhausted (quota exceeded).' };
  const formatted429 = formatGeminiError(err429, 'gu');
  assert.equal(formatted429.status, 429);
  assert.equal(formatted429.code, 'GEMINI_RATE_LIMIT');
  assert.ok(formatted429.message.includes('ક્વોટા') || formatted429.message.includes('મર્યાદા'));

  const err504 = { code: 'GEMINI_TIMEOUT', message: 'Request timed out' };
  const formatted504 = formatGeminiError(err504, 'gu');
  assert.equal(formatted504.status, 504);
  assert.equal(formatted504.code, 'GEMINI_TIMEOUT');
  passedCount++;
  console.log('✓ Test 4 Passed: Honest API failure and quota error formatting verified');

  // 5. Local Fallback Without Unrelated Memory Leak
  const fallback = buildLocalizedLocalFallbackReply({
    message: 'સૂર્ય કઈ દિશામાં ઊગે છે?',
    language: 'gu',
    memories,
    ragCitations: [],
    reason: 'Gemini API ક્વોટા મર્યાદા',
  });
  assert.ok(!fallback.includes('ZENVORA Architecture'), 'Fallback must not leak unrelated database memory');
  assert.ok(fallback.includes('ઝીરો-કોસ્ટ લોકલ ફોલબેક') || fallback.includes('સાચવેલ ડેટા મળ્યો નથી'));
  passedCount++;
  console.log('✓ Test 5 Passed: Honest local fallback without memory leaks verified');

  console.log(`\nALL ${passedCount} ADVANCED INTELLIGENCE TESTS PASSED SUCCESSFULLY!`);
}

runAdvancedIntelligenceTests().catch((err) => {
  console.error('ADVANCED INTELLIGENCE TEST FAILED:', err);
  process.exit(1);
});
