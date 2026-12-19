// The site on Vercel without Turso connected: no disk to write to, so no database: node test/no-accounts.js
for (const k of ['DB_PATH', 'SITE_URL', 'SMTP_URL', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN']) delete process.env[k];
Object.assign(process.env, { VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'skip-smart.example', NODE_ENV: 'production', ANTHROPIC_API_KEY: '' });
const fs = require('fs'), path = require('path'), assert = require('assert');
// Vercel's file system is read-only: creating a folder next to the code fails.
fs.mkdirSync = p => { throw Object.assign(new Error(`ENOENT: no such file or directory, mkdir '${p}'`), { code: 'ENOENT' }); };
const log = console.log; console.log = (...a) => /^(GET|POST|PUT|DELETE) /.test(a[0]) ? 0 : log(...a);
const app = require('../server');

const srv = app.listen(0, async () => {
  const base = 'http://127.0.0.1:' + srv.address().port; let pass = 0;
  const call = async (p, o = {}) => { const r = await fetch(base + p, { redirect: 'manual', ...o, headers: { 'x-forwarded-proto': 'https', ...(o.headers || {}) } }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { s: r.status, d, h: r.headers }; };
  const J = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const t = async (n, f) => { try { await f(); pass++; log('ok  ', n); } catch (e) { log('FAIL', n, '-', e.message); process.exitCode = 1; } };
  await t('starts without loading the database', () => assert(!Object.keys(require.cache).some(f => /libsql/.test(f))));
  await t('home page works and tells the app that accounts are off', async () => { const r = await call('/'); assert.equal(r.s, 200); assert(r.d.includes('<meta name="ss-accounts" content="off">')); });
  await t('nobody is signed in, and health check passes', async () => { const me = await call('/api/me'); assert.equal(me.s, 200); assert.equal(me.d.user, null); assert.equal((await call('/healthz')).s, 200); });
  await t('an old sign-in cookie is ignored', async () => assert.equal((await call('/', { headers: { cookie: '__Host-ss_sid=abc' } })).s, 200));
  await t('account pages and API are gone', async () => {
    for (const p of ['/login', '/register', '/api/data', '/api/export']) assert.equal((await call(p)).s, 404, p);
    for (const p of ['register', 'login', 'logout', 'password', 'forgot', 'reset', 'account/delete']) assert.equal((await call('/api/' + p, J({ email: 'a@b.co', password: 'GoodPass#12345', agree: true }))).s, 404, p);
  });
  await t('feedback is refused, not silently lost', async () => { const fd = new FormData(); Object.entries({ fullname: 'Test User', email: 't@example.com', message: 'This is great feedback.' }).forEach(([k, v]) => fd.append(k, v)); const r = await call('/process.php', { method: 'POST', body: fd }); assert.equal(r.s, 503); assert(r.d.error); });
  await t('legal pages say accounts are off', async () => { for (const p of ['privacy', 'terms', 'cookies']) assert(/switched off on this site/.test((await call('/' + p)).d), p); });
  await t('links use the public address, without account pages', async () => { const m = (await call('/sitemap.xml')).d; assert(m.includes('https://skip-smart.example/') && !/localhost|login|register/.test(m)); });
  await t('every file the offline cache needs is there', async () => {
    const sw = (await call('/sw.js')).d; assert(!/= __ASSETS__|shell-__/.test(sw));
    for (const u of JSON.parse(/ASSETS = (\[.*?\]);/.exec(sw)[1])) assert.equal((await call(u)).s, 200, u);
  });
  // Vercel serves everything in public/ straight from its CDN, before the server can fill anything in.
  await t('no unfinished files for the CDN to serve', () => {
    const pub = path.join(__dirname, '..', 'public'); assert(!fs.existsSync(path.join(pub, 'sw.js')), 'public/sw.js is a template');
    const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8')); assert(v.redirects.some(r => r.source === '/index.html' && r.destination === '/'));
  });
  log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`); srv.close(); process.exit(process.exitCode || 0);
});
