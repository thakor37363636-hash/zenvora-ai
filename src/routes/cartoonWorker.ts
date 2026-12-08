import express from "express";
import type { Request, Response } from "express";
import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export interface CartoonJobRequest {
  prompt: string;
  language?: string;
  scenes?: number;
  fps?: number;
  durationPerScene?: number;
  width?: number;
  height?: number;
  steps?: number;
  seed?: number;
  part?: number;
  totalParts?: number;
  modelId?: string;
  renderMp4?: boolean;
  dryRun?: boolean;
}

export interface CartoonJobRecord {
  jobId: string;
  status: "queued" | "running" | "completed" | "failed";
  createdAt: string;
  updatedAt: string;
  request: CartoonJobRequest;
  outputDir: string;
  manifestPath: string;
  manifest?: unknown;
  videoPath?: string | null;
  error?: string | null;
}

const jobs = new Map<string, CartoonJobRecord>();

const WORKER_SCRIPT = process.env.CARTOON_WORKER_PATH || "workers/kaggle_wan22_worker.py";
const OUTPUT_ROOT = process.env.CARTOON_OUTPUT_ROOT || "/tmp/zenvora-cartoon-jobs";
const KAGGLE_BRIDGE_URL = process.env.KAGGLE_BRIDGE_URL || "";

async function runLocalWorkerJob(job: CartoonJobRecord): Promise<void> {
  job.status = "running";
  job.updatedAt = new Date().toISOString();

  await fs.mkdir(job.outputDir, { recursive: true });

  const req = job.request;
  const args: string[] = [
    WORKER_SCRIPT,
    "--prompt", req.prompt,
    "--language", req.language ?? "gu",
    "--scenes", String(req.scenes ?? 4),
    "--fps", String(req.fps ?? 24),
    "--duration-per-scene", String(req.durationPerScene ?? 3),
    "--width", String(req.width ?? 832),
    "--height", String(req.height ?? 480),
    "--steps", String(req.steps ?? 25),
    "--seed", String(req.seed ?? 42),
    "--part", String(req.part ?? 1),
    "--total-parts", String(req.totalParts ?? 1),
    "--output-dir", job.outputDir,
  ];

  if (req.modelId) {
    args.push("--model-id", req.modelId);
  }
  if (req.renderMp4 !== false && !req.dryRun) {
    args.push("--render-mp4");
  }
  if (req.dryRun) {
    args.push("--dry-run");
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn("python3", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderrBuf = "";

    child.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString();
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderrBuf.trim() || `Worker exited with code ${code}`));
    });
  });

  const rawManifest = await fs.readFile(job.manifestPath, "utf-8");
  const parsedManifest = JSON.parse(rawManifest) as { final_video?: string | null };

  job.manifest = parsedManifest;
  job.videoPath = parsedManifest.final_video || null;
  job.status = "completed";
  job.updatedAt = new Date().toISOString();
}

export function createCartoonWorkerRouter(): express.Router {
  const router = express.Router();

  router.post("/api/cartoon-jobs", async (req: Request, res: Response) => {
    const body = (req.body || {}) as CartoonJobRequest;
    if (!body.prompt || typeof body.prompt !== "string" || !body.prompt.trim()) {
      res.status(400).json({ ok: false, error: "prompt is required" });
      return;
    }

    const jobId = crypto.randomUUID();
    const now = new Date().toISOString();
    const outputDir = path.join(OUTPUT_ROOT, jobId);
    const manifestPath = path.join(outputDir, "cartoon_job_plan.json");

    const record: CartoonJobRecord = {
      jobId,
      status: "queued",
      createdAt: now,
      updatedAt: now,
      request: {
        prompt: body.prompt.trim(),
        language: body.language ?? "gu",
        scenes: body.scenes ?? 4,
        fps: body.fps ?? 24,
        durationPerScene: body.durationPerScene ?? 3,
        width: body.width ?? 832,
        height: body.height ?? 480,
        steps: body.steps ?? 25,
        seed: body.seed ?? 42,
        part: body.part ?? 1,
        totalParts: body.totalParts ?? 1,
        modelId: body.modelId ?? "",
        renderMp4: body.renderMp4 ?? true,
        dryRun: body.dryRun ?? false,
      },
      outputDir,
      manifestPath,
      videoPath: null,
      error: null,
    };

    jobs.set(jobId, record);

    if (KAGGLE_BRIDGE_URL) {
      fetch(`${KAGGLE_BRIDGE_URL.replace(/\/$/, "")}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, ...record.request }),
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(`Bridge HTTP ${r.status}`);
          record.status = "running";
          record.updatedAt = new Date().toISOString();
        })
        .catch((err: unknown) => {
          record.status = "failed";
          record.error = err instanceof Error ? err.message : String(err);
          record.updatedAt = new Date().toISOString();
        });
    } else {
      runLocalWorkerJob(record).catch((err: unknown) => {
        record.status = "failed";
        record.error = err instanceof Error ? err.message : String(err);
        record.updatedAt = new Date().toISOString();
      });
    }

    res.status(202).json({
      ok: true,
      jobId,
      status: record.status,
      statusUrl: `/api/cartoon-jobs/${jobId}`,
      videoUrl: `/api/cartoon-jobs/${jobId}/video`,
    });
  });

  router.get("/api/cartoon-jobs/:jobId", async (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: "Job not found" });
      return;
    }

    if (KAGGLE_BRIDGE_URL && job.status === "running") {
      try {
        const r = await fetch(`${KAGGLE_BRIDGE_URL.replace(/\/$/, "")}/jobs/${job.jobId}`);
        if (r.ok) {
          const remote = (await r.json()) as Partial<CartoonJobRecord>;
          if (remote.status) job.status = remote.status;
          if (remote.manifest) job.manifest = remote.manifest;
          if (remote.videoPath) job.videoPath = remote.videoPath;
          if (remote.error) job.error = remote.error;
          job.updatedAt = new Date().toISOString();
        }
      } catch {
        // Temporary network glitch during polling shouldn't drop the job record
      }
    }

    res.json({
      ok: true,
      jobId: job.jobId,
      status: job.status,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      manifest: job.manifest ?? null,
      hasVideo: Boolean(job.videoPath),
      videoUrl: job.videoPath ? `/api/cartoon-jobs/${job.jobId}/video` : null,
      error: job.error,
    });
  });

  router.get("/api/cartoon-jobs/:jobId/video", async (req: Request, res: Response) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: "Job not found" });
      return;
    }

    if (KAGGLE_BRIDGE_URL) {
      const bridgeVideoUrl = `${KAGGLE_BRIDGE_URL.replace(/\/$/, "")}/jobs/${job.jobId}/video`;
      res.redirect(bridgeVideoUrl);
      return;
    }

    if (job.status !== "completed" || !job.videoPath) {
      res.status(409).json({ ok: false, error: "Video is not ready yet", status: job.status });
      return;
    }

    res.sendFile(path.resolve(job.videoPath));
  });

  return router;
    }
              
