import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import {
  VISION_FALLBACK_MODEL,
  VISION_PRIMARY_MODEL,
  VISION_USER_AGENT_HEADER,
  getVisionClientConfigSummary,
  getVisionHealthStatus,
  setVisionGenerateOverrideForTest,
  testGeminiVisionConnection,
} from '../src/server/actionAgent.ts';
import { isPlaceholderApiKey, recordProviderSuccess } from '../src/server/modelRouter.ts';
import type { VisionHealthStatus, VisionProbeResult } from '../src/shared/types.ts';

async function httpJson<T = Record<string, unknown>>(
  baseUrl: string,
  workspaceId: string,
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-workspace-id': workspaceId,
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

async function runTests() {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const workspaceId = `ws_vision_health_${Date.now()}`;

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Placeholder key validation
    assert.equal(isPlaceholderApiKey(undefined), true);
    assert.equal(isPlaceholderApiKey(''), true);
    assert.equal(isPlaceholderApiKey('short'), true);
    assert.equal(isPlaceholderApiKey('MY_GEMINI_API_KEY'), true);
    assert.equal(isPlaceholderApiKey('YOUR_GEMINI_API_KEY'), true);
    assert.equal(isPlaceholderApiKey('PLACEHOLDER_KEY'), true);
    assert.equal(isPlaceholderApiKey('AIzaSyFakeTestKeyForUnitValidation12345'), false);

    // 2. Unconfigured server environment checks (real honest status + no leaked secret)
    delete process.env.GEMINI_API_KEY;
    setVisionGenerateOverrideForTest(null);

    const unconfiguredSummary = getVisionClientConfigSummary();
    assert.equal(unconfiguredSummary.configured, false);
    assert.equal(unconfiguredSummary.keySource, 'none');
    assert.equal(unconfiguredSummary.userAgentHeader, VISION_USER_AGENT_HEADER);
    assert.equal(unconfiguredSummary.primaryModel, VISION_PRIMARY_MODEL);
    assert.equal(unconfiguredSummary.fallbackModel, VISION_FALLBACK_MODEL);

    const visionHealthRes = await httpJson<VisionHealthStatus>(
      baseUrl,
      workspaceId,
      '/api/vision/health'
    );
    assert.equal(visionHealthRes.status, 200);
    assert.equal(visionHealthRes.body.ok, true);
    assert.equal(visionHealthRes.body.configured, false);
    assert.equal(visionHealthRes.body.visionReady, false);
    assert.equal(visionHealthRes.body.status, 'unconfigured');
    assert.equal(visionHealthRes.body.secretExposed, false);
    assert.equal(visionHealthRes.body.platformSecretSupport.envVarName, 'GEMINI_API_KEY');
    assert.ok(visionHealthRes.body.platformSecretSupport.manualSetupSteps.length >= 2);

    const sysHealthRes = await httpJson<{ ok: boolean; vision: VisionHealthStatus }>(
      baseUrl,
      workspaceId,
      '/api/health'
    );
    assert.equal(sysHealthRes.status, 200);
    assert.equal(sysHealthRes.body.vision.configured, false);
    assert.equal(sysHealthRes.body.vision.secretExposed, false);

    const unconfiguredProbeRes = await httpJson<VisionProbeResult>(
      baseUrl,
      workspaceId,
      '/api/vision/test',
      { method: 'POST', body: JSON.stringify({}) }
    );
    assert.equal(unconfiguredProbeRes.status, 503);
    assert.equal(unconfiguredProbeRes.body.ok, false);
    assert.equal(unconfiguredProbeRes.body.configured, false);
    assert.equal(unconfiguredProbeRes.body.attempted, false);
    assert.equal(unconfiguredProbeRes.body.succeeded, false);
    assert.equal(unconfiguredProbeRes.body.code, 'API_KEY_MISSING');
    assert.equal(unconfiguredProbeRes.body.secretExposed, false);

    // 3. Oversized screenshot payload validation
    const hugeRes = await httpJson<{ ok: boolean; code?: string; secretExposed?: boolean }>(
      baseUrl,
      workspaceId,
      '/api/vision/test',
      {
        method: 'POST',
        body: JSON.stringify({
          screenshotBase64: 'A'.repeat(760_000),
          mimeType: 'image/png',
        }),
      }
    );
    assert.equal(hugeRes.status, 400);
    assert.equal(hugeRes.body.ok, false);
    assert.equal(hugeRes.body.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(hugeRes.body.secretExposed, false);

    // 4. Configured key summary (never exposed in serialized JSON)
    process.env.GEMINI_API_KEY = 'AIzaSyFakeServerOnlySecretValue987654321';
    const configuredSummary = getVisionClientConfigSummary();
    assert.equal(configuredSummary.configured, true);
    assert.equal(configuredSummary.keySource, 'process.env.GEMINI_API_KEY');

    // 5. Real PNG inlineData submission probe via controlled Vision SDK override
    const seenModels: string[] = [];
    let sawInlinePng = false;
    setVisionGenerateOverrideForTest(async (req) => {
      seenModels.push(String(req.model));
      const contents = req.contents as Array<{ parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> }>;
      const inlinePart = contents?.[0]?.parts?.find((p) => Boolean(p.inlineData));
      if (inlinePart?.inlineData?.mimeType === 'image/png' && (inlinePart.inlineData.data?.length ?? 0) > 10) {
        sawInlinePng = true;
      }
      return {
        text: JSON.stringify({
          readable: true,
          summary: 'Verified PNG screenshot readability from Gemini Vision probe.',
        }),
      } as never;
    });

    const probePassRes = await httpJson<VisionProbeResult & { visionHealth: VisionHealthStatus }>(
      baseUrl,
      workspaceId,
      '/api/vision/test',
      { method: 'POST', body: JSON.stringify({}) }
    );
    assert.equal(probePassRes.status, 200);
    assert.equal(probePassRes.body.ok, true);
    assert.equal(probePassRes.body.configured, true);
    assert.equal(probePassRes.body.attempted, true);
    assert.equal(probePassRes.body.succeeded, true);
    assert.equal(probePassRes.body.model, VISION_PRIMARY_MODEL);
    assert.equal(probePassRes.body.secretExposed, false);
    assert.equal(sawInlinePng, true);
    assert.equal(probePassRes.body.visionHealth.visionReady, true);
    assert.equal(probePassRes.body.visionHealth.status, 'available');
    assert.equal(JSON.stringify(probePassRes.body).includes('AIzaSyFakeServerOnlySecretValue'), false);

    // 6. Rate limit (429) on primary model falls back cleanly to VISION_FALLBACK_MODEL + redacts leaked key text
    seenModels.length = 0;
    setVisionGenerateOverrideForTest(async (req) => {
      seenModels.push(String(req.model));
      if (seenModels.length === 1) {
        throw Object.assign(
          new Error('429 RESOURCE_EXHAUSTED with leaked key AIzaSySecretShouldNeverLeak99999'),
          { status: 429 }
        );
      }
      return {
        text: JSON.stringify({
          readable: true,
          summary: 'Fallback Vision model succeeded cleanly.',
        }),
      } as never;
    });

    const fallbackProbe = await testGeminiVisionConnection({ timeoutMs: 5_000 });
    assert.equal(fallbackProbe.ok, true);
    assert.equal(fallbackProbe.model, VISION_FALLBACK_MODEL);
    assert.deepEqual(seenModels, [VISION_PRIMARY_MODEL, VISION_FALLBACK_MODEL]);

    // 7. Error key-redaction check when both primary & fallback fail with leaked key in error string
    setVisionGenerateOverrideForTest(async () => {
      throw Object.assign(
        new Error('Quota exceeded at https://generativelanguage.googleapis.com?key=AIzaSySecret1234567890'),
        { status: 429 }
      );
    });
    const failedProbe = await testGeminiVisionConnection({ timeoutMs: 5_000 });
    assert.equal(failedProbe.ok, false);
    assert.equal(failedProbe.code, 'GEMINI_RATE_LIMIT');
    assert.equal((failedProbe.error || '').includes('AIzaSySecret'), false);
    assert.equal(failedProbe.secretExposed, false);

    // 8. 401 Auth Error does NOT retry fallback model & updates health status honestly
    seenModels.length = 0;
    setVisionGenerateOverrideForTest(async (req) => {
      seenModels.push(String(req.model));
      throw Object.assign(new Error('API_KEY_INVALID for caller AIzaSyInvalid99999'), { status: 401 });
    });
    const authFailProbe = await testGeminiVisionConnection({ timeoutMs: 5_000 });
    assert.equal(authFailProbe.ok, false);
    assert.equal(authFailProbe.code, 'GEMINI_AUTH_ERROR');
    assert.equal(authFailProbe.httpStatus, 401);
    assert.deepEqual(seenModels, [VISION_PRIMARY_MODEL]);
    assert.equal((authFailProbe.error || '').includes('AIzaSyInvalid'), false);

    const statusAfterAuthFail = getVisionHealthStatus(authFailProbe, workspaceId);
    assert.equal(statusAfterAuthFail.status, 'failed');
    assert.equal(statusAfterAuthFail.visionReady, false);

    // Clear provider failure state before exiting so shared in-process state isn't left dirty
    recordProviderSuccess('gemini', 5);

    console.log(
      JSON.stringify(
        {
          suite: 'visionHealthAndConfig.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          verifiedChecks: [
            'placeholder_key_rejection',
            'unconfigured_honest_health_status',
            'payload_size_guard',
            'png_inlineData_probe',
            'primary_to_fallback_retry',
            'secret_redaction_on_errors',
            'non_retryable_401_classification',
          ],
        },
        null,
        2
      )
    );
  } finally {
    setVisionGenerateOverrideForTest(null);
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('visionHealthAndConfig.test.ts FAILED:', err);
    process.exit(1);
  });
