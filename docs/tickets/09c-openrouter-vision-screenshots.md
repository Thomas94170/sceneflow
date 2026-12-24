# 09c: OpenRouter Vision Screenshot Extractor (TikTok / Instagram)

**Module:** Connecteurs Production (OAuth & Vision)
**Blocked by:** 09
**Status:** ready-for-agent

**What to build:**
Real Vision LLM retention curve extraction from uploaded TikTok & Instagram Insights screenshots (`.png`, `.jpg`, `.webp`, max 10 MB) via OpenRouter (`google/gemini-2.5-flash`), validated with a strict Zod schema and displayed in an editable preview before saving to `analytics_retention`.

**Design decisions (from `/grill-me`):**
- **Upload & Validation**: Accept `.png`, `.jpg`, `.webp` (`<= 10 MB`) in `/analytics`, convert to base64 or presigned URL, and send to OpenRouter Vision with structured JSON prompt.
- **Strict Zod + Editable Preview**: Parse `{ retentionCurve: [{ second, retentionPct }], views, avgWatchTimeSec, confidence }` via Zod; let the user review and adjust extracted points in `/analytics` before committing to `POST /api/analytics/import-screenshot` (preventing noisy `director_rules`).
- **Graceful fallback & Reliability**: If `OPENROUTER_API_KEY` is unset in local/CI, return explicit `mock` mode indicator; enforce `maxAttempts = 3` on `5xx`, `0` retries on `4xx`, `idempotencyKey`, and `429` rate limiting.

**Acceptance criteria:**
- [ ] `OpenRouterVisionExtractor` calls OpenRouter chat completions with image payload and validates response against `VisionRetentionResponseSchema`.
- [ ] `/analytics` UI supports dragging/selecting a `.png`/`.jpg`/`.webp` screenshot, previewing & editing extracted points, and saving to `analytics_retention`.
- [ ] Integration tests (with mocked OpenRouter HTTP) verify Zod rejection on malformed Vision JSON, `5xx` retry behavior, and `4xx` immediate failure.
