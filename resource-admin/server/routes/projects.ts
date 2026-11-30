import { buildCreativePackage, preflight, sha256, type DeviceTarget } from '../services/creativePackage.js';
import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { db, runTransaction } from '../db/database.js';
import { requireAuth, requireRole, writeAuditLog } from '../services/auth.js';
import {
  normalizeDocument,
  editableDocument, fileIds,
  type CreativeDocument,
} from '../../src/shared/creative.js';

export const projects = express.Router();
projects.use(
  requireAuth,
  requireRole(['super_admin']),
  express.json({ limit: '128kb' }),
);
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function read(id: string) {
  const row = db.prepare('SELECT * FROM creative_documents WHERE id=?').get(id);
  if (!row) throw new Problem(404, '找不到项目。');
  const { document_json, ...meta } = row;
  return {
    ...meta,
    revision: Number(row.revision),
    status: String(row.status),
    document: JSON.parse(String(document_json)) as CreativeDocument,
  };
}
function snapshot(
  id: string,
  revision: number,
  input: CreativeDocument,
  operation: string,
) {
  let doc: CreativeDocument;
  try {
    doc = normalizeDocument(input);
  } catch {
    throw new Problem(400, '工程字段无效。');
  }
  const json = JSON.stringify(doc);
  const now = Date.now();
  db.prepare('INSERT INTO creative_document_versions VALUES(?,?,?,?,?,?)').run(
    id,
    revision,
    json,
    hash(json),
    now,
    operation,
  );
  if (
    doc.coverAssetId &&
    !db
      .prepare(
        "SELECT 1 FROM resource_files WHERE id=? AND mime_type LIKE 'image/%'",
      )
      .get(doc.coverAssetId)
  ) {
    throw new Problem(400, '工程封面必须关联有效图片。');
  }
  const files = new Set(fileIds(doc));
  if (doc.coverAssetId) files.add(doc.coverAssetId);
  for (const file of files) {
    if (!db.prepare('SELECT id FROM resource_files WHERE id=?').get(file))
      throw new Problem(400, '素材引用已失效。');
    db.prepare('INSERT INTO creative_version_assets VALUES(?,?,?)').run(
      id,
      revision,
      file,
    );
  }
  db.prepare(
    'UPDATE creative_projects SET revision=?,updated_at=? WHERE id=?',
  ).run(revision, now, id);
}
function create(doc: CreativeDocument, operation: string) {
  const id = randomUUID();
  const now = Date.now();
  db.prepare("INSERT INTO creative_projects VALUES(?,'active',1,?,?)").run(
    id,
    now,
    now,
  );
  snapshot(id, 1, doc, operation);
  return id;
}
projects.get('/', (req, res) => {
  const rows =
    db.prepare(`SELECT id,status,updated_at,revision,json_extract(document_json,'$.kind') kind,
    json_extract(document_json,'$.name') name FROM creative_documents
    WHERE (?='' OR status=?) AND (?='' OR json_extract(document_json,'$.kind')=?)
    AND instr(lower(json_extract(document_json,'$.name')),lower(?))>0 ORDER BY updated_at DESC,id
    LIMIT ? OFFSET ?`);
  const status = String(req.query.status || ''),
    kind = String(req.query.kind || '');
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
  res.json(
    rows.all(
      status,
      status,
      kind,
      kind,
      String(req.query.q || ''),
      Math.floor(limit),
      Math.max(0, Math.floor(Number(req.query.offset) || 0)),
    ),
  );
});
projects.get('/assets', (_req, res) => {
  res.json(
    db
      .prepare(
        'SELECT id,file_name,mime_type,storage_key FROM resource_files ORDER BY created_at DESC,id',
      )
      .all(),
  );
});
projects.get('/:id/versions/:revision/package', async (req, res, next) => {
  try {
    const revision = Number(req.params.revision);
    const layoutId = req.query.layout;
    const targetId = req.query.device;
    if (!Number.isSafeInteger(revision) || revision < 1 || typeof layoutId !== 'string' || typeof targetId !== 'string')
      throw new Problem(400, '请选择有效版本、布局和设备。');
    const target = db.prepare('SELECT id,model,width,height,orientation FROM device_specs WHERE id=? AND active=1').get(targetId) as DeviceTarget | undefined;
    if (!target) throw new Problem(404, '目标设备不存在。');
    const row = db.prepare('SELECT document_json,checksum FROM creative_document_versions WHERE project_id=? AND revision=?').get(req.params.id, revision);
    if (!row) throw new Problem(404, '工程快照不存在。');
    const json = String(row.document_json);
    const checksum = String(row.checksum);
    if (sha256(json) !== checksum) throw new Problem(409, '工程快照 SHA-256 不匹配。');
    const document = normalizeDocument(JSON.parse(json));
    if (document.schemaVersion !== '2.0.0') throw new Problem(422, '请先保存为工程 2.0.0。');
    const report = preflight(document, layoutId, target);
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.download !== '1') {
      res.status(report.blockers.length ? 422 : 200).json(report);
      return;
    }
    if (report.blockers.length) throw new Problem(422, report.blockers.join(' '));
    const result = await buildCreativePackage(document, layoutId, target, {id:req.params.id,revision,checksum});
    res.setHeader('X-Package-SHA256', result.checksum);
    res.attachment('creative-r' + revision + '.d92pkg').send(result.bytes);
  } catch (error) { next(error); }
});

