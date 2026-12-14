const express = require('express');
const router = express.Router();
const db = require('../config/database');
const ProjectSnapshot = require('../models/ProjectSnapshot');
const ProjectionNote = require('../models/ProjectionNote');
const Project = require('../models/Project');
const VistaData = require('../models/VistaData');
const { authenticate } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');
const { captureAllSnapshots } = require('../jobs/weeklySnapshots');

// Apply authentication and tenant context to all routes
router.use(authenticate);
router.use(tenantContext);

/**
 * GET /api/projects/:projectId/snapshots
 * Get all historical snapshots for a project
 */
router.get('/:projectId/snapshots', async (req, res) => {
  try {
    const { projectId } = req.params;
    const tenantId = req.tenantId;

    const snapshots = await ProjectSnapshot.getByProject(Number(projectId), tenantId);

    res.json(snapshots);
  } catch (error) {
    console.error('Error fetching project snapshots:', error);
    res.status(500).json({ error: 'Failed to fetch project snapshots' });
  }
});

/**
 * POST /api/projects/:projectId/snapshots
 * Create a new snapshot for a project (manual capture)
 */
router.post('/:projectId/snapshots', async (req, res) => {
  try {
    const { projectId } = req.params;
    const tenantId = req.tenantId;
    const userId = req.user.id;

    // Get the custom snapshot date from request, or use today
    const snapshotDate = req.body.snapshotDate || new Date().toISOString().split('T')[0];

    // Fetch current Vista data and project (for margin overrides)
    const vistaContract = await VistaData.getContractByProjectId(Number(projectId), tenantId);

    if (!vistaContract) {
      return res.status(404).json({ error: 'No Vista contract linked to this project' });
    }

    const project = await Project.findByIdAndTenant(Number(projectId), tenantId);

    // Fetch per-trade JTD labor costs from phase codes
    let tradeCosts = { sm: 0, pf: 0, pl: 0, admin: 0 };
    try {
      const costSummary = await VistaData.getPhaseCodeCostSummary(Number(projectId), tenantId);
      if (costSummary?.labor) {
        costSummary.labor.forEach(row => {
          if (row.trade === 'sm') tradeCosts.sm += row.jtd_cost;
          else if (row.trade === 'pf') tradeCosts.pf += row.jtd_cost;
          else if (row.trade === 'pl') tradeCosts.pl += row.jtd_cost;
          else if (row.trade === 'admin') tradeCosts.admin += row.jtd_cost;
        });
      }
    } catch (e) {
      console.warn('Could not fetch trade costs for snapshot:', e.message);
    }

    // Calculate percent complete (earned / projected revenue)
    const percentComplete = vistaContract.projected_revenue && vistaContract.projected_revenue > 0
      ? vistaContract.earned_revenue / vistaContract.projected_revenue
      : null;

    // Create snapshot with Vista data
    const snapshotData = {
      projectId: Number(projectId),
      tenantId,
      snapshotDate,
      createdBy: userId,
      vistaData: {
        // Contract Values
        orig_contract_amount: vistaContract.orig_contract_amount,
        contract_amount: vistaContract.contract_amount,
        approved_changes: vistaContract.approved_changes,
        pending_change_orders: vistaContract.pending_change_orders,
        change_order_count: vistaContract.change_order_count,

        // Revenue & Progress
        projected_revenue: vistaContract.projected_revenue,
        earned_revenue: vistaContract.earned_revenue,
        backlog: vistaContract.backlog,
        percent_complete: percentComplete,

        // Margin
        gross_profit_dollars: vistaContract.gross_profit_dollars,
        gross_profit_percent: (vistaContract.gross_profit_percent >= 0.995 && project.override_gm_percent != null)
          ? project.override_gm_percent
          : vistaContract.gross_profit_percent,
        original_estimated_margin: project.override_original_estimated_margin ?? vistaContract.original_estimated_margin,
        original_estimated_margin_pct: project.override_original_estimated_margin_pct ?? vistaContract.original_estimated_margin_pct,

        // Billing & AR
        billed_amount: vistaContract.billed_amount,
        received_amount: vistaContract.received_amount,
        open_receivables: vistaContract.open_receivables,
        cash_flow: vistaContract.cash_flow,

        // Costs
        actual_cost: vistaContract.actual_cost,
        projected_cost: vistaContract.projected_cost,
        current_est_cost: vistaContract.current_est_cost,

        // Labor
        actual_labor_rate: vistaContract.actual_labor_rate,
        estimated_labor_rate: vistaContract.estimated_labor_rate,
        current_est_labor_cost: vistaContract.current_est_labor_cost,
        ttl_labor_projected: vistaContract.ttl_labor_projected,

        // Material
        material_estimate: vistaContract.material_estimate,
        material_jtd: vistaContract.material_jtd,
        material_projected: vistaContract.material_projected,

        // Subcontracts
        subcontracts_estimate: vistaContract.subcontracts_estimate,
        subcontracts_jtd: vistaContract.subcontracts_jtd,
        subcontracts_projected: vistaContract.subcontracts_projected,

        // Rentals
        rentals_estimate: vistaContract.rentals_estimate,
        rentals_jtd: vistaContract.rentals_jtd,
        rentals_projected: vistaContract.rentals_projected,

        // MEP Equipment
        mep_equip_estimate: vistaContract.mep_equip_estimate,
        mep_equip_jtd: vistaContract.mep_equip_jtd,
        mep_equip_projected: vistaContract.mep_equip_projected,

        // Hours - Pipefitter
        pf_hours_estimate: vistaContract.pf_hours_estimate,
        pf_hours_jtd: vistaContract.pf_hours_jtd,
        pf_hours_projected: vistaContract.pf_hours_projected,

        // Hours - Sheet Metal
        sm_hours_estimate: vistaContract.sm_hours_estimate,
        sm_hours_jtd: vistaContract.sm_hours_jtd,
        sm_hours_projected: vistaContract.sm_hours_projected,

        // Hours - Plumbing
        pl_hours_estimate: vistaContract.pl_hours_estimate,
        pl_hours_jtd: vistaContract.pl_hours_jtd,
        pl_hours_projected: vistaContract.pl_hours_projected,

        // Hours - Total
        total_hours_estimate: vistaContract.total_hours_estimate,
        total_hours_jtd: vistaContract.total_hours_jtd,
        total_hours_projected: vistaContract.total_hours_projected,

        // PM / Department (captured for historical accuracy on Projections Report)
        pm_name: vistaContract.project_manager_name,
        pm_employee_no: vistaContract.employee_number,
        department_code: vistaContract.department_code,
        department_name: vistaContract.linked_department_name,

        // Trade JTD labor costs (from phase codes)
        sm_cost_jtd: tradeCosts.sm,
        pf_cost_jtd: tradeCosts.pf,
        pl_cost_jtd: tradeCosts.pl,
        admin_cost_jtd: tradeCosts.admin,
      }
    };

    const snapshot = await ProjectSnapshot.create(snapshotData);

    // Freeze any unattached projection notes into this snapshot
    await ProjectionNote.attachUnattachedToSnapshot(Number(projectId), tenantId, snapshot.id);

    res.status(201).json(snapshot);
  } catch (error) {
    console.error('Error creating project snapshot:', error);
    res.status(500).json({ error: 'Failed to create project snapshot' });
  }
});

