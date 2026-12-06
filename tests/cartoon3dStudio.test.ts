import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { createApp } from '../server.ts';
import type { VerifyIdTokenFn } from '../src/server/auth.ts';
import { buildDeterministicCartoonStory } from '../src/server/cartoonStudioService.ts';
import { clearWorkspaceWanWorkerConfig } from '../src/server/wanVideoService.ts';
import type {
  CartoonExportMp4Result,
  CartoonStoryProject,
  WanBatchRenderOutcome,
  WanWorkerConfigStatus,
} from '../src/shared/types.ts';

const execFileAsync = promisify(execFile);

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

async function generateSyntheticClip(
  format: 'webm' | 'mp4',
  color: string,
  tmpDir: string
): Promise<Buffer> {
  const outPath = path.join(tmpDir, `sample_${color}.${format}`);
  const args =
    format === 'webm'
      ? [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=${color}:s=160x120:d=1`,
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=1',
          '-c:v',
          'libvpx',
          '-c:a',
          'libvorbis',
          '-shortest',
          outPath,
        ]
      : [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=${color}:s=160x120:d=1`,
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          outPath,
        ];
  await execFileAsync('/usr/bin/ffmpeg', args, { timeout: 25_000 });
  return fs.readFileSync(outPath);
}

async function run3dTests() {
  console.log('=== 3D CARTOON STUDIO, FFMPEG MP4 & KAGGLE WAN BRIDGE TESTS ===');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zenvora-3d-test-'));

  // 0. Verify workers/kaggle_wan22_worker.py syntax & structure via python3
  await execFileAsync('python3', ['-m', 'py_compile', 'workers/kaggle_wan22_worker.py'], {
    timeout: 10_000,
  });
  const workerPySource = fs.readFileSync(path.resolve('workers/kaggle_wan22_worker.py'), 'utf8');
  assert.ok(workerPySource.includes('WAN_WORKER_TOKEN'), 'Worker must enforce WAN_WORKER_TOKEN');
  assert.ok(workerPySource.includes('hmac.compare_digest'), 'Worker must compare tokens safely');
  assert.ok(workerPySource.includes('evaluate_environment'), 'Worker must check GPU/VRAM/deps');
  assert.ok(workerPySource.includes('TemporaryDirectory'), 'Worker must clean temp directories safely');
  console.log('[PASS] Verified workers/kaggle_wan22_worker.py compiles & includes auth/GPU/VRAM/cleanup');

  // 1. Unit tests: GU/HI/EN automatic story-to-3D generation, species, sit, timeOfDay, soundEffect
  const gu3d = buildDeterministicCartoonStory({
    storyPrompt: 'સાંજે દરબારમાં રાજા સિંહાસન પર બેસે છે અને બીરબલ તથા પોપટ પક્ષી વાત કરે છે.',
    language: 'gu',
    style: '3d',
    renderEngine: '3d-pbr',
    aspectRatio: '16:9',
    sceneCount: 4,
  });
  assert.equal(gu3d.style, '3d');
  assert.equal(gu3d.renderEngine, '3d-pbr');
  assert.ok(gu3d.characters.some((c) => c.hairStyle === 'crown'), 'Should auto-cast King');
  assert.ok(gu3d.characters.some((c) => c.hairStyle === 'turban'), 'Should auto-cast Birbal');
  assert.ok(gu3d.characters.some((c) => c.species === 'bird'), 'Should auto-cast Bird from ગુજરાતી prompt');
  assert.ok(
    gu3d.scenes.some((sc) => sc.actors.some((a) => a.action === 'sit')),
    'Should detect seated posture ("બેસે") cleanly'
  );
  assert.ok(
    gu3d.scenes.some((sc) => sc.timeOfDay === 'golden-hour'),
    'Should detect golden-hour sunset lighting from "સાંજે"'
  );

  const enNightDog = buildDeterministicCartoonStory({
    storyPrompt: 'At starry night in the forest, a brave dog and lion run under thunder and rain.',
    language: 'en',
    renderEngine: '3d-pbr',
    sceneCount: 3,
  });
  assert.ok(enNightDog.characters.some((c) => c.species === 'dog'));
  assert.ok(enNightDog.characters.some((c) => c.species === 'lion'));
  assert.ok(enNightDog.scenes.some((sc) => sc.timeOfDay === 'night'));
  assert.ok(enNightDog.scenes.some((sc) => sc.soundEffect === 'thunder'));

  const guRiverAnimals = buildDeterministicCartoonStory({
    storyPrompt: 'નદી કિનારે બંટી વાંદરો, હરણ અને મીઠુ પોપટ પક્ષી આનંદથી રમે છે.',
    language: 'gu',
    style: '3d',
    renderEngine: '3d-pbr',
    sceneCount: 4,
  });
  assert.ok(guRiverAnimals.characters.some((c) => c.species === 'monkey'), 'Should detect monkey');
  assert.ok(guRiverAnimals.characters.some((c) => c.species === 'deer'), 'Should detect deer');
  assert.ok(guRiverAnimals.characters.some((c) => c.species === 'bird'), 'Should detect bird');
  assert.ok(
    guRiverAnimals.scenes.some((sc) => sc.background === 'river'),
    'Should detect flowing river scene'
  );

  const villageStory = buildDeterministicCartoonStory({
    storyPrompt: 'ગામમાં કિસાન કાકા અને કમલા કાકી પગદંડી પર ચાલીને કૂવા પાસે વાતો કરે છે.',
    language: 'gu',
    style: '3d',
    renderEngine: '3d-pbr',
    sceneCount: 3,
  });
  assert.ok(
    villageStory.scenes.some((sc) => sc.background === 'village'),
    'Should detect village background'
  );
  assert.ok(
    villageStory.characters.some((c) => c.hairStyle === 'turban'),
    'Should cast turbaned villager'
  );
  assert.ok(
    villageStory.characters.some((c) => c.voiceGender === 'female'),
    'Should cast village woman'
  );
  assert.ok(
    villageStory.characters.some((c) => c.shirtColor === '#f8fafc'),
    'Should cast visually distinct village elder'
  );

  const mountainStory = buildDeterministicCartoonStory({
    storyPrompt: 'In the misty mountain valley near a waterfall, an elephant and deer meet a bird.',
    language: 'en',
    style: '3d',
    renderEngine: '3d-pbr',
    sceneCount: 3,
  });
  assert.ok(mountainStory.characters.some((c) => c.species === 'elephant'));
  assert.ok(mountainStory.characters.some((c) => c.species === 'deer'));
  assert.ok(mountainStory.characters.some((c) => c.species === 'bird'));
  assert.ok(
    !mountainStory.characters.some((c) => c.species === 'robot'),
    'Mountain must never false-trigger robot AI substring match'
  );
  assert.ok(
    mountainStory.scenes.some((sc) => sc.background === 'mountain'),
    'Should detect mountain valley background'
  );

  // 2. Security Tests: Invalid URLs, plain HTTP, embedded creds, SSRF private/loopback blocking
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uid = `uid_cartoon3d_${stamp}`;
  const mockVerifier: VerifyIdTokenFn = async (token) => {
    if (token === 'token-3d') return { uid, email: 'studio3d@example.com' };
    throw Object.assign(new Error('Invalid test token'), { code: 'auth/argument-error' });
  };

  const { httpServer: ssrfServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
    allowLoopbackForTest: false,
  });
  await new Promise<void>((resolve) => ssrfServer.listen(0, '127.0.0.1', resolve));
  const ssrfPort = (ssrfServer.address() as AddressInfo).port;
  const ssrfBase = `http://127.0.0.1:${ssrfPort}`;
  try {
    const blockedUrls = [
      'http://127.0.0.1:9999',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5:7860',
      'https://192.168.1.20:7860',
      'http://kaggle-tunnel.example.com',
      'https://user:secret@kaggle-tunnel.example.com',
      'not-a-valid-url',
    ];
    for (const badUrl of blockedUrls) {
      const res = await httpJson(ssrfBase, '/api/cartoon-studio/worker-config', {
        method: 'POST',
        headers: { Authorization: 'Bearer token-3d' },
        body: JSON.stringify({ workerUrl: badUrl, token: 'test-secret-token-1234' }),
      });
      assert.equal(res.status, 400, `URL "${badUrl}" must be rejected with 400`);
    }

    const missingTokenRes = await httpJson(ssrfBase, '/api/cartoon-studio/worker-config', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-3d' },
      body: JSON.stringify({ workerUrl: 'https://valid-tunnel.trycloudflare.com', token: '' }),
    });
    assert.equal(missingTokenRes.status, 400, 'Missing WAN_WORKER_TOKEN must be rejected');
    console.log('[PASS] Verified HTTPS-only, SSRF private/loopback block, and required token validation');
  } finally {
    clearWorkspaceWanWorkerConfig(uid);
    await new Promise<void>((resolve, reject) => ssrfServer.close((err) => (err ? reject(err) : resolve())));
  }

  // 3. Controllable Mock Worker covering Auth 401, Unready CPU, Timeout, 507 VRAM, Fake Video Reject, and Valid MP4 Stitch
  const sampleMp4Red = await generateSyntheticClip('mp4', 'red', tmpDir);
  const sampleMp4Green = await generateSyntheticClip('mp4', 'green', tmpDir);

  let mockBehavior: 'valid' | 'bad-auth' | 'cpu-only' | 'timeout' | 'vram-507' | 'fake-video' | 'redirect' =
    'valid';
  let mockWanCallCount = 0;

  const mockWanFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;

    if (mockBehavior === 'redirect') {
      return new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1:80' } });
    }
    if (mockBehavior === 'bad-auth' || authHeader !== 'Bearer secret-kaggle-token-999') {
      return new Response(JSON.stringify({ detail: 'Invalid WAN_WORKER_TOKEN.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (mockBehavior === 'timeout') {
      throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'AbortError' });
    }

    if (url.endsWith('/health')) {
      if (mockBehavior === 'cpu-only') {
        return new Response(
          JSON.stringify({
            ok: true,
            ready: false,
            gpuAvailable: false,
            gpu: 'CPU-only (No CUDA GPU)',
            vramTotalGb: 0,
            vramFreeGb: 0,
            dependenciesReady: true,
            missingDependencies: [],
            supportedModels: [],
            reason: 'No CUDA GPU detected. Enable GPU T4 x2 or P100 in Kaggle Notebook settings.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          ready: true,
          gpuAvailable: true,
          gpu: 'Tesla T4 x2',
          vramTotalGb: 30.0,
          vramFreeGb: 28.4,
          dependenciesReady: true,
          missingDependencies: [],
          supportedModels: ['wan2.2-ti2v-5b', 'wan2.1-t2v-1.3b'],
          model: 'Wan-AI/Wan2.2-TI2V-5B-Diffusers',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/generate-clip')) {
      if (mockBehavior === 'vram-507') {
        return new Response(
          JSON.stringify({ detail: 'Insufficient GPU VRAM (8.0 GB detected; 12.0 GB required).' }),
          { status: 507, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (mockBehavior === 'fake-video') {
        return new Response(
          JSON.stringify({
            ok: true,
            model: 'fake',
            videoBase64: Buffer.from('not-a-real-mp4-video-payload').toString('base64'),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      mockWanCallCount += 1;
      const body = JSON.parse(String(init?.body || '{}')) as {
        sceneNumber?: number;
        negativePrompt?: string;
        resolution?: string;
        seed?: number;
        referenceImageBase64?: string | null;
      };
      assert.ok(body.sceneNumber && body.sceneNumber >= 1);
      assert.ok(typeof body.negativePrompt === 'string' && body.negativePrompt.length > 0);
      assert.equal(body.seed, 42 + body.sceneNumber - 1);
      const clipBuf = mockWanCallCount % 2 === 1 ? sampleMp4Red : sampleMp4Green;
      return new Response(
        JSON.stringify({
          ok: true,
          model: 'Wan-AI/Wan2.2-TI2V-5B-Diffusers',
          bytes: clipBuf.length,
          videoBase64: clipBuf.toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Not Found', { status: 404 });
  };

  const { httpServer } = await createApp({
    skipVite: true,
    verifyIdToken: mockVerifier,
    projectId: 'test-project',
    allowLoopbackForTest: true,
    wanFetchForTest: mockWanFetch,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer token-3d' };

  try {
    // 3a. Track 1: Generate 3D story + Real Host FFmpeg MP4 export
    const genRes = await httpJson(baseUrl, '/api/cartoon-studio/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        storyPrompt: 'રાજા અને બિરબલ દરબારમાં વાતો કરે છે અને પોપટ નાચે છે.',
        language: 'gu',
        style: '3d',
        renderEngine: '3d-pbr',
        preferLlm: false,
        sceneCount: 2,
      }),
    });
    assert.equal(genRes.status, 200);
    const project3d = genRes.body.project as CartoonStoryProject;
    assert.equal(project3d.renderEngine, '3d-pbr');
    assert.equal(project3d.scenes.length, 2);

    const sampleWebm = await generateSyntheticClip('webm', 'blue', tmpDir);
    const mp4Res = await httpJson(baseUrl, '/api/cartoon-studio/export-mp4', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        videoBase64: sampleWebm.toString('base64'),
        srtText: '1\n00:00:00,000 --> 00:00:01,000\nનમસ્તે! 3D કાર્ટૂન ટેસ્ટ\n',
        filenameBase: 'test-3d-cartoon',
      }),
    });
    assert.equal(mp4Res.status, 200);
    const mp4Body = mp4Res.body as unknown as CartoonExportMp4Result;
    assert.equal(mp4Body.ok, true);
    const outMp4Buf = Buffer.from(mp4Body.videoBase64, 'base64');
    assert.ok(outMp4Buf.includes(Buffer.from('ftyp')));
    const verifiedMp4Path = path.join(tmpDir, 'verified_out.mp4');
    fs.writeFileSync(verifiedMp4Path, outMp4Buf);
    await execFileAsync('/usr/bin/ffmpeg', ['-v', 'error', '-i', verifiedMp4Path, '-f', 'null', '-']);
    console.log(`[PASS] Track 1: 3D generation & Host FFmpeg H.264 MP4 verified (${mp4Body.bytes} bytes)`);

    // 3b. Missing worker configuration behavior
    const unconfProbe = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', {
      method: 'POST',
      headers,
    });
    assert.equal(unconfProbe.status, 200);
    assert.equal(unconfProbe.body.connected, false);
    assert.equal(unconfProbe.body.ready, false);

    const unconfBatch = await httpJson(baseUrl, '/api/cartoon-studio/render-wan-scenes', {
      method: 'POST',
      headers,
      body: JSON.stringify({ project: project3d }),
    });
    assert.equal(unconfBatch.status, 200);
    assert.equal((unconfBatch.body.wanOutcome as WanBatchRenderOutcome).connected, false);
    console.log('[PASS] Verified missing worker configuration state');

    // 3c. Save config & verify credentials NEVER leak into config status or saved projects
    const secretToken = 'secret-kaggle-token-999';
    const saveCfg = await httpJson(baseUrl, '/api/cartoon-studio/worker-config', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workerUrl: 'https://kaggle-wan-demo.trycloudflare.com/secret-path',
        token: secretToken,
        modelPreference: 'wan2.2-ti2v-5b',
      }),
    });
    assert.equal(saveCfg.status, 200);
    const statusObj = saveCfg.body.workerStatus as WanWorkerConfigStatus;
    assert.equal(statusObj.configured, true);
    assert.equal(statusObj.hasToken, true);
    assert.equal(statusObj.workerHost, 'kaggle-wan-demo.trycloudflare.com');
    const serializedStatus = JSON.stringify(saveCfg.body);
    assert.ok(!serializedStatus.includes(secretToken), 'Worker token must never appear in API responses');
    assert.ok(!serializedStatus.includes('secret-path'), 'Full worker URL path must not leak in status');

    // 3d. Auth failure (401), CPU-only unready worker, redirect block, timeout, 507 VRAM, fake video rejection
    mockBehavior = 'bad-auth';
    const badAuthProbe = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', { method: 'POST', headers });
    assert.equal(badAuthProbe.body.connected, false);
    assert.equal(badAuthProbe.body.statusCode, 401);

    mockBehavior = 'redirect';
    const redirectProbe = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', { method: 'POST', headers });
    assert.equal(redirectProbe.body.connected, false);

    mockBehavior = 'cpu-only';
    const cpuProbe = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', { method: 'POST', headers });
    assert.equal(cpuProbe.body.connected, true);
    assert.equal(cpuProbe.body.ready, false);
    assert.ok(String(cpuProbe.body.reason).includes('No CUDA GPU'));

    mockBehavior = 'timeout';
    const timeoutProbe = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', { method: 'POST', headers });
    assert.equal(timeoutProbe.body.connected, false);
    assert.ok(String(timeoutProbe.body.message).toLowerCase().includes('timed out'));

    mockBehavior = 'vram-507';
    const vramBatch = await httpJson(baseUrl, '/api/cartoon-studio/render-wan-scenes', {
      method: 'POST',
      headers,
      body: JSON.stringify({ project: project3d, seed: 42 }),
    });
    const vramOutcome = vramBatch.body.wanOutcome as WanBatchRenderOutcome;
    assert.equal(vramOutcome.ok, false);
    assert.ok(vramOutcome.sceneResults[0]?.error?.includes('507'));

    mockBehavior = 'fake-video';
    const fakeBatch = await httpJson(baseUrl, '/api/cartoon-studio/render-wan-scenes', {
      method: 'POST',
      headers,
      body: JSON.stringify({ project: project3d, seed: 42 }),
    });
    const fakeOutcome = fakeBatch.body.wanOutcome as WanBatchRenderOutcome;
    assert.equal(fakeOutcome.ok, false, 'Fake non-MP4 worker output must be rejected');
    assert.ok(fakeOutcome.sceneResults[0]?.error?.includes('invalid or non-MP4'));
    console.log('[PASS] Verified auth 401, redirect block, CPU-only, timeout, 507 VRAM & fake-video rejection');

    // 3e. Valid /health + valid multi-scene MP4 render + FFmpeg validation + stitch
    mockBehavior = 'valid';
    const probeOk = await httpJson(baseUrl, '/api/cartoon-studio/worker-probe', { method: 'POST', headers });
    assert.equal(probeOk.body.ok, true);
    assert.equal(probeOk.body.connected, true);
    assert.equal(probeOk.body.ready, true);
    assert.equal(probeOk.body.gpuName, 'Tesla T4 x2');
    assert.equal(probeOk.body.vramTotalGb, 30.0);

    const batchOk = await httpJson(baseUrl, '/api/cartoon-studio/render-wan-scenes', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        project: project3d,
        seed: 42,
        negativePrompt: 'blurry, lowres',
        sceneKeyframes: { 1: 'data:image/png;base64,iVBORw0KGgo=' },
      }),
    });
    assert.equal(batchOk.status, 200);
    const wanOutcome = batchOk.body.wanOutcome as WanBatchRenderOutcome;
    assert.equal(wanOutcome.ok, true);
    assert.equal(wanOutcome.readyClipCount, 2);
    assert.equal(wanOutcome.failedClipCount, 0);
    assert.ok(wanOutcome.stitchedVideoUrl?.startsWith('data:video/mp4;base64,'));

    // Validate stitched MP4 bytes with FFmpeg
    const stitchedB64 = wanOutcome.stitchedVideoUrl!.split(',')[1];
    const stitchedPath = path.join(tmpDir, 'wan_stitched_verified.mp4');
    fs.writeFileSync(stitchedPath, Buffer.from(stitchedB64, 'base64'));
    await execFileAsync('/usr/bin/ffmpeg', ['-v', 'error', '-i', stitchedPath, '-f', 'null', '-']);
    console.log('[PASS] Verified authenticated Wan probe, seed/negativePrompt, valid MP4 check & FFmpeg stitch');

    // Verify clear removes worker cleanly
    const delCfg = await httpJson(baseUrl, '/api/cartoon-studio/worker-config', { method: 'DELETE', headers });
    assert.equal(delCfg.status, 200);
    assert.equal((delCfg.body.workerStatus as WanWorkerConfigStatus).configured, false);

    console.log('ALL 3D CARTOON, FFMPEG MP4 & KAGGLE WAN BRIDGE TESTS PASSED!');
  } finally {
    clearWorkspaceWanWorkerConfig(uid);
    fs.rmSync(tmpDir, { recursive: true, force: true });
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

run3dTests().catch((err) => {
  console.error('3D CARTOON TEST SUITE FAILED:', err);
  process.exit(1);
});
