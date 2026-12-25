CREATE TABLE IF NOT EXISTS workspace_saved_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('pixabay', 'unsplash')),
  external_id text NOT NULL,
  media_type text NOT NULL DEFAULT 'video' CHECK (media_type IN ('video', 'image')),
  title text NOT NULL,
  preview_url text NOT NULL,
  thumbnail_url text,
  aspect_ratio text NOT NULL DEFAULT '16:9',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS workspace_saved_media_unique_idx
  ON workspace_saved_media (workspace_id, provider, external_id);
