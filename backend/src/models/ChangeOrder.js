const db = require('../config/database');

// Recalculate all subtotals and total amount from JSONB line items
function computeTotals(co) {
  const compositeLoss = parseFloat(co.composite_loss_pct || 0) / 100;
  const divisor = compositeLoss >= 1 ? 0.4 : 1 - compositeLoss; // floor divisor at 0.4 (60% loss max)

  // Labor
  const laborLines = Array.isArray(co.labor_lines) ? co.labor_lines : [];
  let laborSubtotal = 0;
  for (const line of laborLines) {
    const workers = parseFloat(line.workers || 0);
    const baseHours = parseFloat(line.base_hours || 0);
    const adjHours = (workers * baseHours) / divisor;
    const wageRate = parseFloat(line.wage_rate || 0);
    const fringePct = parseFloat(line.fringe_pct ?? 45) / 100;
    const payrollPct = parseFloat(line.payroll_tax_pct ?? 15) / 100;
    const toolsPct = parseFloat(line.small_tools_pct ?? 3) / 100;
    const rawLabor = adjHours * wageRate;
    const lineTotal = rawLabor * (1 + fringePct + payrollPct + toolsPct);
    laborSubtotal += lineTotal;
  }

  // Materials
  const materialLines = Array.isArray(co.material_lines) ? co.material_lines : [];
  let materialSubtotal = 0;
  for (const line of materialLines) {
    const qty = parseFloat(line.quantity || 0);
    const unitCost = parseFloat(line.unit_cost || 0);
    const markupPct = parseFloat(line.markup_pct ?? 15) / 100;
    materialSubtotal += qty * unitCost * (1 + markupPct);
  }

  // Equipment
  const equipmentLines = Array.isArray(co.equipment_lines) ? co.equipment_lines : [];
  let equipmentSubtotal = 0;
  for (const line of equipmentLines) {
    const days = parseFloat(line.days || 0);
    const dailyRate = parseFloat(line.daily_rate || 0);
    equipmentSubtotal += days * dailyRate;
  }

  const directCost = laborSubtotal + materialSubtotal + equipmentSubtotal;
  const overheadPct = parseFloat(co.overhead_pct ?? 15) / 100;
  const homeOfficePct = parseFloat(co.home_office_overhead_pct ?? 5) / 100;
  const profitPct = parseFloat(co.profit_pct ?? 10) / 100;
  const bondPct = parseFloat(co.bond_pct ?? 1.5) / 100;

  const jobOverhead = directCost * overheadPct;
  const homeOfficeOverhead = directCost * homeOfficePct;
  const beforeProfit = directCost + jobOverhead + homeOfficeOverhead;
  const profit = beforeProfit * profitPct;
  const bond = (beforeProfit + profit) * bondPct;
  const totalAmount = beforeProfit + profit + bond;

  return {
    labor_subtotal: Math.round(laborSubtotal * 100) / 100,
    material_subtotal: Math.round(materialSubtotal * 100) / 100,
    equipment_subtotal: Math.round(equipmentSubtotal * 100) / 100,
    amount: Math.round(totalAmount * 100) / 100,
  };
}

