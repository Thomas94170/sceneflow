# 14: Zero-Friction Ingestion (RSS, Notion, Slack, Webhooks) & Draft-First Cap

**Module:** Publishing, Ingestion & Billing
**Blocked by:** 06
**Status:** ready-for-agent

**What to build:**
`/automations` — inbound webhooks (n8n/Zapier/Make), RSS cron polling, Notion & Slack triggers creating `draft` projects (`source_trigger`), strictly enforcing `auto_render_monthly_cap` before any GPU spend.

**Acceptance criteria:**
- [ ] `POST /api/webhooks/ingest/[workspaceId]` validates HMAC signature, enforces rate limiting (`429`), deduplicates `external_id` (`idempotency`), creates a `draft` project, and never triggers GPU render if `auto_render_monthly_cap` is reached (hard anti-loop cap).
- [ ] Bounded retries (`maxAttempts = 3` on transient RSS/Notion/Slack fetch errors) with per-item checkpointing so already-ingested RSS items are never reprocessed.
- [ ] Integration tests verify webhook idempotency (duplicate `external_id` ignored) and DB state in `projects` + `workspaces`.
- [ ] Cypress E2E verifies configuring an RSS/webhook trigger in `/automations`.
