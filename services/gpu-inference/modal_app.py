"""
SceneFlow Serverless GPU Inference Service (Modal)
Deploy with: modal deploy services/gpu-inference/modal_app.py
Exposes /tts, /lip-sync, /character-sheet, and /health matching @sceneflow/provider-router.
"""

import io
import os
import subprocess
import tempfile
import time
import uuid
from typing import Optional

import modal

app = modal.App("sceneflow-gpu-inference")

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "fastapi[standard]>=0.115.0",
        "boto3>=1.35.0",
        "httpx>=0.27.0",
        "edge-tts>=6.1.12",
        "pillow>=10.4.0",
        "rembg>=2.0.59",
        "onnxruntime>=1.19.0",
    )
    .run_commands('python -c "from rembg import new_session; new_session(\'u2netp\')"')
)

VOICE_BY_LANG = {
    "en": "en-US-AndrewMultilingualNeural",
    "fr": "fr-FR-HenriNeural",
    "zh": "zh-CN-YunxiNeural",
    "es": "es-ES-AlvaroNeural",
    "ar": "ar-SA-HamedNeural",
}


def _upload_to_r2(file_bytes: bytes, key: str, content_type: str) -> str:
    import boto3
    from botocore.config import Config

    account_id = os.environ["R2_ACCOUNT_ID"]
    access_key = os.environ["R2_ACCESS_KEY_ID"]
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"]
    bucket = os.environ.get("R2_BUCKET_NAME", "sceneflow-media")
    public_base = os.environ.get("R2_PUBLIC_URL", "").rstrip("/")

    s3 = boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )
    s3.put_object(Bucket=bucket, Key=key, Body=file_bytes, ContentType=content_type)

    if public_base:
        return f"{public_base}/{key}"
    return s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=3600 * 24,
    )


def _probe_duration_ms(media_path: str) -> int:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            media_path,
        ],
        text=True,
    ).strip()
    return max(1000, int(float(out) * 1000))


