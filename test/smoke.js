// End-to-end smoke test, with a throw-away database: node test/smoke.js
// The same tests against a stand-in for Turso:       node test/smoke.js turso
for (const k of ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'SMTP_URL', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'VERCEL']) delete process.env[k];
if (process.argv[2] === 'turso') Object.assign(process.env, require('./fake-turso')().env);
process.env.DB_PATH = require('os').tmpdir() + '/skipsmart-test-' + process.pid + '.db'; process.env.AUTH_LIMIT = '200'; process.env.NODE_ENV = 'test'; process.env.ANTHROPIC_API_KEY = '';
const fs = require('fs'), zlib = require('zlib'), assert = require('assert'), app = require('../server'), db = require('../lib/db');
// Tiny .xlsx builder for the upload test (stored zip entries, no dependencies).
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const loc = [], cen = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(text), c = zlib.deflateRawSync(d), crc = crc32(d);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(c.length, 20); ch.writeUInt32LE(d.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    loc.push(h, n, c); cen.push(ch, n); off += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cen.length / 2, 8); e.writeUInt16LE(cen.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}
const XLSX = zip({ 'xl/sharedStrings.xml': '<sst><si><t>Day</t></si><si><t>Subject</t></si><si><t>Mon</t></si><si><t>Digital Logic &amp; Design</t></si></sst>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Start</t></is></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>0.375</v></c></row></sheetData></worksheet>' });

