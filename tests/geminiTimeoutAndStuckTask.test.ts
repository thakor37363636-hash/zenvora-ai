import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

// Configure tight bounded timeouts BEFORE importing server/gemini modules so
// the test exercises real GEMINI_TIMEOUT_CONFIG abort + backoff retry quickly.
process.env.GEMINI_PRIMARY_TIMEOUT_MS = '2000';
process.env.GEMINI_FALLBACK_TIMEOUT_MS = '2000';
process.env.GEMINI_TOTAL_TIMEOUT_MS = '6500';

const { createApp } = await import('../server.ts');
const { getTaskPlan, saveTaskPlan } = await import('../src/server/db.ts');
const { enrichTaskPlanWorkflow } = await import('../src/server/masterBrainWorkflow.ts');
const { setGeminiGenerateOverrideForTest, testGeminiConnection } = await import(
  '../src/server/gemini.ts'
);
const { clearModelRouterStateForTest } = await import('../src/server/modelRouter.ts');

import type {
  MemoryEntry,
  RagCitation,
  RagDocument,
  SystemHealth,
  TaskPlan,
  WebResearchReport,
} from '../src/shared/types.ts';

async function httpJson<T = Record<string, unknown>>(
  baseUrl: string,
  workspaceId: string,
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-workspace-id': workspaceId,
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

async function runTests() {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const workspaceId = `ws_p1_timeout_test_${Date.now()}`;

  const { httpServer } = await createApp({
    skipVite: true,
    webResearchRunner: async (opts): Promise<WebResearchReport> => ({
      query: opts.query,
      language: opts.language ?? 'en',
      retrievedAt: new Date().toISOString(),
      totalFound: 1,
      fetchedPagesCount: 1,
      failedPagesCount: 0,
      providersTried: [
        {
          provider: 'wikipedia',
          ok: true,
          resultCount: 1,
          latencyMs: 12,
        },
      ],
      sources: [
        {
          id: 'src_p1_1',
          title: 'SQLite WAL Mode and FTS5 Full-Text Search Architecture',
          url: 'https://sqlite.org/wal.html',
          domain: 'sqlite.org',
          provider: 'wikipedia',
          snippet: 'SQLite WAL mode provides concurrent reads with atomic persistent transactions.',
          extractedContent:
            'SQLite WAL mode and FTS5 unicode61 tokenization provide reliable local persistence and hybrid search.',
          fetchStatus: 'fetched',
          retrievedAt: new Date().toISOString(),
        },
      ],
      warnings: [],
      ok: true,
    }),
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const { port } = httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // -----------------------------------------------------------------------
    // 1. Health check + honest empty DB reporting (Memories = 0, RAG = 0)
    // -----------------------------------------------------------------------
    const initialHealth = await httpJson<SystemHealth>(baseUrl, workspaceId, '/api/health');
    assert.equal(initialHealth.status, 200);
    assert.equal(initialHealth.body.ok, true);
    assert.equal(initialHealth.body.database.connected, true);
    assert.equal(initialHealth.body.database.writable, true);
    assert.equal(initialHealth.body.database.memories, 0);
    assert.equal(initialHealth.body.database.emptyMemories, true);
    assert.equal(initialHealth.body.database.ragDocuments, 0);
    assert.equal(initialHealth.body.database.emptyRagIndex, true);
    assert.equal(initialHealth.body.rag?.connected, true);
    assert.equal(initialHealth.body.rag?.ftsReady, true);
    assert.equal(initialHealth.body.rag?.empty, true);
    assert.equal(initialHealth.body.rag?.indexStatus, 'empty');
    assert.ok((initialHealth.body.tools?.total ?? 0) >= 8, 'Health check must list real tools');
    assert.ok(
      (initialHealth.body.tools?.connectedCount ?? 0) >= 5,
      'Health check must report connected deterministic tools'
    );
    assert.equal(initialHealth.body.gemini.timeoutConfig?.primaryAttemptTimeoutMs, 2000);

    const emptyMemRes = await httpJson<{ memories: MemoryEntry[]; count: number; empty: boolean }>(
      baseUrl,
      workspaceId,
      '/api/memories'
    );
    assert.equal(emptyMemRes.status, 200);
    assert.equal(emptyMemRes.body.memories.length, 0);
    assert.equal(emptyMemRes.body.count, 0);
    assert.equal(emptyMemRes.body.empty, true);

    const emptyRagRes = await httpJson<{ documents: RagDocument[]; count: number; empty: boolean }>(
      baseUrl,
      workspaceId,
      '/api/rag/documents'
    );
    assert.equal(emptyRagRes.status, 200);
    assert.equal(emptyRagRes.body.documents.length, 0);
    assert.equal(emptyRagRes.body.count, 0);
    assert.equal(emptyRagRes.body.empty, true);

    const emptyRagQuery = await httpJson<{
      citations: RagCitation[];
      totalMatches: number;
      emptyIndex: boolean;
    }>(baseUrl, workspaceId, '/api/rag/query', {
      method: 'POST',
      body: JSON.stringify({ query: 'Zenvora SQLite' }),
    });
    assert.equal(emptyRagQuery.status, 200);
    assert.equal(emptyRagQuery.body.citations.length, 0);
    assert.equal(emptyRagQuery.body.emptyIndex, true);

    // -----------------------------------------------------------------------
    // 2. Real Gemini Timeout + Retry with Backoff + Health Probe Verification
    // -----------------------------------------------------------------------
    clearModelRouterStateForTest();
    process.env.GEMINI_API_KEY = 'test-simulated-timeout-key';

    const attemptedModels: string[] = [];
    setGeminiGenerateOverrideForTest((req) => {
      attemptedModels.push(String(req.model));
      const signal = req.config?.abortSignal;
      return new Promise((_resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason ?? new Error('Aborted'));
          return;
        }
        signal?.addEventListener(
          'abort',
          () => {
            reject(signal.reason ?? new Error('Request timed out'));
          },
          { once: true }
        );
      });
    });

    const probeStart = Date.now();
    const probeRes = await testGeminiConnection('en', { timeoutMs: 800, maxRetries: 1 });
    const probeElapsed = Date.now() - probeStart;
    assert.equal(probeRes.ok, false);
    assert.equal(probeRes.code, 'GEMINI_TIMEOUT');
    assert.equal(probeRes.httpStatus, 504);
    assert.ok(probeElapsed < 4000, `Bounded timeout must abort promptly (took ${probeElapsed}ms)`);
    assert.ok(
      attemptedModels.length >= 2,
      `Expected retry/fallback attempts on timeout, got ${attemptedModels.length}: ${attemptedModels.join(', ')}`
    );

    const healthProbe = await httpJson<SystemHealth>(
      baseUrl,
      workspaceId,
      '/api/health?probe=gemini'
    );
    assert.equal(healthProbe.status, 200);
    assert.equal(healthProbe.body.ok, true, 'SQLite remains ok even when Gemini fails');
    assert.equal(healthProbe.body.status, 'degraded');
    assert.equal(healthProbe.body.gemini.probe?.ok, false);
    assert.equal(healthProbe.body.gemini.probe?.code, 'GEMINI_TIMEOUT');
    assert.equal(healthProbe.body.gemini.status, 'failed');

    // -----------------------------------------------------------------------
    // 3. Approved 4-Step Read-Only Task Execution While Gemini Times Out
    //    (Must NOT stay at 0/4 pending; deterministic tools complete cleanly!)
    // -----------------------------------------------------------------------
    clearModelRouterStateForTest();
    attemptedModels.length = 0;

    const fourStepGoal =
      'Check memory vault state, verify sqlite schema code health, research sqlite wal mode online, and audit read-only verification checks';
    const nowPlan = new Date().toISOString();
    const seededPlan: TaskPlan = enrichTaskPlanWorkflow(
      {
        id: `plan_p1_${Date.now()}`,
        conversationId: `conv_p1_${Date.now()}`,
        goal: fourStepGoal,
        language: 'en',
        complexity: 'medium',
        status: 'planned',
        steps: [
          {
            id: 'step_1_mem',
            stepNumber: 1,
            title: 'Check Memory Vault State',
            agent: 'memory',
            action: 'Read workspace memory state honestly from SQLite Memory Vault',
            rationale: 'Establish accurate baseline without fabricating stored data.',
            status: 'pending',
          },
          {
            id: 'step_2_code',
            stepNumber: 2,
            title: 'Inspect System Read-Only Files',
            agent: 'coding',
            action: 'Inspect package.json configuration read-only',
            rationale: 'Verify coding tool pipeline works independently of Gemini timeouts.',
            status: 'pending',
          },
          {
            id: 'step_3_research',
            stepNumber: 3,
            title: 'Research SQLite WAL Best Practices',
            agent: 'research',
            action: 'Search public documentation on SQLite WAL mode and FTS5 indexing',
            rationale: 'Gather verifiable external evidence using deterministic web research.',
            status: 'pending',
          },
          {
            id: 'step_4_verify',
            stepNumber: 4,
            title: 'Audit All 4 Read-Only Steps',
            agent: 'verification',
            action: 'Verify prior outputs, URLs, and SQLite consistency deterministically',
            rationale: 'Independently verify completion before marking task completed.',
            status: 'pending',
          },
        ],
        createdAt: nowPlan,
        updatedAt: nowPlan,
      },
      { executionState: 'idle', memoriesCount: 0, ragCount: 0, kgCount: 0 }
    );
    saveTaskPlan(seededPlan, workspaceId);

    const execStart = Date.now();
    const execAll = await httpJson<{
      ok: boolean;
      executedStepIds: string[];
      failedStepIds: string[];
      taskPlan: TaskPlan;
    }>(baseUrl, workspaceId, '/api/master-brain/execute-all', {
      method: 'POST',
      body: JSON.stringify({ planId: seededPlan.id, approve: true }),
    });
    const execDuration = Date.now() - execStart;

    assert.equal(execAll.status, 200);
    assert.equal(execAll.body.ok, true, 'All 4 read-only steps must finish cleanly via deterministic tools');
    assert.equal(execAll.body.executedStepIds.length, 4);
    assert.equal(execAll.body.failedStepIds.length, 0);
    assert.equal(execAll.body.taskPlan.status, 'completed');
    assert.equal(execAll.body.taskPlan.executionState, 'completed');
    assert.equal(
      execAll.body.taskPlan.steps.every((s) => s.status === 'completed'),
      true,
      'Every step must transition out of pending to completed'
    );
    assert.equal(
      execAll.body.taskPlan.steps.some((s) => s.status === 'pending' || s.status === 'in_progress'),
      false
    );
    assert.ok(
      execAll.body.taskPlan.steps[0].output?.includes('0 stored records') ||
        execAll.body.taskPlan.steps[0].output?.includes('SQLite Memory Vault: 0'),
      'Memory step must honestly report 0 saved memories instead of inventing data'
    );
    assert.ok(
      (execAll.body.taskPlan.steps[2].sources?.length ?? 0) >= 1,
      'Research step must still retrieve real sources while Gemini is timing out'
    );
    assert.equal(execAll.body.taskPlan.verificationPassed, true);

    const persistedPlan = getTaskPlan(seededPlan.id, workspaceId);
    assert.ok(persistedPlan, 'Plan must be persisted in SQLite');
    assert.equal(persistedPlan!.status, 'completed');
    assert.equal(persistedPlan!.steps.filter((s) => s.status === 'completed').length, 4);

    // -----------------------------------------------------------------------
    // 4. Server Restart Recovery: In-Progress Plan Preserves Completed Steps &
    //    Marks Orphaned Step Failed/Paused (Never Stuck in Pending/In-Progress)
    // -----------------------------------------------------------------------
    const interruptedPlanId = `plan_restart_${Date.now()}`;
    const nowRestart = new Date().toISOString();
    saveTaskPlan(
      enrichTaskPlanWorkflow(
        {
          id: interruptedPlanId,
          conversationId: `conv_restart_${Date.now()}`,
          goal: 'Test SQLite persistence across server restart',
          language: 'en',
          complexity: 'medium',
          status: 'in_progress',
          executionState: 'running',
          batchApprovedAt: nowRestart,
          taskAuthorization: {
            authorized: true,
            scope: 'safe_autonomous_execution',
            approvedAt: nowRestart,
            approvedBy: workspaceId,
            approvalAction: 'approve_all',
          },
          steps: [
            {
              id: 'r_step_1',
              stepNumber: 1,
              title: 'Step 1 Completed Before Restart',
              agent: 'memory',
              action: 'Check baseline vault state',
              rationale: 'Completed before crash',
              status: 'completed',
              output: 'Baseline check completed before restart.',
              completedAt: nowRestart,
            },
            {
              id: 'r_step_2',
              stepNumber: 2,
              title: 'Step 2 Interrupted During Execution',
              agent: 'coding',
              action: 'Inspect tsconfig.json read-only',
              rationale: 'Simulates server crash mid-step',
              status: 'in_progress',
              startedAt: nowRestart,
            },
            {
              id: 'r_step_3',
              stepNumber: 3,
              title: 'Step 3 Research Pending',
              agent: 'research',
              action: 'Check SQLite documentation',
              rationale: 'Runs after recovery',
              status: 'pending',
            },
            {
              id: 'r_step_4',
              stepNumber: 4,
              title: 'Step 4 Final Verification',
              agent: 'verification',
              action: 'Verify all steps completed after recovery',
              rationale: 'Audits final result',
              status: 'pending',
            },
          ],
          createdAt: nowRestart,
          updatedAt: nowRestart,
        },
        { executionState: 'running' }
      ),
      workspaceId
    );

    // Boot a fresh Express app instance -> triggers reconcileInterruptedTasksOnBoot
    const rebooted = await createApp({
      skipVite: true,
      webResearchRunner: async (opts): Promise<WebResearchReport> => ({
        query: opts.query,
        language: opts.language ?? 'en',
        retrievedAt: new Date().toISOString(),
        totalFound: 1,
        fetchedPagesCount: 1,
        failedPagesCount: 0,
        providersTried: [{ provider: 'wikipedia', ok: true, resultCount: 1, latencyMs: 5 }],
        sources: [
          {
            id: 'src_reboot_1',
            title: 'SQLite Recovery Reference',
            url: 'https://sqlite.org/atomiccommit.html',
            domain: 'sqlite.org',
            provider: 'wikipedia',
            snippet: 'Atomic commit and recovery guarantee durable state.',
            extractedContent: 'SQLite recovers committed rows cleanly on restart.',
            fetchStatus: 'fetched',
            retrievedAt: new Date().toISOString(),
          },
        ],
        warnings: [],
        ok: true,
      }),
    });
    const recoveredPlan = getTaskPlan(interruptedPlanId, workspaceId);
    assert.ok(recoveredPlan);
    assert.equal(recoveredPlan!.executionState, 'paused');
    assert.equal(recoveredPlan!.steps[0].status, 'completed');
    assert.equal(recoveredPlan!.steps[0].output, 'Baseline check completed before restart.');
    assert.equal(recoveredPlan!.steps[1].status, 'failed');
    assert.ok(recoveredPlan!.steps[1].lastError?.startsWith('INTERRUPTED:'));
    assert.equal(recoveredPlan!.taskAuthorization?.authorized, true);

    await new Promise<void>((resolve) =>
      rebooted.httpServer.listen(0, '127.0.0.1', () => resolve())
    );
    try {
      const rebootUrl = `http://127.0.0.1:${(rebooted.httpServer.address() as AddressInfo).port}`;
      const resumed = await httpJson<{
        ok: boolean;
        executedStepIds: string[];
        taskPlan: TaskPlan;
      }>(rebootUrl, workspaceId, '/api/master-brain/execute-all', {
        method: 'POST',
        body: JSON.stringify({ planId: interruptedPlanId, approve: true }),
      });
      assert.equal(resumed.status, 200);
      assert.equal(resumed.body.ok, true);
      assert.equal(resumed.body.taskPlan.status, 'completed');
      assert.deepEqual(
        resumed.body.executedStepIds,
        ['r_step_2', 'r_step_3', 'r_step_4'],
        'Completed step 1 must stay preserved while remaining 3 steps complete'
      );
      assert.equal(
        resumed.body.taskPlan.steps[0].output,
        'Baseline check completed before restart.'
      );
    } finally {
      rebooted.httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => rebooted.httpServer.close(() => resolve()));
    }

    // -----------------------------------------------------------------------
    // 5. SQLite Memory & RAG Indexing Connection Verification
    // -----------------------------------------------------------------------
    const memPost = await httpJson<{ confirmed: boolean; memory: MemoryEntry }>(
      baseUrl,
      workspaceId,
      '/api/memories',
      {
        method: 'POST',
        body: JSON.stringify({
          category: 'project',
          title: 'ZENVORA Priority 1 Verified',
          content: 'Bounded Gemini timeouts and SQLite step persistence verified end-to-end.',
          language: 'en',
          importance: 5,
        }),
      }
    );
    assert.equal(memPost.status, 201);
    assert.equal(memPost.body.confirmed, true);

    const ragPost = await httpJson<{ confirmed: boolean; document: RagDocument }>(
      baseUrl,
      workspaceId,
      '/api/rag/documents',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'ZENVORA Resilience Runbook',
          content:
            'When Gemini times out, deterministic tools execute independently and update SQLite task steps.',
          sourceType: 'document',
          language: 'en',
        }),
      }
    );
    assert.equal(ragPost.status, 201);
    assert.equal(ragPost.body.confirmed, true);

    const ragSearch = await httpJson<{
      citations: RagCitation[];
      totalMatches: number;
      emptyIndex: boolean;
    }>(baseUrl, workspaceId, '/api/rag/query', {
      method: 'POST',
      body: JSON.stringify({ query: 'deterministic tools SQLite task steps' }),
    });
    assert.equal(ragSearch.status, 200);
    assert.equal(ragSearch.body.emptyIndex, false);
    assert.ok(ragSearch.body.totalMatches >= 1);

    const postHealth = await httpJson<SystemHealth>(baseUrl, workspaceId, '/api/health');
    assert.equal(postHealth.status, 200);
    assert.equal(postHealth.body.database.emptyMemories, false);
    assert.equal(postHealth.body.database.memories, 1);
    assert.equal(postHealth.body.database.emptyRagIndex, false);
    assert.equal(postHealth.body.database.ragDocuments, 2);
    assert.equal(postHealth.body.rag?.indexStatus, 'populated');

    console.log(
      JSON.stringify(
        {
          suite: 'geminiTimeoutAndStuckTask.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          workspaceId,
          fourStepTaskId: seededPlan.id,
          fourStepDurationMs: execDuration,
          fourStepStatuses: execAll.body.taskPlan.steps.map((s) => ({
            stepNumber: s.stepNumber,
            agent: s.agent,
            status: s.status,
            completedAt: s.completedAt,
          })),
          timeoutProbe: probeRes,
          restartRecoveredPlanId: interruptedPlanId,
          finalHealthSummary: {
            status: postHealth.body.status,
            memories: postHealth.body.database.memories,
            ragDocuments: postHealth.body.rag?.indexedDocuments,
            ragChunks: postHealth.body.rag?.indexedChunks,
            toolsConnected: postHealth.body.tools?.connectedCount,
            toolsTotal: postHealth.body.tools?.total,
          },
        },
        null,
        2
      )
    );
  } finally {
    setGeminiGenerateOverrideForTest(null);
    clearModelRouterStateForTest();
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('geminiTimeoutAndStuckTask.test.ts FAILED:', err);
    process.exit(1);
  });
