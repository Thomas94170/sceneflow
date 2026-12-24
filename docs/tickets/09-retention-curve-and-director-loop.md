# 09: Retention Curve Overlay (YouTube OAuth + Vision Import) & Director Loop

**Module:** A/B Hooks, Retention & Director Loop
**Blocked by:** 08
**Status:** ready-for-agent

**What to build:**
`/analytics` + timeline overlay — fetches second-by-second retention via YouTube Analytics OAuth, extracts retention curves from TikTok/IG screenshots via Vision LLM, and promotes winning A/B hooks into editable `director_rules`.

**Acceptance criteria:**
- [ ] `POST /api/analytics/import-screenshot` & OAuth sync store `analytics_retention` rows linked to `project_variants`.
- [ ] `POST /api/projects/[id]/ab-hooks/winner` marks `project_variants.is_winner = true` and inserts/updates `director_rules`.
- [ ] Integration tests verify cross-table lifecycle (`analytics_retention` → `project_variants` → `director_rules`); Cypress E2E verifies curve rendering on timeline.
