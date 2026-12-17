-- Add is_favorite flag to project_photos for report hero image reuse
ALTER TABLE project_photos ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_project_photos_favorite ON project_photos (project_id, tenant_id) WHERE is_favorite = TRUE;