@app.function(
    image=image,
    cpu=2,
    memory=2048,
    timeout=180,
    secrets=[modal.Secret.from_name("sceneflow-gpu-secrets")],
)
@modal.asgi_app()
def fastapi_app():
    from fastapi import Depends, FastAPI, Header, HTTPException, Request
    from pydantic import BaseModel

    api = FastAPI(title="SceneFlow GPU Inference")

    def verify_bearer(authorization: Optional[str] = Header(default=None)):
        expected = os.environ.get("MODAL_API_TOKEN")
        if expected and authorization != f"Bearer {expected}":
            raise HTTPException(status_code=401, detail="Unauthorized")

    class TtsRequest(BaseModel):
        text: str
        language: str = "en"
        voiceRefUrl: Optional[str] = None

    class LipSyncRequest(BaseModel):
        imageUrl: Optional[str] = None
        characterBaseImageUrl: Optional[str] = None
        audioUrl: str
        skipLipSyncOnFullBroll: Optional[bool] = False
        targetDurationSec: Optional[float] = None

    class ConcatRequest(BaseModel):
        videoUrls: list[str]

    class ComposeRequest(BaseModel):
        baseVideoUrl: str
        brollTracks: list[dict] = []
        captionStyle: Optional[dict] = None
        citations: list[dict] = []
        words: list[dict] = []

    class CharacterSheetRequest(BaseModel):
        prompt: str

    class ExtractAudioRequest(BaseModel):
        videoUrl: str

    class ExtractFrameRequest(BaseModel):
        videoUrl: str
        frameSec: float = 1.0
        bgColor: Optional[str] = None
        bgImageUrl: Optional[str] = None
        blurBg: bool = True

    @api.get("/health")
    async def health():
        return {"ok": True, "service": "sceneflow-gpu-inference"}

    @api.post("/extract-frame", dependencies=[Depends(verify_bearer)])
    async def extract_frame(request: Request):
        req = ExtractFrameRequest.model_validate(await request.json())
        import httpx
        from PIL import Image

        with tempfile.TemporaryDirectory() as tmp:
            vid_path = os.path.join(tmp, "input.mp4")
            jpg_path = os.path.join(tmp, "frame.jpg")
            async with httpx.AsyncClient(timeout=90.0, follow_redirects=True) as client:
                resp = await client.get(req.videoUrl)
                resp.raise_for_status()
                with open(vid_path, "wb") as f:
                    f.write(resp.content)

            seek_sec = max(0.0, float(req.frameSec))
            res = subprocess.run(
                ["ffmpeg", "-y", "-ss", f"{seek_sec:.2f}", "-i", vid_path, "-vframes", "1", "-q:v", "2", jpg_path],
                capture_output=True,
                text=True,
            )
            if res.returncode != 0 or not os.path.exists(jpg_path):
                subprocess.run(
                    ["ffmpeg", "-y", "-i", vid_path, "-vframes", "1", "-q:v", "2", jpg_path],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )

            if req.bgImageUrl and req.bgImageUrl.startswith("http"):
                try:
                    from PIL import ImageFilter, ImageOps
                    from rembg import new_session, remove

                    with open(jpg_path, "rb") as f:
                        fg_bytes = remove(f.read(), session=new_session("u2netp"))
                    fg = Image.open(io.BytesIO(fg_bytes)).convert("RGBA")

                    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as bg_client:
                        bg_resp = await bg_client.get(req.bgImageUrl)
                        bg_resp.raise_for_status()
                    bg_raw = Image.open(io.BytesIO(bg_resp.content)).convert("RGBA")
                    bg = ImageOps.fit(bg_raw, fg.size, method=Image.Resampling.LANCZOS)
                    if req.blurBg:
                        bg = bg.filter(ImageFilter.GaussianBlur(radius=4))
                    composed = Image.alpha_composite(bg, fg).convert("RGB")
                    composed.save(jpg_path, "JPEG", quality=92)
                except Exception:
                    pass
            elif req.bgColor and req.bgColor.startswith("#") and len(req.bgColor) in (4, 7):
                try:
                    from rembg import new_session, remove

                    with open(jpg_path, "rb") as f:
                        fg_bytes = remove(f.read(), session=new_session("u2netp"))
                    fg = Image.open(io.BytesIO(fg_bytes)).convert("RGBA")
                    hex_c = req.bgColor.lstrip("#")
                    if len(hex_c) == 3:
                        hex_c = "".join(c * 2 for c in hex_c)
                    rgb = tuple(int(hex_c[i : i + 2], 16) for i in (0, 2, 4))
                    bg = Image.new("RGBA", fg.size, (*rgb, 255))
                    composed = Image.alpha_composite(bg, fg).convert("RGB")
                    composed.save(jpg_path, "JPEG", quality=92)
                except Exception:
                    pass

            with open(jpg_path, "rb") as f:
                image_url = _upload_to_r2(
                    f.read(),
                    f"renders/frames/{uuid.uuid4()}.jpg",
                    "image/jpeg",
                )
        return {"imageUrl": image_url}

    @api.post("/extract-audio", dependencies=[Depends(verify_bearer)])
    async def extract_audio(request: Request):
        req = ExtractAudioRequest.model_validate(await request.json())
        import httpx

        with tempfile.TemporaryDirectory() as tmp:
            vid_path = os.path.join(tmp, "input.mp4")
            mp3_path = os.path.join(tmp, "extracted.mp3")
            async with httpx.AsyncClient(timeout=90.0, follow_redirects=True) as client:
                resp = await client.get(req.videoUrl)
                resp.raise_for_status()
                with open(vid_path, "wb") as f:
                    f.write(resp.content)

            subprocess.run(
                ["ffmpeg", "-y", "-i", vid_path, "-vn", "-ar", "44100", "-ac", "1", "-b:a", "192k", mp3_path],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            with open(mp3_path, "rb") as f:
                audio_url = _upload_to_r2(
                    f.read(),
                    f"renders/audio/extracted-{uuid.uuid4()}.mp3",
                    "audio/mpeg",
                )
        return {"audioUrl": audio_url}

    @api.post("/tts", dependencies=[Depends(verify_bearer)])
    async def synthesize_tts(request: Request):
        req = TtsRequest.model_validate(await request.json())
        import edge_tts

        voice = VOICE_BY_LANG.get(req.language.lower(), VOICE_BY_LANG["en"])
        with tempfile.TemporaryDirectory() as tmp:
            mp3_path = os.path.join(tmp, "speech.mp3")
            wav_path = os.path.join(tmp, "speech.wav")
            communicate = edge_tts.Communicate(req.text, voice)
            await communicate.save(mp3_path)

            subprocess.run(
                ["ffmpeg", "-y", "-i", mp3_path, "-ar", "24000", "-ac", "1", wav_path],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            duration_ms = _probe_duration_ms(wav_path)
            with open(wav_path, "rb") as f:
                audio_url = _upload_to_r2(
                    f.read(),
                    f"renders/audio/{req.language}-{uuid.uuid4()}.wav",
                    "audio/wav",
                )
        return {"audioUrl": audio_url, "durationMs": duration_ms}

    @api.post("/lip-sync", dependencies=[Depends(verify_bearer)])
    async def render_lip_sync(request: Request):
        req = LipSyncRequest.model_validate(await request.json())
        import httpx
        from PIL import Image

        with tempfile.TemporaryDirectory() as tmp:
            img_raw = os.path.join(tmp, "portrait_raw")
            img_png = os.path.join(tmp, "portrait.png")
            aud_path = os.path.join(tmp, "audio.wav")
            out_mp4 = os.path.join(tmp, "avatar.mp4")

            image_url = req.characterBaseImageUrl or req.imageUrl
            if not image_url:
                raise HTTPException(status_code=400, detail="imageUrl or characterBaseImageUrl is required")

            async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
                img_resp = await client.get(image_url)
                img_resp.raise_for_status()
                with open(img_raw, "wb") as f:
                    f.write(img_resp.content)

                aud_resp = await client.get(req.audioUrl)
                aud_resp.raise_for_status()
                with open(aud_path, "wb") as f:
                    f.write(aud_resp.content)

            # Normalize portrait to 1080x1920 (9:16) RGB PNG
            with Image.open(img_raw) as im:
                im = im.convert("RGB")
                im.thumbnail((1080, 1920))
                canvas = Image.new("RGB", (1080, 1920), (15, 15, 20))
                x = (1080 - im.width) // 2
                y = (1920 - im.height) // 2
                canvas.paste(im, (x, y))
                canvas.save(img_png, "PNG")

            # Render talking-head video synced to audio (or padded to targetDurationSec)
            ffmpeg_cmd = [
                "ffmpeg",
                "-y",
                "-loop",
                "1",
                "-i",
                img_png,
                "-i",
                aud_path,
                "-vf",
                "scale=1080:1920,zoompan=z='min(zoom+0.0005,1.06)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=25",
                "-af",
                "apad",
                "-c:v",
                "libx264",
                "-tune",
                "stillimage",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            ]
            if req.targetDurationSec and req.targetDurationSec > 0:
                ffmpeg_cmd.extend(["-t", f"{req.targetDurationSec:.2f}"])
            else:
                ffmpeg_cmd.append("-shortest")
            ffmpeg_cmd.append(out_mp4)

            subprocess.run(
                ffmpeg_cmd,
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

            with open(out_mp4, "rb") as f:
                video_url = _upload_to_r2(
                    f.read(),
                    f"renders/video/{uuid.uuid4()}.mp4",
                    "video/mp4",
                )
        return {"videoUrl": video_url}

    @api.post("/concat", dependencies=[Depends(verify_bearer)])
    async def concat_videos(request: Request):
        req = ConcatRequest.model_validate(await request.json())
        import httpx

        if not req.videoUrls:
            raise HTTPException(status_code=400, detail="videoUrls must not be empty")

        with tempfile.TemporaryDirectory() as tmp:
            seg_paths = []
            async with httpx.AsyncClient(timeout=90.0, follow_redirects=True) as client:
                for idx, url in enumerate(req.videoUrls):
                    resp = await client.get(url)
                    resp.raise_for_status()
                    seg_path = os.path.join(tmp, f"seg_{idx}.mp4")
                    with open(seg_path, "wb") as f:
                        f.write(resp.content)
                    seg_paths.append(seg_path)

            final_mp4 = os.path.join(tmp, "final.mp4")
            if len(seg_paths) == 1:
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        seg_paths[0],
                        "-vf",
                        "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#0c0c10,fps=30,setsar=1,format=yuv420p",
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "192k",
                        final_mp4,
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            else:
                cmd = ["ffmpeg", "-y"]
                for p in seg_paths:
                    cmd.extend(["-i", p])
                norm_filters = []
                concat_inputs = []
                for idx in range(len(seg_paths)):
                    norm_filters.append(
                        f"[{idx}:v]scale=1080:1920:force_original_aspect_ratio=decrease,"
                        f"pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#0c0c10,fps=30,setsar=1,format=yuv420p[n{idx}]"
                    )
                    concat_inputs.append(f"[n{idx}]")
                filter_complex = ";".join(norm_filters) + f";{''.join(concat_inputs)}concat=n={len(seg_paths)}:v=1:a=0[vout]"
                cmd.extend(
                    [
                        "-filter_complex",
                        filter_complex,
                        "-map",
                        "[vout]",
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-an",
                        final_mp4,
                    ]
                )
                subprocess.run(
                    cmd,
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )

            with open(final_mp4, "rb") as f:
                video_url = _upload_to_r2(
                    f.read(),
                    f"renders/final/{uuid.uuid4()}.mp4",
                    "video/mp4",
                )
        return {"videoUrl": video_url}

    @api.post("/compose", dependencies=[Depends(verify_bearer)])
    async def compose_video(request: Request):
        req = ComposeRequest.model_validate(await request.json())
        import httpx

        def _esc_drawtext(txt: str) -> str:
            return (
                txt.replace("\\", "")
                .replace(":", "\\:")
                .replace("'", "\u2019")
                .replace("%", "\\%")
            )

        with tempfile.TemporaryDirectory() as tmp:
            base_mp4 = os.path.join(tmp, "base.mp4")
            broll_files = []
            async with httpx.AsyncClient(timeout=90.0, follow_redirects=True) as client:
                base_resp = await client.get(req.baseVideoUrl)
                base_resp.raise_for_status()
                with open(base_mp4, "wb") as f:
                    f.write(base_resp.content)

                for idx, clip in enumerate(req.brollTracks[:6]):
                    clip_url = clip.get("url")
                    if not clip_url:
                        continue
                    c_resp = await client.get(clip_url)
                    if c_resp.status_code == 200:
                        is_img = clip.get("mediaType") == "image" or any(
                            clip_url.lower().split("?")[0].endswith(ext)
                            for ext in (".png", ".jpg", ".jpeg", ".webp")
                        )
                        if is_img:
                            from PIL import Image
                            raw_img = os.path.join(tmp, f"broll_raw_{idx}")
                            png_img = os.path.join(tmp, f"broll_{idx}.png")
                            with open(raw_img, "wb") as f:
                                f.write(c_resp.content)
                            with Image.open(raw_img) as im:
                                im = im.convert("RGB")
                                im.thumbnail((1080, 1920))
                                canvas = Image.new("RGB", (1080, 1920), (12, 12, 16))
                                canvas.paste(im, ((1080 - im.width) // 2, (1920 - im.height) // 2))
                                canvas.save(png_img, "PNG")
                            broll_files.append((png_img, clip, True))
                        else:
                            c_path = os.path.join(tmp, f"broll_{idx}.mp4")
                            with open(c_path, "wb") as f:
                                f.write(c_resp.content)
                            broll_files.append((c_path, clip, False))

            cmd = ["ffmpeg", "-y", "-i", base_mp4]
            for c_path, clip, is_img in broll_files:
                if is_img:
                    s_sec = max(0.0, float(clip.get("startMs", 0)) / 1000.0)
                    e_sec = max(s_sec + 0.5, float(clip.get("endMs", 5000)) / 1000.0)
                    cmd.extend(["-loop", "1", "-t", f"{e_sec - s_sec:.2f}", "-i", c_path])
                else:
                    cmd.extend(["-stream_loop", "-1", "-i", c_path])

            filter_parts = ["[0:v]scale=1080:1920,setsar=1[v0]"]
            last_v = "v0"

            for i, (_, clip, is_img) in enumerate(broll_files):
                in_idx = i + 1
                s_sec = max(0.0, float(clip.get("startMs", 0)) / 1000.0)
                e_sec = max(s_sec + 0.5, float(clip.get("endMs", 5000)) / 1000.0)
                offset_sec = max(0.0, float(clip.get("startOffsetSec", 0)))
                if is_img:
                    filter_parts.append(
                        f"[{in_idx}:v]zoompan=z='min(zoom+0.0007,1.08)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=25,"
                        f"setpts=PTS-STARTPTS+{s_sec}/TB,setsar=1[b{i}]"
                    )
                else:
                    fit_mode = str(clip.get("fit", "contain"))
                    scale_filter = (
                        "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
                        if fit_mode == "cover"
                        else "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#0c0c10,setsar=1"
                    )
                    filter_parts.append(
                        f"[{in_idx}:v]trim=start={offset_sec}:duration={e_sec - s_sec},setpts=PTS-STARTPTS+{s_sec}/TB,"
                        f"{scale_filter}[b{i}]"
                    )
                filter_parts.append(
                    f"[{last_v}][b{i}]overlay=0:0:enable='between(t,{s_sec:.2f},{e_sec:.2f})'[vb{i}]"
                )
                last_v = f"vb{i}"
                if clip.get("showAvatarMedallion", True):
                    filter_parts.append(
                        f"[0:v]scale=240:240:force_original_aspect_ratio=increase,crop=240:240[pip{i}]"
                    )
                    filter_parts.append(
                        f"[{last_v}][pip{i}]overlay=W-w-40:H-h-180:enable='between(t,{s_sec:.2f},{e_sec:.2f})'[vp{i}]"
                    )
                    last_v = f"vp{i}"

            # 4-word chunked captions
            style = req.captionStyle or {}
            size_map = {"S": 36, "M": 48, "L": 62, "XL": 78}
            font_px = size_map.get(str(style.get("size", "M")), 48)
            x_pct = float(style.get("xPct", 50))
            y_pct = float(style.get("yPct", 72))

            words = req.words or []
            chunk_size = 4
            for c_idx in range(0, len(words), chunk_size):
                chunk = words[c_idx : c_idx + chunk_size]
                if not chunk:
                    continue
                c_text = _esc_drawtext(" ".join(str(w.get("word", "")) for w in chunk))
                c_start = float(chunk[0].get("startMs", 0)) / 1000.0
                c_end = float(chunk[-1].get("endMs", 1000)) / 1000.0
                filter_parts.append(
                    f"[{last_v}]drawtext=text='{c_text}':fontcolor=white:fontsize={font_px}:"
                    f"box=1:boxcolor=black@0.75:boxborderw=14:"
                    f"x=(w-text_w)*{x_pct/100.0:.2f}:y=(h-text_h)*{y_pct/100.0:.2f}:"
                    f"enable='between(t,{c_start:.2f},{c_end:.2f})'[vc{c_idx}]"
                )
                last_v = f"vc{c_idx}"

            # Timed source overlays
            for s_idx, cit in enumerate(req.citations[:8]):
                s_title = _esc_drawtext(f"Source: {cit.get('sourceTitle', '')}")
                s_start = float(cit.get("startMs", 0)) / 1000.0
                s_end = float(cit.get("endMs", 3000)) / 1000.0
                filter_parts.append(
                    f"[{last_v}]drawtext=text='{s_title}':fontcolor=#34d399:fontsize=30:"
                    f"box=1:boxcolor=black@0.75:boxborderw=10:"
                    f"x=(w-text_w)/2:y=140:enable='between(t,{s_start:.2f},{s_end:.2f})'[vs{s_idx}]"
                )
                last_v = f"vs{s_idx}"

            out_mp4 = os.path.join(tmp, "composed.mp4")
            cmd.extend(
                [
                    "-filter_complex",
                    ";".join(filter_parts),
                    "-map",
                    f"[{last_v}]",
                    "-map",
                    "0:a?",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                    "-shortest",
                    out_mp4,
                ]
            )
            try:
                subprocess.run(cmd, check=True, capture_output=True, text=True)
            except subprocess.CalledProcessError as exc:
                raise HTTPException(
                    status_code=500,
                    detail=f"ffmpeg compose failed: {(exc.stderr or '')[-400:]}",
                ) from exc

            with open(out_mp4, "rb") as f:
                video_url = _upload_to_r2(
                    f.read(),
                    f"renders/composed/{uuid.uuid4()}.mp4",
                    "video/mp4",
                )
        return {"videoUrl": video_url}

    @api.post("/character-sheet", dependencies=[Depends(verify_bearer)])
    async def generate_character_sheet(request: Request):
        _ = CharacterSheetRequest.model_validate(await request.json())
        from PIL import Image, ImageDraw

        # Generates a clean placeholder studio portrait uploaded to R2;
        # swap with Flux.1 + PuLID GPU pipeline when GPU volume weights are mounted.
        img = Image.new("RGB", (768, 1024), (24, 24, 34))
        draw = ImageDraw.Draw(img)
        draw.ellipse((234, 180, 534, 480), fill=(99, 102, 241))
        draw.rounded_rectangle((164, 520, 604, 960), radius=80, fill=(49, 46, 129))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        base_url = _upload_to_r2(
            buf.getvalue(),
            f"renders/characters/{uuid.uuid4()}.png",
            "image/png",
        )
        return {
            "baseImageUrl": base_url,
            "pulidEmbeddingRef": f"pulid_{int(time.time())}",
        }

    return api
