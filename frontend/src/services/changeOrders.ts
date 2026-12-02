import api from './api';

export interface ProductivityFactor {
  factor: string;
  impact: 'none' | 'minor' | 'moderate' | 'major';
  pct: number;
}

export interface LaborLine {
  id: string;
  trade: string;
  workers: number;
  base_hours: number;
  wage_rate: number;
  fringe_pct: number;
  payroll_tax_pct: number;
  small_tools_pct: number;
}

export interface MaterialLine {
  id: string;
  description: string;
  quantity: number;
  unit_cost: number;
  markup_pct: number;
}

export interface EquipmentLine {
  id: string;
  description: string;
  days: number;
  daily_rate: number;
}

export interface ChangeOrder {
  id: number;
  project_id: number;
  project_name?: string;
  number: number;
  title: string;
  description: string;
  reason: string;
  amount: number;
  days_added: number;
  status: string;
  rejection_reason: string | null;
  created_by: number;
  created_by_name: string;
  approved_by: number | null;
  approved_by_name: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  // Wizard fields
  change_cause: string | null;
  cause_reference: string | null;
  productivity_factors: ProductivityFactor[];
  composite_loss_pct: number;
  labor_lines: LaborLine[];
  material_lines: MaterialLine[];
  equipment_lines: EquipmentLine[];
  overhead_pct: number;
  home_office_overhead_pct: number;
  profit_pct: number;
  bond_pct: number;
  labor_subtotal: number | null;
  material_subtotal: number | null;
  equipment_subtotal: number | null;
  wizard_data: Record<string, unknown>;
}

export interface ChangeOrderTotals {
  total_count: number;
  approved_count: number;
  approved_amount: number;
  approved_days: number;
}

export const changeOrdersApi = {
  getByProject: (projectId: number, filters?: { status?: string }) =>
    api.get<ChangeOrder[]>(`/change-orders/project/${projectId}`, { params: filters }),

  getTotals: (projectId: number) =>
    api.get<ChangeOrderTotals>(`/change-orders/project/${projectId}/totals`),

  getById: (id: number) => api.get<ChangeOrder>(`/change-orders/${id}`),

  create: (data: Partial<ChangeOrder>) => api.post<ChangeOrder>('/change-orders', data),

  update: (id: number, data: Partial<ChangeOrder>) =>
    api.put<ChangeOrder>(`/change-orders/${id}`, data),

  saveWizardStep: (id: number, data: Partial<ChangeOrder>) =>
    api.put<ChangeOrder>(`/change-orders/${id}/wizard-step`, data),

  setStatus: (id: number, status: string, rejectionReason?: string) =>
    api.patch<ChangeOrder>(`/change-orders/${id}/status`, { status, rejectionReason }),

  delete: (id: number) => api.delete(`/change-orders/${id}`),

  submit: (id: number) => api.post<ChangeOrder>(`/change-orders/${id}/submit`),

  approve: (id: number) => api.post<ChangeOrder>(`/change-orders/${id}/approve`),

  reject: (id: number, rejectionReason: string) =>
    api.post<ChangeOrder>(`/change-orders/${id}/reject`, { rejectionReason }),
};
