import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { createApp } from '../server.ts';
import {
  VISION_FALLBACK_MODEL,
  VISION_PRIMARY_MODEL,
  setVisionGenerateOverrideForTest,
} from '../src/server/actionAgent.ts';
import { findChromiumExecutable } from '../src/server/browserAgent.ts';
import { ALL_SPECIALIST_AGENTS } from '../src/server/evolutionEngine.ts';
import { recordProviderSuccess } from '../src/server/modelRouter.ts';
import type { VisionImageAnalysisResult } from '../src/shared/types.ts';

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

async function createRealColorfulScenePngBase64(): Promise<{ base64: string; bytes: number }> {
  const executablePath = findChromiumExecutable();
  assert.ok(executablePath, 'Chromium executable must be installed to render a real PNG image');
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;background:linear-gradient(135deg,#0f172a,#0e7490);color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
          <div style="background:#020617cc;border:2px solid #22d3ee;border-radius:16px;padding:24px;width:460px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:20px;font-weight:700;color:#38bdf8;">ZENVORA SOLAR HUB</span>
              <span style="background:#10b981;color:#022c22;padding:4px 10px;border-radius:8px;font-weight:700;">ONLINE 94%</span>
            </div>
            <div style="margin-top:16px;display:flex;gap:12px;align-items:flex-end;height:80px;">
              <div style="width:48px;height:40px;background:#f59e0b;border-radius:6px;"></div>
              <div style="width:48px;height:68px;background:#22d3ee;border-radius:6px;"></div>
              <div style="width:48px;height:55px;background:#10b981;border-radius:6px;"></div>
              <div style="margin-left:auto;text-align:right;">
                <div style="font-size:28px;font-weight:700;color:#fde047;">4.8 kW</div>
                <div style="font-size:13px;color:#cbd5e1;">Battery Output Active</div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `);
    const buf = await page.screenshot({ type: 'png' });
    return { base64: buf.toString('base64'), bytes: buf.byteLength };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function runTests() {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const workspaceId = `ws_vision_upload_${Date.now()}`;
  const realImage = await createRealColorfulScenePngBase64();
  assert.ok(realImage.bytes > 2000, 'Rendered test image must be a real multi-kilobyte PNG');

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 0. Preserve all 21 specialist agents + Master Brain wiring
    assert.equal(ALL_SPECIALIST_AGENTS.length, 21, 'Must preserve all 21 specialist agents');

    // 1. Validation & Error Guards
    delete process.env.GEMINI_API_KEY;
    setVisionGenerateOverrideForTest(null);

    const missingImageRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      { method: 'POST', body: JSON.stringify({}) }
    );
    assert.equal(missingImageRes.status, 400);
    assert.equal(missingImageRes.body.ok, false);
    assert.equal(missingImageRes.body.code, 'INVALID_IMAGE');
    assert.equal(missingImageRes.body.secretExposed, false);

    const badMimeRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: realImage.base64,
          mimeType: 'image/gif',
          fileName: 'test.gif',
        }),
      }
    );
    assert.equal(badMimeRes.status, 400);
    assert.equal(badMimeRes.body.code, 'UNSUPPORTED_IMAGE_FORMAT');
    assert.equal(badMimeRes.body.secretExposed, false);

    const corruptBinaryRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: Buffer.from('THIS_IS_NOT_A_REAL_PNG_FILE_HEADER_123456').toString('base64'),
          mimeType: 'image/png',
          fileName: 'fake.png',
        }),
      }
    );
    assert.equal(corruptBinaryRes.status, 400);
    assert.equal(corruptBinaryRes.body.code, 'INVALID_IMAGE');
    assert.equal(corruptBinaryRes.body.secretExposed, false);

    const oversizedRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: 'A'.repeat(2_250_000),
          mimeType: 'image/png',
        }),
      }
    );
    assert.equal(oversizedRes.status, 400);
    assert.equal(oversizedRes.body.code, 'PAYLOAD_TOO_LARGE');

    // 2. Honest API_KEY_MISSING failure when unconfigured
    const unconfiguredRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${realImage.base64}`,
          mimeType: 'image/png',
          fileName: 'solar-hub.png',
        }),
      }
    );
    assert.equal(unconfiguredRes.status, 503);
    assert.equal(unconfiguredRes.body.ok, false);
    assert.equal(unconfiguredRes.body.configured, false);
    assert.equal(unconfiguredRes.body.code, 'API_KEY_MISSING');
    assert.equal(unconfiguredRes.body.secretExposed, false);

    // 3. Real image submission + Gujarati, Hindi, English multilingual output + secret protection
    process.env.GEMINI_API_KEY = 'AIzaSyFakeUploadTestSecretValue1234567890';
    let seenMime = '';
    let seenBytes = 0;
    let seenPrompt = '';
    setVisionGenerateOverrideForTest(async (req) => {
      const contents = req.contents as Array<{
        parts?: Array<{ inlineData?: { mimeType?: string; data?: string }; text?: string }>;
      }>;
      const inlinePart = contents?.[0]?.parts?.find((p) => Boolean(p.inlineData));
      const textPart = contents?.[0]?.parts?.find((p) => typeof p.text === 'string');
      seenMime = inlinePart?.inlineData?.mimeType || '';
      seenBytes = Buffer.from(inlinePart?.inlineData?.data || '', 'base64').byteLength;
      seenPrompt = textPart?.text || '';

      return {
        text: JSON.stringify({
          gujarati:
            'આ ચિત્રમાં "ZENVORA SOLAR HUB" ડેશબોર્ડ કાર્ડ દેખાય છે, જેમાં લીલા રંગનો "ONLINE 94%" બેજ, ત્રણ રંગીન બાર ચાર્ટ સ્તંભ અને "4.8 kW Battery Output Active" માહિતી દર્શાવેલી છે.',
          hindi:
            'इस छवि में "ZENVORA SOLAR HUB" डैशबोर्ड कार्ड दिखाई देता है, जिसमें हरे रंग का "ONLINE 94%" बैज, तीन रंगीन बार चार्ट स्तंभ और "4.8 kW Battery Output Active" विवरण दिख रहा है।',
          english:
            'The uploaded image shows a dark "ZENVORA SOLAR HUB" dashboard card with an emerald "ONLINE 94%" status badge, three colored bar chart columns, and a "4.8 kW Battery Output Active" readout.',
          detectedElements: ['dashboard card', 'emerald status badge', 'three-column bar chart'],
          visibleText: 'ZENVORA SOLAR HUB ONLINE 94% 4.8 kW Battery Output Active',
        }),
        usageMetadata: { promptTokenCount: 310, candidatesTokenCount: 145 },
      } as never;
    });

    const successRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${realImage.base64}`,
          mimeType: 'image/png',
          fileName: 'solar-hub.png',
          prompt: 'Identify dashboard status and battery output.',
        }),
      }
    );

    assert.equal(successRes.status, 200);
    assert.equal(successRes.body.ok, true);
    assert.equal(successRes.body.configured, true);
    assert.equal(successRes.body.attempted, true);
    assert.equal(successRes.body.succeeded, true);
    assert.equal(successRes.body.model, VISION_PRIMARY_MODEL);
    assert.equal(successRes.body.retriesAttempted, 0);
    assert.equal(successRes.body.secretExposed, false);
    assert.equal(seenMime, 'image/png');
    assert.equal(seenBytes, realImage.bytes);
    assert.ok(seenPrompt.includes('Identify dashboard status and battery output.'));
    assert.ok(/[\u0A80-\u0AFF]/.test(successRes.body.descriptions?.gujarati || ''), 'Gujarati script required');
    assert.ok(/[\u0900-\u097F]/.test(successRes.body.descriptions?.hindi || ''), 'Hindi script required');
    assert.ok((successRes.body.descriptions?.english || '').length > 20, 'English description required');
    assert.equal(
      JSON.stringify(successRes.body).includes('AIzaSyFakeUploadTestSecretValue'),
      false,
      'API key must never appear in response'
    );

    // 4. Primary 429 triggers bounded fallback retry to VISION_FALLBACK_MODEL (retriesAttempted = 1)
    const attemptedModels: string[] = [];
    setVisionGenerateOverrideForTest(async (req) => {
      attemptedModels.push(String(req.model));
      if (attemptedModels.length === 1) {
        throw Object.assign(
          new Error('429 RESOURCE_EXHAUSTED with leaked key AIzaSySecretShouldBeRedacted888'),
          { status: 429 }
        );
      }
      return {
        text: JSON.stringify({
          gujarati: 'સોલર હબ ડેશબોર્ડ સફળતાપૂર્વક તપાસાયું.',
          hindi: 'सोलर हब डैशबोर्ड सफलतापूर्वक विश्लेषित हुआ।',
          english: 'Solar Hub dashboard analyzed cleanly via fallback model.',
          detectedElements: ['dashboard'],
          visibleText: 'ZENVORA SOLAR HUB',
        }),
      } as never;
    });

    const fallbackRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: realImage.base64,
          mimeType: 'image/png',
          fileName: 'solar-hub-fallback.png',
        }),
      }
    );
    assert.equal(fallbackRes.status, 200);
    assert.equal(fallbackRes.body.ok, true);
    assert.equal(fallbackRes.body.model, VISION_FALLBACK_MODEL);
    assert.equal(fallbackRes.body.retriesAttempted, 1);
    assert.deepEqual(attemptedModels, [VISION_PRIMARY_MODEL, VISION_FALLBACK_MODEL]);

    // 5. Timeout state (504 VISION_TIMEOUT, timedOut: true, retryable: true)
    setVisionGenerateOverrideForTest(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return { text: '{}' } as never;
    });

    const timeoutRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: realImage.base64,
          mimeType: 'image/png',
          fileName: 'timeout-check.png',
          timeoutMs: 320,
        }),
      }
    );
    assert.equal(timeoutRes.status, 504);
    assert.equal(timeoutRes.body.ok, false);
    assert.equal(timeoutRes.body.code, 'VISION_TIMEOUT');
    assert.equal(timeoutRes.body.timedOut, true);
    assert.equal(timeoutRes.body.retryable, true);
    assert.equal(timeoutRes.body.secretExposed, false);

    // 6. 401 Auth failure is non-retryable & secret redacted
    attemptedModels.length = 0;
    setVisionGenerateOverrideForTest(async (req) => {
      attemptedModels.push(String(req.model));
      throw Object.assign(new Error('API_KEY_INVALID for AIzaSyInvalidUploadKey777'), { status: 401 });
    });
    const authRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: realImage.base64,
          mimeType: 'image/png',
          fileName: 'auth-check.png',
        }),
      }
    );
    assert.equal(authRes.status, 401);
    assert.equal(authRes.body.ok, false);
    assert.equal(authRes.body.code, 'GEMINI_AUTH_ERROR');
    assert.equal(authRes.body.retryable, false);
    assert.deepEqual(attemptedModels, [VISION_PRIMARY_MODEL]);
    assert.equal((authRes.body.error || '').includes('AIzaSyInvalidUploadKey'), false);

    // 7. Master Brain still creates plans cleanly alongside Vision updates
    const planRes = await httpJson<{ taskPlan?: { steps?: unknown[] } }>(
      baseUrl,
      workspaceId,
      '/api/master-brain/plan',
      {
        method: 'POST',
        body: JSON.stringify({
          goal: 'Check system status and summarize documentation from https://example.com',
          language: 'en',
        }),
      }
    );
    assert.ok(planRes.status === 201 || planRes.status === 200, `Expected 201/200, got ${planRes.status}`);
    assert.ok((planRes.body.taskPlan?.steps?.length ?? 0) >= 2, 'Master Brain planner must remain intact');

    recordProviderSuccess('gemini', 5);

    console.log(
      JSON.stringify(
        {
          suite: 'visionImageUpload.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          specialistAgentsPreserved: ALL_SPECIALIST_AGENTS.length,
          realPngBytesVerified: realImage.bytes,
          verifiedChecks: [
            '21_specialist_agents_and_master_brain_intact',
            'image_validation_and_size_guards',
            'honest_api_key_missing_state',
            'multilingual_gujarati_hindi_english_descriptions',
            'primary_to_fallback_retry',
            'bounded_504_timeout_handling',
            'non_retryable_401_and_secret_redaction',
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
    console.error('visionImageUpload.test.ts FAILED:', err);
    process.exit(1);
  });
