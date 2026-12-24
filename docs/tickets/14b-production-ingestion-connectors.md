# 14b: Production Ingestion Connectors (RSS Poller, Notion OAuth, Slack Bot & Webhook UI)

**Module:** Connecteurs Production (OAuth & Vision)
**Blocked by:** 14
**Status:** ready-for-agent

**What to build:**
Make all four ingestion channels production-ready with real external connectors and self-serve configuration in `/automations`:
1. **Real RSS / Atom Cron Poller**: `workspace_feed_subscriptions` table + Trigger.dev 15-min cron parsing real XML/Atom/RSS feeds into `pollExternalFeedWithCheckpointing`.
2. **Notion OAuth & Database Sync**: Notion OAuth integration stored encrypted in `workspace_integrations` + database polling for pages matching trigger status (`Ready for Video`).
3. **Slack `/sceneflow` Slash Command**: `POST /api/webhooks/slack` verifying Slack `X-Slack-Signature` (`v0=...`) + timestamp replay protection (`<= 5 min`) and creating `draft` projects from Slack messages.
4. **Per-Workspace Webhook Secret UI (n8n / Zapier / Make)**: Generate & rotate per-workspace HMAC secrets in `/automations` with copy-paste setup snippets for n8n, Zapier, and Make.

**Acceptance criteria:**
- [ ] `POST /api/automations/feeds` saves RSS feed URLs and real XML/Atom parser ingests new items idempotently via `external_id`.
- [ ] `POST /api/webhooks/slack` verifies `X-Slack-Signature` (`401` on invalid/stale timestamp) and creates a `draft` project.
- [ ] Notion connector fetches pages from a connected Notion database (`401`/`403` fail fast with `0` retries, `5xx` retried up to `3` attempts).
- [ ] `/automations` UI displays per-workspace webhook secret rotation + ready-to-use n8n/Zapier/Make JSON payload examples.
