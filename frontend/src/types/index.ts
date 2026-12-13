
export type ResourceCategory =
  | 'kml_kmz'
  | 'shapefiles'
  | 'geojson'
  | 'geopackage'
  | 'dem'
  | 'geotiff_raster'
  | 'pdf_maps'
  | 'image_maps'
  | 'cad_dxf'
  | 'coordinate_data'
  | 'gis_reference'
  | 'gis_data'
  | 'satellite_data'
  | 'map_gallery'
  | 'map_services'
  | 'administrative_boundaries'
  | 'environmental_data'
  | 'infrastructure_data'
  | 'water_resources'
  | 'forest_land_use'
  | 'other';

export type ResourceFormat =
  | 'SHP'
  | 'SHX'
  | 'DBF'
  | 'PRJ'
  | 'GEOJSON'
  | 'KML'
  | 'KMZ'
  | 'GPKG'
  | 'GEOTIFF'
  | 'TIFF'
  | 'IMG'
  | 'DEM'
  | 'JPEG'
  | 'PNG'
  | 'PDF'
  | 'DOCX'
  | 'XLSX'
  | 'CSV'
  | 'WMS'
  | 'WMTS'
  | 'WFS'
  | 'XYZ_TILES'
  | 'DXF'
  | 'CAD'
  | 'OTHER';

export type DownloadOrigin =
  | 'official_hosted'
  | 'external_official'
  | 'archived_mirror'
  | 'metadata_only';

export type VerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'expired'
  | 'unavailable'
  | 'unreachable'
  | 'unverified';

export type ResourceStatus =
  | 'draft'
  | 'pending_verification'
  | 'verified'
  | 'published'
  | 'rejected'
  | 'expired'
  | 'unavailable'
  | 'archived';

export interface SpatialBounds {
  min_lon: number;
  min_lat: number;
  max_lon: number;
  max_lat: number;
}

