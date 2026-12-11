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
  if (!n) return '<span style="color:#d1d5db">&#9734;&#9734;&#9734;&#9734;&#9734;</span>';
  return Array.from({ length: 5 }, (_, i) =>
    `<span style="color:${i < n ? '#f97316' : '#d1d5db'}">${i < n ? STAR : EMPTY_STAR}</span>`
  ).join('');
};

const COST_TYPE_LABELS_PDF = { 1: 'Labor', 2: 'Material', 3: 'Subcontract', 4: 'Equipment', 5: 'General Conditions' };

const OFFICE_ROLES_PDF = new Set([
  'Project Manager', 'Assistant PM', 'Project Coordinator', 'Project Engineer',
  'Safety Manager', 'BIM Lead', 'BIM Manager', 'Estimator', 'Accounting', 'Administrative',
]);

const ASSIGNMENT_TRADES_PDF = ['Pipefitter', 'Plumber', 'Sheet Metal', 'Metal Trades', 'HVAC Service'];

const ASSIGNMENT_ROLES_PDF = [
  'Superintendent', 'General Foreman', 'Foreman', 'Journeyman',
  'Apprentice 5', 'Apprentice 4', 'Apprentice 3', 'Apprentice 2', 'Apprentice 1',
  'Pre-Apprentice', 'Youth Apprentice', 'Industrial Fabricator', 'Helper',
];
const roleOrderPdf = new Map(ASSIGNMENT_ROLES_PDF.map((r, i) => [r, i]));
const sortByRole = (a, b) => (roleOrderPdf.get(a.role) ?? 999) - (roleOrderPdf.get(b.role) ?? 999);

function buildTeamHtml(teamPerf, snapshotTeam = []) {
  let members = teamPerf.members || [];
  if (!members.length && snapshotTeam.length) {
    members = snapshotTeam.map(m => ({
      name: `${m.first_name} ${m.last_name}`,
      role: m.role || '',
      trade: m.trade || null,
      employee_id: m.emp_id || null,
    }));
  }
  if (!members.length) return `<div style="color:#9ca3af;font-size:9px;font-style:italic">No team members saved.</div>`;

  const mgmtMembers = members.filter(m => OFFICE_ROLES_PDF.has(m.role));
  const fieldMembers = members.filter(m => !OFFICE_ROLES_PDF.has(m.role));

  // Single unified table — colgroup ensures columns align across both groups
  const tradeGroups = [];
  const seen = new Set();
  for (const trade of ASSIGNMENT_TRADES_PDF) {
    const rows = fieldMembers.filter(m => m.trade === trade).sort(sortByRole);
    if (rows.length) { tradeGroups.push({ label: trade, rows }); seen.add(trade); }
  }
  const otherTrades = [...new Set(fieldMembers.filter(m => m.trade && !seen.has(m.trade)).map(m => m.trade))];
  for (const trade of otherTrades) {
    tradeGroups.push({ label: trade, rows: fieldMembers.filter(m => m.trade === trade).sort(sortByRole) });
  }
  const noTrade = fieldMembers.filter(m => !m.trade).sort(sortByRole);
  if (noTrade.length) tradeGroups.push({ label: 'Unassigned', rows: noTrade });

  const groupBand = (label, topBorder) =>
    `<tr><td colspan="5" style="background:#f1f5f9;font-size:8px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.06em;padding:4px 8px;border-bottom:1px solid #e2e8f0${topBorder ? ';border-top:2px solid #cbd5e1' : ''}">${esc(label)}</td></tr>`;
  const tradeBand = (label) =>
    `<tr><td colspan="5" style="font-size:8px;font-weight:600;color:#6b7280;padding:3px 8px 3px 14px;border-bottom:1px solid #f1f5f9">${esc(label)}</td></tr>`;

  let html = `
  <table style="table-layout:fixed;width:100%">
    <colgroup>
      <col><col style="width:100px"><col style="width:120px"><col style="width:90px"><col>
    </colgroup>
    <thead><tr><th>Name</th><th>Trade</th><th>Role</th><th>Rating</th><th>Notes</th></tr></thead>
    <tbody>
      ${groupBand('Office / Management', false)}
      ${mgmtMembers.map(m => `
      <tr>
        <td style="font-weight:600">${esc(m.name)}</td>
        <td></td>
        <td>${esc(m.role || '—')}</td>
        <td>${stars(m.rating)}</td>
        <td style="color:#374151">${esc(m.notes || '')}</td>
      </tr>`).join('')}
      ${groupBand('Field Crew', true)}
      ${tradeGroups.map(({ label, rows }) => `
        ${tradeBand(label)}
        ${rows.map(m => `
        <tr>
          <td style="font-weight:600">${esc(m.name)}</td>
          <td>${esc(m.trade || '—')}</td>
          <td>${esc(m.role || '—')}</td>
          <td>${stars(m.rating)}</td>
          <td style="color:#374151">${esc(m.notes || '')}</td>
        </tr>`).join('')}`).join('')}
    </tbody>
  </table>`;

  if (teamPerf.overall_notes) {
    html += `<div class="notes-block"><strong>Team Notes:</strong> ${esc(teamPerf.overall_notes)}</div>`;
  }

  return html;
}