/**
 * GET /api/projects/:projectId/snapshots/latest
 * Get the most recent snapshot for a project
 */
router.get('/:projectId/snapshots/latest', async (req, res) => {
  try {
    const { projectId } = req.params;
    const tenantId = req.tenantId;

    const snapshot = await ProjectSnapshot.getLatest(Number(projectId), tenantId);

    if (!snapshot) {
      return res.status(404).json({ error: 'No snapshots found for this project' });
    }

    res.json(snapshot);
  } catch (error) {
    console.error('Error fetching latest snapshot:', error);
    res.status(500).json({ error: 'Failed to fetch latest snapshot' });
  }
});

/**
 * POST /api/projects/snapshots/capture-all
 * Manually trigger bulk snapshot capture for all active/open projects (admin only)
 */
router.post('/snapshots/capture-all', async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const result = await captureAllSnapshots();
    res.json({
      message: 'Bulk snapshot capture complete',
      ...result
    });
  } catch (error) {
    console.error('Error during bulk snapshot capture:', error);
    res.status(500).json({ error: 'Failed to capture snapshots' });
  }
});

/**
 * GET /api/projects/snapshots/labels
 * Get all snapshot labels for this tenant
 */
router.get('/snapshots/labels', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, snapshot_date, label, created_at, updated_at
       FROM snapshot_labels
       WHERE tenant_id = $1
       ORDER BY snapshot_date DESC`,
      [req.tenantId]
    );
    const rows = result.rows.map(r => ({
      ...r,
      snapshot_date: r.snapshot_date instanceof Date
        ? r.snapshot_date.toISOString().split('T')[0]
        : String(r.snapshot_date).split('T')[0],
    }));
    res.json(rows);
  } catch (error) {
    console.error('Error fetching snapshot labels:', error);
    res.status(500).json({ error: 'Failed to fetch snapshot labels' });
  }
});

/**
 * POST /api/projects/snapshots/labels
 * Upsert a label for a snapshot date (admin only)
 */
router.post('/snapshots/labels', async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    const { snapshot_date, label } = req.body;
    if (!snapshot_date || !label || !label.trim()) {
      return res.status(400).json({ error: 'snapshot_date and label are required' });
    }
    const result = await db.query(
      `INSERT INTO snapshot_labels (tenant_id, snapshot_date, label, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (tenant_id, snapshot_date)
       DO UPDATE SET label = EXCLUDED.label, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       RETURNING id, snapshot_date, label, created_at, updated_at`,
      [req.tenantId, snapshot_date, label.trim(), req.user.id]
    );
    const row = result.rows[0];
    res.json({
      ...row,
      snapshot_date: row.snapshot_date instanceof Date
        ? row.snapshot_date.toISOString().split('T')[0]
        : String(row.snapshot_date).split('T')[0],
    });
  } catch (error) {
    console.error('Error upserting snapshot label:', error);
    res.status(500).json({ error: 'Failed to save snapshot label' });
  }
});

/**
 * DELETE /api/projects/snapshots/labels/:date
 * Remove a snapshot label (admin only)
 */
router.delete('/snapshots/labels/:date', async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    await db.query(
      `DELETE FROM snapshot_labels WHERE tenant_id = $1 AND snapshot_date = $2`,
      [req.tenantId, req.params.date]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting snapshot label:', error);
    res.status(500).json({ error: 'Failed to delete snapshot label' });
  }
});

/**
 * PATCH /api/projects/:projectId/snapshots/backfill-margin
 * Retroactively update all existing snapshots with the current margin overrides
 */
router.patch('/:projectId/snapshots/backfill-margin', async (req, res) => {
  try {
    const { projectId } = req.params;
    const tenantId = req.tenantId;

    const project = await Project.findByIdAndTenant(Number(projectId), tenantId);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    if (project.override_original_estimated_margin == null &&
        project.override_original_estimated_margin_pct == null) {
      return res.status(400).json({ error: 'No margin overrides set on this project' });
    }

    const setClauses = [];
    const values = [];
    let paramIndex = 1;

    if (project.override_original_estimated_margin != null) {
      setClauses.push(`original_estimated_margin = $${paramIndex++}`);
      values.push(project.override_original_estimated_margin);
    }
    if (project.override_original_estimated_margin_pct != null) {
      setClauses.push(`original_estimated_margin_pct = $${paramIndex++}`);
      values.push(project.override_original_estimated_margin_pct);
    }

    values.push(Number(projectId), tenantId);

    const result = await db.query(
      `UPDATE project_snapshots SET ${setClauses.join(', ')}
       WHERE project_id = $${paramIndex++} AND tenant_id = $${paramIndex}`,
      values
    );

    res.json({
      message: `Updated ${result.rowCount} snapshots with margin overrides`,
      snapshotsUpdated: result.rowCount
    });
  } catch (error) {
    console.error('Error backfilling margin overrides:', error);
    res.status(500).json({ error: 'Failed to backfill margin overrides' });
  }
});

module.exports = router;
