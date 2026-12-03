import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import { SPECIALIST_AGENTS } from '../src/components/AgentMeta.ts';
import { runActionAgentMission } from '../src/server/actionAgent.ts';
import { listAgentRuns, listMemories, listRagDocuments } from '../src/server/db.ts';
import type {
  ActionAgentReport,
  AgentRun,
  OrchestrationRun,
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
  const workspaceId = `ws_sima2_completion_${Date.now()}`;

  // Controlled local multi-zone arena server to test:
  // 1) Spatial zones (top_nav, header, sidebar_left, main_content, footer) + nearLabel
  // 2) OCR visible-text blocks & coordinate-based clicking (button without ID)
  // 3) Stalled button -> Continuous Observation -> Autonomous Replanning -> Working Continue -> Verified Destination
  // 4) SQLite Experience Bridge recall on subsequent mission
  const testServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/spatial-arena') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <title>ZENVORA SIMA 2 Spatial Arena</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #040b0e; color: #e2f5f1; min-height: 100vh; display: flex; flex-direction: column; }
    nav { height: 56px; padding: 12px 24px; background: #071921; display: flex; gap: 20px; align-items: center; }
    header { height: 72px; padding: 16px 24px; background: #08222a; }
    .layout { display: flex; flex: 1; }
    aside { width: 220px; padding: 20px; background: #06151b; }
    main { flex: 1; padding: 28px; display: flex; flex-direction: column; gap: 18px; }
    footer { height: 60px; padding: 16px 24px; background: #051117; margin-top: auto; }
    button, a { padding: 10px 16px; border-radius: 8px; border: 1px solid #14b8a6; background: #0f766e; color: #fff; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-block; width: fit-content; }
    input { padding: 8px 12px; border-radius: 8px; border: 1px solid #334155; background: #020617; color: #fff; }
  </style>
</head>
<body>
  <nav>
    <a href="/verified-destination?from=nav">Top Nav Docs</a>
  </nav>
  <header>
    <h1>SIMA 2 Spatial Grounding Header</h1>
  </header>
  <div class="layout">
    <aside>
      <p>Sidebar Tools</p>
      <button type="button" id="sidebar-info-btn" onclick="document.getElementById('status-box').innerText='Sidebar Tool Activated'">Sidebar Tool</button>
    </aside>
    <main>
      <div>
        <label for="arena-query">Workspace Query</label>
        <input id="arena-query" type="text" placeholder="Type spatial query..." />
      </div>
      <div>
        <!-- Button with ID that intentionally produces zero DOM change to trigger autonomous replanning -->
        <button type="button" id="stalled-action-btn" data-testid="stalled-btn">Stalled Action</button>
        <!-- ID-less button without data-testid/name/aria-label -> forces :nth-of-type selector & coordinate click -->
        <button type="button" onclick="document.getElementById('status-box').innerText='Coordinates Clicked Confirmed'; this.innerText='Coordinates Verified Done';">Coordinate Trigger</button>
      </div>
      <div>
        <button type="button" id="working-continue-btn" onclick="window.location.href='/verified-destination?from=replan'">Working Continue</button>
      </div>
      <div id="status-box" role="status">Ready for SIMA 2 spatial observation.</div>
    </main>
  </div>
  <footer>
    <a href="/verified-destination?from=footer">Footer Archive Link</a>
  </footer>
</body>
</html>`);
      return;
    }

    if (reqUrl.pathname === '/verified-destination') {
      const from = reqUrl.searchParams.get('from') || 'direct';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>SIMA 2 Verified Destination</title></head>
<body style="font-family: system-ui; background: #04130f; color: #d1fae5; padding: 32px;">
  <h1>SIMA 2 Destination Verified</h1>
  <div id="status-banner" role="status">Mission Verification Confirmed: Autonomous Replan (${from})</div>
  <p>Extracted Report Record: ZENVORA Spatial Engine v2 Active.</p>
</body>
</html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve) => testServer.listen(0, '127.0.0.1', () => resolve()));
  const localPort = (testServer.address() as AddressInfo).port;
  const arenaUrl = `http://127.0.0.1:${localPort}/spatial-arena`;

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const apiPort = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  try {
    // -----------------------------------------------------------------------
    // 1. SPATIAL ZONES, NEAR-LABEL, OCR TEXT BLOCKS & CLICK BY COORDINATES
    // -----------------------------------------------------------------------
    const coordReport = await runActionAgentMission({
      workspaceId,
      goal: 'Click the "Coordinate Trigger" button by coordinates and verify "Coordinates Clicked Confirmed".',
      startUrl: arenaUrl,
      allowedDomains: ['127.0.0.1'],
      allowLoopbackForTest: true,
      maxCycles: 4,
      persistToMemory: true,
    });

    assert.equal(coordReport.ok, true, 'Coordinate click mission should succeed');
    assert.equal(coordReport.verification.verdict, 'PASS');
    assert.ok(coordReport.observations.length >= 2);

    const obs0 = coordReport.observations[0];
    assert.ok(
      obs0.spatialSummary && obs0.spatialSummary.includes('Viewport ') && obs0.spatialSummary.includes('UI element(s)'),
      `Unexpected spatialSummary: ${obs0.spatialSummary}`
    );
    assert.ok(
      (obs0.ocrTextBlocks?.length ?? 0) >= 4,
      `Expected >= 4 OCR text blocks, got ${obs0.ocrTextBlocks?.length ?? 0}`
    );

    const zonesSeen = new Set(obs0.elements.map((e) => e.spatialZone).filter(Boolean));
    assert.ok(zonesSeen.has('top_nav'), 'Should detect top_nav spatialZone');
    assert.ok(zonesSeen.has('sidebar_left'), 'Should detect sidebar_left spatialZone');
    assert.ok(zonesSeen.has('main_content'), 'Should detect main_content spatialZone');
    assert.ok(zonesSeen.has('footer'), 'Should detect footer spatialZone');

    const queryInput = obs0.elements.find((e) => e.id === 'arena-query');
    assert.ok(queryInput, 'Should detect #arena-query input');
    assert.equal(queryInput!.nearLabel, 'Workspace Query');
    assert.ok(queryInput!.bbox && queryInput!.bbox.centerX > 0 && queryInput!.bbox.centerY > 0);

    const coordStep = coordReport.steps.find((s) => s.plannedAction.type === 'click_coords');
    assert.ok(coordStep, 'Must execute click_coords action using spatial bounding-box coordinates');
    assert.ok(
      typeof coordStep!.plannedAction.x === 'number' &&
        coordStep!.plannedAction.x > 0 &&
        typeof coordStep!.plannedAction.y === 'number' &&
        coordStep!.plannedAction.y > 0,
      'click_coords step must record positive (x, y) coordinates'
    );
    assert.equal(coordStep!.screenChanged, true);
    assert.equal(obs0.visionSource, 'dom_geometry_fallback');

    // Verify Experience Bridge on Run 1 (initially empty before Run 1 persisted) -> Saved afterward
    assert.ok(coordReport.persistedMemoryId, 'Run 1 should persist verified memory to SQLite');
    assert.ok(coordReport.persistedRagDocId, 'Run 1 should persist RAG document to SQLite');

    // -----------------------------------------------------------------------
    // 2. CONTINUOUS OBSERVATION + AUTONOMOUS REPLANNING ON STALLED CONTROL
    // -----------------------------------------------------------------------
    const replanReport = await runActionAgentMission({
      workspaceId,
      goal: 'Click "Stalled Action" or if unchanged click "Working Continue" to navigate, extract data, and verify "Mission Verification Confirmed".',
      startUrl: arenaUrl,
      allowedDomains: ['127.0.0.1'],
      allowLoopbackForTest: true,
      maxCycles: 5,
      persistToMemory: true,
    });

    assert.equal(replanReport.ok, true, 'Autonomous replan mission should recover from stalled button and pass');
    assert.equal(replanReport.verification.verdict, 'PASS');
    assert.ok(replanReport.finalUrl.includes('/verified-destination?from=replan'));

    const stalledFirstStep = replanReport.steps[0];
    assert.equal(stalledFirstStep.plannedAction.selector, '#stalled-action-btn');
    assert.equal(stalledFirstStep.screenChanged, false, 'Stalled button should register screenChanged === false');

    const replannedStep = replanReport.steps.find((s) => s.replanned === true);
    assert.ok(replannedStep, 'Cycle 2 must mark replanned === true after stalled Cycle 1');
    assert.ok(
      replannedStep!.replanReason && replannedStep!.replanReason.includes('no screen change'),
      `Expected replanReason explaining stall, got: ${replannedStep!.replanReason}`
    );
    assert.equal(replannedStep!.plannedAction.selector, '#working-continue-btn');
    assert.equal(replannedStep!.screenChanged, true);

    // -----------------------------------------------------------------------
    // 3. SQLITE EXPERIENCE BRIDGE RECALL ON SUBSEQUENT RUN + VISION OVERRIDE TEST
    // -----------------------------------------------------------------------
    let visionCalls = 0;
    const visionModeReport = await runActionAgentMission({
      workspaceId,
      goal: 'Click "Working Continue" to navigate and verify "Mission Verification Confirmed".',
      startUrl: arenaUrl,
      allowedDomains: ['127.0.0.1'],
      allowLoopbackForTest: true,
      maxCycles: 4,
      persistToMemory: true,
      visionAnalyzerForTest: async (input) => {
        visionCalls += 1;
        if (input.url.includes('/verified-destination')) {
          return {
            screenSummary: 'Gemini Vision verified destination page loaded cleanly.',
            goalAchieved: true,
            verificationEvidence: 'Vision sees "Mission Verification Confirmed" heading/banner.',
            understoodSubgoal: 'Verify destination outcome.',
            modelUsed: 'gemini-4-hydrogen',
            nextAction: {
              type: 'done',
              reason: 'Verified destination visually.',
              confidence: 0.98,
              source: 'gemini_vision',
            },
          };
        }
        return {
          screenSummary: 'Gemini Vision located #working-continue-btn in main_content.',
          goalAchieved: false,
          verificationEvidence: '',
          understoodSubgoal: 'Click Working Continue button.',
          modelUsed: 'gemini-4-hydrogen',
          nextAction: {
            type: 'click_selector',
            selector: '#working-continue-btn',
            target: 'Working Continue',
            reason: 'Visual grounding identified Working Continue.',
            confidence: 0.96,
            source: 'gemini_vision',
          },
        };
      },
    });

    assert.equal(visionModeReport.ok, true);
    assert.ok(visionCalls >= 2);
    assert.equal(visionModeReport.visionCapability.configured, true);
    assert.equal(visionModeReport.visionCapability.attempted, true);
    assert.equal(visionModeReport.visionCapability.succeeded, true);
    assert.ok(
      visionModeReport.observations.some((o) => o.visionSource === 'gemini_vision'),
      'Gemini Vision run must honestly tag visionSource as gemini_vision'
    );
    assert.ok(
      (visionModeReport.experienceBridge?.recalledCount ?? 0) >= 1,
      `Subsequent mission in same workspace must recall SQLite Memory/RAG Experience Bridge (got ${visionModeReport.experienceBridge?.recalledCount})`
    );

    // -----------------------------------------------------------------------
    // 4. HTTP /api/action-agent/run + 21 SPECIALIST AGENTS + MASTER BRAIN
    // -----------------------------------------------------------------------
    assert.equal(SPECIALIST_AGENTS.length, 21, 'All 21 specialist agents must remain preserved');

    const httpMissionRes = await httpJson<{
      ok: boolean;
      actionReport: ActionAgentReport;
      experienceBridge?: ActionAgentReport['experienceBridge'];
      agentRun: AgentRun;
    }>(baseUrl, workspaceId, '/api/action-agent/run', {
      method: 'POST',
      body: JSON.stringify({
        goal: 'Click "Working Continue", extract records, and verify "Mission Verification Confirmed".',
        startUrl: arenaUrl,
        maxCycles: 4,
      }),
    });
    assert.equal(httpMissionRes.status, 200);
    assert.equal(httpMissionRes.body.ok, true);
    assert.ok(httpMissionRes.body.experienceBridge);
    assert.ok((httpMissionRes.body.actionReport.observations[0]?.ocrTextBlocks?.length ?? 0) >= 3);

    const savedRuns = listAgentRuns(workspaceId);
    const matchedRun = savedRuns.find((r) => r.id === httpMissionRes.body.agentRun.id);
    assert.ok(matchedRun, 'HTTP run must persist into SQLite agent_runs');
    const structured = (matchedRun!.structuredOutput ?? {}) as Record<string, unknown>;
    assert.ok(Array.isArray(structured.observations), 'Persisted structuredOutput must include spatial observations');
    assert.ok(Array.isArray(structured.steps), 'Persisted structuredOutput must include closed-loop steps');
    assert.ok(structured.experienceBridge, 'Persisted structuredOutput must include experienceBridge');

    const memories = listMemories(workspaceId);
    const ragDocs = listRagDocuments(workspaceId);
    assert.ok(memories.length >= 2, 'SQLite memories should record verified SIMA 2 missions');
    assert.ok(ragDocs.length >= 2, 'SQLite RAG documents should index verified SIMA 2 patterns');

    // Master Brain Universal Multi-Agent Orchestration coordinating browser + specialists
    const orchRes = await httpJson<{
      run: OrchestrationRun;
      workspaceId: string;
    }>(baseUrl, workspaceId, '/api/orchestrate', {
      method: 'POST',
      body: JSON.stringify({
        goal: `Open browser to ${arenaUrl}, click "Working Continue" to verify "Mission Verification Confirmed", summarize findings and audit security.`,
        useGemini: false,
      }),
    });
    assert.equal(orchRes.status, 200);
    assert.ok(orchRes.body.run);
    assert.equal(orchRes.body.run.status, 'completed');
    assert.ok(
      orchRes.body.run.subtasks.some((s) => s.agent === 'browser'),
      'Master Brain orchestration should dispatch visual task to browser agent (ZENVORA-ACTION-01)'
    );

    console.log(
      JSON.stringify(
        {
          suite: 'sima2CompletionE2E.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          specialistsCount: SPECIALIST_AGENTS.length,
          coordClickVerified: coordStep!.plannedAction.type,
          replanReason: replannedStep!.replanReason,
          experienceBridgeRecalled: visionModeReport.experienceBridge?.recalledCount,
          visionDistinctionVerified: ['dom_geometry_fallback', 'gemini_vision'],
          sqliteMemoriesCount: memories.length,
          sqliteRagDocsCount: ragDocs.length,
          masterBrainSubtasks: orchRes.body.run.subtasks.map((s) => s.agent),
        },
        null,
        2
      )
    );
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    testServer.closeAllConnections?.();
    await new Promise<void>((resolve) => testServer.close(() => resolve()));
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('sima2CompletionE2E.test.ts FAILED:', err);
    process.exit(1);
  });
