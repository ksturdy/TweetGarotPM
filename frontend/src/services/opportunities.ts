import api from './api';

export interface Opportunity {
  id: number;
  title: string;
  description?: string;
  estimated_value?: number;
  estimated_start_date?: string;
  estimated_duration_days?: number;
  construction_type?: string;
  project_type?: string; // Deprecated - kept for backward compatibility
  location?: string;
  location_group?: string;
  stage_id: number;
  stage_name?: string;
  stage_color?: string;
  stage_probability?: string;
  probability?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assigned_to?: number;
  assigned_to_name?: string;
  assigned_to_email?: string;
  source?: string;
  market?: string;
  owner?: string;
  general_contractor?: string;
  architect?: string;
  engineer?: string;
  campaign_id?: number;
  customer_id?: number;
  customer_name?: string;
  gc_customer_id?: number;
  gc_customer_name?: string;
  facility_name?: string;
  facility_location_id?: number;
  facility_location_name?: string;
  contour_type?: string;
  user_adjusted_start_date?: string;
  user_adjusted_duration_months?: number;
  estimated_end_date?: string;
  converted_to_project_id?: number;
  converted_project_name?: string;
  converted_at?: string;
  lost_reason?: string;
  awarded_status?: string;
  expected_rfp_date?: string;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
  last_activity_at: string;
  activity_count?: number;
  open_tasks_count?: number;
}

export interface PipelineStage {
  stage_id: number;
  stage_name: string;
  stage_color: string;
  display_order: number;
  probability: number;
  opportunities: Opportunity[];
}

export interface OpportunityActivity {
  id: number;
  opportunity_id: number;
  activity_type: 'call' | 'meeting' | 'email' | 'note' | 'task' | 'voice_note';
  subject?: string;
  notes?: string;
  voice_note_url?: string;
  voice_transcript?: string;
  scheduled_at?: string;
  completed_at?: string;
  is_completed: boolean;
  reminder_at?: string;
  reminder_sent: boolean;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
  opportunity_title?: string;
  client_name?: string;
}

export interface OpportunityAnalytics {
  total_opportunities: number;
  total_pipeline_value: number;
  won_value: number;
  lost_value: number;
  won_count: number;
  lost_count: number;
  avg_days_to_close: number;
}

export interface PipelineTrendData {
  month_label: string;
  year: number;
  month_num: number;
  pipeline_value: number;
  opportunity_count: number;
}

export interface OpportunityFilters {
  stage_id?: number;
  assigned_to?: number;
  priority?: string;
  search?: string;
}

export interface OpportunityComment {
  id: number;
  opportunity_id: number;
  user_id: number;
  tenant_id: number;
  comment: string;
  commenter_name: string;
  commenter_email?: string;
  created_at: string;
  updated_at: string;
}

