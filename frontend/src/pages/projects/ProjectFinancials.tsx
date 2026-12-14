// @refresh reset
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { vistaDataService, VPContract, PhaseCodeCostSummary, LaborTradeSummary } from '../../services/vistaData';
import { projectsApi } from '../../services/projects';
import { projectSnapshotsApi } from '../../services/projectSnapshots';
import { projectionNotesApi } from '../../services/projectionNotes';
import { scheduleSegmentsService, ScheduleSegment } from '../../services/scheduleSegments';
import { format, addMonths, differenceInMonths, parseISO, startOfMonth } from 'date-fns';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import ProjectionNotesDrawer from '../../components/projects/ProjectionNotesDrawer';
import ContractProjectionStrip from '../../components/projects/ContractProjectionStrip';
import { itemCommentsApi } from '../../services/itemComments';
import ItemCommentFlyout from '../../components/common/ItemCommentFlyout';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import { getContourMultipliers, type ContourType } from '../../utils/contours';

const fmt = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '-';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(num);
};

const fmtPct = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '-';
  return `${(num * 100).toFixed(1)}%`;
};

const fmtPctRaw = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '-';
  return `${(num * 100).toFixed(2)}%`;
};

const fmtNum = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '-';
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(num);
};

const fmtRate = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '-';
  return `$${num.toFixed(2)}`;
};

const calcPctComplete = (earned: number | string | null | undefined, projected: number | string | null | undefined): string => {
  if (earned === null || earned === undefined || projected === null || projected === undefined) return '-';
  const earnedNum = typeof earned === 'string' ? parseFloat(earned) : earned;
  const projectedNum = typeof projected === 'string' ? parseFloat(projected) : projected;
  if (isNaN(earnedNum) || isNaN(projectedNum) || projectedNum === 0) return '-';
  return `${((earnedNum / projectedNum) * 100).toFixed(2)}%`;
};

const getProjectedColor = (projected: number | string | null | undefined, estimate: number | string | null | undefined): string | undefined => {
  if (projected === null || projected === undefined || estimate === null || estimate === undefined) return undefined;
  const projNum = typeof projected === 'string' ? parseFloat(projected) : projected;
  const estNum = typeof estimate === 'string' ? parseFloat(estimate) : estimate;
  if (isNaN(projNum) || isNaN(estNum) || estNum === 0) return undefined;
  const ratio = projNum / estNum;
  if (ratio < 0.95) return '#10b981';
  if (ratio <= 1.05) return '#f59e0b';
  return '#ef4444';
};

const getCashFlowColor = (cashFlow: number | string | null | undefined): string | undefined => {
  if (cashFlow === null || cashFlow === undefined) return undefined;
  const num = typeof cashFlow === 'string' ? parseFloat(cashFlow) : cashFlow;
  if (isNaN(num) || num === 0) return undefined;
  return num > 0 ? '#10b981' : '#ef4444';
};

const getVarianceColor = (variance: number): string | undefined => {
  if (variance === 0) return undefined;
  return variance > 0 ? '#10b981' : '#ef4444';
};

const getGrossProfitColor = (actual: number | string | null | undefined, estimate: number | string | null | undefined): string | undefined => {
  if (actual === null || actual === undefined || estimate === null || estimate === undefined) return undefined;
  const actualNum = typeof actual === 'string' ? parseFloat(actual) : actual;
  const estNum = typeof estimate === 'string' ? parseFloat(estimate) : estimate;
  if (isNaN(actualNum) || isNaN(estNum) || estNum === 0) return undefined;
  if (actualNum < 0) return '#ef4444';
  const ratio = actualNum / estNum;
  if (ratio >= 0.95) return '#10b981';
  if (ratio >= 0.75) return '#f59e0b';
  return '#ef4444';
};

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return isNaN(n) ? 0 : n;
};

// Shared table cell styles
const thStyle: React.CSSProperties = {
  textAlign: 'right', padding: '0.35rem 0.5rem', fontSize: '0.7rem', fontWeight: 600,
  color: '#475569', whiteSpace: 'nowrap', borderBottom: '2px solid #e2e8f0',
};
const tdStyle: React.CSSProperties = {
  textAlign: 'right', padding: '0.4rem 0.5rem', fontSize: '0.8rem',
  borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap',
};
const tfStyle: React.CSSProperties = {
  textAlign: 'right', padding: '0.4rem 0.5rem', fontSize: '0.8rem', fontWeight: 700,
  borderTop: '2px solid #e2e8f0', whiteSpace: 'nowrap',
};

// Summary box row component
const SRow: React.FC<{ label: string; value: string; highlight?: boolean; valueColor?: string; italic?: boolean }> = ({ label, value, highlight, valueColor, italic }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0', borderBottom: '1px solid #f1f5f9' }}>
    <span style={{ color: italic ? '#94a3b8' : '#64748b', fontSize: '0.78rem', fontStyle: italic ? 'italic' : 'normal' }}>{label}</span>
    <span style={{
      fontWeight: highlight ? 700 : 400, fontSize: '0.8rem',
      color: valueColor || (highlight ? '#1e293b' : '#334155'),
      fontVariantNumeric: 'tabular-nums',
    }}>{value}</span>
  </div>
);

// ── Labor Forecast helpers ────────────────────────────────────────────────────

const laborAutoContour = (pct: number): ContourType => {
  if (pct < 15) return 'scurve';
  if (pct < 40) return 'bell';
  if (pct < 70) return 'back';
  if (pct < 90) return 'rampdown';
  return 'flat';
};

const LABOR_DURATION_RULES = [
  { min: 0, max: 500000, months: 3 }, { min: 500000, max: 2000000, months: 6 },
  { min: 2000000, max: 5000000, months: 8 }, { min: 5000000, max: 10000000, months: 12 },
  { min: 10000000, max: Infinity, months: 24 },
];
const laborDuration = (val: number) => LABOR_DURATION_RULES.find(r => val >= r.min && val < r.max)?.months ?? 6;

const dateToMonthOff = (dateStr: string | null | undefined): number | null => {
  if (!dateStr) return null;
  const d = parseISO(dateStr.slice(0, 10));
  if (isNaN(d.getTime())) return null;
  return differenceInMonths(startOfMonth(d), startOfMonth(new Date()));
};

