# ZENVORA AI — Optional Kaggle Wan 2.2 / Wan 2.1 GPU Worker (Track 2)

ZENVORA AI runs **two separate rendering tracks**:

- **Track 1 (Built-in $0 Local 3D PBR & 2D Studio):** Renders immediately in your browser with Three.js PBR characters, audio/TTS, and host FFmpeg `.mp4` export. **No Kaggle account or GPU is required.**
- **Track 2 (Optional External AI GPU Bridge):** Connects only when **you** start `kaggle_wan22_worker.py` on an external GPU host (such as a free Kaggle Notebook) and paste its temporary **HTTPS** tunnel URL and `WAN_WORKER_TOKEN` into **Video Studio → Export → Track 2 (Optional External GPU)**.

> **Important Honesty & Quota Note:**  
> A Kaggle GPU and tunnel are **not** pre-connected or guaranteed by ZENVORA AI. Free Kaggle GPU availability depends on Kaggle's current quota and accelerator supply (`GPU T4 x2` / `GPU P100`). If Kaggle GPU quota is unavailable or exhausted, Track 1 continues working locally at $0 cost.

---

## 1. Kaggle Notebook Setup

1. Create a new notebook at [kaggle.com](https://www.kaggle.com/) (or upload `workers/kaggle_wan22_worker.py`).
2. In Notebook **Settings** (right sidebar):
   - **Accelerator:** Select **`GPU T4 x2`** (recommended for **Wan 2.2 TI2V-5B**, ~30 GB combined / 15 GB per T4) or **`GPU P100`** (for **Wan 2.1 T2V-1.3B**). Note: free accelerators may temporarily be queued or unavailable depending on Kaggle quota.
   - **Internet:** Turn **ON** (needed to download open-weight HuggingFace Diffusers weights and open an HTTPS tunnel).

---

## 2. Install Dependencies

Run in a Kaggle Notebook code cell:

```bash
pip install -q fastapi uvicorn pydantic pillow sentencepiece accelerate transformers diffusers imageio-ffmpeg
```

Verify CUDA GPU visibility without printing any secrets:

```python
import torch
print("CUDA available:", torch.cuda.is_available(), "Device count:", torch.cuda.device_count())
if torch.cuda.is_available():
    print("Primary GPU:", torch.cuda.get_device_name(0))
```

---

## 3. Configure `WAN_WORKER_TOKEN` Securely

`kaggle_wan22_worker.py` **requires** `WAN_WORKER_TOKEN` and rejects unauthenticated requests (`401`/`503`).

**Recommended (Kaggle Secrets — never hardcoded, never printed):**
1. In your Kaggle Notebook menu: **Add-ons → Secrets → Add a new secret**.
2. Name it `WAN_WORKER_TOKEN` and generate a strong random value (32+ random hex/URL-safe chars).
3. Load it silently in Python without printing:

```python
import os
from kaggle_secrets import UserSecretsClient

os.environ["WAN_WORKER_TOKEN"] = UserSecretsClient().get_secret("WAN_WORKER_TOKEN").strip()
assert len(os.environ["WAN_WORKER_TOKEN"]) >= 16, "Use a strong token (>= 16 chars)"
```

Alternatively, generate an ephemeral per-session token safely via `getpass`:

```python
import getpass, os
os.environ["WAN_WORKER_TOKEN"] = getpass.getpass("Enter WAN_WORKER_TOKEN (hidden): ").strip()
```

**Security rule:** Never hardcode `WAN_WORKER_TOKEN` in notebook cells, never `print(os.environ["WAN_WORKER_TOKEN"])`, and never commit tokens into project JSON or Git.

---

## 4. Start the Worker & Expose HTTPS Tunnel (Port `7860`)

Start `kaggle_wan22_worker.py` in the background (binding only `0.0.0.0:7860` inside the notebook container):

```bash
nohup python kaggle_wan22_worker.py > /tmp/wan_worker.log 2>&1 &
sleep 3
curl -s http://127.0.0.1:7860/health | head -c 200
```
*(Without the `Authorization: Bearer ...` header, `/health` should return HTTP `401` — confirming authentication is active.)*

### Option A — Cloudflare Tunnel (`cloudflared`, no ngrok account needed)

```bash
wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared
chmod +x /usr/local/bin/cloudflared
nohup /usr/local/bin/cloudflared tunnel --url http://127.0.0.1:7860 > /tmp/cf_tunnel.log 2>&1 &
sleep 5
grep -oE 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' /tmp/cf_tunnel.log | head -n 1
```

### Option B — ngrok (`pyngrok`)

Store your ngrok auth token in Kaggle Secrets as `NGROK_AUTHTOKEN` (never hardcode it):

```python
from kaggle_secrets import UserSecretsClient
from pyngrok import ngrok

ngrok.set_auth_token(UserSecretsClient().get_secret("NGROK_AUTHTOKEN").strip())
tunnel = ngrok.connect(7860, "http")
print("Temporary HTTPS Tunnel URL:", tunnel.public_url)
```

> **Treat Tunnel URLs as Secrets:**  
> Public tunnel URLs (`*.trycloudflare.com` or `*.ngrok-free.app`) are **temporary** (they expire when your Kaggle notebook stops) and allow anyone with the URL to reach your worker endpoint. Treat both the tunnel URL and `WAN_WORKER_TOKEN` as secrets—never share notebooks containing live URLs or credentials.

---

## 5. Connect in ZENVORA AI

1. Open **ZENVORA AI → Video Studio → Export tab → Track 2 (Optional External GPU)**.
2. Paste your temporary **`https://...`** tunnel URL (plain `http://` and private/local IPs are blocked by server security checks).
3. Paste your **`WAN_WORKER_TOKEN`**.
4. Select **Wan 2.2 TI2V-5B** (image-to-video from your 3D keyframes, requires Dual-T4 / >= 12 GB VRAM) or **Wan 2.1 T2V-1.3B** (>= 7.5 GB VRAM).
5. Click **Save URL**, then click **Test Worker** to check live GPU/VRAM/dependency status.
6. Once **Test Worker** reports **`ready: true`**, click **Render AI Clips** to generate diffusion MP4 clips.

---

## 6. Worker API Reference

- `GET /health` *(Bearer auth required)* → Checks CUDA GPU availability, GPU name, total/free VRAM, Diffusers/PyTorch dependencies, and supported Wan models.
- `POST /generate-clip` *(Bearer auth required)* → Validates prompt (`3..2000` chars), negative prompt, model allowlist, duration (`1..10s`), aspect ratio & resolution (`480p` / `720p`), optional seed, and optional reference keyframe (`<= 5 MB`), runs bounded inference, validates output MP4 container bytes, and cleans temporary files automatically.
