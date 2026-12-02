import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import ChangeOrderCostDetail from './ChangeOrderCostDetail';
import {
  changeOrdersApi,
  ChangeOrder,
  ProductivityFactor,
  LaborLine,
  MaterialLine,
  EquipmentLine,
} from '../../services/changeOrders';
import '../../styles/SalesPipeline.css';

// ── Helpers ───────────────────────────────────────────────────────────────────
const uid = () => Math.random().toString(36).slice(2, 10);

const fmt = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

// ── Titan guidance card ───────────────────────────────────────────────────────
const TitanCard: React.FC<{ question: string; hint?: string }> = ({ question, hint }) => (
  <div style={{
    background: 'linear-gradient(135deg, #002356 0%, #003580 100%)',
    borderRadius: 12,
    padding: '1.25rem 1.5rem',
    marginBottom: '1.5rem',
    display: 'flex',
    gap: '1rem',
    alignItems: 'flex-start',
  }}>
    <div style={{
      width: 40, height: 40, borderRadius: '50%',
      background: 'linear-gradient(135deg, #f97316, #ea580c)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 900, color: 'white', fontSize: '1rem', flexShrink: 0,
    }}>T</div>
    <div>
      <div style={{ color: '#93c5fd', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>
        Titan
      </div>
      <div style={{ color: 'white', fontSize: '1rem', fontWeight: 600, lineHeight: 1.5 }}>{question}</div>
      {hint && <div style={{ color: '#93c5fd', fontSize: '0.8rem', marginTop: 6, lineHeight: 1.5 }}>{hint}</div>}
    </div>
  </div>
);

// ── Progress bar ──────────────────────────────────────────────────────────────
const STEP_LABELS = ['Cause', 'Productivity', 'Labor', 'Materials', 'Overhead', 'Review'];

const ProgressBar: React.FC<{
  step: number;
  maxReached: number;
  onStepClick: (n: number) => void;
}> = ({ step, maxReached, onStepClick }) => (
  <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '0.875rem 2rem' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, maxWidth: 700, margin: '0 auto' }}>
      {STEP_LABELS.map((label, i) => {
        const num = i + 1;
        const done = num < step;
        const active = step === num;
        const visited = num <= maxReached;
        const clickable = visited && !active;
        return (
          <React.Fragment key={label}>
            <div
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: clickable ? 'pointer' : 'default' }}
              onClick={() => clickable && onStepClick(num)}
              title={clickable ? `Go to ${label}` : undefined}
            >
              <div style={{
                width: 30, height: 30, borderRadius: '50%',
                background: done ? '#16a34a' : active ? '#002356' : visited ? '#94a3b8' : '#e2e8f0',
                color: done || active || visited ? 'white' : '#94a3b8',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.8rem', fontWeight: 700, flexShrink: 0,
                transition: 'background 0.15s',
              }}>
                {done ? '✓' : num}
              </div>
              <div style={{
                fontSize: '0.65rem', marginTop: 3, whiteSpace: 'nowrap',
                color: active ? '#002356' : done ? '#16a34a' : '#94a3b8',
                fontWeight: active || done ? 700 : 400,
              }}>
                {label}
              </div>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div style={{ flex: 1, height: 2, background: done ? '#16a34a' : '#e2e8f0', margin: '0 4px', marginBottom: 18 }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  </div>
);

// ── Productivity Factors ──────────────────────────────────────────────────────
interface FactorDef {
  key: string;
  label: string;
  description: string;
  ranges: { minor: [number, number]; moderate: [number, number]; major: [number, number] };
}

const PRODUCTIVITY_FACTORS: FactorDef[] = [
  { key: 'stacking', label: 'Stacking of Trades', description: 'Multiple trades working in the same area simultaneously, causing congestion and interference.', ranges: { minor: [1, 5], moderate: [6, 12], major: [13, 20] } },
  { key: 'overtime', label: 'Overtime (Extended Shifts)', description: 'Extended work shifts beyond normal hours lead to fatigue and reduced output per hour.', ranges: { minor: [5, 10], moderate: [11, 20], major: [21, 35] } },
  { key: 'morale', label: 'Morale & Attitude', description: 'Reduced morale caused by disruptions, management issues, or adverse conditions.', ranges: { minor: [1, 5], moderate: [6, 10], major: [11, 15] } },
  { key: 'fatigue', label: 'Fatigue', description: 'Cumulative physical and mental exhaustion reducing worker effectiveness.', ranges: { minor: [2, 8], moderate: [9, 15], major: [16, 25] } },
  { key: 'ripple', label: 'Ripple / Impact Effect', description: 'The downstream effect on adjacent or dependent work caused by the change.', ranges: { minor: [5, 10], moderate: [11, 20], major: [21, 30] } },
  { key: 'learning', label: 'Learning Curve', description: 'Time required to become familiar with new or changed work methods and materials.', ranges: { minor: [1, 5], moderate: [6, 10], major: [11, 15] } },
  { key: 'errors', label: 'Errors & Omissions', description: 'Rework and additional coordination required due to drawing or specification errors.', ranges: { minor: [2, 5], moderate: [6, 15], major: [16, 25] } },
  { key: 'reassignment', label: 'Reassignment of Manpower', description: 'Pulling workers from planned tasks to respond to change order work disrupts workflow.', ranges: { minor: [2, 5], moderate: [6, 10], major: [11, 15] } },
  { key: 'crew_size', label: 'Crew Size Inefficiency', description: 'Non-optimal crew sizes for the available work area or scope reduce productivity.', ranges: { minor: [2, 5], moderate: [6, 10], major: [11, 15] } },
  { key: 'added_ops', label: 'Added Operations', description: 'More tasks or steps than originally planned for the same work area or system.', ranges: { minor: [1, 5], moderate: [6, 10], major: [11, 15] } },
  { key: 'supervision', label: 'Dilution of Supervision', description: 'Supervisors spread across too many crews or work areas reduce effectiveness of oversight.', ranges: { minor: [2, 5], moderate: [6, 12], major: [13, 20] } },
  { key: 'logistics', label: 'Logistics', description: 'Delays or inefficiencies in material delivery, tool availability, or staging areas.', ranges: { minor: [1, 3], moderate: [4, 8], major: [9, 15] } },
  { key: 'beneficial_occ', label: 'Beneficial Occupancy', description: 'Owner occupies portions of the building before construction is complete, restricting work.', ranges: { minor: [2, 5], moderate: [6, 15], major: [16, 30] } },
  { key: 'joint_occ', label: 'Joint Occupancy', description: 'Sharing workspace with the owner or other parties during construction.', ranges: { minor: [2, 5], moderate: [6, 15], major: [16, 30] } },
  { key: 'weather', label: 'Weather', description: 'Temperature extremes, precipitation, or other weather conditions affecting outdoor or unconditioned work.', ranges: { minor: [1, 5], moderate: [6, 15], major: [16, 25] } },
  { key: 'suspended', label: 'Suspended / Stop-Start Work', description: 'Work stoppages and restarts break momentum and require re-mobilization each time.', ranges: { minor: [3, 10], moderate: [11, 20], major: [21, 30] } },
];

const midpoint = (range: [number, number]) => Math.round((range[0] + range[1]) / 2);

// ── Table cell styles ─────────────────────────────────────────────────────────
const cellInput: React.CSSProperties = {
  padding: '0.3rem 0.4rem', fontSize: '0.8rem',
  border: '1px solid #d1d5db', borderRadius: 4, width: '100%', boxSizing: 'border-box',
};
const thStyle: React.CSSProperties = {
  padding: '0.4rem 0.5rem', fontSize: '0.7rem', fontWeight: 700,
  color: '#64748b', textAlign: 'left', textTransform: 'uppercase', letterSpacing: 0.4,
  background: '#f8fafc', borderBottom: '1px solid #e2e8f0',
};
const tdStyle: React.CSSProperties = { padding: '0.3rem 0.3rem', verticalAlign: 'middle' };

// ── Cost summary box ──────────────────────────────────────────────────────────
interface CostSummaryProps {
  laborSubtotal: number;
  materialSubtotal: number;
  equipmentSubtotal: number;
  overheadPct: number;
  homeOfficePct: number;
  profitPct: number;
  bondPct: number;
}

const CostSummary: React.FC<CostSummaryProps> = ({
  laborSubtotal, materialSubtotal, equipmentSubtotal,
  overheadPct, homeOfficePct, profitPct, bondPct,
}) => {
  const direct = laborSubtotal + materialSubtotal + equipmentSubtotal;
  const jobOH = direct * (overheadPct / 100);
  const homeOH = direct * (homeOfficePct / 100);
  const beforeProfit = direct + jobOH + homeOH;
  const profit = beforeProfit * (profitPct / 100);
  const bond = (beforeProfit + profit) * (bondPct / 100);
  const total = beforeProfit + profit + bond;

  const row = (label: string, val: number, bold?: boolean, big?: boolean) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', borderBottom: '1px solid #f1f5f9', fontWeight: bold ? 700 : 400, fontSize: big ? '1.1rem' : '0.85rem' }}>
      <span style={{ color: bold ? '#1e293b' : '#64748b' }}>{label}</span>
      <span style={{ color: big ? '#002356' : bold ? '#1e293b' : '#374151' }}>{fmt(val)}</span>
    </div>
  );

  return (
    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: '0.75rem' }}>Cost Summary</div>
      {row('Labor', laborSubtotal)}
      {row('Materials', materialSubtotal)}
      {row('Equipment', equipmentSubtotal)}
      {row('Direct Cost', direct, true)}
      {row(`Job Overhead (${overheadPct}%)`, jobOH)}
      {row(`Home Office (${homeOfficePct}%)`, homeOH)}
      {row('Before Profit', beforeProfit, true)}
      {row(`Profit (${profitPct}%)`, profit)}
      {row(`Bond (${bondPct}%)`, bond)}
      <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '2px solid #002356', display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.15rem' }}>
        <span style={{ color: '#002356' }}>Total CO Amount</span>
        <span style={{ color: '#002356' }}>{fmt(total)}</span>
      </div>
    </div>
  );
};

