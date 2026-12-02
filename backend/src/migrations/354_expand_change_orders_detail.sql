-- Migration 354: Expand change_orders with wizard detail columns
ALTER TABLE change_orders
  ADD COLUMN IF NOT EXISTS change_cause        VARCHAR(60),
  ADD COLUMN IF NOT EXISTS cause_reference     TEXT,
  ADD COLUMN IF NOT EXISTS productivity_factors JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS composite_loss_pct  DECIMAL(6,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS labor_lines         JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS material_lines      JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS equipment_lines     JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS overhead_pct        DECIMAL(5,2) DEFAULT 15,
  ADD COLUMN IF NOT EXISTS home_office_overhead_pct DECIMAL(5,2) DEFAULT 5,
  ADD COLUMN IF NOT EXISTS profit_pct          DECIMAL(5,2) DEFAULT 10,
  ADD COLUMN IF NOT EXISTS bond_pct            DECIMAL(5,2) DEFAULT 1.5,
  ADD COLUMN IF NOT EXISTS labor_subtotal      DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS material_subtotal   DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS equipment_subtotal  DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS wizard_data         JSONB DEFAULT '{}';
