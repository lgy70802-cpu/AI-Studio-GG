import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StorageObjectResult {
  storageKey: string;
  sha256: string;
  sizeBytes: number;
  absolutePath: string;
}

const STORAGE_ROOT = path.resolve(process.env.D92_STORAGE_ROOT || 'storage');
const OBJECTS_ROOT = path.resolve(STORAGE_ROOT, 'objects');
const THUMBS_ROOT = path.resolve(STORAGE_ROOT, 'thumbs');
const UPLOADS_ROOT = path.resolve(STORAGE_ROOT, 'uploads');

for (const dir of [STORAGE_ROOT, OBJECTS_ROOT, THUMBS_ROOT, UPLOADS_ROOT]) {
  fs.mkdirSync(dir, { recursive: true });
}

export function resolveSafeStoragePath(relativeKey: string, baseDir: string = OBJECTS_ROOT): string {
  const normalized = relativeKey.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Forbidden storage path traversal');
  }
  return resolved;
}

export function saveObjectBuffer(buffer: Buffer, ext: string): StorageObjectResult {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const prefix = sha256.slice(0, 2);
  const dir = resolveSafeStoragePath(prefix, OBJECTS_ROOT);
  fs.mkdirSync(dir, { recursive: true });
  const storageKey = `${prefix}/${sha256}${safeExt}`;
  const absolutePath = resolveSafeStoragePath(storageKey, OBJECTS_ROOT);
  if (!fs.existsSync(absolutePath)) {
    fs.writeFileSync(absolutePath, buffer);
  }
  return {
    storageKey,
    sha256,
    sizeBytes: buffer.length,
    absolutePath,
  };
}

export function saveThumbBuffer(buffer: Buffer, sha256: string, ext: string = '.png'): string {
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
  const thumbKey = `thumbs/${sha256}${safeExt}`;
  const absolutePath = resolveSafeStoragePath(`${sha256}${safeExt}`, THUMBS_ROOT);
  if (!fs.existsSync(absolutePath)) {
    fs.writeFileSync(absolutePath, buffer);
  }
  return thumbKey;
}

export function getUploadSessionDir(uploadId: string): string {
  const safeId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) throw new Error('Invalid upload ID');
  const dir = resolveSafeStoragePath(safeId, UPLOADS_ROOT);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getStorageFileAbsolutePath(key: string): string {
  const normalized = key.replace(/^\/+/, '');
  if (normalized.startsWith('thumbs/')) {
    return resolveSafeStoragePath(normalized.slice('thumbs/'.length), THUMBS_ROOT);
  }
  return resolveSafeStoragePath(normalized, OBJECTS_ROOT);
}
