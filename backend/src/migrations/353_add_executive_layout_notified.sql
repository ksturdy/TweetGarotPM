ALTER TABLE user_dashboard_layouts
  ADD COLUMN IF NOT EXISTS executive_layout_notified BOOLEAN NOT NULL DEFAULT FALSE;
