const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const toISODate = (d) => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
};

const fmtDate = (iso) => {
  const s = toISODate(iso);
  if (!s) return '—';
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const fmt$ = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3).toLocaleString('en-US')}K`;
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
};

const fmtPct = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;
};

const COMPANY_ROLE_LABELS = {
  general_contractor: 'General Contractor',
  owner: 'Owner',
  architect: 'Architect',
  engineer: 'Engineer',
  subcontractor: 'Subcontractor',
  other: 'Other',
};

const STAR = '&#9733;';
const EMPTY_STAR = '&#9734;';
const stars = (n) => {
  if (!n) return '—';
  return Array.from({ length: 5 }, (_, i) => i < n ? STAR : EMPTY_STAR).join('');
};

const COST_TYPE_LABELS_PDF = { 1: 'Labor', 2: 'Material', 3: 'Subcontract', 4: 'Equipment', 5: 'General Conditions' };

function generatePostJobMeetingPdfHtml({ project, meeting, contract, costByType, team, contacts, gainFadeNotes = [] }, logoBase64) {
  const summary = meeting.project_summary || {};
  const teamPerf = meeting.team_performance || {};
  const contactSum = meeting.contact_summary || {};
  const financials = meeting.financials || {};
  const costReview = meeting.cost_review || {};
  const gainFade = meeting.gain_fade || {};
  const risksOut = meeting.risks_outcomes || {};
  const lessons = meeting.lessons_learned || {};

  const logoImg = logoBase64
    ? `<img src="data:image/png;base64,${logoBase64}" style="height:40px;object-fit:contain;" alt="Logo">`
    : '<span style="font-size:18px;font-weight:700;color:#1e3a5f;">Tweet Garot</span>';

  const totalEst = costByType.reduce((s, r) => s + (r.est_cost || 0), 0);
  const totalJtd = costByType.reduce((s, r) => s + (r.jtd_cost || 0), 0);
  const costVariance = totalEst - totalJtd;

  const gainFadePct = contract
    ? ((parseFloat(contract.gross_profit_percent) || 0) - (parseFloat(contract.original_estimated_margin_pct) || 0)) * 100
    : null;
  const gainFadeColor = gainFadePct == null ? '#374151' : gainFadePct >= 0 ? '#065f46' : '#7f1d1d';
  const gainFadeBg = gainFadePct == null ? '#f9fafb' : gainFadePct >= 0 ? '#d1fae5' : '#fee2e2';

  // Cost breakdown table rows
  const costRows = costByType.map(r => {
    const variance = r.est_cost - r.jtd_cost;
    const varColor = variance >= 0 ? '#065f46' : '#991b1b';
    return `
      <tr>
        <td>${esc(r.label)}</td>
        <td style="text-align:right">${fmt$(r.est_cost)}</td>
        <td style="text-align:right">${fmt$(r.jtd_cost)}</td>
        <td style="text-align:right;color:${varColor};font-weight:600">${fmt$(variance)}</td>
      </tr>`;
  }).join('');

  // Team roster rows
  const mgmtRows = team.filter(m =>
    ['Project Manager','Assistant PM','Project Coordinator','Safety Manager','BIM Lead','BIM Manager','Project Engineer'].includes(m.role)
  ).map(m => `
    <tr>
      <td>${esc(m.role)}</td>
      <td>${esc(m.first_name)} ${esc(m.last_name)}</td>
      <td>${esc(m.mobile_phone || m.email || '—')}</td>
    </tr>`).join('');

  const fieldRows = team.filter(m =>
    !['Project Manager','Assistant PM','Project Coordinator','Safety Manager','BIM Lead','BIM Manager','Project Engineer'].includes(m.role)
  ).map(m => `
    <tr>
      <td>${esc(m.role || m.trade || '—')}</td>
      <td>${esc(m.first_name)} ${esc(m.last_name)}</td>
      <td>${esc(m.mobile_phone || m.email || '—')}</td>
    </tr>`).join('');

  // Contact rows grouped by company_role
  const contactRows = contacts.map(c => `
    <tr>
      <td>${esc(COMPANY_ROLE_LABELS[c.company_role] || c.company_role)}</td>
      <td>${esc(c.company)}</td>
      <td>${esc(c.first_name)} ${esc(c.last_name)}${c.title ? `, ${esc(c.title)}` : ''}</td>
      <td>${esc(c.phone || '—')}</td>
    </tr>`).join('');

  // Auto-pulled gain/fade notes from projection_notes
  const gfAutoRows = gainFadeNotes.map(note => {
    const amt = note.amount != null ? Number(note.amount) : null;
    const amtColor = amt == null ? '#374151' : amt >= 0 ? '#065f46' : '#991b1b';
    const amtStr = amt == null ? '—' : (amt < 0 ? '-' : '') + '$' + Math.abs(amt).toLocaleString('en-US', { maximumFractionDigits: 0 });
    return `
    <tr>
      <td>${esc(note.cost_type ? (COST_TYPE_LABELS_PDF[note.cost_type] || `Type ${note.cost_type}`) : '—')}</td>
      <td>${esc(note.category || '—')}</td>
      <td style="text-align:right;color:${amtColor};font-weight:600">${amtStr}</td>
      <td>${esc(note.body)}</td>
      <td style="text-align:center">${note.recognized_in_financials ? '✓' : ''}</td>
    </tr>`;
  }).join('');

  // Gain/fade user items
  const gfItems = (gainFade.line_items || []).map(item => `
    <tr>
      <td>${esc(item.category)}</td>
      <td style="text-align:right;color:${Number(item.amount) >= 0 ? '#065f46' : '#991b1b'};font-weight:600">${fmt$(item.amount)}</td>
      <td>${esc(item.explanation)}</td>
    </tr>`).join('');

  // Lessons learned
  const wellItems = (lessons.what_went_well || []).map(i => `<li><strong>${esc(i.category)}:</strong> ${esc(i.description)}</li>`).join('');
  const improveItems = (lessons.what_to_improve || []).map(i => `<li><strong>${esc(i.category)}:</strong> ${esc(i.description)}</li>`).join('');

  // Risk outcomes
  const riskRows = (risksOut.outcomes || []).map(r => {
    const riskColor = { HIGH: '#7f1d1d', MODERATE: '#78350f', LOW: '#064e3b' }[r.original_risk_level] || '#374151';
    return `
      <tr>
        <td>${esc(r.title)}</td>
        <td style="color:${riskColor};font-weight:600">${esc(r.original_risk_level)}</td>
        <td>${esc(r.actual_outcome)}</td>
        <td>${esc(r.notes || '—')}</td>
      </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, sans-serif; font-size: 10px; color: #111; }
  .page-header { background: linear-gradient(135deg, #1e3a5f 0%, #2d5a8e 100%); color: white; padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
  .page-header .title { font-size: 18px; font-weight: 700; }
  .page-header .subtitle { font-size: 11px; opacity: 0.85; margin-top: 2px; }
  .section { margin-bottom: 20px; break-inside: avoid; }
  .section-header { background: #1e3a5f; color: white; padding: 6px 12px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; border-radius: 4px 4px 0 0; }
  .section-body { border: 1px solid #e5e7eb; border-top: none; padding: 10px 12px; border-radius: 0 0 4px 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #f3f4f6; font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 5px 8px; text-align: left; color: #374151; border-bottom: 1px solid #d1d5db; }
  td { padding: 5px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
  tr:last-child td { border-bottom: none; }
  .kpi-row { display: flex; gap: 10px; margin-bottom: 10px; }
  .kpi { flex: 1; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 4px; padding: 8px 10px; text-align: center; }
  .kpi .label { font-size: 8px; color: #6b7280; text-transform: uppercase; font-weight: 600; margin-bottom: 3px; }
  .kpi .value { font-size: 14px; font-weight: 700; color: #1e3a5f; }
  .gain-banner { padding: 8px 12px; border-radius: 4px; margin-bottom: 10px; display: flex; align-items: center; gap: 10px; }
  .gain-banner .label { font-size: 9px; font-weight: 700; text-transform: uppercase; }
  .gain-banner .value { font-size: 16px; font-weight: 800; }
  .notes-block { background: #f9fafb; border-left: 3px solid #f97316; padding: 6px 10px; margin-top: 8px; border-radius: 0 4px 4px 0; font-size: 9px; color: #374151; white-space: pre-wrap; }
  ul { padding-left: 16px; }
  ul li { margin-bottom: 4px; }
  .totals-row td { font-weight: 700; border-top: 2px solid #d1d5db; }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; }
  .meta-item { display: flex; gap: 6px; }
  .meta-label { font-weight: 600; color: #374151; min-width: 100px; }
  .meta-value { color: #111; }
  .tab-label { font-size: 10px; font-weight: 700; color: #1e3a5f; border-bottom: 2px solid #f97316; padding-bottom: 3px; margin: 12px 0 8px; text-transform: uppercase; }
</style>
</head>
<body>

<!-- Header -->
<div class="page-header">
  <div>
    <div class="title">Post Job Meeting</div>
    <div class="subtitle">${esc(project.name || '')}${project.number ? ` &bull; #${esc(project.number)}` : ''}</div>
  </div>
  <div>${logoImg}</div>
</div>

<!-- Cover KPIs -->
<div class="kpi-row">
  <div class="kpi"><div class="label">Meeting Date</div><div class="value" style="font-size:11px">${fmtDate(meeting.meeting_date)}</div></div>
  <div class="kpi"><div class="label">Contract Value</div><div class="value">${fmt$(contract?.contract_amount)}</div></div>
  <div class="kpi"><div class="label">Earned Revenue</div><div class="value">${fmt$(contract?.earned_revenue)}</div></div>
  <div class="kpi"><div class="label">Final GP%</div><div class="value">${contract?.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent) * 100).toFixed(1) + '%' : '—'}</div></div>
  <div class="kpi"><div class="label">Start → End</div><div class="value" style="font-size:9px">${fmtDate(project.start_date)} → ${fmtDate(project.end_date)}</div></div>
  <div class="kpi"><div class="label">Status</div><div class="value" style="font-size:11px;text-transform:capitalize">${esc(meeting.status || 'draft')}</div></div>
</div>

<!-- ═══════ TAB 1: POST-PROJECT INFORMATION ═══════ -->

<!-- Team Section -->
<div class="section">
  <div class="section-header">Project Team</div>
  <div class="section-body">
    ${mgmtRows ? `
    <div class="tab-label">Office / Management</div>
    <table>
      <thead><tr><th>Role</th><th>Name</th><th>Contact</th></tr></thead>
      <tbody>${mgmtRows}</tbody>
    </table>` : ''}
    ${fieldRows ? `
    <div class="tab-label">Field Crew</div>
    <table>
      <thead><tr><th>Role / Trade</th><th>Name</th><th>Contact</th></tr></thead>
      <tbody>${fieldRows}</tbody>
    </table>` : ''}
    ${!mgmtRows && !fieldRows ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No team members assigned.</div>` : ''}
    ${teamPerf.overall_notes ? `<div class="notes-block">${esc(teamPerf.overall_notes)}</div>` : ''}
  </div>
</div>

<!-- Contacts Section -->
<div class="section">
  <div class="section-header">Project Contacts</div>
  <div class="section-body">
    ${contactRows ? `
    <table>
      <thead><tr><th>Role</th><th>Company</th><th>Contact</th><th>Phone</th></tr></thead>
      <tbody>${contactRows}</tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No contacts on record.</div>`}
    ${contactSum.notes ? `<div class="notes-block">${esc(contactSum.notes)}</div>` : ''}
  </div>
</div>

<!-- Project Summary -->
<div class="section">
  <div class="section-header">Project Summary</div>
  <div class="section-body">
    <div class="meta-grid">
      ${summary.overall_rating != null ? `<div class="meta-item"><span class="meta-label">Overall Rating:</span><span class="meta-value">${stars(summary.overall_rating)}</span></div>` : ''}
      ${summary.punch_list_status ? `<div class="meta-item"><span class="meta-label">Punch List:</span><span class="meta-value">${esc(summary.punch_list_status)}</span></div>` : ''}
      ${summary.safety_incident_count != null ? `<div class="meta-item"><span class="meta-label">Safety Incidents:</span><span class="meta-value">${esc(summary.safety_incident_count)}</span></div>` : ''}
      ${summary.safety_notes ? `<div class="meta-item"><span class="meta-label">Safety Notes:</span><span class="meta-value">${esc(summary.safety_notes)}</span></div>` : ''}
    </div>
    ${summary.meeting_notes ? `<div class="notes-block">${esc(summary.meeting_notes)}</div>` : ''}
    ${!summary.overall_rating && !summary.punch_list_status && summary.safety_incident_count == null && !summary.meeting_notes ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No summary entered.</div>` : ''}
  </div>
</div>

<!-- ═══════ TAB 2: POST-FINANCIAL ═══════ -->

<!-- Gain/Fade Banner -->
${gainFadePct != null ? `
<div class="gain-banner" style="background:${gainFadeBg};border:1px solid ${gainFadeColor}30;">
  <div style="color:${gainFadeColor}">
    <div class="label">Margin Gain / Fade</div>
    <div class="value">${fmtPct(gainFadePct)}</div>
  </div>
  <div style="color:${gainFadeColor};border-left:1px solid ${gainFadeColor}30;padding-left:10px">
    <div class="label">Original Margin</div>
    <div class="value">${contract?.original_estimated_margin_pct != null ? (parseFloat(contract.original_estimated_margin_pct) * 100).toFixed(1) + '%' : '—'}</div>
  </div>
  <div style="color:${gainFadeColor};border-left:1px solid ${gainFadeColor}30;padding-left:10px">
    <div class="label">Final GP%</div>
    <div class="value">${contract?.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent) * 100).toFixed(1) + '%' : '—'}</div>
  </div>
</div>` : ''}

<!-- Cost Breakdown Table -->
<div class="section">
  <div class="section-header">Final Cost Summary</div>
  <div class="section-body">
    ${costRows ? `
    <table>
      <thead><tr><th>Cost Type</th><th style="text-align:right">Estimated</th><th style="text-align:right">JTD Actual</th><th style="text-align:right">Variance</th></tr></thead>
      <tbody>
        ${costRows}
        <tr class="totals-row">
          <td>TOTAL</td>
          <td style="text-align:right">${fmt$(totalEst)}</td>
          <td style="text-align:right">${fmt$(totalJtd)}</td>
          <td style="text-align:right;color:${costVariance >= 0 ? '#065f46' : '#991b1b'}">${fmt$(costVariance)}</td>
        </tr>
      </tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No Vista cost data linked.</div>`}
    ${financials.billing_notes ? `<div class="notes-block"><strong>Billing Notes:</strong> ${esc(financials.billing_notes)}</div>` : ''}
    ${financials.change_order_notes ? `<div class="notes-block"><strong>Change Orders:</strong> ${esc(financials.change_order_notes)}</div>` : ''}
  </div>
</div>

<!-- Gain/Fade Detail -->
<div class="section">
  <div class="section-header">Gain / Fade Detail</div>
  <div class="section-body">
    ${gfAutoRows ? `
    <div style="font-size:9px;color:#6b7280;margin-bottom:4px;">Auto-pulled from Projections &amp; Forecasting</div>
    <table>
      <thead><tr><th>Cost Type</th><th>Category</th><th style="text-align:right">Amount</th><th>Description</th><th style="text-align:center">Recognized</th></tr></thead>
      <tbody>${gfAutoRows}</tbody>
    </table>` : ''}
    ${gfItems ? `
    ${gfAutoRows ? `<div style="font-size:9px;color:#6b7280;margin:8px 0 4px;">Additional Line Items</div>` : ''}
    <table>
      <thead><tr><th>Category</th><th style="text-align:right">Amount</th><th>Explanation</th></tr></thead>
      <tbody>${gfItems}</tbody>
    </table>` : ''}
    ${!gfAutoRows && !gfItems && !gainFade.overall_narrative ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No gain/fade items recorded.</div>` : ''}
    ${gainFade.overall_narrative ? `<div class="notes-block">${esc(gainFade.overall_narrative)}</div>` : ''}
  </div>
</div>

<!-- Cost Review Items -->
<div class="section">
  <div class="section-header">Cost Review — Notable Items</div>
  <div class="section-body">
    ${(costReview.items || []).length > 0 ? `
    <table>
      <thead><tr><th>Category</th><th>Description</th><th style="text-align:right">Estimated</th><th style="text-align:right">Final</th><th>Notes</th></tr></thead>
      <tbody>
        ${(costReview.items || []).map(i => `
          <tr>
            <td>${esc(i.category)}</td>
            <td>${esc(i.description)}</td>
            <td style="text-align:right">${fmt$(i.est_cost)}</td>
            <td style="text-align:right">${fmt$(i.final_cost)}</td>
            <td>${esc(i.notes || '')}</td>
          </tr>`).join('')}
      </tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No notable cost items recorded.</div>`}
  </div>
</div>

<!-- ═══════ TAB 3: LESSONS LEARNED ═══════ -->

<!-- Risk Outcomes -->
<div class="section">
  <div class="section-header">Risk Outcomes</div>
  <div class="section-body">
    ${riskRows ? `
    <table>
      <thead><tr><th>Risk Item</th><th>Original Level</th><th>Actual Outcome</th><th>Notes</th></tr></thead>
      <tbody>${riskRows}</tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No risk outcomes recorded.</div>`}
    ${risksOut.additional_notes ? `<div class="notes-block">${esc(risksOut.additional_notes)}</div>` : ''}
  </div>
</div>

<!-- Lessons Learned -->
<div class="section">
  <div class="section-header">Lessons Learned</div>
  <div class="section-body">
    ${wellItems ? `<div class="tab-label">What Went Well</div><ul>${wellItems}</ul>` : ''}
    ${improveItems ? `<div class="tab-label" style="margin-top:10px">What to Improve</div><ul>${improveItems}</ul>` : ''}
    ${lessons.recommendations ? `<div class="tab-label" style="margin-top:10px">Recommendations</div><div class="notes-block">${esc(lessons.recommendations)}</div>` : ''}
    ${!wellItems && !improveItems && !lessons.recommendations ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No lessons learned recorded.</div>` : ''}
  </div>
</div>

</body>
</html>`;
}

module.exports = { generatePostJobMeetingPdfHtml };
