// @refresh reset
import React, { useState, useCallback, useEffect, useRef } from 'react';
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
  PostGainFade,
  PostGainFadeItem,
  PostRisksOutcomes,
  PostRiskOutcomeItem,
  PostLessonsLearned,
  PostLessonsLearnedItem,
  PostCaseStudy,
  PostJobMeetingImage,
  PostJobLaborByTrade,
  PostMeetingNoteItem,
  PostVendors,
  PostVendorItem,
  PostShoutOuts,
  PostShoutOutItem,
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
  id?: string;
  num?: number;
}

const Section: React.FC<SectionProps> = ({ title, sub, children, defaultOpen = false, id, num }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div id={id} className={`pjm-section${open ? ' expanded' : ''}`}>
      <div className="pjm-section-header" onClick={() => setOpen(o => !o)}>
        {num != null && <span className="pjm-section-num">{num}</span>}
        <div className="pjm-section-title">
          <h3>{title}</h3>
          {sub && <div className="pjm-section-sub">{sub}</div>}
        </div>
        <ChevronIcon open={open} />
      </div>
      {open && <div className="pjm-section-body">{children}</div>}
    </div>
  );
};

// ── Autosave hook — fires onSave 1.2s after value stabilizes, skips initial population ──
function useAutosave<T>(value: T, onSave: (v: T) => void, ready: boolean, delay = 1200) {
  const isFirst = useRef(true);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  useEffect(() => {
    if (!ready) return;
    if (isFirst.current) { isFirst.current = false; return; }
    const t = setTimeout(() => onSaveRef.current(value), delay);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ready]);
}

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

  const [aiLoading, setAiLoading] = useState(false);
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);
  const handleAiGenerate = () => setAiConfirmOpen(true);
  const handleAiConfirm = async () => {
    setAiConfirmOpen(false);
    setAiLoading(true);
    try {
      const result = await postJobMeetingApi.aiGenerate(pid, {
        title: caseStudy.title || project?.name,
        city: contract?.ship_city || project?.ship_city,
        state: contract?.ship_state || project?.ship_state,
        market: caseStudy.market || project?.market,
        contract_amount: contract?.contract_amount,
        services_provided: caseStudy.services_provided,
        construction_type: caseStudy.construction_type,
      });
      setCaseStudy(c => ({
        ...c,
        subtitle: result.subtitle || c.subtitle,
        executive_summary: result.executive_summary,
        challenge: result.challenge,
        solution: result.solution,
        results: result.results,
      }));
    } catch (e: any) {
      console.error('AI generate failed', e);
      alert('AI generation failed: ' + (e?.response?.data?.error || e?.message || 'Unknown error'));
    } finally {
      setAiLoading(false);
    }
  };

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

  // Risks Outcomes
  const [risksOut, setRisksOut] = useState<PostRisksOutcomes>({});
  const [risksOutInit, setRisksOutInit] = useState(false);
  if (meeting && !risksOutInit) { setRisksOut(meeting.risks_outcomes || {}); setRisksOutInit(true); }

  // Lessons Learned
  const [lessons, setLessons] = useState<PostLessonsLearned>({});
  const [lessonsInit, setLessonsInit] = useState(false);
  if (meeting && !lessonsInit) { setLessons(meeting.lessons_learned || {}); setLessonsInit(true); }

  // Vendors
  const [vendors, setVendors] = useState<PostVendors>({});
  const [vendorsInit, setVendorsInit] = useState(false);
  if (meeting && !vendorsInit) { setVendors(meeting.vendors || {}); setVendorsInit(true); }

  // Shout Outs
  const [shoutOuts, setShoutOuts] = useState<PostShoutOuts>({});
  const [shoutOutsInit, setShoutOutsInit] = useState(false);
  if (meeting && !shoutOutsInit) { setShoutOuts(meeting.shout_outs || {}); setShoutOutsInit(true); }

  // Case Study
  const [caseStudy, setCaseStudy] = useState<PostCaseStudy>({});
  const [caseStudyInit, setCaseStudyInit] = useState(false);
  if (meeting && !caseStudyInit) {
    const cs = { ...(meeting.case_study || {}) };
    if (!cs.market && project?.market) cs.market = project.market;
    setCaseStudy(cs);
    setCaseStudyInit(true);
  }

  // Section completion
  const [sectionCompletion, setSectionCompletion] = useState<Record<string, boolean>>({});
  const [sectionCompletionInit, setSectionCompletionInit] = useState(false);
  if (meeting && !sectionCompletionInit) { setSectionCompletion(meeting.section_completion || {}); setSectionCompletionInit(true); }

  // ── Autosave ───────────────────────────────────────────────────────────────
  useAutosave(summary,    v => updateSection.mutate({ section: 'project_summary',  data: v }), summaryInit);
  useAutosave(teamPerf,   v => updateSection.mutate({ section: 'team_performance', data: v }), teamPerfInit);
  useAutosave(contactSum, v => updateSection.mutate({ section: 'contact_summary',  data: v }), contactSumInit);
  useAutosave(financials, v => updateSection.mutate({ section: 'financials',        data: v }), financialsInit);
  useAutosave(gainFade,   v => updateSection.mutate({ section: 'gain_fade',         data: v }), gainFadeInit);
  useAutosave(risksOut,   v => updateSection.mutate({ section: 'risks_outcomes',    data: v }), risksOutInit);
  useAutosave(lessons,    v => updateSection.mutate({ section: 'lessons_learned',   data: v }), lessonsInit);
  useAutosave(vendors,    v => updateSection.mutate({ section: 'vendors',           data: v }), vendorsInit);
  useAutosave(shoutOuts,  v => updateSection.mutate({ section: 'shout_outs',        data: v }), shoutOutsInit);
  useAutosave(caseStudy,  v => updateSection.mutate({ section: 'case_study',        data: { ...v, market: v.market ?? project?.market ?? '' } }), caseStudyInit);

  // ── Mark Complete ──────────────────────────────────────────────────────────
  const markComplete = useCallback((circleId: string, sectionKey: PostJobSection, currentData: any) => {
    updateSection.mutate({ section: sectionKey, data: currentData });
    setSectionCompletion(prev => {
      const updated = { ...prev, [circleId]: !prev[circleId] };
      updateSection.mutate({ section: 'section_completion', data: updated });
      return updated;
    });
  }, [updateSection]);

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
      {aiConfirmOpen && (
        <div className="pjm-ai-confirm-overlay" onClick={() => setAiConfirmOpen(false)}>
          <div className="pjm-ai-confirm" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="pjm-ai-confirm-header">
              <div className="pjm-ai-confirm-icon">
                <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 20, height: 20 }}>
                  <path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2z"/>
                </svg>
              </div>
              <div>
                <div className="pjm-ai-confirm-title">Titan AI Generate</div>
                <div className="pjm-ai-confirm-subtitle">Case Study — Story Section</div>
              </div>
              <button className="pjm-ai-confirm-close" onClick={() => setAiConfirmOpen(false)}>✕</button>
            </div>
            {/* Body */}
            <div className="pjm-ai-confirm-body">
              <p>For the best results, fill these out <strong>before</strong> generating:</p>
              {(() => {
                const hasConstType = (caseStudy.construction_type || []).length > 0;
                const hasServices = (caseStudy.services_provided || []).length > 0;
                const hasMarket = !!(caseStudy.market || project?.market);
                const prereqs = [
                  { label: 'Construction Type', done: hasConstType },
                  { label: 'Services Provided', done: hasServices },
                  { label: 'Market', done: hasMarket },
                ];
                const allDone = prereqs.every(p => p.done);
                return (
                  <>
                    <ul className="pjm-ai-confirm-list" style={{ marginBottom: '0.6rem' }}>
                      {prereqs.map(({ label, done }) => (
                        <li key={label} style={{ color: done ? '#065f46' : '#92400e' }}>
                          <span className="pjm-ai-confirm-check" style={{ color: done ? '#16a34a' : '#f59e0b' }}>{done ? '✓' : '!'}</span>
                          {label}
                          {!done && <span style={{ fontSize: '0.7rem', marginLeft: 4, color: '#b45309' }}>— not set</span>}
                        </li>
                      ))}
                    </ul>
                    {!allDone && (
                      <div className="pjm-ai-confirm-warning" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#78350f' }}>
                        <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 15, height: 15, flexShrink: 0, marginTop: 1, color: '#d97706' }}>
                          <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                        </svg>
                        Fill in the missing fields above for more accurate AI output. You can still generate now, but the results may be less specific.
                      </div>
                    )}
                  </>
                );
              })()}
              <p style={{ marginTop: '0.5rem' }}>Titan will generate content for:</p>
              <ul className="pjm-ai-confirm-list">
                {['Subtitle', 'Executive Summary', 'Challenge', 'Solution', 'Results'].map(s => (
                  <li key={s}>
                    <span className="pjm-ai-confirm-check">✓</span>
                    {s}
                  </li>
                ))}
              </ul>
              <div className="pjm-ai-confirm-warning">
                <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 15, height: 15, flexShrink: 0, marginTop: 1 }}>
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                </svg>
                Any existing content in these fields will be overwritten.
              </div>
            </div>
            {/* Footer */}
            <div className="pjm-ai-confirm-footer">
              <button className="pjm-ai-confirm-cancel" onClick={() => setAiConfirmOpen(false)}>Cancel</button>
              <button className="pjm-ai-confirm-go" onClick={handleAiConfirm}>
                <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 14, height: 14 }}>
                  <path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2z"/>
                </svg>
                Generate with Titan AI
              </button>
            </div>
          </div>
        </div>
      )}
      {aiLoading && (
        <div className="pjm-ai-overlay">
          <div className="pjm-ai-overlay-inner">
            <div className="pjm-ai-spinner">
              <div className="pjm-ai-ring" /><div className="pjm-ai-ring" /><div className="pjm-ai-ring" />
              <span className="pjm-ai-t">T</span>
            </div>
            <h3>Titan is Working…</h3>
            <div className="pjm-ai-msgs">
              <p className="pjm-ai-msg">Analyzing the project scope…</p>
              <p className="pjm-ai-msg">Crafting the mechanical story…</p>
              <p className="pjm-ai-msg">Writing the executive summary…</p>
              <p className="pjm-ai-msg">Describing challenge and solution…</p>
              <p className="pjm-ai-msg">Finalizing results narrative…</p>
            </div>
            <div className="pjm-ai-progress"><div className="pjm-ai-progress-fill" /></div>
          </div>
        </div>
      )}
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

      {/* ── Section progress circles ── */}
      {(() => {
        const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const sc = sectionCompletion;
        const circles = [
          { num: 1,  id: 'pjm-sec-overview',       label: 'Project Overview',       done: !!sc['pjm-sec-overview'] },
          { num: 2,  id: 'pjm-sec-financials',      label: 'Financial Summary',      done: !!sc['pjm-sec-financials'] },
          { num: 3,  id: 'pjm-sec-gain-fade',       label: 'Gain / Fade',            done: !!sc['pjm-sec-gain-fade'] },
          { num: 4,  id: 'pjm-sec-team',            label: 'Team Performance',       done: !!sc['pjm-sec-team'] },
          { num: 5,  id: 'pjm-sec-contacts',        label: 'Project Contacts',       done: !!sc['pjm-sec-contacts'] },
          { num: 6,  id: 'pjm-sec-uncontrollable',  label: 'Uncontrollable Issues',  done: !!sc['pjm-sec-uncontrollable'] },
          { num: 7,  id: 'pjm-sec-safety',          label: 'Safety',                 done: !!sc['pjm-sec-safety'] },
          { num: 8,  id: 'pjm-sec-schedule',        label: 'Schedule / Proc.',       done: !!sc['pjm-sec-schedule'] },
          { num: 9,  id: 'pjm-sec-logistics',       label: 'Logistics',              done: !!sc['pjm-sec-logistics'] },
          { num: 10, id: 'pjm-sec-virtual',         label: 'Virtual Construction',   done: !!sc['pjm-sec-virtual'] },
          { num: 11, id: 'pjm-sec-tool-crib',       label: 'Tool Crib',              done: !!sc['pjm-sec-tool-crib'] },
          { num: 12, id: 'pjm-sec-estimating',      label: 'Estimating',             done: !!sc['pjm-sec-estimating'] },
          { num: 13, id: 'pjm-sec-vendors',         label: 'Vendors',                done: !!sc['pjm-sec-vendors'] },
          { num: 14, id: 'pjm-sec-warranty',        label: 'Warranty & Service',     done: !!sc['pjm-sec-warranty'] },
          { num: 15, id: 'pjm-sec-cost-contract',   label: 'Cost & Contract',        done: !!sc['pjm-sec-cost-contract'] },
          { num: 16, id: 'pjm-sec-general',         label: 'General Comments',       done: !!sc['pjm-sec-general'] },
          { num: 17, id: 'pjm-sec-risk',            label: 'Risk Outcomes',          done: !!sc['pjm-sec-risk'] },
          { num: 18, id: 'pjm-sec-lessons',         label: 'Lessons Learned',        done: !!sc['pjm-sec-lessons'] },
          { num: 19, id: 'pjm-sec-shoutouts',       label: 'Shout Outs',             done: !!sc['pjm-sec-shoutouts'] },
        ];
        const doneCount = circles.filter(c => c.done).length;
        return (
          <div style={{ background: 'linear-gradient(135deg, #0f2a4e 0%, #1e3a5f 100%)', borderRadius: 10, padding: '0.875rem 1.25rem', marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#93c5fd', marginBottom: '0.625rem', letterSpacing: '0.05em' }}>
              SECTION PROGRESS — {doneCount} / {circles.length} COMPLETE
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 0.75rem' }}>
              {circles.map(({ num, id, label, done }) => (
                <button
                  key={id}
                  onClick={() => scrollTo(id)}
                  title={`Go to ${label}`}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                >
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: done ? '#16a34a' : 'rgba(255,255,255,0.15)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.7rem', fontWeight: 700, color: 'white',
                  }}>
                    {done ? '✓' : num}
                  </div>
                  <span style={{ fontSize: '0.6rem', fontWeight: done ? 700 : 400, color: done ? '#86efac' : '#93c5fd', textAlign: 'center', maxWidth: 68 }}>
                    {label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Project Overview */}
      <Section title="Project Overview" sub="Dates, contract value, and meeting summary" defaultOpen id="pjm-sec-overview" num={1}>
        {/* Auto-pulled facts */}
        <div className="pjm-auto-block">
          <div className="pjm-auto-block-title">
            <span className="pjm-auto-badge">AUTO</span>
            Vista / Project Data
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.625rem', fontSize: '0.875rem' }}>
            {[
              { label: 'Start Date', value: fmtDate(project?.start_date) },
              { label: 'End Date', value: fmtDate(contract?.end_date ?? project?.end_date) },
              { label: 'City / State', value: contract?.ship_city ? `${contract.ship_city}, ${contract.ship_state || ''}`.trim().replace(/,$/, '') : (project?.ship_city ? `${project.ship_city}, ${project.ship_state || ''}` : '—') },
              { label: 'Billing Type', value: contract?.bill_method || '—' },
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
        <div style={{ marginBottom: '1rem' }}>
          <label className="pjm-field-label">Overall Project Rating</label>
          <StarRating value={summary.overall_rating} onChange={v => setSummary(s => ({ ...s, overall_rating: v as 1|2|3|4|5 }))} />
        </div>

        {/* Case Study — Classification (placed first so AI Generate has full context) */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={groupLabelStyle}>Classification</div>
          <div className="pjm-two-col" style={{ marginBottom: '0.75rem' }}>
            <div>
              <label className="pjm-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                Market
                {project?.market && !caseStudy.market && <span style={{ fontSize: '0.7rem', color: '#6b7280', fontWeight: 400 }}>auto from project</span>}
              </label>
              <select className="pjm-input" value={caseStudy.market || project?.market || ''} onChange={e => setCaseStudy(c => ({ ...c, market: e.target.value }))}>
                <option value="">Select…</option>
                {MARKETS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                {(() => { const v = caseStudy.market || project?.market || ''; return v && !MARKETS.find(m => m.value === v) ? <option value={v}>{v}</option> : null; })()}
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

        {/* Case Study — Story */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ ...groupLabelStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Story</span>
            <button
              onClick={handleAiGenerate}
              disabled={aiLoading}
              style={{
                display: 'flex', alignItems: 'center', gap: '0.4rem',
                background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
                color: '#fff', border: 'none', borderRadius: 6,
                padding: '0.35rem 0.85rem', fontSize: '0.78rem', fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(124,58,237,0.35)',
                transition: 'all 0.15s',
              }}
            >
              <svg style={{ width: 13, height: 13 }} viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2z"/>
              </svg>
              Titan AI Generate
            </button>
          </div>
          <div className="pjm-two-col" style={{ marginBottom: '0.75rem' }}>
            <div>
              <label className="pjm-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                Title / Headline <span style={{ color: '#dc2626' }}>*</span>
                {!caseStudy.title && project?.name && <span style={{ fontSize: '0.7rem', color: '#6b7280', fontWeight: 400 }}>auto from project name — override to customize</span>}
              </label>
              <input className="pjm-input"
                value={caseStudy.title ?? project?.name ?? ''}
                placeholder="Case study headline…"
                onChange={e => setCaseStudy(c => ({ ...c, title: e.target.value }))} />
            </div>
            <div>
              <label className="pjm-field-label">Subtitle</label>
              <input className="pjm-input" value={caseStudy.subtitle || ''} placeholder="e.g. 48,000 SF Cleanroom Mechanical Package" onChange={e => setCaseStudy(c => ({ ...c, subtitle: e.target.value }))} />
            </div>
          </div>
          <label className="pjm-field-label">Executive Summary</label>
          <textarea className="pjm-textarea" rows={2} value={caseStudy.executive_summary || ''} placeholder="2-3 sentence overview for the reader…" onChange={e => setCaseStudy(c => ({ ...c, executive_summary: e.target.value }))} />
        </div>

        {/* Case Study — Content */}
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

        {/* Case Study — Metrics */}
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

        {/* Case Study — Images */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.375rem' }}>
            <div style={groupLabelStyle}>Project Images <span style={{ color: '#dc2626' }}>*</span></div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: pjmImages.length >= 3 ? '#065f46' : '#dc2626', background: pjmImages.length >= 3 ? '#d1fae5' : '#fee2e2', borderRadius: 20, padding: '1px 10px' }}>
              {pjmImages.length}/3 required
            </div>
          </div>
          <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 6, padding: '8px 12px', fontSize: '0.8rem', color: '#78350f', marginBottom: '0.75rem', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <span style={{ fontSize: '1rem', flexShrink: 0 }}>★</span>
            <span><strong>Upload high-quality images only.</strong> These will be used in marketing case studies and proposals. Use professional jobsite photos — finished work, clean installations, unique scopes.</span>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '2px dashed #cbd5e1', borderRadius: 8, padding: '24px 16px', cursor: 'pointer', background: '#f8fafc', marginBottom: '0.75rem' }}>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files)} disabled={imageUploading} />
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} style={{ width: 32, height: 32, color: '#94a3b8', marginBottom: 8 }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
            </svg>
            <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>{imageUploading ? 'Uploading…' : 'Click to upload images (JPG, PNG, WEBP)'}</span>
          </label>
          {pjmImages.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
              {pjmImages.map(img => (
                <div key={img.id} style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', background: '#fff', position: 'relative' }}>
                  <img src={img.image_url || img.file_path} alt={img.caption || img.file_name} style={{ width: '100%', height: 110, objectFit: 'cover', display: 'block' }} />
                  <div style={{ padding: '6px 8px' }}>
                    <input type="text" placeholder="Caption…" defaultValue={img.caption || ''}
                      style={{ width: '100%', border: 'none', borderBottom: '1px solid #e2e8f0', fontSize: '0.75rem', outline: 'none', background: 'transparent', padding: '2px 0' }}
                      onBlur={e => { if (e.target.value !== (img.caption || '')) postJobMeetingApi.updateImage(pid, img.id, { caption: e.target.value }).then(() => refetchImages()); }} />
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
          {(updateSection.isPending && (updateSection.variables?.section === 'project_summary' || updateSection.variables?.section === 'case_study')) && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => {
            updateSection.mutate({ section: 'case_study', data: { ...caseStudy, market: caseStudy.market ?? project?.market ?? '' } });
            markComplete('pjm-sec-overview', 'project_summary', summary);
          }} style={{ background: sectionCompletion['pjm-sec-overview'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-overview'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Financial Summary */}
      <Section title="Financial Summary" sub="Contract value, earned revenue, and cost breakdown" defaultOpen id="pjm-sec-financials" num={2}>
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

        {/* KPI Cards */}
        {contract && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.65rem', margin: '1rem 0' }}>
            {/* Contract */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.4rem' }}>Contract</div>
              {([
                { label: 'Contract Value',   value: fmt(contract.contract_amount),     bold: true },
                { label: 'Projected Revenue', value: fmt(contract.projected_revenue) },
                { label: 'Earned Revenue',   value: fmt(contract.earned_revenue) },
              ] as { label: string; value: string; bold?: boolean; color?: string }[]).map(({ label, value, bold }) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0.15rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{label}</span>
                  <span style={{ fontSize: '0.78rem', fontWeight: bold ? 700 : 400, color: '#1e293b' }}>{value}</span>
                </div>
              ))}
            </div>
            {/* Cost */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.4rem' }}>Total Cost</div>
              {([
                { label: 'Estimated',  value: fmt(totalEst) },
                { label: 'JTD Actual', value: fmt(totalJtd) },
                { label: 'Variance',   value: fmt(totalVar), color: totalVar >= 0 ? '#16a34a' : '#dc2626', bold: true },
              ] as { label: string; value: string; bold?: boolean; color?: string }[]).map(({ label, value, bold, color }) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0.15rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{label}</span>
                  <span style={{ fontSize: '0.78rem', fontWeight: bold ? 700 : 400, color: color || '#1e293b' }}>{value}</span>
                </div>
              ))}
            </div>
            {/* Labor */}
            {(() => {
              const totalEstHrs = laborByTrade.reduce((s, r) => s + (r.est_hours || 0), 0);
              const totalJtdHrs = laborByTrade.reduce((s, r) => s + (r.jtd_hours || 0), 0);
              const hrsVar = totalEstHrs - totalJtdHrs;
              const laborRow = costByType.find(r => r.cost_type === 1);
              return (
                <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.4rem' }}>Labor</div>
                  {([
                    { label: 'Est. Cost',   value: fmt(laborRow?.est_cost) },
                    { label: 'JTD Cost',    value: fmt(laborRow?.jtd_cost) },
                    { label: 'Est. Hours',  value: totalEstHrs ? totalEstHrs.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—' },
                    { label: 'JTD Hours',   value: totalJtdHrs ? totalJtdHrs.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—' },
                    { label: 'Hour Var.',   value: hrsVar ? (hrsVar >= 0 ? '+' : '') + hrsVar.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—', color: hrsVar >= 0 ? '#16a34a' : '#dc2626', bold: true },
                  ] as { label: string; value: string; bold?: boolean; color?: string }[]).map(({ label, value, bold, color }) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0.15rem 0', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{label}</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: bold ? 700 : 400, color: color || '#1e293b' }}>{value}</span>
                    </div>
                  ))}
                </div>
              );
            })()}
            {/* Margins */}
            <div className="card" style={{ padding: '0.6rem 0.75rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.25rem', marginBottom: '0.4rem' }}>Margins</div>
              {([
                { label: 'Original Margin', value: contract.original_estimated_margin_pct != null ? (parseFloat(String(contract.original_estimated_margin_pct)) * 100).toFixed(1) + '%' : '—' },
                { label: 'Final GP%', value: contract.gross_profit_percent != null ? (parseFloat(String(contract.gross_profit_percent)) * 100).toFixed(1) + '%' : '—', color: contract.gross_profit_percent != null ? (parseFloat(String(contract.gross_profit_percent)) >= 0 ? '#16a34a' : '#dc2626') : undefined },
                { label: 'Margin Drift', value: gainFadePct != null ? fmtPct(gainFadePct) : '—', color: gainFadePct != null ? (gainFadePct >= 0 ? '#16a34a' : '#dc2626') : undefined, bold: true },
                { label: 'Dollar Gain/Fade', value: gainFadeDollars != null ? fmt(gainFadeDollars) : '—', color: gainFadeDollars != null ? (gainFadeDollars >= 0 ? '#16a34a' : '#dc2626') : undefined, bold: true },
              ] as { label: string; value: string; bold?: boolean; color?: string }[]).map(({ label, value, bold, color }) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0.15rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{label}</span>
                  <span style={{ fontSize: '0.78rem', fontWeight: bold ? 700 : 400, color: color || '#1e293b' }}>{value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Cost breakdown table */}
        {(() => {
          const COST_TYPE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899'];
          const hasHours = costByType.some(r => (r.est_hours! > 0 || r.jtd_hours! > 0));
          const thS: React.CSSProperties = { textAlign: 'right', padding: '0.3rem 0.5rem', fontSize: '0.7rem', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid #e5e7eb', background: '#f9fafb' };
          const tdS: React.CSSProperties = { textAlign: 'right', padding: '0.35rem 0.5rem', fontSize: '0.8125rem', borderBottom: '1px solid #f3f4f6' };
          return (
            <div className="pjm-auto-block">
              <div className="pjm-auto-block-title"><span className="pjm-auto-badge">AUTO</span>Final Cost Summary by Cost Type</div>
              {costByType.length > 0 ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                  <thead>
                    <tr>
                      <th style={{ ...thS, textAlign: 'left' }}>Cost Type</th>
                      <th style={thS}>Estimated</th>
                      <th style={thS}>JTD Actual</th>
                      <th style={thS}>Variance</th>
                      {hasHours && <><th style={thS}>Est. Hrs</th><th style={thS}>JTD Hrs</th></>}
                    </tr>
                  </thead>
                  <tbody>
                    {COST_TYPE_ORDER.map((ct, i) => {
                      const r = costByType.find(x => x.cost_type === ct);
                      if (!r) return null;
                      const variance = r.est_cost - r.jtd_cost;
                      return (
                        <tr key={ct} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ ...tdS, textAlign: 'left', fontWeight: 600 }}>
                            <span style={{ display: 'inline-block', width: '1.2rem', height: '1.2rem', lineHeight: '1.2rem', textAlign: 'center', borderRadius: '3px', marginRight: '0.4rem', backgroundColor: COST_TYPE_COLORS[i] || '#94a3b8', color: '#fff', fontSize: '0.65rem', fontWeight: 700 }}>{i + 1}</span>
                            {r.label}
                          </td>
                          <td style={tdS}>{fmt(r.est_cost)}</td>
                          <td style={tdS}>{fmt(r.jtd_cost)}</td>
                          <td style={{ ...tdS, fontWeight: 600, color: variance >= 0 ? '#16a34a' : '#dc2626' }}>{fmt(variance)}</td>
                          {hasHours && <><td style={tdS}>{r.est_hours ? r.est_hours.toLocaleString() : '—'}</td><td style={{ ...tdS, color: r.jtd_hours && r.est_hours && r.jtd_hours > r.est_hours ? '#dc2626' : undefined }}>{r.jtd_hours ? r.jtd_hours.toLocaleString() : '—'}</td></>}
                        </tr>
                      );
                    })}
                    <tr style={{ borderTop: '2px solid #e5e7eb' }}>
                      <td style={{ ...tdS, textAlign: 'left', fontWeight: 700 }}>Total for Contract</td>
                      <td style={{ ...tdS, fontWeight: 700 }}>{fmt(totalEst)}</td>
                      <td style={{ ...tdS, fontWeight: 700 }}>{fmt(totalJtd)}</td>
                      <td style={{ ...tdS, fontWeight: 700, color: totalVar >= 0 ? '#16a34a' : '#dc2626' }}>{fmt(totalVar)}</td>
                      {hasHours && <><td /><td /></>}
                    </tr>
                  </tbody>
                </table>
              ) : (
                <div style={{ color: '#9ca3af', fontSize: '0.8125rem', fontStyle: 'italic' }}>No Vista phase code data linked. Financial summary unavailable.</div>
              )}
            </div>
          );
        })()}

        {/* Labor by Trade breakdown */}
        {laborByTrade.length > 0 && (() => {
          const TRADE_ABBR: Record<string, string> = { pf: 'PF', sm: 'SM', pl: 'PL', admin: 'AD', other: '?' };
          const TRADE_COLORS: Record<string, string> = { pf: '#2563eb', sm: '#10b981', pl: '#8b5cf6', admin: '#f59e0b', other: '#94a3b8' };
          const thS: React.CSSProperties = { textAlign: 'right', padding: '0.3rem 0.5rem', fontSize: '0.7rem', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid #e5e7eb', background: '#f9fafb' };
          const tdS: React.CSSProperties = { textAlign: 'right', padding: '0.35rem 0.5rem', fontSize: '0.8125rem', borderBottom: '1px solid #f3f4f6' };
          const totEH = laborByTrade.reduce((s, r) => s + r.est_hours, 0);
          const totJH = laborByTrade.reduce((s, r) => s + r.jtd_hours, 0);
          const totEC = laborByTrade.reduce((s, r) => s + r.est_cost, 0);
          const totJC = laborByTrade.reduce((s, r) => s + r.jtd_cost, 0);
          const totVar = totEC - totJC;
          const totEstRate = totEH > 0 ? totEC / totEH : null;
          const totJtdRate = totJH > 0 ? totJC / totJH : null;
          return (
            <div className="pjm-auto-block">
              <div className="pjm-auto-block-title"><span className="pjm-auto-badge">AUTO</span>Labor Breakdown</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                <thead>
                  <tr>
                    <th style={{ ...thS, textAlign: 'left' }}>Trade</th>
                    <th style={thS}>Est Hrs</th>
                    <th style={thS}>JTD Hrs</th>
                    <th style={thS}>Est Cost</th>
                    <th style={thS}>JTD Cost</th>
                    <th style={thS}>Variance</th>
                    <th style={thS}>Est Rate</th>
                    <th style={thS}>JTD Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {laborByTrade.map(r => {
                    const variance = r.est_cost - r.jtd_cost;
                    const estRate = r.est_hours > 0 ? r.est_cost / r.est_hours : null;
                    const jtdRate = r.jtd_hours > 0 ? r.jtd_cost / r.jtd_hours : null;
                    const tradeKey = (r.trade || '').toLowerCase();
                    const abbr = TRADE_ABBR[tradeKey] || r.trade?.slice(0, 2).toUpperCase() || '?';
                    const color = TRADE_COLORS[tradeKey] || '#94a3b8';
                    return (
                      <tr key={`${r.trade}-${r.location}`} style={{ borderBottom: '1px solid #f3f4f6' }}>
                        <td style={{ ...tdS, textAlign: 'left', fontWeight: 600 }}>
                          <span style={{ display: 'inline-block', width: '1.2rem', height: '1.2rem', lineHeight: '1.2rem', textAlign: 'center', borderRadius: '3px', marginRight: '0.4rem', backgroundColor: color, color: '#fff', fontSize: '0.55rem', fontWeight: 700 }}>{abbr}</span>
                          {r.label}
                        </td>
                        <td style={tdS}>{r.est_hours ? r.est_hours.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'}</td>
                        <td style={{ ...tdS, color: r.jtd_hours > r.est_hours ? '#dc2626' : undefined }}>{r.jtd_hours ? r.jtd_hours.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'}</td>
                        <td style={tdS}>{fmt(r.est_cost)}</td>
                        <td style={tdS}>{fmt(r.jtd_cost)}</td>
                        <td style={{ ...tdS, fontWeight: 600, color: variance >= 0 ? '#16a34a' : '#dc2626' }}>{fmt(variance)}</td>
                        <td style={tdS}>{estRate != null ? `$${estRate.toFixed(2)}` : '—'}</td>
                        <td style={tdS}>{jtdRate != null ? `$${jtdRate.toFixed(2)}` : '—'}</td>
                      </tr>
                    );
                  })}
                  <tr style={{ borderTop: '2px solid #e5e7eb' }}>
                    <td style={{ ...tdS, textAlign: 'left', fontWeight: 700 }}>Total Labor</td>
                    <td style={{ ...tdS, fontWeight: 700 }}>{totEH ? totEH.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'}</td>
                    <td style={{ ...tdS, fontWeight: 700, color: totJH > totEH ? '#dc2626' : undefined }}>{totJH ? totJH.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'}</td>
                    <td style={{ ...tdS, fontWeight: 700 }}>{fmt(totEC)}</td>
                    <td style={{ ...tdS, fontWeight: 700 }}>{fmt(totJC)}</td>
                    <td style={{ ...tdS, fontWeight: 700, color: totVar >= 0 ? '#16a34a' : '#dc2626' }}>{fmt(totVar)}</td>
                    <td style={{ ...tdS, fontWeight: 700 }}>{totEstRate != null ? `$${totEstRate.toFixed(2)}` : '—'}</td>
                    <td style={{ ...tdS, fontWeight: 700 }}>{totJtdRate != null ? `$${totJtdRate.toFixed(2)}` : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })()}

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
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-financials', 'financials', financials)}
            style={{ background: sectionCompletion['pjm-sec-financials'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-financials'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Gain / Fade Detail */}
      <Section title="Gain / Fade Detail" sub="Category-level gain and fade breakdown" defaultOpen id="pjm-sec-gain-fade" num={3}>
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
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-gain-fade', 'gain_fade', gainFade)}
            style={{ background: sectionCompletion['pjm-sec-gain-fade'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-gain-fade'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Team Performance */}
      <Section title="Team Performance" sub="Project team roster and performance ratings" defaultOpen id="pjm-sec-team" num={4}>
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
                <td />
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

          {/* Build trade groups for field crew */}
          const roleOrderMap = new Map<string, number>(ASSIGNMENT_ROLES.map((r, i) => [r, i]));
          const sortFn = (a: PostTeamMemberReview, b: PostTeamMemberReview) =>
            (roleOrderMap.get(a.role) ?? 999) - (roleOrderMap.get(b.role) ?? 999);
          const tradeGroups: { label: string; rows: PostTeamMemberReview[] }[] = [];
          const seenTrades = new Set<string>();
          for (const trade of ASSIGNMENT_TRADES) {
            const rows = fieldMembers.filter(m => m.trade === trade).sort(sortFn);
            if (rows.length) { tradeGroups.push({ label: trade, rows }); seenTrades.add(trade); }
          }
          const otherTrades = [...new Set(fieldMembers.filter(m => m.trade && !seenTrades.has(m.trade)).map(m => m.trade!))];
          for (const trade of otherTrades) {
            tradeGroups.push({ label: trade, rows: fieldMembers.filter(m => m.trade === trade).sort(sortFn) });
          }
          const noTrade = fieldMembers.filter(m => !m.trade).sort(sortFn);
          if (noTrade.length) tradeGroups.push({ label: 'Unassigned', rows: noTrade });

          const groupBandStyle: React.CSSProperties = {
            background: '#f1f5f9', fontSize: '0.7rem', fontWeight: 700, color: '#475569',
            textTransform: 'uppercase', letterSpacing: '0.06em',
            padding: '0.35rem 0.5rem', borderBottom: '1px solid #e2e8f0',
          };
          const tradeBandStyle: React.CSSProperties = {
            fontSize: '0.72rem', fontWeight: 600, color: '#6b7280',
            padding: '0.25rem 0.5rem 0.25rem 0.75rem', borderBottom: '1px solid #f1f5f9',
          };

          return (
            <div style={{ marginBottom: '1rem' }}>
              {/* Single unified table — one colgroup controls all column widths */}
              <table className="pjm-detail-table" style={{ marginBottom: '0.75rem' }}>
                <colgroup>
                  <col /><col style={{ width: 130 }} /><col style={{ width: 160 }} /><col style={{ width: 120 }} /><col /><col style={{ width: 32 }} />
                </colgroup>
                <thead><tr><th>Name</th><th>Trade</th><th>Role</th><th>Rating</th><th>Notes</th><th /></tr></thead>
                <tbody>
                  {/* Office / Management group */}
                  <tr><td colSpan={6} style={groupBandStyle}>Office / Management</td></tr>
                  {mgmtMembers.map(m => mgmtRow(m))}
                  {/* Field Crew group */}
                  <tr><td colSpan={6} style={{ ...groupBandStyle, borderTop: '2px solid #cbd5e1' }}>Field Crew</td></tr>
                  {tradeGroups.flatMap(({ label, rows }) => [
                    <tr key={`tg-${label}`}><td colSpan={6} style={tradeBandStyle}>{label}</td></tr>,
                    ...rows.map(m => fieldRow(m)),
                  ])}
                </tbody>
              </table>

              {/* Add buttons */}
              <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '12px', color: '#6b7280', whiteSpace: 'nowrap' }}>+ Management:</span>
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '12px', color: '#6b7280', whiteSpace: 'nowrap' }}>+ Field Crew:</span>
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
            </div>
          );
        })()}

        <div>
          <label className="pjm-field-label">Overall Team Notes</label>
          <textarea className="pjm-textarea" rows={3} value={teamPerf.overall_notes || ''} placeholder="Overall team performance narrative, recognition, notable contributions…" onChange={e => setTeamPerf(tp => ({ ...tp, overall_notes: e.target.value }))} />
        </div>

        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'team_performance' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-team', 'team_performance', teamPerf)}
            style={{ background: sectionCompletion['pjm-sec-team'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-team'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Project Contacts */}
      <Section title="Project Contacts" sub="GC, Owner, Architect, and other key contacts" defaultOpen id="pjm-sec-contacts" num={5}>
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
                <thead><tr><th>Role</th><th>Company</th><th>Contact</th><th style={{ width: 120 }}>Rating</th><th>Notes</th></tr></thead>
                <tbody>
                  {contacts.map((c, i) => {
                    const review = getReview(c);
                    return (
                      <tr key={i}>
                        <td>{COMPANY_ROLE_LABELS[c.company_role] || c.company_role}</td>
                        <td style={{ fontWeight: 500 }}>{c.company}</td>
                        <td>{c.first_name} {c.last_name}{c.title ? `, ${c.title}` : ''}</td>
                        <td><StarRating value={review.rating} onChange={v => updateReview(c, { rating: v as 1|2|3|4|5 })} /></td>
                        <td><input type="text" value={review.notes || ''} placeholder="Things to remember, would work with again, issues…" onChange={e => updateReview(c, { notes: e.target.value })} style={{ width: '100%', border: 'none', background: 'transparent', fontSize: '0.8rem', outline: 'none', fontFamily: 'inherit' }} /></td>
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
            <thead><tr><th style={{ width: '18%' }}>Role</th><th style={{ width: '22%' }}>Name</th><th style={{ width: 120 }}>Rating</th><th>Notes</th><th style={{ width: 32 }}></th></tr></thead>
            <tbody>
              {(contactSum.additional_contacts || []).map((c, i) => (
                <tr key={c.id}>
                  <td><input type="text" value={c.role} placeholder="Role" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, role: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={c.name} placeholder="Name" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, name: e.target.value } : r) }))} /></td>
                  <td><StarRating value={c.rating} onChange={v => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, rating: v as 1|2|3|4|5 } : r) }))} /></td>
                  <td><input type="text" value={c.notes || ''} placeholder="Things to remember, would work with again, issues…" onChange={e => setContactSum(cs => ({ ...cs, additional_contacts: cs.additional_contacts?.map((r, j) => j === i ? { ...r, notes: e.target.value } : r) }))} /></td>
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
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-contacts', 'contact_summary', contactSum)}
            style={{ background: sectionCompletion['pjm-sec-contacts'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-contacts'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Meeting Notes Sections 6-12 — item + explanation tables */}
      {([
        { key: 'uncontrollable_issues', label: 'Uncontrollable Issues',    id: 'pjm-sec-uncontrollable' },
        { key: 'safety_discussion',     label: 'Safety',                   id: 'pjm-sec-safety' },
        { key: 'schedule_procurement',  label: 'Schedule / Procurement',   id: 'pjm-sec-schedule' },
        { key: 'logistics',             label: 'Logistics',                id: 'pjm-sec-logistics' },
        { key: 'virtual_construction',  label: 'Virtual Construction',     id: 'pjm-sec-virtual' },
        { key: 'tool_crib',             label: 'Tool Crib',                id: 'pjm-sec-tool-crib' },
        { key: 'estimating',            label: 'Estimating',               id: 'pjm-sec-estimating' },
      ] as { key: keyof Pick<typeof summary, 'uncontrollable_issues' | 'safety_discussion' | 'schedule_procurement' | 'logistics' | 'virtual_construction' | 'tool_crib' | 'estimating'>; label: string; id: string }[]).map(({ key, label, id }, sIdx) => {
        const items = (summary[key] as PostMeetingNoteItem[] | undefined) || [];
        const addItem = () => setSummary(s => ({ ...s, [key]: [...((s[key] as PostMeetingNoteItem[]) || []), { id: uid(), item: '', explanation: '' }] }));
        const updateItem = (i: number, field: 'item' | 'explanation', val: string) =>
          setSummary(s => ({ ...s, [key]: ((s[key] as PostMeetingNoteItem[]) || []).map((r, j) => j === i ? { ...r, [field]: val } : r) }));
        const removeItem = (i: number) =>
          setSummary(s => ({ ...s, [key]: ((s[key] as PostMeetingNoteItem[]) || []).filter((_, j) => j !== i) }));
        return (
          <Section key={key} title={label} defaultOpen id={id} num={6 + sIdx}>
            <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Item</th>
                  <th>Explanation</th>
                  <th style={{ width: 32 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, i) => (
                  <tr key={row.id}>
                    <td><input type="text" value={row.item} placeholder="Topic or item…" onChange={e => updateItem(i, 'item', e.target.value)} /></td>
                    <td className="pjm-td-explanation">
                      <textarea
                        value={row.explanation}
                        placeholder="Details or explanation…"
                        rows={1}
                        onChange={e => { updateItem(i, 'explanation', e.target.value); }}
                        onInput={e => { const t = e.target as HTMLTextAreaElement; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }}
                        ref={el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                      />
                    </td>
                    <td style={{ verticalAlign: 'top', paddingTop: '0.4rem' }}><button className="pjm-btn-icon" onClick={() => removeItem(i)}><TrashIcon /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pjm-add-row-bar">
              <button className="pjm-btn-ghost" onClick={addItem}>+ Add Item</button>
            </div>
            <div className="pjm-section-actions">
              {updateSection.isPending && updateSection.variables?.section === 'project_summary' && <span className="pjm-saving">Saving…</span>}
              <button className="pjm-btn-save" onClick={() => markComplete(id, 'project_summary', summary)}
                style={{ background: sectionCompletion[id] ? '#16a34a' : undefined }}>
                {sectionCompletion[id] ? '✓ Completed' : 'Mark Complete'}
              </button>
            </div>
          </Section>
        );
      })}

      {/* Vendors */}
      <Section title="Vendors" sub="Vendor performance during the project" defaultOpen id="pjm-sec-vendors" num={13}>
        <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
          <thead>
            <tr>
              <th style={{ width: '30%' }}>Vendor Name</th>
              <th style={{ width: 120 }}>Rating</th>
              <th>Comments</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {(vendors.items || []).map((v, i) => (
              <tr key={v.id}>
                <td><input type="text" className="pjm-input" value={v.name} placeholder="Vendor name…" onChange={e => setVendors(vs => ({ ...vs, items: (vs.items || []).map((r, j) => j === i ? { ...r, name: e.target.value } : r) }))} /></td>
                <td><StarRating value={v.rating} onChange={val => setVendors(vs => ({ ...vs, items: (vs.items || []).map((r, j) => j === i ? { ...r, rating: val as 1|2|3|4|5 } : r) }))} /></td>
                <td><input type="text" className="pjm-input" value={v.comments || ''} placeholder="Comments…" onChange={e => setVendors(vs => ({ ...vs, items: (vs.items || []).map((r, j) => j === i ? { ...r, comments: e.target.value } : r) }))} /></td>
                <td><button className="pjm-btn-icon" onClick={() => setVendors(vs => ({ ...vs, items: (vs.items || []).filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pjm-add-row-bar">
          <button className="pjm-btn-ghost" onClick={() => setVendors(vs => ({ ...vs, items: [...(vs.items || []), { id: uid(), name: '', rating: undefined, comments: '' }] }))}>+ Add Vendor</button>
        </div>
        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'vendors' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-vendors', 'vendors', vendors)} style={{ background: sectionCompletion['pjm-sec-vendors'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-vendors'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Meeting Notes Sections 14-15 — item + explanation tables */}
      {([
        { key: 'warranty_service',      label: 'Warranty and Service',     id: 'pjm-sec-warranty' },
        { key: 'cost_contract_review',  label: 'Cost and Contract Review', id: 'pjm-sec-cost-contract' },
      ] as { key: keyof Pick<typeof summary, 'warranty_service' | 'cost_contract_review'>; label: string; id: string }[]).map(({ key, label, id }, sIdx) => {
        const items = (summary[key] as PostMeetingNoteItem[] | undefined) || [];
        const addItem = () => setSummary(s => ({ ...s, [key]: [...((s[key] as PostMeetingNoteItem[]) || []), { id: uid(), item: '', explanation: '' }] }));
        const updateItem = (i: number, field: 'item' | 'explanation', val: string) =>
          setSummary(s => ({ ...s, [key]: ((s[key] as PostMeetingNoteItem[]) || []).map((r, j) => j === i ? { ...r, [field]: val } : r) }));
        const removeItem = (i: number) =>
          setSummary(s => ({ ...s, [key]: ((s[key] as PostMeetingNoteItem[]) || []).filter((_, j) => j !== i) }));
        return (
          <Section key={key} title={label} defaultOpen id={id} num={14 + sIdx}>
            <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Item</th>
                  <th>Explanation</th>
                  <th style={{ width: 32 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, i) => (
                  <tr key={row.id}>
                    <td><input type="text" value={row.item} placeholder="Topic or item…" onChange={e => updateItem(i, 'item', e.target.value)} /></td>
                    <td className="pjm-td-explanation">
                      <textarea
                        value={row.explanation}
                        placeholder="Details or explanation…"
                        rows={1}
                        onChange={e => { updateItem(i, 'explanation', e.target.value); }}
                        onInput={e => { const t = e.target as HTMLTextAreaElement; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }}
                        ref={el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                      />
                    </td>
                    <td style={{ verticalAlign: 'top', paddingTop: '0.4rem' }}><button className="pjm-btn-icon" onClick={() => removeItem(i)}><TrashIcon /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pjm-add-row-bar">
              <button className="pjm-btn-ghost" onClick={addItem}>+ Add Item</button>
            </div>
            <div className="pjm-section-actions">
              {updateSection.isPending && updateSection.variables?.section === 'project_summary' && <span className="pjm-saving">Saving…</span>}
              <button className="pjm-btn-save" onClick={() => markComplete(id, 'project_summary', summary)}
                style={{ background: sectionCompletion[id] ? '#16a34a' : undefined }}>
                {sectionCompletion[id] ? '✓ Completed' : 'Mark Complete'}
              </button>
            </div>
          </Section>
        );
      })}

      {/* General Comments — free-text */}
      <Section title="General Comments" defaultOpen id="pjm-sec-general" num={16}>
        <textarea className="pjm-textarea" rows={5} value={summary.meeting_notes || ''} onChange={e => setSummary(s => ({ ...s, meeting_notes: e.target.value }))} />
        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'project_summary' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-general', 'project_summary', summary)}
            style={{ background: sectionCompletion['pjm-sec-general'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-general'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Risk Outcomes */}
      <Section title="Risk Outcomes" sub="How identified risks and opportunities played out" defaultOpen id="pjm-sec-risk" num={17}>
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
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-risk', 'risks_outcomes', risksOut)}
            style={{ background: sectionCompletion['pjm-sec-risk'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-risk'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Lessons Learned */}
      <Section title="Lessons Learned" sub="What went well, what to improve, and recommendations for future projects" defaultOpen id="pjm-sec-lessons" num={18}>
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
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-lessons', 'lessons_learned', lessons)}
            style={{ background: sectionCompletion['pjm-sec-lessons'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-lessons'] ? '✓ Completed' : 'Mark Complete'}
          </button>
        </div>
      </Section>

      {/* Shout Outs */}
      <Section title="Shout Outs" sub="Recognize employees who performed exceptionally" defaultOpen id="pjm-sec-shoutouts" num={19}>
        <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
          <thead>
            <tr>
              <th style={{ width: '25%' }}>Name</th>
              <th style={{ width: '20%' }}>Role / Trade</th>
              <th>Recognition</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {(shoutOuts.items || []).map((s, i) => (
              <tr key={s.id}>
                <td><input type="text" className="pjm-input" value={s.name} placeholder="Employee name…" onChange={e => setShoutOuts(so => ({ ...so, items: (so.items || []).map((r, j) => j === i ? { ...r, name: e.target.value } : r) }))} /></td>
                <td><input type="text" className="pjm-input" value={s.role || ''} placeholder="Role or trade…" onChange={e => setShoutOuts(so => ({ ...so, items: (so.items || []).map((r, j) => j === i ? { ...r, role: e.target.value } : r) }))} /></td>
                <td><input type="text" className="pjm-input" value={s.notes || ''} placeholder="Why they're being recognized…" onChange={e => setShoutOuts(so => ({ ...so, items: (so.items || []).map((r, j) => j === i ? { ...r, notes: e.target.value } : r) }))} /></td>
                <td><button className="pjm-btn-icon" onClick={() => setShoutOuts(so => ({ ...so, items: (so.items || []).filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pjm-add-row-bar">
          <button className="pjm-btn-ghost" onClick={() => setShoutOuts(so => ({ ...so, items: [...(so.items || []), { id: uid(), name: '', role: '', notes: '' }] }))}>+ Add Shout Out</button>
        </div>
        <div className="pjm-section-actions">
          {updateSection.isPending && updateSection.variables?.section === 'shout_outs' && <span className="pjm-saving">Saving…</span>}
          <button className="pjm-btn-save" onClick={() => markComplete('pjm-sec-shoutouts', 'shout_outs', shoutOuts)} style={{ background: sectionCompletion['pjm-sec-shoutouts'] ? '#16a34a' : undefined }}>
            {sectionCompletion['pjm-sec-shoutouts'] ? '✓ Completed' : 'Mark Complete'}
          </button>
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

export default PostJobMeetingPage;
