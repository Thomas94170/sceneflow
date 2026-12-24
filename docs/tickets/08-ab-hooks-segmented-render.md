# 08: A/B Hooks Lab & Segmented FFmpeg Concatenation

**Module:** A/B Hooks, Retention & Director Loop
**Blocked by:** 07
**Status:** ready-for-agent

**What to build:**
`/projects/[id]/ab-hooks` — generates 3 intro variants (`A`, `B`, `C`) for the first 3 seconds, renders only the `intro` segments, and concatenates them via FFmpeg with the cached `body` segment.

**Acceptance criteria:**
- [ ] Only `intro` segments are sent to GPU render when `body` is already rendered.
- [ ] `POST /api/projects/[id]/ab-hooks` creates 3 `project_variants` (`A`, `B`, `C`) and deducts segmented credits in `credit_ledger`.
- [ ] Integration tests verify DB rows across `project_variants` and `credit_ledger`; Cypress E2E verifies 3-variant comparison UI.
