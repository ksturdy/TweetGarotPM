const express = require('express');
const { authenticate } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');
const PostJobMeeting = require('../models/PostJobMeeting');
const Project = require('../models/Project');
const db = require('../config/database');
const { fetchLogoBase64 } = require('../utils/logoFetcher');
const { generatePostJobMeetingPdfBuffer } = require('../utils/postJobMeetingPdfBuffer');
const { createUploadMiddleware } = require('../middleware/uploadHandler');
const { getFileInfo, deleteFile, getFileUrl } = require('../utils/fileStorage');
const Anthropic = require('@anthropic-ai/sdk');

const pjmImageUpload = createUploadMiddleware({
  destination: 'uploads/post-job-meeting',
  allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  maxSize: 15 * 1024 * 1024, // 15MB
});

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

    const [contractResult, costResult, laborTradeResult, teamResult, contactResult, gainFadeNotesResult] = await Promise.all([
      db.query(
        `SELECT contract_number, contract_amount, projected_revenue, earned_revenue,
                gross_profit_percent, original_estimated_margin_pct,
                prev_gross_profit_dollars, prev_gross_profit_percent, prev_projected_revenue,
                ship_city, ship_state, bill_method,
                COALESCE(user_adjusted_end_date, month_closed) AS end_date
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
        `SELECT
           CASE
             WHEN phase LIKE '30-%' OR phase LIKE '35-%' THEN 'sm'
             WHEN phase LIKE '40-%' OR phase LIKE '45-%' THEN 'pf'
             WHEN phase LIKE '50-%' OR phase LIKE '55-%' THEN 'pl'
             WHEN phase LIKE '70-%' THEN 'admin'
             ELSE 'other'
           END AS trade,
           CASE
             WHEN phase LIKE '30-%' OR phase LIKE '40-%' OR phase LIKE '50-%' THEN 'field'
             WHEN phase LIKE '35-%' OR phase LIKE '45-%' OR phase LIKE '55-%' THEN 'shop'
             ELSE NULL
           END AS location,
           COALESCE(SUM(est_hours), 0)      AS est_hours,
           COALESCE(SUM(jtd_hours), 0)      AS jtd_hours,
           COALESCE(SUM(est_cost), 0)       AS est_cost,
           COALESCE(SUM(jtd_cost), 0)       AS jtd_cost,
           COALESCE(SUM(projected_cost), 0) AS projected_cost
         FROM vp_phase_codes
         WHERE linked_project_id = $1 AND tenant_id = $2 AND cost_type = 1
         GROUP BY trade, location
         ORDER BY trade, location`,
        [projectId, tid]
      ),
      db.query(
        `SELECT role, trade, first_name, last_name, email, mobile_phone, job_title, emp_id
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

    const TRADE_BASE_LABELS = { pf: 'Pipefitter (PF)', sm: 'Sheet Metal (SM)', pl: 'Plumbing (PL)', admin: 'Office / Admin', other: 'Other' };
    const TRADE_ORDER = ['pf', 'sm', 'pl', 'admin', 'other'];
    const LOC_ORDER = { field: 0, shop: 1, null: 2 };
    const laborByTrade = laborTradeResult.rows
      .filter(r => parseFloat(r.est_hours) > 0 || parseFloat(r.jtd_hours) > 0)
      .map(r => {
        const baseLabel = TRADE_BASE_LABELS[r.trade] || r.trade;
        const locLabel = r.location === 'field' ? 'Field' : r.location === 'shop' ? 'Shop' : null;
        return {
          trade: r.trade,
          location: r.location || null,
          label: locLabel ? `${baseLabel} — ${locLabel}` : baseLabel,
          est_hours: parseFloat(r.est_hours),
          jtd_hours: parseFloat(r.jtd_hours),
          est_cost: parseFloat(r.est_cost),
          jtd_cost: parseFloat(r.jtd_cost),
          projected_cost: parseFloat(r.projected_cost),
        };
      })
      .sort((a, b) => {
        const tDiff = TRADE_ORDER.indexOf(a.trade) - TRADE_ORDER.indexOf(b.trade);
        if (tDiff !== 0) return tDiff;
        return (LOC_ORDER[a.location] ?? 2) - (LOC_ORDER[b.location] ?? 2);
      });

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
      laborByTrade,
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

// POST /api/post-job-meeting/project/:projectId/ai-generate
// Generate case study narrative fields using Claude
router.post('/project/:projectId/ai-generate', verifyProject, async (req, res, next) => {
  try {
    const proj = req.project;
    const { title, city, state, market, contract_amount, services_provided, construction_type } = req.body;

    const projectName = title || proj.name || 'Unknown Project';
    const location = [city, state].filter(Boolean).join(', ') || 'Wisconsin';
    const marketSector = market || proj.market || 'Commercial';
    const contractAmt = contract_amount
      ? `$${Number(contract_amount).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
      : null;
    const servicesList = (services_provided || []).join(', ');
    const constructionList = (construction_type || []).join(', ');

    const contextLines = [
      `Project Name: ${projectName}`,
      `Location: ${location}`,
      `Market Sector: ${marketSector}`,
      contractAmt ? `Contract Value: ${contractAmt}` : null,
      servicesList ? `Services Provided: ${servicesList}` : null,
      constructionList ? `Construction Type: ${constructionList}` : null,
    ].filter(Boolean).join('\n');

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1200,
      system: `You are a marketing writer for Tweet Garot Mechanical, a commercial and industrial mechanical contractor based in Wisconsin. Tweet Garot specializes in HVAC, plumbing, industrial piping, process piping, industrial sheet metal, building automation, and mechanical system installation. You write concise, professional project case study content for their portfolio. Write from the perspective of a skilled mechanical contractor who delivered complex MEP scopes. Keep language confident, specific, and results-oriented. Never use generic filler. Do not mention Tweet Garot by name — use "our team" or "we."`,
      messages: [{
        role: 'user',
        content: `Generate case study narrative content for the following mechanical contracting project. Return ONLY valid JSON with these five keys: "subtitle", "executive_summary", "challenge", "solution", "results". Each value should be 2-4 sentences except "subtitle" which should be a single punchy descriptive phrase (e.g. "48,000 SF Cleanroom HVAC & Piping Package"). Be specific to mechanical contracting work — reference systems, coordination, prefabrication, shutdowns, tight timelines, or technical complexity where appropriate.

Project details:
${contextLines}

Return JSON only, no markdown, no extra text.`
      }]
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (!textBlock) {
      console.error('[AI Generate] Unexpected response structure:', JSON.stringify(response.content));
      return res.status(500).json({ error: 'AI returned no text content' });
    }
    const raw = textBlock.text.trim();
    let parsed;
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    } catch {
      return res.status(500).json({ error: 'AI returned unparseable response', raw });
    }

    res.json({
      subtitle: parsed.subtitle || '',
      executive_summary: parsed.executive_summary || '',
      challenge: parsed.challenge || '',
      solution: parsed.solution || '',
      results: parsed.results || '',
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
      case_study: {},
      vendors: {},
      shout_outs: {},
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

    // Write back trade/role to project_assignments for any member where the assignment
    // has those fields unset — so the labor module stays in sync.
    if (req.params.section === 'team_performance') {
      const members = req.body.members || [];
      const writeable = members.filter(m => m.employee_id && (m.trade || m.role));
      for (const m of writeable) {
        await db.query(
          `UPDATE project_assignments
           SET
             trade = CASE WHEN trade IS NULL AND $1 <> '' THEN $1 ELSE trade END,
             role  = CASE WHEN role  IS NULL AND $2 <> '' THEN $2 ELSE role  END
           WHERE project_id = $3 AND employee_id = $4 AND tenant_id = $5`,
          [m.trade || '', m.role || '', req.params.projectId, m.employee_id, req.tenantId]
        );
      }
    }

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

    const [meeting, snapshotContract, snapshotCost, snapshotLaborTrade, snapshotTeam, snapshotContacts, snapshotGainFadeNotes, pjmImagesResult, logoBase64] = await Promise.all([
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
                COALESCE(SUM(est_cost), 0)       AS est_cost,
                COALESCE(SUM(jtd_cost), 0)       AS jtd_cost,
                COALESCE(SUM(projected_cost), 0) AS projected_cost,
                COALESCE(SUM(est_hours), 0)      AS est_hours,
                COALESCE(SUM(jtd_hours), 0)      AS jtd_hours
         FROM vp_phase_codes WHERE linked_project_id = $1 AND tenant_id = $2
         GROUP BY cost_type ORDER BY cost_type`,
        [projectId, tid]
      ),
      db.query(
        `SELECT
           CASE
             WHEN phase LIKE '30-%' OR phase LIKE '35-%' THEN 'sm'
             WHEN phase LIKE '40-%' OR phase LIKE '45-%' THEN 'pf'
             WHEN phase LIKE '50-%' OR phase LIKE '55-%' THEN 'pl'
             WHEN phase LIKE '70-%' THEN 'admin'
             ELSE 'other'
           END AS trade,
           CASE
             WHEN phase LIKE '30-%' OR phase LIKE '40-%' OR phase LIKE '50-%' THEN 'field'
             WHEN phase LIKE '35-%' OR phase LIKE '45-%' OR phase LIKE '55-%' THEN 'shop'
             ELSE NULL
           END AS location,
           COALESCE(SUM(est_hours), 0)      AS est_hours,
           COALESCE(SUM(jtd_hours), 0)      AS jtd_hours,
           COALESCE(SUM(est_cost), 0)       AS est_cost,
           COALESCE(SUM(jtd_cost), 0)       AS jtd_cost,
           COALESCE(SUM(projected_cost), 0) AS projected_cost
         FROM vp_phase_codes
         WHERE linked_project_id = $1 AND tenant_id = $2 AND cost_type = 1
         GROUP BY trade, location
         ORDER BY trade, location`,
        [projectId, tid]
      ),
      db.query(
        `SELECT role, first_name, last_name, trade, emp_id
         FROM (
           SELECT 'Project Manager' AS role,
                  e.first_name, e.last_name, NULL::varchar AS trade, 0 AS sort_order, e.id AS emp_id
           FROM projects p JOIN employees e ON e.id = p.manager_id
           WHERE p.id = $1 AND p.tenant_id = $2 AND p.manager_id IS NOT NULL
           UNION
           SELECT pa.role, e.first_name, e.last_name, pa.trade, 1 AS sort_order, e.id AS emp_id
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
      db.query(
        `SELECT id, file_path, file_name, caption, is_hero_image, display_order
         FROM post_job_meeting_images
         WHERE project_id = $1 AND tenant_id = $2
         ORDER BY display_order, uploaded_at`,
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
      projected_cost: parseFloat(r.projected_cost),
      est_hours: parseFloat(r.est_hours),
      jtd_hours: parseFloat(r.jtd_hours),
    }));

    const TRADE_BASE_LABELS_PDF = { pf: 'Pipefitter (PF)', sm: 'Sheet Metal (SM)', pl: 'Plumbing (PL)', admin: 'Office / Admin', other: 'Other' };
    const TRADE_ORDER_PDF = ['pf', 'sm', 'pl', 'admin', 'other'];
    const LOC_ORDER_PDF = { field: 0, shop: 1, null: 2 };
    const laborByTrade = snapshotLaborTrade.rows
      .filter(r => parseFloat(r.est_hours) > 0 || parseFloat(r.jtd_hours) > 0)
      .map(r => {
        const baseLabel = TRADE_BASE_LABELS_PDF[r.trade] || r.trade;
        const locLabel = r.location === 'field' ? 'Field' : r.location === 'shop' ? 'Shop' : null;
        return {
          trade: r.trade,
          location: r.location || null,
          label: locLabel ? `${baseLabel} — ${locLabel}` : baseLabel,
          est_hours: parseFloat(r.est_hours),
          jtd_hours: parseFloat(r.jtd_hours),
          est_cost: parseFloat(r.est_cost),
          jtd_cost: parseFloat(r.jtd_cost),
        };
      })
      .sort((a, b) => {
        const tDiff = TRADE_ORDER_PDF.indexOf(a.trade) - TRADE_ORDER_PDF.indexOf(b.trade);
        if (tDiff !== 0) return tDiff;
        return (LOC_ORDER_PDF[a.location] ?? 2) - (LOC_ORDER_PDF[b.location] ?? 2);
      });

    let gainFadeDollars = null;
    if (contract) {
      const earnedRev = parseFloat(contract.earned_revenue) || 0;
      const contractAmt = parseFloat(contract.contract_amount) || 0;
      const jtdCost = costByType.reduce((sum, r) => sum + r.jtd_cost, 0);
      const estCost = costByType.reduce((sum, r) => sum + r.est_cost, 0);
      gainFadeDollars = (earnedRev - contractAmt) + (estCost - jtdCost);
    }

    const gainFadeNotes = snapshotGainFadeNotes.rows.map(r => ({
      id: r.id,
      body: r.body,
      amount: r.amount != null ? parseFloat(r.amount) : null,
      cost_type: r.cost_type,
      category: r.category,
      recognized_in_financials: r.recognized_in_financials,
    }));

    const pjmImages = await Promise.all(pjmImagesResult.rows.map(async r => ({
      ...r,
      image_url: await getFileUrl(r.file_path),
    })));

    const pdfBuffer = await generatePostJobMeetingPdfBuffer(
      {
        project: req.project,
        meeting: meeting || {},
        contract,
        costByType,
        laborByTrade,
        gainFadeDollars,
        team: snapshotTeam.rows,
        contacts: snapshotContacts.rows,
        gainFadeNotes,
        pjmImages,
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

// GET /api/post-job-meeting/project/:projectId/images
router.get('/project/:projectId/images', verifyProject, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT id, file_name, file_path, file_size, file_type, caption, display_order, is_hero_image, uploaded_at
       FROM post_job_meeting_images
       WHERE project_id = $1 AND tenant_id = $2
       ORDER BY display_order, uploaded_at`,
      [req.params.projectId, req.tenantId]
    );
    const rows = await Promise.all(result.rows.map(async r => ({ ...r, image_url: await getFileUrl(r.file_path) })));
    res.json(rows);
  } catch (err) { next(err); }
});

// POST /api/post-job-meeting/project/:projectId/images
router.post('/project/:projectId/images', verifyProject, pjmImageUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const fileInfo = getFileInfo(req.file);
    const { caption, is_hero_image } = req.body;

    const countResult = await db.query(
      'SELECT COUNT(*) FROM post_job_meeting_images WHERE project_id = $1 AND tenant_id = $2',
      [req.params.projectId, req.tenantId]
    );
    const displayOrder = parseInt(countResult.rows[0].count, 10);

    const result = await db.query(
      `INSERT INTO post_job_meeting_images
         (tenant_id, project_id, file_name, file_path, file_size, file_type, caption, display_order, is_hero_image, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [req.tenantId, req.params.projectId, fileInfo.fileName, fileInfo.filePath,
       fileInfo.fileSize, fileInfo.fileType, caption || null,
       displayOrder, is_hero_image === 'true', req.user.id]
    );
    res.json({ ...result.rows[0], image_url: await getFileUrl(result.rows[0].file_path) });
  } catch (err) { next(err); }
});

// PATCH /api/post-job-meeting/project/:projectId/images/:imageId
router.patch('/project/:projectId/images/:imageId', verifyProject, async (req, res, next) => {
  try {
    const { caption, is_hero_image, display_order } = req.body;
    const result = await db.query(
      `UPDATE post_job_meeting_images
       SET caption = COALESCE($1, caption),
           is_hero_image = COALESCE($2, is_hero_image),
           display_order = COALESCE($3, display_order)
       WHERE id = $4 AND project_id = $5 AND tenant_id = $6
       RETURNING *`,
      [caption ?? null, is_hero_image ?? null, display_order ?? null,
       req.params.imageId, req.params.projectId, req.tenantId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Image not found' });
    res.json({ ...result.rows[0], image_url: await getFileUrl(result.rows[0].file_path) });
  } catch (err) { next(err); }
});

// DELETE /api/post-job-meeting/project/:projectId/images/:imageId
router.delete('/project/:projectId/images/:imageId', verifyProject, async (req, res, next) => {
  try {
    const result = await db.query(
      'DELETE FROM post_job_meeting_images WHERE id = $1 AND project_id = $2 AND tenant_id = $3 RETURNING file_path',
      [req.params.imageId, req.params.projectId, req.tenantId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Image not found' });
    await deleteFile(result.rows[0].file_path).catch(() => {});
    res.json({ success: true });
  } catch (err) { next(err); }
});

// GET /api/post-job-meeting/employee/:employeeId/ratings
router.get('/employee/:employeeId/ratings', async (req, res, next) => {
  try {
    const ratings = await PostJobMeeting.getRatingsByEmployee(req.params.employeeId, req.tenantId);
    res.json(ratings);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