const CONTOUR_POINTS: Record<ContourType, string> = {
  flat: '0,8 24,8', front: '0,2 24,14', back: '0,14 24,2',
  bell: '0,14 6,10 12,2 18,10 24,14', turtle: '0,12 4,10 8,6 12,5 16,6 20,10 24,12',
  double: '0,12 4,6 8,10 12,14 16,10 20,6 24,12', early: '0,10 4,2 8,6 12,10 18,12 24,14',
  late: '0,14 6,12 12,10 16,6 20,2 24,10', scurve: '0,13 4,12 8,8 12,4 16,4 20,8 24,13',
  rampup: '0,14 24,2', rampdown: '0,2 24,14', gradual: '0,15 3,14 6,12 10,6 14,3 18,6 21,12 24,15',
};
const ContourIcon: React.FC<{ contour: ContourType }> = ({ contour }) => (
  <svg width="24" height="16" style={{ verticalAlign: 'middle', marginRight: '3px' }}>
    <polyline points={CONTOUR_POINTS[contour] ?? '0,8 24,8'} fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const HPP = 173;
const fmtHC = (hrs: number) => hrs < 0.05 ? '-' : hrs.toFixed(1);
const fmtK = (v: number) => v < 500 ? '-' : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : `$${(v / 1_000).toFixed(0)}K`;
const fmtCashK = (v: number): string => { const a = Math.abs(v); if (a < 500) return '-'; const s = a >= 1_000_000 ? `$${(a / 1_000_000).toFixed(1)}M` : `$${(a / 1_000).toFixed(0)}K`; return v < 0 ? `(${s})` : s; };
const TRADE_META = [
  { key: 'pf'    as const, label: 'Pipefitter (PF)', color: '#3b82f6' },
  { key: 'sm'    as const, label: 'Sheet Metal (SM)', color: '#10b981' },
  { key: 'pl'    as const, label: 'Plumbing (PL)', color: '#f59e0b' },
  { key: 'admin' as const, label: 'Admin (70)', color: '#8b5cf6' },
];

// Segment keys for each trade: [field, shop] (admin has only one segment)
const TRADE_SEGS: Record<string, string[]> = {
  pf: ['40', '45'], sm: ['30', '35'], pl: ['50', '55'], admin: ['70'],
};

// ─────────────────────────────────────────────────────────────────────────────

const ProjectFinancials: React.FC = () => {
  const { id: projectId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useTitanFeedback();
  const [showSnapshotSuccess, setShowSnapshotSuccess] = useState(false);
  const [showOverrideInputs, setShowOverrideInputs] = useState(false);
  const [marginOverride, setMarginOverride] = useState('');
  const [marginPctOverride, setMarginPctOverride] = useState('');
  const [selectedJobs, setSelectedJobs] = useState<Set<string>>(new Set());
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [laborForecastExpanded, setLaborForecastExpanded] = useState(true);
  const [ctFlyoutAnchor, setCtFlyoutAnchor] = useState<HTMLElement | null>(null);
  const [ctFlyoutCostType, setCtFlyoutCostType] = useState<number | null>(null);
  const projRevScrollRef = useRef<HTMLDivElement>(null);
  const laborFcScrollRef = useRef<HTMLDivElement>(null);
  const syncFromProjRev = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (laborFcScrollRef.current) laborFcScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
  }, []);
  const syncFromLabor = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (projRevScrollRef.current) projRevScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
  }, []);

  const handleAlignedDatesChange = useCallback((startDate: string, endDate: string | null, contour: string) => {
    if (!projectId) return;
    scheduleSegmentsService.setAlignedDates(Number(projectId), startDate, endDate, contour).then(() => {
      queryClient.invalidateQueries({ queryKey: ['scheduleSegments', projectId] });
      queryClient.invalidateQueries({ queryKey: ['schedule-segment-costs', projectId] });
      queryClient.invalidateQueries({ queryKey: ['bulkSegments'] });
    }).catch(() => {});
  }, [projectId, queryClient]);

  const { data: noteCounts = [] } = useQuery({
    queryKey: ['projectionNoteCounts', projectId],
    queryFn: () => projectionNotesApi.counts(Number(projectId)).then(r => r.data),
    enabled: !!projectId,
  });

  const { data: ctCommentCountsRaw } = useQuery({
    queryKey: ['item-comment-counts', Number(projectId), 'cost_type'],
    queryFn: () => itemCommentsApi.getCounts(Number(projectId), 'cost_type').then(r => r.data),
    staleTime: 30000,
    enabled: !!projectId,
  });
  const ctCountsMap = useMemo(() => {
    const map: Record<string, number> = {};
    (ctCommentCountsRaw || []).forEach(c => { map[c.entity_key] = parseInt(c.count, 10); });
    return map;
  }, [ctCommentCountsRaw]);

  const totalNoteCount = noteCounts.reduce((s, c) => s + c.count, 0);
  const openHomeworkCount = noteCounts.reduce((s, c) => s + (c.open_homework || 0), 0);
  const countsByCostType = (ct: number) =>
    noteCounts.filter(c => c.cost_type === ct).reduce((s, c) => s + c.count, 0);

  const toggleJob = (job: string) => {
    setSelectedJobs(prev => {
      const next = new Set(prev);
      if (next.has(job)) next.delete(job);
      else next.add(job);
      return next;
    });
  };

  const drillIn = (costType: number, trade?: string) => {
    const params = new URLSearchParams();
    params.set('cost_type', String(costType));
    if (trade) params.set('trade', trade);
    if (selectedJobs.size > 0) params.set('jobs', Array.from(selectedJobs).join(','));
    navigate(`/projects/${projectId}/financials/cost-detail?${params.toString()}`);
  };

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then(res => res.data),
  });

  const { data: c, isLoading } = useQuery({
    queryKey: ['vpContract', projectId],
    queryFn: () => vistaDataService.getContractByProjectId(Number(projectId)),
  });

  const { data: jobs } = useQuery({
    queryKey: ['projectJobs', projectId],
    queryFn: () => vistaDataService.getProjectJobs(Number(projectId)),
    enabled: !!c,
  });

  const selectedJobsArray = Array.from(selectedJobs);
  const { data: costSummary } = useQuery({
    queryKey: ['phaseCodeCostSummary', projectId, selectedJobsArray],
    queryFn: () => vistaDataService.getPhaseCodeCostSummary(Number(projectId), selectedJobsArray.length ? selectedJobsArray : undefined),
    enabled: !!c,
  });

  const { data: segmentsData } = useQuery({
    queryKey: ['scheduleSegments', projectId],
    queryFn: () => scheduleSegmentsService.getSegments(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: segmentCosts } = useQuery({
    queryKey: ['schedule-segment-costs', projectId],
    queryFn: () => scheduleSegmentsService.getCosts(Number(projectId)),
    enabled: !!projectId,
  });

  const getTradeSummary = (trade: string) => {
    if (!costSummary?.labor) return { est_hours: 0, jtd_hours: 0, est_cost: 0, jtd_cost: 0, committed_cost: 0, projected_cost: 0, prior_week_cost: 0, change_from_last_projection: 0 };
    const rows = costSummary.labor.filter((l: LaborTradeSummary) => l.trade === trade);
    return {
      est_hours: rows.reduce((s: number, r: LaborTradeSummary) => s + r.est_hours, 0),
      jtd_hours: rows.reduce((s: number, r: LaborTradeSummary) => s + r.jtd_hours, 0),
      est_cost: rows.reduce((s: number, r: LaborTradeSummary) => s + r.est_cost, 0),
      jtd_cost: rows.reduce((s: number, r: LaborTradeSummary) => s + r.jtd_cost, 0),
      committed_cost: rows.reduce((s: number, r: LaborTradeSummary) => s + (r.committed_cost || 0), 0),
      projected_cost: rows.reduce((s: number, r: LaborTradeSummary) => s + r.projected_cost, 0),
      prior_week_cost: rows.reduce((s: number, r: LaborTradeSummary) => s + (r.prior_week_cost || 0), 0),
      change_from_last_projection: rows.reduce((s: number, r: LaborTradeSummary) => s + (r.change_from_last_projection || 0), 0),
    };
  };

  const calcProjectedHours = (summary: { jtd_cost: number; jtd_hours: number; est_cost: number; est_hours: number; projected_cost: number }) => {
    if (!summary.projected_cost) return 0;
    // Rate reliability threshold: don't trust JTD rate until at least 5% of estimated hours
    // are burned. Early in a job the sample is too small — mobilization and supervision hours
    // skew the $/hr low, which inflates projected hours by 2-3x. Fall back to estimate rate
    // until the JTD pool is large enough to be statistically meaningful.
    const jtdRateReliable = summary.jtd_hours >= summary.est_hours * 0.05;
    const rate = jtdRateReliable
      ? summary.jtd_cost / summary.jtd_hours
      : summary.est_hours > 0
        ? summary.est_cost / summary.est_hours
        : 0;
    return rate > 0 ? summary.projected_cost / rate : 0;
  };

  const laborForecastData = useMemo(() => {
    if (!costSummary || !c) return null;
    const pn = (v: number | string | null | undefined) => { const n = typeof v === 'string' ? parseFloat(v) : (v ?? 0); return isNaN(n as number) ? 0 : (n as number); };

    // Define these early so tradeHours can use segmentCosts for remaining hours display.
    const SEG_TO_TRADE_EARLY: Record<string, string> = {
      '30': 'sm', '35': 'sm', '40': 'pf', '45': 'pf', '50': 'pl', '55': 'pl', '70': 'admin',
    };
    const segRemMode = (() => {
      try { return localStorage.getItem(`costTypeSchedule_remainingMode_${projectId}`) === 'jtd-rate' ? 'jtd-rate' : 'est-rate'; }
      catch { return 'est-rate'; }
    })();

    const tradeHours = TRADE_META.map(({ key }) => {
      const rows = costSummary.labor.filter((l: LaborTradeSummary) => l.trade === key);
      const estH = rows.reduce((s: number, r: LaborTradeSummary) => s + r.est_hours, 0);
      const jtdH = rows.reduce((s: number, r: LaborTradeSummary) => s + r.jtd_hours, 0);
      const estC = rows.reduce((s: number, r: LaborTradeSummary) => s + r.est_cost, 0);
      const jtdC = rows.reduce((s: number, r: LaborTradeSummary) => s + r.jtd_cost, 0);
      const projC = rows.reduce((s: number, r: LaborTradeSummary) => s + r.projected_cost, 0);
      // Rate reliability threshold: same rule as calcProjectedHours — don't switch to JTD
      // rate until ≥5% of estimated hours are burned. Before that the early-job sample
      // (mobilization, supervision) skews $/hr low and balloons the remaining-hours forecast.
      const jtdRateReliable = jtdH > 0 && jtdH >= estH * 0.05;
      const rate = jtdRateReliable ? jtdC / jtdH : estH > 0 ? estC / estH : 0;
      const projH = rate > 0 ? projC / rate : estH;
      // When segmentCosts exist, derive remaining from them (per-segment, mode-aware) so
      // the displayed Rem Hrs matches what's actually distributed — avoids showing trade-
      // level Vista hours (field+shop combined) when only one segment is active.
      const hasSegments = (segmentsData?.segments?.length ?? 0) > 0;
      const remaining = (() => {
        if (segmentCosts && segmentCosts.length > 0) {
          const tradeSCs = segmentCosts.filter((sc: { segment_key: string }) => SEG_TO_TRADE_EARLY[sc.segment_key] === key);
          if (tradeSCs.length > 0) {
            return Math.max(0, tradeSCs.reduce((sum: number, sc: { est_hours: number | null; jtd_hours: number | null; jtd_cost: number | null; projected_cost: number | null }) => {
              const scEstH = sc.est_hours ?? 0;
              const scJtdH = sc.jtd_hours ?? 0;
              const scJtdC = sc.jtd_cost ?? 0;
              const scProjC = sc.projected_cost ?? 0;
              if (segRemMode === 'jtd-rate' && scJtdC > 0 && scJtdH > 0) {
                return sum + Math.max(0, (scProjC - scJtdC) / (scJtdC / scJtdH));
              }
              return sum + Math.max(0, scEstH - scJtdH);
            }, 0));
          }
        }
        return Math.max(0, hasSegments ? estH - jtdH : projH - jtdH);
      })();
      // Split remaining hours between field and shop proportionally by estimated hours.
      // Field and shop share the same $/hr rate; only their schedule windows differ.
      const estHField = rows.filter((r: LaborTradeSummary) => r.location === 'field').reduce((s: number, r: LaborTradeSummary) => s + r.est_hours, 0);
      const estHShop  = rows.filter((r: LaborTradeSummary) => r.location === 'shop').reduce((s: number, r: LaborTradeSummary) => s + r.est_hours, 0);
      // When no field/shop breakdown exists (e.g. admin 70-series), treat all hours as field.
      const noSplit = estH > 0 && estHField === 0 && estHShop === 0;
      const fieldFrac = estH > 0 ? (noSplit ? 1 : estHField / estH) : 1;
      const shopFrac  = estH > 0 ? (noSplit ? 0 : estHShop  / estH) : 0;
      const remSpend = Math.max(0, projC - jtdC);
      return {
        key, remaining,
        remainingField: remaining * fieldFrac, remainingShop: remaining * shopFrac,
        rate, remSpend,
      };
    });
    const totalRem = tradeHours.reduce((s, t) => s + t.remaining, 0);
    if (totalRem <= 0) return null;

    const earned = pn(c.earned_revenue); const proj = pn(c.projected_revenue);
    const backlog = pn(c.backlog); const contractVal = pn(c.contract_amount) || proj;
    const pctComplete = proj > 0 ? (earned / proj) * 100 : 0;

    // Fallback (summary mode): single window from project-level dates
    const projectStartOff = Math.max(0, dateToMonthOff(c.user_adjusted_start_date) ?? 0);
    const projectUserEndOff = dateToMonthOff(c.user_adjusted_end_date);
    const projectEndOff = projectUserEndOff != null
      ? Math.max(projectStartOff + 1, Math.min(37, projectUserEndOff + 1))
      : backlog > 0
        ? projectStartOff + Math.max(1, Math.min(36, Math.ceil(laborDuration(contractVal) * (1 - (proj > 0 ? earned / proj : 0)))))
        : projectStartOff + 3;
    const projectContour: ContourType = (c.user_selected_contour as ContourType) || laborAutoContour(pctComplete);

    // In cost_type mode each trade has separate field and shop segments with independent
    // start/end/contour. Field: PF=40, SM=30, PL=50. Shop: PF=45, SM=35, PL=55.
    // If a segment has no dates configured it falls back to the project-level window.
    const schedulingMode = project?.scheduling_mode ?? 'summary';
    const segments = segmentsData?.segments ?? [];
    const TRADE_FIELD_SEG: Record<string, string> = { pf: '40', sm: '30', pl: '50', admin: '70' };
    const TRADE_SHOP_SEG:  Record<string, string> = { pf: '45', sm: '35', pl: '55', admin: '70' };

    // Per-segment headcount: tracks workers/month by segment key so each segment's
    // weekly_hours (and thus HPM) is applied correctly rather than blending field+shop.
    const monthlySegHC = new Map<string, Record<string, number>>();

    const resolveSegmentWindow = (segKey: string): { startOff: number; endOff: number; contour: ContourType } => {
      // Always prefer segment-level dates when available — in summary mode all segments share
      // the same aligned window, in cost_type each has its own. Fall back to contract-level
      // dates only when no segment dates have been configured.
      const seg = segments.find((s: ScheduleSegment) => s.segment_key === segKey);
      if (seg?.start_date) {
        const sOff = Math.max(0, dateToMonthOff(seg.start_date) ?? 0);
        const eUserOff = dateToMonthOff(seg.end_date);
        const eOff = eUserOff != null
          ? Math.max(sOff + 1, Math.min(37, eUserOff + 1))
          : sOff + Math.max(1, Math.min(36, Math.ceil(laborDuration(contractVal) * (1 - (proj > 0 ? earned / proj : 0)))));
        return { startOff: sOff, endOff: eOff, contour: (seg.contour_type as ContourType) || laborAutoContour(pctComplete) };
      }
      return { startOff: projectStartOff, endOff: projectEndOff, contour: projectContour };
    };

    const distributeHours = (
      tradeKey: string, hours: number, rate: number,
      segKey: string, segWeeklyHrs: number,
      monthlyHours: Map<string, { pf: number; sm: number; pl: number; admin: number; total: number }>,
      monthlyCosts: Map<string, { pf: number; sm: number; pl: number; admin: number; total: number }>,
      now: Date
    ) => {
      if (hours <= 0) return;
      const { startOff, endOff, contour } = resolveSegmentWindow(segKey);
      const remMonths = endOff - startOff;
      if (remMonths <= 0) return;
      const mults = getContourMultipliers(remMonths, contour);
      const segHPM = (segWeeklyHrs > 0 ? segWeeklyHrs : 40) * 4.33;
      for (let i = 0; i < remMonths; i++) {
        const monthIdx = startOff + i;
        if (monthIdx < 0) continue;  // segment started in the past — skip but keep contour shape
        const mk = format(addMonths(now, monthIdx), 'yyyy-MM');
        const h = (hours / remMonths) * mults[i];
        const existing  = monthlyHours.get(mk) ?? { pf: 0, sm: 0, pl: 0, admin: 0, total: 0 };
        const existingC = monthlyCosts.get(mk)  ?? { pf: 0, sm: 0, pl: 0, admin: 0, total: 0 };
        existing[tradeKey as 'pf' | 'sm' | 'pl' | 'admin'] += h;
        existing.total += h;
        existingC[tradeKey as 'pf' | 'sm' | 'pl' | 'admin'] += h * rate;
        existingC.total += h * rate;
        monthlyHours.set(mk, existing);
        monthlyCosts.set(mk, existingC);
        const segMap = monthlySegHC.get(mk) ?? {};
        segMap[segKey] = (segMap[segKey] ?? 0) + h / segHPM;
        monthlySegHC.set(mk, segMap);
      }
    };

    const now = new Date();
    const monthlyHours = new Map<string, { pf: number; sm: number; pl: number; admin: number; total: number }>();
    const monthlyCosts = new Map<string, { pf: number; sm: number; pl: number; admin: number; total: number }>();

    // In cost_type mode, read shift hours from localStorage — CostTypeSchedule writes there
    // on every change and on mount, so it's always current even if the TanStack cache for
    // scheduleSegments was populated before the sync ran.
    const getLocalShiftWeeklyHours = (segKey: string): number => {
      if (schedulingMode !== 'cost_type') return 0;
      try {
        const raw = localStorage.getItem(`costTypeSchedule_shifts_${projectId}`);
        if (!raw) return 0;
        const settings = JSON.parse(raw);
        const s = settings[segKey];
        if (!s) return 0;
        const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
        return days.reduce((sum, d) => sum + (s[d] ?? 0), 0);
      } catch { return 0; }
    };

    // Distribute remaining hours into monthly buckets.
    // Cost_type mode: iterate over actual per-segment costs so field and shop are independent
    // (avoids the proportional-split error when one segment has 0 actual hours).
    // Summary mode: fall back to proportional field/shop split from estimated hours.
    const SEG_TO_TRADE = SEG_TO_TRADE_EARLY; // alias — defined above for tradeHours

    if (segmentCosts && segmentCosts.length > 0) {
      segmentCosts.forEach(sc => {
        const tradeKey = SEG_TO_TRADE[sc.segment_key];
        if (!tradeKey) return;
        const estH = sc.est_hours ?? 0;
        const jtdH = sc.jtd_hours ?? 0;
        const jtdC = sc.jtd_cost ?? 0;
        const projC = sc.projected_cost ?? 0;
        let remH: number;
        if (segRemMode === 'jtd-rate' && jtdC > 0 && jtdH > 0) {
          remH = Math.max(0, (projC - jtdC) / (jtdC / jtdH));
        } else {
          remH = Math.max(0, estH - jtdH);
        }
        if (remH <= 0) return;
        const tradeIdx = TRADE_META.findIndex(t => t.key === tradeKey);
        const rate = tradeIdx >= 0 ? tradeHours[tradeIdx].rate : 0;
        const segObj = segments.find((s: ScheduleSegment) => s.segment_key === sc.segment_key);
        const wh = getLocalShiftWeeklyHours(sc.segment_key)
          || (typeof segObj?.weekly_hours === 'number' && segObj.weekly_hours > 0 ? segObj.weekly_hours : 40);
        distributeHours(tradeKey, remH, rate, sc.segment_key, wh, monthlyHours, monthlyCosts, now);
      });
    } else {
      TRADE_META.forEach(({ key }, idx) => {
        const t = tradeHours[idx];
        const fSeg = segments.find((s: ScheduleSegment) => s.segment_key === TRADE_FIELD_SEG[key]);
        const sSeg = segments.find((s: ScheduleSegment) => s.segment_key === TRADE_SHOP_SEG[key]);
        const fWH = getLocalShiftWeeklyHours(TRADE_FIELD_SEG[key])
                 || (typeof fSeg?.weekly_hours === 'number' && fSeg.weekly_hours > 0 ? fSeg.weekly_hours : 40);
        const sWH = getLocalShiftWeeklyHours(TRADE_SHOP_SEG[key])
                 || (typeof sSeg?.weekly_hours === 'number' && sSeg.weekly_hours > 0 ? sSeg.weekly_hours : 40);
        distributeHours(key, t.remainingField, t.rate, TRADE_FIELD_SEG[key], fWH, monthlyHours, monthlyCosts, now);
        distributeHours(key, t.remainingShop,  t.rate, TRADE_SHOP_SEG[key],  sWH, monthlyHours, monthlyCosts, now);
      });
    }

    const prevWeekCost = costSummary.labor_totals?.prior_week_cost ?? 0;
    // Build columns identical to ContractProjectionStrip: 12 monthly + year cols
    const nowSOM = startOfMonth(now);
    const twelveMonthsOut = addMonths(nowSOM, 11);
    const columns: { key: string; label: string; isYear: boolean }[] = [];
    for (let i = 0; i < 12; i++) {
      const date = addMonths(nowSOM, i);
      columns.push({ key: format(date, 'yyyy-MM'), label: format(date, 'MMM yy'), isYear: false });
    }
    const currentYear = nowSOM.getFullYear();
    for (let year = currentYear; year <= currentYear + 3; year++) {
      const lastMonthOfYear = new Date(year, 11, 1);
      if (lastMonthOfYear > twelveMonthsOut) {
        const yrKey = String(year);
        columns.push({ key: yrKey, label: yrKey, isYear: true });
        let yrH = { pf: 0, sm: 0, pl: 0, admin: 0, total: 0 };
        let yrC = { pf: 0, sm: 0, pl: 0, admin: 0, total: 0 };
        for (let m = 0; m < 12; m++) {
          const md = new Date(year, m, 1);
          if (md <= twelveMonthsOut) continue;
          const mk = format(md, 'yyyy-MM');
          const h = monthlyHours.get(mk);
          if (h) yrH = { pf: yrH.pf + h.pf, sm: yrH.sm + h.sm, pl: yrH.pl + h.pl, admin: yrH.admin + h.admin, total: yrH.total + h.total };
          const co = monthlyCosts.get(mk);
          if (co) yrC = { pf: yrC.pf + co.pf, sm: yrC.sm + co.sm, pl: yrC.pl + co.pl, admin: yrC.admin + co.admin, total: yrC.total + co.total };
        }
        if (yrH.total > 0) { monthlyHours.set(yrKey, yrH); monthlyCosts.set(yrKey, yrC); }
      }
    }
    return { monthlyHours, monthlyCosts, columns, contour: projectContour, tradeHours, totalRem, pctComplete, prevWeekCost, monthlySegHC };
  }, [costSummary, c, project, segmentsData, segmentCosts]);


  const captureSnapshotMutation = useMutation({
    mutationFn: () => projectSnapshotsApi.create(Number(projectId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectSnapshots', projectId] });
      setShowSnapshotSuccess(true);
      setTimeout(() => setShowSnapshotSuccess(false), 3000);
    },
    onError: (error: any) => {
      console.error('Error capturing snapshot:', error);
      toast.error(error.response?.data?.error || 'Failed to capture snapshot. Please try again.');
    },
  });

  const fmtDollarInput = (n: number) => Math.round(n).toLocaleString('en-US');
  const parseDollarInput = (str: string) => parseFloat(str.replace(/,/g, ''));

  useEffect(() => {
    if (project) {
      setMarginOverride(project.override_original_estimated_margin != null
        ? fmtDollarInput(Number(project.override_original_estimated_margin)) : '');
      setMarginPctOverride(project.override_original_estimated_margin_pct != null
        ? String(Number((Number(project.override_original_estimated_margin_pct) * 100).toFixed(2))) : '');
    }
  }, [project]);

  const projectedRevenue = c ? parseFloat(String(c.projected_revenue)) || 0 : 0;

  const handleMarginDollarChange = (value: string) => {
    const cleaned = value.replace(/[^0-9,\-]/g, '');
    setMarginOverride(cleaned);
    const n = parseDollarInput(cleaned);
    if (!isNaN(n) && projectedRevenue > 0) {
      const pct = (n / projectedRevenue) * 100;
      setMarginPctOverride(isNaN(pct) ? '' : String(Number(pct.toFixed(2))));
    } else if (!cleaned) {
      setMarginPctOverride('');
    }
  };

  const handleMarginDollarBlur = () => {
    const n = parseDollarInput(marginOverride);
    if (!isNaN(n) && marginOverride) setMarginOverride(fmtDollarInput(n));
  };

  const handleMarginPctChange = (value: string) => {
    setMarginPctOverride(value);
    if (value && projectedRevenue > 0) {
      const dollars = projectedRevenue * (parseFloat(value) / 100);
      setMarginOverride(isNaN(dollars) ? '' : fmtDollarInput(dollars));
    } else if (!value) {
      setMarginOverride('');
    }
  };

  const saveOverridesMutation = useMutation({
    mutationFn: (data: { override_original_estimated_margin: number | null; override_original_estimated_margin_pct: number | null }) =>
      projectsApi.update(Number(projectId), data as any),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['project', projectId] }); },
    onError: (error: any) => {
      console.error('Error saving margin overrides:', error);
      toast.error('Failed to save overrides.');
    },
  });

  const backfillMutation = useMutation({
    mutationFn: () => projectSnapshotsApi.backfillMargin(Number(projectId)),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['projectSnapshots', projectId] });
      toast.success(`Updated ${res.data.snapshotsUpdated} historical snapshot(s) with margin overrides.`);
    },
    onError: (error: any) => {
      console.error('Error backfilling snapshots:', error);
      toast.error(error.response?.data?.error || 'Failed to update past snapshots.');
    },
  });

  const handleSaveOverrides = () => {
    const dollarVal = marginOverride ? parseDollarInput(marginOverride) : NaN;
    saveOverridesMutation.mutate({
      override_original_estimated_margin: !isNaN(dollarVal) ? dollarVal : null,
      override_original_estimated_margin_pct: marginPctOverride ? parseFloat(marginPctOverride) / 100 : null,
    });
  };

  const handleClearOverrides = () => {
    setMarginOverride('');
    setMarginPctOverride('');
    saveOverridesMutation.mutate({
      override_original_estimated_margin: null,
      override_original_estimated_margin_pct: null,
    });
  };

  if (isLoading) return <div className="loading">Loading...</div>;

  // Computed values for summary boxes
  const billedAmt = num(c?.billed_amount);
  const contractAmt = num(c?.contract_amount);
  const earnedRev = num(c?.earned_revenue);
  const pctBilled = contractAmt > 0 ? billedAmt / contractAmt : 0;
  const overUnderBilled = billedAmt - earnedRev;

  // Build cost type rows for the main table
  const buildCostRows = () => {
    if (!costSummary) return null;
    const lt = costSummary.labor_totals;
    const cs = costSummary.costs;
    return [
      { label: 'Labor', num: 1, costType: 1, est_hours: lt.est_hours, est_cost: lt.est_cost, prev_wk: lt.prior_week_cost, jtd_hours: lt.jtd_hours, jtd_cost: lt.jtd_cost, committed: lt.committed_cost, projected: lt.projected_cost, change_from_last_projection: lt.change_from_last_projection },
      { label: 'Material', num: 2, costType: 2, est_hours: 0, est_cost: cs.material.est_cost, prev_wk: cs.material.prior_week_cost, jtd_hours: 0, jtd_cost: cs.material.jtd_cost, committed: cs.material.committed_cost, projected: cs.material.projected_cost, change_from_last_projection: cs.material.change_from_last_projection },
      { label: 'Subcontracts', num: 3, costType: 3, est_hours: 0, est_cost: cs.subcontracts.est_cost, prev_wk: cs.subcontracts.prior_week_cost, jtd_hours: 0, jtd_cost: cs.subcontracts.jtd_cost, committed: cs.subcontracts.committed_cost, projected: cs.subcontracts.projected_cost, change_from_last_projection: cs.subcontracts.change_from_last_projection },
      { label: 'Rentals', num: 4, costType: 4, est_hours: 0, est_cost: cs.rentals.est_cost, prev_wk: cs.rentals.prior_week_cost, jtd_hours: 0, jtd_cost: cs.rentals.jtd_cost, committed: cs.rentals.committed_cost, projected: cs.rentals.projected_cost, change_from_last_projection: cs.rentals.change_from_last_projection },
      { label: 'MEP Equipment', num: 5, costType: 5, est_hours: 0, est_cost: cs.mep_equipment.est_cost, prev_wk: cs.mep_equipment.prior_week_cost, jtd_hours: 0, jtd_cost: cs.mep_equipment.jtd_cost, committed: cs.mep_equipment.committed_cost, projected: cs.mep_equipment.projected_cost, change_from_last_projection: cs.mep_equipment.change_from_last_projection },
      { label: 'General Conditions', num: 6, costType: 6, est_hours: 0, est_cost: cs.general_conditions.est_cost, prev_wk: cs.general_conditions.prior_week_cost, jtd_hours: 0, jtd_cost: cs.general_conditions.jtd_cost, committed: cs.general_conditions.committed_cost, projected: cs.general_conditions.projected_cost, change_from_last_projection: cs.general_conditions.change_from_last_projection },
    ];
  };

  const costRows = buildCostRows();

  // Compute totals from cost rows
  const totals = costRows ? costRows.reduce((acc, r) => ({
    est_hours: acc.est_hours + r.est_hours,
    est_cost: acc.est_cost + r.est_cost,
    prev_wk: acc.prev_wk + r.prev_wk,
    jtd_hours: acc.jtd_hours + r.jtd_hours,
    jtd_cost: acc.jtd_cost + r.jtd_cost,
    committed: acc.committed + r.committed,
    projected: acc.projected + r.projected,
    change_from_last_projection: acc.change_from_last_projection + (r.change_from_last_projection || 0),
  }), { est_hours: 0, est_cost: 0, prev_wk: 0, jtd_hours: 0, jtd_cost: 0, committed: 0, projected: 0, change_from_last_projection: 0 }) : null;

  // Cost type colors for the numbered badges (matching Vista's color coding)
  const costTypeColors = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899'];

  const handleEmailPM = () => {
    if (!c || !project) return;
    const today = format(new Date(), 'MM/dd/yyyy');
    const projectLabel = `${project.number} – ${project.name}`;
    const contractLabel = `${c.contract_number}${c.description ? ` – ${c.description}` : ''}`;

    const col = (s: string, w: number) => s.padEnd(w).slice(0, w);
    const r = (s: string, w: number) => s.padStart(w).slice(-w);

    let body = `${c.project_manager_name || 'Hi'},\n\n`;
    body += `This contract has been flagged for review. The numbers below show notable changes since the last projection — including costs tracking over estimate, line-item overages, and week-over-week variances that require explanation. Please add a note in Titan documenting the cause, and update your projection in Vista accordingly.\n\n`;
    body += `Project:  ${projectLabel}\n`;
    body += `Contract: ${contractLabel}\n`;
    body += `Customer: ${c.customer_name || '-'}\n`;
    body += `Date:     ${today}\n`;
    body += `\n`;

    // Contract / Progress / Cash Flow
    body += `── CONTRACT ──────────────────────\n`;
    body += `  Original Contract:   ${r(fmt(c.orig_contract_amount), 12)}\n`;
    body += `  Approved Changes:    ${r(fmt(c.approved_changes), 12)}\n`;
    body += `  Revised Contract:    ${r(fmt(c.contract_amount), 12)}\n`;
    body += `  Pending COs:         ${r(fmt(c.pending_change_orders), 12)}\n`;
    body += `  Est Revenue:         ${r(fmt(c.projected_revenue), 12)}\n`;
    body += `\n`;
    body += `── PROGRESS ──────────────────────\n`;
    body += `  % Complete:          ${r(calcPctComplete(c.earned_revenue, c.projected_revenue), 12)}\n`;
    body += `  % Billed:            ${r(fmtPctRaw(pctBilled), 12)}\n`;
    body += `  Billed to Date:      ${r(fmt(c.billed_amount), 12)}\n`;
    body += `  Earned Revenue:      ${r(fmt(c.earned_revenue), 12)}\n`;
    body += `  Over/(Under) Billed: ${r(fmt(overUnderBilled), 12)}\n`;
    body += `\n`;
    body += `── NET CASH FLOW ─────────────────\n`;
    body += `  Cash Received:       ${r(fmt(c.received_amount), 12)}\n`;
    body += `  Cash Paid:           ${r(fmt(c.actual_cost), 12)}\n`;
    body += `  Net Cash Flow:       ${r(fmt(c.cash_flow), 12)}\n`;
    body += `  Open Receivables:    ${r(fmt(c.open_receivables), 12)}\n`;
    body += `\n`;

    // Cost type table
    if (costRows && totals) {
      body += `── COST SUMMARY ─────────────────────────────────────────────────────────────\n`;
      body += `  ${col('Cost Type', 18)} ${r('Est Cost', 12)} ${r('JTD Cost', 12)} ${r('Projected', 12)} ${r('Chg vs Last', 12)}\n`;
      body += `  ${'─'.repeat(70)}\n`;
      for (const row of costRows) {
        const chg = row.change_from_last_projection || 0;
        body += `  ${col(row.label, 18)} ${r(fmt(row.est_cost), 12)} ${r(fmt(row.jtd_cost), 12)} ${r(fmt(row.projected), 12)} ${r(fmt(chg), 12)}\n`;
      }
      body += `  ${'─'.repeat(70)}\n`;
      const totalChg = totals.change_from_last_projection || 0;
      body += `  ${col('TOTAL', 18)} ${r(fmt(totals.est_cost), 12)} ${r(fmt(totals.jtd_cost), 12)} ${r(fmt(totals.projected), 12)} ${r(fmt(totalChg), 12)}\n`;
    }

    body += `\nPlease log into Titan and update your projection and notes:\n`;
    body += `${window.location.href}\n\n`;
    body += `Thank you,\n`;

    const pmEmail = c.linked_employee_email || '';
    const subject = `Financial Update Request – ${project.number} ${project.name}`;
    const mailto = `mailto:${pmEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailto;
  };

  return (
    <div>
      {/* ===== HEADER ===== */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
        <div>
          <button onClick={() => navigate(-1)} style={{ color: '#64748b', textDecoration: 'none', fontSize: '0.8rem', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>&larr; Back</button>
          <h2 style={{ margin: '0.25rem 0 0 0', fontSize: '1.2rem', color: '#1e293b' }}>Contract Status Drilldown</h2>
          {project && <div style={{ color: '#64748b', fontSize: '0.85rem' }}>{project.number} - {project.name}</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.5rem' }}>
          {c && (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                onClick={handleEmailPM}
                className="btn btn-secondary btn-sm"
                title={c.linked_employee_email ? `Email ${c.project_manager_name} (${c.linked_employee_email})` : `Email ${c.project_manager_name || 'PM'}`}
              >
                ✉ Email PM
              </button>
              <button
                onClick={() => setNotesDrawerOpen(true)}
                className="btn btn-secondary btn-sm"
                style={{ position: 'relative' }}
              >
                Notes
                {totalNoteCount > 0 && (
                  <span style={{
                    marginLeft: '0.35rem', background: openHomeworkCount > 0 ? '#ef4444' : '#94a3b8',
                    color: '#fff', borderRadius: '999px', padding: '0.05rem 0.4rem', fontSize: '0.65rem',
                  }}>{totalNoteCount}</span>
                )}
              </button>
              <button
                onClick={() => captureSnapshotMutation.mutate()}
                className="btn btn-secondary btn-sm"
                disabled={captureSnapshotMutation.isPending}
              >
                {captureSnapshotMutation.isPending ? 'Capturing...' : 'Capture Snapshot'}
              </button>
              <Link
                to={`/projects/${projectId}/performance`}
                className="btn btn-primary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                Performance Trends
              </Link>
            </div>
          )}
          {showSnapshotSuccess && (
            <div style={{ fontSize: '0.75rem', color: '#047857', background: '#d1fae5', padding: '0.3rem 0.5rem', borderRadius: '4px', border: '1px solid #10b981' }}>
              Snapshot captured!
            </div>
          )}
        </div>
      </div>

      {!c ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <h3 style={{ margin: 0, color: '#64748b' }}>No Vista Contract Linked</h3>
          <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
            Link a contract in the <Link to="/settings/vista">Vista Linking Manager</Link>
          </p>
        </div>
      ) : (
        <>
          {/* ===== CONTRACT INFO BAR ===== */}
          <div className="card" style={{ padding: '0.6rem 0.85rem', marginBottom: '0.75rem', fontSize: '0.78rem', color: '#334155' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                <span><strong>Contract:</strong> {c.contract_number}</span>
                {c.description && <span><strong>Description:</strong> {c.description}</span>}
                {c.customer_name && <span><strong>Customer:</strong> {c.customer_name}</span>}
              </div>
              <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                {c.project_manager_name && <span><strong>PM:</strong> {c.project_manager_name}</span>}
                {c.department_code && <span><strong>Dept:</strong> {c.department_code}</span>}
                {c.status && <span><strong>Status:</strong> {c.status}</span>}
                {c.bill_method && <span><strong>Bill Method:</strong> {c.bill_method}</span>}
                {c.start_month && <span><strong>Start:</strong> {format(new Date(c.start_month), 'MM/yy')}</span>}
              </div>
            </div>
          </div>

          {/* ===== JOB SELECTOR ===== */}
          {jobs && jobs.length > 1 && (
            <div style={{ marginBottom: '0.75rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Jobs:</span>
              <button
                onClick={() => setSelectedJobs(new Set())}
                style={{
                  fontSize: '0.7rem', padding: '0.2rem 0.5rem', borderRadius: '4px',
                  border: selectedJobs.size === 0 ? '2px solid #3b82f6' : '1px solid #cbd5e1',
                  background: selectedJobs.size === 0 ? '#eff6ff' : '#fff',
                  cursor: 'pointer', fontWeight: selectedJobs.size === 0 ? 600 : 400,
                }}
              >
                All Jobs ({jobs.length})
              </button>
              {jobs.map(j => (
                <button
                  key={j.job}
                  onClick={() => toggleJob(j.job)}
                  style={{
                    fontSize: '0.7rem', padding: '0.2rem 0.5rem', borderRadius: '4px',
                    border: selectedJobs.has(j.job) ? '2px solid #3b82f6' : '1px solid #cbd5e1',
                    background: selectedJobs.has(j.job) ? '#eff6ff' : '#fff',
                    cursor: 'pointer', fontWeight: selectedJobs.has(j.job) ? 600 : 400,
                  }}
                  title={j.job_description}
                >
                  {j.job}
                </button>
              ))}
              {selectedJobs.size > 0 && selectedJobs.size <= 2 && (() => {
                const descs = jobs.filter(j => selectedJobs.has(j.job)).map(j => j.job_description).filter(Boolean);
                return descs.length ? (
                  <span style={{ fontSize: '0.7rem', color: '#475569', fontStyle: 'italic', marginLeft: '0.25rem' }}>
                    — {descs.join(', ')}
                  </span>
                ) : null;
              })()}
            </div>
          )}

          {/* ===== FOUR-BOX SUMMARY ROW ===== */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.65rem', marginBottom: '0.75rem' }}>
            {/* Box 1: Contract */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.35rem' }}>Contract</div>
              <SRow label="Original Contract" value={fmt(c.orig_contract_amount)} highlight />
              <SRow label="Approved Changes" value={fmt(c.approved_changes)} />
              <SRow label="Revised Contract" value={fmt(c.contract_amount)} highlight />
              <SRow label="Pending Change Orders" value={fmt(c.pending_change_orders)} italic={num(c.pending_change_orders) > 0} valueColor={num(c.pending_change_orders) > 0 ? '#0891b2' : undefined} />
              <SRow label="Est Revenue" value={fmt(c.projected_revenue)} highlight />
            </div>

            {/* Box 2: Progress */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.35rem' }}>Progress</div>
              <SRow label="% Complete" value={calcPctComplete(c.earned_revenue, c.projected_revenue)} highlight />
              <SRow label="% Billed" value={fmtPctRaw(pctBilled)} />
              <SRow label="Billed To Date" value={fmt(c.billed_amount)} />
              <SRow label="Earned Revenue" value={fmt(c.earned_revenue)} />
              <SRow label="Over/(Under) Billed" value={fmt(overUnderBilled)} valueColor={overUnderBilled !== 0 ? (overUnderBilled > 0 ? '#10b981' : '#ef4444') : undefined} />
            </div>

            {/* Box 3: Net Cash Flow */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.35rem' }}>Net Cash Flow</div>
              <SRow label="Cash Received" value={fmt(c.received_amount)} />
              <SRow label="Cash Paid" value={fmt(c.actual_cost)} />
              <SRow label="Net Cash Flow" value={fmt(c.cash_flow)} highlight valueColor={getCashFlowColor(c.cash_flow)} />
              <SRow label="Open Receivables" value={fmt(c.open_receivables)} italic />
              <SRow label="Backlog" value={fmt(c.backlog)} />
              {(c.ipd_amount ?? 0) !== 0 && (
                <>
                  <SRow label="IPD Amount" value={fmt(c.ipd_amount)} italic />
                  <SRow label="Effective Backlog" value={fmt((c.backlog ?? 0) + (c.ipd_amount ?? 0))} highlight />
                </>
              )}
            </div>

            {/* Box 4: Margins */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.35rem' }}>Margins</div>
              <SRow label="Estimating Margin %" value={fmtPct(c.original_estimated_margin_pct)} />
              <SRow label="Estimating Margin $" value={fmt(c.original_estimated_margin)} />
              {project?.override_original_estimated_margin_pct != null && (
                <SRow label="Override Margin %" value={fmtPct(project.override_original_estimated_margin_pct)} />
              )}
              {project?.override_original_estimated_margin != null && (
                <SRow label="Override Margin $" value={fmt(project.override_original_estimated_margin)} />
              )}
              <SRow label="Prev Margin %" value={Number(c.prev_gross_profit_percent) >= 0.85 ? '—' : fmtPct(c.prev_gross_profit_percent)} />
              <SRow label="Current Margin %" value={fmtPct(c.gross_profit_percent)} highlight valueColor={getGrossProfitColor(c.gross_profit_percent, project?.override_original_estimated_margin_pct ?? c.original_estimated_margin_pct)} />
              <SRow label="Current Margin $" value={fmt(c.gross_profit_dollars)} highlight valueColor={getGrossProfitColor(c.gross_profit_dollars, project?.override_original_estimated_margin ?? c.original_estimated_margin)} />
              <div style={{ marginTop: '0.4rem', paddingTop: '0.3rem', borderTop: '1px solid #f1f5f9' }}>
                <button
                  onClick={() => setShowOverrideInputs(!showOverrideInputs)}
                  style={{ fontSize: '0.65rem', color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                >
                  {showOverrideInputs ? 'Hide Override' : 'Set Margin Override'}
                </button>
                {showOverrideInputs && (
                  <div style={{ marginTop: '0.35rem' }}>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <label style={{ fontSize: '0.68rem', color: '#475569', minWidth: '20px' }}>$</label>
                      <input type="text" inputMode="numeric" value={marginOverride}
                        onChange={e => handleMarginDollarChange(e.target.value)} onBlur={handleMarginDollarBlur}
                        placeholder="Margin $"
                        style={{ flex: 1, fontSize: '0.72rem', padding: '0.2rem 0.35rem', border: '1px solid #cbd5e1', borderRadius: '3px' }} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <label style={{ fontSize: '0.68rem', color: '#475569', minWidth: '20px' }}>%</label>
                      <input type="number" step="0.01" value={marginPctOverride}
                        onChange={e => handleMarginPctChange(e.target.value)}
                        placeholder="Margin %"
                        style={{ flex: 1, fontSize: '0.72rem', padding: '0.2rem 0.35rem', border: '1px solid #cbd5e1', borderRadius: '3px' }} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                      <button onClick={handleSaveOverrides} disabled={saveOverridesMutation.isPending}
                        className="btn btn-primary" style={{ fontSize: '0.62rem', padding: '0.18rem 0.45rem' }}>
                        {saveOverridesMutation.isPending ? 'Saving...' : 'Save'}
                      </button>
                      <button onClick={() => backfillMutation.mutate()}
                        disabled={backfillMutation.isPending || (project?.override_original_estimated_margin == null && project?.override_original_estimated_margin_pct == null)}
                        className="btn btn-secondary" style={{ fontSize: '0.62rem', padding: '0.18rem 0.45rem' }}>
                        {backfillMutation.isPending ? 'Updating...' : 'Apply to Snapshots'}
                      </button>
                      <button onClick={handleClearOverrides} className="btn btn-secondary"
                        style={{ fontSize: '0.62rem', padding: '0.18rem 0.45rem', color: '#ef4444' }}>
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ===== PROJECTED REVENUE STRIP (synced with /projects/projected-revenue) ===== */}
          <ContractProjectionStrip
        contract={c}
        scrollRef={projRevScrollRef}
        onScroll={syncFromProjRev}
        schedulingMode={project?.scheduling_mode}
        segments={segmentsData?.segments}
        costSummary={costSummary}
        onAlignedDatesChange={handleAlignedDatesChange}
      />

          {/* ===== LABOR FORECAST (expandable) ===== */}
          {laborForecastData && (
            <div ref={laborFcScrollRef} onScroll={syncFromLabor} className="card" style={{ padding: 0, overflow: laborForecastExpanded ? 'auto' : 'hidden', marginBottom: '0.75rem' }}>
              <div
                onClick={() => setLaborForecastExpanded(v => !v)}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderBottom: laborForecastExpanded ? '2px solid #e2e8f0' : undefined,
                  backgroundColor: '#f8fafc', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  userSelect: 'none', whiteSpace: 'nowrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase' }}>Labor Forecast</span>
                  {project?.scheduling_mode && project.scheduling_mode !== 'summary' ? (
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      {project.scheduling_mode === 'cost_type' ? 'Cost Type Scheduling' : 'Phase Scheduling'}
                    </span>
                  ) : (
                    <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '3px' }}>
                      <ContourIcon contour={laborForecastData.contour} />
                      {laborForecastData.contour.charAt(0).toUpperCase() + laborForecastData.contour.slice(1)}
                      {c.user_selected_contour ? ' 🔒' : ''}
                    </span>
                  )}
                  <span style={{ fontSize: '0.75rem', color: '#3b82f6' }}>
                    Rem: <strong>{fmtNum(laborForecastData.totalRem)} hrs</strong>
                  </span>
                  {TRADE_META.map(({ key, color }) => {
                    const t = laborForecastData.tradeHours.find(h => h.key === key);
                    if (!t || t.remaining < 0.5) return null;
                    return (
                      <span key={key} style={{ fontSize: '0.75rem', color }}>
                        {key.toUpperCase()}: {fmtNum(t.remaining)} hrs
                      </span>
                    );
                  })}
                </div>
                <span style={{ fontSize: '0.7rem', color: '#94a3b8', marginLeft: '1rem' }}>{laborForecastExpanded ? '▲' : '▼'}</span>
              </div>
              {laborForecastExpanded && (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', tableLayout: 'fixed' }}>
                  <colgroup>
                    <col style={{ width: '290px' }} />
                    <col style={{ width: '70px' }} />
                    <col style={{ width: '70px' }} />
                    {laborForecastData.columns.map(col => (
                      <col key={col.key} style={{ width: col.isYear ? '70px' : '60px' }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <th style={{ padding: '0.4rem 0.5rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap', borderBottom: '2px solid #e2e8f0', background: '#f8fafc', position: 'sticky', left: 0, zIndex: 1 }}>Trade</th>
                      <th style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap', borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>Rem. Hrs</th>
                      <th style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap', borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>Rem. $</th>
                      {laborForecastData.columns.map(col => (
                        <th key={col.key} style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap', borderBottom: '2px solid #e2e8f0', background: col.isYear ? '#f1f5f9' : '#f8fafc' }}>{col.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {TRADE_META.map(({ key, label, color }) => {
                      const t = laborForecastData.tradeHours.find(h => h.key === key);
                      if (!t || t.remaining < 0.5) return null;
                      return (
                        <React.Fragment key={key}>
                          <tr
                            onClick={() => drillIn(1, key)}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '#f8fafc'; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = ''; }}
                          >
                            <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600, color, position: 'sticky', left: 0, backgroundColor: 'inherit', zIndex: 1 }}>{label}</td>
                            <td style={tdStyle}>{fmtNum(t.remaining)}</td>
                            <td style={{ ...tdStyle, color: '#64748b' }}>{t.remSpend > 0 ? fmtK(t.remSpend) : '—'}</td>
                            {laborForecastData.columns.map(col => {
                              if (col.isYear) return <td key={col.key} style={{ ...tdStyle, background: '#fafafa', color: '#cbd5e1' }}>—</td>;
                              const segKeys = TRADE_SEGS[key] ?? [];
                              const hc = segKeys.reduce((sum, sk) => sum + (laborForecastData.monthlySegHC.get(col.key)?.[sk] ?? 0), 0);
                              const hrs = laborForecastData.monthlyHours.get(col.key)?.[key] ?? 0;
                              return (
                                <td key={col.key} title={hc >= 0.05 ? `${fmtNum(hrs)} hrs` : undefined}
                                  style={{ ...tdStyle, color: hc >= 0.05 ? color : '#cbd5e1', fontWeight: hc >= 0.05 ? 600 : 400 }}>
                                  {fmtHC(hc)}
                                </td>
                              );
                            })}
                          </tr>
                          <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ ...tdStyle, textAlign: 'left', fontSize: '0.7rem', color: '#94a3b8', fontStyle: 'italic', paddingLeft: '1.2rem', position: 'sticky', left: 0, backgroundColor: 'white', zIndex: 1 }}>
                              {t.rate > 0 ? `@ $${t.rate.toFixed(0)}/hr` : ''}
                            </td>
                            <td style={{ ...tdStyle, fontSize: '0.7rem', color: '#94a3b8' }}>—</td>
                            {laborForecastData.columns.map(col => {
                              if (col.isYear) return <td key={col.key} style={{ ...tdStyle, fontSize: '0.7rem', background: '#fafafa', color: '#cbd5e1' }}>—</td>;
                              const cost = laborForecastData.monthlyCosts.get(col.key)?.[key] ?? 0;
                              return (
                                <td key={col.key} style={{ ...tdStyle, fontSize: '0.7rem', color: cost > 500 ? '#64748b' : '#cbd5e1', fontStyle: 'italic' }}>
                                  {fmtK(cost)}
                                </td>
                              );
                            })}
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <td style={{ ...tfStyle, textAlign: 'left', position: 'sticky', left: 0, backgroundColor: '#f8fafc', zIndex: 1 }}>Totals</td>
                      <td style={tfStyle}>{fmtNum(laborForecastData.totalRem)}</td>
                      <td style={{ ...tfStyle, color: '#64748b', fontWeight: 600 }}>
                        {fmtK(laborForecastData.tradeHours.reduce((s, t) => s + t.remSpend, 0))}
                      </td>
                      {laborForecastData.columns.map(col => {
                        if (col.isYear) return <td key={col.key} style={{ ...tfStyle, background: '#f4f6f9', color: '#cbd5e1' }}>—</td>;
                        const h = laborForecastData.monthlyHours.get(col.key);
                        const hc = TRADE_META.reduce((sum, { key: tk }) => {
                          return sum + (TRADE_SEGS[tk] ?? []).reduce((s2, sk) =>
                            s2 + (laborForecastData.monthlySegHC.get(col.key)?.[sk] ?? 0), 0);
                        }, 0);
                        return (
                          <td key={col.key} title={hc >= 0.05 ? `${fmtNum(h?.total ?? 0)} hrs` : undefined}
                            style={{ ...tfStyle, color: hc >= 0.05 ? '#1e293b' : '#cbd5e1' }}>
                            {fmtHC(hc)}
                          </td>
                        );
                      })}
                    </tr>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <td style={{ ...tfStyle, textAlign: 'left', position: 'sticky', left: 0, backgroundColor: '#f8fafc', zIndex: 1 }}>Proj Monthly Cost</td>
                      <td style={{ ...tfStyle, color: '#94a3b8' }}>—</td>
                      <td style={{ ...tfStyle, color: '#64748b', fontWeight: 600 }}>
                        {fmtK(laborForecastData.tradeHours.reduce((s, t) => s + t.remSpend, 0))}
                      </td>
                      {laborForecastData.columns.map(col => {
                        if (col.isYear) {
                          const cost = laborForecastData.monthlyCosts.get(col.key)?.total ?? 0;
                          return <td key={col.key} style={{ ...tfStyle, background: '#f4f6f9', color: cost > 500 ? '#475569' : '#cbd5e1' }}>{fmtK(cost)}</td>;
                        }
                        const cost = laborForecastData.monthlyCosts.get(col.key)?.total ?? 0;
                        return (
                          <td key={col.key} style={{ ...tfStyle, color: cost > 500 ? '#1e293b' : '#cbd5e1' }}>
                            {fmtK(cost)}
                          </td>
                        );
                      })}
                    </tr>
                    <tr style={{ backgroundColor: '#eff6ff' }}>
                      <td style={{ ...tfStyle, textAlign: 'left', color: '#2563eb', position: 'sticky', left: 0, backgroundColor: '#eff6ff', zIndex: 1 }}>
                        Proj Weekly Cost
                        {laborForecastData.prevWeekCost > 0 && (
                          <span style={{ fontWeight: 400, color: '#64748b', fontSize: '0.7rem', marginLeft: '0.4rem' }}>
                            (Prev Wk: {fmtK(laborForecastData.prevWeekCost)})
                          </span>
                        )}
                      </td>
                      <td style={{ ...tfStyle, color: '#94a3b8' }}>—</td>
                      <td style={{ ...tfStyle, color: '#94a3b8' }}>—</td>
                      {laborForecastData.columns.map(col => {
                        if (col.isYear) return <td key={col.key} style={{ ...tfStyle, background: '#e8f0fe', color: '#cbd5e1' }}>—</td>;
                        const monthlyCost = laborForecastData.monthlyCosts.get(col.key)?.total ?? 0;
                        const weeklyCost = monthlyCost / 4.33;
                        const prevWk = laborForecastData.prevWeekCost;
                        const isHigh = prevWk > 0 && weeklyCost > prevWk * 1.1;
                        const isLow = prevWk > 0 && weeklyCost > 0 && weeklyCost < prevWk * 0.9;
                        return (
                          <td key={col.key} title={weeklyCost > 0 ? `${fmtK(monthlyCost)}/mo ÷ 4.33 wks` : undefined}
                            style={{ ...tfStyle, color: weeklyCost > 100 ? (isHigh ? '#ef4444' : isLow ? '#10b981' : '#2563eb') : '#cbd5e1', fontWeight: 700 }}>
                            {fmtK(weeklyCost)}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          )}

          {/* ===== COST TYPE TABLE ===== */}
          <div className="card" style={{ padding: 0, overflow: 'auto', marginBottom: '0.75rem' }}>
            {costRows && totals ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <th style={{ ...thStyle, textAlign: 'left', minWidth: '140px' }}>Cost Type</th>
                    <th style={thStyle}>Est Hours</th>
                    <th style={thStyle}>Est Cost</th>
                    <th style={thStyle}>Prev Week</th>
                    <th style={thStyle}>JTD Hours</th>
                    <th style={thStyle}>JTD Cost</th>
                    <th style={thStyle}>Variance</th>
                    <th style={thStyle}>Committed</th>
                    <th style={thStyle}>Projected @ Compl</th>
                    <th style={thStyle}>Variance</th>
                    <th style={thStyle}>Rem Spend</th>
                    <th style={thStyle}>Change Since Last Projection</th>
                    <th style={{ ...thStyle, width: 36, padding: '0.35rem 0.25rem' }} />
                  </tr>
                </thead>
                <tbody>
                  {costRows.map((row, i) => {
                    const jtdVariance = row.est_cost - row.jtd_cost;
                    const projVariance = row.est_cost - row.projected;
                    const remSpend = row.projected - row.committed - row.jtd_cost;
                    const changeFromLastProj = row.change_from_last_projection || 0;
                    const ctEntityKey = `cost_type:${row.costType}`;
                    const ctCommentCount = ctCountsMap[ctEntityKey] ?? 0;
                    const ctIsOpen = ctFlyoutCostType === row.costType;
                    return (
                      <tr
                        key={row.costType}
                        id={`cost-type-${row.costType}`}
                        onClick={() => drillIn(row.costType)}
                        style={{ cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '#f8fafc'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>
                          <span style={{
                            display: 'inline-block', width: '1.2rem', height: '1.2rem', lineHeight: '1.2rem',
                            textAlign: 'center', borderRadius: '3px', marginRight: '0.4rem',
                            backgroundColor: costTypeColors[i], color: '#fff', fontSize: '0.65rem', fontWeight: 700,
                          }}>{row.num}</span>
                          {row.label}
                          {countsByCostType(row.costType) > 0 && (
                            <span
                              onClick={(e) => { e.stopPropagation(); setNotesDrawerOpen(true); }}
                              title={`${countsByCostType(row.costType)} note(s) on ${row.label}`}
                              style={{
                                marginLeft: '0.4rem', fontSize: '0.65rem', color: '#2563eb',
                                background: '#eff6ff', border: '1px solid #bfdbfe',
                                borderRadius: '999px', padding: '0.05rem 0.4rem', cursor: 'pointer',
                              }}
                            >💬 {countsByCostType(row.costType)}</span>
                          )}
                        </td>
                        <td style={tdStyle}>{row.est_hours ? fmtNum(row.est_hours) : '-'}</td>
                        <td style={tdStyle}>{fmt(row.est_cost)}</td>
                        <td style={tdStyle}>{fmt(row.prev_wk)}</td>
                        <td style={tdStyle}>{row.jtd_hours ? fmtNum(row.jtd_hours) : '-'}</td>
                        <td style={tdStyle}>{fmt(row.jtd_cost)}</td>
                        <td style={{ ...tdStyle, color: getVarianceColor(jtdVariance), fontWeight: 500 }}>{fmt(jtdVariance)}</td>
                        <td style={tdStyle}>{fmt(row.committed)}</td>
                        <td style={{ ...tdStyle, color: getProjectedColor(row.projected, row.est_cost), fontWeight: 600 }}>{fmt(row.projected)}</td>
                        <td style={{ ...tdStyle, color: getVarianceColor(projVariance), fontWeight: 500 }}>{fmt(projVariance)}</td>
                        <td style={{ ...tdStyle, fontWeight: 500, color: remSpend > 0 ? '#3b82f6' : remSpend < 0 ? '#ef4444' : undefined }}>{fmt(remSpend)}</td>
                        <td style={{ ...tdStyle, fontWeight: 500, color: changeFromLastProj > 0 ? '#ef4444' : changeFromLastProj < 0 ? '#10b981' : undefined }}>{fmt(changeFromLastProj)}</td>
                        <td style={{ padding: '0 2px', width: 36, textAlign: 'center', borderBottom: '1px solid #f1f5f9' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (ctIsOpen) {
                                setCtFlyoutAnchor(null);
                                setCtFlyoutCostType(null);
                              } else {
                                setCtFlyoutAnchor(e.currentTarget);
                                setCtFlyoutCostType(row.costType);
                              }
                            }}
                            title="Comments"
                            style={{
                              background: ctIsOpen ? '#fff3e0' : 'none',
                              border: ctIsOpen ? '1px solid #e65c00' : 'none',
                              borderRadius: 4,
                              cursor: 'pointer',
                              color: ctCommentCount > 0 ? '#e65c00' : '#94a3b8',
                              padding: '2px 4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            <ChatBubbleOutlineIcon style={{ fontSize: 13 }} />
                            {ctCommentCount > 0 && <span>{ctCommentCount}</span>}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <td style={{ ...tfStyle, textAlign: 'left' }}>Total for Contract</td>
                    <td style={tfStyle}>{totals.est_hours ? fmtNum(totals.est_hours) : '-'}</td>
                    <td style={tfStyle}>{fmt(totals.est_cost)}</td>
                    <td style={tfStyle}>{fmt(totals.prev_wk)}</td>
                    <td style={tfStyle}>{totals.jtd_hours ? fmtNum(totals.jtd_hours) : '-'}</td>
                    <td style={tfStyle}>{fmt(totals.jtd_cost)}</td>
                    <td style={{ ...tfStyle, color: getVarianceColor(totals.est_cost - totals.jtd_cost) }}>{fmt(totals.est_cost - totals.jtd_cost)}</td>
                    <td style={tfStyle}>{fmt(totals.committed)}</td>
                    <td style={{ ...tfStyle, color: getProjectedColor(totals.projected, totals.est_cost) }}>{fmt(totals.projected)}</td>
                    <td style={{ ...tfStyle, color: getVarianceColor(totals.est_cost - totals.projected) }}>{fmt(totals.est_cost - totals.projected)}</td>
                    {(() => { const totalRemSpend = totals.projected - totals.committed - totals.jtd_cost; return (
                      <td style={{ ...tfStyle, color: totalRemSpend > 0 ? '#3b82f6' : totalRemSpend < 0 ? '#ef4444' : undefined }}>{fmt(totalRemSpend)}</td>
                    ); })()}
                    {(() => { const totalChange = totals.change_from_last_projection; return (
                      <td style={{ ...tfStyle, color: totalChange > 0 ? '#ef4444' : totalChange < 0 ? '#10b981' : undefined }}>{fmt(totalChange)}</td>
                    ); })()}
                    <td style={{ ...tfStyle, padding: '0' }} />
                  </tr>
                </tfoot>
              </table>
            ) : (
              /* Fallback: contract-level totals when no phase code data */
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <th style={{ ...thStyle, textAlign: 'left' }}>Cost Type</th>
                    <th style={thStyle}>Estimate</th>
                    <th style={thStyle}>JTD</th>
                    <th style={thStyle}>Projected</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: 'Labor', num: 1, est: c.current_est_labor_cost, jtd: null, proj: c.ttl_labor_projected },
                    { label: 'Material', num: 2, est: c.material_estimate, jtd: c.material_jtd, proj: c.material_projected },
                    { label: 'Subcontracts', num: 3, est: c.subcontracts_estimate, jtd: c.subcontracts_jtd, proj: c.subcontracts_projected },
                    { label: 'Rentals', num: 4, est: c.rentals_estimate, jtd: c.rentals_jtd, proj: c.rentals_projected },
                    { label: 'MEP Equipment', num: 5, est: c.mep_equip_estimate, jtd: c.mep_equip_jtd, proj: c.mep_equip_projected },
                  ].map((row, i) => (
                    <tr key={row.num} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>
                        <span style={{
                          display: 'inline-block', width: '1.2rem', height: '1.2rem', lineHeight: '1.2rem',
                          textAlign: 'center', borderRadius: '3px', marginRight: '0.4rem',
                          backgroundColor: costTypeColors[i], color: '#fff', fontSize: '0.65rem', fontWeight: 700,
                        }}>{row.num}</span>
                        {row.label}
                      </td>
                      <td style={tdStyle}>{fmt(row.est)}</td>
                      <td style={tdStyle}>{fmt(row.jtd)}</td>
                      <td style={{ ...tdStyle, color: getProjectedColor(row.proj, row.est), fontWeight: 600 }}>{fmt(row.proj)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <td style={{ ...tfStyle, textAlign: 'left' }}>Total</td>
                    <td style={tfStyle}>{fmt(c.current_est_cost)}</td>
                    <td style={tfStyle}>{fmt(c.actual_cost)}</td>
                    <td style={{ ...tfStyle, color: getProjectedColor(c.projected_cost, c.current_est_cost) }}>{fmt(c.projected_cost)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          {/* ===== LABOR BREAKDOWN (by trade / field / shop) ===== */}
          {costSummary && (
            <div className="card" style={{ padding: 0, overflow: 'auto', marginBottom: '0.75rem' }}>
              <div style={{ padding: '0.35rem 0.75rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Labor Breakdown</span>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <th style={{ ...thStyle, textAlign: 'left', minWidth: '160px' }}>Trade</th>
                    <th style={thStyle}>Est Hours</th>
                    <th style={thStyle}>Est Cost</th>
                    <th style={thStyle}>Prev Week</th>
                    <th style={thStyle}>JTD Hours</th>
                    <th style={thStyle}>JTD Cost</th>
                    <th style={thStyle}>Variance</th>
                    <th style={thStyle}>Committed</th>
                    <th style={thStyle}>Projected @ Compl</th>
                    <th style={thStyle}>Variance</th>
                    <th style={thStyle}>Rem Spend</th>
                    <th style={thStyle}>Change Since Last Projection</th>
                    <th style={thStyle}>Est Rate</th>
                    <th style={thStyle}>JTD Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const TRADE_ORDER = ['pf', 'sm', 'pl', 'admin', 'other'];
                    const LOC_ORDER = { field: 0, shop: 1, other: 2 };
                    const TRADE_LABELS: Record<string, string> = { pf: 'Pipefitter (PF)', sm: 'Sheet Metal (SM)', pl: 'Plumbing (PL)', admin: 'Office/Admin', other: 'Other' };
                    const TRADE_ABBR: Record<string, string> = { pf: 'PF', sm: 'SM', pl: 'PL', admin: 'AD', other: '?' };
                    const TRADE_COLORS: Record<string, string> = { pf: '#2563eb', sm: '#10b981', pl: '#8b5cf6', admin: '#f59e0b', other: '#94a3b8' };
                    const rows = [...costSummary.labor]
                      .filter((r: LaborTradeSummary) => r.est_hours > 0 || r.jtd_hours > 0)
                      .sort((a: LaborTradeSummary, b: LaborTradeSummary) => {
                        const tDiff = TRADE_ORDER.indexOf(a.trade) - TRADE_ORDER.indexOf(b.trade);
                        if (tDiff !== 0) return tDiff;
                        return (LOC_ORDER[a.location] ?? 2) - (LOC_ORDER[b.location] ?? 2);
                      });
                    return rows.map((r: LaborTradeSummary) => {
                      const baseLabel = TRADE_LABELS[r.trade] || r.trade;
                      const locSuffix = r.location === 'field' ? ' — Field' : r.location === 'shop' ? ' — Shop' : '';
                      const label = `${baseLabel}${locSuffix}`;
                      const abbr = TRADE_ABBR[r.trade] || '?';
                      const color = TRADE_COLORS[r.trade] || '#94a3b8';
                      const jtdVariance = r.est_cost - r.jtd_cost;
                      const projVariance = r.est_cost - r.projected_cost;
                      const remSpend = r.projected_cost - r.committed_cost - r.jtd_cost;
                      const changeFromLastProj = r.change_from_last_projection || 0;
                      const estRate = r.est_hours > 0 ? r.est_cost / r.est_hours : 0;
                      const jtdRate = r.jtd_hours > 0 ? r.jtd_cost / r.jtd_hours : 0;
                      return (
                        <tr
                          key={`${r.trade}-${r.location}`}
                          onClick={() => drillIn(1, r.trade)}
                          style={{ cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                          onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '#f8fafc'; }}
                          onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = ''; }}
                        >
                          <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>
                            <span style={{
                              display: 'inline-block', width: '1.2rem', height: '1.2rem', lineHeight: '1.2rem',
                              textAlign: 'center', borderRadius: '3px', marginRight: '0.4rem',
                              backgroundColor: color, color: '#fff', fontSize: '0.55rem', fontWeight: 700,
                            }}>{abbr}</span>
                            {label}
                          </td>
                          <td style={tdStyle}>{fmtNum(r.est_hours)}</td>
                          <td style={tdStyle}>{fmt(r.est_cost)}</td>
                          <td style={tdStyle}>{fmt(r.prior_week_cost)}</td>
                          <td style={tdStyle}>{fmtNum(r.jtd_hours)}</td>
                          <td style={tdStyle}>{fmt(r.jtd_cost)}</td>
                          <td style={{ ...tdStyle, color: getVarianceColor(jtdVariance), fontWeight: 500 }}>{fmt(jtdVariance)}</td>
                          <td style={tdStyle}>{fmt(r.committed_cost)}</td>
                          <td style={{ ...tdStyle, color: getProjectedColor(r.projected_cost, r.est_cost), fontWeight: 600 }}>{fmt(r.projected_cost)}</td>
                          <td style={{ ...tdStyle, color: getVarianceColor(projVariance), fontWeight: 500 }}>{fmt(projVariance)}</td>
                          <td style={{ ...tdStyle, fontWeight: 500, color: remSpend > 0 ? '#3b82f6' : remSpend < 0 ? '#ef4444' : undefined }}>{fmt(remSpend)}</td>
                          <td style={{ ...tdStyle, fontWeight: 500, color: changeFromLastProj > 0 ? '#ef4444' : changeFromLastProj < 0 ? '#10b981' : undefined }}>{fmt(changeFromLastProj)}</td>
                          <td style={tdStyle}>{estRate ? fmtRate(estRate) : '-'}</td>
                          <td style={{ ...tdStyle, color: jtdRate && estRate ? getProjectedColor(jtdRate, estRate) : undefined, fontWeight: 500 }}>{jtdRate ? fmtRate(jtdRate) : '-'}</td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
                <tfoot>
                  {(() => {
                    const lt = costSummary.labor_totals;
                    const totalJtdVariance = lt.est_cost - lt.jtd_cost;
                    const totalProjVariance = lt.est_cost - lt.projected_cost;
                    const totalRemSpend = lt.projected_cost - lt.committed_cost - lt.jtd_cost;
                    const totalChange = lt.change_from_last_projection || 0;
                    const totalEstRate = lt.est_hours > 0 ? lt.est_cost / lt.est_hours : 0;
                    const totalJtdRate = lt.jtd_hours > 0 ? lt.jtd_cost / lt.jtd_hours : 0;
                    return (
                      <tr style={{ backgroundColor: '#f8fafc' }}>
                        <td style={{ ...tfStyle, textAlign: 'left' }}>Total Labor</td>
                        <td style={tfStyle}>{fmtNum(lt.est_hours)}</td>
                        <td style={tfStyle}>{fmt(lt.est_cost)}</td>
                        <td style={tfStyle}>{fmt(lt.prior_week_cost)}</td>
                        <td style={tfStyle}>{fmtNum(lt.jtd_hours)}</td>
                        <td style={tfStyle}>{fmt(lt.jtd_cost)}</td>
                        <td style={{ ...tfStyle, color: getVarianceColor(totalJtdVariance) }}>{fmt(totalJtdVariance)}</td>
                        <td style={tfStyle}>{fmt(lt.committed_cost)}</td>
                        <td style={{ ...tfStyle, color: getProjectedColor(lt.projected_cost, lt.est_cost) }}>{fmt(lt.projected_cost)}</td>
                        <td style={{ ...tfStyle, color: getVarianceColor(totalProjVariance) }}>{fmt(totalProjVariance)}</td>
                        <td style={{ ...tfStyle, color: totalRemSpend > 0 ? '#3b82f6' : totalRemSpend < 0 ? '#ef4444' : undefined }}>{fmt(totalRemSpend)}</td>
                        <td style={{ ...tfStyle, color: totalChange > 0 ? '#ef4444' : totalChange < 0 ? '#10b981' : undefined }}>{fmt(totalChange)}</td>
                        <td style={tfStyle}>{totalEstRate ? fmtRate(totalEstRate) : '-'}</td>
                        <td style={{ ...tfStyle, color: totalJtdRate && totalEstRate ? getProjectedColor(totalJtdRate, totalEstRate) : undefined }}>{totalJtdRate ? fmtRate(totalJtdRate) : '-'}</td>
                      </tr>
                    );
                  })()}
                </tfoot>
              </table>
            </div>
          )}

        </>
      )}

      <ProjectionNotesDrawer
        projectId={Number(projectId)}
        open={notesDrawerOpen}
        onClose={() => setNotesDrawerOpen(false)}
      />

      {ctFlyoutCostType !== null && ctFlyoutAnchor && (
        <ItemCommentFlyout
          projectId={Number(projectId)}
          entityType="cost_type"
          entityKey={`cost_type:${ctFlyoutCostType}`}
          link={`/projects/${projectId}/financials#cost-type-${ctFlyoutCostType}`}
          title={`Cost Type ${ctFlyoutCostType}`}
          rowLabel={`${['', 'Labor', 'Material', 'Subcontracts', 'Rentals', 'MEP Equipment', 'General Conditions'][ctFlyoutCostType] || `Cost Type ${ctFlyoutCostType}`}`}
          anchorEl={ctFlyoutAnchor}
          onClose={() => { setCtFlyoutAnchor(null); setCtFlyoutCostType(null); }}
          onCountChange={() => {
            queryClient.invalidateQueries({ queryKey: ['item-comment-counts', Number(projectId), 'cost_type'] });
          }}
        />
      )}
    </div>
  );
};

