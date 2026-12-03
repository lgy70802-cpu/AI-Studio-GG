import { useEffect, useState } from 'react';
import { FONT_CSS_MAP } from '../data/editorCatalog';

export type CustomFontSource = 'directory' | 'file' | 'system' | 'manual';

export interface CustomFontEntry {
  id: string;
  family: string;
  label: string;
  css: string;
  source: CustomFontSource;
  fileName?: string;
  fileSize?: number;
  folderName?: string;
  addedAt: number;
}

export interface FontDirectoryConfig {
  folderName: string;
  pathHint: string;
  lastScannedAt: number | null;
  fileCount: number;
  hasSavedHandle: boolean;
}

export interface SystemFontCandidate {
  family: string;
  fullName: string;
  styles: string[];
}

interface StoredFontRecord {
  entry: CustomFontEntry;
  buffer?: ArrayBuffer;
}

const DB_NAME = 'pixbuddy-custom-fonts-db';
const DB_VERSION = 1;
const STORE_FONTS = 'fonts';
const STORE_HANDLES = 'handles';
const DIR_HANDLE_KEY = 'font-directory';
const META_STORAGE_KEY = 'studio-custom-fonts-meta-v1';
const DIR_CONFIG_STORAGE_KEY = 'studio-font-dir-config-v1';
const FONT_EXT_RE = /\.(ttf|otf|woff2?)$/i;

let memoryEntries: CustomFontEntry[] = readMetaCache();
let dirConfigCache: FontDirectoryConfig = readDirConfigCache();
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const loadedFaceFamilies = new Map<string, FontFace>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function readMetaCache(): CustomFontEntry[] {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string' && typeof item.css === 'string') : [];
  } catch {
    return [];
  }
}

function writeMetaCache(entries: CustomFontEntry[]) {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

function readDirConfigCache(): FontDirectoryConfig {
  try {
    const raw = localStorage.getItem(DIR_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        folderName: typeof parsed.folderName === 'string' ? parsed.folderName : '',
        pathHint: typeof parsed.pathHint === 'string' ? parsed.pathHint : '',
        lastScannedAt: typeof parsed.lastScannedAt === 'number' ? parsed.lastScannedAt : null,
        fileCount: typeof parsed.fileCount === 'number' ? parsed.fileCount : 0,
        hasSavedHandle: Boolean(parsed.hasSavedHandle),
      };
    }
  } catch {
    // ignore
  }
  return {
    folderName: '',
    pathHint: '',
    lastScannedAt: null,
    fileCount: 0,
    hasSavedHandle: false,
  };
}

function writeDirConfigCache(next: FontDirectoryConfig) {
  dirConfigCache = next;
  try {
    localStorage.setItem(DIR_CONFIG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  notifyListeners();
}

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB 本地存储'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FONTS)) {
        db.createObjectStore(STORE_FONTS, { keyPath: 'entry.id' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开字体数据库失败'));
  });
}

async function idbGetAllFonts(): Promise<StoredFontRecord[]> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FONTS, 'readonly');
    db.close();
    const store = tx.objectStore(STORE_FONTS);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as StoredFontRecord[]) || []);
    req.onerror = () => reject(req.error || new Error('读取自定义字体失败'));
  });
}

async function idbPutFont(record: StoredFontRecord): Promise<void> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    db.close();
    tx.objectStore(STORE_FONTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存自定义字体失败'));
  });
}

async function idbDeleteFont(id: string): Promise<void> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    db.close();
    tx.objectStore(STORE_FONTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('删除自定义字体失败'));
  });
}

async function idbSaveDirHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    db.close();
    tx.objectStore(STORE_HANDLES).put(handle, DIR_HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存字体目录句柄失败'));
  });
}

