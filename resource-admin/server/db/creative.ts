import type { DatabaseSync } from 'node:sqlite';

export function migrateProjects(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS creative_projects (
      id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('active','archived')),
      revision INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS creative_document_versions (
      project_id TEXT NOT NULL REFERENCES creative_projects(id), revision INTEGER NOT NULL,
      document_json TEXT NOT NULL CHECK(json_valid(document_json)), checksum TEXT NOT NULL,
      created_at INTEGER NOT NULL, operation TEXT NOT NULL, PRIMARY KEY(project_id,revision)
    );
    CREATE VIEW IF NOT EXISTS creative_documents AS
      SELECT p.id,p.status,p.updated_at,v.revision,v.document_json,v.checksum
      FROM creative_projects p JOIN creative_document_versions v ON p.id=v.project_id AND p.revision=v.revision;
    CREATE TABLE IF NOT EXISTS creative_version_assets (
      project_id TEXT NOT NULL, revision INTEGER NOT NULL, file_id TEXT NOT NULL REFERENCES resource_files(id),
      PRIMARY KEY(project_id,revision,file_id),
      FOREIGN KEY(project_id,revision) REFERENCES creative_document_versions(project_id,revision)
    );
    CREATE TABLE IF NOT EXISTS creative_requests (
      project_id TEXT NOT NULL REFERENCES creative_projects(id), request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
      response TEXT NOT NULL, PRIMARY KEY(project_id,request_id)
    );
    CREATE TRIGGER IF NOT EXISTS creative_version_update BEFORE UPDATE ON creative_document_versions
      BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;
    CREATE TRIGGER IF NOT EXISTS creative_version_delete BEFORE DELETE ON creative_document_versions
      BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;
  `);
}