export interface OpportunityLink {
  id: number;
  opportunity_id: number;
  tenant_id: number;
  url: string;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface OpportunityEstimateData {
  labor_pct: number;
  material_pct: number;
  subcontracts_pct: number;
  rentals_pct: number;
  mep_equip_pct: number;
  general_conditions_pct: number;
  pf_labor_pct: number;
  sm_labor_pct: number;
  pl_labor_pct: number;
  pf_shop_pct: number;
  pf_field_pct: number;
  sm_shop_pct: number;
  sm_field_pct: number;
  pl_shop_pct: number;
  pl_field_pct: number;
  pf_labor_rate: number;
  sm_labor_rate: number;
  pl_labor_rate: number;
  margin_pct: number;
}

export interface OpportunityCostTypeScheduleRow {
  segment_key: string;
  label: string;
  is_labor: boolean;
  start_date: string | null;
  end_date: string | null;
  notes: string;
  contour_type: string;
}

export interface OpportunityEstimate extends OpportunityEstimateData {
  id: number;
  opportunity_id: number;
  tenant_id: number;
  created_by?: number;
  created_at: string;
  updated_at: string;
}

export interface OpportunityWithEstimate extends Opportunity {
  labor_pct: number | null;
  pf_labor_pct: number | null;
  sm_labor_pct: number | null;
  pl_labor_pct: number | null;
  pf_shop_pct: number | null;
  pf_field_pct: number | null;
  sm_shop_pct: number | null;
  sm_field_pct: number | null;
  pl_shop_pct: number | null;
  pl_field_pct: number | null;
  pf_labor_rate: number | null;
  sm_labor_rate: number | null;
  pl_labor_rate: number | null;
}

export interface OpportunityHistoryEntry {
  id: number;
  opportunity_id: number;
  user_id: number | null;
  user_name: string | null;
  event_type: 'created' | 'updated';
  summary: string;
  changes: Array<{ field: string; old: string; new: string }>;
  created_at: string;
}

const opportunitiesService = {
  // Get all opportunities
  async getAll(filters?: OpportunityFilters): Promise<Opportunity[]> {
    const params = new URLSearchParams();
    if (filters?.stage_id) params.append('stage_id', filters.stage_id.toString());
    if (filters?.assigned_to) params.append('assigned_to', filters.assigned_to.toString());
    if (filters?.priority) params.append('priority', filters.priority);
    if (filters?.search) params.append('search', filters.search);

    const queryString = params.toString();
    const response = await api.get(`/opportunities${queryString ? `?${queryString}` : ''}`);
    return response.data;
  },

  // Get active pipeline opportunities with estimate data (for labor forecast overlay)
  async getWithEstimates(): Promise<OpportunityWithEstimate[]> {
    const response = await api.get('/opportunities/with-estimates');
    return response.data;
  },

  // Get opportunities grouped by stages (Kanban view)
  async getKanbanView(): Promise<PipelineStage[]> {
    const response = await api.get('/opportunities/kanban');
    return response.data;
  },

  // Get all pipeline stages
  async getStages(): Promise<Array<{ id: number; name: string; color: string; probability: string; display_order: number }>> {
    const response = await api.get('/opportunities/stages');
    return response.data;
  },

  // Get single opportunity
  async getById(id: number): Promise<Opportunity> {
    const response = await api.get(`/opportunities/${id}`);
    return response.data;
  },

  // Create new opportunity
  async create(data: Partial<Opportunity>): Promise<Opportunity> {
    const response = await api.post('/opportunities', data);
    return response.data;
  },

  // Update opportunity
  async update(id: number, data: Partial<Opportunity>): Promise<Opportunity> {
    const response = await api.put(`/opportunities/${id}`, data);
    return response.data;
  },

  // Move opportunity to different stage
  async updateStage(id: number, stageId: number): Promise<Opportunity> {
    const response = await api.patch(`/opportunities/${id}/stage`, { stage_id: stageId });
    return response.data;
  },

  // Convert to project
  async convertToProject(id: number, projectId: number): Promise<Opportunity> {
    const response = await api.post(`/opportunities/${id}/convert`, { project_id: projectId });
    return response.data;
  },

  // Mark as lost
  async markAsLost(id: number, reason?: string): Promise<Opportunity> {
    const response = await api.post(`/opportunities/${id}/lost`, { reason });
    return response.data;
  },

  // Delete opportunity
  async delete(id: number): Promise<void> {
    await api.delete(`/opportunities/${id}`);
  },

  // Get analytics
  async getAnalytics(filters?: { assigned_to?: number; date_from?: string; date_to?: string }): Promise<OpportunityAnalytics> {
    const params = new URLSearchParams();
    if (filters?.assigned_to) params.append('assigned_to', filters.assigned_to.toString());
    if (filters?.date_from) params.append('date_from', filters.date_from);
    if (filters?.date_to) params.append('date_to', filters.date_to);

    const queryString = params.toString();
    const response = await api.get(`/opportunities/analytics${queryString ? `?${queryString}` : ''}`);
    return response.data;
  },

  // Get pipeline trend data
  async getTrend(months: number = 7): Promise<PipelineTrendData[]> {
    const response = await api.get(`/opportunities/trend?months=${months}`);
    return response.data;
  },

  // Get opportunities broken down by customer score tier
  async getScoreBreakdown(campaignId?: number): Promise<{ tier: string; count: string; total_value: string }[]> {
    const params = campaignId ? { campaign_id: campaignId } : {};
    const response = await api.get('/opportunities/score-breakdown', { params });
    return response.data;
  },

  // Update projection overrides (for revenue grid)
  async updateProjectionOverrides(
    id: number,
    overrides: {
      contour_type?: string | null;
      user_adjusted_start_date?: string | null;
      user_adjusted_duration_months?: number | null;
    }
  ): Promise<Opportunity> {
    const response = await api.patch(`/opportunities/${id}/projection`, overrides);
    return response.data;
  },

  // ===== Activities =====

  // Get activities for an opportunity
  async getActivities(opportunityId: number): Promise<OpportunityActivity[]> {
    const response = await api.get(`/opportunities/${opportunityId}/activities`);
    return response.data;
  },

  // Create activity
  async createActivity(opportunityId: number, data: Partial<OpportunityActivity>): Promise<OpportunityActivity> {
    const response = await api.post(`/opportunities/${opportunityId}/activities`, data);
    return response.data;
  },

  // Update activity
  async updateActivity(opportunityId: number, activityId: number, data: Partial<OpportunityActivity>): Promise<OpportunityActivity> {
    const response = await api.put(`/opportunities/${opportunityId}/activities/${activityId}`, data);
    return response.data;
  },

  // Mark activity as complete
  async completeActivity(opportunityId: number, activityId: number): Promise<OpportunityActivity> {
    const response = await api.patch(`/opportunities/${opportunityId}/activities/${activityId}/complete`);
    return response.data;
  },

  // Delete activity
  async deleteActivity(opportunityId: number, activityId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/activities/${activityId}`);
  },

  // Get upcoming activities
  async getUpcomingActivities(limit?: number): Promise<OpportunityActivity[]> {
    const params = limit ? `?limit=${limit}` : '';
    const response = await api.get(`/opportunities/activities/upcoming${params}`);
    return response.data;
  },

  // Get overdue activities
  async getOverdueActivities(): Promise<OpportunityActivity[]> {
    const response = await api.get('/opportunities/activities/overdue');
    return response.data;
  },

  // ===== Comments =====

  async getComments(opportunityId: number): Promise<OpportunityComment[]> {
    const response = await api.get(`/opportunities/${opportunityId}/comments`);
    return response.data;
  },

  async addComment(opportunityId: number, comment: string, autoFollow: boolean = true, mentionedUserIds: number[] = []): Promise<OpportunityComment> {
    const response = await api.post(`/opportunities/${opportunityId}/comments`, {
      comment,
      auto_follow: autoFollow,
      mentioned_user_ids: mentionedUserIds,
    });
    return response.data;
  },

  async updateComment(opportunityId: number, commentId: number, comment: string): Promise<OpportunityComment> {
    const response = await api.put(`/opportunities/${opportunityId}/comments/${commentId}`, { comment });
    return response.data;
  },

  async deleteComment(opportunityId: number, commentId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/comments/${commentId}`);
  },

