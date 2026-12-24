# 02: Auth Flow & Onboarding Playbook Setup

**Module:** Auth, Workspaces & DB Foundation
**Blocked by:** 01
**Status:** ready-for-agent

**What to build:**
Sign Up / Sign In / Reset Password pages (`/login`, `/signup`, `/reset-password`) with **Resend** transactional emails (email verification link on signup, password reset link), **Drizzle ORM** persistence in `@sceneflow/db`, and Playbook Onboarding (`/onboarding`) that atomically creates a workspace, assigns the `admin` role, and seeds default `director_rules`.

**Acceptance criteria:**
- [ ] Drizzle schema & typed repositories in `@sceneflow/db` matching `0001_initial_schema.sql`.
- [ ] `POST /api/auth/signup` & `POST /api/auth/reset-password` send verification/reset links via `EmailProvider` (**Resend** in prod, mockable/spyable in tests) and enforce rate limiting.
- [ ] `POST /api/workspaces` creates rows in `workspaces`, `workspace_members`, and `director_rules` in a single transaction.
- [ ] Integration tests verify direct (`workspaces`) and adjacent (`workspace_members`, `director_rules`) DB state after HTTP calls, plus rollback on invalid playbook.
- [ ] Cypress E2E test covers signup → playbook selection → redirect to `/dashboard`.
