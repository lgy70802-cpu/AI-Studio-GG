import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  D92ThemePackageV2,
  DeviceCapabilitySpec,
  ResourceKind,
  ResourceStatus,
  ScreenOrientation,
} from '../../src/shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.D92_DB_PATH ? path.resolve(process.env.D92_DB_PATH) : path.join(DATA_DIR, 'd92-studio.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

let txDepth = 0;

export function runTransaction<T>(fn: () => T): T {
  const isOuter = txDepth === 0;
  const spName = `sp_${txDepth}`;
  txDepth++;
  db.exec(isOuter ? 'BEGIN IMMEDIATE;' : `SAVEPOINT ${spName};`);
  try {
    const result = fn();
    db.exec(isOuter ? 'COMMIT;' : `RELEASE SAVEPOINT ${spName};`);
    return result;
  } catch (err) {
    db.exec(isOuter ? 'ROLLBACK;' : `ROLLBACK TO SAVEPOINT ${spName}; RELEASE SAVEPOINT ${spName};`);
    throw err;
  } finally {
    txDepth--;
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('super_admin','operator','reviewer','viewer')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
      last_login_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pixbuddy_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
      created_at INTEGER NOT NULL,
      last_login_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS pixbuddy_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES pixbuddy_users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pixbuddy_sessions_user ON pixbuddy_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_pixbuddy_sessions_expiry ON pixbuddy_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS device_specs (
      id TEXT PRIMARY KEY,
      model TEXT NOT NULL,
      orientation TEXT NOT NULL CHECK(orientation IN ('landscape','portrait','square')),
      label TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      aspect_ratio TEXT NOT NULL,
      max_fps INTEGER NOT NULL DEFAULT 60,
      max_video_bytes INTEGER NOT NULL DEFAULT 524288000,
      supported_formats_json TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(model, orientation)
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      parent_id TEXT,
      kind TEXT NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(parent_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK(kind IN ('template','image','video','gif','vector','font','widget_preset','plugin_capability')),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category_id TEXT,
      sub_category_id TEXT,
      author TEXT NOT NULL DEFAULT 'D92 Studio Official',
      entitlement TEXT NOT NULL DEFAULT 'free' CHECK(entitlement IN ('free','pro','vip')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_review','published','unpublished','archived')),
      featured INTEGER NOT NULL DEFAULT 0,
      supported_devices_json TEXT NOT NULL DEFAULT '["D92","D69"]',
      supported_resolutions_json TEXT NOT NULL DEFAULT '["1920x462","462x1920","1280x480","480x1280"]',
      orientations_json TEXT NOT NULL DEFAULT '["landscape","portrait"]',
      published_version_id TEXT,
      downloads INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 5.0,
      accent_hex TEXT NOT NULL DEFAULT '#2563EB',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS resource_tags (
      resource_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY(resource_id, tag_id),
      FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE,
      FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resource_versions (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL,
      version TEXT NOT NULL,
      schema_version TEXT NOT NULL DEFAULT '2.0.0',
      min_client_version TEXT NOT NULL DEFAULT '2.0.0',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_review','published','unpublished','archived')),
      immutable INTEGER NOT NULL DEFAULT 0,
      changelog TEXT NOT NULL DEFAULT '',
      checksum TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      required_capabilities_json TEXT NOT NULL DEFAULT '[]',
      manifest_json TEXT,
      created_by TEXT NOT NULL,
      reviewed_by TEXT,
      published_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE(resource_id, version),
      FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resource_files (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('primary','thumbnail','thumb_landscape','thumb_portrait','font','asset','package')),
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      ext TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      width INTEGER,
      height INTEGER,
      duration_sec REAL,
      orientation TEXT,
      storage_key TEXT NOT NULL,
      thumb_key TEXT,
      license_info TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(version_id) REFERENCES resource_versions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resource_layouts (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL,
      device_model TEXT NOT NULL,
      orientation TEXT NOT NULL CHECK(orientation IN ('landscape','portrait','square')),
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      follow_master INTEGER NOT NULL DEFAULT 1,
      layout_json TEXT NOT NULL,
      FOREIGN KEY(version_id) REFERENCES resource_versions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resource_dependencies (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL,
      dep_type TEXT NOT NULL CHECK(dep_type IN ('font','image','video','gif','vector','widget','plugin')),
      dep_key TEXT NOT NULL,
      dep_version TEXT NOT NULL DEFAULT '1.0.0',
      sha256 TEXT,
      required INTEGER NOT NULL DEFAULT 1,
      license_name TEXT,
      FOREIGN KEY(version_id) REFERENCES resource_versions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      cover_url TEXT,
      placement TEXT NOT NULL DEFAULT 'featured_row',
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collection_items (
      collection_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(collection_id, resource_id),
      FOREIGN KEY(collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS operation_slots (
      id TEXT PRIMARY KEY,
      slot_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      target_type TEXT NOT NULL CHECK(target_type IN ('collection','resource','category')),
      target_id TEXT NOT NULL,
      device_filter TEXT NOT NULL DEFAULT 'ALL',
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      start_at INTEGER,
      end_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS widget_presets (
      id TEXT PRIMARY KEY,
      widget_type TEXT NOT NULL,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      description TEXT NOT NULL,
      data_source TEXT NOT NULL,
      supported_devices_json TEXT NOT NULL,
      performance_cost TEXT NOT NULL CHECK(performance_cost IN ('low','medium')),
      editable_params_json TEXT NOT NULL,
      default_w INTEGER NOT NULL,
      default_h INTEGER NOT NULL,
      default_accent TEXT NOT NULL,
      default_config_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS plugin_configs (
      id TEXT PRIMARY KEY,
      plugin_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      required_permissions_json TEXT NOT NULL,
      min_client_version TEXT NOT NULL,
      supported_devices_json TEXT NOT NULL,
      performance_tier TEXT NOT NULL,
      supported_in_runtime INTEGER NOT NULL DEFAULT 1,
      unsupported_reason TEXT,
      default_w INTEGER NOT NULL,
      default_h INTEGER NOT NULL,
      default_accent TEXT NOT NULL,
      default_config_json TEXT NOT NULL,
      declarative_only_note TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS upload_sessions (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      total_size INTEGER NOT NULL,
      chunk_size INTEGER NOT NULL,
      total_chunks INTEGER NOT NULL,
      uploaded_chunks_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK(status IN ('uploading','processing','completed','failed')),
      error_message TEXT,
      detected_kind TEXT,
      detected_width INTEGER,
      detected_height INTEGER,
      detected_orientation TEXT,
      sha256 TEXT,
      resource_id TEXT,
      version_id TEXT,
      thumb_key TEXT,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS download_records (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      version TEXT NOT NULL,
      client_id TEXT NOT NULL,
      device_model TEXT NOT NULL,
      client_version TEXT NOT NULL,
      user_tier TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pixbuddy_cos_resources (
      target TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      PRIMARY KEY (target, resource_id)
    );
    CREATE TABLE IF NOT EXISTS pixbuddy_cos_covers (
      version_id TEXT PRIMARY KEY REFERENCES resource_versions(id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL, sha256 TEXT NOT NULL, mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL, ext TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_resources_kind_status ON resources(kind, status);
    CREATE INDEX IF NOT EXISTS idx_resources_updated ON resources(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_resources_downloads ON resources(downloads DESC);
    CREATE INDEX IF NOT EXISTS idx_versions_resource ON resource_versions(resource_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_files_version ON resource_files(version_id);
    CREATE INDEX IF NOT EXISTS idx_downloads_created ON download_records(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  const columns = db.prepare('PRAGMA table_info(download_records)').all() as Array<{ name: string }>;
  if (!columns.some(column => column.name === 'pixbuddy_user_id')) {
    db.exec('ALTER TABLE download_records ADD COLUMN pixbuddy_user_id TEXT REFERENCES pixbuddy_users(id)');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_downloads_pixbuddy_user ON download_records(pixbuddy_user_id, created_at DESC)');
  seedInitialData();
}

function writeSeedSvg(filename: string, svgContent: string): { storageKey: string; sha256: string; sizeBytes: number } {
  const storageRoot = path.resolve(process.env.D92_STORAGE_ROOT || 'storage', 'objects', 'seed');
  fs.mkdirSync(storageRoot, { recursive: true });
  const buf = Buffer.from(svgContent, 'utf8');
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const fullPath = path.join(storageRoot, filename);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buf);
  }
  return {
    storageKey: `seed/${filename}`,
    sha256,
    sizeBytes: buf.length,
  };
}

function makeSceneSvg(title: string, subtitle: string, w: number, h: number, bg1: string, bg2: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <circle cx="${Math.round(w * 0.82)}" cy="${Math.round(h * 0.3)}" r="${Math.round(Math.min(w, h) * 0.35)}" fill="${accent}" fill-opacity="0.18"/>
  <rect x="${Math.round(w * 0.05)}" y="${Math.round(h * 0.16)}" width="${Math.round(w * 0.9)}" height="${Math.round(h * 0.68)}" rx="18" fill="#0F172A" fill-opacity="0.35" stroke="${accent}" stroke-opacity="0.45" stroke-width="2"/>
  <text x="${Math.round(w * 0.09)}" y="${Math.round(h * 0.48)}" fill="#F8FAFC" font-family="Plus Jakarta Sans, sans-serif" font-size="${Math.max(24, Math.round(h * 0.16))}" font-weight="700">${title}</text>
  <text x="${Math.round(w * 0.09)}" y="${Math.round(h * 0.68)}" fill="#CBD5E1" font-family="JetBrains Mono, monospace" font-size="${Math.max(14, Math.round(h * 0.07))}">${subtitle} · ${w}x${h}</text>
</svg>`;
}

function seedInitialData(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM device_specs').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = Date.now();

  runTransaction(() => {
    // 1. Device Capability Specs (D92 + D69 Landscape & Portrait)
    const specs: DeviceCapabilitySpec[] = [
      {
        id: 'spec-d92-land',
        model: 'D92',
        orientation: 'landscape',
        label: 'D92 横屏超宽副屏',
        width: 1920,
        height: 462,
        aspectRatio: '320:77',
        maxFps: 60,
        maxVideoBytes: 524288000,
        supportedFormats: ['png', 'jpg', 'webp', 'gif', 'mp4', 'webm', 'svg', 'd92theme'],
        active: true,
      },
      {
        id: 'spec-d92-port',
        model: 'D92',
        orientation: 'portrait',
        label: 'D92 竖屏长条副屏',
        width: 462,
        height: 1920,
        aspectRatio: '77:320',
        maxFps: 60,
        maxVideoBytes: 524288000,
        supportedFormats: ['png', 'jpg', 'webp', 'gif', 'mp4', 'webm', 'svg', 'd92theme'],
        active: true,
      },
      {
        id: 'spec-d69-land',
        model: 'D69',
        orientation: 'landscape',
        label: 'D69 横屏桌面屏',
        width: 1280,
        height: 480,
        aspectRatio: '8:3',
        maxFps: 60,
        maxVideoBytes: 314572800,
        supportedFormats: ['png', 'jpg', 'webp', 'gif', 'mp4', 'webm', 'svg', 'd92theme'],
        active: true,
      },
      {
        id: 'spec-d69-port',
        model: 'D69',
        orientation: 'portrait',
        label: 'D69 竖屏桌面屏',
        width: 480,
        height: 1280,
        aspectRatio: '3:8',
        maxFps: 60,
        maxVideoBytes: 314572800,
        supportedFormats: ['png', 'jpg', 'webp', 'gif', 'mp4', 'webm', 'svg', 'd92theme'],
        active: true,
      },
    ];

    const insertSpec = db.prepare(`
      INSERT INTO device_specs (id, model, orientation, label, width, height, aspect_ratio, max_fps, max_video_bytes, supported_formats_json, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of specs) {
      insertSpec.run(s.id, s.model, s.orientation, s.label, s.width, s.height, s.aspectRatio, s.maxFps, s.maxVideoBytes, JSON.stringify(s.supportedFormats), s.active ? 1 : 0);
    }

    // 2. Categories matching d-studio taxonomy
    const categories = [
      { id: 'cat-clock', parentId: null, kind: 'template', slug: 'clock', name: '数字与机械时钟', description: '极简时钟、翻页拟物、经典表盘', sortOrder: 1 },
      { id: 'cat-clock-minimal', parentId: 'cat-clock', kind: 'template', slug: 'minimal', name: '极简时钟', description: '清晰高对比时间排版', sortOrder: 2 },
      { id: 'cat-clock-flip', parentId: 'cat-clock', kind: 'template', slug: 'flip', name: '翻页与拟物', description: '经典翻页时钟风格', sortOrder: 3 },
      { id: 'cat-sysmon', parentId: null, kind: 'template', slug: 'sysmon', name: '性能与效率面板', description: '硬件遥测与双时区协同', sortOrder: 4 },
      { id: 'cat-ambient', parentId: null, kind: 'template', slug: 'ambient', name: '动态氛围主题', description: '桌面美学与渐变光影', sortOrder: 5 },
      { id: 'cat-editorial', parentId: null, kind: 'template', slug: 'editorial', name: '创意排版主题', description: '海报排版、音乐与语录', sortOrder: 6 },
      { id: 'cat-wallpaper', parentId: null, kind: 'image', slug: 'wallpaper', name: '静态壁纸与背景', description: 'JPG/PNG/WebP 高清副屏壁纸', sortOrder: 7 },
      { id: 'cat-motion', parentId: null, kind: 'video', slug: 'motion-bg', name: '动态视频与动图', description: 'MP4/WebM/GIF 循环动态背景', sortOrder: 8 },
      { id: 'cat-vector', parentId: null, kind: 'vector', slug: 'vector-assets', name: '安全矢量素材', description: '经净化校验的 SVG 图标与装饰框', sortOrder: 9 },
      { id: 'cat-fonts', parentId: null, kind: 'font', slug: 'fonts', name: '字体与排版包', description: '带授权声明的 WOFF2/TTF 字体', sortOrder: 10 },
    ];
    const insertCat = db.prepare(`
      INSERT INTO categories (id, parent_id, kind, slug, name, description, sort_order, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const c of categories) {
      insertCat.run(c.id, c.parentId, c.kind, c.slug, c.name, c.description, c.sortOrder);
    }

    // 3. Tags
    const tagList = [
      ['tag-d92', 'D92', 'd92'],
      ['tag-d69', 'D69', 'd69'],
      ['tag-minimal', '极简', 'minimal'],
      ['tag-clock', '时钟', 'clock'],
      ['tag-telemetry', '监控', 'telemetry'],
      ['tag-landscape', '横屏', 'landscape'],
      ['tag-portrait', '竖屏', 'portrait'],
      ['tag-ofl', 'OFL开源授权', 'ofl'],
      ['tag-official', '官方精选', 'official'],
      ['tag-4k', '高分素材', 'highres'],
    ];
    const insertTag = db.prepare('INSERT INTO tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)');
    for (const [id, name, slug] of tagList) {
      insertTag.run(id, name, slug, now);
    }

    // 4. Widget Presets (synced with d-studio WIDGET_CATALOG)
    const insertWidget = db.prepare(`
      INSERT INTO widget_presets (id, widget_type, name, version, description, data_source, supported_devices_json, performance_cost, editable_params_json, default_w, default_h, default_accent, default_config_json, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    const widgets = [
      ['wgt-cpu-gauge', 'cpu-gauge', 'CPU 负载仪表盘', '1.2.0', '实时显示处理器占用率与频率曲线', 'hardware.cpu', '["D92","D69"]', 'low', '["accentColor","bgOpacity","refreshMs"]', 24, 38, '#2563EB', '{"value":38,"label":"CPU LOAD"}'],
      ['wgt-gpu-temp', 'gpu-thermal', 'GPU 温度监测条', '1.1.0', '监控显卡核心温度与风扇转速百分比', 'hardware.gpu', '["D92","D69"]', 'low', '["accentColor","bgOpacity","unit"]', 24, 38, '#0EA5E9', '{"value":56,"label":"GPU TEMP"}'],
      ['wgt-weather-mini', 'weather-card', '本地天气微件', '1.3.0', '声明式城市天气与空气质量简报', 'weather.city', '["D92","D69"]', 'low', '["city","accentColor","bgOpacity"]', 28, 36, '#6366F1', '{"city":"Shanghai","temp":"22°C"}'],
      ['wgt-net-traffic', 'network-speed', '网络吞吐速率条', '1.0.4', '展示实时上下行网速与延迟', 'system.network', '["D92","D69"]', 'medium', '["accentColor","barCount"]', 28, 34, '#10B981', '{"up":"4.2 MB/s","down":"28.4 MB/s"}'],
    ] as const;
    for (const w of widgets) {
      insertWidget.run(...w);
    }

    // 5. Plugin Configs (declarative-only registry, including an unsupported runtime capability for testing interception)
    const insertPlugin = db.prepare(`
      INSERT INTO plugin_configs (id, plugin_key, name, version, category, description, required_permissions_json, min_client_version, supported_devices_json, performance_tier, supported_in_runtime, unsupported_reason, default_w, default_h, default_accent, default_config_json, declarative_only_note, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    const plugins = [
      ['cap-music-info', 'music-info', '音乐播放信息卡片', '2.1.0', '媒体联动', '读取系统 SMTC / MediaSession 正在播放的曲目、歌手与进度', '["media.session.read"]', '2.0.0', '["D92","D69"]', '轻量', 1, null, 30, 36, '#2563EB', '{"track":"Midnight Lo-Fi","artist":"Studio Acoustics","showProgress":true}', '仅通过内置媒体桥接协议订阅元数据，禁止外部 JS 注入'],
      ['cap-pomodoro', 'pomodoro', '番茄钟专注插件', '2.0.0', '效率工具', '25/5 分钟专业番茄工作法计时器，联动桌面专注状态', '["timer.local"]', '2.0.0', '["D92","D69"]', '轻量', 1, null, 26, 34, '#10B981', '{"focusMinutes":25,"breakMinutes":5}', '复用客户端内置 Pomodoro 引擎'],
      ['cap-sysmon', 'system-monitor', '深度系统监控插件', '2.3.0', '系统监控', '多传感器 CPU/GPU 功耗、风扇转速与网络上下行速率', '["system.sensors.read"]', '2.0.0', '["D92","D69"]', '标准', 1, null, 34, 48, '#0EA5E9', '{"refreshSeconds":2,"showNet":true}', '由客户端原生传感器守护进程提供数据'],
      ['cap-quick-notes', 'quick-notes', '电子记事便签', '1.5.0', '效率工具', '常驻桌面备忘录与临时灵感记录板', '["storage.local"]', '2.0.0', '["D92","D69"]', '轻量', 1, null, 26, 42, '#F59E0B', '{"title":"今日备忘","content":"完成 D92 视觉走查"}', '声明式本地持久化便签'],
      ['cap-experimental-3d', 'webgl-holo-shader', '实验性 3D 渲染管线', '3.0.0', '实验能力', '需要客户端 v3.0.0+ 原生 WebGPU/DirectX 合成通道（当前客户端拦截示例）', '["gpu.directx.experimental"]', '3.0.0', '["D92"]', '高性能', 0, '当前 Windows 客户端 (v2.3.0) 未启用 experimental.webgpu-shader 能力，已安全拦截', 40, 40, '#DC2626', '{"shaderPreset":"aurora-mesh"}', '用于验证不支持插件能力的客户端安全拦截策略'],
    ] as const;
    for (const p of plugins) {
      insertPlugin.run(...p);
    }

    // 6. Seed Resources (Templates, Images, Videos, GIFs, Vectors, Fonts)
    const insertResource = db.prepare(`
      INSERT INTO resources (id, slug, kind, name, description, category_id, sub_category_id, author, entitlement, status, featured, supported_devices_json, supported_resolutions_json, orientations_json, published_version_id, downloads, rating, accent_hex, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertVersion = db.prepare(`
      INSERT INTO resource_versions (id, resource_id, version, schema_version, min_client_version, status, immutable, changelog, checksum, size_bytes, required_capabilities_json, manifest_json, created_by, reviewed_by, published_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFile = db.prepare(`
      INSERT INTO resource_files (id, version_id, role, file_name, mime_type, ext, size_bytes, sha256, width, height, duration_sec, orientation, storage_key, thumb_key, license_info, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertLayout = db.prepare(`
      INSERT INTO resource_layouts (id, version_id, device_model, orientation, width, height, follow_master, layout_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertDep = db.prepare(`
      INSERT INTO resource_dependencies (id, version_id, dep_type, dep_key, dep_version, sha256, required, license_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertResTag = db.prepare('INSERT OR IGNORE INTO resource_tags (resource_id, tag_id) VALUES (?, ?)');

    const templateSeeds = [
      {
        id: 'tpl-nordic-clock',
        slug: 'nordic-minimal-clock',
        name: '极简北欧数字时钟',
        desc: '高对比无衬线大字时间、日期与城市状态栏，完整适配 D92 与 D69 横竖屏。',
        cat: 'cat-clock',
        sub: 'cat-clock-minimal',
        entitlement: 'free',
        featured: 1,
        accent: '#2563EB',
        bg1: '#0F172A',
        bg2: '#1E293B',
        minClient: '2.0.0',
        caps: [] as string[],
        downloads: 1842,
        tags: ['tag-d92', 'tag-d69', 'tag-minimal', 'tag-clock', 'tag-official'],
      },
      {
        id: 'tpl-telemetry-pro',
        slug: 'studio-telemetry-pro',
        name: '工作站硬件遥测面板',
        desc: '融合 CPU/GPU 实时负载、系统监控插件与数字时钟，适合双屏生产力桌面。',
        cat: 'cat-sysmon',
        sub: null,
        entitlement: 'pro',
        featured: 1,
        accent: '#0EA5E9',
        bg1: '#090D16',
        bg2: '#172554',
        minClient: '2.0.0',
        caps: ['system-monitor'],
        downloads: 1290,
        tags: ['tag-d92', 'tag-d69', 'tag-telemetry', 'tag-official'],
      },
      {
        id: 'tpl-focus-pomodoro',
        slug: 'focus-studio-pomodoro',
        name: '沉浸式番茄钟与音乐台',
        desc: '左侧媒体卡片联动 SMTC 曲目信息，右侧 25 分钟番茄计时器与极简时钟。',
        cat: 'cat-editorial',
        sub: null,
        entitlement: 'free',
        featured: 1,
        accent: '#10B981',
        bg1: '#062C24',
        bg2: '#0F172A',
        minClient: '2.0.0',
        caps: ['music-info', 'pomodoro'],
        downloads: 965,
        tags: ['tag-d92', 'tag-d69', 'tag-minimal'],
      },
      {
        id: 'tpl-flip-retro',
        slug: 'classic-flip-desk',
        name: '机械翻页桌面时钟',
        desc: '经典暗色拟物翻页数字视觉，搭配日期星期胶囊与多时区显示。',
        cat: 'cat-clock',
        sub: 'cat-clock-flip',
        entitlement: 'vip',
        featured: 0,
        accent: '#F59E0B',
        bg1: '#18181B',
        bg2: '#27272A',
        minClient: '2.1.0',
        caps: [],
        downloads: 743,
        tags: ['tag-d92', 'tag-d69', 'tag-clock'],
      },
      {
        id: 'tpl-nextgen-shader',
        slug: 'holo-shader-preview',
        name: '实验性 3D 光影模板（高版本拦截用例）',
        desc: '要求客户端 v3.0.0 与 webgl-holo-shader 插件能力，用于验证不兼容拦截。',
        cat: 'cat-ambient',
        sub: null,
        entitlement: 'vip',
        featured: 0,
        accent: '#DC2626',
        bg1: '#1E1B4B',
        bg2: '#31102F',
        minClient: '3.0.0',
        caps: ['webgl-holo-shader'],
        downloads: 42,
        tags: ['tag-d92'],
      },
    ];

    for (let i = 0; i < templateSeeds.length; i++) {
      const t = templateSeeds[i];
      const svg = makeSceneSvg(t.name, `TEMPLATE · ${t.slug}`, 1920, 462, t.bg1, t.bg2, t.accent);
      const savedThumb = writeSeedSvg(`${t.id}.svg`, svg);
      const v1Id = `ver-${t.id}-100`;
      const v2Id = `ver-${t.id}-110`;

      const masterLayers = [
        { id: 'el-clock', kind: 'clock' as const, x: 8, y: 24, sz: 18, color: '#F8FAFC', alpha: 1, weight: 700, font: 'tech', fmt: '24h', align: 'left' as const },
        { id: 'el-date', kind: 'date' as const, x: 8, y: 66, sz: 5, color: '#CBD5E1', alpha: 0.9, weight: 500, font: 'hei', fmt: 'ymd-w' },
        { id: 'el-title', kind: 'text' as const, x: 56, y: 28, sz: 6, color: '#FFFFFF', alpha: 0.95, weight: 600, font: 'hei', text: t.name },
        { id: 'el-bar', kind: 'shape' as const, x: 56, y: 50, w: 32, h: 14, sh: 'rect', radius: 10, color: t.accent, alpha: 0.25 },
      ];
      if (t.caps.includes('music-info')) {
        masterLayers.push({ id: 'el-music', kind: 'plugin' as any, x: 56, y: 52, w: 34, h: 36, pluginId: 'cap-music-info', capabilityKey: 'music-info', pluginVersion: '2.1.0', color: '#FFFFFF', alpha: 1 } as any);
      }
      if (t.caps.includes('system-monitor')) {
        masterLayers.push({ id: 'el-sys', kind: 'plugin' as any, x: 56, y: 46, w: 34, h: 42, pluginId: 'cap-sysmon', capabilityKey: 'system-monitor', pluginVersion: '2.3.0', color: '#FFFFFF', alpha: 1 } as any);
      }

      const layouts = [
        { deviceModel: 'D92', orientation: 'landscape' as ScreenOrientation, size: [1920, 462] as [number, number], label: 'D92 横屏', follow: false, elements: masterLayers },
        { deviceModel: 'D92', orientation: 'portrait' as ScreenOrientation, size: [462, 1920] as [number, number], label: 'D92 竖屏', follow: true },
        { deviceModel: 'D69', orientation: 'landscape' as ScreenOrientation, size: [1280, 480] as [number, number], label: 'D69 横屏', follow: true },
        { deviceModel: 'D69', orientation: 'portrait' as ScreenOrientation, size: [480, 1280] as [number, number], label: 'D69 竖屏', follow: true },
      ];

      const pkgV1: D92ThemePackageV2 = {
        format: 'D92Studio.ThemePackage',
        schema_version: '2.0.0',
        template_id: t.id,
        name: t.name,
        description: t.desc,
        version: '1.0.0',
        min_client_version: t.minClient,
        required_capabilities: t.caps,
        author: 'D92 Studio Official',
        entitlement: t.entitlement as 'free' | 'pro' | 'vip',
        supported_devices: ['D92', 'D69'],
        supported_resolutions: ['1920x462', '462x1920', '1280x480', '480x1280'],
        preview_variants: { landscape: `/api/storage/${savedThumb.storageKey}` },
        bg: { kind: 'gradient', g1: t.bg1, g2: t.bg2, angle: 135, dim: 10, blur: 0, fit: 'cover' },
        master: masterLayers,
        layouts,
        locks: {},
        names: { 'el-clock': '主时钟', 'el-date': '日期星期', 'el-title': '标题文本' },
        dependencies: [
          { assetId: 'font-jetbrains-mono', kind: 'font', name: 'JetBrains Mono', sha256: savedThumb.sha256, sizeBytes: 48200, license: 'SIL OFL 1.1' },
        ],
        integrity: { algorithm: 'sha256', manifest_sha256: savedThumb.sha256, total_bytes: savedThumb.sizeBytes + 48200 },
      };

      const pkgV2: D92ThemePackageV2 = {
        ...pkgV1,
        version: '1.1.0',
        description: `${t.desc}（v1.1.0 优化竖屏自动布局边距）`,
      };

      const activeVersionId = i < 3 ? v2Id : v1Id;
      insertResource.run(
        t.id, t.slug, 'template', t.name, t.desc, t.cat, t.sub,
        'D92 Studio Official', t.entitlement, 'published', t.featured,
        JSON.stringify(['D92', 'D69']),
        JSON.stringify(['1920x462', '462x1920', '1280x480', '480x1280']),
        JSON.stringify(['landscape', 'portrait']),
        activeVersionId, t.downloads, 4.9, t.accent, now - 86400000 * (10 - i), now - 3600000 * (i + 1)
      );

      insertVersion.run(
        v1Id, t.id, '1.0.0', '2.0.0', t.minClient, i < 3 ? 'archived' : 'published', 1,
        '初始发布版本，支持 D92 / D69 四规格自适应', savedThumb.sha256, savedThumb.sizeBytes + 24000,
        JSON.stringify(t.caps), JSON.stringify(pkgV1), 'admin@d92.studio', 'admin@d92.studio',
        now - 86400000 * 5, now - 86400000 * 6
      );
      insertFile.run(
        `file-${v1Id}-thumb`, v1Id, 'thumb_landscape', `${t.id}.svg`, 'image/svg+xml', '.svg',
        savedThumb.sizeBytes, savedThumb.sha256, 1920, 462, null, 'landscape', savedThumb.storageKey, savedThumb.storageKey, 'CC0 / Official', now
      );
      for (const l of layouts) {
        insertLayout.run(`lay-${v1Id}-${l.deviceModel}-${l.orientation}`, v1Id, l.deviceModel, l.orientation, l.size[0], l.size[1], l.follow ? 1 : 0, JSON.stringify(l));
      }
      insertDep.run(`dep-${v1Id}-font`, v1Id, 'font', 'JetBrains Mono', '2.304', savedThumb.sha256, 1, 'SIL OFL 1.1');

      if (i < 3) {
        const v2Hash = crypto.createHash('sha256').update(JSON.stringify(pkgV2)).digest('hex');
        insertVersion.run(
          v2Id, t.id, '1.1.0', '2.0.0', t.minClient, 'published', 1,
          '优化 D69 竖屏安全区与字体抗锯齿参数', v2Hash, savedThumb.sizeBytes + 26400,
          JSON.stringify(t.caps), JSON.stringify(pkgV2), 'admin@d92.studio', 'admin@d92.studio',
          now - 3600000 * 4, now - 3600000 * 5
        );
        insertFile.run(
          `file-${v2Id}-thumb`, v2Id, 'thumb_landscape', `${t.id}.svg`, 'image/svg+xml', '.svg',
          savedThumb.sizeBytes, savedThumb.sha256, 1920, 462, null, 'landscape', savedThumb.storageKey, savedThumb.storageKey, 'CC0 / Official', now
        );
        for (const l of layouts) {
          insertLayout.run(`lay-${v2Id}-${l.deviceModel}-${l.orientation}`, v2Id, l.deviceModel, l.orientation, l.size[0], l.size[1], l.follow ? 1 : 0, JSON.stringify(l));
        }
        insertDep.run(`dep-${v2Id}-font`, v2Id, 'font', 'JetBrains Mono', '2.304', savedThumb.sha256, 1, 'SIL OFL 1.1');
      }

      for (const tagId of t.tags) {
        insertResTag.run(t.id, tagId);
      }
    }

    // Seed Media / Vector / Font / Video / GIF resources
    const mediaSeeds: Array<{
      id: string;
      slug: string;
      kind: ResourceKind;
      name: string;
      desc: string;
      cat: string;
      w: number;
      h: number;
      ori: ScreenOrientation;
      devices: string[];
      resolutions: string[];
      ext: string;
      mime: string;
      bg1: string;
      bg2: string;
      accent: string;
      status: ResourceStatus;
      license: string;
    }> = [
      { id: 'img-aurora-d92', slug: 'aurora-horizon-d92', kind: 'image', name: '极光地平线超宽壁纸', desc: '专为 D92 1920×462 横屏打造的高对比暗夜极光壁纸。', cat: 'cat-wallpaper', w: 1920, h: 462, ori: 'landscape', devices: ['D92'], resolutions: ['1920x462'], ext: '.svg', mime: 'image/svg+xml', bg1: '#042F2E', bg2: '#0F172A', accent: '#14B8A6', status: 'published', license: 'Official Royalty-Free' },
      { id: 'img-ink-d92-port', slug: 'ink-mountain-portrait', kind: 'image', name: '水墨远山竖屏壁纸', desc: '适配 D92 462×1920 竖屏侧边栏的东方留白山岚背景。', cat: 'cat-wallpaper', w: 462, h: 1920, ori: 'portrait', devices: ['D92'], resolutions: ['462x1920'], ext: '.svg', mime: 'image/svg+xml', bg1: '#1E293B', bg2: '#334155', accent: '#94A3B8', status: 'published', license: 'Official Royalty-Free' },
      { id: 'img-studio-d69', slug: 'warm-studio-d69', kind: 'image', name: '暖光桌面质感背景 (D69)', desc: '适配 D69 1280×480 副屏的建筑光影壁纸。', cat: 'cat-wallpaper', w: 1280, h: 480, ori: 'landscape', devices: ['D69'], resolutions: ['1280x480'], ext: '.svg', mime: 'image/svg+xml', bg1: '#1C1917', bg2: '#44403C', accent: '#F59E0B', status: 'published', license: 'Official Royalty-Free' },
      { id: 'vid-cyber-grid', slug: 'tech-grid-loop', kind: 'video', name: '深空几何流光循环视频', desc: '60fps 无缝循环网格动效背景描述包（支持 D92/D69）。', cat: 'cat-motion', w: 1920, h: 462, ori: 'landscape', devices: ['D92', 'D69'], resolutions: ['1920x462', '1280x480'], ext: '.svg', mime: 'image/svg+xml', bg1: '#0F172A', bg2: '#1D4ED8', accent: '#60A5FA', status: 'published', license: 'Official Media' },
      { id: 'gif-pulse-badge', slug: 'retro-wave-gif', kind: 'gif', name: '像素声波律动动图', desc: '轻量级循环动态贴纸，可叠加在音乐或桌面主题图层上。', cat: 'cat-motion', w: 480, h: 480, ori: 'square', devices: ['D92', 'D69'], resolutions: ['1920x462', '1280x480'], ext: '.svg', mime: 'image/svg+xml', bg1: '#18181B', bg2: '#3F3F46', accent: '#22C55E', status: 'published', license: 'CC0' },
      { id: 'vec-hud-corner', slug: 'precision-hud-frame', kind: 'vector', name: '精密仪器角标矢量框', desc: '通过 XSS 与脚本剥离安全校验的纯净 SVG HUD 装饰框。', cat: 'cat-vector', w: 800, h: 240, ori: 'landscape', devices: ['D92', 'D69'], resolutions: ['1920x462', '1280x480'], ext: '.svg', mime: 'image/svg+xml', bg1: '#0F172A', bg2: '#1E293B', accent: '#38BDF8', status: 'published', license: 'MIT Vector Asset' },
      { id: 'font-jetbrains', slug: 'jetbrains-mono-pack', kind: 'font', name: 'JetBrains Mono 工程等宽字体', desc: '用于时钟与硬件传感器数值对齐的高可读等宽字体包。', cat: 'cat-fonts', w: 640, h: 320, ori: 'landscape', devices: ['D92', 'D69'], resolutions: ['1920x462', '462x1920', '1280x480', '480x1280'], ext: '.svg', mime: 'image/svg+xml', bg1: '#111827', bg2: '#1F2937', accent: '#3B82F6', status: 'published', license: 'SIL Open Font License 1.1' },
      { id: 'img-draft-sample', slug: 'pending-review-sunset', kind: 'image', name: '待审暮色天际线壁纸', desc: '待运营审核发布的 D69 竖屏测试素材。', cat: 'cat-wallpaper', w: 480, h: 1280, ori: 'portrait', devices: ['D69'], resolutions: ['480x1280'], ext: '.svg', mime: 'image/svg+xml', bg1: '#312E81', bg2: '#7C2D12', accent: '#FB923C', status: 'pending_review', license: 'Pending Verification' },
    ];

    for (let i = 0; i < mediaSeeds.length; i++) {
      const m = mediaSeeds[i];
      const svg = makeSceneSvg(m.name, `${m.kind.toUpperCase()} · ${m.license}`, m.w, m.h, m.bg1, m.bg2, m.accent);
      const saved = writeSeedSvg(`${m.id}${m.ext}`, svg);
      const verId = `ver-${m.id}-100`;
      insertResource.run(
        m.id, m.slug, m.kind, m.name, m.desc, m.cat, null,
        'D92 Studio Asset Team', 'free', m.status, i < 2 ? 1 : 0,
        JSON.stringify(m.devices), JSON.stringify(m.resolutions), JSON.stringify([m.ori]),
        m.status === 'published' ? verId : null, 320 + i * 57, 4.8, m.accent, now - 86400000 * 3, now - 1800000 * (i + 1)
      );
      insertVersion.run(
        verId, m.id, '1.0.0', '2.0.0', '2.0.0', m.status, m.status === 'published' ? 1 : 0,
        '标准素材入库版本', saved.sha256, saved.sizeBytes, '[]', null, 'admin@d92.studio',
        m.status === 'published' ? 'admin@d92.studio' : null,
        m.status === 'published' ? now - 7200000 : null, now - 10800000
      );
      insertFile.run(
        `file-${verId}-primary`, verId, 'primary', `${m.id}${m.ext}`, m.mime, m.ext,
        saved.sizeBytes, saved.sha256, m.w, m.h, m.kind === 'video' ? 12.0 : null, m.ori,
        saved.storageKey, saved.storageKey, m.license, now
      );
      insertResTag.run(m.id, m.ori === 'portrait' ? 'tag-portrait' : 'tag-landscape');
      if (m.devices.includes('D92')) insertResTag.run(m.id, 'tag-d92');
      if (m.devices.includes('D69')) insertResTag.run(m.id, 'tag-d69');
    }

    // 7. Collections & Operation Slots
    db.prepare(`INSERT INTO collections (id, slug, title, subtitle, cover_url, placement, sort_order, enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run('col-d92-essentials', 'd92-essentials', 'D92 超宽屏精选专题', '适配 1920×462 与 462×1920 的高颜值桌面工作台模板', '/api/storage/seed/tpl-nordic-clock.svg', 'home_banner', 1, now);
    db.prepare(`INSERT INTO collections (id, slug, title, subtitle, cover_url, placement, sort_order, enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run('col-telemetry', 'telemetry-lab', '硬件监控与效率组合', '深度传感器联动与番茄钟工作流模板', '/api/storage/seed/tpl-telemetry-pro.svg', 'featured_row', 2, now);

    db.prepare('INSERT INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)').run('col-d92-essentials', 'tpl-nordic-clock', 1);
    db.prepare('INSERT INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)').run('col-d92-essentials', 'tpl-focus-pomodoro', 2);
    db.prepare('INSERT INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)').run('col-d92-essentials', 'img-aurora-d92', 3);
    db.prepare('INSERT INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)').run('col-telemetry', 'tpl-telemetry-pro', 1);
    db.prepare('INSERT INTO collection_items (collection_id, resource_id, sort_order) VALUES (?, ?, ?)').run('col-telemetry', 'tpl-flip-retro', 2);

    db.prepare(`INSERT INTO operation_slots (id, slot_key, title, subtitle, target_type, target_id, device_filter, sort_order, enabled, start_at, end_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL)`)
      .run('slot-hero-1', 'client_home_banner', '本周主推：D92 桌面美学企划', '无需升级客户端，点击即可同步并自定义编辑', 'collection', 'col-d92-essentials', 'ALL', 1);
    db.prepare(`INSERT INTO operation_slots (id, slot_key, title, subtitle, target_type, target_id, device_filter, sort_order, enabled, start_at, end_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL)`)
      .run('slot-d69-1', 'd69_featured_row', 'D69 小尺寸桌搭专属推荐', '1280×480 / 480×1280 高对比精选', 'resource', 'tpl-focus-pomodoro', 'D69', 2);

    // 8. Sample Download Records & Audit Logs
    const insertDl = db.prepare(`INSERT INTO download_records (id, resource_id, version_id, version, client_id, device_model, client_version, user_tier, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertDl.run('dl-seed-1', 'tpl-nordic-clock', 'ver-tpl-nordic-clock-110', '1.1.0', 'win-d92-sn8841', 'D92', '2.3.0', 'free', 'success', now - 3600000);
    insertDl.run('dl-seed-2', 'tpl-telemetry-pro', 'ver-tpl-telemetry-pro-110', '1.1.0', 'win-d69-sn3012', 'D69', '2.3.0', 'pro', 'success', now - 1800000);
    insertDl.run('dl-seed-3', 'tpl-nextgen-shader', 'ver-tpl-nextgen-shader-100', '1.0.0', 'win-d92-sn8841', 'D92', '2.3.0', 'vip', 'blocked_version', now - 900000);

    const insertAudit = db.prepare(`INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, detail_json, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertAudit.run('aud-seed-1', 'system', 'system@d92.studio', 'super_admin', 'SYSTEM_BOOTSTRAP', 'database', 'v1.0', '{"message":"初始化 D92 Studio 在线资源库与设备能力表"}', '127.0.0.1', now - 86400000);
    insertAudit.run('aud-seed-2', 'system', 'admin@d92.studio', 'super_admin', 'RESOURCE_PUBLISH', 'resource', 'tpl-nordic-clock', '{"version":"1.1.0","immutable":true}', '127.0.0.1', now - 3600000);

    // 9. System Settings
    const defaultSettings = {
      uploadWhitelist: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.svg', '.ttf', '.otf', '.woff', '.woff2', '.json', '.mirabox', '.d92pkg', '.zip'],
      maxImageBytes: 50 * 1024 * 1024,
      maxVideoBytes: 500 * 1024 * 1024,
      maxPackageBytes: 200 * 1024 * 1024,
      chunkSizeBytes: 512 * 1024,
      storageDriver: process.env.STORAGE_DRIVER || 'local',
      cdnBaseUrl: process.env.CDN_BASE_URL || '',
      allowScriptExecution: false,
      strictChecksumVerify: true,
    };
    db.prepare('INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)').run('platform_config', JSON.stringify(defaultSettings), now);
  });
}
