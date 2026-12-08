import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { employeesApi } from '../../services/employees';
import { departmentsApi } from '../../services/departments';
import { officeLocationsApi } from '../../services/officeLocations';
import { usersApi } from '../../services/users';
import { useAuth } from '../../context/AuthContext';
import { format } from 'date-fns';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import { postJobMeetingApi } from '../../services/postJobMeeting';
import '../../styles/SalesPipeline.css';

const formatPhone = (phone: string | null | undefined): string => {
  if (!phone) return '-';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits[0] === '1') return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return phone;
};

const EmployeeDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm } = useTitanFeedback();
  const { user } = useAuth();
  const hasWriteAccess = user?.role === 'admin' || user?.hrAccess === 'write';
  const [isEditing, setIsEditing] = useState(false);

  const { data: employee, isLoading } = useQuery({
    queryKey: ['employee', id],
    queryFn: () => employeesApi.getById(Number(id)).then((res) => res.data.data),
  });

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.getAll().then((res) => res.data.data),
  });

  const { data: locations } = useQuery({
    queryKey: ['office-locations'],
    queryFn: () => officeLocationsApi.getAll().then((res) => res.data.data),
  });

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.getAll().then((res) => res.data),
  });

  const [formData, setFormData] = useState({
    userId: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    mobilePhone: '',
    departmentId: '',
    officeLocationId: '',
    jobTitle: '',
    hireDate: '',
    employmentStatus: 'active',
    role: 'user',
    notes: '',
  });

  const [createUserAccount, setCreateUserAccount] = useState(false);
  const [userPassword, setUserPassword] = useState('');
  const [userRole, setUserRole] = useState('user');

  React.useEffect(() => {
    if (employee) {
      setFormData({
        userId: employee.user_id?.toString() || '',
        firstName: employee.first_name,
        lastName: employee.last_name,
        email: employee.email,
        phone: employee.phone || '',
        mobilePhone: employee.mobile_phone || '',
        departmentId: employee.department_id?.toString() || '',
        officeLocationId: employee.office_location_id?.toString() || '',
        jobTitle: employee.job_title || '',
        hireDate: employee.hire_date || '',
        employmentStatus: employee.employment_status,
        role: employee.role || 'user',
        notes: employee.notes || '',
      });
    }
  }, [employee]);

  const updateMutation = useMutation({
    mutationFn: (data: any) => employeesApi.update(Number(id), data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employee', id] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setIsEditing(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => employeesApi.delete(Number(id)),
    onSuccess: () => {
      navigate('/hr/employees');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      userId: formData.userId ? Number(formData.userId) : undefined,
      firstName: formData.firstName,
      lastName: formData.lastName,
      email: formData.email,
      phone: formData.phone || undefined,
      mobilePhone: formData.mobilePhone || undefined,
      departmentId: formData.departmentId ? Number(formData.departmentId) : undefined,
      officeLocationId: formData.officeLocationId ? Number(formData.officeLocationId) : undefined,
      jobTitle: formData.jobTitle || undefined,
      hireDate: formData.hireDate || undefined,
      employmentStatus: formData.employmentStatus,
      role: formData.role,
      notes: formData.notes || undefined,
      createUserAccount: createUserAccount,
      userPassword: createUserAccount ? userPassword : undefined,
      userRole: createUserAccount ? userRole : undefined,
    } as any);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleDelete = async () => {
    const ok = await confirm({ message: 'Are you sure you want to delete this employee? This action cannot be undone.', danger: true });
    if (ok) {
      deleteMutation.mutate();
    }
  };

  const { data: postJobRatings } = useQuery({
    queryKey: ['post-job-ratings', id],
    queryFn: () => postJobMeetingApi.getRatingsByEmployee(Number(id)),
    enabled: !!id,
  });

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'active': return 'awarded';
      case 'inactive': return 'open';
      case 'terminated': return 'lost';
      default: return 'lead';
    }
  };

  if (isLoading) {
    return (
      <div className="sales-container">
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '64vh' }}>
          Loading...
        </div>
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="sales-container">
        <div className="sales-chart-card" style={{ textAlign: 'center', padding: '3rem' }}>
          Employee not found
        </div>
      </div>
    );
  }

  return (
    <div className="sales-container">
      {/* Header */}
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to="/hr/employees" style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              &larr; Back to Employees
            </Link>
            <h1>👤 {employee.first_name} {employee.last_name}</h1>
            <div className="sales-subtitle">{employee.job_title || 'No job title'}</div>
          </div>
        </div>
        <div className="sales-header-actions">
          {!isEditing && hasWriteAccess && (
            <button className="sales-btn sales-btn-secondary" onClick={() => setIsEditing(true)}>
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="sales-chart-card" style={{ flex: 1, overflowY: 'auto' }}>
        {isEditing ? (
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>First Name *</label>
                <input type="text" name="firstName" value={formData.firstName} onChange={handleChange} required style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Last Name *</label>
                <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} required style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Email *</label>
                <input type="email" name="email" value={formData.email} onChange={handleChange} required style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Phone</label>
                <input type="tel" name="phone" value={formData.phone} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Mobile Phone</label>
                <input type="tel" name="mobilePhone" value={formData.mobilePhone} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Department</label>
                <select name="departmentId" value={formData.departmentId} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                  <option value="">Select Department</option>
                  {departments?.map((dept) => (<option key={dept.id} value={dept.id}>{dept.name}</option>))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Office Location</label>
                <select name="officeLocationId" value={formData.officeLocationId} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                  <option value="">Select Location</option>
                  {locations?.map((loc) => (<option key={loc.id} value={loc.id}>{loc.name}</option>))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Job Title</label>
                <input type="text" name="jobTitle" value={formData.jobTitle} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Hire Date</label>
                <input type="date" name="hireDate" value={formData.hireDate} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Employment Status</label>
                <select name="employmentStatus" value={formData.employmentStatus} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="terminated">Terminated</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>HR Role *</label>
                <select name="role" value={formData.role} onChange={handleChange} required style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                  <option value="user">User (Read-Only)</option>
                  <option value="admin">Admin (Full Access)</option>
                </select>
                <small style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Admin can create, edit, and delete HR data</small>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                {!formData.userId && (
                  <div style={{ marginBottom: '16px', padding: '16px', background: 'var(--bg-dark)', borderRadius: '8px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                      <input type="checkbox" checked={createUserAccount} onChange={(e) => setCreateUserAccount(e.target.checked)} style={{ marginRight: '8px' }} />
                      <strong>Create Titan User Account</strong>
                    </label>
                    <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: '8px' }}>Check this to create a login account for this employee</small>
                  </div>
                )}
                {createUserAccount && !formData.userId ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', padding: '16px', border: '1px solid var(--border)', borderRadius: '8px' }}>
                    <div>
                      <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Password *</label>
                      <input type="text" value={userPassword} onChange={(e) => setUserPassword(e.target.value)} required={createUserAccount} minLength={8} placeholder="Minimum 8 characters" style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>System Role *</label>
                      <select value={userRole} onChange={(e) => setUserRole(e.target.value)} required={createUserAccount} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                        <option value="user">User</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                        <option value="foreman">Foreman</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Link to Existing User Account</label>
                    <select name="userId" value={formData.userId} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'white' }}>
                      <option value="">No user account</option>
                      {users?.map((user) => (<option key={user.id} value={user.id}>{user.first_name} {user.last_name} ({user.email})</option>))}
                    </select>
                    <small style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Optional: Link this employee to a system user account</small>
                  </div>
                )}
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>Notes</label>
                <textarea name="notes" rows={4} value={formData.notes} onChange={handleChange} style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', resize: 'vertical' }} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--border)' }}>
              <button type="button" className="sales-btn sales-btn-secondary" onClick={() => { setIsEditing(false); if (employee) { setFormData({ userId: employee.user_id?.toString() || '', firstName: employee.first_name, lastName: employee.last_name, email: employee.email, phone: employee.phone || '', mobilePhone: employee.mobile_phone || '', departmentId: employee.department_id?.toString() || '', officeLocationId: employee.office_location_id?.toString() || '', jobTitle: employee.job_title || '', hireDate: employee.hire_date || '', employmentStatus: employee.employment_status, role: employee.role || 'user', notes: employee.notes || '' }); } }}>Cancel</button>
              <button type="submit" className="sales-btn sales-btn-primary" disabled={updateMutation.isPending}>{updateMutation.isPending ? 'Saving...' : 'Save Changes'}</button>
            </div>
            {updateMutation.isError && (<div style={{ color: 'var(--accent-rose)', marginTop: '16px', fontSize: '14px' }}>Error updating employee. Please try again.</div>)}
          </form>
        ) : (
          <div>
            <div style={{ marginBottom: '24px' }}>
              <span className={`sales-stage-badge ${getStatusBadgeClass(employee.employment_status)}`}>
                <span className="sales-stage-dot"></span>
                {employee.employment_status}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '24px' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Email</div>
                <div style={{ fontSize: '14px' }}>{employee.email}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Phone</div>
                <div style={{ fontSize: '14px' }}>{formatPhone(employee.phone)}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Mobile Phone</div>
                <div style={{ fontSize: '14px' }}>{formatPhone(employee.mobile_phone)}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Job Title</div>
                <div style={{ fontSize: '14px' }}>{employee.job_title || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Department</div>
                <div style={{ fontSize: '14px' }}>{employee.department_name || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Office Location</div>
                <div style={{ fontSize: '14px' }}>{employee.office_location_name || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Hire Date</div>
                <div style={{ fontSize: '14px' }}>{(() => {
                  if (!employee.hire_date) return '-';
                  try {
                    const raw = String(employee.hire_date);
                    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T00:00:00' : raw);
                    return isNaN(d.getTime()) ? '-' : format(d, 'MMM d, yyyy');
                  } catch { return '-'; }
                })()}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>HR Role</div>
                <div><span className={`sales-stage-badge ${employee.role === 'admin' ? 'quoted' : 'lead'}`}>{employee.role === 'admin' ? 'Admin (Full Access)' : 'User (Read-Only)'}</span></div>
              </div>
            </div>
            {employee.notes && (
              <div style={{ marginTop: '24px', padding: '16px', background: 'var(--bg-dark)', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>Notes</div>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: '14px' }}>{employee.notes}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Post-Job Ratings */}
      <div className="sales-chart-card" style={{ marginTop: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>Post-Job Performance Ratings</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Ratings captured from Post-Job Meetings where this employee was listed</div>
          </div>
          {postJobRatings && postJobRatings.length > 0 && (() => {
            const rated = postJobRatings.filter(r => r.rating != null);
            if (rated.length === 0) return null;
            const avg = rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length;
            return (
              <div style={{ textAlign: 'right' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                  {[1,2,3,4,5].map(n => (
                    <span key={n} style={{ fontSize: 20, color: avg >= n ? '#f59e0b' : '#d1d5db' }}>★</span>
                  ))}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: 2 }}>
                  {avg.toFixed(1)} avg · {rated.length} rating{rated.length !== 1 ? 's' : ''}
                </div>
              </div>
            );
          })()}
        </div>

        {!postJobRatings || postJobRatings.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
            No post-job ratings yet. Ratings appear here after a Post-Job Meeting is completed with this employee listed.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={ratingTh}>Project</th>
                <th style={ratingTh}>Role on Job</th>
                <th style={ratingTh}>Rating</th>
                <th style={ratingTh}>Notes</th>
                <th style={ratingTh}>Meeting Date</th>
              </tr>
            </thead>
            <tbody>
              {postJobRatings.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={ratingTd}>
                    <Link to={`/projects/${r.project_id}/post-job-meeting`} style={{ color: '#002356', textDecoration: 'none', fontWeight: 500 }}>
                      {r.project_name}
                    </Link>
                    {r.project_number && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>#{r.project_number}</div>}
                  </td>
                  <td style={ratingTd}>{r.role || '—'}</td>
                  <td style={ratingTd}>
                    {r.rating != null ? (
                      <div style={{ display: 'flex', gap: 2 }}>
                        {[1,2,3,4,5].map(n => (
                          <span key={n} style={{ fontSize: 15, color: Number(r.rating) >= n ? '#f59e0b' : '#d1d5db' }}>★</span>
                        ))}
                      </div>
                    ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                  <td style={{ ...ratingTd, color: 'var(--text-secondary)', maxWidth: 300 }}>{r.notes || '—'}</td>
                  <td style={{ ...ratingTd, whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                    {r.meeting_date ? new Date(r.meeting_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

const ratingTh: React.CSSProperties = {
  padding: '8px 12px', textAlign: 'left', fontSize: '11px',
  fontWeight: 600, textTransform: 'uppercase', color: '#475569', letterSpacing: 0.4,
};
const ratingTd: React.CSSProperties = { padding: '10px 12px', verticalAlign: 'middle' };

export default EmployeeDetail;
