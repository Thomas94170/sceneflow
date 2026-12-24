# 08b: Custom Video Upload & Talking Avatar Medallion (PiP)

**Module:** A/B Hooks, Retention & Director Loop
**Blocked by:** 07, 08
**Status:** ready-for-agent

**What to build:**
Allow users to upload an existing video (`.mp4`, `.mov`, `.webm`, max 100 MB / 3 min) via direct Cloudflare R2 presigned URL from `/projects/new` or `/projects/[id]/edit`, and overlay a talking avatar medallion (Picture-in-Picture) per segment.

**Design decisions (from `/grill-me`):**
- **Audio mix per segment** (`backgroundAudioMode`): `mute` (avatar voice only), `duck_20db` (default: background video at -20 dB under avatar voice), or `original_only` (medallion hidden, `skipLipSyncOnFullBroll = true`).
- **Medallion PiP presets** (`avatarOverlay`): `enabled` (boolean), `shape` (`circle` | `rounded_rect`), `position` (`bottom-left` | `bottom-right` | `top-left` | `top-right`), `size` (`S` | `M` | `L`).
- **Duration & Aspect Ratio**: Automatic `loop` / `trim` to match avatar voice duration + optional `startOffsetSec`; ratio adaptation `cover` (centered crop) vs `contain` (blurred background fill, default for `16:9` screencasts in `9:16`).
- **Entry points**: Upload option directly in `/projects/new` (initializes project with uploaded background video) and per-segment override in `/projects/[id]/edit`.

**Acceptance criteria:**
- [ ] `POST /api/uploads/presign` validates file extension (`.mp4`, `.mov`, `.webm`), size (`<= 100 MB`), and duration (`<= 180s`), returning a presigned R2 upload URL + public media URL.
- [ ] `SceneSegmentSchema` validates `avatarOverlay`, `backgroundAudioMode`, `backgroundFit`, and `startOffsetSec`.
- [ ] Worker skips GPU lip-sync when `avatarOverlay.enabled === false` (`skipLipSyncOnFullBroll: true`) and applies FFmpeg PiP + audio ducking (`-20 dB`) / loop-trim when enabled.
- [ ] **Reliability guardrails**: rate limiting (`429`) on `/api/uploads/presign`, `idempotencyKey` + anti-double-click on upload/render, bounded retries (`maxAttempts = 3` on transient R2/FFmpeg errors only), and step-level checkpointing so FFmpeg/render resumes from the failed segment.
- [ ] Unit tests verify Zod bounds & worker PiP/skip behavior; integration tests verify presign validation & project persistence; Cypress E2E verifies medallion preset controls in Studio.
