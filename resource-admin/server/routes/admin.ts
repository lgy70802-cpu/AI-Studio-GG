import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import multer from 'multer';
import JSZip from 'jszip';
import type { AdminRole, D92ThemePackageV2, EntitlementTier, ResourceStatus } from '../../src/shared/types.js';
import { db, runTransaction } from '../db/database.js';
import { hashPassword, requireAuth, requireRole, writeAuditLog } from '../services/auth.js';
import { processUploadedBuffer } from '../services/fileProcessor.js';
import {
  attachTagsToResource,
  createResourceFromProcessedUpload,
  getResourceDetail,
  publishVersion,
  queryResources,
  rollbackToVersion,
} from '../services/resourceRepo.js';
import { cosEnabled, cosStatus, syncCosCatalog, trackCosPublication } from '../services/cosPublisher.js';
import { getStorageFileAbsolutePath, getUploadSessionDir, saveObjectBuffer, saveThumbBuffer } from '../services/storage.js';
import { parseThemePackageBuffer, validateAndUpgradeThemeJson } from '../services/templatePackage.js';

export const adminRouter = Router();
adminRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 250 * 1024 * 1024,
    files: 120,
  },
});

// 1. Dashboard Overview
adminRouter.get('/cos-publish', (_req, res) => { res.json(cosStatus()); });
adminRouter.post('/cos-publish/retry', requireRole(['super_admin', 'operator', 'reviewer']), async (_req, res) => {
  try { await syncCosCatalog(); res.json(cosStatus()); }
  catch { res.status(502).json({ error: 'COS 同步失败：' + cosStatus().error }); }
});

adminRouter.post('/resources/:id/versions/:vid/cos-cover', requireRole(['super_admin', 'operator']), upload.single('file'), async (req, res) => {
  const resource = getResourceDetail(req.params.id);
  if (!resource || !['image', 'video'].includes(resource.kind) ||
      !resource.versions.some(version => version.id === req.params.vid) || !req.file || req.file.size > 8 * 1024 * 1024 ||
      !/\.(png|jpe?g)$/i.test(req.file.originalname)) {
    res.status(400).json({ error: '请选择该版本的 PNG 或 JPEG 封面（最多 8 MiB）。' });
    return;
  }
  try {
    const cover = await processUploadedBuffer(req.file.buffer, req.file.originalname);
    if (cover.kind !== 'image' || !cover.width || !cover.height) throw new Error('封面图片无法识别。');
    db.prepare(`INSERT INTO pixbuddy_cos_covers VALUES (?,?,?,?,?,?) ON CONFLICT(version_id) DO UPDATE SET
      storage_key=excluded.storage_key,sha256=excluded.sha256,mime_type=excluded.mime_type,size_bytes=excluded.size_bytes,ext=excluded.ext`)
      .run(req.params.vid, cover.storageKey, cover.sha256, cover.mimeType, cover.sizeBytes, cover.ext);
    if (resource.publishedVersionId === req.params.vid) {
      try { await syncCosCatalog(); }
      catch { res.status(502).json({ error: '封面已保存，COS 同步失败：' + cosStatus().error }); return; }
    }
    res.json({ ok: true, previewUrl: '/api/storage/' + cover.storageKey });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : '封面上传失败。' });
  }
});

adminRouter.use((req, res, next) => {
  const resourceRoute = /^\/resources\/([^/]+)(?:\/(versions(?:\/[^/]+\/publish)?|unpublish|rollback))?$/.exec(req.path);
  const batch = req.method === 'POST' && req.path === '/resources/batch';
  const uploadRoute = req.method === 'POST' && /^\/uploads\/(direct|chunk\/[^/]+\/complete)$/.test(req.path);
  if (!cosEnabled() || (!batch && !uploadRoute &&
      !(resourceRoute && (req.method === 'PATCH' || req.method === 'POST')))) { next(); return; }
  const send = res.json.bind(res);
  res.json = body => {
    const immediate = req.body?.publishImmediately === true || req.body?.publishImmediately === 'true';
    const action = resourceRoute?.[2];
    const publish = action === 'rollback' || action?.endsWith('/publish') || (action === 'versions' && immediate);
    const changed = batch ? ['publish', 'unpublish', 'set_entitlement'].includes(req.body?.action)
      : uploadRoute ? immediate : req.method === 'PATCH' || publish || action === 'unpublish';
    if (res.statusCode >= 300 || !changed) return send(body);
    try {
      if (batch && req.body.action === 'publish') trackCosPublication(req.body.resourceIds);
      else if (uploadRoute) trackCosPublication(body.results ? body.results.filter((item: {ok: boolean}) => item.ok)
        .map((item: {resourceId: string}) => item.resourceId) : [body.resource?.id]);
      else if (publish) trackCosPublication([resourceRoute![1]]);
      void syncCosCatalog().then(() => send(body), () => {
        res.status(502);
        send({ error: '本地变更已保存，COS 同步失败。请在发布管理中重试。' + cosStatus().error });
      });
    } catch {
      res.status(500);
      send({ error: '本地变更已保存，无法记录 COS 发布任务。' });
    }
    return res;
  };
  next();
});

adminRouter.post('/builtin-export', requireRole(['super_admin', 'operator']), async (req, res) => {
  const { appVersion, selections } = req.body ?? {};
  if (typeof appVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(appVersion) ||
      !Array.isArray(selections) || !selections.length || selections.length > 30) {
    res.status(400).json({ error: '请填写安装包版本，并选择 1 至 30 个资源版本。' });
    return;
  }
  const zip = new JSZip();
  const resources = [];
  const seen = new Set<string>();
  let total = 0;
  try {
    for (const selection of selections) {
      if (typeof selection?.resourceId !== 'string' || typeof selection.versionId !== 'string' ||
          seen.has(selection.resourceId)) throw new Error('每个资源只能选择一个版本。');
      seen.add(selection.resourceId);
      const resource = getResourceDetail(selection.resourceId);
      const version = resource?.versions.find(item => item.id === selection.versionId);
      if (!resource || !version?.immutable || resource.entitlement !== 'free' ||
          !['image', 'video', 'template'].includes(resource.kind)) {
        throw new Error('仅支持已发布过的免费壁纸、视频和模板版本。');
      }
      const kind = resource.kind;
      const file = version.files?.find(item => item.role === (kind === 'template' ? 'package' : 'primary'));
      if (!file || !/^[a-f0-9]{64}$/i.test(file.sha256)) throw new Error('资源主文件或校验值缺失。');
      const ext = file.ext.toLowerCase();
      const allowed = kind === 'image' ? /^\.(png|jpe?g|bmp|gif)$/ : kind === 'video' ? /^(\.mp4|\.m4v)$/ : /^\.d92pkg$/;
      if (!allowed.test(ext) || (kind !== 'template' && (!file.width || !file.height)) ||
          (kind === 'video' && !file.durationSec)) throw new Error('资源格式或元数据不适合内置。');
      const manifest = version.manifestJson as Partial<D92ThemePackageV2> | null;
      if (kind === 'template' && (!manifest || version.dependencies?.length || version.requiredCapabilities.length ||
          manifest.schema_version !== '2.0.0' || !['color', 'gradient'].includes(manifest.bg?.kind ?? '') ||
          !Array.isArray(manifest.master) || !manifest.master.every(element => ['clock', 'date', 'text', 'shape'].includes(String(element?.kind))) ||
          !Array.isArray(manifest.layouts) || !manifest.layouts.length || manifest.layouts.some(layout => !layout.follow))) {
        throw new Error('内置模板须为无外部依赖的基础模板。');
      }
      total += file.sizeBytes;
      if (total > 200 * 1024 * 1024) throw new Error('内置资源总大小不能超过 200 MiB。');
      const bytes = await fs.promises.readFile(getStorageFileAbsolutePath(file.storageKey));
      if (bytes.length !== file.sizeBytes || crypto.createHash('sha256').update(bytes).digest('hex') !== file.sha256.toLowerCase()) {
        throw new Error('资源文件校验失败。');
      }
      const asset = file.sha256.toLowerCase() + ext;
      zip.file('assets/' + asset, bytes);
      resources.push({ id: resource.id, name: resource.name, kind, version: version.version, asset,
        sha256: file.sha256.toLowerCase(), width: file.width, height: file.height, durationSec: file.durationSec,
        manifest: kind === 'template' ? manifest : undefined });
    }
    zip.file('manifest.json', JSON.stringify({ schemaVersion: 1, appVersion, resources }, null, 2));
    const archive = await zip.generateAsync({ type: 'nodebuffer' });
    res.attachment('pixbuddy-builtin-' + appVersion + '.zip').type('application/zip').send(archive);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : '导出失败。' });
  }
});

