import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { clearAllModalConfigsForTest } from '../src/server/modalVideoService.ts';
import type {
  ModalConfigStatus,
  ModalDispatchOutcome,
  VideoPromptPackage,
} from '../src/shared/types.ts';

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

async function runTests() {
  const prevModalEndpoint = process.env.MODAL_API_ENDPOINT;
  const prevModalKey = process.env.MODAL_API_KEY;
  delete process.env.MODAL_API_ENDPOINT;
  delete process.env.MODAL_API_KEY;
  clearAllModalConfigsForTest();

  const restoreEnv = () => {
    if (prevModalEndpoint === undefined) delete process.env.MODAL_API_ENDPOINT;
    else process.env.MODAL_API_ENDPOINT = prevModalEndpoint;

    if (prevModalKey === undefined) delete process.env.MODAL_API_KEY;
    else process.env.MODAL_API_KEY = prevModalKey;
  };

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uidA = `uid_modal_a_${stamp}`;
  const uidB = `uid_modal_b_${stamp}`;
  const modalSecretA = `modal-secret-token-${stamp}`;
  const modalEndpointA = `https://vishwa-demo--video-worker.modal.run/v1/render?token=hidden-${stamp}`;

  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-modal-a') return { uid: uidA, email: 'modala@example.com' };
    if (token === 'token-modal-b') return { uid: uidB, email: 'modalb@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  let mockModalHandler: (url: string, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify({ ok: true, jobId: 'modal_job_default' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
    allowLoopbackForTest: false,
    modalFetchForTest: async (input, init) => mockModalHandler(String(input), init),
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headersA = { Authorization: 'Bearer token-modal-a' };
  const headersB = { Authorization: 'Bearer token-modal-b' };

  try {
    // 1. Initial unconfigured state
    const initialA = await httpJson(baseUrl, '/api/video-prompts/modal-config', { headers: headersA });
    assert.equal(initialA.status, 200);
    const initialStatusA = initialA.body.modalStatus as ModalConfigStatus;
    assert.equal(initialStatusA.configured, false);
    assert.equal(initialStatusA.hasEndpoint, false);
    assert.equal(initialStatusA.hasApiKey, false);
    assert.equal(initialStatusA.keySource, 'none');

    // 2. Reject unsafe SSRF URLs and invalid keys
    for (const badEndpoint of [
      'http://127.0.0.1:8080/modal',
      'http://169.254.169.254/latest/meta-data',
      'javascript:alert(1)',
      'https://user:pass@vishwa.modal.run/run',
    ]) {
      const badUrlRes = await httpJson(baseUrl, '/api/video-prompts/modal-config', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ endpointUrl: badEndpoint, apiKey: modalSecretA }),
      });
      assert.equal(badUrlRes.status, 400, `Expected 400 for unsafe endpoint: ${badEndpoint}`);
      assert.equal(badUrlRes.body.ok, false);
    }

    for (const badKey of ['', 'short', 'has spaces inside', 'MY_MODAL_API_KEY']) {
      const badKeyRes = await httpJson(baseUrl, '/api/video-prompts/modal-config', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ endpointUrl: modalEndpointA, apiKey: badKey }),
      });
      assert.equal(badKeyRes.status, 400, `Expected 400 for invalid key: "${badKey}"`);
    }

    // 3. No Modal key/endpoint configured (Workspace B) -> $0 prompt/JSON/SRT fallback stays active
    const fallbackNoKeyRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({
        topic: 'એક નાનકડો છોકરો સવારે જંગલમાં ચાલે છે અને મોર નાચે છે.',
        language: 'gu',
        style: 'cartoon',
        aspectRatio: '9:16',
        durationPerClip: 5,
        clipCount: 3,
        targetPlatform: 'all',
        preferLlm: false,
        useModal: true,
      }),
    });
    assert.equal(fallbackNoKeyRes.status, 200);
    const pkgNoKey = fallbackNoKeyRes.body.promptPackage as VideoPromptPackage;
    assert.equal(pkgNoKey.clips.length, 3);
    assert.ok(pkgNoKey.srtSubtitles && pkgNoKey.srtSubtitles.includes('00:00:00,000 --> 00:00:05,000'));
    assert.equal(pkgNoKey.routeKind, 'local');
    assert.equal(pkgNoKey.fallbackUsed, true);
    assert.ok(pkgNoKey.modalOutcome);
    assert.equal(pkgNoKey.modalOutcome.attempted, false);
    assert.equal(pkgNoKey.modalOutcome.ok, false);
    assert.equal(pkgNoKey.modalOutcome.fallbackUsed, true);

    // 4. Save valid Modal endpoint + key for Workspace A (never echoes key or secret query params)
    const saveResA = await httpJson(baseUrl, '/api/video-prompts/modal-config', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ endpointUrl: modalEndpointA, apiKey: modalSecretA }),
    });
    assert.equal(saveResA.status, 200);
    assert.equal(saveResA.body.ok, true);
    assert.equal(saveResA.rawText.includes(modalSecretA), false, 'Raw Modal API key must never leak');
    assert.equal(
      saveResA.rawText.includes(`hidden-${stamp}`),
      false,
      'Endpoint query token must not be echoed in status response'
    );
    const savedStatusA = saveResA.body.modalStatus as ModalConfigStatus;
    assert.equal(savedStatusA.configured, true);
    assert.equal(savedStatusA.endpointHost, 'vishwa-demo--video-worker.modal.run');
    assert.equal(savedStatusA.keySource, 'session');

    // Workspace B remains unaffected
    const statusB = await httpJson(baseUrl, '/api/video-prompts/modal-config', { headers: headersB });
    assert.equal((statusB.body.modalStatus as ModalConfigStatus).configured, false);

    // 5. Modal quota exceeded (HTTP 429) -> $0 prompt/JSON/SRT fallback remains complete
    mockModalHandler = async () =>
      new Response(JSON.stringify({ error: 'Modal GPU quota exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });

    const quotaFallbackRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        topic: 'A glowing peacock dances in a monsoon village courtyard.',
        language: 'en',
        style: '3d',
        aspectRatio: '16:9',
        durationPerClip: 6,
        clipCount: 3,
        targetPlatform: 'all',
        preferLlm: false,
        useModal: true,
      }),
    });
    assert.equal(quotaFallbackRes.status, 200);
    const pkgQuota = quotaFallbackRes.body.promptPackage as VideoPromptPackage;
    assert.equal(pkgQuota.clips.length, 3);
    assert.ok(pkgQuota.clips[0].platformPrompts.kling.includes('--ar 16:9'));
    assert.ok(pkgQuota.srtSubtitles && pkgQuota.srtSubtitles.includes('00:00:06,000 --> 00:00:12,000'));
    assert.equal(pkgQuota.fallbackUsed, true);
    assert.equal(pkgQuota.modalOutcome?.attempted, true);
    assert.equal(pkgQuota.modalOutcome?.ok, false);
    assert.equal(pkgQuota.modalOutcome?.httpStatus, 429);
    assert.equal(pkgQuota.modalOutcome?.fallbackUsed, true);

    // 6. Modal server/network error on /api/video-prompts/modal-run -> clean fallback response
    mockModalHandler = async () => {
      throw new Error('Upstream Modal timeout');
    };
    const modalRunErrRes = await httpJson(baseUrl, '/api/video-prompts/modal-run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        promptPackage: pkgQuota,
        language: 'gu',
      }),
    });
    assert.equal(modalRunErrRes.status, 200);
    assert.equal(modalRunErrRes.body.fallbackReady, true);
    const errOutcome = modalRunErrRes.body.modalOutcome as ModalDispatchOutcome;
    assert.equal(errOutcome.ok, false);
    assert.equal(errOutcome.fallbackUsed, true);
    assert.ok(errOutcome.message.includes('$0'));

    // 7. Modal API success -> sends Bearer token + clean JSON payload; strips unsafe javascript: videoUrl
    let capturedAuthHeader = '';
    let capturedPayload: Record<string, unknown> = {};
    mockModalHandler = async (_url, init) => {
      capturedAuthHeader = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      capturedPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          jobId: 'modal_job_9988',
          status: 'queued',
          videoUrl: 'https://cdn.modal.run/outputs/demo_clip.mp4',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const modalOkRes = await httpJson(baseUrl, '/api/video-prompts/modal-run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        promptPackage: pkgQuota,
        language: 'en',
      }),
    });
    assert.equal(modalOkRes.status, 200);
    assert.equal(capturedAuthHeader, `Bearer ${modalSecretA}`);
    assert.equal(capturedPayload.brand, 'VISHWA AI');
    assert.ok(
      typeof (capturedPayload.automationPayload as { srtSubtitles?: string })?.srtSubtitles === 'string'
    );
    const okOutcome = modalOkRes.body.modalOutcome as ModalDispatchOutcome;
    assert.equal(okOutcome.ok, true);
    assert.equal(okOutcome.fallbackUsed, false);
    assert.equal(okOutcome.jobId, 'modal_job_9988');
    assert.equal(okOutcome.videoUrl, 'https://cdn.modal.run/outputs/demo_clip.mp4');
    assert.equal(modalOkRes.rawText.includes(modalSecretA), false);

    // Unsafe videoUrl protocol returned by upstream must be dropped
    mockModalHandler = async () =>
      new Response(
        JSON.stringify({
          jobId: 'modal_job_xss',
          videoUrl: 'javascript:alert(document.cookie)',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const xssUrlRes = await httpJson(baseUrl, '/api/video-prompts/modal-run', {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ promptPackage: pkgQuota, language: 'en' }),
    });
    assert.equal((xssUrlRes.body.modalOutcome as ModalDispatchOutcome).videoUrl, undefined);

    // 8. Clear Modal config -> reverts to $0 fallback cleanly
    const delResA = await httpJson(baseUrl, '/api/video-prompts/modal-config', {
      method: 'DELETE',
      headers: headersA,
    });
    assert.equal(delResA.status, 200);
    assert.equal((delResA.body.modalStatus as ModalConfigStatus).configured, false);
    assert.equal((delResA.body.modalStatus as ModalConfigStatus).keySource, 'none');

    console.log('ALL MODAL VIDEO STUDIO & $0 FALLBACK TESTS PASSED');
  } finally {
    clearAllModalConfigsForTest();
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
        cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(id);
      }
    } finally {
      cleanDb.close();
    }
  }
}

runTests().catch((err) => {
  console.error('MODAL VIDEO STUDIO TEST SUITE FAILED:', err);
  process.exit(1);
});
