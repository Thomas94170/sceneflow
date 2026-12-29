# 27: HeyGen Real Talking-Photo Lip-Sync & Generated Avatar Preview

**Module:** Provider Router (`HttpHeyGenAvatarProvider`), Modal (`/extract-frame`), Library Characters (`/library/characters`)
**Blocked by:** 26
**Status:** done

---

## Goal
Replace the single-shot placeholder call in `HttpHeyGenAvatarProvider` with the full real **HeyGen Talking-Photo + Audio Lip-Sync pipeline** so that:
1. Creating a Video Twin extracts a clean portrait frame (`POST /extract-frame` on Modal), clones the voice via ElevenLabs (Ticket `26`), uploads the synthesized MP3 to R2 for a public URL, and generates a **real talking-avatar MP4 preview** via HeyGen.
2. The character card on `/library/characters` displays the **generated AI avatar video** (`generatedAvatarUrl`) speaking the localized greeting in the user's cloned voice.
3. NLE renders on Growth/Agency plans use the same real HeyGen `talking_photo` + polling flow for every avatar appearance.

---

## Pipeline Steps
1. **Modal `POST /extract-frame`**: extract a `720x1280` JPEG frame from `videoUrl` at `t=1.0s` (fallback `t=0s`) and upload to R2.
2. **Public Audio URL**: upload `data:audio/mpeg;base64,...` buffers to R2 via `uploadPublicMediaBuffer` in `apps/web/src/lib/storage.ts` so HeyGen can fetch `audio_url` over HTTPS.
3. **HeyGen `HttpHeyGenAvatarProvider.renderTalkingHead`**:
   - Upload portrait image (`characterBaseImageUrl`) to `https://upload.heygen.com/v1/talking_photo` → `talking_photo_id`.
   - Start render via `POST https://api.heygen.com/v2/video/generate` with `character: { type: "talking_photo", talking_photo_id }` and `voice: { type: "audio", audio_url }`.
   - Poll `GET https://api.heygen.com/v1/video_status.get?video_id=...` with bounded attempts until `status === "completed"` → return `{ videoUrl }`.

---

## Required Tests
- Unit (`packages/provider-router/src/ticket27.test.ts`): mock `fetchFn` across image download → `upload.heygen.com/v1/talking_photo` → `v2/video/generate` → `v1/video_status.get` (`processing` → `completed`) and assert final `videoUrl`.
- Full Jest suite + `tsc --noEmit` passing.
