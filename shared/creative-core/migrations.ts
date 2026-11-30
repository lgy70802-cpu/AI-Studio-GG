import { initialScene, type AssetReference } from './schema.js';

export function migrateV1<T extends { schemaVersion: '1.0'; assets: string[] }>(
  document: T,
) {
  const { schemaVersion: _version, assets, ...fields } = document;
  return {
    ...fields,
    schemaVersion: '2.0.0' as const,
    ...initialScene(),
    assets: assets.map((fileId): AssetReference => ({
      assetId: fileId,
      fileId,
    })),
  };
}
