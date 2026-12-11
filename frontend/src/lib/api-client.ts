import { env } from './env';
import { getFirebaseAuth } from './firebase';
import type {
  AdminAnalyticsSummary,
  ApiConfigRecord,
  BoundaryHierarchyResponse,
  BoundaryImportResult,
  BoundaryRecord,
  BoundarySummary,
  CatalogueResource,
  ConnectorDashboardStats,
  CoordinateLookupResponse,
  DataGovInBulkImportResult,
  DataGovInDashboardStats,
  DataGovInDatasetRecord,
  DataGovInPreviewResponse,
  DataGovInVersionRecord,
  DepartmentRecord,
  DownloadVerificationResult,
  GovSourceRecord,
  IndiaGisLayerCount,
  MapServiceRecord,
  SyncHistoryRecord,
  WebsiteRecord,
  GISDatasetRecord,
  GISImportResult,
  GISInspectionResult,
  GovernmentDocumentImportResult,
  GovernmentDocumentRecord,
  GovernmentSource,
  MapExportRecord,
  MapGalleryRecord,
  MapLayoutConfig,
  PaginatedResponse,
  ResourceCategory,
  ResourceFormat,
  ResourceStatus,
  ResourceUpdateRecord,
  SatelliteImportResult,
  SatelliteProductRecord,
  ToposheetImportResult,
  ToposheetRecord,
  VerificationStatus,
} from '@/types';

export interface ResourceCategoryItem {
  category_id: string;
  category_name: string;
  slug: string;
  description: string;
  parent_category?: string | null;
  icon: string;
  is_active: boolean;
  display_order: number;
}

export interface UserProfile {
  uid: string;
  full_name: string;
  email: string;
  profile_image?: string | null;
  organization?: string | null;
  designation?: string | null;
  role: 'public_user' | 'admin' | 'super_admin';
  account_status: string;
  email_verified: boolean;
  created_at: string;
  updated_at: string;
  last_login?: string | null;
}

export interface RoleAuditLogItem {
  audit_id: string;
  target_uid: string;
  previous_role: string;
  new_role: string;
  changed_by_uid: string;
  timestamp: string;
}

export interface SavedResourceItem {
  saved_id: string;
  user_id: string;
  resource_id: string;
  created_at: string;
}

export interface AISearchResponse {
  interpreted_query: string;
  detected_category?: ResourceCategory | null;
  detected_location?: string | null;
  detected_formats: ResourceFormat[];
  applied_filters: Record<string, unknown>;
  matching_resources: CatalogueResource[];
  explanation: string;
  source_information: string[];
  provider_used: string;
}

export interface SearchResponse extends PaginatedResponse<CatalogueResource> {
  next_cursor?: string | null;
  search_provider: string;
}

export interface SearchHistoryItem {
  search_id: string;
  user_id: string;
  search_query: string;
  category?: string | null;
  filters: Record<string, unknown>;
  searched_at: string;
}

export interface DownloadRecordItem {
  download_id: string;
  user_id?: string | null;
  resource_id: string;
  file_format: string;
  download_source: string;
  download_status: string;
  timestamp: string;
}

