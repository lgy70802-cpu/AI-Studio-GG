import fs from 'node:fs';
import path from 'node:path';
import COS from 'cos-nodejs-sdk-v5';
import { db } from '../db/database.js';
import { getStorageFileAbsolutePath } from './storage.js';

const bucket = 'pixbuddy-1403070637';
const region = 'ap-guangzhou';
const origin = 'https://' + bucket + '.cos.' + region + '.myqcloud.com/';
const prefix = 'pixbuddy-admin-';
export const cosTarget = () => process.env.PIXBUDDY_COS_MODE === 'production' ? 'catalog.json' : 'admin-preview/catalog.json';
const stateKey = () => 'pixbuddy_cos_' + cosTarget();
export const cosEnabled = () => !process.env.PIXBUDDY_VERIFICATION_SECRET?.trim() &&
  ['test', 'production'].includes(process.env.PIXBUDDY_COS_MODE ?? '');

type Item = { id: string; url: string; thumbnailUrl?: string; [key: string]: unknown };
type Catalog = { version: 1; items: Item[]; [key: string]: unknown };
type ObjectSource = { key: string; file: string; type: string; bytes: number };
type Transport = {
  read(key: string): Promise<Catalog | null>;
  stage(source: ObjectSource): Promise<void>;
  commit(key: string, catalog: Catalog): Promise<void>;
};

export async function publishCosCatalog(transport: Transport, key: string, items: Item[], objects: ObjectSource[], owned = new Set(items.map(item => item.id))) {
  const production = await transport.read('catalog.json');
  const reference = key === 'catalog.json' ? production : await transport.read(key) ?? production;
  if (!reference || reference.version !== 1 || !Array.isArray(reference.items)) throw new Error('无法读取现有 PixBuddy 目录。');
  const sourceKey = key !== 'catalog.json' && reference === production ? 'catalog.json' : key;
  const legacy = reference.items.filter(item => !owned.has(item.id)).map(item => sourceKey === key ? item : ({
    ...item,
    url: new URL(item.url, new URL(sourceKey, origin)).href,
    ...(item.thumbnailUrl ? { thumbnailUrl: new URL(item.thumbnailUrl, new URL(sourceKey, origin)).href } : {}),
  }));
  const combined = [...legacy, ...items];
  const catalog: Catalog = { ...reference, version: 1, items: combined };
  if (new Set(combined.map(item => item.id)).size !== combined.length || combined.length > 3000 ||
      Buffer.byteLength(JSON.stringify(catalog)) > 2 * 1024 * 1024) throw new Error('目录资源重复或超过 PixBuddy 上限。');
  for (const object of new Map(objects.map(object => [object.key, object])).values()) await transport.stage(object);
  await transport.commit(key, catalog);
}

