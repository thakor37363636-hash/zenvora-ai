import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import type { TaskPlan, WebResearchReport } from '../src/shared/types.ts';

async function httpJson<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-workspace-id': 'ws_onetap_test',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

async function runTests() {
  let attemptCounter = 0;
  let forceNextVerificationFail = false;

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
          latencyMs: 30,
        },
      ],
      sources: [
        {
          id: 'src_test_1',
          title: 'ZENVORA Architecture Benchmark',
          url: 'https://example.org/zenvora-benchmark',
          domain: 'example.org',
          provider: 'wikipedia',
          snippet: 'Verified public architecture benchmark summary.',
          extractedContent: 'Verified public architecture benchmark summary for autonomous pipelines.',
          fetchStatus: 'fetched',
          retrievedAt: new Date().toISOString(),
        },
      ],
      warnings: [],
      ok: true,
    }),
    synthesizeRunner: async (prompt, systemInstruction) => {
      attemptCounter++;
      if (prompt.includes('TRANSIENT_RETRY_TRIGGER') && attemptCounter === 1) {
        const transientErr = new Error('HTTP 503 Service Unavailable transient upstream glitch');
        (transientErr as Error & { status?: number }).status = 503;
        throw transientErr;
      }
      if (systemInstruction.includes('Verification Agent')) {
        if (forceNextVerificationFail) {
          return JSON.stringify({
            passed: false,
            verdict: 'FAIL',
            summary: 'Verification failed intentionally for negative test.',
            checkedItems: ['Verified prior specialist steps'],
            failures: ['Intentional verification failure triggered.'],
            recommendations: ['Inspect step evidence before marking completed.'],
          });
        }
        return JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'All prior specialist outputs and sources checked and verified.',
          checkedItems: ['Verified specialist alignment', 'Checked source attribution'],
          failures: [],
          recommendations: [],
        });
      }
      return `Verified execution output for: ${prompt.slice(0, 120)}`;
    },
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const { port } = httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Create a standard multi-step plan (safe internal steps — no confirmation prompts!)
    const created = await httpJson<{ taskPlan: TaskPlan; conversationId: string }>(
      baseUrl,
      '/api/master-brain/plan',
      {
        method: 'POST',
        body: JSON.stringify({
          goal: 'Compare free open-source LLM caching strategies and verify benchmark report',
          language: 'en',
        }),
      }
    );
    assert.equal(created.status, 201);
    const plan = created.body.taskPlan;
    assert.ok(plan.steps.length >= 2, 'Plan should decompose into multiple specialist steps');
    assert.equal(plan.stageProgress?.length, 7, 'Plan should track all 7 pipeline stages');
    assert.equal(
      plan.steps.some((s) => s.requiresConfirmation),
      false,
      'Safe internal steps must NOT require manual confirmation'
    );

    // 2. Single "Execute All" approval triggers sequential execution without internal confirmations
    const approved = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan-control',
      {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id, action: 'approve_all' }),
      }
    );
    assert.equal(approved.status, 200);
    assert.ok(approved.body.taskPlan.batchApprovedAt, 'batchApprovedAt should be recorded');
    assert.equal(approved.body.taskPlan.executionState, 'running');

    // Execute every step sequentially in batchMode (mimicking frontend single-tap coordinator)
    let latestPlan = approved.body.taskPlan;
    for (const step of latestPlan.steps) {
      const stepRes = await httpJson<{
        requiresConfirmation?: boolean;
        taskPlan: TaskPlan;
        agentRun?: { id: string; status: string };
      }>(baseUrl, '/api/master-brain/execute-step', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          stepId: step.id,
          attempt: 1,
          batchMode: true,
        }),
      });
      assert.equal(stepRes.status, 200);
      assert.equal(
        stepRes.body.requiresConfirmation,
        undefined,
        `Internal step ${step.stepNumber} (${step.agent}) must execute without pausing for confirmation`
      );
      assert.ok(stepRes.body.agentRun?.id, 'Genuine AgentRun record must be created in DB');
      latestPlan = stepRes.body.taskPlan;
      // Before finalize-improve, batch plan must NEVER claim Completed prematurely
      assert.notEqual(latestPlan.status, 'completed');
    }

    // Finalize Stage 7 (IMPROVE)
    const finalized = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/finalize-improve',
      {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id }),
      }
    );
    assert.equal(finalized.status, 200);
    assert.equal(finalized.body.ok, true);
    assert.equal(finalized.body.taskPlan.status, 'completed');
    assert.equal(finalized.body.taskPlan.executionState, 'completed');
    assert.ok(finalized.body.taskPlan.improvementSummary?.includes('IMPROVE'));
    assert.ok(
      finalized.body.taskPlan.stageProgress?.every((st) => st.status === 'completed'),
      'All 7 stages (UNDERSTAND -> IMPROVE) should reach completed state'
    );

    // Verify persistence read-back from SQLite
    const plansList = await httpJson<{ taskPlans: TaskPlan[] }>(
      baseUrl,
      `/api/task-plans?conversationId=${encodeURIComponent(created.body.conversationId)}`
    );
    const persisted = plansList.body.taskPlans.find((p) => p.id === plan.id);
    assert.ok(persisted);
    assert.equal(persisted.status, 'completed');
    assert.equal(persisted.executionState, 'completed');
    assert.equal(persisted.stageProgress?.length, 7);

    // 3. Pause, Resume & Stop persistence checks (and verify Stop never marks Completed)
    const planCtrlRes = await httpJson<{ taskPlan: TaskPlan }>(baseUrl, '/api/master-brain/plan', {
      method: 'POST',
      body: JSON.stringify({
        goal: 'Design scalable Node.js queue worker architecture',
        language: 'en',
      }),
    });
    const ctrlPlanId = planCtrlRes.body.taskPlan.id;

    await httpJson(baseUrl, '/api/master-brain/plan-control', {
      method: 'POST',
      body: JSON.stringify({ planId: ctrlPlanId, action: 'approve_all' }),
    });
    const paused = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan-control',
      {
        method: 'POST',
        body: JSON.stringify({ planId: ctrlPlanId, action: 'pause' }),
      }
    );
    assert.equal(paused.body.taskPlan.executionState, 'paused');
    assert.ok(paused.body.taskPlan.pausedAt);

    const resumed = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan-control',
      {
        method: 'POST',
        body: JSON.stringify({ planId: ctrlPlanId, action: 'resume' }),
      }
    );
    assert.equal(resumed.body.taskPlan.executionState, 'running');

    const stopped = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan-control',
      {
        method: 'POST',
        body: JSON.stringify({ planId: ctrlPlanId, action: 'stop' }),
      }
    );
    assert.equal(stopped.body.taskPlan.executionState, 'stopped');
    assert.notEqual(
      stopped.body.taskPlan.status,
      'completed',
      'Stopped workflow must NEVER claim Completed'
    );

    // 4. Recoverable failure + bounded retry verification
    attemptCounter = 0;
    const retryPlanRes = await httpJson<{ taskPlan: TaskPlan }>(baseUrl, '/api/master-brain/plan', {
      method: 'POST',
      body: JSON.stringify({
        goal: 'TRANSIENT_RETRY_TRIGGER Analyze API rate limit handling',
        language: 'en',
      }),
    });
    const retryPlan = retryPlanRes.body.taskPlan;
    const firstStep = retryPlan.steps[0];

    const firstAttempt = await httpJson<{ error: string; recoverable?: boolean }>(
      baseUrl,
      '/api/master-brain/execute-step',
      {
        method: 'POST',
        body: JSON.stringify({
          planId: retryPlan.id,
          stepId: firstStep.id,
          attempt: 1,
          batchMode: true,
        }),
      }
    );
    assert.equal(firstAttempt.status, 503);
    assert.equal(firstAttempt.body.recoverable, true, '503 error must be flagged recoverable');

    const secondAttempt = await httpJson<{ taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/execute-step',
      {
        method: 'POST',
        body: JSON.stringify({
          planId: retryPlan.id,
          stepId: firstStep.id,
          attempt: 2,
          batchMode: true,
        }),
      }
    );
    assert.equal(secondAttempt.status, 200);
    const retriedStep = secondAttempt.body.taskPlan.steps.find((s) => s.id === firstStep.id);
    assert.equal(retriedStep?.status, 'completed');
    assert.equal(retriedStep?.retryCount, 1, 'retryCount should persist after automatic retry');

    // 5. Selective Confirmation Gate test (payment / external action requires explicit confirmation)
    const gatedPlanRes = await httpJson<{ taskPlan: TaskPlan }>(baseUrl, '/api/master-brain/plan', {
      method: 'POST',
      body: JSON.stringify({
        goal: 'Process Stripe payment billing checkout and send confirmation email webhook',
        language: 'en',
      }),
    });
    const gatedPlan = gatedPlanRes.body.taskPlan;
    const gatedStep = gatedPlan.steps.find((s) => s.requiresConfirmation);
    assert.ok(
      gatedStep,
      'Payment / external email action should be flagged for selective confirmation'
    );
    const gatePauseRes = await httpJson<{
      requiresConfirmation?: boolean;
      confirmationCategory?: string;
      taskPlan: TaskPlan;
    }>(baseUrl, '/api/master-brain/execute-step', {
      method: 'POST',
      body: JSON.stringify({
        planId: gatedPlan.id,
        stepId: gatedStep.id,
        attempt: 1,
        batchMode: true,
      }),
    });
    assert.equal(gatePauseRes.status, 200);
    assert.equal(gatePauseRes.body.requiresConfirmation, true);
    assert.equal(gatePauseRes.body.taskPlan.executionState, 'waiting_for_confirmation');

    // Confirm step & finish
    const confirmStepRes = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan-control',
      {
        method: 'POST',
        body: JSON.stringify({
          planId: gatedPlan.id,
          action: 'confirm_step',
          stepId: gatedStep.id,
        }),
      }
    );
    assert.equal(confirmStepRes.status, 200);
    assert.ok(
      confirmStepRes.body.taskPlan.steps.find((s) => s.id === gatedStep.id)?.confirmedAt
    );

    const execAfterConfirm = await httpJson<{
      requiresConfirmation?: boolean;
      taskPlan: TaskPlan;
    }>(baseUrl, '/api/master-brain/execute-step', {
      method: 'POST',
      body: JSON.stringify({
        planId: gatedPlan.id,
        stepId: gatedStep.id,
        attempt: 1,
        confirmed: true,
        batchMode: true,
      }),
    });
    assert.equal(execAfterConfirm.status, 200);
    assert.equal(execAfterConfirm.body.requiresConfirmation, undefined);
    assert.equal(
      execAfterConfirm.body.taskPlan.steps.find((s) => s.id === gatedStep.id)?.status,
      'completed'
    );

    // 6. Negative test: finalize-improve MUST refuse Completed when verification or a step fails
    const failVerifyPlanRes = await httpJson<{ taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/plan',
      {
        method: 'POST',
        body: JSON.stringify({
          goal: 'Verify local cache integrity metrics',
          language: 'en',
        }),
      }
    );
    const failPlan = failVerifyPlanRes.body.taskPlan;
    const verifyStep = failPlan.steps.find((s) => s.agent === 'verification');
    assert.ok(verifyStep, 'Plan should include a Verification step');
    forceNextVerificationFail = true;
    for (const s of failPlan.steps) {
      await httpJson(baseUrl, '/api/master-brain/execute-step', {
        method: 'POST',
        body: JSON.stringify({
          planId: failPlan.id,
          stepId: s.id,
          attempt: 1,
          batchMode: true,
        }),
      });
    }
    forceNextVerificationFail = false;

    const refusedFinalize = await httpJson<{ ok: boolean; error?: string; taskPlan: TaskPlan }>(
      baseUrl,
      '/api/master-brain/finalize-improve',
      {
        method: 'POST',
        body: JSON.stringify({ planId: failPlan.id }),
      }
    );
    assert.equal(refusedFinalize.status, 200);
    assert.equal(refusedFinalize.body.ok, false);
    assert.notEqual(
      refusedFinalize.body.taskPlan.status,
      'completed',
      'finalize-improve must refuse Completed when Verification fails'
    );

    console.log('✅ All One-Tap Master Brain Autonomous Execution backend tests passed!');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ oneTapExecution test failed:', err);
    process.exit(1);
  });
