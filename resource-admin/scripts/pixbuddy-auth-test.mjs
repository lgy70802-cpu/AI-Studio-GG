import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const deliveries = new Map();
const credential = crypto.randomBytes(24).toString('hex');
const transport = createServer(async (req,res) => {
  if (req.headers.authorization !== 'Bearer ' + credential) { res.writeHead(401).end(); return; }
  let body = '';
  for await (const chunk of req) body += chunk;
  const message = JSON.parse(body);
  deliveries.set(message.recipient + ':' + message.purpose,message);
  res.writeHead(204).end();
});
transport.listen(0,'127.0.0.1');
await once(transport,'listening');
const available = createServer();
available.listen(0,'127.0.0.1');
await once(available,'listening');
const adminPassword = crypto.randomBytes(24).toString('hex');
const port = available.address().port;
await new Promise(resolve => available.close(resolve));
const base = 'http://127.0.0.1:' + port;
const isolated = await mkdtemp(path.join(tmpdir(),'pixbuddy-auth-'));
const otpUrl = 'http://127.0.0.1:' + transport.address().port;
const server = spawn(process.execPath,['--import','tsx','server.ts'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)), stdio:['ignore','pipe','pipe'],
  env:{...process.env,NODE_ENV:'test',ADMIN_PASSCODE:adminPassword,PORT:String(port),D92_HOST:'127.0.0.1',
    DOTENV_CONFIG_PATH:path.join(isolated,'empty.env'),
    D92_DB_PATH:path.join(isolated,'auth.db'),D92_STORAGE_ROOT:path.join(isolated,'storage'),
    VITE_HMR:'0',PIXBUDDY_COS_MODE:'disabled',PIXBUDDY_TEST_OTP_TRANSPORT:'1',
    PIXBUDDY_UPDATE_MANIFEST:path.join(isolated,'update.json'),
    PIXBUDDY_VERIFICATION_SECRET:crypto.randomBytes(32).toString('hex'),
    PIXBUDDY_EMAIL_OTP_URL:otpUrl,PIXBUDDY_SMS_OTP_URL:otpUrl,
    PIXBUDDY_EMAIL_OTP_TOKEN:credential,PIXBUDDY_SMS_OTP_TOKEN:credential,
    PIXBUDDY_TERMS_URL:'https://example.com/terms',PIXBUDDY_PRIVACY_URL:'https://example.com/privacy'}
});
const stopped = once(server,'exit');
let output = '';
server.stdout.on('data',chunk => { output += chunk; });
server.stderr.on('data',chunk => { output += chunk; });
const prefix = '/api/client/v1/account/';
async function request(route,{body,token,status=200} = {}) {
  const response = await fetch(base + (route.startsWith('/') ? route : prefix + route), {
    method:body ? 'POST' : 'GET',
    headers:{...(body ? {'Content-Type':'application/json'} : {}),...(token ? {Authorization:'Bearer ' + token} : {})},
    body:body ? JSON.stringify(body) : undefined,
  });
  assert.equal(response.status,status,route + ' ' + (response.status===status ? '' : await response.clone().text()));
  return response.headers.get('content-type')?.includes('json') ? response.json() : response;
}
async function verify(account,purpose,channel,token) {
  await request('verification/send',{body:{account,purpose},token});
  const delivery = deliveries.get(account + ':' + purpose);
  assert.equal(delivery?.channel,channel,'TEST transport did not deliver');
  const invalid = delivery.code === '000000' ? '000001' : '000000';
  await request('verification/verify',{body:{account,purpose,code:invalid},token,status:400});
  const verified = await request('verification/verify',{body:{account,purpose,code:delivery.code},token});
  await request('verification/verify',{body:{account,purpose,code:delivery.code},token,status:400});
  return verified.ticket;
}

