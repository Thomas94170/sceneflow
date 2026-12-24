# 09b: YouTube Analytics OAuth & Encrypted Token Vault

**Module:** Connecteurs Production (OAuth & Vision)
**Blocked by:** 09
**Status:** ready-for-agent

**What to build:**
Real YouTube Analytics OAuth integration (`yt-analytics.readonly` + `youtube.readonly`) with multi-tenant encrypted `workspace_integrations` table (AES-256-GCM via `OAUTH_ENCRYPTION_KEY`), automatic token refresh, manual sync + J+1/J+3/J+7 Trigger.dev cron with checkpointing, and an interactive Google Cloud setup wizard.

**Design decisions (from `/grill-me`):**
- **Read-only scopes first**: `https://www.googleapis.com/auth/yt-analytics.readonly` and `https://www.googleapis.com/auth/youtube.readonly` (publishing scopes deferred to Ticket 13).
- **Encrypted storage**: `workspace_integrations` table storing `workspace_id`, `provider` (`youtube`), `encrypted_access_token`, `encrypted_refresh_token`, `expires_at`, `external_account_id`.
- **Sync cadence**: Manual **Sync YouTube** button in `/analytics` + scheduled J+1, J+3, J+7 Trigger.dev job reusing `syncVariantsRetentionBatch` checkpointing.
- **Graceful fallback**: Returns structured `503` on `/api/integrations/youtube/connect` when `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are unset so CI remains green.

**Acceptance criteria:**
- [ ] `workspace_integrations` migration + AES-256-GCM encrypt/decrypt helpers tested in unit tests.
- [ ] `GET /api/integrations/youtube/connect` & `GET /api/integrations/youtube/callback` store encrypted tokens and handle `state` CSRF verification.
- [ ] Real YouTube Analytics API client fetches second-by-second `audienceWatchRatio` with `maxAttempts = 3` on `5xx` and `0` retries on `4xx`.
- [ ] Interactive setup wizard (`scripts/setup-youtube-oauth.sh` or `/wizard`) documents Google Cloud Console steps and `.env` setup.
