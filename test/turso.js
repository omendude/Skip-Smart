// The site as Vercel runs it with Turso and email connected: node test/turso.js   (the full account tests: node test/smoke.js turso)
// With Turso but no email settings:                           node test/turso.js no-email
for (const k of ['DB_PATH', 'SITE_URL', 'SMTP_URL', 'MAIL_FROM', 'GMAIL_USER', 'GMAIL_APP_PASSWORD']) delete process.env[k];
const noEmail = process.argv[2] === 'no-email', fake = require('./fake-turso')(), post = require('./fake-smtp')(); if (!noEmail) Object.assign(process.env, post.env);
Object.assign(process.env, { VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'skip-smart.example', NODE_ENV: 'production', ANTHROPIC_API_KEY: '', AUTH_LIMIT: '200', ...fake.env });
const fs = require('fs'), assert = require('assert');
fs.mkdirSync = p => { throw Object.assign(new Error(`ENOENT: no such file or directory, mkdir '${p}'`), { code: 'ENOENT' }); }; // read-only disk
const log = console.log; console.log = (...a) => /^(GET|POST|PUT|DELETE) /.test(a[0]) ? 0 : log(...a);
fake.setDown(true); // the database can't be reached while the site starts
const app = require('../server');

const srv = app.listen(0, async () => {
  const base = 'http://127.0.0.1:' + srv.address().port; let pass = 0, jar = '';
  const call = async (p, o = {}) => { const r = await fetch(base + p, { redirect: 'manual', ...o, headers: { 'x-forwarded-proto': 'https', cookie: jar, ...(o.headers || {}) } }); for (const c of r.headers.getSetCookie()) jar = /Max-Age=0/.test(c) ? '' : c.split(';')[0]; const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { s: r.status, d, h: r.headers }; };
  const J = (b, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const t = async (n, f) => { try { await f(); pass++; log('ok  ', n); } catch (e) { log('FAIL', n, '-', e.message); process.exitCode = 1; } };
  const quiet = async f => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
  const me = { email: 'vercel@example.com', password: 'GoodPass#12345', agree: true };
  await t('never opens a local database file', () => assert(!Object.keys(require.cache).some(f => /lib-cjs[\\/]sqlite3\.js$/.test(f))));
  await t('database unreachable: the app still opens, accounts fail cleanly', () => quiet(async () => {
    jar = '__Host-ss_sid=abc'; for (const p of ['/', '/privacy', '/sw.js', '/api/academic/status']) assert.equal((await call(p)).s, 200, p);
    const r = await call('/api/me'); assert.equal(r.s, 500); assert.equal(r.d.error, 'Server error.'); assert.equal((await call('/healthz')).s, 500); jar = '';
  }));
  await t('it recovers without a restart', async () => { fake.setDown(false); assert.equal((await call('/healthz')).s, 200); assert.equal((await call('/api/me')).d.user, null); });
  await t('accounts are on', async () => { assert(!(await call('/')).d.includes('ss-accounts')); for (const p of ['/login', '/register']) assert.equal((await call(p)).s, 200); const m = (await call('/sitemap.xml')).d; assert(m.includes('https://skip-smart.example/register')); });
  if (noEmail) {
    await t('no email settings: nobody can sign up unconfirmed, and no reset is offered', async () => {
      const r = await call('/api/register', J(me)); assert.equal(r.s, 503); assert.equal(fake.count('users') + fake.count('signups'), 0); const p = (await call('/register')).d; assert(/aren’t open yet/.test(p) && !/<form/.test(p));
      const a = await call('/api/forgot', J({ email: me.email })); assert.equal(a.s, 503); assert(!/forgot/i.test((await call('/login')).d));
    });
    log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`); process.exit(process.exitCode || 0);
  }
  await t('the code goes out by email only', async () => {
    const r = await call('/api/register', J(me)); assert.equal(r.s, 202); assert.deepEqual(Object.keys(r.d).sort(), ['email', 'token']); const m = post.inbox.at(-1); assert.equal(m.to, me.email); assert(/^From: Skip Smart <me@gmail\.com>/m.test(m.text)); assert(m.text.includes('Your Skip Smart code is ' + post.code())); assert(!m.text.includes(r.d.token)); me.token = r.d.token;
  });
  await t('an email that can’t be sent is reported, and leaves nothing behind', () => quiet(async () => { post.setRefuse(true); const r = await call('/api/register', J({ ...me, email: 'nobody@example.com' })); post.setRefuse(false); assert.equal(r.s, 502); assert.equal(fake.count('signups'), 1); }));
  await t('register, secure cookie, sync', async () => {
    const r = await call('/api/register/verify', J({ token: me.token, code: post.code() })); assert.equal(r.s, 201); const c = r.h.get('set-cookie'); assert(/^__Host-ss_sid=/.test(c) && /; Secure/.test(c) && /HttpOnly/.test(c));
    const data = JSON.stringify({ sems: {} }); assert.equal((await call('/api/data', J({ data }, 'PUT'))).s, 200); assert.equal((await call('/api/data')).d.data, data);
  });
  await t('password reset link goes out by email only', async () => {
    const a = await call('/api/forgot', J({ email: me.email })), n = post.inbox.length, b = await call('/api/forgot', J({ email: 'ghost@example.com' })); assert.deepEqual([a.s, b.s], [200, 200]); assert.deepEqual(a.d, b.d); assert.equal(post.inbox.length, n);
    const link = /https:\/\/skip-smart\.example\/#reset=3?D?=?\n?([\w-]+)/.exec(post.inbox.at(-1).text.replace(/=\n/g, '').replace(/=3D/g, '=')); assert(link, 'no link'); assert.equal((await call('/api/reset', J({ token: link[1], password: 'ResetPass#4321yy' }))).s, 200); me.password = 'ResetPass#4321yy'; jar = ''; assert.equal((await call('/api/login', J(me))).s, 200);
  });
  await t('Gmail settings become the right mail server login', () => {
    const out = require('child_process').execFileSync(process.execPath, ['-p', "const c=require('./lib/config');c.smtp+' '+c.mailFrom+' '+c.canMail"], { cwd: __dirname + '/..', env: { ...process.env, SMTP_URL: '', MAIL_FROM: '', GMAIL_USER: 'some.one@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' } }).toString().trim();
    assert.equal(out, 'smtps://some.one%40gmail.com:abcdefghijklmnop@smtp.gmail.com:465 Skip Smart <some.one@gmail.com> true');
  });
  await t('legal pages name the database provider', async () => { const p = (await call('/privacy')).d; assert(/Turso/.test(p) && !/switched off on this site/.test(p)); });
  await t('deleting the account leaves nothing behind', async () => { assert.equal((await call('/api/account/delete', J({ password: me.password }))).s, 200); for (const tb of ['users', 'sessions', 'app_data', 'resets', 'signups', 'feedback']) assert.equal(fake.count(tb), 0, tb); });
  await t('the server runs next to the database (Mumbai)', () => assert.deepEqual(JSON.parse(fs.readFileSync(__dirname + '/../vercel.json', 'utf8')).regions, ['bom1']));
  log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`); process.exit(process.exitCode || 0);
});