async function idbGetDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openFontDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      db.close();
      const req = tx.objectStore(STORE_HANDLES).get(DIR_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbClearDirHandle(): Promise<void> {
  try {
    const db = await openFontDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      db.close();
      tx.objectStore(STORE_HANDLES).delete(DIR_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

function sanitizeLabelFromFileName(fileName: string): string {
  return fileName.replace(FONT_EXT_RE, '').replace(/[_-]+/g, ' ').trim() || fileName;
}

function buildFontCss(family: string): string {
  const escaped = family.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n\f]/g, ' ');
  return `'${escaped}', 'PingFang SC', 'Microsoft YaHei', sans-serif`;
}

function buildUniqueFaceFamily(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `PixCustom_${safe}`;
}

async function registerFontBuffer(family: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  const face = new FontFace(family, buffer.slice(0));
  const loaded = await face.load();
  unregisterFontFace(family);
  document.fonts.add(loaded);
  loadedFaceFamilies.set(family, loaded);
}

function unregisterFontFace(family: string) {
  if (typeof document === 'undefined') return;
  const existing = loadedFaceFamilies.get(family);
  if (existing) {
    document.fonts.delete(existing);
    loadedFaceFamilies.delete(family);
  }
}

export async function hydrateCustomFonts(): Promise<void> {
  if (hydrated) return;
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const records = await idbGetAllFonts();
      const entries: CustomFontEntry[] = [];
      for (const rec of records) {
        if (!rec?.entry?.id) continue;
        if (rec.buffer) {
          try {
            await registerFontBuffer(rec.entry.family, rec.buffer);
          } catch {
            // Skip invalid cached buffer gracefully
          }
        }
        entries.push(rec.entry);
      }
      // Keep any metadata-only entries (system/manual) if DB had none for them
      const dbIds = new Set(entries.map((e) => e.id));
      for (const cached of memoryEntries) {
        if (!dbIds.has(cached.id) && (cached.source === 'system' || cached.source === 'manual')) {
          entries.push(cached);
        }
      }
      entries.sort((a, b) => b.addedAt - a.addedAt);
      memoryEntries = entries;
      writeMetaCache(entries);
      const handle = await idbGetDirHandle();
      if (handle && !dirConfigCache.hasSavedHandle) {
        writeDirConfigCache({
          ...dirConfigCache,
          folderName: dirConfigCache.folderName || handle.name,
          hasSavedHandle: true,
        });
      }
    } catch {
      // IndexedDB unavailable; keep localStorage cache
    } finally {
      hydrated = true;
      notifyListeners();
    }
  })();
  return hydratePromise;
}

export function getCustomFonts(): CustomFontEntry[] {
  return memoryEntries;
}

export function getFontDirectoryConfig(): FontDirectoryConfig {
  return dirConfigCache;
}

export function saveFontDirectoryPathHint(pathHint: string): void {
  writeDirConfigCache({
    ...dirConfigCache,
    pathHint: pathHint.trim(),
  });
}

export function resolveEditorFontCss(fontId?: string): string | undefined {
  if (!fontId) return undefined;
  if (FONT_CSS_MAP[fontId]) return FONT_CSS_MAP[fontId];
  const custom = memoryEntries.find((item) => item.id === fontId);
  if (custom) return custom.css;
  if (fontId.startsWith('custom:') && !/^custom:(?:file|dir):/.test(fontId)) {
    const rawName = fontId.replace(/^custom:(?:(?:system|manual):)?/, '').trim();
    return rawName ? buildFontCss(rawName) : undefined;
  }
  return undefined;
}

export function resolveEditorFontDisplay(fontId?: string): { label: string; license: string; css: string } | null {
  if (!fontId) return null;
  const custom = memoryEntries.find((item) => item.id === fontId);
  if (custom) {
    const sourceText =
      custom.source === 'directory'
        ? `字体目录${custom.folderName ? ` · ${custom.folderName}` : ''}`
        : custom.source === 'file'
          ? `本地文件${custom.fileName ? ` · ${custom.fileName}` : ''}`
          : custom.source === 'system'
            ? '本机已安装字体'
            : '手动指定字体';
    return { label: custom.label, license: sourceText, css: custom.css };
  }
  return null;
}

