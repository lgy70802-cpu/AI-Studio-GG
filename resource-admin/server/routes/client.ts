import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { EntitlementTier } from '../../src/shared/types.js';
import { db } from '../db/database.js';
import { compareSemver, getResourceDetail, queryResources } from '../services/resourceRepo.js';

import { identifyPixBuddyUser } from './pixbuddyAccounts.js';
import { verifySessionToken } from '../services/auth.js';
import { getStorageFileAbsolutePath } from '../services/storage.js';

import { usageUntil } from '../services/pixbuddyEntitlements.js';

export const clientRouter = Router();

clientRouter.use(['/catalog', '/categories', '/collections', '/resources', '/updates/check'], (req,res,next) => {
  res.set('Cache-Control','private, no-store');
  if (!identifyPixBuddyUser(req) && !verifySessionToken((req.headers.authorization || '').replace(/^Bearer /,''))) {
    res.status(401).json({error:'请先登录 PixBuddy。'});
    return;
  }
  next();
});

const TIER_RANK: Record<EntitlementTier, number> = {
  free: 0,
  pro: 1,
  vip: 2,
};

// 1. Query Published Online Catalog (supports D92/D69 device/orientation/resolution, search, pagination)
clientRouter.get('/catalog', (req, res) => {
  const result = queryResources({
    kind: req.query.kind as string | undefined,
    categoryId: req.query.categoryId as string | undefined,
    tag: req.query.tag as string | undefined,
    deviceModel: req.query.deviceModel as string | undefined,
    orientation: req.query.orientation as string | undefined,
    resolution: req.query.resolution as string | undefined,
    entitlement: identifyPixBuddyUser(req) ? 'free' : req.query.entitlement as string | undefined,
    search: req.query.search as string | undefined,
    sort: req.query.sort as string | undefined,
    page: req.query.page ? Number(req.query.page) : 1,
    limit: req.query.limit ? Number(req.query.limit) : 24,
    onlyPublished: true,
  });
  res.json(result);
});

const previewUrl = (id: string) => '/api/client/v1/pixbuddy/previews/' + encodeURIComponent(id);
const safeResourceId = /^[a-zA-Z0-9_-]{1,80}$/;

clientRouter.get('/pixbuddy/update.json', (_req, res) => {
  const manifest = process.env.PIXBUDDY_UPDATE_MANIFEST;
  res.set('Cache-Control', 'no-store');
  if (!manifest || !path.isAbsolute(manifest) || !fs.existsSync(manifest)) return res.sendStatus(404);
  return res.type('application/json').sendFile(manifest);
});

clientRouter.get('/pixbuddy/catalog', (_req, res) => {
  const rows = db.prepare(`
    WITH published_media AS (
      SELECT r.id, r.name, r.kind, c.name AS category, r.downloads AS hot, r.created_at AS added,
             v.version AS resourceVersion, f.width, f.height, f.storage_key AS storageKey,
             ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY f.created_at, f.id) AS fileOrder
      FROM resources r
      JOIN resource_versions v ON v.id = r.published_version_id AND v.resource_id = r.id
      JOIN resource_files f ON f.version_id = v.id AND f.role = 'primary'
      LEFT JOIN categories c ON c.id = r.category_id
      WHERE r.status = 'published' AND v.status = 'published' AND r.kind IN ('image','video') AND r.entitlement = 'free'
        AND f.width BETWEEN 1 AND 16384 AND f.height BETWEEN 1 AND 16384
        AND f.width * f.height <= 24000000
        AND ((r.kind = 'image' AND f.size_bytes BETWEEN 1 AND 52428800 AND f.ext IN ('.png','.jpg','.jpeg','.bmp','.gif'))
          OR (r.kind = 'video' AND f.size_bytes BETWEEN 1 AND 524288000 AND f.ext IN ('.mp4','.m4v','.mov','.webm')))
    )
    SELECT id, name, kind, category, hot, added, resourceVersion, width, height, storageKey
    FROM published_media WHERE fileOrder = 1
    ORDER BY added DESC, id
  `).all() as Array<{
    id: string; name: string; kind: 'image' | 'video'; category: string | null; hot: number; added: number;
    resourceVersion: string; width: number; height: number; storageKey: string;
  }>;
  const items = rows
    .filter(row => safeResourceId.test(row.id) && row.name.trim() && row.name.length <= 120)
    .slice(0, 3000)
    .map(({ storageKey, added, kind, ...row }) => ({
      ...row, type: kind === 'video' ? '视频' : '壁纸', added: new Date(added).toISOString(),
      url: '/api/storage/' + storageKey.split('/').map(encodeURIComponent).join('/'),
      thumbnailUrl: previewUrl(row.id),
    }));
  res.set('Cache-Control', 'no-store').json({ version: 1, items });
});

