import React, { useRef, useState, useCallback } from 'react';
import QRCode from 'react-qr-code';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { submittalsApi } from '../../services/submittals';
import { projectsApi } from '../../services/projects';
import { attachmentsApi, Attachment } from '../../services/attachments';
import api from '../../services/api';
import { format, isValid } from 'date-fns';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import '../../styles/SalesPipeline.css';

const fmtDate = (v: string | null | undefined): string => {
  if (!v) return '-';
  const d = new Date(v.includes('T') ? v : v + 'T00:00:00');
  return isValid(d) ? format(d, 'MMM d, yyyy') : '-';
};

// Relative file URLs (local dev) need the backend origin prepended so the
// browser hits Express at :3001 rather than React's dev server at :3000.
const resolveFileUrl = (url: string): string => {
  if (!url || url.startsWith('http')) return url;
  const backendOrigin = (api.defaults.baseURL || '').replace(/\/api$/, '');
  return backendOrigin + url;
};

const STATUS_OPTIONS = [
  { value: 'requested_from_vendor', label: 'Requested from Vendor' },
  { value: 'submitted_for_approval', label: 'Submitted for Approval' },
  { value: 'revise_resubmit', label: 'Revise and Resubmit' },
  { value: 'approved', label: 'Approved' },
];

const STATUS_BADGE: Record<string, string> = {
  requested_from_vendor: 'badge-warning',
  submitted_for_approval: 'badge-info',
  revise_resubmit: 'badge-warning',
  approved: 'badge-success',
};

const statusLabel = (status: string) =>
  STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status.replace(/_/g, ' ');