export function useCustomFonts() {
  const [fonts, setFonts] = useState<CustomFontEntry[]>(() => memoryEntries);
  const [dirConfig, setDirConfig] = useState<FontDirectoryConfig>(() => dirConfigCache);

  useEffect(() => {
    const sync = () => {
      setFonts([...memoryEntries]);
      setDirConfig({ ...dirConfigCache });
    };
    listeners.add(sync);
    void hydrateCustomFonts();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return { fonts, dirConfig };
}

function commitEntryInMemory(entry: CustomFontEntry) {
  const idx = memoryEntries.findIndex((item) => item.id === entry.id);
  const next = [...memoryEntries];
  if (idx >= 0) {
    next[idx] = entry;
  } else {
    next.unshift(entry);
  }
  memoryEntries = next;
  writeMetaCache(next);
  notifyListeners();
}

export async function importFontFiles(
  files: FileList | File[],
  options?: { source?: 'file' | 'directory'; folderName?: string; replaceDirectory?: boolean }
): Promise<{ added: number; skipped: number; errors: string[] }> {
  await hydrateCustomFonts();
  const fileArr = Array.from(files).filter((f) => FONT_EXT_RE.test(f.name));
  const source = options?.source ?? 'file';
  const folderName = options?.folderName;
  const errors: string[] = [];
  let added = 0;
  let skipped = 0;

  const refreshedIds = new Set<string>();

  for (const file of fileArr) {
    try {
      const buffer = await file.arrayBuffer();
      const baseLabel = sanitizeLabelFromFileName(file.name);
      const id =
        source === 'directory'
          ? `custom:dir:${(folderName || 'local').toLowerCase()}:${file.name.toLowerCase()}`
          : `custom:file:${file.name.toLowerCase()}:${file.size}`;
      const family = buildUniqueFaceFamily(id);
      await registerFontBuffer(family, buffer);
      const entry: CustomFontEntry = {
        id,
        family,
        label: baseLabel,
        css: buildFontCss(family),
        source,
        fileName: file.name,
        fileSize: file.size,
        folderName,
        addedAt: Date.now(),
      };
      await idbPutFont({ entry, buffer });
      commitEntryInMemory(entry);
      refreshedIds.add(id);
      added++;
    } catch (err) {
      skipped++;
      errors.push(`${file.name}: ${err instanceof Error ? err.message : '字体文件解析失败'}`);
    }
  }

  if (source === 'directory') {
    if (options?.replaceDirectory && skipped === 0) {
      for (const old of memoryEntries.filter(entry => entry.source === 'directory' && !refreshedIds.has(entry.id))) {
        await removeCustomFont(old.id);
      }
    }
    writeDirConfigCache({
      ...dirConfigCache,
      folderName: folderName || dirConfigCache.folderName,
      lastScannedAt: Date.now(),
      fileCount: memoryEntries.filter((e) => e.source === 'directory').length,
    });
  }

  return { added, skipped, errors };
}

async function collectFilesFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  depth = 0,
  maxDepth = 3,
  maxFiles = 200
): Promise<File[]> {
  const out: File[] = [];
  if (depth > maxDepth) return out;
  const iter = (handle as unknown as {
    values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  }).values();
  for await (const entry of iter) {
    if (out.length >= maxFiles) break;
    if (entry.kind === 'file') {
      if (FONT_EXT_RE.test(entry.name)) {
        const file = await (entry as FileSystemFileHandle).getFile();
        out.push(file);
      }
    } else if (entry.kind === 'directory' && depth < maxDepth) {
      const nested = await collectFilesFromDirectoryHandle(entry as FileSystemDirectoryHandle, depth + 1, maxDepth, maxFiles - out.length);
      out.push(...nested);
    }
  }
  return out;
}

export async function pickFontDirectoryWithPicker(): Promise<{
  supported: boolean;
  cancelled?: boolean;
  folderName?: string;
  added?: number;
  skipped?: number;
  errors?: string[];
}> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  if (typeof picker !== 'function') {
    return { supported: false };
  }

  try {
    const dirHandle = await picker.call(window, { mode: 'read' });
    const hasSavedHandle = await idbSaveDirHandle(dirHandle).then(() => true, () => false);
    const files = await collectFilesFromDirectoryHandle(dirHandle);
    const result = await importFontFiles(files, {
      source: 'directory',
      folderName: dirHandle.name,
      replaceDirectory: true,
    });
    writeDirConfigCache({
      ...dirConfigCache,
      folderName: dirHandle.name,
      hasSavedHandle,
      lastScannedAt: Date.now(),
      fileCount: memoryEntries.filter((e) => e.source === 'directory').length,
    });
    return { supported: true, folderName: dirHandle.name, ...result };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { supported: true, cancelled: true };
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { supported: false };
    }
    throw err;
  }
}