// ── Compute labor line total ──────────────────────────────────────────────────
function laborLineTotal(line: LaborLine, compositeLoss: number): number {
  const divisor = Math.max(1 - compositeLoss / 100, 0.4);
  const adjHours = (line.workers * line.base_hours) / divisor;
  const rawLabor = adjHours * line.wage_rate;
  return rawLabor * (1 + (line.fringe_pct / 100) + (line.payroll_tax_pct / 100) + (line.small_tools_pct / 100));
}

function adjHours(line: LaborLine, compositeLoss: number): number {
  const divisor = Math.max(1 - compositeLoss / 100, 0.4);
  return (line.workers * line.base_hours) / divisor;
}

function computeAllTotals(
  laborLines: LaborLine[],
  materialLines: MaterialLine[],
  equipmentLines: EquipmentLine[],
  compositeLoss: number,
  overheadPct: number,
  homeOfficePct: number,
  profitPct: number,
  bondPct: number,
) {
  const laborSub = laborLines.reduce((s, l) => s + laborLineTotal(l, compositeLoss), 0);
  const matSub = materialLines.reduce((s, l) => s + l.quantity * l.unit_cost * (1 + l.markup_pct / 100), 0);
  const equipSub = equipmentLines.reduce((s, l) => s + l.days * l.daily_rate, 0);
  const direct = laborSub + matSub + equipSub;
  const jobOH = direct * (overheadPct / 100);
  const homeOH = direct * (homeOfficePct / 100);
  const beforeProfit = direct + jobOH + homeOH;
  const profit = beforeProfit * (profitPct / 100);
  const bond = (beforeProfit + profit) * (bondPct / 100);
  return { laborSub, matSub, equipSub, total: beforeProfit + profit + bond };
}