projects.get('/:id', (req, res) => {
  res.json(read(req.params.id));
});
projects.get('/:id/versions', (req, res) => {
  read(req.params.id);
  res.json(
    db
      .prepare(
        'SELECT revision,checksum,created_at,operation FROM creative_document_versions WHERE project_id=? ORDER BY revision DESC',
      )
      .all(req.params.id),
  );
});
projects.post('/', (req, res) => {
  const result = runTransaction(() => {
    const id = create(req.body.document, 'create');
    writeAuditLog(req.authUser!, 'create', 'creative_project', id, {});
    return read(id);
  });
  res.status(201).json(result);
});
function mutation(
  op: 'save' | 'restore' | 'duplicate' | 'status',
): express.RequestHandler {
  return (req, res) => {
    const id = String(req.params.id);
    const key = req.body.requestId;
    if (typeof key !== 'string' || !/^[\w-]{1,80}$/.test(key))
      throw new Problem(400, '缺少有效请求标识。');
    const fingerprint = hash(
      JSON.stringify([op, req.params.versionId, req.body]),
    );
    const result = runTransaction(() => {
      const prior = db
        .prepare(
          'SELECT * FROM creative_requests WHERE project_id=? AND request_id=?',
        )
        .get(id, key);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new Problem(409, '同一请求标识的内容已改变。');
        return JSON.parse(String(prior.response));
      }
      const current = read(id);
      const revision = Number(current['revision']);
      if (req.body.revision !== revision)
        throw new Problem(409, '版本冲突，请重新打开项目后核对修改。');
      if (op !== 'status' && current['status'] === 'archived')
        throw new Problem(409, '请先恢复归档。');
      let target = id;
      if (op === 'duplicate')
        target = create(
          {
            ...current.document,
            name: current.document.name.slice(0, 115) + ' 副本',
          },
          op,
        );
      else {
        let document = current.document;
        if (op === 'restore') {
          const old = db
            .prepare(
              'SELECT document_json FROM creative_document_versions WHERE project_id=? AND revision=?',
            )
            .get(id, Number(req.params.versionId));
          if (!old) throw new Problem(404, '找不到此工程版本。');
          document = JSON.parse(String(old.document_json));
          if (current.document.schemaVersion === '2.0.0') document = editableDocument(document);
        }
        if (op === 'save') {
          document = req.body.document;
          if (document?.kind !== current.document.kind)
            throw new Problem(400, '工程类型无效。');
        }
        if (op === 'status' && req.body.status === undefined) {
          if (current.status === 'archived')
            throw new Problem(409, '请先恢复归档。');
          const fields = ['name', 'description', 'coverAssetId'] as const;
          const edits = Object.fromEntries(
            fields
              .filter((k) => Object.hasOwn(req.body, k))
              .map((k) => [k, req.body[k]]),
          );
          if (!Object.keys(edits).length)
            throw new Problem(400, '缺少项目属性。');
          document = { ...document, ...edits };
        } else if (op === 'status') {
          if (!['active', 'archived'].includes(req.body.status))
            throw new Problem(400, '归档状态无效。');
          db.prepare('UPDATE creative_projects SET status=? WHERE id=?').run(
            req.body.status,
            id,
          );
        }
        snapshot(id, revision + 1, document, op === 'status' ? (req.body.status || 'metadata') : op);
      }
      writeAuditLog(req.authUser!, op, 'creative_project', target, {
        source: id,
        fromRevision: revision,
        restoredRevision: req.params.versionId,
      });
      const response = read(target);
      db.prepare('INSERT INTO creative_requests VALUES(?,?,?,?)').run(
        id,
        key,
        fingerprint,
        JSON.stringify(response),
      );
      return response;
    });
    res.json(result);
  };
}
projects.put('/:id/document', mutation('save'));
projects.patch('/:id', mutation('status'));
projects.post('/:id/restore/:versionId', mutation('restore'));
projects.post('/:id/duplicate', mutation('duplicate'));
projects.use(((err, _req, res, next) => {
  if (err instanceof Problem)
    res.status(err.status).json({ error: err.message });
  else if (err.type === 'entity.too.large')
    res.status(413).json({ error: '工程超过大小限制。' });
  else if (err.type === 'entity.parse.failed')
    res.status(400).json({ error: 'JSON 无效。' });
  else next(err);
}) as express.ErrorRequestHandler);
