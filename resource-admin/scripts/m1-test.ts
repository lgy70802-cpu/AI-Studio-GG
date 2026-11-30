import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import express from 'express';
import {
  createDocument,
  normalizeDocument,
  projectTypes,
  type ProjectKind,
} from '../src/shared/creative.js';

const dir = mkdtempSync(path.join(tmpdir(), 'pixbuddy-m1-'));
Object.assign(process.env, {
  D92_DB_PATH: path.join(dir, 'test.db'),
  D92_STORAGE_ROOT: path.join(dir, 'storage'),
  PIXBUDDY_COS_MODE: 'disabled',
});
const { db, initDatabase } = await import('../server/db/database.js');
const { migrateProjects } = await import('../server/db/creative.js');
const { projects } = await import('../server/routes/projects.js');
const { signSessionToken } = await import('../server/services/auth.js');
for (const kind of Object.keys(projectTypes) as ProjectKind[]) {
  const doc = createDocument(kind, '样例');
  assert.deepEqual(normalizeDocument(doc), doc);
  assert.throws(() => normalizeDocument({ ...doc, name: '' }));
  assert.throws(() =>
    normalizeDocument({ ...doc, settings: { ...doc.settings, preset: 'bad' } }),
  );
}
console.log('PASS four document types and validation');
initDatabase();
const baseline = db.prepare('SELECT count(*) n FROM resources').get()!.n;
migrateProjects(db);
migrateProjects(db);
assert.equal(db.prepare('SELECT count(*) n FROM resources').get()!.n, baseline);
const app = express().use('/projects', projects);
const server = app.listen(0, '127.0.0.1');
await new Promise<void>((r) => server.once('listening', r));
const base =
  'http://127.0.0.1:' +
  (server.address() as { port: number }).port +
  '/projects';
const token = signSessionToken({
  id: 'env-super-admin',
  email: 'test@localhost',
  displayName: 'Test',
  role: 'super_admin',
});
async function req(url: string, method = 'GET', body?: object, expected = 200) {
  const r = await fetch(base + url, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  assert.equal(r.status, expected, JSON.stringify(data));
  return data;
}
try {
  assert.equal((await fetch(base)).status, 401);
  const doc = createDocument('clock', '钟');
  doc.assets = [
    String(db.prepare('SELECT id FROM resource_files LIMIT 1').get()!.id),
  ];
  doc.coverAssetId = String(db.prepare("SELECT id FROM resource_files WHERE mime_type LIKE 'image/%' LIMIT 1").get()!.id);
  const first = await req('', 'POST', { document: doc }, 201);
  const p = '/' + first.id;
  const body = {
    revision: 1,
    requestId: randomUUID(),
    document: { ...doc, name: '新名称' },
  };
  const saved = await req(p + '/document', 'PUT', body);
  assert.equal(saved.revision, 2);
  assert.equal(
    saved.checksum,
    createHash('sha256').update(JSON.stringify(saved.document)).digest('hex'),
  );
  assert.deepEqual(await req(p + '/document', 'PUT', body), saved);
  await req(p + '/document', 'PUT', { ...body, requestId: randomUUID() }, 409);
  await req(p + '/document', 'PUT', { ...body, document: doc }, 409);
  await req(
    p + '/document',
    'PUT',
    {
      ...body,
      revision: 2,
      requestId: randomUUID(),
      document: { ...doc, assets: ['missing'] },
    },
    400,
  );
  await req(p + '/document', 'PUT', { padding: 'a'.repeat(140000) }, 413);
  assert.equal((await req(p + '/versions')).length, 2);
  const restored = await req(p + '/restore/1', 'POST', {
    revision: 2,
    requestId: randomUUID(),
  });
  assert.equal(restored.revision, 3);
  assert.deepEqual(restored.document, doc);
  const copy = await req(p + '/duplicate', 'POST', {
    revision: 3,
    requestId: randomUUID(),
  });
  assert.notEqual(copy.id, first.id);
  assert.deepEqual(copy.document.assets, doc.assets);
  assert.equal(copy.revision, 1);
  for (const [revision, status] of [
    [3, 'archived'],
    [4, 'active'],
  ] as const) {
    assert.equal(
      (await req(p, 'PATCH', { revision, status, requestId: randomUUID() }))
        .status,
      status,
    );
  }
  assert.equal((await req(p)).revision, 5);
  const metadata=await req(p,'PATCH',{revision:5,requestId:randomUUID(),name:'改名'});
  assert.equal(metadata.document.name,'改名');
  assert.equal(metadata.document.coverAssetId,doc.coverAssetId);
  await req(p,'PATCH',{revision:6,requestId:randomUUID(),coverAssetId:'missing'},400);
  assert.equal((await req(p)).revision,6);
  assert.throws(
    () =>
      db
        .prepare('DELETE FROM creative_document_versions WHERE project_id=?')
        .run(first.id),
    /immutable/,
  );
  assert.throws(
    () =>
      db
        .prepare(
          'UPDATE creative_document_versions SET checksum=? WHERE project_id=?',
        )
        .run('bad', first.id),
    /immutable/,
  );
  console.log(
    'PASS migration, auth, checksum, optimistic lock, replay, rollback, request limit, duplicate, archive and immutable restore',
  );
} finally {
  server.close();
  db.close();
}
