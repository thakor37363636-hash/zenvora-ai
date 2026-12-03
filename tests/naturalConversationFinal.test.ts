import assert from 'node:assert/strict';
import {
  detectLanguageFromText,
  isPlanningOrWorkflowRequest,
} from '../server.ts';
import {
  retrieveRelevantMemories,
  buildLocalizedLocalFallbackReply,
} from '../src/server/gemini.ts';
import { classifyZeroCostChatIntent } from '../src/server/modelRouter.ts';
import type { MemoryEntry } from '../src/shared/types.ts';

async function runFinalRefinementTests() {
  console.log('--- STARTING NATURAL CONVERSATION FINAL REFINEMENT TEST SUITE ---');
  let passedCount = 0;

  // 1. Indirect Instructions & Gujlish Intent Understanding
  const gujTranslit = 'kem cho tame? mara mate kai madad che?';
  assert.equal(detectLanguageFromText(gujTranslit), 'gu', 'Gujlish transliteration detected correctly');

  const indirectQuery = 'આ આપણા પ્રોજેક્ટમાં કેવી રીતે આવી શકે?';
  assert.equal(isPlanningOrWorkflowRequest(indirectQuery), false, 'Indirect integration question must not trigger unrequested task plans');
  passedCount++;
  console.log('✓ Test 1 Passed: Indirect instructions & Gujlish intent understanding verified');

  // 2. Zero-cost intent router greeting & acknowledgement
  const greeting = classifyZeroCostChatIntent({
    message: 'નમસ્તે, કેમ છો?',
    language: 'gu',
    memories: [],
    ragCitations: [],
    kgEntities: [],
  });
  assert.equal(greeting.handledLocally, true);
  assert.ok(greeting.reply?.includes('નમસ્તે'));
  assert.ok(!greeting.reply?.includes('Which topic interests you?'), 'No robotic closing questions');
  passedCount++;
  console.log('✓ Test 2 Passed: Natural greeting without robotic closing questions verified');

  // 3. Memory Retrieval & Context Recall
  const memories: MemoryEntry[] = [
    {
      id: 'mem_fin_01',
      userId: 'ws_final',
      category: 'project',
      title: 'ZENVORA Storage',
      content: 'SQLite Memory Vault and Hybrid RAG document indexing are fully active.',
      language: 'en',
      importance: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const relevant = retrieveRelevantMemories(memories, 'sqlite memory vault');
  assert.equal(relevant.length, 1);
  assert.equal(relevant[0].id, 'mem_fin_01');
  passedCount++;
  console.log('✓ Test 3 Passed: Precise context memory retrieval verified');

  // 4. Honest Unfinished Task & Fallback Handling
  const fallback = buildLocalizedLocalFallbackReply({
    message: 'કેટલીક ફાઇલો અપડેટ કરો',
    language: 'gu',
    memories,
    ragCitations: [],
    reason: 'ટ્રાન્ઝેક્શન અથવા API સમય સમાપ્ત થયો.',
  });
  assert.ok(fallback.includes('ઝીરો-કોસ્ટ લોકલ ફોલબેક') || fallback.includes('સાચવેલ ડેટા'));
  assert.ok(!fallback.includes('ZENVORA Storage'), 'No unrelated memory leakage');
  passedCount++;
  console.log('✓ Test 4 Passed: Honest incomplete task & local fallback reporting verified');

  // 5. Natural Follow-up Conversation without Empty Promises
  const ack = classifyZeroCostChatIntent({
    message: 'આભાર, ખૂબ સરસ માહિતી આપી.',
    language: 'gu',
    memories: [],
    ragCitations: [],
    kgEntities: [],
  });
  assert.equal(ack.handledLocally, true);
  assert.ok(ack.reply?.includes('આપનું સ્વાગત છે'));
  assert.ok(!ack.reply?.includes('What else do you want?'));
  passedCount++;
  console.log('✓ Test 5 Passed: Natural follow-up acknowledgement without empty promises verified');

  console.log(`\nALL ${passedCount} FINAL REFINEMENT TESTS PASSED SUCCESSFULLY!`);
}

runFinalRefinementTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
