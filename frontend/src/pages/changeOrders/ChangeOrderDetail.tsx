import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { changeOrdersApi } from '../../services/changeOrders';
import { exportChangeOrderPdf, exportChangeOrderExcel, exportChangeOrderWord } from '../../services/changeOrderExport';
import { projectsApi } from '../../services/projects';
import { useAuth } from '../../context/AuthContext';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import ChangeOrderCostDetail from './ChangeOrderCostDetail';
import '../../styles/SalesPipeline.css';

const FACTOR_LABELS: Record<string, string> = {
  stacking: 'Stacking of Trades', overtime: 'Overtime', morale: 'Morale & Attitude',
  fatigue: 'Fatigue', ripple: 'Ripple / Impact', learning: 'Learning Curve',
  errors: 'Errors & Omissions', reassignment: 'Reassignment of Manpower',
  crew_size: 'Crew Size Inefficiency', added_ops: 'Added Operations',
  supervision: 'Dilution of Supervision', logistics: 'Logistics',
  beneficial_occ: 'Beneficial Occupancy', joint_occ: 'Joint Occupancy',
  weather: 'Weather', suspended: 'Suspended / Stop-Start Work',
};

const fmt = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

const ChangeOrderDetail: React.FC = () => {
  const { projectId, id } = useParams<{ projectId: string; id: string }>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { confirm } = useTitanFeedback();

  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const canApprove = user?.role === 'admin' || user?.role === 'manager';

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then(res => res.data),
  });

  const { data: changeOrder, isLoading, error } = useQuery({
    queryKey: ['changeOrder', id],
    queryFn: () => changeOrdersApi.getById(Number(id)).then(res => res.data),
  });

  const submitMutation = useMutation({
    mutationFn: () => changeOrdersApi.submit(Number(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['changeOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['changeOrders', projectId] });
    },
  });

  const approveMutation = useMutation({
    mutationFn: () => changeOrdersApi.approve(Number(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['changeOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['changeOrders', projectId] });
      queryClient.invalidateQueries({ queryKey: ['changeOrderTotals', projectId] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (reason: string) => changeOrdersApi.reject(Number(id), reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['changeOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['changeOrders', projectId] });
      setShowRejectModal(false);
      setRejectionReason('');
    },
  });

  const handleSubmitForApproval = async () => {
    const ok = await confirm('Submit this change order for approval?');
    if (ok) submitMutation.mutate();
  };

  const handleApprove = async () => {
    const ok = await confirm(`Approve this change order for ${fmt(changeOrder?.amount || 0)}?`);
    if (ok) approveMutation.mutate();
  };

  const handleReject = () => {
    if (rejectionReason.trim().length < 10) return;
    rejectMutation.mutate(rejectionReason.trim());
  };

  const getStatusBadge = (status: string) => {
    const classes: Record<string, string> = {
      draft: 'badge-info', pending: 'badge-warning', approved: 'badge-success', rejected: 'badge-danger',
    };
    return `badge ${classes[status] || 'badge-info'}`;
  };

  if (isLoading) return <div className="loading">Loading...</div>;
  if (error || !changeOrder) {
    return <div className="card">Change Order not found. <Link to={`/projects/${projectId}/change-orders`}>Go back</Link></div>;
  }

  const compositeLoss = Number(changeOrder.composite_loss_pct ?? 0);
  const hasWizardData = (
    (changeOrder.labor_lines?.length > 0) ||
    (changeOrder.material_lines?.length > 0) ||
    (changeOrder.equipment_lines?.length > 0) ||
    (changeOrder.productivity_factors?.length > 0)
  );

  return (
    <div>
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to={`/projects/${projectId}/change-orders`} style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              ← Back to Change Orders
            </Link>
            <h1>Change Order #{changeOrder.number}</h1>
            <div className="sales-subtitle">{changeOrder.title}</div>
          </div>
        </div>
        <div className="sales-header-actions">
          {/* Export buttons */}
          <button className="btn btn-secondary" onClick={() => exportChangeOrderPdf(changeOrder)} title="Export PDF">
            PDF
          </button>
          <button className="btn btn-secondary" onClick={() => exportChangeOrderExcel(changeOrder)} title="Export Excel">
            Excel
          </button>
          <button className="btn btn-secondary" onClick={() => exportChangeOrderWord(changeOrder)} title="Export Word">
            Word
          </button>

          {changeOrder.status === 'draft' && (
            <>
              <Link to={`/projects/${projectId}/change-orders/${id}/edit`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
                Edit
              </Link>
              <button className="btn btn-primary" onClick={handleSubmitForApproval} disabled={submitMutation.isPending}>
                {submitMutation.isPending ? 'Submitting...' : 'Submit for Approval'}
              </button>
            </>
          )}
          {changeOrder.status === 'pending' && canApprove && (
            <>
              <button className="btn btn-success" onClick={handleApprove} disabled={approveMutation.isPending}>
                {approveMutation.isPending ? 'Approving...' : 'Approve'}
              </button>
              <button className="btn btn-danger" onClick={() => setShowRejectModal(true)}>
                Reject
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main card */}
      <div className="card">
        {/* Status */}
        <div style={{ marginBottom: '1.5rem' }}>
          <span className={getStatusBadge(changeOrder.status)}>
            {changeOrder.status.charAt(0).toUpperCase() + changeOrder.status.slice(1)}
          </span>
          {changeOrder.change_cause && (
            <span style={{ marginLeft: '0.5rem', fontSize: '0.8rem', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 20, padding: '0.2rem 0.6rem', color: '#0369a1' }}>
              {changeOrder.change_cause}
            </span>
          )}
        </div>

        {/* Financial & schedule impact */}
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem',
          marginBottom: '1.5rem', padding: '1rem', background: '#f8fafc', borderRadius: 8,
        }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Total Amount</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: (changeOrder.amount || 0) < 0 ? '#ef4444' : '#16a34a' }}>
              {fmt(changeOrder.amount || 0)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Schedule Impact</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
              {(changeOrder.days_added || 0) > 0 ? '+' : ''}{changeOrder.days_added || 0} days
            </div>
          </div>
          {compositeLoss > 0 && (
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Productivity Loss</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: compositeLoss > 20 ? '#dc2626' : '#f59e0b' }}>
                {compositeLoss.toFixed(1)}%
              </div>
            </div>
          )}
        </div>

        {/* Description */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Description</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{changeOrder.description}</div>
        </div>

        {/* Cause reference */}
        {changeOrder.cause_reference && (
          <div style={{ marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Supporting References</div>
            <div>{changeOrder.cause_reference}</div>
          </div>
        )}

        {/* Legacy reason field */}
        {changeOrder.reason && !changeOrder.change_cause && (
          <div style={{ marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Reason for Change</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{changeOrder.reason}</div>
          </div>
        )}

        {/* Rejection reason */}
        {changeOrder.status === 'rejected' && changeOrder.rejection_reason && (
          <div style={{ marginBottom: '1.5rem', padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8 }}>
            <div style={{ fontSize: '0.75rem', color: '#991b1b', textTransform: 'uppercase', marginBottom: 6 }}>Rejection Reason</div>
            <div style={{ whiteSpace: 'pre-wrap', color: '#7f1d1d' }}>{changeOrder.rejection_reason}</div>
          </div>
        )}

        {/* Metadata */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>Created By</div>
            <div>{changeOrder.created_by_name || '-'}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>Created</div>
            <div>{format(new Date(changeOrder.created_at), 'MMM d, yyyy')}</div>
          </div>
          {changeOrder.approved_by_name && (
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>Approved By</div>
              <div>{changeOrder.approved_by_name}</div>
            </div>
          )}
          {changeOrder.approved_at && (
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>Approved</div>
              <div>{format(new Date(changeOrder.approved_at), 'MMM d, yyyy')}</div>
            </div>
          )}
        </div>
      </div>

      {/* Cost Breakdown — only shown when wizard data exists */}
      {hasWizardData && (
        <div className="card" style={{ marginTop: '1.5rem' }}>
          <button
            type="button"
            onClick={() => setShowCostBreakdown(s => !s)}
            style={{
              width: '100%', background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: 0, fontWeight: 700, fontSize: '1rem', color: '#002356',
            }}
          >
            <span>Cost Breakdown</span>
            <span style={{ transition: 'transform 0.2s', display: 'inline-block', transform: showCostBreakdown ? 'rotate(90deg)' : 'none' }}>›</span>
          </button>

          {showCostBreakdown && (
            <div style={{ marginTop: '1.25rem' }}>
              {/* Productivity factors summary chips */}
              {(changeOrder.productivity_factors || []).length > 0 && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 8 }}>
                    Productivity Factors ({compositeLoss.toFixed(1)}% composite loss)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: 6 }}>
                    {changeOrder.productivity_factors.map(pf => (
                      <span key={pf.factor} style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 20, padding: '0.2rem 0.65rem', fontSize: '0.8rem', fontWeight: 600, color: '#92400e' }}>
                        {FACTOR_LABELS[pf.factor] || pf.factor}: {pf.pct}%
                      </span>
                    ))}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>
                    Hours divisor: {Math.max(1 - compositeLoss / 100, 0.4).toFixed(3)} — base hours ÷ this = adjusted hours
                  </div>
                </div>
              )}

              <ChangeOrderCostDetail
                laborLines={changeOrder.labor_lines || []}
                materialLines={changeOrder.material_lines || []}
                equipmentLines={changeOrder.equipment_lines || []}
                compositeLoss={compositeLoss}
                overheadPct={Number(changeOrder.overhead_pct ?? 15)}
                homeOfficePct={Number(changeOrder.home_office_overhead_pct ?? 5)}
                profitPct={Number(changeOrder.profit_pct ?? 10)}
                bondPct={Number(changeOrder.bond_pct ?? 1.5)}
              />
            </div>
          )}
        </div>
      )}

      {/* Rejection Modal */}
      {showRejectModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: 'white', borderRadius: 8, padding: '1.5rem', maxWidth: 500, width: '90%', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <h3 style={{ marginTop: 0 }}>Reject Change Order</h3>
            <p style={{ color: '#6b7280', marginBottom: '1rem' }}>Please provide a reason for rejection:</p>
            <textarea
              value={rejectionReason}
              onChange={e => setRejectionReason(e.target.value)}
              rows={4} className="form-input"
              placeholder="Enter rejection reason (minimum 10 characters)..."
              style={{ width: '100%', marginBottom: '1rem' }}
            />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => { setShowRejectModal(false); setRejectionReason(''); }}>
                Cancel
              </button>
              <button
                className="btn btn-danger"
                disabled={rejectionReason.trim().length < 10 || rejectMutation.isPending}
                onClick={handleReject}
              >
                {rejectMutation.isPending ? 'Rejecting...' : 'Reject Change Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChangeOrderDetail;
