import assert from 'node:assert/strict';
import {
  createDocument,
  editableDocument,
  normalizeDocument,
  projectTypes,
  type ProjectKind,
} from '../src/shared/creative.js';
import { buildScene } from '../../shared/creative-core/renderer.js';
import { record, step } from '../../shared/creative-core/history.js';

for (const kind of Object.keys(projectTypes) as ProjectKind[]) {
  const legacy = {
    ...createDocument(kind, '旧工程'),
    assets: ['file-1'],
    coverAssetId: 'file-1',
  };
  const document = editableDocument(legacy);
  assert.deepEqual(document, editableDocument(legacy));
  assert.deepEqual(normalizeDocument(document), document);
  assert.deepEqual(document.assets, [{ assetId: 'file-1', fileId: 'file-1' }]);
  assert.equal(legacy.schemaVersion, '1.0');
  assert.throws(() =>
    normalizeDocument({ ...document, defaultLayoutId: 'absent' }),
  );
}
const document = editableDocument(createDocument('theme', '固定场景'));
document.layouts[0].layers.push({
  id: 'image',
  type: 'image',
  visible: true,
  locked: false,
  opacity: 1,
  groupId: null,
  transform: { x: 12, y: 30, width: 160, height: 90, rotation: 0 },
  assetId: null,
  text: '',
  color: '#000000',
  capability: null,
});
const scene = buildScene(document, 'main', {
  now: () => new Date('2026-01-01T00:00:00Z'),
  timeZone: 'UTC',
  assetUrl: () => undefined,
  capabilities: new Set(),
});
assert.equal(scene.layers[0].diagnostic, '素材未解析');
assert.deepEqual(
  scene.layers[0].layer.transform,
  document.layouts[0].layers[0].transform,
);
const history = record({ past: [], future: [] }, 'before');
const undo = step(history, 'after', 'undo');
assert.equal(undo.value, 'before');
assert.equal(step(undo.history, undo.value, 'redo').value, 'after');
console.log(
  'PASS four deterministic migrations, validation, scene diagnostics and history',
);
