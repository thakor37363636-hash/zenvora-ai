import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { getAutonomousTask } from '../src/server/db.ts';
import type { ActivepiecesDispatchResult, AutonomousTask } from '../src/shared/types.ts';

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input: string): Buffer {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function signTestJwt(payload: Record<string, unknown>, privateKey: crypto.KeyObject): string {
  const headerB4 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'ap-test' }));
  const payloadB4 = toBase64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB4}.${payloadB4}`);
  signer.end();
  return `${headerB4}.${payloadB4}.${toBase64Url(signer.sign(privateKey))}`;
}

function createVerifier(publicKey: crypto.KeyObject, projectId: string): VerifyIdTokenFn {
  return async (token) => {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw Object.assign(new Error('Invalid JWT'), { code: 'auth/argument-error' });
    }
    const [h, p, s] = parts;
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${h}.${p}`);
    verifier.end();
    if (!verifier.verify(publicKey, fromBase64Url(s))) {
      throw Object.assign(new Error('Invalid signature'), { code: 'auth/argument-error' });
    }
    const claims = JSON.parse(fromBase64Url(p).toString('utf8')) as {
      aud?: string;
      sub?: string;
      exp?: number;
      email?: string;
    };
    if (!claims.sub || claims.aud !== projectId || !claims.exp || claims.exp <= Math.floor(Date.now() / 1000)) {
      throw Object.assign(new Error('Token invalid or expired'), { code: 'auth/id-token-expired' });
    }
    return { uid: claims.sub, email: claims.email ?? null, email_verified: true };
  };
}

