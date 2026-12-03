import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { createApp } from '../server.ts';
import {
  VISION_PRIMARY_MODEL,
  normalizeSpatialBoundingBox,
  parseImageDimensionsFromBuffer,
  setVisionGenerateOverrideForTest,
  validateAndNormalizeSpatialOutput,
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

async function renderMultiObjectSpatialScenes(): Promise<{
  pngBuf: Buffer;
  jpegBuf: Buffer;
}> {
  const executablePath = findChromiumExecutable();
  assert.ok(executablePath, 'Chromium executable must be installed');
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 680, height: 400 } });
    await page.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;background:#0f172a;font-family:sans-serif;position:relative;width:680px;height:400px;">
          <div style="position:absolute;left:40px;top:30px;width:600px;height:60px;background:#1e293b;border:2px solid #38bdf8;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;">
            HEADER BAR ABOVE PANELS
          </div>
          <div style="position:absolute;left:60px;top:140px;width:180px;height:140px;background:#ef4444;border-radius:12px;"></div>
          <div style="position:absolute;left:220px;top:170px;width:180px;height:140px;background:#22c55e;border-radius:12px;border:4px solid #fff;"></div>
          <div style="position:absolute;left:440px;top:140px;width:180px;height:140px;background:#facc15;border-radius:50%;"></div>
        </body>
      </html>
    `);
    const pngBuf = await page.screenshot({ type: 'png' });

    await page.setViewportSize({ width: 640, height: 360 });
    const jpegBuf = await page.screenshot({ type: 'jpeg', quality: 88 });
    return { pngBuf, jpegBuf };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function runTests() {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const workspaceId = `ws_spatial_${Date.now()}`;
  const { pngBuf, jpegBuf } = await renderMultiObjectSpatialScenes();

  const { httpServer } = await createApp({
    skipVite: true,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Image pixel dimension parsing for PNG, JPEG, and invalid buffers
    const pngDims = parseImageDimensionsFromBuffer(pngBuf);
    assert.deepEqual(pngDims, { width: 680, height: 400 }, 'PNG IHDR dimensions must match 680x400');

    const jpegDims = parseImageDimensionsFromBuffer(jpegBuf);
    assert.deepEqual(jpegDims, { width: 640, height: 360 }, 'JPEG SOF dimensions must match 640x360');

    assert.equal(parseImageDimensionsFromBuffer(Buffer.from('not-an-image')), undefined);

    // 2. Normalized coordinate validation (0..1000)
    assert.deepEqual(normalizeSpatialBoundingBox({ x: 0, y: 0, width: 1000, height: 1000 }), {
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
    });
    assert.deepEqual(normalizeSpatialBoundingBox({ x: 100.4, y: 200.6, width: 250.2, height: 149.8 }), {
      x: 100,
      y: 201,
      width: 250,
      height: 150,
    });
    assert.equal(normalizeSpatialBoundingBox({ x: -1, y: 10, width: 50, height: 50 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: 10, y: -5, width: 50, height: 50 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: 1000, y: 10, width: 50, height: 50 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: 920, y: 10, width: 100, height: 50 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: 10, y: 950, width: 50, height: 60 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: 10, y: 10, width: 0, height: 50 }), null);
    assert.equal(normalizeSpatialBoundingBox({ x: Number.NaN, y: 10, width: 50, height: 50 }), null);

    // 3. Server spatial validator prevents hallucinated boxes & inconsistent 2D relations
    const sanitized = validateAndNormalizeSpatialOutput({
      spatialObjects: [
        { label: 'Left Red Box', confidence: 0.92, bbox: { x: 80, y: 350, width: 220, height: 320 } },
        { label: 'Right Yellow Circle', confidence: 0.89, bbox: { x: 650, y: 350, width: 240, height: 320 } },
        { label: 'Out Of Range Hallucination', confidence: 0.9, bbox: { x: 950, y: 100, width: 120, height: 80 } },
        { label: 'Uncertain Shadow', confidence: 0.35, uncertain: true },
      ],
      spatialRelations: [
        {
          subjectLabel: 'Left Red Box',
          relation: 'left',
          targetLabel: 'Right Yellow Circle',
          evidence: 'Left Red Box is centered at x=190 left of Right Yellow Circle at x=770.',
        },
        {
          // Contradictory 2D relation must be dropped
          subjectLabel: 'Left Red Box',
          relation: 'right',
          targetLabel: 'Right Yellow Circle',
          evidence: 'Contradictory claim',
        },
        {
          subjectLabel: 'Uncertain Shadow',
          relation: 'behind',
          targetLabel: 'Left Red Box',
          evidence: 'Shadow extends partially behind edge.',
        },
      ],
      uncertaintyNote: 'Uncertain Shadow lacks sharp boundaries so exact bbox was omitted.',
    });

    assert.equal(sanitized.spatialObjects.length, 3, 'Invalid bbox hallucination must be dropped');
    assert.equal(sanitized.spatialObjects.some((o) => o.label.includes('Hallucination')), false);
    const shadowObj = sanitized.spatialObjects.find((o) => o.label === 'Uncertain Shadow');
    assert.ok(shadowObj && shadowObj.uncertain === true && shadowObj.bbox === undefined);
    assert.equal(sanitized.spatialRelations.length, 2, 'Contradictory 2D relation must be filtered');
    assert.equal(sanitized.spatialRelations[0].relation, 'left');
    assert.equal(sanitized.spatialRelations[1].relation, 'behind');

    // 4. End-to-end POST /api/vision/analyze with PNG + spatial bounding boxes + all 6 relations + Gujarati/Hindi/English
    assert.equal(ALL_SPECIALIST_AGENTS.length, 21, 'Preserve all 21 specialist agents');
    process.env.GEMINI_API_KEY = 'AIzaSyFakeSpatialTestKey1234567890';

    setVisionGenerateOverrideForTest(async () => ({
      text: JSON.stringify({
        gujarati:
          'ચિત્રમાં ઉપરના ભાગમાં વાદળી હેડર બાર છે. તેની નીચે ડાબી બાજુ લાલ બોક્સ, વચ્ચે આગળ લીલું બોક્સ અને જમણી બાજુ પીળું વર્તુળ છે.',
        hindi:
          'चित्र में ऊपर नीला हेडर बार है। उसके नीचे बाईं ओर लाल बॉक्स, बीच में आगे हरा बॉक्स और दाईं ओर पीला वृत्त दिखाई देता है।',
        english:
          'A header bar sits above three objects below it: a red box on the left, a green box overlapping in front, and a yellow circle on the right.',
        detectedElements: ['header bar', 'red box', 'green box', 'yellow circle'],
        visibleText: 'HEADER BAR ABOVE PANELS',
        spatialObjects: [
          {
            label: 'Header Bar',
            confidence: 0.96,
            uncertain: false,
            bbox: { x: 58, y: 75, width: 882, height: 150 },
          },
          {
            label: 'Red Box',
            confidence: 0.93,
            uncertain: false,
            bbox: { x: 88, y: 350, width: 264, height: 350 },
          },
          {
            label: 'Green Front Box',
            confidence: 0.94,
            uncertain: false,
            bbox: { x: 323, y: 425, width: 265, height: 350 },
          },
          {
            label: 'Yellow Circle',
            confidence: 0.91,
            uncertain: false,
            bbox: { x: 647, y: 350, width: 265, height: 350 },
          },
        ],
        spatialRelations: [
          {
            subjectLabel: 'Header Bar',
            relation: 'above',
            targetLabel: 'Red Box',
            evidence: 'Header Bar spans y=75..225 above Red Box at y=350..700.',
          },
          {
            subjectLabel: 'Red Box',
            relation: 'below',
            targetLabel: 'Header Bar',
            evidence: 'Red Box sits vertically below Header Bar.',
          },
          {
            subjectLabel: 'Red Box',
            relation: 'left',
            targetLabel: 'Yellow Circle',
            evidence: 'Red Box is on the left side relative to Yellow Circle on the right.',
          },
          {
            subjectLabel: 'Yellow Circle',
            relation: 'right',
            targetLabel: 'Red Box',
            evidence: 'Yellow Circle is positioned to the right of Red Box.',
          },
          {
            subjectLabel: 'Green Front Box',
            relation: 'front',
            targetLabel: 'Red Box',
            evidence: 'Green Front Box border overlaps the right edge of Red Box.',
          },
          {
            subjectLabel: 'Red Box',
            relation: 'behind',
            targetLabel: 'Green Front Box',
            evidence: 'Red Box corner is occluded behind Green Front Box.',
          },
        ],
        uncertaintyNote: '',
      }),
    }) as never);

    const pngRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: pngBuf.toString('base64'),
          mimeType: 'image/png',
          fileName: 'spatial-scene.png',
        }),
      }
    );

    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.body.ok, true);
    assert.equal(pngRes.body.model, VISION_PRIMARY_MODEL);
    assert.equal(pngRes.body.secretExposed, false);
    assert.deepEqual(pngRes.body.imageDimensions, { width: 680, height: 400 });
    assert.equal(pngRes.body.spatialObjects?.length, 4);
    for (const obj of pngRes.body.spatialObjects ?? []) {
      assert.ok(obj.bbox, 'Each confident object must include normalized bbox');
      assert.ok(obj.bbox.x >= 0 && obj.bbox.x <= 999);
      assert.ok(obj.bbox.y >= 0 && obj.bbox.y <= 999);
      assert.ok(obj.bbox.width > 0 && obj.bbox.x + obj.bbox.width <= 1000);
      assert.ok(obj.bbox.height > 0 && obj.bbox.y + obj.bbox.height <= 1000);
    }

    const relationSet = new Set((pngRes.body.spatialRelations ?? []).map((r) => r.relation));
    assert.deepEqual(
      ['above', 'below', 'left', 'right', 'front', 'behind'].every((rel) =>
        relationSet.has(rel as 'left')
      ),
      true,
      'All six supported relative spatial relations must pass validation cleanly'
    );

    assert.ok(/[\u0A80-\u0AFF]/.test(pngRes.body.descriptions?.gujarati || ''));
    assert.ok(/[\u0900-\u097F]/.test(pngRes.body.descriptions?.hindi || ''));
    assert.ok((pngRes.body.descriptions?.english || '').length > 20);
    assert.equal(JSON.stringify(pngRes.body).includes('AIzaSyFakeSpatialTestKey'), false);

    // 5. Also verify JPEG dimension detection through /api/vision/analyze
    const jpegRes = await httpJson<VisionImageAnalysisResult>(
      baseUrl,
      workspaceId,
      '/api/vision/analyze',
      {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: jpegBuf.toString('base64'),
          mimeType: 'image/jpeg',
          fileName: 'spatial-scene.jpg',
        }),
      }
    );
    assert.equal(jpegRes.status, 200);
    assert.deepEqual(jpegRes.body.imageDimensions, { width: 640, height: 360 });

    recordProviderSuccess('gemini', 5);

    console.log(
      JSON.stringify(
        {
          suite: 'spatialIntelligence.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          pngDimensions: pngRes.body.imageDimensions,
          jpegDimensions: jpegRes.body.imageDimensions,
          spatialObjectsValidated: pngRes.body.spatialObjects?.length,
          spatialRelationsVerified: Array.from(relationSet),
          specialistAgentsPreserved: ALL_SPECIALIST_AGENTS.length,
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
    console.error('spatialIntelligence.test.ts FAILED:', err);
    process.exit(1);
  });
