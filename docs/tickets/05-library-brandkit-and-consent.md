# 05: Brand Kit, Multi-Script Assets & Consent/C2PA Guardrails

**Module:** Library & Provider Router
**Blocked by:** 02
**Status:** ready-for-agent

**What to build:**
`/library/brand` for brand colors, multi-script fonts (`Noto Sans` Latin/Arabic/SC), logos, and B-roll assets, plus mandatory consent verification for any uploaded real voice/photo and C2PA metadata toggle.

**Acceptance criteria:**
- [ ] `PATCH /api/workspaces/brand` updates brand kit JSON and `c2pa_enabled`.
- [ ] Real voice/photo upload blocked (`403`) unless `consent_verification_url` is attached.
- [ ] Integration tests verify DB persistence and guardrails; Cypress E2E verifies Brand Kit save.
