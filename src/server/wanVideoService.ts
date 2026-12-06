import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CartoonExportMp4Result,
  CartoonStoryProject,
  LanguageCode,
  WanBatchRenderOutcome,
  WanSceneRenderResult,
  WanWorkerConfigStatus,
} from '../shared/types.ts';
import { validateBrowserUrl } from './browserAgent.ts';

const FFMPEG_BIN = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

function runFfmpeg(args: string[], timeoutMs = 45_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG_BIN, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`FFmpeg timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    proc.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

// ============================================================================
// TRACK 1: HOST FFMPEG REAL MP4 (H.264 + AAC + MOV_TEXT SUBTITLES) TRANSCODER
// ============================================================================

export async function transcodeCartoonVideoToMp4(params: {
  videoBase64: string;
  srtText?: string;
  filenameBase?: string;
}): Promise<CartoonExportMp4Result> {
  const cleanB64 = params.videoBase64
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!cleanB64) {
    throw new Error('Empty video payload received for MP4 conversion.');
  }

  const inputBuffer = Buffer.from(cleanB64, 'base64');
  if (inputBuffer.length < 64) {
    throw new Error('Captured video buffer is too small to transcode.');
  }
  if (inputBuffer.length > 36 * 1024 * 1024) {
    throw new Error('Video upload exceeds 36 MB MP4 conversion limit.');
  }

  const safeBase =
    (params.filenameBase || 'zenvora-cartoon-3d')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'zenvora-cartoon-3d';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zenvora-mp4-'));
  const inputPath = path.join(tmpDir, 'input.webm');
  const srtPath = path.join(tmpDir, 'subtitles.srt');
  const outputPath = path.join(tmpDir, `${safeBase}.mp4`);

  try {
    fs.writeFileSync(inputPath, inputBuffer);
    const hasSrt = typeof params.srtText === 'string' && params.srtText.trim().length > 0;
    if (hasSrt) {
      fs.writeFileSync(srtPath, params.srtText!, 'utf8');
    }

    const buildArgs = (includeSubtitles: boolean) => {
      const args = ['-y', '-fflags', '+genpts', '-i', inputPath];
      if (includeSubtitles) {
        args.push('-i', srtPath);
      }
      args.push(
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        ...(includeSubtitles ? ['-map', '1:s:0'] : []),
        '-vsync',
        'cfr',
        '-r',
        '30',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        ...(includeSubtitles ? ['-c:s', 'mov_text'] : []),
        '-max_muxing_queue_size',
        '1024',
        '-movflags',
        '+faststart',
        outputPath
      );
      return args;
    };

    try {
      await runFfmpeg(buildArgs(hasSrt), 45_000);
    } catch (firstErr) {
      if (!hasSrt) throw firstErr;
      await runFfmpeg(buildArgs(false), 45_000);
    }

    const outBuf = fs.readFileSync(outputPath);
    if (outBuf.length === 0) {
      throw new Error('FFmpeg produced an empty MP4 file.');
    }

    return {
      ok: true,
      mimeType: 'video/mp4',
      filename: `${safeBase}.mp4`,
      videoBase64: outBuf.toString('base64'),
      bytes: outBuf.length,
      encoder: 'ffmpeg-libx264-aac',
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ============================================================================
// TRACK 2: OPTIONAL FREE KAGGLE WAN 2.2 / WAN 2.1 GPU WORKER BRIDGE
// ============================================================================

interface WorkspaceWanConfig {
  workerUrl: string;
  workerHost: string;
  token: string;
  modelPreference: 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b';
}

const workspaceWanConfigs = new Map<string, WorkspaceWanConfig>();

async function validateWorkerTargetUrl(
  rawUrl: string,
  options?: { allowLoopbackForTest?: boolean }
): Promise<{ ok: boolean; url?: string; hostname?: string; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid worker URL format. Use an https:// tunnel URL.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Worker URL must not contain embedded username/password credentials.' };
  }

  const isLoopbackHost =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '[::1]';

  if (parsed.protocol !== 'https:' && !(options?.allowLoopbackForTest && isLoopbackHost && parsed.protocol === 'http:')) {
    return {
      ok: false,
      reason: 'External Kaggle Wan worker URL must use HTTPS (e.g., https://xxxx.trycloudflare.com).',
    };
  }

  const ssrfCheck = await validateBrowserUrl(rawUrl, {
    allowLoopbackForTest: options?.allowLoopbackForTest,
  });
  if (!ssrfCheck.ok || !ssrfCheck.url) {
    return {
      ok: false,
      reason: ssrfCheck.reason || 'Worker URL blocked by server security policy.',
    };
  }

  return {
    ok: true,
    url: ssrfCheck.url.replace(/\/+$/, ''),
    hostname: ssrfCheck.hostname || parsed.hostname,
  };
}

function isValidMp4Buffer(buf: Buffer): boolean {
  return buf.length >= 512 && buf.subarray(0, 64).includes(Buffer.from('ftyp'));
}

function extractWorkerErrorDetail(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const detail =
      typeof parsed.detail === 'string'
        ? parsed.detail
        : typeof parsed.error === 'string'
        ? parsed.error
        : '';
    if (detail) return `Worker HTTP ${status}: ${detail}`;
  } catch {
    // Non-JSON response body
  }
  return `Worker HTTP ${status}`;
}

function resolveActiveWanConfig(workspaceId?: string): {
  workerUrl: string | null;
  workerHost?: string;
  token: string | null;
  modelPreference: 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b';
  keySource: 'session' | 'env' | 'none';
} {
  const ws = workspaceId?.trim();
  if (ws) {
    const cfg = workspaceWanConfigs.get(ws);
    if (cfg) {
      return {
        workerUrl: cfg.workerUrl,
        workerHost: cfg.workerHost,
        token: cfg.token,
        modelPreference: cfg.modelPreference,
        keySource: 'session',
      };
    }
  }

  const envUrl = process.env.WAN_WORKER_URL?.trim() || null;
  const envToken = process.env.WAN_WORKER_TOKEN?.trim() || null;
  const envPref =
    process.env.WAN_MODEL_PREFERENCE === 'wan2.1-t2v-1.3b'
      ? 'wan2.1-t2v-1.3b'
      : 'wan2.2-ti2v-5b';

  if (envUrl) {
    let workerHost: string | undefined;
    try {
      workerHost = new URL(envUrl).hostname;
    } catch {
      workerHost = undefined;
    }
    return {
      workerUrl: envUrl,
      workerHost,
      token: envToken,
      modelPreference: envPref,
      keySource: 'env',
    };
  }

  return {
    workerUrl: null,
    token: null,
    modelPreference: envPref,
    keySource: 'none',
  };
}

export function getWanWorkerConfigStatus(workspaceId?: string): WanWorkerConfigStatus {
  const resolved = resolveActiveWanConfig(workspaceId);
  return {
    configured: Boolean(resolved.workerUrl && resolved.token),
    hasWorkerUrl: Boolean(resolved.workerUrl),
    hasToken: Boolean(resolved.token),
    ...(resolved.workerHost ? { workerHost: resolved.workerHost } : {}),
    modelPreference: resolved.modelPreference,
    keySource: resolved.keySource,
  };
}

export async function setWorkspaceWanWorkerConfig(
  workspaceId: string,
  input: {
    workerUrl?: string;
    token?: string;
    modelPreference?: 'wan2.2-ti2v-5b' | 'wan2.1-t2v-1.3b';
    allowLoopbackForTest?: boolean;
  }
): Promise<{ ok: boolean; status: WanWorkerConfigStatus; error?: string }> {
  const ws = workspaceId.trim();
  if (!ws) {
    return { ok: false, status: getWanWorkerConfigStatus(), error: 'Workspace ID is required.' };
  }

  const rawUrl = typeof input.workerUrl === 'string' ? input.workerUrl.trim() : '';
  if (!rawUrl) {
    return {
      ok: false,
      status: getWanWorkerConfigStatus(ws),
      error: 'Please enter a Kaggle Wan 2.2 / 2.1 HTTPS tunnel URL (e.g., https://xxxx.trycloudflare.com).',
    };
  }

  const urlCheck = await validateWorkerTargetUrl(rawUrl, {
    allowLoopbackForTest: input.allowLoopbackForTest,
  });
  if (!urlCheck.ok || !urlCheck.url) {
    return {
      ok: false,
      status: getWanWorkerConfigStatus(ws),
      error: urlCheck.reason || 'Worker URL blocked by security policy.',
    };
  }

  const envFallbackToken = process.env.WAN_WORKER_TOKEN?.trim() || '';
  const cleanToken =
    typeof input.token === 'string' && input.token.trim()
      ? input.token.trim().slice(0, 256)
      : envFallbackToken;

  if (!cleanToken) {
    return {
      ok: false,
      status: getWanWorkerConfigStatus(ws),
      error: 'WAN_WORKER_TOKEN is required to authenticate with the Kaggle worker.',
    };
  }

  const modelPreference =
    input.modelPreference === 'wan2.1-t2v-1.3b' ? 'wan2.1-t2v-1.3b' : 'wan2.2-ti2v-5b';

  workspaceWanConfigs.set(ws, {
    workerUrl: urlCheck.url,
    workerHost: urlCheck.hostname || new URL(urlCheck.url).hostname,
    token: cleanToken,
    modelPreference,
  });

  return { ok: true, status: getWanWorkerConfigStatus(ws) };
}

export function clearWorkspaceWanWorkerConfig(workspaceId: string): WanWorkerConfigStatus {
  const ws = workspaceId.trim();
  if (ws) workspaceWanConfigs.delete(ws);
  return getWanWorkerConfigStatus(ws);
}

export async function probeWanWorker(
  workspaceId: string,
  options?: { allowLoopbackForTest?: boolean; fetchImpl?: typeof fetch }
): Promise<import('../shared/types.ts').WanWorkerProbeResult> {
  const cfg = resolveActiveWanConfig(workspaceId);
  if (!cfg.workerUrl || !cfg.token) {
    return {
      ok: false,
      connected: false,
      ready: false,
      message:
        'No Kaggle Wan 2.2/2.1 HTTPS worker URL and token configured. Track 1 built-in 3D Three.js Studio works offline without external GPUs.',
    };
  }

  const check = await validateWorkerTargetUrl(cfg.workerUrl, {
    allowLoopbackForTest: options?.allowLoopbackForTest,
  });
  if (!check.ok || !check.url) {
    return {
      ok: false,
      connected: false,
      ready: false,
      workerHost: cfg.workerHost,
      message: check.reason || 'Worker URL rejected by security policy.',
    };
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchImpl(`${check.url}/health`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${cfg.token}`,
      },
      redirect: 'manual',
      signal: controller.signal,
    });

    if (res.status >= 300 && res.status < 400) {
      return {
        ok: false,
        connected: false,
        ready: false,
        statusCode: res.status,
        workerHost: cfg.workerHost,
        message: 'Worker returned an HTTP redirect, which is blocked for security reasons.',
      };
    }

    const rawText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        connected: false,
        ready: false,
        statusCode: res.status,
        workerHost: cfg.workerHost,
        message: 'Authentication rejected (HTTP 401/403). Check your WAN_WORKER_TOKEN.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        connected: false,
        ready: false,
        statusCode: res.status,
        workerHost: cfg.workerHost,
        message: extractWorkerErrorDetail(rawText, res.status),
      };
    }

    const body = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;
    const gpuAvailable = typeof body.gpuAvailable === 'boolean' ? body.gpuAvailable : Boolean(body.gpu);
    const dependenciesReady =
      typeof body.dependenciesReady === 'boolean' ? body.dependenciesReady : true;
    const ready = typeof body.ready === 'boolean' ? body.ready : gpuAvailable && dependenciesReady;
    const gpuName = typeof body.gpu === 'string' ? body.gpu : undefined;
    const vramTotalGb = typeof body.vramTotalGb === 'number' ? body.vramTotalGb : undefined;
    const vramFreeGb = typeof body.vramFreeGb === 'number' ? body.vramFreeGb : undefined;
    const missingDependencies = Array.isArray(body.missingDependencies)
      ? body.missingDependencies.filter((v): v is string => typeof v === 'string')
      : undefined;
    const supportedModels = Array.isArray(body.supportedModels)
      ? body.supportedModels.filter((v): v is string => typeof v === 'string')
      : undefined;
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    const modelLoaded = typeof body.model === 'string' ? body.model : cfg.modelPreference;

    return {
      ok: ready,
      connected: true,
      ready,
      gpuAvailable,
      workerHost: cfg.workerHost,
      gpuName,
      vramTotalGb,
      vramFreeGb,
      dependenciesReady,
      missingDependencies,
      supportedModels,
      modelLoaded,
      reason,
      statusCode: res.status,
      message: ready
        ? `Ready on ${cfg.workerHost} (${gpuName || 'CUDA GPU'}${vramTotalGb ? `, ${vramTotalGb} GB VRAM` : ''}).`
        : reason || `Worker reachable (${cfg.workerHost}) but not GPU-ready for Wan inference.`,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'AbortError' || /abort|timed? out/i.test(err.message));
    return {
      ok: false,
      connected: false,
      ready: false,
      workerHost: cfg.workerHost,
      message: isTimeout
        ? 'Kaggle Wan worker health check timed out (10s). Check that the tunnel & notebook are still running.'
        : err instanceof Error
        ? `Kaggle Wan worker unreachable (${err.message}). Built-in 3D Three.js Studio remains ready.`
        : 'Kaggle Wan worker unreachable.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function renderWanScenesBatch(params: {
  workspaceId: string;
  project: CartoonStoryProject;
  sceneKeyframes?: Record<number, string>;
  negativePrompt?: string;
  seed?: number;
  language?: LanguageCode;
  allowLoopbackForTest?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<WanBatchRenderOutcome> {
  const batchStart = Date.now();
  const cfg = resolveActiveWanConfig(params.workspaceId);
  const lang = params.language ?? params.project.language ?? 'gu';
  const fallbackNotice =
    lang === 'gu'
      ? 'Built-in 3D Three.js PBR Studio સંપૂર્ણ ફ્રી છે અને કોઈપણ બાહ્ય GPU વગર તરત ચાલે છે.'
      : lang === 'hi'
      ? 'Built-in 3D Three.js PBR Studio पूरी तरह फ्री है और बिना किसी बाहरी GPU के तुरंत चलता है।'
      : 'Built-in Three.js 3D PBR Studio remains 100% ready offline without external GPUs.';

  if (!cfg.workerUrl || !cfg.token) {
    return {
      ok: false,
      connected: false,
      readyClipCount: 0,
      failedClipCount: 0,
      sceneResults: [],
      message:
        'Optional Kaggle Wan 2.2 / 2.1 worker HTTPS URL and WAN_WORKER_TOKEN are not configured. Follow workers/README.md to launch your own Kaggle GPU worker.',
      fallbackNotice,
    };
  }

  const check = await validateWorkerTargetUrl(cfg.workerUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });
  if (!check.ok || !check.url) {
    return {
      ok: false,
      connected: false,
      readyClipCount: 0,
      failedClipCount: 0,
      workerHost: cfg.workerHost,
      sceneResults: [],
      message: check.reason || 'Worker URL blocked by security policy.',
      fallbackNotice,
    };
  }

  const baseUrl = check.url;
  const fetchImpl = params.fetchImpl ?? fetch;
  const charMap = new Map(params.project.characters.map((c) => [c.id, c]));
  const sceneResults: WanSceneRenderResult[] = [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zenvora-wan-'));
  const clipFiles: string[] = [];
  const negativePrompt = (
    params.negativePrompt?.trim() ||
    'blurry, watermark, static image, distorted faces, text overlay'
  ).slice(0, 1000);
  const wanResolution = params.project.resolution === '720p' ? '720p' : '480p';

  try {
    for (const scene of params.project.scenes) {
      const t0 = Date.now();
      const speaker = charMap.get(scene.speakerCharacterId);
      const actorDesc = scene.actors
        .map((a) => {
          const c = charMap.get(a.characterId);
          return c ? `${c.name} (${c.species}, ${c.shirtColor} outfit) doing ${a.action}` : '';
        })
        .filter(Boolean)
        .join(', ');

      const visualPrompt = `3D Pixar-style animated cartoon movie shot, ${scene.background} environment, ${
        scene.timeOfDay || 'day'
      } lighting, ${scene.camera} camera, ${actorDesc}, speaker ${
        speaker?.name || ''
      }, smooth cinematic 3D character animation, high detail.`.slice(0, 2000);

      const refImageBase64 = params.sceneKeyframes?.[scene.sceneNumber] ?? null;
      const sceneSeed =
        typeof params.seed === 'number' && Number.isFinite(params.seed)
          ? Math.max(0, Math.min(2_147_483_647, Math.trunc(params.seed) + scene.sceneNumber - 1))
          : undefined;
      const clampedDuration = Math.max(1, Math.min(10, Math.round(scene.durationSec || 4)));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 120_000);

      try {
        const res = await fetchImpl(`${baseUrl}/generate-clip`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.token}`,
          },
          body: JSON.stringify({
            model: cfg.modelPreference,
            sceneNumber: scene.sceneNumber,
            prompt: visualPrompt,
            negativePrompt,
            aspectRatio: params.project.aspectRatio,
            resolution: wanResolution,
            durationSec: clampedDuration,
            ...(sceneSeed !== undefined ? { seed: sceneSeed } : {}),
            referenceImageBase64: refImageBase64,
          }),
          redirect: 'manual',
          signal: controller.signal,
        });

        if (res.status >= 300 && res.status < 400) {
          sceneResults.push({
            sceneNumber: scene.sceneNumber,
            ok: false,
            error: 'Worker returned an HTTP redirect, blocked for security.',
            latencyMs: Date.now() - t0,
          });
          continue;
        }

        const rawText = await res.text().catch(() => '');
        if (!res.ok) {
          sceneResults.push({
            sceneNumber: scene.sceneNumber,
            ok: false,
            error: extractWorkerErrorDetail(rawText, res.status),
            latencyMs: Date.now() - t0,
          });
          continue;
        }

        const data = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;
        const clipB64 = typeof data.videoBase64 === 'string' ? data.videoBase64.trim() : '';
        if (!clipB64) {
          sceneResults.push({
            sceneNumber: scene.sceneNumber,
            ok: false,
            error: 'Worker did not return generated MP4 video bytes.',
            latencyMs: Date.now() - t0,
          });
          continue;
        }

        const decodedBuf = Buffer.from(clipB64, 'base64');
        if (!isValidMp4Buffer(decodedBuf)) {
          sceneResults.push({
            sceneNumber: scene.sceneNumber,
            ok: false,
            error: 'Worker returned invalid or non-MP4 video output.',
            latencyMs: Date.now() - t0,
          });
          continue;
        }

        const clipPath = path.join(tmpDir, `scene_${scene.sceneNumber}.mp4`);
        fs.writeFileSync(clipPath, decodedBuf);
        clipFiles.push(clipPath);

        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          ok: true,
          modelUsed: typeof data.model === 'string' ? data.model : cfg.modelPreference,
          videoUrl: `data:video/mp4;base64,${clipB64}`,
          durationSec: clampedDuration,
          resolution: wanResolution,
          seed: sceneSeed,
          bytes: decodedBuf.length,
          latencyMs: Date.now() - t0,
        });
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === 'AbortError' || /abort|timed? out/i.test(err.message));
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          ok: false,
          error: isTimeout
            ? 'Worker clip request timed out (120s).'
            : err instanceof Error
            ? err.message
            : 'Worker request failed',
          latencyMs: Date.now() - t0,
        });
      } finally {
        clearTimeout(timer);
      }
    }

    let stitchedVideoUrl: string | undefined;
    if (clipFiles.length >= 2) {
      const concatListPath = path.join(tmpDir, 'concat.txt');
      fs.writeFileSync(
        concatListPath,
        clipFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'),
        'utf8'
      );
      const stitchedPath = path.join(tmpDir, 'stitched.mp4');
      await runFfmpeg(
        ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', stitchedPath],
        45_000
      );
      const stitchedBuf = fs.readFileSync(stitchedPath);
      if (isValidMp4Buffer(stitchedBuf) && stitchedBuf.length <= 28 * 1024 * 1024) {
        stitchedVideoUrl = `data:video/mp4;base64,${stitchedBuf.toString('base64')}`;
      }
    } else if (clipFiles.length === 1) {
      stitchedVideoUrl = sceneResults.find((r) => r.ok && r.videoUrl)?.videoUrl;
    }

    const readyClipCount = sceneResults.filter((r) => r.ok).length;
    const failedClipCount = sceneResults.length - readyClipCount;
    const firstFailure = sceneResults.find((r) => !r.ok)?.error;

    return {
      ok: readyClipCount > 0,
      connected: readyClipCount > 0 || sceneResults.some((r) => Boolean(r.error && !/fetch|unreachable/i.test(r.error))),
      workerHost: cfg.workerHost,
      modelUsed: cfg.modelPreference,
      readyClipCount,
      failedClipCount,
      durationMs: Date.now() - batchStart,
      ...(stitchedVideoUrl ? { stitchedVideoUrl } : {}),
      sceneResults,
      message:
        readyClipCount > 0
          ? `Wan AI worker rendered ${readyClipCount}/${params.project.scenes.length} valid MP4 scene clips${failedClipCount > 0 ? ` (${failedClipCount} failed: ${firstFailure || 'check scene list'})` : ''}.`
          : firstFailure || 'Kaggle Wan worker did not return rendered clips. Check GPU readiness and tunnel URL.',
      fallbackNotice,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