const ChangeOrder = {
  async create({ projectId, project_id, number, title, description, reason, amount, daysAdded, createdBy,
    changeCause, causeReference, productivityFactors, compositeLossPct,
    laborLines, materialLines, equipmentLines,
    overheadPct, homeOfficeOverheadPct, profitPct, bondPct }) {
    const result = await db.query(
      `INSERT INTO change_orders (
         project_id, number, title, description, reason, amount, days_added, created_by, status,
         change_cause, cause_reference, productivity_factors, composite_loss_pct,
         labor_lines, material_lines, equipment_lines,
         overhead_pct, home_office_overhead_pct, profit_pct, bond_pct
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING *`,
      [
        project_id ?? projectId, number, title, description, reason, amount || 0, daysAdded || 0, createdBy,
        changeCause || null, causeReference || null,
        JSON.stringify(productivityFactors || []), compositeLossPct || 0,
        JSON.stringify(laborLines || []), JSON.stringify(materialLines || []), JSON.stringify(equipmentLines || []),
        overheadPct ?? 15, homeOfficeOverheadPct ?? 5, profitPct ?? 10, bondPct ?? 1.5,
      ]
    );
    return result.rows[0];
  },

  async findById(id) {
    const result = await db.query(
      `SELECT co.*,
              p.name as project_name, p.number as project_number,
              u1.first_name || ' ' || u1.last_name as created_by_name,
              u2.first_name || ' ' || u2.last_name as approved_by_name
       FROM change_orders co
       JOIN projects p ON co.project_id = p.id
       LEFT JOIN users u1 ON co.created_by = u1.id
       LEFT JOIN users u2 ON co.approved_by = u2.id
       WHERE co.id = $1`,
      [id]
    );
    return result.rows[0];
  },

  async findByProject(projectId, filters = {}) {
    let query = `
      SELECT co.*,
             u1.first_name || ' ' || u1.last_name as created_by_name,
             u2.first_name || ' ' || u2.last_name as approved_by_name
      FROM change_orders co
      LEFT JOIN users u1 ON co.created_by = u1.id
      LEFT JOIN users u2 ON co.approved_by = u2.id
      WHERE co.project_id = $1
    `;
    const params = [projectId];

    if (filters.status) {
      params.push(filters.status);
      query += ` AND co.status = $${params.length}`;
    }

    query += ' ORDER BY co.number DESC';

    const result = await db.query(query, params);
    return result.rows;
  },

  async update(id, updates) {
    const fields = [];
    const values = [];
    let paramCount = 1;

    // JSON fields that must be stringified
    const jsonFields = ['productivity_factors', 'labor_lines', 'material_lines', 'equipment_lines', 'wizard_data'];

    Object.keys(updates).forEach((key) => {
      if (updates[key] !== undefined) {
        const dbField = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        fields.push(`${dbField} = $${paramCount}`);
        const val = jsonFields.includes(dbField) && typeof updates[key] !== 'string'
          ? JSON.stringify(updates[key])
          : updates[key];
        values.push(val);
        paramCount++;
      }
    });

    values.push(id);
    const result = await db.query(
      `UPDATE change_orders SET ${fields.join(', ')}, updated_at = NOW()
       WHERE id = $${paramCount}
       RETURNING *`,
      values
    );
    return result.rows[0];
  },

  // Save wizard step data and recalculate totals
  async saveWizardStep(id, wizardData) {
    // Merge new data into existing record
    const existing = await this.findById(id);
    if (!existing) return null;

    const merged = { ...existing, ...wizardData };
    const totals = computeTotals(merged);

    const updatePayload = { ...wizardData, ...totals };
    return this.update(id, updatePayload);
  },

  async approve(id, { approvedBy }) {
    const result = await db.query(
      `UPDATE change_orders SET status = 'approved', approved_by = $1, approved_at = NOW(), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [approvedBy, id]
    );
    return result.rows[0];
  },

  async reject(id, { rejectionReason }) {
    const result = await db.query(
      `UPDATE change_orders SET status = 'rejected', rejection_reason = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [rejectionReason, id]
    );
    return result.rows[0];
  },

  async deleteById(id) {
    await db.query('DELETE FROM change_orders WHERE id = $1', [id]);
  },

  async getNextNumber(projectId) {
    const result = await db.query(
      'SELECT COALESCE(MAX(number), 0) + 1 as next_number FROM change_orders WHERE project_id = $1',
      [projectId]
    );
    return result.rows[0].next_number;
  },

  async getProjectTotals(projectId) {
    const result = await db.query(
      `SELECT
         COUNT(*) as total_count,
         COUNT(*) FILTER (WHERE status = 'approved') as approved_count,
         COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0) as approved_amount,
         COALESCE(SUM(days_added) FILTER (WHERE status = 'approved'), 0) as approved_days
       FROM change_orders
       WHERE project_id = $1`,
      [projectId]
    );
    return result.rows[0];
  },
};

module.exports = ChangeOrder;
