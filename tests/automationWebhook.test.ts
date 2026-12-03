import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import { buildAutomationJsonPayload } from '../src/server/automationWebhook.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { buildDeterministicVideoPromptPackage } from '../src/server/videoPromptGenerator.ts';
import type { VideoAutomationJsonPayload } from '../src/shared/types.ts';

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
  // 1. Unit verification: clean JSON packaging of script, scene video prompts, and SRT subtitles
  const guPack = buildDeterministicVideoPromptPackage({
    topic:
      'એક નાનકડો છોકરો સવારે જંગલમાં ચાલે છે. અચાનક એક મોર નાચે છે. બંને મિત્રો આનંદથી હસે છે.',
    language: 'gu',
    style: 'cartoon',
    aspectRatio: '9:16',
    durationPerClip: 6,
    clipCount: 3,
    targetPlatform: 'all',
  });

  assert.ok(guPack.srtSubtitles, 'VideoPromptPackage should include srtSubtitles');
  assert.ok(guPack.srtSubtitles.includes('00:00:00,000 --> 00:00:06,000'));
  assert.ok(guPack.srtSubtitles.includes('00:00:06,000 --> 00:00:12,000'));
  assert.ok(guPack.srtSubtitles.includes('00:00:12,000 --> 00:00:18,000'));

  const packaged = buildAutomationJsonPayload(guPack);
  assert.equal(packaged.schemaVersion, 'vishwa-automation-v1');
  assert.equal(packaged.brand, 'VISHWA AI');
  assert.equal(packaged.clipCount, 3);
  assert.equal(packaged.totalDurationSec, 18);
  assert.equal(packaged.script.lines.length, 3);
  assert.equal(packaged.script.lines[0].timestamp, '0:00-0:06');
  assert.ok(packaged.script.fullText.includes('[0:06-0:12]'));
  assert.equal(packaged.sceneVideoPrompts.length, 3);
  assert.ok(packaged.sceneVideoPrompts[0].platformPrompts.kling.includes('--ar 9:16'));
  assert.ok(packaged.srtSubtitles.includes('00:00:12,000 --> 00:00:18,000'));

  // 2. HTTP Integration & Mocked External Webhook Behavior Tests
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uid = `uid_auto_${stamp}`;
  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-auto') return { uid, email: 'auto@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  let mockHandler: (url: string, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
    allowLoopbackForTest: false,
    automationFetchForTest: async (input, init) => mockHandler(String(input), init),
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer token-auto' };

  // Also spin up an isolated real loopback webhook receiver + app instance with allowLoopbackForTest: true
  let receivedWebhookBody: VideoAutomationJsonPayload | null = null;
  let receivedWebhookHeader: string | string[] | undefined;
  const receiverServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      receivedWebhookHeader = req.headers['x-automation-key'];
      receivedWebhookBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) as VideoAutomationJsonPayload;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ accepted: true, jobId: 'job_live_123' }));
    });
  });
  await new Promise<void>((resolve) => receiverServer.listen(0, '127.0.0.1', resolve));
  const receiverPort = (receiverServer.address() as AddressInfo).port;

  const { httpServer: loopbackAppServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => loopbackAppServer.listen(0, '127.0.0.1', resolve));
  const loopbackAppPort = (loopbackAppServer.address() as AddressInfo).port;
  const loopbackBaseUrl = `http://127.0.0.1:${loopbackAppPort}`;

  try {
    // 2a. Empty webhookUrl -> $0 local JSON fallback ready for copy/download
    const fallbackRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        language: 'gu',
      }),
    });
    assert.equal(fallbackRes.status, 200);
    assert.equal(fallbackRes.body.ok, true);
    assert.equal(fallbackRes.body.mode, 'json_fallback');
    const fallbackPayload = fallbackRes.body.payload as VideoAutomationJsonPayload;
    assert.equal(fallbackPayload.sceneVideoPrompts.length, 3);
    assert.ok(fallbackPayload.srtSubtitles.includes('00:00:00,000 --> 00:00:06,000'));
    assert.ok(fallbackPayload.script.fullText.length > 10);

    // 2b. SSRF & Unsafe URL Blocking (default allowLoopbackForTest: false)
    for (const badUrl of [
      'http://127.0.0.1:8080/webhook',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
      'https://user:secret@example.com/hook',
    ]) {
      const ssrfRes = await httpJson(baseUrl, '/api/automation/dispatch', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          promptPackage: guPack,
          webhookUrl: badUrl,
        }),
      });
      assert.equal(ssrfRes.status, 400, `Expected SSRF/invalid rejection for ${badUrl}`);
      assert.equal(ssrfRes.body.ok, false);
    }

    // 2c. Forbidden / Header Injection Blocking
    const badHeaderRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: 'https://hooks.example.com/ingest',
        authHeaderName: 'X-Forwarded-For',
        authHeaderValue: '127.0.0.1',
      }),
    });
    assert.equal(badHeaderRes.status, 400);

    // 2d. Interactive web portal & login page detection -> clear manualActionRequired message
    const portalRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: 'https://app.runwayml.com/workspace',
        language: 'en',
      }),
    });
    assert.equal(portalRes.status, 200);
    assert.equal(portalRes.body.ok, false);
    assert.equal(portalRes.body.manualActionRequired, true);
    assert.match(String(portalRes.body.manualActionReason), /Manual browser action required/i);
    assert.ok(portalRes.body.payload, 'Payload remains available for manual JSON copy/download');

    // 2e. Remote webhook returning HTTP 401 -> manualActionRequired: true
    mockHandler = async () =>
      new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    const unauthRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: 'https://example.com/api/webhook',
        language: 'hi',
      }),
    });
    assert.equal(unauthRes.status, 200);
    assert.equal(unauthRes.body.ok, false);
    assert.equal(unauthRes.body.manualActionRequired, true);
    assert.equal(unauthRes.body.httpStatus, 401);

    // 2f. Remote webhook returning 302 redirect to OAuth login -> manualActionRequired: true
    mockHandler = async () =>
      new Response('', {
        status: 302,
        headers: { location: 'https://accounts.google.com/o/oauth2/v2/auth' },
      });
    const redirectRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: 'https://example.com/webhook',
        language: 'gu',
      }),
    });
    assert.equal(redirectRes.status, 200);
    assert.equal(redirectRes.body.ok, false);
    assert.equal(redirectRes.body.manualActionRequired, true);
    assert.equal(redirectRes.body.httpStatus, 302);

    // 2g. Remote webhook returning HTML login / CAPTCHA page -> manualActionRequired: true
    mockHandler = async () =>
      new Response(
        '<!doctype html><html><body><form><input type="password" />Sign in to continue</form></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    const htmlWallRes = await httpJson(baseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: 'https://example.com/webhook',
        language: 'en',
      }),
    });
    assert.equal(htmlWallRes.status, 200);
    assert.equal(htmlWallRes.body.ok, false);
    assert.equal(htmlWallRes.body.manualActionRequired, true);

    // 2h. Real TCP Webhook Delivery over loopback in test mode (verifies real fetch + JSON + header)
    const testHeaderToken = 'ephemeral-test-header-token-value';
    const liveDispatchRes = await httpJson(loopbackBaseUrl, '/api/automation/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        promptPackage: guPack,
        webhookUrl: `http://127.0.0.1:${receiverPort}/hook`,
        authHeaderName: 'X-Automation-Key',
        authHeaderValue: testHeaderToken,
        language: 'en',
      }),
    });
    assert.equal(liveDispatchRes.status, 200);
    assert.equal(liveDispatchRes.body.ok, true);
    assert.equal(liveDispatchRes.body.mode, 'webhook');
    assert.equal(liveDispatchRes.body.httpStatus, 200);
    assert.equal(liveDispatchRes.body.manualActionRequired, false);
    assert.ok(receivedWebhookBody !== null, 'Live HTTP webhook receiver must receive JSON payload');
    const capturedPayload = receivedWebhookBody as VideoAutomationJsonPayload;
    assert.equal(receivedWebhookHeader, testHeaderToken);
    assert.equal(capturedPayload.sceneVideoPrompts.length, 3);
    assert.ok(capturedPayload.srtSubtitles.includes('00:00:00,000 --> 00:00:06,000'));
    assert.ok(capturedPayload.script.lines.length === 3);

    // Verify usage stays $0 cost for automation dispatch
    const usageRes = await httpJson(baseUrl, '/api/models/budget', { headers });
    assert.equal(usageRes.status, 200);
    const usage = usageRes.body.usage as { estimatedCostUsdToday: number };
    assert.equal(usage.estimatedCostUsdToday, 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    await new Promise<void>((resolve, reject) =>
      loopbackAppServer.close((err) => (err ? reject(err) : resolve()))
    );
    await new Promise<void>((resolve, reject) =>
      receiverServer.close((err) => (err ? reject(err) : resolve()))
    );

    const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
    const cleanDb = new DatabaseSync(dbPath);
    try {
      cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(uid);
    } finally {
      cleanDb.close();
    }
  }

  console.log('ALL AUTOMATION WEBHOOK & JSON PACKAGING TESTS PASSED (Packaging + $0 Fallback + SSRF + Manual Login + Live POST)');
}

runTests().catch((err) => {
  console.error('AUTOMATION WEBHOOK TEST SUITE FAILED:', err);
  process.exit(1);
});
