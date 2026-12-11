import api from './api';

// ── Auto-pulled snapshot (never stored in JSONB) ──────────────────────────────

export interface PostJobSnapshotContract {
  contract_number: string | null;
  contract_amount: number | null;
  projected_revenue: number | null;
  earned_revenue: number | null;
  gross_profit_percent: number | null;
  original_estimated_margin_pct: number | null;
  prev_gross_profit: number | null;
  prev_projected_revenue: number | null;
  ship_city: string | null;
  ship_state: string | null;
  bill_method: string | null;
  end_date: string | null;
}

export interface PostJobCostByType {
  cost_type: number;
  label: string;
  est_cost: number;
  jtd_cost: number;
  projected_cost: number;
  est_hours?: number;
  jtd_hours?: number;
}

export interface PostJobTeamMember {
  role: string;
  trade: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  mobile_phone: string | null;
  job_title: string | null;
  emp_id: number | null;
}

export interface PostJobContact {
  first_name: string;
  last_name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  company: string;
  company_role: string;
}

export interface GainFadeNote {
  id: number;
  body: string;
  amount: number | null;
  cost_type: number | null;
  category: string | null;
  recognized_in_financials: boolean;
  created_at?: string;
}

export interface PostJobLaborByTrade {
  trade: string;
  location: 'field' | 'shop' | null;
  label: string;
  est_hours: number;
  jtd_hours: number;
  est_cost: number;
  jtd_cost: number;
  projected_cost: number;
}

export interface PostJobSnapshot {
  vistaLinked: boolean;
  contract: PostJobSnapshotContract | null;
  costByType: PostJobCostByType[];
  laborByTrade: PostJobLaborByTrade[];
  gainFadePct: number | null;
  gainFadeDollars: number | null;
  team: PostJobTeamMember[];
  contacts: PostJobContact[];
  gainFadeNotes: GainFadeNote[];
}

// ── Editable JSONB sections ───────────────────────────────────────────────────

export interface PostMeetingNoteItem {
  id: string;
  item: string;
  explanation: string;
}

export interface PostProjectSummary {
  meeting_notes?: string;
  safety_incident_count?: number;
  safety_notes?: string;
  punch_list_status?: string;
  overall_rating?: 1 | 2 | 3 | 4 | 5;
  uncontrollable_issues?: PostMeetingNoteItem[];
  safety_discussion?: PostMeetingNoteItem[];
  schedule_procurement?: PostMeetingNoteItem[];
  logistics?: PostMeetingNoteItem[];
  virtual_construction?: PostMeetingNoteItem[];
  tool_crib?: PostMeetingNoteItem[];
  estimating?: PostMeetingNoteItem[];
  warranty_service?: PostMeetingNoteItem[];
  cost_contract_review?: PostMeetingNoteItem[];
}

export interface PostTeamMemberReview {
  id: string;
  name: string;
  role: string;
  trade?: string;
  employee_id?: number;
  rating?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}

export interface EmployeePostJobRating {
  project_id: number;
  project_name: string;
  project_number: string | null;
  meeting_date: string | null;
  status: string;
  role: string;
  member_name: string;
  rating: string | null;
  notes: string | null;
}

export interface PostTeamPerformance {
  overall_notes?: string;
  members?: PostTeamMemberReview[];
}

export interface AdditionalContact {
  id: string;
  role: string;
  name: string;
  rating?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}

export interface ContactReview {
  key: string;
  rating?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}

export interface PostContactSummary {
  notes?: string;
  additional_contacts?: AdditionalContact[];
  contact_reviews?: ContactReview[];
}

export interface PostFinancials {
  billing_notes?: string;
  change_order_notes?: string;
}

export interface PostCostReviewItem {
  id: string;
  category: string;
  description: string;
  est_cost?: number;
  final_cost?: number;
  variance?: number;
  notes?: string;
}

export interface PostCostReview {
  items?: PostCostReviewItem[];
}

export interface PostGainFadeItem {
  id: string;
  category: string;
  amount: number;
  explanation: string;
}

export interface PostGainFade {
  line_items?: PostGainFadeItem[];
  overall_narrative?: string;
}

export interface PostRiskOutcomeItem {
  id: string;
  title: string;
  original_risk_level: string;
  actual_outcome: string;
  notes?: string;
}

export interface PostRisksOutcomes {
  outcomes?: PostRiskOutcomeItem[];
  additional_notes?: string;
}

export interface PostLessonsLearnedItem {
  id: string;
  category: string;
  description: string;
}

export interface PostLessonsLearned {
  what_went_well?: PostLessonsLearnedItem[];
  what_to_improve?: PostLessonsLearnedItem[];
  recommendations?: string;
}

export interface PostVendorItem {
  id: string;
  name: string;
  rating?: 1 | 2 | 3 | 4 | 5;
  comments?: string;
}

export interface PostVendors {
  items?: PostVendorItem[];
}

