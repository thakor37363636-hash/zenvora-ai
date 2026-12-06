"""
ZENVORA AI — Optional Free Kaggle GPU Worker Bridge (Track 2)
Supports open-weight Alibaba Wan 2.2 (TI2V-5B) and Wan 2.1 (T2V-1.3B).

Requirements & Security:
  - Requires a CUDA-capable GPU (e.g., Kaggle GPU T4 x2 or P100) and required
    Python ML packages (`diffusers`, `transformers`, `accelerate`, `torch`, `imageio-ffmpeg`).
  - Requires `WAN_WORKER_TOKEN` environment variable for Bearer authentication.
  - Never hardcode or print `WAN_WORKER_TOKEN` or private tunnel URLs.
  - See `workers/README.md` for full Kaggle + ngrok / Cloudflare Tunnel setup.
"""

import asyncio
import base64
import concurrent.futures
import hmac
import importlib.util
import io
import os
import tempfile
import time
from typing import Dict, List, Literal, Optional, Tuple

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="ZENVORA Optional Kaggle Wan 2.2 / 2.1 Worker")

DEFAULT_MODEL = os.environ.get("WAN_MODEL_ID", "Wan-AI/Wan2.2-TI2V-5B-Diffusers").strip()
MAX_REQUEST_BYTES = int(os.environ.get("WAN_MAX_REQUEST_BYTES", str(8 * 1024 * 1024)))
MAX_REF_IMAGE_BYTES = 5 * 1024 * 1024
INFERENCE_TIMEOUT_SEC = max(30, min(600, int(os.environ.get("WAN_INFERENCE_TIMEOUT_SEC", "180"))))

MODEL_REGISTRY: Dict[str, Dict[str, object]] = {
    "wan2.2-ti2v-5b": {
        "repo_id": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
        "min_vram_gb": 12.0,
        "supports_i2v": True,
    },
    "Wan-AI/Wan2.2-TI2V-5B-Diffusers": {
        "repo_id": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
        "min_vram_gb": 12.0,
        "supports_i2v": True,
    },
    "wan2.1-t2v-1.3b": {
        "repo_id": "Wan-AI/Wan2.1-T2V-1.3B-Diffusers",
        "min_vram_gb": 7.5,
        "supports_i2v": False,
    },
    "Wan-AI/Wan2.1-T2V-1.3B-Diffusers": {
        "repo_id": "Wan-AI/Wan2.1-T2V-1.3B-Diffusers",
        "min_vram_gb": 7.5,
        "supports_i2v": False,
    },
}

ALLOWED_DIMENSIONS: Dict[Tuple[str, str], Tuple[int, int]] = {
    ("16:9", "480p"): (832, 480),
    ("9:16", "480p"): (480, 832),
    ("1:1", "480p"): (640, 640),
    ("16:9", "720p"): (1280, 720),
    ("9:16", "720p"): (720, 1280),
    ("1:1", "720p"): (720, 720),
}

EXPLICIT_DIMENSIONS: Dict[str, Tuple[int, int]] = {
    "832x480": (832, 480),
    "480x832": (480, 832),
    "640x640": (640, 640),
    "1280x720": (1280, 720),
    "720x1280": (720, 1280),
    "720x720": (720, 720),
}

REQUIRED_PACKAGES = [
    "torch",
    "diffusers",
    "transformers",
    "accelerate",
    "sentencepiece",
    "imageio_ffmpeg",
    "PIL",
]

_pipe_cache: Dict[str, object] = {}
_inference_executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)


def _get_configured_token() -> str:
    return os.environ.get("WAN_WORKER_TOKEN", "").strip()


def _verify_bearer_auth(authorization: Optional[str]) -> None:
    expected = _get_configured_token()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="Worker authentication is not configured: set WAN_WORKER_TOKEN in environment before starting.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer authorization token.")
    provided = authorization[7:].strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid WAN_WORKER_TOKEN.")


@app.middleware("http")
async def enforce_max_request_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_REQUEST_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"ok": False, "detail": "Request payload exceeds maximum allowed size."},
                )
        except ValueError:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Invalid Content-Length header."},
            )
    return await call_next(request)


