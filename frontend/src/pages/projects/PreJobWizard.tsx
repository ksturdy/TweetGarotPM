// @refresh reset
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectsApi } from '../../services/projects';
import { vistaDataService, PhaseCodeDetailRow } from '../../services/vistaData';
import {
  preJobChecklistApi,
  LaborTradeRow,
  MaterialItemRow,
  SubcontractItemRow,
  GenericItemRow,
  OtherContact,
  ProjectInfoData,
} from '../../services/preJobChecklist';
import { projectAssignmentsApi, ProjectAssignment } from '../../services/projectAssignments';
import { ASSIGNMENT_TRADES } from '../../services/labor';
import { scheduleSegmentsService, SegmentCosts, SegmentsResponse, SEGMENT_DEFINITIONS } from '../../services/scheduleSegments';
import CostTypeSchedule from './CostTypeSchedule';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import api from '../../services/api';
import './PostJobMeeting.css';

// ── Helpers ───────────────────────────────────────────────────────────────────
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtMoney = (n: number | null | undefined) =>
  n == null ? '—' : `$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const fmtHrs = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' hrs';

const MGMT_ROLES = [
  'Project Manager', 'Assistant PM', 'Project Coordinator',
  'Safety Manager', 'BIM Lead', 'BIM Manager', 'Project Engineer',
] as const;

const FIELD_ROLES = [
  'Superintendent', 'Foreman', 'Journeyman',
  'Apprentice 5', 'Apprentice 4', 'Apprentice 3', 'Apprentice 2', 'Apprentice 1',
  'Pre-Apprentice', 'Helper',
] as const;

const DEFAULT_LABOR_TRADES = (): LaborTradeRow[] =>
  ['Pipefitter', 'Sheet Metal', 'Plumber', 'BIM', 'Engineering', 'Overhead'].map(t => ({
    id: uid(), trade: t, goal_hours: undefined, target_rate: undefined, notes: '',
  }));

const DEFAULT_MATERIAL_ITEMS = (): MaterialItemRow[] =>
  ['Sheet Metal', 'Piping', 'Plumbing', 'Insulation', 'Controls/BAS'].map(d => ({
    id: uid(), description: d, vendor: '', lead_time: '', notes: '',
  }));

interface EmpResult {
  id: number;
  first_name: string;
  last_name: string;
  email?: string;
  title?: string | null;
  trade?: string | null;
}

// ── Titan prompt card ─────────────────────────────────────────────────────────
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
const STEPS = [
  'Vista Sync', 'Office Team', 'Field Team', 'Orientation', 'Site Conditions', 'Scope & Bid',
  'Schedule', 'Labor Plan', 'Material Plan', 'Subcontracts', 'Rentals', 'MEP Equipment', 'Gen. Conditions', 'Contacts', 'Summary',
];

const ProgressBar: React.FC<{
  step: number;
  completedSteps: Set<number>;
  maxStepReached: number;
  onStepClick: (n: number) => void;
  onStartClick: () => void;
}> = ({ step, completedSteps, maxStepReached, onStepClick, onStartClick }) => (
  <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '0.875rem 2rem' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, maxWidth: 900, margin: '0 auto' }}>
      {/* Start bubble — navigates back to checklist overview */}
      <div
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: 'pointer' }}
        onClick={onStartClick}
        title="Back to checklist overview"
      >
        <div style={{
          width: 28, height: 28, borderRadius: '50%',
          background: '#94a3b8',
          color: 'white',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.72rem', fontWeight: 700, flexShrink: 0,
        }}>
          ⌂
        </div>
        <div style={{ fontSize: '0.65rem', color: '#94a3b8', fontWeight: 400, marginTop: 3, whiteSpace: 'nowrap' }}>
          Start
        </div>
      </div>
      <div style={{ flex: 1, height: 2, background: '#16a34a', margin: '0 4px', marginBottom: 18 }} />
      {STEPS.map((label, i) => {
        const num = i + 1;
        const done = completedSteps.has(num);
        const active = step === num;
        const visited = num <= maxStepReached;
        const clickable = (done || visited) && !active;
        return (
          <React.Fragment key={label}>
            <div
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: clickable ? 'pointer' : 'default' }}
              onClick={() => clickable && onStepClick(num)}
              title={clickable ? `Go to ${label}` : undefined}
            >
              <div style={{
                width: 28, height: 28, borderRadius: '50%',
                background: done ? '#16a34a' : active ? '#002356' : visited ? '#94a3b8' : '#e2e8f0',
                color: done || active || visited ? 'white' : '#94a3b8',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.75rem', fontWeight: 700, flexShrink: 0,
                transition: 'background 0.15s',
              }}>
                {done ? '✓' : num}
              </div>
              <div style={{ fontSize: '0.65rem', color: active ? '#002356' : done ? '#16a34a' : '#94a3b8', fontWeight: active || done ? 700 : 400, marginTop: 3, whiteSpace: 'nowrap', maxWidth: 70, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {label}
              </div>
            </div>
            {i < STEPS.length - 1 && (
              <div style={{ flex: 1, height: 2, background: done ? '#16a34a' : '#e2e8f0', margin: '0 4px', marginBottom: 18 }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  </div>
);

// ── Employee search hook ──────────────────────────────────────────────────────
const useEmpSearch = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EmpResult[]>([]);
  const [selected, setSelected] = useState<EmpResult | null>(null);
  const [showDrop, setShowDrop] = useState(false);

  useEffect(() => {
    if (query.length < 2) { setResults([]); setShowDrop(false); return; }
    api.get<EmpResult[]>(`/project-assignments/search-employees?q=${encodeURIComponent(query)}`)
      .then(r => { setResults(r.data); setShowDrop(true); })
      .catch(() => {});
  }, [query]);

  const select = (e: EmpResult) => { setSelected(e); setQuery(`${e.first_name} ${e.last_name}`); setShowDrop(false); };
  const reset = () => { setQuery(''); setSelected(null); setResults([]); setShowDrop(false); };
  const clearSel = () => setSelected(null);
  return { query, setQuery, results, selected, showDrop, setShowDrop, select, reset, clearSel };
};

// ── Vista context box ─────────────────────────────────────────────────────────
const VistaBox: React.FC<{ label: string; estCost?: number | null; jtdCost?: number | null; estHrs?: number | null; jtdHrs?: number | null }> =
  ({ label, estCost, jtdCost, estHrs, jtdHrs }) => (
    <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8, padding: '0.6rem 1rem', marginBottom: '1rem', fontSize: '0.8rem', color: '#0369a1' }}>
      <strong style={{ color: '#0c4a6e' }}>Vista — {label}</strong>
      {(estCost != null || jtdCost != null) && (
        <span style={{ marginLeft: 12 }}>Estimated: {fmtMoney(estCost)} · JTD: {fmtMoney(jtdCost)}</span>
      )}
      {(estHrs != null || jtdHrs != null) && (
        <span style={{ marginLeft: 12 }}>Est Hours: {fmtHrs(estHrs)} · JTD Hours: {fmtHrs(jtdHrs)}</span>
      )}
    </div>
  );

// ── Inline table helpers ──────────────────────────────────────────────────────
const colStyle: React.CSSProperties = { padding: '0.4rem 0.5rem', fontSize: '0.8rem', border: '1px solid #e2e8f0', borderRadius: 4, width: '100%', boxSizing: 'border-box' };
const thStyle: React.CSSProperties = { padding: '0.4rem 0.5rem', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', textAlign: 'left', textTransform: 'uppercase', letterSpacing: 0.4 };
const tdStyle: React.CSSProperties = { padding: '0.25rem 0.25rem' };

// ── Main wizard ───────────────────────────────────────────────────────────────
const PreJobWizard: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast, confirm } = useTitanFeedback();
  const qc = useQueryClient();

  const jumpToStep = parseInt(searchParams.get('step') ?? '', 10);

  const [step, setStepRaw] = useState(1);
  const [saving, setSaving] = useState(false);
  const [dateError, setDateError] = useState(false);

  const wizardKey = `pjc_wizard_step_${projectId}`;
  const completedKey = `pjc_completed_${projectId}`;
  const maxStepKey = `pjc_maxstep_${projectId}`;
  // Steps the user has explicitly marked incomplete — seeding must not override these
  const manuallyIncompleteKey = `pjc_manual_incomplete_${projectId}`;

  const [completedSteps, setCompletedStepsRaw] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem(`pjc_completed_${projectId}`);
      return new Set<number>(raw ? JSON.parse(raw) : []);
    } catch { return new Set<number>(); }
  });

  const [maxStepReached, setMaxStepReachedRaw] = useState<number>(() => {
    const fromNew = parseInt(localStorage.getItem(`pjc_maxstep_${projectId}`) ?? '', 10);
    if (!isNaN(fromNew) && fromNew > 0) return fromNew;
    // Fall back to legacy wizard-step key so returning users keep clickable steps
    const fromOld = parseInt(localStorage.getItem(`pjc_wizard_step_${projectId}`) ?? '', 10);
    return !isNaN(fromOld) && fromOld > 0 ? fromOld : 0;
  });

  const markStepComplete = (stepNum: number) => {
    setCompletedStepsRaw(prev => {
      const next = new Set([...prev, stepNum]);
      localStorage.setItem(completedKey, JSON.stringify([...next]));
      return next;
    });
    // Clear the manual-incomplete flag so seeding can re-add it if needed later
    try {
      const raw = localStorage.getItem(manuallyIncompleteKey);
      const set = new Set<number>(raw ? JSON.parse(raw) : []);
      set.delete(stepNum);
      localStorage.setItem(manuallyIncompleteKey, JSON.stringify([...set]));
    } catch { /**/ }
  };

  const unmarkStepComplete = (stepNum: number) => {
    setCompletedStepsRaw(prev => {
      const next = new Set(prev);
      next.delete(stepNum);
      localStorage.setItem(completedKey, JSON.stringify([...next]));
      return next;
    });
    // Record this as an explicit user choice so seeding doesn't restore it
    try {
      const raw = localStorage.getItem(manuallyIncompleteKey);
      const set = new Set<number>(raw ? JSON.parse(raw) : []);
      set.add(stepNum);
      localStorage.setItem(manuallyIncompleteKey, JSON.stringify([...set]));
    } catch { /**/ }
  };

  const setStep = (val: number | ((s: number) => number)) => {
    setStepRaw(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      if (next > 0) {
        localStorage.setItem(wizardKey, String(next));
        if (next > maxStepReached) {
          setMaxStepReachedRaw(next);
          localStorage.setItem(maxStepKey, String(next));
        }
      } else {
        localStorage.removeItem(wizardKey);
      }
      return next;
    });
  };

  // ── Draft state per section ──────────────────────────────────────────────
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [schedulingMode, setSchedulingMode] = useState<'summary' | 'cost_type' | 'phase'>('cost_type');
  const costStepsLocked = schedulingMode !== 'summary';
  const lockTooltip = `Controlled by ${schedulingMode === 'cost_type' ? 'Cost Type' : 'Phase'} scheduling — switch to Summary on the Schedule tab to edit here`;
  const [specialConditions, setSpecialConditions] = useState('');
  const [bidScopeNotes, setBidScopeNotes] = useState('');
  const [sowAttachments, setSowAttachments] = useState<{ id: number; filename: string }[]>([]);
  const sowInputRef = useRef<HTMLInputElement>(null);
  const [sowUploading, setSowUploading] = useState(false);
  const [laborApproach, setLaborApproach] = useState('');
  const [laborTrades, setLaborTrades] = useState<LaborTradeRow[]>(DEFAULT_LABOR_TRADES());
  const [materialApproach, setMaterialApproach] = useState('');
  const [materialItems, setMaterialItems] = useState<MaterialItemRow[]>([]);
  const [subApproach, setSubApproach] = useState('');
  const [subItems, setSubItems] = useState<SubcontractItemRow[]>([]);
  const [rentalApproach, setRentalApproach] = useState('');
  const [rentalItems, setRentalItems] = useState<GenericItemRow[]>([]);
  const [mepApproach, setMepApproach] = useState('');
  const [mepItems, setMepItems] = useState<GenericItemRow[]>([]);
  const [gcApproach, setGcApproach] = useState('');
  const [gcItems, setGcItems] = useState<GenericItemRow[]>([]);
  const [contacts, setContacts] = useState<OtherContact[]>([]);


  // ── Orientation step state ────────────────────────────────────────────────
  const [badgeRequired, setBadgeRequired] = useState(false);
  const [orientationRequired, setOrientationRequired] = useState(false);
  const [safetyTrainingRequired, setSafetyTrainingRequired] = useState(false);
  const [orientationLink, setOrientationLink] = useState('');
  const [orientationContactName, setOrientationContactName] = useState('');
  const [orientationContactPhone, setOrientationContactPhone] = useState('');
  const [orientationContactEmail, setOrientationContactEmail] = useState('');
  const [directions, setDirections] = useState('');
  const [parkingNotes, setParkingNotes] = useState('');
  const [siteSecurityUploading, setSiteSecurityUploading] = useState(false);
  const [siteSecurityAttachments, setSiteSecurityAttachments] = useState<{ id: number; filename: string }[]>([]);
  const siteMapInputRef = useRef<HTMLInputElement>(null);
  const checklistLoaded = useRef(false);
  const completedSeedRef = useRef(false);

  // ── Team step state ───────────────────────────────────────────────────────
  const empSearch = useEmpSearch();
  const [teamRole, setTeamRole] = useState('');
  const dropRef = useRef<HTMLDivElement>(null);

  // ── Field team nomination state ───────────────────────────────────────────
  const fieldEmpSearch = useEmpSearch();
  const [fieldRole, setFieldRole] = useState('');
  const [fieldTrade, setFieldTrade] = useState('');
  const [fieldNotes, setFieldNotes] = useState('');
  const fieldDropRef = useRef<HTMLDivElement>(null);

  // ── Nomination edit state ─────────────────────────────────────────────────
  const [editingNomId, setEditingNomId] = useState<number | null>(null);
  const [editNomRole, setEditNomRole] = useState('');
  const [editNomTrade, setEditNomTrade] = useState('');
  const [editNomNotes, setEditNomNotes] = useState('');

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) empSearch.setShowDrop(false);
      if (fieldDropRef.current && !fieldDropRef.current.contains(e.target as Node)) fieldEmpSearch.setShowDrop(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: readiness, isLoading: readinessLoading } = useQuery({
    queryKey: ['pjc-readiness', projectId],
    queryFn: () => preJobChecklistApi.readiness(Number(projectId)),
    enabled: !!projectId,
  });

  // Jump to a specific step if ?step=N is in the URL, or restore saved progress
  useEffect(() => {
    if (jumpToStep > 0 && jumpToStep <= STEPS.length) {
      setStep(jumpToStep);
      return;
    }
    const saved = parseInt(localStorage.getItem(wizardKey) ?? '', 10);
    if (saved > 0 && saved <= STEPS.length) setStep(saved);
    // else stays at 1 (default)
  }, []);

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then(r => r.data),
    enabled: !!projectId,
  });

  const { data: contract } = useQuery({
    queryKey: ['vistaContract', projectId],
    queryFn: () => vistaDataService.getContractByProjectId(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: costSummary } = useQuery({
    queryKey: ['phaseCodeCostSummary', projectId],
    queryFn: () => vistaDataService.getPhaseCodeCostSummary(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: assignments = [], isFetched: assignmentsFetched } = useQuery<ProjectAssignment[]>({
    queryKey: ['project-assignments', projectId],
    queryFn: () => projectAssignmentsApi.getByProject(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: checklist } = useQuery({
    queryKey: ['preJobChecklist', projectId],
    queryFn: () => preJobChecklistApi.get(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: phaseCodeDetail = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId)),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: phaseCodesMaterial = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId, 'ct2'],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId), { costType: 2 }),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: phaseCodesSubs = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId, 'ct3'],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId), { costType: 3 }),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: phaseCodesRental = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId, 'ct4'],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId), { costType: 4 }),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: phaseCodesMEP = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId, 'ct5'],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId), { costType: 5 }),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: phaseCodesGC = [] } = useQuery<PhaseCodeDetailRow[]>({
    queryKey: ['phaseCodeDetail', projectId, 'ct6'],
    queryFn: () => vistaDataService.getPhaseCodeDetail(Number(projectId), { costType: 6 }),
    enabled: !!projectId && !!readiness?.vistaLinked,
  });

  const { data: segmentCosts = [] } = useQuery<SegmentCosts[]>({
    queryKey: ['segmentCosts', projectId],
    queryFn: () => scheduleSegmentsService.getCosts(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: segmentsData } = useQuery<SegmentsResponse>({
    queryKey: ['scheduleSegments', projectId],
    queryFn: () => scheduleSegmentsService.getSegments(Number(projectId)),
    enabled: !!projectId,
  });

  const noEstCost = phaseCodeDetail.filter(p => !p.est_cost || p.est_cost === 0).length;
  const noProjectedCost = phaseCodeDetail.filter(p => !p.projected_cost || p.projected_cost === 0).length;
  const withEstCost = phaseCodeDetail.length - noEstCost;
  const withProjectedCost = phaseCodeDetail.length - noProjectedCost;
  const hasPhaseCodeWarnings = noEstCost > 0 || noProjectedCost > 0;

  // Pre-populate drafts from existing checklist — runs only once so background
  // refetches don't overwrite user edits mid-session
  useEffect(() => {
    if (!checklist) return;
    if (checklistLoaded.current) return;
    checklistLoaded.current = true;
    const pi = checklist.project_info;
    if (pi.special_conditions) setSpecialConditions(pi.special_conditions);
    if (pi.bid_scope_notes) setBidScopeNotes(pi.bid_scope_notes);
    if (pi.sow_attachments?.length) setSowAttachments(pi.sow_attachments);
    if (pi.other_contacts?.length) setContacts(pi.other_contacts);
    const lb = checklist.labor;
    if (lb.approach_notes) setLaborApproach(lb.approach_notes);
    if (lb.trades?.length) {
      setLaborTrades(lb.trades);
    }
    const mt = checklist.material;
    if (mt.approach_notes) setMaterialApproach(mt.approach_notes);
    if (mt.items?.length) setMaterialItems(mt.items);
    const sb = checklist.subcontracts;
    if (sb.approach_notes) setSubApproach(sb.approach_notes);
    if (sb.items?.length) setSubItems(sb.items);
    const rn = checklist.rental;
    if (rn.approach_notes) setRentalApproach(rn.approach_notes);
    if (rn.items?.length) setRentalItems(rn.items);
    const mp = checklist.mep_equipment;
    if (mp.approach_notes) setMepApproach(mp.approach_notes);
    if (mp.items?.length) setMepItems(mp.items);
    const gc = checklist.general_conditions;
    if (gc.approach_notes) setGcApproach(gc.approach_notes);
    if (gc.items?.length) setGcItems(gc.items);
    const or = checklist.orientation;
    if (or.badge_required !== undefined) setBadgeRequired(or.badge_required);
    if (or.orientation_required !== undefined) setOrientationRequired(or.orientation_required);
    if (or.safety_training_required !== undefined) setSafetyTrainingRequired(or.safety_training_required);
    if (or.orientation_link) setOrientationLink(or.orientation_link);
    if (or.contact_name) setOrientationContactName(or.contact_name);
    if (or.contact_phone) setOrientationContactPhone(or.contact_phone);
    if (or.contact_email) setOrientationContactEmail(or.contact_email);
    if (or.directions) setDirections(or.directions);
    if (or.parking_notes) setParkingNotes(or.parking_notes);
    if (or.site_security_attachments?.length) {
      setSiteSecurityAttachments(or.site_security_attachments);
    } else if (or.site_map_attachment_id) {
      setSiteSecurityAttachments([{ id: or.site_map_attachment_id, filename: or.site_map_filename ?? 'Site Map' }]);
    }
  }, [checklist]);

  // Supplement completedSteps from DB data once per mount — keeps wizard in sync with
  // the checklist home page. Merges rather than replaces so explicit "Finish Later"
  // choices made earlier in the same session are preserved.
  useEffect(() => {
    if (completedSeedRef.current) return;
    if (!checklist || !project || !assignmentsFetched) return;
    completedSeedRef.current = true;

    const dbComplete = new Set<number>();
    const pi = checklist.project_info;
    const or = checklist.orientation;

    if (readiness?.vistaLinked) dbComplete.add(1); // Vista Sync
    if (assignments.filter(a => (MGMT_ROLES as readonly string[]).includes(a.role ?? '')).length) dbComplete.add(2);
    if (assignments.filter(a => (FIELD_ROLES as readonly string[]).includes(a.role ?? '')).length) dbComplete.add(3);
    if (or.badge_required || or.orientation_required || or.safety_training_required ||
        or.orientation_link || or.contact_name || or.directions || or.parking_notes ||
        or.site_map_attachment_id || or.site_security_attachments?.length) dbComplete.add(4);
    if (pi.special_conditions) dbComplete.add(5);
    if (pi.bid_scope_notes || pi.sow_attachments?.length) dbComplete.add(6);
    if ((project.start_date || project.end_date) && project.scheduling_mode) dbComplete.add(7); // Schedule
    if (checklist.labor.trades?.length || checklist.labor.approach_notes) dbComplete.add(8);
    if (checklist.material.items?.length || checklist.material.approach_notes) dbComplete.add(9);
    if (checklist.subcontracts.items?.length || checklist.subcontracts.approach_notes) dbComplete.add(10);
    if (checklist.rental.items?.length || checklist.rental.approach_notes) dbComplete.add(11);
    if (checklist.mep_equipment.items?.length || checklist.mep_equipment.approach_notes) dbComplete.add(12);
    if (checklist.general_conditions.items?.length || checklist.general_conditions.approach_notes) dbComplete.add(13);
    if (pi.other_contacts?.length) dbComplete.add(14);

    if (dbComplete.size === 0) return;

    // Don't re-add steps the user has explicitly marked incomplete
    let manuallyIncomplete = new Set<number>();
    try {
      const raw = localStorage.getItem(manuallyIncompleteKey);
      manuallyIncomplete = new Set<number>(raw ? JSON.parse(raw) : []);
    } catch { /**/ }

    setCompletedStepsRaw(prev => {
      const next = new Set(prev);
      let changed = false;
      dbComplete.forEach(s => {
        if (!next.has(s) && !manuallyIncomplete.has(s)) { next.add(s); changed = true; }
      });
      if (!changed) return prev;
      localStorage.setItem(completedKey, JSON.stringify([...next]));
      return next;
    });

    // If any checklist data exists, unlock all steps so newly-added steps (Rentals, MEP, GC)
    // are always accessible on existing projects.
    const newMax = STEPS.length + 1;
    if (newMax > maxStepReached) {
      setMaxStepReachedRaw(newMax);
      localStorage.setItem(maxStepKey, String(newMax));
    }
  }, [checklist, project, assignments, assignmentsFetched, readiness]);

  // Pre-populate labor trades from Vista segment data when no saved trades exist
  useEffect(() => {
    if (!segmentCosts.length || checklist === undefined) return;
    if (checklist?.labor?.trades?.length) return;
    const rows: LaborTradeRow[] = SEGMENT_DEFINITIONS
      .filter(s => s.isLabor)
      .flatMap(s => {
        const c = segmentCosts.find(x => x.segment_key === s.key);
        if (!c?.est_hours) return [];
        const estRate = c.est_cost && c.est_hours > 0 ? Math.round(c.est_cost / c.est_hours) : undefined;
        return [{ id: uid(), trade: s.label, segment_key: s.key, est_hours: c.est_hours, est_rate: estRate, notes: '' }];
      });
    if (rows.length > 0) setLaborTrades(rows);
  }, [segmentCosts, checklist]);

  // Pre-populate material items from Vista cost type 2 phase codes
  useEffect(() => {
    if (!phaseCodesMaterial.length || checklist === undefined) return;
    if (checklist?.material?.items?.length) return;
    const rows: MaterialItemRow[] = phaseCodesMaterial
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setMaterialItems(rows);
  }, [phaseCodesMaterial, checklist]);

  // Pre-populate subcontract items from Vista cost type 3 phase codes
  useEffect(() => {
    if (!phaseCodesSubs.length || checklist === undefined) return;
    if (checklist?.subcontracts?.items?.length) return;
    const rows: SubcontractItemRow[] = phaseCodesSubs
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, subcontractor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setSubItems(rows);
  }, [phaseCodesSubs, checklist]);

  // Pre-populate rental items from Vista cost type 4 phase codes
  useEffect(() => {
    if (!phaseCodesRental.length || checklist === undefined) return;
    if (checklist?.rental?.items?.length) return;
    const rows: GenericItemRow[] = phaseCodesRental
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setRentalItems(rows);
  }, [phaseCodesRental, checklist]);

  // Pre-populate MEP equipment items from Vista cost type 5 phase codes
  useEffect(() => {
    if (!phaseCodesMEP.length || checklist === undefined) return;
    if (checklist?.mep_equipment?.items?.length) return;
    const rows: GenericItemRow[] = phaseCodesMEP
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setMepItems(rows);
  }, [phaseCodesMEP, checklist]);

  // Pre-populate general conditions items from Vista cost type 6 phase codes
  useEffect(() => {
    if (!phaseCodesGC.length || checklist === undefined) return;
    if (checklist?.general_conditions?.items?.length) return;
    const rows: GenericItemRow[] = phaseCodesGC
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setGcItems(rows);
  }, [phaseCodesGC, checklist]);

  useEffect(() => {
    if (project) {
      const s = project.effective_start_date ?? project.start_date;
      const e = project.effective_end_date ?? project.end_date;
      if (!startDate && s) setStartDate(s.slice(0, 10));
      if (!endDate && e) setEndDate(e.slice(0, 10));
      if (project.scheduling_mode) setSchedulingMode(project.scheduling_mode);
    }
  }, [project]);

  // ── Office team ───────────────────────────────────────────────────────────
  const officeAssignments = assignments.filter(a => a.role && (MGMT_ROLES as readonly string[]).includes(a.role));
  const fieldNominations = assignments.filter(a => a.role && (FIELD_ROLES as readonly string[]).includes(a.role));

  const addTeamMutation = useMutation({
    mutationFn: () => {
      if (!empSearch.selected || !teamRole) throw new Error('Select employee and role');
      return projectAssignmentsApi.addToProject(Number(projectId), {
        employeeId: empSearch.selected!.id,
        role: teamRole,
        status: 'active',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-assignments', projectId] });
      empSearch.reset();
      setTeamRole('');
      toast.success('Team member added');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error ?? 'Failed to add member'),
  });

  const nominateFieldMutation = useMutation({
    mutationFn: () => {
      if (!fieldEmpSearch.selected || !fieldRole) throw new Error('Select employee and role');
      return projectAssignmentsApi.addToProject(Number(projectId), {
        employeeId: fieldEmpSearch.selected!.id,
        role: fieldRole,
        trade: fieldTrade || undefined,
        notes: fieldNotes || undefined,
        status: 'planned',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-assignments', projectId] });
      fieldEmpSearch.reset();
      setFieldRole('');
      setFieldTrade('');
      setFieldNotes('');
      toast.success('Field nomination submitted — pending labor coordinator approval');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error ?? 'Failed to submit nomination'),
  });

  const patchNomMutation = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Partial<ProjectAssignment> }) =>
      projectAssignmentsApi.patchAssignment(id, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-assignments', projectId] });
      setEditingNomId(null);
      toast.success('Nomination updated');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error ?? 'Failed to update nomination'),
  });

  const deleteNomMutation = useMutation({
    mutationFn: (id: number) => projectAssignmentsApi.deleteAssignment(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-assignments', projectId] });
      toast.success('Nomination removed');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error ?? 'Failed to remove nomination'),
  });

  // ── Schedule segment mutations (used by embedded CostTypeSchedule) ─────────
  const segmentUpdateMutation = useMutation({
    mutationFn: ({ key, data }: { key: string; data: { start_date: string | null; end_date: string | null; contour_type?: string } }) =>
      scheduleSegmentsService.updateSegment(Number(projectId), key, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduleSegments', projectId] });
      qc.invalidateQueries({ queryKey: ['segmentCosts', projectId] });
    },
  });

  const initSegmentsMutation = useMutation({
    mutationFn: () => scheduleSegmentsService.initialize(Number(projectId)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scheduleSegments', projectId] }),
  });

  const handleSegmentUpdate = useCallback(
    (key: string, data: { start_date: string | null; end_date: string | null; contour_type?: string; weekly_hours?: number | null }) => {
      segmentUpdateMutation.mutate({ key, data });
    },
    [segmentUpdateMutation]
  );

  // ── Step save handlers ────────────────────────────────────────────────────
  const saveCurrentStep = async () => {
    const pid = Number(projectId);
    const existingPi = checklist?.project_info ?? {};

    switch (step) {
      case 1: break; // Vista Sync — read only
      case 2: break; // office team saves live per-add
      case 3: break; // field nominations save live per-submit
      case 4:
        await preJobChecklistApi.updateSection(pid, 'orientation', {
          badge_required: badgeRequired,
          orientation_required: orientationRequired,
          safety_training_required: safetyTrainingRequired,
          orientation_link: orientationLink || undefined,
          contact_name: orientationContactName || undefined,
          contact_phone: orientationContactPhone || undefined,
          contact_email: orientationContactEmail || undefined,
          directions: directions || undefined,
          parking_notes: parkingNotes || undefined,
          site_security_attachments: siteSecurityAttachments.length ? siteSecurityAttachments : undefined,
          site_map_attachment_id: siteSecurityAttachments[0]?.id ?? undefined,
          site_map_filename: siteSecurityAttachments[0]?.filename ?? undefined,
        });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 5:
        await preJobChecklistApi.updateSection(pid, 'project_info', { ...existingPi, special_conditions: specialConditions });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 6:
        await preJobChecklistApi.updateSection(pid, 'project_info', { ...(checklist?.project_info ?? {}), bid_scope_notes: bidScopeNotes, sow_attachments: sowAttachments.length ? sowAttachments : undefined });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 7: // Schedule — dates + mode
        await projectsApi.update(pid, { start_date: startDate || undefined, end_date: endDate || undefined });
        if (contract?.id && (startDate || endDate)) {
          await vistaDataService.updateProjectionOverrides(contract.id, {
            user_adjusted_start_date: startDate || undefined,
            user_adjusted_end_date: endDate || undefined,
          });
        }
        await api.patch(`/projects/${pid}/summary-dates`, { scheduling_mode: schedulingMode });
        qc.invalidateQueries({ queryKey: ['project', projectId] });
        break;
      case 8:
        await preJobChecklistApi.updateSection(pid, 'labor', { approach_notes: laborApproach, trades: laborTrades });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 9:
        await preJobChecklistApi.updateSection(pid, 'material', { approach_notes: materialApproach, items: materialItems });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 10:
        await preJobChecklistApi.updateSection(pid, 'subcontracts', { approach_notes: subApproach, items: subItems });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 11:
        await preJobChecklistApi.updateSection(pid, 'rental', { approach_notes: rentalApproach, items: rentalItems });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 12:
        await preJobChecklistApi.updateSection(pid, 'mep_equipment', { approach_notes: mepApproach, items: mepItems });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 13:
        await preJobChecklistApi.updateSection(pid, 'general_conditions', { approach_notes: gcApproach, items: gcItems });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
      case 14:
        await preJobChecklistApi.updateSection(pid, 'project_info', { ...(checklist?.project_info ?? {}), other_contacts: contacts });
        qc.invalidateQueries({ queryKey: ['preJobChecklist', projectId] });
        break;
    }
  };

  const handleMarkComplete = async () => {
    if (step === 7 && (!startDate || !endDate)) {
      setDateError(true);
      return;
    }
    setDateError(false);
    setSaving(true);
    try {
      await saveCurrentStep();
      markStepComplete(step);
      setStep(s => s + 1);
      window.scrollTo(0, 0);
    } catch {
      toast.error('Failed to save — check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinishLater = async () => {
    setSaving(true);
    try {
      await saveCurrentStep();
      setStep(s => s + 1);
      window.scrollTo(0, 0);
    } catch {
      toast.error('Failed to save — check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => { setStep(s => Math.max(0, s - 1)); window.scrollTo(0, 0); };

  // ── Vista reset helpers ───────────────────────────────────────────────────
  const resetMaterialFromVista = () => {
    const rows: MaterialItemRow[] = phaseCodesMaterial
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setMaterialItems(rows);
  };
  const resetSubsFromVista = () => {
    const rows: SubcontractItemRow[] = phaseCodesSubs
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, subcontractor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setSubItems(rows);
  };
  const resetRentalsFromVista = () => {
    const rows: GenericItemRow[] = phaseCodesRental
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setRentalItems(rows);
  };
  const resetMEPFromVista = () => {
    const rows: GenericItemRow[] = phaseCodesMEP
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setMepItems(rows);
  };
  const resetGCFromVista = () => {
    const rows: GenericItemRow[] = phaseCodesGC
      .filter(p => p.phase_description)
      .map(p => ({ id: uid(), description: `${p.phase} — ${p.phase_description}`, est_cost: p.est_cost || undefined, jtd_cost: p.jtd_cost || undefined, projected_cost: p.projected_cost || undefined, vendor: '', lead_time: '', notes: '' }));
    if (rows.length > 0) setGcItems(rows);
  };

  // ── Render helpers for generic item tables ────────────────────────────────
  const renderLaborTable = () => {
    const estCell: React.CSSProperties = { ...tdStyle, background: '#eff6ff', textAlign: 'right', paddingRight: 8, fontWeight: 600, color: '#1d4ed8', fontSize: '0.8rem', whiteSpace: 'nowrap' };
    const subLabel: React.CSSProperties = { fontSize: '0.65rem', color: '#94a3b8', marginBottom: 1 };
    const computed: React.CSSProperties = { fontSize: '0.68rem', color: '#059669', marginTop: 2, fontWeight: 600 };

    const updateHours = (i: number, goalHrs: number | undefined) => {
      const est = laborTrades[i].est_hours;
      const pct = (goalHrs != null && est) ? Math.round((est - goalHrs) / est * 1000) / 10 : undefined;
      setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, goal_hours: goalHrs, hours_pct_savings: pct } : r));
    };
    const updatePct = (i: number, pct: number | undefined) => {
      const est = laborTrades[i].est_hours;
      const hrs = (pct != null && est) ? Math.round(est * (1 - pct / 100)) : undefined;
      setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, hours_pct_savings: pct, goal_hours: hrs } : r));
    };
    const updateRate = (i: number, rate: number | undefined) => {
      const est = laborTrades[i].est_rate;
      const pct = (rate != null && est) ? Math.round((est - rate) / est * 1000) / 10 : undefined;
      setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, target_rate: rate, rate_pct_below: pct } : r));
    };
    const updateRatePct = (i: number, pct: number | undefined) => {
      const est = laborTrades[i].est_rate;
      const rate = (pct != null && est) ? Math.round(est * (1 - pct / 100) * 100) / 100 : undefined;
      setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, rate_pct_below: pct, target_rate: rate } : r));
    };

    return (
      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: 680 }}>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              <th style={thStyle}>Trade</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Est Hrs</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Avg Est $/Hr</th>
              <th style={thStyle}>Goal Hrs / % Savings</th>
              <th style={thStyle}>Target $/Hr / % Below</th>
              <th style={thStyle}>Notes</th>
              <th style={thStyle} />
            </tr>
          </thead>
          <tbody>
            {laborTrades.map((row, i) => (
              <tr key={row.id}>
                <td style={tdStyle}><input style={colStyle} value={row.trade} onChange={e => setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, trade: e.target.value } : r))} /></td>
                <td style={estCell}>{row.est_hours != null ? Math.round(row.est_hours).toLocaleString('en-US') : '—'}</td>
                <td style={estCell}>{row.est_rate != null ? `$${row.est_rate.toFixed(2)}` : '—'}</td>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1 }}>
                      <div style={subLabel}>Goal Hrs</div>
                      <input style={colStyle} type="text" inputMode="numeric"
                        value={row.goal_hours != null ? row.goal_hours.toLocaleString('en-US') : ''}
                        onChange={e => { const n = Number(e.target.value.replace(/,/g, '')); updateHours(i, e.target.value.replace(/,/g, '') ? (isNaN(n) ? undefined : n) : undefined); }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={subLabel}>% Savings</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <input style={{ ...colStyle, flex: 1 }} type="number" min={0} max={100} step={0.1}
                          value={row.hours_pct_savings ?? ''}
                          onChange={e => updatePct(i, e.target.value ? Number(e.target.value) : undefined)} />
                        <span style={{ color: '#64748b', fontSize: '0.72rem' }}>%</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1 }}>
                      <div style={subLabel}>Target $/Hr</div>
                      <input style={colStyle} type="number" min={0} step={0.01}
                        value={row.target_rate ?? ''}
                        onChange={e => updateRate(i, e.target.value ? Number(e.target.value) : undefined)} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={subLabel}>% Below</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <input style={{ ...colStyle, flex: 1 }} type="number" min={0} max={100} step={0.1}
                          value={row.rate_pct_below ?? ''}
                          onChange={e => updateRatePct(i, e.target.value ? Number(e.target.value) : undefined)} />
                        <span style={{ color: '#64748b', fontSize: '0.72rem' }}>%</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td style={tdStyle}><input style={colStyle} value={row.notes ?? ''} onChange={e => setLaborTrades(lt => lt.map((r, j) => j === i ? { ...r, notes: e.target.value } : r))} /></td>
                <td style={tdStyle}><button style={delBtn} onClick={() => setLaborTrades(lt => lt.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button style={addRowBtn} onClick={() => setLaborTrades(lt => [...lt, { id: uid(), trade: '', notes: '' }])}>+ Add Trade</button>
      </div>
    );
  };

  const renderMaterialTable = (locked = false) => {
    const vistaCell: React.CSSProperties = { ...tdStyle, background: '#eff6ff', textAlign: 'right', paddingRight: 8, fontWeight: 600, color: '#1d4ed8', fontSize: '0.8rem', whiteSpace: 'nowrap' };
    const fmtC = (n: number | undefined) => n != null ? `$${Math.round(n).toLocaleString('en-US')}` : '—';
    const outcomeColors = { under: '#16a34a', on: '#2563eb', over: '#dc2626' };
    const outcomeLabels = { under: 'Under', on: 'On', over: 'Over' };
    const lockedInput: React.CSSProperties = locked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {};
    return (
      <div style={{ marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '18%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '30%' }} />
            <col style={{ width: '3%' }} />
          </colgroup>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              <th style={thStyle}>Phase / Category</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Est. Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>JTD Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Proj. Cost</th>
              <th style={{ ...thStyle, textAlign: 'center' }}><div>Expected Outcome</div><div style={{ fontWeight: 400, color: '#94a3b8', fontSize: '0.65rem', textTransform: 'none', letterSpacing: 0 }}>Budget</div></th>
              <th style={thStyle}>Key Vendor</th>
              <th style={thStyle}>Lead Time</th>
              <th style={thStyle}>Notes</th>
              <th style={thStyle} />
            </tr>
          </thead>
          <tbody>
            {materialItems.map((row, i) => (
              <tr key={row.id}>
                <td style={tdStyle}><input style={{ ...colStyle, width: '100%', ...lockedInput }} value={row.description} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setMaterialItems(m => m.map((r, j) => j === i ? { ...r, description: e.target.value } : r))} /></td>
                <td style={vistaCell}>{fmtC(row.est_cost)}</td>
                <td style={vistaCell}>{fmtC(row.jtd_cost)}</td>
                <td style={vistaCell}>{fmtC(row.projected_cost)}</td>
                <td style={{ ...tdStyle, verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }} title={locked ? lockTooltip : undefined}>
                    {(['under', 'on', 'over'] as const).map(val => (
                      <label key={val} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', cursor: locked ? 'not-allowed' : 'pointer', color: locked ? '#9ca3af' : outcomeColors[val], fontWeight: row.expected_outcome === val ? 700 : 400, whiteSpace: 'nowrap' }}>
                        <input type="radio" name={`outcome-mat-${row.id}`} value={val} checked={row.expected_outcome === val} disabled={locked} onChange={() => setMaterialItems(m => m.map((r, j) => j === i ? { ...r, expected_outcome: val } : r))} style={{ cursor: locked ? 'not-allowed' : 'pointer' }} />
                        {outcomeLabels[val]}
                      </label>
                    ))}
                  </div>
                </td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.vendor ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setMaterialItems(m => m.map((r, j) => j === i ? { ...r, vendor: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.lead_time ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setMaterialItems(m => m.map((r, j) => j === i ? { ...r, lead_time: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.notes ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setMaterialItems(m => m.map((r, j) => j === i ? { ...r, notes: e.target.value } : r))} /></td>
                <td style={tdStyle}>{!locked && <button style={delBtn} onClick={() => setMaterialItems(m => m.filter((_, j) => j !== i))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!locked && <button style={addRowBtn} onClick={() => setMaterialItems(m => [...m, { id: uid(), description: '', vendor: '', lead_time: '', notes: '' }])}>+ Add Category</button>}
      </div>
    );
  };

  const renderSubTable = (locked = false) => {
    const vistaCell: React.CSSProperties = { ...tdStyle, background: '#eff6ff', textAlign: 'right', paddingRight: 8, fontWeight: 600, color: '#1d4ed8', fontSize: '0.8rem', whiteSpace: 'nowrap' };
    const fmtC = (n: number | undefined) => n != null ? `$${Math.round(n).toLocaleString('en-US')}` : '—';
    const outcomeColors = { under: '#16a34a', on: '#2563eb', over: '#dc2626' };
    const outcomeLabels = { under: 'Under', on: 'On', over: 'Over' };
    const lockedInput: React.CSSProperties = locked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {};
    return (
      <div style={{ marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '18%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '30%' }} />
            <col style={{ width: '3%' }} />
          </colgroup>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              <th style={thStyle}>Phase / Category</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Est. Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>JTD Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Proj. Cost</th>
              <th style={{ ...thStyle, textAlign: 'center' }}><div>Expected Outcome</div><div style={{ fontWeight: 400, color: '#94a3b8', fontSize: '0.65rem', textTransform: 'none', letterSpacing: 0 }}>Budget</div></th>
              <th style={thStyle}>Subcontractor</th>
              <th style={thStyle}>Lead Time</th>
              <th style={thStyle}>Notes</th>
              <th style={thStyle} />
            </tr>
          </thead>
          <tbody>
            {subItems.map((row, i) => (
              <tr key={row.id}>
                <td style={tdStyle}><input style={{ ...colStyle, width: '100%', ...lockedInput }} value={row.description} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setSubItems(s => s.map((r, j) => j === i ? { ...r, description: e.target.value } : r))} /></td>
                <td style={vistaCell}>{fmtC(row.est_cost)}</td>
                <td style={vistaCell}>{fmtC(row.jtd_cost)}</td>
                <td style={vistaCell}>{fmtC(row.projected_cost)}</td>
                <td style={{ ...tdStyle, verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }} title={locked ? lockTooltip : undefined}>
                    {(['under', 'on', 'over'] as const).map(val => (
                      <label key={val} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', cursor: locked ? 'not-allowed' : 'pointer', color: locked ? '#9ca3af' : outcomeColors[val], fontWeight: row.expected_outcome === val ? 700 : 400, whiteSpace: 'nowrap' }}>
                        <input type="radio" name={`outcome-sub-${row.id}`} value={val} checked={row.expected_outcome === val} disabled={locked} onChange={() => setSubItems(s => s.map((r, j) => j === i ? { ...r, expected_outcome: val } : r))} style={{ cursor: locked ? 'not-allowed' : 'pointer' }} />
                        {outcomeLabels[val]}
                      </label>
                    ))}
                  </div>
                </td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.subcontractor ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setSubItems(s => s.map((r, j) => j === i ? { ...r, subcontractor: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.lead_time ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setSubItems(s => s.map((r, j) => j === i ? { ...r, lead_time: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.notes ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setSubItems(s => s.map((r, j) => j === i ? { ...r, notes: e.target.value } : r))} /></td>
                <td style={tdStyle}>{!locked && <button style={delBtn} onClick={() => setSubItems(s => s.filter((_, j) => j !== i))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!locked && <button style={addRowBtn} onClick={() => setSubItems(s => [...s, { id: uid(), description: '', subcontractor: '', lead_time: '', notes: '' }])}>+ Add Subcontractor</button>}
      </div>
    );
  };

  const renderGenericTable = (
    items: GenericItemRow[],
    setItems: React.Dispatch<React.SetStateAction<GenericItemRow[]>>,
    addLabel: string,
    locked = false,
  ) => {
    const vistaCell: React.CSSProperties = { ...tdStyle, background: '#eff6ff', textAlign: 'right', paddingRight: 8, fontWeight: 600, color: '#1d4ed8', fontSize: '0.8rem', whiteSpace: 'nowrap' };
    const fmtC = (n: number | undefined) => n != null ? `$${Math.round(n).toLocaleString('en-US')}` : '—';
    const outcomeColors = { under: '#16a34a', on: '#2563eb', over: '#dc2626' };
    const outcomeLabels = { under: 'Under', on: 'On', over: 'Over' };
    const lockedInput: React.CSSProperties = locked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {};
    return (
      <div style={{ marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '18%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '30%' }} />
            <col style={{ width: '3%' }} />
          </colgroup>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              <th style={thStyle}>Phase / Category</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Est. Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>JTD Cost</th>
              <th style={{ ...thStyle, background: '#eff6ff', color: '#1d4ed8', textAlign: 'right' }}>Proj. Cost</th>
              <th style={{ ...thStyle, textAlign: 'center' }}><div>Expected Outcome</div><div style={{ fontWeight: 400, color: '#94a3b8', fontSize: '0.65rem', textTransform: 'none', letterSpacing: 0 }}>Budget</div></th>
              <th style={thStyle}>Key Vendor</th>
              <th style={thStyle}>Lead Time</th>
              <th style={thStyle}>Notes</th>
              <th style={thStyle} />
            </tr>
          </thead>
          <tbody>
            {items.map((row, i) => (
              <tr key={row.id}>
                <td style={tdStyle}><input style={{ ...colStyle, width: '100%', ...lockedInput }} value={row.description} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setItems(it => it.map((r, j) => j === i ? { ...r, description: e.target.value } : r))} /></td>
                <td style={vistaCell}>{fmtC(row.est_cost)}</td>
                <td style={vistaCell}>{fmtC(row.jtd_cost)}</td>
                <td style={vistaCell}>{fmtC(row.projected_cost)}</td>
                <td style={{ ...tdStyle, verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }} title={locked ? lockTooltip : undefined}>
                    {(['under', 'on', 'over'] as const).map(val => (
                      <label key={val} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', cursor: locked ? 'not-allowed' : 'pointer', color: locked ? '#9ca3af' : outcomeColors[val], fontWeight: row.expected_outcome === val ? 700 : 400, whiteSpace: 'nowrap' }}>
                        <input type="radio" name={`outcome-gen-${row.id}`} value={val} checked={row.expected_outcome === val} disabled={locked} onChange={() => setItems(it => it.map((r, j) => j === i ? { ...r, expected_outcome: val } : r))} style={{ cursor: locked ? 'not-allowed' : 'pointer' }} />
                        {outcomeLabels[val]}
                      </label>
                    ))}
                  </div>
                </td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.vendor ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setItems(it => it.map((r, j) => j === i ? { ...r, vendor: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.lead_time ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setItems(it => it.map((r, j) => j === i ? { ...r, lead_time: e.target.value } : r))} /></td>
                <td style={tdStyle}><input style={{ ...colStyle, ...lockedInput }} value={row.notes ?? ''} disabled={locked} title={locked ? lockTooltip : undefined} onChange={e => setItems(it => it.map((r, j) => j === i ? { ...r, notes: e.target.value } : r))} /></td>
                <td style={tdStyle}>{!locked && <button style={delBtn} onClick={() => setItems(it => it.filter((_, j) => j !== i))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!locked && <button style={addRowBtn} onClick={() => setItems(it => [...it, { id: uid(), description: '', vendor: '', lead_time: '', notes: '' }])}>{addLabel}</button>}
      </div>
    );
  };

  const renderContactsTable = () => (
    <div style={{ overflowX: 'auto', marginTop: 8 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
        <thead>
          <tr style={{ background: '#f8fafc' }}>
            <th style={thStyle}>Role</th>
            <th style={thStyle}>Name</th>
            <th style={thStyle}>Phone</th>
            <th style={thStyle}>Email</th>
            <th style={thStyle} />
          </tr>
        </thead>
        <tbody>
          {contacts.map((c, i) => (
            <tr key={c.id}>
              <td style={tdStyle}><input style={colStyle} value={c.role} placeholder="GC Super, Architect…" onChange={e => setContacts(cs => cs.map((r, j) => j === i ? { ...r, role: e.target.value } : r))} /></td>
              <td style={tdStyle}><input style={colStyle} value={c.name} onChange={e => setContacts(cs => cs.map((r, j) => j === i ? { ...r, name: e.target.value } : r))} /></td>
              <td style={tdStyle}><input style={colStyle} value={c.phone ?? ''} onChange={e => setContacts(cs => cs.map((r, j) => j === i ? { ...r, phone: e.target.value } : r))} /></td>
              <td style={tdStyle}><input style={colStyle} value={c.email ?? ''} onChange={e => setContacts(cs => cs.map((r, j) => j === i ? { ...r, email: e.target.value } : r))} /></td>
              <td style={tdStyle}><button style={delBtn} onClick={() => setContacts(cs => cs.filter((_, j) => j !== i))}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button style={addRowBtn} onClick={() => setContacts(cs => [...cs, { id: uid(), role: '', name: '', phone: '', email: '' }])}>+ Add Contact</button>
    </div>
  );

  const lockBanner = (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#fefce8', border: '1px solid #fde68a', borderRadius: 8, padding: '0.65rem 1rem', marginBottom: '1rem', fontSize: '0.82rem', color: '#92400e' }}>
      <span style={{ fontSize: '1rem', lineHeight: 1.2 }}>🔒</span>
      <div>
        <strong>Read-only — {schedulingMode === 'cost_type' ? 'Cost Type' : 'Phase'} scheduling is active.</strong>
        {' '}These line items are derived from Vista and cannot be edited here. To edit manually, go to the <strong>Schedule tab</strong> and switch the schedule mode to <strong>Summary</strong>.
      </div>
    </div>
  );

  // ── Step content ──────────────────────────────────────────────────────────
  const renderStepContent = () => {
    switch (step) {

      // GATE SCREEN
      case 0: {
        const vistaOk = readiness?.vistaLinked ?? false;
        const projOk = readiness?.hasProjection ?? false;
        return (
          <div style={{ maxWidth: 560, margin: '0 auto', padding: '2rem 1rem' }}>
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
              <div style={{ fontSize: '3rem', marginBottom: 8 }}>📋</div>
              <h2 style={{ color: '#002356', margin: 0 }}>Pre-Job Checklist Setup</h2>
              <p style={{ color: '#64748b', marginTop: 8 }}>
                Titan will guide you through the pre-job checklist for <strong>{project?.name ?? 'this project'}</strong>.
                Before we start, two things need to be in place.
              </p>
            </div>

            {readinessLoading ? (
              <p style={{ textAlign: 'center', color: '#94a3b8' }}>Checking prerequisites…</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: '2rem' }}>
                <GateItem
                  done={vistaOk}
                  label="Vista estimate uploaded"
                  detail={vistaOk
                    ? `Contract ${readiness?.vistaContractNumber ?? ''} — estimate on file.`
                    : 'The estimate needs to be uploaded to Vista with a non-zero contract amount and linked to this project.'}
                  actionLabel={undefined}
                  actionHref={undefined}
                />
                <GateItem
                  done={projOk}
                  label="First Vista projection completed"
                  detail={projOk ? 'Projected costs are on file from Vista.' : 'The PM needs to complete the first projection in Vista so projected costs are populated before starting the pre-job checklist.'}
                  actionLabel={undefined}
                  actionHref={undefined}
                />
              </div>
            )}

            {/* Phase code advisory — shown whenever Vista is linked */}
            {readiness?.vistaLinked && phaseCodeDetail.length > 0 && (
              <div style={{
                background: hasPhaseCodeWarnings ? '#fffbeb' : '#f0fdf4',
                border: `1px solid ${hasPhaseCodeWarnings ? '#fde68a' : '#bbf7d0'}`,
                borderRadius: 10, padding: '1rem 1.25rem', marginBottom: '1.5rem',
              }}>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: hasPhaseCodeWarnings ? '#92400e' : '#166534', marginBottom: 6 }}>
                  {hasPhaseCodeWarnings ? '⚠️ Phase Code Gaps Detected' : '✅ Phase Codes Look Good'}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#475569', lineHeight: 1.6 }}>
                  <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: 8 }}>
                    <span><strong style={{ color: '#002356' }}>{phaseCodeDetail.length}</strong> phase codes</span>
                    <span><strong style={{ color: withEstCost === phaseCodeDetail.length ? '#166534' : '#b45309' }}>{withEstCost}</strong> with estimated cost</span>
                    <span><strong style={{ color: withProjectedCost === phaseCodeDetail.length ? '#166534' : '#b45309' }}>{withProjectedCost}</strong> with projected cost</span>
                  </div>
                  {noEstCost > 0 && (
                    <div style={{ color: '#b45309' }}>
                      {noEstCost} phase code{noEstCost !== 1 ? 's have' : ' has'} no estimated cost — these won't show up in labor or material budgets.
                    </div>
                  )}
                  {noProjectedCost > 0 && (
                    <div style={{ color: '#b45309', marginTop: 4 }}>
                      {noProjectedCost} phase code{noProjectedCost !== 1 ? 's have' : ' has'} no projected cost — the first Vista projection may not cover all codes yet.
                    </div>
                  )}
                  {!hasPhaseCodeWarnings && (
                    <div style={{ color: '#166534' }}>All phase codes have estimated and projected costs.</div>
                  )}
                </div>
              </div>
            )}

            <div style={{ textAlign: 'center' }}>
              <button
                disabled={!readiness?.ready}
                onClick={() => { setStep(1); window.scrollTo(0, 0); }}
                style={{
                  background: readiness?.ready ? 'linear-gradient(135deg, #002356 0%, #004080 100%)' : '#e2e8f0',
                  color: readiness?.ready ? 'white' : '#94a3b8',
                  border: 'none', borderRadius: '0.375rem', padding: '0.5rem 1.25rem',
                  fontSize: '0.875rem', fontWeight: 600, cursor: readiness?.ready ? 'pointer' : 'not-allowed',
                  transition: 'opacity 0.15s',
                }}
              >
                {readiness?.ready ? 'Start Pre-Job Checklist →' : 'Prerequisites not met'}
              </button>
              {readiness?.ready && (
                <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: 8 }}>
                  This will take about 10–15 minutes to complete all sections.
                </p>
              )}
            </div>
          </div>
        );
      }

      // STEP 1 — VISTA SYNC
      case 1: {
        const linked = readiness?.vistaLinked;
        const hasProjection = readiness?.hasProjection;
        return (
          <div>
            <TitanCard
              question="Confirm Vista is synced before we begin."
              hint="The Vista sync pulls phase codes, cost data, and contract info into this checklist. If Vista is not linked yet, contact your project coordinator."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{
                background: linked ? '#f0fdf4' : '#fef2f2',
                border: `1px solid ${linked ? '#bbf7d0' : '#fecaca'}`,
                borderRadius: 10, padding: '1rem 1.25rem',
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <div style={{ fontSize: '1.5rem' }}>{linked ? '✅' : '❌'}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem', color: linked ? '#166534' : '#991b1b' }}>
                    {linked ? 'Vista Linked' : 'Vista Not Linked'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: linked ? '#166534' : '#991b1b', marginTop: 2 }}>
                    {linked ? `Contract: ${readiness?.vistaContractNumber || '—'}` : 'This project has no Vista contract linked.'}
                  </div>
                </div>
              </div>
              <div style={{
                background: hasProjection ? '#f0fdf4' : '#fffbeb',
                border: `1px solid ${hasProjection ? '#bbf7d0' : '#fde68a'}`,
                borderRadius: 10, padding: '1rem 1.25rem',
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <div style={{ fontSize: '1.5rem' }}>{hasProjection ? '✅' : '⚠️'}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem', color: hasProjection ? '#166534' : '#92400e' }}>
                    {hasProjection ? 'Cost Projection On File' : 'No Cost Projection Yet'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: hasProjection ? '#166534' : '#92400e', marginTop: 2 }}>
                    {hasProjection ? 'Phase code costs and hours are available.' : 'Upload a Vista projection to unlock cost data throughout this checklist.'}
                  </div>
                </div>
              </div>
              {readiness?.vistaLinked && phaseCodeDetail.length > 0 && (
                <div style={{
                  background: hasPhaseCodeWarnings ? '#fffbeb' : '#f0fdf4',
                  border: `1px solid ${hasPhaseCodeWarnings ? '#fde68a' : '#bbf7d0'}`,
                  borderRadius: 10, padding: '1rem 1.25rem',
                }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: hasPhaseCodeWarnings ? '#92400e' : '#166534', marginBottom: 6 }}>
                    {hasPhaseCodeWarnings ? '⚠️ Phase Code Gaps Detected' : '✅ Phase Codes Look Good'}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: hasPhaseCodeWarnings ? '#78350f' : '#166534', lineHeight: 1.6 }}>
                    {noEstCost > 0 && <div>{noEstCost} phase code{noEstCost !== 1 ? 's are' : ' is'} missing estimated cost.</div>}
                    {noProjectedCost > 0 && <div>{noProjectedCost} phase code{noProjectedCost !== 1 ? 's are' : ' is'} missing projected cost.</div>}
                    {!hasPhaseCodeWarnings && <div>{phaseCodeDetail.length} phase codes are fully populated.</div>}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }

      // STEP 7 — SCHEDULE (mode + dates)
      case 7: {
        const modeCard = (
          mode: 'summary' | 'cost_type' | 'phase',
          title: string,
          badge: string | null,
          badgeColor: string,
          description: string,
        ) => {
          const selected = schedulingMode === mode;
          return (
            <div
              onClick={() => setSchedulingMode(mode)}
              style={{
                border: `2px solid ${selected ? '#002356' : '#e2e8f0'}`,
                borderRadius: 10, padding: '0.85rem 1.1rem', marginBottom: 8,
                background: selected ? '#eff6ff' : 'white', cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                  border: `2px solid ${selected ? '#002356' : '#cbd5e1'}`,
                  background: selected ? '#002356' : 'white',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {selected && <div style={{ width: 7, height: 7, borderRadius: '50%', background: 'white' }} />}
                </div>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>{title}</span>
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: 4 }}>— {description}</span>
                {badge && (
                  <span style={{ marginLeft: 'auto', fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', background: badgeColor === 'green' ? '#dcfce7' : '#fef9c3', color: badgeColor === 'green' ? '#166534' : '#92400e' }}>
                    {badge}
                  </span>
                )}
              </div>
            </div>
          );
        };

        return (
          <div>
            {/* Mode selector — keep capped width */}
            <div style={{ maxWidth: 780 }}>
              <TitanCard
                question="How do you want to schedule this project? This choice drives how your revenue and labor forecasts are broken out."
                hint="Pick the mode that fits this job's complexity. You can always change it later on the Schedule tab."
              />
              {modeCard('summary', 'Summary', 'Small / single-trade jobs', 'yellow', 'One date window for the whole project')}
              {modeCard('cost_type', 'Cost Type', '⭐ Recommended for most projects', 'green', 'Separate date window per trade and cost type')}
              {modeCard('phase', 'Phase', 'Build later', 'yellow', 'Per-phase-code windows — best set up after project start')}
            </div>

            <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 20, paddingTop: 20 }}>

              {/* SUMMARY: date inputs */}
              {schedulingMode === 'summary' && (
                <div style={{ maxWidth: 780 }}>
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '1rem 1.25rem', marginBottom: '1rem' }}>
                    <div style={{ fontWeight: 700, color: '#166534', marginBottom: 4 }}>Summary scheduling — set your project window</div>
                    <div style={{ fontSize: '0.85rem', color: '#475569' }}>Revenue and labor will be distributed evenly across this window.</div>
                  </div>
                  <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <label style={fieldLabel}>Project Start Date <span style={{ color: '#ef4444' }}>*</span></label>
                      <input type="date" style={{ ...fieldInput, borderColor: dateError && !startDate ? '#ef4444' : undefined }} value={startDate}
                        onChange={e => { setStartDate(e.target.value); if (e.target.value) setDateError(false); }} />
                      {dateError && !startDate && <div style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: 4 }}>Start date is required.</div>}
                    </div>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <label style={fieldLabel}>Estimated Completion <span style={{ color: '#ef4444' }}>*</span></label>
                      <input type="date" style={{ ...fieldInput, borderColor: dateError && !endDate ? '#ef4444' : undefined }} value={endDate}
                        onChange={e => { setEndDate(e.target.value); if (e.target.value) setDateError(false); }} />
                      {dateError && !endDate && <div style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: 4 }}>End date is required.</div>}
                    </div>
                  </div>
                </div>
              )}

              {/* COST TYPE: full-width schedule module */}
              {schedulingMode === 'cost_type' && (
                <CostTypeSchedule
                  projectId={Number(projectId)}
                  segments={segmentsData?.segments ?? []}
                  activeKeys={segmentsData?.activeKeys ?? []}
                  onSegmentUpdate={handleSegmentUpdate}
                  onInitialize={() => initSegmentsMutation.mutate()}
                  initPending={initSegmentsMutation.isPending}
                />
              )}

              {/* PHASE: advisory + dates */}
              {schedulingMode === 'phase' && (
                <div style={{ maxWidth: 780 }}>
                  <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '1rem 1.25rem', marginBottom: '1rem' }}>
                    <div style={{ fontWeight: 700, color: '#92400e', marginBottom: 6 }}>⚠️ Phase scheduling is best built after project start</div>
                    <div style={{ fontSize: '0.85rem', color: '#78350f', lineHeight: 1.7 }}>
                      Phase mode gives you maximum forecasting precision — every Vista phase code gets its own start and end date.
                      However, it requires your phase codes to be fully built out and active in Vista before it's useful.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <label style={fieldLabel}>Project Start Date <span style={{ color: '#ef4444' }}>*</span></label>
                      <input type="date" style={{ ...fieldInput, borderColor: dateError && !startDate ? '#ef4444' : undefined }} value={startDate}
                        onChange={e => { setStartDate(e.target.value); if (e.target.value) setDateError(false); }} />
                      {dateError && !startDate && <div style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: 4 }}>Start date is required.</div>}
                    </div>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <label style={fieldLabel}>Estimated Completion <span style={{ color: '#ef4444' }}>*</span></label>
                      <input type="date" style={{ ...fieldInput, borderColor: dateError && !endDate ? '#ef4444' : undefined }} value={endDate}
                        onChange={e => { setEndDate(e.target.value); if (e.target.value) setDateError(false); }} />
                      {dateError && !endDate && <div style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: 4 }}>End date is required.</div>}
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>
        );
      }

      // STEP 2 — OFFICE TEAM
      case 2:
        return (
          <div>
            <TitanCard
              question={officeAssignments.length > 0
                ? "Your office team is already set up. Review the roster or add anyone who's missing."
                : "Who's managing this project? Add your office and management team."}
              hint="These go directly to active status. Field crew nominations are handled separately."
            />

            <div className="pjm-auto-block">
              <div className="pjm-auto-block-title">Office / Management Team</div>
              <table className="pjm-detail-table" style={{ marginBottom: '0.75rem' }}>
                <colgroup>
                  <col /><col style={{ width: 220 }} /><col style={{ width: 36 }} />
                </colgroup>
                <thead>
                  <tr><th>Name</th><th>Role</th><th /></tr>
                </thead>
                <tbody>
                  {officeAssignments.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', padding: '1rem 0.5rem' }}>
                        No team members added yet — use the form below.
                      </td>
                    </tr>
                  ) : officeAssignments.map(a => (
                    <tr key={a.id}>
                      <td style={{ fontWeight: 500, fontSize: '0.85rem' }}>
                        {[a.first_name, a.last_name].filter(Boolean).join(' ')}
                      </td>
                      <td style={{ color: '#64748b', fontSize: '0.85rem' }}>{a.role}</td>
                      <td>
                        <button
                          className="pjm-btn-icon"
                          title="Remove"
                          onClick={async () => {
                            const ok = await confirm({ message: `Remove ${[a.first_name, a.last_name].filter(Boolean).join(' ')} from the team?`, confirmText: 'Remove', title: 'Remove Team Member' });
                            if (ok) deleteNomMutation.mutate(a.id!);
                          }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', borderTop: '1px dashed #e2e8f0', paddingTop: '0.75rem' }}>
                <div style={{ flex: 2, minWidth: 180, position: 'relative' }} ref={dropRef}>
                  <label className="pjm-field-label">Employee</label>
                  <input
                    type="text"
                    className="pjm-input"
                    placeholder="Search by name…"
                    value={empSearch.query}
                    onChange={e => { empSearch.setQuery(e.target.value); empSearch.clearSel(); }}
                    autoComplete="off"
                  />
                  {empSearch.showDrop && empSearch.results.length > 0 && !empSearch.selected && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,.1)', zIndex: 50, maxHeight: 200, overflowY: 'auto' }}>
                      {empSearch.results.map(e => (
                        <button key={e.id} onMouseDown={() => empSearch.select(e)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}>
                          <strong>{e.first_name} {e.last_name}</strong>
                          {(e.title || e.trade) && <span style={{ color: '#94a3b8', marginLeft: 6, fontSize: '0.75rem' }}>{[e.title, e.trade].filter(Boolean).join(' · ')}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <label className="pjm-field-label">Role</label>
                  <select className="pjm-select" style={{ width: '100%' }} value={teamRole} onChange={e => setTeamRole(e.target.value)}>
                    <option value="">— select role —</option>
                    {MGMT_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <button
                  disabled={!empSearch.selected || !teamRole || addTeamMutation.isPending}
                  onClick={() => addTeamMutation.mutate()}
                  className="pjm-btn-save"
                  style={{ opacity: empSearch.selected && teamRole ? 1 : 0.45 }}
                >
                  {addTeamMutation.isPending ? 'Adding…' : '+ Add'}
                </button>
              </div>
            </div>
          </div>
        );

      // STEP 3 — FIELD TEAM
      case 3: {
        const STATUS_LABEL: Record<string, string> = {
          planned: 'Pending Approval',
          active: 'Active',
          declined: 'Declined',
        };
        const statusChip = (status: string | null | undefined): React.CSSProperties => ({
          fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap',
          background: status === 'active' ? '#dcfce7' : status === 'declined' ? '#fee2e2' : '#fef9c3',
          color: status === 'active' ? '#166534' : status === 'declined' ? '#991b1b' : '#92400e',
        });
        return (
          <div>
            <TitanCard
              question={fieldNominations.length > 0
                ? "Field nominations are already in place. Review or add more below."
                : "Who are you nominating for the field crew on this project?"}
              hint="Field nominations go to the Labor Coordinator for approval. You can add as many as needed — they'll appear in the Nominations board."
            />

            {/* Nominations table */}
            <div className="pjm-auto-block">
              <div className="pjm-auto-block-title">Submitted Nominations</div>
              <table className="pjm-detail-table" style={{ marginBottom: '0.25rem' }}>
                <colgroup>
                  <col /><col style={{ width: 130 }} /><col style={{ width: 160 }} /><col style={{ width: 120 }} /><col style={{ width: 72 }} />
                </colgroup>
                <thead>
                  <tr><th>Employee</th><th>Trade</th><th>Role</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {fieldNominations.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', padding: '1rem 0.5rem' }}>
                        No nominations submitted yet — use the form below.
                      </td>
                    </tr>
                  ) : fieldNominations.map(a => editingNomId === a.id ? (
                    <tr key={a.id}>
                      <td colSpan={5} style={{ background: '#f0f7ff', padding: '0.75rem' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: 8, color: '#374151' }}>
                          Editing: {[a.first_name, a.last_name].filter(Boolean).join(' ')}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                          <div style={{ flex: 1, minWidth: 130 }}>
                            <label className="pjm-field-label">Role</label>
                            <select className="pjm-select" style={{ width: '100%' }} value={editNomRole} onChange={e => setEditNomRole(e.target.value)}>
                              <option value="">— select —</option>
                              {FIELD_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                            </select>
                          </div>
                          <div style={{ flex: 1, minWidth: 130 }}>
                            <label className="pjm-field-label">Trade</label>
                            <select className="pjm-select" style={{ width: '100%' }} value={editNomTrade} onChange={e => setEditNomTrade(e.target.value)}>
                              <option value="">— none —</option>
                              {([...ASSIGNMENT_TRADES] as string[]).map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                          </div>
                          <div style={{ flex: 2, minWidth: 200 }}>
                            <label className="pjm-field-label">Notes</label>
                            <input type="text" className="pjm-input" value={editNomNotes} onChange={e => setEditNomNotes(e.target.value)} placeholder="Start date, phase, special skills…" />
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            disabled={!editNomRole || patchNomMutation.isPending}
                            onClick={() => patchNomMutation.mutate({ id: a.id!, patch: { role: editNomRole, trade: editNomTrade || undefined, notes: editNomNotes || undefined } })}
                            className="pjm-btn-save"
                            style={{ opacity: editNomRole ? 1 : 0.45 }}
                          >
                            {patchNomMutation.isPending ? 'Saving…' : 'Save'}
                          </button>
                          <button onClick={() => setEditingNomId(null)} className="pjm-btn-ghost">Cancel</button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={a.id}>
                      <td style={{ fontWeight: 500, fontSize: '0.85rem' }}>
                        {[a.first_name, a.last_name].filter(Boolean).join(' ')}
                        {a.notes && <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', marginTop: 1 }}>{a.notes}</div>}
                      </td>
                      <td style={{ color: '#64748b', fontSize: '0.85rem' }}>{a.trade || '—'}</td>
                      <td style={{ color: '#64748b', fontSize: '0.85rem' }}>{a.role || '—'}</td>
                      <td><span style={statusChip(a.status)}>{STATUS_LABEL[a.status ?? 'planned'] ?? a.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                          <button
                            className="pjm-btn-ghost"
                            style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
                            onClick={() => { setEditingNomId(a.id!); setEditNomRole(a.role ?? ''); setEditNomTrade(a.trade ?? ''); setEditNomNotes(a.notes ?? ''); }}
                          >
                            Edit
                          </button>
                          <button
                            className="pjm-btn-icon"
                            title="Remove"
                            disabled={deleteNomMutation.isPending}
                            onClick={async () => {
                              const ok = await confirm({ message: `Remove nomination for ${[a.first_name, a.last_name].filter(Boolean).join(' ')}?`, confirmText: 'Remove', title: 'Remove Nomination' });
                              if (ok) deleteNomMutation.mutate(a.id!);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Nomination form */}
            <div style={{ marginTop: '1rem' }}>
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 0.75rem' }}>
                Field nominations are sent to the Labor Coordinator for approval before becoming active.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 8 }}>
                <div style={{ flex: 2, minWidth: 180, position: 'relative' }} ref={fieldDropRef}>
                  <label className="pjm-field-label">Employee</label>
                  <input
                    type="text"
                    className="pjm-input"
                    placeholder="Search by name…"
                    value={fieldEmpSearch.query}
                    onChange={e => { fieldEmpSearch.setQuery(e.target.value); fieldEmpSearch.clearSel(); }}
                    autoComplete="off"
                  />
                  {fieldEmpSearch.showDrop && fieldEmpSearch.results.length > 0 && !fieldEmpSearch.selected && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,.1)', zIndex: 50, maxHeight: 200, overflowY: 'auto' }}>
                      {fieldEmpSearch.results.map(e => (
                        <button key={e.id} onMouseDown={() => fieldEmpSearch.select(e)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}>
                          <strong>{e.first_name} {e.last_name}</strong>
                          {(e.title || e.trade) && <span style={{ color: '#94a3b8', marginLeft: 6, fontSize: '0.75rem' }}>{[e.title, e.trade].filter(Boolean).join(' · ')}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <label className="pjm-field-label">Role</label>
                  <select className="pjm-select" style={{ width: '100%' }} value={fieldRole} onChange={e => setFieldRole(e.target.value)}>
                    <option value="">— select —</option>
                    {FIELD_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div style={{ flex: 1, minWidth: 130 }}>
                  <label className="pjm-field-label">Trade</label>
                  <select className="pjm-select" style={{ width: '100%' }} value={fieldTrade} onChange={e => setFieldTrade(e.target.value)}>
                    <option value="">— select —</option>
                    {([...ASSIGNMENT_TRADES] as string[]).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ marginBottom: '0.75rem' }}>
                <label className="pjm-field-label">Notes (optional)</label>
                <input
                  type="text"
                  className="pjm-input"
                  placeholder="Start date, phase, special skills…"
                  value={fieldNotes}
                  onChange={e => setFieldNotes(e.target.value)}
                />
              </div>
              <button
                disabled={!fieldEmpSearch.selected || !fieldRole || nominateFieldMutation.isPending}
                onClick={() => nominateFieldMutation.mutate()}
                className="pjm-btn-save"
                style={{ opacity: fieldEmpSearch.selected && fieldRole ? 1 : 0.45 }}
              >
                {nominateFieldMutation.isPending ? 'Submitting…' : 'Submit for Approval →'}
              </button>
            </div>
          </div>
        );
      }

      // STEP 4 — ORIENTATION
      case 4: {
        const toggleStyle = (active: boolean): React.CSSProperties => ({
          display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0.5rem 1rem',
          borderRadius: 8, border: `2px solid ${active ? '#002356' : '#e2e8f0'}`,
          background: active ? '#eff6ff' : 'white', cursor: 'pointer',
          fontWeight: 600, fontSize: '0.85rem', color: active ? '#002356' : '#64748b',
          userSelect: 'none', transition: 'all 0.15s',
        });
        return (
          <div>
            <TitanCard
              question="What does your crew need to get on site? Set up site access, orientation, and how to get there."
              hint="This info goes straight to your field team so they're ready before day one."
            />

            {/* Site Security */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Site Security & Access
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <label style={toggleStyle(badgeRequired)} onClick={() => setBadgeRequired(v => !v)}>
                  <span>{badgeRequired ? '✓' : '○'}</span> Badge Required
                </label>
                <label style={toggleStyle(orientationRequired)} onClick={() => setOrientationRequired(v => !v)}>
                  <span>{orientationRequired ? '✓' : '○'}</span> Site Orientation Required
                </label>
                <label style={toggleStyle(safetyTrainingRequired)} onClick={() => setSafetyTrainingRequired(v => !v)}>
                  <span>{safetyTrainingRequired ? '✓' : '○'}</span> Safety Training Required
                </label>
              </div>
            </div>

            {/* Orientation contact & link */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Orientation Contact
              </div>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <label style={fieldLabel}>Name</label>
                  <input type="text" style={fieldInput} placeholder="Contact name" value={orientationContactName} onChange={e => setOrientationContactName(e.target.value)} />
                </div>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <label style={fieldLabel}>Phone</label>
                  <input type="tel" style={fieldInput} placeholder="(xxx) xxx-xxxx" value={orientationContactPhone} onChange={e => setOrientationContactPhone(e.target.value)} />
                </div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label style={fieldLabel}>Email</label>
                  <input type="email" style={fieldInput} placeholder="email@example.com" value={orientationContactEmail} onChange={e => setOrientationContactEmail(e.target.value)} />
                </div>
              </div>
              <div style={{ marginTop: '0.75rem' }}>
                <label style={fieldLabel}>Orientation Link (ISN, Avetta, online training portal, etc.)</label>
                <input type="url" style={fieldInput} placeholder="https://…" value={orientationLink} onChange={e => setOrientationLink(e.target.value)} />
              </div>
            </div>

            {/* Directions & Parking */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Getting There
              </div>
              <label style={fieldLabel}>Directions to Jobsite</label>
              <textarea rows={4} style={{ ...fieldInput, resize: 'vertical', marginBottom: '0.75rem' }} placeholder="Gate entrance, turn-by-turn notes, truck route restrictions…" value={directions} onChange={e => setDirections(e.target.value)} />
              <label style={fieldLabel}>Parking Notes</label>
              <input type="text" style={fieldInput} placeholder="Crew parking location, permit required, laydown yard…" value={parkingNotes} onChange={e => setParkingNotes(e.target.value)} />
            </div>

            {/* Site Security Documents (multiple) */}
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Site Documents
              </div>
              <input ref={siteMapInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" style={{ display: 'none' }} onChange={async e => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSiteSecurityUploading(true);
                try {
                  const form = new FormData();
                  form.append('file', file);
                  const { data } = await api.post(`/attachments/project/${projectId}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
                  setSiteSecurityAttachments(prev => [...prev, { id: data.id, filename: data.original_name ?? file.name }]);
                } catch {
                  toast.error('Failed to upload document — try again.');
                } finally {
                  setSiteSecurityUploading(false);
                  if (siteMapInputRef.current) siteMapInputRef.current.value = '';
                }
              }} />
              {siteSecurityAttachments.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  {siteSecurityAttachments.map((att, i) => (
                    <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.5rem 0.75rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, marginBottom: 4 }}>
                      <span style={{ fontSize: '0.95rem' }}>📄</span>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#166534', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.filename}</span>
                      <button
                        onClick={() => setSiteSecurityAttachments(prev => prev.filter((_, idx) => idx !== i))}
                        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1rem', flexShrink: 0 }}
                      >✕</button>
                    </div>
                  ))}
                </div>
              )}
              <button
                onClick={() => siteMapInputRef.current?.click()}
                disabled={siteSecurityUploading}
                style={{ padding: '0.6rem 1.25rem', background: 'white', border: '2px dashed #cbd5e1', borderRadius: 8, color: '#475569', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
              >
                {siteSecurityUploading ? 'Uploading…' : '+ Add Document'}
              </button>
            </div>
          </div>
        );
      }

      // STEP 5 — SITE CONDITIONS
      case 5:
        return (
          <div>
            <TitanCard
              question="Any site-specific conditions or risks your team should know before mobilizing?"
              hint="Think: site access restrictions, phasing, union rules, confined spaces, permits, or anything unusual about this job site."
            />
            <textarea
              rows={7}
              style={{ ...fieldInput, resize: 'vertical' }}
              placeholder="Describe any site conditions, access requirements, safety concerns, or special procedures…"
              value={specialConditions}
              onChange={e => setSpecialConditions(e.target.value)}
            />
          </div>
        );

      // STEP 6 — SCOPE & BID NOTES
      case 6:
        return (
          <div>
            <TitanCard
              question="Walk me through the contract scope — what's included, what's explicitly excluded, and any important bid assumptions your team needs to know?"
              hint="Capture the key inclusions/exclusions from the bid, clarifications from the bid leveling, and anything that could affect field execution."
            />
            <textarea
              rows={8}
              style={{ ...fieldInput, resize: 'vertical' }}
              placeholder="Scope includes… | Exclusions… | Bid assumptions…"
              value={bidScopeNotes}
              onChange={e => setBidScopeNotes(e.target.value)}
            />

            {/* Proposal / SOW document uploads */}
            <div style={{ marginTop: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Proposal / Scope Documents
              </div>
              <input ref={sowInputRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg" style={{ display: 'none' }} onChange={async e => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSowUploading(true);
                try {
                  const form = new FormData();
                  form.append('file', file);
                  const { data } = await api.post(`/attachments/project/${projectId}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
                  setSowAttachments(prev => [...prev, { id: data.id, filename: data.original_name ?? file.name }]);
                } catch {
                  toast.error('Failed to upload document — try again.');
                } finally {
                  setSowUploading(false);
                  if (sowInputRef.current) sowInputRef.current.value = '';
                }
              }} />
              {sowAttachments.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  {sowAttachments.map((att, i) => (
                    <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.5rem 0.75rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6, marginBottom: 4 }}>
                      <span style={{ fontSize: '0.95rem' }}>📄</span>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1d4ed8', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.filename}</span>
                      <button
                        onClick={() => setSowAttachments(prev => prev.filter((_, idx) => idx !== i))}
                        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1rem', flexShrink: 0 }}
                      >✕</button>
                    </div>
                  ))}
                </div>
              )}
              <button
                onClick={() => sowInputRef.current?.click()}
                disabled={sowUploading}
                style={{ padding: '0.6rem 1.25rem', background: 'white', border: '2px dashed #cbd5e1', borderRadius: 8, color: '#475569', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
              >
                {sowUploading ? 'Uploading…' : '+ Add Document'}
              </button>
            </div>
          </div>
        );

      // STEP 8 — LABOR PLAN
      case 8: {
        const lt = costSummary?.labor_totals;
        return (
          <div>
            <TitanCard
              question="What's your labor strategy for this job? Set your trade goals and target rates."
              hint="These goals guide your monthly projections and headcount planning."
            />
            {lt && <VistaBox label="Labor" estHrs={lt.est_hours} jtdHrs={lt.jtd_hours} estCost={lt.est_cost} jtdCost={lt.jtd_cost} />}
            {hasPhaseCodeWarnings && (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '0.65rem 1rem', marginBottom: '1rem', fontSize: '0.8rem', color: '#92400e' }}>
                <strong>⚠️ Heads up:</strong>
                {noEstCost > 0 && <span> {noEstCost} phase code{noEstCost !== 1 ? 's are' : ' is'} missing estimated cost.</span>}
                {noProjectedCost > 0 && <span> {noProjectedCost} phase code{noProjectedCost !== 1 ? 's are' : ' is'} missing projected cost.</span>}
                {' '}These gaps may make the labor budget totals above incomplete.
              </div>
            )}
            <label style={fieldLabel}>Overall Labor Strategy</label>
            <textarea
              rows={3}
              style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem' }}
              placeholder="Describe your staffing approach, peak crew size, key milestones…"
              value={laborApproach}
              onChange={e => setLaborApproach(e.target.value)}
            />
            <label style={fieldLabel}>Trade Goals</label>
            {renderLaborTable()}
          </div>
        );
      }

      // STEP 9 — MATERIAL PLAN
      case 9: {
        const md = costSummary?.costs?.material;
        return (
          <div>
            <TitanCard
              question="How are you handling material procurement for this project?"
              hint="Identify your key material categories, budget targets, preferred vendors, and any long-lead items."
            />
            {costStepsLocked && lockBanner}
            {md && <VistaBox label="Material" estCost={md.est_cost} jtdCost={md.jtd_cost} />}
            <label style={fieldLabel}>Procurement Strategy</label>
            <textarea
              rows={3}
              style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem', ...(costStepsLocked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {}) }}
              placeholder="Key procurement milestones, preferred vendors, buy-out strategy…"
              value={materialApproach}
              disabled={costStepsLocked}
              title={costStepsLocked ? lockTooltip : undefined}
              onChange={e => setMaterialApproach(e.target.value)}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...fieldLabel, marginBottom: 0 }}>Material Breakdown</label>
              {readiness?.vistaLinked && !costStepsLocked && (
                <button onClick={resetMaterialFromVista} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                  ↻ Reset from Vista
                </button>
              )}
            </div>
            {renderMaterialTable(costStepsLocked)}
          </div>
        );
      }

      // STEP 10 — SUBCONTRACTS
      case 10: {
        const sd = costSummary?.costs?.subcontracts;
        return (
          <div>
            <TitanCard
              question="Any subcontractors involved? Tell me about their scopes and who you're planning to use."
              hint="Include any subs already selected, as well as scopes still out for bid."
            />
            {costStepsLocked && lockBanner}
            {sd && <VistaBox label="Subcontracts" estCost={sd.est_cost} jtdCost={sd.jtd_cost} />}
            <label style={fieldLabel}>Subcontract Strategy</label>
            <textarea
              rows={3}
              style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem', ...(costStepsLocked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {}) }}
              placeholder="Buy-out timeline, key subcontract risks, coordination requirements…"
              value={subApproach}
              disabled={costStepsLocked}
              title={costStepsLocked ? lockTooltip : undefined}
              onChange={e => setSubApproach(e.target.value)}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...fieldLabel, marginBottom: 0 }}>Subcontractors</label>
              {readiness?.vistaLinked && !costStepsLocked && (
                <button onClick={resetSubsFromVista} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                  ↻ Reset from Vista
                </button>
              )}
            </div>
            {renderSubTable(costStepsLocked)}
          </div>
        );
      }

      // STEP 11 — RENTALS
      case 11: {
        const rd = costSummary?.costs?.rentals;
        return (
          <div>
            <TitanCard
              question="Any rental equipment on this project?"
              hint="Cranes, lifts, scaffolding, compressors — anything you'll be renting for the job."
            />
            {costStepsLocked && lockBanner}
            {rd && <VistaBox label="Rentals" estCost={rd.est_cost} jtdCost={rd.jtd_cost} />}
            <label style={fieldLabel}>Rental Strategy</label>
            <textarea rows={3} style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem', ...(costStepsLocked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {}) }} placeholder="Rental strategy or key items…" value={rentalApproach} disabled={costStepsLocked} title={costStepsLocked ? lockTooltip : undefined} onChange={e => setRentalApproach(e.target.value)} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...fieldLabel, marginBottom: 0 }}>Rental Equipment</label>
              {readiness?.vistaLinked && !costStepsLocked && (
                <button onClick={resetRentalsFromVista} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                  ↻ Reset from Vista
                </button>
              )}
            </div>
            {renderGenericTable(rentalItems, setRentalItems, '+ Add Equipment', costStepsLocked)}
          </div>
        );
      }

      // STEP 12 — MEP EQUIPMENT
      case 12: {
        const mpd = costSummary?.costs?.mep_equipment;
        return (
          <div>
            <TitanCard
              question="Any MEP or owner-furnished equipment on this project?"
              hint="Equipment furnished by the owner or GC that you're responsible for installing."
            />
            {costStepsLocked && lockBanner}
            {mpd && <VistaBox label="MEP Equipment" estCost={mpd.est_cost} jtdCost={mpd.jtd_cost} />}
            <label style={fieldLabel}>MEP Equipment Strategy</label>
            <textarea rows={3} style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem', ...(costStepsLocked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {}) }} placeholder="MEP procurement strategy, owner-supplied items…" value={mepApproach} disabled={costStepsLocked} title={costStepsLocked ? lockTooltip : undefined} onChange={e => setMepApproach(e.target.value)} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...fieldLabel, marginBottom: 0 }}>MEP Equipment</label>
              {readiness?.vistaLinked && !costStepsLocked && (
                <button onClick={resetMEPFromVista} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                  ↻ Reset from Vista
                </button>
              )}
            </div>
            {renderGenericTable(mepItems, setMepItems, '+ Add Equipment', costStepsLocked)}
          </div>
        );
      }

      // STEP 13 — GENERAL CONDITIONS
      case 13: {
        const gcd = costSummary?.costs?.general_conditions;
        return (
          <div>
            <TitanCard
              question="What general conditions costs does this project carry?"
              hint="Trailer, dumpsters, temp utilities, safety supplies, permits, site signage."
            />
            {costStepsLocked && lockBanner}
            {gcd && <VistaBox label="General Conditions" estCost={gcd.est_cost} jtdCost={gcd.jtd_cost} />}
            <label style={fieldLabel}>General Conditions Strategy</label>
            <textarea rows={3} style={{ ...fieldInput, resize: 'vertical', marginBottom: '1rem', ...(costStepsLocked ? { background: '#f3f4f6', color: '#9ca3af', cursor: 'not-allowed' } : {}) }} placeholder="GC items strategy, trailer, dumpsters, temp utilities…" value={gcApproach} disabled={costStepsLocked} title={costStepsLocked ? lockTooltip : undefined} onChange={e => setGcApproach(e.target.value)} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...fieldLabel, marginBottom: 0 }}>General Conditions Items</label>
              {readiness?.vistaLinked && !costStepsLocked && (
                <button onClick={resetGCFromVista} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                  ↻ Reset from Vista
                </button>
              )}
            </div>
            {renderGenericTable(gcItems, setGcItems, '+ Add Item', costStepsLocked)}
          </div>
        );
      }

      // STEP 14 — OTHER CONTACTS
      case 14:
        return (
          <div>
            <TitanCard
              question="Anyone else who needs to be in the loop for this project?"
              hint="Think: GC superintendent, architect, owner representative, engineer of record, inspectors."
            />
            {renderContactsTable()}
          </div>
        );

      // STEP 15 — SUMMARY
      case 15:
        return (
          <div>
            <TitanCard
              question="You're all set! Here's a summary of what you've set up. Review it and then open the full checklist to refine any section."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <SummaryRow label="Dates" value={startDate && endDate ? `${startDate} → ${endDate}` : startDate || endDate || '—'} />
              <SummaryRow label="Schedule Mode" value={schedulingMode === 'cost_type' ? 'Cost Type' : schedulingMode === 'phase' ? 'Phase' : 'Summary'} />
              <SummaryRow label="Office Team" value={officeAssignments.length > 0 ? officeAssignments.map(a => `${[a.first_name, a.last_name].filter(Boolean).join(' ')} (${a.role})`).join(', ') : 'None added'} />
              <SummaryRow label="Field Nominations" value={fieldNominations.length > 0 ? `${fieldNominations.length} nomination${fieldNominations.length !== 1 ? 's' : ''} submitted — pending coordinator approval` : 'None submitted'} />
              <SummaryRow label="Orientation" value={[
                badgeRequired ? 'Badge required' : null,
                orientationRequired ? 'Orientation required' : null,
                safetyTrainingRequired ? 'Safety training required' : null,
                orientationContactName ? `Contact: ${orientationContactName}` : null,
                orientationLink ? 'Link on file' : null,
                siteSecurityAttachments.length ? `${siteSecurityAttachments.length} site doc${siteSecurityAttachments.length > 1 ? 's' : ''}` : null,
              ].filter(Boolean).join(' · ') || '—'} />
              <SummaryRow label="Site Conditions" value={specialConditions || '—'} multiline />
              <SummaryRow label="Scope & Bid Notes" value={bidScopeNotes || '—'} multiline />
              <SummaryRow label="Labor Strategy" value={laborApproach || '—'} multiline />
              <SummaryRow label="Labor Trades" value={laborTrades.filter(t => t.trade).map(t => `${t.trade}${t.goal_hours ? ` (${t.goal_hours} hrs)` : ''}`).join(', ') || '—'} />
              <SummaryRow label="Material Strategy" value={materialApproach || '—'} multiline />
              <SummaryRow label="Subcontract Strategy" value={subApproach || '—'} multiline />
              <SummaryRow label="Other Contacts" value={contacts.length > 0 ? contacts.map(c => `${c.name} – ${c.role}`).join(', ') : 'None'} />
            </div>
            <div style={{ textAlign: 'center', marginTop: '2.5rem' }}>
              <button
                onClick={() => { localStorage.removeItem(wizardKey); navigate(`/projects/${projectId}/pre-job-checklist`); }}
                style={{ background: 'linear-gradient(135deg, #002356 0%, #004080 100%)', color: 'white', border: 'none', borderRadius: '0.375rem', padding: '0.5rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', transition: 'opacity 0.15s' }}
              >
                Open Full Pre-Job Checklist →
              </button>
              <p style={{ color: '#94a3b8', fontSize: '0.8rem', marginTop: 8 }}>
                All sections have been saved. You can edit any section directly in the checklist.
              </p>
            </div>
          </div>
        );

      default: return null;
    }
  };

  // ── Layout ────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc' }}>
      {/* Top bar */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '0.75rem 1.5rem', display: 'flex', alignItems: 'center' }}>
        <div style={{ fontWeight: 700, color: '#002356', fontSize: '1rem' }}>
          Pre-Job Checklist — Guided Setup
          {project?.name && <span style={{ fontWeight: 400, color: '#64748b', marginLeft: 8 }}>· {project.name}</span>}
        </div>
      </div>

      {/* Progress bar */}
      {step < 16 && <ProgressBar step={step} completedSteps={completedSteps} maxStepReached={maxStepReached}
        onStepClick={n => { setStep(n); window.scrollTo(0, 0); }}
        onStartClick={() => navigate(`/projects/${projectId}/pre-job-checklist`)} />}

      {/* Content */}
      <div style={{ maxWidth: (step === 7 && schedulingMode === 'cost_type') || [9, 10, 11, 12, 13].includes(step) ? '100%' : 780, margin: '0 auto', padding: '2rem 1.5rem' }}>
        {renderStepContent()}
      </div>

      {/* Navigation (hide on gate and summary) */}
      {step > 0 && step < 15 && (
        <div style={{ position: 'sticky', bottom: 0, background: 'white', borderTop: '1px solid #e2e8f0', padding: '1rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button onClick={handleBack} style={{ ...navBtn('#f1f5f9', '#374151'), border: '1px solid #e2e8f0' }}>← Back</button>
          <div style={{ display: 'flex', gap: 10 }}>
            {completedSteps.has(step) && (
              <button onClick={() => unmarkStepComplete(step)} style={{ ...navBtn('#fef2f2', '#dc2626'), border: '1px solid #fecaca' }}>
                Mark Incomplete
              </button>
            )}
            <button onClick={handleFinishLater} disabled={saving} style={{ ...navBtn('#f1f5f9', '#374151'), border: '1px solid #e2e8f0' }}>
              {saving ? 'Saving…' : 'Finish Later'}
            </button>
            <button onClick={handleMarkComplete} disabled={saving} style={navBtn('linear-gradient(135deg, #002356 0%, #004080 100%)', 'white')}>
              {saving ? 'Saving…' : step === 14 ? 'Mark Complete & Review →' : 'Mark Complete →'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Small helper components ───────────────────────────────────────────────────
const GateItem: React.FC<{ done: boolean; label: string; detail: string; actionLabel?: string; actionHref?: string }> =
  ({ done, label, detail, actionLabel, actionHref }) => (
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', background: 'white', border: `1px solid ${done ? '#bbf7d0' : '#fde68a'}`, borderRadius: 10, padding: '1rem 1.25rem' }}>
      <div style={{ fontSize: '1.4rem', lineHeight: 1 }}>{done ? '✅' : '⏳'}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, color: done ? '#16a34a' : '#92400e', fontSize: '0.9rem' }}>{label}</div>
        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 3 }}>{detail}</div>
        {!done && actionLabel && actionHref && (
          <Link to={actionHref} style={{ fontSize: '0.8rem', color: '#2563eb', fontWeight: 600, textDecoration: 'none', marginTop: 4, display: 'inline-block' }}>
            {actionLabel} →
          </Link>
        )}
        {!done && !actionHref && (
          <div style={{ fontSize: '0.75rem', color: '#92400e', marginTop: 4, fontStyle: 'italic' }}>
            This is completed in Vista, not Titan.
          </div>
        )}
      </div>
    </div>
  );

const SectionDivider: React.FC<{ label: string }> = ({ label }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '1.5rem 0 0.75rem' }}>
    <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#002356', whiteSpace: 'nowrap' }}>{label}</div>
    <div style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
  </div>
);

const SummaryRow: React.FC<{ label: string; value: string; multiline?: boolean }> = ({ label, value, multiline }) => (
  <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: '0.85rem', color: '#1e293b', whiteSpace: multiline ? 'pre-wrap' : 'normal', wordBreak: 'break-word' }}>{value}</div>
  </div>
);

// ── Style constants ───────────────────────────────────────────────────────────
const fieldLabel: React.CSSProperties = {
  display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569',
  marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4,
};

const fieldInput: React.CSSProperties = {
  display: 'block', width: '100%', padding: '0.55rem 0.75rem',
  border: '1px solid #cbd5e1', borderRadius: 8, fontSize: '0.9rem',
  outline: 'none', boxSizing: 'border-box', marginBottom: 4,
  fontFamily: 'inherit',
};

const navBtn = (bg: string, color: string): React.CSSProperties => ({
  background: bg, color, border: 'none', borderRadius: '0.375rem',
  padding: '0.5rem 1.25rem', fontSize: '0.875rem', fontWeight: 600,
  cursor: 'pointer', transition: 'opacity 0.15s',
});

const addRowBtn: React.CSSProperties = {
  marginTop: 8, background: 'none', border: '1px dashed #cbd5e1',
  borderRadius: 6, padding: '0.35rem 0.9rem', fontSize: '0.8rem',
  color: '#64748b', cursor: 'pointer', fontWeight: 600,
};

const delBtn: React.CSSProperties = {
  background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer',
  fontSize: '0.75rem', fontWeight: 700, padding: '0.2rem 0.4rem',
};

export default PreJobWizard;
