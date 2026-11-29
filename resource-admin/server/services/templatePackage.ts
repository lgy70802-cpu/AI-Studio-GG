import JSZip from 'jszip';
import crypto from 'node:crypto';
import path from 'node:path';
import type {
  D92ThemePackageV2,
  ScreenOrientation,
  TemplateDependencySpec,
  TemplateLayerElement,
  TemplateLayoutSpec,
} from '../../src/shared/types.js';
import { processUploadedBuffer } from './fileProcessor.js';

export interface ParsedTemplatePackage {
  manifest: D92ThemePackageV2;
  extractedFiles: Array<{
    archivePath: string;
    role: 'asset' | 'font' | 'thumbnail';
    storageKey: string;
    thumbKey: string | null;
    sha256: string;
    sizeBytes: number;
    mimeType: string;
    ext: string;
    width: number | null;
    height: number | null;
  }>;
  legacyMigrated: boolean;
}

const DEFAULT_DEVICE_LAYOUTS: Array<{
  deviceModel: string;
  orientation: ScreenOrientation;
  size: [number, number];
  label: string;
}> = [
  { deviceModel: 'D92', orientation: 'landscape', size: [1920, 462], label: 'D92 横屏' },
  { deviceModel: 'D92', orientation: 'portrait', size: [462, 1920], label: 'D92 竖屏' },
  { deviceModel: 'D69', orientation: 'landscape', size: [1280, 480], label: 'D69 横屏' },
  { deviceModel: 'D69', orientation: 'portrait', size: [480, 1280], label: 'D69 竖屏' },
];

function sanitizeUrlValue(value: string): string {
  const trimmed = value.trim();
  if (/^(javascript|vbscript|data:text\/html):/i.test(trimmed)) {
    throw new Error(`模板中包含禁止的危险 URI 协议: ${trimmed.slice(0, 40)}`);
  }
  return trimmed;
}

function sanitizeLayers(rawLayers: unknown[]): TemplateLayerElement[] {
  const allowedKinds = new Set([
    'clock', 'date', 'text', 'image', 'video', 'shape', 'motion', 'widget', 'plugin',
  ]);

  return rawLayers.map((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`模板图层 #${idx} 结构无效`);
    }
    const obj = { ...(raw as Record<string, unknown>) };
    const kind = String(obj.kind || 'text');
    if (!allowedKinds.has(kind)) {
      throw new Error(`不支持的模板图层类型: ${kind}`);
    }
    if (typeof obj.script === 'string' || typeof obj.eval === 'string' || typeof obj.code === 'string') {
      throw new Error('安全策略拦截：模板包内禁止包含可执行脚本字段。');
    }
    if (typeof obj.src === 'string') {
      obj.src = sanitizeUrlValue(obj.src);
    }
    if (typeof obj.text === 'string' && /<script/i.test(obj.text)) {
      throw new Error('安全策略拦截：文本图层内容包含 script 标签。');
    }
    return {
      ...obj,
      id: typeof obj.id === 'string' && obj.id ? obj.id : `layer-${idx + 1}`,
      kind: kind as TemplateLayerElement['kind'],
      x: typeof obj.x === 'number' ? obj.x : 10,
      y: typeof obj.y === 'number' ? obj.y : 20,
    };
  });
}

