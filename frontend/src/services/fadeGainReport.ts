import api from './api';

export interface FadeGainEntry {
  id: number;
  project_id: number;
  snapshot_id: number | null;
  amount: number;
  body: string | null;
  reasoning: string | null;
  category: string | null;
  groups_affected: string[] | null;
  cost_type: string | null;
  trade: string | null;
  recognized_in_financials: boolean;
  recognized_at: string | null;
  created_at: string;
  created_by_name: string;
  project_number: string;
  project_name: string;
  market: string | null;
  project_status: string;
  pm_name: string | null;
  department_name: string | null;
  department_number: string | null;
  snapshot_date: string | null;
}

export interface FadeGainSummary {
  total_gain: number;
  total_fade: number;
  net: number;
  entry_count: number;
  project_count: number;
  recognized_amount: number;
  unrecognized_amount: number;
}

export interface FadeGainBreakdownRow {
  gain: number;
  fade: number;
  net: number;
  count: number;
}

export interface FadeGainCategoryRow extends FadeGainBreakdownRow { category: string; }
export interface FadeGainCostTypeRow extends FadeGainBreakdownRow { cost_type: string; }
export interface FadeGainPmRow extends FadeGainBreakdownRow { pm_name: string; }
export interface FadeGainDeptRow extends FadeGainBreakdownRow { department_name: string; }
export interface FadeGainGroupRow extends FadeGainBreakdownRow { group: string; }

export interface FadeGainData {
  summary: FadeGainSummary;
  by_category: FadeGainCategoryRow[];
  by_cost_type: FadeGainCostTypeRow[];
  by_pm: FadeGainPmRow[];
  by_department: FadeGainDeptRow[];
  by_groups_affected: FadeGainGroupRow[];
  detail: FadeGainEntry[];
}

export interface FadeGainFilterOptions {
  pms: { id: number; name: string }[];
  departments: { department_number: string; name: string }[];
  markets: string[];
  teams: { id: number; name: string }[];
  categories: string[];
  cost_types: string[];
  groups_affected: string[];
  statuses: string[];
}

export interface FadeGainFilters {
  teamIds?: number[];
  pmIds?: number[];
  departmentCodes?: string[];
  markets?: string[];
  costTypes?: string[];
  categories?: string[];
  groupsAffected?: string[];
  recognized?: 'all' | 'recognized' | 'unrecognized';
  statuses?: string[];
  startDate?: string;
  endDate?: string;
}

function toParams(filters: FadeGainFilters): Record<string, string> {
  const p: Record<string, string> = {};
  if (filters.teamIds?.length)        p.team_ids         = filters.teamIds.join(',');
  if (filters.pmIds?.length)          p.pm_ids           = filters.pmIds.join(',');
  if (filters.departmentCodes?.length) p.department_codes = filters.departmentCodes.join(',');
  if (filters.markets?.length)        p.markets          = filters.markets.join(',');
  if (filters.costTypes?.length)      p.cost_types       = filters.costTypes.join(',');
  if (filters.categories?.length)     p.categories       = filters.categories.join(',');
  if (filters.groupsAffected?.length) p.groups_affected  = filters.groupsAffected.join(',');
  if (filters.recognized)             p.recognized       = filters.recognized;
  if (filters.statuses?.length)       p.statuses         = filters.statuses.join(',');
  if (filters.startDate)              p.start_date       = filters.startDate;
  if (filters.endDate)                p.end_date         = filters.endDate;
  return p;
}

export const fadeGainReportApi = {
  getData: (filters: FadeGainFilters = {}) =>
    api.get<FadeGainData>('/reports/fade-gain', { params: toParams(filters) })
       .then(r => r.data),

  getFilterOptions: () =>
    api.get<FadeGainFilterOptions>('/reports/fade-gain/filter-options')
       .then(r => r.data),
};
