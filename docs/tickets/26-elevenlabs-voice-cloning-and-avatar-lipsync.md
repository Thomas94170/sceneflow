# 26: Real Multilingual Voice Cloning (ElevenLabs) & Avatar Lip-Sync Generation

**Module:** Library Characters (`/library/characters`), Voice Cloning & NLE Avatar Rendering
**Blocked by:** 04b, 23, 25
**Status:** planned (awaiting user approval before implementation)

---

## Problem Statement
Currently, creating a Video Twin on `/library/characters`:
1. Calls `voiceProvider.synthesize` on Modal `/tts` (`edge_tts`), which ignores `voiceRefUrl` and produces a generic Microsoft voice.
2. Hardcodes the preview phrase in English (`"Hello, I am ${name}."`), so selecting Chinese (`zh`) or French (`fr`) still reads an English sentence.
3. Stores the raw calibration video (`referenceVideoUrl`) as the avatar preview without generating a lip-synced avatar clip.

---

## Scope

### Part A — Real ElevenLabs Instant Voice Cloning on Video Twin Creation
1. **Extract Audio from Calibration Video**:
   - Use Modal (or direct audio extraction endpoint `/extract-audio`) to strip a clean `.mp3`/`.wav` audio sample from `effectiveTwinVideoUrl`.
2. **ElevenLabs Instant Voice Cloning (`POST /v1/voices/add`)**:
   - When `ELEVENLABS_API_KEY` is configured and `avatarType === "video_twin"` (or `realVoiceRefUrl` is provided), upload the extracted audio sample to ElevenLabs `/v1/voices/add` to create a real cloned voice (`elevenlabsVoiceId`).
   - Persist `elevenlabsVoiceId` in `voiceProviderConfig.providerId` and `extractedVoiceRefUrl` as the extracted `.mp3`/`.wav` URL.
3. **Localized Preview Greeting (`eleven_multilingual_v2`)**:
   - Map `language` (`fr`, `en`, `zh`, `es`, `ar`, `de`, `pt`, `ja`) to a localized greeting (e.g., `zh`: `"你好，我是 ${name}，这是我的克隆声音。"`, `fr`: `"Bonjour, je suis ${name}, voici ma voix clonée."`, etc.).
   - Synthesize the preview audio using the newly cloned `elevenlabsVoiceId` via `POST /v1/text-to-speech/{voice_id}` (`model_id: "eleven_multilingual_v2"`), upload to R2, and save as `voiceProviderConfig.previewAudioUrl` so the user hears **their own voice timbre speaking the selected language**.

### Part B — Generated Avatar Preview & NLE Appearance Lip-Sync
1. **Per-Appearance Cloned Voice in NLE**:
   - When synthesizing audio or rendering in `/projects/[id]/edit`, pass the selected character's cloned `voiceProviderConfig.providerId` + each segment's `language` (`fr`, `zh`, `en`, etc.) to ElevenLabs `eleven_multilingual_v2`.
2. **Generated Lip-Sync Video**:
   - Route `avatarProvider.renderLipSync` through **HeyGen** (when `HEYGEN_API_KEY` + `tier === "premium"` / Agency plan) or Modal `/lip-sync` using the cloned audio + character portrait/video so the output shows the generated talking avatar rather than raw calibration footage.
   - Optionally generate a short 3–5s lip-synced avatar preview clip on Video Twin creation so the card on `/library/characters` displays a generated speaking avatar.

---

## Required Tests
1. **Unit (`packages/provider-router`)**:
   - Test `ElevenLabsVoiceCloner` (`POST /v1/voices/add` + `POST /v1/text-to-speech/{voiceId}` with `eleven_multilingual_v2` and mocked `fetchFn`, bounded retries on `429`/`5xx`).
   - Test localized greeting helper across `fr`, `en`, `zh`, `es`, `ar`.
2. **Integration (`apps/web`)**:
   - `POST /api/library/characters` persists cloned `providerId` and localized `previewAudioUrl` when `ELEVENLABS_API_KEY` is provided (with mocked ElevenLabs HTTP client in tests).
   - Zero regression on `ticket04b.integration.test.ts` and full Jest suite + `tsc --noEmit`.
