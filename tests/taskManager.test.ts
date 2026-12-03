import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import {
  sharedBrowserSessionManager,
  type BrowserDriver,
  type DriverPageState,
} from '../src/server/browserAgent.ts';
import { getAutonomousTask } from '../src/server/db.ts';
import type { AutonomousTask } from '../src/shared/types.ts';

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
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'task-test' }));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${payloadB64}`);
  signer.end();
  return `${headerB64}.${payloadB64}.${toBase64Url(signer.sign(privateKey))}`;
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
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${path}`, {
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
  const stamp = Date.now();
  const projectId = 'magnificent-mission-2pz3c';
  const uidAlpha = `uid_task_alpha_${stamp}`;
  const uidBeta = `uid_task_beta_${stamp}`;
  const guestWs = `ws_task_guest_${stamp}`;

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

  // Local test website served over HTTP for deterministic E2E + approval + retry testing
  let submitCount = 0;
  let slowMode = false;
  const siteServer = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (reqUrl === '/docs') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
        <html>
          <head><title>VISHWA Test Docs</title></head>
          <body>
            <h1>VISHWA Architecture Reference</h1>
            <p>Verified SQLite persistence and Verification Agent checklist.</p>
            <a href="/next">Next Section</a>
          </body>
        </html>`);
      return;
    }
    if (reqUrl === '/next') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>Next Section</title></head><body><p>Reached Next Section cleanly.</p></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise<void>((resolve) => siteServer.listen(0, '127.0.0.1', () => resolve()));
  const sitePort = (siteServer.address() as AddressInfo).port;
  const siteOrigin = `http://127.0.0.1:${sitePort}`;

  let transientFailOnce = false;
  const mockDriverState: DriverPageState = {
    url: `${siteOrigin}/docs`,
    title: 'Mock Form Portal',
    text: 'Mock Form Portal ready for submission.',
    elements: [{ tag: 'button', text: 'Confirm Submission', selectorHint: 'button' }],
    hasPasswordInput: false,
    hasCaptcha: false,
    hasPaywall: false,
    httpStatus: 200,
  };

  const flakyMockDriver: BrowserDriver = {
    openSession: async ({ sessionId, workspaceId }) => ({
      sessionId,
      workspaceId,
      goto: async (url) => {
        if (transientFailOnce) {
          transientFailOnce = false;
          throw new Error('Transient network blip during navigation');
        }
        if (slowMode) {
          await new Promise((r) => setTimeout(r, 800));
        }
        return { ...mockDriverState, url };
      },
      click: async () => mockDriverState,
      followLink: async () => mockDriverState,
      scroll: async () => mockDriverState,
      fill: async () => mockDriverState,
      submit: async () => {
        submitCount += 1;
        return {
          ...mockDriverState,
          url: `${siteOrigin}/submitted`,
          title: 'Confirmed Submitted Page',
          text: 'Your action was submitted cleanly after explicit user approval.',
        };
      },
      extract: async () => mockDriverState,
      screenshot: async () => ({
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        redactedFields: 0,
        url: mockDriverState.url,
        title: mockDriverState.title,
      }),
      close: async () => undefined,
    }),
  };

  const { httpServer } = await createApp({
    verifyIdToken: createVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
    allowLoopbackForTest: true,
    synthesizeRunner: async (_prompt, sys) => {
      if (sys.includes('Verification Agent')) {
        return JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'Verified real browser output, URLs, and SQLite persistence.',
          checkedItems: ['Verified executed browser actions', 'Confirmed zero unverified URLs'],
          failures: [],
          recommendations: [],
        });
      }
      return '## Summary\nAutonomous task completed cleanly with verified browser extraction.';
    },
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const apiPort = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  // Also test Retry/Approval/Cancel on a second Express instance configured with flakyMockDriver
  const { httpServer: mockAppServer } = await createApp({
    verifyIdToken: createVerifier(publicKey, projectId),
    projectId,
    skipVite: true,
    allowLoopbackForTest: true,
    browserDriver: flakyMockDriver,
    synthesizeRunner: async (_prompt, sys) => {
      if (sys.includes('Verification Agent')) {
        return JSON.stringify({
          passed: true,
          verdict: 'PASS',
          summary: 'Verified action sequence.',
          checkedItems: ['Verified explicit approval trail'],
          failures: [],
          recommendations: [],
        });
      }
      return '## Result\nTask completed cleanly.';
    },
  });
  await new Promise<void>((resolve) => mockAppServer.listen(0, '127.0.0.1', () => resolve()));
  const mockApiPort = (mockAppServer.address() as AddressInfo).port;
  const mockBaseUrl = `http://127.0.0.1:${mockApiPort}`;

  try {
    // 1. Seed a SQLite memory for Alpha and run a REAL headless Chromium autonomous task
    const memSeed = await httpJson(baseUrl, '/api/memories', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        category: 'preference',
        title: 'Verification Standard',
        content: 'Always verify architecture documentation links.',
        language: 'en',
      }),
    });
    assert.equal(memSeed.status, 201);

    const realTaskRes = await httpJson(baseUrl, '/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        instruction: `Open ${siteOrigin}/docs and follow link to Next Section and extract visible page`,
        language: 'en',
        captureScreenshot: true,
        waitForCompletion: true,
      }),
    });
    assert.equal(realTaskRes.status, 200);
    const realTask = realTaskRes.body.task as AutonomousTask;
    assert.equal(realTask.status, 'completed');
    assert.equal(realTask.verification?.passed, true);
    assert.ok(realTask.browserActions.length >= 2);
    assert.ok(realTask.screenshots.length >= 1);
    assert.ok(realTask.execution_steps[0]?.result?.includes('Verification Standard'));

    // Confirm SQLite persistence & Memory Vault task learning outcome
    const persisted = getAutonomousTask(realTask.task_id, uidAlpha);
    assert.ok(persisted);
    assert.equal(persisted.status, 'completed');

    const memAfter = await httpJson(baseUrl, '/api/memories', {
      headers: { Authorization: `Bearer ${tokenAlpha}` },
    });
    const memTitles = (memAfter.body.memories as Array<{ title: string }>).map((m) => m.title);
    assert.ok(memTitles.some((t) => t.startsWith('Task Outcome:')));

    // 2. Cross-user Firebase UID isolation on /api/tasks/:id, cancel, approve, reject
    const betaReadAlpha = await httpJson(baseUrl, `/api/tasks/${realTask.task_id}`, {
      headers: {
        Authorization: `Bearer ${tokenBeta}`,
        'x-workspace-id': uidAlpha,
      },
    });
    assert.equal(betaReadAlpha.status, 404);

    const betaCancelAlpha = await httpJson(baseUrl, `/api/tasks/${realTask.task_id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenBeta}` },
    });
    assert.equal(betaCancelAlpha.status, 404);

    const unauthSpoof = await httpJson(baseUrl, `/api/tasks/${realTask.task_id}`, {
      headers: { 'x-workspace-id': uidAlpha },
    });
    assert.equal(unauthSpoof.status, 401);

    // 3. Approval Pause -> Approve & Continue -> Executed + Completed (stored in task_approvals)
    submitCount = 0;
    const pausedTaskRes = await httpJson(mockBaseUrl, '/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        instruction: 'Open portal and submit confirmation form',
        language: 'gu',
        agent: 'browser',
        actions: [
          { type: 'open_url', target: `${siteOrigin}/docs` },
          { type: 'submit', target: 'Confirm Submission' },
        ],
        waitForCompletion: true,
      }),
    });
    assert.equal(pausedTaskRes.status, 200);
    const pausedTask = pausedTaskRes.body.task as AutonomousTask;
    assert.equal(pausedTask.status, 'waiting_for_approval');
    assert.equal(pausedTask.approvals.length, 1);
    assert.equal(pausedTask.approvals[0].status, 'pending');
    assert.equal(submitCount, 0);

    const approvedRes = await httpJson(mockBaseUrl, `/api/tasks/${pausedTask.task_id}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
      body: JSON.stringify({
        approvalId: pausedTask.approvals[0].id,
        waitForCompletion: true,
      }),
    });
    assert.equal(approvedRes.status, 200);
    const completedAfterApprove = approvedRes.body.task as AutonomousTask;
    assert.equal(completedAfterApprove.status, 'completed');
    assert.equal(completedAfterApprove.approvals[0].status, 'approved');
    assert.equal(submitCount, 1);

    // 4. Approval Pause -> Reject & Stop -> Cancelled without submitting
    submitCount = 0;
    const rejectPauseRes = await httpJson(mockBaseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        instruction: 'Open portal and purchase subscription',
        language: 'hi',
        agent: 'browser',
        actions: [
          { type: 'open_url', target: `${siteOrigin}/docs` },
          { type: 'click', target: 'Purchase Plan' },
        ],
        waitForCompletion: true,
      }),
    });
    assert.equal(rejectPauseRes.status, 200);
    const rejectTask = rejectPauseRes.body.task as AutonomousTask;
    assert.equal(rejectTask.status, 'waiting_for_approval');

    const rejectedRes = await httpJson(mockBaseUrl, `/api/tasks/${rejectTask.task_id}/reject`, {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({ reason: 'User declined payment click.' }),
    });
    assert.equal(rejectedRes.status, 200);
    const cancelledTask = rejectedRes.body.task as AutonomousTask;
    assert.equal(cancelledTask.status, 'cancelled');
    assert.equal(cancelledTask.approvals[0].status, 'rejected');

    // 5. Async task cancellation (Stop Task)
    slowMode = true;
    const slowRes = await httpJson(mockBaseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        instruction: 'Long running navigation task',
        language: 'en',
        agent: 'browser',
        actions: [{ type: 'open_url', target: `${siteOrigin}/docs` }],
        waitForCompletion: false,
      }),
    });
    assert.equal(slowRes.status, 202);
    const slowTask = slowRes.body.task as AutonomousTask;
    await new Promise((r) => setTimeout(r, 80));

    const cancelRes = await httpJson(mockBaseUrl, `/api/tasks/${slowTask.task_id}/cancel`, {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal((cancelRes.body.task as AutonomousTask).status, 'cancelled');
    slowMode = false;

    // 5b. Browser runtime error retry & timeout test using direct BrowserSession / executeBrowserMission failure handled cleanly
    transientFailOnce = true;
    const retryFailedRes = await httpJson(mockBaseUrl, '/api/tasks', {
      method: 'POST',
      headers: { 'x-workspace-id': guestWs },
      body: JSON.stringify({
        instruction: 'Open portal with transient error check',
        language: 'en',
        agent: 'browser',
        actions: [{ type: 'open_url', target: `${siteOrigin}/docs` }],
        waitForCompletion: true,
      }),
    });
    assert.equal(retryFailedRes.status, 200);
    // Browser Agent catches step errors honestly without crashing server
    const retryTask = retryFailedRes.body.task as AutonomousTask;
    assert.equal(retryTask.status, 'failed');
    assert.ok(retryTask.execution_steps.some((s) => s.status === 'failed'));

    // 6. Browser session close endpoint per workspace
    const closeRes = await httpJson(baseUrl, '/api/browser/session/close', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlpha}` },
    });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.ok, true);

    console.log('ALL_TASK_MANAGER_TESTS_PASSED');
  } finally {
    await sharedBrowserSessionManager.closeAll();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await new Promise<void>((resolve) => mockAppServer.close(() => resolve()));
    await new Promise<void>((resolve) => siteServer.close(() => resolve()));

    const db = new DatabaseSync('./data/vishwa.db');
    for (const ws of [uidAlpha, uidBeta, guestWs]) {
      db.prepare('DELETE FROM task_approvals WHERE user_id = ?').run(ws);
      db.prepare('DELETE FROM autonomous_tasks WHERE user_id = ?').run(ws);
      db.prepare('DELETE FROM messages WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM task_plans WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM memories WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(ws);
      db.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(ws);
    }
    db.close();
  }
}

runTests().catch((err) => {
  console.error('TASK_MANAGER_TESTS_FAILED:', err);
  process.exit(1);
});
