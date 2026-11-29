import crypto from 'node:crypto';
import type {
  D92ThemePackageV2,
  EntitlementTier,
  ResourceDetail,
  ResourceKind,
  ResourceStatus,
  ResourceSummary,
  ResourceVersionItem,
  ScreenOrientation,
} from '../../src/shared/types.js';
import { db, runTransaction } from '../db/database.js';
import type { ProcessedFileMetadata } from './fileProcessor.js';
import type { ParsedTemplatePackage } from './templatePackage.js';

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0;
    const dbv = pb[i] ?? 0;
    if (da > dbv) return 1;
    if (da < dbv) return -1;
  }
  return 0;
}

export interface ResourceQueryOptions {
  kind?: string;
  status?: string;
  categoryId?: string;
  tag?: string;
  deviceModel?: string;
  orientation?: string;
  resolution?: string;
  entitlement?: string;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
  onlyPublished?: boolean;
}

export function queryResources(opts: ResourceQueryOptions): {
  items: ResourceSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
} {
  const limit = Math.min(Math.max(Number(opts.limit) || 24, 1), 100);
  const page = Math.max(Number(opts.page) || 1, 1);
  const offset = (page - 1) * limit;

  const where: string[] = [];
  const params: (string | number)[] = [];

  if (opts.onlyPublished) {
    where.push("r.status = 'published' AND r.published_version_id IS NOT NULL");
  } else if (opts.status && opts.status !== 'all') {
    where.push('r.status = ?');
    params.push(opts.status);
  }

  if (opts.kind && opts.kind !== 'all') {
    if (opts.kind === 'asset') {
      where.push("r.kind IN ('image','video','gif','vector','font')");
    } else {
      where.push('r.kind = ?');
      params.push(opts.kind);
    }
  }

  if (opts.categoryId && opts.categoryId !== 'all') {
    where.push('(r.category_id = ? OR r.sub_category_id = ? OR c.slug = ?)');
    params.push(opts.categoryId, opts.categoryId, opts.categoryId);
  }

  if (opts.entitlement && opts.entitlement !== 'all') {
    where.push('r.entitlement = ?');
    params.push(opts.entitlement);
  }

  if (opts.deviceModel && opts.deviceModel !== 'all') {
    where.push('r.supported_devices_json LIKE ?');
    params.push(`%"${opts.deviceModel}"%`);
  }

  if (opts.orientation && opts.orientation !== 'all') {
    where.push('r.orientations_json LIKE ?');
    params.push(`%"${opts.orientation}"%`);
  }

  if (opts.resolution && opts.resolution !== 'all') {
    where.push('r.supported_resolutions_json LIKE ?');
    params.push(`%"${opts.resolution}"%`);
  }

  if (opts.tag && opts.tag !== 'all') {
    where.push(`EXISTS (
      SELECT 1 FROM resource_tags rt
      JOIN tags t ON t.id = rt.tag_id
      WHERE rt.resource_id = r.id AND (t.name = ? OR t.slug = ? OR t.id = ?)
    )`);
    params.push(opts.tag, opts.tag, opts.tag);
  }

  if (opts.search && opts.search.trim()) {
    const q = `%${opts.search.trim().toLowerCase()}%`;
    where.push(`(
      LOWER(r.name) LIKE ? OR
      LOWER(r.description) LIKE ? OR
      LOWER(r.slug) LIKE ? OR
      EXISTS (
        SELECT 1 FROM resource_tags rt
        JOIN tags t ON t.id = rt.tag_id
        WHERE rt.resource_id = r.id AND LOWER(t.name) LIKE ?
      )
    )`);
    params.push(q, q, q, q);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  let orderSql = 'ORDER BY r.updated_at DESC';
  if (opts.sort === 'popular') orderSql = 'ORDER BY r.downloads DESC, r.updated_at DESC';
  else if (opts.sort === 'featured') orderSql = 'ORDER BY r.featured DESC, r.downloads DESC, r.updated_at DESC';
  else if (opts.sort === 'name') orderSql = 'ORDER BY r.name ASC';
  else if (opts.sort === 'newest') orderSql = 'ORDER BY r.created_at DESC';

  const countSql = `
    SELECT COUNT(*) as total
    FROM resources r
    LEFT JOIN categories c ON c.id = r.category_id
    ${whereSql}
  `;
  const countRow = db.prepare(countSql).get(...params) as { total: number };
  const total = countRow.total;

  const rowsSql = `
    SELECT
      r.*,
      c.name as category_name,
      COALESCE(pv.version, lv.version, '1.0.0') as active_version,
      COALESCE(pv.min_client_version, lv.min_client_version, '2.0.0') as min_client_version,
      COALESCE(pv.required_capabilities_json, lv.required_capabilities_json, '[]') as required_capabilities_json,
      COALESCE(pv.size_bytes, lv.size_bytes, 0) as version_size_bytes,
      COALESCE(pv.checksum, lv.checksum, '') as version_checksum,
      lv.version as latest_version,
      (
        SELECT rf.thumb_key FROM resource_files rf
        WHERE rf.version_id = COALESCE(r.published_version_id, lv.id)
          AND rf.thumb_key IS NOT NULL
        ORDER BY CASE rf.role WHEN 'primary' THEN 0 WHEN 'thumb_landscape' THEN 1 ELSE 2 END
        LIMIT 1
      ) as thumb_key,
      (
        SELECT rf.storage_key FROM resource_files rf
        WHERE rf.version_id = COALESCE(r.published_version_id, lv.id)
        ORDER BY CASE rf.role WHEN 'primary' THEN 0 WHEN 'thumb_landscape' THEN 1 ELSE 2 END
        LIMIT 1
      ) as preview_key,
      (
        SELECT rf.width FROM resource_files rf
        WHERE rf.version_id = COALESCE(r.published_version_id, lv.id) AND rf.width IS NOT NULL
        LIMIT 1
      ) as file_width,
      (
        SELECT rf.height FROM resource_files rf
        WHERE rf.version_id = COALESCE(r.published_version_id, lv.id) AND rf.height IS NOT NULL
        LIMIT 1
      ) as file_height
    FROM resources r
    LEFT JOIN categories c ON c.id = r.category_id
    LEFT JOIN resource_versions pv ON pv.id = r.published_version_id
    LEFT JOIN resource_versions lv ON lv.id = (
      SELECT id FROM resource_versions v2 WHERE v2.resource_id = r.id ORDER BY v2.created_at DESC LIMIT 1
    )
    ${whereSql}
    ${orderSql}
    LIMIT ? OFFSET ?
  `;

  const rows = db.prepare(rowsSql).all(...params, limit, offset) as Array<Record<string, unknown>>;
  const resourceIds = rows.map((row) => String(row.id));

  const tagMap = new Map<string, string[]>();
  if (resourceIds.length > 0) {
    const placeholders = resourceIds.map(() => '?').join(',');
    const tagRows = db.prepare(`
      SELECT rt.resource_id, t.name
      FROM resource_tags rt
      JOIN tags t ON t.id = rt.tag_id
      WHERE rt.resource_id IN (${placeholders})
    `).all(...resourceIds) as Array<{ resource_id: string; name: string }>;
    for (const tr of tagRows) {
      const list = tagMap.get(tr.resource_id) ?? [];
      list.push(tr.name);
      tagMap.set(tr.resource_id, list);
    }
  }

  const items: ResourceSummary[] = rows.map((row) => {
    const id = String(row.id);
    const thumbKey = row.thumb_key ? String(row.thumb_key) : null;
    const previewKey = row.preview_key ? String(row.preview_key) : null;
    return {
      id,
      slug: String(row.slug),
      kind: row.kind as ResourceKind,
      name: String(row.name),
      description: String(row.description || ''),
      categoryId: row.category_id ? String(row.category_id) : null,
      categoryName: row.category_name ? String(row.category_name) : '未分类',
      subCategoryId: row.sub_category_id ? String(row.sub_category_id) : null,
      tags: tagMap.get(id) ?? [],
      author: String(row.author || 'D92 Studio'),
      entitlement: row.entitlement as EntitlementTier,
      status: row.status as ResourceStatus,
      featured: Boolean(row.featured),
      supportedDevices: JSON.parse(String(row.supported_devices_json || '[]')),
      supportedResolutions: JSON.parse(String(row.supported_resolutions_json || '[]')),
      orientations: JSON.parse(String(row.orientations_json || '[]')),
      publishedVersionId: row.published_version_id ? String(row.published_version_id) : null,
      publishedVersion: row.published_version_id ? String(row.active_version) : null,
      latestVersion: String(row.latest_version || row.active_version || '1.0.0'),
      minClientVersion: String(row.min_client_version || '2.0.0'),
      requiredCapabilities: JSON.parse(String(row.required_capabilities_json || '[]')),
      downloads: Number(row.downloads || 0),
      rating: Number(row.rating || 5),
      accentHex: String(row.accent_hex || '#2563EB'),
      thumbUrl: thumbKey ? `/api/storage/${thumbKey}` : null,
      previewUrl: previewKey ? `/api/storage/${previewKey}` : null,
      width: row.file_width ? Number(row.file_width) : null,
      height: row.file_height ? Number(row.file_height) : null,
      sizeBytes: Number(row.version_size_bytes || 0),
      checksum: String(row.version_checksum || ''),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  });

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function getResourceDetail(id: string): ResourceDetail | null {
  const result = queryResources({ limit: 1, page: 1 });
  void result;
  const row = db.prepare(`
    SELECT r.*, c.name as category_name
    FROM resources r
    LEFT JOIN categories c ON c.id = r.category_id
    WHERE r.id = ? OR r.slug = ?
  `).get(id, id) as Record<string, unknown> | undefined;
  if (!row) return null;

  const resourceId = String(row.id);
  const tagRows = db.prepare(`
    SELECT t.name FROM resource_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.resource_id = ?
  `).all(resourceId) as Array<{ name: string }>;

  const versionRows = db.prepare(`
    SELECT * FROM resource_versions WHERE resource_id = ? ORDER BY created_at DESC
  `).all(resourceId) as Array<Record<string, unknown>>;

  const versions: ResourceVersionItem[] = versionRows.map((v) => {
    const vid = String(v.id);
    const files = (db.prepare('SELECT * FROM resource_files WHERE version_id = ?').all(vid) as Array<Record<string, unknown>>).map((f) => ({
      id: String(f.id),
      versionId: vid,
      role: f.role as any,
      fileName: String(f.file_name),
      mimeType: String(f.mime_type),
      ext: String(f.ext),
      sizeBytes: Number(f.size_bytes),
      sha256: String(f.sha256),
      width: f.width ? Number(f.width) : null,
      height: f.height ? Number(f.height) : null,
      durationSec: f.duration_sec ? Number(f.duration_sec) : null,
      orientation: f.orientation ? (String(f.orientation) as ScreenOrientation) : null,
      storageKey: String(f.storage_key),
      url: `/api/storage/${String(f.storage_key)}`,
      thumbUrl: f.thumb_key ? `/api/storage/${String(f.thumb_key)}` : null,
      licenseInfo: f.license_info ? String(f.license_info) : null,
    }));

    const layouts = (db.prepare('SELECT * FROM resource_layouts WHERE version_id = ?').all(vid) as Array<Record<string, unknown>>).map((l) => ({
      id: String(l.id),
      versionId: vid,
      deviceModel: String(l.device_model),
      orientation: l.orientation as ScreenOrientation,
      width: Number(l.width),
      height: Number(l.height),
      followMaster: Boolean(l.follow_master),
      layoutJson: JSON.parse(String(l.layout_json)),
    }));

    const dependencies = (db.prepare('SELECT * FROM resource_dependencies WHERE version_id = ?').all(vid) as Array<Record<string, unknown>>).map((d) => ({
      id: String(d.id),
      versionId: vid,
      depType: d.dep_type as any,
      depKey: String(d.dep_key),
      depVersion: String(d.dep_version),
      sha256: d.sha256 ? String(d.sha256) : null,
      required: Boolean(d.required),
      licenseName: d.license_name ? String(d.license_name) : null,
    }));

    return {
      id: vid,
      resourceId,
      version: String(v.version),
      schemaVersion: String(v.schema_version),
      minClientVersion: String(v.min_client_version),
      status: v.status as ResourceStatus,
      immutable: Boolean(v.immutable),
      changelog: String(v.changelog || ''),
      checksum: String(v.checksum),
      sizeBytes: Number(v.size_bytes),
      requiredCapabilities: JSON.parse(String(v.required_capabilities_json || '[]')),
      manifestJson: v.manifest_json ? JSON.parse(String(v.manifest_json)) : null,
      createdBy: String(v.created_by),
      reviewedBy: v.reviewed_by ? String(v.reviewed_by) : null,
      publishedAt: v.published_at ? Number(v.published_at) : null,
      createdAt: Number(v.created_at),
      files,
      layouts,
      dependencies,
    };
  });

  const activeVer = versions.find((v) => v.id === row.published_version_id) ?? versions[0];
  const primaryFile = activeVer?.files?.[0];

  return {
    id: resourceId,
    slug: String(row.slug),
    kind: row.kind as ResourceKind,
    name: String(row.name),
    description: String(row.description || ''),
    categoryId: row.category_id ? String(row.category_id) : null,
    categoryName: row.category_name ? String(row.category_name) : '未分类',
    subCategoryId: row.sub_category_id ? String(row.sub_category_id) : null,
    tags: tagRows.map((t) => t.name),
    author: String(row.author || 'D92 Studio'),
    entitlement: row.entitlement as EntitlementTier,
    status: row.status as ResourceStatus,
    featured: Boolean(row.featured),
    supportedDevices: JSON.parse(String(row.supported_devices_json || '[]')),
    supportedResolutions: JSON.parse(String(row.supported_resolutions_json || '[]')),
    orientations: JSON.parse(String(row.orientations_json || '[]')),
    publishedVersionId: row.published_version_id ? String(row.published_version_id) : null,
    publishedVersion: activeVer && row.published_version_id ? activeVer.version : null,
    latestVersion: versions[0]?.version ?? '1.0.0',
    minClientVersion: activeVer?.minClientVersion ?? '2.0.0',
    requiredCapabilities: activeVer?.requiredCapabilities ?? [],
    downloads: Number(row.downloads || 0),
    rating: Number(row.rating || 5),
    accentHex: String(row.accent_hex || '#2563EB'),
    thumbUrl: primaryFile?.thumbUrl ?? null,
    previewUrl: primaryFile?.url ?? null,
    width: primaryFile?.width ?? null,
    height: primaryFile?.height ?? null,
    sizeBytes: activeVer?.sizeBytes ?? 0,
    checksum: activeVer?.checksum ?? '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    versions,
  };
}

export function attachTagsToResource(resourceId: string, tagNames: string[]): void {
  const now = Date.now();
  db.prepare('DELETE FROM resource_tags WHERE resource_id = ?').run(resourceId);
  const findTag = db.prepare('SELECT id FROM tags WHERE name = ? OR slug = ?');
  const createTag = db.prepare('INSERT INTO tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)');
  const linkTag = db.prepare('INSERT OR IGNORE INTO resource_tags (resource_id, tag_id) VALUES (?, ?)');

  for (const rawName of tagNames) {
    const clean = rawName.trim();
    if (!clean) continue;
    const slug = clean.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '') || crypto.randomBytes(4).toString('hex');
    let existing = findTag.get(clean, slug) as { id: string } | undefined;
    if (!existing) {
      const id = `tag-${crypto.randomUUID().slice(0, 8)}`;
      createTag.run(id, clean, slug, now);
      existing = { id };
    }
    linkTag.run(resourceId, existing.id);
  }
}

export function createResourceFromProcessedUpload(input: {
  name: string;
  description?: string;
  categoryId?: string | null;
  entitlement?: EntitlementTier;
  tags?: string[];
  publishImmediately?: boolean;
  actorEmail: string;
  fileName: string;
  processed: ProcessedFileMetadata;
  parsedTemplate?: ParsedTemplatePackage;
}): { resourceId: string; versionId: string } {
  const now = Date.now();
  const resourceId = `res-${crypto.randomUUID().slice(0, 10)}`;
  const slug = `${input.fileName.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset'}-${crypto.randomBytes(3).toString('hex')}`;
  const versionId = `ver-${crypto.randomUUID().slice(0, 10)}`;
  const status: ResourceStatus = input.publishImmediately ? 'published' : 'draft';
  const immutable = input.publishImmediately ? 1 : 0;
  const tpl = input.parsedTemplate?.manifest;

  const finalKind: ResourceKind = tpl ? 'template' : input.processed.kind;
  const finalName = tpl ? tpl.name || input.name : input.name;
  const finalDesc = tpl ? tpl.description || input.description || '' : input.description || '';
  const finalDevices = tpl ? tpl.supported_devices : input.processed.matchedDevices;
  const finalResolutions = tpl ? tpl.supported_resolutions : input.processed.matchedResolutions;
  const finalOrientations: ScreenOrientation[] = tpl
    ? ['landscape', 'portrait']
    : input.processed.orientation
    ? [input.processed.orientation]
    : ['landscape'];
  const versionStr = tpl?.version || '1.0.0';
  const checksum = tpl?.integrity.manifest_sha256 || input.processed.sha256;

  runTransaction(() => {
    db.prepare(`
      INSERT INTO resources (id, slug, kind, name, description, category_id, sub_category_id, author, entitlement, status, featured, supported_devices_json, supported_resolutions_json, orientations_json, published_version_id, downloads, rating, accent_hex, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, 5.0, '#2563EB', ?, ?)
    `).run(
      resourceId,
      slug,
      finalKind,
      finalName,
      finalDesc,
      input.categoryId || (finalKind === 'template' ? 'cat-clock' : finalKind === 'video' || finalKind === 'gif' ? 'cat-motion' : finalKind === 'vector' ? 'cat-vector' : finalKind === 'font' ? 'cat-fonts' : 'cat-wallpaper'),
      null,
      tpl?.author || input.actorEmail,
      tpl?.entitlement || input.entitlement || 'free',
      status,
      JSON.stringify(finalDevices),
      JSON.stringify(finalResolutions),
      JSON.stringify(finalOrientations),
      input.publishImmediately ? versionId : null,
      now,
      now
    );

    db.prepare(`
      INSERT INTO resource_versions (id, resource_id, version, schema_version, min_client_version, status, immutable, changelog, checksum, size_bytes, required_capabilities_json, manifest_json, created_by, reviewed_by, published_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      versionId,
      resourceId,
      versionStr,
      tpl?.schema_version || '2.0.0',
      tpl?.min_client_version || '2.0.0',
      status,
      immutable,
      input.parsedTemplate?.legacyMigrated ? '从旧版工程包自动升级至 V2.0.0 协议并入库' : '初始上传入库版本',
      checksum,
      input.processed.sizeBytes,
      JSON.stringify(tpl?.required_capabilities || []),
      tpl ? JSON.stringify(tpl) : null,
      input.actorEmail,
      input.publishImmediately ? input.actorEmail : null,
      input.publishImmediately ? now : null,
      now
    );

    db.prepare(`
      INSERT INTO resource_files (id, version_id, role, file_name, mime_type, ext, size_bytes, sha256, width, height, duration_sec, orientation, storage_key, thumb_key, license_info, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `file-${crypto.randomUUID().slice(0, 10)}`,
      versionId,
      tpl ? 'package' : 'primary',
      input.fileName,
      input.processed.mimeType,
      input.processed.ext,
      input.processed.sizeBytes,
      input.processed.sha256,
      input.processed.width,
      input.processed.height,
      input.processed.durationSec,
      input.processed.orientation,
      input.processed.storageKey,
      input.processed.thumbKey,
      input.processed.licenseInfo,
      now
    );

    if (input.parsedTemplate) {
      for (const ef of input.parsedTemplate.extractedFiles) {
        db.prepare(`
          INSERT INTO resource_files (id, version_id, role, file_name, mime_type, ext, size_bytes, sha256, width, height, duration_sec, orientation, storage_key, thumb_key, license_info, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, ?)
        `).run(
          `file-${crypto.randomUUID().slice(0, 10)}`,
          versionId,
          ef.role,
          ef.archivePath,
          ef.mimeType,
          ef.ext,
          ef.sizeBytes,
          ef.sha256,
          ef.width,
          ef.height,
          ef.storageKey,
          ef.thumbKey,
          now
        );
      }

      for (const lay of input.parsedTemplate.manifest.layouts) {
        db.prepare(`
          INSERT INTO resource_layouts (id, version_id, device_model, orientation, width, height, follow_master, layout_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `lay-${crypto.randomUUID().slice(0, 10)}`,
          versionId,
          lay.deviceModel,
          lay.orientation,
          lay.size[0],
          lay.size[1],
          lay.follow ? 1 : 0,
          JSON.stringify(lay)
        );
      }

      for (const dep of input.parsedTemplate.manifest.dependencies) {
        db.prepare(`
          INSERT INTO resource_dependencies (id, version_id, dep_type, dep_key, dep_version, sha256, required, license_name)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?)
        `).run(
          `dep-${crypto.randomUUID().slice(0, 10)}`,
          versionId,
          dep.kind,
          dep.name,
          '1.0.0',
          dep.sha256 || null,
          dep.license || null
        );
      }
    }

    if (input.tags && input.tags.length > 0) {
      attachTagsToResource(resourceId, input.tags);
    }
  });

  return { resourceId, versionId };
}

export function publishVersion(resourceId: string, versionId: string, reviewerEmail: string): void {
  const now = Date.now();
  runTransaction(() => {
    const version = db.prepare('SELECT * FROM resource_versions WHERE id = ? AND resource_id = ?').get(versionId, resourceId) as
      | Record<string, unknown>
      | undefined;
    if (!version) throw new Error('指定版本不存在。');

    db.prepare("UPDATE resource_versions SET status = 'archived' WHERE resource_id = ? AND status = 'published' AND id != ?")
      .run(resourceId, versionId);

    db.prepare(`
      UPDATE resource_versions
      SET status = 'published', immutable = 1, reviewed_by = ?, published_at = COALESCE(published_at, ?)
      WHERE id = ?
    `).run(reviewerEmail, now, versionId);

    db.prepare(`
      UPDATE resources
      SET status = 'published', published_version_id = ?, updated_at = ?
      WHERE id = ?
    `).run(versionId, now, resourceId);
  });
}

export function rollbackToVersion(resourceId: string, targetVersionId: string, actorEmail: string): { version: string } {
  const now = Date.now();
  let rolledBackVersion = '';
  runTransaction(() => {
    const target = db.prepare('SELECT * FROM resource_versions WHERE id = ? AND resource_id = ?').get(targetVersionId, resourceId) as
      | Record<string, unknown>
      | undefined;
    if (!target) throw new Error('目标回滚版本不存在。');
    if (!target.immutable) throw new Error('只能回滚至已冻结的不可变历史版本。');

    rolledBackVersion = String(target.version);
    db.prepare("UPDATE resource_versions SET status = 'archived' WHERE resource_id = ? AND status = 'published'")
      .run(resourceId);

    db.prepare(`
      UPDATE resource_versions
      SET status = 'published', reviewed_by = ?
      WHERE id = ?
    `).run(actorEmail, targetVersionId);

    db.prepare(`
      UPDATE resources
      SET status = 'published', published_version_id = ?, updated_at = ?
      WHERE id = ?
    `).run(targetVersionId, now, resourceId);
  });
  return { version: rolledBackVersion };
}