def inspect_dependencies() -> Tuple[bool, List[str]]:
    missing: List[str] = []
    for pkg in REQUIRED_PACKAGES:
        if importlib.util.find_spec(pkg) is None:
            missing.append(pkg)
    if "diffusers" not in missing:
        try:
            from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, WanPipeline  # noqa: F401
        except Exception:
            missing.append("diffusers(WanPipeline/WanImageToVideoPipeline)")
    return len(missing) == 0, missing


def inspect_gpu() -> Dict[str, object]:
    if importlib.util.find_spec("torch") is None:
        return {
            "gpuAvailable": False,
            "deviceCount": 0,
            "gpuName": "Unavailable (torch missing)",
            "vramTotalGb": 0.0,
            "vramFreeGb": 0.0,
            "primaryVramGb": 0.0,
        }

    import torch

    if not torch.cuda.is_available():
        return {
            "gpuAvailable": False,
            "deviceCount": 0,
            "gpuName": "CPU-only (No CUDA GPU)",
            "vramTotalGb": 0.0,
            "vramFreeGb": 0.0,
            "primaryVramGb": 0.0,
        }

    count = torch.cuda.device_count()
    names = [torch.cuda.get_device_name(i) for i in range(count)]
    totals_gb = [
        round(torch.cuda.get_device_properties(i).total_memory / (1024 ** 3), 2)
        for i in range(count)
    ]
    free_gb = 0.0
    try:
        free_bytes, _ = torch.cuda.mem_get_info(0)
        free_gb = round(free_bytes / (1024 ** 3), 2)
    except Exception:
        free_gb = totals_gb[0] if totals_gb else 0.0

    label = names[0] if count == 1 else f"{names[0]} x{count}"
    return {
        "gpuAvailable": True,
        "deviceCount": count,
        "gpuName": label,
        "vramTotalGb": round(sum(totals_gb), 2),
        "vramFreeGb": free_gb,
        "primaryVramGb": totals_gb[0] if totals_gb else 0.0,
    }


def evaluate_environment(requested_model: Optional[str] = None) -> Dict[str, object]:
    deps_ok, missing_deps = inspect_dependencies()
    gpu = inspect_gpu()

    total_vram = float(gpu["vramTotalGb"])
    supported_models: List[str] = []
    if deps_ok and gpu["gpuAvailable"]:
        for key in ("wan2.2-ti2v-5b", "wan2.1-t2v-1.3b"):
            min_vram = float(MODEL_REGISTRY[key]["min_vram_gb"])
            if total_vram >= min_vram:
                supported_models.append(key)

    reason: Optional[str] = None
    if not deps_ok:
        reason = f"Missing required Python packages: {', '.join(missing_deps)}"
    elif not gpu["gpuAvailable"]:
        reason = "No CUDA GPU detected. Enable GPU T4 x2 or P100 in Kaggle Notebook settings."
    elif requested_model:
        spec = MODEL_REGISTRY.get(requested_model)
        if spec is None:
            reason = f"Unsupported model '{requested_model}'."
        elif total_vram < float(spec["min_vram_gb"]):
            reason = (
                f"Insufficient GPU VRAM ({total_vram:.1f} GB detected; "
                f"{spec['min_vram_gb']:.1f} GB required for {requested_model})."
            )
    elif not supported_models:
        reason = f"Insufficient GPU VRAM ({total_vram:.1f} GB detected; minimum 7.5 GB required for Wan 2.1)."

    ready = bool(deps_ok and gpu["gpuAvailable"] and (len(supported_models) > 0) and (reason is None))
    return {
        "ready": ready,
        "gpuAvailable": bool(gpu["gpuAvailable"]),
        "gpu": gpu["gpuName"],
        "deviceCount": gpu["deviceCount"],
        "vramTotalGb": total_vram,
        "vramFreeGb": float(gpu["vramFreeGb"]),
        "dependenciesReady": deps_ok,
        "missingDependencies": missing_deps,
        "supportedModels": supported_models,
        "reason": reason,
    }


def resolve_dimensions(aspect_ratio: str, resolution: str) -> Tuple[int, int]:
    norm_res = resolution.strip().lower()
    if norm_res in EXPLICIT_DIMENSIONS:
        return EXPLICIT_DIMENSIONS[norm_res]
    key = (aspect_ratio.strip(), norm_res)
    if key in ALLOWED_DIMENSIONS:
        return ALLOWED_DIMENSIONS[key]
    raise HTTPException(
        status_code=400,
        detail=(
            f"Unsupported resolution/aspect combination ({aspect_ratio}, {resolution}). "
            "Allowed resolutions: 480p, 720p, 832x480, 480x832, 640x640, 1280x720, 720x1280."
        ),
    )