  // ===== Links =====

  async getLinks(opportunityId: number): Promise<OpportunityLink[]> {
    const response = await api.get(`/opportunities/${opportunityId}/links`);
    return response.data;
  },

  async createLink(opportunityId: number, url: string): Promise<OpportunityLink> {
    const response = await api.post(`/opportunities/${opportunityId}/links`, { url });
    return response.data;
  },

  async updateLink(opportunityId: number, linkId: number, url: string): Promise<OpportunityLink> {
    const response = await api.put(`/opportunities/${opportunityId}/links/${linkId}`, { url });
    return response.data;
  },

  async deleteLink(opportunityId: number, linkId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/links/${linkId}`);
  },

  // ===== Estimates =====

  async getEstimate(opportunityId: number): Promise<OpportunityEstimate | null> {
    const response = await api.get(`/opportunities/${opportunityId}/estimate`);
    return response.data;
  },

  async saveEstimate(opportunityId: number, data: OpportunityEstimateData): Promise<OpportunityEstimate> {
    const response = await api.put(`/opportunities/${opportunityId}/estimate`, data);
    return response.data;
  },

  async deleteEstimate(opportunityId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/estimate`);
  },

  async getEstimateDefaults(trades?: string[]): Promise<OpportunityEstimateData> {
    const params = trades && trades.length > 0 ? `?trades=${trades.join(',')}` : '';
    const response = await api.get(`/opportunities/estimate-defaults${params}`);
    return response.data;
  },

  // ===== Follow =====

  async getFollowStatus(opportunityId: number): Promise<{ following: boolean }> {
    const response = await api.get(`/opportunities/${opportunityId}/follow`);
    return response.data;
  },

  async follow(opportunityId: number): Promise<void> {
    await api.post(`/opportunities/${opportunityId}/follow`);
  },

  async unfollow(opportunityId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/follow`);
  },

  // ===== Go/No-Go Scores =====

  async getScores(opportunityId: number): Promise<OpportunityScoreData[]> {
    const response = await api.get(`/opportunities/${opportunityId}/scores`);
    return response.data;
  },

  async getLatestScore(opportunityId: number): Promise<OpportunityScoreData | null> {
    const response = await api.get(`/opportunities/${opportunityId}/scores/latest`);
    return response.data;
  },

  async createScore(opportunityId: number, data: OpportunityScoreInput): Promise<OpportunityScoreData> {
    const response = await api.post(`/opportunities/${opportunityId}/scores`, data);
    return response.data;
  },

  async updateScore(opportunityId: number, scoreId: number, data: OpportunityScoreInput): Promise<OpportunityScoreData> {
    const response = await api.put(`/opportunities/${opportunityId}/scores/${scoreId}`, data);
    return response.data;
  },

  async deleteScore(opportunityId: number, scoreId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/scores/${scoreId}`);
  },

  // ===== Reminders =====

  async getReminders(opportunityId: number): Promise<OpportunityReminder[]> {
    const response = await api.get(`/opportunities/${opportunityId}/reminders`);
    return response.data;
  },

  async createReminder(opportunityId: number, data: CreateReminderInput): Promise<OpportunityReminder> {
    const response = await api.post(`/opportunities/${opportunityId}/reminders`, data);
    return response.data;
  },

  async deleteReminder(opportunityId: number, reminderId: number): Promise<void> {
    await api.delete(`/opportunities/${opportunityId}/reminders/${reminderId}`);
  },

  // ===== History =====

  async getHistory(opportunityId: number): Promise<OpportunityHistoryEntry[]> {
    const response = await api.get(`/opportunities/${opportunityId}/history`);
    return response.data;
  },

  // ===== Cost-Type Schedule =====

  async getCostTypeSchedule(opportunityId: number): Promise<OpportunityCostTypeScheduleRow[]> {
    const response = await api.get(`/opportunities/${opportunityId}/cost-type-schedule`);
    return response.data;
  },

  async saveCostTypeScheduleRow(
    opportunityId: number,
    segmentKey: string,
    data: Pick<OpportunityCostTypeScheduleRow, 'start_date' | 'end_date' | 'notes' | 'contour_type'>
  ): Promise<OpportunityCostTypeScheduleRow> {
    const response = await api.put(`/opportunities/${opportunityId}/cost-type-schedule/${segmentKey}`, data);
    return response.data;
  },
};

