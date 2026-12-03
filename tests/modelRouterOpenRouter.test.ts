import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { setGeminiGenerateOverrideForTest } from '../src/server/gemini.ts';
import {
  callOpenRouterChatCompletion,
  clearModelRouterStateForTest,
  executeWithGeminiOrOpenRouterFallback,
  getProviderStatusReport,
  isGeminiFallbackTriggerError,
  isOpenRouterAvailable,
  isProviderConfigured,
  OPENROUTER_API_ENDPOINT,
  recordProviderFailure,
  selectAvailableTextProvider,
  setOpenRouterFetchForTest,
} from '../src/server/modelRouter.ts';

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

async function runTests() {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevOpenRouterKey = process.env.OPENROUTER_API_KEY;
  const prevOpenRouterModel = process.env.OPENROUTER_MODEL;

  const restoreEnv = () => {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;

    if (prevOpenRouterKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOpenRouterKey;

    if (prevOpenRouterModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = prevOpenRouterModel;
  };

  const uid = `uid_openrouter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  try {
    clearModelRouterStateForTest();
    setGeminiGenerateOverrideForTest(null);

    // 1. Key configuration checks (no hardcoded keys)
    delete process.env.OPENROUTER_API_KEY;
    assert.equal(isProviderConfigured('openrouter'), false);
    assert.equal(isOpenRouterAvailable(), false);

    process.env.OPENROUTER_API_KEY = 'MY_OPENROUTER_API_KEY';
    assert.equal(isProviderConfigured('openrouter'), false);

    process.env.OPENROUTER_API_KEY = 'test-or-runtime-env-key';
    assert.equal(isProviderConfigured('openrouter'), true);
    assert.equal(isOpenRouterAvailable(), true);

    const statusList = getProviderStatusReport();
    const orStatus = statusList.find((p) => p.provider === 'openrouter');
    assert.ok(orStatus);
    assert.equal(orStatus.configured, true);
    assert.equal(orStatus.available, true);

    // 2. Fallback error trigger detection
    assert.equal(isGeminiFallbackTriggerError(Object.assign(new Error('503 UNAVAILABLE'), { status: 503 })), true);
    assert.equal(
      isGeminiFallbackTriggerError(Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 })),
      true
    );
    assert.equal(
      isGeminiFallbackTriggerError(Object.assign(new Error('Timed out'), { code: 'GEMINI_TIMEOUT', status: 504 })),
      true
    );
    assert.equal(
      isGeminiFallbackTriggerError(Object.assign(new Error('Gemini in cooldown'), { code: 'GEMINI_COOLDOWN' })),
      true
    );
    assert.equal(
      isGeminiFallbackTriggerError(Object.assign(new Error('API_KEY_INVALID'), { status: 403 })),
      false
    );
    const parentCtrl = new AbortController();
    parentCtrl.abort('cancelled');
    assert.equal(
      isGeminiFallbackTriggerError(Object.assign(new Error('503 UNAVAILABLE'), { status: 503 }), parentCtrl.signal),
      false
    );

    // 3. Direct callOpenRouterChatCompletion against mocked fetch (endpoint + Bearer header + 400 retry)
    let capturedUrl = '';
    let capturedAuth = '';
    let callCount = 0;
    const mockOrFetch: typeof fetch = async (url, init) => {
      callCount += 1;
      capturedUrl = String(url);
      capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { response_format?: unknown };
      if (callCount === 1 && parsedBody.response_format) {
        return new Response('response_format json_object unsupported for this model', { status: 400 });
      }
      return new Response(
        JSON.stringify({
          model: 'openrouter/free',
          choices: [{ message: { content: '{"ok":true,"source":"openrouter"}' } }],
          usage: { prompt_tokens: 42, completion_tokens: 18 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const orDirect = await callOpenRouterChatCompletion({
      messages: [{ role: 'user', content: 'Return JSON' }],
      responseFormatJson: true,
      fetchImpl: mockOrFetch,
    });
    assert.equal(capturedUrl, OPENROUTER_API_ENDPOINT);
    assert.equal(capturedAuth, 'Bearer test-or-runtime-env-key');
    assert.equal(callCount, 2, 'Should retry without response_format when model rejects structured output');
    assert.equal(orDirect.provider, 'openrouter');
    assert.equal(orDirect.estimatedCostUsd, 0);
    assert.ok(orDirect.text.includes('"openrouter"'));

    // 4. executeWithGeminiOrOpenRouterFallback unit matrix
    clearModelRouterStateForTest();
    process.env.GEMINI_API_KEY = 'test-gemini-env-key';
    process.env.OPENROUTER_API_KEY = 'test-or-runtime-env-key';

    // 4a. Gemini 503 -> OpenRouter succeeds
    const r503 = await executeWithGeminiOrOpenRouterFallback({
      runGemini: async () => {
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      },
      runOpenRouter: async () => 'openrouter-503-recovery',
    });
    assert.equal(r503.provider, 'openrouter');
    assert.equal(r503.fallbackUsed, true);
    assert.equal(r503.result, 'openrouter-503-recovery');

    // 4b. Gemini 429 rate limit -> OpenRouter succeeds
    const r429 = await executeWithGeminiOrOpenRouterFallback({
      runGemini: async () => {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      },
      runOpenRouter: async () => 'openrouter-429-recovery',
    });
    assert.equal(r429.provider, 'openrouter');
    assert.equal(r429.result, 'openrouter-429-recovery');

    // 4c. Gemini timeout -> OpenRouter succeeds
    const rTimeout = await executeWithGeminiOrOpenRouterFallback({
      runGemini: async () => {
        throw Object.assign(new Error('Request timed out'), { code: 'GEMINI_TIMEOUT', status: 504 });
      },
      runOpenRouter: async () => 'openrouter-timeout-recovery',
    });
    assert.equal(rTimeout.provider, 'openrouter');
    assert.equal(rTimeout.result, 'openrouter-timeout-recovery');

    // 4d. Gemini in cooldown -> skips Gemini, calls OpenRouter
    recordProviderFailure('gemini', {
      code: 'GEMINI_RATE_LIMIT',
      message: 'Rate limited',
      cooldownMs: 30_000,
    });
    assert.equal(selectAvailableTextProvider().provider, 'openrouter');
    let geminiCalledWhileCooling = false;
    const rCooldown = await executeWithGeminiOrOpenRouterFallback({
      runGemini: async () => {
        geminiCalledWhileCooling = true;
        return 'should-not-run';
      },
      runOpenRouter: async () => 'openrouter-cooldown-recovery',
    });
    assert.equal(geminiCalledWhileCooling, false);
    assert.equal(rCooldown.provider, 'openrouter');
    assert.equal(rCooldown.result, 'openrouter-cooldown-recovery');

    // 4e. Gemini fails + OpenRouter also fails -> propagates with __openRouterAttempted for local fallback
    clearModelRouterStateForTest();
    let caughtBothFailed: unknown = null;
    try {
      await executeWithGeminiOrOpenRouterFallback({
        runGemini: async () => {
          throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
        },
        runOpenRouter: async () => {
          throw Object.assign(new Error('OpenRouter 503'), { status: 503, provider: 'openrouter' });
        },
      });
    } catch (err) {
      caughtBothFailed = err;
    }
    assert.ok(caughtBothFailed);
    assert.equal((caughtBothFailed as { __openRouterAttempted?: boolean }).__openRouterAttempted, true);

    // 5. End-to-end HTTP server verification (/api/chat & /api/master-brain/plan)
    const mockVerifier: VerifyIdTokenFn = async (token) => {
      if (token === 'token-openrouter') return { uid, email: 'or@example.com' };
      throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
    };

    const { httpServer } = await createApp({
      skipVite: true,
      verifyIdToken: mockVerifier,
      projectId: 'test-project',
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const headers = { Authorization: 'Bearer token-openrouter' };

    try {
      // 5a. Gemini throws 503 UNAVAILABLE -> OpenRouter succeeds cleanly on /api/chat
      clearModelRouterStateForTest();
      process.env.GEMINI_API_KEY = 'test-gemini-env-key';
      process.env.OPENROUTER_API_KEY = 'test-or-runtime-env-key';

      setGeminiGenerateOverrideForTest(async () => {
        throw Object.assign(new Error('503 UNAVAILABLE: Service temporarily overloaded'), { status: 503 });
      });
      setOpenRouterFetchForTest(async (url) => {
        assert.equal(String(url), OPENROUTER_API_ENDPOINT);
        return new Response(
          JSON.stringify({
            model: 'meta-llama/llama-3.3-70b-instruct:free',
            choices: [{ message: { content: 'OpenRouter answered while Gemini returned 503 UNAVAILABLE.' } }],
            usage: { prompt_tokens: 55, completion_tokens: 14 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const chat503Res = await httpJson(baseUrl, '/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: 'Summarize TypeScript error boundaries briefly.',
          language: 'en',
          agentId: 'master',
          useMasterBrain: false,
        }),
      });
      assert.equal(chat503Res.status, 200);
      assert.equal(chat503Res.body.usedGemini, false);
      assert.equal(chat503Res.body.fallbackUsed, true);
      assert.equal(chat503Res.body.fallbackProvider, 'openrouter');
      assert.equal(chat503Res.body.routeKind, 'llm');
      assert.ok(
        String((chat503Res.body.assistantMessage as { content: string }).content).includes(
          'OpenRouter answered while Gemini returned 503 UNAVAILABLE'
        )
      );

      // 5b. Gemini is in cooldown -> /api/master-brain/plan uses OpenRouter JSON plan
      clearModelRouterStateForTest();
      recordProviderFailure('gemini', {
        code: 'GEMINI_RATE_LIMIT',
        message: 'Simulated 429 cooldown',
        cooldownMs: 30_000,
      });
      setOpenRouterFetchForTest(async () =>
        new Response(
          JSON.stringify({
            model: 'openrouter/free',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    complexity: 'medium',
                    steps: [
                      {
                        title: 'Inspect System',
                        agent: 'coding',
                        action: 'Inspect routing config',
                        rationale: 'Verify fallback path',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const planCooldownRes = await httpJson(baseUrl, '/api/master-brain/plan', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          goal: 'Audit TypeScript build pipeline with OpenRouter fallback',
          language: 'en',
        }),
      });
      assert.equal(planCooldownRes.status, 201);
      assert.equal(planCooldownRes.body.usedGemini, false);
      assert.equal(planCooldownRes.body.fallbackUsed, true);
      assert.equal(planCooldownRes.body.fallbackProvider, 'openrouter');

      // 5c. Gemini fails (timeout) AND OpenRouter also fails (503) -> zero-cost local fallback remains active!
      clearModelRouterStateForTest();
      setGeminiGenerateOverrideForTest(async () => {
        throw Object.assign(new Error('Gemini request timed out'), {
          code: 'GEMINI_TIMEOUT',
          status: 504,
        });
      });
      setOpenRouterFetchForTest(async () => new Response('OpenRouter upstream overloaded', { status: 503 }));

      const doubleFailRes = await httpJson(baseUrl, '/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: 'Explain how SQLite WAL works under local fallback resilience',
          language: 'en',
          agentId: 'master',
          useMasterBrain: false,
        }),
      });
      assert.equal(doubleFailRes.status, 200);
      assert.equal(doubleFailRes.body.usedGemini, false);
      assert.equal(doubleFailRes.body.fallbackUsed, true);
      assert.equal(doubleFailRes.body.routeKind, 'local');
      assert.equal((doubleFailRes.body.assistantMessage as { model: string }).model, 'local-fallback');
      assert.ok(
        String((doubleFailRes.body.assistantMessage as { content: string }).content).includes(
          'Zero-Cost Local Fallback Response'
        )
      );

      // 5d. Gemini fails AND OPENROUTER_API_KEY is missing -> zero-cost local fallback remains active!
      clearModelRouterStateForTest();
      delete process.env.OPENROUTER_API_KEY;
      setGeminiGenerateOverrideForTest(async () => {
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      });

      const missingOrKeyRes = await httpJson(baseUrl, '/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: 'Describe hybrid local RAG safety when no fallback key exists',
          language: 'gu',
          agentId: 'master',
          useMasterBrain: false,
        }),
      });
      assert.equal(missingOrKeyRes.status, 200);
      assert.equal(missingOrKeyRes.body.usedGemini, false);
      assert.equal(missingOrKeyRes.body.fallbackUsed, true);
      assert.equal(missingOrKeyRes.body.routeKind, 'local');
      assert.ok(
        String((missingOrKeyRes.body.assistantMessage as { content: string }).content).includes(
          'ઝીરો-કોસ્ટ'
        )
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        httpServer.close((err) => (err ? reject(err) : resolve()))
      );
      const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
      const cleanDb = new DatabaseSync(dbPath);
      try {
        cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM task_plans WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM messages WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(uid);
        cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(uid);
      } finally {
        cleanDb.close();
      }
    }

    console.log('ALL OPENROUTER FALLBACK & ZERO-COST LOCAL FALLBACK TESTS PASSED');
  } finally {
    setGeminiGenerateOverrideForTest(null);
    clearModelRouterStateForTest();
    restoreEnv();
  }
}

runTests().catch((err) => {
  console.error('OPENROUTER FALLBACK TEST SUITE FAILED:', err);
  process.exit(1);
});