const srv = app.listen(0, async () => {
  const base = 'http://127.0.0.1:' + srv.address().port; let jar = '', pass = 0;
  const call = async (p, o = {}) => { const r = await fetch(base + p, { redirect: 'manual', ...o, headers: { cookie: jar, ...(o.headers || {}) } }); const sc = r.headers.getSetCookie?.() || []; sc.forEach(c => { const [kv] = c.split(';'); jar = /Max-Age=0/.test(c) ? '' : kv; }); let d; const t = await r.text(); try { d = JSON.parse(t); } catch { d = t; } return { s: r.status, d, h: r.headers }; };
  const J = (m, b) => ({ method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const t = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '-', e.message); process.exitCode = 1; } };
  // Signing up: fill in the form, then enter the emailed code (without email settings, the code comes back in the reply).
  const GOOD = 'GoodPass#12345', start = (email, password = GOOD) => call('/api/register', J('POST', { email, name: 'T', password, agree: true })), confirm = (token, code) => call('/api/register/verify', J('POST', { token, code })), resend = token => call('/api/register/resend', J('POST', { token }));
  const signUp = async (email, password) => { const r = await start(email, password); assert.equal(r.s, 202); return confirm(r.d.token, r.d.devCode); }, wrong = c => c === '123456' ? '654321' : '123456';
  const TABLES = ['users', 'sessions', 'app_data', 'resets', 'signups', 'feedback'], count = async tb => (await db.get(`select count(*) c from ${tb}`)).c;
  const raw = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  await t('home page = original + additions only', async () => { const r = await call('/'); assert.equal(r.s, 200);
    const back = r.d.replace(/<link rel="icon"[^>]*><link rel="manifest"[^>]*><link rel="apple-touch-icon"[^>]*><meta name="apple-mobile-web-app-title"[^>]*><link rel="stylesheet" href="\/css\/extras\.css\?v=\w+"><link rel="stylesheet" href="\/css\/academic\.css\?v=\w+"><link rel="stylesheet" href="\/css\/app\.css\?v=\w+"><\/head>/, '</head>').replace(/<nav id="appnav"[^]*?<\/nav>/, '').replace(/<script src="\/js\/app\.js\?v=\w+"><\/script><script src="\/js\/site-extras\.js\?v=\w+" defer><\/script><script src="\/js\/academic\.js\?v=\w+" defer><\/script><\/body>/, '</body>')
      .replace(/(<link href="https:\/\/fonts[^>]*?) media="print" onload="[^"]*"(>)<noscript>\1\2<\/noscript>/, '$1$2').replace(/<\/nav><p>© \d{4}[^]*?<\/p><\/footer>/, '</nav></footer>').replace(/<a href="\/privacy">[^]*?Disclaimer<\/a>/, ''); assert.equal(back, raw); });
  await t('no project pages and no pre-filled data', async () => {
    const h = (await call('/')).d; for (const x of ['data-p="ux"', 'data-p="about"', '#ux', '#about', 'Modules &amp; Doc', 'SEED', 'My College', 'ENR-122']) assert(!h.includes(x), x);
    assert(/<nav aria-label="Legal"><a href="\/privacy">/.test(h)); // the footer keeps its legal links
  });
  await t('feedback form asks only for name, email and message', async () => { const f = /<form id="feedbackForm"[^]*?<\/form>/.exec((await call('/')).d)[0]; assert.deepEqual([...f.matchAll(/ name="(\w+)"/g)].map(m => m[1]), ['fullname', 'email', 'message']); });
  await t('legal pages', async () => { for (const p of ['privacy', 'terms', 'cookies', 'disclaimer']) { const r = await call('/' + p); assert.equal(r.s, 200); assert(r.d.includes('<h1>')); } });
  await t('security headers', async () => { const r = await call('/'); assert(r.h.get('content-security-policy').includes("frame-ancestors 'none'")); assert(!r.h.get('x-powered-by')); assert(r.h.get('x-content-type-options') === 'nosniff'); });
  await t('404 pages', async () => { assert.equal((await call('/nope')).s, 404); assert.equal((await call('/api/nope')).s, 404); });
  await t('installable: manifest, icons, service worker, offline page', async () => {
    const m = (await call('/manifest.webmanifest')).d; assert.equal(m.display, 'standalone'); assert(m.icons.some(i => i.purpose === 'maskable') && m.icons.some(i => i.sizes === '192x192'));
    for (const i of m.icons) { const b = Buffer.from(await (await fetch(base + i.src)).arrayBuffer()); assert.equal(b.toString('latin1', 1, 4), 'PNG'); assert.equal(b.readUInt32BE(16) + 'x' + b.readUInt32BE(20), i.sizes); }
    const sw = await call('/sw.js'); assert.equal(sw.s, 200); assert.equal(sw.h.get('cache-control'), 'no-cache'); assert(!/__(VERSION|ASSETS)__;|= __ASSETS__|shell-__/.test(sw.d));
    const list = JSON.parse(/ASSETS = (\[.*?\]);/.exec(sw.d)[1]); assert(list.includes('/') && !list.some(u => u.startsWith('/api/')));
    for (const u of list) assert.equal((await call(u)).s, 200, u); // one missing file would stop the offline cache from installing
    assert(!(await call(m.icons[0].src)).h.get('ratelimit-limit') && (await call('/')).h.get('ratelimit-limit')); // static files are not rate limited, pages are
  });
  await t('static assets + misc', async () => { for (const p of ['/css/extras.css', '/css/academic.css', '/js/site-extras.js', '/js/academic.js', '/js/shell.js', '/js/auth-pages.js', '/login', '/register', '/robots.txt', '/sitemap.xml', '/.well-known/security.txt', '/healthz', '/favicon.ico', '/favicon.svg']) assert.equal((await call(p)).s, 200, p); assert.equal((await call('/js/../server.js')).s, 404); });
  await t('academic upload: status + validation', async () => {
    assert.equal((await call('/api/academic/status')).d.ai, false);
    assert.equal((await call('/api/academic/read', J('POST', { kind: 'nope', text: 'x' }))).s, 400);
    assert.equal((await call('/api/academic/read', J('POST', { kind: 'exams', text: 'random words' }))).s, 501); // no API key: friendly 501
    const img = new FormData(); img.append('kind', 'timetable'); img.append('file', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])], { type: 'image/jpeg' }), 'tt.jpg');
    assert.equal((await call('/api/academic/read', { method: 'POST', body: img })).s, 501);
    const bad = new FormData(); bad.append('kind', 'timetable'); bad.append('file', new Blob(['hello']), 'tt.docx');
    assert.equal((await call('/api/academic/read', { method: 'POST', body: bad })).s, 415);
    assert.equal((await call('/api/academic/read', { ...J('POST', { kind: 'exams', text: 'x' }), headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } })).s, 403);
  });
  await t('academic upload: Excel timetable read into rows', async () => {
    const fd = new FormData(); fd.append('kind', 'timetable'); fd.append('file', new Blob([XLSX]), 'timetable.xlsx');
    const r = await call('/api/academic/read', { method: 'POST', body: fd }); assert.equal(r.s, 200);
    assert.deepEqual(r.d.rows, [['Day', 'Subject', 'Start'], ['Mon', 'Digital Logic & Design', '0.375']]);
  });
  await t('weak password / missing consent rejected', async () => { assert.equal((await call('/api/register', J('POST', { email: 'a@b.co', password: 'short', agree: true }))).s, 400); assert.equal((await call('/api/register', J('POST', { email: 'a@b.co', password: 'GoodPass#12345' }))).s, 400); });
  await t('sign-up: no account until the emailed code is entered', async () => {
    const r = await start('Test@Example.com'); assert.equal(r.s, 202); assert(/^\d{6}$/.test(r.d.devCode)); assert.equal(await count('users'), 0); assert.equal((await call('/api/me')).d.user, null); assert.equal((await call('/api/login', J('POST', { email: 'test@example.com', password: GOOD }))).s, 401);
    const s = JSON.stringify(await db.get('select * from signups')); for (const x of [r.d.devCode, r.d.token, GOOD]) assert(!s.includes(x), 'stored in plain text'); assert(!s.includes(require('crypto').createHash('sha256').update(r.d.devCode).digest('hex')), 'code can be guessed from the database');
    const bad = await confirm(r.d.token, wrong(r.d.devCode)); assert.equal(bad.s, 400); assert(/4 tries left/.test(bad.d.error)); assert.equal((await confirm(r.d.token, '12')).s, 400);
    const ok = await confirm(r.d.token, ` ${r.d.devCode.slice(0, 3)} ${r.d.devCode.slice(3)} `); assert.equal(ok.s, 201); assert.equal((await call('/api/me')).d.user.email, 'test@example.com'); assert.equal(await count('signups'), 0); assert.equal((await confirm(r.d.token, r.d.devCode)).s, 400);
  });
  await t('password stored hashed', async () => { const u = await db.get('select pass from users'); assert(u.pass.startsWith('scrypt$') && !u.pass.includes('GoodPass')); });
  await t('two sign-ups at once with one email: one account', async () => { const old = jar, two = [await start('twice@example.com'), await start('twice@example.com')], s = (await Promise.all(two.map(r => confirm(r.d.token, r.d.devCode)))).map(r => r.s).sort((a, b) => a - b); assert.equal(s[0], 201); assert([400, 409].includes(s[1]), s.join()); assert.equal(await count('users'), 2); await db.removeUser((await db.get("select id from users where email='twice@example.com'")).id); jar = old; assert.equal((await call('/api/me')).d.user.email, 'test@example.com'); });
  await t('codes: five tries, also when sent together', async () => {
    const r = await start('guess@example.com'), all = await Promise.all(Array.from({ length: 12 }, () => confirm(r.d.token, wrong(r.d.devCode)))); assert.equal(all.filter(x => /right/.test(x.d.error)).length, 5); assert.equal((await confirm(r.d.token, r.d.devCode)).s, 400); assert.equal(await count('users'), 1);
  });
  await t('codes: a new one replaces the old, after a minute', async () => {
    const r = await start('again@example.com'); assert.equal((await resend(r.d.token)).s, 429); await db.run("update signups set sent=sent-60000 where email='again@example.com'");
    const n = await resend(r.d.token); assert.equal(n.s, 200); if (n.d.devCode !== r.d.devCode) assert.equal((await confirm(r.d.token, r.d.devCode)).s, 400); const old = jar; assert.equal((await confirm(r.d.token, n.d.devCode)).s, 201); jar = old; await db.removeUser((await db.get("select id from users where email='again@example.com'")).id);
  });
  await t('codes: stop working after ten minutes', async () => { const r = await start('late@example.com'); await db.run("update signups set expires=? where email='late@example.com'", Date.now() - 1); assert.equal((await confirm(r.d.token, r.d.devCode)).s, 400); const x = await resend('made-up'); assert.equal(x.s, 400); assert.equal(x.d.restart, true); });
  await t('codes: useless to anyone but the browser that asked', async () => { // an attacker signs up with your email; the code you receive must not open their account, nor theirs yours
    const you = await start('you@example.com'), them = await start('you@example.com', 'AttackerPass#1'); assert.equal((await confirm(you.d.token, them.d.devCode)).s, you.d.devCode === them.d.devCode ? 201 : 400); assert.equal((await confirm(undefined, you.d.devCode)).s, 400);
  });
  await t('codes: at most five an hour to one address', async () => { const s = []; for (let i = 0; i < 6; i++) s.push((await start('flood@example.com')).s); assert.deepEqual(s, [202, 202, 202, 202, 202, 429]); });
  await t('unfinished sign-ups are deleted after an hour', async () => { assert(await count('signups') > 5); const now = Date.now; Date.now = () => now() + 61 * 60e3; try { await db.get('select 1'); } finally { Date.now = now; } assert.equal(await count('signups'), 0); assert.equal(await count('sessions'), 1); });
  await t('duplicate email', async () => assert.equal((await call('/api/register', J('POST', { email: 'test@example.com', password: 'GoodPass#12345', agree: true }))).s, 409));
  await t('data sync put/get/validation', async () => { const d = JSON.stringify({ sems: { 'Sem 1': { subs: [], acad: { start: '2026-08-03', end: '2026-12-11', holidays: [{ name: 'Diwali', start: '2026-11-08' }], exams: [] } } } }); assert.equal((await call('/api/data', J('PUT', { data: d }))).s, 200); assert.equal((await call('/api/data')).d.data, d); assert.equal((await call('/api/data', J('PUT', { data: '[1]' }))).s, 400); });
  await t('csrf: cross-origin blocked', async () => assert.equal((await call('/api/data', { ...J('PUT', { data: '{}' }), headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } })).s, 403));
  await t('json required', async () => assert.equal((await call('/api/logout', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).s, 200)); // logout needs no body
  await t('logged out: data blocked', async () => assert.equal((await call('/api/data')).s, 401));
  await t('login wrong / right', async () => { assert.equal((await call('/api/login', J('POST', { email: 'test@example.com', password: 'wrong-password' }))).s, 401); assert.equal((await call('/api/login', J('POST', { email: 'nobody@example.com', password: 'wrong-password' }))).s, 401); assert.equal((await call('/api/login', J('POST', { email: 'test@example.com', password: 'GoodPass#12345' }))).s, 200); });
  await t('signed-in users are redirected away from /login', async () => { const r = await call('/login'); assert.equal(r.s, 302); });
  await t('export', async () => { const r = await call('/api/export'); assert.equal(r.s, 200); assert(r.d.attendanceData.sems); });
  await t('feedback (multipart like the form)', async () => { const fd = new FormData(); Object.entries({ fullname: 'Test User', email: 't@example.com', message: 'This is great feedback.' }).forEach(([k, v]) => fd.append(k, v)); const r = await call('/process.php', { method: 'POST', body: fd, headers: { Accept: 'application/json' } }); assert.equal(r.s, 200); assert.equal((await db.get('select count(*) c from feedback')).c, 1); const b = new FormData(); b.append('fullname', 'x'); assert.equal((await call('/process.php', { method: 'POST', body: b })).s, 400); });
  await t('change password invalidates + works', async () => { assert.equal((await call('/api/password', J('POST', { current: 'GoodPass#12345', next: 'NewPass#67890xx' }))).s, 200); assert.equal((await call('/api/me')).d.user.email, 'test@example.com'); });
  await t('forgot + reset flow', async () => { jar = ''; const r = await call('/api/forgot', J('POST', { email: 'test@example.com' })); assert(r.d.devLink); const tok = r.d.devLink.split('#reset=')[1]; assert.equal((await call('/api/reset', J('POST', { token: tok, password: 'ResetPass#4321yy' }))).s, 200); assert.equal((await call('/api/reset', J('POST', { token: tok, password: 'ResetPass#4321yy' }))).s, 400); assert.equal((await call('/api/login', J('POST', { email: 'test@example.com', password: 'ResetPass#4321yy' }))).s, 200); const u = await call('/api/forgot', J('POST', { email: 'ghost@example.com' })); assert(!u.d.devLink && u.s === 200); });
  await t('lock-out after 5 bad logins, even when sent together', async () => { for (const together of [false, true]) {
    jar = ''; const bad = () => call('/api/login', J('POST', { email: 'test@example.com', password: 'bad-bad-bad-bad' })), good = () => call('/api/login', J('POST', { email: 'test@example.com', password: 'ResetPass#4321yy' }));
    if (together) await Promise.all(Array.from({ length: 5 }, bad)); else { for (let i = 0; i < 4; i++) await bad(); assert.equal((await good()).s, 200); for (let i = 0; i < 5; i++) await bad(); }
    assert.equal((await good()).s, 429); await db.run('update users set locked_until=0,failed=0'); } });
  await t('delete account removes everything', async () => { await call('/api/login', J('POST', { email: 'test@example.com', password: 'ResetPass#4321yy' })); assert.equal((await call('/api/account/delete', J('POST', { password: 'nope-nope-nope' }))).s, 401); assert.equal((await call('/api/account/delete', J('POST', { password: 'ResetPass#4321yy' }))).s, 200); for (const tb of TABLES) assert.equal(await count(tb), 0, tb); });
  await t('accounts unused for two years are removed with their data', async () => {
    jar = ''; await signUp('old@example.com'); await call('/api/data', J('PUT', { data: '{"sems":{}}' }));
    const now = Date.now, jump = async days => { Date.now = () => now() + days * 864e5; try { await db.get('select 1'); } finally { Date.now = now; } };
    await jump(729); assert.equal(await count('users'), 1); assert.equal(await count('sessions'), 0); await jump(731); for (const tb of TABLES) assert.equal(await count(tb), 0, tb);
  });
  console.log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`); srv.close(); db.close(); for (const x of ['', '-wal', '-shm']) try { fs.unlinkSync(process.env.DB_PATH + x); } catch {} process.exit(process.exitCode || 0);
});
