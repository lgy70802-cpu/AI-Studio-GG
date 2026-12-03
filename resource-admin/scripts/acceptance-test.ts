import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import JSZip from 'jszip';

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const isolated = mkdtempSync(path.join(tmpdir(), 'pixbuddy-acceptance-'));
Object.assign(process.env, {
  DOTENV_CONFIG_PATH: path.join(isolated, 'empty.env'),
  D92_DB_PATH: path.join(isolated, 'test.db'),
  D92_STORAGE_ROOT: path.join(isolated, 'storage'),
  D92_HOST: '127.0.0.1',
  ADMIN_PASSCODE: '',
  PIXBUDDY_COS_MODE: 'disabled',
  PIXBUDDY_COS_SECRET_ID: '',
  PIXBUDDY_COS_SECRET_KEY: '',
});
const PORT = 3199;
process.env.PORT = String(PORT);

// Start server in-process on test port
await import('../server.js');
await new Promise((r) => setTimeout(r, 800));

const BASE = `http://127.0.0.1:${PORT}`;

async function req(path: string, init: RequestInit = {}, token?: string) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !(init.body instanceof Uint8Array) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  return { status: res.status, data };
}

function makeTinyPng(width = 16, height = 8): Uint8Array {
  // Minimal valid 1x1 PNG buffer (for fast magic-byte + Jimp + image-size testing)
  const b64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  void width;
  void height;
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

async function main() {
  console.log('1. Checking health & auth status...');
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  const unknown = await req('/api/__route_check__');
  assert.equal(unknown.status, 404);
  assert.match(unknown.data.error, /后台接口不存在/);

  // Verify unauthenticated admin access is rejected
  const unauth = await req('/api/admin/dashboard');
  assert.equal(unauth.status, 401);

  const authStatus = await req('/api/auth/status');
  let token = '';
  const testEmail = 'acceptance-admin@d92.studio';
  const testPass = 'AccTestPass#2026';

  if (!authStatus.data.hasClaimedAdmin && !authStatus.data.envPasscodeConfigured) {
    const setup = await req('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ email: testEmail, displayName: 'Acceptance Admin', password: testPass }),
    });
    assert.equal(setup.status, 200);
    token = setup.data.token;
  } else {
    const login = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: testEmail, password: testPass }),
    });
    assert.equal(login.status, 200);
    token = login.data.token;
  }

  console.log('2. Testing security whitelist & XSS SVG sanitization...');
  const badFd = new FormData();
  badFd.append('files', new Blob([Buffer.from('console.log(1)')], { type: 'application/javascript' }), 'evil.js');
  const badUpload = await req('/api/admin/uploads/direct', { method: 'POST', body: badFd }, token);
  assert.equal(badUpload.status, 200);
  assert.equal(badUpload.data.results[0].ok, false);

  const xssSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="462"><script>alert(1)</script><rect width="100" height="100" onclick="evil()"/></svg>';
  const svgFd = new FormData();
  svgFd.append('files', new Blob([Buffer.from(xssSvg)], { type: 'image/svg+xml' }), 'safe-test.svg');
  svgFd.append('publishImmediately', 'true');
  const svgRes = await req('/api/admin/uploads/direct', { method: 'POST', body: svgFd }, token);
  assert.equal(svgRes.data.results[0].ok, true);
  assert.equal(svgRes.data.results[0].orientation, 'landscape');
  const svgDetail = await req(`/api/admin/resources/${svgRes.data.results[0].resourceId}`, {}, token);
  const storedSvgUrl = svgDetail.data.versions[0].files[0].url;
  const fetchedSvg = await fetch(`${BASE}${storedSvgUrl}`).then((r) => r.text());
  assert.ok(!fetchedSvg.includes('<script>'), 'SVG script tag must be stripped');
  assert.ok(!fetchedSvg.includes('onclick='), 'SVG event handler must be stripped');

  console.log('3. Testing .d92pkg ZIP template upload, publish, version bump & rollback...');
  const zip = new JSZip();
  const themeJson = {
    format: 'D92Studio.ThemePackage',
    schema_version: '1.0.0', // Test legacy 1.0.0 migration!
    name: '验收测试动态模板',
    version: '1.0.0',
    min_client_version: '2.0.0',
    master: [{ id: 'c1', kind: 'clock', x: 10, y: 20, sz: 18, color: '#FFFFFF' }],
  };
  const themeBuf = Buffer.from(JSON.stringify(themeJson));
  zip.file('theme.json', themeBuf);
  zip.file('manifest.json', JSON.stringify({
    files: [{ path: 'theme.json', sha256: crypto.createHash('sha256').update(themeBuf).digest('hex') }],
  }));
  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const zipFd = new FormData();
  zipFd.append('files', new Blob([new Uint8Array(zipBuf)], { type: 'application/zip' }), 'test-theme.d92pkg');
  zipFd.append('publishImmediately', 'true');
  const zipUpload = await req('/api/admin/uploads/direct', { method: 'POST', body: zipFd }, token);
  assert.equal(zipUpload.data.results[0].ok, true);
  const tplId = zipUpload.data.results[0].resourceId as string;

  // Bump version to 1.1.0 and publish
  const v2 = await req(`/api/admin/resources/${tplId}/versions`, {
    method: 'POST',
    body: JSON.stringify({ version: '1.1.0', changelog: '新版优化', publishImmediately: true }),
  }, token);
  assert.equal(v2.status, 201);
  assert.equal(v2.data.publishedVersion, '1.1.0');
  const v1Id = v2.data.versions.find((v: any) => v.version === '1.0.0').id;

  // Verify client update check detects 1.1.0 without touching local user copy
  const updCheck = await req('/api/client/v1/updates/check', {
    method: 'POST',
    body: JSON.stringify({ refs: [{ cloudTemplateId: tplId, cloudVersion: '1.0.0' }] }),
  }, token);
  assert.equal(updCheck.data.updates.length, 1);
  assert.equal(updCheck.data.updates[0].latestVersion, '1.1.0');

  // Rollback back to 1.0.0
  const rb = await req(`/api/admin/resources/${tplId}/rollback`, {
    method: 'POST',
    body: JSON.stringify({ targetVersionId: v1Id }),
  }, token);
  assert.equal(rb.status, 200);
  assert.equal(rb.data.publishedVersion, '1.0.0');

  console.log('4. Testing batch upload of 100 real PNG files...');
  const pngBytes = makeTinyPng();
  let uploaded100 = 0;
  for (let b = 0; b < 4; b++) {
    const fd = new FormData();
    fd.append('publishImmediately', 'true');
    fd.append('tags', 'batch-100-test');
    for (let i = 1; i <= 25; i++) {
      fd.append('files', new Blob([new Uint8Array(pngBytes)], { type: 'image/png' }), `batch-${b * 25 + i}.png`);
    }
    const res = await req('/api/admin/uploads/direct', { method: 'POST', body: fd }, token);
    assert.equal(res.status, 200);
    uploaded100 += res.data.results.filter((r: any) => r.ok).length;
  }
  assert.equal(uploaded100, 100);

  console.log('5. Testing 1000+ resource pagination & search...');
  const seedRes = await req('/api/admin/acceptance/seed-1000', { method: 'POST', body: JSON.stringify({ count: 1000 }) }, token);
  assert.equal(seedRes.status, 200);
  const page1 = await req('/api/client/v1/catalog?page=1&limit=25&deviceModel=D92', {}, token);
  assert.equal(page1.status, 200);
  assert.ok(page1.data.total >= 500, `Expected >=500 D92 items, got ${page1.data.total}`);
  assert.equal(page1.data.items.length, 25);

  const searchRes = await req('/api/client/v1/catalog?search=压测资源%20%230500', {}, token);
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.data.items.some((x: any) => x.name.includes('#0500')));

  console.log('6. Testing unsupported plugin capability & client version interception...');
  const blockedRes = await req('/api/client/v1/resources/tpl-nextgen-shader/download', {
    method: 'POST',
    body: JSON.stringify({
      clientId: 'test-win',
      deviceModel: 'D92',
      clientVersion: '2.3.0',
      userTier: 'vip',
      supportedCapabilities: ['music-info', 'pomodoro'],
    }),
  }, token);
  assert.equal(blockedRes.status, 426);

  const blockedCap = await req('/api/client/v1/resources/tpl-nextgen-shader/download', {
    method: 'POST',
    body: JSON.stringify({
      clientId: 'test-win',
      deviceModel: 'D92',
      clientVersion: '3.0.0',
      userTier: 'vip',
      supportedCapabilities: ['music-info'],
    }),
  }, token);
  assert.equal(blockedCap.status, 422);
  assert.equal(blockedCap.data.code, 'UNSUPPORTED_CAPABILITY');

  console.log('7. Cleaning up scale test records...');
  await req('/api/admin/acceptance/cleanup-scale', { method: 'POST' }, token);

  console.log('ALL ACCEPTANCE TESTS PASSED!');
  process.exit(0);
}

main().catch((err) => {
  console.error('ACCEPTANCE TEST FAILED:', err);
  process.exit(1);
});
