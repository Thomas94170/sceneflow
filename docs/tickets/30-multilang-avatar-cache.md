# 30: Multi-Language Avatar & Voice Cache + Calibration Video Reuse

**Module:** Library Characters (`/library/characters`), `library-handlers.ts`
**Blocked by:** 29
**Status:** done

---

## Goal
Allow users to keep and switch between multiple generated languages on the same Avatar without losing previously rendered videos or re-filming:
1. **Per-Language Cache Maps in `voiceProviderConfig`**:
   - `previewAudioByLang: Record<string, string>`
   - `generatedAvatarsByLang: Record<string, string>`
   - All R2 URLs inside both maps are automatically refreshed (`refreshR2SignedUrlIfNeeded`) on `GET /api/library/characters`.
2. **Non-Destructive Language Switching (`action: "voice"`)**:
   - Switching to a language already in `previewAudioByLang` restores its cached audio and cached HeyGen video (`generatedAvatarsByLang[lang]`) immediately without spending credits (unless `forceRegenerate: true` or a new `previewScript` is provided).
   - Generating HeyGen video (`action: "heygen_video"`) stores the result under `generatedAvatarsByLang[activeLang]` while preserving all other languages.
3. **Reuse Existing Calibration Video**:
   - On `/library/characters`, allow picking an existing Video Twin's `referenceVideoUrl` to create another avatar without re-recording 1 minute.

---

## Required Tests
- Integration (`apps/web/src/app/api/library/characters/ticket30.integration.test.ts`):
  - Generate `zh` voice + HeyGen video, then `en` voice + HeyGen video, then switch back to `zh`:
    - Assert both `zh` and `en` URLs remain preserved in `generatedAvatarsByLang` and `previewAudioByLang`.
    - Assert switching back to `zh` restores `zh` audio & video with `0` extra TTS/HeyGen calls.
- Full Jest suite + `tsc --noEmit` passing.
