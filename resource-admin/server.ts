import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, runTransaction } from './server/db/database.js';
import { adminRouter } from './server/routes/admin.js';
import { authRouter } from './server/routes/auth.js';
import { identifyPixBuddyUser, pixbuddyAccountRouter, pixbuddyAdminUsersRouter } from './server/routes/pixbuddyAccounts.js';
import { migratePixBuddyAuth } from './server/services/pixbuddyAuth.js';
import { migratePixBuddyEntitlements, usageUntil } from './server/services/pixbuddyEntitlements.js';
import { pixbuddyRedemptionsRouter } from './server/routes/pixbuddyRedemptions.js';
import { clientRouter } from './server/routes/client.js';
import { getStorageFileAbsolutePath } from './server/services/storage.js';


import { migrateProjects } from './server/db/creative.js';
import { verifySessionToken } from './server/services/auth.js';
import { projects } from './server/routes/projects.js';

initDatabase();
runTransaction(() => migrateProjects(db));
runTransaction(migratePixBuddyAuth);
runTransaction(migratePixBuddyEntitlements);

const app = express();
app.set('trust proxy', 1);
app.use('/api/admin/projects', projects);
app.use(express.json({ limit: '25mb' }));

// Security headers (no X-Frame-Options because AI Studio preview runs inside an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Content-addressed immutable media & thumbnail serving
app.get('/api/storage/*', (req, res) => {
  try {
    const key = String((req.params as Record<string, string>)[0] || '');
    const published = db.prepare(`
      SELECT 1 FROM resource_files f JOIN resources r ON r.published_version_id=f.version_id
      WHERE r.status='published' AND r.entitlement='free' AND (f.storage_key=? OR f.thumb_key=?)
      UNION ALL SELECT 1 FROM pixbuddy_cos_covers c JOIN resources r ON r.published_version_id=c.version_id
      WHERE r.status='published' AND r.entitlement='free' AND c.storage_key=? LIMIT 1
    `).get(key,key,key);
    const admin = verifySessionToken((req.headers.authorization || '').replace(/^Bearer /,''));
    const user = identifyPixBuddyUser(req);
    if (!admin && !user) {
      res.status(401).json({error:'请先登录 PixBuddy。'});
      return;
    }
    if (!admin && user && usageUntil(user.id) <= Date.now()) {
      res.status(403).json({error:'使用期限已到期，请兑换后下载。'});
      return;
    }
    if (!admin && !published) {
      res.status(403).json({error:'素材未发布。'});
      return;
    }
    const filePath = getStorageFileAbsolutePath(key);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: '对象不存在。' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.svg') {
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(filePath);
  } catch {
    res.status(403).json({ error: '禁止访问该存储路径。' });
  }
});

// Engineering docs reader endpoint
app.get('/api/docs', (_req, res) => {
  const docsDir = path.resolve(process.cwd(), 'docs');
  if (!fs.existsSync(docsDir)) {
    res.json({ docs: [] });
    return;
  }
  const files = fs
    .readdirSync(docsDir)
    .filter((f) => f.endsWith('.md') || f.endsWith('.sql'))
    .sort()
    .map((f) => ({
      name: f,
      content: fs.readFileSync(path.join(docsDir, f), 'utf8'),
    }));
  const migrationsDir = path.join(docsDir, 'migrations');
  if (fs.existsSync(migrationsDir)) {
    for (const mf of fs.readdirSync(migrationsDir).sort()) {
      files.push({
        name: `migrations/${mf}`,
        content: fs.readFileSync(path.join(migrationsDir, mf), 'utf8'),
      });
    }
  }
  res.json({ docs: files });
});

app.use('/api/auth', authRouter);
app.use('/api/admin/pixbuddy-redemptions', pixbuddyRedemptionsRouter);
app.use('/api/admin/pixbuddy-users', pixbuddyAdminUsersRouter);
app.use('/api/admin', adminRouter);
app.use('/api/client/v1/account', pixbuddyAccountRouter);
app.use('/api/client/v1', clientRouter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'd92-studio-resource-platform', version: '1.0.0' });
});

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[API Error]', err);
  const message = err instanceof Error ? err.message : '服务器内部错误';
  res.status(500).json({ error: message });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: '后台接口不存在，请确认前端和后台服务版本一致。' });
});

const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.D92_HOST || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`[D92 Studio Resource Platform] Listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
