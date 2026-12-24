# 01: Supabase Postgres Schema, pgvector & RLS Policies

**Module:** Auth, Workspaces & DB Foundation
**Blocked by:** None (can start immediately)
**Status:** ready-for-agent

**What to build:**
Full Postgres/Supabase schema (`workspaces`, `workspace_members`, `library_characters`, `director_rules`, `projects`, `project_variants`, `claims_citations`, `review_comments`, `analytics_retention`, `credit_ledger`) with `pgvector` enabled and strict Row-Level Security (RLS) by `workspace_id`.

**Acceptance criteria:**
- [ ] Idempotent SQL migrations + Drizzle/Supabase typed client in `@sceneflow/db`.
- [ ] Foreign keys, cascade/restrict rules, and indexes on `workspace_id`, `project_id`, and `status`.
- [ ] Integration tests verifying RLS isolation across two different workspaces (read/write denied on foreign rows) and adjacent table cascades.