// ── Main wizard ───────────────────────────────────────────────────────────────
const CHANGE_CAUSES = [
  'Owner-Requested Change',
  'Design Error / Omission',
  'Unforeseen Site Conditions',
  'Code / Regulatory Change',
  'Value Engineering',
  'Directed Acceleration',
  'Constructive Acceleration',
  'Differing Site Conditions',
  'Owner-Furnished Equipment Issue',
  'Other',
];

const TRADES = ['Pipefitter', 'Sheet Metal', 'Plumber', 'BIM', 'Engineering', 'Laborer', 'Foreman', 'Other'];

const ChangeOrderWizard: React.FC = () => {
  const { projectId, id } = useParams<{ projectId: string; id?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEdit = !!id;

  const [step, setStep] = useState(1);
  const [maxReached, setMaxReached] = useState(1);
  const [saving, setSaving] = useState(false);
  const [coId, setCoId] = useState<number | null>(isEdit ? Number(id) : null);
  const [expandedFactor, setExpandedFactor] = useState<string | null>(null);

  // ── Step 1 state ─────────────────────────────────────
  const [title, setTitle] = useState('');
  const [changeCause, setChangeCause] = useState('');
  const [description, setDescription] = useState('');
  const [causeReference, setCauseReference] = useState('');
  const [daysAdded, setDaysAdded] = useState('0');

  // ── Step 2 state ─────────────────────────────────────
  const [factors, setFactors] = useState<Record<string, { impact: 'none' | 'minor' | 'moderate' | 'major'; pct: number }>>(() =>
    Object.fromEntries(PRODUCTIVITY_FACTORS.map(f => [f.key, { impact: 'none', pct: 0 }]))
  );

  // ── Step 3 state ─────────────────────────────────────
  const [laborLines, setLaborLines] = useState<LaborLine[]>([]);

  // ── Step 4 state ─────────────────────────────────────
  const [materialLines, setMaterialLines] = useState<MaterialLine[]>([]);
  const [equipmentLines, setEquipmentLines] = useState<EquipmentLine[]>([]);

  // ── Step 5 state ─────────────────────────────────────
  const [overheadPct, setOverheadPct] = useState(15);
  const [homeOfficePct, setHomeOfficePct] = useState(5);
  const [profitPct, setProfitPct] = useState(10);
  const [bondPct, setBondPct] = useState(1.5);

  // ── Load existing CO for edit mode ───────────────────
  const { data: existingCO } = useQuery({
    queryKey: ['changeOrder', id],
    queryFn: () => changeOrdersApi.getById(Number(id)).then(r => r.data),
    enabled: isEdit,
  });

  useEffect(() => {
    if (!existingCO) return;
    setTitle(existingCO.title || '');
    setChangeCause(existingCO.change_cause || '');
    setDescription(existingCO.description || '');
    setCauseReference(existingCO.cause_reference || '');
    setDaysAdded(String(existingCO.days_added || 0));

    if (Array.isArray(existingCO.productivity_factors) && existingCO.productivity_factors.length) {
      const factorMap: typeof factors = { ...Object.fromEntries(PRODUCTIVITY_FACTORS.map(f => [f.key, { impact: 'none' as const, pct: 0 }])) };
      for (const pf of existingCO.productivity_factors) {
        if (factorMap[pf.factor] !== undefined) {
          factorMap[pf.factor] = { impact: pf.impact as any, pct: pf.pct };
        }
      }
      setFactors(factorMap);
    }

    if (Array.isArray(existingCO.labor_lines) && existingCO.labor_lines.length) {
      setLaborLines(existingCO.labor_lines);
    }
    if (Array.isArray(existingCO.material_lines) && existingCO.material_lines.length) {
      setMaterialLines(existingCO.material_lines);
    }
    if (Array.isArray(existingCO.equipment_lines) && existingCO.equipment_lines.length) {
      setEquipmentLines(existingCO.equipment_lines);
    }

    setOverheadPct(existingCO.overhead_pct ?? 15);
    setHomeOfficePct(existingCO.home_office_overhead_pct ?? 5);
    setProfitPct(existingCO.profit_pct ?? 10);
    setBondPct(existingCO.bond_pct ?? 1.5);
  }, [existingCO]);

  // ── Computed values ───────────────────────────────────
  const compositeLoss = Math.min(
    60,
    Object.values(factors).reduce((s, f) => s + (f.impact !== 'none' ? f.pct : 0), 0)
  );

  const { laborSub, matSub, equipSub, total } = computeAllTotals(
    laborLines, materialLines, equipmentLines,
    compositeLoss, overheadPct, homeOfficePct, profitPct, bondPct
  );

  // ── Save helpers ──────────────────────────────────────
  const buildProductivityFactors = useCallback((): ProductivityFactor[] =>
    PRODUCTIVITY_FACTORS
      .filter(f => factors[f.key].impact !== 'none')
      .map(f => ({ factor: f.key, impact: factors[f.key].impact, pct: factors[f.key].pct })),
    [factors]
  );

  const createMutation = useMutation({
    mutationFn: (data: Partial<ChangeOrder>) =>
      changeOrdersApi.create({ ...data, project_id: Number(projectId) }),
    onSuccess: (res) => setCoId(res.data.id),
  });

  const saveStepMutation = useMutation({
    mutationFn: ({ id: cid, data }: { id: number; data: Partial<ChangeOrder> }) =>
      changeOrdersApi.saveWizardStep(cid, data),
  });

  const getStepPayload = useCallback((targetStep: number): Partial<ChangeOrder> => {
    const pf = buildProductivityFactors();
    if (targetStep <= 1) {
      return { title, change_cause: changeCause || null, description, cause_reference: causeReference || null, days_added: parseInt(daysAdded) || 0 };
    }
    if (targetStep <= 2) {
      return { productivity_factors: pf, composite_loss_pct: compositeLoss };
    }
    if (targetStep <= 3) {
      return { labor_lines: laborLines };
    }
    if (targetStep <= 4) {
      return { material_lines: materialLines, equipment_lines: equipmentLines };
    }
    return { overhead_pct: overheadPct, home_office_overhead_pct: homeOfficePct, profit_pct: profitPct, bond_pct: bondPct };
  }, [title, changeCause, description, causeReference, daysAdded, buildProductivityFactors, compositeLoss, laborLines, materialLines, equipmentLines, overheadPct, homeOfficePct, profitPct, bondPct]);

  const saveCurrentStep = useCallback(async (currentStep: number): Promise<number | null> => {
    setSaving(true);
    try {
      if (!coId) {
        // Create the CO on first step
        const res = await changeOrdersApi.create({
          project_id: Number(projectId),
          title: title || 'Draft Change Order',
          description: description || 'In progress',
          change_cause: changeCause || null,
          cause_reference: causeReference || null,
          days_added: parseInt(daysAdded) || 0,
        });
        setCoId(res.data.id);
        return res.data.id;
      }
      await changeOrdersApi.saveWizardStep(coId, getStepPayload(currentStep));
      return coId;
    } finally {
      setSaving(false);
    }
  }, [coId, projectId, title, description, changeCause, causeReference, daysAdded, getStepPayload]);

  const goNext = async () => {
    if (step === 1 && !title.trim()) return;
    if (step === 1 && !description.trim()) return;
    const savedId = await saveCurrentStep(step);
    if (!savedId) return;
    const next = step + 1;
    setStep(next);
    setMaxReached(m => Math.max(m, next));
  };

  const goPrev = () => setStep(s => Math.max(1, s - 1));

  const handleStepClick = (n: number) => setStep(n);

  const finalize = async (submitForApproval: boolean) => {
    const savedId = await saveCurrentStep(step);
    if (!savedId) return;
    // Save all remaining fields
    await changeOrdersApi.saveWizardStep(savedId, {
      title, change_cause: changeCause || null, description,
      cause_reference: causeReference || null, days_added: parseInt(daysAdded) || 0,
      productivity_factors: buildProductivityFactors(), composite_loss_pct: compositeLoss,
      labor_lines: laborLines, material_lines: materialLines, equipment_lines: equipmentLines,
      overhead_pct: overheadPct, home_office_overhead_pct: homeOfficePct,
      profit_pct: profitPct, bond_pct: bondPct,
    });
    if (submitForApproval) {
      await changeOrdersApi.submit(savedId);
    }
    queryClient.invalidateQueries({ queryKey: ['changeOrders', projectId] });
    navigate(`/projects/${projectId}/change-orders/${savedId}`);
  };

  // ── Step 2 factor helpers ─────────────────────────────
  const setFactorImpact = (key: string, impact: 'none' | 'minor' | 'moderate' | 'major') => {
    const def = PRODUCTIVITY_FACTORS.find(f => f.key === key)!;
    const range = impact === 'none' ? ([0, 0] as [number, number]) : def.ranges[impact];
    setFactors(prev => ({ ...prev, [key]: { impact, pct: impact === 'none' ? 0 : midpoint(range) } }));
  };

  const setFactorPct = (key: string, pct: number) => {
    setFactors(prev => ({ ...prev, [key]: { ...prev[key], pct } }));
  };

  // ── Render ────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc' }}>
      {/* Page header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '1rem 2rem' }}>
        <Link to={`/projects/${projectId}/change-orders`} style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem' }}>
          ← Back to Change Orders
        </Link>
        <h1 style={{ margin: '0.25rem 0 0', fontSize: '1.5rem', fontWeight: 700, color: '#002356' }}>
          {isEdit ? 'Edit Change Order' : 'New Change Order'}
        </h1>
        <div style={{ color: '#6b7280', fontSize: '0.875rem' }}>Change Order Cost Methodology</div>
      </div>

      <ProgressBar step={step} maxReached={maxReached} onStepClick={handleStepClick} />

      <div style={{ maxWidth: 900, margin: '2rem auto', padding: '0 1.5rem' }}>
        {/* ── Step 1: Cause Identification ── */}
        {step === 1 && (
          <div>
            <TitanCard
              question="What is causing this change?"
              hint="Identifying the correct cause category is the foundation of a defensible change order. Be specific about the triggering event."
            />
            <div className="card">
              <h3 style={{ marginTop: 0, marginBottom: '1.25rem', color: '#002356' }}>Change Identification</h3>

              <div className="form-group">
                <label className="form-label">Title <span style={{ color: '#dc2626' }}>*</span></label>
                <input
                  type="text" className="form-input" value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Brief title for this change order"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Change Cause Category</label>
                <select className="form-input" value={changeCause} onChange={e => setChangeCause(e.target.value)}>
                  <option value="">Select a cause...</option>
                  {CHANGE_CAUSES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Detailed Description <span style={{ color: '#dc2626' }}>*</span></label>
                <textarea
                  className="form-input" rows={5} value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Describe the change in detail — what work is being added, modified, or removed?"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Supporting References</label>
                  <input
                    type="text" className="form-input" value={causeReference}
                    onChange={e => setCauseReference(e.target.value)}
                    placeholder="RFI #, Drawing #, Spec section..."
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Schedule Impact (days)</label>
                  <input
                    type="number" className="form-input" value={daysAdded}
                    onChange={e => setDaysAdded(e.target.value)}
                    placeholder="0"
                  />
                  <span style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: 4, display: 'block' }}>Use negative for schedule reduction</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Step 2: Productivity Factors ── */}
        {step === 2 && (
          <div>
            <TitanCard
              question="Do any productivity factors apply to this change?"
              hint="There are 16 recognized factors that reduce labor productivity on change order work. If none apply, skip to Step 3. Selecting them here automatically adjusts your labor hours."
            />
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h3 style={{ margin: 0, color: '#002356' }}>Labor Productivity Impact Factors</h3>
                <div style={{
                  background: compositeLoss > 0 ? '#fef3c7' : '#f0fdf4',
                  border: `1px solid ${compositeLoss > 0 ? '#f59e0b' : '#86efac'}`,
                  borderRadius: 8, padding: '0.4rem 0.75rem', fontSize: '0.85rem', fontWeight: 700,
                  color: compositeLoss > 30 ? '#dc2626' : compositeLoss > 0 ? '#92400e' : '#166534',
                }}>
                  Composite Loss: {compositeLoss.toFixed(1)}%
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...thStyle, width: '30%' }}>Factor</th>
                    <th style={{ ...thStyle, width: '35%' }}>Impact Level</th>
                    <th style={{ ...thStyle, width: '15%' }}>Range</th>
                    <th style={{ ...thStyle, width: '15%' }}>% Applied</th>
                    <th style={{ ...thStyle, width: '5%' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {PRODUCTIVITY_FACTORS.map(def => {
                    const f = factors[def.key];
                    const range = f.impact !== 'none' ? def.ranges[f.impact] : null;
                    return (
                      <React.Fragment key={def.key}>
                        <tr style={{ background: f.impact !== 'none' ? '#fffbeb' : 'white' }}>
                          <td style={{ ...tdStyle, paddingLeft: '0.5rem', fontWeight: f.impact !== 'none' ? 600 : 400, fontSize: '0.85rem' }}>
                            {def.label}
                          </td>
                          <td style={tdStyle}>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              {(['none', 'minor', 'moderate', 'major'] as const).map(level => (
                                <button
                                  key={level}
                                  type="button"
                                  onClick={() => setFactorImpact(def.key, level)}
                                  style={{
                                    padding: '0.2rem 0.5rem', fontSize: '0.7rem', borderRadius: 4, border: '1px solid',
                                    cursor: 'pointer', fontWeight: f.impact === level ? 700 : 400,
                                    background: f.impact === level
                                      ? (level === 'none' ? '#6b7280' : level === 'minor' ? '#3b82f6' : level === 'moderate' ? '#f59e0b' : '#ef4444')
                                      : 'white',
                                    color: f.impact === level ? 'white' : '#6b7280',
                                    borderColor: f.impact === level
                                      ? (level === 'none' ? '#6b7280' : level === 'minor' ? '#3b82f6' : level === 'moderate' ? '#f59e0b' : '#ef4444')
                                      : '#d1d5db',
                                  }}
                                >
                                  {level.charAt(0).toUpperCase() + level.slice(1)}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td style={{ ...tdStyle, fontSize: '0.75rem', color: '#6b7280' }}>
                            {range ? `${range[0]}–${range[1]}%` : '—'}
                          </td>
                          <td style={tdStyle}>
                            {f.impact !== 'none' && (
                              <input
                                type="number" min={range?.[0]} max={range?.[1]} step={0.5}
                                value={f.pct}
                                onChange={e => setFactorPct(def.key, parseFloat(e.target.value) || 0)}
                                style={{ ...cellInput, width: 60 }}
                              />
                            )}
                          </td>
                          <td style={tdStyle}>
                            <button
                              type="button"
                              onClick={() => setExpandedFactor(expandedFactor === def.key ? null : def.key)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '1rem', padding: '0.1rem 0.3rem' }}
                              title="See description"
                            >
                              ℹ
                            </button>
                          </td>
                        </tr>
                        {expandedFactor === def.key && (
                          <tr>
                            <td colSpan={5} style={{ background: '#f0f9ff', padding: '0.5rem 1rem', fontSize: '0.8rem', color: '#0369a1', borderBottom: '1px solid #bae6fd' }}>
                              <strong>{def.label}:</strong> {def.description}
                              <br />
                              <span style={{ color: '#64748b' }}>
                                Minor: {def.ranges.minor[0]}–{def.ranges.minor[1]}% · Moderate: {def.ranges.moderate[0]}–{def.ranges.moderate[1]}% · Major: {def.ranges.major[0]}–{def.ranges.major[1]}%
                              </span>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>

              {compositeLoss > 0 && (
                <div style={{ marginTop: '1rem', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#92400e' }}>
                  <strong>Composite Productivity Loss: {compositeLoss.toFixed(1)}%</strong>
                  {' — '}Base labor hours will be divided by {(1 - compositeLoss / 100).toFixed(3)} to calculate adjusted (billable) hours.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Step 3: Labor Cost Buildup ── */}
        {step === 3 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', alignItems: 'start' }}>
            <div>
              <TitanCard
                question="Enter each trade performing this change order work."
                hint={compositeLoss > 0
                  ? `You identified a ${compositeLoss.toFixed(1)}% productivity loss. Base hours are automatically adjusted upward to account for it.`
                  : 'No productivity factors were applied. Adjusted hours will equal base hours.'}
              />
              <div className="card">
                <h3 style={{ marginTop: 0, marginBottom: '1rem', color: '#002356' }}>Labor Cost Buildup</h3>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>Trade</th>
                        <th style={thStyle}># Workers</th>
                        <th style={thStyle}>Base Hrs</th>
                        <th style={{ ...thStyle, color: '#002356' }}>Adj Hrs</th>
                        <th style={thStyle}>Wage $/hr</th>
                        <th style={thStyle}>Fringe %</th>
                        <th style={thStyle}>Payroll %</th>
                        <th style={thStyle}>Tools %</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>Line Total</th>
                        <th style={thStyle}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {laborLines.map((line, idx) => {
                        const adj = adjHours(line, compositeLoss);
                        const total = laborLineTotal(line, compositeLoss);
                        return (
                          <tr key={line.id} style={{ background: idx % 2 === 0 ? 'white' : '#f8fafc' }}>
                            <td style={tdStyle}>
                              <select
                                value={line.trade}
                                onChange={e => setLaborLines(prev => prev.map(l => l.id === line.id ? { ...l, trade: e.target.value } : l))}
                                style={cellInput}
                              >
                                {TRADES.map(t => <option key={t}>{t}</option>)}
                              </select>
                            </td>
                            {(['workers', 'base_hours'] as const).map(field => (
                              <td key={field} style={tdStyle}>
                                <input
                                  type="number" min={0} style={{ ...cellInput, width: 65 }}
                                  value={line[field]}
                                  onChange={e => setLaborLines(prev => prev.map(l => l.id === line.id ? { ...l, [field]: parseFloat(e.target.value) || 0 } : l))}
                                />
                              </td>
                            ))}
                            <td style={{ ...tdStyle, fontWeight: 600, color: '#002356', fontSize: '0.8rem', textAlign: 'center', minWidth: 60 }}>
                              {adj.toFixed(1)}
                            </td>
                            {(['wage_rate', 'fringe_pct', 'payroll_tax_pct', 'small_tools_pct'] as const).map(field => (
                              <td key={field} style={tdStyle}>
                                <input
                                  type="number" min={0} style={{ ...cellInput, width: field === 'wage_rate' ? 70 : 55 }}
                                  value={line[field]}
                                  onChange={e => setLaborLines(prev => prev.map(l => l.id === line.id ? { ...l, [field]: parseFloat(e.target.value) || 0 } : l))}
                                />
                              </td>
                            ))}
                            <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                              {fmt(total)}
                            </td>
                            <td style={tdStyle}>
                              <button
                                type="button"
                                onClick={() => setLaborLines(prev => prev.filter(l => l.id !== line.id))}
                                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem', padding: '0.1rem 0.3rem' }}
                              >×</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  onClick={() => setLaborLines(prev => [...prev, {
                    id: uid(), trade: 'Pipefitter', workers: 1, base_hours: 8,
                    wage_rate: 65, fringe_pct: 45, payroll_tax_pct: 15, small_tools_pct: 3,
                  }])}
                  className="btn btn-secondary"
                  style={{ marginTop: '0.75rem', fontSize: '0.85rem' }}
                >
                  + Add Labor Line
                </button>
                <div style={{ marginTop: '0.75rem', textAlign: 'right', fontWeight: 700, color: '#002356', fontSize: '1rem' }}>
                  Labor Subtotal: {fmt(laborSub)}
                </div>
              </div>
            </div>
            <div style={{ position: 'sticky', top: '1rem' }}>
              <CostSummary laborSubtotal={laborSub} materialSubtotal={matSub} equipmentSubtotal={equipSub} overheadPct={overheadPct} homeOfficePct={homeOfficePct} profitPct={profitPct} bondPct={bondPct} />
            </div>
          </div>
        )}

        {/* ── Step 4: Materials & Equipment ── */}
        {step === 4 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', alignItems: 'start' }}>
            <div>
              <TitanCard
                question="What materials and equipment are needed for this change?"
                hint="Enter direct material costs with applicable markup. For equipment, use published rental guide rates or vendor quotes."
              />

              {/* Materials */}
              <div className="card" style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ marginTop: 0, marginBottom: '1rem', color: '#002356' }}>Materials</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Description</th>
                      <th style={thStyle}>Qty</th>
                      <th style={thStyle}>Unit Cost</th>
                      <th style={thStyle}>Markup %</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Line Total</th>
                      <th style={thStyle}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {materialLines.map((line, idx) => {
                      const lineTotal = line.quantity * line.unit_cost * (1 + line.markup_pct / 100);
                      return (
                        <tr key={line.id} style={{ background: idx % 2 === 0 ? 'white' : '#f8fafc' }}>
                          <td style={tdStyle}>
                            <input type="text" style={cellInput} value={line.description}
                              onChange={e => setMaterialLines(prev => prev.map(l => l.id === line.id ? { ...l, description: e.target.value } : l))}
                              placeholder="Description" />
                          </td>
                          {(['quantity', 'unit_cost', 'markup_pct'] as const).map(field => (
                            <td key={field} style={tdStyle}>
                              <input type="number" min={0} style={{ ...cellInput, width: 70 }}
                                value={line[field]}
                                onChange={e => setMaterialLines(prev => prev.map(l => l.id === line.id ? { ...l, [field]: parseFloat(e.target.value) || 0 } : l))} />
                            </td>
                          ))}
                          <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{fmt(lineTotal)}</td>
                          <td style={tdStyle}>
                            <button type="button" onClick={() => setMaterialLines(prev => prev.filter(l => l.id !== line.id))}
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem' }}>×</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <button type="button"
                  onClick={() => setMaterialLines(prev => [...prev, { id: uid(), description: '', quantity: 1, unit_cost: 0, markup_pct: 15 }])}
                  className="btn btn-secondary" style={{ marginTop: '0.75rem', fontSize: '0.85rem' }}>
                  + Add Material
                </button>
                <div style={{ marginTop: '0.75rem', textAlign: 'right', fontWeight: 700, color: '#002356' }}>
                  Material Subtotal: {fmt(matSub)}
                </div>
              </div>

              {/* Equipment */}
              <div className="card">
                <h3 style={{ marginTop: 0, marginBottom: '1rem', color: '#002356' }}>Equipment</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Description</th>
                      <th style={thStyle}>Days</th>
                      <th style={thStyle}>Daily Rate</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Line Total</th>
                      <th style={thStyle}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {equipmentLines.map((line, idx) => {
                      const lineTotal = line.days * line.daily_rate;
                      return (
                        <tr key={line.id} style={{ background: idx % 2 === 0 ? 'white' : '#f8fafc' }}>
                          <td style={tdStyle}>
                            <input type="text" style={cellInput} value={line.description}
                              onChange={e => setEquipmentLines(prev => prev.map(l => l.id === line.id ? { ...l, description: e.target.value } : l))}
                              placeholder="Equipment description" />
                          </td>
                          {(['days', 'daily_rate'] as const).map(field => (
                            <td key={field} style={tdStyle}>
                              <input type="number" min={0} style={{ ...cellInput, width: 80 }}
                                value={line[field]}
                                onChange={e => setEquipmentLines(prev => prev.map(l => l.id === line.id ? { ...l, [field]: parseFloat(e.target.value) || 0 } : l))} />
                            </td>
                          ))}
                          <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{fmt(lineTotal)}</td>
                          <td style={tdStyle}>
                            <button type="button" onClick={() => setEquipmentLines(prev => prev.filter(l => l.id !== line.id))}
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem' }}>×</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <button type="button"
                  onClick={() => setEquipmentLines(prev => [...prev, { id: uid(), description: '', days: 1, daily_rate: 0 }])}
                  className="btn btn-secondary" style={{ marginTop: '0.75rem', fontSize: '0.85rem' }}>
                  + Add Equipment
                </button>
                <div style={{ marginTop: '0.75rem', textAlign: 'right', fontWeight: 700, color: '#002356' }}>
                  Equipment Subtotal: {fmt(equipSub)}
                </div>
              </div>
            </div>
            <div style={{ position: 'sticky', top: '1rem' }}>
              <CostSummary laborSubtotal={laborSub} materialSubtotal={matSub} equipmentSubtotal={equipSub} overheadPct={overheadPct} homeOfficePct={homeOfficePct} profitPct={profitPct} bondPct={bondPct} />
            </div>
          </div>
        )}

        {/* ── Step 5: Overhead & Profit ── */}
        {step === 5 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', alignItems: 'start' }}>
            <div>
              <TitanCard
                question="Apply overhead and profit to finalize your cost."
                hint="These percentages are applied to the total direct cost (labor + materials + equipment). Adjust to match your contract requirements."
              />
              <div className="card">
                <h3 style={{ marginTop: 0, marginBottom: '1.25rem', color: '#002356' }}>Overhead, Profit & Bond</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  {[
                    { label: 'Job Site Overhead %', value: overheadPct, setter: setOverheadPct, hint: 'Field supervision, temp utilities, project-specific costs' },
                    { label: 'Home Office Overhead %', value: homeOfficePct, setter: setHomeOfficePct, hint: 'Corporate / G&A allocated to this project' },
                    { label: 'Profit %', value: profitPct, setter: setProfitPct, hint: 'Applied to total cost including overhead' },
                    { label: 'Bond %', value: bondPct, setter: setBondPct, hint: 'Performance and payment bond premium' },
                  ].map(({ label, value, setter, hint: h }) => (
                    <div className="form-group" key={label}>
                      <label className="form-label">{label}</label>
                      <input
                        type="number" min={0} max={100} step={0.5}
                        className="form-input" value={value}
                        onChange={e => setter(parseFloat(e.target.value) || 0)}
                      />
                      <span style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: 4, display: 'block' }}>{h}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ position: 'sticky', top: '1rem' }}>
              <CostSummary laborSubtotal={laborSub} materialSubtotal={matSub} equipmentSubtotal={equipSub} overheadPct={overheadPct} homeOfficePct={homeOfficePct} profitPct={profitPct} bondPct={bondPct} />
            </div>
          </div>
        )}

        {/* ── Step 6: Review & Submit ── */}
        {step === 6 && (
          <div>
            <TitanCard
              question="Review your change order before submitting."
              hint="Verify all costs and details are correct. Save as Draft to continue editing, or Submit for Approval when ready."
            />

            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ marginTop: 0, color: '#002356' }}>Change Summary</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ background: '#f8fafc', borderRadius: 8, padding: '1rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Total Amount</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#002356' }}>{fmt(total)}</div>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: 8, padding: '1rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Schedule Impact</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: parseInt(daysAdded) > 0 ? '#dc2626' : '#16a34a' }}>
                    {parseInt(daysAdded) > 0 ? '+' : ''}{daysAdded} days
                  </div>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: 8, padding: '1rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Productivity Loss</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: compositeLoss > 20 ? '#dc2626' : compositeLoss > 0 ? '#f59e0b' : '#16a34a' }}>
                    {compositeLoss.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Title</div>
                  <div style={{ fontWeight: 600 }}>{title}</div>
                  {changeCause && <div style={{ marginTop: 4, color: '#6b7280', fontSize: '0.875rem' }}>{changeCause}</div>}
                </div>
                {causeReference && (
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>References</div>
                    <div>{causeReference}</div>
                  </div>
                )}
              </div>

              {description && (
                <div style={{ marginTop: '1rem' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Description</div>
                  <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.875rem' }}>{description}</div>
                </div>
              )}
            </div>

            {buildProductivityFactors().length > 0 && (
              <div className="card" style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ marginTop: 0, color: '#002356' }}>Productivity Factors Applied</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {buildProductivityFactors().map(pf => {
                    const def = PRODUCTIVITY_FACTORS.find(f => f.key === pf.factor);
                    return (
                      <span key={pf.factor} style={{
                        background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 20,
                        padding: '0.25rem 0.75rem', fontSize: '0.8rem', fontWeight: 600, color: '#92400e',
                      }}>
                        {def?.label}: {pf.pct}%
                      </span>
                    );
                  })}
                </div>
                <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: '#6b7280' }}>
                  Composite loss: <strong>{compositeLoss.toFixed(1)}%</strong> — base hours divided by {(1 - compositeLoss / 100).toFixed(3)}
                </div>
              </div>
            )}

            <div className="card">
              <h3 style={{ marginTop: 0, marginBottom: '1.25rem', color: '#002356' }}>Cost Breakdown</h3>
              <ChangeOrderCostDetail
                laborLines={laborLines}
                materialLines={materialLines}
                equipmentLines={equipmentLines}
                compositeLoss={compositeLoss}
                overheadPct={overheadPct}
                homeOfficePct={homeOfficePct}
                profitPct={profitPct}
                bondPct={bondPct}
              />
            </div>
          </div>
        )}

        {/* ── Navigation buttons ── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.5rem', padding: '1rem 0' }}>
          <button type="button" className="btn btn-secondary" onClick={goPrev} disabled={step === 1 || saving}>
            ← Previous
          </button>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            {step < 6 && (
              <button type="button" className="btn btn-primary" onClick={goNext} disabled={saving || (step === 1 && (!title.trim() || !description.trim()))}>
                {saving ? 'Saving...' : 'Next →'}
              </button>
            )}
            {step === 6 && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => finalize(false)} disabled={saving}>
                  {saving ? 'Saving...' : 'Save as Draft'}
                </button>
                <button type="button" className="btn btn-primary" onClick={() => finalize(true)} disabled={saving}>
                  {saving ? 'Submitting...' : 'Submit for Approval'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChangeOrderWizard;
