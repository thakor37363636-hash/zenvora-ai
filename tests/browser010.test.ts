import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import {
  buildBrowser010TaskPlan,
  type BrowserDriver,
  type DriverPageState,
} from '../src/server/browserAgent.ts';
import { clearModelRouterStateForTest } from '../src/server/modelRouter.ts';
import type { AgentRun } from '../src/shared/types.ts';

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

async function runBrowser010Tests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const testWs = `ws_browser010_${stamp}`;
  const headers = { 'x-workspace-id': testWs };

  // Clear external LLM keys to confirm $0 fallback works cleanly
  const envBackup: Record<string, string | undefined> = {};
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY']) {
    envBackup[key] = process.env[key];
    delete process.env[key];
  }

  // 1. Unit tests on buildBrowser010TaskPlan
  const pausedPlan = buildBrowser010TaskPlan({
    prompt: 'Compare AI tools docs, prepare website task plan, and submit inquiry form',
    currentUrl: 'https://docs.example.org/api',
    elements: [
      { tag: 'a', text: 'Official API Documentation', href: 'https://docs.example.org/api/v1', selectorHint: 'a' },
      { tag: 'button', text: 'Submit Inquiry', selectorHint: 'button' },
    ],
    actions: [
      {
        id: 'a1',
        step: 1,
        type: 'open_url',
        target: 'https://docs.example.org/api',
        status: 'completed',
        summary: 'open_url -> "Docs" (https://docs.example.org/api)',
        timestamp: '2026-11-23T00:00:00.000Z',
        durationMs: 25,
      },
      {
        id: 'a2',
        step: 2,
        type: 'submit',
        target: 'Submit Inquiry',
        status: 'waiting_for_approval',
        summary: 'Waiting for explicit user approval.',
        timestamp: '2026-11-23T00:00:01.000Z',
        durationMs: 2,
      },
    ],
    requiresApproval: true,
  });

  assert.equal(pausedPlan.agentId, 'BROWSER-010');
  assert.equal(pausedPlan.identity, 'ZENVORA Browser Agent');
  assert.equal(pausedPlan.mode, 'blocked_or_approval_required');
  assert.ok(pausedPlan.capabilitiesApplied.includes('Compare online services'));
  assert.ok(pausedPlan.capabilitiesApplied.includes('Find official documentation'));
  assert.ok(pausedPlan.capabilitiesApplied.includes('Prepare website task plans'));
  assert.ok(pausedPlan.capabilitiesApplied.includes('Identify website automation opportunities'));
  assert.equal(pausedPlan.verifiedCompletedActions.length, 1);
  assert.equal(pausedPlan.unexecutedOrPendingActions.length, 1);
  assert.ok(pausedPlan.unexecutedOrPendingActions[0].includes('NOT executed'));
  assert.ok(pausedPlan.automationOpportunities.some((o) => /API|documentation/i.test(o)));

  // 2. Integration test via /api/agents/run with mocked BrowserDriver
  let submitActuallyCalled = false;
  const mockPageState: DriverPageState = {
    url: 'https://docs.example.org/ai-tools',
    title: 'Official AI Tools Documentation',
    text: 'Compare Cloud LLM vs Local FTS5 REST API endpoints. Webhook automation docs available via OpenAPI JSON.',
    elements: [
      { tag: 'a', text: 'OpenAPI Docs', href: 'https://docs.example.org/openapi.json', selectorHint: 'a' },
      { tag: 'button', text: 'Submit Order', selectorHint: 'button' },
    ],
    hasPasswordInput: false,
    hasCaptcha: false,
    hasPaywall: false,
    httpStatus: 200,
  };

  const mockBrowserDriver: BrowserDriver = {
    openSession: async () => ({
      sessionId: 'mock_browser010_sess',
      workspaceId: testWs,
      goto: async () => mockPageState,
      click: async () => mockPageState,
      followLink: async () => mockPageState,
      scroll: async () => mockPageState,
      fill: async () => mockPageState,
      submit: async () => {
        submitActuallyCalled = true;
        return mockPageState;
      },
      extract: async () => mockPageState,
      screenshot: async () => ({
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQ=',
        redactedFields: 0,
        url: mockPageState.url,
        title: mockPageState.title,
      }),
      close: async () => undefined,
    }),
  };

  const { httpServer } = await createApp({
    skipVite: true,
    browserDriver: mockBrowserDriver,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 2a. Permitted read + extract + automation discovery in EN
    const permittedRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        agentId: 'browser',
        language: 'en',
        prompt:
          'Open https://docs.example.org/ai-tools, compare online services, find official documentation, and identify automation opportunities',
      }),
    });
    assert.equal(permittedRes.status, 200);
    const permittedRun = permittedRes.body.agentRun as AgentRun;
    assert.equal(permittedRun.status, 'completed');
    assert.ok(permittedRun.output.includes('BROWSER-010'));
    assert.ok(permittedRun.output.includes('Automation Opportunities'));
    assert.ok(permittedRun.output.includes('https://docs.example.org/ai-tools'));

    // 2b. Unapproved submit action MUST NOT claim clicked/submitted and pauses cleanly
    const submitAttemptRes = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        agentId: 'browser',
        language: 'gu',
        prompt: 'Open https://docs.example.org/ai-tools and submit inquiry form',
      }),
    });
    assert.equal(submitAttemptRes.status, 200);
    assert.equal(submitActuallyCalled, false, 'Submit must NOT execute without explicit user approval');
    const gatedRun = submitAttemptRes.body.agentRun as AgentRun;
    assert.ok(gatedRun.output.includes('BROWSER-010'));
    assert.ok(
      gatedRun.output.includes('NOT executed') || gatedRun.output.includes('Approval Required'),
      'Output must explicitly state action was NOT executed / requires approval'
    );

    console.log('ALL_BROWSER_010_TESTS_PASSED');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    const db = new DatabaseSync('./data/vishwa.db');
    for (const table of ['agent_runs', 'verified_workspaces', 'api_usage_events']) {
      try {
        db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).run(testWs);
      } catch {
        // ignore missing table
      }
    }
    db.close();
  }
}

runBrowser010Tests().catch((err) => {
  console.error('BROWSER_010_TESTS_FAILED:', err);
  process.exit(1);
});