function generatePostJobMeetingPdfHtml({ project, meeting, contract, costByType, laborByTrade = [], gainFadeDollars = null, team, contacts, gainFadeNotes = [], pjmImages = [] }, logoBase64) {
  const summary = meeting.project_summary || {};
  const caseStudy = meeting.case_study || {};
  const teamPerf = meeting.team_performance || {};
  const contactSum = meeting.contact_summary || {};
  const financials = meeting.financials || {};
  const costReview = meeting.cost_review || {};
  const gainFade = meeting.gain_fade || {};
  const risksOut = meeting.risks_outcomes || {};
  const lessons = meeting.lessons_learned || {};
  const vendors = meeting.vendors || {};
  const shoutOuts = meeting.shout_outs || {};

  const logoImg = logoBase64
    ? `<img src="${logoBase64}" style="height:40px;object-fit:contain;filter:brightness(0) invert(1);" alt="Logo">`
    : '<span style="font-size:18px;font-weight:700;color:#fff;">Tweet Garot</span>';

  const totalEst = costByType.reduce((s, r) => s + (r.est_cost || 0), 0);
  const totalJtd = costByType.reduce((s, r) => s + (r.jtd_cost || 0), 0);
  const costVariance = totalEst - totalJtd;

  const totalEstHrs = laborByTrade.reduce((s, r) => s + (r.est_hours || 0), 0);
  const totalJtdHrs = laborByTrade.reduce((s, r) => s + (r.jtd_hours || 0), 0);
  const laborRow = costByType.find(r => r.cost_type === 1);

  const gfPct = contract
    ? ((parseFloat(contract.gross_profit_percent) || 0) - (parseFloat(contract.original_estimated_margin_pct) || 0)) * 100
    : null;
  const gfColor = gfPct == null ? '#374151' : gfPct >= 0 ? '#065f46' : '#7f1d1d';
  const gfBg   = gfPct == null ? '#f9fafb' : gfPct >= 0 ? '#d1fae5' : '#fee2e2';

  const hasHours = costByType.some(r => (r.est_hours > 0 || r.jtd_hours > 0));
  const COST_TYPE_COLORS_PDF = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];
  const costRows = costByType.map((r, i) => {
    const variance = r.est_cost - r.jtd_cost;
    return `
      <tr>
        <td style="font-weight:600">
          <span style="display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;border-radius:3px;margin-right:5px;background:${COST_TYPE_COLORS_PDF[i] || '#94a3b8'};color:#fff;font-size:9px;font-weight:700">${i + 1}</span>${esc(r.label)}
        </td>
        <td style="text-align:right">${fmt$(r.est_cost)}</td>
        <td style="text-align:right">${fmt$(r.jtd_cost)}</td>
        <td style="text-align:right;color:${variance >= 0 ? '#065f46' : '#991b1b'};font-weight:600">${fmt$(variance)}</td>
        ${hasHours ? `<td style="text-align:right">${r.est_hours > 0 ? Math.round(r.est_hours).toLocaleString('en-US') : '—'}</td><td style="text-align:right${r.jtd_hours > 0 && r.est_hours > 0 && r.jtd_hours > r.est_hours ? ';color:#991b1b' : ''}">${r.jtd_hours > 0 ? Math.round(r.jtd_hours).toLocaleString('en-US') : '—'}</td>` : ''}
      </tr>`;
  }).join('');

  const TRADE_ABBR_PDF = { pf: 'PF', sm: 'SM', pl: 'PL', admin: 'AD', other: '?' };
  const TRADE_COLORS_PDF = { pf: '#2563eb', sm: '#10b981', pl: '#8b5cf6', admin: '#f59e0b', other: '#94a3b8' };
  const totLaborEH = laborByTrade.reduce((s, r) => s + (r.est_hours || 0), 0);
  const totLaborJH = laborByTrade.reduce((s, r) => s + (r.jtd_hours || 0), 0);
  const totLaborEC = laborByTrade.reduce((s, r) => s + (r.est_cost || 0), 0);
  const totLaborJC = laborByTrade.reduce((s, r) => s + (r.jtd_cost || 0), 0);
  const totLaborVar = totLaborEC - totLaborJC;
  const totLaborEstRate = totLaborEH > 0 ? totLaborEC / totLaborEH : null;
  const totLaborJtdRate = totLaborJH > 0 ? totLaborJC / totLaborJH : null;
  const fmtHrs = (n) => n > 0 ? Math.round(n).toLocaleString('en-US') : '—';
  const fmtRate = (n) => n != null ? '$' + n.toFixed(2) : '—';
  const laborTradeRows = laborByTrade.map(r => {
    const variance = r.est_cost - r.jtd_cost;
    const estRate = r.est_hours > 0 ? r.est_cost / r.est_hours : null;
    const jtdRate = r.jtd_hours > 0 ? r.jtd_cost / r.jtd_hours : null;
    const tk = (r.trade || '').toLowerCase();
    const abbr = TRADE_ABBR_PDF[tk] || (r.trade || '').slice(0, 2).toUpperCase() || '?';
    const color = TRADE_COLORS_PDF[tk] || '#94a3b8';
    return `
      <tr>
        <td style="font-weight:600">
          <span style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;border-radius:3px;margin-right:5px;background:${color};color:#fff;font-size:8px;font-weight:700">${abbr}</span>${esc(r.label)}
        </td>
        <td style="text-align:right">${fmtHrs(r.est_hours)}</td>
        <td style="text-align:right${r.jtd_hours > 0 && r.est_hours > 0 && r.jtd_hours > r.est_hours ? ';color:#991b1b' : ''}">${fmtHrs(r.jtd_hours)}</td>
        <td style="text-align:right">${fmt$(r.est_cost)}</td>
        <td style="text-align:right">${fmt$(r.jtd_cost)}</td>
        <td style="text-align:right;color:${variance >= 0 ? '#065f46' : '#991b1b'};font-weight:600">${fmt$(variance)}</td>
        <td style="text-align:right">${fmtRate(estRate)}</td>
        <td style="text-align:right">${fmtRate(jtdRate)}</td>
      </tr>`;
  }).join('');

  const contactReviewMap = new Map(
    (contactSum.contact_reviews || []).map(r => [r.key, r])
  );
  const contactRows = contacts.map(c => {
    const key = `${c.company}|${c.first_name}|${c.last_name}`;
    const review = contactReviewMap.get(key);
    return `
    <tr>
      <td>${esc(COMPANY_ROLE_LABELS[c.company_role] || c.company_role)}</td>
      <td>${esc(c.company)}</td>
      <td>${esc(c.first_name)} ${esc(c.last_name)}${c.title ? `, ${esc(c.title)}` : ''}</td>
      <td>${esc(c.phone || '—')}</td>
      <td>${review?.rating ? stars(review.rating) : ''}</td>
      <td style="color:#374151">${esc(review?.notes || '')}</td>
    </tr>`;
  }).join('');

  const additionalContactRows = (contactSum.additional_contacts || []).map(c => `
    <tr>
      <td>${esc(c.role)}</td>
      <td>${esc(c.name)}</td>
      <td>${esc(c.phone || '—')}</td>
      <td>${esc(c.email || '—')}</td>
    </tr>`).join('');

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

  const gfItems = (gainFade.line_items || []).map(item => `
    <tr>
      <td>${esc(item.category)}</td>
      <td style="text-align:right;color:${Number(item.amount) >= 0 ? '#065f46' : '#991b1b'};font-weight:600">${fmt$(item.amount)}</td>
      <td>${esc(item.explanation)}</td>
    </tr>`).join('');

  const wellItems   = (lessons.what_went_well  || []).map(i => `<li><strong>${esc(i.category)}:</strong> ${esc(i.description)}</li>`).join('');
  const improveItems = (lessons.what_to_improve || []).map(i => `<li><strong>${esc(i.category)}:</strong> ${esc(i.description)}</li>`).join('');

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
  .section { margin-bottom: 16px; break-inside: avoid; }
  .section-header { background: #1e3a5f; color: white; padding: 7px 12px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; border-radius: 4px 4px 0 0; display: flex; align-items: center; gap: 9px; }
  .sec-num { width: 22px; height: 22px; border-radius: 50%; background: #f97316; color: #fff; display: inline-block; text-align: center; line-height: 22px; font-size: 11px; font-weight: 800; flex-shrink: 0; }
  .section-body { border: 1px solid #e5e7eb; border-top: none; padding: 10px 12px; border-radius: 0 0 4px 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #f3f4f6; font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 5px 8px; text-align: left; color: #374151; border-bottom: 1px solid #d1d5db; }
  td { padding: 5px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
  tr:last-child td { border-bottom: none; }
  .kpi-row { display: flex; gap: 10px; margin-bottom: 14px; }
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
  .tab-label { font-size: 10px; font-weight: 700; color: #1e3a5f; border-bottom: 2px solid #f97316; padding-bottom: 3px; margin: 10px 0 6px; text-transform: uppercase; }
  .section-divider { display: flex; align-items: center; gap: 8px; margin: 14px 0 8px; }
  .section-divider .num { width: 22px; height: 22px; border-radius: 50%; background: #1e3a5f; color: #fff; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .section-divider .divider-label { font-size: 11px; font-weight: 700; color: #1e3a5f; text-transform: uppercase; letter-spacing: 0.06em; flex: 1; border-bottom: 2px solid #f97316; padding-bottom: 3px; }
  .group-label { font-size: 9px; font-weight: 700; color: #374151; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; margin-top: 2px; }
</style>
</head>
<body>

<!-- ═══════════════════════════════════════════════════════════
     COVER PAGE
     ═══════════════════════════════════════════════════════════ -->
<div style="page-break-after:always;min-height:9.5in;display:flex;flex-direction:column">

  <!-- Header bar -->
  <div style="background:linear-gradient(135deg,#0a1628 0%,#0f2a4e 55%,#1e3a5f 100%);padding:20px 24px;display:flex;align-items:flex-start;justify-content:space-between;border-bottom:4px solid #f97316">
    <div>
      <div style="font-size:9px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#f97316;margin-bottom:4px">Post Job Meeting</div>
      <div style="font-size:22px;font-weight:800;color:#fff;line-height:1.1;margin-bottom:4px">${esc(caseStudy.title || project.name || '')}</div>
      ${caseStudy.subtitle ? `<div style="font-size:12px;color:rgba(255,255,255,0.65);font-weight:400">${esc(caseStudy.subtitle)}</div>` : ''}
      <div style="font-size:10px;color:rgba(255,255,255,0.45);margin-top:6px">${esc(project.name || '')}${project.number ? ` &bull; #${esc(project.number)}` : ''}</div>
    </div>
    <div style="flex-shrink:0;margin-left:20px">${logoImg}</div>
  </div>

  <!-- KPI strip -->
  <div style="display:flex;border-bottom:1px solid #e5e7eb">
    ${[
      ['Meeting Date',    fmtDate(meeting.meeting_date)],
      ['Contract Value',  fmt$(contract?.contract_amount)],
      ['Earned Revenue',  fmt$(contract?.earned_revenue)],
      ['Final GP%',       contract?.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent)*100).toFixed(1)+'%' : '—'],
      ['Start → End',     `${fmtDate(contract?.end_date || project.end_date)}`],
      ['Status',          meeting.status || 'draft'],
    ].map(([label, val]) => `
      <div style="flex:1;padding:10px 12px;text-align:center;border-right:1px solid #e5e7eb">
        <div style="font-size:7.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:#6b7280;margin-bottom:3px">${label}</div>
        <div style="font-size:13px;font-weight:800;color:#1e3a5f;text-transform:capitalize">${val}</div>
      </div>`).join('')}
  </div>

  <!-- Executive Summary -->
  ${caseStudy.executive_summary ? `
  <div style="padding:14px 20px;background:#f9fafb;border-bottom:1px solid #e5e7eb">
    <div style="font-size:7.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#f97316;margin-bottom:5px">Executive Summary</div>
    <div style="font-size:10px;color:#374151;line-height:1.65">${esc(caseStudy.executive_summary)}</div>
  </div>` : ''}

  <!-- Project Images -->
  ${pjmImages.length ? `
  <div style="padding:14px 20px 0">
    <div style="display:grid;grid-template-columns:repeat(${Math.min(pjmImages.length, 3)},1fr);gap:10px">
      ${pjmImages.slice(0, 3).map(img => `
      <div>
        <img src="${img.image_url || img.file_path}" style="width:100%;height:170px;object-fit:cover;border-radius:6px;display:block" alt="${esc(img.caption || img.file_name)}">
        ${img.caption ? `<div style="font-size:8px;color:#6b7280;margin-top:3px;text-align:center">${esc(img.caption)}</div>` : ''}
      </div>`).join('')}
    </div>
  </div>` : ''}

  <!-- Challenge / Solution / Results -->
  ${caseStudy.challenge || caseStudy.solution || caseStudy.results ? `
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0;flex:1;margin-top:14px;border-top:1px solid #e5e7eb">
    ${[['Challenge','#dc2626',caseStudy.challenge],['Solution','#2563eb',caseStudy.solution],['Results','#16a34a',caseStudy.results]].map(([col, color, text]) => `
    <div style="padding:14px 18px;border-right:1px solid #e5e7eb">
      <div style="font-size:8px;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;color:${color};margin-bottom:6px;padding-bottom:4px;border-bottom:2px solid ${color}">${col}</div>
      <div style="font-size:9px;color:#374151;line-height:1.6">${esc(text || '—')}</div>
    </div>`).join('')}
  </div>` : ''}

  <!-- Classification + Metrics footer — dark navy bar bookending the cover -->
  <div style="margin-top:auto;background:linear-gradient(135deg,#0a1628 0%,#0f2a4e 55%,#1e3a5f 100%);border-top:3px solid #f97316;padding:14px 24px;display:grid;grid-template-columns:1fr 1fr 1fr 2fr;gap:16px">
    <div>
      <div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:4px">Market</div>
      <div style="font-size:10px;font-weight:600;color:#fff">${esc(caseStudy.market || '—')}</div>
    </div>
    <div>
      <div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:4px">Project Size</div>
      <div style="font-size:10px;font-weight:600;color:#fff">${esc(caseStudy.project_size || '—')}</div>
    </div>
    <div>
      <div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:4px">Construction Type</div>
      <div style="font-size:10px;font-weight:600;color:#fff">${(caseStudy.construction_type||[]).length ? caseStudy.construction_type.map(esc).join(', ') : '—'}</div>
    </div>
    <div>
      <div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:4px">Services Provided</div>
      <div style="font-size:10px;font-weight:600;color:#fff">${(caseStudy.services_provided||[]).length ? caseStudy.services_provided.map(esc).join(' · ') : '—'}</div>
    </div>
  </div>
  ${(caseStudy.cost_savings || caseStudy.timeline_improvement_days || caseStudy.quality_score) ? `
  <div style="background:#0a1628;padding:10px 24px;display:flex;gap:32px;border-top:1px solid rgba(255,255,255,0.08)">
    ${caseStudy.cost_savings ? `<div><div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:3px">Cost Savings</div><div style="font-size:13px;font-weight:800;color:#34d399">${fmt$(caseStudy.cost_savings)}</div></div>` : ''}
    ${caseStudy.timeline_improvement_days ? `<div><div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:3px">Timeline Improvement</div><div style="font-size:13px;font-weight:800;color:#fff">${esc(caseStudy.timeline_improvement_days)} days</div></div>` : ''}
    ${caseStudy.quality_score ? `<div><div style="font-size:7px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#f97316;margin-bottom:3px">Quality Score</div><div style="font-size:13px;font-weight:800;color:#fff">${esc(caseStudy.quality_score)}%</div></div>` : ''}
  </div>` : ''}

</div><!-- end cover page -->

<!-- ── 2: Financial Summary ─────────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">2</span> Financial Summary</div>
  <div class="section-body">

    ${gfPct != null ? `
    <div class="gain-banner" style="background:${gfBg};border:1px solid ${gfColor}40;margin-bottom:12px">
      <div style="color:${gfColor}"><div class="label">Margin Gain / Fade</div><div class="value">${fmtPct(gfPct)}</div></div>
      <div style="color:${gfColor};border-left:1px solid ${gfColor}40;padding-left:10px"><div class="label">Original Margin</div><div class="value">${contract?.original_estimated_margin_pct != null ? (parseFloat(contract.original_estimated_margin_pct)*100).toFixed(1)+'%' : '—'}</div></div>
      <div style="color:${gfColor};border-left:1px solid ${gfColor}40;padding-left:10px"><div class="label">Final GP%</div><div class="value">${contract?.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent)*100).toFixed(1)+'%' : '—'}</div></div>
      ${gainFadeDollars != null ? `<div style="color:${gainFadeDollars >= 0 ? '#065f46' : '#7f1d1d'};border-left:1px solid ${gfColor}40;padding-left:10px"><div class="label">Dollar Gain / Fade</div><div class="value">${fmt$(gainFadeDollars)}</div></div>` : ''}
    </div>` : ''}

    ${contract ? `
    <!-- KPI Cards -->
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;margin-bottom:12px">
      <!-- Contract -->
      <div style="border:1px solid #e5e7eb;border-radius:4px;padding:7px 9px">
        <div style="font-size:8px;font-weight:700;color:#1e293b;text-transform:uppercase;border-bottom:2px solid #cbd5e1;padding-bottom:3px;margin-bottom:5px">Contract</div>
        ${[
          ['Contract Value', fmt$(contract.contract_amount), true],
          ['Projected Revenue', fmt$(contract.projected_revenue), false],
          ['Earned Revenue', fmt$(contract.earned_revenue), false],
        ].map(([lbl, val, bold]) => `
        <div style="display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px solid #f1f5f9">
          <span style="font-size:7.5px;color:#64748b">${lbl}</span>
          <span style="font-size:8.5px;font-weight:${bold ? 700 : 400};color:#1e293b">${val}</span>
        </div>`).join('')}
      </div>
      <!-- Total Cost -->
      <div style="border:1px solid #e5e7eb;border-radius:4px;padding:7px 9px">
        <div style="font-size:8px;font-weight:700;color:#1e293b;text-transform:uppercase;border-bottom:2px solid #cbd5e1;padding-bottom:3px;margin-bottom:5px">Total Cost</div>
        ${[
          ['Estimated', fmt$(totalEst), false, null],
          ['JTD Actual', fmt$(totalJtd), false, null],
          ['Variance', fmt$(costVariance), true, costVariance >= 0 ? '#065f46' : '#991b1b'],
        ].map(([lbl, val, bold, color]) => `
        <div style="display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px solid #f1f5f9">
          <span style="font-size:7.5px;color:#64748b">${lbl}</span>
          <span style="font-size:8.5px;font-weight:${bold ? 700 : 400};color:${color || '#1e293b'}">${val}</span>
        </div>`).join('')}
      </div>
      <!-- Labor -->
      <div style="border:1px solid #e5e7eb;border-radius:4px;padding:7px 9px">
        <div style="font-size:8px;font-weight:700;color:#1e293b;text-transform:uppercase;border-bottom:2px solid #cbd5e1;padding-bottom:3px;margin-bottom:5px">Labor</div>
        ${[
          ['Est. Cost', fmt$(laborRow?.est_cost), false, null],
          ['JTD Cost', fmt$(laborRow?.jtd_cost), false, null],
          ['Est. Hours', totalEstHrs > 0 ? Math.round(totalEstHrs).toLocaleString('en-US') : '—', false, null],
          ['JTD Hours', totalJtdHrs > 0 ? Math.round(totalJtdHrs).toLocaleString('en-US') : '—', false, null],
          ['Hour Var.', totalEstHrs > 0 ? ((totalEstHrs - totalJtdHrs) >= 0 ? '+' : '') + Math.round(totalEstHrs - totalJtdHrs).toLocaleString('en-US') : '—', true, (totalEstHrs - totalJtdHrs) >= 0 ? '#065f46' : '#991b1b'],
        ].map(([lbl, val, bold, color]) => `
        <div style="display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px solid #f1f5f9">
          <span style="font-size:7.5px;color:#64748b">${lbl}</span>
          <span style="font-size:8.5px;font-weight:${bold ? 700 : 400};color:${color || '#1e293b'}">${val}</span>
        </div>`).join('')}
      </div>
      <!-- Margins -->
      <div style="border:1px solid #e5e7eb;border-radius:4px;padding:7px 9px">
        <div style="font-size:8px;font-weight:700;color:#1e293b;text-transform:uppercase;border-bottom:2px solid #cbd5e1;padding-bottom:3px;margin-bottom:5px">Margins</div>
        ${[
          ['Original Margin', contract.original_estimated_margin_pct != null ? (parseFloat(contract.original_estimated_margin_pct)*100).toFixed(1)+'%' : '—', false, null],
          ['Final GP%', contract.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent)*100).toFixed(1)+'%' : '—', false, contract.gross_profit_percent != null ? (parseFloat(contract.gross_profit_percent) >= 0 ? '#065f46' : '#991b1b') : null],
          ['Margin Drift', gfPct != null ? fmtPct(gfPct) : '—', true, gfPct != null ? (gfPct >= 0 ? '#065f46' : '#991b1b') : null],
          ['Dollar G/F', gainFadeDollars != null ? fmt$(gainFadeDollars) : '—', true, gainFadeDollars != null ? (gainFadeDollars >= 0 ? '#065f46' : '#991b1b') : null],
        ].map(([lbl, val, bold, color]) => `
        <div style="display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px solid #f1f5f9">
          <span style="font-size:7.5px;color:#64748b">${lbl}</span>
          <span style="font-size:8.5px;font-weight:${bold ? 700 : 400};color:${color || '#1e293b'}">${val}</span>
        </div>`).join('')}
      </div>
    </div>` : ''}

    <!-- Cost Breakdown Table -->
    ${costRows ? `
    <div style="font-size:8px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px">Final Cost Summary by Cost Type</div>
    <table style="margin-bottom:10px">
      <thead><tr>
        <th>Cost Type</th>
        <th style="text-align:right">Estimated</th>
        <th style="text-align:right">JTD Actual</th>
        <th style="text-align:right">Variance</th>
        ${hasHours ? '<th style="text-align:right">Est Hrs</th><th style="text-align:right">JTD Hrs</th>' : ''}
      </tr></thead>
      <tbody>
        ${costRows}
        <tr class="totals-row">
          <td>Total for Contract</td>
          <td style="text-align:right">${fmt$(totalEst)}</td>
          <td style="text-align:right">${fmt$(totalJtd)}</td>
          <td style="text-align:right;color:${costVariance>=0?'#065f46':'#991b1b'}">${fmt$(costVariance)}</td>
          ${hasHours ? '<td></td><td></td>' : ''}
        </tr>
      </tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic;margin-bottom:8px">No Vista cost data linked.</div>`}

    <!-- Labor Breakdown Table -->
    ${laborTradeRows ? `
    <div style="font-size:8px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px">Labor Breakdown</div>
    <table style="margin-bottom:10px">
      <thead><tr>
        <th>Trade</th>
        <th style="text-align:right">Est Hrs</th>
        <th style="text-align:right">JTD Hrs</th>
        <th style="text-align:right">Est Cost</th>
        <th style="text-align:right">JTD Cost</th>
        <th style="text-align:right">Variance</th>
        <th style="text-align:right">Est Rate</th>
        <th style="text-align:right">JTD Rate</th>
      </tr></thead>
      <tbody>
        ${laborTradeRows}
        <tr class="totals-row">
          <td>Total Labor</td>
          <td style="text-align:right">${fmtHrs(totLaborEH)}</td>
          <td style="text-align:right">${fmtHrs(totLaborJH)}</td>
          <td style="text-align:right">${fmt$(totLaborEC)}</td>
          <td style="text-align:right">${fmt$(totLaborJC)}</td>
          <td style="text-align:right;color:${totLaborVar>=0?'#065f46':'#991b1b'}">${fmt$(totLaborVar)}</td>
          <td style="text-align:right">${fmtRate(totLaborEstRate)}</td>
          <td style="text-align:right">${fmtRate(totLaborJtdRate)}</td>
        </tr>
      </tbody>
    </table>` : ''}

    ${financials.billing_notes ? `<div class="notes-block"><strong>Billing Notes:</strong> ${esc(financials.billing_notes)}</div>` : ''}
    ${financials.change_order_notes ? `<div class="notes-block"><strong>Change Orders:</strong> ${esc(financials.change_order_notes)}</div>` : ''}
  </div>
</div>

<!-- ── 3: Gain / Fade Detail ──────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">3</span> Gain / Fade Detail</div>
  <div class="section-body">
    ${gfAutoRows ? `
    <div style="font-size:9px;color:#6b7280;margin-bottom:4px">Auto-pulled from Projections &amp; Forecasting</div>
    <table style="margin-bottom:${gfItems?'8px':'0'}">
      <thead><tr><th>Cost Type</th><th>Category</th><th style="text-align:right">Amount</th><th>Description</th><th style="text-align:center">Recognized</th></tr></thead>
      <tbody>${gfAutoRows}</tbody>
    </table>` : ''}
    ${gfItems ? `
    ${gfAutoRows ? `<div style="font-size:9px;color:#6b7280;margin:0 0 4px">Additional Line Items</div>` : ''}
    <table><thead><tr><th>Category</th><th style="text-align:right">Amount</th><th>Explanation</th></tr></thead><tbody>${gfItems}</tbody></table>` : ''}
    ${!gfAutoRows && !gfItems && !gainFade.overall_narrative ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No gain/fade items recorded.</div>` : ''}
    ${gainFade.overall_narrative ? `<div class="notes-block">${esc(gainFade.overall_narrative)}</div>` : ''}
  </div>
</div>

<!-- ── 4: Team Performance ────────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">4</span> Team Performance</div>
  <div class="section-body">${buildTeamHtml(teamPerf, team)}</div>
</div>

<!-- ── 5: Project Contacts ───────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">5</span> Project Contacts</div>
  <div class="section-body">
    ${contactRows ? `
    <table style="margin-bottom:${additionalContactRows||contactSum.notes?'8px':'0'}">
      <thead><tr><th>Role</th><th>Company</th><th>Contact</th><th>Phone</th><th style="width:80px">Rating</th><th>Notes</th></tr></thead>
      <tbody>${contactRows}</tbody>
    </table>` : ''}
    ${additionalContactRows ? `
    <div class="group-label" style="margin-top:6px">Additional Contacts</div>
    <table style="margin-bottom:${contactSum.notes?'8px':'0'}">
      <thead><tr><th>Role</th><th>Name</th><th>Phone</th><th>Email</th></tr></thead>
      <tbody>${additionalContactRows}</tbody>
    </table>` : ''}
    ${!contactRows && !additionalContactRows ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No contacts on record.</div>` : ''}
    ${contactSum.notes ? `<div class="notes-block">${esc(contactSum.notes)}</div>` : ''}
  </div>
</div>

<!-- ── 6-12: Meeting Notes Sections ─────────────────────── -->
${[
  [6,  'Uncontrollable Issues',   summary.uncontrollable_issues],
  [7,  'Safety',                  summary.safety_discussion],
  [8,  'Schedule / Procurement',  summary.schedule_procurement],
  [9,  'Logistics',               summary.logistics],
  [10, 'Virtual Construction',    summary.virtual_construction],
  [11, 'Tool Crib',               summary.tool_crib],
  [12, 'Estimating',              summary.estimating],
].map(([num, label, items]) => `
<div class="section">
  <div class="section-header"><span class="sec-num">${num}</span> ${label}</div>
  <div class="section-body">
    ${Array.isArray(items) && items.length > 0 ? `
    <table>
      <thead><tr><th style="width:35%">Item</th><th>Explanation</th></tr></thead>
      <tbody>${items.map(it => `<tr><td style="font-weight:600">${esc(it.item)}</td><td style="line-height:1.5">${esc(it.explanation)}</td></tr>`).join('')}</tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No information provided.</div>`}
  </div>
</div>`).join('')}

<!-- ── 13: Vendors ─────────────────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">13</span> Vendors</div>
  <div class="section-body">
    ${vendors.items && vendors.items.length > 0 ? `
    <table>
      <thead><tr><th>Vendor Name</th><th style="width:90px">Rating</th><th>Comments</th></tr></thead>
      <tbody>${vendors.items.map(v => `
        <tr>
          <td style="font-weight:600">${esc(v.name)}</td>
          <td>${stars(v.rating)}</td>
          <td style="color:#374151">${esc(v.comments || '')}</td>
        </tr>`).join('')}
      </tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No vendor ratings recorded.</div>`}
  </div>
</div>

<!-- ── 14-15: Meeting Notes Sections ─────────────────────── -->
${[
  [14, 'Warranty and Service',    summary.warranty_service],
  [15, 'Cost and Contract Review',summary.cost_contract_review],
].map(([num, label, items]) => `
<div class="section">
  <div class="section-header"><span class="sec-num">${num}</span> ${label}</div>
  <div class="section-body">
    ${Array.isArray(items) && items.length > 0 ? `
    <table>
      <thead><tr><th style="width:35%">Item</th><th>Explanation</th></tr></thead>
      <tbody>${items.map(it => `<tr><td style="font-weight:600">${esc(it.item)}</td><td style="line-height:1.5">${esc(it.explanation)}</td></tr>`).join('')}</tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No information provided.</div>`}
  </div>
</div>`).join('')}

<!-- ── 16: General Comments ──────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">16</span> General Comments</div>
  <div class="section-body">
    ${summary.meeting_notes
      ? `<div class="notes-block" style="border-left-color:#1e3a5f">${esc(summary.meeting_notes)}</div>`
      : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No information provided.</div>`}
  </div>
</div>

<!-- ── 17: Risk Outcomes ─────────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">17</span> Risk Outcomes</div>
  <div class="section-body">
    ${riskRows ? `
    <table style="margin-bottom:${risksOut.additional_notes?'8px':'0'}">
      <thead><tr><th>Risk Item</th><th>Original Level</th><th>Actual Outcome</th><th>Notes</th></tr></thead>
      <tbody>${riskRows}</tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No risk outcomes recorded.</div>`}
    ${risksOut.additional_notes ? `<div class="notes-block">${esc(risksOut.additional_notes)}</div>` : ''}
  </div>
</div>

<!-- ── 18: Lessons Learned ───────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">18</span> Lessons Learned</div>
  <div class="section-body">
    ${wellItems ? `<div class="group-label">What Went Well</div><ul style="margin-bottom:8px">${wellItems}</ul>` : ''}
    ${improveItems ? `<div class="group-label" style="margin-top:8px">What to Improve</div><ul style="margin-bottom:8px">${improveItems}</ul>` : ''}
    ${lessons.recommendations ? `<div class="group-label" style="margin-top:8px">Recommendations</div><div class="notes-block">${esc(lessons.recommendations)}</div>` : ''}
    ${!wellItems && !improveItems && !lessons.recommendations ? `<div style="color:#9ca3af;font-size:9px;font-style:italic">No lessons learned recorded.</div>` : ''}
  </div>
</div>

<!-- ── 19: Shout Outs ─────────────────────────────────────── -->
<div class="section">
  <div class="section-header"><span class="sec-num">19</span> Shout Outs</div>
  <div class="section-body">
    ${shoutOuts.items && shoutOuts.items.length > 0 ? `
    <table>
      <thead><tr><th>Name</th><th style="width:130px">Role / Trade</th><th>Recognition</th></tr></thead>
      <tbody>${shoutOuts.items.map(s => `
        <tr>
          <td style="font-weight:600">${esc(s.name)}</td>
          <td>${esc(s.role || '—')}</td>
          <td style="color:#374151">${esc(s.notes || '')}</td>
        </tr>`).join('')}
      </tbody>
    </table>` : `<div style="color:#9ca3af;font-size:9px;font-style:italic">No shout outs recorded.</div>`}
  </div>
</div>

</body>
</html>`;
}

module.exports = { generatePostJobMeetingPdfHtml };