export interface OpportunityScoreData {
  id: number;
  opportunity_id: number;
  tenant_id: number;
  gate: 1 | 2;
  customer_relationship: number | null;
  scope_fit: number | null;
  delivery_method: number | null;
  strategic_value: number | null;
  schedule_fit: number | null;
  margin_profile: number | null;
  win_probability_score: number | null;
  total_score: number;
  max_possible: number;
  recommendation: 'advance' | 'review_required' | 'no_go' | 'go' | 'vp_override';
  db_payment_dispute: boolean;
  db_liquidated_damages: boolean;
  db_schedule_conflict: boolean;
  db_scope_outside: boolean;
  db_margin_below_floor: boolean;
  db_bonding_unmet: boolean;
  has_override: boolean;
  override_reason?: string;
  override_by?: number;
  notes?: string;
  scored_by: number;
  scored_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface OpportunityScoreInput {
  gate: 1 | 2;
  customer_relationship?: number | null;
  scope_fit?: number | null;
  delivery_method?: number | null;
  strategic_value?: number | null;
  schedule_fit?: number | null;
  margin_profile?: number | null;
  win_probability_score?: number | null;
  db_payment_dispute?: boolean;
  db_liquidated_damages?: boolean;
  db_schedule_conflict?: boolean;
  db_scope_outside?: boolean;
  db_margin_below_floor?: boolean;
  db_bonding_unmet?: boolean;
  has_override?: boolean;
  override_reason?: string;
  notes?: string;
}

export interface OpportunityReminder {
  id: number;
  opportunity_id: number;
  user_id: number;
  remind_at: string;
  note: string | null;
  recurrence_days: number | null;
  fired_at: string | null;
  created_at: string;
}

export interface CreateReminderInput {
  remind_at: string;
  note?: string;
  recurrence_days?: number | null;
}

export default opportunitiesService;
