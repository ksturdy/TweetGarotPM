import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { safetyObservationsApi } from '../../services/safetyObservations';
import { safetyVisitsApi } from '../../services/safetyVisits';
import { safetyTeamApi } from '../../services/safetyTeamMembers';
import '../../styles/SalesPipeline.css';

const SafetyDashboard: React.FC = () => {
  const navigate = useNavigate();

  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];

  const in7Days = new Date(today);
  in7Days.setDate(today.getDate() + 7);
  const in7DaysStr = in7Days.toISOString().split('T')[0];

  const in14Days = new Date(today);
  in14Days.setDate(today.getDate() + 14);
  const in14DaysStr = in14Days.toISOString().split('T')[0];

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const monthStartStr = monthStart.toISOString().split('T')[0];
  const monthEndStr = monthEnd.toISOString().split('T')[0];

  const { data: obsStats } = useQuery({
    queryKey: ['safety-obs-stats'],
    queryFn: () => safetyObservationsApi.getStats().then(r => r.data),
  });

  const { data: upcomingVisits = [] } = useQuery({
    queryKey: ['safety-visits-upcoming', todayStr, in14DaysStr],
    queryFn: () => safetyVisitsApi.getAll({ start: todayStr, end: in14DaysStr }).then(r => r.data),
  });

  const { data: monthVisits = [] } = useQuery({
    queryKey: ['safety-visits-month', monthStartStr, monthEndStr],
    queryFn: () => safetyVisitsApi.getAll({ start: monthStartStr, end: monthEndStr }).then(r => r.data),
  });

  const { data: projects = [] } = useQuery({
    queryKey: ['safety-visits-projects'],
    queryFn: () => safetyVisitsApi.getProjects().then(r => r.data),
  });

  const { data: teamMembers = [] } = useQuery({
    queryKey: ['safety-team-members'],
    queryFn: () => safetyTeamApi.getAll().then(r => r.data),
  });

  const visitsThisWeek = upcomingVisits.filter(
    v => v.scheduled_date && v.scheduled_date <= in7DaysStr && v.status !== 'cancelled'
  ).length;
  const completedThisMonth = monthVisits.filter(v => v.status === 'completed').length;
  const needsKickoffCount = projects.filter(p => p.needs_kickoff).length;

  const attentionProjects = [...projects]
    .filter(p => p.needs_kickoff || (p.days_since_last_visit !== null && p.days_since_last_visit > 30))
    .sort((a, b) => b.priority_score - a.priority_score)
    .slice(0, 8);

  const sortedUpcoming = [...upcomingVisits]
    .filter(v => v.status !== 'cancelled')
    .sort((a, b) => (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? ''));

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const visitTypeLabel = (type: string) => {
    if (type === 'kickoff') return 'Kickoff';
    if (type === 'follow_up') return 'Follow-Up';
    return 'Routine';
  };

  const visitTypeBadge = (type: string) => {
    if (type === 'kickoff') return 'sales-stage-badge awarded';
    if (type === 'follow_up') return 'sales-stage-badge negotiation';
    return 'sales-stage-badge opportunity-received';
  };

  const handleOpenSharePoint = () => {
    window.open('https://tweetgarot.sharepoint.com/sites/safety', '_blank');
  };

  const handleOpenIncidentReport = () => {
    window.open(
      'https://tweetgarot.sharepoint.com/sites/Safety/Shared%20Documents/Forms/AllItems.aspx?id=%2Fsites%2FSafety%2FShared%20Documents%2FIncident%20Report%20Form%20Fillable%2Epdf&parent=%2Fsites%2FSafety%2FShared%20Documents',
      '_blank'
    );
  };

  return (
    <div className="sales-container">
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link
              to="/"
              style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.25rem' }}
            >
              &larr; Back to Dashboard
            </Link>
            <h1>&#129466; Safety</h1>
            <div className="sales-subtitle">Safety management and compliance</div>
          </div>
        </div>
        <div className="sales-header-actions">
          <button
            onClick={handleOpenSharePoint}
            className="sales-btn sales-btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
            </svg>
            Safety SharePoint ↗
          </button>
        </div>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: '10px 14px', marginBottom: '14px',
        background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.4)',
        borderRadius: '8px', fontSize: '13px', color: '#92400E',
      }}>
        <span>⚠️</span>
        <span><strong>Safety First:</strong> All incidents, near-misses, and safety concerns must be reported immediately.</span>
      </div>

      <div className="sales-kpi-grid">
        <div className="sales-kpi-card blue" style={{ cursor: 'pointer' }} onClick={() => navigate('/safety/calendar')}>
          <div className="sales-kpi-label">Visits This Week</div>
          <div className="sales-kpi-value">{visitsThisWeek}</div>
          <div className="sales-kpi-trend" style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>next 7 days</div>
        </div>
        <div className="sales-kpi-card green" style={{ cursor: 'pointer' }} onClick={() => navigate('/safety/calendar')}>
          <div className="sales-kpi-label">Completed This Month</div>
          <div className="sales-kpi-value">{completedThisMonth}</div>
          <div className="sales-kpi-trend" style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {today.toLocaleString('en-US', { month: 'long' })}
          </div>
        </div>
        <div className="sales-kpi-card amber" style={{ cursor: 'pointer' }} onClick={() => navigate('/safety/calendar')}>
          <div className="sales-kpi-label">Needs Kickoff Visit</div>
          <div className="sales-kpi-value">{needsKickoffCount}</div>
          <div className="sales-kpi-trend" style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>new projects</div>
        </div>
        <div className="sales-kpi-card purple">
          <div className="sales-kpi-label">Open Observations</div>
          <div className="sales-kpi-value">{obsStats?.open ?? '—'}</div>
          <div className="sales-kpi-trend" style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>pending review</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '16px' }}>

        {/* Upcoming Visits */}
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">Upcoming Visits</div>
              <div className="sales-chart-subtitle">Next 14 days · {sortedUpcoming.length} scheduled</div>
            </div>
            <button
              className="sales-btn sales-btn-secondary"
              style={{ fontSize: '12px', padding: '4px 10px' }}
              onClick={() => navigate('/safety/calendar')}
            >
              Open Calendar →
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '360px', overflowY: 'auto' }}>
            {sortedUpcoming.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 16px', fontSize: '13px' }}>
                No visits scheduled in the next 14 days
              </div>
            ) : sortedUpcoming.map(visit => (
              <div
                key={visit.id}
                style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px', background: 'var(--bg-dark)', borderRadius: '8px' }}
              >
                <div style={{ minWidth: '82px', flexShrink: 0 }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {formatDate(visit.scheduled_date)}
                  </div>
                  {visit.end_date && visit.end_date !== visit.scheduled_date && (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>– {formatDate(visit.end_date)}</div>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {visit.project_name ?? `Project #${visit.project_id}`}
                  </div>
                  {visit.project_number && (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{visit.project_number}</div>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px', flexShrink: 0 }}>
                  <span className={visitTypeBadge(visit.visit_type)}>
                    {visitTypeLabel(visit.visit_type)}
                  </span>
                  {visit.assigned_to_name && (
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {visit.assigned_to_name.split(' ')[0]}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Projects Needing Attention */}
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">Needs Attention</div>
              <div className="sales-chart-subtitle">By priority score</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '300px', overflowY: 'auto' }}>
            {attentionProjects.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 16px', fontSize: '13px' }}>
                All projects are up to date
              </div>
            ) : attentionProjects.map(project => (
              <div key={project.id} style={{ padding: '10px 12px', background: 'var(--bg-dark)', borderRadius: '8px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {project.name}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{project.number}</span>
                  {project.needs_kickoff ? (
                    <span className="sales-stage-badge open">Kickoff Needed</span>
                  ) : project.days_since_last_visit !== null ? (
                    <span className="sales-stage-badge lost">{project.days_since_last_visit}d since visit</span>
                  ) : (
                    <span className="sales-stage-badge lead">No visits</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <button
            className="sales-btn sales-btn-secondary"
            onClick={() => navigate('/safety/calendar')}
            style={{ marginTop: '12px', width: '100%', justifyContent: 'center' }}
          >
            Schedule a Visit →
          </button>
        </div>

        {/* Right column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

          {/* Safety Team */}
          <div className="sales-chart-card">
            <div className="sales-chart-header">
              <div>
                <div className="sales-chart-title">Safety Team</div>
                <div className="sales-chart-subtitle">{teamMembers.length} members</div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {teamMembers.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px', fontSize: '13px' }}>
                  No team members configured
                </div>
              ) : teamMembers.map(member => (
                <div
                  key={member.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'var(--bg-dark)', borderRadius: '8px' }}
                >
                  <div style={{
                    width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
                    background: member.color || '#6b7280',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'white', fontSize: '11px', fontWeight: 700,
                  }}>
                    {(member.first_name?.[0] ?? '') + (member.last_name?.[0] ?? '')}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {member.full_name}
                      </div>
                      {member.mobile_phone && (
                        <a
                          href={`tel:${member.mobile_phone}`}
                          style={{ fontSize: '13px', fontWeight: 600, color: 'var(--accent-blue)', textDecoration: 'none', flexShrink: 0 }}
                        >
                          {member.mobile_phone.replace(/\D/g, '').replace(/^1?(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') || member.mobile_phone}
                        </a>
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {member.email}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="sales-chart-card">
            <div className="sales-chart-header">
              <div className="sales-chart-title">Quick Actions</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                className="sales-btn sales-btn-primary"
                onClick={handleOpenIncidentReport}
                style={{ justifyContent: 'center' }}
              >
                🚨 Report an Incident
              </button>
              <button
                className="sales-btn sales-btn-secondary"
                onClick={() => window.open('https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=_HPklJrWd0Wg5UW3JIVFlO71YL64s9RGmedH7RU9UnhUOFcwSDJNUVpPSjZMS00zUE1ZNzFCUTU1MSQlQCN0PWcu', '_blank')}
                style={{ justifyContent: 'center' }}
              >
                ⚠️ Report Near-Miss
              </button>
              <button
                className="sales-btn sales-btn-secondary"
                onClick={() => navigate('/safety/calendar')}
                style={{ justifyContent: 'center' }}
              >
                📅 Safety Calendar
              </button>
              <button
                className="sales-btn sales-btn-secondary"
                onClick={() => window.open('https://forms.cloud.microsoft/pages/responsepage.aspx?id=_HPklJrWd0Wg5UW3JIVFlO71YL64s9RGmedH7RU9UnhURVk3NkdLUjVYR05NWjBETkFIUUo2U01XMSQlQCN0PWcu&route=shorturl', '_blank')}
                style={{ justifyContent: 'center' }}
              >
                📝 Submit Observation
              </button>
              <button
                className="sales-btn sales-btn-secondary"
                onClick={handleOpenSharePoint}
                style={{ justifyContent: 'center' }}
              >
                📋 View Safety Forms
              </button>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default SafetyDashboard;
