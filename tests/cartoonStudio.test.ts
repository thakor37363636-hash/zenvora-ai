import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import {
  buildDeterministicCartoonStory,
  setCartoonTtsOverrideForTest,
} from '../src/server/cartoonStudioService.ts';
import { setGeminiGenerateOverrideForTest } from '../src/server/gemini.ts';
import {
  clearModelRouterStateForTest,
  setOpenRouterFetchForTest,
} from '../src/server/modelRouter.ts';
import type { CartoonStoryProject, CartoonTtsResult } from '../src/shared/types.ts';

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

  // 1. Unit Tests: Deterministic Gujarati, Hindi, English story-to-cartoon with consistent character roster
  const guStory = buildDeterministicCartoonStory({
    storyPrompt: 'રાજાના દરબારમાં ચતુર બિરબલ અને મીરા એક મજેદાર કોયડો ઉકેલે છે.',
    language: 'gu',
    aspectRatio: '9:16',
    resolution: '1080p',
    sceneCount: 4,
  });
  assert.equal(guStory.language, 'gu');
  assert.equal(guStory.aspectRatio, '9:16');
  assert.equal(guStory.resolution, '1080p');
  assert.equal(guStory.scenes.length, 4);
  assert.ok(guStory.characters.length >= 2);
  const guCharIds = new Set(guStory.characters.map((c) => c.id));
  for (const scene of guStory.scenes) {
    assert.ok(guCharIds.has(scene.speakerCharacterId), 'Speaker must exist in cast roster');
    assert.ok(scene.actors.length >= 2);
    for (const actor of scene.actors) {
      assert.ok(guCharIds.has(actor.characterId), 'Scene actor must reuse cast character ID');
    }
  }

  const hiSquare = buildDeterministicCartoonStory({
    storyPrompt: 'हरे जंगल में हाथी और रोबोट दोस्त नदी किनारे दौड़ लगाते हैं।',
    language: 'hi',
    aspectRatio: '1:1',
    resolution: '720p',
    sceneCount: 3,
  });
  assert.equal(hiSquare.aspectRatio, '1:1');
  assert.equal(hiSquare.scenes.length, 3);
  assert.ok(hiSquare.characters.some((c) => c.species === 'elephant'));
  assert.ok(hiSquare.characters.some((c) => c.species === 'robot'));

  // 2. HTTP Integration Tests
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uid = `uid_cartoon_${stamp}`;
  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-cartoon') return { uid, email: 'cartoon@example.com' };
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
  const headers = { Authorization: 'Bearer token-cartoon' };

  try {
    // 2a. Empty story validation -> 400
    const badRes = await httpJson(baseUrl, '/api/cartoon-studio/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ storyPrompt: '   ' }),
    });
    assert.equal(badRes.status, 400);

    // 2b. Zero-cost local fallback generation + SQLite save
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const localRes = await httpJson(baseUrl, '/api/cartoon-studio/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        storyPrompt: 'ગામની અદાલતમાં રાજુ અને જજ સાહેબની રમૂજી દલીલ ચાલે છે.',
        language: 'gu',
        aspectRatio: '1:1',
        resolution: '1080p',
        preferLlm: false,
      }),
    });
    assert.equal(localRes.status, 200);
    const localProj = localRes.body.project as CartoonStoryProject;
    assert.equal(localProj.engineUsed, 'local-fallback');
    assert.equal(localProj.aspectRatio, '1:1');
    assert.equal(localProj.resolution, '1080p');
    assert.ok(localProj.characters.length >= 2);
    assert.ok(localProj.scenes.length >= 2);

    // 2c. Saved projects list & get from SQLite
    const listRes = await httpJson(baseUrl, '/api/cartoon-studio/projects', { headers });
    assert.equal(listRes.status, 200);
    const projectsList = listRes.body.projects as Array<{ id: string }>;
    assert.ok(projectsList.some((p) => p.id === localProj.id));

    const getRes = await httpJson(baseUrl, `/api/cartoon-studio/projects/${localProj.id}`, {
      headers,
    });
    assert.equal(getRes.status, 200);
    assert.equal((getRes.body.project as CartoonStoryProject).id, localProj.id);

    // 2d. Gemini AI story generation via override
    process.env.GEMINI_API_KEY = 'test-gemini-placeholder';
    setGeminiGenerateOverrideForTest(async () => ({
      text: JSON.stringify({
        title: 'AI બિરબલ સ્ટોરી',
        characters: [
          {
            id: 'c_birbal',
            name: 'બિરબલ',
            role: 'સલાહકાર',
            species: 'human',
            bodyBuild: 'standard',
            hairStyle: 'turban',
            accessory: 'scarf',
            shirtColor: '#0284c7',
            pantsColor: '#0f172a',
            accentColor: '#fbbf24',
            skinTone: '#f4c39a',
            hairColor: '#1e1b2e',
            scale: 1,
            voiceGender: 'male',
            voicePitch: 1.05,
            voiceRate: 1,
            geminiVoiceName: 'Puck',
          },
          {
            id: 'c_king',
            name: 'રાજા',
            role: 'મહારાજા',
            species: 'human',
            bodyBuild: 'broad',
            hairStyle: 'crown',
            accessory: 'mustache',
            shirtColor: '#7e22ce',
            pantsColor: '#4c1d95',
            accentColor: '#fbbf24',
            skinTone: '#f4c39a',
            hairColor: '#1e1b2e',
            scale: 1.08,
            voiceGender: 'male',
            voicePitch: 0.85,
            voiceRate: 0.95,
            geminiVoiceName: 'Charon',
          },
        ],
        scenes: [
          {
            sceneNumber: 1,
            title: 'દરબારમાં પ્રવેશ',
            background: 'darbar',
            durationSec: 5,
            camera: 'zoom-in',
            transition: 'crossfade',
            weather: 'sunbeams',
            speakerCharacterId: 'c_birbal',
            dialogue: 'મહારાજ, આજે હું એક અદભુત કોયડાનો ઉકેલ લાવ્યો છું!',
            caption: 'મહારાજ, આજે હું એક અદભુત કોયડાનો ઉકેલ લાવ્યો છું!',
            actors: [
              { characterId: 'c_birbal', action: 'walk', expression: 'talking', startX: 0.2, targetX: 0.36, yOffset: 0, facing: 1 },
              { characterId: 'c_king', action: 'idle', expression: 'happy', startX: 0.7, targetX: 0.7, yOffset: 0, facing: -1 },
            ],
          },
          {
            sceneNumber: 2,
            title: 'ખુશીનો અંત',
            background: 'darbar',
            durationSec: 4,
            camera: 'zoom-out',
            transition: 'zoom-crossfade',
            weather: 'sunbeams',
            speakerCharacterId: 'c_king',
            dialogue: 'વાહ બિરબલ! તારી બુદ્ધિમત્તાથી સૌ ખુશ થયા!',
            caption: 'વાહ બિરબલ! તારી બુદ્ધિમત્તાથી સૌ ખુશ થયા!',
            actors: [
              { characterId: 'c_birbal', action: 'dance', expression: 'happy', startX: 0.36, targetX: 0.38, yOffset: 0, facing: 1 },
              { characterId: 'c_king', action: 'wave', expression: 'happy', startX: 0.7, targetX: 0.68, yOffset: 0, facing: -1 },
            ],
          },
        ],
      }),
    }) as never);

    const aiRes = await httpJson(baseUrl, '/api/cartoon-studio/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        storyPrompt: 'રાજા અને બિરબલની બુદ્ધિમત્તાની વાર્તા',
        language: 'gu',
        aspectRatio: '16:9',
        preferLlm: true,
      }),
    });
    assert.equal(aiRes.status, 200);
    const aiProj = aiRes.body.project as CartoonStoryProject;
    assert.equal(aiProj.engineUsed, 'gemini');
    assert.equal(aiProj.title, 'AI બિરબલ સ્ટોરી');
    assert.equal(aiProj.characters[0].id, 'c_birbal');
    assert.equal(aiProj.scenes[0].actors[0].action, 'walk');

    // 2e. TTS endpoint: valid mock WAV + clean browser speech fallback when no key
    setCartoonTtsOverrideForTest(async () => ({
      audioBase64: Buffer.from('RIFFdemoWAVEfmt ').toString('base64'),
    }));
    const ttsOk = (await httpJson(baseUrl, '/api/cartoon-studio/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'નમસ્તે મિત્રો!', language: 'gu', voiceName: 'Puck' }),
    })) as { status: number; body: Record<string, unknown> };
    assert.equal(ttsOk.status, 200);
    const ttsData = ttsOk.body as unknown as CartoonTtsResult;
    assert.equal(ttsData.ok, true);
    assert.equal(ttsData.mimeType, 'audio/wav');
    assert.equal(ttsData.fallbackToBrowserSpeech, false);

    setCartoonTtsOverrideForTest(null);
    delete process.env.GEMINI_API_KEY;
    const ttsFallback = await httpJson(baseUrl, '/api/cartoon-studio/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'Hello friends!', language: 'en', voiceName: 'Kore' }),
    });
    assert.equal(ttsFallback.status, 200);
    assert.equal((ttsFallback.body as unknown as CartoonTtsResult).fallbackToBrowserSpeech, true);

    // 2f. Cleanup delete project endpoint
    const delRes = await httpJson(baseUrl, `/api/cartoon-studio/projects/${localProj.id}`, {
      method: 'DELETE',
      headers,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.deleted, true);

    console.log('ALL CARTOON STUDIO SERVER & DB TESTS PASSED');
  } finally {
    setGeminiGenerateOverrideForTest(null);
    setOpenRouterFetchForTest(null);
    setCartoonTtsOverrideForTest(null);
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
      cleanDb.prepare('DELETE FROM cartoon_projects WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM local_usage_daily WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM api_usage_events WHERE workspace_id = ?').run(uid);
      cleanDb.prepare('DELETE FROM verified_workspaces WHERE workspace_id = ?').run(uid);
    } finally {
      cleanDb.close();
    }
  }
}

runTests().catch((err) => {
  console.error('CARTOON STUDIO TEST SUITE FAILED:', err);
  process.exit(1);
});
