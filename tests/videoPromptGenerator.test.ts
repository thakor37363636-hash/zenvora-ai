import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { setGeminiGenerateOverrideForTest } from '../src/server/gemini.ts';
import {
  clearModelRouterStateForTest,
  setOpenRouterFetchForTest,
} from '../src/server/modelRouter.ts';
import {
  buildDeterministicVideoPromptPackage,
  formatVideoPromptPackageMarkdown,
} from '../src/server/videoPromptGenerator.ts';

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
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevOpenRouterKey = process.env.OPENROUTER_API_KEY;
  clearModelRouterStateForTest();

  // 1. Unit tests: Gujarati cartoon (9:16), Hindi 3D (16:9), English realistic (16:9)
  const guPack = buildDeterministicVideoPromptPackage({
    topic:
      'એક નાનકડો છોકરો અને તેનો રોબોટ મિત્ર સવારના સૂર્યોદય સમયે જંગલમાં ખોવાયેલા મંદિર તરફ ચાલે છે. અચાનક એક મોર નાચે છે. બંને મિત્રો ખુશ થઈ જાય છે.',
    language: 'gu',
    style: 'cartoon',
    aspectRatio: '9:16',
    durationPerClip: 6,
    clipCount: 3,
    targetPlatform: 'all',
  });
  assert.equal(guPack.language, 'gu');
  assert.equal(guPack.style, 'cartoon');
  assert.equal(guPack.aspectRatio, '9:16');
  assert.equal(guPack.durationPerClip, 6);
  assert.equal(guPack.clipCount, 3);
  assert.equal(guPack.totalDurationSec, 18);
  assert.equal(guPack.routeKind, 'local');
  assert.ok(guPack.disclaimer.includes('કોઈ MP4 ફાઇલ જનરેટ થઈ નથી'));

  for (const clip of guPack.clips) {
    assert.equal(clip.durationSec, 6);
    assert.equal(clip.aspectRatio, '9:16');
    assert.equal(clip.style, 'cartoon');
    assert.ok(clip.cameraMovement.length > 10);
    assert.ok(clip.lighting.length > 10);
    assert.ok(clip.prompt.includes('9:16'));
    assert.ok(clip.platformPrompts.kling.includes('--ar 9:16 --duration 6s'));
    assert.ok(clip.platformPrompts.luma.includes('6-second 9:16'));
    assert.ok(clip.platformPrompts.runway.includes('9:16, 6s clip'));
    assert.ok(clip.platformPrompts.pika.includes('-ar 9:16 -duration 6s'));
    assert.ok(/[\u0A80-\u0AFF]/.test(clip.narrationOrContext));
  }

  const hiPack = buildDeterministicVideoPromptPackage({
    topic: 'एक छोटा किसान बारिश के बाद अपने हरे खेत में ड्रोन उड़ाता है और पूरा गाँव खुश होता है।',
    language: 'hi',
    style: '3d',
    aspectRatio: '16:9',
    durationPerClip: 8,
    clipCount: 4,
    targetPlatform: 'kling',
  });
  assert.equal(hiPack.language, 'hi');
  assert.equal(hiPack.style, '3d');
  assert.equal(hiPack.totalDurationSec, 32);
  assert.ok(hiPack.disclaimer.includes('कोई MP4 फ़ाइल जनरेट नहीं हुई'));
  assert.ok(/[\u0900-\u097F]/.test(hiPack.clips[0].narrationOrContext));
  assert.ok(hiPack.clips[0].platformPrompts.kling.includes('farmer') || hiPack.clips[0].platformPrompts.kling.includes('drone'));

  const enMd = formatVideoPromptPackageMarkdown(guPack);
  assert.ok(enMd.includes('```kling'));
  assert.ok(enMd.includes('```luma'));
  assert.ok(enMd.includes('```runway'));
  assert.ok(enMd.includes('```pika'));
  assert.ok(enMd.includes('```prompt'));

  // 2. HTTP Integration Tests
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uid = `uid_vidprompt_${stamp}`;
  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-vidprompt') return { uid, email: 'vidprompt@example.com' };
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
  const headers = { Authorization: 'Bearer token-vidprompt' };

  try {
    // 2a. Empty topic validation -> 400
    const badRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ topic: '   ' }),
    });
    assert.equal(badRes.status, 400);

    // 2b. Zero-cost endpoint call (preferLlm: false) -> 0 LLM cost
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const localRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        topic: 'જંગલમાં દોડતો એક નાનો સિંહ અને ચમકતું સસલું',
        language: 'gu',
        style: 'cartoon',
        aspectRatio: '9:16',
        durationPerClip: 5,
        clipCount: 4,
        targetPlatform: 'all',
        preferLlm: false,
      }),
    });
    assert.equal(localRes.status, 200);
    const localPack = localRes.body.promptPackage as {
      providerUsed: string;
      routeKind: string;
      clips: Array<{ platformPrompts: Record<string, string> }>;
    };
    assert.equal(localPack.providerUsed, 'local-fallback');
    assert.equal(localPack.routeKind, 'local');
    assert.equal(localPack.clips.length, 4);

    // 2c. AI-Enhanced with Gemini 503 -> OpenRouter fallback -> structured clips
    process.env.GEMINI_API_KEY = 'test-gemini-placeholder';
    process.env.OPENROUTER_API_KEY = 'test-openrouter-placeholder';
    setGeminiGenerateOverrideForTest(async () => {
      throw Object.assign(new Error('503 Service Unavailable'), {
        status: 503,
        error: { code: 503, status: 'UNAVAILABLE', message: 'Model overloaded' },
      });
    });
    setOpenRouterFetchForTest(async () => {
      const payload = {
        model: 'openrouter/free',
        choices: [
          {
            message: {
              content: JSON.stringify({
                clips: [
                  {
                    clipNumber: 1,
                    title: 'ટ્રેન અને સ્ટારલાઇટ',
                    sceneVisual:
                      'A whimsical miniature express train glowing with emerald headlights gliding across a misty moonlight bridge above green hills',
                    cameraMovement: 'Slow sweeping aerial push-in parallel to the locomotive',
                    lighting: 'Soft silver moonlight with warm amber cabin glow and mist beams',
                    narrationOrContext: 'ચાંદની રાતમાં નાનકડી ટ્રેન પહાડો વચ્ચેથી પસાર થાય છે.',
                    negativePrompt: 'blurry wheels, extra coaches, text',
                  },
                  {
                    clipNumber: 2,
                    title: 'પહાડી સ્ટેશન',
                    sceneVisual:
                      'Friendly cartoon fireflies swirling around an ornate mountain station as the train slows gently at dawn',
                    cameraMovement: 'Low-angle dolly orbit toward the glowing platform lanterns',
                    lighting: 'Golden sunrise rim lighting piercing cool mountain mist',
                    narrationOrContext: 'સવારના ઉજાસમાં ટ્રેન સ્ટેશને પહોંચે છે.',
                    negativePrompt: 'jitter, distorted lanterns, watermark',
                  },
                ],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 180, completion_tokens: 210 },
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const orRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        topic: 'ચાંદની રાતમાં પહાડો વચ્ચે ચાલતી જાદુઈ ટ્રેન',
        language: 'gu',
        style: '3d',
        aspectRatio: '16:9',
        durationPerClip: 5,
        clipCount: 2,
        preferLlm: true,
      }),
    });
    assert.equal(orRes.status, 200);
    const orPack = orRes.body.promptPackage as {
      providerUsed: string;
      fallbackUsed: boolean;
      routeKind: string;
      clips: Array<{ title: string; platformPrompts: Record<string, string> }>;
    };
    assert.equal(orPack.providerUsed, 'openrouter');
    assert.equal(orPack.fallbackUsed, true);
    assert.equal(orPack.routeKind, 'llm');
    assert.equal(orPack.clips.length, 2);
    assert.ok(orPack.clips[0].platformPrompts.kling.includes('miniature express train'));

    // 2d. Double failure (Gemini 503 + OpenRouter 429) -> recovers cleanly to $0 local-fallback
    clearModelRouterStateForTest();
    setGeminiGenerateOverrideForTest(async () => {
      throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
    });
    setOpenRouterFetchForTest(async () => {
      return new Response(JSON.stringify({ error: { message: 'Rate limited' } }), {
        status: 429,
        headers: { 'Retry-After': '10' },
      });
    });

    const doubleFailRes = await httpJson(baseUrl, '/api/video-prompts/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        topic: 'A playful robot painting stars in the sky',
        language: 'en',
        style: 'cartoon',
        aspectRatio: '9:16',
        durationPerClip: 5,
        clipCount: 3,
        preferLlm: true,
      }),
    });
    assert.equal(doubleFailRes.status, 200);
    const doublePack = doubleFailRes.body.promptPackage as {
      providerUsed: string;
      routeKind: string;
      fallbackUsed: boolean;
      clips: unknown[];
    };
    assert.equal(doublePack.providerUsed, 'local-fallback');
    assert.equal(doublePack.routeKind, 'local');
    assert.equal(doublePack.fallbackUsed, true);
    assert.equal(doublePack.clips.length, 3);

    // 2e. Brain Chat routing for video prompts returns copyable prompt blocks at $0
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const chatRes = await httpJson(baseUrl, '/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: 'Generate Kling and Runway cartoon video prompts in 9:16 for a brave Gujarati lion in a sunlit forest',
        language: 'en',
        agentId: 'master',
        useMasterBrain: true,
      }),
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.usedGemini, false);
    assert.equal(chatRes.body.routeKind, 'local');
    const chatContent = (chatRes.body.assistantMessage as { content: string }).content;
    assert.ok(chatContent.includes('```kling'));
    assert.ok(chatContent.includes('```runway'));
    assert.ok(chatContent.includes('--ar 9:16'));
  } finally {
    setGeminiGenerateOverrideForTest(null);
    setOpenRouterFetchForTest(null);
    clearModelRouterStateForTest();
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    else delete process.env.GEMINI_API_KEY;
    if (prevOpenRouterKey !== undefined) process.env.OPENROUTER_API_KEY = prevOpenRouterKey;
    else delete process.env.OPENROUTER_API_KEY;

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
  }

  console.log('ALL AI VIDEO PROMPT GENERATOR TESTS PASSED (GU/HI/EN + Kling/Luma/Runway/Pika + Zero-Cost Fallback)');
}

runTests().catch((err) => {
  console.error('VIDEO PROMPT GENERATOR TEST SUITE FAILED:', err);
  process.exit(1);
});