async function httpJson(
  baseUrl: string,
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: Record<string, unknown>; rawText: string }> {
  const res = await fetch(`${baseUrl}${path}`, {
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

async function runTests() {
  const prevEnvWebhook = process.env.ACTIVEPIECES_WEBHOOK_URL;
  const stamp = Date.now();
  const projectId = 'vishwa-ap-test';
  const uidAlpha = `uid_ap_alpha_${stamp}`;
  const uidBeta = `uid_ap_beta_${stamp}`;
  const guestWs = `ws_ap_guest_${stamp}`;
  const fakeSecretToken = `FAKE_TEST_WEBHOOK_SECRET_${stamp}`;

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenAlpha = signTestJwt(
    { aud: projectId, sub: uidAlpha, email: 'alpha@test.local', exp: nowSec + 3600 },
    privateKey
  );
  const tokenBeta = signTestJwt(
    { aud: projectId, sub: uidBeta, email: 'beta@test.local', exp: nowSec + 3600 },
    privateKey
  );

  // Local mock Activepieces webhook receiver to inspect real HTTP POST requests + JSON payloads
  const receivedCalls: Array<{
    method: string;
    url: string;
    contentType: string;
    body: Record<string, unknown>;
  }> = [];
  let receiverMode: 'ok' | 'error500' | 'echoSecret' = 'ok';

  const webhookServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk as Buffer));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      receivedCalls.push({
        method: req.method || 'GET',
        url: req.url || '',
        contentType: String(req.headers['content-type'] || ''),
        body: parsed,
      });

      if (receiverMode === 'error500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Upstream webhook failure /webhooks/${fakeSecretToken}` }));
        return;
      }

      if (receiverMode === 'echoSecret') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            accepted: true,
            path: `/api/v1/webhooks/${fakeSecretToken}`,
          })
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ accepted: true, executionId: `exec_${receivedCalls.length}` }));
    });
  });

  await new Promise<void>((resolve) => webhookServer.listen(0, '127.0.0.1', () => resolve()));
  const webhookPort = (webhookServer.address() as AddressInfo).port;
  const testWebhookUrl = `http://127.0.0.1:${webhookPort}/api/v1/webhooks/${fakeSecretToken}`;

  const { httpServer } = await createApp({
    verifyIdToken: createVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
    allowLoopbackForTest: true,
    webResearchRunner: async ({ query, language }) => ({
      query,
      language: language ?? 'en',
      retrievedAt: new Date().toISOString(),
      totalFound: 1,
      fetchedPagesCount: 1,
      failedPagesCount: 0,
      providersTried: [],
      warnings: [],
      ok: true,
      sources: [
        {
          id: 'src_1',
          title: 'Gujarati AI Research Brief',
          url: 'https://example.org/gujarati-ai',
          domain: 'example.org',
          provider: 'wikipedia',
          snippet: 'Deterministic $0 web source snippet for VISHWA AI research test.',
          retrievedAt: new Date().toISOString(),
          fetchStatus: 'fetched',
          httpStatus: 200,
        },
      ],
    }),
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const apiPort = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  // Second app instance with allowLoopbackForTest=false to verify SSRF protection blocks loopback
  const { httpServer: prodGuardServer } = await createApp({
    verifyIdToken: createVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
    allowLoopbackForTest: false,
  });
  await new Promise<void>((resolve) => prodGuardServer.listen(0, '127.0.0.1', () => resolve()));
  const guardPort = (prodGuardServer.address() as AddressInfo).port;
  const guardBaseUrl = `http://127.0.0.1:${guardPort}`;

  try {
    // 1. Status endpoint hides webhook URL/token and reports configured cleanly
    process.env.ACTIVEPIECES_WEBHOOK_URL = testWebhookUrl;
    const statusRes = await httpJson(baseUrl, '/api/activepieces/status', {
      headers: { Authorization: `Bearer ${tokenAlpha}` },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.rawText.includes(fakeSecretToken), false);
    const apStatus = statusRes.body.status as { configured: boolean; host?: string; source: string };
    assert.equal(apStatus.configured, true);
    assert.equal(apStatus.host, '127.0.0.1');
    assert.equal(apStatus.source, 'env');

    // 2. POST /api/tasks with agent="research" and language="gu" triggers $0 local run + backend POST { task_id, agent, instruction, language }
    receiverMode = 'echoSecret';
    const researchInstruction = 'ગુજરાતીમાં આરોગ્ય AI સંશોધન અહેવાલ તૈયાર કરો';
    const researchRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        agent: 'research',
        language: 'gu',
        instruction: researchInstruction,
        waitForCompletion: true,
      }),
    });
    assert.equal(researchRes.status, 200);
    assert.equal(researchRes.rawText.includes(fakeSecretToken), false);
    const researchTask = researchRes.body.task as AutonomousTask;
    const researchAp = researchRes.body.activepieces as ActivepiecesDispatchResult;
    assert.equal(researchTask.agent, 'research');
    assert.equal(researchTask.language, 'gu');
    assert.equal(researchTask.status, 'completed');
    assert.equal(researchAp.ok, true);
    assert.equal(researchAp.httpStatus, 200);
    assert.equal(receivedCalls.length, 1);
    assert.equal(receivedCalls[0].method, 'POST');
    assert.equal(receivedCalls[0].url, `/api/v1/webhooks/${fakeSecretToken}`);
    assert.deepEqual(receivedCalls[0].body, {
      task_id: researchTask.task_id,
      agent: 'research',
      instruction: researchInstruction,
      language: 'gu',
    });

    // Verify stored SQLite task also never leaks the secret webhook token
    const savedResearch = getAutonomousTask(researchTask.task_id, uidAlpha);
    assert.ok(savedResearch);
    assert.equal(JSON.stringify(savedResearch).includes(fakeSecretToken), false);

    // 3. POST /api/tasks with agent="video" and language="gu" runs $0 video planning + Activepieces POST
    receiverMode = 'ok';
    const videoInstruction = 'વિશ્વા AI માટે 30 સેકન્ડનો ગુજરાતી પ્રમોશનલ વિડિયો બનાવો';
    const videoRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        agent: 'video',
        language: 'gu',
        instruction: videoInstruction,
        waitForCompletion: true,
      }),
    });
    assert.equal(videoRes.status, 200);
    assert.equal(videoRes.rawText.includes(fakeSecretToken), false);
    const videoTask = videoRes.body.task as AutonomousTask;
    const videoAp = videoRes.body.activepieces as ActivepiecesDispatchResult;
    assert.equal(videoTask.agent, 'video');
    assert.equal(videoTask.language, 'gu');
    assert.equal(
      videoTask.status,
      'completed',
      `Expected completed, got ${videoTask.status}: ${videoTask.error || ''} :: ${JSON.stringify(videoTask.execution_steps)}`
    );
    assert.ok(videoTask.result && videoTask.result.includes('Clip 1'));
    assert.equal(videoAp.ok, true);
    assert.equal(receivedCalls.length, 2);
    assert.deepEqual(receivedCalls[1].body, {
      task_id: videoTask.task_id,
      agent: 'video',
      instruction: videoInstruction,
      language: 'gu',
    });

    // 4. POST /api/tasks/dispatch re-dispatches an existing task_id or creates/dispatches cleanly + rejects invalid agent & cross-user access
    const dispatchExistingRes = await httpJson(baseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        task_id: videoTask.task_id,
      }),
    });
    assert.equal(dispatchExistingRes.status, 200);
    assert.equal(receivedCalls.length, 3);
    assert.deepEqual(receivedCalls[2].body, {
      task_id: videoTask.task_id,
      agent: 'video',
      instruction: videoInstruction,
      language: 'gu',
    });

    // 4b. POST /api/tasks/dispatch with testMode=true hits /test suffix to send sample data without triggering live flow
    const sampleTestRes = await httpJson(baseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        task_id: 'sample_task_gu_1',
        agent: 'video',
        instruction: 'ગુજરાતી સેમ્પલ વિડિયો પ્રોમ્પ્ટ ટેસ્ટ',
        language: 'gu',
        runTask: false,
        testMode: true,
      }),
    });
    assert.equal(sampleTestRes.status, 200);
    assert.equal(sampleTestRes.rawText.includes(fakeSecretToken), false);
    const sampleAp = sampleTestRes.body.activepieces as ActivepiecesDispatchResult;
    assert.equal(sampleAp.ok, true);
    assert.equal(sampleAp.testMode, true);
    assert.equal(receivedCalls.length, 4);
    assert.equal(receivedCalls[3].url, `/api/v1/webhooks/${fakeSecretToken}/test`);
    assert.deepEqual(receivedCalls[3].body, {
      task_id: 'sample_task_gu_1',
      agent: 'video',
      instruction: 'ગુજરાતી સેમ્પલ વિડિયો પ્રોમ્પ્ટ ટેસ્ટ',
      language: 'gu',
    });

    // Cross-user isolation on requireExistingTask
    const betaDispatchAlpha = await httpJson(baseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenBeta}` },
      body: JSON.stringify({
        task_id: videoTask.task_id,
        requireExistingTask: true,
      }),
    });
    assert.equal(betaDispatchAlpha.status, 404);

    // Invalid agent rejected with HTTP 400
    const badAgentRes = await httpJson(baseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        agent: 'nonexistent',
        instruction: 'test invalid agent',
        language: 'gu',
      }),
    });
    assert.equal(badAgentRes.status, 400);
    assert.equal(badAgentRes.body.code, 'INVALID_AGENT');

    // 5. Upstream webhook HTTP 500 degrades gracefully without breaking $0 task or leaking secret token
    receiverMode = 'error500';
    const failWebhookRes = await httpJson(baseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        agent: 'research',
        instruction: 'સોલાર ઉર્જા માટે નવી તકનીકો શોધો',
        language: 'gu',
        waitForCompletion: true,
      }),
    });
    assert.equal(failWebhookRes.status, 200);
    assert.equal(failWebhookRes.rawText.includes(fakeSecretToken), false);
    const failAp = failWebhookRes.body.activepieces as ActivepiecesDispatchResult;
    const failTask = failWebhookRes.body.task as AutonomousTask;
    assert.equal(failAp.ok, false);
    assert.equal(failAp.httpStatus, 500);
    assert.equal(failTask.status, 'completed');

    // 6. SSRF defense blocks loopback webhook when allowLoopbackForTest=false
    const ssrfBlockedRes = await httpJson(guardBaseUrl, '/api/tasks/dispatch', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        agent: 'video',
        instruction: 'Check SSRF guard cleanly',
        language: 'en',
        runTask: false,
      }),
    });
    assert.equal(ssrfBlockedRes.status, 200);
    assert.equal(ssrfBlockedRes.rawText.includes(fakeSecretToken), false);
    const ssrfAp = ssrfBlockedRes.body.activepieces as ActivepiecesDispatchResult;
    assert.equal(ssrfAp.attempted, false);
    assert.equal(ssrfAp.ok, false);

    // 7. When ACTIVEPIECES_WEBHOOK_URL is unset, status reports configured=false and $0 task still completes cleanly
    delete process.env.ACTIVEPIECES_WEBHOOK_URL;
    const unsetStatusRes = await httpJson(baseUrl, '/api/activepieces/status', {
      headers: { 'x-workspace-id': guestWs },
    });
    assert.equal(unsetStatusRes.status, 200);
    assert.equal((unsetStatusRes.body.status as { configured: boolean }).configured, false);

    const unsetDispatchRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        agent: 'video',
        language: 'gu',
        instruction: 'ઓફલાઇન $0 વિડિયો ટાસ્ક ચલાવો',
        waitForCompletion: true,
      }),
    });
    assert.equal(unsetDispatchRes.status, 200);
    const unsetTask = unsetDispatchRes.body.task as AutonomousTask;
    const unsetAp = unsetDispatchRes.body.activepieces as ActivepiecesDispatchResult;
    assert.equal(unsetTask.status, 'completed');
    assert.equal(unsetAp.configured, false);
    assert.equal(unsetAp.attempted, false);
    assert.equal(unsetAp.ok, false);

    console.log('ALL_ACTIVEPIECES_DISPATCH_TESTS_PASSED');
  } finally {
    if (prevEnvWebhook === undefined) {
      delete process.env.ACTIVEPIECES_WEBHOOK_URL;
    } else {
      process.env.ACTIVEPIECES_WEBHOOK_URL = prevEnvWebhook;
    }

    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await new Promise<void>((resolve) => prodGuardServer.close(() => resolve()));
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));

    const db = new DatabaseSync('./data/vishwa.db');
    for (const ws of [uidAlpha, uidBeta, guestWs]) {
      db.prepare('DELETE FROM task_approvals WHERE user_id = ?').run(ws);
      db.prepare('DELETE FROM autonomous_tasks WHERE user_id = ?').run(ws);
      db.prepare('DELETE FROM memories WHERE workspace_id = ?').run(ws);
    }
    db.close();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
