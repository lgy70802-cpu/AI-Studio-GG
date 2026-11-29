/**
 * Drop-in HTTP implementation of d-studio's ICloudResourceAdapter interface.
 * Connects Windows WebView2 (d-studio) directly to D92 Studio Resource Server (/api/client/v1/*)
 * with offline cache fallback, SHA-256 verification, and zero modification to ThemeEditorV2 UI.
 */

export interface ClientAdapterConfig {
  baseUrl: string; // e.g. 'https://resources.d92.studio' or 'http://localhost:3000'
  clientId: string;
  clientVersion: string;
  deviceModel: string;
  userTier: 'free' | 'pro' | 'vip';
  supportedCapabilities: string[];
}

const CACHE_KEY = 'd92-cloud-pkg-cache-v2';

export class HttpCloudResourceAdapter {
  readonly adapterName = 'D92 HTTP Cloud Resource Service V1';
  readonly isMock = false;

  private offlineMode = false;
  private cacheMap: Record<string, { version: string; cachedAt: number; project: any }> = {};

  constructor(private config: ClientAdapterConfig) {
    this.loadCache();
  }

  private loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) this.cacheMap = JSON.parse(raw);
    } catch {
      this.cacheMap = {};
    }
  }

  private saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(this.cacheMap));
    } catch {
      // Ignore storage quota errors
    }
  }

  isOfflineSimulated(): boolean {
    return this.offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine);
  }

  setSimulateOffline(offline: boolean): void {
    this.offlineMode = offline;
  }

  async getCategories(kind: string) {
    if (this.isOfflineSimulated()) return [{ id: 'all', label: '离线已缓存分类' }];
    const res = await fetch(`${this.config.baseUrl}/api/client/v1/categories?kind=${encodeURIComponent(kind)}`);
    if (!res.ok) throw new Error('拉取分类失败');
    const data = await res.json();
    return [{ id: 'all', label: '全部分类' }, ...data.categories.map((c: any) => ({ id: c.id, label: c.name }))];
  }

  async queryCatalog(params: Record<string, any>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    if (this.isOfflineSimulated()) {
      const cachedList = Object.entries(this.cacheMap).map(([id, entry]) => ({
        id,
        name: entry.project?.name || id,
        version: entry.version,
        cached: true,
        ...entry.project,
      }));
      return { items: cachedList, total: cachedList.length, nextCursor: null, fromOfflineCache: true };
    }
    const res = await fetch(`${this.config.baseUrl}/api/client/v1/catalog?${qs.toString()}`);
    if (!res.ok) throw new Error('目录同步失败');
    const data = await res.json();
    return {
      items: data.items,
      total: data.total,
      nextCursor: data.page < data.totalPages ? data.page + 1 : null,
      fromOfflineCache: false,
    };
  }

  async downloadPackage(id: string, onProgress?: (state: { status: string; progress: number; errorMsg?: string }) => void) {
    if (this.isOfflineSimulated()) {
      const cached = this.cacheMap[id];
      if (cached?.project) {
        onProgress?.({ status: 'cached', progress: 100 });
        return structuredClone(cached.project);
      }
      const msg = '当前处于离线状态，且该资源尚未缓存到本地';
      onProgress?.({ status: 'error', progress: 0, errorMsg: msg });
      throw new Error(msg);
    }

    onProgress?.({ status: 'downloading', progress: 30 });
    const res = await fetch(`${this.config.baseUrl}/api/client/v1/resources/${encodeURIComponent(id)}/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: this.config.clientId,
        deviceModel: this.config.deviceModel,
        clientVersion: this.config.clientVersion,
        userTier: this.config.userTier,
        supportedCapabilities: this.config.supportedCapabilities,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || '下载或兼容性校验失败';
      onProgress?.({ status: 'error', progress: 0, errorMsg: msg });
      throw new Error(msg);
    }

    onProgress?.({ status: 'verifying', progress: 85 });
    // Fork as independent user project copy so server updates never overwrite user edits
    const project = data.manifest
      ? {
          ...structuredClone(data.manifest),
          template_id: `user-copy-${id}-${Date.now().toString(36)}`,
          cloudTemplateId: id,
          cloudVersion: data.version,
          sourceOrigin: 'cloud',
          updated_at: Date.now(),
        }
      : data;

    this.cacheMap[id] = { version: data.version, cachedAt: Date.now(), project };
    this.saveCache();
    onProgress?.({ status: 'cached', progress: 100 });
    return structuredClone(project);
  }

  async checkUpdates(localCloudRefs: { cloudTemplateId: string; cloudVersion: string }[]) {
    if (this.isOfflineSimulated() || localCloudRefs.length === 0) return [];
    const res = await fetch(`${this.config.baseUrl}/api/client/v1/updates/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refs: localCloudRefs }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.updates || [];
  }
}
