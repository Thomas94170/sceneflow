# SceneFlow — Product & Technical Specification

## Problem Statement
Creators, agencies, newsrooms, and B2B teams struggle to scale video production across languages and platforms. Existing AI video studios generate isolated clips without performance feedback: videos drop off in the first 3 seconds, lack verifiable source citations, require manual re-editing per aspect ratio, and offer no agency approval or automated ingestion pipeline.

## Solution
**SceneFlow** (*"AI Video Studio That Learns"*) is an English-first, multilingual AI video growth platform with zero fixed GPU cost at launch (serverless open-weight models behind a `ProviderRouter` ready for premium APIs):
1. **Animated Video Avatar Twin (Primary — Argil.ai-style)** & synthetic fallback (`Flux.1 + PuLID`): users record via guided webcam (teleprompter: ~5s spoken consent phrase + ≥30s natural speech, total 20s–90s, max 150 MB) or upload `.mp4/.mov/.webm`. FFmpeg extracts audio for automatic multilingual voice cloning (`Fish Speech / CosyVoice2` on Modal, or `ElevenLabs` on paid tiers), while `ProviderRouter` routes video-to-video lip-sync by subscription tier (`LatentSync / MuseTalk` on Modal for standard plans → `SyncLabs / HeyGen / Tavus` for Pro/Agency plans). RTL (`dir="rtl"`) supported.
2. Segmented Scene Graph (`intro` 0–3s vs `body`) enabling 1-click A/B hook rendering without re-rendering the full video.
3. Retention curve overlaid on the timeline (YouTube OAuth via encrypted `workspace_integrations` + J+1/J+3/J+7 sync, and OpenRouter Vision screenshot extraction with editable preview) feeding explicit, editable rules back into the `Director`.
4. Automated fact-checking (`Brave Search API` + `pgvector` RAG) with toggleable on-screen citation overlays.
5. Multi-repurposing (`9:16`, `16:9`, `4:5` carousel, `16:9` thumbnail), Frame.io-like review links with approval gates, and `Draft-first` RSS/Notion/Slack/Webhook ingestion (with production RSS cron poller, Notion OAuth, Slack signing verification, and per-workspace webhook secret UI in Phase 5).
6. **Custom Video Upload + Avatar Medallion (PiP)** : Direct browser-to-R2 presigned upload (`.mp4`/`.mov`/`.webm`, max 100 MB / 3 min) from `/projects/new` or `/projects/[id]/edit`, with per-segment PiP medallion presets (`circle` / `rounded_rect`, corner position, size `S`/`M`/`L`, show/hide toggle), configurable audio mix (`mute`, `duck_20db`, `original_only`), auto loop/trim + `startOffsetSec`, and `cover` vs `contain` (blurred background) aspect adaptation.
7. **Verifiable Consent & Anti-Deepfake Audit (`05b`)** : Mandatory consent proof for real voice/photo avatars via either a **5–15s face-camera video declaration** (`.mp4`/`.mov`/`.webm`, ASR-checked against the FR/EN SceneFlow authorization phrase + single-use 4-digit server challenge code) or a **signed document** (`.pdf`/`.jpg`/`.png`, OCR-checked), stored under private prefix `consent/{workspaceId}/...` with full audit trail (`consent_status`, `consent_type`, `consent_declared_name`, `consent_extracted_text`, `consent_verified_at`) for HeyGen/ElevenLabs compliance.
8. **Studio Timeline v2 (`17`)** : Multi-clip B-roll track (`startSec`–`endSec`) fed by custom uploads or **Pexels/Pixabay/Unsplash** stock search (`/api/media/search`), unlimited timed `+ Add Source` overlays, YouTube-style caption sizing (`S`/`M`/`L`/`XL`) with mouse drag-and-drop `(xPct, yPct)` positioning on the 9:16 preview, and full FFmpeg compositing on Modal (`POST /compose`).
9. **Studio Workspace v3 (`18`, superseded in UI by `23`)** : Original 3-column workspace (`Director & Brief` | `Preview / Editor` | `Library / Files / Outputs`), `Listen & Approve` voice validation, iterative `Director` chat (`OPENROUTER_API_KEY`), and Ken Burns animation for image B-rolls (`mediaType: "image"`) in Modal `/compose`.
10. **Gated Funnel & Modular NLE Editor (`23`–`24`)** : Strict step-by-step creation funnel where each step must be validated before unlocking the next (`Workspace` → `Brand Kit` (1 per workspace) → `Base Video` via 1–10 selected video templates + AI script → `Avatar` via existing selection or ~1 min guided recording → `Modular NLE Editor` replacing the 2,200-line `edit/page.tsx` monolith with image interruptions, clip split, draggable captions, and timed proof track).
11. **Split Voice/Script vs Video Approval & FFmpeg Render Reliability (`25`)** : On `/dashboard` (Step 3), decouple **Script + Voice** validation (editable script + `<audio>` preview via `/api/projects/[id]/voice-preview`, approve/regenerate independently) from **Video Templates** validation (approve/re-render templates without losing the approved script/voice). Fix Modal FFmpeg `/concat` and `/compose` so short stock clips loop cleanly (`-stream_loop -1`) without freezing mid-clip and mixed-aspect templates (`16:9` inside `9:16`, e.g. *Deep-Dive Commentary*) normalize cleanly with `contain` + padding instead of aggressive zoom-crop.
12. **Real Multilingual Voice Cloning & Avatar Lip-Sync (`26`)** : When creating a Video Twin (`/api/library/characters`), extract the speaker's audio from the calibration video, create a real cloned voice via **ElevenLabs Instant Voice Cloning** (`POST /v1/voices/add`, stored as `voiceProviderConfig.providerId`), and synthesize the preview greeting **in the selected language** (`eleven_multilingual_v2`, e.g., Chinese, French, Spanish, Arabic) using that cloned voice.
13. **HeyGen Real Talking-Photo Lip-Sync (`27`)** : Extract a clean portrait `.jpg` frame from the calibration video via Modal `POST /extract-frame`, upload cloned ElevenLabs MP3 audio to R2 so it has a public `https://` URL, upload the portrait to HeyGen (`upload.heygen.com/v1/talking_photo`), trigger `POST /v2/video/generate` (`talking_photo` + `audio_url`), and poll `GET /v1/video_status.get` until `completed` to return and display the real generated talking-avatar `.mp4` on the character card and in NLE renders.
14. **Avatar Split Approval, Bust Segmentation & Voice Directives (`28`)** : On `/library/characters`, stay on the page after creating a Video Twin and require independent **Voice** + **Avatar** approvals before unlocking `"Utiliser & Ouvrir l'Éditeur →"`. Support `rembg` bust segmentation onto a studio white, dark, or Brand Kit background color in Modal `/extract-frame`, custom preview script input, and voice tone directives (`calm`, `natural`, `energetic`) mapped to ElevenLabs `voice_settings`.
15. **Zero-Waste Avatar Iteration (`29`)** : Decouple HeyGen video generation from initial Video Twin creation (`0` HeyGen credits spent during setup). Provide `POST /api/library/characters/[id]/preview` so users can freely change background color/frame (`action: "portrait"`) and language/tone/script (`action: "voice"`, reusing the already-cloned ElevenLabs `providerId`) before explicitly clicking **"✨ Générer la vidéo Avatar (HeyGen)"** (`action: "heygen_video"`).
16. **Multi-Language Avatar Cache & Calibration Reuse (`30`)** : Store `previewAudioByLang` and `generatedAvatarsByLang` inside `voiceProviderConfig` so generating English or Arabic never overwrites Chinese (or any previously rendered language), switching back to a cached language costs `0` credits, and users can reuse an existing Video Twin's calibration video when creating a new avatar.
17. **Avatar Background Templates via Pixabay/Pexels (`31`)** : Provide predefined background themes (*Office / Bureau*, *Space*, *Nature*, *Factory*, *Studio*) plus custom Pixabay/Pexels search & save into `saved-media` (`/library?tab=templates`). Extend Modal `/extract-frame` to accept `bgImageUrl` (with optional subtle depth blur) and composite the `rembg` bust cutout directly onto the chosen scene background at `0` HeyGen credit cost before video generation.

