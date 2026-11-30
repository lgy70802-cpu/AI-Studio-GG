import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const dir = mkdtempSync(path.join(tmpdir(), 'pixbuddy-browser-'));
const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const port = socket.address().port;
await new Promise((r) => socket.close(r));
const password = randomUUID();
const env = {
  ...process.env,
  NODE_ENV: 'production',
  DOTENV_CONFIG_PATH: path.join(dir, 'empty'),
  PORT: String(port),
  D92_HOST: '127.0.0.1',
  ADMIN_PASSCODE: password,
  SESSION_SECRET: randomUUID(),
  D92_DB_PATH: path.join(dir, 'test.db'),
  D92_STORAGE_ROOT: path.join(dir, 'storage'),
  PIXBUDDY_COS_MODE: 'disabled',
  PIXBUDDY_COS_SECRET_ID: '',
  PIXBUDDY_COS_SECRET_KEY: '',
};
async function start() {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(Error('server startup timeout'));
    }, 30000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(Error('server exit ' + code));
    });
    child.stdout.on('data', (b) => {
      if (b.toString().includes('Listening on')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  return child;
}
async function stop(child) {
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}
let child = await start(),
  browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + port);
  async function login() {
    await page.locator('[type=email]').fill('m1@example.invalid');
    await page.locator('[type=password]').fill(password);
    await page.getByRole('button', { name: '登录管理后台' }).click();
    await page.getByRole('button', { name: '项目中心', exact: true }).click();
  }
  await login();
  for (const [kind, field, value] of [
    ['壁纸', '画面适配', 'contain'],
    ['主题', '背景样式', 'gradient'],
    ['时钟', '时间格式', 'HH:mm:ss'],
    ['插件', '插件类别', 'utility'],
  ]) {
    await page.getByRole('button', { name: '新建' + kind + '工程' }).click();
    await page.getByLabel('工程名称').fill('验收' + kind);
    await page.getByLabel(field).selectOption(value);
    await page.getByText(/已保存 · v2/).waitFor();
    await page.getByRole('button', { name: '返回列表' }).click();
    await page.getByRole('button', { name: new RegExp('验收' + kind) }).click();
    assert.equal(await page.getByLabel(field).inputValue(), value);
    await page.getByRole('button', { name: '返回列表' }).click();
  }
  await stop(child);
  child = await start();
  await page.reload();
  await login();
  await page
    .getByRole('button', { name: /验收时钟/ })
    .first()
    .click();
  assert.equal(await page.getByLabel('时间格式').inputValue(), 'HH:mm:ss');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '恢复 v1', exact: true }).click();
  await page.getByText(/已保存 · v3/).waitFor();
  assert.equal(await page.getByLabel('时间格式').inputValue(), 'HH:mm');
  await page.getByRole('button', { name: '复制工程' }).click();
  await page.getByText(/已保存 · v1/).waitFor();
  await page.getByRole('button', { name: '归档工程' }).click();
  await page.getByRole('button', { name: '恢复归档' }).click();
  await page.getByText(/已保存 · v3/).waitFor();
  // Lose a response after commit. Retrying the same form must replay that revision.
  const pattern = '**/api/admin/projects/*/document';
  await page.route(
    pattern,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByLabel('描述').fill('响应丢失测试');
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('描述').inputValue(), '响应丢失测试');
  await page.getByRole('button', { name: '保存工程' }).click();
  await page.getByText(/已保存 · v4/).waitFor();
  // A second writer saves a different edit before the browser's request arrives.
  await page.route(
    pattern,
    async (route) => {
      const body = route.request().postDataJSON();
      const other = await route.fetch({
        data: {
          ...body,
          requestId: randomUUID(),
          document: { ...body.document, description: '并发修改' },
        },
      });
      assert.equal(other.status(), 200);
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByLabel('描述').fill('等待核对的修改');
  await page.getByText(/版本冲突/).waitFor();
  assert.equal(await page.getByLabel('描述').inputValue(), '等待核对的修改');
  await page.getByRole('button', { name: '返回列表' }).click();
  await page
    .getByRole('button', { name: /未命名时钟$/ })
    .first()
    .click();
  await page.getByRole('button', { name: '添加 clock' }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await page.getByText('12:34:56', { exact: true }).waitFor();
  await page.getByText(/已保存 · v4/).waitFor();
  await page.getByRole('button', { name: '返回列表' }).click();
  await page
    .getByRole('button', { name: /未命名时钟$/ })
    .first()
    .click();
  await page.getByText('12:34:56', { exact: true }).waitFor();
  await page.getByRole('button', { name: '添加 text', exact: true }).click();
  await page
    .getByRole('button', { name: 'clock', exact: true })
    .click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: '编组', exact: true }).click();
  await page.getByRole('button', { name: '左对齐', exact: true }).click();
  await page.getByText(/已保存 · v5/).waitFor();
  await page.getByLabel('画布宽度').fill('1280');
  await page.getByLabel('画布宽度').press('Tab');
  await page.getByText(/已保存 · v6/).waitFor();
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.getByRole('button', { name: /未命名时钟$/ }).click();
  assert.equal(await page.getByLabel('画布宽度').inputValue(), '1280');
  await page.getByRole('button', { name: 'clock', exact: true }).click();
  assert.equal(
    await page
      .getByRole('button', { name: 'text', exact: true })
      .getAttribute('aria-pressed'),
    'true',
  );
  await page.getByRole('button', { name: '解组', exact: true }).click();
  await page.getByRole('button', { name: 'text', exact: true }).click();
  assert.equal(
    await page
      .getByRole('button', { name: 'clock', exact: true })
      .getAttribute('aria-pressed'),
    'false',
  );
  await page.getByText(/已保存 · v7/).waitFor();
  const base = 'http://127.0.0.1:' + port;
  const loginResponse = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'm1@example.invalid', password }),
  });
  const { token } = await loginResponse.json();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#0000ff';
    ctx.fillRect(64, 0, 64, 64);
    return canvas.toDataURL().split(',')[1];
  });
  const form = new FormData();
  form.append(
    'files',
    new Blob([Buffer.from(png, 'base64')], { type: 'image/png' }),
    'wallpaper-check.png',
  );
  const uploaded = await fetch(base + '/api/admin/uploads/direct', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body: form,
  });
  assert.equal(uploaded.status, 200);
  assert.ok((await uploaded.json()).results[0].ok);
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.getByRole('button', { name: '新建壁纸工程' }).click();
  await page
    .getByRole('listbox', { name: '关联素材' })
    .selectOption({ label: 'wallpaper-check.png' });
  await page.getByRole('button', { name: '添加 image', exact: true }).click();
  await page
    .getByRole('combobox', { name: '选择图层素材' })
    .selectOption({ label: 'wallpaper-check.png' });
  await page.getByLabel('图片适配').selectOption('cover');
  for (const mask of ['rounded', 'circle', 'ellipse', 'rectangle', 'circle']) {
    await page.getByLabel('图片蒙版').selectOption(mask);
  }
  await page.getByLabel('裁剪缩放').press('ArrowRight');
  await page.getByText(/已保存 · v2/).waitFor();
  await page.getByRole('button', { name: '返回列表' }).click();
  await page.getByRole('button', { name: /未命名壁纸$/ }).click();
  await page.getByRole('button', { name: 'image', exact: true }).click();
  assert.equal(await page.getByLabel('图片蒙版').inputValue(), 'circle');
  assert.equal(await page.getByLabel('裁剪缩放').inputValue(), '1.05');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /导出 PNG/ }).click();
  const downloaded = await downloadPromise;
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile(await downloaded.path());
  assert.equal(bytes.readUInt32BE(16), 1920);
  assert.equal(bytes.readUInt32BE(20), 462);
  const preview = page.locator('canvas[aria-label="图层素材"]');
  await page.waitForFunction(
    () =>
      document
        .querySelector('canvas[aria-label="图层素材"]')
        .getContext('2d')
        .getImageData(120, 48, 1, 1).data[3] === 255,
  );
  const previewPixels = await preview.evaluate((canvas) =>
    [
      [0, 0],
      [100, 48],
      [140, 48],
    ].map(([x, y]) => [
      ...canvas.getContext('2d').getImageData(x, y, 1, 1).data,
    ]),
  );
  const exportPixels = await page.evaluate(async (data) => {
    const image = await createImageBitmap(
      await (await fetch('data:image/png;base64,' + data)).blob(),
    );
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    return [
      [16, 16],
      [116, 64],
      [156, 64],
    ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
  }, bytes.toString('base64'));
  assert.deepEqual(exportPixels, previewPixels);
  assert.equal(exportPixels[0][3], 0);
  assert.equal(exportPixels[1][0], 255);
  assert.equal(exportPixels[2][2], 255);
  console.log(
    'PASS wallpaper upload, four mask options, crop persistence and PNG pixels',
  );
  console.log(
    'PASS shared grouping, alignment and persisted layout dimensions',
  );
  console.log('PASS M2 canvas clock layer, undo/redo, save and reopen');
  console.log(
    'PASS Chrome login, four visual forms, acknowledged autosave, reopen, process restart, restore, duplicate and unarchive',
  );
} finally {
  await browser?.close();
  if (child.exitCode === null && !child.killed) await stop(child);
}