export class ApiClientError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown> | null;

  constructor(
    message: string,
    code = 'API_ERROR',
    status = 500,
    details?: Record<string, unknown> | null
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function resolveAuthToken(explicitToken?: string): Promise<string | undefined> {
  if (explicitToken) return explicitToken;
  try {
    const auth = getFirebaseAuth();
    if (auth?.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {
    // Ignore client auth lookup errors
  }
  return undefined;
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string; timeoutMs?: number } = {}
): Promise<T> {
  const { token, timeoutMs = 15000, headers, ...rest } = options;
  const url = `${env.apiBaseUrl}${path}`;

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && !(rest.body instanceof FormData)) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const resolvedToken = await resolveAuthToken(token);
  if (resolvedToken) {
    mergedHeaders.set('Authorization', `Bearer ${resolvedToken}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...rest,
      headers: mergedHeaders,
      signal: controller.signal,
    });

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
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('Request timed out.', 'TIMEOUT', 408);
    }
    throw new ApiClientError(
      err instanceof Error ? err.message : 'Network request failed.',
      'NETWORK_ERROR',
      0
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface ResourceQueryParams {
  q?: string;
  category?: ResourceCategory;
  source_id?: string;
  file_format?: ResourceFormat;
  state?: string;
  district?: string;
  department?: string;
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
  health: () =>
    request<{ status: string; service: string; environment?: string; firebase_connected: boolean }>(
      '/health'
    ),

  listCategories: (activeOnly = true) =>
    request<ResourceCategoryItem[]>(`/categories?active_only=${activeOnly}`),

  listSources: (activeOnly = false) =>
    request<GovernmentSource[]>(`/sources?active_only=${activeOnly}`),

  listResources: (params: ResourceQueryParams = {}) =>
    request<PaginatedResponse<CatalogueResource>>(`/resources${toQueryString(params)}`),

  getFeaturedResources: (limit = 6) =>
    request<CatalogueResource[]>(`/resources/featured?limit=${limit}`),

  getRecentResources: (limit = 6) =>
    request<CatalogueResource[]>(`/resources/recent?limit=${limit}`),

  getResource: (id: string) => request<CatalogueResource>(`/resources/${id}`),

  getResourceUpdates: (id: string) =>
    request<ResourceUpdateRecord[]>(`/resources/${id}/updates`),

  search: (params: {
    q?: string;
    category?: ResourceCategory;
    state?: string;
    district?: string;
    department?: string;
    source_id?: string;
    format?: ResourceFormat;
    licence?: string;
    publication_year?: string;
    sort_by?: 'relevance' | 'newest' | 'title';
    page_size?: number;
    cursor?: string;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    });
    const qs = sp.toString();
    return request<SearchResponse>(`/search${qs ? `?${qs}` : ''}`);
  },

  getSuggestions: (q: string, limit = 8) =>
    request<string[]>(`/search/suggestions?q=${encodeURIComponent(q)}&limit=${limit}`),

  searchHistory: {
    list: (token?: string) => request<SearchHistoryItem[]>('/search/history', { token }),
    save: (
      payload: { search_query: string; category?: string; filters?: Record<string, unknown> },
      token?: string
    ) =>
      request<SearchHistoryItem>('/search/history', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    clear: (token?: string) =>
      request<{ cleared: number }>('/search/history', { method: 'DELETE', token }),
  },

  aiSearch: (query: string, limit = 20) =>
    request<AISearchResponse>('/ai/search', {
      method: 'POST',
      body: JSON.stringify({ query, limit }),
    }),

  toposheets: {
    list: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<ToposheetRecord>>(`/toposheets${qs ? `?${qs}` : ''}`);
    },
    search: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<ToposheetRecord>>(`/toposheets/search${qs ? `?${qs}` : ''}`);
    },
    get: (sheetId: string) => request<ToposheetRecord>(`/toposheets/${sheetId}`),
    coverage: () =>
      request<{
        total_published_sheets: number;
        sheets_with_footprints: number;
        feature_collection: Record<string, unknown>;
      }>('/toposheets/coverage'),
  },

  gisData: {
    list: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<GISDatasetRecord>>(`/gis-data${qs ? `?${qs}` : ''}`);
    },
    search: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<GISDatasetRecord>>(`/gis-data/search${qs ? `?${qs}` : ''}`);
    },
    get: (resourceId: string) => request<GISDatasetRecord>(`/gis-data/${resourceId}`),
    preview: (resourceId: string) =>
      request<{
        resource_id: string;
        file_format: string;
        bounding_box?: number[] | null;
        preview_geojson?: Record<string, unknown> | null;
        crs?: string | null;
      }>(`/gis-data/${resourceId}/preview`),
  },

  governmentDocuments: {
    list: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<GovernmentDocumentRecord>>(
        `/government-documents${qs ? `?${qs}` : ''}`
      );
    },
    get: (documentId: string) =>
      request<GovernmentDocumentRecord>(`/government-documents/${documentId}`),
    related: (documentId: string) =>
      request<GovernmentDocumentRecord[]>(`/government-documents/${documentId}/related`),
    categories: () =>
      request<{ id: string; name: string }[]>('/government-documents/categories'),
  },

  satelliteData: {
    list: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<SatelliteProductRecord>>(
        `/satellite-data${qs ? `?${qs}` : ''}`
      );
    },
    search: (params: Record<string, string | number | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<SatelliteProductRecord>>(
        `/satellite-data/search${qs ? `?${qs}` : ''}`
      );
    },
    get: (resourceId: string) =>
      request<SatelliteProductRecord>(`/satellite-data/${resourceId}`),
    categories: () =>
      request<{ id: string; name: string }[]>('/satellite-data/categories'),
  },

  maps: {
    list: (params: Record<string, string | number | boolean | undefined> = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
      const qs = sp.toString();
      return request<PaginatedResponse<MapGalleryRecord>>(`/maps${qs ? `?${qs}` : ''}`);
    },
    get: (mapId: string) => request<MapGalleryRecord>(`/maps/${mapId}`),
    requestExport: (
      mapId: string,
      payload: { export_format: string; page_size: string; orientation: string; dpi: number },
      token?: string
    ) =>
      request<MapExportRecord>(`/maps/${mapId}/export`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
  },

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

  users: {
    getMe: (token?: string) => request<UserProfile>('/users/me', { token }),
    updateMe: (
      payload: {
        full_name?: string;
        profile_image?: string;
        organization?: string;
        designation?: string;
      },
      token?: string
    ) =>
      request<UserProfile>('/users/me', {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
    listSavedResources: (token?: string) =>
      request<SavedResourceItem[]>('/users/me/saved-resources', { token }),
    saveResource: (resourceId: string, token?: string) =>
      request<SavedResourceItem>('/users/me/saved-resources', {
        method: 'POST',
        token,
        body: JSON.stringify({ resource_id: resourceId }),
      }),
    removeSavedResource: (resourceId: string, token?: string) =>
      request<void>(`/users/me/saved-resources/${resourceId}`, {
        method: 'DELETE',
        token,
      }),
  },

  downloads: {
    record: (
      payload: {
        resource_id: string;
        file_format: string;
        download_source: string;
        download_status: 'initiated' | 'completed' | 'failed';
      },
      token?: string
    ) =>
      request<DownloadRecordItem>('/downloads/record', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    history: (token?: string) => request<DownloadRecordItem[]>('/downloads/history', { token }),
  },

  admin: {
    getAnalytics: (token?: string) => request<AdminAnalyticsSummary>('/admin/analytics', { token }),
    listResources: (
      params: { q?: string; resource_status?: ResourceStatus; page?: number; page_size?: number } = {},
      token?: string
    ) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.resource_status) sp.set('resource_status', params.resource_status);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<CatalogueResource>>(`/admin/resources${qs ? `?${qs}` : ''}`, {
        token,
      });
    },
    getResource: (id: string, token?: string) =>
      request<CatalogueResource>(`/admin/resources/${id}`, { token }),
    verifyResource: (resourceId: string, token?: string) =>
      request<DownloadVerificationResult>(`/admin/resources/${resourceId}/verify`, {
        method: 'POST',
        token,
      }),
    manualVerifyResource: (
      resourceId: string,
      payload: { status: string; notes: string },
      token?: string
    ) =>
      request<CatalogueResource>(`/admin/resources/${resourceId}/verify-manual`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    publishResource: (resourceId: string, token?: string) =>
      request<CatalogueResource>(`/admin/resources/${resourceId}/publish`, {
        method: 'POST',
        token,
      }),
    unpublishResource: (resourceId: string, token?: string) =>
      request<CatalogueResource>(`/admin/resources/${resourceId}/unpublish`, {
        method: 'POST',
        token,
      }),
    archiveResource: (resourceId: string, token?: string) =>
      request<CatalogueResource>(`/admin/resources/${resourceId}/archive`, {
        method: 'POST',
        token,
      }),
    createResource: (payload: Record<string, unknown>, token?: string) =>
      request<CatalogueResource>('/admin/resources', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    updateResource: (resourceId: string, payload: Record<string, unknown>, token?: string) =>
      request<CatalogueResource>(`/admin/resources/${resourceId}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
    createSource: (payload: Record<string, unknown>, token?: string) =>
      request<GovernmentSource>('/admin/sources', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    listUsers: (token?: string) => request<UserProfile[]>('/admin/users', { token }),
    assignUserRole: (uid: string, role: 'public_user' | 'admin' | 'super_admin', token?: string) =>
      request<UserProfile>(`/admin/users/${uid}/role`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ role }),
      }),
    listAuditLogs: (token?: string) => request<RoleAuditLogItem[]>('/admin/audit-logs', { token }),
    toposheets: {
      list: (q?: string, token?: string) =>
        request<PaginatedResponse<ToposheetRecord>>(
          `/admin/toposheets${q ? `?q=${encodeURIComponent(q)}` : ''}`,
          { token }
        ),
      get: (sheetId: string, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<ToposheetRecord>('/admin/toposheets', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (sheetId: string, payload: Record<string, unknown>, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      verify: (sheetId: string, payload: { status: string; notes: string }, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}/verify`, {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      checkAvailability: (sheetId: string, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}/availability-check`, {
          method: 'POST',
          token,
        }),
      publish: (sheetId: string, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}/publish`, {
          method: 'POST',
          token,
        }),
      unpublish: (sheetId: string, token?: string) =>
        request<ToposheetRecord>(`/admin/toposheets/${sheetId}/unpublish`, {
          method: 'POST',
          token,
        }),
      importIndex: (file: File, dryRun = true, token?: string) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<ToposheetImportResult>(`/admin/toposheets/import?dry_run=${dryRun}`, {
          method: 'POST',
          token,
          body: fd,
        });
      },
    },
    gisData: {
      list: (q?: string, token?: string) =>
        request<PaginatedResponse<GISDatasetRecord>>(
          `/admin/gis-data${q ? `?q=${encodeURIComponent(q)}` : ''}`,
          { token }
        ),
      get: (id: string, token?: string) => request<GISDatasetRecord>(`/admin/gis-data/${id}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<GISDatasetRecord>('/admin/gis-data', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (id: string, payload: Record<string, unknown>, token?: string) =>
        request<GISDatasetRecord>(`/admin/gis-data/${id}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      validate: (id: string, token?: string) =>
        request<{ resource_id: string; valid: boolean; warnings: string[] }>(
          `/admin/gis-data/${id}/validate`,
          { method: 'POST', token }
        ),
      checkAvailability: (id: string, token?: string) =>
        request<GISDatasetRecord>(`/admin/gis-data/${id}/availability-check`, {
          method: 'POST',
          token,
        }),
      publish: (id: string, token?: string) =>
        request<GISDatasetRecord>(`/admin/gis-data/${id}/publish`, { method: 'POST', token }),
      unpublish: (id: string, token?: string) =>
        request<GISDatasetRecord>(`/admin/gis-data/${id}/unpublish`, { method: 'POST', token }),
      importMetadata: (file: File, dryRun = true, token?: string) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<GISImportResult>(`/admin/gis-data/import?dry_run=${dryRun}`, {
          method: 'POST',
          token,
          body: fd,
        });
      },
    },
    governmentDocuments: {
      list: (q?: string, token?: string) =>
        request<PaginatedResponse<GovernmentDocumentRecord>>(
          `/admin/government-documents${q ? `?q=${encodeURIComponent(q)}` : ''}`,
          { token }
        ),
      get: (id: string, token?: string) =>
        request<GovernmentDocumentRecord>(`/admin/government-documents/${id}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<GovernmentDocumentRecord>('/admin/government-documents', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (id: string, payload: Record<string, unknown>, token?: string) =>
        request<GovernmentDocumentRecord>(`/admin/government-documents/${id}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      verify: (id: string, payload: { status: string; notes: string }, token?: string) =>
        request<GovernmentDocumentRecord>(`/admin/government-documents/${id}/verify`, {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      process: (id: string, token?: string) =>
        request<{ ocr_status: string; text_extraction_status: string; message: string }>(
          `/admin/government-documents/${id}/process`,
          { method: 'POST', token }
        ),
      checkAvailability: (id: string, token?: string) =>
        request<GovernmentDocumentRecord>(
          `/admin/government-documents/${id}/availability-check`,
          { method: 'POST', token }
        ),
      publish: (id: string, token?: string) =>
        request<GovernmentDocumentRecord>(`/admin/government-documents/${id}/publish`, {
          method: 'POST',
          token,
        }),
      unpublish: (id: string, token?: string) =>
        request<GovernmentDocumentRecord>(`/admin/government-documents/${id}/unpublish`, {
          method: 'POST',
          token,
        }),
      importMetadata: (file: File, dryRun = true, token?: string) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<GovernmentDocumentImportResult>(
          `/admin/government-documents/import?dry_run=${dryRun}`,
          { method: 'POST', token, body: fd }
        );
      },
    },
    satelliteData: {
      list: (q?: string, token?: string) =>
        request<PaginatedResponse<SatelliteProductRecord>>(
          `/admin/satellite-data${q ? `?q=${encodeURIComponent(q)}` : ''}`,
          { token }
        ),
      get: (id: string, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<SatelliteProductRecord>('/admin/satellite-data', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (id: string, payload: Record<string, unknown>, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      verify: (id: string, payload: { status: string; notes: string }, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}/verify`, {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      checkAvailability: (id: string, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}/availability-check`, {
          method: 'POST',
          token,
        }),
      publish: (id: string, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}/publish`, {
          method: 'POST',
          token,
        }),
      unpublish: (id: string, token?: string) =>
        request<SatelliteProductRecord>(`/admin/satellite-data/${id}/unpublish`, {
          method: 'POST',
          token,
        }),
      importMetadata: (file: File, dryRun = true, token?: string) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<SatelliteImportResult>(`/admin/satellite-data/import?dry_run=${dryRun}`, {
          method: 'POST',
          token,
          body: fd,
        });
      },
    },
    maps: {
      list: (q?: string, token?: string) =>
        request<PaginatedResponse<MapGalleryRecord>>(
          `/admin/maps${q ? `?q=${encodeURIComponent(q)}` : ''}`,
          { token }
        ),
      get: (id: string, token?: string) => request<MapGalleryRecord>(`/admin/maps/${id}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<MapGalleryRecord>('/admin/maps', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (id: string, payload: Record<string, unknown>, token?: string) =>
        request<MapGalleryRecord>(`/admin/maps/${id}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      verify: (id: string, payload: { status: string; notes: string }, token?: string) =>
        request<MapGalleryRecord>(`/admin/maps/${id}/verify`, {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      publish: (id: string, token?: string) =>
        request<MapGalleryRecord>(`/admin/maps/${id}/publish`, { method: 'POST', token }),
      unpublish: (id: string, token?: string) =>
        request<MapGalleryRecord>(`/admin/maps/${id}/unpublish`, { method: 'POST', token }),
      saveLayout: (id: string, layout: MapLayoutConfig, token?: string) =>
        request<MapGalleryRecord>(`/admin/maps/${id}/layouts`, {
          method: 'POST',
          token,
          body: JSON.stringify(layout),
        }),
      listExports: (token?: string) => request<MapExportRecord[]>('/admin/maps/exports', { token }),
    },
    boundaries: {
      list: (params: { level?: string; state?: string; district?: string; status?: string; page?: number; page_size?: number } = {}, token?: string) => {
        const sp = new URLSearchParams();
        if (params.level) sp.set('level', params.level);
        if (params.state) sp.set('state', params.state);
        if (params.district) sp.set('district', params.district);
        if (params.status) sp.set('status', params.status);
        if (params.page) sp.set('page', String(params.page));
        if (params.page_size) sp.set('page_size', String(params.page_size));
        const qs = sp.toString();
        return request<PaginatedResponse<BoundarySummary>>(`/admin/administrative-boundaries${qs ? `?${qs}` : ''}`, { token });
      },
      get: (id: string, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}`, { token }),
      create: (payload: Record<string, unknown>, token?: string) =>
        request<BoundaryRecord>('/admin/administrative-boundaries', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
      update: (id: string, payload: Record<string, unknown>, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}`, {
          method: 'PUT',
          token,
          body: JSON.stringify(payload),
        }),
      validate: (id: string, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}/validate`, {
          method: 'POST',
          token,
        }),
      verify: (id: string, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}/verify`, {
          method: 'POST',
          token,
        }),
      publish: (id: string, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}/publish`, {
          method: 'POST',
          token,
        }),
      archive: (id: string, token?: string) =>
        request<BoundaryRecord>(`/admin/administrative-boundaries/${id}/archive`, {
          method: 'POST',
          token,
        }),
      importBatch: (payload: Record<string, unknown>, token?: string) =>
        request<BoundaryImportResult>('/admin/administrative-boundaries/import', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        }),
    },
  },

  indiaGis: {
    listStates: (pageSize = 50) =>
      request<PaginatedResponse<BoundarySummary>>(`/india-gis/states?page_size=${pageSize}`),
    listDistricts: (params: { state?: string; parent_id?: string; page_size?: number } = {}) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.parent_id) sp.set('parent_id', params.parent_id);
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/districts${qs ? `?${qs}` : ''}`);
    },
    listSubDistricts: (params: { state?: string; district?: string; parent_id?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.parent_id) sp.set('parent_id', params.parent_id);
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/sub-districts${qs ? `?${qs}` : ''}`);
    },
    listBlocks: (params: { state?: string; district?: string; parent_id?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.parent_id) sp.set('parent_id', params.parent_id);
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/blocks${qs ? `?${qs}` : ''}`);
    },
    listVillages: (params: { state?: string; district?: string; parent_id?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.parent_id) sp.set('parent_id', params.parent_id);
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/villages${qs ? `?${qs}` : ''}`);
    },
    listLocalBodies: (params: { state?: string; district?: string; parent_id?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.parent_id) sp.set('parent_id', params.parent_id);
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/local-bodies${qs ? `?${qs}` : ''}`);
    },
    search: (params: { q?: string; level?: string; state?: string; district?: string; pin_code?: string; page?: number; page_size?: number }) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.level) sp.set('level', params.level);
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.pin_code) sp.set('pin_code', params.pin_code);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<BoundarySummary>>(`/india-gis/search${qs ? `?${qs}` : ''}`);
    },
    getBoundary: (boundaryId: string) =>
      request<BoundaryRecord>(`/india-gis/boundaries/${boundaryId}`),
    getHierarchy: (boundaryId: string) =>
      request<BoundaryHierarchyResponse>(`/india-gis/hierarchy/${boundaryId}`),
    lookupCoordinates: (lat: number, lon: number) =>
      request<CoordinateLookupResponse>(`/india-gis/lookup?lat=${lat}&lon=${lon}`),
    listLayers: () => request<IndiaGisLayerCount[]>('/india-gis/layers'),
    listSources: () => request<GovernmentSource[]>('/india-gis/sources'),
    listAreaResources: (params: { state?: string; district?: string; q?: string; category?: string; page_size?: number }) => {
      const sp = new URLSearchParams();
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.q) sp.set('q', params.q);
      if (params.category) sp.set('category', params.category);
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<{ items: CatalogueResource[]; meta: { total_items: number } }>(`/india-gis/resources${qs ? `?${qs}` : ''}`);
    },
  },

  governmentDirectory: {
    listSources: (params: { q?: string; government_level?: string; state?: string; category?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.government_level) sp.set('government_level', params.government_level);
      if (params.state) sp.set('state', params.state);
      if (params.category) sp.set('category', params.category);
      const qs = sp.toString();
      return request<GovSourceRecord[]>(`/government-sources${qs ? `?${qs}` : ''}`);
    },
    getSource: (sourceId: string) => request<GovSourceRecord>(`/government-sources/${sourceId}`),
    getSourceResources: (sourceId: string) => request<CatalogueResource[]>(`/government-sources/${sourceId}/resources`),
    listDepartments: () => request<DepartmentRecord[]>('/government-departments'),
    listWebsites: () => request<WebsiteRecord[]>('/government-websites'),
    listMapServices: (sourceId?: string) =>
      request<MapServiceRecord[]>(`/government-map-services${sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : ''}`),
    listApis: (sourceId?: string) =>
      request<ApiConfigRecord[]>(`/government-apis${sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : ''}`),
  },

  adminConnectors: {
    getStats: (token?: string) => request<ConnectorDashboardStats>('/admin/government-connectors/stats', { token }),
    listDepartments: (token?: string) => request<DepartmentRecord[]>('/admin/government-departments', { token }),
    createDepartment: (payload: Record<string, unknown>, token?: string) =>
      request<DepartmentRecord>('/admin/government-departments', { method: 'POST', token, body: JSON.stringify(payload) }),
    updateDepartment: (id: string, payload: Record<string, unknown>, token?: string) =>
      request<DepartmentRecord>(`/admin/government-departments/${id}`, { method: 'PUT', token, body: JSON.stringify(payload) }),
    listWebsites: (token?: string) => request<WebsiteRecord[]>('/admin/government-websites', { token }),
    createWebsite: (payload: Record<string, unknown>, token?: string) =>
      request<WebsiteRecord>('/admin/government-websites', { method: 'POST', token, body: JSON.stringify(payload) }),
    verifyWebsite: (id: string, token?: string) =>
      request<WebsiteRecord>(`/admin/government-websites/${id}/verify`, { method: 'POST', token }),
    listSources: (token?: string) => request<GovSourceRecord[]>('/admin/government-sources', { token }),
    createSource: (payload: Record<string, unknown>, token?: string) =>
      request<GovSourceRecord>('/admin/government-sources', { method: 'POST', token, body: JSON.stringify(payload) }),
    verifySource: (id: string, token?: string) =>
      request<GovSourceRecord>(`/admin/government-sources/${id}/verify`, { method: 'POST', token }),
    publishSource: (id: string, token?: string) =>
      request<GovSourceRecord>(`/admin/government-sources/${id}/publish`, { method: 'POST', token }),
    listApis: (token?: string) => request<ApiConfigRecord[]>('/admin/government-api-configs', { token }),
    createApi: (payload: Record<string, unknown>, token?: string) =>
      request<ApiConfigRecord>('/admin/government-api-configs', { method: 'POST', token, body: JSON.stringify(payload) }),
    updateApi: (id: string, payload: Record<string, unknown>, token?: string) =>
      request<ApiConfigRecord>(`/admin/government-api-configs/${id}`, { method: 'PUT', token, body: JSON.stringify(payload) }),
    syncApi: (id: string, token?: string) =>
      request<SyncHistoryRecord>(`/admin/government-api-configs/${id}/sync`, { method: 'POST', token }),
    listMapServices: (token?: string) => request<MapServiceRecord[]>('/admin/government-map-services', { token }),
    createMapService: (payload: Record<string, unknown>, token?: string) =>
      request<MapServiceRecord>('/admin/government-map-services', { method: 'POST', token, body: JSON.stringify(payload) }),
    inspectMapService: (id: string, token?: string) =>
      request<MapServiceRecord>(`/admin/government-map-services/${id}/inspect`, { method: 'POST', token }),
    verifyMapService: (id: string, token?: string) =>
      request<MapServiceRecord>(`/admin/government-map-services/${id}/verify`, { method: 'POST', token }),
    createManualResource: (payload: Record<string, unknown>, token?: string) =>
      request<CatalogueResource>('/admin/government-resources', { method: 'POST', token, body: JSON.stringify(payload) }),
    uploadResourceFile: (resourceId: string, file: File, token?: string) => {
      const fd = new FormData();
      fd.append('file', file);
      return request<CatalogueResource>(`/admin/government-resources/${resourceId}/upload`, {
        method: 'POST',
        token,
        body: fd,
      });
    },
    listSyncHistory: (token?: string) => request<SyncHistoryRecord[]>('/admin/source-sync-history', { token }),
  },

  dataGovIn: {
    listDatasets: (params: { q?: string; category?: string; department?: string; state?: string; file_format?: string; publication_year?: string; page?: number; page_size?: number } = {}) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.category) sp.set('category', params.category);
      if (params.department) sp.set('department', params.department);
      if (params.state) sp.set('state', params.state);
      if (params.file_format) sp.set('file_format', params.file_format);
      if (params.publication_year) sp.set('publication_year', params.publication_year);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<DataGovInDatasetRecord>>(`/data-gov-in/datasets${qs ? `?${qs}` : ''}`);
    },
    getDataset: (id: string) => request<DataGovInDatasetRecord>(`/data-gov-in/datasets/${id}`),
    getPreview: (id: string) => request<DataGovInPreviewResponse>(`/data-gov-in/datasets/${id}/preview`),
    getVersions: (id: string) => request<DataGovInVersionRecord[]>(`/data-gov-in/datasets/${id}/versions`),
    listCategories: () => request<string[]>('/data-gov-in/categories'),
    listDepartments: () => request<string[]>('/data-gov-in/departments'),
  },

  adminDataGovIn: {
    getStats: (token?: string) => request<DataGovInDashboardStats>('/admin/data-gov-in/stats', { token }),
    listDatasets: (params: { q?: string; category?: string; page?: number; page_size?: number } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.category) sp.set('category', params.category);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<DataGovInDatasetRecord>>(`/admin/data-gov-in/datasets${qs ? `?${qs}` : ''}`, { token });
    },
    getDataset: (id: string, token?: string) => request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}`, { token }),
    createDataset: (payload: Record<string, unknown>, token?: string) =>
      request<DataGovInDatasetRecord>('/admin/data-gov-in/datasets', { method: 'POST', token, body: JSON.stringify(payload) }),
    updateDataset: (id: string, payload: Record<string, unknown>, token?: string) =>
      request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}`, { method: 'PUT', token, body: JSON.stringify(payload) }),
    uploadFile: (id: string, file: File, token?: string) => {
      const fd = new FormData();
      fd.append('file', file);
      return request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}/upload`, { method: 'POST', token, body: fd });
    },
    verifyDataset: (id: string, notes = 'Verified by administrator.', token?: string) =>
      request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}/verify?notes=${encodeURIComponent(notes)}`, { method: 'POST', token }),
    publishDataset: (id: string, token?: string) =>
      request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}/publish`, { method: 'POST', token }),
    archiveDataset: (id: string, token?: string) =>
      request<DataGovInDatasetRecord>(`/admin/data-gov-in/datasets/${id}/archive`, { method: 'POST', token }),
    bulkImport: (payload: { filename: string; rows: Record<string, unknown>[]; dry_run: boolean; submit_for_verification?: boolean }, token?: string) =>
      request<DataGovInBulkImportResult>('/admin/data-gov-in/bulk-import', { method: 'POST', token, body: JSON.stringify(payload) }),
    listImportHistory: (token?: string) => request<DataGovInBulkImportResult[]>('/admin/data-gov-in/import-history', { token }),
    listVersions: (id: string, token?: string) => request<DataGovInVersionRecord[]>(`/admin/data-gov-in/datasets/${id}/versions`, { token }),
  },
};
