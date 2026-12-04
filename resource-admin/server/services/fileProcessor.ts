import { imageSize } from 'image-size';
import { Jimp } from 'jimp';
import path from 'node:path';
import type { DeviceCapabilitySpec, ResourceKind, ScreenOrientation } from '../../src/shared/types.js';
import { db } from '../db/database.js';
import { saveObjectBuffer, saveThumbBuffer } from './storage.js';

export interface ProcessedFileMetadata {
  kind: ResourceKind;
  ext: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  orientation: ScreenOrientation | null;
  matchedDevices: string[];
  matchedResolutions: string[];
  storageKey: string;
  thumbKey: string | null;
  sanitized: boolean;
  licenseInfo: string | null;
}

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.ps1', '.sh', '.vbs', '.js', '.mjs', '.cjs', '.ts', '.html', '.htm', '.php', '.py',
]);

export function classifyOrientation(width: number | null, height: number | null): ScreenOrientation | null {
  if (!width || !height) return null;
  if (width > height) return 'landscape';
  if (height > width) return 'portrait';
  return 'square';
}

export function matchDeviceSpecs(width: number | null, height: number | null): {
  devices: string[];
  resolutions: string[];
} {
  const rows = db.prepare('SELECT model, orientation, width, height FROM device_specs WHERE active = 1').all() as Array<{
    model: string;
    orientation: ScreenOrientation;
    width: number;
    height: number;
  }>;
  if (!width || !height) {
    return {
      devices: Array.from(new Set(rows.map((r) => r.model))),
      resolutions: rows.map((r) => `${r.width}x${r.height}`),
    };
  }
  const ratio = width / height;
  const matchedModels = new Set<string>();
  const matchedRes = new Set<string>();

  for (const spec of rows) {
    const specRatio = spec.width / spec.height;
    const sameOri =
      (width >= height && spec.width >= spec.height) ||
      (height > width && spec.height > spec.width);
    if (sameOri && Math.abs(ratio - specRatio) / specRatio <= 0.45) {
      matchedModels.add(spec.model);
      matchedRes.add(`${spec.width}x${spec.height}`);
    }
  }

  if (matchedModels.size === 0) {
    const ori = classifyOrientation(width, height);
    for (const spec of rows) {
      if (ori === 'square' || spec.orientation === ori) {
        matchedModels.add(spec.model);
        matchedRes.add(`${spec.width}x${spec.height}`);
      }
    }
  }

  return {
    devices: Array.from(matchedModels),
    resolutions: Array.from(matchedRes),
  };
}

function detectMagicType(buf: Buffer, ext: string): { kind: ResourceKind; mime: string } | null {
  if (buf.length < 4) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: 'image', mime: 'image/png' };
  }
  // GIF: GIF87a / GIF89a
  const head6 = buf.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { kind: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { kind: 'image', mime: 'image/webp' };
  }
  // MP4 / M4V / MOV: offset 4 == 'ftyp'
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { kind: 'video', mime: ext === '.mov' ? 'video/quicktime' : 'video/mp4' };
  }
  // WebM / Matroska EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'video', mime: 'video/webm' };
  }
  // Fonts: TTF (00 01 00 00), OTF (OTTO), WOFF (wOFF), WOFF2 (wOF2)
  const head4 = buf.subarray(0, 4).toString('ascii');
  if (buf.subarray(0, 4).equals(Buffer.from([0x00, 0x01, 0x00, 0x00])) || head4 === 'OTTO' || head4 === 'wOFF' || head4 === 'wOF2') {
    const mime = head4 === 'wOF2' ? 'font/woff2' : head4 === 'wOFF' ? 'font/woff' : head4 === 'OTTO' ? 'font/otf' : 'font/ttf';
    return { kind: 'font', mime };
  }
  // ZIP / .mirabox / .d92pkg: PK 03 04
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) {
    return { kind: ext === '.pixbuddyplugin' ? 'plugin_capability' : 'template', mime: 'application/zip' };
  }
  // SVG check
  if (ext === '.svg') {
    const textHead = buf.subarray(0, Math.min(buf.length, 2048)).toString('utf8').trim().toLowerCase();
    if (textHead.includes('<svg')) {
      return { kind: 'vector', mime: 'image/svg+xml' };
    }
  }
  // JSON theme package (.d92theme.json / .json)
  if (ext === '.json') {
    const text = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8').trim();
    if (text.startsWith('{')) {
      return { kind: 'template', mime: 'application/json' };
    }
  }
  return null;
}