clientRouter.get(['/pixbuddy/templates', '/pixbuddy/plugins'], (req, res) => {
  const kind = /\/plugins\/?$/.test(req.path) ? 'plugin_capability' : 'template';
  const { items } = queryResources({ kind, entitlement: 'free', onlyPublished: true, limit: 100 });
  res.set('Cache-Control', 'no-store').json({ items: items.filter(item => safeResourceId.test(item.id))
    .map(({ id, name, publishedVersion, downloads, createdAt }) => ({
      id, name, publishedVersion, downloads, createdAt, thumbUrl: previewUrl(id),
    })) });
});

clientRouter.get('/pixbuddy/previews/:id', (req, res) => {
  if (!safeResourceId.test(req.params.id)) return res.sendStatus(404);
  const covers = db.prepare(`
    WITH published AS (
      SELECT v.id FROM resources r JOIN resource_versions v ON v.id=r.published_version_id AND v.resource_id=r.id
      WHERE r.id=? AND r.status='published' AND v.status='published' AND r.entitlement='free'
        AND r.kind IN ('image','video','template','plugin_capability')
    ), covers AS (
      SELECT storage_key AS key, 0 AS priority FROM pixbuddy_cos_covers WHERE version_id IN (SELECT id FROM published)
      UNION ALL
      SELECT storage_key, 1 FROM resource_files WHERE version_id IN (SELECT id FROM published)
        AND role IN ('thumbnail','thumb_landscape','thumb_portrait')
      UNION ALL
      SELECT thumb_key, 2 FROM resource_files WHERE version_id IN (SELECT id FROM published)
        AND thumb_key LIKE 'thumbs/%' AND thumb_key<>storage_key
    )
    SELECT DISTINCT key, priority FROM covers WHERE key IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM resource_files f WHERE f.storage_key=covers.key AND f.role IN ('primary','package','asset','font')
    ) ORDER BY priority, key
  `).all(req.params.id) as Array<{ key: string }>;
  for (const { key } of covers) {
    const extension = path.extname(key).toLowerCase();
    if (!['.png','.jpg','.jpeg','.webp','.svg'].includes(extension)) continue;
    const file = getStorageFileAbsolutePath(key);
    const info = fs.statSync(file, { throwIfNoEntry: false });
    if (!info?.isFile() || info.size > 2 * 1024 * 1024) continue;
    return res.set('Cache-Control', 'no-cache')
      .set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .type(extension).sendFile(file);
  }
  return res.sendStatus(404);
});

// 2. Sync Categories & Tags
clientRouter.get('/categories', (req, res) => {
  const kind = req.query.kind as string | undefined;
  const rows = kind && kind !== 'all'
    ? db.prepare('SELECT * FROM categories WHERE enabled = 1 AND kind = ? ORDER BY sort_order ASC').all(kind)
    : db.prepare('SELECT * FROM categories WHERE enabled = 1 ORDER BY sort_order ASC').all();

  const tags = db.prepare(`
    SELECT t.id, t.name, t.slug, COUNT(rt.resource_id) as usage_count
    FROM tags t
    LEFT JOIN resource_tags rt ON rt.tag_id = t.id
    GROUP BY t.id
    ORDER BY usage_count DESC
  `).all();

  res.json({
    categories: (rows as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      parentId: r.parent_id ? String(r.parent_id) : null,
      kind: String(r.kind),
      slug: String(r.slug),
      name: String(r.name),
      description: String(r.description || ''),
    })),
    tags,
  });
});

