import argparse
import json
import shutil
import sys
from pathlib import Path
import torch


CAMERA_PRESETS = [
    "3D cinematic establishing tracking shot",
    "expressive 3D character medium close-up with subtle head tilt",
    "dynamic 3D over-the-shoulder action shot",
    "warm 3D wide storytelling shot with depth of field",
]


def build_scenes(
    prompt: str,
    scenes: int,
    fps: int,
    duration_per_scene: int,
    part: int,
    total_parts: int,
    seed: int,
) -> list[dict]:
    items = []
    for idx in range(1, scenes + 1):
        cam = CAMERA_PRESETS[(idx - 1) % len(CAMERA_PRESETS)]
        scene_seed = seed + idx
        items.append({
            "part": part,
            "total_parts": total_parts,
            "scene": idx,
            "seed": scene_seed,
            "fps": fps,
            "duration_sec": duration_per_scene,
            "frames": fps * duration_per_scene,
            "camera": cam,
            "style": "high-realism 3D cartoon animation, expressive eyes and gestures, smooth motion, rich textures",
            "lighting": "vibrant 3D animated lighting, soft key and rim lights, clean depth",
            "negative_prompt": "blurry, low resolution, distorted limbs, extra fingers, watermark, static image",
            "visual_prompt": (
                f"{prompt} | Part {part}/{total_parts}, Scene {idx}: {cam}, "
                f"high-realism 3D cartoon animation, expressive character emotion, smooth motion"
            ),
        })
    return items


def check_ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def main() -> None:
    parser = argparse.ArgumentParser(description="ZENVORA AI 3D Cartoon Video Generator Worker")
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--language", default="gu")
    parser.add_argument("--scenes", type=int, default=4)
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--duration-per-scene", type=int, default=5)
    parser.add_argument("--steps", type=int, default=25)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--part", type=int, default=1)
    parser.add_argument("--total-parts", type=int, default=1)
    parser.add_argument("--output-dir", default="/kaggle/working/zenvora-ai/outputs/cartoon_job")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    cuda = torch.cuda.is_available()
    ffmpeg_bin = check_ffmpeg()
    gpu_names = [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())] if cuda else []

    print("=== ZENVORA AI - 3D Cartoon Video Production Worker ===")
    print("Python:", sys.version.split()[0], "| PyTorch:", torch.__version__)
    print("CUDA:", cuda, "| GPUs:", gpu_names if gpu_names else "None (CPU mode)")
    print("FFmpeg available:", bool(ffmpeg_bin))

    out_dir = Path(args.output_dir)
    scenes_dir = out_dir / "scenes"
    out_dir.mkdir(parents=True, exist_ok=True)
    scenes_dir.mkdir(parents=True, exist_ok=True)

    scene_list = build_scenes(
        prompt=args.prompt,
        scenes=args.scenes,
        fps=args.fps,
        duration_per_scene=args.duration_per_scene,
        part=args.part,
        total_parts=args.total_parts,
        seed=args.seed,
    )

    total_duration_sec = args.scenes * args.duration_per_scene
    manifest = {
        "project": "ZENVORA AI - 3D Cartoon Video Generator",
        "track": "Track 2 AI Diffusion",
        "prompt": args.prompt,
        "language": args.language,
        "part": args.part,
        "total_parts": args.total_parts,
        "estimated_duration_sec": total_duration_sec,
        "inference_steps": args.steps,
        "base_seed": args.seed,
        "cuda_available": cuda,
        "gpus": gpu_names,
        "ffmpeg_available": bool(ffmpeg_bin),
        "dry_run_mode": args.dry_run or (not cuda),
        "scenes": scene_list,
    }

    manifest_path = out_dir / "cartoon_job_plan.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    for s in scene_list:
        s_file = scenes_dir / f"part{args.part}_scene{s['scene']:02d}.json"
        s_file.write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")

    print("Manifest saved:", manifest_path)
    print(f"Total scenes: {len(scene_list)} | Duration: {total_duration_sec}s | Steps: {args.steps}")

    if args.dry_run or not cuda:
        print("Mode: DRY-RUN / PLAN READY (GPU inference skipped safely).")
        for s in scene_list:
            print(f"  - Part {s['part']} Scene {s['scene']}: {s['camera']} | {s['duration_sec']}s @ {s['fps']}fps | seed={s['seed']}")
        return

    print("Mode: GPU READY — connect Wan / Diffusion model inference loop here.")


if __name__ == "__main__":
    main()
  