export function sanitizeSvgBuffer(raw: Buffer): Buffer {
  let svg = raw.toString('utf8');
  if (/<!ENTITY/i.test(svg)) {
    throw new Error('SVG 包含禁止的 XML ENTITY 声明，已被安全策略拦截。');
  }
  svg = svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*data:text\/html[^'"]*\2/gi, '');
  if (!/<svg[\s>]/i.test(svg)) {
    throw new Error('无效的 SVG 矢量文件结构。');
  }
  return Buffer.from(svg, 'utf8');
}

function* mp4Boxes(buf: Buffer, start: number, end: number) {
  for (let offset = start; offset + 8 <= end;) {
    let size = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      header = 16;
      if (offset + header > end) return;
      const extended = buf.readBigUInt64BE(offset + 8);
      if (extended > BigInt(end - offset)) return;
      size = Number(extended);
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || size > end - offset) return;
    yield { type, start: offset + header, end: offset + size };
    offset += size;
  }
}

function parseMp4Dimensions(buf: Buffer): { width: number | null; height: number | null; durationSec: number | null } {
  const unknown = { width: null, height: null, durationSec: null };
  const movie = Array.from(mp4Boxes(buf, 0, buf.length)).find(box => box.type === 'moov');
  if (!movie) return unknown;
  const boxes = Array.from(mp4Boxes(buf, movie.start, movie.end));
  const header = boxes.find(box => box.type === 'mvhd');
  let durationSec: number | null = null;
  if (header && header.start < header.end) {
    const version = buf[header.start];
    const offset = header.start + (version === 1 ? 20 : 12);
    if ((version === 0 || version === 1) && offset + (version === 1 ? 12 : 8) <= header.end) {
      const scale = buf.readUInt32BE(offset);
      const duration = version === 1 ? buf.readBigUInt64BE(offset + 4) : BigInt(buf.readUInt32BE(offset + 4));
      const unset = version === 1 ? 0xffffffffffffffffn : 0xffffffffn;
      if (scale && duration > 0n && duration !== unset) durationSec = Number(duration) / scale;
    }
  }
  for (const track of boxes.filter(box => box.type === 'trak')) {
    const children = Array.from(mp4Boxes(buf, track.start, track.end));
    const media = children.find(box => box.type === 'mdia');
    const dimensions = children.find(box => box.type === 'tkhd');
    if (!media || !dimensions) continue;
    const handler = Array.from(mp4Boxes(buf, media.start, media.end)).find(box => box.type === 'hdlr');
    if (!handler || handler.end - handler.start < 12 || buf.toString('ascii', handler.start + 8, handler.start + 12) !== 'vide') continue;
    const version = buf[dimensions.start];
    const matrix = dimensions.start + (version === 1 ? 52 : 40);
    const size = matrix + 36;
    if ((version !== 0 && version !== 1) || size + 8 > dimensions.end) continue;
    const width = buf.readUInt32BE(size) >>> 16;
    const height = buf.readUInt32BE(size + 4) >>> 16;
    if (!width || !height) continue;
    const rotated = buf.readInt32BE(matrix) === 0 && buf.readInt32BE(matrix + 16) === 0;
    return { width: rotated ? height : width, height: rotated ? width : height, durationSec };
  }
  return { ...unknown, durationSec };
}

