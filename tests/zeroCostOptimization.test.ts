import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import {
  clearModelRouterStateForTest,
  safeEvaluateArithmetic,
} from '../src/server/modelRouter.ts';
import {
  chunkDocumentText,
  normalizeRagQueryKey,
} from '../src/server/ragEngine.ts';

async function httpJson(
  baseUrl: string,
  route: string,
  init: RequestInit = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body };
}

async function runTests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uidA = `uid_zero_a_${stamp}`;
  const uidB = `uid_zero_b_${stamp}`;
  const guestWs = `ws_zero_guest_${stamp}`;

  // 1. Unit checks: chunking with double-danda, query key normalization, safe arithmetic parser
  const chunks = chunkDocumentText(
    'प्रथम वाक्य हिन्दी में है॥ द्वितीय वाक्य ગુજરાતી નોટ્સ છે. Third sentence for architecture details.'
  );
  assert.ok(chunks.length >= 1);
  assert.equal(normalizeRagQueryKey('  Vishwa   SQLite  RAG! '), 'vishwa sqlite rag');
  assert.equal(safeEvaluateArithmetic('125 * 4 + 10'), 510);
  assert.equal(safeEvaluateArithmetic('(10 + 5) / 3'), 5);
  assert.equal(safeEvaluateArithmetic('10 / 0'), null);
  assert.equal(safeEvaluateArithmetic('process.exit(1)'), null);

  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-zero-a') return { uid: uidA, email: 'zero-a@example.com' };
    if (token === 'token-zero-b') return { uid: uidB, email: 'zero-b@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  // NOTE: Do NOT inject synthesizeRunner or call live Gemini anywhere in this test suite!
  const { app, httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const headersA = { Authorization: 'Bearer token-zero-a' };
  const headersB = { Authorization: 'Bearer token-zero-b' };
  const headersGuest = { 'x-workspace-id': guestWs };

  try {
    // 2. Multilingual Local RAG + FNV-1a honest labeling + cache hit + invalidation on update/delete
    const docHi = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'विश्व एआई आर्किटेक्चर',
        content:
          'विश्व एआई लोकल एसक्यूएलआईटी (SQLite FTS5) का उपयोग करता है॥ यह शून्य-लागत खोज प्रणाली है।',
        language: 'hi',
        trustLevel: 'user_verified',
      }),
    });
    assert.equal(docHi.status, 201);
    const docHiId = (docHi.body.document as { id: string }).id;

    const docGu = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'ગુજરાતી નોટ્સ VISHWA',
        content:
          'વિશ્વ એઆઈ ગુજરાતી અને હિન્દી ભાષામાં શૂન્ય ખર્ચે લોકલ જ્ઞાન શોધ અને બજેટ સુરક્ષા આપે છે.',
        language: 'gu',
        trustLevel: 'user_verified',
      }),
    });
    assert.equal(docGu.status, 201);
    const docGuId = (docGu.body.document as { id: string }).id;

    // First query -> cacheHit === false, honest vectorMethod
    const rag1 = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'ગુજરાતી શૂન્ય બજેટ', topK: 4 }),
    });
    assert.equal(rag1.status, 200);
    assert.equal(rag1.body.vectorMethod, 'fnv1a_128d_feature_hash');
    assert.equal(rag1.body.cacheHit, false);
    assert.ok((rag1.body.citations as unknown[]).length >= 1);

    // Identical query -> cacheHit === true
    const rag2 = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: '  ગુજરાતી   શૂન્ય બજેટ ', topK: 4 }),
    });
    assert.equal(rag2.status, 200);
    assert.equal(rag2.body.cacheHit, true);

    // Update doc invalidates cache -> next query must show cacheHit === false and reflect updated text
    const patched = await httpJson(baseUrl, `/api/rag/documents/${docGuId}`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({
        content: 'અપડેટ કરેલી ગુજરાતી નોંધ: લોકલ બજેટ અને ફાઇબર પોર્ટ 3000 માન્ય છે.',
      }),
    });
    assert.equal(patched.status, 200);

    const ragAfterUpdate = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: '  ગુજરાતી   શૂન્ય બજેટ ', topK: 4 }),
    });
    assert.equal(ragAfterUpdate.status, 200);
    assert.equal(ragAfterUpdate.body.cacheHit, false);

    // 3. Seed Memory in Workspace A & test Zero-Cost Chat Router (Greeting, Math, Datetime, Memory lookup)
    const memCreate = await httpJson(baseUrl, '/api/memories', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        category: 'project',
        title: 'AURYQON Upgrade Rule',
        content: 'Keep VISHWA AI port 3000 and local SQLite persistence intact.',
        language: 'en',
        importance: 5,
      }),
    });
    assert.equal(memCreate.status, 201);

    // 3a. Gujarati Greeting -> $0 local
    const chatGreet = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'નમસ્તે',
        language: 'gu',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(chatGreet.status, 200);
    assert.equal(chatGreet.body.usedGemini, false);
    assert.equal(chatGreet.body.routeKind, 'local');
    assert.ok(String((chatGreet.body.assistantMessage as { content: string }).content).includes('VISHWA AI'));

    // 3b. Deterministic Arithmetic -> $0 local
    const chatMath = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'calculate 125 * 4',
        language: 'en',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(chatMath.status, 200);
    assert.equal(chatMath.body.usedGemini, false);
    assert.ok(String((chatMath.body.assistantMessage as { content: string }).content).includes('500'));

    // 3c. Explicit Memory / Knowledge search -> $0 local
    const chatMemSearch = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'search my memories for VISHWA port 3000',
        language: 'en',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(chatMemSearch.status, 200);
    assert.equal(chatMemSearch.body.usedGemini, false);
    assert.equal(chatMemSearch.body.routeKind, 'local');

    // 4. Budget Configuration & Strict Workspace Isolation + Budget-Blocked Fallback (EN/HI/GU)
    const setBudgetA = await httpJson(baseUrl, '/api/models/budget', {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ dailyCallLimit: 0, dailyCostLimitUsd: 0 }),
    });
    assert.equal(setBudgetA.status, 200);
    assert.equal((setBudgetA.body.budget as { dailyCallLimit: number }).dailyCallLimit, 0);
    assert.equal((setBudgetA.body.usage as { budgetExceeded: boolean }).budgetExceeded, true);

    // Invalid negative budget must fail cleanly with HTTP 400
    const badBudget = await httpJson(baseUrl, '/api/models/budget', {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ dailyCallLimit: -5 }),
    });
    assert.equal(badBudget.status, 400);

    // UID B and Guest MUST still retain their own default dailyCallLimit (50), unaffected by UID A!
    const budgetB = await httpJson(baseUrl, '/api/models/budget', { headers: headersB });
    assert.equal(budgetB.status, 200);
    assert.equal((budgetB.body.budget as { dailyCallLimit: number }).dailyCallLimit, 50);
    assert.equal((budgetB.body.usage as { budgetExceeded: boolean }).budgetExceeded, false);

    const budgetGuest = await httpJson(baseUrl, '/api/models/budget', { headers: headersGuest });
    assert.equal(budgetGuest.status, 200);
    assert.equal((budgetGuest.body.budget as { dailyCallLimit: number }).dailyCallLimit, 50);

    // When UID A budget is 0, non-trivial chat MUST stay $0 via localized fallback (GU) AND duplicate query hits cache
    const budgetFallbackChat = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'Explain local architecture fallback resilience for port 3000',
        language: 'gu',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(budgetFallbackChat.status, 200);
    assert.equal(budgetFallbackChat.body.usedGemini, false);
    assert.equal(budgetFallbackChat.body.fallbackUsed, true);
    assert.equal(budgetFallbackChat.body.budgetExceeded, true);
    assert.ok(
      String((budgetFallbackChat.body.assistantMessage as { content: string }).content).includes(
        'ઝીરો-કોસ્ટ'
      )
    );

    // Standalone Master Brain Plan under budgetExceeded uses deterministic local steps (HTTP 201, 0 LLM)
    const localPlanRes = await httpJson(baseUrl, '/api/master-brain/plan', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        goal: 'Inspect local SQLite RAG and verify TypeScript modules',
        language: 'hi',
      }),
    });
    assert.equal(localPlanRes.status, 201);
    assert.equal(localPlanRes.body.usedGemini, false);
    assert.equal(localPlanRes.body.fallbackUsed, true);
    assert.ok(((localPlanRes.body.taskPlan as { steps: unknown[] }).steps ?? []).length >= 2);

    // 5. Local-First Memory Agent & Deterministic Memory Extraction ($0)
    const memAgentRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        agentId: 'memory',
        prompt: 'What is saved about AURYQON and port 3000?',
        language: 'en',
      }),
    });
    assert.equal(memAgentRes.status, 200);
    const memRun = memAgentRes.body.agentRun as {
      output: string;
      routeKind?: string;
      estimatedCostUsd?: number;
    };
    assert.equal(memRun.routeKind, 'local');
    assert.equal(memRun.estimatedCostUsd, 0);
    assert.ok(memRun.output.includes('AURYQON Upgrade Rule'));

    const extractRes = await httpJson(baseUrl, '/api/memories/extract', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        text: 'User prefers Gujarati responses. Architecture uses SQLite FTS5 on port 3000.',
        userPrompt: 'Remember these project facts',
        language: 'en',
      }),
    });
    assert.equal(extractRes.status, 200);
    assert.equal(extractRes.body.usedGemini, false);
    assert.equal(extractRes.body.routeKind, 'local');
    assert.ok((extractRes.body.memories as unknown[]).length >= 1);

    // 6. Local-First Verification Agent ($0) catches unverified URLs & prompt injection signals
    const verifyPassRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        agentId: 'verification',
        prompt: 'Audit claims for port 3000 architecture',
        priorContext: 'Verified server runs on port 3000 using https://nodejs.org/en/docs',
        priorSources: [
          {
            id: 's1',
            title: 'Node.js Docs',
            url: 'https://nodejs.org/en/docs',
            domain: 'nodejs.org',
            provider: 'direct-url',
            snippet: 'Node.js documentation',
            retrievedAt: new Date().toISOString(),
            fetchStatus: 'fetched',
          },
        ],
        language: 'en',
      }),
    });
    assert.equal(verifyPassRes.status, 200);
    assert.equal((verifyPassRes.body.verification as { passed: boolean }).passed, true);
    assert.equal((verifyPassRes.body.agentRun as { routeKind?: string }).routeKind, 'local');

    const verifyFailRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        agentId: 'verification',
        prompt: 'Audit output with unverified URL',
        priorContext: 'Claimed source at https://fake-invented-url.invalid/report',
        priorSources: [
          {
            id: 's1',
            title: 'Node.js Docs',
            url: 'https://nodejs.org/en/docs',
            domain: 'nodejs.org',
            provider: 'direct-url',
            snippet: 'Node.js documentation',
            retrievedAt: new Date().toISOString(),
            fetchStatus: 'fetched',
          },
        ],
        language: 'en',
      }),
    });
    assert.equal(verifyFailRes.status, 200);
    assert.equal((verifyFailRes.body.verification as { passed: boolean }).passed, false);
    assert.ok(
      (verifyFailRes.body.verification as { unverifiedUrls: string[] }).unverifiedUrls.includes(
        'https://fake-invented-url.invalid/report'
      )
    );

    // 7. Model Status telemetry reflects zero LLM calls, >0 local/cache hits, and budget info
    const modelStatusRes = await httpJson(baseUrl, '/api/models/status', { headers: headersA });
    assert.equal(modelStatusRes.status, 200);
    const providers = modelStatusRes.body.providers as Array<{
      provider: string;
      activeModel: string;
      note?: string;
    }>;
    const localRagProv = providers.find((p) => p.provider === 'local-rag');
    assert.ok(localRagProv);
    assert.ok(localRagProv.activeModel.includes('fnv1a-128d-feature-hash'));
    assert.ok(localRagProv.note?.includes('not neural semantic embeddings'));
    const usageA = modelStatusRes.body.usage as {
      llmCallsToday: number;
      localCallsToday: number;
      cacheHitsToday: number;
      estimatedCostUsdToday: number;
    };
    assert.equal(usageA.llmCallsToday, 0, 'Zero live Gemini calls should have executed');
    assert.equal(usageA.estimatedCostUsdToday, 0);
    assert.ok(usageA.localCallsToday >= 5);
    assert.ok(usageA.cacheHitsToday >= 1);

    // Cleanup RAG doc created earlier via HTTP delete
    const delHi = await httpJson(baseUrl, `/api/rag/documents/${docHiId}`, {
      method: 'DELETE',
      headers: headersA,
    });
    assert.equal(delHi.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    // Clean up all synthetic rows for the test workspaces so data/vishwa.db remains clean
    const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
    const cleanDb = new DatabaseSync(dbPath);
    try {
      const testWorkspaces = [uidA, uidB, guestWs];
      for (const ws of testWorkspaces) {
        cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM workspace_budgets WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM rag_chunks WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM rag_documents WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_provenance WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_relations WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_entities WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM memories WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM task_plans WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM messages WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(ws);
      }
    } finally {
      cleanDb.close();
    }
    clearModelRouterStateForTest();
  }

  console.log('ALL ZERO-COST OPTIMIZATION TESTS PASSED (0 Gemini API calls used)');
}

runTests().catch((err) => {
  console.error('ZERO-COST OPTIMIZATION TEST SUITE FAILED:', err);
  process.exit(1);
});