adminRouter.get('/dashboard', (_req, res) => {
  const counts = db.prepare(`
    SELECT
      COUNT(*) as totalResources,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) as publishedCount,
      SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) as draftCount,
      SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) as pendingReviewCount,
      SUM(CASE WHEN kind = 'template' THEN 1 ELSE 0 END) as templateCount,
      COALESCE(SUM(downloads), 0) as totalDownloads
    FROM resources
  `).get() as Record<string, number>;

  const storage = db.prepare(`
    SELECT COALESCE(SUM(size_bytes), 0) as totalBytes, COUNT(*) as fileCount
    FROM resource_files
  `).get() as { totalBytes: number; fileCount: number };

  const recentUploads = db.prepare(`
    SELECT * FROM upload_sessions ORDER BY updated_at DESC LIMIT 6
  `).all() as Array<Record<string, unknown>>;

  const recentAudits = db.prepare(`
    SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8
  `).all() as Array<Record<string, unknown>>;

  const recentDownloads = db.prepare(`
    SELECT dr.*, r.name as resource_name
    FROM download_records dr
    LEFT JOIN resources r ON r.id = dr.resource_id
    ORDER BY dr.created_at DESC LIMIT 8
  `).all() as Array<Record<string, unknown>>;

  res.json({
    counts,
    storage,
    recentUploads: recentUploads.map(mapUploadTask),
    recentAudits: recentAudits.map(mapAuditLog),
    recentDownloads: recentDownloads.map(mapDownloadRecord),
  });
});

// 2. Resources List / Search / Filter / Batch / Detail
adminRouter.get('/resources', (req, res) => {
  const result = queryResources({
    kind: req.query.kind as string | undefined,
    status: req.query.status as string | undefined,
    categoryId: req.query.categoryId as string | undefined,
    tag: req.query.tag as string | undefined,
    deviceModel: req.query.deviceModel as string | undefined,
    orientation: req.query.orientation as string | undefined,
    resolution: req.query.resolution as string | undefined,
    entitlement: req.query.entitlement as string | undefined,
    search: req.query.search as string | undefined,
    sort: req.query.sort as string | undefined,
    page: req.query.page ? Number(req.query.page) : 1,
    limit: req.query.limit ? Number(req.query.limit) : 24,
    onlyPublished: false,
  });
  res.json(result);
});

adminRouter.get('/resources/:id', (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '资源不存在。' });
    return;
  }
  res.json(detail);
});

adminRouter.patch('/resources/:id', requireRole(['super_admin', 'operator', 'reviewer']), (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '资源不存在。' });
    return;
  }
  const body = req.body as {
    name?: string;
    description?: string;
    categoryId?: string | null;
    entitlement?: EntitlementTier;
    featured?: boolean;
    supportedDevices?: string[];
    supportedResolutions?: string[];
    tags?: string[];
    accentHex?: string;
  };

  runTransaction(() => {
    db.prepare(`
      UPDATE resources
      SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        category_id = COALESCE(?, category_id),
        entitlement = COALESCE(?, entitlement),
        featured = COALESCE(?, featured),
        supported_devices_json = COALESCE(?, supported_devices_json),
        supported_resolutions_json = COALESCE(?, supported_resolutions_json),
        accent_hex = COALESCE(?, accent_hex),
        updated_at = ?
      WHERE id = ?
    `).run(
      body.name?.trim() ?? null,
      body.description ?? null,
      body.categoryId !== undefined ? body.categoryId : null,
      body.entitlement ?? null,
      body.featured !== undefined ? (body.featured ? 1 : 0) : null,
      body.supportedDevices ? JSON.stringify(body.supportedDevices) : null,
      body.supportedResolutions ? JSON.stringify(body.supportedResolutions) : null,
      body.accentHex ?? null,
      Date.now(),
      detail.id
    );
    if (Array.isArray(body.tags)) {
      attachTagsToResource(detail.id, body.tags);
    }
  });

  writeAuditLog(req.authUser!, 'RESOURCE_UPDATE', 'resource', detail.id, body, req.ip || '');
  res.json(getResourceDetail(detail.id));
});

adminRouter.post('/resources/batch', requireRole(['super_admin', 'operator', 'reviewer']), (req, res) => {
  const { resourceIds, action, categoryId, tags, entitlement } = req.body as {
    resourceIds: string[];
    action: 'set_category' | 'add_tags' | 'set_entitlement' | 'publish' | 'unpublish' | 'submit_review';
    categoryId?: string;
    tags?: string[];
    entitlement?: EntitlementTier;
  };

  if (!Array.isArray(resourceIds) || resourceIds.length === 0) {
    res.status(400).json({ error: '请先选择要批量操作的资源。' });
    return;
  }

  const now = Date.now();
  let affected = 0;

  runTransaction(() => {
    for (const rid of resourceIds) {
      const detail = getResourceDetail(rid);
      if (!detail) continue;
      if (action === 'set_category' && categoryId) {
        db.prepare('UPDATE resources SET category_id = ?, updated_at = ? WHERE id = ?').run(categoryId, now, rid);
        affected++;
      } else if (action === 'add_tags' && Array.isArray(tags)) {
        const merged = Array.from(new Set([...detail.tags, ...tags]));
        attachTagsToResource(rid, merged);
        db.prepare('UPDATE resources SET updated_at = ? WHERE id = ?').run(now, rid);
        affected++;
      } else if (action === 'set_entitlement' && entitlement) {
        db.prepare('UPDATE resources SET entitlement = ?, updated_at = ? WHERE id = ?').run(entitlement, now, rid);
        affected++;
      } else if (action === 'submit_review') {
        const latestVer = detail.versions[0];
        if (latestVer && latestVer.status === 'draft') {
          db.prepare("UPDATE resource_versions SET status = 'pending_review' WHERE id = ?").run(latestVer.id);
          db.prepare("UPDATE resources SET status = 'pending_review', updated_at = ? WHERE id = ?").run(now, rid);
          affected++;
        }
      } else if (action === 'publish') {
        const targetVer = detail.versions[0];
        if (targetVer) {
          publishVersion(rid, targetVer.id, req.authUser!.email);
          affected++;
        }
      } else if (action === 'unpublish') {
        db.prepare("UPDATE resources SET status = 'unpublished', published_version_id = NULL, updated_at = ? WHERE id = ?").run(now, rid);
        affected++;
      }
    }
  });

  writeAuditLog(req.authUser!, `RESOURCE_BATCH_${action.toUpperCase()}`, 'resource_batch', `${resourceIds.length}`, { resourceIds, action, affected }, req.ip || '');
  res.json({ ok: true, affected });
});

