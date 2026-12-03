import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import {
  getLocalUsageDailyStats,
  getWorkspaceUsageSummary,
  recordApiUsageEvent,
} from '../src/server/db.ts';
import {
  clearModelRouterStateForTest,
  recordProviderFailure,
} from '../src/server/modelRouter.ts';
import {
  buildSafeFts5MatchQuery,
  chunkDocumentText,
  detectTextScript,
  normalizeMultilingualText,
  stripIndicInflectionSuffix,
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
  const uidA = `uid_ragq_a_${stamp}`;
  const uidB = `uid_ragq_b_${stamp}`;
  const guestWs = `ws_ragq_guest_${stamp}`;

  // 1. Script detection, safe Indic normalization & suffix stemming
  assert.equal(detectTextScript('સૌરાષ્ટ્રના કચ્છ વિસ્તારમાં સૌર ઉર્જા સિસ્ટમ'), 'gu');
  assert.equal(detectTextScript('राजस्थान के ग्रामीण क्षेत्रों में सौर ऊर्जा नेटवर्क'), 'hi');
  assert.equal(detectTextScript('Offline SQLite workspace telemetry architecture'), 'en');
  assert.equal(stripIndicInflectionSuffix('સૌરાષ્ટ્રના'), 'સૌરાષ્ટ્ર');
  assert.equal(stripIndicInflectionSuffix('क्षेत्रों'), 'क्षेत्र');
  assert.ok(normalizeMultilingualText('\u200Bभारत\u0964और \uFEFFગુજરાત').includes('भारत। और ગુજરાત'));

  const ftsInflected = buildSafeFts5MatchQuery('સૌરાષ્ટ્રના ખેડૂતો અને राजस्थान');
  assert.ok(ftsInflected?.includes('"સૌરાષ્ટ્ર"'), 'Safe GU base stem must be in FTS5 query');
  assert.ok(!ftsInflected?.includes('"અને"'), 'Gujarati stopword should be filtered when content tokens exist');

  // 2. Mixed-language paragraph boundary preservation
  const trilingualDoc = [
    'ગુજરાતી વિભાગ: સૌરાષ્ટ્ર કચ્છ વિસ્તારમાં સૌર ઉર્જા આધારિત માઇક્રોગ્રિડ સ્થાનિક ખેડૂતોને સ્વચ્છ વીજળી આપે છે.',
    '',
    'हिन्दी अनुभाग: राजस्थान और मध्य प्रदेश के ग्रामीण क्षेत्रों में विकेन्द्रीकृत सौर ऊर्जा नेटवर्क सिंचाई पंप चलाता है।',
    '',
    'English Architecture Section: The VISHWA AI edge gateway logs inverter fault alerts and cold-storage thresholds in SQLite.',
  ].join('\n\n');

  // Even with large chunkSize=1000, distinct GU/HI/EN paragraphs stay cleanly separated
  const paraChunks = chunkDocumentText(trilingualDoc, { chunkSize: 1000, overlap: 120 });
  assert.equal(paraChunks.length, 3, 'GU, HI, and EN paragraphs must remain separate chunks');
  assert.equal(detectTextScript(paraChunks[0].content), 'gu');
  assert.equal(detectTextScript(paraChunks[1].content), 'hi');
  assert.equal(detectTextScript(paraChunks[2].content), 'en');
  assert.ok(!paraChunks[0].content.includes('राजस्थान'), 'Gujarati chunk must not bleed into Hindi');
  assert.ok(!paraChunks[1].content.includes('VISHWA AI'), 'Hindi chunk must not bleed into English');

  // Oversized same-language paragraph still uses configurable overlap
  const longEnglishPara = Array.from({ length: 8 }, (_, idx) =>
    `Sentence ${idx + 1} explains deterministic SQLite FTS5 indexing and boundary overlap preservation.`
  ).join(' ');
  const overlapChunks = chunkDocumentText(longEnglishPara, { chunkSize: 220, overlap: 60 });
  assert.ok(overlapChunks.length >= 2);
  assert.ok(overlapChunks[1].charStart < overlapChunks[0].charEnd, 'Intra-paragraph chunks preserve overlap');

  const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
  const inspectDb = new DatabaseSync(dbPath);
  const preGlobalAuditCount = (
    inspectDb.prepare('SELECT COUNT(*) AS c FROM api_usage_events').get() as { c: number }
  ).c;
  inspectDb.close();

  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-ragq-a') return { uid: uidA, email: 'ragq-a@example.com' };
    if (token === 'token-ragq-b') return { uid: uidB, email: 'ragq-b@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  // Disable / cool down Gemini to verify pure zero-cost local retrieval works without Gemini
  recordProviderFailure('gemini', {
    code: 'GEMINI_DISABLED_FOR_TEST',
    message: 'Simulated Gemini outage',
    cooldownMs: 60_000,
  });

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const headersA = { Authorization: 'Bearer token-ragq-a' };
  const headersB = { Authorization: 'Bearer token-ragq-b' };
  const headersGuest = { 'x-workspace-id': guestWs };

  try {
    // 3. Ingest mixed-language + dedicated GU/HI/EN documents
    const mixedRes = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'Trilingual Solar Microgrid Guide (GU/HI/EN)',
        content: trilingualDoc,
        sourceType: 'document',
        trustLevel: 'user_verified',
        language: 'gu',
      }),
    });
    assert.equal(mixedRes.status, 201);
    const mixedDoc = mixedRes.body.document as { id: string; chunkCount: number };
    assert.equal(mixedDoc.chunkCount, 3, 'Mixed trilingual document must index into 3 paragraph chunks');

    const guOnlyRes = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'ભાવનગર દરિયાકાંઠા પવન ઉર્જા',
        content: 'ભાવનગર જિલ્લામાં દરિયાકાંઠાના પવન ઉર્જા ટર્બાઇન માછીમારો માટે બરફ સંગ્રહ પ્લાન્ટ ચલાવે છે.',
        sourceType: 'note',
        trustLevel: 'user_verified',
        language: 'gu',
      }),
    });
    assert.equal(guOnlyRes.status, 201);
    const guOnlyId = (guOnlyRes.body.document as { id: string }).id;

    const hiOnlyRes = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'वाराणसी बायोगैस संयंत्र विवरण',
        content: 'वाराणसी के कृषि क्लस्टर में सामुदायिक बायोगैस संयंत्र से जैविक खाद और स्वच्छ ईंधन बनता है।',
        sourceType: 'note',
        trustLevel: 'user_verified',
        language: 'hi',
      }),
    });
    assert.equal(hiOnlyRes.status, 201);
    const hiOnlyId = (hiOnlyRes.body.document as { id: string }).id;

    const enOnlyRes = await httpJson(baseUrl, '/api/rag/documents', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'Edge Telemetry Watchdog Spec',
        content: 'The RS-485 Modbus polling daemon writes hourly inverter diagnostics directly to WAL-mode SQLite.',
        sourceType: 'note',
        trustLevel: 'user_verified',
        language: 'en',
      }),
    });
    assert.equal(enOnlyRes.status, 201);
    const enOnlyId = (enOnlyRes.body.document as { id: string }).id;

    // 4. Gujarati, Hindi, English queries & Citation Accuracy (with no cross-script false-positive chunk leakage)
    const qGuMixed = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'સૌરાષ્ટ્રના ખેડૂતો સૌર ઉર્જા માઇક્રોગ્રિડ', topK: 5 }),
    });
    assert.equal(qGuMixed.status, 200);
    assert.equal(qGuMixed.body.vectorMethod, 'fnv1a_128d_feature_hash');
    const guCitations = qGuMixed.body.citations as Array<{
      citationId: string;
      documentId: string;
      chunkId: string;
      chunkIndex: number;
      snippet: string;
    }>;
    assert.ok(guCitations.length >= 1);
    assert.equal(guCitations[0].citationId, 'R1');
    assert.equal(guCitations[0].documentId, mixedDoc.id);
    assert.equal(guCitations[0].chunkIndex, 0);
    assert.ok(guCitations[0].snippet.includes('સૌરાષ્ટ્ર'));
    assert.ok(
      !guCitations.some((c) => c.documentId === mixedDoc.id && c.chunkIndex !== 0),
      'Gujarati query must NOT pull unrelated Hindi/English chunks from mixedDoc via 128D hash collision'
    );

    const qGuDedicated = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'ભાવનગર પવન ઉર્જા બરફ સંગ્રહ', topK: 3 }),
    });
    assert.equal(qGuDedicated.status, 200);
    const guDedCites = qGuDedicated.body.citations as Array<{ documentId: string; snippet: string }>;
    assert.equal(guDedCites[0].documentId, guOnlyId);
    assert.ok(guDedCites[0].snippet.includes('ભાવનગર'));

    const qHiMixed = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'राजस्थान ग्रामीण क्षेत्रों सौर ऊर्जा सिंचाई', topK: 5 }),
    });
    assert.equal(qHiMixed.status, 200);
    const hiCitations = qHiMixed.body.citations as Array<{
      documentId: string;
      chunkIndex: number;
      snippet: string;
    }>;
    assert.ok(hiCitations.length >= 1);
    assert.equal(hiCitations[0].documentId, mixedDoc.id);
    assert.equal(hiCitations[0].chunkIndex, 1);
    assert.ok(hiCitations[0].snippet.includes('राजस्थान'));
    assert.ok(
      !hiCitations.some((c) => c.documentId === mixedDoc.id && c.chunkIndex !== 1),
      'Hindi query must NOT pull Gujarati/English chunks from mixedDoc'
    );

    const qHiDedicated = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'वाराणसी बायोगैस जैविक खाद', topK: 3 }),
    });
    assert.equal(qHiDedicated.status, 200);
    assert.equal((qHiDedicated.body.citations as Array<{ documentId: string }>)[0].documentId, hiOnlyId);

    const qEnDedicated = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ query: 'RS-485 Modbus inverter diagnostics SQLite', topK: 3 }),
    });
    assert.equal(qEnDedicated.status, 200);
    assert.equal((qEnDedicated.body.citations as Array<{ documentId: string }>)[0].documentId, enOnlyId);

    // 5. Workspace Isolation (User B & Guest cannot see or query User A's docs)
    const listB = await httpJson(baseUrl, '/api/rag/documents', { headers: headersB });
    assert.equal((listB.body.documents as unknown[]).length, 0);
    const qGuestGu = await httpJson(baseUrl, '/api/rag/query', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({ query: 'સૌરાષ્ટ્ર ભાવનગર સૌર ઉર્જા' }),
    });
    assert.equal((qGuestGu.body.citations as unknown[]).length, 0);

    // 6. Local Query Audit Optimization: repeat 6 more local/cached queries -> 0 new api_usage_events rows!
    for (let i = 0; i < 6; i++) {
      const repeatRes = await httpJson(baseUrl, '/api/rag/query', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ query: 'RS-485 Modbus inverter diagnostics SQLite', topK: 3 }),
      });
      assert.equal(repeatRes.status, 200);
      assert.equal(repeatRes.body.cacheHit, true);
    }

    // Record one error event to confirm error auditing STILL records individually in api_usage_events
    recordApiUsageEvent({
      workspaceId: uidA,
      provider: 'local-rag',
      model: 'test-error-check',
      scope: 'rag-query',
      routeKind: 'local',
      status: 'error',
      errorCode: 'SYNTHETIC_AUDIT_CHECK',
    });

    const dbCheck = new DatabaseSync(dbPath);
    try {
      const uidALocalEventRows = (
        dbCheck
          .prepare("SELECT COUNT(*) AS c FROM api_usage_events WHERE workspace_id = ? AND status = 'ok'")
          .get(uidA) as { c: number }
      ).c;
      const uidAErrorRows = (
        dbCheck
          .prepare("SELECT COUNT(*) AS c FROM api_usage_events WHERE workspace_id = ? AND status = 'error'")
          .get(uidA) as { c: number }
      ).c;
      const postGlobalAuditCount = (
        dbCheck.prepare('SELECT COUNT(*) AS c FROM api_usage_events').get() as { c: number }
      ).c;

      assert.equal(
        uidALocalEventRows,
        0,
        'Successful zero-cost local RAG queries must NOT insert individual rows into api_usage_events'
      );
      assert.equal(uidAErrorRows, 1, 'Error events must still be individually audited in api_usage_events');
      assert.ok(
        postGlobalAuditCount >= preGlobalAuditCount,
        'Existing api_usage_events audit history must never be deleted'
      );
    } finally {
      dbCheck.close();
    }

    // Daily aggregated rollup & getWorkspaceUsageSummary remain accurate
    const dailyStats = getLocalUsageDailyStats(uidA);
    const localBucket = dailyStats.find((d) => d.scope === 'rag-query' && d.routeKind === 'local');
    const cachedBucket = dailyStats.find((d) => d.scope === 'rag-query' && d.routeKind === 'cached');
    assert.equal(localBucket?.hitCount, 5);
    assert.equal(cachedBucket?.hitCount, 6);

    const summaryA = getWorkspaceUsageSummary(uidA);
    assert.equal(summaryA.llmCallsToday, 0);
    assert.equal(summaryA.estimatedCostUsdToday, 0);
    assert.equal(summaryA.localCallsToday, 6); // 5 aggregated ok + 1 error event
    assert.equal(summaryA.cacheHitsToday, 6);
    assert.equal(summaryA.errorsToday, 1);

    // Workspace B usage summary stays isolated at zero
    const summaryB = getWorkspaceUsageSummary(uidB);
    assert.equal(summaryB.localCallsToday, 0);
    assert.equal(summaryB.cacheHitsToday, 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    const cleanDb = new DatabaseSync(dbPath);
    try {
      for (const ws of [uidA, uidB, guestWs]) {
        cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM workspace_budgets WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM rag_chunks_fts WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM rag_chunks WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM rag_documents WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_provenance WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_relations WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM kg_entities WHERE workspace_id = ?').run(ws);
        cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(ws);
      }
    } finally {
      cleanDb.close();
    }
    clearModelRouterStateForTest();
  }

  console.log('ALL PHASE 2 RAG QUALITY REGRESSION TESTS PASSED (0 Gemini calls used)');
}

runTests().catch((err) => {
  console.error('RAG QUALITY TEST SUITE FAILED:', err);
  process.exit(1);
});
