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
import {
  classifyZeroCostChatIntent,
} from '../src/server/modelRouter.ts';
import {
  createMemory,
  getMemory,
  deleteMemory,
} from '../src/server/db.ts';
import type { MemoryEntry } from '../src/shared/types.ts';

async function runNaturalIntelligenceTests() {
  console.log('--- STARTING REAL INTELLIGENCE TEST SUITE ---');
  let passedCount = 0;

  // ==========================================
  // PART 1: 10 GUJARATI CONVERSATION CASES
  // ==========================================

  // Case 1: Basic Gujarati greeting: "નમસ્તે, કેમ છો?"
  const case1Text = 'નમસ્તે, કેમ છો?';
  const case1Lang = detectLanguageFromText(case1Text);
  const case1Plan = isPlanningOrWorkflowRequest(case1Text);
  const case1Intent = classifyZeroCostChatIntent({
    message: case1Text,
    language: 'gu',
    memories: [],
    ragCitations: [],
    kgEntities: [],
  });
  assert.equal(case1Lang, 'gu', 'Case 1: Gujarati script detected as "gu"');
  assert.equal(case1Plan, false, 'Case 1: Greeting must NOT trigger a task plan');
  assert.equal(case1Intent.handledLocally, true, 'Case 1: Handled locally as greeting');
  assert.ok(case1Intent.reply?.includes('નમસ્તે'), 'Case 1: Reply contains natural Gujarati greeting');
  assert.ok(!case1Intent.reply?.includes('Core Intelligence v1.0'), 'Case 1: No robotic telemetry');
  passedCount++;
  console.log('✓ Case 1: Basic Gujarati Greeting verified');

  // Case 2: Gujlish greeting: "kem cho tame?"
  const case2Text = 'kem cho tame?';
  const case2Lang = detectLanguageFromText(case2Text);
  const case2Plan = isPlanningOrWorkflowRequest(case2Text);
  const case2Intent = classifyZeroCostChatIntent({
    message: case2Text,
    language: 'gu',
    memories: [],
    ragCitations: [],
    kgEntities: [],
  });
  assert.equal(case2Lang, 'gu', 'Case 2: Gujlish transliteration detected as "gu"');
  assert.equal(case2Plan, false, 'Case 2: Gujlish greeting must NOT trigger a task plan');
  assert.equal(case2Intent.handledLocally, true, 'Case 2: Handled locally as greeting');
  assert.ok(case2Intent.reply?.includes('નમસ્તે'), 'Case 2: Reply in Gujarati script');
  passedCount++;
  console.log('✓ Case 2: Gujlish Transliterated Greeting verified');

  // Case 3: User introduction: "મારું નામ કલ્પેશ છે."
  const case3Text = 'મારું નામ કલ્પેશ છે.';
  const case3Lang = detectLanguageFromText(case3Text);
  const case3Plan = isPlanningOrWorkflowRequest(case3Text);
  assert.equal(case3Lang, 'gu', 'Case 3: Gujarati script detected');
  assert.equal(case3Plan, false, 'Case 3: Name statement must NOT trigger a task plan');
  passedCount++;
  console.log('✓ Case 3: User Introduction Statement verified');

  // Case 4: Context retention question: "મારું નામ શું છે?"
  const case4Text = 'મારું નામ શું છે?';
  const case4Lang = detectLanguageFromText(case4Text);
  const case4Plan = isPlanningOrWorkflowRequest(case4Text);
  assert.equal(case4Lang, 'gu', 'Case 4: Gujarati script detected');
  assert.equal(case4Plan, false, 'Case 4: Direct question must NOT trigger a task plan');
  passedCount++;
  console.log('✓ Case 4: Context Retention Query verified');

  // Case 5: Direct question: "સૂર્ય કઈ દિશામાં ઊગે છે?"
  const case5Text = 'સૂર્ય કઈ દિશામાં ઊગે છે?';
  const case5Lang = detectLanguageFromText(case5Text);
  const case5Plan = isPlanningOrWorkflowRequest(case5Text);
  assert.equal(case5Lang, 'gu', 'Case 5: Gujarati script detected');
  assert.equal(case5Plan, false, 'Case 5: Direct factual question must NOT trigger a task plan');
  passedCount++;
  console.log('✓ Case 5: Direct Factual Question verified');

  // Case 6: Gujlish question: "gujarat nu patnagar kayu che?"
  const case6Text = 'gujarat nu patnagar kayu che?';
  const case6Lang = detectLanguageFromText(case6Text);
  const case6Plan = isPlanningOrWorkflowRequest(case6Text);
  assert.equal(case6Lang, 'gu', 'Case 6: Gujlish question detected as "gu"');
  assert.equal(case6Plan, false, 'Case 6: Gujlish question must NOT trigger a task plan');
  passedCount++;
  console.log('✓ Case 6: Gujlish Capital Question verified');

  // Case 7: Science question: "પાણીનું રાસાયણિક સૂત્ર શું છે?"
  const case7Text = 'પાણીનું રાસાયણિક સૂત્ર શું છે?';
  const case7Lang = detectLanguageFromText(case7Text);
  const case7Plan = isPlanningOrWorkflowRequest(case7Text);
  assert.equal(case7Lang, 'gu', 'Case 7: Gujarati script detected');
  assert.equal(case7Plan, false, 'Case 7: Direct science question must NOT trigger a task plan');
  passedCount++;
  console.log('✓ Case 7: Direct Science Question verified');

  // Case 8: Acknowledgement: "આભાર, ખૂબ સરસ માહિતી આપી."
  const case8Text = 'આભાર, ખૂબ સરસ માહિતી આપી.';
  const case8Lang = detectLanguageFromText(case8Text);
  const case8Plan = isPlanningOrWorkflowRequest(case8Text);
  const case8Intent = classifyZeroCostChatIntent({
    message: case8Text,
    language: 'gu',
    memories: [],
    ragCitations: [],
    kgEntities: [],
  });
  assert.equal(case8Lang, 'gu', 'Case 8: Gujarati script detected');
  assert.equal(case8Plan, false, 'Case 8: Acknowledgement must NOT trigger a task plan');
  assert.equal(case8Intent.handledLocally, true, 'Case 8: Handled locally as acknowledgement');
  assert.ok(case8Intent.reply?.includes('આપનું સ્વાગત છે'), 'Case 8: Polite welcome response');
  assert.ok(!case8Intent.reply?.includes('Core Intelligence v1.0'), 'Case 8: No robotic marketing telemetry');
  passedCount++;
  console.log('✓ Case 8: Polite Acknowledgement verified');

  // Case 9: Explicit plan request: "એક નવી મોબાઇલ એપ્લિકેશન બનાવવા માટે ૫ પગલાંનો પ્લાન બનાવો."
  const case9Text = 'એક નવી મોબાઇલ એપ્લિકેશન બનાવવા માટે ૫ પગલાંનો પ્લાન બનાવો.';
  const case9Lang = detectLanguageFromText(case9Text);
  const case9Plan = isPlanningOrWorkflowRequest(case9Text);
  assert.equal(case9Lang, 'gu', 'Case 9: Gujarati script detected');
  assert.equal(case9Plan, true, 'Case 9: Explicit plan request MUST trigger a task plan');
  passedCount++;
  console.log('✓ Case 9: Explicit Multi-step Plan Request verified');

  // Case 10: Follow-up reasoning: "આ એપ્લિકેશન માટે કઈ ટેકનોલોજી શ્રેષ્ઠ રહેશે?"
  const case10Text = 'આ એપ્લિકેશન માટે કઈ ટેકનોલોજી શ્રેષ્ઠ રહેશે?';
  const case10Lang = detectLanguageFromText(case10Text);
  const case10Plan = isPlanningOrWorkflowRequest(case10Text);
  assert.equal(case10Lang, 'gu', 'Case 10: Gujarati script detected');
  assert.equal(case10Plan, false, 'Case 10: Follow-up question must NOT trigger an unrequested plan');
  passedCount++;
  console.log('✓ Case 10: Follow-up Context Question verified');

  // ==========================================
  // PART 2: CONTEXT & MEMORY ISOLATION
  // ==========================================
  const dummyMemories: MemoryEntry[] = [
    {
      id: 'mem_oauth_01',
      userId: 'test_ws',
      category: 'instruction',
      title: 'OAuth Tokens and Keys',
      content: 'Store OAuth client secret securely in process.env. Do not commit credentials.',
      language: 'en',
      importance: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'mem_razorpay_02',
      userId: 'test_ws',
      category: 'project',
      title: 'Razorpay Sandbox Config',
      content: 'Key id rzp_test_123456 with webhook secret verification using HMAC SHA-256.',
      language: 'en',
      importance: 5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'mem_user_city_03',
      userId: 'test_ws',
      category: 'fact',
      title: 'કલ્પેશ નું રહેઠાણ',
      content: 'કલ્પેશ અમદાવાદમાં રહે છે અને સોફ્ટવેર એન્જિનિયર તરીકે કામ કરે છે.',
      language: 'gu',
      importance: 4,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  // Test 11: Completely unrelated query must NOT retrieve OAuth or Razorpay memories
  const unrelatedSunQuery = 'સૂર્ય કઈ દિશામાં ઊગે છે?';
  const sunMatches = retrieveRelevantMemories(dummyMemories, unrelatedSunQuery, 5);
  assert.equal(
    sunMatches.length,
    0,
    'Unrelated solar question must return 0 memories (no random dump of OAuth/Razorpay)'
  );
  passedCount++;
  console.log('✓ Test 11: Zero unrelated memory dump verified');

  // Test 12: Relevant query about Kalpesh MUST retrieve only Kalpesh memory
  const kalpeshCityQuery = 'કલ્પેશ ક્યાં રહે છે?';
  const kalpeshMatches = retrieveRelevantMemories(dummyMemories, kalpeshCityQuery, 5);
  assert.equal(kalpeshMatches.length, 1, 'Only Kalpesh memory should match');
  assert.equal(kalpeshMatches[0].id, 'mem_user_city_03');
  passedCount++;
  console.log('✓ Test 12: Accurate relevant memory retrieval verified');

  // Test 13: Database confirmed write with read-back verification
  const testWorkspace = `ws_real_intel_${Date.now()}`;
  const testMemId = `mem_test_${Date.now()}`;
  const created = createMemory({
    id: testMemId,
    workspaceId: testWorkspace,
    category: 'fact',
    title: 'મારું મનપસંદ શહેર',
    content: 'મારું મનપસંદ શહેર ગાંધીનગર છે.',
    language: 'gu',
    importance: 4,
  });
  assert.equal(created.id, testMemId);
  const readBack = getMemory(testMemId, testWorkspace);
  assert.ok(readBack !== null, 'Memory must exist on database read-back');
  assert.equal(readBack?.title, 'મારું મનપસંદ શહેર');
  assert.equal(readBack?.content, 'મારું મનપસંદ શહેર ગાંધીનગર છે.');
  deleteMemory(testMemId, testWorkspace);
  const afterDelete = getMemory(testMemId, testWorkspace);
  assert.equal(afterDelete, null, 'Deleted memory must not exist');
  passedCount++;
  console.log('✓ Test 13: SQLite Memory confirmed write & read-back verified');

  // ==========================================
  // PART 3: GEMINI FAILURE & FALLBACK HONESTY
  // ==========================================

  // Test 14: Rate limit (429) formatting
  const rateLimitErr = { status: 429, message: 'Resource has been exhausted (e.g. check quota).' };
  const formatted429 = formatGeminiError(rateLimitErr, 'gu');
  assert.equal(formatted429.status, 429);
  assert.equal(formatted429.code, 'GEMINI_RATE_LIMIT');
  assert.ok(
    formatted429.message.includes('ક્વોટા') || formatted429.message.includes('મર્યાદા'),
    'Gujarati rate limit message formatted accurately'
  );
  passedCount++;
  console.log('✓ Test 14: Gemini 429 quota error formatting verified');

  // Test 15: Timeout (504) formatting
  const timeoutErr = { code: 'GEMINI_TIMEOUT', message: 'Request timed out after 28000ms' };
  const formatted504 = formatGeminiError(timeoutErr, 'gu');
  assert.equal(formatted504.status, 504);
  assert.equal(formatted504.code, 'GEMINI_TIMEOUT');
  assert.ok(
    formatted504.message.includes('સમય સમાપ્ત') || formatted504.message.includes('504'),
    'Gujarati timeout message formatted accurately'
  );
  passedCount++;
  console.log('✓ Test 15: Gemini 504 timeout error formatting verified');

  // Test 16: Local fallback reply must NOT dump unrelated memories
  const fallbackReply = buildLocalizedLocalFallbackReply({
    message: 'સૂર્ય કઈ દિશામાં ઊગે છે?',
    language: 'gu',
    memories: dummyMemories, // contains only OAuth & Razorpay & Kalpesh
    ragCitations: [],
    reason: 'Gemini API ક્વોટા મર્યાદા પૂરી થઈ છે.',
  });
  assert.ok(!fallbackReply.includes('OAuth Tokens'), 'Fallback must NOT dump OAuth memory');
  assert.ok(!fallbackReply.includes('Razorpay'), 'Fallback must NOT dump Razorpay memory');
  assert.ok(
    fallbackReply.includes('ઝીરો-કોસ્ટ લોકલ ફોલબેક') || fallbackReply.includes('સાચવેલ ડેટા મળ્યો નથી'),
    'Fallback clearly communicates fallback status honestly'
  );
  passedCount++;
  console.log('✓ Test 16: Honest fallback without unrelated memory dump verified');

  console.log(`\nALL ${passedCount} NATURAL INTELLIGENCE TESTS PASSED SUCCESSFULLY!`);
}

runNaturalIntelligenceTests().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});