export interface PostShoutOutItem {
  id: string;
  name: string;
  role?: string;
  notes?: string;
}

export interface PostShoutOuts {
  items?: PostShoutOutItem[];
}

export interface PostCaseStudy {
  title?: string;
  subtitle?: string;
  executive_summary?: string;
  challenge?: string;
  solution?: string;
  results?: string;
  market?: string;
  project_size?: string;
  construction_type?: string[];
  services_provided?: string[];
  cost_savings?: number;
  timeline_improvement_days?: number;
  quality_score?: number;
}

export interface PostJobMeetingImage {
  id: number;
  file_name: string;
  file_path: string;
  file_size: number | null;
  file_type: string | null;
  caption: string | null;
  display_order: number;
  is_hero_image: boolean;
  image_url?: string;
  uploaded_at: string;
}

export interface PostJobMeeting {
  id?: number;
  project_id?: number;
  meeting_date?: string | null;
  status?: 'draft' | 'complete';
  project_summary: PostProjectSummary;
  team_performance: PostTeamPerformance;
  contact_summary: PostContactSummary;
  financials: PostFinancials;
  cost_review: PostCostReview;
  gain_fade: PostGainFade;
  risks_outcomes: PostRisksOutcomes;
  lessons_learned: PostLessonsLearned;
  case_study: PostCaseStudy;
  section_completion: Record<string, boolean>;
  vendors: PostVendors;
  shout_outs: PostShoutOuts;
}

export type PostJobSection = keyof Omit<PostJobMeeting, 'id' | 'project_id' | 'meeting_date' | 'status'>;

const EMPTY_MEETING: PostJobMeeting = {
  project_summary: {},
  team_performance: {},
  contact_summary: {},
  financials: {},
  cost_review: {},
  gain_fade: {},
  risks_outcomes: {},
  lessons_learned: {},
  case_study: {},
  section_completion: {},
  vendors: {},
  shout_outs: {},
};

export const postJobMeetingApi = {
  async get(projectId: number): Promise<PostJobMeeting> {
    const { data } = await api.get(`/post-job-meeting/project/${projectId}`);
    return { ...EMPTY_MEETING, ...data };
  },

  async getSnapshot(projectId: number): Promise<PostJobSnapshot> {
    const { data } = await api.get(`/post-job-meeting/project/${projectId}/snapshot`);
    return data;
  },

  async updateSection(projectId: number, section: PostJobSection, sectionData: any): Promise<PostJobMeeting> {
    const { data } = await api.put(`/post-job-meeting/project/${projectId}/section/${section}`, sectionData);
    return { ...EMPTY_MEETING, ...data };
  },

  async setMeetingDate(projectId: number, meetingDate: string | null, status: 'draft' | 'complete'): Promise<PostJobMeeting> {
    const { data } = await api.put(`/post-job-meeting/project/${projectId}/meeting-date`, {
      meeting_date: meetingDate,
      status,
    });
    return { ...EMPTY_MEETING, ...data };
  },

  async getRatingsByEmployee(employeeId: number): Promise<EmployeePostJobRating[]> {
    const { data } = await api.get(`/post-job-meeting/employee/${employeeId}/ratings`);
    return data;
  },

  async getImages(projectId: number): Promise<PostJobMeetingImage[]> {
    const { data } = await api.get(`/post-job-meeting/project/${projectId}/images`);
    return data;
  },

  async uploadImage(projectId: number, file: File, caption?: string, isHero?: boolean): Promise<PostJobMeetingImage> {
    const form = new FormData();
    form.append('file', file);
    if (caption) form.append('caption', caption);
    if (isHero) form.append('is_hero_image', 'true');
    const { data } = await api.post(`/post-job-meeting/project/${projectId}/images`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async updateImage(projectId: number, imageId: number, patch: { caption?: string; is_hero_image?: boolean }): Promise<PostJobMeetingImage> {
    const { data } = await api.patch(`/post-job-meeting/project/${projectId}/images/${imageId}`, patch);
    return data;
  },

  async deleteImage(projectId: number, imageId: number): Promise<void> {
    await api.delete(`/post-job-meeting/project/${projectId}/images/${imageId}`);
  },

  async aiGenerate(projectId: number, payload: {
    title?: string; city?: string; state?: string; market?: string;
    contract_amount?: number | null; services_provided?: string[]; construction_type?: string[];
  }): Promise<{ subtitle: string; executive_summary: string; challenge: string; solution: string; results: string }> {
    const { data } = await api.post(`/post-job-meeting/project/${projectId}/ai-generate`, payload);
    return data;
  },

  async downloadPdf(projectId: number, projectName?: string): Promise<void> {
    const response = await api.get(`/post-job-meeting/project/${projectId}/pdf-download`, {
      responseType: 'blob',
    });
    const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    const safeName = (projectName || 'project').replace(/[^a-z0-9]/gi, '-');
    a.download = `PostJob-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
