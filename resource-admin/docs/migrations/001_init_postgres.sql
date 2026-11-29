-- D92 Studio Online Resource Platform V1.0 - PostgreSQL DDL Migration (001_init_postgres.sql)

BEGIN;

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'operator', 'reviewer', 'viewer')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at BIGINT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_specs (
  id TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  orientation TEXT NOT NULL CHECK (orientation IN ('landscape', 'portrait', 'square')),
  label TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  aspect_ratio TEXT NOT NULL,
  max_fps INTEGER NOT NULL DEFAULT 60,
  max_video_bytes BIGINT NOT NULL DEFAULT 524288000,
  supported_formats_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (model, orientation)
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('template','image','video','gif','vector','font','widget_preset','plugin_capability')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  sub_category_id TEXT,
  author TEXT NOT NULL DEFAULT 'D92 Studio Official',
  entitlement TEXT NOT NULL DEFAULT 'free' CHECK (entitlement IN ('free', 'pro', 'vip')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'unpublished', 'archived')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  supported_devices_json JSONB NOT NULL DEFAULT '["D92","D69"]'::jsonb,
  supported_resolutions_json JSONB NOT NULL DEFAULT '["1920x462","462x1920","1280x480","480x1280"]'::jsonb,
  orientations_json JSONB NOT NULL DEFAULT '["landscape","portrait"]'::jsonb,
  published_version_id TEXT,
  downloads BIGINT NOT NULL DEFAULT 0,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  accent_hex TEXT NOT NULL DEFAULT '#2563EB',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS resource_tags (
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (resource_id, tag_id)
);

CREATE TABLE IF NOT EXISTS resource_versions (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  schema_version TEXT NOT NULL DEFAULT '2.0.0',
  min_client_version TEXT NOT NULL DEFAULT '2.0.0',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'unpublished', 'archived')),
  immutable BOOLEAN NOT NULL DEFAULT FALSE,
  changelog TEXT NOT NULL DEFAULT '',
  checksum TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  required_capabilities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  manifest_json JSONB,
  created_by TEXT NOT NULL,
  reviewed_by TEXT,
  published_at BIGINT,
  created_at BIGINT NOT NULL,
  UNIQUE (resource_id, version)
);

CREATE TABLE IF NOT EXISTS resource_files (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES resource_versions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('primary','thumbnail','thumb_landscape','thumb_portrait','font','asset','package')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  ext TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  duration_sec NUMERIC(10,2),
  orientation TEXT,
  storage_key TEXT NOT NULL,
  thumb_key TEXT,
  license_info TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS resource_layouts (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES resource_versions(id) ON DELETE CASCADE,
  device_model TEXT NOT NULL,
  orientation TEXT NOT NULL CHECK (orientation IN ('landscape', 'portrait', 'square')),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  follow_master BOOLEAN NOT NULL DEFAULT TRUE,
  layout_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS resource_dependencies (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES resource_versions(id) ON DELETE CASCADE,
  dep_type TEXT NOT NULL CHECK (dep_type IN ('font','image','video','gif','vector','widget','plugin')),
  dep_key TEXT NOT NULL,
  dep_version TEXT NOT NULL DEFAULT '1.0.0',
  sha256 TEXT,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  license_name TEXT
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  placement TEXT NOT NULL DEFAULT 'featured_row',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS collection_items (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, resource_id)
);

CREATE TABLE IF NOT EXISTS download_records (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL,
  version TEXT NOT NULL,
  client_id TEXT NOT NULL,
  device_model TEXT NOT NULL,
  client_version TEXT NOT NULL,
  user_tier TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_resources_kind_status ON resources(kind, status);
CREATE INDEX IF NOT EXISTS idx_resources_updated ON resources(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_resources_downloads ON resources(downloads DESC);
CREATE INDEX IF NOT EXISTS idx_versions_resource ON resource_versions(resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_downloads_created ON download_records(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

COMMIT;