## User Stories
1. As a new user, I want to sign up and pick a Playbook (`creator`, `agency`, `newsroom`, `business`), so that my workspace starts with the right defaults.
2. As a creator, I want to generate a consistent synthetic character and multilingual voice, so that my brand looks and sounds identical across videos.
3. As a growth marketer, I want to generate 3 intro hook variants (`A`, `B`, `C`) without re-rendering the body, so that I can A/B test cheaply and fast.
4. As a user, I want to see my retention curve overlaid on the timeline and promote winning hooks into Director rules, so that future scripts perform better.
5. As a newsroom editor, I want every claim checked against sources and overlaid as `Source: ...` on the video, so that my audience trusts the content.
6. As an agency lead, I want clients to leave timecode-pinned comments on a shareable link and block publishing until `approved`, so that nothing goes live unverified.
7. As an operator, I want RSS/Notion/Slack/Webhook triggers to create `draft` projects within a monthly render cap, so that costs never spiral out of control.

## Implementation Decisions
- **Monorepo**: TypeScript (`apps/web`, `apps/workers`, `packages/*`) + Python serverless GPU (`services/gpu-inference` on Modal/RunPod).
- **Database & ORM**: **Drizzle ORM** over Supabase PostgreSQL + `pgvector` + SQL RLS migrations (`@electric-sql/pglite` for in-memory CI/integration tests).
- **Transactional Emails**: **Resend** (signup verification link, password reset, workspace invites, review notifications, Stripe subscription confirmation).
- **Rate Limiting & Monitoring**: Rate limiting on auth/webhook routes (Upstash Redis / in-memory fallback) + **Sentry** error tracking across Next.js & Trigger.dev.
- **Design System**: Clean Light Marketing (`/`, `/pricing`, `/review/[token]`) + Dark-First Studio (`/dashboard`, `/projects/[id]/*`, `/analytics`).
- **GPU Cost Optimization**: Skip lip-sync GPU computation whenever `skipLipSyncOnFullBroll` is true on a segment.
- **Draft-First Safety**: External triggers never auto-spend GPU credits beyond `auto_render_monthly_cap`.
- **Resumable Step-Checkpointing & Saga Reliability**: All multi-step external API / GPU pipelines (e.g. A/B Hooks, segmented renders) must:
  1. Reserve credits atomically *before* calling external APIs and refund on permanent failure (all-or-nothing DB state).
  2. Enforce `idempotencyKey` + HTTP rate limiting + hard per-job GPU call caps (preventing double-click or infinite-loop billing).
  3. Use bounded retries (`maxAttempts = 3`) on transient errors only (`429`/`5xx`/timeout) and `0` retries on `4xx` deterministic errors.
  4. Persist step-level checkpoints so resuming after a crash continues from the failed step without re-paying already-completed external API calls.
  5. **Mandatory Ticket Gate**: No ticket (`08b`–`15`) that calls external APIs, GPUs, webhooks, or mutates credits/state may be marked `done` without unit/integration tests proving idempotency, rate limiting (`429`), bounded retries, checkpoint resume, and anti-loop caps.

