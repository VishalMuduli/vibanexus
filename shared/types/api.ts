/**
 * ViBa Nexus — Shared Domain Types & API Contracts
 * Single source of truth for Frontend and API documentation alignment.
 */

export type ResourceCategory =
  | 'toposheet'
  | 'gis_data'
  | 'government_document'
  | 'satellite_data'
  | 'map_gallery';

export type ResourceFormat =
  | 'KML'
  | 'KMZ'
  | 'SHP'
  | 'GEOJSON'
  | 'WMS'
  | 'WMTS'
  | 'GEOTIFF'
  | 'DEM'
  | 'PDF'
  | 'CSV'
  | 'OTHER';

export type DownloadOrigin = 'official_hosted' | 'external_official' | 'archived_mirror';

export type VerificationStatus = 'verified' | 'pending' | 'unreachable' | 'unverified';

export interface SpatialBounds {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export interface GovernmentSource {
  id: string;
  name: string;
  shortCode: string;
  department: string;
  connectorKey: string;
  baseUrl: string;
  portalUrl: string;
  licenceDefault: string;
  accessPolicyNotes?: string;
  isActive: boolean;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogueResource {
  id: string;
  title: string;
  description: string;
  category: ResourceCategory;
  sourceId: string;
  sourceAgency: string;
  originalUrl: string;
  downloadUrl?: string | null;
  downloadOrigin: DownloadOrigin;
  fileFormat: ResourceFormat;
  licence: string;
  tags: string[];
  stateOrRegion?: string | null;
  spatialBounds?: SpatialBounds | null;
  crs?: string | null;
  verificationStatus: VerificationStatus;
  lastVerifiedAt?: string | null;
  sourceUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown> | null;
  };
}
