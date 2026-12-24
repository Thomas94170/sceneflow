# 12: Frame.io-Like Collaborative Review, RBAC & Approval Gate

**Module:** Multi-Repurposing, Fact-Check & Collab
**Blocked by:** 07
**Status:** done

**What to build:**
`/review/[token]` & `/settings/team` — external review links (no account required for clients), timecode-pinned comments (`review_comments`), RBAC roles (`admin`, `creator`, `reviewer`, `client`), and strict publish gate blocking publication until `status === 'approved'`.

**Acceptance criteria:**
- [x] `POST /api/projects/[id]/publish` returns `409 Conflict` if `projects.status !== 'approved'`.
- [x] `POST /api/review/[token]/comments` & `PATCH /api/projects/[id]/approve` enforce token/role permissions and update `review_comments` + `projects.status`.
- [x] **Reliability guardrails**: rate limiting (`429`) on public `/api/review/[token]/comments` (anti-spam), `idempotencyKey` + anti-double-click on comment submit & approve/publish actions, and bounded retries (`maxAttempts = 3`) on Resend review notification emails (non-blocking).
- [x] Integration tests verify full lifecycle (`draft` → `in_review` → rejected publish `409` → `approved` → publish `200`); Cypress E2E verifies timecode commenting.
