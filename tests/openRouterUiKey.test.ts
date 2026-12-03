import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { setGeminiGenerateOverrideForTest } from '../src/server/gemini.ts';
import {
  clearModelRouterStateForTest,
  OPENROUTER_API_ENDPOINT,
  setOpenRouterFetchForTest,
} from '../src/server/modelRouter.ts';
import type { ModelProviderStatus } from '../src/shared/types.ts';

async function httpJson(
  baseUrl: string,
  route: string,
  init: RequestInit = {}
): Promise<{ status: number; body: Record<string, unknown>; rawText: string }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const rawText = await res.text();
  const body = JSON.parse(rawText) as Record<string, unknown>;
  return { status: res.status, body, rawText };
}

function findOpenRouter(providers: unknown): ModelProviderStatus {
  assert.ok(Array.isArray(providers), 'providers should be an array');
  const found = (providers as ModelProviderStatus[]).find((p) => p.provider === 'openrouter');
  assert.ok(found, 'openrouter provider status should exist');
  return found;
}

async function runTests() {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevOpenRouterKey = process.env.OPENROUTER_API_KEY;

  const restoreEnv = () => {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;

    if (prevOpenRouterKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOpenRouterKey;
  };

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uidA = `uid_or_ui_a_${stamp}`;
  const uidB = `uid_or_ui_b_${stamp}`;
  const fakeSecretKeyA = `sk-or-v1-test-session-secret-alpha-${stamp}`;

  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-a') return { uid: uidA, email: 'a@example.com' };
    if (token === 'token-b') return { uid: uidB, email: 'b@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  delete process.env.OPENROUTER_API_KEY;
  process.env.GEMINI_API_KEY = 'test-gemini-env-key';
  clearModelRouterStateForTest();
  setGeminiGenerateOverrideForTest(null);

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headersA = { Authorization: 'Bearer token-a' };
  const headersB = { Authorization: 'Bearer token-b' };

  try {
    // 1. Unconfigured baseline -> NOT SET for both workspaces
    const statusBeforeA = await httpJson(baseUrl, '/api/models/status', { headers: headersA });
    assert.equal(statusBeforeA.status, 200);
    const orBeforeA = findOpenRouter(statusBeforeA.body.providers);
    assert.equal(orBeforeA.configured, false);
    assert.equal(orBeforeA.available, false);
    assert.equal(orBeforeA.keySource, 'none');
    assert.equal(orBeforeA.activeModel, 'openrouter/free');

    // 2. Reject invalid keys cleanly (HTTP 400)
    for (const invalidKey of ['', 'short', 'sk-or-v1 invalid spaces', 'MY_OPENROUTER_API_KEY']) {
      const badRes = await httpJson(baseUrl, '/api/models/openrouter-key', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ apiKey: invalidKey }),
      });
      assert.equal(badRes.status, 400, `Expected 400 for invalid key "${invalidKey}"`);
      assert.equal(badRes.body.ok, false);
      assert.equal(findOpenRouter(badRes.body.providers).available, false);
    }

    // 3. Save valid free OpenRouter key for Workspace A -> flips status to READY, never echoes secret
    const saveResA = await httpJson(baseUrl, '/api/models/openrouter-key', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ apiKey: fakeSecretKeyA }),
    });
    assert.equal(saveResA.status, 200);
    assert.equal(saveResA.body.ok, true);
    assert.equal(saveResA.body.configured, true);
    assert.equal(saveResA.body.available, true);
    assert.equal(saveResA.body.keySource, 'session');
    assert.equal(
      saveResA.rawText.includes(fakeSecretKeyA),
      false,
      'POST response must never echo raw OpenRouter API key'
    );

    const orAfterSaveA = findOpenRouter(saveResA.body.providers);
    assert.equal(orAfterSaveA.configured, true);
    assert.equal(orAfterSaveA.available, true);
    assert.equal(orAfterSaveA.keySource, 'session');

    // Confirm subsequent GET /api/models/status for Workspace A stays READY without exposing secret
    const statusAfterA = await httpJson(baseUrl, '/api/models/status', { headers: headersA });
    assert.equal(statusAfterA.status, 200);
    assert.equal(statusAfterA.rawText.includes(fakeSecretKeyA), false);
    const orGetA = findOpenRouter(statusAfterA.body.providers);
    assert.equal(orGetA.configured, true);
    assert.equal(orGetA.available, true);
    assert.equal(orGetA.keySource, 'session');

    // 4. Workspace isolation: Workspace B still sees NOT SET
    const statusB = await httpJson(baseUrl, '/api/models/status', { headers: headersB });
    assert.equal(statusB.status, 200);
    const orB = findOpenRouter(statusB.body.providers);
    assert.equal(orB.configured, false);
    assert.equal(orB.available, false);
    assert.equal(orB.keySource, 'none');

    // 5. Fallback isolation under Gemini 503 UNAVAILABLE
    setGeminiGenerateOverrideForTest(async () => {
      throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
    });

    let capturedBearerHeader = '';
    setOpenRouterFetchForTest(async (url, init) => {
      assert.equal(String(url), OPENROUTER_API_ENDPOINT);
      capturedBearerHeader = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      return new Response(
        JSON.stringify({
          model: 'openrouter/free',
          choices: [{ message: { content: 'Workspace A routed via session openrouter/free key.' } }],
          usage: { prompt_tokens: 20, completion_tokens: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const chatA = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'Explain how zero-cost AI routing works cleanly.',
        language: 'en',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    assert.equal(chatA.status, 200);
    assert.equal(chatA.body.fallbackUsed, true);
    assert.equal(chatA.body.fallbackProvider, 'openrouter');
    assert.equal(capturedBearerHeader, `Bearer ${fakeSecretKeyA}`);
    assert.equal(chatA.rawText.includes(fakeSecretKeyA), false);

    // Workspace B has no key set -> stays on zero-cost local fallback!
    const chatB = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({
        message: 'Explain how zero-cost AI routing works cleanly.',
        language: 'en',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    assert.equal(chatB.status, 200);
    assert.equal(chatB.body.fallbackUsed, true);
    assert.equal(chatB.body.routeKind, 'local');
    assert.equal((chatB.body.assistantMessage as { model: string }).model, 'local-fallback');

    // 6. Clear Workspace A session key -> reverts to NOT SET & zero-cost local fallback remains active
    const clearResA = await httpJson(baseUrl, '/api/models/openrouter-key', {
      method: 'DELETE',
      headers: headersA,
    });
    assert.equal(clearResA.status, 200);
    assert.equal(clearResA.body.configured, false);
    assert.equal(clearResA.body.available, false);
    assert.equal(clearResA.body.keySource, 'none');
    assert.equal(findOpenRouter(clearResA.body.providers).available, false);

    const chatAAfterClear = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'Verify local fallback continues after clearing OpenRouter key.',
        language: 'en',
        agentId: 'master',
        useMasterBrain: false,
      }),
    });
    assert.equal(chatAAfterClear.status, 200);
    assert.equal(chatAAfterClear.body.routeKind, 'local');
    assert.equal((chatAAfterClear.body.assistantMessage as { model: string }).model, 'local-fallback');

    console.log('ALL OPENROUTER UI KEY & SESSION ISOLATION TESTS PASSED');
  } finally {
    setGeminiGenerateOverrideForTest(null);
    clearModelRouterStateForTest();
    restoreEnv();
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
    const cleanDb = new DatabaseSync(dbPath);
    try {
      for (const id of [uidA, uidB]) {
        cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM task_plans WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM messages WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(id);
        cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(id);
      }
    } finally {
      cleanDb.close();
    }
  }
}

runTests().catch((err) => {
  console.error('OPENROUTER UI KEY TEST SUITE FAILED:', err);
  process.exit(1);
});
