const express = require('express');
const { authenticate } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');
const PostJobMeeting = require('../models/PostJobMeeting');
const Project = require('../models/Project');
const db = require('../config/database');
const { fetchLogoBase64 } = require('../utils/logoFetcher');
const { generatePostJobMeetingPdfBuffer } = require('../utils/postJobMeetingPdfBuffer');

const router = express.Router();

router.use(authenticate);
router.use(tenantContext);

const verifyProject = async (req, res, next) => {
  try {
    const project = await Project.findByIdAndTenant(req.params.projectId, req.tenantId);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    req.project = project;
    next();
  } catch (err) {
    next(err);
  }
};

const COST_TYPE_LABELS = { 1: 'Labor', 2: 'Material', 3: 'Subcontract', 4: 'Equipment', 5: 'General Conditions' };

// GET /api/post-job-meeting/project/:projectId/snapshot
// Live-query Vista + team + contacts for read-only display data
router.get('/project/:projectId/snapshot', verifyProject, async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const tid = req.tenantId;

    const [contractResult, costResult, teamResult, contactResult, gainFadeNotesResult] = await Promise.all([
      db.query(
        `SELECT contract_number, contract_amount, projected_revenue, earned_revenue,
                gross_profit_percent, original_estimated_margin_pct,
                prev_gross_profit_dollars, prev_gross_profit_percent, prev_projected_revenue
         FROM vp_contracts
         WHERE linked_project_id = $1 AND tenant_id = $2 LIMIT 1`,
        [projectId, tid]
      ),
      db.query(
        `SELECT cost_type,
                COALESCE(SUM(est_cost), 0)       AS est_cost,
                COALESCE(SUM(jtd_cost), 0)       AS jtd_cost,
                COALESCE(SUM(projected_cost), 0) AS projected_cost,
                COALESCE(SUM(est_hours), 0)      AS est_hours,
                COALESCE(SUM(jtd_hours), 0)      AS jtd_hours
         FROM vp_phase_codes
         WHERE linked_project_id = $1 AND tenant_id = $2
         GROUP BY cost_type
         ORDER BY cost_type`,
        [projectId, tid]
      ),
      db.query(
        `SELECT role, trade, first_name, last_name, email, mobile_phone, job_title
         FROM (
           -- Project Manager from projects table (always first)
           SELECT 'Project Manager' AS role, NULL AS trade,
                  e.first_name, e.last_name, e.email, e.mobile_phone, e.job_title,
                  0 AS sort_order, e.id AS emp_id
           FROM projects p
           JOIN employees e ON e.id = p.manager_id
           WHERE p.id = $1 AND p.tenant_id = $2 AND p.manager_id IS NOT NULL

           UNION

           -- All other assignments (exclude PM employee to avoid duplicates)
           SELECT pa.role, pa.trade,
                  e.first_name, e.last_name, e.email, e.mobile_phone, e.job_title,
                  1 AS sort_order, e.id AS emp_id
           FROM project_assignments pa
           JOIN employees e ON e.id = pa.employee_id
           JOIN projects p ON p.id = pa.project_id
           WHERE pa.project_id = $1 AND pa.tenant_id = $2
             AND e.id != COALESCE(p.manager_id, -1)
         ) t
         ORDER BY sort_order, role, last_name, first_name`,
        [projectId, tid]
      ),
      db.query(
        `SELECT c.first_name, c.last_name, c.title, c.email, c.phone,
                co.name AS company, pc.role AS company_role
         FROM contacts c
         JOIN project_companies pc ON pc.company_id = c.company_id
         JOIN companies co ON co.id = c.company_id
         WHERE pc.project_id = $1
         ORDER BY pc.role, c.last_name`,
        [projectId]
      ),
      db.query(
        `SELECT id, body, amount, cost_type, category, recognized_in_financials, created_at
         FROM projection_notes
         WHERE project_id = $1 AND tenant_id = $2 AND type = 'gain_fade'
         ORDER BY created_at DESC`,
        [projectId, tid]
      ),
    ]);

    const contract = contractResult.rows[0] || null;
    const vistaLinked = !!contract;

    // Apply project-level override to original margin (same logic as weeklySnapshots.js)
    if (contract) {
      const proj = req.project;
      if (proj.override_original_estimated_margin_pct != null) {
        contract.original_estimated_margin_pct = proj.override_original_estimated_margin_pct;
      }
    }

    const costByType = costResult.rows.map(r => ({
      cost_type: r.cost_type,
      label: COST_TYPE_LABELS[r.cost_type] || `Type ${r.cost_type}`,
      est_cost: parseFloat(r.est_cost),
      jtd_cost: parseFloat(r.jtd_cost),
      projected_cost: parseFloat(r.projected_cost),
      est_hours: parseFloat(r.est_hours),
      jtd_hours: parseFloat(r.jtd_hours),
    }));

    let gainFadePct = null;
    let gainFadeDollars = null;
    if (contract) {
      const finalGP = (parseFloat(contract.gross_profit_percent) || 0) * 100;
      const origGP = (parseFloat(contract.original_estimated_margin_pct) || 0) * 100;
      gainFadePct = finalGP - origGP;

      const earnedRev = parseFloat(contract.earned_revenue) || 0;
      const contractAmt = parseFloat(contract.contract_amount) || 0;
      const jtdCost = costByType.reduce((sum, r) => sum + r.jtd_cost, 0);
      const estCost = costByType.reduce((sum, r) => sum + r.est_cost, 0);
      gainFadeDollars = (earnedRev - contractAmt) + (estCost - jtdCost);
    }

    const gainFadeNotes = gainFadeNotesResult.rows.map(r => ({
      id: r.id,
      body: r.body,
      amount: r.amount != null ? parseFloat(r.amount) : null,
      cost_type: r.cost_type,
      category: r.category,
      recognized_in_financials: r.recognized_in_financials,
      created_at: r.created_at,
    }));

    res.json({
      vistaLinked,
      contract,
      costByType,
      gainFadePct,
      gainFadeDollars,
      team: teamResult.rows,
      contacts: contactResult.rows,
      gainFadeNotes,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/post-job-meeting/project/:projectId
router.get('/project/:projectId', verifyProject, async (req, res, next) => {
  try {
    const meeting = await PostJobMeeting.getByProjectId(req.params.projectId, req.tenantId);
    res.json(meeting || {
      project_summary: {},
      team_performance: {},
      contact_summary: {},
      financials: {},
      cost_review: {},
      gain_fade: {},
      risks_outcomes: {},
      lessons_learned: {},
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/post-job-meeting/project/:projectId/section/:section
router.put('/project/:projectId/section/:section', verifyProject, async (req, res, next) => {
  try {
    const meeting = await PostJobMeeting.updateSection(
      req.params.projectId,
      req.tenantId,
      req.params.section,
      req.body
    );
    res.json(meeting);
  } catch (err) {
    if (err.message.startsWith('Invalid section')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// PUT /api/post-job-meeting/project/:projectId/meeting-date
router.put('/project/:projectId/meeting-date', verifyProject, async (req, res, next) => {
  try {
    const { meeting_date, status } = req.body;
    const meeting = await PostJobMeeting.setMeetingDate(
      req.params.projectId,
      req.tenantId,
      meeting_date,
      status
    );
    res.json(meeting);
  } catch (err) {
    next(err);
  }
});

// GET /api/post-job-meeting/project/:projectId/pdf-download
router.get('/project/:projectId/pdf-download', verifyProject, async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const tid = req.tenantId;

    const [meeting, snapshotContract, snapshotCost, snapshotTeam, snapshotContacts, snapshotGainFadeNotes, logoBase64] = await Promise.all([
      PostJobMeeting.getByProjectId(projectId, tid),
      db.query(
        `SELECT contract_number, contract_amount, projected_revenue, earned_revenue,
                gross_profit_percent, original_estimated_margin_pct,
                prev_gross_profit_dollars, prev_gross_profit_percent, prev_projected_revenue
         FROM vp_contracts WHERE linked_project_id = $1 AND tenant_id = $2 LIMIT 1`,
        [projectId, tid]
      ),
      db.query(
        `SELECT cost_type,
                COALESCE(SUM(est_cost), 0) AS est_cost,
                COALESCE(SUM(jtd_cost), 0) AS jtd_cost
         FROM vp_phase_codes WHERE linked_project_id = $1 AND tenant_id = $2
         GROUP BY cost_type ORDER BY cost_type`,
        [projectId, tid]
      ),
      db.query(
        `SELECT role, first_name, last_name
         FROM (
           SELECT 'Project Manager' AS role,
                  e.first_name, e.last_name, 0 AS sort_order, e.id AS emp_id
           FROM projects p JOIN employees e ON e.id = p.manager_id
           WHERE p.id = $1 AND p.tenant_id = $2 AND p.manager_id IS NOT NULL
           UNION
           SELECT pa.role, e.first_name, e.last_name, 1 AS sort_order, e.id AS emp_id
           FROM project_assignments pa
           JOIN employees e ON e.id = pa.employee_id
           JOIN projects p ON p.id = pa.project_id
           WHERE pa.project_id = $1 AND pa.tenant_id = $2
             AND e.id != COALESCE(p.manager_id, -1)
         ) t
         ORDER BY sort_order, role, last_name`,
        [projectId, tid]
      ),
      db.query(
        `SELECT c.first_name, c.last_name, c.title, c.phone,
                co.name AS company, pc.role AS company_role
         FROM contacts c
         JOIN project_companies pc ON pc.company_id = c.company_id
         JOIN companies co ON co.id = c.company_id
         WHERE pc.project_id = $1
         ORDER BY pc.role, c.last_name`,
        [projectId]
      ),
      db.query(
        `SELECT id, body, amount, cost_type, category, recognized_in_financials, created_at
         FROM projection_notes
         WHERE project_id = $1 AND tenant_id = $2 AND type = 'gain_fade'
         ORDER BY created_at DESC`,
        [projectId, tid]
      ),
      fetchLogoBase64(tid),
    ]);

    const contract = snapshotContract.rows[0] || null;
    // Apply project-level override to original margin (same logic as snapshot route)
    if (contract && req.project.override_original_estimated_margin_pct != null) {
      contract.original_estimated_margin_pct = req.project.override_original_estimated_margin_pct;
    }
    const costByType = snapshotCost.rows.map(r => ({
      cost_type: r.cost_type,
      label: COST_TYPE_LABELS[r.cost_type] || `Type ${r.cost_type}`,
      est_cost: parseFloat(r.est_cost),
      jtd_cost: parseFloat(r.jtd_cost),
    }));
    const gainFadeNotes = snapshotGainFadeNotes.rows.map(r => ({
      id: r.id,
      body: r.body,
      amount: r.amount != null ? parseFloat(r.amount) : null,
      cost_type: r.cost_type,
      category: r.category,
      recognized_in_financials: r.recognized_in_financials,
    }));

    const pdfBuffer = await generatePostJobMeetingPdfBuffer(
      {
        project: req.project,
        meeting: meeting || {},
        contract,
        costByType,
        team: snapshotTeam.rows,
        contacts: snapshotContacts.rows,
        gainFadeNotes,
      },
      logoBase64
    );

    const safeName = (req.project.name || 'project').replace(/[^a-z0-9]/gi, '-');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="PostJob-${safeName}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
