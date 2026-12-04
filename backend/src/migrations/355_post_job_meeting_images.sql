-- Images attached to a post-job meeting (used for case study material)
CREATE TABLE IF NOT EXISTS post_job_meeting_images (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  file_name     VARCHAR(255) NOT NULL,
  file_path     VARCHAR(500) NOT NULL,
  file_size     INTEGER,
  file_type     VARCHAR(100),
  caption       TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_hero_image BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by   INTEGER REFERENCES users(id),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pjm_images_project
  ON post_job_meeting_images(project_id, tenant_id);