const SubmittalDetail: React.FC = () => {
  const { projectId, id } = useParams<{ projectId: string; id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm } = useTitanFeedback();
  const [isEditing, setIsEditing] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);

  const submittalUrl = `${window.location.origin}/projects/${projectId}/submittals/${id}`;

  const svgToCanvas = useCallback((): Promise<HTMLCanvasElement> => {
    return new Promise((resolve, reject) => {
      const svg = qrRef.current?.querySelector('svg');
      if (!svg) return reject(new Error('No SVG'));
      const svgData = new XMLSerializer().serializeToString(svg);
      const canvas = document.createElement('canvas');
      const size = 300;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 0, 0, size, size); resolve(canvas); };
      img.onerror = reject;
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
    });
  }, []);

  const downloadQR = useCallback(async () => {
    const canvas = await svgToCanvas();
    const a = document.createElement('a');
    a.download = `submittal-${id}-qr.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  }, [svgToCanvas, id]);

  const copyQRImage = useCallback(async () => {
    const canvas = await svgToCanvas();
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImg(true);
      setTimeout(() => setCopiedImg(false), 2000);
    }, 'image/png');
  }, [svgToCanvas]);

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then((res) => res.data),
  });

  const { data: submittal, isLoading } = useQuery({
    queryKey: ['submittal', id],
    queryFn: () => submittalsApi.getById(Number(id)).then((res) => res.data),
  });

  const { data: attachments = [] } = useQuery<Attachment[]>({
    queryKey: ['attachments', 'submittal', id],
    queryFn: () => attachmentsApi.getByEntity('submittal', Number(id)).then((res) => res.data),
    enabled: !!id,
  });

  const [formData, setFormData] = useState({
    name: '',
    spec_section: '',
    description: '',
    subcontractor: '',
    due_date: '',
    status: 'requested_from_vendor',
  });

  React.useEffect(() => {
    if (submittal) {
      setFormData({
        name: submittal.name || '',
        spec_section: submittal.spec_section,
        description: submittal.description,
        subcontractor: submittal.subcontractor || '',
        due_date: submittal.due_date || '',
        status: submittal.status,
      });
    }
  }, [submittal]);

  const updateMutation = useMutation({
    mutationFn: (data: any) => submittalsApi.update(Number(id), data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['submittal', id] });
      queryClient.invalidateQueries({ queryKey: ['submittals', projectId] });
      setIsEditing(false);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => attachmentsApi.upload('submittal', Number(id), file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attachments', 'submittal', id] });
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attId: number) => attachmentsApi.delete(attId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attachments', 'submittal', id] });
    },
  });

  const handleDelete = async () => {
    const ok = await confirm({
      message: 'Are you sure you want to delete this submittal? This action cannot be undone.',
      danger: true,
    });
    if (!ok) return;
    await submittalsApi.delete(Number(id));
    queryClient.invalidateQueries({ queryKey: ['submittals', projectId] });
    navigate(`/projects/${projectId}/submittals`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const submitData = {
      name: formData.name || undefined,
      specSection: formData.spec_section,
      description: formData.description,
      subcontractor: formData.subcontractor || undefined,
      dueDate: formData.due_date || undefined,
      status: formData.status,
    };
    updateMutation.mutate(submitData);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        await uploadMutation.mutateAsync(files[i]);
      }
    } catch {
      // error visible in uploadMutation.isError
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (isLoading) return <div className="loading">Loading...</div>;
  if (!submittal) return <div className="card">Submittal not found</div>;

  return (
    <div>
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to={`/projects/${projectId}/submittals`} style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              &larr; Back to Submittals
            </Link>
            <h1>📎 Submittal #{submittal.number}</h1>
            <div className="sales-subtitle">{submittal.name || submittal.description}</div>
          </div>
        </div>
        <div className="sales-header-actions sales-header-actions--detail">
          <button className="btn btn-secondary" onClick={() => setShowQR(true)}>
            QR Code
          </button>
          {!isEditing && (
            <button className="btn btn-primary" onClick={() => setIsEditing(true)}>
              Edit
            </button>
          )}
          <button
            className="btn btn-danger"
            type="button"
            onClick={handleDelete}
            style={{ background: '#ef4444', color: '#fff', border: 'none' }}
          >
            Delete
          </button>
        </div>
      </div>

      {/* QR Code Modal */}
      {showQR && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => setShowQR(false)}
        >
          <div
            style={{ background: '#fff', borderRadius: 12, padding: '2rem', maxWidth: 380, width: '90%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Submittal #{submittal?.number} — QR Code
              </h3>
              <button onClick={() => setShowQR(false)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#6b7280', lineHeight: 1 }}>×</button>
            </div>

            <div ref={qrRef} style={{ display: 'flex', justifyContent: 'center', padding: '1rem', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: '1rem' }}>
              <QRCode value={submittalUrl} size={220} />
            </div>

            <p style={{ fontSize: '0.75rem', color: '#6b7280', wordBreak: 'break-all', marginBottom: '1.25rem', textAlign: 'center' }}>
              {submittalUrl}
            </p>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-secondary"
                style={{ flex: 1, fontSize: '0.8rem' }}
                onClick={() => {
                  navigator.clipboard.writeText(submittalUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? '✓ Copied!' : 'Copy Link'}
              </button>
              <button
                className="btn btn-primary"
                style={{ flex: 1, fontSize: '0.8rem' }}
                onClick={downloadQR}
              >
                Download
              </button>
              <button
                className="btn btn-secondary"
                style={{ flex: 1, fontSize: '0.8rem' }}
                onClick={copyQRImage}
              >
                {copiedImg ? '✓ Copied!' : 'Copy Image'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        {isEditing ? (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Submittal Name</label>
              <input
                type="text"
                name="name"
                className="form-input"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g., HVAC Equipment Submittal"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Spec Section *</label>
              <input
                type="text"
                name="spec_section"
                className="form-input"
                value={formData.spec_section}
                onChange={handleChange}
                placeholder="e.g., 23 05 13"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Description *</label>
              <textarea
                name="description"
                className="form-input"
                rows={4}
                value={formData.description}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Vendor/Supplier</label>
                <input
                  type="text"
                  name="subcontractor"
                  className="form-input"
                  value={formData.subcontractor}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Status</label>
                <select
                  name="status"
                  className="form-input"
                  value={formData.status}
                  onChange={handleChange}
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Due Date</label>
                <input
                  type="date"
                  name="due_date"
                  className="form-input"
                  value={formData.due_date}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setIsEditing(false);
                  if (submittal) {
                    setFormData({
                      name: submittal.name || '',
                      spec_section: submittal.spec_section,
                      description: submittal.description,
                      subcontractor: submittal.subcontractor || '',
                      due_date: submittal.due_date || '',
                      status: submittal.status,
                    });
                  }
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>

            {updateMutation.isError && (
              <div className="error-message" style={{ marginTop: '1rem' }}>
                {(updateMutation.error as any)?.response?.data?.errors?.[0]?.msg
                  || (updateMutation.error as any)?.response?.data?.error
                  || 'Error updating submittal. Please try again.'}
              </div>
            )}
          </form>
        ) : (
          <div>
            <div style={{ marginBottom: '1.5rem' }}>
              <span className={`badge ${STATUS_BADGE[submittal.status] || 'badge-info'}`} style={{ marginBottom: '1rem', display: 'inline-block' }}>
                {statusLabel(submittal.status)}
              </span>
              {submittal.name && (
                <h2 style={{ margin: '0 0 0.25rem 0' }}>{submittal.name}</h2>
              )}
              <div style={{ fontWeight: 500, marginBottom: '0.25rem' }}>{submittal.spec_section}</div>
              <div style={{ color: 'var(--secondary)' }}>{submittal.description}</div>
            </div>

            {submittal.review_notes && (
              <div style={{ marginBottom: '1.5rem', padding: '1rem', background: '#f8fafc', borderRadius: '8px' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Review Notes
                </div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{submittal.review_notes}</div>
                {submittal.reviewed_at && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', marginTop: '0.5rem' }}>
                    Reviewed on {fmtDate(submittal.reviewed_at)}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', textTransform: 'uppercase' }}>Vendor/Supplier</div>
                <div>{submittal.subcontractor || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', textTransform: 'uppercase' }}>Due Date</div>
                <div>{fmtDate(submittal.due_date)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', textTransform: 'uppercase' }}>Created By</div>
                <div>{submittal.created_by_name || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--secondary)', textTransform: 'uppercase' }}>Created</div>
                <div>{fmtDate(submittal.created_at)}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Attachments */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Attachments</h3>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? 'Uploading...' : '+ Upload File'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />
        </div>

        {uploadMutation.isError && (
          <div className="error-message" style={{ marginBottom: '1rem' }}>
            {(uploadMutation.error as any)?.response?.data?.error || 'Upload failed. Please try again.'}
          </div>
        )}

        {attachments.length === 0 ? (
          <div style={{ color: 'var(--secondary)', fontSize: '0.875rem' }}>No attachments yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {attachments.map((att) => (
              <div
                key={att.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.5rem 0.75rem',
                  background: '#f8fafc',
                  borderRadius: '6px',
                  border: '1px solid #e5e7eb',
                }}
              >
                <a
                  href={resolveFileUrl(att.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--primary)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}
                >
                  {att.original_name}
                </a>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--secondary)' }}>
                    {(att.size / 1024).toFixed(0)} KB
                  </span>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: '0.875rem', padding: 0 }}
                    onClick={async () => {
                      const ok = await confirm({ message: `Remove "${att.original_name}"?`, danger: true });
                      if (ok) deleteAttachmentMutation.mutate(att.id);
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SubmittalDetail;
