export type AdminRole = 'super_admin' | 'operator' | 'reviewer' | 'viewer';

export type ResourceKind =
  | 'template'
  | 'image'
  | 'video'
  | 'gif'
  | 'vector'
  | 'font'
  | 'widget_preset'
  | 'plugin_capability';

export type ResourceStatus = 'draft' | 'pending_review' | 'published' | 'unpublished' | 'archived';

export type ScreenOrientation = 'landscape' | 'portrait' | 'square';

export type EntitlementTier = 'free' | 'pro' | 'vip';

export interface DeviceCapabilitySpec {
  id: string;
  model: string; // e.g. 'D92', 'D69'
  orientation: ScreenOrientation;
  label: string;
  width: number;
  height: number;
  aspectRatio: string;
  maxFps: number;
  maxVideoBytes: number;
  supportedFormats: string[];
  active: boolean;
}

export interface CategoryItem {
  id: string;
  parentId: string | null;
  kind: string; // 'all' | 'template' | 'asset' | 'widget_preset' | 'plugin_capability'
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  enabled: boolean;
  resourceCount?: number;
}

export interface TagItem {
  id: string;
  name: string;
  slug: string;
  usageCount: number;
}

export interface ResourceFileItem {
  id: string;
  versionId: string;
  role: 'primary' | 'thumbnail' | 'thumb_landscape' | 'thumb_portrait' | 'font' | 'asset' | 'package';
  fileName: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  sha256: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  orientation: ScreenOrientation | null;
  storageKey: string;
  url: string;
  thumbUrl: string | null;
  licenseInfo?: string | null;
}

export interface ResourceLayoutItem {
  id: string;
  versionId: string;
  deviceModel: string;
  orientation: ScreenOrientation;
  width: number;
  height: number;
  followMaster: boolean;
  layoutJson: TemplateLayoutSpec;
}

export interface ResourceDependencyItem {
  id: string;
  versionId: string;
  depType: 'font' | 'image' | 'video' | 'gif' | 'vector' | 'widget' | 'plugin';
  depKey: string;
  depVersion: string;
  sha256: string | null;
  required: boolean;
  licenseName?: string | null;
}

export interface ResourceVersionItem {
  id: string;
  resourceId: string;
  version: string;
  schemaVersion: string;
  minClientVersion: string;
  status: ResourceStatus;
  immutable: boolean;
  changelog: string;
  checksum: string;
  sizeBytes: number;
  requiredCapabilities: string[];
  manifestJson: D92ThemePackageV2 | Record<string, unknown> | null;
  createdBy: string;
  reviewedBy: string | null;
  publishedAt: number | null;
  createdAt: number;
  files?: ResourceFileItem[];
  layouts?: ResourceLayoutItem[];
  dependencies?: ResourceDependencyItem[];
}

export interface ResourceSummary {
  id: string;
  slug: string;
  kind: ResourceKind;
  name: string;
  description: string;
  categoryId: string | null;
  categoryName?: string;
  subCategoryId: string | null;
  tags: string[];
  author: string;
  entitlement: EntitlementTier;
  status: ResourceStatus;
  featured: boolean;
  supportedDevices: string[];
  supportedResolutions: string[];
  orientations: ScreenOrientation[];
  publishedVersionId: string | null;
  publishedVersion: string | null;
  latestVersion: string;
  minClientVersion: string;
  requiredCapabilities: string[];
  downloads: number;
  rating: number;
  accentHex: string;
  thumbUrl: string | null;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  checksum: string;
  createdAt: number;
  updatedAt: number;
}

export interface ResourceDetail extends ResourceSummary {
  versions: ResourceVersionItem[];
}

export interface CollectionItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  coverUrl: string | null;
  placement: 'home_banner' | 'featured_row' | 'category_spotlight' | 'client_carousel';
  sortOrder: number;
  enabled: boolean;
  resourceIds: string[];
  updatedAt: number;
}

export interface OperationSlotItem {
  id: string;
  slotKey: string;
  title: string;
  subtitle: string;
  targetType: 'collection' | 'resource' | 'category';
  targetId: string;
  deviceFilter: string;
  sortOrder: number;
  enabled: boolean;
  startAt: number | null;
  endAt: number | null;
}

