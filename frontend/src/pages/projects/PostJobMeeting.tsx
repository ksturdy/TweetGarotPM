// @refresh reset
import React, { useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectsApi } from '../../services/projects';
import { employeesApi } from '../../services/employees';
import { ASSIGNMENT_ROLES, ASSIGNMENT_TRADES, OFFICE_ROLES } from '../../services/labor';
import SearchableSelect from '../../components/SearchableSelect';
import {
  postJobMeetingApi,
  PostJobMeeting,
  PostJobSection,
  PostProjectSummary,
  PostTeamPerformance,
  PostTeamMemberReview,
  PostContactSummary,
  ContactReview,
  AdditionalContact,
  PostFinancials,
  PostCostReview,
  PostCostReviewItem,
  PostGainFade,
  PostGainFadeItem,
  PostRisksOutcomes,
  PostRiskOutcomeItem,
  PostLessonsLearned,
  PostLessonsLearnedItem,
  PostCaseStudy,
  PostJobMeetingImage,
  PostJobLaborByTrade,
} from '../../services/postJobMeeting';
import { MARKETS } from '../../constants/markets';
import './PostJobMeeting.css';

const uid = () => Math.random().toString(36).slice(2, 10);

const fmt = (n: number | null | undefined, decimals = 0) =>
  n == null ? '—' : (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const fmtPct = (n: number | null | undefined) =>
  n == null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;

const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

const COST_TYPE_ORDER = [1, 2, 3, 4, 5];
const COST_TYPE_LABELS: Record<number, string> = { 1: 'Labor', 2: 'Material', 3: 'Subcontract', 4: 'Equipment', 5: 'General Conditions' };
const COMPANY_ROLE_LABELS: Record<string, string> = {
  general_contractor: 'General Contractor',
  owner: 'Owner',
  architect: 'Architect',
  engineer: 'Engineer',
  subcontractor: 'Subcontractor',
  other: 'Other',
};

// ── Icons ──────────────────────────────────────────────────────────────────────
const ChevronIcon: React.FC<{ open: boolean }> = ({ open }) => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="pjm-section-chevron"
    style={{ width: 16, height: 16, transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.2s', color: 'inherit' }}>
    <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
  </svg>
);

const TrashIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" style={{ width: 13, height: 13 }}>
    <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z" clipRule="evenodd" />
  </svg>
);

// ── Star Rating ────────────────────────────────────────────────────────────────
const StarRating: React.FC<{ value?: number; onChange: (v: number) => void }> = ({ value, onChange }) => (
  <div className="pjm-stars">
    {[1, 2, 3, 4, 5].map(n => (
      <button key={n} className={`pjm-star${(value || 0) >= n ? ' filled' : ''}`} onClick={() => onChange(n)} title={`${n} star${n > 1 ? 's' : ''}`}>★</button>
    ))}
  </div>
);

// ── Section wrapper ────────────────────────────────────────────────────────────
interface SectionProps {
  title: string;
  sub?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

const Section: React.FC<SectionProps> = ({ title, sub, children, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`pjm-section${open ? ' expanded' : ''}`}>
      <div className="pjm-section-header" onClick={() => setOpen(o => !o)}>
        <ChevronIcon open={open} />
        <div className="pjm-section-title">
          <h3>{title}</h3>
          {sub && <div className="pjm-section-sub">{sub}</div>}
        </div>
      </div>
      {open && <div className="pjm-section-body">{children}</div>}
    </div>
  );
};

// ── Main Page ──────────────────────────────────────────────────────────────────
const PostJobMeetingPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const qc = useQueryClient();

  const { data: project } = useQuery({
    queryKey: ['project', pid],
    queryFn: () => projectsApi.getById(pid).then(r => r.data),
  });

  const { data: meeting, isLoading: loadingMeeting } = useQuery({
    queryKey: ['post-job-meeting', pid],
    queryFn: () => postJobMeetingApi.get(pid),
  });

  const { data: snapshot, isLoading: loadingSnapshot } = useQuery({
    queryKey: ['post-job-snapshot', pid],
    queryFn: () => postJobMeetingApi.getSnapshot(pid),
  });

  const { data: allEmployees = [] } = useQuery({
    queryKey: ['employees-all'],
    queryFn: () => employeesApi.getAll({ employmentStatus: 'all' }).then(r => r.data.data),
  });

  const employeeOptions = allEmployees.map((e: any) => ({
    value: String(e.id),
    label: e.employment_status !== 'active' ? `${e.first_name} ${e.last_name} (inactive)` : `${e.first_name} ${e.last_name}`,
    searchText: `${e.first_name} ${e.last_name} ${e.job_title || ''}`,
  }));

  const [addMgmtValue, setAddMgmtValue] = useState('');
  const [addFieldValue, setAddFieldValue] = useState('');

  const updateSection = useMutation({
    mutationFn: ({ section, data }: { section: PostJobSection; data: any }) =>
      postJobMeetingApi.updateSection(pid, section, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['post-job-meeting', pid] }),
  });

  const setMeetingDate = useMutation({
    mutationFn: ({ date, status }: { date: string | null; status: 'draft' | 'complete' }) =>
      postJobMeetingApi.setMeetingDate(pid, date, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['post-job-meeting', pid] }),
  });

  const [pdfLoading, setPdfLoading] = useState(false);
  const handlePdf = async () => {
    setPdfLoading(true);
    try { await postJobMeetingApi.downloadPdf(pid, project?.name); }
    finally { setPdfLoading(false); }
  };

  // ── Section state ──────────────────────────────────────────────────────────

  // Project Summary
  const [summary, setSummary] = useState<PostProjectSummary>({});
  const [summaryInit, setSummaryInit] = useState(false);
  if (meeting && !summaryInit) { setSummary(meeting.project_summary || {}); setSummaryInit(true); }

  // Team Performance
  const [teamPerf, setTeamPerf] = useState<PostTeamPerformance>({});
  const [teamPerfInit, setTeamPerfInit] = useState(false);
  if (meeting && snapshot && !teamPerfInit) {
    const saved = meeting.team_performance || {};
    // Build name → emp_id lookup from snapshot for backfilling existing records
    const nameToEmpId = new Map(
      snapshot.team
        .filter(m => m.emp_id != null)
        .map(m => [`${m.first_name} ${m.last_name}`.toLowerCase().trim(), m.emp_id as number])
    );
    if (!saved.members || saved.members.length === 0) {
      // Fresh — pre-populate from snapshot with employee_id, role, trade
      const members: PostTeamMemberReview[] = snapshot.team.map(m => ({
        id: uid(),
        name: `${m.first_name} ${m.last_name}`,
        role: m.role,
        ...(m.trade ? { trade: m.trade } : {}),
        ...(m.emp_id != null ? { employee_id: m.emp_id } : {}),
      }));
      setTeamPerf({ ...saved, members });
    } else {
      // Existing members — backfill any missing employee_id/trade by name match
      const empIdToSnap = new Map(snapshot.team.filter(m => m.emp_id != null).map(m => [m.emp_id as number, m]));
      const members = saved.members.map(m => {
        const empId = m.employee_id ?? nameToEmpId.get(m.name?.toLowerCase().trim() ?? '');
        const snap = empId != null ? empIdToSnap.get(empId) : undefined;
        return {
          ...m,
          employee_id: empId ?? undefined,
          trade: m.trade ?? snap?.trade ?? undefined,
        };
      });
      setTeamPerf({ ...saved, members });
    }
    setTeamPerfInit(true);
  }

  // Contact Summary
  const [contactSum, setContactSum] = useState<PostContactSummary>({});
  const [contactSumInit, setContactSumInit] = useState(false);
  if (meeting && !contactSumInit) { setContactSum(meeting.contact_summary || {}); setContactSumInit(true); }

  // Financials
  const [financials, setFinancials] = useState<PostFinancials>({});
  const [financialsInit, setFinancialsInit] = useState(false);
  if (meeting && !financialsInit) { setFinancials(meeting.financials || {}); setFinancialsInit(true); }

  // Gain/Fade
  const [gainFade, setGainFade] = useState<PostGainFade>({});
  const [gainFadeInit, setGainFadeInit] = useState(false);
  if (meeting && !gainFadeInit) { setGainFade(meeting.gain_fade || {}); setGainFadeInit(true); }

  // Cost Review
  const [costReview, setCostReview] = useState<PostCostReview>({});
  const [costReviewInit, setCostReviewInit] = useState(false);
  if (meeting && !costReviewInit) { setCostReview(meeting.cost_review || {}); setCostReviewInit(true); }

  // Risks Outcomes
  const [risksOut, setRisksOut] = useState<PostRisksOutcomes>({});
  const [risksOutInit, setRisksOutInit] = useState(false);
  if (meeting && !risksOutInit) { setRisksOut(meeting.risks_outcomes || {}); setRisksOutInit(true); }

  // Lessons Learned
  const [lessons, setLessons] = useState<PostLessonsLearned>({});
  const [lessonsInit, setLessonsInit] = useState(false);
  if (meeting && !lessonsInit) { setLessons(meeting.lessons_learned || {}); setLessonsInit(true); }

  // Case Study
  const [caseStudy, setCaseStudy] = useState<PostCaseStudy>({});
  const [caseStudyInit, setCaseStudyInit] = useState(false);
  if (meeting && !caseStudyInit) { setCaseStudy(meeting.case_study || {}); setCaseStudyInit(true); }

  // Images
  const { data: pjmImages = [], refetch: refetchImages } = useQuery({
    queryKey: ['post-job-images', pid],
    queryFn: () => postJobMeetingApi.getImages(pid),
  });
  const [imageUploading, setImageUploading] = useState(false);

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setImageUploading(true);
    try {
      for (const file of Array.from(files)) {
        await postJobMeetingApi.uploadImage(pid, file);
      }
      refetchImages();
    } finally {
      setImageUploading(false);
    }
  };

  const save = useCallback((section: PostJobSection, data: any) => {
    updateSection.mutate({ section, data });
  }, [updateSection]);

  if (loadingMeeting || loadingSnapshot) {
    return <div className="pjm-page" style={{ color: '#6b7280', fontSize: '0.875rem' }}>Loading…</div>;
  }

  const { contract, costByType = [], laborByTrade = [], gainFadePct, gainFadeDollars, team = [], contacts = [], gainFadeNotes = [] } = snapshot || {};

  const totalEst = costByType.reduce((s, r) => s + (r.est_cost || 0), 0);
  const totalJtd = costByType.reduce((s, r) => s + (r.jtd_cost || 0), 0);
  const totalVar = totalEst - totalJtd;

  const gainBannerClass = gainFadePct == null ? 'neutral' : gainFadePct >= 0 ? 'positive' : 'negative';

  const caseStudyErrors: string[] = [];
  if (!caseStudy.title?.trim()) caseStudyErrors.push('Title is required');
  if (!caseStudy.challenge?.trim()) caseStudyErrors.push('Challenge is required');
  if (!caseStudy.solution?.trim()) caseStudyErrors.push('Solution is required');
  if (!caseStudy.results?.trim()) caseStudyErrors.push('Results is required');
  if (pjmImages.length < 3) caseStudyErrors.push(`At least 3 images required (${pjmImages.length}/3 uploaded)`);
  const canComplete = caseStudyErrors.length === 0;

  const officeRolesSet = new Set(OFFICE_ROLES as readonly string[]);
  const mgmtTeam = team.filter(m => officeRolesSet.has(m.role));
  const fieldTeam = team.filter(m => !officeRolesSet.has(m.role));

  return (
    <div className="pjm-page">
      {/* ── Header ── */}
      <div className="pjm-header">
        <div className="pjm-title-block">
          <h1>Post Job Meeting</h1>
          <p className="pjm-subtitle">
            <Link to={`/projects/${pid}`} style={{ color: '#004080', textDecoration: 'none', fontWeight: 600 }}>
              {project?.name || `Project #${pid}`}
            </Link>
            {project?.number ? ` · #${project.number}` : ''}
          </p>
        </div>
        <div className="pjm-header-actions">
          <div className="pjm-date-row">
            <label>Meeting Date</label>
            <input
              type="date"
              className="pjm-date-input"
              value={meeting?.meeting_date?.slice(0, 10) || ''}
              onChange={e => setMeetingDate.mutate({ date: e.target.value || null, status: meeting?.status || 'draft' })}
            />
          </div>
          <div style={{ position: 'relative' }}>
            <button
              className={`pjm-status-badge ${meeting?.status === 'complete' ? 'pjm-status-complete' : 'pjm-status-draft'}`}
              onClick={() => {
                if (meeting?.status !== 'complete' && !canComplete) return;
                setMeetingDate.mutate({ date: meeting?.meeting_date || null, status: meeting?.status === 'complete' ? 'draft' : 'complete' });
              }}
              title={meeting?.status !== 'complete' && !canComplete ? caseStudyErrors.join(' · ') : 'Click to toggle status'}
              style={meeting?.status !== 'complete' && !canComplete ? { opacity: 0.6, cursor: 'not-allowed' } : {}}
            >
              {meeting?.status === 'complete' ? '✓ Complete' : 'Draft'}
            </button>
            {meeting?.status !== 'complete' && !canComplete && (
              <div className="pjm-complete-errors">
                <div style={{ fontWeight: 700, marginBottom: 3 }}>Required to complete:</div>
                {caseStudyErrors.map((e, i) => <div key={i}>· {e}</div>)}
              </div>
            )}
          </div>
          <button
            className="pjm-btn-pdf"
            onClick={handlePdf}
            disabled={pdfLoading}
          >
            <span style={{ fontSize: '0.9rem' }}>⬇</span>
            {pdfLoading ? 'Generating…' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* ── No Vista banner ── */}
      {!snapshot?.vistaLinked && (
        <div className="pjm-no-vista">
          <strong>Vista not linked.</strong> Financial data will not be available until a Vista contract is linked to this project.
          Financial sections will show dashes.
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 1 — POST-PROJECT INFORMATION
          ══════════════════════════════════════════════════════════ */}
      <div className="pjm-tab-label">
        <span>Tab 1</span> Post-Project Information
      </div>

      {/* Project Overview */}
      <Section title="Project Overview" sub="Dates, contract value, and meeting summary" defaultOpen>
        {/* Auto-pulled facts */}
        <div className="pjm-auto-block">
          <div className="pjm-auto-block-title">
            <span className="pjm-auto-badge">AUTO</span>
            Vista / Project Data
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.625rem', fontSize: '0.875rem' }}>
            {[
              { label: 'Start Date', value: fmtDate(project?.start_date) },
              { label: 'End Date', value: fmtDate(project?.end_date) },
              { label: 'Contract Value', value: fmt(contract?.contract_amount) },
              { label: 'Earned Revenue', value: fmt(contract?.earned_revenue) },
              { label: 'Final GP%', value: contract?.gross_profit_percent != null ? (parseFloat(String(contract.gross_profit_percent)) * 100).toFixed(1) + '%' : '—' },
              { label: 'Original Margin%', value: contract?.original_estimated_margin_pct != null ? (parseFloat(String(contract.original_estimated_margin_pct)) * 100).toFixed(1) + '%' : '—' },
              { label: 'Contract #', value: contract?.contract_number || '—' },
            ].map(({ label, value }) => (
              <div key={label} style={{ display: 'flex', gap: '0.5rem' }}>
                <span style={{ color: '#6b7280', fontWeight: 500, minWidth: 120, flexShrink: 0 }}>{label}</span>
                <span style={{ color: '#111827', fontWeight: 600 }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Editable fields */}
        <div className="pjm-two-col" style={{ marginBottom: '1rem' }}>
          <div>
            <label className="pjm-field-label">Overall Project Rating</label>
            <StarRating value={summary.overall_rating} onChange={v => setSummary(s => ({ ...s, overall_rating: v as 1|2|3|4|5 }))} />
          </div>
          <div>
            <label className="pjm-field-label">Punch List Status</label>
            <input className="pjm-input" value={summary.punch_list_status || ''} placeholder="e.g. 100% complete, 3 items open…" onChange={e => setSummary(s => ({ ...s, punch_list_status: e.target.value }))} />
          </div>
          <div>
            <label className="pjm-field-label">Safety Incidents</label>
            <input type="number" className="pjm-input" style={{ width: 100 }} min={0} value={summary.safety_incident_count ?? ''} placeholder="0" onChange={e => setSummary(s => ({ ...s, safety_incident_count: e.target.value === '' ? undefined : Number(e.target.value) }))} />
          </div>
          <div>
            <label className="pjm-field-label">Safety Notes</label>
            <input className="pjm-input" value={summary.safety_notes || ''} placeholder="TRIR, notable incidents, awards…" onChange={e => setSummary(s => ({ ...s, safety_notes: e.target.value }))} />
          </div>
        </div>
        <div>
          <label className="pjm-field-label">Meeting Notes / General Comments</label>
          <textarea className="pjm-textarea" rows={4} value={summary.meeting_notes || ''} placeholder="Overall narrative about the project outcome, key highlights, executive summary…" onChange={e => setSummary(s => ({ ...s, meeting_notes: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'project_summary' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('project_summary', summary)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* Case Study */}
      <Section title="Case Study" sub="Content and images for marketing use" defaultOpen>
        {(() => {
          const CS_SERVICES = [
            'HVAC','Plumbing','Industrial Piping','Process Piping','Industrial Sheet Metal',
            'Industrial Ventilation','Custom Equipment Design','Engineering',
            'Building Automation Systems','Air Purification','BIM','Medical Gas','Dust Collection',
          ];
          const CS_CONSTRUCTION_TYPES = ['New Construction','Renovation','Retrofit','Addition','Service'];
          const toggleArr = (arr: string[] | undefined, val: string): string[] => {
            const a = arr || [];
            return a.includes(val) ? a.filter(x => x !== val) : [...a, val];
          };
          const checkStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.825rem', cursor: 'pointer', padding: '2px 0' };
          return (
            <div>
              {/* Story */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={groupLabelStyle}>Story</div>
                <div className="pjm-two-col" style={{ marginBottom: '0.75rem' }}>
                  <div>
                    <label className="pjm-field-label">Title / Headline <span style={{ color: '#dc2626' }}>*</span></label>
                    <input className="pjm-input" value={caseStudy.title || ''} placeholder="e.g. BDW Meta Campus — High-Purity Process Piping" onChange={e => setCaseStudy(c => ({ ...c, title: e.target.value }))} />
                  </div>
                  <div>
                    <label className="pjm-field-label">Subtitle</label>
                    <input className="pjm-input" value={caseStudy.subtitle || ''} placeholder="e.g. 48,000 SF Cleanroom Mechanical Package" onChange={e => setCaseStudy(c => ({ ...c, subtitle: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="pjm-field-label">Executive Summary</label>
                  <textarea className="pjm-textarea" rows={2} value={caseStudy.executive_summary || ''} placeholder="2-3 sentence overview for the reader…" onChange={e => setCaseStudy(c => ({ ...c, executive_summary: e.target.value }))} />
                </div>
              </div>

              {/* Content */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={groupLabelStyle}>Content</div>
                <div style={{ marginBottom: '0.75rem' }}>
                  <label className="pjm-field-label">Challenge <span style={{ color: '#dc2626' }}>*</span></label>
                  <textarea className="pjm-textarea" rows={3} value={caseStudy.challenge || ''} placeholder="What was the problem or complexity the client faced?" onChange={e => setCaseStudy(c => ({ ...c, challenge: e.target.value }))} />
                </div>
                <div style={{ marginBottom: '0.75rem' }}>
                  <label className="pjm-field-label">Solution <span style={{ color: '#dc2626' }}>*</span></label>
                  <textarea className="pjm-textarea" rows={3} value={caseStudy.solution || ''} placeholder="How did Tweet Garot solve it?" onChange={e => setCaseStudy(c => ({ ...c, solution: e.target.value }))} />
                </div>
                <div>
                  <label className="pjm-field-label">Results <span style={{ color: '#dc2626' }}>*</span></label>
                  <textarea className="pjm-textarea" rows={3} value={caseStudy.results || ''} placeholder="Measurable outcomes, on-time delivery, cost performance, client satisfaction…" onChange={e => setCaseStudy(c => ({ ...c, results: e.target.value }))} />
                </div>
              </div>

              {/* Classification */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={groupLabelStyle}>Classification</div>
                <div className="pjm-two-col" style={{ marginBottom: '0.75rem' }}>
                  <div>
                    <label className="pjm-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      Market
                      {project?.market && !caseStudy.market && <span style={{ fontSize: '0.7rem', color: '#6b7280', fontWeight: 400 }}>auto from project</span>}
                    </label>
                    <select className="pjm-input" value={caseStudy.market ?? project?.market ?? ''} onChange={e => setCaseStudy(c => ({ ...c, market: e.target.value }))}>
                      <option value="">Select…</option>
                      {MARKETS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="pjm-field-label">Project Size</label>
                    <select className="pjm-input" value={caseStudy.project_size || ''} onChange={e => setCaseStudy(c => ({ ...c, project_size: e.target.value }))}>
                      <option value="">Select…</option>
                      <option value="Small">Small (&lt;$1M)</option>
                      <option value="Medium">Medium ($1M–$5M)</option>
                      <option value="Large">Large ($5M+)</option>
                    </select>
                  </div>
                </div>
                <div className="pjm-two-col">
                  <div>
                    <label className="pjm-field-label">Construction Type</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 8px' }}>
                      {CS_CONSTRUCTION_TYPES.map(t => (
                        <label key={t} style={checkStyle}>
                          <input type="checkbox" checked={(caseStudy.construction_type || []).includes(t)} onChange={() => setCaseStudy(c => ({ ...c, construction_type: toggleArr(c.construction_type, t) }))} />
                          {t}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="pjm-field-label">Services Provided</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 8px' }}>
                      {CS_SERVICES.map(s => (
                        <label key={s} style={checkStyle}>
                          <input type="checkbox" checked={(caseStudy.services_provided || []).includes(s)} onChange={() => setCaseStudy(c => ({ ...c, services_provided: toggleArr(c.services_provided, s) }))} />
                          {s}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Metrics */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={groupLabelStyle}>Metrics</div>
                <div className="pjm-two-col">
                  <div>
                    <label className="pjm-field-label">Cost Savings ($)</label>
                    <input type="number" className="pjm-input" value={caseStudy.cost_savings ?? ''} placeholder="0" onChange={e => setCaseStudy(c => ({ ...c, cost_savings: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                  </div>
                  <div>
                    <label className="pjm-field-label">Timeline Improvement (days)</label>
                    <input type="number" className="pjm-input" value={caseStudy.timeline_improvement_days ?? ''} placeholder="0" onChange={e => setCaseStudy(c => ({ ...c, timeline_improvement_days: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                  </div>
                  <div>
                    <label className="pjm-field-label">Quality Score (%)</label>
                    <input type="number" className="pjm-input" value={caseStudy.quality_score ?? ''} placeholder="0–100" min={0} max={100} onChange={e => setCaseStudy(c => ({ ...c, quality_score: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                  </div>
                </div>
              </div>

              {/* Images */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.375rem' }}>
                  <div style={groupLabelStyle}>Case Study Images <span style={{ color: '#dc2626' }}>*</span></div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: pjmImages.length >= 3 ? '#065f46' : '#dc2626', background: pjmImages.length >= 3 ? '#d1fae5' : '#fee2e2', borderRadius: 20, padding: '1px 10px' }}>
                    {pjmImages.length}/3 required
                  </div>
                </div>
                <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 6, padding: '8px 12px', fontSize: '0.8rem', color: '#78350f', marginBottom: '0.75rem', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span style={{ fontSize: '1rem', flexShrink: 0 }}>★</span>
                  <span><strong>Upload high-quality images only.</strong> These will be used in marketing case studies and proposals. Use professional jobsite photos — finished work, clean installations, unique scopes. Avoid blurry, cluttered, or construction-phase-only shots. Minimum 1MB recommended.</span>
                </div>
                {/* Upload area */}
                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '2px dashed #cbd5e1', borderRadius: 8, padding: '24px 16px', cursor: 'pointer', background: '#f8fafc', marginBottom: '0.75rem' }}>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files)} disabled={imageUploading} />
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} style={{ width: 32, height: 32, color: '#94a3b8', marginBottom: 8 }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
                  </svg>
                  <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>{imageUploading ? 'Uploading…' : 'Click to upload images (JPG, PNG, WEBP)'}</span>
                </label>
                {/* Image grid */}
                {pjmImages.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
                    {pjmImages.map(img => (
                      <div key={img.id} style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', background: '#fff', position: 'relative' }}>
                        <img src={img.image_url || img.file_path} alt={img.caption || img.file_name} style={{ width: '100%', height: 110, objectFit: 'cover', display: 'block' }} />
                        <div style={{ padding: '6px 8px' }}>
                          <input
                            type="text"
                            placeholder="Caption…"
                            defaultValue={img.caption || ''}
                            style={{ width: '100%', border: 'none', borderBottom: '1px solid #e2e8f0', fontSize: '0.75rem', outline: 'none', background: 'transparent', padding: '2px 0' }}
                            onBlur={e => { if (e.target.value !== (img.caption || '')) postJobMeetingApi.updateImage(pid, img.id, { caption: e.target.value }).then(() => refetchImages()); }}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.7rem', color: '#6b7280', cursor: 'pointer' }}>
                              <input type="checkbox" checked={img.is_hero_image} onChange={e => postJobMeetingApi.updateImage(pid, img.id, { is_hero_image: e.target.checked }).then(() => refetchImages())} />
                              Hero
                            </label>
                            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 0, fontSize: '0.7rem' }} onClick={() => postJobMeetingApi.deleteImage(pid, img.id).then(() => refetchImages())}>Remove</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pjm-section-actions">
                {updateSection.isPending && updateSection.variables?.section === 'case_study' && <span className="pjm-saving">Saving…</span>}
                <button className="pjm-btn-save" onClick={() => save('case_study', { ...caseStudy, market: caseStudy.market ?? project?.market ?? '' })} disabled={updateSection.isPending}>Save</button>
              </div>
            </div>
          );
        })()}
      </Section>

      {/* Team Performance */}
      <Section title="Team Performance" sub="Project team roster and performance ratings" defaultOpen>
        {(() => {
          const members = teamPerf.members || [];

          const updateMember = (globalIdx: number, patch: Partial<PostTeamMemberReview>) =>
            setTeamPerf(tp => ({ ...tp, members: tp.members?.map((r, j) => j === globalIdx ? { ...r, ...patch } : r) }));
          const removeMember = (globalIdx: number) =>
            setTeamPerf(tp => ({ ...tp, members: tp.members?.filter((_, j) => j !== globalIdx) }));

          const mgmtMembers = members.filter(m => officeRolesSet.has(m.role));
          const fieldMembers = members.filter(m => !officeRolesSet.has(m.role));

          const mgmtRow = (m: PostTeamMemberReview) => {
            const idx = members.indexOf(m);
            return (
              <tr key={m.id}>
                <td style={{ fontWeight: 500, fontSize: '0.85rem' }}>{m.name}</td>
                <td>
                  <select value={m.role || ''} onChange={e => updateMember(idx, { role: e.target.value })} style={teamSelectStyle}>
                    <option value="">—</option>
                    {OFFICE_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                <td><StarRating value={m.rating} onChange={v => updateMember(idx, { rating: v as 1|2|3|4|5 })} /></td>
                <td><input type="text" value={m.notes || ''} placeholder="Notes…" onChange={e => updateMember(idx, { notes: e.target.value })} /></td>
                <td><button className="pjm-btn-icon" onClick={() => removeMember(idx)}><TrashIcon /></button></td>
              </tr>
            );
          };

          const fieldRow = (m: PostTeamMemberReview) => {
            const idx = members.indexOf(m);
            return (
              <tr key={m.id}>
                <td style={{ fontWeight: 500, fontSize: '0.85rem' }}>{m.name}</td>
                <td>
                  <select value={m.trade || ''} onChange={e => updateMember(idx, { trade: e.target.value || undefined })} style={teamSelectStyle}>
                    <option value="">—</option>
                    {ASSIGNMENT_TRADES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </td>
                <td>
                  <select value={m.role || ''} onChange={e => updateMember(idx, { role: e.target.value })} style={teamSelectStyle}>
                    <option value="">—</option>
                    {ASSIGNMENT_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                <td><StarRating value={m.rating} onChange={v => updateMember(idx, { rating: v as 1|2|3|4|5 })} /></td>
                <td><input type="text" value={m.notes || ''} placeholder="Notes…" onChange={e => updateMember(idx, { notes: e.target.value })} /></td>
                <td><button className="pjm-btn-icon" onClick={() => removeMember(idx)}><TrashIcon /></button></td>
              </tr>
            );
          };

          return (
            <div style={{ marginBottom: '1rem' }}>
              {/* Office / Management */}
              <div style={groupLabelStyle}>Office / Management</div>
              <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
                <thead><tr><th>Name</th><th style={{ width: 160 }}>Role</th><th style={{ width: 120 }}>Rating</th><th>Notes</th><th style={{ width: 32 }} /></tr></thead>
                <tbody>{mgmtMembers.map(m => mgmtRow(m))}</tbody>
              </table>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '1.25rem' }}>
                <span style={{ fontSize: '12px', color: '#6b7280', whiteSpace: 'nowrap' }}>+ Add:</span>
                <SearchableSelect
                  options={employeeOptions}
                  value={addMgmtValue}
                  onChange={val => {
                    if (!val) return;
                    const emp = allEmployees.find(e => String(e.id) === val);
                    if (!emp) return;
                    setTeamPerf(tp => ({
                      ...tp,
                      members: [...(tp.members || []), {
                        id: uid(),
                        name: `${emp.first_name} ${emp.last_name}`,
                        role: 'Project Manager',
                        employee_id: emp.id,
                      }],
                    }));
                    setAddMgmtValue('');
                  }}
                  placeholder="Search employees…"
                  style={{ width: 260 }}
                />
              </div>

              {/* Field Crew — grouped by trade */}
              <div style={groupLabelStyle}>Field Crew</div>
              {(() => {
                const fieldHead = (
                  <thead><tr><th>Name</th><th style={{ width: 130 }}>Trade</th><th style={{ width: 140 }}>Role</th><th style={{ width: 120 }}>Rating</th><th>Notes</th><th style={{ width: 32 }} /></tr></thead>
                );
                const roleOrder = new Map<string, number>(ASSIGNMENT_ROLES.map((r, i) => [r, i]));
                const sortByRole = (a: PostTeamMemberReview, b: PostTeamMemberReview) =>
                  (roleOrder.get(a.role) ?? 999) - (roleOrder.get(b.role) ?? 999);

                const tradeGroups: { label: string; rows: PostTeamMemberReview[] }[] = [];
                const seen = new Set<string>();
                // Known trades first (preserves ASSIGNMENT_TRADES order)
                for (const trade of ASSIGNMENT_TRADES) {
                  const rows = fieldMembers.filter(m => m.trade === trade).sort(sortByRole);
                  if (rows.length) { tradeGroups.push({ label: trade, rows }); seen.add(trade); }
                }
                // Any unknown/custom trades
                const otherTrades = [...new Set(fieldMembers.filter(m => m.trade && !seen.has(m.trade)).map(m => m.trade!))];
                for (const trade of otherTrades) {
                  tradeGroups.push({ label: trade, rows: fieldMembers.filter(m => m.trade === trade).sort(sortByRole) });
                }
                // No trade
                const noTrade = fieldMembers.filter(m => !m.trade).sort(sortByRole);
                if (noTrade.length) tradeGroups.push({ label: 'Unassigned', rows: noTrade });

                return tradeGroups.map(({ label, rows }) => (
                  <div key={label} style={{ marginBottom: '0.75rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#6b7280', marginBottom: '0.25rem', paddingLeft: 2 }}>{label}</div>
                    <table className="pjm-detail-table">
                      {fieldHead}
                      <tbody>{rows.map(m => fieldRow(m))}</tbody>
                    </table>
                  </div>
                ));
              })()}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '12px', color: '#6b7280', whiteSpace: 'nowrap' }}>+ Add:</span>
                <SearchableSelect
                  options={employeeOptions}
                  value={addFieldValue}
                  onChange={val => {
                    if (!val) return;
                    const emp = allEmployees.find(e => String(e.id) === val);
                    if (!emp) return;
                    const snap = snapshot?.team.find(m => m.emp_id === emp.id);
                    setTeamPerf(tp => ({
                      ...tp,
                      members: [...(tp.members || []), {
                        id: uid(),
                        name: `${emp.first_name} ${emp.last_name}`,
                        role: snap?.role || '',
                        trade: snap?.trade || undefined,
                        employee_id: emp.id,
                      }],
                    }));
                    setAddFieldValue('');
                  }}
                  placeholder="Search employees…"
                  style={{ width: 260 }}
                />
              </div>
            </div>
          );
        })()}

        <div>
          <label className="pjm-field-label">Overall Team Notes</label>
          <textarea className="pjm-textarea" rows={3} value={teamPerf.overall_notes || ''} placeholder="Overall team performance narrative, recognition, notable contributions…" onChange={e => setTeamPerf(tp => ({ ...tp, overall_notes: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'team_performance' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('team_performance', teamPerf)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* Project Contacts */}
      <Section title="Project Contacts" sub="GC, Owner, Architect, and other key contacts" defaultOpen>
        {contacts.length > 0 && (() => {
          const getReview = (c: typeof contacts[0]): ContactReview => {
            const key = `${c.company}|${c.first_name}|${c.last_name}`;
            return contactSum.contact_reviews?.find(r => r.key === key) || { key };
          };
          const updateReview = (c: typeof contacts[0], patch: Partial<ContactReview>) => {
            const key = `${c.company}|${c.first_name}|${c.last_name}`;
            setContactSum(cs => {
              const reviews = cs.contact_reviews || [];
              const idx = reviews.findIndex(r => r.key === key);
              if (idx >= 0) {
                return { ...cs, contact_reviews: reviews.map((r, i) => i === idx ? { ...r, ...patch } : r) };
              }
              return { ...cs, contact_reviews: [...reviews, { key, ...patch }] };
            });
          };
          return (
            <div className="pjm-auto-block">
              <div className="pjm-auto-block-title">
                <span className="pjm-auto-badge">AUTO</span>
                Project Companies & Contacts
              </div>
              <table className="pjm-team-table">
                <thead><tr><th>Role</th><th>Company</th><th>Contact</th><th>Phone</th><th style={{ width: 110 }}>Rating</th><th>Notes</th></tr></thead>
                <tbody>
                  {contacts.map((c, i) => {
                    const review = getReview(c);
                    return (
                      <tr key={i}>
                        <td>{COMPANY_ROLE_LABELS[c.company_role] || c.company_role}</td>
                        <td style={{ fontWeight: 500 }}>{c.company}</td>
                        <td>{c.first_name} {c.last_name}{c.title ? `, ${c.title}` : ''}</td>
                        <td>{c.phone || '—'}</td>
                        <td><StarRating value={review.rating} onChange={v => updateReview(c, { rating: v as 1|2|3|4|5 })} /></td>
                        <td><input type="text" value={review.notes || ''} placeholder="Notes…" onChange={e => updateReview(c, { notes: e.target.value })} style={{ width: '100%', border: 'none', background: 'transparent', fontSize: '0.8rem', outline: 'none', fontFamily: 'inherit' }} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {/* Additional contacts */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.5rem' }}>Additional Contacts</div>
          <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
            <thead><tr><th>Role</th><th>Name</th><th>Phone</th><th>Email</th><th style={{ width: 32 }}></th></tr></thead>
            <tbody>
              {(contactSum.additional_contacts || []).map((c, i) => (
                <tr key={c.id}>
                  <td><input type="text" value={c.role} placeholder="Role" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, role: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={c.name} placeholder="Name" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, name: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={c.phone || ''} placeholder="Phone" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, phone: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={c.email || ''} placeholder="Email" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, email: e.target.value } : r) }))} /></td>
                  <td><button className="pjm-btn-icon" onClick={() => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="pjm-btn-ghost" onClick={() => setContactSum(cs => ({ ...cs, additional_contacts: [...(cs.additional_contacts || []), { id: uid(), role: '', name: '' }] }))}>+ Add Contact</button>
        </div>

        <div>
          <label className="pjm-field-label">Contact Notes</label>
          <textarea className="pjm-textarea" rows={2} value={contactSum.notes || ''} placeholder="Relationship notes, key interactions, recommendations for future work…" onChange={e => setContactSum(cs => ({ ...cs, notes: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'contact_summary' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('contact_summary', contactSum)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* ══════════════════════════════════════════════════════════
          TAB 2 — POST-FINANCIAL
          ══════════════════════════════════════════════════════════ */}
      <div className="pjm-tab-label">
        <span>Tab 2</span> Post-Financial
      </div>

      {/* Financial Summary */}
      <Section title="Financial Summary" sub="Contract value, earned revenue, and cost breakdown" defaultOpen>
        {/* Gain/Fade banner */}
        {gainFadePct != null && (
          <div className={`pjm-gain-banner ${gainBannerClass}`}>
            <div className="pjm-gain-item">
              <div className="label">Margin Gain / Fade</div>
              <div className="value">{fmtPct(gainFadePct)}</div>
            </div>
            <div className="pjm-gain-divider" />
            <div className="pjm-gain-item">
              <div className="label">Original Margin</div>
              <div className="value">{contract?.original_estimated_margin_pct != null ? (parseFloat(String(contract.original_estimated_margin_pct)) * 100).toFixed(1) + '%' : '—'}</div>
            </div>
            <div className="pjm-gain-divider" />
            <div className="pjm-gain-item">
              <div className="label">Final GP%</div>
              <div className="value">{contract?.gross_profit_percent != null ? (parseFloat(String(contract.gross_profit_percent)) * 100).toFixed(1) + '%' : '—'}</div>
            </div>
            {gainFadeDollars != null && (
              <>
                <div className="pjm-gain-divider" />
                <div className="pjm-gain-item">
                  <div className="label">Dollar Gain / Fade</div>
                  <div className="value">{fmt(gainFadeDollars)}</div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Cost breakdown table */}
        <div className="pjm-auto-block">
          <div className="pjm-auto-block-title">
            <span className="pjm-auto-badge">AUTO</span>
            Final Cost Summary by Cost Type
          </div>
          {costByType.length > 0 ? (
            <table className="pjm-summary-table">
              <thead>
                <tr>
                  <th>Cost Type</th>
                  <th style={{ textAlign: 'right' }}>Estimated</th>
                  <th style={{ textAlign: 'right' }}>JTD Actual</th>
                  <th style={{ textAlign: 'right' }}>Variance</th>
                  {costByType.some(r => r.est_hours! > 0 || r.jtd_hours! > 0) && (
                    <><th style={{ textAlign: 'right' }}>Est. Hrs</th><th style={{ textAlign: 'right' }}>JTD Hrs</th></>
                  )}
                </tr>
              </thead>
              <tbody>
                {COST_TYPE_ORDER.map(ct => {
                  const r = costByType.find(x => x.cost_type === ct);
                  if (!r) return null;
                  const variance = r.est_cost - r.jtd_cost;
                  const hasHours = costByType.some(x => (x.est_hours! > 0 || x.jtd_hours! > 0));
                  return (
                    <tr key={ct}>
                      <td>{r.label}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.est_cost)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.jtd_cost)}</td>
                      <td style={{ textAlign: 'right' }} className={variance >= 0 ? 'pjm-positive' : 'pjm-negative'}>{fmt(variance)}</td>
                      {hasHours && <><td style={{ textAlign: 'right' }}>{r.est_hours ? r.est_hours.toLocaleString() : '—'}</td><td style={{ textAlign: 'right' }}>{r.jtd_hours ? r.jtd_hours.toLocaleString() : '—'}</td></>}
                    </tr>
                  );
                })}
                <tr className="totals">
                  <td>TOTAL</td>
                  <td style={{ textAlign: 'right' }}>{fmt(totalEst)}</td>
                  <td style={{ textAlign: 'right' }}>{fmt(totalJtd)}</td>
                  <td style={{ textAlign: 'right' }} className={totalVar >= 0 ? 'pjm-positive' : 'pjm-negative'}>{fmt(totalVar)}</td>
                  {costByType.some(r => (r.est_hours! > 0 || r.jtd_hours! > 0)) && <><td /><td /></>}
                </tr>
              </tbody>
            </table>
          ) : (
            <div style={{ color: '#9ca3af', fontSize: '0.8125rem', fontStyle: 'italic' }}>No Vista phase code data linked. Financial summary unavailable.</div>
          )}
        </div>

        {/* Labor by Trade breakdown */}
        {laborByTrade.length > 0 && (
          <div className="pjm-auto-block">
            <div className="pjm-auto-block-title">
              <span className="pjm-auto-badge">AUTO</span>
              Labor Hours, Cost &amp; Rates by Trade
            </div>
            <table className="pjm-summary-table">
              <thead>
                <tr>
                  <th>Trade</th>
                  <th style={{ textAlign: 'right' }}>Est Hours</th>
                  <th style={{ textAlign: 'right' }}>JTD Hours</th>
                  <th style={{ textAlign: 'right' }}>Est Cost</th>
                  <th style={{ textAlign: 'right' }}>JTD Cost</th>
                  <th style={{ textAlign: 'right' }}>Variance</th>
                  <th style={{ textAlign: 'right' }}>Est Rate</th>
                  <th style={{ textAlign: 'right' }}>JTD Rate</th>
                </tr>
              </thead>
              <tbody>
                {laborByTrade.map(r => {
                  const variance = r.est_cost - r.jtd_cost;
                  const estRate = r.est_hours > 0 ? r.est_cost / r.est_hours : null;
                  const jtdRate = r.jtd_hours > 0 ? r.jtd_cost / r.jtd_hours : null;
                  return (
                    <tr key={r.trade}>
                      <td>{r.label}</td>
                      <td style={{ textAlign: 'right' }}>{r.est_hours ? r.est_hours.toLocaleString() : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{r.jtd_hours ? r.jtd_hours.toLocaleString() : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.est_cost)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.jtd_cost)}</td>
                      <td style={{ textAlign: 'right' }} className={variance >= 0 ? 'pjm-positive' : 'pjm-negative'}>{fmt(variance)}</td>
                      <td style={{ textAlign: 'right' }}>{estRate != null ? `$${estRate.toFixed(2)}` : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{jtdRate != null ? `$${jtdRate.toFixed(2)}` : '—'}</td>
                    </tr>
                  );
                })}
                {(() => {
                  const totEH = laborByTrade.reduce((s, r) => s + r.est_hours, 0);
                  const totJH = laborByTrade.reduce((s, r) => s + r.jtd_hours, 0);
                  const totEC = laborByTrade.reduce((s, r) => s + r.est_cost, 0);
                  const totJC = laborByTrade.reduce((s, r) => s + r.jtd_cost, 0);
                  const totVar = totEC - totJC;
                  const totEstRate = totEH > 0 ? totEC / totEH : null;
                  const totJtdRate = totJH > 0 ? totJC / totJH : null;
                  return (
                    <tr className="totals">
                      <td>TOTAL LABOR</td>
                      <td style={{ textAlign: 'right' }}>{totEH ? totEH.toLocaleString() : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{totJH ? totJH.toLocaleString() : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(totEC)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(totJC)}</td>
                      <td style={{ textAlign: 'right' }} className={totVar >= 0 ? 'pjm-positive' : 'pjm-negative'}>{fmt(totVar)}</td>
                      <td style={{ textAlign: 'right' }}>{totEstRate != null ? `$${totEstRate.toFixed(2)}` : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{totJtdRate != null ? `$${totJtdRate.toFixed(2)}` : '—'}</td>
                    </tr>
                  );
                })()}
              </tbody>
            </table>
          </div>
        )}

        {/* Contract summary */}
        {contract && (
          <div className="pjm-auto-block">
            <div className="pjm-auto-block-title">
              <span className="pjm-auto-badge">AUTO</span>
              Contract Summary
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.625rem', fontSize: '0.875rem' }}>
              {[
                { label: 'Contract Amount', value: fmt(contract.contract_amount) },
                { label: 'Projected Revenue', value: fmt(contract.projected_revenue) },
                { label: 'Earned Revenue', value: fmt(contract.earned_revenue) },
              ].map(({ label, value }) => (
                <div key={label} style={{ display: 'flex', gap: '0.5rem' }}>
                  <span style={{ color: '#6b7280', fontWeight: 500, minWidth: 130, flexShrink: 0 }}>{label}</span>
                  <span style={{ color: '#111827', fontWeight: 600 }}>{value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pjm-two-col" style={{ marginBottom: '1rem' }}>
          <div>
            <label className="pjm-field-label">Billing Notes</label>
            <textarea className="pjm-textarea" rows={3} value={financials.billing_notes || ''} placeholder="Final billing status, retainage, outstanding invoices…" onChange={e => setFinancials(f => ({ ...f, billing_notes: e.target.value }))} />
          </div>
          <div>
            <label className="pjm-field-label">Change Order Notes</label>
            <textarea className="pjm-textarea" rows={3} value={financials.change_order_notes || ''} placeholder="Number of COs, final approved value, pending COs…" onChange={e => setFinancials(f => ({ ...f, change_order_notes: e.target.value }))} />
          </div>
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'financials' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('financials', financials)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* Gain / Fade Detail */}
      <Section title="Gain / Fade Detail" sub="Category-level gain and fade breakdown" defaultOpen>
        {gainFadePct != null && (
          <div className={`pjm-gain-banner ${gainBannerClass}`} style={{ marginBottom: '1rem' }}>
            <div className="pjm-gain-item">
              <div className="label">Overall Margin Drift</div>
              <div className="value">{fmtPct(gainFadePct)} ({gainFadeDollars != null ? fmt(gainFadeDollars) : '—'})</div>
            </div>
          </div>
        )}

        {gainFadeNotes.length > 0 && (
          <div className="pjm-auto-block" style={{ marginBottom: '1rem' }}>
            <div className="pjm-auto-block-title">Auto-pulled from Projections &amp; Forecasting <span className="pjm-auto-badge">AUTO</span></div>
            <table className="pjm-detail-table">
              <thead>
                <tr>
                  <th style={{ width: '15%' }}>Cost Type</th>
                  <th style={{ width: '18%' }}>Category</th>
                  <th style={{ width: '15%', textAlign: 'right' }}>Amount</th>
                  <th>Description</th>
                  <th style={{ width: '10%' }}>Recognized</th>
                </tr>
              </thead>
              <tbody>
                {gainFadeNotes.map(note => (
                  <tr key={note.id}>
                    <td>{note.cost_type ? (COST_TYPE_LABELS[note.cost_type] || `Type ${note.cost_type}`) : '—'}</td>
                    <td>{note.category || '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: (note.amount ?? 0) >= 0 ? '#065f46' : '#991b1b' }}>
                      {note.amount == null ? '—' : fmt(note.amount)}
                    </td>
                    <td>{note.body}</td>
                    <td style={{ textAlign: 'center' }}>{note.recognized_in_financials ? '✓' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pjm-field-label" style={{ marginBottom: '0.5rem' }}>Additional Line Items</div>
        <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
          <thead>
            <tr>
              <th style={{ width: '20%' }}>Category</th>
              <th style={{ width: '15%', textAlign: 'right' }}>Amount ($)</th>
              <th>Explanation</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {(gainFade.line_items || []).map((item, i) => (
              <tr key={item.id}>
                <td><input type="text" value={item.category} placeholder="e.g. Labor, Material…" onChange={e => setGainFade(gf => ({ ...gf, line_items: gf.line_items?.map((r, j) => j === i ? { ...r, category: e.target.value } : r) }))} /></td>
                <td><input type="number" value={item.amount} placeholder="0" onChange={e => setGainFade(gf => ({ ...gf, line_items: gf.line_items?.map((r, j) => j === i ? { ...r, amount: Number(e.target.value) } : r) }))} /></td>
                <td><input type="text" value={item.explanation} placeholder="Explain the driver…" onChange={e => setGainFade(gf => ({ ...gf, line_items: gf.line_items?.map((r, j) => j === i ? { ...r, explanation: e.target.value } : r) }))} /></td>
                <td><button className="pjm-btn-icon" onClick={() => setGainFade(gf => ({ ...gf, line_items: gf.line_items?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pjm-add-row-bar">
          <button className="pjm-btn-ghost" onClick={() => setGainFade(gf => ({ ...gf, line_items: [...(gf.line_items || []), { id: uid(), category: '', amount: 0, explanation: '' }] }))}>+ Add Item</button>
        </div>

        <div className="pjm-notes-row" style={{ marginTop: '1rem' }}>
          <label className="pjm-field-label">Overall Narrative</label>
          <textarea className="pjm-textarea" rows={3} value={gainFade.overall_narrative || ''} placeholder="Summary of what drove the overall gain or fade…" onChange={e => setGainFade(gf => ({ ...gf, overall_narrative: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'gain_fade' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('gain_fade', gainFade)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* Cost Review */}
      <Section title="Cost Review — Notable Items" sub="Subcontractor final values, major material buys, notable variances" defaultOpen>
        <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
          <thead>
            <tr>
              <th style={{ width: '15%' }}>Category</th>
              <th style={{ width: '25%' }}>Description</th>
              <th style={{ width: '12%', textAlign: 'right' }}>Estimated</th>
              <th style={{ width: '12%', textAlign: 'right' }}>Final</th>
              <th>Notes</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {(costReview.items || []).map((item, i) => (
              <tr key={item.id}>
                <td>
                  <select value={item.category} onChange={e => setCostReview(cr => ({ ...cr, items: cr.items?.map((r, j) => j === i ? { ...r, category: e.target.value } : r) }))}>
                    <option value="">Select…</option>
                    <option value="Labor">Labor</option>
                    <option value="Material">Material</option>
                    <option value="Subcontract">Subcontract</option>
                    <option value="Equipment">Equipment</option>
                    <option value="General Conditions">Gen. Conditions</option>
                    <option value="Other">Other</option>
                  </select>
                </td>
                <td><input type="text" value={item.description} placeholder="Description" onChange={e => setCostReview(cr => ({ ...cr, items: cr.items?.map((r, j) => j === i ? { ...r, description: e.target.value } : r) }))} /></td>
                <td><input type="number" value={item.est_cost ?? ''} placeholder="$0" onChange={e => setCostReview(cr => ({ ...cr, items: cr.items?.map((r, j) => j === i ? { ...r, est_cost: e.target.value === '' ? undefined : Number(e.target.value) } : r) }))} /></td>
                <td><input type="number" value={item.final_cost ?? ''} placeholder="$0" onChange={e => setCostReview(cr => ({ ...cr, items: cr.items?.map((r, j) => j === i ? { ...r, final_cost: e.target.value === '' ? undefined : Number(e.target.value) } : r) }))} /></td>
                <td><input type="text" value={item.notes || ''} placeholder="Notes…" onChange={e => setCostReview(cr => ({ ...cr, items: cr.items?.map((r, j) => j === i ? { ...r, notes: e.target.value } : r) }))} /></td>
                <td><button className="pjm-btn-icon" onClick={() => setCostReview(cr => ({ ...cr, items: cr.items?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pjm-add-row-bar">
          <button className="pjm-btn-ghost" onClick={() => setCostReview(cr => ({ ...cr, items: [...(cr.items || []), { id: uid(), category: '', description: '' }] }))}>+ Add Item</button>
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'cost_review' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('cost_review', costReview)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* ══════════════════════════════════════════════════════════
          TAB 3 — LESSONS LEARNED
          ══════════════════════════════════════════════════════════ */}
      <div className="pjm-tab-label">
        <span>Tab 3</span> Lessons Learned
      </div>

      {/* Risk Outcomes */}
      <Section title="Risk Outcomes" sub="How identified risks and opportunities played out" defaultOpen>
        <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
          <thead>
            <tr>
              <th style={{ width: '25%' }}>Risk / Opportunity</th>
              <th style={{ width: '12%' }}>Original Level</th>
              <th style={{ width: '25%' }}>Actual Outcome</th>
              <th>Notes</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {(risksOut.outcomes || []).map((item, i) => (
              <tr key={item.id}>
                <td><input type="text" value={item.title} placeholder="Risk or opportunity description" onChange={e => setRisksOut(ro => ({ ...ro, outcomes: ro.outcomes?.map((r, j) => j === i ? { ...r, title: e.target.value } : r) }))} /></td>
                <td>
                  <select value={item.original_risk_level} onChange={e => setRisksOut(ro => ({ ...ro, outcomes: ro.outcomes?.map((r, j) => j === i ? { ...r, original_risk_level: e.target.value } : r) }))}>
                    <option value="">—</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MODERATE">MODERATE</option>
                    <option value="LOW">LOW</option>
                  </select>
                </td>
                <td><input type="text" value={item.actual_outcome} placeholder="What actually happened" onChange={e => setRisksOut(ro => ({ ...ro, outcomes: ro.outcomes?.map((r, j) => j === i ? { ...r, actual_outcome: e.target.value } : r) }))} /></td>
                <td><input type="text" value={item.notes || ''} placeholder="Notes…" onChange={e => setRisksOut(ro => ({ ...ro, outcomes: ro.outcomes?.map((r, j) => j === i ? { ...r, notes: e.target.value } : r) }))} /></td>
                <td><button className="pjm-btn-icon" onClick={() => setRisksOut(ro => ({ ...ro, outcomes: ro.outcomes?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="pjm-btn-ghost" onClick={() => setRisksOut(ro => ({ ...ro, outcomes: [...(ro.outcomes || []), { id: uid(), title: '', original_risk_level: '', actual_outcome: '' }] }))}>+ Add Risk Item</button>

        <div className="pjm-notes-row" style={{ marginTop: '1rem' }}>
          <label className="pjm-field-label">Additional Notes</label>
          <textarea className="pjm-textarea" rows={2} value={risksOut.additional_notes || ''} placeholder="Overall risk management narrative…" onChange={e => setRisksOut(ro => ({ ...ro, additional_notes: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'risks_outcomes' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('risks_outcomes', risksOut)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>

      {/* Lessons Learned */}
      <Section title="Lessons Learned" sub="What went well, what to improve, and recommendations for future projects" defaultOpen>
        {/* What Went Well */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#065f46', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
            <span style={{ fontSize: '1rem' }}>✓</span> What Went Well
          </div>
          <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
            <thead><tr><th style={{ width: '25%' }}>Category</th><th>Description</th><th style={{ width: 32 }}></th></tr></thead>
            <tbody>
              {(lessons.what_went_well || []).map((item, i) => (
                <tr key={item.id}>
                  <td><input type="text" value={item.category} placeholder="e.g. Labor, Safety, Coordination…" onChange={e => setLessons(l => ({ ...l, what_went_well: l.what_went_well?.map((r, j) => j === i ? { ...r, category: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={item.description} placeholder="What went well and why" onChange={e => setLessons(l => ({ ...l, what_went_well: l.what_went_well?.map((r, j) => j === i ? { ...r, description: e.target.value } : r) }))} /></td>
                  <td><button className="pjm-btn-icon" onClick={() => setLessons(l => ({ ...l, what_went_well: l.what_went_well?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="pjm-btn-ghost" onClick={() => setLessons(l => ({ ...l, what_went_well: [...(l.what_went_well || []), { id: uid(), category: '', description: '' }] }))}>+ Add Item</button>
        </div>

        {/* What to Improve */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#7f1d1d', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
            <span style={{ fontSize: '1rem' }}>△</span> What to Improve
          </div>
          <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
            <thead><tr><th style={{ width: '25%' }}>Category</th><th>Description</th><th style={{ width: 32 }}></th></tr></thead>
            <tbody>
              {(lessons.what_to_improve || []).map((item, i) => (
                <tr key={item.id}>
                  <td><input type="text" value={item.category} placeholder="e.g. Communication, Procurement…" onChange={e => setLessons(l => ({ ...l, what_to_improve: l.what_to_improve?.map((r, j) => j === i ? { ...r, category: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={item.description} placeholder="What could have been done better" onChange={e => setLessons(l => ({ ...l, what_to_improve: l.what_to_improve?.map((r, j) => j === i ? { ...r, description: e.target.value } : r) }))} /></td>
                  <td><button className="pjm-btn-icon" onClick={() => setLessons(l => ({ ...l, what_to_improve: l.what_to_improve?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="pjm-btn-ghost" onClick={() => setLessons(l => ({ ...l, what_to_improve: [...(l.what_to_improve || []), { id: uid(), category: '', description: '' }] }))}>+ Add Item</button>
        </div>

        {/* Recommendations */}
        <div>
          <label className="pjm-field-label">Recommendations for Future Similar Projects</label>
          <textarea className="pjm-textarea" rows={4} value={lessons.recommendations || ''} placeholder="Key takeaways and actionable recommendations for the next similar project…" onChange={e => setLessons(l => ({ ...l, recommendations: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'lessons_learned' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => save('lessons_learned', lessons)} disabled={updateSection.isPending}>Save</button>
        </div>
      </Section>
    </div>
  );
};

const teamSelectStyle: React.CSSProperties = {
  width: '100%', height: 28, padding: '0 6px', fontSize: '0.8rem',
  border: '1px solid #e2e8f0', borderRadius: 4, background: '#fff',
  fontFamily: 'inherit', color: '#1e293b',
};

const groupLabelStyle: React.CSSProperties = {
  fontSize: '0.72rem', fontWeight: 700, color: '#374151',
  textTransform: 'uppercase', letterSpacing: '0.05em',
  marginBottom: '0.375rem', marginTop: '0.25rem',
};

export default PostJobMeetingPage;
