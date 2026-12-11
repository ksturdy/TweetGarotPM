-- Migration 357: Add section_completion tracking to post_job_meeting

ALTER TABLE post_job_meeting
  ADD COLUMN IF NOT EXISTS section_completion JSONB NOT NULL DEFAULT '{}';
