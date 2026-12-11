-- Add vendors and shout_outs columns to post_job_meeting
ALTER TABLE post_job_meeting
  ADD COLUMN IF NOT EXISTS vendors    JSONB DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS shout_outs JSONB DEFAULT '{}';
