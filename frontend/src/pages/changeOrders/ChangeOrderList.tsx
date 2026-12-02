import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { changeOrdersApi, ChangeOrder } from '../../services/changeOrders';
import { projectsApi } from '../../services/projects';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import '../../styles/SalesPipeline.css';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted for Approval',
  pending: 'Submitted for Approval',
  approved: 'Approved',
  revise_resubmit: 'Revise & Resubmit',
  rejected: 'Rejected',
};

const getStatusStyle = (status: string): React.CSSProperties => {
  const map: Record<string, React.CSSProperties> = {
    draft:           { background: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd' },
    submitted:       { background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d' },
    pending:         { background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d' },
    approved:        { background: '#f0fdf4', color: '#15803d', border: '1px solid #86efac' },
    revise_resubmit: { background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' },
    rejected:        { background: '#fef2f2', color: '#dc2626', border: '1px solid #fca5a5' },
  };
  return { borderRadius: 20, padding: '0.2rem 0.65rem', fontSize: '0.78rem', fontWeight: 600, ...(map[status] || map.draft) };
};

const ChangeOrderList: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm } = useTitanFeedback();
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then((res) => res.data),
  });

  const { data: changeOrders, isLoading } = useQuery({
    queryKey: ['changeOrders', projectId, statusFilter],
    queryFn: () => changeOrdersApi.getByProject(
      Number(projectId),
      statusFilter !== 'all' ? { status: statusFilter } : undefined
    ).then((res) => res.data),
  });

  const { data: totals } = useQuery({
    queryKey: ['changeOrderTotals', projectId],
    queryFn: () => changeOrdersApi.getTotals(Number(projectId)).then((res) => res.data),
  });

  const deleteMutation = useMutation({
    mutationFn: (coId: number) => changeOrdersApi.delete(coId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['changeOrders', projectId] });
      queryClient.invalidateQueries({ queryKey: ['changeOrderTotals', projectId] });
    },
  });

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

  const getDaysInReview = (co: ChangeOrder) => {
    if (!['submitted', 'pending'].includes(co.status)) return null;
    const created = new Date(co.created_at);
    const today = new Date();
    return Math.ceil(Math.abs(today.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
  };

  const handleDelete = async (e: React.MouseEvent, co: ChangeOrder) => {
    e.stopPropagation();
    const ok = await confirm(
      `Permanently delete CO-${co.number} "${co.title}"? This cannot be undone.`
    );
    if (ok) deleteMutation.mutate(co.id);
  };

  if (isLoading) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <div>
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to={`/projects/${projectId}`} style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              &larr; Back to Project
            </Link>
            <h1>📝 Change Orders <span style={{ fontSize: '0.6rem', fontWeight: 700, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', borderRadius: 20, padding: '0.15rem 0.5rem', verticalAlign: 'middle', letterSpacing: '0.05em' }}>BETA</span></h1>
            <div className="sales-subtitle">{project?.name || 'Project'} - Change Orders</div>
          </div>
        </div>
        <div className="sales-header-actions">
          <Link to={`/projects/${projectId}/change-orders/new`} className="btn btn-primary" style={{ textDecoration: 'none' }}>
            New Change Order
          </Link>
        </div>
      </div>

      {totals && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--primary)' }}>{totals.total_count}</div>
            <div style={{ fontSize: '0.875rem', color: 'var(--secondary)' }}>Total</div>
          </div>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>{totals.approved_count}</div>
            <div style={{ fontSize: '0.875rem', color: 'var(--secondary)' }}>Approved</div>
          </div>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--primary)' }}>{formatCurrency(Number(totals.approved_amount))}</div>
            <div style={{ fontSize: '0.875rem', color: 'var(--secondary)' }}>Approved Amount</div>
          </div>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--warning)' }}>{totals.approved_days}</div>
            <div style={{ fontSize: '0.875rem', color: 'var(--secondary)' }}>Days Added</div>
          </div>
        </div>
      )}

      {/* Status Filter */}
      <div style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <label htmlFor="status-filter" style={{ fontWeight: 500 }}>Filter by Status:</label>
        <select
          id="status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="form-input"
          style={{ width: 'auto', minWidth: '180px' }}
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="submitted">Submitted for Approval</option>
          <option value="approved">Approved</option>
          <option value="revise_resubmit">Revise &amp; Resubmit</option>
          <option value="rejected">Rejected</option>
        </select>
        <span style={{ color: 'var(--secondary)', fontSize: '0.875rem' }}>
          Showing {changeOrders?.length || 0} change order{changeOrders?.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Title</th>
              <th>Amount</th>
              <th>Days</th>
              <th>Status</th>
              <th>Created</th>
              <th>Days in Review</th>
              <th>Created By</th>
              <th style={{ width: '160px' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {changeOrders?.map((co) => {
              const daysInReview = getDaysInReview(co);
              const isEditable = co.status === 'draft' || co.status === 'revise_resubmit';
              return (
                <tr
                  key={co.id}
                  onClick={() => navigate(`/projects/${projectId}/change-orders/${co.id}`)}
                  style={{ cursor: 'pointer' }}
                  className="table-row-hover"
                >
                  <td>
                    <Link
                      to={`/projects/${projectId}/change-orders/${co.id}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{ fontWeight: 500 }}
                    >
                      CO-{co.number}
                    </Link>
                  </td>
                  <td>{co.title}</td>
                  <td style={{ color: co.amount < 0 ? 'var(--danger)' : 'inherit' }}>
                    {formatCurrency(co.amount)}
                  </td>
                  <td>{co.days_added > 0 ? `+${co.days_added}` : co.days_added}</td>
                  <td>
                    <span style={getStatusStyle(co.status)}>
                      {STATUS_LABELS[co.status] || co.status}
                    </span>
                  </td>
                  <td>{format(new Date(co.created_at), 'MMM d, yyyy')}</td>
                  <td>
                    {daysInReview !== null ? (
                      <span style={{ fontWeight: 500, color: daysInReview > 7 ? 'var(--danger)' : 'inherit' }}>
                        {daysInReview} {daysInReview === 1 ? 'day' : 'days'}
                      </span>
                    ) : '-'}
                  </td>
                  <td>{co.created_by_name || '-'}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <Link
                        to={`/projects/${projectId}/change-orders/${co.id}`}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                      >
                        View
                      </Link>
                      {isEditable && (
                        <Link
                          to={`/projects/${projectId}/change-orders/${co.id}/edit`}
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                        >
                          Edit
                        </Link>
                      )}
                      <button
                        className="btn btn-danger btn-sm"
                        style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                        onClick={(e) => handleDelete(e, co)}
                        disabled={deleteMutation.isPending}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {changeOrders?.length === 0 && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: 'var(--secondary)', padding: '2rem' }}>
                  {statusFilter !== 'all'
                    ? `No ${STATUS_LABELS[statusFilter] || statusFilter} change orders found`
                    : 'No change orders found. Click "New Change Order" to create one.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ChangeOrderList;
