-- SceneFlow Initial Schema (Idempotent Postgres / Supabase Migration)
CREATE EXTENSION IF NOT EXISTS vector;

-- Helper for RLS: works in tests via SET LOCAL app.current_user_id and in Supabase via auth.uid()
CREATE OR REPLACE FUNCTION sceneflow_current_user_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_user_id', true), ''),
    NULLIF(current_setting('request.jwt.claim.sub', true), '')
  );
$$;

-- 1. Workspaces
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  playbook_type TEXT NOT NULL CHECK (playbook_type IN ('creator', 'agency', 'newsroom', 'business')),
  plan_tier TEXT NOT NULL DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'growth', 'agency')),
  brand_kit_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  credit_balance INTEGER NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  auto_render_monthly_cap INTEGER NOT NULL DEFAULT 10 CHECK (auto_render_monthly_cap >= 0),
  c2pa_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'starter';

-- 2. Workspace Members (RBAC)
CREATE TABLE IF NOT EXISTS workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'creator', 'reviewer', 'client')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- 3. Library Characters (Synthetic Personas & Animated Video Twins)
CREATE TABLE IF NOT EXISTS library_characters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  avatar_type TEXT NOT NULL DEFAULT 'synthetic_photo' CHECK (avatar_type IN ('video_twin', 'synthetic_photo')),
  base_image_url TEXT NOT NULL,
  reference_video_url TEXT,
  extracted_voice_ref_url TEXT,
  consent_transcript TEXT,
  pulid_embedding_ref TEXT,
  voice_provider_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  consent_verification_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE library_characters ADD COLUMN IF NOT EXISTS avatar_type TEXT NOT NULL DEFAULT 'synthetic_photo';
ALTER TABLE library_characters ADD COLUMN IF NOT EXISTS reference_video_url TEXT;
ALTER TABLE library_characters ADD COLUMN IF NOT EXISTS extracted_voice_ref_url TEXT;
ALTER TABLE library_characters ADD COLUMN IF NOT EXISTS consent_transcript TEXT;

-- 4. Director Learned & Manual Rules
CREATE TABLE IF NOT EXISTS director_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('manual', 'ab_test', 'retention_audit')),
  rule_text TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  confidence_score REAL NOT NULL DEFAULT 1.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Projects
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved', 'published')),
  scene_graph_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_trigger TEXT NOT NULL DEFAULT 'manual' CHECK (source_trigger IN ('manual', 'rss', 'notion', 'slack', 'webhook')),
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, external_id)
);

-- 6. Project Variants (A/B Hooks & Multi-Repurposing Formats)
CREATE TABLE IF NOT EXISTS project_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  variant_label TEXT CHECK (variant_label IN ('A', 'B', 'C')),
  format TEXT NOT NULL CHECK (format IN ('9:16', '16:9', 'carousel_4_5', 'thumbnail_16_9')),
  render_url TEXT,
  published_post_url TEXT,
  is_winner BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Claims & Citations (Fact-Checking + pgvector RAG)
CREATE TABLE IF NOT EXISTS claims_citations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  claim_text TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'unverified')),
  overlay_enabled BOOLEAN NOT NULL DEFAULT true,
  timecode_start_ms INTEGER NOT NULL DEFAULT 0,
  timecode_end_ms INTEGER NOT NULL DEFAULT 0,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Review Comments (Frame.io-like)
CREATE TABLE IF NOT EXISTS review_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  timecode_ms INTEGER NOT NULL DEFAULT 0,
  layer_target TEXT,
  body TEXT NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Analytics Retention
CREATE TABLE IF NOT EXISTS analytics_retention (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES project_variants(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram', 'linkedin')),
  source_type TEXT NOT NULL CHECK (source_type IN ('oauth_api', 'screenshot_vision')),
  retention_curve_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  views INTEGER NOT NULL DEFAULT 0,
  avg_watch_time_sec REAL NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Credit Ledger (Atomic Billing & Refund Audit)
CREATE TABLE IF NOT EXISTS credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  stripe_event_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Workspace OAuth Integrations (Encrypted Tokens per Workspace)
CREATE TABLE IF NOT EXISTS workspace_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'tiktok', 'instagram', 'linkedin')),
  encrypted_access_token TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  external_account_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace ON workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_library_characters_workspace ON library_characters(workspace_id);
CREATE INDEX IF NOT EXISTS idx_director_rules_workspace ON director_rules(workspace_id);
CREATE INDEX IF NOT EXISTS idx_projects_workspace_status ON projects(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_project_variants_project ON project_variants(project_id);
CREATE INDEX IF NOT EXISTS idx_claims_citations_project ON claims_citations(project_id);
CREATE INDEX IF NOT EXISTS idx_review_comments_project ON review_comments(project_id);
CREATE INDEX IF NOT EXISTS idx_analytics_retention_variant ON analytics_retention(variant_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_workspace ON credit_ledger(workspace_id);

-- Row-Level Security (RLS)
CREATE OR REPLACE FUNCTION sceneflow_user_workspace_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id();
$$;

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE director_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims_citations ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_retention ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;

-- Policies (drop + create for idempotency)
DROP POLICY IF EXISTS workspaces_member_access ON workspaces;
CREATE POLICY workspaces_member_access ON workspaces
  USING (id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()))
  WITH CHECK (id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS workspace_members_access ON workspace_members;
CREATE POLICY workspace_members_access ON workspace_members
  USING (workspace_id IN (SELECT sceneflow_user_workspace_ids()))
  WITH CHECK (workspace_id IN (SELECT sceneflow_user_workspace_ids()));

DROP POLICY IF EXISTS library_characters_access ON library_characters;
CREATE POLICY library_characters_access ON library_characters
  USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()))
  WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS director_rules_access ON director_rules;
CREATE POLICY director_rules_access ON director_rules
  USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()))
  WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS projects_access ON projects;
CREATE POLICY projects_access ON projects
  USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()))
  WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS project_variants_access ON project_variants;
CREATE POLICY project_variants_access ON project_variants
  USING (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()))
  WITH CHECK (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS claims_citations_access ON claims_citations;
CREATE POLICY claims_citations_access ON claims_citations
  USING (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()))
  WITH CHECK (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS review_comments_access ON review_comments;
CREATE POLICY review_comments_access ON review_comments
  USING (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()))
  WITH CHECK (project_id IN (SELECT p.id FROM projects p JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS analytics_retention_access ON analytics_retention;
CREATE POLICY analytics_retention_access ON analytics_retention
  USING (variant_id IN (SELECT pv.id FROM project_variants pv JOIN projects p ON p.id = pv.project_id JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()))
  WITH CHECK (variant_id IN (SELECT pv.id FROM project_variants pv JOIN projects p ON p.id = pv.project_id JOIN workspace_members wm ON wm.workspace_id = p.workspace_id WHERE wm.user_id = sceneflow_current_user_id()));

DROP POLICY IF EXISTS credit_ledger_access ON credit_ledger;
CREATE POLICY credit_ledger_access ON credit_ledger
  USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()))
  WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = sceneflow_current_user_id()));