function makePreviewSvgThumb(title: string, subtitle: string, w: number, h: number, accent: string): Buffer {
  const safeTitle = title.replace(/[<>&"']/g, '');
  const safeSub = subtitle.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
  <rect width="480" height="240" fill="#0F172A"/>
  <rect x="16" y="16" width="448" height="208" rx="12" fill="#1E293B" stroke="${accent}" stroke-opacity="0.5"/>
  <text x="36" y="112" fill="#F8FAFC" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="700">${safeTitle.slice(0, 26)}</text>
  <text x="36" y="148" fill="#94A3B8" font-family="JetBrains Mono, monospace" font-size="13">${safeSub} · ${w || '?'}x${h || '?'}</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

export async function processUploadedBuffer(
  rawBuffer: Buffer,
  fileName: string,
  options?: { licenseInfo?: string; maxBytes?: number }
): Promise<ProcessedFileMetadata> {
  const ext = path.extname(fileName).toLowerCase();
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error(`不允许上传的文件类型 (${ext || '未知扩展名'})：禁止脚本与可执行代码。`);
  }

  const maxLimit = options?.maxBytes ?? 500 * 1024 * 1024;
  if (rawBuffer.length === 0 || rawBuffer.length > maxLimit) {
    throw new Error(`文件大小超出限制 (${rawBuffer.length} bytes)。`);
  }

  const detected = detectMagicType(rawBuffer, ext);
  if (!detected) {
    throw new Error(`文件魔数校验失败：文件内容与扩展名 ${ext} 不匹配或不在白名单内。`);
  }

  if (ext === '.pixbuddyplugin' && (detected.kind !== 'plugin_capability' || rawBuffer.length > 64 * 1024 * 1024))
    throw new Error('插件包必须是 64 MiB 以内的 ZIP 文件。');

  let finalBuffer = rawBuffer;
  let sanitized = false;
  if (detected.kind === 'vector') {
    finalBuffer = sanitizeSvgBuffer(rawBuffer);
    sanitized = true;
  }

  let width: number | null = null;
  let height: number | null = null;
  let durationSec: number | null = null;

  if (detected.kind === 'image' || detected.kind === 'gif' || detected.kind === 'vector') {
    try {
      const dims = imageSize(finalBuffer);
      width = dims.width ?? null;
      height = dims.height ?? null;
    } catch {
      // Fallback if SVG viewBox missing explicit size
      width = 1920;
      height = 462;
    }
  } else if (detected.kind === 'video') {
    const parsed = parseMp4Dimensions(finalBuffer);
    width = parsed.width;
    height = parsed.height;
    durationSec = parsed.durationSec;
  } else if (detected.kind === 'font') {
    width = 640;
    height = 320;
  }

  const orientation = classifyOrientation(width, height);
  const { devices, resolutions } = matchDeviceSpecs(width, height);
  const stored = saveObjectBuffer(finalBuffer, ext);

  let thumbKey: string | null = null;
  if (detected.kind === 'image' && (ext === '.png' || ext === '.jpg' || ext === '.jpeg')) {
    try {
      const img = await Jimp.read(finalBuffer);
      if (img.width > 480) {
        img.resize({ w: 480 });
      }
      const thumbBuf = await img.getBuffer('image/png');
      thumbKey = saveThumbBuffer(thumbBuf, stored.sha256, '.png');
    } catch {
      const svgThumb = makePreviewSvgThumb(path.basename(fileName, ext), detected.mime, width ?? 0, height ?? 0, '#2563EB');
      thumbKey = saveThumbBuffer(svgThumb, stored.sha256, '.svg');
    }
  } else if (detected.kind === 'vector') {
    thumbKey = saveThumbBuffer(finalBuffer, stored.sha256, '.svg');
  } else if (detected.kind === 'image' || detected.kind === 'gif') {
    // WebP or GIF can be served directly as thumb if small, or wrap preview SVG
    thumbKey = stored.storageKey;
  } else {
    const svgThumb = makePreviewSvgThumb(
      path.basename(fileName, ext),
      detected.kind.toUpperCase(),
      width ?? 0,
      height ?? 0,
      detected.kind === 'video' ? '#0EA5E9' : '#6366F1'
    );
    thumbKey = saveThumbBuffer(svgThumb, stored.sha256, '.svg');
  }

  return {
    kind: detected.kind,
    ext,
    mimeType: detected.mime,
    sizeBytes: stored.sizeBytes,
    sha256: stored.sha256,
    width,
    height,
    durationSec,
    orientation,
    matchedDevices: devices,
    matchedResolutions: resolutions,
    storageKey: stored.storageKey,
    thumbKey,
    sanitized,
    licenseInfo: options?.licenseInfo || null,
  };
}
