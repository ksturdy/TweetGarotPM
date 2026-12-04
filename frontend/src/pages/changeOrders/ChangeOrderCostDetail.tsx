import React from 'react';
import { LaborLine, MaterialLine, EquipmentLine } from '../../services/changeOrders';

const fmt = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export function adjHours(line: LaborLine, compositeLoss: number): number {
  const divisor = Math.max(1 - compositeLoss / 100, 0.4);
  return (Number(line.workers) * Number(line.base_hours)) / divisor;
}

export function laborLineTotal(line: LaborLine, compositeLoss: number): number {
  const adj = adjHours(line, compositeLoss);
  const raw = adj * Number(line.wage_rate);
  return raw * (1 + Number(line.fringe_pct) / 100 + Number(line.payroll_tax_pct) / 100 + Number(line.small_tools_pct) / 100);
}


const divider = (thick?: boolean) => (
  <div style={{ borderTop: `${thick ? 2 : 1}px solid ${thick ? '#002356' : '#e2e8f0'}`, margin: '0.4rem 0' }} />
);

const row = (label: string, value: number, indent?: boolean, bold?: boolean, big?: boolean, muted?: boolean) => (
  <div style={{
    display: 'flex', justifyContent: 'space-between',
    padding: '0.22rem 0',
    paddingLeft: indent ? '1.25rem' : 0,
    fontSize: big ? '1rem' : '0.85rem',
    fontWeight: bold ? 700 : 400,
    color: muted ? '#94a3b8' : bold ? '#1e293b' : '#374151',
  }}>
    <span style={{ color: muted ? '#94a3b8' : bold ? '#1e293b' : '#64748b' }}>{label}</span>
    <span>{fmt(value)}</span>
  </div>
);

