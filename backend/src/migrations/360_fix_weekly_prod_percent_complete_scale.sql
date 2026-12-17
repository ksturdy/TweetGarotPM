-- Fix phase_schedule_items.percent_complete values stored as 0-1 decimal by WeeklyProduction.
-- WeeklyProduction was computing qty_installed/quantity without * 100, so values like
-- 0.1291 (should be 12.91%) were stored. The formula pct/100 then produced 0.001291 as
-- the fraction, inflating projected costs by ~100x in the group aggregation.
UPDATE phase_schedule_items
SET percent_complete = percent_complete * 100
WHERE percent_complete > 0 AND percent_complete < 1;
