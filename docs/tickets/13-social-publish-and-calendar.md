# 13: Social OAuth Integrations & Content Calendar Auto-Publish

**Module:** Publishing, Ingestion & Billing
**Blocked by:** 09, 12
**Status:** ready-for-agent

**What to build:**
`/settings/integrations` & `/calendar` — OAuth connectors for YouTube, TikTok, Instagram (Meta Graph), and LinkedIn, plus scheduled publishing of `approved` variants and storing `published_post_url` for retention tracking.

**Acceptance criteria:**
- [ ] `POST /api/calendar/schedule` rejects unapproved projects (`409`) and schedules Trigger.dev publish jobs for `approved` variants.
- [ ] On publish completion, `projects.status` updates to `published` and `project_variants.published_post_url` is saved.
- [ ] **Reliability guardrails**: `idempotencyKey` per platform post (prevents duplicate video posts on retry), rate limiting (`429`), bounded retries (`maxAttempts = 3` on transient `5xx` only, `0` on OAuth `401`/`403`), and per-platform checkpointing so successful platforms are skipped on resume.
- [ ] Integration tests verify DB state transitions and OAuth token encryption/isolation per workspace.