// ── Per-labor-line detail block ───────────────────────────────────────────────
const LaborLineDetail: React.FC<{ line: LaborLine; compositeLoss: number; divisor: number }> = ({ line, compositeLoss: loss, divisor: div }) => {
  const workers = Number(line.workers);
  const baseHoursEach = Number(line.base_hours);
  const wageRate = Number(line.wage_rate);
  const baseHoursTotal = workers * baseHoursEach;
  const baseRawCost = baseHoursTotal * wageRate;
  const adj = adjHours(line, loss);
  const rawLabor = adj * wageRate;
  const addedCost = rawLabor - baseRawCost;
  const fringe = rawLabor * (Number(line.fringe_pct) / 100);
  const payroll = rawLabor * (Number(line.payroll_tax_pct) / 100);
  const tools = rawLabor * (Number(line.small_tools_pct) / 100);
  const lineTotal = laborLineTotal(line, loss);

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      {/* Line header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.3rem' }}>
        <span style={{ fontWeight: 700, color: '#002356', fontSize: '0.9rem' }}>{line.trade}</span>
        <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{fmt(lineTotal)}</span>
      </div>

      {/* Hours derivation — before/after comparison */}
      <div style={{ background: '#f8fafc', borderRadius: 6, padding: '0.6rem 0.75rem', marginBottom: '0.4rem', fontSize: '0.78rem', color: '#64748b' }}>
        {/* Base hours row */}
        <div>
          <span style={{ color: '#374151' }}>
            {workers} workers × {baseHoursEach.toFixed(1)}h = <strong style={{ color: '#002356' }}>{baseHoursTotal.toFixed(1)} base hours</strong>
          </span>
          <span style={{ marginLeft: '0.75rem', color: '#94a3b8' }}>
            @ {fmt(wageRate)}/hr = {fmt(baseRawCost)}
          </span>
        </div>

        {/* Productivity adjustment rows — only when loss is applied */}
        {loss > 0 && (
          <>
            <div style={{ borderTop: '1px dashed #cbd5e1', margin: '0.4rem 0', paddingTop: '0.4rem' }}>
              <span style={{ color: '#92400e', fontWeight: 600 }}>
                Productivity adjustment (÷ {div.toFixed(3)}):
              </span>
              <span style={{ marginLeft: '0.5rem', color: '#374151' }}>
                {baseHoursTotal.toFixed(1)}h → <strong style={{ color: '#002356' }}>{adj.toFixed(1)} adjusted hours</strong>
              </span>
              <span style={{ marginLeft: '0.75rem', color: '#94a3b8' }}>
                @ {fmt(wageRate)}/hr = {fmt(rawLabor)}
              </span>
            </div>
            <div style={{ color: '#c2410c', fontWeight: 700, fontSize: '0.75rem' }}>
              Added cost due to productivity loss: +{fmt(addedCost)}{' '}
              <span style={{ fontWeight: 400, color: '#9a3412' }}>
                (+{baseRawCost > 0 ? ((addedCost / baseRawCost) * 100).toFixed(1) : '0.0'}%)
              </span>
            </div>
          </>
        )}
      </div>

      {/* Cost components */}
      <div style={{ paddingLeft: '0.5rem' }}>
        {row(`Raw Labor (${adj.toFixed(1)}h × ${fmt(wageRate)}/hr)`, rawLabor, false, false)}
        {row(`+ Fringe Benefits (${line.fringe_pct}%)`, fringe, true, false, false, false)}
        {row(`+ Payroll Taxes (${line.payroll_tax_pct}%)`, payroll, true)}
        {row(`+ Small Tools (${line.small_tools_pct}%)`, tools, true)}
        <div style={{ borderTop: '1px dashed #cbd5e1', marginTop: '0.3rem', paddingTop: '0.3rem', display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '0.85rem' }}>
          <span style={{ color: '#002356' }}>{line.trade} Subtotal</span>
          <span>{fmt(lineTotal)}</span>
        </div>
      </div>
    </div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
interface Props {
  laborLines: LaborLine[];
  materialLines: MaterialLine[];
  equipmentLines: EquipmentLine[];
  compositeLoss: number;
  overheadPct: number;
  homeOfficePct: number;
  profitPct: number;
  bondPct: number;
}

const ChangeOrderCostDetail: React.FC<Props> = ({
  laborLines, materialLines, equipmentLines,
  compositeLoss, overheadPct, homeOfficePct, profitPct, bondPct,
}) => {
  const div = Math.max(1 - compositeLoss / 100, 0.4);

  const laborSub = laborLines.reduce((s, l) => s + laborLineTotal(l, compositeLoss), 0);
  const matSub = materialLines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_cost) * (1 + Number(l.markup_pct) / 100), 0);
  const equipSub = equipmentLines.reduce((s, l) => s + Number(l.days) * Number(l.daily_rate), 0);
  const direct = laborSub + matSub + equipSub;
  const jobOH = direct * (overheadPct / 100);
  const homeOH = direct * (homeOfficePct / 100);
  const beforeProfit = direct + jobOH + homeOH;
  const profit = beforeProfit * (profitPct / 100);
  const bond = (beforeProfit + profit) * (bondPct / 100);
  const total = beforeProfit + profit + bond;

  return (
    <div>
      {/* ── Labor ── */}
      {laborLines.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between' }}>
            <span>Labor Detail</span>
            <span style={{ color: '#002356' }}>{fmt(laborSub)}</span>
          </div>
          {laborLines.map(l => (
            <LaborLineDetail key={l.id} line={l} compositeLoss={compositeLoss} divisor={div} />
          ))}
          {laborLines.length > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '0.9rem', borderTop: '2px solid #e2e8f0', paddingTop: '0.4rem', marginTop: '-0.25rem' }}>
              <span>Labor Subtotal</span>
              <span style={{ color: '#002356' }}>{fmt(laborSub)}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Materials ── */}
      {materialLines.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
            <span>Materials</span>
            <span style={{ color: '#002356' }}>{fmt(matSub)}</span>
          </div>
          {materialLines.map(l => {
            const lineTotal = l.quantity * l.unit_cost * (1 + l.markup_pct / 100);
            return (
              <div key={l.id} style={{ marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: '0.85rem' }}>
                  <span>{l.description}</span>
                  <span>{fmt(lineTotal)}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', paddingLeft: '0.5rem' }}>
                  {l.quantity} × {fmt(l.unit_cost)} + {l.markup_pct}% markup
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Equipment ── */}
      {equipmentLines.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
            <span>Equipment</span>
            <span style={{ color: '#002356' }}>{fmt(equipSub)}</span>
          </div>
          {equipmentLines.map(l => {
            const lineTotal = l.days * l.daily_rate;
            return (
              <div key={l.id} style={{ marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: '0.85rem' }}>
                  <span>{l.description}</span>
                  <span>{fmt(lineTotal)}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', paddingLeft: '0.5rem' }}>
                  {l.days} days × {fmt(l.daily_rate)}/day
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Cost build-up chain ── */}
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
        <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: '0.75rem' }}>Cost Build-Up</div>
        {row('Labor', laborSub)}
        {row('Materials', matSub)}
        {row('Equipment', equipSub)}
        {divider()}
        {row('Direct Cost', direct, false, true)}
        {row(`Job Site Overhead (${overheadPct}%)`, jobOH)}
        {row(`Home Office Overhead (${homeOfficePct}%)`, homeOH)}
        {divider()}
        {row('Before Profit', beforeProfit, false, true)}
        {row(`Profit (${profitPct}%)`, profit)}
        {row(`Bond (${bondPct}%)`, bond)}
        {divider(true)}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.1rem', paddingTop: '0.4rem', color: '#002356' }}>
          <span>Total Change Order Amount</span>
          <span>{fmt(total)}</span>
        </div>
      </div>
    </div>
  );
};

export default ChangeOrderCostDetail;
