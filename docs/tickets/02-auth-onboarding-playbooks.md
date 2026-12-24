# 02: Auth Flow & Onboarding Playbook Setup

**Module:** Auth, Workspaces & DB Foundation
**Blocked by:** 01
**Status:** ready-for-agent

**What to build:**
Sign Up / Sign In / Reset Password pages (`/login`, `/signup`, `/reset-password`) and Playbook Onboarding (`/onboarding`) that atomically creates a workspace, assigns the `admin` role, and seeds default `director_rules`.

**Acceptance criteria:**
- [ ] `POST /api/workspaces` creates rows in `workspaces`, `workspace_members`, and `director_rules` in a single transaction.
- [ ] Integration tests verify direct (`workspaces`) and adjacent (`workspace_members`, `director_rules`) DB state after HTTP calls, plus rollback on invalid playbook.
- [ ] Cypress E2E test covers signup → playbook selection → redirect to `/dashboard`.
