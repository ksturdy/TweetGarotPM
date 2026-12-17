import axios from 'axios';

export interface AnalysisImage {
  mediaType: string;
  data: string; // base64
}

export interface AnalyzeRequest {
  schedulingMode: 'cost_type' | 'phase';
  images?: AnalysisImage[];
}

export interface AnalyzeResponse {
  analysis: string;
  generatedAt: string;
  usage: { inputTokens: number; outputTokens: number };
}

export const projectHealthAnalysisApi = {
  analyze: (projectId: number, body: AnalyzeRequest) =>
    axios.post<AnalyzeResponse>(`/api/reports/project-health/${projectId}/analyze`, body),
};
