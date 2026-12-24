# 10: Multi-Repurposing Pack (16:9, 4:5 Carousel & Thumbnail)

**Module:** Multi-Repurposing, Fact-Check & Collab
**Blocked by:** 07
**Status:** ready-for-agent

**What to build:**
`/projects/[id]/repurpose` — adapts the same `SceneGraph` into a `16:9` layout (avatar medallion + slides), a `4:5` PDF/PNG carousel (Remotion Still / Satori), and a `16:9` thumbnail (`Flux.1`).

**Acceptance criteria:**
- [ ] `POST /api/projects/[id]/repurpose` creates `project_variants` for `16:9` and `carousel_4_5` without altering the source `9:16` variant.
- [ ] **Reliability guardrails**: atomic credit Saga (reserve → refund + R2 cleanup on permanent failure), `idempotencyKey` + anti-double-click, rate limit (`429`), bounded retries (`maxAttempts = 3`), hard cap (`<= 3` formats per call), and step-level checkpointing so `16:9` is skipped on resume if only `4:5`/thumbnail crashed.
- [ ] Unit tests verify `ASPECT_RATIO_DIMENSIONS` and layout mapping; integration tests verify DB variant creation.
- [ ] Cypress E2E verifies switching between `9:16`, `16:9`, and `4:5` previews.