const a = 'release-auth@example.test', b = '+8613800000001', second = '+8613800000002';
const password = 'abc123', next = 'def456';
try {
  for (let attempt=0; ; attempt++) {
    try { if ((await fetch(base+'/api/health')).ok) break; } catch {}
    if (attempt===300 || server.exitCode!==null) throw new Error('Local auth server did not start.\n' + output);
    await new Promise(resolve => setTimeout(resolve,100));
  }
  for (const route of ['/api/client/v1/catalog','/api/client/v1/categories',
                       '/api/client/v1/resources/tpl-nordic-clock','/api/storage/seed/tpl-nordic-clock.svg'])
    await request(route,{status:401});
  assert.equal((await request('/api/client/v1/pixbuddy/catalog')).version,1);
  const catalogue = await request('/api/client/v1/pixbuddy/templates');
  const publicTemplate = catalogue.items.find(item => item.id === 'tpl-nordic-clock');
  assert(publicTemplate && !('previewUrl' in publicTemplate) && !('manifest' in publicTemplate));
  const publicPreview = await request(publicTemplate.thumbUrl);
  assert.equal(publicPreview.headers.get('content-type').split(';')[0],'image/svg+xml');
  assert((await publicPreview.text()).includes('<svg'));
  await request('/api/client/v1/resources/tpl-nordic-clock/download',{body:{},status:401});
  const emailTicket = await verify(a,'register','email');
  await request('register',{body:{account:a,password,ticket:emailTicket,accepted:false},status:400});
  await request('register',{body:{account:a,password:'abc12',ticket:emailTicket,accepted:true},status:400});
  const one = await request('register',{body:{account:a,password,ticket:emailTicket,accepted:true,device:'Laptop A'},status:201});
  const two = await request('register',{body:{account:b,password,ticket:await verify(b,'register','phone'),accepted:true},status:201});
  assert.notEqual(one.user.id,two.user.id);
  const phone = await request('login',{body:{account:'13800000001',password}});
  assert.equal(phone.user.id,two.user.id);
  const email = await request('login',{body:{account:'RELEASE-AUTH@example.test',password,device:'Laptop B'}});
  assert.equal(email.user.id,one.user.id);
  assert(email.expiresAt-Date.now() <= 20*60_000);
  assert.equal((await request('/api/client/v1/pixbuddy/catalog',{token:email.token})).version,1);
  const media = await request('/api/storage/seed/tpl-nordic-clock.svg',{token:email.token});
  assert((await media.text()).includes('<svg'));
  await request('verification/send',{body:{account:b,purpose:'bind'},token:one.token});
  assert.equal(deliveries.has(b+':bind'),false);
  const day = 86_400_000;
  assert.equal(one.user.usageExpiresAt - one.user.serverTime <= 2 * day, true);
  assert.equal(email.user.usageExpiresAt, one.user.usageExpiresAt);
  const {token: admin} = await request('/api/auth/login',{body:{password:adminPassword}});
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ Name:'QA clock', Author:'QA', Version:'1.0.0', Description:'Clock fixture',
    PixBuddyApiVersion:1, CodePath:'index.html', Actions:[{UUID:'com.pixbuddy.qa.clock', Controllers:['SecondaryScreen'],
      Settings:{ActionGeometry:{width:1280,height:480}}}] }));
  zip.file('index.html', '<!doctype html><title>Clock fixture</title>');
  const plugin = await zip.generateAsync({type:'uint8array'});
  const form = new FormData();
  form.set('publishImmediately', 'true');
  form.append('files', new Blob([plugin], {type:'application/zip'}), 'qa-clock.pixbuddyplugin');
  const upload = await fetch(base + '/api/admin/uploads/direct',{method:'POST',headers:{Authorization:'Bearer ' + admin},body:form});
  assert.equal(upload.status,200);
  const uploaded = (await upload.json()).results[0];
  assert.equal(uploaded.kind, 'plugin_capability', JSON.stringify(uploaded));
  const publicPlugins = await request('/api/client/v1/pixbuddy/plugins');
  assert(publicPlugins.items.some(item => item.id === uploaded.resourceId));
  const pluginDownload = '/api/client/v1/resources/' + uploaded.resourceId + '/download';
  await request(pluginDownload,{body:{},status:401});
  const pluginMeta = await request(pluginDownload,{body:{},token:one.token});
  assert.equal(pluginMeta.kind,'plugin_capability');
  const pluginFile = pluginMeta.files.find(file => file.ext === '.pixbuddyplugin');
  assert.equal(pluginFile.sha256,crypto.createHash('sha256').update(plugin).digest('hex'));
  await request(pluginFile.url,{status:401});
  const pluginAsset = await request(pluginFile.url,{token:one.token});
  assert.deepEqual(new Uint8Array(await pluginAsset.arrayBuffer()),plugin);
  await request('/api/client/v1/pixbuddy/update.json',{status:404});
  const release = {version:'9.1.0',notes:'更新测试',url:'https://example.test/setup.exe',bytes:1024,sha256:'0'.repeat(64)};
  await writeFile(path.join(isolated,'update.json'),JSON.stringify(release));
  assert.deepEqual(await request('/api/client/v1/pixbuddy/update.json'),release);
  console.log('PASS online Plugin upload, public listing, authenticated download and software update manifest');
  const adminOrders = '/api/admin/pixbuddy-redemptions/orders';
  const orders = [{ order:'1234567890123456789',model:'D69' },{ order:'2234567890123456789',model:'D92' }];
  const importBody = { rows: orders, codeUntil: Date.now() + day };
  await request(adminOrders,{token:one.token,body:importBody,status:401});
  const orderPreview = await request(adminOrders,{token:admin,body:{...importBody,preview:true}});
  assert.deepEqual(orderPreview.rows.map(row => row.status), ['new','new']);
  const created = (await request(adminOrders,{token:admin,body:importBody})).rows;
  assert.match(created[0].code, /^[0-9]{6}$/);
  const duplicate = (await request(adminOrders,{token:admin,body:importBody})).rows;
  assert.equal(duplicate[0].code, created[0].code);
  const orderGrant = await request('redeem',{token:one.token,body:{value:created[0].code}});
  assert.equal(orderGrant.grantedUntil, one.user.usageExpiresAt + 365 * day);
  assert.equal((await request('redeem',{token:one.token,body:{value:orders[0].order}})).repeated,true);
  await request('redeem',{token:two.token,body:{value:orders[0].order},status:400});
  const otherOrder = await request('redeem',{token:two.token,body:{value:orders[1].order}});
  assert.equal(otherOrder.grantedUntil,two.user.usageExpiresAt + 365 * day);
  const usageDb = new DatabaseSync(path.join(isolated,'auth.db'));
  usageDb.prepare('UPDATE pixbuddy_usage SET expires_at=? WHERE user_id=?').run(Date.now() - 1,two.user.id);
  await request('/api/storage/seed/tpl-nordic-clock.svg',{token:two.token,status:403});
  await request('/api/client/v1/resources/tpl-nordic-clock/download',{token:two.token,body:{},status:403});
  assert.ok((await request(publicTemplate.thumbUrl)).ok);
  const adminCodes = '/api/admin/pixbuddy-redemptions/codes';
  const codes = (await request(adminCodes,{token:admin,body:{count:2,codeUntil:Date.now()+day,days:7},status:201})).rows;
  const race = await Promise.all([one.token,two.token].map(token => fetch(base + prefix + 'redeem', {
    method:'POST',headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
    body:JSON.stringify({value:codes[0].code}),
  })));
  assert.deepEqual(race.map(r => r.status).sort(),[200,400]);
  await request('/api/admin/pixbuddy-redemptions/' + codes[1].id + '/disable',{token:admin,body:{}});
  const fixedUntil = Date.now()+30*day;
  const fixed = (await request(adminCodes,{token:admin,body:{count:1,codeUntil:Date.now()+day,fixedUntil},status:201})).rows[0];
  const before = (await request('me',{token:one.token})).usageExpiresAt;
  assert.equal((await request('redeem',{token:one.token,body:{value:fixed.code}})).grantedUntil,before);
  usageDb.close();
  console.log('PASS real HTTP server + SQLite: 48-hour grant, order and short-code redemption, idempotence, concurrent claim, expiry and download gate');
  const binding = await verify(second,'bind','phone',one.token);
  await request('bind',{body:{account:second,ticket:binding},token:two.token,status:409});
  const profile = await request('bind',{body:{account:second,ticket:binding},token:one.token});
  assert.equal(profile.id,one.user.id);
  const linked = await request('login',{body:{account:second,password}});
  assert.equal(linked.user.id,one.user.id);
  const rotated = await request('refresh',{body:{refreshToken:email.refreshToken}});
  assert.notEqual(rotated.refreshToken,email.refreshToken);
  await request('refresh',{body:{refreshToken:email.refreshToken},status:401});
  await request('me',{token:email.token,status:401});
  const devices = await request('devices',{token:one.token});
  const laptop = devices.find(device => device.label==='Laptop B');
  assert(laptop && !laptop.current);
  await request('devices/revoke',{body:{sessionId:laptop.id},token:one.token});
  await request('refresh',{body:{refreshToken:rotated.refreshToken},status:401});
  const reset = await verify(second,'reset','phone');
  await request('password/reset',{body:{account:second,ticket:reset,password:next}});
  await request('me',{token:linked.token,status:401});
  await request('refresh',{body:{refreshToken:one.refreshToken},status:401});
  await request('login',{body:{account:a,password},status:401});
  const fresh = await request('login',{body:{account:a,password:next}});
  const other = await request('login',{body:{account:second,password:next}});
  await request('password/change',{token:fresh.token,body:{currentPassword:next,password}});
  await request('me',{token:other.token,status:401});
  const final = await request('login',{body:{account:a,password}});
  await request('logout',{token:final.token,body:{},status:204});
  await request('me',{token:final.token,status:401});
  console.log('PASS real HTTP server + SQLite: email and phone registration, password login, consent, binding, rotation, reset, device revocation and resource authorization');
  console.log('MOCK: only external SMS/email delivery used an isolated loopback transport');
  if (process.env.PIXBUDDY_TEST_DESKTOP_EXE) {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bZkAAAAASUVORK5CYII=','base64');
    const sha = crypto.createHash('sha256').update(png).digest('hex');
    const now = Date.now();
    await writeFile(path.join(isolated,'storage','objects','auth-test.png'),png);
    const fixture = new DatabaseSync(path.join(isolated,'auth.db'));
    fixture.prepare("INSERT INTO resources(id,slug,kind,name,status,published_version_id,created_at,updated_at) VALUES ('auth-media','auth-media','image','认证测试壁纸','published','auth-ver',?,?)").run(now,now);
    fixture.prepare("INSERT INTO resource_versions(id,resource_id,version,status,checksum,size_bytes,created_by,created_at) VALUES ('auth-ver','auth-media','1.0.0','published',?,?,'qa',?)").run(sha,png.length,now);
    fixture.prepare("INSERT INTO resource_files(id,version_id,role,file_name,mime_type,ext,size_bytes,sha256,width,height,storage_key,thumb_key,created_at) VALUES ('auth-file','auth-ver','primary','auth-test.png','image/png','.png',?,?,1,1,'auth-test.png','auth-test.png',?)").run(png.length,sha,now);
    fixture.close();
    const guestMedia = (await request('/api/client/v1/pixbuddy/catalog')).items.find(item=>item.id==='auth-media');
    assert(guestMedia);
    await request(guestMedia.url,{status:401});
    await request(guestMedia.thumbnailUrl,{status:404});
    await request('/api/client/v1/resources/auth-media/download',{body:{},status:401});
    const { connect } = (await import('../../tools-theme-common.cjs')).default;
    const data = path.join(isolated,'desktop');
    const credentialFile = path.join(data,'pixbuddy-credential.dpapi');
    const debugPort = 9264;
    async function useDesktop(exercise) {
      const app = spawn(process.env.PIXBUDDY_TEST_DESKTOP_EXE,[],{
        windowsHide:true, stdio:'ignore', env:{...process.env,MIRABOX_DATA_DIR:data,
          MIRABOX_DEVTOOLS_PORT:String(debugPort),MIRABOX_RESOURCE_CATALOG_URL:base+'/api/client/v1/pixbuddy/catalog'},
      });
      const exit = once(app,'exit');
      let connection;
      try {
        for (let attempt=0; attempt<60; attempt++) {
          try {
            connection = await connect(debugPort);
            if (connection.page) break;
            await connection.browser.close();
          } catch {}
          await new Promise(resolve => setTimeout(resolve,250));
        }
        assert(connection?.page,'desktop WebView did not start');
        await exercise(connection);
      } finally {
        if (connection?.page) {
          await connection.page.getByRole('button',{name:'关闭',exact:true}).first().click({timeout:3000}).catch(() => {});
          await connection.browser.close().catch(() => {});
        }
        const closed = await Promise.race([exit.then(() => true),new Promise(resolve=>setTimeout(()=>resolve(false),3000))]);
        if (!closed) app.kill();
        await exit;
      }
    }
    const pressLogin = async (page,remember) => {
      await page.getByRole('button',{name:'在线资源',exact:true}).click();
      await page.getByRole('heading',{name:'在线资源广场',exact:true}).waitFor();
      const wallpaper = page.getByRole('listitem').filter({hasText:'认证测试壁纸'});
      await wallpaper.getByRole('button',{name:'下载到资源库',exact:true}).click();
      const dialog = page.getByRole('dialog',{name:'登录后下载',exact:true});
      await dialog.getByRole('button',{name:'关闭登录框'}).click();
      await dialog.waitFor({state:'hidden'});
      await wallpaper.getByRole('button',{name:'下载到资源库',exact:true}).click();
      await dialog.getByLabel('手机号或邮箱',{exact:true}).fill(a);
      await dialog.getByLabel('密码',{exact:true}).fill(password);
      await dialog.getByRole('checkbox',{name:/记住登录状态/}).setChecked(remember);
      await dialog.getByRole('button',{name:'登录',exact:true}).click();
      try { await wallpaper.getByRole('button',{name:'已下载',exact:true}).waitFor({timeout:10000}); }
      catch (error) { throw new Error((await page.getByRole('status').allTextContents()).join(' | '),{cause:error}); }
    };
    await useDesktop(async ({page,req}) => {
      assert((await req('online-wallpapers')).length > 0);
      assert.match(await req('online-artwork',{url:publicTemplate.thumbUrl}),/^data:image\/svg\+xml;base64,/);
      const snapshot = await req('library-load');
      const draft = {id:'qa-entitlement',displayName:'QA',editorProject:{name:'QA'}};
      await assert.rejects(req('library-save',{snapshot:{themes:[...(snapshot?.themes ?? []),draft],
        playlists:snapshot?.playlists ?? [],schedules:snapshot?.schedules ?? []}}),/请登录 PixBuddy/);
      await assert.rejects(req('apply-media',{serial:'qa-device',themeId:draft.id}),/请登录 PixBuddy/);
      await assert.rejects(req('craft-import'),/请登录 PixBuddy/);
      await assert.rejects(req('online-wallpaper-download',{resourceId:'online:auth-media'}),/请登录 PixBuddy/);
      await assert.rejects(req('online-template-download',{resourceId:publicTemplate.id}),/请登录 PixBuddy/);
      await page.getByRole('dialog',{name:'PixBuddy 使用期限',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();
      await pressLogin(page,true);
      assert.equal(await req('pixbuddy-check-usage'),true);
      await access(credentialFile);
      assert((await req('online-wallpapers')).length > 0);
    });
    await useDesktop(async ({req,page}) => {
      assert.equal((await req('pixbuddy-status')).id,one.user.id);
      await page.getByRole('button',{name:'在线资源',exact:true}).click();
      await page.getByRole('heading',{name:'在线资源广场',exact:true}).waitFor();
      const wallpaper = page.getByRole('listitem').filter({hasText:'认证测试壁纸'});
      await wallpaper.getByRole('button',{name:'已下载',exact:true}).waitFor();
      await req('pixbuddy-logout');
      await assert.rejects(access(credentialFile));
      assert((await req('library-load')).themes.some(theme => theme.onlineResourceId==='auth-media'));
    });
    await useDesktop(async ({req}) => {
      assert.equal((await req('pixbuddy-login',{payload:{account:a,password,remember:false}})).id,one.user.id);
      await assert.rejects(access(credentialFile));
    });
    await useDesktop(async ({req}) => assert.equal(await req('pixbuddy-status'),null));
    const expiryFixture = new DatabaseSync(path.join(isolated,'auth.db'));
    expiryFixture.prepare('UPDATE pixbuddy_usage SET expires_at=? WHERE user_id=?').run(Date.now()-1,two.user.id);
    expiryFixture.close();
    const desktopCode = (await request(adminCodes,{token:admin,body:{count:1,codeUntil:Date.now()+day,days:7},status:201})).rows[0];
    await useDesktop(async ({req,page}) => {
      const dialog = page.getByRole('dialog',{name:'PixBuddy 使用期限',exact:true});
      await page.getByRole('button',{name:'插件中心',exact:true}).click();
      await page.getByRole('button',{name:'登录或注册试用',exact:true}).click();
      await dialog.getByLabel('手机号或邮箱',{exact:true}).fill(b);
      await dialog.getByLabel('密码',{exact:true}).fill(password);
      await dialog.getByRole('button',{name:'登录',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      assert.equal((await req('pixbuddy-status')).id,two.user.id);
      await assert.rejects(req('pixbuddy-check-usage'),/使用期限已到期/);
      const target = (await req('devices')).devices.find(device => device.model === 'D92' && device.status === '已连接');
      if (target) await assert.rejects(req('apply-media',{serial:target.serial,themeId:'qa-entitlement'}),/使用期限已到期/);
      await dialog.getByLabel('兑换使用时间').fill(desktopCode.code);
      await dialog.getByRole('button',{name:'立即兑换',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      assert.equal(await req('pixbuddy-check-usage'),true);
      const devices = (await req('devices')).devices.filter(device => device.status === '已连接');
      console.log('Detected hardware models:', [...new Set(devices.map(device => device.model))].join(', ') || '(none)');
      const source = process.env.PIXBUDDY_TEST_USB_STATE_DIR;
      if (source) {
        const {Devices} = JSON.parse(await readFile(path.join(source,'desktop-state.json'),'utf8'));
        const current = Devices.find(device => device.Model === 'D92' && device.Playing && !device.ThemeFile &&
          !device.VideoFile && device.ImageFile && path.basename(device.ImageFile) === device.ImageFile &&
          devices.some(candidate => candidate.serial === device.Serial));
        assert(current,'D92 must have a saved still image to test reapplying the same screen content');
        const image = await readFile(path.join(source,current.ImageFile));
        await req('apply',{serial:current.Serial, image:'data:image/jpeg;base64,'+image.toString('base64'),
          themeId:'qa-d92-static-reapply', themeName:current.ThemeName, portrait:current.Portrait, flipped:current.Flipped});
        assert.equal((await req('devices')).devices.find(device => device.serial === current.Serial).playing,true);
        console.log('PASS D92 USB: reapplied the current static image after redemption and confirmed active output');
      }
    });
    server.kill();
    await stopped;
    await useDesktop(async ({req,page}) => {
      assert.equal((await req('pixbuddy-status')).id,two.user.id);
      assert.equal(await req('pixbuddy-check-usage'),true);
      await page.getByRole('button',{name:'资源库',exact:true}).click();
      await page.getByRole('heading',{name:'我的资源库',exact:true}).waitFor();
      assert((await req('library-load')).themes.some(theme => theme.onlineResourceId==='auth-media'));
    });
    console.log('PASS Windows WebView + real server: guest browsing, preview, download login dialog, resume download, DPAPI restart recovery, nonpersistent login, logout retaining assets, desktop redemption, and offline usage recovered from Windows DPAPI');
  }
} finally {
  if (server.exitCode===null) server.kill();
  await stopped;
  transport.close();
  await rm(isolated,{recursive:true,force:true,maxRetries:3});
}
