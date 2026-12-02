import api from './api';
import { DashboardLayout, ViewScope } from '../components/dashboard/types';

interface SavedLayoutRow {
  layout_json: DashboardLayout;
  default_view_scope: ViewScope | null;
  executive_layout_notified: boolean;
  updated_at: string;
}

export interface DashboardSettings {
  layout: DashboardLayout | null;
  defaultViewScope: ViewScope | null;
  executiveLayoutNotified: boolean;
}

export const dashboardLayoutApi = {
  async get(): Promise<DashboardSettings> {
    const response = await api.get<SavedLayoutRow | null>('/dashboard-layout');
    return {
      layout: response.data?.layout_json || null,
      defaultViewScope: response.data?.default_view_scope ?? null,
      executiveLayoutNotified: response.data?.executive_layout_notified ?? false,
    };
  },

  async save(layout: DashboardLayout, defaultViewScope: ViewScope | null, executiveLayoutNotified?: boolean): Promise<DashboardSettings> {
    const response = await api.put<SavedLayoutRow>('/dashboard-layout', { layout, defaultViewScope, executiveLayoutNotified });
    return {
      layout: response.data.layout_json,
      defaultViewScope: response.data.default_view_scope ?? null,
      executiveLayoutNotified: response.data.executive_layout_notified ?? false,
    };
  },

  async reset(): Promise<void> {
    await api.delete('/dashboard-layout');
  },
};

export default dashboardLayoutApi;
