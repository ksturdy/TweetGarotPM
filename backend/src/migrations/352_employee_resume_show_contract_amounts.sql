-- Add show_contract_amounts toggle to employee_resumes
-- Controls whether contract/project values appear on the resume PDF and preview

ALTER TABLE employee_resumes
  ADD COLUMN IF NOT EXISTS show_contract_amounts BOOLEAN NOT NULL DEFAULT TRUE;