export interface UploadTaskItem {
  id: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  status: 'uploading' | 'processing' | 'completed' | 'failed';
  errorMessage: string | null;
  detectedKind: ResourceKind | null;
  detectedWidth: number | null;
  detectedHeight: number | null;
  detectedOrientation: ScreenOrientation | null;
  sha256: string | null;
  resourceId: string | null;
  versionId: string | null;
  thumbUrl: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface WidgetPresetRecord {
  id: string;
  widgetType: string;
  name: string;
  version: string;
  description: string;
  dataSource: string;
  supportedDevices: string[];
  performanceCost: 'low' | 'medium';
  editableParams: string[];
  defaultW: number;
  defaultH: number;
  defaultAccent: string;
  defaultConfig: Record<string, unknown>;
  enabled: boolean;
}

export interface PluginConfigRecord {
  id: string;
  pluginKey: string;
  name: string;
  version: string;
  category: string;
  description: string;
  requiredPermissions: string[];
  minClientVersion: string;
  supportedDevices: string[];
  performanceTier: '轻量' | '标准' | '高性能';
  supportedInRuntime: boolean;
  unsupportedReason: string | null;
  defaultW: number;
  defaultH: number;
  defaultAccent: string;
  defaultConfig: Record<string, string | number | boolean>;
  declarativeOnlyNote: string;
  enabled: boolean;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  detailJson: Record<string, unknown>;
  ipAddress: string;
  createdAt: number;
}

export interface DownloadRecordItem {
  id: string;
  resourceId: string;
  resourceName?: string;
  versionId: string;
  version: string;
  clientId: string;
  deviceModel: string;
  clientVersion: string;
  userTier: EntitlementTier;
  status: 'success' | 'blocked_version' | 'blocked_entitlement' | 'blocked_capability';
  createdAt: number;
}

// ============================================================
// D92 Editable Theme Template Package Protocol V2.0
// ============================================================
export interface TemplateLayerElement {
  id: string;
  kind: 'clock' | 'date' | 'text' | 'image' | 'video' | 'shape' | 'motion' | 'widget' | 'plugin';
  x: number; // % of canvas width (0-100)
  y: number; // % of canvas height (0-100)
  sz?: number;
  w?: number;
  h?: number;
  color?: string;
  alpha?: number;
  weight?: number;
  font?: string;
  text?: string;
  src?: string;
  fmt?: string;
  align?: '' | 'left' | 'center' | 'right';
  sh?: string;
  radius?: number;
  effect?: string;
  widgetType?: string;
  pluginId?: string;
  capabilityKey?: string;
  pluginVersion?: string;
  config?: Record<string, string | number | boolean>;
  [key: string]: unknown;
}

export interface TemplateBgConfig {
  kind: 'style' | 'color' | 'gradient' | 'image' | 'video';
  style?: string;
  url?: string;
  vurl?: string;
  color?: string;
  g1?: string;
  g2?: string;
  angle?: number;
  dim: number;
  blur: number;
  fit: 'cover' | 'contain' | 'stretch';
}

export interface TemplateLayoutSpec {
  deviceModel: string;
  orientation: ScreenOrientation;
  size: [number, number];
  label: string;
  follow: boolean;
  elements?: TemplateLayerElement[];
  vis?: Record<string, boolean>;
}

export interface TemplateDependencySpec {
  assetId: string;
  kind: 'image' | 'video' | 'gif' | 'vector' | 'font' | 'widget' | 'plugin';
  name: string;
  path?: string;
  url?: string;
  sha256: string;
  sizeBytes: number;
  license?: string;
}

export interface D92ThemePackageV2 {
  format: 'D92Studio.ThemePackage';
  schema_version: '2.0.0' | '1.0.0';
  template_id: string;
  name: string;
  description: string;
  version: string;
  min_client_version: string;
  required_capabilities: string[];
  author: string;
  entitlement: EntitlementTier;
  supported_devices: string[];
  supported_resolutions: string[];
  preview_variants: Partial<Record<string, string>>;
  bg: TemplateBgConfig;
  master: TemplateLayerElement[];
  layouts: TemplateLayoutSpec[];
  locks: Record<string, boolean>;
  names: Record<string, string>;
  dependencies: TemplateDependencySpec[];
  integrity: {
    algorithm: 'sha256';
    manifest_sha256: string;
    total_bytes: number;
  };
}
