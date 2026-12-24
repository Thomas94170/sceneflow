# 05b: Consent Verification Pipeline (Video Declaration & Signed Document)

**Module:** Library & Provider Router
**Blocked by:** 05
**Status:** todo

**What to build:**
Upgrade `consentVerificationUrl` from a presence-only check into a verifiable, auditable **Consent Verification Pipeline** for real-likeness avatars (`My Avatar (Photo + Voice)` on `/library/characters`) to prevent unauthorized deepfakes and provide a legally/API-auditable proof for HeyGen, ElevenLabs, and workspace compliance:

1. **Two Supported Consent Formats:**
   - **Option Vidéo (Recommandée, standard HeyGen) :** courte vidéo face caméra de **5 à 15 secondes** (`.mp4`, `.mov`, `.webm`) où la personne prononce à voix haute la phrase affichée à l'écran :
     - FR : *« Je soussigné(e) [Prénom Nom], autorise la création et l'utilisation de mon avatar et de ma voix sur SceneFlow. »*
     - EN : *"I, [Full Name], authorize the creation and use of my avatar and voice on SceneFlow."*
   - **Option Document :** attestation signée en `.pdf` ou photo (`.jpg`, `.png`) mentionnant l'autorisation explicite pour SceneFlow, le nom complet et la signature.

2. **Automated Validation & Audit Trail:**
   - **Video checks:** verify duration is between `5s` and `15s` and audio track is present; run ASR transcription (Whisper / provider adapter, stubbed in CI) and verify declared name + consent keywords (`autorise`/`authorize`, `SceneFlow`, `avatar`, `voix`/`voice`).
   - **Document checks:** extract text/OCR (PDF parser / OpenRouter Vision adapter, stubbed in CI) and verify declared name + consent mention (`SceneFlow`).
   - **DB Audit Trail:** persist `consent_type` (`video_declaration` | `signed_document`), `consent_status` (`pending` | `verified` | `rejected`), `consent_declared_name`, `consent_extracted_text`, `consent_verified_at`, and `consent_submitted_by` on `library_characters` / `consent_verifications`.
   - **UI (`/library/characters`):** add format selector (`Video Declaration 5–15s (Recommended)` vs `Signed Document`), live teleprompter phrase with `[Full Name]`, optional in-browser webcam `MediaRecorder` (5–15s) alongside `MediaDropzone`, and clear status badge (`Verified` / `Rejected` with reason).
   - **Guardrails:** `idempotencyKey`, rate limiting (`429`), bounded retries (`maxAttempts = 3`) on transient ASR/Vision errors, `0` retries on deterministic `422` validation failures.

**Acceptance criteria:**
- [ ] Drizzle schema + migration adds consent audit fields (`consent_type`, `consent_status`, `consent_declared_name`, `consent_extracted_text`, `consent_verified_at`).
- [ ] `POST /api/library/characters/verify-consent` (and `POST /api/library/characters`) enforces `403` when missing consent, `422` when video duration `< 5s` or `> 15s` or consent phrase/OCR mismatch, and `200`/`201` with `consent_status = "verified"` when valid.
- [ ] `/library/characters` displays the consent format toggle, teleprompter sentence, webcam recorder (5–15s) or `MediaDropzone`, and verification feedback.
- [ ] Unit tests (duration bounds, FR/EN phrase matching, OCR matching), Integration + DB blast-radius tests (including idempotency, `429` rate limit, bounded retries), and Cypress E2E pass.
