const { launchBrowser } = require('./launchBrowser');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '$0';
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function fmtMoneyShort(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '$0';
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${Math.round(n)}`;
}

// ── SVG chart helpers ────────────────────────────────────────────────────────

function pickNiceMax(maxVal, ticks = 5) {
  const steps = [1e5, 2e5, 5e5, 1e6, 2e6, 4e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8];
  const step = steps.find(s => Math.ceil(maxVal / s) <= ticks) || steps[steps.length - 1];
  return Math.ceil(maxVal / step) * step || 1;
}

// Monthly stacked bar chart: Secured+Awarded stacked, Pursuits as separate column
function buildMonthlyChartSvg(data) {
  const { columns, secured, awarded, pursuits } = data;
  const W = 650, H = 265;
  const padL = 55, padR = 10, padT = 12, padB = 55;
  const cW = W - padL - padR;
  const cH = H - padT - padB;

  const months = columns.map(c => ({
    label: c.label,
    sec: secured[c.key] || 0,
    awd: awarded[c.key] || 0,
    pur: pursuits[c.key] || 0,
  }));

  const maxVal = Math.max(...months.map(m => Math.max(m.sec + m.awd, m.pur)), 1);
  const niceMax = pickNiceMax(maxVal);

  const n = months.length;
  const groupW = cW / n;
  const barW = Math.floor(groupW * 0.38);
  const innerGap = 3;
  const outerPad = (groupW - 2 * barW - innerGap) / 2;

  function yPos(v) { return padT + cH - Math.round((v / niceMax) * cH); }
  function bH(v) { return Math.round((v / niceMax) * cH); }

  const TICKS = 5;
  let grid = '', yLabels = '';
  for (let i = 0; i <= TICKS; i++) {
    const v = (niceMax / TICKS) * i;
    const y = yPos(v);
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E2E8F0" stroke-width="1"/>`;
    yLabels += `<text x="${padL - 4}" y="${y + 3}" text-anchor="end" font-size="7.5" fill="#94A3B8">${fmtMoneyShort(v)}</text>`;
  }

  let bars = '';
  months.forEach((m, i) => {
    const gx = Math.round(padL + i * groupW + outerPad);
    const secH = bH(m.sec);
    const awdH = bH(m.awd);
    const purH = bH(m.pur);

    // Committed stack: Secured at bottom, Awarded on top
    if (secH > 0) bars += `<rect x="${gx}" y="${yPos(m.sec)}" width="${barW}" height="${secH}" fill="#2563EB" rx="1"/>`;
    if (awdH > 0) bars += `<rect x="${gx}" y="${yPos(m.sec + m.awd)}" width="${barW}" height="${awdH}" fill="#10B981" rx="1"/>`;

    // Pursuits — separate column to the right
    const purX = gx + barW + innerGap;
    if (purH > 0) bars += `<rect x="${purX}" y="${yPos(m.pur)}" width="${barW}" height="${purH}" fill="#F59E0B" rx="1"/>`;

    // Month label centered on the two-bar group
    const labelX = gx + barW + Math.round(innerGap / 2);
    bars += `<text x="${labelX}" y="${padT + cH + 13}" text-anchor="middle" font-size="7.5" fill="#64748B">${esc(m.label)}</text>`;
  });

  const ly = padT + cH + 32;
  const legend = `
    <rect x="${padL}" y="${ly - 7}" width="10" height="10" fill="#2563EB" rx="2"/>
    <text x="${padL + 13}" y="${ly + 2}" font-size="7.5" fill="#475569">Secured Revenue</text>
    <rect x="${padL + 103}" y="${ly - 7}" width="10" height="10" fill="#10B981" rx="2"/>
    <text x="${padL + 116}" y="${ly + 2}" font-size="7.5" fill="#475569">Awarded</text>
    <rect x="${padL + 165}" y="${ly - 7}" width="10" height="10" fill="#F59E0B" rx="2"/>
    <text x="${padL + 178}" y="${ly + 2}" font-size="7.5" fill="#475569">Weighted Pursuits</text>`;

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${grid}${yLabels}${bars}${legend}</svg>`;
}

// Annual revenue mix chart: single stacked bar with Secured + Awarded + Pursuits
function buildMixChartSvg(secTotal, awdTotal, purTotal) {
  const W = 340, H = 265;
  const padL = 58, padR = 20, padT = 12, padB = 55;
  const cW = W - padL - padR;
  const cH = H - padT - padB;

  const maxVal = secTotal + awdTotal + purTotal || 1;
  const niceMax = pickNiceMax(maxVal);

  function yPos(v) { return padT + cH - Math.round((v / niceMax) * cH); }
  function bH(v) { return Math.round((v / niceMax) * cH); }

  const TICKS = 5;
  let grid = '', yLabels = '';
  for (let i = 0; i <= TICKS; i++) {
    const v = (niceMax / TICKS) * i;
    const y = yPos(v);
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E2E8F0" stroke-width="1"/>`;
    yLabels += `<text x="${padL - 4}" y="${y + 3}" text-anchor="end" font-size="7.5" fill="#94A3B8">${fmtMoneyShort(v)}</text>`;
  }

  const barW = Math.floor(cW * 0.55);
  const barX = Math.round(padL + (cW - barW) / 2);
  const secH = bH(secTotal);
  const awdH = bH(awdTotal);
  const purH = bH(purTotal);

  let bars = '';
  if (secH > 0) bars += `<rect x="${barX}" y="${yPos(secTotal)}" width="${barW}" height="${secH}" fill="#2563EB" rx="2"/>`;
  if (awdH > 0) bars += `<rect x="${barX}" y="${yPos(secTotal + awdTotal)}" width="${barW}" height="${awdH}" fill="#10B981" rx="2"/>`;
  if (purH > 0) bars += `<rect x="${barX}" y="${yPos(secTotal + awdTotal + purTotal)}" width="${barW}" height="${purH}" fill="#F59E0B" opacity="0.55" rx="2"/>`;

  const xLabel = `<text x="${Math.round(padL + cW / 2)}" y="${padT + cH + 13}" text-anchor="middle" font-size="7.5" fill="#64748B">2027 Full Year</text>`;

  const ly = padT + cH + 28;
  const legend = `
    <rect x="${padL}" y="${ly - 6}" width="8" height="8" fill="#2563EB" rx="1"/>
    <text x="${padL + 11}" y="${ly + 2}" font-size="7" fill="#475569">Secured Revenue</text>
    <rect x="${padL + 97}" y="${ly - 6}" width="8" height="8" fill="#10B981" rx="1"/>
    <text x="${padL + 108}" y="${ly + 2}" font-size="7" fill="#475569">Awarded</text>
    <rect x="${padL}" y="${ly + 11}" width="8" height="8" fill="#F59E0B" opacity="0.55" rx="1"/>
    <text x="${padL + 11}" y="${ly + 21}" font-size="7" fill="#475569">Weighted Pursuits</text>`;

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${grid}${yLabels}${bars}${xLabel}${legend}</svg>`;
}

// ── HTML template ────────────────────────────────────────────────────────────

function buildHtml(data, filters) {
  const { columns, secured, awarded, pursuits, secured_projects, awarded_projects, pursuit_projects } = data;
  const filterParts = [];
  if ((filters.departments || []).length) filterParts.push(`Dept: ${filters.departments.join(', ')}`);
  if ((filters.teamNames || []).length) filterParts.push(`Team: ${filters.teamNames.join(', ')}`);
  const deptLabel = filterParts.length ? filterParts.join('  ·  ') : 'All Departments / Teams';
  const genDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const sum = (obj) => columns.reduce((s, c) => s + (obj[c.key] || 0), 0);
  const secTotal = sum(secured);
  const awdTotal = sum(awarded);
  const purTotal = sum(pursuits);
  const combinedTotal = secTotal + awdTotal;

  const monthlyChartSvg = buildMonthlyChartSvg(data);
  const mixChartSvg = buildMixChartSvg(secTotal, awdTotal, purTotal);

  function summaryRow(label, byMonth, bg, color, bold = false) {
    const vals = columns.map(c => fmtMoney(byMonth[c.key] || 0));
    const total = fmtMoney(sum(byMonth));
    const fw = bold ? '700' : '500';
    return `<tr style="background:${bg}">
      <td style="padding:4px 8px;font-weight:${fw};color:${color};white-space:nowrap;border-bottom:1px solid #e2e8f0">${esc(label)}</td>
      ${vals.map(v => `<td style="padding:4px 6px;text-align:right;font-weight:${fw};color:${color};font-variant-numeric:tabular-nums;white-space:nowrap;border-bottom:1px solid #e2e8f0">${esc(v)}</td>`).join('')}
      <td style="padding:4px 6px;text-align:right;font-weight:700;color:${color};font-variant-numeric:tabular-nums;white-space:nowrap;border-bottom:1px solid #e2e8f0;border-left:2px solid #cbd5e1">${esc(total)}</td>
    </tr>`;
  }

  const summaryHdr = `<thead><tr style="background:#1E3A5F">
    <th style="padding:6px 8px;text-align:left;color:#fff;font-size:9px;white-space:nowrap;border-bottom:2px solid #0f172a">Revenue Category</th>
    ${columns.map(c => `<th style="padding:6px 4px;text-align:right;color:#fff;font-size:9px;white-space:nowrap;border-bottom:2px solid #0f172a">${esc(c.label)}</th>`).join('')}
    <th style="padding:6px 8px;text-align:right;color:#fff;font-size:9px;white-space:nowrap;border-bottom:2px solid #0f172a;border-left:2px solid #334155">2027 Total</th>
  </tr></thead>`;

  const summaryBody = `<tbody>
    ${summaryRow('Secured Revenue', secured, '#EFF6FF', '#1D4ED8')}
    ${summaryRow('Awarded', awarded, '#ECFDF5', '#065F46')}
    ${summaryRow('Total  (Secured + Awarded)', Object.fromEntries(columns.map(c => [c.key, (secured[c.key] || 0) + (awarded[c.key] || 0)])), '#1E293B', '#FFFFFF', true)}
    <tr><td colspan="${columns.length + 2}" style="height:6px;background:#f8fafc"></td></tr>
    ${summaryRow('Weighted Pursuits', pursuits, '#FFFBEB', '#92400E')}
  </tbody>`;

  function detailTable(title, headerCells, rows, accentColor) {
    if (!rows.length) return `<p style="color:#94a3b8;font-size:10px;font-style:italic">No ${title.toLowerCase()} in this period.</p>`;
    return `
      <h2 style="margin:0 0 8px 0;font-size:12px;color:${accentColor}">${esc(title)}</h2>
      <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;font-size:8.5px">
        <thead><tr style="background:${accentColor}">
          ${headerCells.map((h, i) => `<th style="padding:5px ${i < 3 ? '8px' : '5px'};text-align:${i < 3 ? 'left' : 'right'};color:#fff;white-space:nowrap;font-size:8px">${esc(h)}</th>`).join('')}
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      </div>`;
  }

  const secRows = secured_projects.map((p, idx) => {
    const vals = columns.map(c => fmtMoney(p.monthly[c.key] || 0));
    const bg = idx % 2 === 0 ? '#fff' : '#f8fafc';
    return `<tr style="background:${bg}">
      <td style="padding:3px 8px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(p.contract_number)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.description)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(p.project_manager_name)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;white-space:nowrap;text-align:center">${esc(p.department_code)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap">${esc(fmtMoney(p.backlog))}</td>
      <td style="padding:3px 4px;border-bottom:1px solid #f1f5f9;text-align:center">${p.pct_complete}%</td>
      ${vals.map(v => `<td style="padding:3px 4px;border-bottom:1px solid #f1f5f9;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap">${esc(v)}</td>`).join('')}
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap;border-left:1px solid #cbd5e1">${esc(fmtMoney(p.total))}</td>
    </tr>`;
  }).join('');

  const awdRows = awarded_projects.map((p, idx) => {
    const vals = columns.map(c => fmtMoney(p.monthly[c.key] || 0));
    const bg = idx % 2 === 0 ? '#fff' : '#f0fdf4';
    return `<tr style="background:${bg}">
      <td style="padding:3px 8px;border-bottom:1px solid #f1f5f9;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(p.client)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap">${esc(fmtMoney(p.estimated_value))}</td>
      ${vals.map(v => `<td style="padding:3px 4px;border-bottom:1px solid #f1f5f9;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap">${esc(v)}</td>`).join('')}
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap;border-left:1px solid #cbd5e1">${esc(fmtMoney(p.total))}</td>
    </tr>`;
  }).join('');

  const purRows = pursuit_projects.map((p, idx) => {
    const vals = columns.map(c => fmtMoney(p.monthly[c.key] || 0));
    const bg = idx % 2 === 0 ? '#fff' : '#fffbeb';
    return `<tr style="background:${bg}">
      <td style="padding:3px 8px;border-bottom:1px solid #f1f5f9;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(p.client)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:center">${esc(p.stage_name)}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:center">${p.probability_pct}%</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;white-space:nowrap">${esc(fmtMoney(p.estimated_value))}</td>
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap">${esc(fmtMoney(p.weighted_value))}</td>
      ${vals.map(v => `<td style="padding:3px 4px;border-bottom:1px solid #f1f5f9;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap">${esc(v)}</td>`).join('')}
      <td style="padding:3px 6px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600;white-space:nowrap;border-left:1px solid #cbd5e1">${esc(fmtMoney(p.total))}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  @page { size: A4 landscape; margin: 10mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Arial, sans-serif; font-size: 9px; color: #1e293b; margin: 0; }
  h1 { margin: 0 0 2px 0; font-size: 16px; color: #1e293b; }
  .subtitle { font-size: 9px; color: #64748b; margin-bottom: 10px; }
  .kpi-strip { display: flex; gap: 16px; margin-bottom: 12px; }
  .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 14px; }
  .kpi-label { font-size: 7.5px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
  .kpi-value { font-size: 13px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .section-break { page-break-before: always; padding-top: 4px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { padding: 0; }
</style>
</head>
<body>

<!-- ── Page 1: Summary ──────────────────────────────────────────────────── -->
<h1>2027 Budget Forecast</h1>
<div class="subtitle">January – December 2027 &nbsp;·&nbsp; Generated ${esc(genDate)} &nbsp;·&nbsp; ${esc(deptLabel)}</div>

<div class="kpi-strip">
  <div class="kpi">
    <div class="kpi-label">2027 Secured</div>
    <div class="kpi-value" style="color:#2563EB">${esc(fmtMoney(secTotal))}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">2027 Awarded</div>
    <div class="kpi-value" style="color:#10B981">${esc(fmtMoney(awdTotal))}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">Total (Secured + Awarded)</div>
    <div class="kpi-value" style="color:#1E293B">${esc(fmtMoney(combinedTotal))}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">Weighted Pursuits</div>
    <div class="kpi-value" style="color:#B45309">${esc(fmtMoney(purTotal))}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">Secured Projects</div>
    <div class="kpi-value" style="color:#475569">${secured_projects.length}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">Awarded Opps</div>
    <div class="kpi-value" style="color:#475569">${awarded_projects.length}</div>
  </div>
  <div class="kpi">
    <div class="kpi-label">Active Pursuits</div>
    <div class="kpi-value" style="color:#475569">${pursuit_projects.length}</div>
  </div>
</div>

<!-- Charts side by side -->
<div style="display:flex;gap:14px;margin-bottom:14px;align-items:flex-start">
  <div>
    <div style="font-size:8px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Revenue by Month — 2027</div>
    ${monthlyChartSvg}
    <div style="font-size:7px;color:#94a3b8;margin-top:2px">Secured and Awarded stacked. Pursuits are probability-weighted.</div>
  </div>
  <div>
    <div style="font-size:8px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">2027 Revenue Mix</div>
    ${mixChartSvg}
    <div style="font-size:7px;color:#94a3b8;margin-top:2px">Annual totals stacked.</div>
  </div>
</div>

<!-- Summary table -->
<table style="font-size:9px">
  ${summaryHdr}
  ${summaryBody}
</table>

<!-- ── Page 2: Secured ───────────────────────────────────────────────────── -->
<div class="section-break">
  ${detailTable(
    `Secured Revenue — Project Detail (${secured_projects.length} projects)`,
    ['Contract #', 'Description', 'Project Manager', 'Dept', 'Backlog', '%',
     ...columns.map(c => c.label), '2027 Total'],
    secRows,
    '#1E3A5F'
  )}
</div>

<!-- ── Page 3: Awarded ───────────────────────────────────────────────────── -->
<div class="section-break">
  ${detailTable(
    `Awarded Opportunities — Detail (${awarded_projects.length} opportunities)`,
    ['Opportunity', 'Client', 'Full Value',
     ...columns.map(c => c.label), '2027 Total'],
    awdRows,
    '#065F46'
  )}
</div>

<!-- ── Page 4: Pursuits ──────────────────────────────────────────────────── -->
<div class="section-break">
  ${detailTable(
    `Weighted Pursuits — Detail (${pursuit_projects.length} opportunities)`,
    ['Opportunity', 'Client', 'Stage', 'Prob%', 'Full Value', 'Weighted',
     ...columns.map(c => c.label), '2027 Total'],
    purRows,
    '#92400E'
  )}
</div>

</body>
</html>`;
}

// ── Entry point ───────────────────────────────────────────────────────────────

async function generateBudget2027PdfBuffer(data, filters = {}) {
  const html = buildHtml(data, filters);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const buffer = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: '10mm', bottom: '10mm', left: '12mm', right: '12mm' },
    });
    return buffer;
  } finally {
    await browser.close();
  }
}

module.exports = { generateBudget2027PdfBuffer };
