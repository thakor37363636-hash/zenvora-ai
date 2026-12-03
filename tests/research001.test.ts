import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import { listAgentRuns } from '../src/server/db.ts';
import { clearModelRouterStateForTest } from '../src/server/modelRouter.ts';
import type {
  AgentRun,
  ResearchMasterBrainHandoff,
  StructuredResearchReport,
  WebResearchReport,
} from '../src/shared/types.ts';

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

const REQUIRED_11_SECTIONS = [
  'TASK:',
  'RESEARCH OBJECTIVE:',
  'DISCOVERIES:',
  'TECHNOLOGY DETAILS:',
  'ADVANTAGES:',
  'LIMITATIONS:',
  'COST:',
  'FREE ALTERNATIVES:',
  'VERIFICATION:',
  'RECOMMENDATIONS:',
  'NEXT ACTION:',
] as const;

async function runResearch001Tests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const testWs = `ws_res001_${stamp}`;
  const headers = { 'x-workspace-id': testWs };

  // Clear LLM keys temporarily to verify $0 fallback & honest behavior
  const envBackup: Record<string, string | undefined> = {};
  for (const key of [
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'OPENROUTER_API_KEY',
    'ACTIVEPIECES_WEBHOOK_URL',
  ]) {
    envBackup[key] = process.env[key];
    delete process.env[key];
  }
  process.env.ACTIVEPIECES_WEBHOOK_URL = 'https://cloud.activepieces.com/api/v1/webhooks/test-res001';

  const mockWebResearch = async (opts: { query: string; language?: 'en' | 'hi' | 'gu' }): Promise<WebResearchReport> => ({
    query: opts.query,
    language: opts.language ?? 'en',
    retrievedAt: '2026-11-22T12:00:00.000Z',
    totalFound: 2,
    fetchedPagesCount: 1,
    failedPagesCount: 0,
    providersTried: [
      { provider: 'wikipedia', ok: true, resultCount: 1, latencyMs: 42 },
      { provider: 'hacker-news', ok: true, resultCount: 1, latencyMs: 55 },
    ],
    sources: [
      {
        id: 'src_res001_1',
        title: 'Multi-Agent AI Orchestration Reference',
        url: 'https://opensource.example.org/multi-agent-orchestration',
        domain: 'opensource.example.org',
        provider: 'wikipedia',
        snippet: 'Open-source multi-agent orchestration coordinates specialized agents with tool verification.',
        extractedContent:
          'Multi-agent AI systems combine specialized research, coding, verification, and browser agents backed by local FTS5 memory.',
        publishedAt: '2026-10-20T00:00:00.000Z',
        retrievedAt: '2026-11-22T12:00:00.000Z',
        fetchStatus: 'fetched',
        httpStatus: 200,
      },
      {
        id: 'src_res001_2',
        title: 'Autonomous Browser Agents & Local RAG Notes',
        url: 'https://research.example.com/browser-agents-rag',
        domain: 'research.example.com',
        provider: 'hacker-news',
        snippet: 'Zero-cost SQLite FTS5 hybrid retrieval reduces external LLM token spend.',
        retrievedAt: '2026-11-22T12:00:00.000Z',
        fetchStatus: 'snippet_only',
      },
    ],
    warnings: ['research.example.com returned snippet-only metadata (full body skipped).'],
    ok: true,
  });

  // Spin up local webhook receiver to verify real HTTP status handling
  let webhookMode: 'ok' | 'fail500' = 'ok';
  let receivedWebhookPayloads: Record<string, unknown>[] = [];
  const webhookServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.from(c)));
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        receivedWebhookPayloads.push(parsed);
      } catch {
        // ignore non-json
      }
      if (webhookMode === 'fail500') {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: false, error: 'Simulated webhook 500' }));
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ received: true }));
    });
  });

  await new Promise<void>((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
  const webhookPort = (webhookServer.address() as AddressInfo).port;
  const loopbackWebhookUrl = `http://127.0.0.1:${webhookPort}/hook`;

  // Mock Activepieces fetch toggle
  let apReturnOk = true;
  const mockApFetch: typeof fetch = async () =>
    new Response(apReturnOk ? '{"status":"accepted"}' : 'Bad Gateway', {
      status: apReturnOk ? 200 : 502,
      headers: { 'Content-Type': 'application/json' },
    });

  // Server 1: allowLoopbackForTest=true for webhook delivery + Activepieces tests
  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
    webResearchRunner: mockWebResearch,
    activepiecesFetchForTest: mockApFetch,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // Server 2: allowLoopbackForTest=false to verify SSRF policy rejects private/metadata webhooks
  const { httpServer: strictServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: false,
    webResearchRunner: mockWebResearch,
    activepiecesFetchForTest: mockApFetch,
  });
  await new Promise<void>((resolve) => strictServer.listen(0, '127.0.0.1', resolve));
  const strictPort = (strictServer.address() as AddressInfo).port;
  const strictBaseUrl = `http://127.0.0.1:${strictPort}`;

  try {
    // 1. Direct RESEARCH-001 execution across EN / HI / GU under $0 fallback
    let savedRunId = '';
    for (const lang of ['en', 'hi', 'gu'] as const) {
      const runRes = await httpJson(baseUrl, '/api/agents/run', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentId: 'research',
          language: lang,
          prompt: `Research multi-agent orchestration, autonomous browser agents, and long-term AI memory systems [${lang}]`,
        }),
      });
      assert.equal(runRes.status, 200);
      const agentRun = runRes.body.agentRun as AgentRun;
      assert.equal(agentRun.agentId, 'research');
      assert.equal(agentRun.status, 'completed');
      assert.equal(agentRun.estimatedCostUsd, 0);

      // Verify all 11 sections appear in output
      for (const section of REQUIRED_11_SECTIONS) {
        assert.ok(
          agentRun.output.includes(section),
          `RESEARCH-001 output in "${lang}" missing required heading "${section}"`
        );
      }

      // Verify structuredReport fields
      const report = agentRun.structuredReport as StructuredResearchReport | undefined;
      assert.ok(report, 'structuredReport must be attached on research AgentRun');
      assert.equal(report.agentId, 'RESEARCH-001');
      assert.ok(report.subQuestions.length >= 3, 'Must break research objective into subQuestions');
      assert.ok(report.verifiedFacts.length >= 2, 'Must populate verifiedFacts from sources');
      assert.ok(report.assumptions.length >= 1, 'Must separate retrieval warnings/assumptions');
      assert.ok(
        report.focusAreas.includes('Multi-model orchestration') &&
          report.focusAreas.includes('Autonomous browser agents'),
        'Must detect Innovation Research focus areas'
      );
      assert.ok(
        report.freeAlternatives.some((alt) => /openrouter|fts5|wikipedia/i.test(alt)),
        'Must list concrete free/open-source alternatives'
      );

      // Verify zero fabricated URLs (Verification Agent passes)
      assert.equal(agentRun.verification?.passed, true);
      assert.deepEqual(agentRun.verification?.unverifiedUrls ?? [], []);

      if (lang === 'en') {
        savedRunId = agentRun.id;
      }
    }

    // 2. Verify SQLite persistence and restoration of structuredReport
    const persisted = listAgentRuns(testWs, 'research');
    assert.equal(persisted.length, 3);
    const foundEn = persisted.find((r) => r.id === savedRunId);
    assert.ok(foundEn?.structuredReport);
    assert.equal(foundEn.structuredReport.agentId, 'RESEARCH-001');

    const apiRuns = await httpJson(baseUrl, '/api/agents/runs?agentId=research', { headers });
    assert.equal(apiRuns.status, 200);
    const fetchedRuns = apiRuns.body.runs as AgentRun[];
    assert.equal(fetchedRuns.length, 3);
    assert.ok(fetchedRuns.every((r) => r.structuredReport?.agentId === 'RESEARCH-001'));

    // 3. Master Brain Communication: Memory Vault + Activepieces (success) + Webhook (200 OK)
    const handoffOkRes = await httpJson(baseUrl, '/api/research/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        runId: savedRunId,
        saveToMasterBrain: true,
        dispatchActivepieces: true,
        webhookUrl: loopbackWebhookUrl,
      }),
    });
    assert.equal(handoffOkRes.status, 200);
    assert.equal(handoffOkRes.body.ok, true);
    const handoff = handoffOkRes.body.handoff as ResearchMasterBrainHandoff;
    assert.equal(handoff.schemaVersion, 'zenvora-research-001-v1');
    assert.equal(handoff.agentId, 'RESEARCH-001');
    assert.equal(handoff.identity, 'ZENVORA Research Agent');
    assert.equal(handoff.status, 'verified');
    assert.equal(handoff.deliveries.length, 3);

    const memDelivery = handoff.deliveries.find((d) => d.channel === 'master_brain_memory');
    assert.ok(memDelivery?.attempted && memDelivery.delivered && memDelivery.recordId);

    // Confirm recordId actually exists in Memory Vault
    const memReadRes = await httpJson(baseUrl, `/api/memories/${memDelivery.recordId}`, { headers });
    assert.equal(memReadRes.status, 200);
    assert.ok((memReadRes.body.memory as { title: string }).title.includes('[RESEARCH-001]'));

    const apDelivery = handoff.deliveries.find((d) => d.channel === 'activepieces');
    assert.ok(apDelivery?.attempted && apDelivery.delivered && apDelivery.httpStatus === 200);

    const hookDelivery = handoff.deliveries.find((d) => d.channel === 'webhook');
    assert.ok(hookDelivery?.attempted && hookDelivery.delivered && hookDelivery.httpStatus === 200);
    assert.equal(receivedWebhookPayloads.length, 1);
    assert.equal(receivedWebhookPayloads[0].agentId, 'RESEARCH-001');

    // 4. Honest failure reporting: NEVER claim delivered when webhook 500 or Activepieces 502 fails
    webhookMode = 'fail500';
    apReturnOk = false;
    const handoffFailRes = await httpJson(baseUrl, '/api/research/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        runId: savedRunId,
        saveToMasterBrain: false,
        dispatchActivepieces: true,
        webhookUrl: loopbackWebhookUrl,
      }),
    });
    assert.equal(handoffFailRes.status, 200);
    const failHandoff = handoffFailRes.body.handoff as ResearchMasterBrainHandoff;
    const failAp = failHandoff.deliveries.find((d) => d.channel === 'activepieces');
    assert.equal(failAp?.attempted, true);
    assert.equal(failAp?.delivered, false);
    assert.equal(failAp?.httpStatus, 502);

    const failHook = failHandoff.deliveries.find((d) => d.channel === 'webhook');
    assert.equal(failHook?.attempted, true);
    assert.equal(failHook?.delivered, false);
    assert.equal(failHook?.httpStatus, 500);

    // 5. SSRF protection on strict server blocks metadata/loopback webhook cleanly with delivered=false
    const ssrfRes = await httpJson(strictBaseUrl, '/api/research/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: 'Explore world models and open-source simulation engines',
        language: 'en',
        webhookUrl: 'http://169.254.169.254/latest/meta-data/',
      }),
    });
    assert.equal(ssrfRes.status, 200);
    const ssrfHandoff = ssrfRes.body.handoff as ResearchMasterBrainHandoff;
    const ssrfHook = ssrfHandoff.deliveries.find((d) => d.channel === 'webhook');
    assert.equal(ssrfHook?.attempted, false);
    assert.equal(ssrfHook?.delivered, false);

    console.log('ALL_RESEARCH_001_TESTS_PASSED');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await new Promise<void>((resolve) => strictServer.close(() => resolve()));
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    const db = new DatabaseSync('./data/vishwa.db');
    for (const table of [
      'messages',
      'task_plans',
      'agent_runs',
      'memories',
      'conversations',
      'verified_workspaces',
      'rag_chunks',
      'rag_documents',
      'kg_provenance',
      'kg_relations',
      'kg_entities',
      'api_usage_events',
    ]) {
      try {
        db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).run(testWs);
      } catch {
        // table may not have workspace_id
      }
    }
    db.close();
  }
}

runResearch001Tests().catch((err) => {
  console.error('RESEARCH_001_TESTS_FAILED:', err);
  process.exit(1);
});
