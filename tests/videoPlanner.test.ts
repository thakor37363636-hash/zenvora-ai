import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { clearModelRouterStateForTest } from '../src/server/modelRouter.ts';
import {
  buildVishwaPromoVideoPlan,
  VISHWA_PROMO_SCENES,
  VISHWA_PROMO_SRT,
} from '../src/server/videoPlanner.ts';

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
  clearModelRouterStateForTest();

  // 1. Validate scene count (10-15), exact 300s (5:00) duration, mobile-friendly vertical formatting (no wide tables)
  assert.ok(
    VISHWA_PROMO_SCENES.length >= 10 && VISHWA_PROMO_SCENES.length <= 15,
    `Expected 10-15 scenes, got ${VISHWA_PROMO_SCENES.length}`
  );
  const totalSec = VISHWA_PROMO_SCENES.reduce((sum, s) => sum + s.durationSec, 0);
  assert.equal(totalSec, 300, 'Total duration across all scenes must equal exactly 300 seconds (5:00)');

  for (const scene of VISHWA_PROMO_SCENES) {
    assert.ok(scene.durationSec > 0);
    assert.ok(scene.visualDescription.trim().length > 20);
    assert.ok(scene.videoPrompt.trim().length > 20);
    assert.ok(/[\u0A80-\u0AFF]/.test(scene.gujaratiVoiceover), `Scene ${scene.sceneNumber} needs Gujarati voiceover`);
    assert.ok(scene.onScreenGujaratiText.trim().length > 0, `Scene ${scene.sceneNumber} needs on-screen text`);
    assert.ok(
      /pixabay|youtube audio library|mixkit|chosic/i.test(scene.royaltyFreeMusic),
      `Scene ${scene.sceneNumber} must specify royalty-free music source`
    );
  }

  // Validate SRT spans cleanly from 00:00:01,000 to 00:05:00,000
  assert.ok(VISHWA_PROMO_SRT.includes('00:00:01,000 -->'));
  assert.ok(VISHWA_PROMO_SRT.includes('--> 00:05:00,000'));

  const planMd = buildVishwaPromoVideoPlan('Create a 5-minute VISHWA AI promotional video storyboard', 'en');
  assert.ok(!planMd.includes('|---'), 'Mobile storyboard must NOT use wide Markdown tables');
  assert.ok(planMd.includes('VISHWA AI'));
  assert.ok(planMd.includes('no MP4 video file has been generated'));
  assert.ok(planMd.includes('VN Video Editor'));

  // 2. Live HTTP /api/chat test (English & Gujarati) -> $0 Gemini calls, routeKind === 'local'
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uid = `uid_vidplan_${stamp}`;
  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-vidplan') return { uid, email: 'vidplan@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer token-vidplan' };

  try {
    const enChat = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'Create a 5-minute VISHWA AI promotional video storyboard with Gujarati script and SRT subtitles',
        language: 'en',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(enChat.status, 200);
    assert.equal(enChat.body.usedGemini, false);
    assert.equal(enChat.body.routeKind, 'local');
    const replyEn = (enChat.body.assistantMessage as { content: string }).content;
    assert.ok(replyEn.includes('Scene 12:'));
    assert.ok(!replyEn.includes('|---'));
    assert.ok(replyEn.includes('```srt'));

    const guChat = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'VISHWA AI માટે 5 મિનિટનો પ્રમોશનલ વિડિયો સ્ટોરીબોર્ડ અને સ્ક્રિપ્ટ બનાવો',
        language: 'gu',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(guChat.status, 200);
    assert.equal(guChat.body.usedGemini, false);
    const replyGu = (guChat.body.assistantMessage as { content: string }).content;
    assert.ok(replyGu.includes('કોઈ MP4 વિડિયો ફાઇલ જનરેટ થઈ નથી'));

    const usage = guChat.body.usage as { llmCallsToday: number; estimatedCostUsdToday: number };
    assert.equal(usage.llmCallsToday, 0);
    assert.equal(usage.estimatedCostUsdToday, 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    const dbPath = path.resolve(process.cwd(), 'data', 'vishwa.db');
    const cleanDb = new DatabaseSync(dbPath);
    try {
      cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM agent_runs WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM messages WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM conversations WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(uid);
    } finally {
      cleanDb.close();
    }
    clearModelRouterStateForTest();
  }

  console.log('ALL VIDEO PLANNER MOBILE STORYBOARD TESTS PASSED (0 Gemini / paid API calls)');
}

runTests().catch((err) => {
  console.error('VIDEO PLANNER TEST SUITE FAILED:', err);
  process.exit(1);
});
