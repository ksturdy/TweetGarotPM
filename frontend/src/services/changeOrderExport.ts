import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { ChangeOrder, LaborLine, MaterialLine, EquipmentLine } from './changeOrders';

const fmtCurrency = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

const fmtNum = (n: number, dec = 1) => n.toLocaleString('en-US', { maximumFractionDigits: dec });

function adjHours(line: LaborLine, loss: number): number {
  return (Number(line.workers) * Number(line.base_hours)) / Math.max(1 - loss / 100, 0.4);
}

function laborLineTotal(line: LaborLine, loss: number): number {
  const adj = adjHours(line, loss);
  const raw = adj * Number(line.wage_rate);
  return raw * (1 + Number(line.fringe_pct) / 100 + Number(line.payroll_tax_pct) / 100 + Number(line.small_tools_pct) / 100);
}

function computeSummary(co: ChangeOrder) {
  const loss = Number(co.composite_loss_pct ?? 0);
  const laborLines = co.labor_lines || [];
  const materialLines = co.material_lines || [];
  const equipmentLines = co.equipment_lines || [];
  const laborSub = laborLines.reduce((s, l) => s + laborLineTotal(l, loss), 0);
  const matSub = materialLines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_cost) * (1 + Number(l.markup_pct) / 100), 0);
  const equipSub = equipmentLines.reduce((s, l) => s + Number(l.days) * Number(l.daily_rate), 0);
  const direct = laborSub + matSub + equipSub;
  const overheadPct = Number(co.overhead_pct ?? 15);
  const homeOfficePct = Number(co.home_office_overhead_pct ?? 5);
  const profitPct = Number(co.profit_pct ?? 10);
  const bondPct = Number(co.bond_pct ?? 1.5);
  const jobOH = direct * (overheadPct / 100);
  const homeOH = direct * (homeOfficePct / 100);
  const beforeProfit = direct + jobOH + homeOH;
  const profit = beforeProfit * (profitPct / 100);
  const bond = (beforeProfit + profit) * (bondPct / 100);
  return { laborSub, matSub, equipSub, direct, jobOH, homeOH, beforeProfit, profit, bond, total: beforeProfit + profit + bond, loss, overheadPct, homeOfficePct, profitPct, bondPct };
}

