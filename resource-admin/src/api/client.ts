import type {
  AdminRole,
  AuditLogItem,
  CategoryItem,
  CollectionItem,
  D92ThemePackageV2,
  DeviceCapabilitySpec,
  DownloadRecordItem,
  EntitlementTier,
  OperationSlotItem,
  PluginConfigRecord,
  ResourceDetail,
  ResourceSummary,
  TagItem,
  UploadTaskItem,
  WidgetPresetRecord,
} from '../shared/types';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: AdminRole;
}

// Keep session token strictly in JS memory (never localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(init.body instanceof FormData) && !(init.body instanceof ArrayBuffer) && !(init.body instanceof Blob) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  const requestUrl = new URL(url, window.location.origin);
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    const type = res.headers.get('Content-Type') || '';
    const reason = type.includes('text/html')
      ? '后台返回了网页，请检查访问地址或后台版本'
      : '后台返回了无效的 JSON';
    throw new Error(`${reason}（HTTP ${res.status}，${requestUrl.origin}${requestUrl.pathname}）。`);
  }
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const authApi = {
  status: () => apiFetch<{ envPasscodeConfigured: boolean; hasClaimedAdmin: boolean }>('/api/auth/status'),
  setup: (payload: { email: string; displayName: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
};

export interface DashboardData {
  counts: {
    totalResources: number;
    publishedCount: number;
    draftCount: number;
    pendingReviewCount: number;
    templateCount: number;
    totalDownloads: number;
  };
  storage: { totalBytes: number; fileCount: number };
  recentUploads: UploadTaskItem[];
  recentAudits: AuditLogItem[];
  recentDownloads: DownloadRecordItem[];
}

export const adminApi = {
  dashboard: () => apiFetch<DashboardData>('/api/admin/dashboard'),
  resources: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ items: ResourceSummary[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/admin/resources?${qs.toString()}`
    );
  },
  resourceDetail: (id: string) => apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}`),
  updateResource: (id: string, body: Record<string, unknown>) =>
    apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  batchResources: (body: {
    resourceIds: string[];
    action: 'set_category' | 'add_tags' | 'set_entitlement' | 'publish' | 'unpublish' | 'submit_review';
    categoryId?: string;
    tags?: string[];
    entitlement?: EntitlementTier;
  }) => apiFetch<{ ok: boolean; affected: number }>('/api/admin/resources/batch', { method: 'POST', body: JSON.stringify(body) }),
  createTemplate: (payload: { manifest: Partial<D92ThemePackageV2>; categoryId?: string; tags?: string[]; publishImmediately?: boolean }) =>
    apiFetch<ResourceDetail>('/api/admin/templates/create', { method: 'POST', body: JSON.stringify(payload) }),
  cosStatus: () => apiFetch<{ enabled: boolean; target: string; state?: string; error?: string }>('/api/admin/cos-publish'),
  retryCos: () => apiFetch('/api/admin/cos-publish/retry', { method: 'POST' }),
  uploadCosCover: (id: string, versionId: string, file: File) => {
    const body = new FormData();
    body.set('file', file);
    return apiFetch<{ previewUrl: string }>('/api/admin/resources/' + encodeURIComponent(id) +
      '/versions/' + encodeURIComponent(versionId) + '/cos-cover', { method: 'POST', body });
  },
  createVersion: (id: string, payload: { version?: string; changelog?: string; minClientVersion?: string; publishImmediately?: boolean }, file?: File) => {
    let body: string | FormData = JSON.stringify(payload);
    if (file) {
      const form = new FormData();
      for (const [key, value] of Object.entries(payload)) {
        if (value !== undefined) form.set(key, String(value));
      }
      form.set('file', file);
      body = form;
    }
    return apiFetch<ResourceDetail>('/api/admin/resources/' + encodeURIComponent(id) + '/versions', { method: 'POST', body });
  },
  submitReview: (id: string, vid: string) =>
    apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}/versions/${encodeURIComponent(vid)}/submit-review`, {
      method: 'POST',
    }),
  publishVersion: (id: string, vid: string) =>
    apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}/versions/${encodeURIComponent(vid)}/publish`, {
      method: 'POST',
    }),
  unpublish: (id: string) =>
    apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}/unpublish`, { method: 'POST' }),
  rollback: (id: string, targetVersionId: string) =>
    apiFetch<ResourceDetail>(`/api/admin/resources/${encodeURIComponent(id)}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ targetVersionId }),
    }),
  uploadDirect: (formData: FormData) =>
    apiFetch<{ results: Array<{ fileName: string; ok: boolean; resourceId?: string; kind?: string; width?: number | null; height?: number | null; orientation?: string | null; error?: string }> }>(
      '/api/admin/uploads/direct',
      { method: 'POST', body: formData }
    ),
  uploadTasks: () => apiFetch<{ tasks: UploadTaskItem[] }>('/api/admin/uploads/tasks'),
  chunkInit: (payload: { fileName: string; mimeType: string; totalSize: number; chunkSize: number }) =>
    apiFetch<{ uploadId: string; chunkSize: number; totalChunks: number }>('/api/admin/uploads/chunk/init', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  chunkPart: (uploadId: string, index: number, chunk: Blob) =>
    apiFetch<{ uploadId: string; uploadedChunks: number[]; totalChunks: number }>(
      `/api/admin/uploads/chunk/${encodeURIComponent(uploadId)}/part?index=${index}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: chunk,
      }
    ),
  chunkComplete: (uploadId: string, body: Record<string, unknown>) =>
    apiFetch<{ ok: boolean; resource: ResourceDetail }>(`/api/admin/uploads/chunk/${encodeURIComponent(uploadId)}/complete`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  chunkRetry: (uploadId: string) =>
    apiFetch<UploadTaskItem>(`/api/admin/uploads/chunk/${encodeURIComponent(uploadId)}/retry`, { method: 'POST' }),
  categories: () => apiFetch<{ categories: CategoryItem[] }>('/api/admin/categories'),
  createCategory: (body: Record<string, unknown>) =>
    apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify(body) }),
  updateCategory: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/admin/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCategory: (id: string) =>
    apiFetch(`/api/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  tags: () => apiFetch<{ tags: TagItem[] }>('/api/admin/tags'),
  createTag: (name: string) => apiFetch('/api/admin/tags', { method: 'POST', body: JSON.stringify({ name }) }),
  deleteTag: (id: string) => apiFetch(`/api/admin/tags/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  collections: () => apiFetch<{ collections: CollectionItem[]; slots: OperationSlotItem[] }>('/api/admin/collections'),
  createCollection: (body: Record<string, unknown>) =>
    apiFetch('/api/admin/collections', { method: 'POST', body: JSON.stringify(body) }),
  updateCollection: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/admin/collections/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  updateSlot: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/admin/slots/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  widgets: () => apiFetch<{ widgets: WidgetPresetRecord[] }>('/api/admin/widgets'),
  updateWidget: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/admin/widgets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  plugins: () => apiFetch<{ plugins: PluginConfigRecord[] }>('/api/admin/plugins'),
  updatePlugin: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/admin/plugins/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  users: () =>
    apiFetch<{
      users: Array<{ id: string; email: string; displayName: string; role: AdminRole; status: string; lastLoginAt: number | null; createdAt: number }>;
      downloads: DownloadRecordItem[];
    }>('/api/admin/users'),
  createUser: (body: { email: string; displayName: string; role: AdminRole; password: string }) =>
    apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: string, body: { role?: AdminRole; status?: 'active' | 'disabled' }) =>
    apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  analytics: () =>
    apiFetch<{
      byKind: Array<{ kind: string; count: number; downloads: number }>;
      byStatus: Array<{ status: string; count: number }>;
      byEntitlement: Array<{ entitlement: string; count: number; downloads: number }>;
      byDevice: Array<{ deviceModel: string; status: string; count: number }>;
      topResources: Array<{ id: string; name: string; kind: string; entitlement: string; downloads: number; status: string }>;
    }>('/api/admin/analytics'),
  system: () =>
    apiFetch<{
      settings: Record<string, unknown>;
      deviceSpecs: DeviceCapabilitySpec[];
      auditLogs: AuditLogItem[];
    }>('/api/admin/system'),
  updateSettings: (body: Record<string, unknown>) =>
    apiFetch('/api/admin/system/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  addDeviceSpec: (body: Record<string, unknown>) =>
    apiFetch('/api/admin/system/device-specs', { method: 'POST', body: JSON.stringify(body) }),
  seedScale: (count: number) =>
    apiFetch<{ ok: boolean; inserted: number }>('/api/admin/acceptance/seed-1000', {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),
  cleanupScale: () =>
    apiFetch<{ ok: boolean; deleted: number }>('/api/admin/acceptance/cleanup-scale', { method: 'POST' }),
  docs: () => apiFetch<{ docs: Array<{ name: string; content: string }> }>('/api/docs'),
};

export const clientSimApi = {
  catalog: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ items: ResourceSummary[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/client/v1/catalog?${qs.toString()}`
    );
  },
  categories: () => apiFetch<{ categories: CategoryItem[]; tags: TagItem[] }>('/api/client/v1/categories'),
  collections: (deviceModel?: string) =>
    apiFetch<{ collections: CollectionItem[]; slots: OperationSlotItem[] }>(
      `/api/client/v1/collections${deviceModel ? `?deviceModel=${encodeURIComponent(deviceModel)}` : ''}`
    ),
  capabilities: () => apiFetch<{ devices: DeviceCapabilitySpec[] }>('/api/client/v1/devices/capabilities'),
  download: (
    id: string,
    payload: {
      clientId: string;
      deviceModel: string;
      clientVersion: string;
      userTier: EntitlementTier;
      supportedCapabilities: string[];
    }
  ) =>
    apiFetch<{
      ok: boolean;
      resourceId: string;
      kind: string;
      name: string;
      version: string;
      checksum: string;
      manifest: D92ThemePackageV2 | null;
      files: Array<{ url: string; fileName: string; sha256: string }>;
    }>(`/api/client/v1/resources/${encodeURIComponent(id)}/download`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkUpdates: (refs: Array<{ cloudTemplateId: string; cloudVersion: string }>) =>
    apiFetch<{
      updates: Array<{
        cloudTemplateId: string;
        name: string;
        currentVersion: string;
        latestVersion: string;
        changelog: string;
        status: string;
      }>;
    }>('/api/client/v1/updates/check', {
      method: 'POST',
      body: JSON.stringify({ refs }),
    }),
};

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
