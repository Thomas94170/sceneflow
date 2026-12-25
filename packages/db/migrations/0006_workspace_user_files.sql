CREATE TABLE IF NOT EXISTS workspace_user_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  media_type text NOT NULL DEFAULT 'video' CHECK (media_type IN ('video', 'image', 'audio')),
  file_url text NOT NULL,
  file_size_bytes integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
