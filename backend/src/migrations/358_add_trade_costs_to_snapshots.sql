-- Add per-trade JTD labor cost columns to project_snapshots
-- Populated at snapshot capture time from vp_phase_codes labor breakdown

ALTER TABLE project_snapshots
  ADD COLUMN IF NOT EXISTS sm_cost_jtd DECIMAL(15, 2),
  ADD COLUMN IF NOT EXISTS pf_cost_jtd DECIMAL(15, 2),
  ADD COLUMN IF NOT EXISTS pl_cost_jtd DECIMAL(15, 2),
  ADD COLUMN IF NOT EXISTS admin_cost_jtd DECIMAL(15, 2);

COMMENT ON COLUMN project_snapshots.sm_cost_jtd IS 'Sheet Metal JTD labor cost (phase 30-/35-)';
COMMENT ON COLUMN project_snapshots.pf_cost_jtd IS 'Pipefitter/Piping JTD labor cost (phase 40-/45-)';
COMMENT ON COLUMN project_snapshots.pl_cost_jtd IS 'Plumbing JTD labor cost (phase 50-/55-)';
COMMENT ON COLUMN project_snapshots.admin_cost_jtd IS 'Admin/Office JTD labor cost (phase 70-)';
