import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import { listOrchestrationRuns } from '../src/server/db.ts';
import { clearModelRouterStateForTest } from '../src/server/modelRouter.ts';
import type {
  ModelProviderStatus,
  OrchestrationRun,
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

async function runZenvoraCoreTests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const guestWs = `ws_zenvora_test_${stamp}`;
  const headersGuest = { 'x-workspace-id': guestWs };

  // Save/clear optional LLM keys in process.env temporarily to assert honest reporting
  const envBackup: Record<string, string | undefined> = {};
  const optionalKeys = [
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'CLAUDE_API_KEY',
    'DEEPSEEK_API_KEY',
    'GROK_API_KEY',
    'XAI_API_KEY',
    'LLAMA_API_KEY',
    'GROQ_API_KEY',
    'TOGETHER_API_KEY',
    'OLLAMA_BASE_URL',
    'QWEN_API_KEY',
    'DASHSCOPE_API_KEY',
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'OPENROUTER_API_KEY',
  ];
  for (const key of optionalKeys) {
    envBackup[key] = process.env[key];
    delete process.env[key];
  }

  const { httpServer } = await createApp({
    skipVite: true,
    projectId: 'test-zenvora-project',
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Model Integration honesty check: all 9 providers listed, unconfigured providers NEVER claim connected
    const modelRes = await httpJson(baseUrl, '/api/models/status', {
      headers: headersGuest,
    });
    assert.equal(modelRes.status, 200);
    const providers = (modelRes.body.providers || []) as ModelProviderStatus[];
    const providerIds = providers.map((p) => p.provider);
    for (const expected of [
      'gemini',
      'openrouter',
      'local-rag',
      'openai',
      'anthropic',
      'deepseek',
      'grok',
      'llama',
      'qwen',
    ]) {
      assert.ok(
        providerIds.includes(expected as ModelProviderStatus['provider']),
        `Provider ${expected} missing from /api/models/status`
      );
    }

    for (const unconfigured of ['openai', 'anthropic', 'deepseek', 'grok', 'llama', 'qwen']) {
      const entry = providers.find((p) => p.provider === unconfigured);
      assert.ok(entry);
      assert.equal(entry.configured, false, `${unconfigured} must not report configured=true without key`);
      assert.equal(entry.available, false, `${unconfigured} must not report available=true without key`);
      assert.ok(
        entry.note && /not connected/i.test(entry.note),
        `${unconfigured} must state honestly that it is not connected`
      );
    }

    // 2. New specialist agents work with $0 fallback in EN, HI, GU
    const secGu = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({
        agentId: 'security',
        language: 'gu',
        prompt: 'Audit API key handling and SQLite workspace isolation security risks.',
      }),
    });
    assert.equal(secGu.status, 200);
    const secRun = secGu.body.agentRun as { status: string; output: string; agentId: string };
    assert.equal(secRun.agentId, 'security');
    assert.equal(secRun.status, 'completed');
    assert.ok(secRun.output.length > 40);

    const innovHi = await httpJson(baseUrl, '/api/agents/run', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({
        agentId: 'innovation',
        language: 'hi',
        prompt: 'Research multi-agent AI, world models, browser agents, and open-source AI architectures.',
      }),
    });
    assert.equal(innovHi.status, 200);
    const innovRun = innovHi.body.agentRun as { status: string; output: string; agentId: string };
    assert.equal(innovRun.agentId, 'innovation');
    assert.equal(innovRun.status, 'completed');
    assert.ok(/Multi-agent AI|World Models/i.test(innovRun.output));

    for (const [agentId, lang] of [
      ['creative', 'en'],
      ['automation', 'gu'],
      ['business', 'hi'],
    ] as const) {
      const res = await httpJson(baseUrl, '/api/agents/run', {
        method: 'POST',
        headers: headersGuest,
        body: JSON.stringify({
          agentId,
          language: lang,
          prompt: `Test ${agentId} agent workflow in ${lang}`,
        }),
      });
      assert.equal(res.status, 200, `Agent ${agentId} run failed`);
      const run = res.body.agentRun as { status: string; output: string; agentId: string };
      assert.equal(run.agentId, agentId);
      assert.equal(run.status, 'completed');
      assert.ok(run.output.length > 30);
    }

    // 3. Autonomous Task creation preserves explicitly chosen ZENVORA specialist even when instruction mentions "research" & "API"
    const taskRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({
        agent: 'innovation',
        instruction: 'Research open-source AI model orchestration patterns and API security safely.',
        language: 'en',
        captureScreenshot: false,
      }),
    });
    assert.equal(taskRes.status, 200);
    const task = taskRes.body.task as {
      task_id: string;
      agent: string;
      execution_steps: Array<{ stepNumber: number; agent: string }>;
    };
    assert.equal(task.agent, 'innovation');
    assert.equal(
      task.execution_steps.find((s) => s.stepNumber === 2)?.agent,
      'innovation',
      'Explicit innovation agent must not be hijacked by research/coding keyword heuristics'
    );

    // 4. Master Brain 7-stage Orchestration + Continuous Improvement (IMPROVE) + Multi-Specialist Coordination
    const orchRes = await httpJson(baseUrl, '/api/orchestrate', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({
        goal: 'Design a secure automated legal business and AI innovation webhook workflow using world models',
        language: 'en',
        useGemini: false,
      }),
    });
    assert.equal(orchRes.status, 200);
    const run = orchRes.body.run as OrchestrationRun;
    assert.ok(run.workflowStages && run.workflowStages.length === 7, 'Must include all 7 Master Brain stages');
    assert.deepEqual(
      run.workflowStages.map((s) => s.stage),
      ['understand', 'analyze', 'research', 'plan', 'execute', 'verify', 'improve']
    );
    assert.ok(run.improvementReport, 'Must include Continuous Improvement report');
    assert.ok(run.improvementReport.suggestedImprovements.length > 0);
    assert.ok(run.improvementReport.preDeployChecks.length > 0);
    assert.ok(
      /Continuous Improvement Analysis \(IMPROVE\)/i.test(run.finalAnswer),
      'finalAnswer must include IMPROVE findings'
    );

    const subtaskAgents = run.subtasks.map((s) => s.agent);
    for (const expectedSpecialist of ['security', 'innovation', 'automation', 'business'] as const) {
      assert.ok(
        subtaskAgents.includes(expectedSpecialist),
        `Expected multi-domain orchestration to include ${expectedSpecialist}, got ${subtaskAgents.join(',')}`
      );
      const st = run.subtasks.find((s) => s.agent === expectedSpecialist);
      assert.equal(
        st?.status,
        'completed',
        `Native $0 specialist ${expectedSpecialist} should complete cleanly without error-recovery wrapper`
      );
    }

    // 5. /api/chat $0 fallback routes non-master specialists cleanly (e.g., innovation & security)
    const chatInnov = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersGuest,
      body: JSON.stringify({
        agentId: 'innovation',
        useMasterBrain: false,
        language: 'en',
        message: 'Evaluate world models and continual learning for VISHWA AI',
      }),
    });
    assert.equal(chatInnov.status, 200);
    const chatReply = String((chatInnov.body.assistantMessage as { content?: string })?.content || '');
    assert.ok(/INNOVATE-009/i.test(chatReply), 'Chat innovation $0 fallback must invoke INNOVATE-009 radar');

    // Confirm SQLite persistence round-trip
    const persisted = listOrchestrationRuns(guestWs);
    assert.ok(persisted.length >= 1);
    assert.equal(persisted[0].id, run.id);
    assert.equal(persisted[0].workflowStages?.length, 7);
    assert.ok(persisted[0].improvementReport);

    console.log('PASS: ZENVORA AI Core Intelligence v1.0 checks passed.');
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    for (const [key, val] of Object.entries(envBackup)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

runZenvoraCoreTests().catch((err) => {
  console.error('FAIL: ZENVORA Core tests failed:', err);
  process.exit(1);
});