function transport(): Transport {
  const { PIXBUDDY_COS_SECRET_ID: SecretId, PIXBUDDY_COS_SECRET_KEY: SecretKey } = process.env;
  if (!SecretId || !SecretKey) throw new Error('请在后台本机配置 COS 专用子账号密钥。');
  const client = new COS({ SecretId, SecretKey, Timeout: 120_000 });
  function put(key: string, body: Buffer | fs.ReadStream, type: string, bytes: number, cache: string) {
    return new Promise<void>((resolve, reject) => {
      client.putObject({ Bucket: bucket, Region: region, Key: key, Body: body,
        ContentType: type, ContentLength: bytes, CacheControl: cache }, error => {
        if (error) reject(new Error('COS 写入失败（' + (error.statusCode ?? '网络错误') + '）'));
        else resolve();
      });
    });
  }
  async function downloadable(key: string, bytes: number) {
    const response = await fetch(new URL(key, origin), {
      headers: { Range: 'bytes=0-0' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    const valid = response.status === 206 && response.headers.get('content-range') === 'bytes 0-0/' + bytes;
    await response.body?.cancel();
    return valid;
  }
  return {
    async read(key) {
      const url = new URL(key, origin);
      url.searchParams.set('_', String(Date.now()));
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
      if (response.status === 404 && key !== 'catalog.json') return null;
      if (!response.ok) throw new Error('COS 目录读取失败（HTTP ' + response.status + '）');
      return await response.json() as Catalog;
    },
    async stage(source) {
      if (await downloadable(source.key, source.bytes)) return;
      await put(source.key, fs.createReadStream(source.file), source.type, source.bytes, 'public, max-age=31536000, immutable');
      if (!(await downloadable(source.key, source.bytes))) throw new Error('COS 文件无法匿名下载。请检查读取权限。');
    },
    async commit(key, catalog) {
      const body = Buffer.from(JSON.stringify(catalog));
      await put(key, body, 'application/json; charset=utf-8', body.length, 'no-cache, max-age=0, must-revalidate');
    },
  };
}

function snapshot() {
  const rows = db.prepare(`
    SELECT r.id,r.name,r.kind,r.downloads,r.created_at,v.version,v.id as version_id,
           f.storage_key,f.sha256,f.ext,f.width,f.height,f.mime_type,f.size_bytes,f.thumb_key
    FROM resources r JOIN resource_versions v ON v.id=r.published_version_id
    JOIN resource_files f ON f.id=(SELECT id FROM resource_files WHERE version_id=v.id AND role='primary' ORDER BY created_at,id LIMIT 1)
    WHERE EXISTS (SELECT 1 FROM pixbuddy_cos_resources c WHERE c.target=? AND c.resource_id=r.id)
      AND r.status='published' AND v.status='published' AND r.entitlement='free' AND r.kind IN ('image','video')
      AND f.storage_key NOT LIKE 'seed/%'
    ORDER BY r.created_at,r.id
  `).all(cosTarget()) as Array<Record<string, string | number | null>>;
  const items: Item[] = [];
  const objects: ObjectSource[] = [];
  const objectRoot = cosTarget() === 'catalog.json' ? 'admin-media/' : 'admin-preview/media/';
  for (const row of rows) {
    const ext = String(row.ext).toLowerCase();
    if (!(row.kind === 'video' ? /^\.(mp4|m4v|mov|webm)$/ : /^\.(png|jpe?g|bmp|gif)$/).test(ext)) continue;
    const width = Number(row.width), height = Number(row.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width > 16384 || height > 16384 || !String(row.name).trim() || String(row.name).length > 120 ||
        !/^[a-f0-9]{64}$/.test(String(row.sha256))) {
      throw new Error('资源元数据不符合 PixBuddy 目录要求：' + row.name);
    }
    const key = objectRoot + row.sha256 + ext;
    objects.push({ key, file: getStorageFileAbsolutePath(String(row.storage_key)), type: String(row.mime_type), bytes: Number(row.size_bytes) });
    const item: Item = { id: prefix + row.id, name: row.name, type: row.kind === 'video' ? '视频' : '壁纸',
      width, height, hot: Number(row.downloads), added: new Date(Number(row.created_at)).toISOString(),
      resourceVersion: row.version, url: new URL(key, origin).href };
    const cover = db.prepare('SELECT storage_key, sha256, mime_type, size_bytes, ext FROM pixbuddy_cos_covers WHERE version_id=?')
      .get(row.version_id) as { storage_key: string; sha256: string; mime_type: string; size_bytes: number; ext: string } | undefined;
    if (cover) {
      const coverKey = objectRoot + cover.sha256 + cover.ext;
      objects.push({key: coverKey, file: getStorageFileAbsolutePath(cover.storage_key), type: cover.mime_type, bytes: cover.size_bytes});
      item.thumbnailUrl = new URL(coverKey, origin).href;
    } else if (row.kind === 'image') {
      item.thumbnailUrl = item.url;
    }
    items.push(item);
  }
  return { items, objects };
}

export function trackCosPublication(ids: string[]) {
  const insert = db.prepare('INSERT OR IGNORE INTO pixbuddy_cos_resources (target,resource_id) VALUES (?,?)');
  for (const id of ids) if (id) insert.run(cosTarget(), id);
}

export function cosStatus() {
  const row = db.prepare('SELECT value_json FROM system_settings WHERE key=?').get(stateKey()) as { value_json: string } | undefined;
  return { enabled: cosEnabled(), target: cosTarget(), ...(row ? JSON.parse(row.value_json) : {}) };
}

function saveStatus(value: object) {
  db.prepare(`INSERT INTO system_settings (key,value_json,updated_at) VALUES (?,?,?)
    ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`)
    .run(stateKey(), JSON.stringify(value), Date.now());
}

let queue = Promise.resolve();
export function syncCosCatalog() {
  if (!cosEnabled()) return Promise.resolve();
  const job = queue.then(async () => {
    saveStatus({ state: 'syncing' });
    try {
      const { items, objects } = snapshot();
      const managed = db.prepare('SELECT resource_id FROM pixbuddy_cos_resources WHERE target=?').all(cosTarget()) as Array<{resource_id: string}>;
      await publishCosCatalog(transport(), cosTarget(), items, objects, new Set(managed.map(row => prefix + row.resource_id)));
      saveStatus({ state: 'success', syncedAt: Date.now() });
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      saveStatus({ state: 'failed', error: message });
      throw error;
    }
  });
  queue = job.catch(() => {});
  return job;
}
