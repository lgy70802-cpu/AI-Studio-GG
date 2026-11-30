import type {
  AssetReference,
  Scene,
} from '../../../shared/creative-core/schema.js';
import {
  identifier,
  validateScene,
} from '../../../shared/creative-core/validation.js';
import { migrateV1 } from '../../../shared/creative-core/migrations.js';
export const projectTypes = {
  wallpaper: {
    label: '壁纸',
    field: '画面适配',
    choices: ['cover', 'contain', 'stretch'],
  },
  theme: { label: '主题', field: '背景样式', choices: ['solid', 'gradient'] },
  clock: {
    label: '时钟',
    field: '时间格式',
    choices: ['HH:mm', 'HH:mm:ss', 'hh:mm a'],
  },
  plugin: { label: '插件', field: '插件类别', choices: ['display', 'utility'] },
} as const;
export type ProjectKind = keyof typeof projectTypes;
export interface LegacyDocument {
  schemaVersion: '1.0';
  kind: ProjectKind;
  name: string;
  description: string;
  coverAssetId: string | null;
  assets: string[];
  settings: { preset: string; accent: string };
}
export type DocumentV2 = Omit<LegacyDocument, 'schemaVersion' | 'assets'> &
  Scene & {
    schemaVersion: '2.0.0';
    assets: AssetReference[];
  };
export type CreativeDocument = LegacyDocument | DocumentV2;
export function editableDocument(document: CreativeDocument): DocumentV2 {
  return document.schemaVersion === '1.0' ? migrateV1(document) : document;
}
export function fileIds(document: CreativeDocument) {
  return document.schemaVersion === '1.0'
    ? document.assets
    : document.assets.map((asset) => asset.fileId);
}
export interface Project {
  id: string;
  status: 'active' | 'archived';
  revision: number;
  checksum: string;
  updated_at: number;
  document: CreativeDocument;
}
export function createDocument(
  kind: ProjectKind,
  name: string,
): LegacyDocument {
  return {
    schemaVersion: '1.0',
    kind,
    name,
    description: '',
    coverAssetId: null,
    assets: [],
    settings: { preset: projectTypes[kind].choices[0], accent: '#6554dc' },
  };
}
export function normalizeDocument(input: CreativeDocument): CreativeDocument {
  if (input?.schemaVersion !== '2.0.0') return normalizeLegacy(input);
  if (!Array.isArray(input.assets) || input.assets.length > 100)
    throw Error('素材列表无效。');
  const ids = new Set<string>();
  const assets = input.assets.map((asset) => {
    if (
      !identifier(asset?.assetId) ||
      !identifier(asset.fileId) ||
      ids.has(asset.assetId)
    )
      throw Error('素材引用无效。');
    ids.add(asset.assetId);
    return { assetId: asset.assetId, fileId: asset.fileId };
  });
  const common = normalizeLegacy({
    ...input,
    schemaVersion: '1.0',
    assets: assets.map((asset) => asset.fileId),
  });
  return {
    ...common,
    ...validateScene(input, common.kind, ids),
    schemaVersion: '2.0.0',
    assets,
  };
}
function normalizeLegacy(input: LegacyDocument): LegacyDocument {
  if (
    !input ||
    input.schemaVersion !== '1.0' ||
    !Object.hasOwn(projectTypes, input.kind) ||
    typeof input.name !== 'string' ||
    !input.name.trim() ||
    input.name.length > 120 ||
    typeof input.description !== 'string' ||
    input.description.length > 4000 ||
    (input.coverAssetId != null &&
      (typeof input.coverAssetId !== 'string' ||
        !input.coverAssetId ||
        input.coverAssetId.length > 128)) ||
    !Array.isArray(input.assets) ||
    input.assets.length > 100 ||
    input.assets.some(
      (id) => typeof id !== 'string' || !id || id.length > 128,
    ) ||
    !input.settings ||
    !(projectTypes[input.kind].choices as readonly string[]).includes(
      input.settings.preset,
    ) ||
    typeof input.settings.accent !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(input.settings.accent)
  )
    throw new Error('工程名称、Schema、素材引用或类型属性无效。');
  return {
    schemaVersion: '1.0',
    kind: input.kind,
    name: input.name.trim(),
    description: input.description,
    coverAssetId: input.coverAssetId ?? null,
    assets: [...new Set(input.assets)],
    settings: {
      preset: input.settings.preset,
      accent: input.settings.accent.toLowerCase(),
    },
  };
}