// 3. Sync Featured Collections & Operation Slots
clientRouter.get('/collections', (req, res) => {
  const device = req.query.deviceModel as string | undefined;
  const cols = db.prepare('SELECT * FROM collections WHERE enabled = 1 ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  const slots = db.prepare('SELECT * FROM operation_slots WHERE enabled = 1 ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  const items = db.prepare('SELECT collection_id, resource_id FROM collection_items ORDER BY sort_order ASC').all() as Array<{
    collection_id: string;
    resource_id: string;
  }>;

  const map = new Map<string, string[]>();
  for (const it of items) {
    const arr = map.get(it.collection_id) ?? [];
    arr.push(it.resource_id);
    map.set(it.collection_id, arr);
  }

  res.json({
    collections: cols.map((c) => ({
      id: String(c.id),
      slug: String(c.slug),
      title: String(c.title),
      subtitle: String(c.subtitle || ''),
      coverUrl: c.cover_url ? String(c.cover_url) : null,
      placement: String(c.placement),
      resourceIds: map.get(String(c.id)) ?? [],
    })),
    slots: slots
      .filter((s) => !device || s.device_filter === 'ALL' || s.device_filter === device)
      .map((s) => ({
        id: String(s.id),
        slotKey: String(s.slot_key),
        title: String(s.title),
        subtitle: String(s.subtitle || ''),
        targetType: String(s.target_type),
        targetId: String(s.target_id),
        deviceFilter: String(s.device_filter),
      })),
  });
});

// 4. Resource Detail & Editable Manifest
clientRouter.get('/resources/:id', (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail || detail.status !== 'published' || !detail.publishedVersionId ||
      (identifyPixBuddyUser(req) && detail.entitlement !== 'free')) {
    res.status(404).json({ error: '资源不存在或已下架。' });
    return;
  }
  const activeVersion = detail.versions.find((v) => v.id === detail.publishedVersionId);
  res.json({
    ...detail,
    activeVersion,
  });
});

clientRouter.get('/resources/:id/manifest', (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail || detail.status !== 'published' || !detail.publishedVersionId ||
      (identifyPixBuddyUser(req) && detail.entitlement !== 'free')) {
    res.status(404).json({ error: '模板不存在或已下架。' });
    return;
  }
  const activeVersion = detail.versions.find((v) => v.id === detail.publishedVersionId);
  if (!activeVersion) {
    res.status(404).json({ error: '未找到已发布版本。' });
    return;
  }
  res.json({
    resourceId: detail.id,
    versionId: activeVersion.id,
    version: activeVersion.version,
    checksum: activeVersion.checksum,
    minClientVersion: activeVersion.minClientVersion,
    requiredCapabilities: activeVersion.requiredCapabilities,
    entitlement: detail.entitlement,
    manifest: activeVersion.manifestJson,
    files: activeVersion.files,
    layouts: activeVersion.layouts,
    dependencies: activeVersion.dependencies,
  });
});