// ── PDF Export ────────────────────────────────────────────────────────────────
export function exportChangeOrderPdf(co: ChangeOrder) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const s = computeSummary(co);
  const loss = s.loss;
  const div = Math.max(1 - loss / 100, 0.4);

  let y = 15;

  // Header band
  doc.setFillColor(0, 35, 86);
  doc.rect(0, 0, 216, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('CHANGE ORDER', 15, 10);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`CO-${co.number}  |  ${co.project_name || ''}`, 15, 17);
  doc.setTextColor(0, 0, 0);
  y = 28;

  // Title & cause
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(co.title, 15, y);
  y += 6;
  if (co.change_cause) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(100, 100, 100);
    doc.text(co.change_cause, 15, y);
    doc.setTextColor(0, 0, 0);
    y += 6;
  }

  // Description
  if (co.description) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(co.description, 180);
    doc.text(lines, 15, y);
    y += lines.length * 4.5 + 4;
  }

  // Key metrics table
  autoTable(doc, {
    startY: y,
    head: [['Total Amount', 'Schedule Impact', 'Productivity Loss', 'References']],
    body: [[
      fmtCurrency(co.amount || 0),
      `${(co.days_added || 0) > 0 ? '+' : ''}${co.days_added || 0} days`,
      loss > 0 ? `${loss.toFixed(1)}%` : 'None',
      co.cause_reference || '—',
    ]],
    headStyles: { fillColor: [0, 35, 86], fontSize: 9 },
    bodyStyles: { fontSize: 10, fontStyle: 'bold' },
    margin: { left: 15, right: 15 },
    tableWidth: 'auto',
  });
  y = (doc as any).lastAutoTable.finalY + 6;

  // Productivity factors
  if ((co.productivity_factors || []).length > 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Productivity Factors (${loss.toFixed(1)}% composite loss — divisor: ${div.toFixed(3)})`, 15, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Factor', 'Impact', '% Applied']],
      body: (co.productivity_factors || []).map(pf => [pf.factor.replace(/_/g, ' '), pf.impact, `${pf.pct}%`]),
      headStyles: { fillColor: [146, 64, 14], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 15, right: 15 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Labor detail
  if ((co.labor_lines || []).length > 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Labor — ${fmtCurrency(s.laborSub)}`, 15, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Trade', 'Workers', 'Base Hrs', 'Adj Hrs', 'Wage/hr', 'Raw Labor', 'Fringe', 'Payroll Tax', 'Small Tools', 'Line Total']],
      body: (co.labor_lines || []).map(l => {
        const adj = adjHours(l, loss);
        const raw = adj * l.wage_rate;
        return [
          l.trade,
          l.workers,
          `${fmtNum(l.base_hours)}h`,
          `${fmtNum(adj)}h`,
          fmtCurrency(l.wage_rate),
          fmtCurrency(raw),
          `${fmtCurrency(raw * l.fringe_pct / 100)} (${l.fringe_pct}%)`,
          `${fmtCurrency(raw * l.payroll_tax_pct / 100)} (${l.payroll_tax_pct}%)`,
          `${fmtCurrency(raw * l.small_tools_pct / 100)} (${l.small_tools_pct}%)`,
          fmtCurrency(laborLineTotal(l, loss)),
        ];
      }),
      headStyles: { fillColor: [30, 41, 59], fontSize: 7 },
      bodyStyles: { fontSize: 7.5 },
      margin: { left: 15, right: 15 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Materials
  if ((co.material_lines || []).length > 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Materials — ${fmtCurrency(s.matSub)}`, 15, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Description', 'Quantity', 'Unit Cost', 'Markup', 'Line Total']],
      body: (co.material_lines || []).map(l => [
        l.description, l.quantity, fmtCurrency(l.unit_cost), `${l.markup_pct}%`,
        fmtCurrency(l.quantity * l.unit_cost * (1 + l.markup_pct / 100)),
      ]),
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 15, right: 15 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Equipment
  if ((co.equipment_lines || []).length > 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Equipment — ${fmtCurrency(s.equipSub)}`, 15, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Description', 'Days', 'Daily Rate', 'Line Total']],
      body: (co.equipment_lines || []).map(l => [
        l.description, l.days, fmtCurrency(l.daily_rate), fmtCurrency(l.days * l.daily_rate),
      ]),
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 15, right: 15 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Cost build-up summary
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Cost Build-Up', 15, y);
  y += 4;
  autoTable(doc, {
    startY: y,
    body: [
      ['Labor', fmtCurrency(s.laborSub)],
      ['Materials', fmtCurrency(s.matSub)],
      ['Equipment', fmtCurrency(s.equipSub)],
      [{ content: 'Direct Cost', styles: { fontStyle: 'bold' } }, { content: fmtCurrency(s.direct), styles: { fontStyle: 'bold' } }],
      [`Job Site Overhead (${s.overheadPct}%)`, fmtCurrency(s.jobOH)],
      [`Home Office Overhead (${s.homeOfficePct}%)`, fmtCurrency(s.homeOH)],
      [{ content: 'Before Profit', styles: { fontStyle: 'bold' } }, { content: fmtCurrency(s.beforeProfit), styles: { fontStyle: 'bold' } }],
      [`Profit (${s.profitPct}%)`, fmtCurrency(s.profit)],
      [`Bond (${s.bondPct}%)`, fmtCurrency(s.bond)],
      [
        { content: 'TOTAL CHANGE ORDER AMOUNT', styles: { fontStyle: 'bold', fillColor: [0, 35, 86], textColor: [255, 255, 255] } },
        { content: fmtCurrency(s.total), styles: { fontStyle: 'bold', fillColor: [0, 35, 86], textColor: [255, 255, 255] } },
      ],
    ],
    bodyStyles: { fontSize: 9 },
    columnStyles: { 1: { halign: 'right' } },
    margin: { left: 80, right: 15 },
    tableWidth: 120,
  });

  doc.save(`CO-${co.number}-${co.title.replace(/[^a-z0-9]/gi, '_')}.pdf`);
}

// ── Excel Export ──────────────────────────────────────────────────────────────
export function exportChangeOrderExcel(co: ChangeOrder) {
  const s = computeSummary(co);
  const loss = s.loss;
  const div = Math.max(1 - loss / 100, 0.4);
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryData = [
    ['CHANGE ORDER SUMMARY'],
    [],
    ['CO Number', `CO-${co.number}`],
    ['Title', co.title],
    ['Project', co.project_name || ''],
    ['Cause', co.change_cause || ''],
    ['References', co.cause_reference || ''],
    ['Description', co.description || ''],
    ['Schedule Impact (days)', co.days_added || 0],
    ['Productivity Loss', loss > 0 ? `${loss.toFixed(1)}%` : 'None'],
    ['Status', co.status],
    [],
    ['COST SUMMARY'],
    ['Labor Subtotal', s.laborSub],
    ['Material Subtotal', s.matSub],
    ['Equipment Subtotal', s.equipSub],
    ['Direct Cost', s.direct],
    [`Job Site Overhead (${s.overheadPct}%)`, s.jobOH],
    [`Home Office Overhead (${s.homeOfficePct}%)`, s.homeOH],
    ['Before Profit', s.beforeProfit],
    [`Profit (${s.profitPct}%)`, s.profit],
    [`Bond (${s.bondPct}%)`, s.bond],
    ['TOTAL CHANGE ORDER AMOUNT', s.total],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(summaryData);
  ws1['!cols'] = [{ wch: 32 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary');

  // Sheet 2: Labor Detail
  if ((co.labor_lines || []).length > 0) {
    const laborData = [
      ['Trade', 'Workers', 'Base Hours', 'Adj Hours', 'Wage Rate', 'Raw Labor', `Fringe (%)`, `Fringe ($)`, `Payroll Tax (%)`, `Payroll Tax ($)`, `Small Tools (%)`, `Small Tools ($)`, 'Line Total'],
    ];
    if (loss > 0) {
      laborData.unshift([`Productivity Loss: ${loss.toFixed(1)}%  |  Hours divisor: ${div.toFixed(4)}`] as any);
    }
    for (const l of co.labor_lines || []) {
      const adj = adjHours(l, loss);
      const raw = adj * l.wage_rate;
      laborData.push([
        l.trade, l.workers, l.base_hours, +adj.toFixed(2),
        l.wage_rate, +raw.toFixed(2),
        `${l.fringe_pct}%`, +(raw * l.fringe_pct / 100).toFixed(2),
        `${l.payroll_tax_pct}%`, +(raw * l.payroll_tax_pct / 100).toFixed(2),
        `${l.small_tools_pct}%`, +(raw * l.small_tools_pct / 100).toFixed(2),
        +laborLineTotal(l, loss).toFixed(2),
      ] as any);
    }
    laborData.push(['', '', '', '', '', '', '', '', '', '', '', 'LABOR SUBTOTAL', +s.laborSub.toFixed(2)] as any);
    const ws2 = XLSX.utils.aoa_to_sheet(laborData);
    ws2['!cols'] = Array(13).fill({ wch: 14 });
    (ws2['!cols'] as any)[0] = { wch: 18 };
    XLSX.utils.book_append_sheet(wb, ws2, 'Labor Detail');
  }

  // Sheet 3: Materials
  if ((co.material_lines || []).length > 0) {
    const matData = [
      ['Description', 'Quantity', 'Unit Cost', 'Markup %', 'Line Total'],
      ...(co.material_lines || []).map(l => [
        l.description, l.quantity, l.unit_cost, `${l.markup_pct}%`,
        +(l.quantity * l.unit_cost * (1 + l.markup_pct / 100)).toFixed(2),
      ]),
      ['', '', '', 'MATERIAL SUBTOTAL', +s.matSub.toFixed(2)],
    ];
    const ws3 = XLSX.utils.aoa_to_sheet(matData);
    ws3['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Materials');
  }

  // Sheet 4: Equipment
  if ((co.equipment_lines || []).length > 0) {
    const equipData = [
      ['Description', 'Days', 'Daily Rate', 'Line Total'],
      ...(co.equipment_lines || []).map(l => [
        l.description, l.days, l.daily_rate, +(l.days * l.daily_rate).toFixed(2),
      ]),
      ['', '', 'EQUIPMENT SUBTOTAL', +s.equipSub.toFixed(2)],
    ];
    const ws4 = XLSX.utils.aoa_to_sheet(equipData);
    ws4['!cols'] = [{ wch: 30 }, { wch: 8 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Equipment');
  }

  // Sheet 5: Productivity Factors
  if ((co.productivity_factors || []).length > 0) {
    const pfData = [
      [`Composite Productivity Loss: ${loss.toFixed(1)}%  |  Hours divisor: ${div.toFixed(4)}`],
      [],
      ['Factor', 'Impact Level', '% Applied'],
      ...(co.productivity_factors || []).map(pf => [pf.factor.replace(/_/g, ' '), pf.impact, `${pf.pct}%`]),
    ];
    const ws5 = XLSX.utils.aoa_to_sheet(pfData);
    ws5['!cols'] = [{ wch: 32 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws5, 'Productivity Factors');
  }

  XLSX.writeFile(wb, `CO-${co.number}-${co.title.replace(/[^a-z0-9]/gi, '_')}.xlsx`);
}

// ── Word Export (HTML → .doc) ─────────────────────────────────────────────────
export function exportChangeOrderWord(co: ChangeOrder) {
  const s = computeSummary(co);
  const loss = s.loss;
  const div = Math.max(1 - loss / 100, 0.4);

  const labRows = (co.labor_lines || []).map(l => {
    const adj = adjHours(l, loss);
    const raw = adj * l.wage_rate;
    const fringe = raw * l.fringe_pct / 100;
    const payroll = raw * l.payroll_tax_pct / 100;
    const tools = raw * l.small_tools_pct / 100;
    const lineTotal = laborLineTotal(l, loss);
    return `
      <tr>
        <td>${l.trade}</td>
        <td>${l.workers}</td>
        <td>${fmtNum(l.base_hours)}h</td>
        <td><b>${fmtNum(adj)}h</b></td>
        <td>${fmtCurrency(l.wage_rate)}</td>
        <td>${fmtCurrency(raw)}</td>
        <td>${fmtCurrency(fringe)} (${l.fringe_pct}%)</td>
        <td>${fmtCurrency(payroll)} (${l.payroll_tax_pct}%)</td>
        <td>${fmtCurrency(tools)} (${l.small_tools_pct}%)</td>
        <td><b>${fmtCurrency(lineTotal)}</b></td>
      </tr>`;
  }).join('');

  const matRows = (co.material_lines || []).map(l =>
    `<tr><td>${l.description}</td><td>${l.quantity}</td><td>${fmtCurrency(l.unit_cost)}</td><td>${l.markup_pct}%</td><td><b>${fmtCurrency(l.quantity * l.unit_cost * (1 + l.markup_pct / 100))}</b></td></tr>`
  ).join('');

  const equipRows = (co.equipment_lines || []).map(l =>
    `<tr><td>${l.description}</td><td>${l.days}</td><td>${fmtCurrency(l.daily_rate)}</td><td><b>${fmtCurrency(l.days * l.daily_rate)}</b></td></tr>`
  ).join('');

  const pfRows = (co.productivity_factors || []).map(pf =>
    `<tr><td>${pf.factor.replace(/_/g, ' ')}</td><td>${pf.impact}</td><td>${pf.pct}%</td></tr>`
  ).join('');

  const html = `
<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head><meta charset='utf-8'><title>CO-${co.number}</title>
<style>
  body { font-family: Calibri, sans-serif; font-size: 10pt; margin: 1in; }
  h1 { color: #002356; font-size: 16pt; margin-bottom: 4pt; }
  h2 { color: #002356; font-size: 12pt; border-bottom: 1pt solid #002356; padding-bottom: 2pt; margin-top: 14pt; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 10pt; }
  th { background: #002356; color: white; padding: 4pt 6pt; font-size: 9pt; text-align: left; }
  td { padding: 3pt 6pt; border-bottom: 0.5pt solid #e2e8f0; font-size: 9pt; }
  .total-row td { background: #002356; color: white; font-weight: bold; font-size: 11pt; }
  .subtotal-row td { background: #f1f5f9; font-weight: bold; }
  .meta { color: #64748b; font-size: 9pt; }
  .amount { font-size: 18pt; font-weight: bold; color: #002356; }
</style>
</head><body>
<h1>Change Order CO-${co.number}</h1>
<p class="meta">${co.project_name || ''} &nbsp;|&nbsp; ${co.change_cause || ''} &nbsp;|&nbsp; ${co.status}</p>
<table style="width:auto; margin-bottom:10pt;">
  <tr><td style="font-weight:bold; width:120pt;">Title</td><td>${co.title}</td></tr>
  <tr><td style="font-weight:bold;">Description</td><td>${co.description || ''}</td></tr>
  ${co.cause_reference ? `<tr><td style="font-weight:bold;">References</td><td>${co.cause_reference}</td></tr>` : ''}
  <tr><td style="font-weight:bold;">Schedule Impact</td><td>${(co.days_added || 0) > 0 ? '+' : ''}${co.days_added || 0} days</td></tr>
  <tr><td style="font-weight:bold;">Total Amount</td><td class="amount">${fmtCurrency(co.amount || 0)}</td></tr>
</table>

${loss > 0 ? `
<h2>Productivity Factors (${loss.toFixed(1)}% composite loss)</h2>
<p class="meta">Base hours are divided by ${div.toFixed(4)} to compute adjusted (billable) hours.</p>
<table>
  <tr><th>Factor</th><th>Impact</th><th>% Applied</th></tr>
  ${pfRows}
</table>` : ''}

${(co.labor_lines || []).length > 0 ? `
<h2>Labor — ${fmtCurrency(s.laborSub)}</h2>
<table>
  <tr><th>Trade</th><th>Workers</th><th>Base Hrs</th><th>Adj Hrs</th><th>Wage/hr</th><th>Raw Labor</th><th>Fringe</th><th>Payroll Tax</th><th>Small Tools</th><th>Line Total</th></tr>
  ${labRows}
  <tr class="subtotal-row"><td colspan="9">Labor Subtotal</td><td>${fmtCurrency(s.laborSub)}</td></tr>
</table>` : ''}

${(co.material_lines || []).length > 0 ? `
<h2>Materials — ${fmtCurrency(s.matSub)}</h2>
<table>
  <tr><th>Description</th><th>Qty</th><th>Unit Cost</th><th>Markup</th><th>Line Total</th></tr>
  ${matRows}
  <tr class="subtotal-row"><td colspan="4">Material Subtotal</td><td>${fmtCurrency(s.matSub)}</td></tr>
</table>` : ''}

${(co.equipment_lines || []).length > 0 ? `
<h2>Equipment — ${fmtCurrency(s.equipSub)}</h2>
<table>
  <tr><th>Description</th><th>Days</th><th>Daily Rate</th><th>Line Total</th></tr>
  ${equipRows}
  <tr class="subtotal-row"><td colspan="3">Equipment Subtotal</td><td>${fmtCurrency(s.equipSub)}</td></tr>
</table>` : ''}

<h2>Cost Build-Up</h2>
<table style="width:50%; margin-left:50%;">
  <tr><td>Labor</td><td style="text-align:right;">${fmtCurrency(s.laborSub)}</td></tr>
  <tr><td>Materials</td><td style="text-align:right;">${fmtCurrency(s.matSub)}</td></tr>
  <tr><td>Equipment</td><td style="text-align:right;">${fmtCurrency(s.equipSub)}</td></tr>
  <tr class="subtotal-row"><td>Direct Cost</td><td style="text-align:right;">${fmtCurrency(s.direct)}</td></tr>
  <tr><td>Job Site Overhead (${s.overheadPct}%)</td><td style="text-align:right;">${fmtCurrency(s.jobOH)}</td></tr>
  <tr><td>Home Office Overhead (${s.homeOfficePct}%)</td><td style="text-align:right;">${fmtCurrency(s.homeOH)}</td></tr>
  <tr class="subtotal-row"><td>Before Profit</td><td style="text-align:right;">${fmtCurrency(s.beforeProfit)}</td></tr>
  <tr><td>Profit (${s.profitPct}%)</td><td style="text-align:right;">${fmtCurrency(s.profit)}</td></tr>
  <tr><td>Bond (${s.bondPct}%)</td><td style="text-align:right;">${fmtCurrency(s.bond)}</td></tr>
  <tr class="total-row"><td>TOTAL CHANGE ORDER AMOUNT</td><td style="text-align:right;">${fmtCurrency(s.total)}</td></tr>
</table>
</body></html>`;

  const blob = new Blob([html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CO-${co.number}-${co.title.replace(/[^a-z0-9]/gi, '_')}.doc`;
  a.click();
  URL.revokeObjectURL(url);
}
