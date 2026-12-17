const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const router = express.Router();
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');
const VistaData = require('../models/VistaData');
const ProjectScheduleSegment = require('../models/ProjectScheduleSegment');
const WeeklyProduction = require('../models/WeeklyProduction');
const ProjectLaborRate = require('../models/ProjectLaborRate');
const Project = require('../models/Project');

router.use(authenticate);
router.use(tenantContext);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const fmt$ = (v) => {
  const x = n(v);
  if (Math.abs(x) >= 1_000_000) return `$${(x / 1_000_000).toFixed(2)}M`;
  if (Math.abs(x) >= 1_000) return `$${Math.round(x / 1_000)}K`;
  return `$${Math.round(x).toLocaleString('en-US')}`;
};
const fmtPct = (v) => `${n(v).toFixed(1)}%`;
const fmtHrs = (v) => `${Math.round(n(v)).toLocaleString()} hrs`;

// POST /api/reports/project-health/:projectId/analyze
router.post('/:projectId/analyze', async (req, res, next) => {
  try {
    const projectId = parseInt(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project ID' });

    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(503).json({ error: 'AI analysis unavailable — ANTHROPIC_API_KEY not configured' });
    }

    const { schedulingMode = 'cost_type', images = [] } = req.body;
    const tenantId = req.tenantId;

    const toDate = new Date().toISOString().split('T')[0];
    const from12 = new Date(Date.now() - 12 * 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const [
      project,
      contract,
      costSummary,
      segments,
      segCosts,
      weeklyData,
      billingRates,
      rfisRes,
      cosRes,
      issuesRes,
      submittalsRes,
      projNotesRes,
      phaseItemsRes,
    ] = await Promise.all([
      Project.findByIdAndTenant(projectId, tenantId).catch(() => null),
      VistaData.getContractByProjectId(projectId, tenantId).catch(() => null),
      VistaData.getPhaseCodeCostSummary(projectId, tenantId).catch(() => null),
      ProjectScheduleSegment.getByProject(projectId, tenantId).catch(() => []),
      ProjectScheduleSegment.getCostsByProject(projectId, tenantId).catch(() => []),
      WeeklyProduction.getWeeklyData(projectId, tenantId, from12, toDate).catch(() => null),
      ProjectLaborRate.list(projectId, tenantId).catch(() => []),
      db.query(`SELECT status, due_date FROM rfis WHERE project_id = $1 AND tenant_id = $2`, [projectId, tenantId]),
      db.query(`SELECT status, amount FROM change_orders WHERE project_id = $1 AND tenant_id = $2`, [projectId, tenantId]),
      db.query(`SELECT status, priority FROM field_issues WHERE project_id = $1 AND tenant_id = $2`, [projectId, tenantId]),
      db.query(`SELECT status FROM submittals WHERE project_id = $1 AND tenant_id = $2`, [projectId, tenantId]),
      db.query(
        `SELECT body, amount, reasoning, cost_type, snapshot_date, recognized_in_financials
           FROM projection_notes
          WHERE project_id = $1 AND tenant_id = $2 AND type = 'gain_fade'
          ORDER BY snapshot_date DESC NULLS LAST LIMIT 15`,
        [projectId, tenantId]
      ),
      schedulingMode === 'phase'
        ? db.query(
            `SELECT name, start_date, end_date, quantity, quantity_installed, quantity_uom,
                    percent_complete, total_est_hours, total_jtd_hours, total_est_cost, total_jtd_cost, cost_types
               FROM phase_schedule_items
              WHERE project_id = $1 AND tenant_id = $2
              ORDER BY sort_order, row_number LIMIT 30`,
            [projectId, tenantId]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const lines = [];

    // ── Project header ──
    lines.push(`PROJECT: ${project?.name ?? 'Unknown'}  #${project?.number ?? '?'}`);
    lines.push(`Analysis Date: ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`);
    lines.push('');

    // ── Financials ──
    if (contract) {
      const pctComplete = n(contract.projected_revenue) > 0
        ? (n(contract.earned_revenue) / n(contract.projected_revenue)) * 100 : 0;
      const billingPos = n(contract.billed_amount) - n(contract.earned_revenue);
      const costVar = n(contract.current_est_cost) > 0
        ? ((n(contract.projected_cost) - n(contract.current_est_cost)) / n(contract.current_est_cost)) * 100 : 0;
      const gainFade = n(contract.gross_profit_dollars) - n(contract.original_estimated_margin);

      lines.push('=== FINANCIALS ===');
      lines.push(`Contract Amount: ${fmt$(contract.orig_contract_amount)}`);
      lines.push(`Projected Revenue: ${fmt$(contract.projected_revenue)}`);
      lines.push(`Earned Revenue (JTD): ${fmt$(contract.earned_revenue)} — ${fmtPct(pctComplete)} complete`);
      lines.push(`Billed Amount: ${fmt$(contract.billed_amount)}`);
      lines.push(`Billing Position: ${fmt$(billingPos)} ${billingPos >= 0 ? '(over-billed / favorable)' : '(under-billed / cash risk)'}`);
      lines.push('');
      lines.push(`Est Total Cost: ${fmt$(contract.current_est_cost)}`);
      lines.push(`Projected Total Cost: ${fmt$(contract.projected_cost)} (variance ${costVar >= 0 ? '+' : ''}${fmtPct(costVar)})`);
      lines.push(`JTD Actual Cost: ${fmt$(contract.actual_cost)}`);
      lines.push('');
      lines.push(`Current Gross Profit: ${fmt$(contract.gross_profit_dollars)} (${fmtPct(contract.gross_profit_percent)})`);
      lines.push(`Original Estimated Margin: ${fmtPct(contract.original_estimated_margin_pct)}`);
      lines.push(`Gain/Fade vs Estimate: ${gainFade >= 0 ? '+' : ''}${fmt$(gainFade)}`);
      lines.push('');
      lines.push('Cost by Category (Estimate / Projected / JTD):');
      if (costSummary) {
        const lt = costSummary.labor_totals || {};
        lines.push(`  Labor: ${fmt$(lt.est_cost)} / ${fmt$(lt.projected_cost)} / ${fmt$(lt.jtd_cost)}`);
      }
      lines.push(`  Material: ${fmt$(contract.material_estimate)} / ${fmt$(contract.material_projected)} / ${fmt$(contract.material_jtd)}`);
      lines.push(`  Subcontracts: ${fmt$(contract.subcontracts_estimate)} / ${fmt$(contract.subcontracts_projected)} / ${fmt$(contract.subcontracts_jtd)}`);
      lines.push(`  Rentals: ${fmt$(contract.rentals_estimate)} / ${fmt$(contract.rentals_projected)} / ${fmt$(contract.rentals_jtd)}`);
      lines.push('');
      lines.push('Labor Hours (Estimate / JTD / Projected):');
      lines.push(`  Pipefitter: ${fmtHrs(contract.pf_hours_estimate)} / ${fmtHrs(contract.pf_hours_jtd)} / ${fmtHrs(contract.pf_hours_projected)}`);
      lines.push(`  Sheet Metal: ${fmtHrs(contract.sm_hours_estimate)} / ${fmtHrs(contract.sm_hours_jtd)} / ${fmtHrs(contract.sm_hours_projected)}`);
      lines.push(`  Plumbing: ${fmtHrs(contract.pl_hours_estimate)} / ${fmtHrs(contract.pl_hours_jtd)} / ${fmtHrs(contract.pl_hours_projected)}`);
      lines.push(`  Total: ${fmtHrs(contract.total_hours_estimate)} / ${fmtHrs(contract.total_hours_jtd)} / ${fmtHrs(contract.total_hours_projected)}`);
      lines.push('');
    }

    // ── Cost Type Schedule ──
    if (schedulingMode === 'cost_type' && segments.length > 0) {
      lines.push('=== COST TYPE SCHEDULE ===');
      const costsMap = new Map((segCosts || []).map((c) => [c.segment_key, c]));
      for (const seg of segments) {
        const c = costsMap.get(seg.segment_key);
        if (!c) continue;
        const remHrs = n(c.est_hours) > 0 ? Math.max(0, n(c.est_hours) - n(c.jtd_hours)) : null;
        const remCost = n(c.projected_cost) - n(c.jtd_cost);
        const rate = n(c.est_hours) > 0 && n(c.est_cost) > 0 ? n(c.est_cost) / n(c.est_hours) : null;
        const dur = seg.start_date && seg.end_date
          ? `${seg.start_date.slice(0, 10)} → ${seg.end_date.slice(0, 10)}`
          : '(dates not set)';
        lines.push(
          `  ${seg.label}: ${dur}` +
          (remHrs != null ? ` | Rem: ${fmtHrs(remHrs)}` : '') +
          (remCost > 0 ? `, ${fmt$(remCost)} cost` : '') +
          (rate != null ? ` @ $${Math.round(rate)}/hr est` : '')
        );
      }
      lines.push('');
    }

    // ── Phase Schedule ──
    if (schedulingMode === 'phase' && phaseItemsRes.rows.length > 0) {
      lines.push('=== PHASE SCHEDULE ===');
      for (const item of phaseItemsRes.rows) {
        const pct = n(item.percent_complete); // stored 0–1
        const piDenom = n(item.total_est_hours) * pct;
        const pi = piDenom > 0 ? (n(item.total_jtd_hours) / piDenom).toFixed(2) : null;
        const qtyLine = item.quantity
          ? ` | ${n(item.quantity_installed).toFixed(1)}/${n(item.quantity)} ${item.quantity_uom || 'units'}`
          : '';
        lines.push(
          `  ${item.name}: ${(pct * 100).toFixed(0)}% complete${qtyLine}` +
          ` | Est: ${fmtHrs(item.total_est_hours)}, JTD: ${fmtHrs(item.total_jtd_hours)}` +
          (pi ? ` | PI: ${pi}` : '')
        );
      }
      lines.push('');
    }

    // ── Weekly Production ──
    if (weeklyData && weeklyData.items.length > 0) {
      lines.push('=== WEEKLY PRODUCTION (last 12 weeks) ===');
      for (const item of weeklyData.items.slice(0, 15)) {
        const itemEntries = weeklyData.entries
          .filter((e) => e.phase_schedule_item_id === item.id)
          .sort((a, b) => b.week_ending.localeCompare(a.week_ending));
        if (!itemEntries.length) continue;
        const last4 = itemEntries.slice(0, 4).map((e) => n(e.qty_installed).toFixed(1));
        const totalInstalled = n(item.quantity_installed);
        const totalQty = n(item.quantity);
        const pctLine = totalQty > 0 ? ` (${(totalInstalled / totalQty * 100).toFixed(0)}%)` : '';
        lines.push(
          `  ${item.name}: ${totalInstalled.toFixed(1)}/${totalQty > 0 ? totalQty : '?'} ${item.quantity_uom || 'units'}${pctLine}` +
          ` | Last 4 wks: [${last4.join(', ')}]`
        );
      }

      // Productivity Index summary from items with snapshots
      const piItems = weeklyData.items.filter((item) => {
        const pct = n(item.percent_complete);
        return pct > 0 && n(item.total_est_hours) > 0 && n(item.total_jtd_hours) > 0;
      });
      if (piItems.length > 0) {
        lines.push('');
        lines.push('Productivity Index (PI = JTD hrs ÷ (Est hrs × %done); PI > 1 = burning hours faster than planned):');
        for (const item of piItems.slice(0, 10)) {
          const pct = n(item.percent_complete);
          const piDenom = n(item.total_est_hours) * pct;
          if (piDenom <= 0) continue;
          const pi = n(item.total_jtd_hours) / piDenom;
          lines.push(
            `  ${item.name}: PI=${pi.toFixed(2)} (${fmtHrs(item.total_jtd_hours)} JTD vs ${fmtHrs(piDenom)} planned)`
          );
        }
      }
      lines.push('');
    }

    // ── Billing Rates ──
    if (billingRates.length > 0) {
      lines.push('=== BILLING RATES ===');
      for (const r of billingRates) {
        lines.push(`  ${r.label}: ${r.billable_rate != null ? `$${n(r.billable_rate).toFixed(2)}/hr` : '(rate not set)'}`);
      }
      lines.push('');
    }

    // ── Gain/Fade Notes ──
    const gfRows = projNotesRes.rows;
    if (gfRows.length > 0) {
      const totalGain = gfRows.reduce((s, x) => s + (n(x.amount) > 0 ? n(x.amount) : 0), 0);
      const totalFade = gfRows.reduce((s, x) => s + (n(x.amount) < 0 ? n(x.amount) : 0), 0);
      lines.push('=== GAIN/FADE NOTES ===');
      lines.push(`Total Gains: ${fmt$(totalGain)} | Total Fades: ${fmt$(Math.abs(totalFade))} | Net: ${fmt$(totalGain + totalFade)}`);
      for (const x of gfRows) {
        const date = x.snapshot_date ? String(x.snapshot_date).slice(0, 10) : '?';
        lines.push(`  ${date}: ${x.body} → ${fmt$(x.amount)}${x.recognized_in_financials ? ' [recognized in financials]' : ''}`);
        if (x.reasoning) lines.push(`    Reasoning: ${x.reasoning}`);
      }
      lines.push('');
    }

    // ── Document Status ──
    const rfis = rfisRes.rows;
    const cos = cosRes.rows;
    const iss = issuesRes.rows;
    const subs = submittalsRes.rows;
    const openRfis = rfis.filter((r) => r.status !== 'closed').length;
    const overdueRfis = rfis.filter((r) => r.status !== 'closed' && r.due_date && new Date(r.due_date) < new Date()).length;
    const pendingCos = cos.filter((c) => c.status === 'pending').length;
    const approvedCos = cos.filter((c) => c.status === 'approved').reduce((s, c) => s + n(c.amount), 0);
    const openIss = iss.filter((i) => i.status !== 'closed' && i.status !== 'resolved').length;
    const urgentIss = iss.filter((i) => (i.status !== 'closed' && i.status !== 'resolved') && (i.priority === 'urgent' || i.priority === 'high')).length;
    const pendingSubs = subs.filter((s) => s.status === 'pending' || s.status === 'under_review').length;

    lines.push('=== DOCUMENT STATUS ===');
    lines.push(`RFIs: ${openRfis} open of ${rfis.length} total${overdueRfis > 0 ? ` (${overdueRfis} OVERDUE)` : ''}`);
    lines.push(`Change Orders: ${pendingCos} pending of ${cos.length} total | ${fmt$(approvedCos)} approved`);
    lines.push(`Field Issues: ${openIss} open of ${iss.length} total${urgentIss > 0 ? ` (${urgentIss} urgent/high priority)` : ''}`);
    lines.push(`Submittals: ${pendingSubs} pending review of ${subs.length} total`);

    const analysisContext = lines.join('\n');

    // ── Claude prompt ──
    const systemPrompt = `You are Titan, an AI construction project analyst for Tweet Garot Mechanical (commercial HVAC and plumbing contractor).
Analyze a single project using the data provided. Be specific — reference actual dollar amounts, percentages, and hour figures from the data.
Structure your response with these labeled sections:

OVERALL HEALTH VERDICT
One to two sentences: Healthy / Watch / At Risk and the primary driver.

FINANCIAL PERFORMANCE
Where the project is making or losing money. GP% vs original estimate, billing position, any cost category over-runs. Call out specific cost types that are drifting.

LABOR & PRODUCTIVITY
Labor cost and hour performance by trade. Flag any trade running significantly over/under hours or rate. If PI data is present, interpret it.

SCHEDULE & REMAINING WORK
Analysis of the schedule data provided (cost type or phase). Which areas have the most remaining hours/cost, and do the dates look realistic given remaining scope?

WEEKLY PRODUCTION TRENDS
If weekly production data is present, describe the trajectory — is production accelerating, slowing, or steady? Highlight any items that look at risk of not finishing on schedule.

RISKS
Two to four specific, data-backed risks. Include dollar or hour exposure where possible.

GAINS & OPPORTUNITIES
Areas where the project is outperforming estimate or has favorable trends to protect.

RECOMMENDED ACTIONS
Three to five specific action items. Assign an owner type (PM, foreman, project engineer, etc.) to each.

If photos are provided, briefly note what you observe and how it relates to project health.
Use plain prose. No markdown symbols, bold, or asterisks. Aim for 550–750 words total.`;

    // Build user message content (text + optional images)
    const contentBlocks = [];

    for (const img of images.slice(0, 5)) {
      if (img.data && img.mediaType) {
        contentBlocks.push({
          type: 'image',
          source: { type: 'base64', media_type: img.mediaType, data: img.data },
        });
      }
    }

    contentBlocks.push({
      type: 'text',
      text: `Please analyze the following project data:\n\n${analysisContext}`,
    });

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: 'user', content: contentBlocks }],
    });

    res.json({
      analysis: response.content[0].text,
      generatedAt: new Date().toISOString(),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
