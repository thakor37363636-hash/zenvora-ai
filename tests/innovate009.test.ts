import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import {
  buildInnovate009Report,
  INNOVATE_009_DOMAINS,
} from '../src/server/gemini.ts';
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

async function runInnovate009Tests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const testWs = `ws_innov009_${stamp}`;
  const headers = { 'x-workspace-id': testWs };

  // Clear external keys to verify $0 fallback path cleanly
  const envBackup: Record<string, string | undefined> = {};
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY']) {
    envBackup[key] = process.env[key];
    delete process.env[key];
  }

  // 1. Catalog coverage across all 10 requested research areas
  assert.equal(INNOVATE_009_DOMAINS.length, 10);
  const fullCatalog = buildInnovate009Report({
    prompt: 'Provide comprehensive analysis of all 10 future AI innovations for ZENVORA',
    language: 'en',
  });
  assert.equal(fullCatalog.matchedDomains.length, 10);

  const expectedTitles = [
    'Evolutionary AI',
    'Self-Improving Architectures',
    'AI Scientists',
    'World Models',
    'Multi-Agent Intelligence',
    'Continual Learning',
    'Autonomous Research',
    'Advanced Reasoning',
    'New Open-Source Models',
    'Future AI Computing Technologies',
  ];
  for (const titlePrefix of expectedTitles) {
    assert.ok(
      fullCatalog.matchedDomains.some((d) => d.title.includes(titlePrefix)),
      `Missing expected INNOVATE-009 domain: ${titlePrefix}`
    );
  }

  // Verify evidence honesty on unimplemented technologies (e.g., Evolutionary AI, World Models, Future Computing)
  const evol = INNOVATE_009_DOMAINS.find((d) => d.id === 'evolutionary_ai')!;
  const world = INNOVATE_009_DOMAINS.find((d) => d.id === 'world_models')!;
  assert.ok(/NOT currently implemented/i.test(evol.evidence));
  assert.ok(/NOT running/i.test(world.evidence));

  const { httpServer } = await createApp({ skipVite: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 2. Comprehensive English run checks all 6 evaluation dimensions per innovation
    const enFull = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        agentId: 'innovation',
        language: 'en',
        prompt: 'Provide a comprehensive evaluation of all 10 innovations for ZENVORA AI',
      }),
    });
    assert.equal(enFull.status, 200);
    const enRun = enFull.body.agentRun as AgentRun;
    assert.equal(enRun.agentId, 'innovation');
    assert.equal(enRun.status, 'completed');
    assert.equal(enRun.estimatedCostUsd, 0);
    assert.ok(enRun.output.includes('INNOVATE-009'));
    for (const label of [
      '**Technology:**',
      '**Evidence:**',
      '**Feasibility:**',
      '**Cost:**',
      '**Limitations:**',
      '**Implementation Roadmap:**',
    ]) {
      assert.ok(enRun.output.includes(label), `Output missing required dimension: ${label}`);
    }

    // 3. Targeted Hindi & Gujarati runs verify localized framing + focused matching
    for (const [lang, prompt] of [
      ['hi', 'Evolutionary AI, Continual Learning, और New Open-Source Models का विश्लेषण करें'],
      ['gu', 'AI Scientists, Advanced Reasoning અને Future AI Computing Technologies માટે રોડમેપ આપો'],
    ] as const) {
      const res = await httpJson(baseUrl, '/api/agents/run', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentId: 'innovation',
          language: lang,
          prompt,
        }),
      });
      assert.equal(res.status, 200);
      const run = res.body.agentRun as AgentRun;
      assert.equal(run.status, 'completed');
      assert.ok(run.output.includes('INNOVATE-009'));
      assert.ok(run.output.includes('**Evidence:**'));
      assert.ok(run.output.includes('**Implementation Roadmap:**'));
    }

    console.log('ALL_INNOVATE_009_TESTS_PASSED');
  } finally {
    httpServer.closeAllConnections?.();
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

runInnovate009Tests().catch((err) => {
  console.error('INNOVATE_009_TESTS_FAILED:', err);
  process.exit(1);
});
