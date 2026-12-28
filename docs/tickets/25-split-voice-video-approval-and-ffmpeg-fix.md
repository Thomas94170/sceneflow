# 25: Split Voice/Script vs Video Approval & FFmpeg Looping / Aspect-Fit Fix

**Module:** Base Video Step (`/dashboard`) & Modal FFmpeg Render (`services/gpu-inference/modal_app.py`)
**Blocked by:** 23, 24
**Status:** planned (awaiting user approval before implementation)

---

## Root Cause Analysis (Verified in Code)
During end-to-end testing with the 4 standard templates (*Storytime Behind the Scenes* `9:16`, *Deep-Dive Commentary* `16:9`, *Founder Story & Vision* `9:16`, *Multilingual Global Campaign* `9:16`):
1. **Video freezes at ~15s on the 2nd clip**: in `services/gpu-inference/modal_app.py` (`/compose`), stock B-roll video inputs are passed to `ffmpeg` without `-stream_loop -1`. When a clip slot (`e_sec - s_sec`) is longer than the source stock video (~10–15s), the stream ends and `overlay` freezes on the last frame until `e_sec`.
2. **Badly framed zoom on mixed-aspect templates (`16:9` in `9:16`)**:
   - In `/compose`, `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920` zooms a `16:9` source (*Deep-Dive Commentary*) to ~304% height and crops 70% of the sides.
   - In `/concat`, the `concat` demuxer concatenates raw `.mp4` files with different resolutions/FPS/codecs without normalizing streams first.
3. **Coupled Voice & Video Approval on `/dashboard`**: rejecting the video currently deletes the entire project and forces re-generating the AI script and voice.

---

## Scope

### Part A — Independent Script/Voice vs Video Approval on `/dashboard`
1. After clicking **Start creating**:
   - Creates the project (`POST /api/projects`) and generates the voice preview (`POST /api/projects/[id]/voice-preview`) + base video render (`POST /api/projects/[id]/render`).
2. Render **two independent validation cards** under the prompt box:
   - **Card 1 — Script & Voix**:
     - Displays the full generated script (`segments[].scriptText`, editable).
     - Embedded `<audio controls src={voicePreviewUrl} />` player to listen to the voice.
     - Actions: **✓ Valider la voix** | **↻ Refaire script & voix** (saves edited script via `PATCH /api/projects/[id]` or regenerates script, then re-runs `/voice-preview` only).
   - **Card 2 — Vidéo Templates**:
     - Embedded `<video controls src={renderUrl} />` player.
     - Actions: **✓ Valider la vidéo** | **↻ Refaire la vidéo** (re-renders `/render` with updated selected templates without regenerating/losing the script & voice).
3. **Funnel Gate**:
   - **Passer à l'Avatar →** unlocks only when **both** `voiceApproved === true` and `videoApproved === true`.

### Part B — Modal FFmpeg Render Fixes (`services/gpu-inference/modal_app.py`)
1. **`/concat`**:
   - Normalize every input stream before `concat` filter (`scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#0c0c10,fps=30,setsar=1,format=yuv420p`) so mixed `16:9` and `9:16` templates never break timestamps or crop awkwardly.
2. **`/compose`**:
   - Pass `-stream_loop -1` before each video B-roll `-i` input so `trim=start=...:duration=...` never freezes mid-clip when the slot exceeds the source clip's native duration.
   - Respect `fit` (`"contain"` vs `"cover"`): default mixed-aspect clips to `force_original_aspect_ratio=decrease` + centered dark padding (`pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#0c0c10`) instead of aggressive zoom-crop.

---

## Required Tests
1. **Unit / Integration (`apps/web`)**:
   - Pure state/helper test for split `voiceApproved` + `videoApproved` gate (`canProceedToAvatar(voiceApproved, videoApproved)`).
   - Verify `PATCH /api/projects/[id]` + `POST /api/projects/[id]/voice-preview` + `POST /api/projects/[id]/render` work independently without deleting the project.
2. **Python / FFmpeg filter unit test (`services/gpu-inference` or Jest contract test)**:
   - Assert `-stream_loop -1` is present on video B-roll inputs and `pad=1080:1920` normalization is used for `contain` / mixed-aspect clips.
3. **Full Jest suite + `tsc --noEmit`** passing.