// 3. Create / Bump / Publish / Unpublish / Rollback Template & Resource Versions
adminRouter.post('/templates/create', requireRole(['super_admin', 'operator']), (req, res) => {
  try {
    const body = req.body as {
      manifest?: unknown;
      categoryId?: string;
      tags?: string[];
      publishImmediately?: boolean;
    };
    const { manifest } = validateAndUpgradeThemeJson(body.manifest ?? req.body);
    const jsonBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
    const saved = saveObjectBuffer(jsonBuffer, '.d92theme.json');
    const svgPreview = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160" viewBox="0 0 480 160"><rect width="480" height="160" fill="${manifest.bg.g1 || '#0F172A'}"/><text x="24" y="82" fill="#F8FAFC" font-family="Plus Jakarta Sans,sans-serif" font-size="20" font-weight="700">${manifest.name.replace(/[<>&]/g, '')}</text><text x="24" y="114" fill="#94A3B8" font-family="JetBrains Mono,monospace" font-size="12">v${manifest.version} · ${manifest.supported_devices.join('/')}</text></svg>`,
      'utf8'
    );
    const thumbKey = saveThumbBuffer(svgPreview, saved.sha256, '.svg');

    const created = createResourceFromProcessedUpload({
      name: manifest.name,
      description: manifest.description,
      categoryId: body.categoryId || 'cat-clock',
      entitlement: manifest.entitlement,
      tags: body.tags || ['D92', 'D69'],
      publishImmediately: Boolean(body.publishImmediately),
      actorEmail: req.authUser!.email,
      fileName: `${manifest.template_id}.d92theme.json`,
      processed: {
        kind: 'template',
        ext: '.json',
        mimeType: 'application/json',
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        width: 1920,
        height: 462,
        durationSec: null,
        orientation: 'landscape',
        matchedDevices: manifest.supported_devices,
        matchedResolutions: manifest.supported_resolutions,
        storageKey: saved.storageKey,
        thumbKey,
        sanitized: true,
        licenseInfo: 'Official Template',
      },
      parsedTemplate: { manifest, extractedFiles: [], legacyMigrated: false },
    });

    writeAuditLog(req.authUser!, 'TEMPLATE_CREATE', 'resource', created.resourceId, { version: manifest.version, published: Boolean(body.publishImmediately) }, req.ip || '');
    res.status(201).json(getResourceDetail(created.resourceId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '模板创建失败。' });
  }
});