function normalizeLayouts(rawLayouts: unknown): TemplateLayoutSpec[] {
  const input = Array.isArray(rawLayouts) ? rawLayouts : [];
  const byKey = new Map<string, TemplateLayoutSpec>();

  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const size = Array.isArray(rec.size) && rec.size.length === 2
      ? [Number(rec.size[0]), Number(rec.size[1])] as [number, number]
      : [1920, 462] as [number, number];
    const orientation: ScreenOrientation = size[0] >= size[1] ? 'landscape' : 'portrait';
    const deviceModel = typeof rec.deviceModel === 'string'
      ? rec.deviceModel
      : size[0] === 1280 || size[1] === 1280 || size[0] === 480 || size[1] === 480
      ? 'D69'
      : 'D92';
    const key = `${deviceModel}-${orientation}`;
    byKey.set(key, {
      deviceModel,
      orientation,
      size,
      label: typeof rec.label === 'string' ? rec.label : `${deviceModel} ${orientation === 'landscape' ? '横屏' : '竖屏'}`,
      follow: Boolean(rec.follow ?? true),
      elements: Array.isArray(rec.elements) ? sanitizeLayers(rec.elements) : undefined,
      vis: rec.vis && typeof rec.vis === 'object' ? (rec.vis as Record<string, boolean>) : undefined,
    });
  }

  for (const def of DEFAULT_DEVICE_LAYOUTS) {
    const key = `${def.deviceModel}-${def.orientation}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        deviceModel: def.deviceModel,
        orientation: def.orientation,
        size: def.size,
        label: def.label,
        follow: true,
      });
    }
  }

  return Array.from(byKey.values());
}

export function validateAndUpgradeThemeJson(rawJson: unknown): {
  manifest: D92ThemePackageV2;
  legacyMigrated: boolean;
} {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new Error('模板 JSON 根对象无效。');
  }
  const obj = rawJson as Record<string, unknown>;

  // Check if this is a legacy MiraBox .mirabox workspace.json containing themes[]
  let source = obj;
  let legacyMigrated = false;
  if (Array.isArray(obj.themes) && obj.themes.length > 0 && !obj.master && !obj.bg) {
    const firstTheme = obj.themes[0] as Record<string, unknown>;
    source = firstTheme;
    legacyMigrated = true;
  }

  const schemaVersion = String(source.schema_version || '1.0.0');
  if (schemaVersion.startsWith('1.')) {
    legacyMigrated = true;
  }

  const name = typeof source.name === 'string' && source.name.trim()
    ? source.name.trim()
    : '未命名主题模板';
  const rawMaster = Array.isArray(source.master)
    ? source.master
    : Array.isArray(source.elements)
    ? source.elements
    : [];
  const master = sanitizeLayers(rawMaster);
  const layouts = normalizeLayouts(source.layouts);

  const rawBg = (source.bg && typeof source.bg === 'object' ? source.bg : {}) as Record<string, unknown>;
  const bgKind = (['style', 'color', 'gradient', 'image', 'video'].includes(String(rawBg.kind))
    ? String(rawBg.kind)
    : 'gradient') as D92ThemePackageV2['bg']['kind'];
  const bg = {
    kind: bgKind,
    style: typeof rawBg.style === 'string' ? rawBg.style : undefined,
    url: typeof rawBg.url === 'string' ? sanitizeUrlValue(rawBg.url) : undefined,
    vurl: typeof rawBg.vurl === 'string' ? sanitizeUrlValue(rawBg.vurl) : undefined,
    color: typeof rawBg.color === 'string' ? rawBg.color : undefined,
    g1: typeof rawBg.g1 === 'string' ? rawBg.g1 : '#0F172A',
    g2: typeof rawBg.g2 === 'string' ? rawBg.g2 : '#1E293B',
    angle: typeof rawBg.angle === 'number' ? rawBg.angle : 135,
    dim: typeof rawBg.dim === 'number' ? rawBg.dim : 10,
    blur: typeof rawBg.blur === 'number' ? rawBg.blur : 0,
    fit: (['cover', 'contain', 'stretch'].includes(String(rawBg.fit)) ? String(rawBg.fit) : 'cover') as 'cover' | 'contain' | 'stretch',
  };

  // Extract required capabilities automatically from plugin layers if omitted
  const capSet = new Set<string>(
    Array.isArray(source.required_capabilities)
      ? source.required_capabilities.map((c) => String(c))
      : []
  );
  for (const el of master) {
    if (el.kind === 'plugin' && el.capabilityKey) {
      capSet.add(String(el.capabilityKey));
    }
  }

  const rawDeps = Array.isArray(source.dependencies)
    ? source.dependencies
    : Array.isArray(source.asset_manifest)
    ? source.asset_manifest
    : [];

  const dependencies: TemplateDependencySpec[] = rawDeps
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d, idx) => ({
      assetId: String(d.assetId || `dep-${idx + 1}`),
      kind: (['image', 'video', 'gif', 'vector', 'font', 'widget', 'plugin'].includes(String(d.kind))
        ? String(d.kind)
        : 'image') as TemplateDependencySpec['kind'],
      name: String(d.name || d.assetId || `asset-${idx + 1}`),
      path: typeof d.path === 'string' ? d.path : undefined,
      url: typeof d.url === 'string' ? sanitizeUrlValue(d.url) : undefined,
      sha256: typeof d.sha256 === 'string' ? d.sha256 : '',
      sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : 0,
      license: typeof d.license === 'string' ? d.license : undefined,
    }));

  const bodyForHash = JSON.stringify({ name, master, layouts, bg, dependencies });
  const manifestSha = crypto.createHash('sha256').update(bodyForHash).digest('hex');

  const manifest: D92ThemePackageV2 = {
    format: 'D92Studio.ThemePackage',
    schema_version: '2.0.0',
    template_id: typeof source.template_id === 'string' && source.template_id ? source.template_id : `tpl-${crypto.randomUUID().slice(0, 8)}`,
    name,
    description: typeof source.description === 'string' ? source.description : '标准 D92 Studio 可编辑主题模板包',
    version: typeof source.version === 'string' && /^\d+\.\d+\.\d+$/.test(source.version) ? source.version : '1.0.0',
    min_client_version: typeof source.min_client_version === 'string' ? source.min_client_version : '2.0.0',
    required_capabilities: Array.from(capSet),
    author: typeof source.author === 'string' ? source.author : 'D92 Studio Creator',
    entitlement: (['free', 'pro', 'vip'].includes(String(source.entitlement)) ? String(source.entitlement) : 'free') as 'free' | 'pro' | 'vip',
    supported_devices: Array.isArray(source.supported_devices) && source.supported_devices.length > 0
      ? source.supported_devices.map(String)
      : ['D92', 'D69'],
    supported_resolutions: layouts.map((l) => `${l.size[0]}x${l.size[1]}`),
    preview_variants: source.preview_variants && typeof source.preview_variants === 'object'
      ? (source.preview_variants as Record<string, string>)
      : {},
    bg,
    master,
    layouts,
    locks: source.locks && typeof source.locks === 'object' ? (source.locks as Record<string, boolean>) : {},
    names: source.names && typeof source.names === 'object' ? (source.names as Record<string, string>) : {},
    dependencies,
    integrity: {
      algorithm: 'sha256',
      manifest_sha256: manifestSha,
      total_bytes: Buffer.byteLength(bodyForHash, 'utf8'),
    },
  };

  return { manifest, legacyMigrated };
}

export async function parseThemePackageBuffer(buffer: Buffer, fileName: string): Promise<ParsedTemplatePackage> {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.json') {
    const parsed = JSON.parse(buffer.toString('utf8'));
    const { manifest, legacyMigrated } = validateAndUpgradeThemeJson(parsed);
    return { manifest, extractedFiles: [], legacyMigrated };
  }

  // Parse ZIP archive (.mirabox / .d92pkg / .zip)
  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);
  if (entryNames.length > 200) {
    throw new Error('压缩包内文件数量超过安全上限 (200)。');
  }

  let totalUncompressed = 0;
  let themeJsonRaw: unknown = null;
  let manifestJsonRaw: Record<string, unknown> | null = null;
  const extractedFiles: ParsedTemplatePackage['extractedFiles'] = [];
  const expectedHashes = new Map<string, string>();

  // First inspect manifest.json if present for integrity check
  const manifestEntry = zip.file('manifest.json');
  if (manifestEntry) {
    manifestJsonRaw = JSON.parse(await manifestEntry.async('string')) as Record<string, unknown>;
    const filesList = Array.isArray(manifestJsonRaw.files) ? manifestJsonRaw.files : [];
    for (const f of filesList) {
      if (f && typeof f === 'object' && typeof (f as any).path === 'string' && typeof (f as any).sha256 === 'string') {
        expectedHashes.set((f as any).path, String((f as any).sha256).toLowerCase());
      }
    }
  }

  for (const name of entryNames) {
    const entry = zip.files[name];
    if (entry.dir) continue;
    // Zip-Slip check
    const normalized = path.posix.normalize(name);
    if (normalized.startsWith('..') || path.isAbsolute(normalized) || normalized.includes('\0')) {
      throw new Error(`安全拦截：压缩包包含非法路径 (${name})。`);
    }

    const fileBuf = await entry.async('nodebuffer');
    totalUncompressed += fileBuf.length;
    if (totalUncompressed > 200 * 1024 * 1024) {
      throw new Error('压缩包解压总大小超出 200MB 安全限制。');
    }

    const expectedSha = expectedHashes.get(name);
    if (expectedSha) {
      const actualSha = crypto.createHash('sha256').update(fileBuf).digest('hex').toLowerCase();
      if (actualSha !== expectedSha) {
        throw new Error(`包内文件完整性校验失败 (${name}): SHA-256 不匹配。`);
      }
    }

    if (name === 'theme.json' || name === 'workspace.json' || name.endsWith('.d92theme.json')) {
      themeJsonRaw = JSON.parse(fileBuf.toString('utf8'));
    } else if (name !== 'manifest.json' && /\.(png|jpe?g|webp|gif|svg|mp4|webm|ttf|otf|woff2?)$/i.test(name)) {
      const processed = await processUploadedBuffer(fileBuf, path.basename(name));
      extractedFiles.push({
        archivePath: name,
        role: processed.kind === 'font' ? 'font' : name.includes('thumb') ? 'thumbnail' : 'asset',
        storageKey: processed.storageKey,
        thumbKey: processed.thumbKey,
        sha256: processed.sha256,
        sizeBytes: processed.sizeBytes,
        mimeType: processed.mimeType,
        ext: processed.ext,
        width: processed.width,
        height: processed.height,
      });
    }
  }

  if (!themeJsonRaw) {
    throw new Error('主题包内缺少 theme.json 或 workspace.json 工程清单。');
  }

  const { manifest, legacyMigrated } = validateAndUpgradeThemeJson(themeJsonRaw);

  // Rewrite embedded media references to server storage URLs
  const pathToUrl = new Map<string, string>();
  for (const ef of extractedFiles) {
    pathToUrl.set(ef.archivePath, `/api/storage/${ef.storageKey}`);
    pathToUrl.set(path.basename(ef.archivePath), `/api/storage/${ef.storageKey}`);
    pathToUrl.set(`https://media.studio.local/${path.basename(ef.archivePath)}`, `/api/storage/${ef.storageKey}`);
  }

  if (manifest.bg.url && pathToUrl.has(manifest.bg.url)) {
    manifest.bg.url = pathToUrl.get(manifest.bg.url);
  }
  if (manifest.bg.vurl && pathToUrl.has(manifest.bg.vurl)) {
    manifest.bg.vurl = pathToUrl.get(manifest.bg.vurl);
  }
  for (const layer of manifest.master) {
    if (typeof layer.src === 'string' && pathToUrl.has(layer.src)) {
      layer.src = pathToUrl.get(layer.src);
    }
  }

  return { manifest, extractedFiles, legacyMigrated };
}