def get_pipeline(model_choice: str):
    spec = MODEL_REGISTRY.get(model_choice)
    if spec is None:
        raise HTTPException(status_code=400, detail=f"Unsupported Wan model: {model_choice}")

    model_id = str(spec["repo_id"])
    if model_id in _pipe_cache:
        return model_id, bool(spec["supports_i2v"]), _pipe_cache[model_id]

    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, WanPipeline

    try:
        vae = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.float32)
        if spec["supports_i2v"]:
            pipe = WanImageToVideoPipeline.from_pretrained(
                model_id, vae=vae, torch_dtype=torch.bfloat16
            )
        else:
            pipe = WanPipeline.from_pretrained(model_id, vae=vae, torch_dtype=torch.bfloat16)
        pipe.enable_model_cpu_offload()
    except Exception as exc:
        raise RuntimeError(f"Failed to load model '{model_id}': {exc}") from exc

    _pipe_cache[model_id] = pipe
    return model_id, bool(spec["supports_i2v"]), pipe


class GenerateClipRequest(BaseModel):
    model: str = "wan2.2-ti2v-5b"
    sceneNumber: int = Field(default=1, ge=1, le=50)
    prompt: str = Field(..., min_length=3, max_length=2000)
    negativePrompt: Optional[str] = Field(
        default="blurry, watermark, static image, distorted faces, text overlay",
        max_length=1000,
    )
    aspectRatio: Literal["16:9", "9:16", "1:1"] = "16:9"
    resolution: str = Field(default="480p", max_length=24)
    durationSec: int = Field(default=4, ge=1, le=10)
    seed: Optional[int] = Field(default=None, ge=0, le=2_147_483_647)
    referenceImageBase64: Optional[str] = Field(default=None, max_length=7_000_000)

    @field_validator("prompt")
    @classmethod
    def validate_prompt_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Prompt must contain at least 3 non-whitespace characters.")
        return cleaned

    @field_validator("model")
    @classmethod
    def validate_allowed_model(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in MODEL_REGISTRY:
            raise ValueError(
                f"Unsupported model '{cleaned}'. Allowed: {', '.join(sorted(MODEL_REGISTRY.keys()))}"
            )
        return cleaned


def _decode_reference_image(raw_value: str, width: int, height: int):
    from PIL import Image

    payload = raw_value.split(",", 1)[-1].strip()
    try:
        img_bytes = base64.b64decode(payload, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 reference image.") from exc

    if len(img_bytes) == 0 or len(img_bytes) > MAX_REF_IMAGE_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Reference image must be between 1 byte and 5 MB.",
        )

    try:
        probe = Image.open(io.BytesIO(img_bytes))
        probe.verify()
        img = Image.open(io.BytesIO(img_bytes)).convert("RGB").resize((width, height))
        return img
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Unreadable or corrupted reference image.") from exc


def _run_wan_inference(
    model_choice: str,
    prompt: str,
    negative_prompt: str,
    width: int,
    height: int,
    duration_sec: int,
    seed: Optional[int],
    ref_image,
) -> Dict[str, object]:
    import torch
    from diffusers.utils import export_to_video

    model_id, supports_i2v, pipe = get_pipeline(model_choice)
    fps = 16
    num_frames = max(17, min(81, int(duration_sec) * fps + 1))

    kwargs = {
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "height": height,
        "width": width,
        "num_frames": num_frames,
        "guidance_scale": 5.0,
    }
    if seed is not None:
        kwargs["generator"] = torch.Generator(device="cpu").manual_seed(int(seed))
    if ref_image is not None and supports_i2v:
        kwargs["image"] = ref_image

    with tempfile.TemporaryDirectory(prefix="zenvora_wan_") as tmp_dir:
        out_path = os.path.join(tmp_dir, "clip.mp4")
        result = pipe(**kwargs)
        frames = getattr(result, "frames", None)
        if not frames or not frames[0]:
            raise RuntimeError("Model returned zero video frames.")

        export_to_video(frames[0], out_path, fps=fps)
        if not os.path.isfile(out_path):
            raise RuntimeError("Video exporter failed to create MP4 file.")

        with open(out_path, "rb") as fh:
            mp4_bytes = fh.read()

        if len(mp4_bytes) < 512 or b"ftyp" not in mp4_bytes[:64]:
            raise RuntimeError("Exported file is not a valid MP4 container.")

        return {
            "model_id": model_id,
            "video_base64": base64.b64encode(mp4_bytes).decode("ascii"),
            "bytes": len(mp4_bytes),
            "fps": fps,
        }


@app.get("/health")
def health(authorization: Optional[str] = Header(default=None)):
    _verify_bearer_auth(authorization)
    env_status = evaluate_environment()
    return {
        "ok": True,
        "ready": env_status["ready"],
        "gpuAvailable": env_status["gpuAvailable"],
        "gpu": env_status["gpu"],
        "deviceCount": env_status["deviceCount"],
        "vramTotalGb": env_status["vramTotalGb"],
        "vramFreeGb": env_status["vramFreeGb"],
        "dependenciesReady": env_status["dependenciesReady"],
        "missingDependencies": env_status["missingDependencies"],
        "supportedModels": env_status["supportedModels"],
        "model": DEFAULT_MODEL,
        "reason": env_status["reason"],
    }


@app.post("/generate-clip")
async def generate_clip(
    req: GenerateClipRequest,
    authorization: Optional[str] = Header(default=None),
):
    _verify_bearer_auth(authorization)

    width, height = resolve_dimensions(req.aspectRatio, req.resolution)
    env_status = evaluate_environment(req.model)
    if not env_status["dependenciesReady"]:
        raise HTTPException(
            status_code=503,
            detail=env_status["reason"] or "Required ML dependencies are not installed.",
        )
    if not env_status["gpuAvailable"]:
        raise HTTPException(
            status_code=503,
            detail=env_status["reason"] or "CUDA GPU is required for Wan inference.",
        )
    if not env_status["ready"]:
        raise HTTPException(
            status_code=507,
            detail=env_status["reason"] or "Insufficient VRAM for selected Wan model.",
        )
    if width >= 1280 and float(env_status["vramTotalGb"]) < 20.0:
        raise HTTPException(
            status_code=507,
            detail=(
                f"720p ({width}x{height}) Wan inference requires >= 20 GB VRAM; "
                f"{env_status['vramTotalGb']} GB detected. Please use 480p."
            ),
        )

    ref_image = None
    if req.referenceImageBase64:
        ref_image = _decode_reference_image(req.referenceImageBase64, width, height)

    negative_prompt = (
        req.negativePrompt or "blurry, watermark, static image, distorted faces, text overlay"
    ).strip()

    started = time.monotonic()
    loop = asyncio.get_running_loop()
    try:
        rendered = await asyncio.wait_for(
            loop.run_in_executor(
                _inference_executor,
                _run_wan_inference,
                req.model,
                req.prompt,
                negative_prompt,
                width,
                height,
                req.durationSec,
                req.seed,
                ref_image,
            ),
            timeout=INFERENCE_TIMEOUT_SEC,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Wan inference timed out after {INFERENCE_TIMEOUT_SEC}s.",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        err_text = str(exc)
        if "OutOfMemoryError" in type(exc).__name__ or "out of memory" in err_text.lower():
            try:
                import torch

                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
            except Exception:
                pass
            raise HTTPException(
                status_code=507,
                detail="CUDA out of memory during Wan inference. Try Wan 2.1 1.3B, 480p, or shorter duration.",
            ) from exc
        if "Failed to load model" in err_text:
            raise HTTPException(status_code=502, detail=err_text) from exc
        raise HTTPException(status_code=500, detail=f"Wan inference failed: {err_text}") from exc

    return {
        "ok": True,
        "sceneNumber": req.sceneNumber,
        "model": rendered["model_id"],
        "width": width,
        "height": height,
        "fps": rendered["fps"],
        "durationSec": req.durationSec,
        "seed": req.seed,
        "bytes": rendered["bytes"],
        "latencyMs": int((time.monotonic() - started) * 1000),
        "videoBase64": rendered["video_base64"],
    }


if __name__ == "__main__":
    import uvicorn

    if not _get_configured_token():
        raise SystemExit(
            "ERROR: WAN_WORKER_TOKEN environment variable is required before starting the worker."
        )

    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "7860"))
    uvicorn.run(app, host=host, port=port, log_level="warning")
