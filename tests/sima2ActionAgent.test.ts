import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import { runActionAgentMission } from '../src/server/actionAgent.ts';
import { listMemories, listRagDocuments } from '../src/server/db.ts';
import type {
  ActionAgentReport,
  MemoryEntry,
  RagDocument,
  TaskPlan,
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

function decodePngBase64Size(dataUrl: string): { isPng: boolean; byteLength: number } {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    return { isPng: false, byteLength: 0 };
  }
  const buf = Buffer.from(dataUrl.slice(prefix.length), 'base64');
  // Check PNG 8-byte magic header: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  return { isPng, byteLength: buf.byteLength };
}

async function runTests() {
  const workspaceId = `ws_sima2_action_${Date.now()}`;

  // Spin up a real local HTML web app for Playwright Chromium visual interaction
  const testHtmlServer = http.createServer((req, res) => {
    if (req.url === '/barrier-login.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>Protected Account Login</title></head>
<body>
  <h1>Sign In Required</h1>
  <form>
    <input type="text" id="username" placeholder="Username" />
    <input type="password" id="password" placeholder="Password" />
    <button type="submit">Sign In</button>
  </form>
</body>
</html>`);
      return;
    }

    if (req.url === '/purchase-gate.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>Store Checkout</title></head>
<body>
  <h1>Checkout</h1>
  <button id="buy-btn" onclick="document.getElementById('order-status').textContent='Order Submitted';">Purchase Now</button>
  <p id="order-status">Cart Ready</p>
</body>
</html>`);
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
<head>
  <title>ZENVORA Visual Action Testbench</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #071312; color: #e2f5f1; padding: 32px; }
    .card { border: 2px solid #10b981; border-radius: 12px; padding: 24px; max-width: 560px; background: #0c1f1d; }
    button { background: #10b981; color: #04120f; border: none; border-radius: 8px; padding: 14px 24px; font-size: 16px; font-weight: 700; cursor: pointer; }
    #status-banner { margin-top: 18px; padding: 12px; border-radius: 8px; background: #162a28; font-size: 18px; }
    .verified { background: #064e3b !important; color: #a7f3d0 !important; border: 2px solid #34d399; }
  </style>
</head>
<body>
  <div class="card">
    <h1>ZENVORA Visual Action Testbench</h1>
    <p>Closed-loop live browser test screen for SIMA 2 Action Agent verification.</p>
    <button id="verify-action-btn" type="button">Activate Verification</button>
    <div id="status-banner">Status: Idle — awaiting visual click</div>
    <div id="result-badge" style="display:none; margin-top: 12px; font-weight: 700;">Diagnostic Complete — Verified</div>
  </div>
  <script>
    let clickCount = 0;
    document.getElementById('verify-action-btn').addEventListener('click', function () {
      clickCount += 1;
      const banner = document.getElementById('status-banner');
      banner.textContent = 'Status: Diagnostic Complete — Action Verified (clicks: ' + clickCount + ')';
      banner.className = 'verified';
      const badge = document.getElementById('result-badge');
      badge.style.display = 'block';
    });
  </script>
</body>
</html>`);
  });

  await new Promise<void>((resolve) => testHtmlServer.listen(0, '127.0.0.1', () => resolve()));
  const htmlPort = (testHtmlServer.address() as AddressInfo).port;
  const testPageUrl = `http://127.0.0.1:${htmlPort}/action-test.html`;

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const apiPort = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  try {
    // -----------------------------------------------------------------------
    // 1. Direct Action Agent API Test (Real Playwright Chromium + Real PNGs)
    // -----------------------------------------------------------------------
    const actionRes = await httpJson<{
      ok: boolean;
      actionReport: ActionAgentReport;
      screenshotsCount: number;
      persistedMemoryId?: string;
      persistedRagDocId?: string;
    }>(baseUrl, workspaceId, '/api/action-agent/run', {
      method: 'POST',
      body: JSON.stringify({
        goal: `Open ${testPageUrl}, observe the screenshot, click the "Activate Verification" button, observe the changed screen, and verify Diagnostic Complete`,
        startUrl: testPageUrl,
        language: 'en',
        maxCycles: 4,
      }),
    });

    assert.equal(actionRes.status, 200);
    assert.equal(actionRes.body.ok, true, 'Action Agent must complete real browser verification');
    const report = actionRes.body.actionReport;

    assert.equal(report.agentCode, 'ZENVORA-ACTION-01');
    assert.ok(report.observations.length >= 2, 'Must observe before and after action');
    assert.ok(report.screenshots.length >= 2, 'Must capture at least 2 real Playwright screenshots');

    const beforeShot = decodePngBase64Size(report.screenshots[0].dataUrl);
    const afterShot = decodePngBase64Size(report.screenshots[report.screenshots.length - 1].dataUrl);
    assert.equal(beforeShot.isPng, true, 'Before screenshot must be valid binary PNG');
    assert.equal(afterShot.isPng, true, 'After screenshot must be valid binary PNG');
    assert.ok(beforeShot.byteLength > 1000, 'Before PNG must contain real rendered pixels');
    assert.ok(afterShot.byteLength > 1000, 'After PNG must contain real rendered pixels');
    assert.notEqual(
      report.screenshots[0].dataUrl,
      report.screenshots[report.screenshots.length - 1].dataUrl,
      'Before and after Playwright screenshots must genuinely reflect the visual UI change'
    );

    const clickStep = report.steps.find(
      (s) => s.plannedAction.type === 'click_selector' || s.plannedAction.type === 'click_coords'
    );
    assert.ok(clickStep, 'Must plan and execute click action on identified button');
    assert.equal(clickStep!.executed, true);
    assert.equal(clickStep!.screenChanged, true);
    assert.ok(clickStep!.stagesExecuted.includes('OBSERVE'));
    assert.ok(clickStep!.stagesExecuted.includes('UNDERSTAND'));
    assert.ok(clickStep!.stagesExecuted.includes('PLAN'));
    assert.ok(clickStep!.stagesExecuted.includes('ACT'));
    assert.ok(clickStep!.stagesExecuted.includes('OBSERVE_AGAIN'));

    assert.equal(report.verification.passed, true);
    assert.equal(report.verification.verdict, 'PASS');
    assert.ok(report.verification.observedOutcome.includes('Diagnostic Complete'));

    // Verify real SQLite persistence read-back
    assert.ok(report.persistedMemoryId, 'Verified action outcome must save to SQLite memory');
    assert.ok(report.persistedRagDocId, 'Verified action pattern must index into SQLite RAG');
    const savedMems = listMemories(workspaceId);
    const savedDocs = listRagDocuments(workspaceId);
    assert.ok(savedMems.some((m: MemoryEntry) => m.id === report.persistedMemoryId));
    assert.ok(savedDocs.some((d: RagDocument) => d.id === report.persistedRagDocId));

    // -----------------------------------------------------------------------
    // 2. Master Brain Automatic Selection & End-to-End Execution
    // -----------------------------------------------------------------------
    const masterWorkspace = `${workspaceId}_mb`;
    const planRes = await httpJson<{ taskPlan: TaskPlan }>(
      baseUrl,
      masterWorkspace,
      '/api/master-brain/plan',
      {
        method: 'POST',
        body: JSON.stringify({
          goal: `Open ${testPageUrl}, observe screenshot, click "Activate Verification" button, verify Diagnostic Complete`,
          language: 'en',
          preferLlm: false,
        }),
      }
    );
    assert.equal(planRes.status, 201);
    const plan = planRes.body.taskPlan;
    assert.ok(
      plan.steps.some((s) => s.agent === 'browser'),
      'Master Brain must automatically assign browser/action step for visual UI task'
    );

    const execRes = await httpJson<{
      ok: boolean;
      executedStepIds: string[];
      taskPlan: TaskPlan;
    }>(baseUrl, masterWorkspace, '/api/master-brain/execute-all', {
      method: 'POST',
      body: JSON.stringify({ planId: plan.id, approve: true }),
    });
    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.ok, true);
    assert.equal(execRes.body.taskPlan.status, 'completed');
    const browserStep = execRes.body.taskPlan.steps.find((s) => s.agent === 'browser');
    assert.ok(browserStep?.output?.includes('ZENVORA-ACTION-01'));
    assert.ok(browserStep?.output?.includes('VERIFIED COMPLETED'));

    // -----------------------------------------------------------------------
    // 3. Safety Checks: SSRF Block, Login Barrier, Confirmation Gate
    // -----------------------------------------------------------------------
    const ssrfBlocked = await runActionAgentMission({
      workspaceId: `${workspaceId}_sec`,
      goal: `Open ${testPageUrl} and click Activate Verification`,
      allowLoopbackForTest: false,
      persistToMemory: false,
    });
    assert.equal(ssrfBlocked.ok, false);
    assert.equal(ssrfBlocked.blocked, true);

    const barrierBlocked = await runActionAgentMission({
      workspaceId: `${workspaceId}_barrier`,
      goal: `Open http://127.0.0.1:${htmlPort}/barrier-login.html and inspect`,
      allowLoopbackForTest: true,
      persistToMemory: false,
    });
    assert.equal(barrierBlocked.ok, false);
    assert.equal(barrierBlocked.blocked, true);

    const gatedAction = await runActionAgentMission({
      workspaceId: `${workspaceId}_gate`,
      goal: `Open http://127.0.0.1:${htmlPort}/purchase-gate.html and click "Purchase Now"`,
      allowLoopbackForTest: true,
      confirmed: false,
      persistToMemory: false,
    });
    assert.equal(gatedAction.ok, false);
    assert.equal(gatedAction.requiresApproval, true);

    // 4. False PASS Prevention Test (Screen changed but goal not achieved)
    const falsePassReport = await runActionAgentMission({
      workspaceId: `${workspaceId}_falsepass`,
      goal: `Open ${testPageUrl}, click Activate Verification, and confirm NonExistentTargetTermXYZ`,
      startUrl: testPageUrl,
      allowLoopbackForTest: true,
      maxCycles: 2,
      persistToMemory: false,
    });
    assert.equal(falsePassReport.verification.passed, false, 'Screen changed alone must never pass when expected term is missing');

    console.log(
      JSON.stringify(
        {
          suite: 'sima2ActionAgent.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          testPageUrl,
          visionCapability: report.visionCapability,
          closedLoopCycles: report.closedLoopCycles,
          screenshotsCaptured: report.screenshots.length,
          beforeScreenshotPngBytes: beforeShot.byteLength,
          afterScreenshotPngBytes: afterShot.byteLength,
          persistedMemoryId: report.persistedMemoryId,
          persistedRagDocId: report.persistedRagDocId,
          masterBrainPlanId: plan.id,
          masterBrainStatus: execRes.body.taskPlan.status,
          safetyChecks: {
            ssrfBlocked: ssrfBlocked.blocked,
            loginBarrierBlocked: barrierBlocked.blocked,
            confirmationGateTriggered: gatedAction.requiresApproval,
          },
        },
        null,
        2
      )
    );
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    testHtmlServer.closeAllConnections?.();
    await new Promise<void>((resolve) => testHtmlServer.close(() => resolve()));
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('sima2ActionAgent.test.ts FAILED:', err);
    process.exit(1);
  });
