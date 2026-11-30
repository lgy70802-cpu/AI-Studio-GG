import assert from 'node:assert/strict';
import { publishCosCatalog } from '../server/services/cosPublisher.js';

const originals = [
  { id: 'test-wallpaper-d92', url: 'wallpaper-1920x462.png' },
  { id: 'test-wallpaper-d69', url: 'wallpaper-1280x480.png' },
  { id: 'test-video-d92', url: 'video-1920x462.mp4', thumbnailUrl: 'wallpaper-1920x462.png' },
];
const live = { version: 1 as const, items: originals };
let preview: typeof live | null = null;
let fail = false;
const operations: string[] = [];
const transport: Parameters<typeof publishCosCatalog>[0] = {
  async read(key) { return key === 'catalog.json' ? live : preview; },
  async stage(source) {
    operations.push(source.key);
    if (fail && source.key === 'video') throw new Error('simulated upload failure');
  },
  async commit(key, catalog) {
    assert.equal(key, 'admin-preview/catalog.json');
    operations.push('catalog');
    preview = catalog;
  },
};
const wallpaper = { id: 'pixbuddy-admin-wallpaper', url: 'https://example.invalid/wallpaper.png', name: '壁纸' };
const video = { id: 'pixbuddy-admin-video', url: 'https://example.invalid/video.mp4' };
const objects = ['wallpaper', 'video'].map(key => ({ key, file: key, type: 'application/octet-stream', bytes: 1 }));
const managed = new Set([wallpaper.id, video.id]);
await publishCosCatalog(transport, 'admin-preview/catalog.json', [wallpaper, video], objects, managed);
assert.deepEqual(operations, ['wallpaper', 'video', 'catalog']);
const saved = preview;
assert.ok(saved);
assert.deepEqual((saved as typeof live).items.slice(0, 3).map(item => item.id), originals.map(item => item.id));
assert.match((saved as typeof live).items[2].thumbnailUrl!, /^https:\/\//);
fail = true;
await assert.rejects(publishCosCatalog(transport, 'admin-preview/catalog.json', [video], objects, managed), /simulated/);
assert.equal(preview, saved);
fail = false;
await publishCosCatalog(transport, 'admin-preview/catalog.json', [{ ...wallpaper, name: '已改名' }], [], managed);
assert.deepEqual((preview as unknown as typeof live).items.slice(3), [{ ...wallpaper, name: '已改名' }]);
assert.deepEqual(live.items, originals);
console.log('COS preview: existing assets, file-first publication, retry and unpublish passed');
