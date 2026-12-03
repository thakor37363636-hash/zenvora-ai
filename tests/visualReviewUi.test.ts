import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { createApp } from '../server.ts';
import { setVisionGenerateOverrideForTest } from '../src/server/actionAgent.ts';
import { findChromiumExecutable } from '../src/server/browserAgent.ts';

async function runTests() {
  const executablePath = findChromiumExecutable();
  assert.ok(executablePath, 'Chromium executable must be installed');

  // Controlled target website for live Playwright UI execution via VisualReviewPanel
  const targetSite = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/ui-target') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>SIMA 2 UI Verification Target</title></head>
<body style="font-family: system-ui; background: #041014; color: #e2f5f1; padding: 32px;">
  <header><h1>SIMA 2 Live UI Target</h1></header>
  <main>
    <button id="launch-spatial-btn" onclick="document.getElementById('ui-status').innerText='Spatial UI Verified'">Launch Spatial Check</button>
    <div id="ui-status" role="status">Waiting for UI action...</div>
  </main>
</body>
</html>`);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => targetSite.listen(0, '127.0.0.1', () => resolve()));
  const sitePort = (targetSite.address() as AddressInfo).port;
  const targetUrl = `http://127.0.0.1:${sitePort}/ui-target`;

  process.env.DISABLE_HMR = 'true';
  const { httpServer } = await createApp({
    skipVite: false,
    allowLoopbackForTest: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const appPort = (httpServer.address() as AddressInfo).port;
  const appUrl = `http://127.0.0.1:${appPort}`;

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('503') && !txt.includes('WebSocket')) {
          consoleErrors.push(txt);
        }
      }
    });

    await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });

    // Open Agents tab from desktop nav
    const agentsNavBtn = page.locator('header nav button', { hasText: /Agents/i }).first();
    await agentsNavBtn.waitFor({ state: 'visible', timeout: 20_000 });
    await agentsNavBtn.click();

    // Open BROWSER-010 dedicated AgentDetailsScreen
    const browserCard = page.locator('[data-agent-card="browser"]').first();
    await browserCard.waitFor({ state: 'visible', timeout: 10_000 });
    await browserCard.click();

    // Verify VisualReviewPanel mounted in AgentDetailsScreen
    const panel = page.locator('[data-testid="sima2-visual-review-panel"]').first();
    await panel.waitFor({ state: 'visible', timeout: 10_000 });

    // Trigger Vision Health Probe button
    const probeBtn = page.locator('[data-testid="test-vision-probe-btn"]').first();
    await probeBtn.click();
    const probeResult = page.locator('[data-testid="vision-probe-result"]').first();
    await probeResult.waitFor({ state: 'visible', timeout: 10_000 });
    const probeText = await probeResult.innerText();
    assert.ok(probeText.length > 10, 'Vision probe card must display concrete diagnostic output');

    // Fill controlled local target URL, clear domain filter, enter goal, and run live Visual Action Agent
    await page.locator('#sima-start-url').fill(targetUrl);
    await page.locator('#sima-allowed-domains').fill('');
    await page.locator('#sima-goal-input').fill(
      'Click the "Launch Spatial Check" button and verify "Spatial UI Verified".'
    );
    await page.locator('[data-testid="run-action-agent-btn"]').click();

    const resultsBox = page.locator('[data-testid="visual-review-results"]').first();
    await resultsBox.waitFor({ state: 'visible', timeout: 30_000 });

    const engineModeText = await page.locator('[data-testid="visual-engine-mode"]').innerText();
    assert.ok(
      engineModeText.includes('DOM Geometry + Playwright Fallback') ||
        engineModeText.includes('Real Gemini Vision'),
      `Unexpected engine mode banner: ${engineModeText}`
    );

    const resultsText = await resultsBox.innerText();
    assert.ok(resultsText.includes('PASS'), 'Expected PASS verdict in live VisualReviewPanel');
    assert.ok(resultsText.includes('Detected UI Elements'), 'Expected spatial elements inspector');
    assert.ok(resultsText.includes('Closed-Loop Action'), 'Expected closed-loop action trace');

    // Verify PNG screenshot rendered inside VisualReviewPanel
    const imgCount = await resultsBox.locator('img[src^="data:image/png;base64,"]').count();
    assert.ok(imgCount >= 1, 'Expected live Playwright PNG screenshot in VisualReviewPanel');

    // Toggle bounding boxes OFF then ON
    const bboxToggle = page.locator('[data-testid="toggle-bboxes-btn"]');
    assert.ok((await bboxToggle.innerText()).includes('ON'));
    await bboxToggle.click();
    assert.ok((await bboxToggle.innerText()).includes('OFF'));
    await bboxToggle.click();
    assert.ok((await bboxToggle.innerText()).includes('ON'));

    // Render a real non-black colorful PNG via Playwright and test Real Image Upload in VisualReviewPanel
    const imageRenderPage = await context.newPage();
    await imageRenderPage.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;background:#0b132b;color:#f8fafc;font-family:sans-serif;padding:24px;">
          <div style="border:2px solid #22d3ee;padding:16px;border-radius:12px;">
            <h2 style="color:#38bdf8;margin:0;">ZENVORA TEST BANNER</h2>
            <p style="margin:8px 0 0;color:#34d399;">STATUS: ACTIVE</p>
          </div>
        </body>
      </html>
    `);
    const uploadedPngBuffer = await imageRenderPage.screenshot({ type: 'png' });
    await imageRenderPage.close();

    await page.locator('[data-testid="vision-image-upload-input"]').setInputFiles({
      name: 'zenvora-banner.png',
      mimeType: 'image/png',
      buffer: uploadedPngBuffer,
    });

    await page.locator('[data-testid="uploaded-image-preview"]').waitFor({
      state: 'visible',
      timeout: 10_000,
    });
    await page.locator('[data-testid="vision-upload-prompt-input"]').fill('Describe banner text');

    // First verify honest failure + Retry UI when Vision key is unavailable or returns failure
    const originalKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    setVisionGenerateOverrideForTest(null);

    await page.locator('[data-testid="analyze-uploaded-image-btn"]').click();
    const uploadErrAlert = page.locator('[data-testid="vision-upload-error"]');
    await uploadErrAlert.waitFor({ state: 'visible', timeout: 10_000 });
    const retryBtn = page.locator('[data-testid="retry-uploaded-image-btn"]');
    await retryBtn.waitFor({ state: 'visible', timeout: 10_000 });

    // Enable controlled Vision response and click Retry Analysis to verify spatial boxes + Gujarati, Hindi, and English cards
    process.env.GEMINI_API_KEY = 'AIzaSyFakeUiTestKeyValue1234567890';
    setVisionGenerateOverrideForTest(async () => ({
      text: JSON.stringify({
        gujarati: 'આ બેનરમાં ઉપર "ZENVORA TEST BANNER" અને નીચે લીલો "STATUS: ACTIVE" લખાણ દેખાય છે.',
        hindi: 'इस बैनर में ऊपर "ZENVORA TEST BANNER" और नीचे हरा "STATUS: ACTIVE" पाठ दिखाई देता है।',
        english: 'The uploaded banner displays "ZENVORA TEST BANNER" above an emerald "STATUS: ACTIVE" label.',
        detectedElements: ['cyan border card', 'banner heading', 'active status label'],
        visibleText: 'ZENVORA TEST BANNER STATUS: ACTIVE',
        spatialObjects: [
          {
            label: 'Heading Text',
            confidence: 0.95,
            uncertain: false,
            bbox: { x: 80, y: 120, width: 700, height: 220 },
          },
          {
            label: 'Status Badge',
            confidence: 0.92,
            uncertain: false,
            bbox: { x: 80, y: 420, width: 420, height: 180 },
          },
        ],
        spatialRelations: [
          {
            subjectLabel: 'Heading Text',
            relation: 'above',
            targetLabel: 'Status Badge',
            evidence: 'Heading Text sits above Status Badge vertically.',
          },
        ],
        uncertaintyNote: '',
      }),
    }) as never);

    await retryBtn.click();
    const uploadResultsBox = page.locator('[data-testid="vision-upload-results"]');
    await uploadResultsBox.waitFor({ state: 'visible', timeout: 15_000 });

    // Verify spatial bounding boxes rendered on uploaded image + toggle button works
    const uploadedBoxesCount = await page.locator('[data-testid="upload-spatial-bbox"]').count();
    assert.equal(uploadedBoxesCount, 2, 'Expected 2 labeled bounding boxes overlaid on uploaded image');

    const toggleUploadBoxesBtn = page.locator('[data-testid="toggle-upload-bboxes-btn"]');
    await toggleUploadBoxesBtn.click();
    assert.equal(await page.locator('[data-testid="upload-spatial-bbox"]').count(), 0);
    await toggleUploadBoxesBtn.click();
    assert.equal(await page.locator('[data-testid="upload-spatial-bbox"]').count(), 2);

    const dimsBadgeText = await page.locator('[data-testid="vision-image-dimensions"]').innerText();
    assert.ok(dimsBadgeText.includes('1440x900px') || /\d+x\d+px/.test(dimsBadgeText), `Expected pixel dimensions in ${dimsBadgeText}`);

    const spatialObjectsText = await page.locator('[data-testid="vision-spatial-objects"]').innerText();
    assert.ok(spatialObjectsText.includes('Heading Text') && spatialObjectsText.includes('x=80'));

    const spatialRelationsText = await page.locator('[data-testid="vision-spatial-relations"]').innerText();
    assert.ok(spatialRelationsText.includes('ABOVE') || spatialRelationsText.toLowerCase().includes('above'));

    const guText = await page.locator('[data-testid="vision-desc-gujarati"]').innerText();
    const hiText = await page.locator('[data-testid="vision-desc-hindi"]').innerText();
    const enText = await page.locator('[data-testid="vision-desc-english"]').innerText();
    assert.ok(guText.includes('ZENVORA TEST BANNER') && /[\u0A80-\u0AFF]/.test(guText));
    assert.ok(hiText.includes('ZENVORA TEST BANNER') && /[\u0900-\u097F]/.test(hiText));
    assert.ok(enText.includes('ZENVORA TEST BANNER'));

    setVisionGenerateOverrideForTest(null);
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }

    // Check desktop & mobile responsive overflow
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    assert.equal(desktopOverflow, false, 'Desktop 1440px viewport must have no horizontal overflow');

    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    assert.equal(mobileOverflow, false, 'Mobile 375px viewport must have no horizontal overflow');

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(' | ')}`);

    console.log(
      JSON.stringify(
        {
          suite: 'visualReviewUi.test.ts',
          status: 'ALL_ASSERTIONS_PASSED',
          engineModeDisplayed: engineModeText,
          screenshotsRendered: imgCount,
          uploadedSpatialBoxesRendered: uploadedBoxesCount,
          uploadedImagePreviewAndMultilingualVerified: true,
          desktopOverflow,
          mobileOverflow,
        },
        null,
        2
      )
    );
  } finally {
    await browser.close().catch(() => undefined);
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    targetSite.closeAllConnections?.();
    await new Promise<void>((resolve) => targetSite.close(() => resolve()));
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('visualReviewUi.test.ts FAILED:', err);
    process.exit(1);
  });
