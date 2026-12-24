-- Ticket 05b: Consent verification challenges & audit trail
CREATE TABLE IF NOT EXISTS consent_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consent_challenges_workspace ON consent_challenges(workspace_id);

ALTER TABLE library_characters
  ADD COLUMN IF NOT EXISTS consent_type TEXT CHECK (consent_type IN ('video_declaration', 'signed_document')),
  ADD COLUMN IF NOT EXISTS consent_status TEXT NOT NULL DEFAULT 'pending' CHECK (consent_status IN ('pending', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS consent_declared_name TEXT,
  ADD COLUMN IF NOT EXISTS consent_extracted_text TEXT,
  ADD COLUMN IF NOT EXISTS consent_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_challenge_id UUID REFERENCES consent_challenges(id) ON DELETE SET NULL;
