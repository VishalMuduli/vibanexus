import { env } from './env';
import type {
  AdminAnalyticsSummary,
  CatalogueResource,
  DownloadVerificationResult,
  GISInspectionResult,
  GovernmentSource,
  PaginatedResponse,
  ResourceCategory,
  ResourceFormat,
  VerificationStatus,
} from '@/types';

export class ApiClientError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown> | null;

  constructor(message: string, code = 'API_ERROR', status = 500, details?: Record<string, unknown> | null) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const url = `${env.apiBaseUrl}${path}`;

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && !(rest.body instanceof FormData)) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, { ...rest, headers: mergedHeaders });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = data?.error;
    throw new ApiClientError(
      err?.message || `Request failed with status ${response.status}`,
      err?.code || 'HTTP_ERROR',
      response.status,
      err?.details
    );
  }
  return data as T;
}

export interface ResourceQueryParams {
  q?: string;
  category?: ResourceCategory;
  source_id?: string;
  file_format?: ResourceFormat;
  verification_status?: VerificationStatus;
  sort_by?: 'title' | 'created_at' | 'updated_at' | 'source_agency';
  sort_order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}

function toQueryString(params: ResourceQueryParams): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const apiClient = {
  health: () => request<{ status: string; service: string; firebase_connected: boolean }>('/health'),

  listSources: (activeOnly = false) =>
    request<GovernmentSource[]>(`/sources?active_only=${activeOnly}`),

  listResources: (params: ResourceQueryParams = {}) =>
    request<PaginatedResponse<CatalogueResource>>(`/resources${toQueryString(params)}`),

  getResource: (id: string) => request<CatalogueResource>(`/resources/${id}`),

  aiSearch: (query: string, limit = 20) =>
    request<PaginatedResponse<CatalogueResource>>('/ai/search', {
      method: 'POST',
      body: JSON.stringify({ query, limit }),
    }),

  askGisAssistant: (question: string) =>
    request<{ answer: string; provider_used: string; disclaimer: string }>('/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  inspectGisFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<GISInspectionResult>('/gis/inspect', { method: 'POST', body: fd });
  },

  admin: {
    getAnalytics: (token: string) => request<AdminAnalyticsSummary>('/admin/analytics', { token }),
    verifyResource: (resourceId: string, token: string) =>
      request<DownloadVerificationResult>(`/admin/resources/${resourceId}/verify`, {
        method: 'POST',
        token,
      }),
    createResource: (payload: Record<string, unknown>, token: string) =>
      request<CatalogueResource>('/admin/resources', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    createSource: (payload: Record<string, unknown>, token: string) =>
      request<GovernmentSource>('/admin/sources', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
  },
};
