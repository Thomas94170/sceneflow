# 04b: Animated Video Avatar Twin (Webcam + Upload + Voice Clone + Tiered Lip-Sync)

**Module:** Connecteurs Production & Video Twin (Priorité immédiate)
**Blocked by:** 04, 05, 08b
**Status:** done

**What to build:**
Upgrade `library_characters` & Studio (`/library/characters`, `/projects/[id]/edit`, `/projects/[id]/repurpose`) from static photo-only avatars to **Argil.ai-style Animated Video Twins**:
1. **Primary Flow in `/library/characters` — Record or Upload Video Twin**:
   - **Guided Webcam Capture** (with teleprompter + framing guide) OR **File Upload** (`.mp4`, `.mov`, `.webm`, 20s–90s, max 150 MB via presigned R2 URL).
   - **Two-step calibration script**:
     1. Read spoken consent phrase on camera (*"I authorize SceneFlow to create my digital twin"*), verified by WhisperX + consent checkbox.
     2. Speak naturally facing camera for **≥ 30 seconds** (recommended total 35s–90s) to capture natural head/hand gestures and clean voice audio.
   - Keep `Flux.1 + PuLID` synthetic persona as a secondary tab ("Synthetic Faceless Persona").
2. **Automatic Voice Extraction & Cloning**:
   - Extract audio track from calibration video via FFmpeg → clone voice automatically in `Fish Speech / CosyVoice2` (standard) or `ElevenLabs` (Pro/Agency), with option to override voice.
3. **Subscription-Tiered Video-to-Video Lip-Sync (`ProviderRouter`)**:
   - `creator` / `open_source`: `LatentSync` / `MuseTalk` on Modal Serverless GPU applied to the recorded video loop.
   - `pro` / `agency` (`premium`): `SyncLabs` / `HeyGen` / `Tavus` for higher-fidelity digital twin rendering.
4. **Live Studio Preview**:
   - Replace the static purple `Avatar` circle in `/projects/[id]/edit` and `/projects/[id]/repurpose` with the character's **looping calibration video** (`avatarVideoLoopUrl`) inside the PiP medallion or full-screen avatar shot.

**Acceptance criteria:**
- [x] `library_characters` schema stores `avatar_type` (`video_twin` | `synthetic_photo`), `reference_video_url`, `extracted_voice_ref_url`, and `consent_transcript`.
- [x] `POST /api/library/characters` enforces plan gating (`starter` rejected `403`, `growth` max 2, `agency` max 20), duration (`20s–90s`), file size (`<= 150 MB` via presign), and spoken consent verification (`403` without consent).
- [x] `ProviderRouter.getAvatarProvider(tier)` routes `open_source` → `LatentSync/MuseTalk` and `premium` → `SyncLabs/HeyGen/Tavus` based on workspace subscription tier, and `AvatarRenderInput` accepts `referenceVideoUrl`.
- [x] Studio & Repurpose previews play the character's `reference_video_url` inside the PiP medallion when `avatarOverlay.enabled !== false`.
