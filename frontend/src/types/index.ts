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
  min_lon: number;
  min_lat: number;
  max_lon: number;
  max_lat: number;
}

export interface GovernmentSource {
  id: string;
  name: string;
  short_code: string;
  department: string;
  connector_key: string;
  base_url: string;
  portal_url: string;
  licence_default: string;
  access_policy_notes?: string | null;
  is_active: boolean;
  last_synced_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CatalogueResource {
  id: string;
  title: string;
  description: string;
  category: ResourceCategory;
  source_id: string;
  source_agency: string;
  original_url: string;
  download_url?: string | null;
  download_origin: DownloadOrigin;
  file_format: ResourceFormat;
  licence: string;
  tags: string[];
  state_or_region?: string | null;
  spatial_bounds?: SpatialBounds | null;
  crs?: string | null;
  verification_status: VerificationStatus;
  last_verified_at?: string | null;
  source_updated_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface AdminAnalyticsSummary {
  total_sources: number;
  active_sources: number;
  total_resources: number;
  verified_resources: number;
  unreachable_resources: number;
  resources_by_category: Record<string, number>;
  resources_by_format: Record<string, number>;
}

export interface DownloadVerificationResult {
  resource_id: string;
  checked_url: string;
  reachable: boolean;
  http_status?: number | null;
  content_type?: string | null;
  content_length?: number | null;
  verified_at: string;
  message: string;
}

export interface GISInspectionResult {
  format: string;
  crs?: string | null;
  feature_count?: number | null;
  bounds?: number[] | null;
  geometry_types: string[];
  properties_schema: Record<string, string>;
  preview_geojson?: Record<string, unknown> | null;
  warnings: string[];
}
