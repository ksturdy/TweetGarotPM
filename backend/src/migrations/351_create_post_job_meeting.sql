-- Migration 351: Create post_job_meeting table for per-project post-construction review

CREATE TABLE IF NOT EXISTS post_job_meeting (
  id              SERIAL PRIMARY KEY,
  tenant_id       INTEGER NOT NULL,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,

  -- Tab 1: Post-Project Information
  project_summary   JSONB NOT NULL DEFAULT '{}',
  team_performance  JSONB NOT NULL DEFAULT '{}',
  contact_summary   JSONB NOT NULL DEFAULT '{}',

  -- Tab 2: Post-Financial
  financials        JSONB NOT NULL DEFAULT '{}',
  cost_review       JSONB NOT NULL DEFAULT '{}',
  gain_fade         JSONB NOT NULL DEFAULT '{}',

  -- Tab 3: Lessons Learned
  risks_outcomes    JSONB NOT NULL DEFAULT '{}',
  lessons_learned   JSONB NOT NULL DEFAULT '{}',

  meeting_date  DATE,
  status        VARCHAR(20) NOT NULL DEFAULT 'draft',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_post_job_meeting_project ON post_job_meeting(project_id);
CREATE INDEX IF NOT EXISTS idx_post_job_meeting_tenant  ON post_job_meeting(tenant_id);