export async function rescanSavedFontDirectory(): Promise<{
  folderName: string;
  added: number;
  skipped: number;
  errors: string[];
}> {
  const handle = await idbGetDirHandle();
  if (!handle) {
    throw new Error('尚未授权保存可重扫的字体目录，请重新选择文件夹。');
  }
  const permTarget = handle as unknown as {
    queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
    requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
  };
  if (typeof permTarget.queryPermission === 'function') {
    let state = await permTarget.queryPermission({ mode: 'read' });
    if (state !== 'granted' && typeof permTarget.requestPermission === 'function') {
      state = await permTarget.requestPermission({ mode: 'read' });
    }
    if (state !== 'granted') {
      throw new Error('未获得该字体目录的读取权限。');
    }
  }
  const files = await collectFilesFromDirectoryHandle(handle);
  const result = await importFontFiles(files, {
    source: 'directory',
    folderName: handle.name,
    replaceDirectory: true,
  });
  return { folderName: handle.name, ...result };
}

export async function queryInstalledSystemFonts(): Promise<SystemFontCandidate[]> {
  const queryFn = (window as unknown as {
    queryLocalFonts?: () => Promise<Array<{ family: string; fullName: string; style: string; postscriptName: string }>>;
  }).queryLocalFonts;
  if (typeof queryFn !== 'function') {
    throw new Error('当前浏览器不支持读取系统已安装字体列表，请使用“选择字体文件夹”或“导入字体文件”。');
  }
  let rawFonts: Array<{ family: string; fullName: string; style: string; postscriptName: string }>;
  try {
    rawFonts = await queryFn.call(window);
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'SecurityError' || err.name === 'NotAllowedError')) {
      throw new Error('当前预览环境权限策略限制读取本机系统字体，请直接通过“选择字体文件夹”或“导入字体文件”加载 .ttf / .otf / .woff2 字体。');
    }
    throw err;
  }
  const grouped = new Map<string, SystemFontCandidate>();
  for (const f of rawFonts) {
    if (!f.family) continue;
    const existing = grouped.get(f.family);
    if (existing) {
      if (f.style && !existing.styles.includes(f.style)) {
        existing.styles.push(f.style);
      }
    } else {
      grouped.set(f.family, {
        family: f.family,
        fullName: f.fullName || f.family,
        styles: f.style ? [f.style] : [],
      });
    }
  }
  return Array.from(grouped.values()).sort((a, b) => a.family.localeCompare(b.family));
}

export async function addSystemOrManualFont(
  familyName: string,
  source: 'system' | 'manual' = 'manual',
  displayLabel?: string
): Promise<CustomFontEntry> {
  const cleanFamily = familyName.trim();
  if (!cleanFamily) {
    throw new Error('请输入有效的字体名称');
  }
  const id = `custom:${source}:${cleanFamily.toLowerCase()}`;
  const entry: CustomFontEntry = {
    id,
    family: cleanFamily,
    label: (displayLabel || cleanFamily).trim(),
    css: buildFontCss(cleanFamily),
    source,
    addedAt: Date.now(),
  };
  await idbPutFont({ entry }).catch(() => {});
  commitEntryInMemory(entry);
  return entry;
}

export async function removeCustomFont(id: string): Promise<void> {
  const target = memoryEntries.find((item) => item.id === id);
  if (target) {
    unregisterFontFace(target.family);
  }
  memoryEntries = memoryEntries.filter((item) => item.id !== id);
  writeMetaCache(memoryEntries);
  await idbDeleteFont(id).catch(() => {});
  if (target?.source === 'directory') {
    writeDirConfigCache({
      ...dirConfigCache,
      fileCount: memoryEntries.filter((e) => e.source === 'directory').length,
    });
  } else {
    notifyListeners();
  }
}

export async function clearDirectoryFonts(): Promise<void> {
  const dirFonts = memoryEntries.filter((item) => item.source === 'directory');
  for (const item of dirFonts) {
    unregisterFontFace(item.family);
    await idbDeleteFont(item.id).catch(() => {});
  }
  memoryEntries = memoryEntries.filter((item) => item.source !== 'directory');
  writeMetaCache(memoryEntries);
  await idbClearDirHandle();
  writeDirConfigCache({
    ...dirConfigCache,
    folderName: '',
    lastScannedAt: null,
    fileCount: 0,
    hasSavedHandle: false,
  });
}