adminRouter.post('/resources/:id/versions', requireRole(['super_admin', 'operator']), upload.single('file'), async (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '资源不存在。' });
    return;
  }
  const { version, changelog, minClientVersion, manifestPatch, publishImmediately } = req.body as {
    version?: string;
    changelog?: string;
    minClientVersion?: string;
    manifestPatch?: Partial<D92ThemePackageV2>;
    publishImmediately?: boolean;
  };

  const latest = detail.versions[0];
  let files = latest?.files ?? [];
  let replacementChecksum: string | undefined;
  let replacementSize: number | undefined;
  if (req.file) {
    if (detail.kind !== 'image' && detail.kind !== 'video') {
      res.status(400).json({ error: '仅壁纸和视频版本支持替换文件。' });
      return;
    }
    const fileName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    try {
      const asset = await processUploadedBuffer(req.file.buffer, fileName);
      const allowed = detail.kind === 'video' ? /^[.](mp4|m4v|mov|webm)$/i : /^[.](png|jpe?g|bmp|gif)$/i;
      if (asset.kind !== detail.kind || !allowed.test(asset.ext)
        || !asset.width || !asset.height || asset.width > 16384 || asset.height > 16384
        || asset.width * asset.height > 24_000_000 || asset.sizeBytes > (detail.kind === 'video' ? 250 : 50) * 1024 * 1024) {
        res.status(400).json({ error: '请选择与原资源类型一致且尺寸和大小符合要求的文件。' });
        return;
      }
      const primary = files.find(file => file.role === 'primary');
      if (!primary) {
        res.status(400).json({ error: '该壁纸缺少原始主文件。' });
        return;
      }
      files = [{
        ...primary, ...asset, fileName, role: 'primary',
        thumbUrl: asset.thumbKey ? '/api/storage/' + asset.thumbKey : null,
      }];
      replacementChecksum = asset.sha256;
      replacementSize = asset.sizeBytes;
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : '壁纸处理失败。' });
      return;
    }
  }
  if (req.file && version && !/^\d+\.\d+\.\d+$/.test(version)) {
    res.status(400).json({ error: '版本号请输入如 1.0.1 的三段数字。' });
    return;
  }
  const shouldPublish = publishImmediately === true || String(publishImmediately) === 'true';
  const parts = (latest?.version || '1.0.0').split('.').map(Number);
  const nextVer = version && /^\d+\.\d+\.\d+$/.test(version) ? version : `${parts[0] || 1}.${(parts[1] || 0) + 1}.0`;

  if (db.prepare('SELECT 1 FROM resource_versions WHERE resource_id = ? AND version = ?').get(detail.id, nextVer)) {
    res.status(409).json({ error: '版本号已存在。' });
    return;
  }

  const baseManifest = latest?.manifestJson ? structuredClone(latest.manifestJson) as D92ThemePackageV2 : null;
  const nextManifest = baseManifest
    ? {
        ...baseManifest,
        ...(manifestPatch || {}),
        version: nextVer,
        min_client_version: minClientVersion || baseManifest.min_client_version,
      }
    : null;

  const checksumSource = nextManifest ? JSON.stringify(nextManifest) : `${detail.id}:${nextVer}:${Date.now()}`;
  const checksum = replacementChecksum ?? crypto.createHash('sha256').update(checksumSource).digest('hex');
  const verId = `ver-${crypto.randomUUID().slice(0, 10)}`;
  const now = Date.now();

  try {
    runTransaction(() => {
      db.prepare(`
        INSERT INTO resource_versions (id, resource_id, version, schema_version, min_client_version, status, immutable, changelog, checksum, size_bytes, required_capabilities_json, manifest_json, created_by, reviewed_by, published_at, created_at)
        VALUES (?, ?, ?, ?, ?, 'draft', 0, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)
      `).run(
        verId,
        detail.id,
        nextVer,
        latest?.schemaVersion || '2.0.0',
        minClientVersion || latest?.minClientVersion || '2.0.0',
        changelog || `版本更新至 ${nextVer}`,
        checksum,
        replacementSize ?? (latest?.sizeBytes || 1024),
        JSON.stringify(nextManifest?.required_capabilities || latest?.requiredCapabilities || []),
        nextManifest ? JSON.stringify(nextManifest) : null,
        req.authUser!.email,
        now
      );

      // Clone files from previous version so new immutable version remains self-contained
      if (files.length) {
        for (const f of files) {
          db.prepare(`
            INSERT INTO resource_files (id, version_id, role, file_name, mime_type, ext, size_bytes, sha256, width, height, duration_sec, orientation, storage_key, thumb_key, license_info, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            `file-${crypto.randomUUID().slice(0, 10)}`,
            verId,
            f.role,
            f.fileName,
            f.mimeType,
            f.ext,
            f.sizeBytes,
            f.sha256,
            f.width,
            f.height,
            f.durationSec,
            f.orientation,
            f.storageKey,
            f.thumbUrl ? f.thumbUrl.replace('/api/storage/', '') : null,
            f.licenseInfo || null,
            now
          );
        }
      }

      if (shouldPublish) {
        publishVersion(detail.id, verId, req.authUser!.email);
      } else {
        db.prepare('UPDATE resources SET updated_at = ? WHERE id = ?').run(now, detail.id);
      }
    });
  } catch (error) {
    res.status(500).json({ error: '无法保存资源版本。' });
    return;
  }
  writeAuditLog(req.authUser!, 'RESOURCE_VERSION_CREATE', 'resource', detail.id, { versionId: verId, version: nextVer, publishImmediately: shouldPublish }, req.ip || '');
  res.status(201).json(getResourceDetail(detail.id));
});

adminRouter.post('/resources/:id/versions/:vid/submit-review', requireRole(['super_admin', 'operator']), (req, res) => {
  const detail = getResourceDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '资源不存在。' });
    return;
  }
  db.prepare("UPDATE resource_versions SET status = 'pending_review' WHERE id = ? AND resource_id = ?").run(req.params.vid, detail.id);
  db.prepare("UPDATE resources SET status = 'pending_review', updated_at = ? WHERE id = ?").run(Date.now(), detail.id);
  writeAuditLog(req.authUser!, 'RESOURCE_SUBMIT_REVIEW', 'resource_version', req.params.vid, { resourceId: detail.id }, req.ip || '');
  res.json(getResourceDetail(detail.id));
});

adminRouter.post('/resources/:id/versions/:vid/publish', requireRole(['super_admin', 'reviewer', 'operator']), (req, res) => {
  try {
    publishVersion(req.params.id, req.params.vid, req.authUser!.email);
    writeAuditLog(req.authUser!, 'RESOURCE_PUBLISH', 'resource_version', req.params.vid, { resourceId: req.params.id }, req.ip || '');
    res.json(getResourceDetail(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '发布失败。' });
  }
});

adminRouter.post('/resources/:id/unpublish', requireRole(['super_admin', 'reviewer', 'operator']), (req, res) => {
  const now = Date.now();
  db.prepare("UPDATE resources SET status = 'unpublished', published_version_id = NULL, updated_at = ? WHERE id = ?").run(now, req.params.id);
  db.prepare("UPDATE resource_versions SET status = 'unpublished' WHERE resource_id = ? AND status = 'published'").run(req.params.id);
  writeAuditLog(req.authUser!, 'RESOURCE_UNPUBLISH', 'resource', req.params.id, {}, req.ip || '');
  res.json(getResourceDetail(req.params.id));
});

adminRouter.post('/resources/:id/rollback', requireRole(['super_admin', 'reviewer']), (req, res) => {
  const { targetVersionId } = req.body as { targetVersionId?: string };
  if (!targetVersionId) {
    res.status(400).json({ error: '请指定回滚目标版本 ID。' });
    return;
  }
  try {
    const result = rollbackToVersion(req.params.id, targetVersionId, req.authUser!.email);
    writeAuditLog(req.authUser!, 'RESOURCE_ROLLBACK', 'resource', req.params.id, { targetVersionId, version: result.version }, req.ip || '');
    res.json(getResourceDetail(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '版本回滚失败。' });
  }
});

// 4. Direct Multi-file Upload & Chunked Resumable Upload
adminRouter.post('/uploads/direct', requireRole(['super_admin', 'operator']), upload.array('files', 120), async (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files || files.length === 0) {
    res.status(400).json({ error: '未收到上传文件。' });
    return;
  }

  const categoryId = typeof req.body.categoryId === 'string' && req.body.categoryId ? req.body.categoryId : null;
  const entitlement = (['free', 'pro', 'vip'].includes(req.body.entitlement) ? req.body.entitlement : 'free') as EntitlementTier;
  const publishImmediately = req.body.publishImmediately === 'true' || req.body.publishImmediately === true;
  const licenseInfo = typeof req.body.licenseInfo === 'string' ? req.body.licenseInfo : undefined;
  const rawTags = typeof req.body.tags === 'string'
    ? req.body.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
    : [];

  const results: Array<{
    fileName: string;
    ok: boolean;
    resourceId?: string;
    versionId?: string;
    kind?: string;
    width?: number | null;
    height?: number | null;
    orientation?: string | null;
    error?: string;
  }> = [];

  for (const file of files) {
    const cleanName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const displayFileName = /[\u4e00-\u9fa5]/.test(file.originalname) ? file.originalname : cleanName;
    const taskId = `upl-${crypto.randomUUID().slice(0, 10)}`;
    const now = Date.now();
    try {
      const ext = path.extname(displayFileName).toLowerCase();
      let parsedTemplate;
      if (ext === '.json' || ext === '.mirabox' || ext === '.d92pkg' || ext === '.zip') {
        parsedTemplate = await parseThemePackageBuffer(file.buffer, displayFileName);
      }

      const processed = await processUploadedBuffer(file.buffer, displayFileName, { licenseInfo });
      const created = createResourceFromProcessedUpload({
        name: parsedTemplate?.manifest.name || path.basename(displayFileName, ext),
        description: parsedTemplate?.manifest.description || `通过 WEB 后台上传 (${displayFileName})`,
        categoryId,
        entitlement,
        tags: rawTags,
        publishImmediately,
        actorEmail: req.authUser!.email,
        fileName: displayFileName,
        processed,
        parsedTemplate,
      });

      db.prepare(`
        INSERT INTO upload_sessions (id, file_name, mime_type, total_size, chunk_size, total_chunks, uploaded_chunks_json, status, error_message, detected_kind, detected_width, detected_height, detected_orientation, sha256, resource_id, version_id, thumb_key, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, '[0]', 'completed', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        taskId, displayFileName, processed.mimeType, file.size, file.size,
        processed.kind, processed.width, processed.height, processed.orientation,
        processed.sha256, created.resourceId, created.versionId, processed.thumbKey,
        req.authUser!.email, now, now
      );

      results.push({
        fileName: displayFileName,
        ok: true,
        resourceId: created.resourceId,
        versionId: created.versionId,
        kind: processed.kind,
        width: processed.width,
        height: processed.height,
        orientation: processed.orientation,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '文件解析失败';
      db.prepare(`
        INSERT INTO upload_sessions (id, file_name, mime_type, total_size, chunk_size, total_chunks, uploaded_chunks_json, status, error_message, detected_kind, detected_width, detected_height, detected_orientation, sha256, resource_id, version_id, thumb_key, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, '[]', 'failed', ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?)
      `).run(taskId, displayFileName, file.mimetype, file.size, file.size, msg, req.authUser!.email, now, now);

      results.push({ fileName: displayFileName, ok: false, error: msg });
    }
  }

  writeAuditLog(req.authUser!, 'UPLOAD_DIRECT_BATCH', 'upload', `${files.length}`, { succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }, req.ip || '');
  res.json({ results });
});

adminRouter.get('/uploads/tasks', (_req, res) => {
  const rows = db.prepare('SELECT * FROM upload_sessions ORDER BY updated_at DESC LIMIT 100').all() as Array<Record<string, unknown>>;
  res.json({ tasks: rows.map(mapUploadTask) });
});

adminRouter.post('/uploads/chunk/init', requireRole(['super_admin', 'operator']), (req, res) => {
  const { fileName, mimeType, totalSize, chunkSize } = req.body as {
    fileName: string;
    mimeType?: string;
    totalSize: number;
    chunkSize?: number;
  };
  if (!fileName || !totalSize || totalSize <= 0 || totalSize > 500 * 1024 * 1024) {
    res.status(400).json({ error: '无效的文件大小或文件名（单文件上限 500MB）。' });
    return;
  }
  const cSize = Math.min(Math.max(Number(chunkSize) || 512 * 1024, 64 * 1024), 8 * 1024 * 1024);
  const totalChunks = Math.ceil(totalSize / cSize);
  const id = `chk-${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();
  getUploadSessionDir(id);

  db.prepare(`
    INSERT INTO upload_sessions (id, file_name, mime_type, total_size, chunk_size, total_chunks, uploaded_chunks_json, status, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '[]', 'uploading', ?, ?, ?)
  `).run(id, fileName, mimeType || 'application/octet-stream', totalSize, cSize, totalChunks, req.authUser!.email, now, now);

  res.status(201).json({ uploadId: id, chunkSize: cSize, totalChunks });
});

adminRouter.post(
  '/uploads/chunk/:id/part',
  requireRole(['super_admin', 'operator']),
  express.raw({ type: 'application/octet-stream', limit: '10mb' }),
  (req, res) => {
    const row = db.prepare('SELECT * FROM upload_sessions WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: '上传任务不存在。' });
      return;
    }
    const index = Number(req.query.index);
    if (!Number.isInteger(index) || index < 0 || index >= Number(row.total_chunks)) {
      res.status(400).json({ error: '无效的分片索引。' });
      return;
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    const dir = getUploadSessionDir(String(row.id));
    fs.writeFileSync(path.join(dir, `part-${index}`), buf);

    const uploaded = new Set<number>(JSON.parse(String(row.uploaded_chunks_json || '[]')));
    uploaded.add(index);
    const arr = Array.from(uploaded).sort((a, b) => a - b);
    db.prepare("UPDATE upload_sessions SET uploaded_chunks_json = ?, status = 'uploading', error_message = NULL, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(arr), Date.now(), String(row.id));

    res.json({ uploadId: row.id, uploadedChunks: arr, totalChunks: Number(row.total_chunks) });
  }
);

adminRouter.post('/uploads/chunk/:id/complete', requireRole(['super_admin', 'operator']), async (req, res) => {
  const row = db.prepare('SELECT * FROM upload_sessions WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: '上传任务不存在。' });
    return;
  }
  const uploaded: number[] = JSON.parse(String(row.uploaded_chunks_json || '[]'));
  const totalChunks = Number(row.total_chunks);
  if (uploaded.length < totalChunks) {
    db.prepare("UPDATE upload_sessions SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?")
      .run(`分片不完整：已收到 ${uploaded.length}/${totalChunks} 片，请重试缺失分片。`, Date.now(), String(row.id));
    res.status(400).json({ error: `分片不完整 (${uploaded.length}/${totalChunks})` });
    return;
  }

  db.prepare("UPDATE upload_sessions SET status = 'processing', updated_at = ? WHERE id = ?").run(Date.now(), String(row.id));
  const dir = getUploadSessionDir(String(row.id));
  const buffers: Buffer[] = [];
  for (let i = 0; i < totalChunks; i++) {
    buffers.push(fs.readFileSync(path.join(dir, `part-${i}`)));
  }
  const fullBuffer = Buffer.concat(buffers);
  const fileName = String(row.file_name);
  const ext = path.extname(fileName).toLowerCase();

  const { name, description, categoryId, entitlement, tags, publishImmediately, licenseInfo } = req.body as {
    name?: string;
    description?: string;
    categoryId?: string;
    entitlement?: EntitlementTier;
    tags?: string[];
    publishImmediately?: boolean;
    licenseInfo?: string;
  };

  try {
    let parsedTemplate;
    if (ext === '.json' || ext === '.mirabox' || ext === '.d92pkg' || ext === '.zip') {
      parsedTemplate = await parseThemePackageBuffer(fullBuffer, fileName);
    }
    const processed = await processUploadedBuffer(fullBuffer, fileName, { licenseInfo });
    const created = createResourceFromProcessedUpload({
      name: name?.trim() || parsedTemplate?.manifest.name || path.basename(fileName, ext),
      description: description || parsedTemplate?.manifest.description || `分片上传入库 (${fileName})`,
      categoryId: categoryId || null,
      entitlement: entitlement || 'free',
      tags: Array.isArray(tags) ? tags : [],
      publishImmediately: Boolean(publishImmediately),
      actorEmail: req.authUser!.email,
      fileName,
      processed,
      parsedTemplate,
    });

    db.prepare(`
      UPDATE upload_sessions
      SET status = 'completed', error_message = NULL, detected_kind = ?, detected_width = ?, detected_height = ?, detected_orientation = ?, sha256 = ?, resource_id = ?, version_id = ?, thumb_key = ?, updated_at = ?
      WHERE id = ?
    `).run(
      processed.kind, processed.width, processed.height, processed.orientation,
      processed.sha256, created.resourceId, created.versionId, processed.thumbKey,
      Date.now(), String(row.id)
    );

    fs.rmSync(dir, { recursive: true, force: true });
    writeAuditLog(req.authUser!, 'UPLOAD_CHUNK_COMPLETE', 'resource', created.resourceId, { fileName, sha256: processed.sha256 }, req.ip || '');
    res.json({ ok: true, resource: getResourceDetail(created.resourceId) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '文件校验失败';
    db.prepare("UPDATE upload_sessions SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?")
      .run(msg, Date.now(), String(row.id));
    res.status(400).json({ error: msg });
  }
});

adminRouter.post('/uploads/chunk/:id/retry', requireRole(['super_admin', 'operator']), (req, res) => {
  const row = db.prepare('SELECT * FROM upload_sessions WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: '上传任务不存在。' });
    return;
  }
  db.prepare("UPDATE upload_sessions SET status = 'uploading', error_message = NULL, updated_at = ? WHERE id = ?")
    .run(Date.now(), String(row.id));
  const updated = db.prepare('SELECT * FROM upload_sessions WHERE id = ?').get(String(row.id)) as Record<string, unknown>;
  res.json(mapUploadTask(updated));
});

// 5. Categories & Tags
adminRouter.get('/categories', (_req, res) => {
  const rows = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM resources r WHERE r.category_id = c.id OR r.sub_category_id = c.id) as resource_count
    FROM categories c
    ORDER BY c.sort_order ASC, c.name ASC
  `).all() as Array<Record<string, unknown>>;
  res.json({
    categories: rows.map((r) => ({
      id: String(r.id),
      parentId: r.parent_id ? String(r.parent_id) : null,
      kind: String(r.kind),
      slug: String(r.slug),
      name: String(r.name),
      description: String(r.description || ''),
      sortOrder: Number(r.sort_order || 0),
      enabled: Boolean(r.enabled),
      resourceCount: Number(r.resource_count || 0),
    })),
  });
});

adminRouter.post('/categories', requireRole(['super_admin', 'operator']), (req, res) => {
  const { name, slug, kind, parentId, description, sortOrder } = req.body as {
    name: string;
    slug?: string;
    kind?: string;
    parentId?: string | null;
    description?: string;
    sortOrder?: number;
  };
  if (!name?.trim()) {
    res.status(400).json({ error: '分类名称不能为空。' });
    return;
  }
  const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
  const finalSlug = (slug || name).trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-');
  db.prepare(`
    INSERT INTO categories (id, parent_id, kind, slug, name, description, sort_order, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, parentId || null, kind || 'template', finalSlug, name.trim(), description || '', Number(sortOrder) || 99);
  writeAuditLog(req.authUser!, 'CATEGORY_CREATE', 'category', id, { name }, req.ip || '');
  res.status(201).json({ id, name: name.trim(), slug: finalSlug });
});

adminRouter.patch('/categories/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  const { name, description, enabled, sortOrder } = req.body as {
    name?: string;
    description?: string;
    enabled?: boolean;
    sortOrder?: number;
  };
  db.prepare(`
    UPDATE categories
    SET name = COALESCE(?, name), description = COALESCE(?, description), enabled = COALESCE(?, enabled), sort_order = COALESCE(?, sort_order)
    WHERE id = ?
  `).run(name ?? null, description ?? null, enabled !== undefined ? (enabled ? 1 : 0) : null, sortOrder ?? null, req.params.id);
  writeAuditLog(req.authUser!, 'CATEGORY_UPDATE', 'category', req.params.id, req.body, req.ip || '');
  res.json({ ok: true });
});

adminRouter.delete('/categories/:id', requireRole(['super_admin']), (req, res) => {
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  writeAuditLog(req.authUser!, 'CATEGORY_DELETE', 'category', req.params.id, {}, req.ip || '');
  res.json({ ok: true });
});

adminRouter.get('/tags', (_req, res) => {
  const rows = db.prepare(`
    SELECT t.*, COUNT(rt.resource_id) as usage_count
    FROM tags t
    LEFT JOIN resource_tags rt ON rt.tag_id = t.id
    GROUP BY t.id
    ORDER BY usage_count DESC, t.name ASC
  `).all() as Array<Record<string, unknown>>;
  res.json({
    tags: rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      usageCount: Number(r.usage_count || 0),
    })),
  });
});

adminRouter.post('/tags', requireRole(['super_admin', 'operator']), (req, res) => {
  const { name } = req.body as { name: string };
  if (!name?.trim()) {
    res.status(400).json({ error: '标签名不能为空。' });
    return;
  }
  const clean = name.trim();
  const slug = clean.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-');
  const id = `tag-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT OR IGNORE INTO tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run(id, clean, slug, Date.now());
  res.status(201).json({ id, name: clean, slug });
});

adminRouter.delete('/tags/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  db.prepare('DELETE FROM tags WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// 6. Content Operations: Collections & Slots
adminRouter.get('/collections', (_req, res) => {
  const cols = db.prepare('SELECT * FROM collections ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  const items = db.prepare('SELECT * FROM collection_items ORDER BY sort_order ASC').all() as Array<{ collection_id: string; resource_id: string }>;
  const map = new Map<string, string[]>();
  for (const it of items) {
    const arr = map.get(it.collection_id) ?? [];
    arr.push(it.resource_id);
    map.set(it.collection_id, arr);
  }
  const slots = db.prepare('SELECT * FROM operation_slots ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  res.json({
    collections: cols.map((c) => ({
      id: String(c.id),
      slug: String(c.slug),
      title: String(c.title),
      subtitle: String(c.subtitle || ''),
      coverUrl: c.cover_url ? String(c.cover_url) : null,
      placement: String(c.placement),
      sortOrder: Number(c.sort_order),
      enabled: Boolean(c.enabled),
      resourceIds: map.get(String(c.id)) ?? [],
      updatedAt: Number(c.updated_at),
    })),
    slots: slots.map((s) => ({
      id: String(s.id),
      slotKey: String(s.slot_key),
      title: String(s.title),
      subtitle: String(s.subtitle || ''),
      targetType: String(s.target_type),
      targetId: String(s.target_id),
      deviceFilter: String(s.device_filter || 'ALL'),
      sortOrder: Number(s.sort_order),
      enabled: Boolean(s.enabled),
      startAt: s.start_at ? Number(s.start_at) : null,
      endAt: s.end_at ? Number(s.end_at) : null,
    })),
  });
});

adminRouter.post('/collections', requireRole(['super_admin', 'operator']), (req, res) => {
  const { title, subtitle, placement, resourceIds } = req.body as {
    title: string;
    subtitle?: string;
    placement?: string;
    resourceIds?: string[];
  };
  if (!title?.trim()) {
    res.status(400).json({ error: '合集标题不能为空。' });
    return;
  }
  const id = `col-${crypto.randomUUID().slice(0, 8)}`;
  const slug = `${title.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
  const now = Date.now();

  runTransaction(() => {
    db.prepare(`
      INSERT INTO collections (id, slug, title, subtitle, cover_url, placement, sort_order, enabled, updated_at)
      VALUES (?, ?, ?, ?, NULL, ?, 10, 1, ?)
    `).run(id, slug, title.trim(), subtitle || '', placement || 'featured_row', now);

    if (Array.isArray(resourceIds)) {
      const insertItem = db.prepare('INSERT OR IGNORE INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)');
      resourceIds.forEach((rid, idx) => insertItem.run(id, rid, idx + 1));
    }
  });
  writeAuditLog(req.authUser!, 'COLLECTION_CREATE', 'collection', id, { title }, req.ip || '');
  res.status(201).json({ id });
});

adminRouter.patch('/collections/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  const { title, subtitle, enabled, resourceIds } = req.body as {
    title?: string;
    subtitle?: string;
    enabled?: boolean;
    resourceIds?: string[];
  };
  runTransaction(() => {
    db.prepare(`
      UPDATE collections
      SET title = COALESCE(?, title), subtitle = COALESCE(?, subtitle), enabled = COALESCE(?, enabled), updated_at = ?
      WHERE id = ?
    `).run(title ?? null, subtitle ?? null, enabled !== undefined ? (enabled ? 1 : 0) : null, Date.now(), req.params.id);

    if (Array.isArray(resourceIds)) {
      db.prepare('DELETE FROM collection_items WHERE collection_id = ?').run(req.params.id);
      const insertItem = db.prepare('INSERT OR IGNORE INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)');
      resourceIds.forEach((rid, idx) => insertItem.run(req.params.id, rid, idx + 1));
    }
  });
  res.json({ ok: true });
});

adminRouter.patch('/slots/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  const { title, subtitle, enabled, deviceFilter } = req.body as {
    title?: string;
    subtitle?: string;
    enabled?: boolean;
    deviceFilter?: string;
  };
  db.prepare(`
    UPDATE operation_slots
    SET title = COALESCE(?, title), subtitle = COALESCE(?, subtitle), enabled = COALESCE(?, enabled), device_filter = COALESCE(?, device_filter)
    WHERE id = ?
  `).run(title ?? null, subtitle ?? null, enabled !== undefined ? (enabled ? 1 : 0) : null, deviceFilter ?? null, req.params.id);
  writeAuditLog(req.authUser!, 'SLOT_UPDATE', 'operation_slot', req.params.id, req.body, req.ip || '');
  res.json({ ok: true });
});

// 7. Widgets & Plugins Configuration
adminRouter.get('/widgets', (_req, res) => {
  const rows = db.prepare('SELECT * FROM widget_presets ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  res.json({
    widgets: rows.map((w) => ({
      id: String(w.id),
      widgetType: String(w.widget_type),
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
      enabled: Boolean(w.enabled),
    })),
  });
});

adminRouter.patch('/widgets/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  const { enabled, defaultAccent, defaultConfig } = req.body as {
    enabled?: boolean;
    defaultAccent?: string;
    defaultConfig?: Record<string, unknown>;
  };
  db.prepare(`
    UPDATE widget_presets
    SET enabled = COALESCE(?, enabled), default_accent = COALESCE(?, default_accent), default_config_json = COALESCE(?, default_config_json)
    WHERE id = ?
  `).run(enabled !== undefined ? (enabled ? 1 : 0) : null, defaultAccent ?? null, defaultConfig ? JSON.stringify(defaultConfig) : null, req.params.id);
  writeAuditLog(req.authUser!, 'WIDGET_CONFIG_UPDATE', 'widget_preset', req.params.id, req.body, req.ip || '');
  res.json({ ok: true });
});

adminRouter.get('/plugins', (_req, res) => {
  const rows = db.prepare('SELECT * FROM plugin_configs ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  res.json({
    plugins: rows.map((p) => ({
      id: String(p.id),
      pluginKey: String(p.plugin_key),
      name: String(p.name),
      version: String(p.version),
      category: String(p.category),
      description: String(p.description),
      requiredPermissions: JSON.parse(String(p.required_permissions_json)),
      minClientVersion: String(p.min_client_version),
      supportedDevices: JSON.parse(String(p.supported_devices_json)),
      performanceTier: String(p.performance_tier),
      supportedInRuntime: Boolean(p.supported_in_runtime),
      unsupportedReason: p.unsupported_reason ? String(p.unsupported_reason) : null,
      defaultW: Number(p.default_w),
      defaultH: Number(p.default_h),
      defaultAccent: String(p.default_accent),
      defaultConfig: JSON.parse(String(p.default_config_json)),
      declarativeOnlyNote: String(p.declarative_only_note),
      enabled: Boolean(p.enabled),
    })),
  });
});

adminRouter.patch('/plugins/:id', requireRole(['super_admin', 'operator']), (req, res) => {
  const { enabled, supportedInRuntime, minClientVersion, unsupportedReason } = req.body as {
    enabled?: boolean;
    supportedInRuntime?: boolean;
    minClientVersion?: string;
    unsupportedReason?: string | null;
  };
  db.prepare(`
    UPDATE plugin_configs
    SET enabled = COALESCE(?, enabled),
        supported_in_runtime = COALESCE(?, supported_in_runtime),
        min_client_version = COALESCE(?, min_client_version),
        unsupported_reason = COALESCE(?, unsupported_reason)
    WHERE id = ?
  `).run(
    enabled !== undefined ? (enabled ? 1 : 0) : null,
    supportedInRuntime !== undefined ? (supportedInRuntime ? 1 : 0) : null,
    minClientVersion ?? null,
    unsupportedReason !== undefined ? unsupportedReason : null,
    req.params.id
  );
  writeAuditLog(req.authUser!, 'PLUGIN_CONFIG_UPDATE', 'plugin_config', req.params.id, req.body, req.ip || '');
  res.json({ ok: true });
});

// 8. Users & Entitlements / Download Records
adminRouter.get('/users', requireRole(['super_admin', 'operator', 'reviewer']), (_req, res) => {
  const users = db.prepare('SELECT id, email, display_name, role, status, last_login_at, created_at FROM admin_users ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  const downloads = db.prepare(`
    SELECT dr.*, r.name as resource_name
    FROM download_records dr
    LEFT JOIN resources r ON r.id = dr.resource_id
    ORDER BY dr.created_at DESC LIMIT 80
  `).all() as Array<Record<string, unknown>>;
  res.json({
    users: users.map((u) => ({
      id: String(u.id),
      email: String(u.email),
      displayName: String(u.display_name),
      role: u.role as AdminRole,
      status: String(u.status),
      lastLoginAt: u.last_login_at ? Number(u.last_login_at) : null,
      createdAt: Number(u.created_at),
    })),
    downloads: downloads.map(mapDownloadRecord),
  });
});

adminRouter.post('/users', requireRole(['super_admin']), (req, res) => {
  const { email, displayName, role, password } = req.body as {
    email: string;
    displayName: string;
    role: AdminRole;
    password: string;
  };
  if (!email?.includes('@') || !password || password.length < 6) {
    res.status(400).json({ error: '请输入有效邮箱和至少 6 位密码。' });
    return;
  }
  const { hash, salt } = hashPassword(password);
  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO admin_users (id, email, display_name, role, password_hash, password_salt, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(id, email.trim().toLowerCase(), displayName.trim() || email, role || 'operator', hash, salt, Date.now());
  writeAuditLog(req.authUser!, 'ADMIN_USER_CREATE', 'admin_user', id, { email, role }, req.ip || '');
  res.status(201).json({ id });
});

adminRouter.patch('/users/:id', requireRole(['super_admin']), (req, res) => {
  const { role, status } = req.body as { role?: AdminRole; status?: 'active' | 'disabled' };
  db.prepare('UPDATE admin_users SET role = COALESCE(?, role), status = COALESCE(?, status) WHERE id = ?')
    .run(role ?? null, status ?? null, req.params.id);
  writeAuditLog(req.authUser!, 'ADMIN_USER_UPDATE', 'admin_user', req.params.id, req.body, req.ip || '');
  res.json({ ok: true });
});

// 9. Analytics
adminRouter.get('/analytics', (_req, res) => {
  const byKind = db.prepare(`
    SELECT kind, COUNT(*) as count, COALESCE(SUM(downloads), 0) as downloads
    FROM resources GROUP BY kind ORDER BY count DESC
  `).all();
  const byStatus = db.prepare(`
    SELECT status, COUNT(*) as count FROM resources GROUP BY status
  `).all();
  const byEntitlement = db.prepare(`
    SELECT entitlement, COUNT(*) as count, COALESCE(SUM(downloads), 0) as downloads
    FROM resources GROUP BY entitlement
  `).all();
  const byDevice = db.prepare(`
    SELECT device_model as deviceModel, status, COUNT(*) as count
    FROM download_records GROUP BY device_model, status
  `).all();
  const topResources = db.prepare(`
    SELECT id, name, kind, entitlement, downloads, status
    FROM resources ORDER BY downloads DESC LIMIT 10
  `).all();
  res.json({ byKind, byStatus, byEntitlement, byDevice, topResources });
});

// 10. System Settings, Device Specs & Audit Logs
adminRouter.get('/system', (_req, res) => {
  const settingsRow = db.prepare("SELECT value_json FROM system_settings WHERE key = 'platform_config'").get() as { value_json: string } | undefined;
  const specs = db.prepare('SELECT * FROM device_specs ORDER BY model ASC, orientation ASC').all() as Array<Record<string, unknown>>;
  const audits = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120').all() as Array<Record<string, unknown>>;
  res.json({
    settings: settingsRow ? JSON.parse(settingsRow.value_json) : {},
    deviceSpecs: specs.map((s) => ({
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
      active: Boolean(s.active),
    })),
    auditLogs: audits.map(mapAuditLog),
  });
});

adminRouter.patch('/system/settings', requireRole(['super_admin']), (req, res) => {
  const currentRow = db.prepare("SELECT value_json FROM system_settings WHERE key = 'platform_config'").get() as { value_json: string } | undefined;
  const current = currentRow ? JSON.parse(currentRow.value_json) : {};
  const merged = { ...current, ...req.body, allowScriptExecution: false };
  db.prepare("INSERT OR REPLACE INTO system_settings (key, value_json, updated_at) VALUES ('platform_config', ?, ?)")
    .run(JSON.stringify(merged), Date.now());
  writeAuditLog(req.authUser!, 'SYSTEM_SETTINGS_UPDATE', 'system', 'platform_config', merged, req.ip || '');
  res.json({ settings: merged });
});

adminRouter.post('/system/device-specs', requireRole(['super_admin']), (req, res) => {
  const { model, orientation, label, width, height, maxFps } = req.body as {
    model: string;
    orientation: 'landscape' | 'portrait' | 'square';
    label: string;
    width: number;
    height: number;
    maxFps?: number;
  };
  if (!model || !width || !height) {
    res.status(400).json({ error: '设备型号与分辨率必填。' });
    return;
  }
  const id = `spec-${model.toLowerCase()}-${orientation}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO device_specs (id, model, orientation, label, width, height, aspect_ratio, max_fps, max_video_bytes, supported_formats_json, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 524288000, '["png","jpg","webp","gif","mp4","webm","svg","d92theme"]', 1)
  `).run(id, model.trim().toUpperCase(), orientation, label || `${model} ${orientation}`, width, height, `${width}:${height}`, maxFps || 60);
  writeAuditLog(req.authUser!, 'DEVICE_SPEC_ADD', 'device_spec', id, { model, width, height }, req.ip || '');
  res.status(201).json({ id });
});

// 11. Scale Verification Helpers (1000+ catalog pagination & cleanup)
adminRouter.post('/acceptance/seed-1000', requireRole(['super_admin', 'operator']), (req, res) => {
  const count = Math.min(Math.max(Number(req.body?.count) || 1000, 10), 1500);
  const now = Date.now();
  const baseThumb = 'seed/img-aurora-d92.svg';

  runTransaction(() => {
    const insRes = db.prepare(`
      INSERT INTO resources (id, slug, kind, name, description, category_id, sub_category_id, author, entitlement, status, featured, supported_devices_json, supported_resolutions_json, orientations_json, published_version_id, downloads, rating, accent_hex, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, 'Scale Test Generator', ?, 'published', 0, ?, ?, ?, ?, ?, 4.7, '#2563EB', ?, ?)
    `);
    const insVer = db.prepare(`
      INSERT INTO resource_versions (id, resource_id, version, schema_version, min_client_version, status, immutable, changelog, checksum, size_bytes, required_capabilities_json, manifest_json, created_by, reviewed_by, published_at, created_at)
      VALUES (?, ?, '1.0.0', '2.0.0', '2.0.0', 'published', 1, '规模测试批次自动发布', ?, 4096, '[]', NULL, ?, ?, ?, ?)
    `);
    const insFile = db.prepare(`
      INSERT INTO resource_files (id, version_id, role, file_name, mime_type, ext, size_bytes, sha256, width, height, duration_sec, orientation, storage_key, thumb_key, license_info, created_at)
      VALUES (?, ?, 'primary', ?, 'image/svg+xml', '.svg', 4096, ?, ?, ?, NULL, ?, ?, ?, 'Benchmark Asset', ?)
    `);

    for (let i = 1; i <= count; i++) {
      const rid = `scale-${now.toString(36)}-${i}`;
      const vid = `ver-${rid}`;
      const isD69 = i % 2 === 0;
      const isPort = i % 3 === 0;
      const devices = isD69 ? ['D69'] : ['D92'];
      const w = isD69 ? (isPort ? 480 : 1280) : (isPort ? 462 : 1920);
      const h = isD69 ? (isPort ? 1280 : 480) : (isPort ? 1920 : 462);
      const ori = isPort ? 'portrait' : 'landscape';
      const kind = i % 5 === 0 ? 'template' : 'image';
      const ent = i % 7 === 0 ? 'pro' : 'free';
      const hash = crypto.createHash('sha256').update(rid).digest('hex');

      insRes.run(
        rid, rid, kind, `压测资源 #${String(i).padStart(4, '0')} (${devices[0]} ${ori})`,
        '用于验证千级目录分页查询与索引检索性能',
        kind === 'template' ? 'cat-clock' : 'cat-wallpaper',
        ent, JSON.stringify(devices), JSON.stringify([`${w}x${h}`]), JSON.stringify([ori]),
        vid, i % 400, now - i * 1000, now - i * 1000
      );
      insVer.run(vid, rid, hash, req.authUser!.email, req.authUser!.email, now, now);
      insFile.run(`file-${vid}`, vid, `${rid}.svg`, hash, w, h, ori, baseThumb, baseThumb, now);
    }
  });

  writeAuditLog(req.authUser!, 'ACCEPTANCE_SEED_SCALE', 'resources', `${count}`, { count }, req.ip || '');
  res.json({ ok: true, inserted: count });
});

adminRouter.post('/acceptance/cleanup-scale', requireRole(['super_admin', 'operator']), (req, res) => {
  const result = db.prepare("DELETE FROM resources WHERE id LIKE 'scale-%'").run();
  writeAuditLog(req.authUser!, 'ACCEPTANCE_CLEANUP_SCALE', 'resources', 'scale-*', { deleted: result.changes }, req.ip || '');
  res.json({ ok: true, deleted: result.changes });
});

function mapUploadTask(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    fileName: String(row.file_name),
    mimeType: String(row.mime_type),
    totalSize: Number(row.total_size),
    chunkSize: Number(row.chunk_size),
    totalChunks: Number(row.total_chunks),
    uploadedChunks: JSON.parse(String(row.uploaded_chunks_json || '[]')),
    status: String(row.status),
    errorMessage: row.error_message ? String(row.error_message) : null,
    detectedKind: row.detected_kind ? String(row.detected_kind) : null,
    detectedWidth: row.detected_width ? Number(row.detected_width) : null,
    detectedHeight: row.detected_height ? Number(row.detected_height) : null,
    detectedOrientation: row.detected_orientation ? String(row.detected_orientation) : null,
    sha256: row.sha256 ? String(row.sha256) : null,
    resourceId: row.resource_id ? String(row.resource_id) : null,
    versionId: row.version_id ? String(row.version_id) : null,
    thumbUrl: row.thumb_key ? `/api/storage/${String(row.thumb_key)}` : null,
    createdBy: String(row.created_by),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapAuditLog(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    actorId: String(row.actor_id),
    actorEmail: String(row.actor_email),
    actorRole: String(row.actor_role),
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    detailJson: JSON.parse(String(row.detail_json || '{}')),
    ipAddress: String(row.ip_address || ''),
    createdAt: Number(row.created_at),
  };
}

function mapDownloadRecord(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    resourceId: String(row.resource_id),
    resourceName: row.resource_name ? String(row.resource_name) : undefined,
    versionId: String(row.version_id),
    version: String(row.version),
    clientId: String(row.client_id),
    deviceModel: String(row.device_model),
    clientVersion: String(row.client_version),
    userTier: String(row.user_tier),
    status: String(row.status),
    createdAt: Number(row.created_at),
  };
}
