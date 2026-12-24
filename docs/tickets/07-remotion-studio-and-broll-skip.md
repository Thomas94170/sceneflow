# 07: Remotion 9:16 Studio, WhisperX Captions & B-Roll Lip-Sync Skip

**Module:** Studio, Remotion & Segmented Render
**Blocked by:** 06
**Status:** ready-for-agent

**What to build:**
`/projects/[id]/edit` — Dark-First studio with live Remotion `9:16` player, word-level captions (`WhisperX`, RTL-ready), and Trigger.dev render pipeline that skips GPU lip-sync on `skipLipSyncOnFullBroll` segments and uploads MP4 to Cloudflare R2.

**Acceptance criteria:**
- [ ] Render job skips `AvatarProvider` calls for segments marked `skipLipSyncOnFullBroll: true` (verified via unit test).
- [ ] `POST /api/projects/[id]/render` triggers worker, updates `project_variants.render_url`, and records usage in `credit_ledger`.
- [ ] Cypress E2E verifies opening studio, editing segment text, and triggering preview/render state.
