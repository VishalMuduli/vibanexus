import { env } from './env';
import { getFirebaseAuth } from './firebase';
import type {
  AdminActivityLogItem,
  AdminAnalyticsSummary,
  AdminDashboardSummary,
  AdminGlobalSearchResponse,
  AdminNotificationItem,
  AdminPendingTasks,
  AdminSystemStatus,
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
  FileUploadLogRecord,
  FileValidationReport,
  ForestEnvDashboardStats,
  ForestEnvDatasetRecord,
  ForestEnvVersionRecord,
  GovSourceRecord,
  ResourceFileRecord,
  StorageSettingsConfig,
  StorageSummaryResponse,
  IndiaGisLayerCount,
  MapServiceRecord,
  SourceCategoryRecord,
  SourceUrlRecord,
  SourceVerificationRecord,
  SourceVersionRecord,
  SyncHistoryRecord,
  WebsiteRecord,
  GISDatasetRecord,
  GISImportResult,
  GISInspectionResult,
  GovernmentDocumentImportResult,
  GovernmentDocumentRecord,
  GovernmentSource,
  KycProfileRecord,
  MapExportRecord,
  PaymentTransactionRecord,
  PlanCode,
  SubscriptionPlanConfig,
  UserDashboardSummary,
  UserSubscriptionRecord,
  MapGalleryRecord,
  MapLayoutConfig,
  MapPreviewBundle,
  MapPreviewGlobalSettings,
  MapPreviewMetadata,
  MapPreviewStyle,
  PaginatedResponse,
  ResourceCategory,
  ResourceDuplicateReport,
  ResourceFormat,
  ResourceMetadataCompleteness,
  ResourceStatus,
  ResourceUpdateRecord,
  ResourceVersionItem,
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

  listSources: (_activeOnly = false): Promise<GovernmentSource[]> => Promise.resolve([]),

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

  forestEnvironment: {
    listCategories: () => request<{ key: string; label: string }[]>('/forest-environment/categories'),
    listStates: () => request<string[]>('/forest-environment/states'),
    listDistricts: (state?: string) =>
      request<string[]>(`/forest-environment/districts${state ? `?state=${encodeURIComponent(state)}` : ''}`),
    listDatasets: (params: { q?: string; environment_category?: string; state?: string; district?: string; forest_division?: string; reference_year?: string; file_format?: string; page?: number; page_size?: number } = {}) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.environment_category) sp.set('environment_category', params.environment_category);
      if (params.state) sp.set('state', params.state);
      if (params.district) sp.set('district', params.district);
      if (params.forest_division) sp.set('forest_division', params.forest_division);
      if (params.reference_year) sp.set('reference_year', params.reference_year);
      if (params.file_format) sp.set('file_format', params.file_format);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<ForestEnvDatasetRecord>>(`/forest-environment/datasets${qs ? `?${qs}` : ''}`);
    },
    getDataset: (id: string) => request<ForestEnvDatasetRecord>(`/forest-environment/datasets/${id}`),
    getPreview: (id: string) =>
      request<{ resource_id: string; format: string; preview_available: boolean; geojson: Record<string, unknown> | null; message: string }>(
        `/forest-environment/datasets/${id}/preview`
      ),
    getVersions: (id: string) => request<ForestEnvVersionRecord[]>(`/forest-environment/datasets/${id}/versions`),
  },

  adminForestEnvironment: {
    getStats: (token?: string) => request<ForestEnvDashboardStats>('/admin/forest-environment/stats', { token }),
    listDatasets: (params: { q?: string; environment_category?: string; state?: string; page?: number; page_size?: number } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.q) sp.set('q', params.q);
      if (params.environment_category) sp.set('environment_category', params.environment_category);
      if (params.state) sp.set('state', params.state);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<PaginatedResponse<ForestEnvDatasetRecord>>(`/admin/forest-environment/datasets${qs ? `?${qs}` : ''}`, { token });
    },
    getDataset: (id: string, token?: string) => request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}`, { token }),
    createDataset: (payload: Record<string, unknown>, token?: string) =>
      request<ForestEnvDatasetRecord>('/admin/forest-environment/datasets', { method: 'POST', token, body: JSON.stringify(payload) }),
    uploadFile: (id: string, file: File, token?: string) => {
      const fd = new FormData();
      fd.append('file', file);
      return request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}/upload`, { method: 'POST', token, body: fd });
    },
    validateDataset: (id: string, token?: string) =>
      request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}/validate`, { method: 'POST', token }),
    verifyDataset: (id: string, token?: string) =>
      request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}/verify`, { method: 'POST', token }),
    publishDataset: (id: string, token?: string) =>
      request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}/publish`, { method: 'POST', token }),
    archiveDataset: (id: string, token?: string) =>
      request<ForestEnvDatasetRecord>(`/admin/forest-environment/datasets/${id}/archive`, { method: 'POST', token }),
    listVersions: (id: string, token?: string) =>
      request<ForestEnvVersionRecord[]>(`/admin/forest-environment/datasets/${id}/versions`, { token }),
  },

  mapPreview: {
    getSettings: () => request<MapPreviewGlobalSettings>('/map-preview/settings'),
    getBundle: (resourceId: string) => request<MapPreviewBundle>(`/map-preview/${resourceId}`),
    getMetadata: (resourceId: string) => request<MapPreviewMetadata>(`/map-preview/${resourceId}/metadata`),
  },

  adminMapPreview: {
    getSettings: (token?: string) => request<MapPreviewGlobalSettings>('/admin/map-preview/settings', { token }),
    updateSettings: (payload: MapPreviewGlobalSettings, token?: string) =>
      request<MapPreviewGlobalSettings>('/admin/map-preview/settings', {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      }),
    updateResourceStyle: (resourceId: string, style: MapPreviewStyle, token?: string) =>
      request<MapPreviewMetadata>(`/admin/map-preview/${resourceId}/settings`, {
        method: 'PUT',
        token,
        body: JSON.stringify(style),
      }),
    clearCache: (resourceId: string, token?: string) =>
      request<{ resource_id: string; status: string }>(`/admin/map-preview/${resourceId}/cache`, {
        method: 'DELETE',
        token,
      }),
  },

  adminDashboard: {
    getSummary: (token?: string) => request<AdminDashboardSummary>('/admin/dashboard/summary', { token }),
    getPendingTasks: (token?: string) => request<AdminPendingTasks>('/admin/dashboard/pending-tasks', { token }),
    getNotifications: (token?: string) => request<AdminNotificationItem[]>('/admin/dashboard/notifications', { token }),
    markNotificationRead: (id: string, token?: string) =>
      request<{ notification_id: string; read: boolean }>(`/admin/dashboard/notifications/${id}/read`, {
        method: 'POST',
        token,
      }),
    getSystemStatus: (token?: string) => request<AdminSystemStatus>('/admin/dashboard/system-status', { token }),
    getActivityLogs: (limit = 30, token?: string) =>
      request<AdminActivityLogItem[]>(`/admin/activity-logs?limit=${limit}`, { token }),
    search: (q: string, token?: string) =>
      request<AdminGlobalSearchResponse>(`/admin/search?q=${encodeURIComponent(q)}`, { token }),
  },

  adminGovSources: {
    getSource: (sourceId: string, token?: string) =>
      request<GovSourceRecord>(`/admin/government-sources/${sourceId}`, { token }),
    updateSource: (sourceId: string, payload: Record<string, unknown>, token?: string) =>
      request<GovSourceRecord>(`/admin/government-sources/${sourceId}`, {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      }),
    patchStatus: (sourceId: string, payload: { status: string; reason?: string }, token?: string) =>
      request<GovSourceRecord>(`/admin/government-sources/${sourceId}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
    reviewSource: (
      sourceId: string,
      payload: { decision: string; evidence_notes: string; rejection_reason?: string },
      token?: string
    ) =>
      request<GovSourceRecord>(`/admin/government-sources/${sourceId}/review`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    requestReverification: (sourceId: string, notes = 'Re-verification requested.', token?: string) =>
      request<GovSourceRecord>(
        `/admin/government-sources/${sourceId}/request-reverification?notes=${encodeURIComponent(notes)}`,
        { method: 'POST', token }
      ),
    listUrls: (sourceId: string, token?: string) =>
      request<SourceUrlRecord[]>(`/admin/government-sources/${sourceId}/urls`, { token }),
    addUrl: (sourceId: string, payload: Record<string, unknown>, token?: string) =>
      request<SourceUrlRecord>(`/admin/government-sources/${sourceId}/urls`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    deleteUrl: (sourceId: string, urlId: string, token?: string) =>
      request<{ url_id: string; status: string }>(`/admin/government-sources/${sourceId}/urls/${urlId}`, {
        method: 'DELETE',
        token,
      }),
    listResources: (sourceId: string, token?: string) =>
      request<CatalogueResource[]>(`/admin/government-sources/${sourceId}/resources`, { token }),
    listVerifications: (sourceId?: string, token?: string) =>
      request<SourceVerificationRecord[]>(
        `/admin/government-sources/verification${sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : ''}`,
        { token }
      ),
    listCategories: (token?: string) => request<SourceCategoryRecord[]>('/admin/source-categories', { token }),
    createCategory: (payload: { name: string; description?: string; is_active?: boolean }, token?: string) =>
      request<SourceCategoryRecord>('/admin/source-categories', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    deleteCategory: (categoryId: string, token?: string) =>
      request<{ category_id: string; status: string }>(`/admin/source-categories/${categoryId}`, {
        method: 'DELETE',
        token,
      }),
    listVersions: (sourceId?: string, token?: string) =>
      request<SourceVersionRecord[]>(
        `/admin/source-versions${sourceId ? `?target_id=${encodeURIComponent(sourceId)}` : ''}`,
        { token }
      ),
  },

  adminResourcesExt: {
    getCompleteness: (resourceId: string, token?: string) =>
      request<ResourceMetadataCompleteness>(`/admin/resources/${resourceId}/metadata-completeness`, { token }),
    getMetadataHistory: (resourceId: string, token?: string) =>
      request<ResourceUpdateRecord[]>(`/admin/resources/${resourceId}/metadata-history`, { token }),
    getDuplicates: (resourceId: string, token?: string) =>
      request<ResourceDuplicateReport>(`/admin/resources/${resourceId}/duplicates`, { token }),
    listVersions: (resourceId: string, token?: string) =>
      request<ResourceVersionItem[]>(`/admin/resources/${resourceId}/versions`, { token }),
    createVersion: (
      resourceId: string,
      payload: { version_number: string; change_summary: string; file_reference?: string },
      token?: string
    ) => {
      const sp = new URLSearchParams({
        version_number: payload.version_number,
        change_summary: payload.change_summary,
      });
      if (payload.file_reference) sp.set('file_reference', payload.file_reference);
      return request<ResourceVersionItem>(`/admin/resources/${resourceId}/versions?${sp.toString()}`, {
        method: 'POST',
        token,
      });
    },
    rejectResource: (resourceId: string, reason: string, token?: string) =>
      request<CatalogueResource>(
        `/admin/resources/${resourceId}/reject?reason=${encodeURIComponent(reason)}`,
        { method: 'POST', token }
      ),
  },

  razorpay: {
    createOrder: (
      payload: { amount: number; currency?: string; receipt?: string; plan_code?: PlanCode; payment_method?: string },
      token?: string
    ) =>
      request<{
        order_id: string;
        amount: number;
        currency: string;
        receipt?: string;
        internal_order_id?: string;
      }>('/create-order', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    verifyPayment: (
      payload: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        internal_order_id?: string;
      },
      token?: string
    ) =>
      request<{
        verified: boolean;
        status: string;
        razorpay_order_id: string;
        razorpay_payment_id: string;
        payment?: PaymentTransactionRecord;
        subscription?: UserSubscriptionRecord;
      }>('/verify-payment', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
  },

  subscriptions: {
    listPlans: () => request<SubscriptionPlanConfig[]>('/subscriptions/plans'),
    getDashboard: (token?: string) => request<UserDashboardSummary>('/subscriptions/dashboard', { token }),
    activateFreeTrial: (token?: string) =>
      request<UserSubscriptionRecord>('/subscriptions/free-trial', { method: 'POST', token }),
    createOrder: (payload: { plan_code: PlanCode; payment_method: string }, token?: string) =>
      request<{ order_id: string; amount_inr: number; plan_code: string }>('/subscriptions/orders', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    verifyPayment: (
      payload: { order_id: string; transaction_id: string; payment_status: string },
      token?: string
    ) =>
      request<{ payment: PaymentTransactionRecord; subscription: UserSubscriptionRecord }>(
        '/subscriptions/verify-payment',
        { method: 'POST', token, body: JSON.stringify(payload) }
      ),
    getReceipt: (transactionId: string, token?: string) =>
      request<Record<string, unknown>>(`/subscriptions/payments/${encodeURIComponent(transactionId)}/receipt`, { token }),
  },

  kyc: {
    sendOtp: (mobileNumber: string, token?: string) =>
      request<{ mobile_number: string; otp_sent: boolean; dev_otp?: string | null }>(
        `/kyc/send-otp?mobile_number=${encodeURIComponent(mobileNumber)}`,
        { method: 'POST', token }
      ),
    verifyOtp: (otp: string, token?: string) =>
      request<{ mobile_verified: boolean }>(`/kyc/verify-otp?otp=${encodeURIComponent(otp)}`, {
        method: 'POST',
        token,
      }),
    sendEmailOtp: (email: string, token?: string) =>
      request<{ email: string; otp_sent: boolean; dev_otp?: string | null }>(
        `/kyc/send-email-otp?email=${encodeURIComponent(email)}`,
        { method: 'POST', token }
      ),
    verifyEmailOtp: (otp: string, token?: string) =>
      request<{ email_verified: boolean }>(`/kyc/verify-email-otp?otp=${encodeURIComponent(otp)}`, {
        method: 'POST',
        token,
      }),
    getMe: (token?: string) => request<KycProfileRecord | null>('/kyc/me', { token }),
    submit: (payload: Record<string, unknown>, token?: string) =>
      request<KycProfileRecord>('/kyc/submit', { method: 'POST', token, body: JSON.stringify(payload) }),
    uploadDocument: (docType: string, file: File, token?: string) => {
      const fd = new FormData();
      fd.append('file', file);
      return request<KycProfileRecord>(`/kyc/upload/${docType}`, { method: 'POST', token, body: fd });
    },
  },

  adminKycAndSubs: {
    listKyc: (statusFilter?: string, token?: string) =>
      request<KycProfileRecord[]>(
        `/admin/kyc${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`,
        { token }
      ),
    getKycDocs: (userId: string, token?: string) =>
      request<Array<{ doc_type: string; filename: string; size_bytes: number; uploaded_at: string }>>(
        `/admin/kyc/${userId}/documents`,
        { token }
      ),
    reviewKyc: (userId: string, payload: { decision: string; remarks?: string }, token?: string) =>
      request<KycProfileRecord>(`/admin/kyc/${userId}/review`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    listSubscriptions: (q?: string, token?: string) =>
      request<Array<Record<string, unknown>>>(
        `/admin/subscriptions${q ? `?q=${encodeURIComponent(q)}` : ''}`,
        { token }
      ),
    listCustomers: (q?: string, token?: string) =>
      request<Array<Record<string, unknown>>>(
        `/admin/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`,
        { token }
      ),
    listPayments: (q?: string, token?: string) =>
      request<Array<Record<string, unknown>>>(
        `/admin/payments${q ? `?q=${encodeURIComponent(q)}` : ''}`,
        { token }
      ),
    getUserDownloads: (userId: string, token?: string) =>
      request<Array<Record<string, unknown>>>(`/admin/users/${encodeURIComponent(userId)}/downloads`, { token }),
    manageUserSubscription: (
      userId: string,
      params: { action: 'activate' | 'suspend'; plan_code?: PlanCode; reason?: string },
      token?: string
    ) => {
      const sp = new URLSearchParams({ action: params.action });
      if (params.plan_code) sp.set('plan_code', params.plan_code);
      if (params.reason) sp.set('reason', params.reason);
      return request<UserSubscriptionRecord>(`/admin/subscriptions/${userId}/manage?${sp.toString()}`, {
        method: 'POST',
        token,
      });
    },
    updatePlan: (planCode: PlanCode, payload: SubscriptionPlanConfig, token?: string) =>
      request<SubscriptionPlanConfig>(`/admin/subscriptions/plans/${planCode}`, {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      }),
  },

  adminFiles: {
    upload: async (
      resourceId?: string,
      file?: File,
      isPrimary = true,
      crs?: string,
      token?: string,
      relativePath?: string,
      signal?: AbortSignal,
      onProgress?: (percent: number) => void
    ): Promise<{ file: ResourceFileRecord; validation_report: FileValidationReport }> => {
      if (!file) {
        throw new ApiClientError('No file provided for upload.', 'BAD_REQUEST', 400);
      }

      const isDirectBackend = /^https?:\/\//i.test(env.apiBaseUrl);
      const CHUNK_SIZE = 3.5 * 1024 * 1024; // 3.5 MB chunks only when going through relative Vercel proxy

      // Direct upload to FastAPI (single request via XHR with real byte-level progress)
      if (isDirectBackend || file.size <= CHUNK_SIZE) {
        const fd = new FormData();
        if (resourceId) fd.append('resource_id', resourceId);
        fd.append('is_primary', String(isPrimary));
        if (crs) fd.append('crs', crs);
        if (relativePath) fd.append('relative_path', relativePath);
        fd.append('file', file);

        const resolvedToken = token ?? (await getFirebaseAuth()?.currentUser?.getIdToken().catch(() => undefined));
        return await new Promise<{ file: ResourceFileRecord; validation_report: FileValidationReport }>(
          (resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.timeout = 0;
            xhr.open('POST', `${env.apiBaseUrl}/admin/files/upload`);
            if (resolvedToken) {
              xhr.setRequestHeader('Authorization', `Bearer ${resolvedToken}`);
            }
            if (signal) {
              if (signal.aborted) {
                xhr.abort();
                reject(new DOMException('Aborted', 'AbortError'));
                return;
              }
              signal.addEventListener('abort', () => xhr.abort(), { once: true });
            }
            xhr.upload.onprogress = (ev) => {
              if (ev.lengthComputable && ev.total > 0) {
                onProgress?.(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
              }
            };
            xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
            xhr.ontimeout = () => reject(new ApiClientError('Upload timed out.', 'TIMEOUT', 408));
            xhr.onerror = () => reject(new ApiClientError('Network or CORS error during file upload.', 'NETWORK_ERROR', 0));
            xhr.onload = () => {
              try {
                const json = JSON.parse(xhr.responseText || '{}');
                if (xhr.status >= 200 && xhr.status < 300) {
                  onProgress?.(100);
                  resolve(json as { file: ResourceFileRecord; validation_report: FileValidationReport });
                } else {
                  const errObj = json?.error || json;
                  reject(
                    new ApiClientError(
                      errObj?.message || errObj?.detail || `Request failed with status ${xhr.status}`,
                      errObj?.code || 'HTTP_ERROR',
                      xhr.status
                    )
                  );
                }
              } catch {
                reject(new ApiClientError(`Request failed with status ${xhr.status}`, 'HTTP_ERROR', xhr.status));
              }
            };
            xhr.send(fd);
          }
        );
      }

      // Parallel 3.5 MB chunked upload when proxied through Vercel serverless routes
      const uploadId = `upl_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      let completedChunks = 0;
      let finalResult: { completed: boolean; file?: ResourceFileRecord; validation_report?: FileValidationReport } | null = null;

      let nextIdx = 0;
      const workerCount = Math.min(4, totalChunks);
      const runWorker = async () => {
        while (nextIdx < totalChunks) {
          const idx = nextIdx++;
          const start = idx * CHUNK_SIZE;
          const end = Math.min(file.size, start + CHUNK_SIZE);
          const slice = file.slice(start, end, file.type || 'application/octet-stream');
          const fd = new FormData();
          fd.append('upload_id', uploadId);
          fd.append('chunk_index', String(idx));
          fd.append('total_chunks', String(totalChunks));
          fd.append('filename', file.name);
          if (resourceId) fd.append('resource_id', resourceId);
          fd.append('is_primary', String(isPrimary));
          if (crs) fd.append('crs', crs);
          if (relativePath) fd.append('relative_path', relativePath);
          fd.append('chunk', slice, file.name);

          const attemptChunk = async () => {
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                return await request<{
                  completed: boolean;
                  file?: ResourceFileRecord;
                  validation_report?: FileValidationReport;
                }>('/admin/files/upload-chunk', {
                  method: 'POST',
                  token,
                  body: fd,
                  signal,
                });
              } catch (err) {
                const isAbort = err instanceof DOMException && err.name === 'AbortError';
                const isClientErr = err instanceof ApiClientError && err.status >= 400 && err.status < 500;
                if (isAbort || isClientErr || attempt === 2) throw err;
                await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
              }
            }
            throw new ApiClientError('Chunk upload failed after retries.', 'RETRY_EXHAUSTED', 500);
          };
          const res = await attemptChunk();
          completedChunks += 1;
          onProgress?.(Math.round((completedChunks / totalChunks) * 100));
          if (res.completed && res.file && res.validation_report) {
            finalResult = res;
          }
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

      if (!finalResult || !(finalResult as { file?: ResourceFileRecord }).file) {
        throw new ApiClientError('Chunked upload did not return a completed file record.', 'UPLOAD_INCOMPLETE', 500);
      }
      const done = finalResult as { file: ResourceFileRecord; validation_report: FileValidationReport };
      return {
        file: done.file,
        validation_report: done.validation_report,
      };
    },
    replace: (fileId: string, file: File, crs?: string, token?: string) => {
      const fd = new FormData();
      if (crs) fd.append('crs', crs);
      fd.append('file', file);
      return request<{ file: ResourceFileRecord; validation_report: FileValidationReport }>(
        `/admin/files/${encodeURIComponent(fileId)}/replace`,
        { method: 'POST', token, body: fd }
      );
    },
    delete: (fileId: string, token?: string) =>
      request<{ deleted: boolean; file_id: string }>(`/admin/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        token,
      }),
    linkResource: (fileId: string, resourceId: string, token?: string) =>
      request<ResourceFileRecord>(
        `/admin/files/${encodeURIComponent(fileId)}/link-resource?resource_id=${encodeURIComponent(resourceId)}`,
        { method: 'POST', token }
      ),
    list: (params: { resource_id?: string; format?: string; status?: string } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.resource_id) sp.set('resource_id', params.resource_id);
      if (params.format) sp.set('format', params.format);
      if (params.status) sp.set('status', params.status);
      const qs = sp.toString();
      return request<ResourceFileRecord[]>(`/admin/files${qs ? `?${qs}` : ''}`, { token });
    },
    get: (fileId: string, token?: string) => request<ResourceFileRecord>(`/admin/files/${fileId}`, { token }),
    update: (fileId: string, payload: Record<string, unknown>, token?: string) =>
      request<ResourceFileRecord>(`/admin/files/${fileId}`, {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      }),
    getReport: (fileId: string, token?: string) =>
      request<FileValidationReport | null>(`/admin/files/${fileId}/validation-report`, { token }),
    verify: (fileId: string, decision: 'verified' | 'rejected', reason?: string, token?: string) => {
      const sp = new URLSearchParams({ decision });
      if (reason) sp.set('reason', reason);
      return request<ResourceFileRecord>(`/admin/files/${fileId}/verify?${sp.toString()}`, {
        method: 'POST',
        token,
      });
    },
    archive: (fileId: string, token?: string) =>
      request<ResourceFileRecord>(`/admin/files/${fileId}/archive`, { method: 'POST', token }),
    restore: (fileId: string, token?: string) =>
      request<ResourceFileRecord>(`/admin/files/${fileId}/restore`, { method: 'POST', token }),
    listVersions: (fileId: string, token?: string) =>
      request<Array<Record<string, unknown>>>(`/admin/files/${fileId}/versions`, { token }),
    getStorageSummary: (token?: string) => request<StorageSummaryResponse>('/admin/files/storage/summary', { token }),
    getStorageSettings: (token?: string) => request<StorageSettingsConfig>('/admin/files/storage/settings', { token }),
    updateStorageSettings: (payload: StorageSettingsConfig, token?: string) =>
      request<StorageSettingsConfig>('/admin/files/storage/settings', {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      }),
    listHistory: (token?: string) => request<FileUploadLogRecord[]>('/admin/files/history', { token }),
  },
  downloadVerification: {
    listPublicFiles: (resourceId: string) =>
      request<PublicDownloadableFileItem[]>(`/downloads/resource/${encodeURIComponent(resourceId)}/files`),
    requestDownload: (
      payload: { resource_id: string; file_id?: string; anonymous_session_id?: string },
      token?: string
    ) =>
      request<DownloadAuthorizeResponse>('/downloads/request', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    getOverview: (token?: string) =>
      request<DownloadOverviewStats>('/admin/download-verification/overview', { token }),
    listRequests: (
      params: { status?: string; q?: string; page?: number; page_size?: number },
      token?: string
    ) => {
      const sp = new URLSearchParams();
      if (params.status) sp.set('status', params.status);
      if (params.q) sp.set('q', params.q);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<{ items: DownloadRequestRecord[]; total: number; page: number; page_size: number }>(
        `/admin/download-verification/requests${qs ? `?${qs}` : ''}`,
        { token }
      );
    },
    getRequestDetail: (downloadId: string, token?: string) =>
      request<{
        request: DownloadRequestRecord;
        logs: DownloadLogRecord[];
        file_check: FileAvailabilityCheckRecord | null;
      }>(`/admin/download-verification/requests/${encodeURIComponent(downloadId)}`, { token }),
    reviewRequest: (
      downloadId: string,
      payload: { notes?: string; disable_resource_downloads?: boolean },
      token?: string
    ) =>
      request<DownloadRequestRecord>(
        `/admin/download-verification/requests/${encodeURIComponent(downloadId)}/review`,
        { method: 'POST', token, body: JSON.stringify(payload) }
      ),
    listLogs: (params: { outcome?: string; page?: number; page_size?: number }, token?: string) => {
      const sp = new URLSearchParams();
      if (params.outcome) sp.set('outcome', params.outcome);
      if (params.page) sp.set('page', String(params.page));
      if (params.page_size) sp.set('page_size', String(params.page_size));
      const qs = sp.toString();
      return request<{ items: DownloadLogRecord[]; total: number; page: number; page_size: number }>(
        `/admin/download-verification/logs${qs ? `?${qs}` : ''}`,
        { token }
      );
    },
    listFiles: (token?: string) =>
      request<ResourceFileRecord[]>('/admin/download-verification/files', { token }),
    verifyFile: (fileId: string, payload?: { notes?: string; mark_for_review?: boolean }, token?: string) =>
      request<FileAvailabilityCheckRecord>(
        `/admin/download-verification/files/${encodeURIComponent(fileId)}/verify`,
        { method: 'POST', token, body: JSON.stringify(payload || {}) }
      ),
    retryFile: (fileId: string, token?: string) =>
      request<FileAvailabilityCheckRecord>(
        `/admin/download-verification/files/${encodeURIComponent(fileId)}/retry`,
        { method: 'POST', token }
      ),
    getSettings: (token?: string) =>
      request<DownloadSettingsConfig>('/admin/download-verification/settings', { token }),
    updateSettings: (payload: DownloadSettingsConfig, token?: string) =>
      request<DownloadSettingsConfig>('/admin/download-verification/settings', {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
  },
  analyticsSuite: {
    getOverview: (
      params: { preset?: string; start_date?: string; end_date?: string; category?: string; file_format?: string } = {},
      token?: string
    ) => {
      const sp = new URLSearchParams();
      if (params.preset) sp.set('preset', params.preset);
      if (params.start_date) sp.set('start_date', params.start_date);
      if (params.end_date) sp.set('end_date', params.end_date);
      if (params.category) sp.set('category', params.category);
      if (params.file_format) sp.set('file_format', params.file_format);
      const qs = sp.toString();
      return request<AnalyticsOverviewResponse>(`/admin/analytics/overview${qs ? `?${qs}` : ''}`, { token });
    },
    getTrends: (params: { preset?: string; start_date?: string; end_date?: string } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.preset) sp.set('preset', params.preset);
      if (params.start_date) sp.set('start_date', params.start_date);
      if (params.end_date) sp.set('end_date', params.end_date);
      const qs = sp.toString();
      return request<{
        reporting_period: string;
        timezone: string;
        daily_downloads: Array<{
          date: string;
          requests: number;
          authorized: number;
          completed: number;
          failed: number;
          denied: number;
        }>;
      }>(`/admin/analytics/trends${qs ? `?${qs}` : ''}`, { token });
    },
    getResources: (params: { category?: string; file_format?: string } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.category) sp.set('category', params.category);
      if (params.file_format) sp.set('file_format', params.file_format);
      const qs = sp.toString();
      return request<Record<string, unknown>>(`/admin/analytics/resources${qs ? `?${qs}` : ''}`, { token });
    },
    getDownloads: (params: { preset?: string; start_date?: string; end_date?: string } = {}, token?: string) => {
      const sp = new URLSearchParams();
      if (params.preset) sp.set('preset', params.preset);
      if (params.start_date) sp.set('start_date', params.start_date);
      if (params.end_date) sp.set('end_date', params.end_date);
      const qs = sp.toString();
      return request<Record<string, unknown>>(`/admin/analytics/downloads${qs ? `?${qs}` : ''}`, { token });
    },
    getSection: (
      section:
        | 'government-sources'
        | 'users'
        | 'storage'
        | 'gis'
        | 'toposheets'
        | 'satellite-data'
        | 'documents'
        | 'ai'
        | 'updates'
        | 'activity',
      token?: string
    ) => request<Record<string, unknown>>(`/admin/analytics/${section}`, { token }),
    listReports: (token?: string) => request<AnalyticsReportRecord[]>('/admin/analytics/reports', { token }),
    generateReport: (
      payload: {
        report_name: string;
        report_type: string;
        file_format: 'csv' | 'xlsx' | 'pdf';
        preset: string;
        start_date?: string;
        end_date?: string;
      },
      token?: string
    ) =>
      request<AnalyticsReportRecord>('/admin/analytics/reports/generate', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    getReportDownloadUrl: (reportId: string) =>
      `${env.apiBaseUrl}/admin/analytics/reports/${encodeURIComponent(reportId)}/download`,
    getSettings: (token?: string) =>
      request<AnalyticsSettingsConfig>('/admin/analytics/settings', { token }),
    updateSettings: (payload: AnalyticsSettingsConfig, token?: string) =>
      request<AnalyticsSettingsConfig>('/admin/analytics/settings', {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
  },
  resourceUpdates: {
    getPublicPublishedVersion: (resourceId: string) =>
      request<{
        resource_id: string;
        current_version: string;
        published_at: string;
        version_description?: string | null;
        file_formats: string[];
      }>(`/resources/${encodeURIComponent(resourceId)}/published-version`),
    list: (
      params: { approval_status?: string; verification_status?: string; resource_id?: string; q?: string; page?: number } = {},
      token?: string
    ) => {
      const sp = new URLSearchParams();
      if (params.approval_status) sp.set('approval_status', params.approval_status);
      if (params.verification_status) sp.set('verification_status', params.verification_status);
      if (params.resource_id) sp.set('resource_id', params.resource_id);
      if (params.q) sp.set('q', params.q);
      if (params.page) sp.set('page', String(params.page));
      const qs = sp.toString();
      return request<{ items: ResourceUpdateRecordItem[]; total: number; page: number; page_size: number }>(
        `/admin/resource-updates${qs ? `?${qs}` : ''}`,
        { token }
      );
    },
    create: (
      payload: {
        resource_id: string;
        update_type: string;
        new_version: string;
        update_description: string;
        update_reason?: string;
        updated_metadata?: Record<string, unknown>;
        associated_file_ids?: string[];
        internal_remarks?: string;
      },
      token?: string
    ) =>
      request<ResourceUpdateRecordItem>('/admin/resource-updates', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    get: (updateId: string, token?: string) =>
      request<ResourceUpdateRecordItem>(`/admin/resource-updates/${encodeURIComponent(updateId)}`, { token }),
    verify: (updateId: string, token?: string) =>
      request<ResourceUpdateRecordItem>(`/admin/resource-updates/${encodeURIComponent(updateId)}/verify`, {
        method: 'POST',
        token,
      }),
    approve: (updateId: string, payload: { notes?: string; publish_immediately?: boolean } = {}, token?: string) =>
      request<ResourceUpdateRecordItem>(`/admin/resource-updates/${encodeURIComponent(updateId)}/approve`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    reject: (updateId: string, notes: string, token?: string) =>
      request<ResourceUpdateRecordItem>(`/admin/resource-updates/${encodeURIComponent(updateId)}/reject`, {
        method: 'POST',
        token,
        body: JSON.stringify({ notes }),
      }),
    requestCorrection: (updateId: string, notes: string, token?: string) =>
      request<ResourceUpdateRecordItem>(
        `/admin/resource-updates/${encodeURIComponent(updateId)}/request-correction`,
        { method: 'POST', token, body: JSON.stringify({ notes }) }
      ),
    listVersions: (resourceId?: string, token?: string) =>
      request<TrackedResourceVersionItem[]>(
        resourceId
          ? `/admin/resources/${encodeURIComponent(resourceId)}/versions`
          : '/admin/resource-updates/versions',
        { token }
      ),
    restoreVersion: (resourceId: string, versionId: string, token?: string) =>
      request<TrackedResourceVersionItem>(
        `/admin/resources/${encodeURIComponent(resourceId)}/versions/${encodeURIComponent(versionId)}/restore`,
        { method: 'POST', token }
      ),
    listNotifications: (token?: string) =>
      request<Array<{ notification_id: string; event_type: string; update_id: string; resource_id: string; title: string; message: string; created_at: string }>>(
        '/admin/resource-updates/notifications',
        { token }
      ),
    getSettings: (token?: string) =>
      request<ResourceUpdateSettingsConfig>('/admin/resource-updates/settings', { token }),
    updateSettings: (payload: ResourceUpdateSettingsConfig, token?: string) =>
      request<ResourceUpdateSettingsConfig>('/admin/resource-updates/settings', {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
  },
  publicDiscovery: {
    listCategories: () =>
      request<Array<{ slug: string; name: string; resource_count: number }>>('/public/categories'),
    getCategory: (slug: string) =>
      request<{ slug: string; name: string; resource_count: number; formats: string[]; resources: CatalogueResource[] }>(
        `/public/categories/${encodeURIComponent(slug)}`
      ),
    listFormats: () =>
      request<Array<{ slug: string; name: string; resource_count: number }>>('/public/formats'),
    getFormat: (slug: string) =>
      request<{ slug: string; name: string; resource_count: number; resources: CatalogueResource[] }>(
        `/public/formats/${encodeURIComponent(slug)}`
      ),
    getRelated: (resourceId: string) =>
      request<Array<CatalogueResource & { relation_reasons?: string[] }>>(
        `/public/resources/${encodeURIComponent(resourceId)}/related`
      ),
    getResourceSeo: (resourceId: string) =>
      request<ResourceSeoRecordItem>(`/public/resources/${encodeURIComponent(resourceId)}/seo`),
  },
  adminSeo: {
    getOverview: (token?: string) => request<Record<string, unknown>>('/admin/seo/overview', { token }),
    listResources: (token?: string) =>
      request<Array<{ resource_id: string; title: string; resource_status: string; seo: ResourceSeoRecordItem }>>(
        '/admin/seo/resources',
        { token }
      ),
    getResourceSeo: (resourceId: string, token?: string) =>
      request<ResourceSeoRecordItem>(`/admin/seo/resources/${encodeURIComponent(resourceId)}`, { token }),
    updateResourceSeo: (resourceId: string, payload: Partial<ResourceSeoRecordItem>, token?: string) =>
      request<ResourceSeoRecordItem>(`/admin/seo/resources/${encodeURIComponent(resourceId)}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
    suggestResourceSeo: (resourceId: string, token?: string) =>
      request<ResourceSeoRecordItem>(`/admin/seo/resources/${encodeURIComponent(resourceId)}/suggest`, {
        method: 'POST',
        token,
      }),
    resetResourceSeo: (resourceId: string, token?: string) =>
      request<ResourceSeoRecordItem>(`/admin/seo/resources/${encodeURIComponent(resourceId)}/reset`, {
        method: 'POST',
        token,
      }),
    getSettings: (token?: string) => request<SeoSettingsConfigItem>('/admin/seo/settings', { token }),
    updateSettings: (payload: SeoSettingsConfigItem, token?: string) =>
      request<SeoSettingsConfigItem>('/admin/seo/settings', {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }),
    listRedirects: (token?: string) =>
      request<Array<{ redirect_id: string; old_path: string; new_path: string; redirect_type: number; created_at: string }>>(
        '/admin/seo/redirects',
        { token }
      ),
    createRedirect: (payload: { old_path: string; new_path: string; redirect_type?: number; resource_id?: string }, token?: string) =>
      request('/admin/seo/redirects', { method: 'POST', token, body: JSON.stringify(payload) }),
    getValidation: (token?: string) => request<Record<string, unknown> | null>('/admin/seo/validation', { token }),
    runValidation: (token?: string) => request<Record<string, unknown>>('/admin/seo/validation/run', { method: 'POST', token }),
  },
};

export interface ResourceSeoRecordItem {
  resource_id: string;
  seo_title: string;
  meta_description: string;
  slug: string;
  focus_keyword?: string | null;
  secondary_keywords: string[];
  social_title?: string | null;
  social_description?: string | null;
  social_image?: string | null;
  canonical_url: string;
  indexing_enabled: boolean;
  follow_links: boolean;
  seo_status: string;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface SeoSettingsConfigItem {
  site_name: string;
  production_base_url: string;
  default_title_template: string;
  default_description: string;
  default_social_image?: string | null;
  google_verification_token?: string | null;
  bing_verification_token?: string | null;
  robots_disallow_paths: string[];
  sitemap_enabled: boolean;
  canonical_enabled: boolean;
}

export interface ResourceUpdateRecordItem {
  update_id: string;
  resource_id: string;
  resource_title: string;
  update_type: string;
  previous_version: string;
  new_version: string;
  previous_version_id?: string | null;
  new_version_id?: string | null;
  update_description: string;
  update_reason?: string | null;
  metadata_changes: Record<string, { previous: unknown; new: unknown }>;
  file_changes: Array<Record<string, unknown>>;
  associated_file_ids: string[];
  verification_status: string;
  verification_details: Record<string, unknown>;
  approval_status: string;
  rejection_reason?: string | null;
  correction_notes?: string | null;
  internal_remarks?: string | null;
  submitted_by: string;
  submitted_at: string;
  created_at: string;
}

export interface TrackedResourceVersionItem {
  version_id: string;
  resource_id: string;
  version_number: string;
  version_description: string;
  previous_version_id?: string | null;
  file_ids: string[];
  file_names: string[];
  file_formats: string[];
  publication_status: string;
  verification_status: string;
  created_by: string;
  created_at: string;
}

export interface ResourceUpdateSettingsConfig {
  versioning_enabled: boolean;
  automatic_change_detection_enabled: boolean;
  manual_verification_required: boolean;
  approval_required: boolean;
  in_app_notifications_enabled: boolean;
  retention_days: number;
}

export interface AnalyticsOverviewResponse {
  reporting_period: string;
  timezone: string;
  metrics: {
    total_registered_users: number;
    total_published_resources: number;
    total_verified_resources: number;
    total_government_sources: number;
    total_verified_government_sources: number;
    total_uploaded_files: number;
    total_available_files: number;
    total_download_requests: number;
    confirmed_completed_downloads: number;
    failed_downloads: number;
    denied_downloads: number;
    total_resource_views: number | null;
    view_tracking_status: string;
    recorded_storage_bytes: number;
    provider_storage_status: string;
    ai_requests_processed: number | null;
    ai_tracking_status: string;
  };
}

export interface AnalyticsReportRecord {
  report_id: string;
  report_name: string;
  report_type: string;
  date_range: string;
  file_format: 'csv' | 'xlsx' | 'pdf';
  file_size_bytes: number;
  row_count: number;
  timezone: string;
  status: string;
  generated_by: string;
  generated_at: string;
  expires_at: string;
}

export interface AnalyticsSettingsConfig {
  default_timezone: string;
  retention_days: number;
  report_retention_days: number;
  refresh_interval_seconds: number;
  anonymize_user_ids: boolean;
  track_resource_views: boolean;
  enabled_event_types: string[];
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface PublicDownloadableFileItem {
  file_id?: string | null;
  resource_id: string;
  file_name: string;
  file_format: string;
  file_size_bytes?: number | null;
  file_version: string;
  source_name: string;
  access_category: string;
  availability_status: string;
  verification_status: string;
  licence?: string | null;
  last_verified_at?: string | null;
  downloadable: boolean;
  unavailable_reason?: string | null;
  is_external_link: boolean;
}

export interface DownloadAuthorizeResponse {
  download_id: string;
  resource_id: string;
  file_id?: string | null;
  file_name?: string | null;
  file_format?: string | null;
  file_size_bytes?: number | null;
  status: string;
  download_method: string;
  download_url: string;
  expires_at?: string | null;
  message: string;
}

export interface DownloadRequestRecord {
  download_id: string;
  resource_id: string;
  resource_title: string;
  file_id?: string | null;
  file_name?: string | null;
  file_version_id?: string | null;
  file_format?: string | null;
  file_size_bytes?: number | null;
  user_id?: string | null;
  anonymous_session_id?: string | null;
  access_type: string;
  status: string;
  verification_status: string;
  download_method?: string | null;
  requested_at: string;
  authorized_at?: string | null;
  expires_at?: string | null;
  completed_at?: string | null;
  failure_reason?: string | null;
  notes?: string | null;
}

export interface DownloadLogRecord {
  log_id: string;
  download_id: string;
  resource_id: string;
  file_id?: string | null;
  event_type: string;
  event_timestamp: string;
  outcome: string;
  verification_result: string;
  access_category: string;
  user_id?: string | null;
  anonymous_session_id?: string | null;
  file_size?: number | null;
  error_code?: string | null;
  failure_reason?: string | null;
}

export interface FileAvailabilityCheckRecord {
  check_id: string;
  file_id: string;
  resource_id: string;
  storage_provider: string;
  storage_object_exists: boolean;
  availability_status: string;
  file_size?: number | null;
  mime_type?: string | null;
  file_format?: string | null;
  file_version?: string | null;
  checksum?: string | null;
  checksum_algorithm: string;
  checksum_status: string;
  checked_at: string;
  checked_by: string;
  verification_notes?: string | null;
}

export interface DownloadOverviewStats {
  total_requests: number;
  completed_downloads: number;
  failed_downloads: number;
  denied_downloads: number;
  in_progress_downloads: number;
  unique_resources_downloaded: number;
  unavailable_files: number;
  files_requiring_verification: number;
  most_downloaded_resources: Array<{
    resource_id: string;
    title: string;
    completed_downloads: number;
  }>;
}

export interface DownloadSettingsConfig {
  downloads_enabled: boolean;
  public_downloads_enabled: boolean;
  require_login_for_all: boolean;
  signed_url_expiration_seconds: number;
  maximum_file_size_mb: number;
  rate_limit_per_minute: number;
  max_concurrent_downloads: number;
  verify_storage_before_download: boolean;
  verify_checksum_before_download: boolean;
  log_retention_days: number;
  allowed_download_methods: string[];
  require_external_link_approval: boolean;
  updated_at?: string | null;
  updated_by?: string | null;
}
