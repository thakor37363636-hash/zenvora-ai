import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import {
  ALL_SPECIALIST_AGENTS,
  buildZenvoraInfrastructureAudit,
} from '../src/server/evolutionEngine.ts';
import {
  normalizeMasterBrainSteps,
  runLocalFirstSpecialistFallback,
  runSpecialistAgent,
} from '../src/server/gemini.ts';
import {
  clearModelRouterStateForTest,
  getModelEvaluationMatrix,
  getProviderStatusReport,
  probeModelProvider,
} from '../src/server/modelRouter.ts';
import { buildDeterministicSubtasks } from '../src/server/orchestrator.ts';
import type {
  AgentRun,
  LanguageCode,
  ModelProbeResult,
  ModelProviderStatus,
  ZenvoraEvolutionAudit,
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

async function runEvolutionEngineTests() {
  clearModelRouterStateForTest();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const testWs = `ws_evolution_${stamp}`;
  const headers = { 'x-workspace-id': testWs };

  // Save and clear external API keys so honest status & $0 fallbacks are deterministically verified
  const envBackup: Record<string, string | undefined> = {};
  const keysToClear = [
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'OPENROUTER_API_KEY',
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
    'MISTRAL_API_KEY',
    'QWEN_API_KEY',
    'DASHSCOPE_API_KEY',
  ];
  for (const k of keysToClear) {
    envBackup[k] = process.env[k];
    delete process.env[k];
  }

  try {
    // 1. All 21 specialized agents exist and execute deterministically at $0 in EN, HI, GU
    assert.equal(ALL_SPECIALIST_AGENTS.length, 21, 'Must implement all 21 specialized agents');
    const languages: LanguageCode[] = ['en', 'hi', 'gu'];

    for (const agentId of ALL_SPECIALIST_AGENTS) {
      for (const language of languages) {
        const localReply = runLocalFirstSpecialistFallback({
          agentId,
          prompt: `Design an architecture audit check for ${agentId}`,
          language,
          memories: [],
          ragCitations: [],
          reason: 'Zero-cost evolution test verification',
        });
        assert.ok(
          localReply.trim().length > 40,
          `Specialist ${agentId} local fallback must produce substantial output in ${language}`
        );
      }
    }

    // Verify new specialist agents work through runSpecialistAgent (preferLocalOnly: true -> $0)
    const newSpecialists = [
      'data_intelligence',
      'video_production',
      'voice_intelligence',
      'language_intelligence',
      'education',
      'product_architect',
      'customer_support',
      'finance_intelligence',
      'testing',
      'strategy',
    ] as const;

    for (const specialist of newSpecialists) {
      const result = await runSpecialistAgent({
        agentId: specialist,
        prompt: `Run task for ${specialist} covering $0 local fallback and testing`,
        language: 'gu',
        memories: [],
        workspaceId: testWs,
        preferLocalOnly: true,
      });
      assert.ok(result.output.trim().length > 50, `${specialist} runSpecialistAgent returned empty output`);
      assert.equal(result.usedLlm, false);
      assert.equal(result.estimatedCostUsd, 0);
    }

    // 2. Planner step normalization preserves all 21 specialist IDs & deterministic subtask router routes new domains
    const normalized = normalizeMasterBrainSteps(
      ALL_SPECIALIST_AGENTS.map((agent, idx) => ({
        title: `Step for ${agent}`,
        agent,
        action: `Execute ${agent} action #${idx + 1}`,
        rationale: 'Verify full 21-agent fleet step routing',
      })),
      'Test all 21 specialists',
      'high'
    );
    assert.ok(normalized.length >= 5);
    for (const expectedAgent of ALL_SPECIALIST_AGENTS) {
      // normalizeMasterBrainSteps slices to max 5 steps; verify individual mapping for each specialist below
      const single = normalizeMasterBrainSteps(
        [{ title: `Only ${expectedAgent}`, agent: expectedAgent, action: `Run ${expectedAgent}`, rationale: 'Check' }],
        `Run ${expectedAgent}`,
        'low'
      );
      assert.equal(single[0].agent, expectedAgent, `normalizeMasterBrainSteps dropped agent ${expectedAgent}`);
    }

    const subtasks = buildDeterministicSubtasks(
      'Build voice STT/TTS video storyboard telemetry QA finance strategy and education modules with security verification',
      'en',
      {
        memories: [],
        ragCitations: [],
        kgResult: {
          query: '',
          workspaceId: testWs,
          entities: [],
          relations: [],
          provenance: [],
          totalMatched: 0,
        },
      }
    );
    assert.ok(subtasks.some((s) => s.agent === 'verification'));
    assert.ok(subtasks.some((s) => s.agent === 'video_production'));
    assert.ok(subtasks.some((s) => s.agent === 'voice_intelligence'));

    // 3. Mistral in provider report + 10-criteria evaluation matrix + probeModelProvider honesty
    const providers = getProviderStatusReport(Date.now(), testWs);
    assert.equal(providers.length, 10, 'Expected all 10 model providers including mistral');
    assert.ok(providers.some((p) => p.provider === 'mistral'));

    const matrix = getModelEvaluationMatrix(testWs);
    assert.equal(matrix.length, 10);
    for (const row of matrix) {
      assert.ok(row.intelligenceReasoning);
      assert.ok(row.codingCapability);
      assert.ok(row.researchCapability);
      assert.ok(row.imageVideoCapabilities);
      assert.ok(row.voiceCapabilities);
      assert.ok(row.apiAvailability);
      assert.ok(row.freeUsageAvailability);
      assert.ok(row.operatingCost);
      assert.ok(row.privacySecurity);
      assert.ok(row.integrationFeasibility);
    }

    // Probe local-rag -> always VERIFIED & $0
    const localProbe = await probeModelProvider('local-rag', testWs);
    assert.equal(localProbe.ok, true);
    assert.equal(localProbe.status, 'VERIFIED');
    assert.equal(localProbe.secretExposed, false);

    // Probe unconfigured mistral -> PLANNED, unconfigured openrouter -> WAITING_FOR_ACCESS
    const mistralUnconfigured = await probeModelProvider('mistral', testWs);
    assert.equal(mistralUnconfigured.ok, false);
    assert.equal(mistralUnconfigured.configured, false);
    assert.equal(mistralUnconfigured.status, 'PLANNED');
    assert.equal(mistralUnconfigured.secretExposed, false);

    const openRouterUnconfigured = await probeModelProvider('openrouter', testWs);
    assert.equal(openRouterUnconfigured.ok, false);
    assert.equal(openRouterUnconfigured.status, 'WAITING_FOR_ACCESS');
    assert.equal(openRouterUnconfigured.secretExposed, false);

    // Probe configured mistral with mock HTTP 200 & mock HTTP 401 without exposing secret
    process.env.MISTRAL_API_KEY = 'sk-mistral-secret-test-value-999';
    const mistralOk = await probeModelProvider('mistral', testWs, async () => {
      return new Response(JSON.stringify({ data: [{ id: 'mistral-small-latest' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    assert.equal(mistralOk.ok, true);
    assert.equal(mistralOk.status, 'VERIFIED');
    assert.equal(mistralOk.secretExposed, false);
    assert.ok(!mistralOk.message.includes('sk-mistral-secret-test-value-999'));

    const mistralFail = await probeModelProvider('mistral', testWs, async () => {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    assert.equal(mistralFail.ok, false);
    assert.equal(mistralFail.status, 'FAILED');
    assert.equal(mistralFail.secretExposed, false);
    delete process.env.MISTRAL_API_KEY;
    clearModelRouterStateForTest();

    // 4. Infrastructure Audit honesty check
    const auditDirect = buildZenvoraInfrastructureAudit(testWs);
    assert.equal(auditDirect.agentFleet.totalSpecialists, 21);
    assert.deepEqual(auditDirect.agentFleet.missingAgents, []);
    const workersRoadmap = auditDirect.integrationRoadmap.find((r) => r.id === 'int-cloudflare-workers-proxy');
    const voiceRoadmap = auditDirect.integrationRoadmap.find((r) => r.id === 'int-voice-stt-tts');
    assert.ok(workersRoadmap && workersRoadmap.status !== 'VERIFIED');
    assert.ok(voiceRoadmap && voiceRoadmap.status !== 'VERIFIED');
    assert.equal(auditDirect.selfImprovementCycle.length, 9);
    assert.equal(auditDirect.centralMemoryFieldsVerified.length, 10);
    assert.ok(auditDirect.centralMemoryFieldsVerified.every((f) => f.present));

    // 5. Express HTTP endpoint tests: GET /api/evolution/audit, POST /api/models/probe, POST /api/agents/run
    const { httpServer } = await createApp({ skipVite: true, projectId: 'test-evolution-v2' });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const auditRes = await httpJson(baseUrl, '/api/evolution/audit', { headers });
      assert.equal(auditRes.status, 200);
      assert.equal(auditRes.body.ok, true);
      const httpAudit = auditRes.body.audit as ZenvoraEvolutionAudit;
      assert.equal(httpAudit.agentFleet.totalSpecialists, 21);
      assert.equal(httpAudit.modelEvaluationMatrix.length, 10);
      assert.ok(httpAudit.integrationRoadmap.length >= 10);

      const probeInvalid = await httpJson(baseUrl, '/api/models/probe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider: 'unknown-vendor' }),
      });
      assert.equal(probeInvalid.status, 400);

      const probeLocalRes = await httpJson(baseUrl, '/api/models/probe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider: 'local-rag' }),
      });
      assert.equal(probeLocalRes.status, 200);
      const probeData = probeLocalRes.body.probe as ModelProbeResult;
      assert.equal(probeData.status, 'VERIFIED');
      const updatedProviders = probeLocalRes.body.providers as ModelProviderStatus[];
      assert.equal(updatedProviders.length, 10);

      const agentRunRes = await httpJson(baseUrl, '/api/agents/run', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentId: 'testing',
          language: 'gu',
          prompt: 'Verify Gujarati QA checklist and edge-case tests',
        }),
      });
      assert.equal(agentRunRes.status, 200);
      const run = agentRunRes.body.agentRun as AgentRun;
      assert.equal(run.agentId, 'testing');
      assert.equal(run.status, 'completed');
      assert.equal(run.versionTag, 'v2.0');
      assert.ok(run.modelUsed);
      assert.equal(run.estimatedCostUsd, 0);

      console.log('PASS: ZENVORA Evolution Engine v2.0 (21 specialists + probe + audit) passed.');
    } finally {
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  } finally {
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

runEvolutionEngineTests().catch((err) => {
  console.error('FAIL: ZENVORA Evolution Engine v2.0 tests failed:', err);
  process.exit(1);
});
