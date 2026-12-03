import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import { runActionAgentMission } from '../src/server/actionAgent.ts';
import { listAgentRuns, listMemories, listRagDocuments } from '../src/server/db.ts';
import type {
  ActionAgentReport,
  AgentRun,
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
  const isPng =
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  return { isPng, byteLength: buf.byteLength };
}

async function runTests() {
  const workspaceId = `ws_sima2_multistep_${Date.now()}`;

  // Controlled local multi-page search + extraction + recovery test app
  const localSearchPortal = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/search-portal') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <title>ZENVORA Knowledge Portal</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #071312; color: #e2f5f1; padding: 32px; }
    input { padding: 10px 14px; font-size: 16px; border-radius: 8px; border: 1px solid #10b981; width: 280px; }
    button { padding: 10px 18px; background: #10b981; color: #04120f; border: none; border-radius: 8px; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <h1>ZENVORA Portal Index</h1>
  <form action="/search-results" method="get">
    <label for="site-search">Search Docs</label>
    <input id="site-search" name="q" type="search" placeholder="Search documentation..." />
    <button type="submit">Go</button>
  </form>
  <p>Browse verified documentation records or search above.</p>
</body>
</html>`);
      return;
    }

    if (reqUrl.pathname === '/search-results') {
      const q = (reqUrl.searchParams.get('q') || '').trim();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>Search Results for ${q}</title></head>
<body style="font-family: system-ui; background: #061816; color: #d1fae5; padding: 32px;">
  <h1>Results for "${q}"</h1>
  <div id="result-card">
    <h2>RFC-2606 Documentation Spec</h2>
    <p>Verified Specification Status: Active Standard for Reserved Example Domains (${q}).</p>
  </div>
</body>
</html>`);
      return;
    }

    if (reqUrl.pathname === '/slow-stall') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><head><title>Slow Page</title></head><body>Loaded eventually</body></html>');
      }, 4000);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve) => localSearchPortal.listen(0, '127.0.0.1', () => resolve()));
  const localPort = (localSearchPortal.address() as AddressInfo).port;
  const searchPortalUrl = `http://127.0.0.1:${localPort}/search-portal`;

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const apiPort = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  try {
    // -----------------------------------------------------------------------
    // 1. LIVE PUBLIC HTTPS MULTI-STEP WORKFLOW (example.com -> Learn more -> iana.org)
    // -----------------------------------------------------------------------
    const publicRes = await httpJson<{
      ok: boolean;
      executionStatus: string;
      actionReport: ActionAgentReport;
      agentRun: AgentRun;
      screenshotsCount: number;
      persistedMemoryId?: string;
      persistedRagDocId?: string;
    }>(baseUrl, workspaceId, '/api/action-agent/run', {
      method: 'POST',
      body: JSON.stringify({
        goal: 'Open https://example.com, observe and capture screenshot, identify the "Learn more" link, navigate to the second page, extract information, and verify "Example Domains" and documentation info are present.',
        startUrl: 'https://example.com',
        allowedDomains: ['example.com', 'iana.org'],
        language: 'en',
        maxCycles: 5,
      }),
    });

    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.body.ok, true, 'Public multi-step workflow must succeed and verify outcome');
    assert.equal(publicRes.body.executionStatus, 'completed');

    const report = publicRes.body.actionReport;
    assert.equal(report.agentCode, 'ZENVORA-ACTION-01');
    assert.ok(report.startUrl.includes('example.com'));
    assert.ok(report.finalUrl.includes('iana.org'), `Expected finalUrl on iana.org, got: ${report.finalUrl}`);
    assert.ok(report.screenshots.length >= 2, 'Must capture real Playwright screenshots across multiple pages');

    const page1Shot = decodePngBase64Size(report.screenshots[0].dataUrl);
    const page2Shot = decodePngBase64Size(report.screenshots[report.screenshots.length - 1].dataUrl);
    assert.equal(page1Shot.isPng, true);
    assert.equal(page2Shot.isPng, true);
    assert.ok(page1Shot.byteLength > 1000);
    assert.ok(page2Shot.byteLength > 1000);
    assert.notEqual(
      report.screenshots[0].dataUrl,
      report.screenshots[report.screenshots.length - 1].dataUrl,
      'Page 1 (example.com) and Page 2 (iana.org) screenshots must genuinely differ'
    );

    const clickLinkStep = report.steps.find(
      (s) =>
        s.executed &&
        (s.plannedAction.type === 'click_selector' || s.plannedAction.type === 'click_coords') &&
        s.afterUrl.includes('iana.org')
    );
    assert.ok(clickLinkStep, 'Must identify and click "Learn more" link to navigate to iana.org');
    assert.equal(clickLinkStep!.screenChanged, true);

    const extractStep = report.steps.find(
      (s) => s.executed && s.plannedAction.type === 'extract'
    );
    assert.ok(extractStep, 'Must execute explicit extract step on navigated destination page');
    assert.ok(report.extractedInfo, 'Report must contain structured extractedInfo');
    assert.ok(report.extractedInfo!.url.includes('iana.org'));
    assert.ok(/example domains/i.test(report.extractedInfo!.title));
    assert.ok(/documentation/i.test(report.extractedInfo!.excerpt));

    assert.equal(report.verification.passed, true);
    assert.equal(report.verification.verdict, 'PASS');

    // Verify full SQLite persistence (Memories + RAG + AgentRuns)
    assert.ok(report.persistedMemoryId, 'Verified task + actions + screenshots summary must save to SQLite Memory');
    assert.ok(report.persistedRagDocId, 'Verified extracted pattern must index in SQLite RAG');
    const savedMems = listMemories(workspaceId);
    const savedDocs = listRagDocuments(workspaceId);
    const savedRuns = listAgentRuns(workspaceId, 'browser');

    const persistedMem = savedMems.find((m: MemoryEntry) => m.id === report.persistedMemoryId);
    assert.ok(persistedMem, 'Saved memory record must be readable from SQLite');
    assert.ok(persistedMem!.content.includes('Screenshots('), 'Memory must record screenshots manifest');
    assert.ok(persistedMem!.content.includes('iana.org'), 'Memory must record navigated URL');

    const persistedDoc = savedDocs.find((d: RagDocument) => d.id === report.persistedRagDocId);
    assert.ok(persistedDoc, 'Saved RAG document must be readable from SQLite');
    assert.ok(persistedDoc!.sourceUrl?.includes('iana.org'));

    const persistedRun = savedRuns.find((r: AgentRun) => r.id === publicRes.body.agentRun.id);
    assert.ok(persistedRun, 'Full AgentRun record must persist to SQLite agent_runs');
    assert.ok((persistedRun!.screenshots?.length ?? 0) >= 2, 'AgentRun must persist captured screenshots');
    assert.ok((persistedRun!.browserActions?.length ?? 0) >= 2, 'AgentRun must persist executed browser actions');
    assert.ok(persistedRun!.verification?.passed === true);

    // -----------------------------------------------------------------------
    // 2. MULTI-STEP SEARCH CONTROL + EXTRACT + VERIFY + MASTER BRAIN RUN
    // -----------------------------------------------------------------------
    const searchWorkspace = `${workspaceId}_search`;
    const searchRes = await runActionAgentMission({
      workspaceId: searchWorkspace,
      goal: `Open ${searchPortalUrl}, search for "RFC-2606", navigate to results, extract specification details, and verify "Active Standard"`,
      allowLoopbackForTest: true,
      maxCycles: 5,
    });

    assert.equal(searchRes.ok, true, `Search multi-step mission failed: ${searchRes.failureReason}`);
    assert.equal(searchRes.executionStatus, 'completed');
    assert.ok(searchRes.finalUrl.includes('/search-results'), `Expected /search-results, got ${searchRes.finalUrl}`);
    assert.ok(searchRes.steps.some((s) => s.plannedAction.type === 'fill' && s.executed));
    assert.ok(searchRes.steps.some((s) => s.plannedAction.type === 'extract' && s.executed));
    assert.ok(searchRes.extractedInfo?.excerpt.includes('Active Standard'));
    assert.ok(searchRes.persistedMemoryId && searchRes.persistedRagDocId);

    // Master Brain coordination for multi-step public HTTPS workflow
    const mbWorkspace = `${workspaceId}_mb`;
    const planRes = await httpJson<{ taskPlan: TaskPlan }>(
      baseUrl,
      mbWorkspace,
      '/api/master-brain/plan',
      {
        method: 'POST',
        body: JSON.stringify({
          goal: 'Open https://example.com, observe screenshot, follow the "Learn more" link to iana.org, extract details, and verify "Example Domains" is visible',
          language: 'en',
          preferLlm: false,
        }),
      }
    );
    assert.equal(planRes.status, 201);
    assert.ok(planRes.body.taskPlan.steps.some((s) => s.agent === 'browser'));

    const execRes = await httpJson<{ ok: boolean; taskPlan: TaskPlan }>(
      baseUrl,
      mbWorkspace,
      '/api/master-brain/execute-all',
      {
        method: 'POST',
        body: JSON.stringify({ planId: planRes.body.taskPlan.id, approve: true }),
      }
    );
    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.ok, true);
    assert.equal(execRes.body.taskPlan.status, 'completed');

    // -----------------------------------------------------------------------
    // 3. SAFETY CHECKS: CROSS-DOMAIN BLOCK & BOUNDED TIMEOUT RECOVERY
    // -----------------------------------------------------------------------
    const crossDomainBlocked = await runActionAgentMission({
      workspaceId: `${workspaceId}_domblock`,
      goal: 'Open https://example.com, click "Learn more" link, extract details, verify Example Domains',
      allowedDomains: ['example.com'], // iana.org deliberately excluded
      persistToMemory: false,
      maxCycles: 4,
    });
    assert.equal(crossDomainBlocked.ok, false);
    assert.equal(crossDomainBlocked.blocked, true);
    assert.equal(crossDomainBlocked.executionStatus, 'blocked');
    assert.ok(
      crossDomainBlocked.securityEvents.some((e) => e.type === 'domain_blocked'),
      'Navigating off-allowlist to iana.org must record domain_blocked security event'
    );

    const boundedTimeout = await runActionAgentMission({
      workspaceId: `${workspaceId}_timeout`,
      goal: `Open http://127.0.0.1:${localPort}/slow-stall and verify Loaded`,
      allowLoopbackForTest: true,
      stepTimeoutMs: 1500,
      persistToMemory: false,
    });
    assert.equal(boundedTimeout.ok, false);
    assert.equal(boundedTimeout.executionStatus, 'timed_out');
    assert.ok(boundedTimeout.retriesAttempted >= 1, 'Transient timeout navigation should attempt bounded retry');

    console.log(
      JSON.stringify(
        {
          suite: 'sima2MultiStepBrowser.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          publicMission: {
            startUrl: report.startUrl,
            finalUrl: report.finalUrl,
            executionStatus: report.executionStatus,
            stepsExecuted: report.steps.map((s) => ({
              cycle: s.cycleNumber,
              action: s.plannedAction.type,
              target: s.plannedAction.target,
              beforeUrl: s.beforeUrl,
              afterUrl: s.afterUrl,
              status: s.status,
            })),
            screenshotsCaptured: report.screenshots.length,
            screenshotPngBytes: [page1Shot.byteLength, page2Shot.byteLength],
            extractedTitle: report.extractedInfo?.title,
            extractedHeadings: report.extractedInfo?.headings,
            extractedExcerpt: report.extractedInfo?.excerpt.slice(0, 180),
            verificationVerdict: report.verification.verdict,
            persistedMemoryId: report.persistedMemoryId,
            persistedRagDocId: report.persistedRagDocId,
            persistedRunId: persistedRun.id,
            visionCapability: report.visionCapability,
          },
          searchPortalMission: {
            finalUrl: searchRes.finalUrl,
            executionStatus: searchRes.executionStatus,
            actions: searchRes.steps.map((s) => s.plannedAction.type),
            extractedTitle: searchRes.extractedInfo?.title,
          },
          masterBrainStatus: execRes.body.taskPlan.status,
          safetyAndResilience: {
            crossDomainBlocked: crossDomainBlocked.executionStatus,
            boundedTimeoutStatus: boundedTimeout.executionStatus,
            timeoutRetriesAttempted: boundedTimeout.retriesAttempted,
          },
        },
        null,
        2
      )
    );
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    localSearchPortal.closeAllConnections?.();
    await new Promise<void>((resolve) => localSearchPortal.close(() => resolve()));
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('sima2MultiStepBrowser.test.ts FAILED:', err);
    process.exit(1);
  });
