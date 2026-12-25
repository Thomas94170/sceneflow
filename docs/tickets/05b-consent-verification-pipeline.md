# 05b: Consent Verification Pipeline (Video Declaration & Signed Document)

**Module:** Library & Provider Router
**Blocked by:** 05
**Status:** done

**What to build:**
Upgrade `consentVerificationUrl` from a presence-only check into a verifiable, auditable **Consent Verification Pipeline** for real-likeness avatars (`My Avatar (Photo + Voice)` on `/library/characters`) to prevent unauthorized deepfakes and provide a legally/API-auditable proof for HeyGen, ElevenLabs, and workspace compliance:

1. **Two Supported Consent Formats + 4-Digit Anti-Replay Challenge:**
   - **Dynamic 4-Digit Challenge (`consent_challenges`):** when opening `My Avatar (Photo + Voice)` on `/library/characters`, `POST /api/library/characters/consent-challenge` generates a server-side 4-digit code (`crypto.randomInt(1000, 10000)`), stores `{ id, workspaceId, userId, code, expiresAt (+15m), usedAt }`, and returns `{ challengeId, code }`.
   - **Option Vidéo (Recommandée, standard HeyGen) :** courte vidéo face caméra de **5 à 15 secondes** (`.mp4`, `.mov`, `.webm`) où la personne prononce à voix haute la phrase affichée à l'écran avec le code dynamique :
     - FR : *« Je soussigné(e) [Prénom Nom], autorise la création et l'utilisation de mon avatar et de ma voix sur SceneFlow, code [4 chiffres]. »*
     - EN : *"I, [Full Name], authorize the creation and use of my avatar and voice on SceneFlow, code [4 digits]."*
   - **Option Document :** attestation signée en `.pdf` ou photo (`.jpg`, `.png`) mentionnant l'autorisation explicite pour SceneFlow, le nom complet, le code challenge (ou signature) et la date.

2. **Automated Validation, Private Storage & Audit Trail:**
   - **Private Consent Storage:** consent uploads (`purpose === "consent"`) use private prefix `consent/{workspaceId}/{uuid}.{ext}` (never `uploads/...` public path) and are served/read via short-lived signed access URLs.
   - **Video checks:** verify duration is between `5s` and `15s` and audio track is present; run ASR transcription (Whisper / provider adapter, stubbed in CI) and verify declared name + consent keywords (`autorise`/`authorize`, `SceneFlow`, `avatar`, `voix`/`voice`) + the 4-digit challenge code (digits or spoken words).
   - **Document checks:** extract text/OCR (PDF parser / OpenRouter Vision adapter, stubbed in CI) and verify declared name + consent mention (`SceneFlow`).
   - **DB Audit Trail:** persist `consent_type` (`video_declaration` | `signed_document`), `consent_status` (`pending` | `verified` | `rejected`), `consent_declared_name`, `consent_extracted_text`, `consent_verified_at`, and `consent_challenge_id` on `library_characters`, and mark `consent_challenges.used_at` atomically on verification.
   - **UI (`/library/characters`):** add format selector (`Video Declaration 5–15s (Recommended)` vs `Signed Document`), live teleprompter phrase with `[Full Name]` + dynamic 4-digit code, optional in-browser webcam `MediaRecorder` (5–15s) alongside `MediaDropzone`, and clear status badge (`Verified` / `Rejected` with reason).
   - **Guardrails:** `idempotencyKey`, rate limiting (`429`), bounded retries (`maxAttempts = 3`) on transient ASR/Vision errors, `0` retries on deterministic `422` validation failures, single-use / 15-min TTL on challenges.

**Acceptance criteria:**
- [x] Drizzle schema + migration adds `consent_challenges` table and consent audit fields (`consent_type`, `consent_status`, `consent_declared_name`, `consent_extracted_text`, `consent_verified_at`, `consent_challenge_id`) on `library_characters`.
- [x] `purpose === "consent"` presigns under private prefix `consent/{workspaceId}/...`.
- [x] `POST /api/library/characters/consent-challenge` generates a 4-digit challenge (15-min TTL, workspace member only).
- [x] `POST /api/library/characters/verify-consent` (and `POST /api/library/characters`) enforces `403` when missing consent or invalid/expired/used challenge, `422` when video duration `< 5s` or `> 15s` or consent phrase/code/OCR mismatch, and `200`/`201` with `consent_status = "verified"` when valid.
- [x] `/library/characters` displays the consent format toggle, teleprompter sentence with 4-digit code, webcam recorder (5–15s) or `MediaDropzone`, and verification feedback.
- [x] Unit tests (duration bounds, FR/EN phrase + 4-digit code matching, OCR matching), Integration + DB blast-radius tests (challenge lifecycle, single-use, idempotency, `429` rate limit, bounded retries), and Cypress E2E pass.
