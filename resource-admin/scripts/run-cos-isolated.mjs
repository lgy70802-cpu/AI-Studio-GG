import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const root = mkdtempSync(path.join(tmpdir(), 'pixbuddy-cos-test-'));
Object.assign(process.env, {
  D92_DB_PATH: path.join(root, 'test.db'),
  D92_STORAGE_ROOT: path.join(root, 'storage'),
  PIXBUDDY_COS_MODE: 'disabled',
  PIXBUDDY_COS_SECRET_ID: '',
  PIXBUDDY_COS_SECRET_KEY: '',
});
await import('./cos-publish-test.ts');