const MetricChip: React.FC<{ label: string; value: string; valueColor?: string; accent?: string }> = ({ label, value, valueColor, accent = '#1a56db' }) => (
  <div style={{
    background: '#fff',
    border: '1px solid #e2e8f0',
    borderLeft: `3px solid ${accent}`,
    borderRadius: 8,
    padding: '0.55rem 0.85rem',
    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  }}>
    <div style={{ fontSize: '0.6rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.2rem' }}>{label}</div>
    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: valueColor || '#1e293b' }}>{value}</div>
  </div>
);

const DualMetricChip: React.FC<{ label: string; pct: string; dollar: string; accent?: string; pctColor?: string; dollarColor?: string }> = ({ label, pct, dollar, accent = '#1a56db', pctColor, dollarColor }) => (
  <div style={{
    background: '#fff',
    border: '1px solid #e2e8f0',
    borderLeft: `3px solid ${accent}`,
    borderRadius: 8,
    padding: '0.4rem 0.75rem',
    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  }}>
    <div style={{ fontSize: '0.58rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.15rem' }}>{label}</div>
    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: pctColor || '#1e293b', lineHeight: 1.2 }}>{pct}</div>
    <div style={{ fontSize: '0.72rem', fontWeight: 500, color: dollarColor || '#64748b', marginTop: '0.1rem' }}>{dollar}</div>
  </div>
);

export default ProjectFinancials;
