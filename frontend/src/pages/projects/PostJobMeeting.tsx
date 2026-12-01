// @refresh reset
import React, { useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectsApi } from '../../services/projects';
import {
  postJobMeetingApi,
  PostJobMeeting,
  PostJobSection,
  PostProjectSummary,
  PostTeamPerformance,
  PostTeamMemberReview,
  PostContactSummary,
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
} from '../../services/postJobMeeting';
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
    // Pre-populate team members from snapshot if not already saved
    const saved = meeting.team_performance || {};
    if (!saved.members || saved.members.length === 0) {
      const members: PostTeamMemberReview[] = snapshot.team.map(m => ({
        id: uid(),
        name: `${m.first_name} ${m.last_name}`,
        role: m.role,
      }));
      setTeamPerf({ ...saved, members });
    } else {
      setTeamPerf(saved);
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

  const save = useCallback((section: PostJobSection, data: any) => {
    updateSection.mutate({ section, data });
  }, [updateSection]);

  if (loadingMeeting || loadingSnapshot) {
    return <div className="pjm-page" style={{ color: '#6b7280', fontSize: '0.875rem' }}>Loading…</div>;
  }

  const { contract, costByType = [], gainFadePct, gainFadeDollars, team = [], contacts = [], gainFadeNotes = [] } = snapshot || {};

  const totalEst = costByType.reduce((s, r) => s + (r.est_cost || 0), 0);
  const totalJtd = costByType.reduce((s, r) => s + (r.jtd_cost || 0), 0);
  const totalVar = totalEst - totalJtd;

  const gainBannerClass = gainFadePct == null ? 'neutral' : gainFadePct >= 0 ? 'positive' : 'negative';

  const mgmtRoles = new Set(['Project Manager','Assistant PM','Project Coordinator','Safety Manager','BIM Lead','BIM Manager','Project Engineer']);
  const mgmtTeam = team.filter(m => mgmtRoles.has(m.role));
  const fieldTeam = team.filter(m => !mgmtRoles.has(m.role));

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
          <button
            className={`pjm-status-badge ${meeting?.status === 'complete' ? 'pjm-status-complete' : 'pjm-status-draft'}`}
            onClick={() => setMeetingDate.mutate({ date: meeting?.meeting_date || null, status: meeting?.status === 'complete' ? 'draft' : 'complete' })}
            title="Click to toggle status"
          >
            {meeting?.status === 'complete' ? '✓ Complete' : 'Draft'}
          </button>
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

      {/* Team Performance */}
      <Section title="Team Performance" sub="Project team roster and performance notes" defaultOpen>
        {/* Auto-pulled team table */}
        {(mgmtTeam.length > 0 || fieldTeam.length > 0) && (
          <div className="pjm-auto-block">
            <div className="pjm-auto-block-title">
              <span className="pjm-auto-badge">AUTO</span>
              Project Assignments
            </div>
            {mgmtTeam.length > 0 && (
              <>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.375rem' }}>Office / Management</div>
                <table className="pjm-team-table" style={{ marginBottom: '0.75rem' }}>
                  <thead><tr><th>Role</th><th>Trade</th><th>Name</th><th>Email</th><th>Mobile</th></tr></thead>
                  <tbody>
                    {mgmtTeam.map((m, i) => (
                      <tr key={i}>
                        <td>{m.role}</td>
                        <td>{m.trade || '—'}</td>
                        <td style={{ fontWeight: 500 }}>{m.first_name} {m.last_name}</td>
                        <td>{m.email || '—'}</td>
                        <td>{m.mobile_phone || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {fieldTeam.length > 0 && (
              <>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.375rem' }}>Field Crew</div>
                <table className="pjm-team-table">
                  <thead><tr><th>Role</th><th>Trade</th><th>Name</th><th>Mobile</th></tr></thead>
                  <tbody>
                    {fieldTeam.map((m, i) => (
                      <tr key={i}>
                        <td>{m.role || '—'}</td>
                        <td>{m.trade || '—'}</td>
                        <td style={{ fontWeight: 500 }}>{m.first_name} {m.last_name}</td>
                        <td>{m.mobile_phone || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {/* Editable team performance ratings */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.5rem' }}>Performance Notes</div>
          <table className="pjm-detail-table" style={{ marginBottom: '0.5rem' }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th style={{ width: 120 }}>Rating</th>
                <th>Notes</th>
                <th style={{ width: 32 }}></th>
              </tr>
            </thead>
            <tbody>
              {(teamPerf.members || []).map((m, i) => (
                <tr key={m.id}>
                  <td><input type="text" value={m.name} placeholder="Name" onChange={e => setTeamPerf(tp => ({ ...tp, members: tp.members?.map((r, j) => j === i ? { ...r, name: e.target.value } : r) }))} /></td>
                  <td><input type="text" value={m.role} placeholder="Role" onChange={e => setTeamPerf(tp => ({ ...tp, members: tp.members?.map((r, j) => j === i ? { ...r, role: e.target.value } : r) }))} /></td>
                  <td>
                    <StarRating value={m.rating} onChange={v => setTeamPerf(tp => ({ ...tp, members: tp.members?.map((r, j) => j === i ? { ...r, rating: v as 1|2|3|4|5 } : r) }))} />
                  </td>
                  <td><input type="text" value={m.notes || ''} placeholder="Notes…" onChange={e => setTeamPerf(tp => ({ ...tp, members: tp.members?.map((r, j) => j === i ? { ...r, notes: e.target.value } : r) }))} /></td>
                  <td><button className="pjm-btn-icon" onClick={() => setTeamPerf(tp => ({ ...tp, members: tp.members?.filter((_, j) => j !== i) }))}><TrashIcon /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="pjm-btn-ghost" onClick={() => setTeamPerf(tp => ({ ...tp, members: [...(tp.members || []), { id: uid(), name: '', role: '' }] }))}>+ Add Member</button>
        </div>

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
        {contacts.length > 0 && (
          <div className="pjm-auto-block">
            <div className="pjm-auto-block-title">
              <span className="pjm-auto-badge">AUTO</span>
              Project Companies & Contacts
            </div>
            <table className="pjm-team-table">
              <thead><tr><th>Role</th><th>Company</th><th>Contact</th><th>Phone</th></tr></thead>
              <tbody>
                {contacts.map((c, i) => (
                  <tr key={i}>
                    <td>{COMPANY_ROLE_LABELS[c.company_role] || c.company_role}</td>
                    <td style={{ fontWeight: 500 }}>{c.company}</td>
                    <td>{c.first_name} {c.last_name}{c.title ? `, ${c.title}` : ''}</td>
                    <td>{c.phone || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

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

export default PostJobMeetingPage;
