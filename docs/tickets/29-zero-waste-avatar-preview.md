# 29: Zero-Waste Avatar Preview (Free Portrait/Background, Language/Tone Tuning & On-Demand HeyGen)

**Module:** Library Characters (`/library/characters`), `/api/library/characters/[id]/preview`
**Blocked by:** 28
**Status:** done

---

## Goal
Eliminate wasted HeyGen API credits during avatar & voice iteration:
1. **Decouple HeyGen from Initial Creation**:
   - Creating a Video Twin (`POST /api/library/characters`) extracts the cutout portrait (`Modal /extract-frame`), clones the voice (`ElevenLabs /v1/voices/add`), and synthesizes the localized preview audio — **0 HeyGen credits spent**.
2. **Free / Zero-HeyGen-Credit Iteration on the Card** (`POST /api/library/characters/[id]/preview`):
   - `action: "portrait"` — change background (`Original`, `Blanc studio #ffffff`, `Sombre #0c0c10`, `Brand Kit`) or capture timestamp (`frameSec`) and update `baseImageUrl` immediately (**0 HeyGen credits**).
   - `action: "voice"` — change `language` (`zh`, `fr`, `en`, `es`, `ar`, etc.), `voiceTone` (`natural`, `calm`, `energetic`), or `previewScript` (auto-translated) using the already-cloned `voiceId` (**0 HeyGen credits, 0 re-cloning**).
3. **Explicit On-Demand HeyGen Generation**:
   - `action: "heygen_video"` — triggered only when the user clicks **"✨ Générer la vidéo Avatar (HeyGen)"** after validating their background and voice.

---

## Required Tests
- Integration (`apps/web/src/app/api/library/characters/ticket29.integration.test.ts`):
  - `POST /api/library/characters/[id]/preview` with `action: "portrait"` updates `baseImageUrl` without calling HeyGen.
  - `action: "voice"` updates `voiceProviderConfig.language` & `previewAudioUrl` using the cloned `providerId` without calling HeyGen.
  - `action: "heygen_video"` calls `HttpHeyGenAvatarProvider` and persists `generatedAvatarUrl`.
- Full Jest suite + `tsc --noEmit` passing.