## Testing Decisions (Zero Regression Policy)
Every ticket must ship with tests across all applicable layers, and CI (`GitHub Actions`) blocks merge on any failure:
1. **Unit Tests (Jest)**: Pure domain logic (`timeline-schema`, `director`, `provider-router`, credit math, state transitions).
2. **Integration & DB Blast-Radius Tests (Jest + Test DB)**:
   - Every HTTP route handler (`POST`, `PATCH`, `PUT`, `DELETE`) is tested end-to-end against real Postgres/Supabase tables, asserting both the **direct table** and **adjacent coupled tables**.
   - **Lifecycle Chains**:
     - *Onboarding*: `POST /api/auth/signup` → `POST /api/workspaces` asserts rows in `workspaces` + `workspace_members` + default `director_rules`.
     - *Project & Fact-Check*: `POST /api/projects` → `PATCH /api/projects/[id]` → `POST /api/projects/[id]/fact-check` asserts `projects` + `claims_citations` consistency.
     - *Review & Publish Gate*: `POST /api/review/[token]/comments` → `POST /api/projects/[id]/publish` (must reject `409` if status != `approved`) → `PATCH /api/projects/[id]/approve` → `POST /api/projects/[id]/publish` (succeeds `200`, updates `projects.status` + `project_variants`).
     - *Credits & Billing*: `POST /api/renders` decrements `workspaces.credit_balance` atomically and rolls back on worker failure; Stripe webhook handler is idempotent on duplicate event IDs.
3. **End-to-End Tests (Cypress)**: Critical user journeys in real browser (`/` → `/dashboard`, studio navigation, review link commenting, A/B hooks lab).

## Out of Scope (V1)
- Real-time collaborative multi-cursor timeline editing (CRDT).
- Custom LoRA fine-tuning UI for end users (handled via PuLID/IP-Adapter embeddings).