export interface ResourceSource {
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
  slug?: string | null;
  description: string;
  short_description?: string | null;
  category: ResourceCategory;
  subcategory?: string | null;
  resource_status: ResourceStatus;
  country?: string;
  state?: string | null;
  district?: string | null;
  state_or_region?: string | null;
  geographic_coverage?: string | null;
  source_id: string;
  source_agency: string;
  department?: string | null;
  source_attribution?: string | null;
  original_url: string;
  download_url?: string | null;
  download_origin: DownloadOrigin;
  download_available: boolean;
  preview_available: boolean;
  file_format: ResourceFormat;
  available_formats?: ResourceFormat[];
  file_size?: string | null;
  licence: string;
  licence_url?: string | null;
  attribution_required?: boolean;
  commercial_use_allowed?: boolean | null;
  redistribution_allowed?: boolean | null;
  tags: string[];
  spatial_bounds?: SpatialBounds | null;
  crs?: string | null;
  epsg_code?: string | null;
  map_sheet_number?: string | null;
  map_scale?: string | null;
  map_series?: string | null;
  publication_date?: string | null;
  version?: string | null;
  verification_status: VerificationStatus;
  verification_method?: string | null;
  verification_notes?: string | null;
  last_verified_at?: string | null;
  source_updated_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResourceUpdateRecord {
  update_id: string;
  resource_id: string;
  previous_version: string;
  current_version: string;
  updated_fields: string[];
  update_description: string;
  updated_by: string;
  updated_at: string;
  verification_status: VerificationStatus;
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
  published_resources?: number;
  pending_resources?: number;
  expired_resources?: number;
  unreachable_resources: number;
  resources_by_category: Record<string, number>;
  resources_by_format: Record<string, number>;
  resources_by_state?: Record<string, number>;
  resources_by_source?: Record<string, number>;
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

export interface GISDatasetRecord {
  resource_id: string;
  title: string;
  description: string;
  subcategory?: string | null;
  dataset_type: string;
  file_format: string;
  available_formats: string[];
  keywords: string[];
  country: string;
  state?: string | null;
  district?: string | null;
  geographic_coverage?: string | null;
  bounding_box?: number[] | null;
  crs?: string | null;
  epsg_code?: string | null;
  source_id: string;
  source_agency: string;
  original_url: string;
  authorized_download_url?: string | null;
  file_size?: string | null;
  publication_date?: string | null;
  licence: string;
  access_type: string;
  access_restrictions?: string | null;
  preview_available: boolean;
  download_available: boolean;
  preview_geojson?: Record<string, unknown> | null;
  verification_status: string;
  resource_status: string;
  availability_status: string;
  file_validation_status: string;
  created_at: string;
  updated_at: string;
}

export interface GISImportResult {
  dry_run: boolean;
  total_rows: number;
  valid_count: number;
  imported_count: number;
  rejected_count: number;
  errors: { row_number: number; title?: string | null; reason: string }[];
  preview_items: Record<string, unknown>[];
}

export interface SatelliteProductRecord {
  resource_id: string;
  title: string;
  description: string;
  product_category: string;
  product_type: string;
  keywords: string[];
  mission_name?: string | null;
  satellite_name?: string | null;
  sensor_name?: string | null;
  sensor_type?: string | null;
  product_level?: string | null;
  processing_level?: string | null;
  scene_id?: string | null;
  acquisition_date?: string | null;
  publication_date?: string | null;
  country: string;
  state?: string | null;
  district?: string | null;
  geographic_coverage?: string | null;
  bounding_box?: number[] | null;
  footprint_geojson?: Record<string, unknown> | null;
  crs?: string | null;
  epsg_code?: string | null;
  spatial_resolution?: string | null;
  raster_dimensions?: string | null;
  band_count?: number | null;
  band_information: string[];
  file_format: string;
  available_formats: string[];
  file_size?: string | null;
  processing_method?: string | null;
  source_id: string;
  source_agency: string;
  official_source_url: string;
  authorized_download_url?: string | null;
  service_endpoint?: string | null;
  licence: string;
  attribution: string;
  access_type: string;
  access_restrictions?: string | null;
  preview_available: boolean;
  download_available: boolean;
  verification_status: string;
  resource_status: string;
  availability_status: string;
  created_at: string;
  updated_at: string;
}

export interface SatelliteImportResult {
  dry_run: boolean;
  total_rows: number;
  valid_count: number;
  imported_count: number;
  rejected_count: number;
  errors: { row_number: number; title?: string | null; reason: string }[];
  preview_items: Record<string, unknown>[];
}

export interface MapLayoutConfig {
  page_size: 'A4' | 'A3' | 'A2' | 'A1' | 'A0' | 'Custom';
  orientation: 'portrait' | 'landscape';
  title?: string | null;
  subtitle?: string | null;
  show_legend: boolean;
  show_scale_bar: boolean;
  show_north_arrow: boolean;
  show_coordinate_grid: boolean;
  show_attribution: boolean;
  notes?: string | null;
  layout_version: string;
}

export interface MapGalleryRecord {
  map_id: string;
  resource_id: string;
  title: string;
  description: string;
  map_category: string;
  map_type: string;
  keywords: string[];
  country: string;
  state?: string | null;
  district?: string | null;
  geographic_coverage?: string | null;
  bounding_box?: number[] | null;
  crs?: string | null;
  epsg_code?: string | null;
  map_scale?: string | null;
  layers: { layer_name: string; layer_type: string; visible: boolean; order: number; attribution?: string | null }[];
  layout_configuration?: MapLayoutConfig | null;
  preview_geojson?: Record<string, unknown> | null;
  source_id: string;
  source_agency: string;
  official_source_url: string;
  authorized_download_url?: string | null;
  available_formats: string[];
  file_size?: string | null;
  publication_date?: string | null;
  licence: string;
  attribution: string;
  access_type: string;
  preview_available: boolean;
  download_available: boolean;
  featured: boolean;
  verification_status: string;
  publication_status: string;
  availability_status: string;
  created_at: string;
  updated_at: string;
}

export interface MapExportRecord {
  export_id: string;
  map_id: string;
  user_id: string;
  export_format: string;
  page_size: string;
  orientation: string;
  dpi: number;
  crs?: string | null;
  status: string;
  message?: string | null;
  file_path?: string | null;
  created_at: string;
}

export type AdministrativeLevel =
  | 'country'
  | 'state'
  | 'union_territory'
  | 'district'
  | 'sub_district'
  | 'tehsil'
  | 'taluk'
  | 'tahasil'
  | 'block'
  | 'gram_panchayat'
  | 'village'
  | 'municipal_corporation'
  | 'municipality'
  | 'nac'
  | 'census_town'
  | 'ulb';

export type BoundaryStatus = 'draft' | 'validated' | 'verified' | 'published' | 'archived';

export interface BoundaryValidationReport {
  is_valid: boolean;
  geometry_valid: boolean;
  has_geometry: boolean;
  crs?: string | null;
  bbox?: number[] | null;
  centroid?: number[] | null;
  area_sq_km?: number | null;
  errors: string[];
  warnings: string[];
}

export interface BoundarySummary {
  boundary_id: string;
  name: string;
  local_name?: string | null;
  alternative_names: string[];
  level: AdministrativeLevel;
  parent_id?: string | null;
  country: string;
  state_name?: string | null;
  state_code?: string | null;
  district_name?: string | null;
  district_code?: string | null;
  sub_district_name?: string | null;
  block_name?: string | null;
  gram_panchayat_name?: string | null;
  official_code?: string | null;
  pin_codes: string[];
  source_id?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  department?: string | null;
  licence?: string | null;
  attribution?: string | null;
  crs?: string | null;
  epsg_code?: number | null;
  version?: string | null;
  publication_date?: string | null;
  bbox?: number[] | null;
  centroid?: number[] | null;
  area_sq_km?: number | null;
  has_geometry: boolean;
  status: BoundaryStatus;
  verification_status: string;
  is_verified: boolean;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  created_by?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  published_at?: string | null;
  notes?: string | null;
}

export interface BoundaryRecord extends BoundarySummary {
  geometry?: Record<string, unknown> | null;
  validation_report?: BoundaryValidationReport | null;
}

export interface BoundaryHierarchyResponse {
  boundary: BoundarySummary;
  ancestors: BoundarySummary[];
  children: BoundarySummary[];
}

export interface BoundaryImportResult {
  imported_count: number;
  skipped_count: number;
  error_count: number;
  boundary_ids: string[];
  errors: string[];
  warnings: string[];
}

export interface CoordinateLookupResponse {
  latitude: number;
  longitude: number;
  matches: BoundarySummary[];
  message: string;
}

export interface IndiaGisLayerCount {
  level: string;
  total_records: number;
  geometry_records: number;
}

export type EnvironmentCategory =
  | 'forest_boundaries'
  | 'forest_cover'
  | 'lulc'
  | 'protected_areas'
  | 'wildlife_biodiversity'
  | 'environmental_data'
  | 'water_wetlands'
  | 'coastal_mangrove'
  | 'soil_terrain'
  | 'forest_admin_boundaries'
  | 'other_environmental';

export interface ForestEnvDatasetRecord {
  resource_id: string;
  title: string;
  slug?: string | null;
  description: string;
  environment_category: EnvironmentCategory;
  environment_category_label: string;
  subcategory?: string | null;
  forest_type?: string | null;
  protected_area_category?: string | null;
  boundary_legal_status?: string | null;
  department: string;
  organization?: string | null;
  source_name: string;
  official_source_website: string;
  source_url: string;
  original_download_url?: string | null;
  hosted_download_url?: string | null;
  storage_path?: string | null;
  original_filename?: string | null;
  file_format: string;
  file_size?: string | null;
  raster_or_vector: string;
  geometry_type?: string | null;
  spatial_resolution?: string | null;
  crs?: string | null;
  bounding_box?: number[] | null;
  state?: string | null;
  district?: string | null;
  forest_division?: string | null;
  forest_range?: string | null;
  forest_beat?: string | null;
  geographic_coverage?: string | null;
  reference_year?: string | null;
  classification_system?: string | null;
  official_identifier?: string | null;
  notification_reference?: string | null;
  notification_date?: string | null;
  related_document_ids: string[];
  licence: string;
  attribution?: string | null;
  publication_date?: string | null;
  resource_status: string;
  verification_status: string;
  preview_available: boolean;
  download_available: boolean;
  validation_report?: Record<string, unknown> | null;
  version?: string | null;
  created_at: string;
  updated_at: string;
  verification_notes?: string | null;
}

export interface ForestEnvVersionRecord {
  version_id: string;
  resource_id: string;
  version_label: string;
  original_filename?: string | null;
  storage_path?: string | null;
  file_size?: string | null;
  uploaded_by: string;
  upload_date: string;
  update_description: string;
  verification_status: string;
}

export interface ForestEnvDashboardStats {
  total_datasets: number;
  published_datasets: number;
  pending_verification: number;
  draft_datasets: number;
  forest_boundary_datasets: number;
  forest_cover_datasets: number;
  lulc_datasets: number;
  protected_area_datasets: number;
  environmental_datasets: number;
  uploaded_gis_files: number;
  outdated_datasets: number;
  unavailable_datasets: number;
}

export interface MapPreviewStyle {
  fill_color: string;
  outline_color: string;
  outline_width: number;
  point_radius: number;
  opacity: number;
}

export interface MapPreviewGlobalSettings {
  default_crs: string;
  default_center: number[];
  default_zoom: number;
  max_preview_file_mb: number;
  max_features_per_response: number;
  supported_formats: string[];
  public_preview_enabled: boolean;
  export_enabled: boolean;
  cache_enabled: boolean;
}

export interface MapPreviewMetadata {
  preview_id: string;
  resource_id: string;
  title: string;
  preview_type: string;
  file_format: string;
  source_crs?: string | null;
  display_crs: string;
  geometry_type?: string | null;
  feature_count?: number | null;
  geographic_extent?: number[] | null;
  raster_metadata?: Record<string, unknown> | null;
  layers: Record<string, unknown>[];
  default_style: MapPreviewStyle;
  source_name: string;
  licence: string;
  attribution?: string | null;
  preview_available: boolean;
  preview_status: string;
  message: string;
  generated_at?: string | null;
  updated_at: string;
}

export interface MapPreviewBundle {
  metadata: MapPreviewMetadata;
  geojson?: Record<string, unknown> | null;
  attributes_sample: Record<string, unknown>[];
  attribute_fields: string[];
}

export interface AdminDashboardSummary {
  users: { total: number; active: number };
  sources: { total: number; active: number };
  resources: {
    total: number;
    published: number;
    draft: number;
    pending_verification: number;
    verified: number;
    rejected: number;
    archived: number;
    hosted_files: number;
  };
  downloads: { total: number; successful: number; failed: number };
  updates_count: number;
  ai: { enabled: boolean; provider: string; model: string };
  gis_modules: Record<string, number>;
}

export interface AdminPendingTasks {
  pending_resources: Array<{ id: string; title: string; category: string; status: string; href: string; updated_at?: string }>;
  pending_sources: Array<{ id: string; title: string; department: string; status: string; href: string }>;
}

export interface AdminNotificationItem {
  id: string;
  title: string;
  module: string;
  href: string;
  timestamp?: string;
  read: boolean;
}

export interface AdminSystemStatus {
  firebase_admin_initialized: boolean;
  shapely_gis_available: boolean;
  ai_provider: string;
  ai_enabled: boolean;
}

export interface AdminActivityLogItem {
  id: string;
  actor: string;
  action: string;
  module: string;
  target_id: string;
  details: string;
  timestamp: string;
}

export interface AdminGlobalSearchResponse {
  resources: Array<{ id: string; title: string; category: string; status: string }>;
  sources: Array<{ id: string; name: string; department: string }>;
  users: Array<{ uid: string; full_name?: string; email?: string; role: string }>;
}

export interface SourceCategoryRecord {
  category_id: string;
  name: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SourceUrlRecord {
  url_id: string;
  source_id: string;
  title: string;
  url: string;
  url_type: string;
  description?: string | null;
  is_active: boolean;
  verification_status: string;
  verification_notes?: string | null;
  last_checked_at?: string | null;
  created_at: string;
}

export interface SourceVerificationRecord {
  verification_id: string;
  source_id: string;
  decision: string;
  reviewer_id: string;
  evidence_notes: string;
  rejection_reason?: string | null;
  verified_at: string;
}

export interface SourceVersionRecord {
  version_id: string;
  target_type: string;
  target_id: string;
  previous_version?: string | null;
  new_version: string;
  change_summary: string;
  updated_by: string;
  created_at: string;
}

export interface ResourceMetadataCompleteness {
  resource_id: string;
  completeness_percent: number;
  present_fields: string[];
  missing_fields: string[];
}

export interface ResourceDuplicateReport {
  resource_id: string;
  potential_duplicates: Array<{
    id: string;
    title: string;
    original_url: string;
    resource_status: string;
    match_reason: string;
  }>;
}

export interface ResourceVersionItem {
  version_id: string;
  resource_id: string;
  version_number: string;
  change_summary: string;
  file_reference?: string | null;
  uploaded_by: string;
  verification_status: string;
  created_at: string;
}

export type PlanCode = 'free_trial' | 'basic' | 'standard' | 'premium';
export type KycStatus =
  | 'not_submitted'
  | 'documents_submitted'
  | 'processing'
  | 'ai_verification_completed'
  | 'official_verification_pending'
  | 'manual_review_required'
  | 'pending_verification'
  | 'approved'
  | 'rejected'
  | 'resubmission_required'
  | 'suspended';

export interface AdminKycNotificationRecord {
  notification_id: string;
  kyc_id: string;
  user_id: string;
  customer_name: string;
  email: string;
  mobile_number: string;
  kyc_status: string;
  submitted_at: string;
  submission_date: string;
  submission_time: string;
  status: 'pending' | 'completed';
  title: string;
  message: string;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  completed_by?: string | null;
  action_taken?: string | null;
}

export interface DocumentForensicsReport {
  doc_type: string;
  detected_class: string;
  class_confidence: number;
  ocr_status: string;
  ocr_confidence: number;
  extracted_fields: Record<string, unknown>;
  quality_passed: boolean;
  quality_metrics: Record<string, unknown>;
  manipulation_detected: boolean;
  manipulation_indicators: string[];
  ela_score?: number | null;
  layout_valid: boolean;
  layout_anchors_found: string[];
  file_sha256: string;
  perceptual_dhash?: string | null;
  duplicate_doc_detected: boolean;
  duplicate_user_ids: string[];
  risk_indicators: string[];
  analyzed_at: string;
}

export interface CrossDocumentMatchResult {
  name_match_level: string;
  name_similarity: number;
  dob_match: string;
  classification_consistent: boolean;
  notes: string[];
}

export interface SubscriptionPlanConfig {
  plan_code: PlanCode;
  name: string;
  price_inr: number;
  validity_days: number;
  daily_download_limit: number;
  is_active: boolean;
  description: string;
}

export interface KycProfileRecord {
  kyc_id: string;
  user_id: string;
  full_name: string;
  mobile_number: string;
  mobile_verified: boolean;
  email: string;
  email_verified: boolean;
  aadhaar_masked: string;
  pan_masked: string;
  date_of_birth?: string | null;
  status: KycStatus;
  aadhaar_front_uploaded: boolean;
  aadhaar_back_uploaded: boolean;
  pan_card_uploaded: boolean;
  photo_uploaded: boolean;
  e_aadhaar_uploaded?: boolean;
  e_pan_uploaded?: boolean;
  consent_accepted?: boolean;
  third_party_ai_consent?: boolean;
  consent_timestamp?: string | null;
  rejection_remarks?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  submitted_at: string;
  updated_at: string;
  risk_score?: number;
  risk_level?: string;
  ocr_status?: string;
  authenticity_status?: string;
  aadhaar_verification_result?: string | null;
  pan_verification_result?: string | null;
  aadhaar_official_status?: string;
  pan_official_status?: string;
  duplicate_alert?: boolean;
  risk_indicators?: string[];
  ai_explanation?: string | null;
  decision_reasons?: string[];
  cross_document_match?: CrossDocumentMatchResult | null;
  document_reports?: Record<string, DocumentForensicsReport>;
  evaluated_at?: string | null;
  retention_expires_at?: string | null;
}

export interface PaymentTransactionRecord {
  transaction_id: string;
  order_id: string;
  user_id: string;
  plan_code: PlanCode;
  amount_inr: number;
  payment_method: string;
  payment_status: string;
  receipt_number?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  refund_id?: string | null;
  refund_reason?: string | null;
  refunded_at?: string | null;
  created_at: string;
}

export interface UserSubscriptionRecord {
  subscription_id: string;
  user_id: string;
  plan_code: PlanCode;
  plan_name: string;
  price_inr: number;
  daily_download_limit: number;
  status: string;
  started_at: string;
  expires_at: string;
  activated_by: string;
  payment_transaction_id?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
}

export interface UserDashboardSummary {
  user_id: string;
  kyc_status: KycStatus;
  kyc_profile?: KycProfileRecord | null;
  masked_aadhaar?: string | null;
  masked_pan?: string | null;
  account_status?: string;
  full_name?: string;
  email?: string;
  mobile_number?: string;
  free_trial_used: boolean;
  subscription?: UserSubscriptionRecord | null;
  daily_limit: number;
  downloads_used_today: number;
  remaining_today: number;
  ist_date: string;
  next_reset_at_ist: string;
  payments: PaymentTransactionRecord[];
  notifications: Array<{ notification_id: string; message: string; created_at: string }>;
  download_history?: Array<{
    download_id: string;
    resource_id: string;
    resource_title?: string;
    file_name?: string;
    file_format?: string;
    status: string;
    timestamp: string;
  }>;
  uploaded_files?: Array<{
    file_id: string;
    resource_id: string;
    original_filename: string;
    detected_format: string;
    file_size_bytes: number;
    created_at: string;
  }>;
}

export interface StorageSettingsConfig {
  max_file_size_mb: number;
  max_files_per_operation: number;
  max_zip_expansion_mb: number;
  max_zip_entries: number;
  allowed_extensions: string[];
}

export interface ResourceFileRecord {
  file_id: string;
  resource_id: string;
  original_filename: string;
  stored_filename: string;
  file_extension: string;
  detected_format: string;
  mime_type: string;
  file_size_bytes: number;
  checksum_sha256: string;
  storage_provider: string;
  storage_path: string;
  is_primary: boolean;
  crs?: string | null;
  validation_status: string;
  verification_status: string;
  availability_status: string;
  malware_scan_status: string;
  rejection_reason?: string | null;
  uploaded_by: string;
  uploaded_at: string;
  updated_at: string;
}

export interface FileValidationReport {
  report_id: string;
  file_id: string;
  is_valid: boolean;
  detected_format: string;
  details: Record<string, unknown>;
  warnings: string[];
  errors: string[];
  validated_at: string;
}

export interface FileUploadLogRecord {
  upload_id: string;
  file_id?: string | null;
  resource_id: string;
  original_filename: string;
  uploaded_by: string;
  upload_result: string;
  validation_result?: string | null;
  storage_path?: string | null;
  file_size_bytes: number;
  checksum_sha256?: string | null;
  error_details?: string | null;
  timestamp: string;
}

export interface StorageSummaryResponse {
  total_files: number;
  total_bytes: number;
  by_format: Record<string, number>;
  archived_files: number;
  missing_files: number;
  unverified_files: number;
  storage_provider: string;
}

export interface UploadCategoryConfig {
  category: string;
  label: string;
  max_size_mb: number;
  allowed_extensions: string[];
  allowed_mime_types: string[];
  max_files: number;
  enabled: boolean;
}

export interface UploadSettingsConfig {
  categories: Record<string, UploadCategoryConfig>;
  updated_at?: string | null;
  updated_by?: string | null;
}

export type PopupCategory =
  | 'identity_document_upload'
  | 'identity_verification_info'
  | 'subscription_offers'
  | 'payment_notifications'
  | 'website_announcements'
  | 'maintenance_notifications'
  | 'important_customer_notices';

export type PopupDisplayPosition = 'center' | 'top_banner' | 'bottom_right';
export type PopupAppearance = 'standard' | 'highlight' | 'warning' | 'minimal';
export type PopupFrequency = 'once_per_session' | 'once_per_day' | 'always' | 'once_ever';
export type PopupAudience = 'all' | 'authenticated' | 'unverified_kyc' | 'free_users' | 'paid_users';

export interface PopupRecord {
  popup_id: string;
  category: PopupCategory;
  title: string;
  description: string;
  content: string;
  banner_url?: string | null;
  display_position: PopupDisplayPosition;
  appearance: PopupAppearance;
  start_date?: string | null;
  end_date?: string | null;
  display_frequency: PopupFrequency;
  target_audience: PopupAudience;
  priority: number;
  enabled: boolean;
  published: boolean;
  is_mandatory: boolean;
  created_at: string;
  updated_at: string;
  updated_by?: string | null;
}