// 5. Download & Verify Compatibility / Entitlement / Capabilities
clientRouter.post('/resources/:id/download', (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail || detail.status !== 'published' || !detail.publishedVersionId) {
    res.status(404).json({ error: '资源不存在或已被运营下架。' });
    return;
  }
  const activeVersion = detail.versions.find((v) => v.id === detail.publishedVersionId);
  if (!activeVersion) {
    res.status(404).json({ error: '发布版本不可用。' });
    return;
  }

  const {
    clientId = 'win-client-anonymous',
    deviceModel = 'D92',
    clientVersion = '2.3.0',
    supportedCapabilities = ['music-info', 'pomodoro', 'system-monitor', 'quick-notes', 'lyrics-sync', 'photo-album'],
  } = (req.body || {}) as {
    clientId?: string;
    deviceModel?: string;
    clientVersion?: string;

    supportedCapabilities?: string[];
  };

  const account = identifyPixBuddyUser(req);
  if (account && usageUntil(account.id) <= Date.now())
    return res.status(403).json({error:'使用期限已到期，请兑换后下载。'});
  const userTier: EntitlementTier = 'free';
  const logDl = (status: 'success' | 'blocked_version' | 'blocked_entitlement' | 'blocked_capability') => {
    db.prepare(`
      INSERT INTO download_records (id, resource_id, version_id, version, client_id, device_model, client_version, user_tier, status, created_at, pixbuddy_user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `dl-${crypto.randomUUID().slice(0, 10)}`,
      detail.id,
      activeVersion.id,
      activeVersion.version,
      clientId,
      deviceModel,
      clientVersion,
      userTier,
      status,
      Date.now(),
      account?.id ?? null
    );
  };

  // A. Minimum Client Version Check
  if (compareSemver(activeVersion.minClientVersion, clientVersion) > 0) {
    logDl('blocked_version');
    res.status(426).json({
      code: 'CLIENT_VERSION_TOO_LOW',
      error: `版本不兼容：该资源需要客户端 v${activeVersion.minClientVersion}，当前客户端为 v${clientVersion}。`,
      minClientVersion: activeVersion.minClientVersion,
    });
    return;
  }

  // B. Plugin Capability Safety Check
  const unsupportedCaps = activeVersion.requiredCapabilities.filter((cap) => {
    if (!supportedCapabilities.includes(cap)) return true;
    const pluginRow = db.prepare('SELECT supported_in_runtime, enabled FROM plugin_configs WHERE plugin_key = ?').get(cap) as
      | { supported_in_runtime: number; enabled: number }
      | undefined;
    return pluginRow ? pluginRow.supported_in_runtime === 0 || pluginRow.enabled === 0 : false;
  });

  if (unsupportedCaps.length > 0) {
    logDl('blocked_capability');
    res.status(422).json({
      code: 'UNSUPPORTED_CAPABILITY',
      error: `安全拦截：模板声明了当前客户端不支持的插件能力 [${unsupportedCaps.join(', ')}]。`,
      unsupportedCapabilities: unsupportedCaps,
    });
    return;
  }

  // C. Entitlement Check (Free / Pro / VIP)
  if ((TIER_RANK[userTier] ?? 0) < (TIER_RANK[detail.entitlement] ?? 0)) {
    logDl('blocked_entitlement');
    res.status(403).json({
      code: 'ENTITLEMENT_REQUIRED',
      error: `权益不足：该资源为 ${detail.entitlement.toUpperCase()} 会员专享，当前账号为 ${userTier.toUpperCase()}。`,
      requiredTier: detail.entitlement,
    });
    return;
  }

  logDl('success');
  db.prepare('UPDATE resources SET downloads = downloads + 1 WHERE id = ?').run(detail.id);

  res.json({
    ok: true,
    resourceId: detail.id,
    kind: detail.kind,
    name: detail.name,
    versionId: activeVersion.id,
    version: activeVersion.version,
    checksum: activeVersion.checksum,
    sizeBytes: activeVersion.sizeBytes,
    entitlement: detail.entitlement,
    minClientVersion: activeVersion.minClientVersion,
    requiredCapabilities: activeVersion.requiredCapabilities,
    manifest: activeVersion.manifestJson,
    files: activeVersion.files,
    layouts: activeVersion.layouts,
    dependencies: activeVersion.dependencies,
    verifiedAt: Date.now(),
  });
});

// 6. Check Updates (never overwrites local user copies; returns available server updates)
clientRouter.post('/updates/check', (req, res) => {
  const { refs } = req.body as {
    refs?: Array<{ cloudTemplateId: string; cloudVersion: string }>;
  };
  if (!Array.isArray(refs)) {
    res.json({ updates: [] });
    return;
  }

  const updates: Array<{
    cloudTemplateId: string;
    name: string;
    currentVersion: string;
    latestVersion: string;
    changelog: string;
    checksum: string;
    status: string;
  }> = [];

  for (const ref of refs) {
    const detail = getResourceDetail(ref.cloudTemplateId);
    if (!detail) continue;
    if (detail.status !== 'published' || !detail.publishedVersion) {
      updates.push({
        cloudTemplateId: detail.id,
        name: detail.name,
        currentVersion: ref.cloudVersion,
        latestVersion: ref.cloudVersion,
        changelog: '该模板已在云端下架，您保存的本地独立作品不受影响。',
        checksum: '',
        status: 'unpublished_kept_local',
      });
      continue;
    }
    if (detail.publishedVersion !== ref.cloudVersion) {
      const pubVer = detail.versions.find((v) => v.id === detail.publishedVersionId);
      const direction = compareSemver(detail.publishedVersion, ref.cloudVersion) > 0 ? 'upgrade_available' : 'rolled_back';
      updates.push({
        cloudTemplateId: detail.id,
        name: detail.name,
        currentVersion: ref.cloudVersion,
        latestVersion: detail.publishedVersion,
        changelog:
          direction === 'rolled_back'
            ? `云端已回滚至稳定版 v${detail.publishedVersion}；您的本地独立作品不会被覆盖。`
            : `${pubVer?.changelog || `云端已发布 v${detail.publishedVersion}`}；您的本地独立作品不会被覆盖。`,
        checksum: pubVer?.checksum || detail.checksum,
        status: direction,
      });
    }
  }

  res.json({ updates });
});

// 7. Device Capability Table, Plugins & Widgets Sync
clientRouter.get('/devices/capabilities', (_req, res) => {
  const rows = db.prepare('SELECT * FROM device_specs WHERE active = 1 ORDER BY model ASC, orientation ASC').all() as Array<Record<string, unknown>>;
  res.json({
    devices: rows.map((s) => ({
      id: String(s.id),
      model: String(s.model),
      orientation: s.orientation,
      label: String(s.label),
      width: Number(s.width),
      height: Number(s.height),
      aspectRatio: String(s.aspect_ratio),
      maxFps: Number(s.max_fps),
      maxVideoBytes: Number(s.max_video_bytes),
      supportedFormats: JSON.parse(String(s.supported_formats_json)),
    })),
  });
});

clientRouter.get('/plugins', (_req, res) => {
  const rows = db.prepare('SELECT * FROM plugin_configs WHERE enabled = 1').all() as Array<Record<string, unknown>>;
  res.json({
    plugins: rows.map((p) => ({
      id: String(p.id),
      key: String(p.plugin_key),
      name: String(p.name),
      version: String(p.version),
      category: String(p.category),
      description: String(p.description),
      requiredPermissions: JSON.parse(String(p.required_permissions_json)),
      minClientVersion: String(p.min_client_version),
      supportedDevices: JSON.parse(String(p.supported_devices_json)),
      performanceTier: String(p.performance_tier),
      supportedInRuntime: Boolean(p.supported_in_runtime),
      unsupportedReason: p.unsupported_reason ? String(p.unsupported_reason) : undefined,
      defaultW: Number(p.default_w),
      defaultH: Number(p.default_h),
      defaultAccent: String(p.default_accent),
      defaultConfig: JSON.parse(String(p.default_config_json)),
      declarativeOnlyNote: String(p.declarative_only_note),
    })),
  });
});

clientRouter.get('/widgets', (_req, res) => {
  const rows = db.prepare('SELECT * FROM widget_presets WHERE enabled = 1').all() as Array<Record<string, unknown>>;
  res.json({
    widgets: rows.map((w) => ({
      id: String(w.id),
      type: String(w.widget_type),
      name: String(w.name),
      version: String(w.version),
      description: String(w.description),
      dataSource: String(w.data_source),
      supportedDevices: JSON.parse(String(w.supported_devices_json)),
      performanceCost: String(w.performance_cost),
      editableParams: JSON.parse(String(w.editable_params_json)),
      defaultW: Number(w.default_w),
      defaultH: Number(w.default_h),
      defaultAccent: String(w.default_accent),
      defaultConfig: JSON.parse(String(w.default_config_json)),
    })),
  });
});
