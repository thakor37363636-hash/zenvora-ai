import argparse
import json
import shutil
import subprocess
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
    width: int,
    height: int,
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
            "width": width,
            "height": height,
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


def run_ffmpeg(cmd: list[str]) -> tuple[bool, str]:
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return proc.returncode == 0, (proc.stderr or proc.stdout).strip()


def render_test_scene_mp4(ffmpeg_bin: str, scene: dict, out_mp4: Path) -> tuple[bool, str]:
    """
    GPU diffusion model hook can replace or feed frames here.
    When no external diffusion frames are passed yet, generates a clean test clip
    via lavfi testsrc2 so the full MP4 + concat pipeline can be verified end-to-end.
    """
    w = scene["width"]
    h = scene["height"]
    fps = scene["fps"]
    dur = scene["duration_sec"]
    cmd = [
        ffmpeg_bin,
        "-y",
        "-f", "lavfi",
        "-i", f"testsrc2=size={w}x{h}:rate={fps}:duration={dur}",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_mp4),
    ]
    return run_ffmpeg(cmd)


def merge_clips_mp4(ffmpeg_bin: str, clip_paths: list[Path], final_mp4: Path, work_dir: Path) -> tuple[bool, str]:
    concat_list = work_dir / "concat_list.txt"
    lines = [f"file '{p.resolve().as_posix()}'" for p in clip_paths]
    concat_list.write_text("\n".join(lines), encoding="utf-8")

    cmd = [
        ffmpeg_bin,
        "-y",
        "-f", "concat",
        "-safe", "0",
        "-i", str(concat_list),
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(final_mp4),
    ]
    return run_ffmpeg(cmd)


def main() -> None:
    parser = argparse.ArgumentParser(description="ZENVORA AI 3D Cartoon Video Generator Worker")
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--language", default="gu")
    parser.add_argument("--scenes", type=int, default=4)
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--duration-per-scene", type=int, default=5)
    parser.add_argument("--width", type=int, default=832)
    parser.add_argument("--height", type=int, default=480)
    parser.add_argument("--steps", type=int, default=25)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--part", type=int, default=1)
    parser.add_argument("--total-parts", type=int, default=1)
    parser.add_argument("--model-id", default="", help="Optional HuggingFace Diffusion / Wan model ID")
    parser.add_argument("--render-mp4", action="store_true", help="Render scene clips and final part MP4 using FFmpeg")
    parser.add_argument("--output-dir", default="/kaggle/working/zenvora-ai/outputs/cartoon_job")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    cuda = torch.cuda.is_available()
    ffmpeg_bin = shutil.which("ffmpeg")
    gpu_names = [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())] if cuda else []

    print("=== ZENVORA AI - 3D Cartoon Video Production Worker ===")
    print("Python:", sys.version.split()[0], "| PyTorch:", torch.__version__)
    print("CUDA:", cuda, "| GPUs:", gpu_names if gpu_names else "None (CPU mode)")
    print("FFmpeg available:", bool(ffmpeg_bin))

    out_dir = Path(args.output_dir)
    scenes_dir = out_dir / "scenes"
    clips_dir = out_dir / "clips"
    out_dir.mkdir(parents=True, exist_ok=True)
    scenes_dir.mkdir(parents=True, exist_ok=True)
    clips_dir.mkdir(parents=True, exist_ok=True)

    scene_list = build_scenes(
        prompt=args.prompt,
        scenes=args.scenes,
        fps=args.fps,
        duration_per_scene=args.duration_per_scene,
        part=args.part,
        total_parts=args.total_parts,
        seed=args.seed,
        width=args.width,
        height=args.height,
    )

    total_duration_sec = args.scenes * args.duration_per_scene
    manifest = {
        "project": "ZENVORA AI - 3D Cartoon Video Generator",
        "track": "Track 2 AI Diffusion",
        "prompt": args.prompt,
        "language": args.language,
        "part": args.part,
        "total_parts": args.total_parts,
        "resolution": f"{args.width}x{args.height}",
        "estimated_duration_sec": total_duration_sec,
        "inference_steps": args.steps,
        "base_seed": args.seed,
        "model_id": args.model_id or None,
        "cuda_available": cuda,
        "gpus": gpu_names,
        "ffmpeg_available": bool(ffmpeg_bin),
        "dry_run_mode": args.dry_run,
        "rendered_clips": [],
        "final_video": None,
        "scenes": scene_list,
    }

    for s in scene_list:
        s_file = scenes_dir / f"part{args.part}_scene{s['scene']:02d}.json"
        s_file.write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.dry_run:
        manifest_path = out_dir / "cartoon_job_plan.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Mode: DRY-RUN / PLAN READY (no video rendering executed).")
        print("Manifest saved:", manifest_path)
        return

    if not args.render_mp4:
        manifest_path = out_dir / "cartoon_job_plan.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Plan saved. Pass --render-mp4 to generate scene MP4s and final video.")
        return

    if not ffmpeg_bin:
        print("ERROR: FFmpeg is not available in PATH.")
        sys.exit(1)

    if args.model_id and not cuda:
        print("WARNING: --model-id was provided, but CUDA GPU is not available in this session.")

    rendered_clips: list[Path] = []
    for s in scene_list:
        clip_path = clips_dir / f"part{args.part}_scene{s['scene']:02d}.mp4"
        ok, info = render_test_scene_mp4(ffmpeg_bin, s, clip_path)
        if not ok:
            print(f"ERROR rendering Scene {s['scene']}: {info}")
            sys.exit(1)
        rendered_clips.append(clip_path)
        manifest["rendered_clips"].append(str(clip_path))
        print(f"Rendered clip: {clip_path}")

    final_video_path = out_dir / f"final_part{args.part}.mp4"
    ok, info = merge_clips_mp4(ffmpeg_bin, rendered_clips, final_video_path, out_dir)
    if not ok:
        print(f"ERROR merging final video: {info}")
        sys.exit(1)

    manifest["final_video"] = str(final_video_path)
    manifest_path = out_dir / "cartoon_job_plan.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Final video ready:", final_video_path)
    print("Updated manifest:", manifest_path)


if __name__ == "__main__":
    main()
    
