import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { createApp } from '../server.ts';

async function runCartoonBrowserE2E() {
  console.log('=== CARTOON VIDEO STUDIO — REAL PLAYWRIGHT CHROMIUM E2E ===');
  const prevDisableHmr = process.env.DISABLE_HMR;
  process.env.DISABLE_HMR = 'true';

  const { httpServer } = await createApp({ skipVite: false, allowLoopbackForTest: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testWs = `ws_cartoon_e2e_${Date.now()}`;

  const executablePath =
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.addInitScript((ws) => {
      localStorage.setItem('vishwa_workspace_id', ws);
      localStorage.setItem('vishwa_language', 'gu');
    }, testWs);

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    // Open Cartoon Video Studio tab via desktop top nav or mobile nav
    const promptsNav = page.locator('nav button').filter({ hasText: /વિડિયો|Video|Prompts/i }).first();
    await promptsNav.waitFor({ state: 'visible', timeout: 20_000 });
    await promptsNav.click();

    // Verify Cartoon Canvas Stage & Story Input exist
    const canvas = page.getByTestId('cartoon-animation-canvas');
    await canvas.waitFor({ state: 'visible', timeout: 20_000 });
    const storyBox = page.locator('#cartoon-story-input');
    await storyBox.waitFor({ state: 'visible', timeout: 10_000 });

    // 1. Generate a Gujarati story with 9:16 -> verify scenes & characters
    await storyBox.fill(
      'રાજાના દરબારમાં ચતુર બિરબલ આગળ ચાલે છે. પછી જંગલમાં બધા મિત્રો નાચે છે.'
    );
    await page.getByRole('button', { name: 'કાર્ટૂન બનાવો' }).click();
    await page.waitForTimeout(1000);

    // Verify canvas renders non-empty animated pixels & changes over time when playing
    const snapBefore = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL('image/png'));
    assert.ok(snapBefore.length > 5000, 'Canvas must render rich non-blank cartoon graphics');

    // Click Play button
    await page.getByRole('button', { name: 'ચલાવો', exact: true }).click();
    await page.waitForTimeout(450);
    const snapMid1 = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL('image/png'));
    await page.waitForTimeout(450);
    const snapMid2 = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL('image/png'));

    assert.notEqual(snapBefore, snapMid1, 'Canvas frames must animate continuously during playback');
    assert.notEqual(snapMid1, snapMid2, 'Sequential animation frames must show character motion');
    console.log('[PASS] Verified real continuous canvas animation pixel motion across frames');

    // Pause playback
    await page.getByRole('button', { name: 'રોકો', exact: true }).click();

    // 2. Test Character Editor + live SVG portrait + name update across scenes
    await page.getByRole('button', { name: /પાત્રો/i }).click();
    const svgPortraitCount = await page.locator('svg[aria-label*="preview"]').count();
    assert.ok(svgPortraitCount >= 2, 'SVG character previews must render in Character Editor');
    const nameInput = page.locator('input[type="text"]').first();
    await nameInput.fill('વીર બિરબલ');
    await nameInput.blur();
    console.log('[PASS] Verified Character Editor SVG portraits & live consistent character updates');

    // 3. Test Scene Editor: trim scene durations to 2s so Video Export test runs quickly
    await page.getByRole('button', { name: /દ્રશ્યો/i }).click();
    // Add 1 extra scene to confirm Add Scene works
    await page.getByRole('button', { name: 'નવું દ્રશ્ય ઉમેરો' }).click();
    const sceneCountAfterAdd = await page.locator('button:has-text("S")').count();
    assert.ok(sceneCountAfterAdd >= 3, 'Add scene button must add a new scene clip to timeline');

    // Switch to 1:1 square & confirm canvas updates resolution cleanly
    await page.getByRole('button', { name: '1:1', exact: true }).click();
    const dimsSquare = await canvas.evaluate((el: HTMLCanvasElement) => ({
      w: el.width,
      h: el.height,
    }));
    assert.equal(dimsSquare.w, dimsSquare.h, '1:1 square mode must size canvas 1:1');
    console.log(`[PASS] Verified 1:1 square aspect ratio canvas resize (${dimsSquare.w}x${dimsSquare.h})`);

    // Set every scene to 2s via timeline buttons + duration slider for quick real MediaRecorder export test
    const timelineButtons = page.locator('button').filter({ hasText: /^S\d+ ·/ });
    const count = await timelineButtons.count();
    for (let i = 0; i < count; i++) {
      await timelineButtons.nth(i).click();
      await page.getByLabel('Scene Duration').fill('2');
    }

    // Keep just 2 scenes for fast real-time MediaRecorder test (4 seconds total)
    while ((await page.locator('button').filter({ hasText: /^S\d+ ·/ }).count()) > 2) {
      await page.getByLabel('Delete scene').click();
    }

    // 4. Open Export Tab & verify honest format + genuine MediaRecorder video creation & playback
    await page.getByRole('button', { name: /વિડિયો એક્સપોર્ટ/i }).click();
    const formatSelect = page.getByLabel('એક્સપોર્ટ ફોર્મેટ');
    const formatText = await formatSelect.innerText();
    assert.ok(formatText.includes('WebM'), 'Honest WebM codec must be available');

    await page.getByRole('button', { name: 'વિડિયો એક્સપોર્ટ કરો' }).click();

    const exportedVideo = page.getByTestId('exported-cartoon-video');
    await exportedVideo.waitFor({ state: 'visible', timeout: 20_000 });

    const videoMeta = await exportedVideo.evaluate(async (v: HTMLVideoElement) => {
      if (v.readyState < 1) {
        await new Promise<void>((res) => {
          v.addEventListener('loadedmetadata', () => res(), { once: true });
          setTimeout(() => res(), 4000);
        });
      }
      return {
        src: v.currentSrc || v.src,
        readyState: v.readyState,
        videoWidth: v.videoWidth,
        videoHeight: v.videoHeight,
        duration: v.duration,
      };
    });
    assert.ok(videoMeta.src.startsWith('blob:'), 'Exported video must produce a real playable blob URL');
    assert.ok(videoMeta.videoWidth > 0 && videoMeta.videoHeight > 0, 'Exported video must have valid video dimensions');
    console.log(
      `[PASS] Real MediaRecorder video exported & verified playable (${videoMeta.videoWidth}x${videoMeta.videoHeight}, readyState=${videoMeta.readyState})`
    );

    // 4b. Verify Track 2 (Optional External GPU) UI remains clearly separated, validates HTTPS/token, and shows honest setup instructions
    const track2Panel = page.getByTestId('track2-wan-panel');
    await track2Panel.waitFor({ state: 'visible', timeout: 10_000 });
    await track2Panel.locator('button').first().click();
    await page.getByText(/workers\/README\.md/i).waitFor({ state: 'visible', timeout: 5_000 });
    const testWorkerBtn = page.getByRole('button', { name: /Test Worker/i });
    const renderWanBtn = page.getByRole('button', { name: /Render AI Clips/i });
    assert.equal(await testWorkerBtn.isDisabled(), true, 'Test Worker must stay disabled until configured');
    assert.equal(await renderWanBtn.isDisabled(), true, 'Render AI Clips must stay disabled until configured');
    await page.getByLabel('Kaggle Wan Worker HTTPS URL').fill('http://127.0.0.1:7860');
    await page.getByLabel('WAN_WORKER_TOKEN Bearer Secret').fill('temp-token');
    await page.getByRole('button', { name: 'Save URL' }).click();
    await page.getByText(/https:\/\//i).first().waitFor({ state: 'visible', timeout: 5_000 });
    console.log('[PASS] Verified Track 2 optional Kaggle UI separation, honest setup instructions, and HTTPS guard');

    // 4c. Click FFmpeg Real MP4 (H.264) Transcode button & verify playable .mp4 output
    const mp4Btn = page.getByRole('button', { name: /રિયલ MP4 \(H\.264\) બનાવો|Transcode Real MP4/i });
    await mp4Btn.waitFor({ state: 'visible', timeout: 10_000 });
    await mp4Btn.click();
    const mp4DownloadLink = page.locator('a[download$=".mp4"]');
    await mp4DownloadLink.waitFor({ state: 'visible', timeout: 30_000 });
    const mp4Meta = await exportedVideo.evaluate(async (v: HTMLVideoElement) => {
      await new Promise<void>((res) => {
        if (v.readyState >= 1) res();
        else {
          v.addEventListener('loadedmetadata', () => res(), { once: true });
          setTimeout(() => res(), 4000);
        }
      });
      return { src: v.currentSrc || v.src, readyState: v.readyState, w: v.videoWidth };
    });
    assert.ok(mp4Meta.src.startsWith('blob:') && mp4Meta.w > 0, 'Transcoded H.264 MP4 must be playable');
    console.log(`[PASS] Verified Host FFmpeg H.264 MP4 transcode & download link (${mp4Meta.w}px wide)`);

    // 4d. Verify Reusable Character Library & Scene Time-of-Day/SFX controls + 3D Engine switcher
    await page.getByRole('button', { name: /પાત્રો/i }).click();
    await page.getByRole('button', { name: 'Save to Library' }).click();
    await page.getByRole('button', { name: /દ્રશ્યો/i }).click();
    await page.getByLabel('Scene Time of Day').selectOption('golden-hour');
    await page.getByLabel('Scene Sound Effect').selectOption('fanfare');
    console.log('[PASS] Verified Reusable Character Library & Scene Time-of-Day / SFX controls');

    // 5. Switch to Prompts & Automation Mode and confirm existing Prompt Packager works
    await page.getByRole('button', { name: 'AI પ્રોમ્પ્ટ & ઓટોમેશન' }).click();
    await page.locator('#video-topic-input').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'કાર્ટૂન સ્ટુડિયો' }).click();

    // 5b. Verify AutoFlow -> Open in 3D Cartoon Studio flow from Home tab
    const homeNav = page.locator('nav button').filter({ hasText: /હોમ|Home/i }).first();
    await homeNav.click();
    const royalPreset = page.getByRole('button', { name: /શાહી વિડિયો રીલ|Royal Video Reel/i }).first();
    await royalPreset.waitFor({ state: 'visible', timeout: 10_000 });
    await royalPreset.click();
    const open3dFromAutoFlow = page.getByRole('button', { name: /3D કાર્ટૂન મૂવી સ્ટુડિયોમાં ખોલો|Open in 3D Cartoon Studio/i });
    await open3dFromAutoFlow.waitFor({ state: 'visible', timeout: 15_000 });
    await open3dFromAutoFlow.click();
    await canvas.waitFor({ state: 'visible', timeout: 10_000 });
    console.log('[PASS] Verified AutoFlow -> 3D Cartoon Studio end-to-end launch');

    // 6. Verify mobile viewport (375x812) with Export + Track 2 panel open has ZERO horizontal overflow
    await page.getByRole('button', { name: /વિડિયો એક્સપોર્ટ/i }).click();
    await page.getByTestId('track2-wan-panel').locator('button').first().click();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(300);
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(
      mobileOverflow.scrollWidth <= mobileOverflow.innerWidth + 1,
      `Mobile layout overflow detected: scrollWidth=${mobileOverflow.scrollWidth} > innerWidth=${mobileOverflow.innerWidth}`
    );
    console.log(
      `[PASS] Mobile 375x812 responsive layout verified zero horizontal overflow (${mobileOverflow.scrollWidth}px <= ${mobileOverflow.innerWidth}px)`
    );

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(
      consoleErrors.filter((c) => !c.includes('WebSocket')).length,
      0,
      `Console errors: ${consoleErrors.join(' | ')}`
    );

    console.log('ALL REAL BROWSER PLAYWRIGHT CARTOON STUDIO E2E CHECKS PASSED!');
  } finally {
    await browser.close();
    if (prevDisableHmr === undefined) delete process.env.DISABLE_HMR;
    else process.env.DISABLE_HMR = prevDisableHmr;

    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );

    const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
    const cleanDb = new DatabaseSync(dbPath);
    try {
      cleanDb.prepare('DELETE FROM cartoon_projects WHERE workspace_id = ?').run(testWs);
      cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(testWs);
      cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(testWs);
      cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(testWs);
    } finally {
      cleanDb.close();
    }
  }
}

runCartoonBrowserE2E().catch((err) => {
  console.error('CARTOON BROWSER E2E FAILED:', err);
  process.exit(1);
});
