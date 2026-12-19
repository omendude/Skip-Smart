const fs = require('fs'), path = require('path'), crypto = require('crypto');
const express = require('express'), helmet = require('helmet'), rateLimit = require('express-rate-limit'), compression = require('compression'), multer = require('multer');
const cfg = require('./lib/config'), db = require('./lib/db'), auth = require('./lib/auth'), mail = require('./lib/mail'), legal = require('./lib/legal'), authpages = require('./lib/authpages'), academic = require('./lib/academic');

const app = express();
app.disable('x-powered-by'); app.set('trust proxy', 1);

/* ---------- Page shell: original index.html is served as-is; we only append links/scripts ---------- */
const PUB = path.join(__dirname, 'public');
const raw = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
const pick = (re) => { const m = raw.match(re); if (!m) throw new Error('index.html structure changed: ' + re); return m[0]; };
const style = pick(/<style>[\s\S]*?<\/style>/), fonts = pick(/<link href="https:\/\/fonts\.googleapis[^>]*>/);
const headerHtml = pick(/<header class="site">[\s\S]*?<\/header>/), footerOrig = pick(/<footer class="site">[\s\S]*?<\/footer>/);
const links = ['privacy', 'terms', 'cookies', 'disclaimer'].map(p => `<a href="/${p}">${p[0].toUpperCase() + p.slice(1)}</a>`).join('');
if (!footerOrig.includes('</nav></footer>')) throw new Error('footer changed');
const footer = footerOrig.replace('</nav></footer>', `${links}</nav><p>© ${new Date().getFullYear()} ${cfg.operator}. All rights reserved.</p></footer>`);
// Content-hashed asset URLs so css/js can be cached long-term (a new deploy changes the ?v=).
const ver = {};
for (const d of ['css', 'js', 'icons']) for (const f of fs.readdirSync(path.join(PUB, d))) ver[`/${d}/${f}`] = crypto.createHash('sha1').update(fs.readFileSync(path.join(PUB, d, f))).digest('hex').slice(0, 10);
const v = p => `${p}?v=${ver[p]}`;
// Load Google Fonts without blocking first paint (text shows in the fallback font, then swaps).
const asyncFonts = fonts.replace('rel="stylesheet"', `rel="stylesheet" media="print" onload="this.media='all'"`) + `<noscript>${fonts}</noscript>`;
const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26"><rect width="26" height="26" rx="6" fill="#0b5d4b"/><rect x="3" y="10" width="20" height="6" rx="3" fill="#fff" opacity=".35"/><rect x="3" y="10" width="13" height="6" rx="3" fill="#fff"/><rect x="18" y="6" width="2.2" height="14" rx="1.1" fill="#fff"/></svg>';
const icon = '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest">' + `<link rel="apple-touch-icon" href="${v('/icons/apple-touch-icon.png')}"><meta name="apple-mobile-web-app-title" content="Skip Smart">` + (cfg.accounts ? '' : '<meta name="ss-accounts" content="off">');
// The app's tab bar: bottom of the screen on phones, inside the header on wider screens (public/css/app.css, public/js/app.js).
const svg = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const appNav = `<nav id="appnav" aria-label="App">${[
  ['today', 'Today', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'],
  ['subjects', 'Subjects', '<path d="M4 6h8M4 12h12M4 18h5M19 3v18"/>'],
  ['calendar', 'Schedule', '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
  ['planner', 'Plan', '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 7.5h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>'],
  ['settings', 'Settings', '<path d="M4 8h8M18 8h2M4 16h2M12 16h8"/><circle cx="15" cy="8" r="3"/><circle cx="9" cy="16" r="3"/>'],
].map(([h, t, d]) => `<a href="#${h}">${svg(d)}<span>${t}</span></a>`).join('')}</nav>`;
const indexHtml = raw.replace(footerOrig, footer).replace(headerHtml, headerHtml.replace('</header>', appNav + '</header>')).replace(fonts, asyncFonts).replace('</head>', `${icon}<link rel="stylesheet" href="${v('/css/extras.css')}"><link rel="stylesheet" href="${v('/css/academic.css')}"><link rel="stylesheet" href="${v('/css/app.css')}"></head>`).replace('</body>', `<script src="${v('/js/app.js')}"></script><script src="${v('/js/site-extras.js')}" defer></script><script src="${v('/js/academic.js')}" defer></script></body>`);
const fixHash = s => s.replace(/href="#(\w+)"/g, 'href="/#$1"');
const layout = (title, body, { noindex = false, desc = '' } = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${title} – ${cfg.site}</title><meta name="description" content="${desc || title}">${noindex ? '<meta name="robots" content="noindex">' : ''}<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${asyncFonts}${icon}<meta name="theme-color" content="#f5f2ea">${style}<link rel="stylesheet" href="${v('/css/extras.css')}"></head><body><a class="skip" href="#main">Skip to main content</a>${fixHash(headerHtml)}<main id="main"><div class="page">${body.replace('src="/js/auth-pages.js"', `src="${v('/js/auth-pages.js')}"`)}</div></main>${fixHash(footer)}<script src="${v('/js/shell.js')}"></script></body></html>`;
const errPage = (code, msg) => layout(code + ' ' + msg, `<section><h1>${code}</h1><p>${msg}</p><p><a class="btn" href="/">Back to Skip Smart</a></p></section>`, { noindex: true });

/* ---------- Security middleware ---------- */
app.use(helmet({
  contentSecurityPolicy: { useDefaults: false, directives: {
    defaultSrc: ["'self'"],
    // The app's existing markup uses inline scripts/handlers, so 'unsafe-inline' is needed for scripts.
    scriptSrc: ["'self'", "'unsafe-inline'"], scriptSrcAttr: ["'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ['https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
    ...(cfg.prod ? { upgradeInsecureRequests: [] } : {}) } },
  crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: cfg.prod ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use((_q, res, next) => { res.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=(), payment=()'); next(); });
app.use(compression());
app.use((req, res, next) => { const t = Date.now(); res.on('finish', () => console.log(`${req.method} ${req.path.slice(0, 80)} ${res.statusCode} ${Date.now() - t}ms`)); next(); });
if (cfg.prod) app.use((req, res, next) => req.secure ? next() : res.redirect(308, cfg.url + req.originalUrl));
// Static files don't count: a whole college can share one IP address, and each new visitor's offline cache fetches all of them.
const uncounted = new Set([...Object.keys(ver), '/favicon.svg', '/favicon.ico', '/manifest.webmanifest', '/sw.js', '/offline']);
app.use(rateLimit({ windowMs: 15 * 60e3, limit: 600, standardHeaders: true, legacyHeaders: false, skip: req => req.method === 'GET' && uncounted.has(req.path) }));

// CSRF defence: SameSite cookies + same-origin check on every state-changing request.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const o = req.get('origin');
  if (o) { try { if (new URL(o).host !== req.get('host')) throw 0; } catch { return res.status(403).json({ error: 'Cross-site request blocked.' }); } }
  else if (!['same-origin', 'none', undefined].includes(req.get('sec-fetch-site'))) return res.status(403).json({ error: 'Cross-site request blocked.' });
  next();
});
const json = [express.json({ limit: '512kb' }), (req, res, next) => req.is('json') ? (req.body = req.body || {}, next()) : res.status(415).json({ error: 'JSON required.' })];
const authLimit = rateLimit({ windowMs: 15 * 60e3, limit: +process.env.AUTH_LIMIT || 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });

/* ---------- Validation helpers ---------- */
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const normEmail = s => clean(s, 254).toLowerCase();
const okEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s);
const weak = new Set(['password', 'password1', 'password123', '1234567890', '12345678910', 'qwertyuiop', 'iloveyou123', 'letmein1234', 'admin12345']);
const pwError = (p, email) => typeof p !== 'string' || p.length < 10 ? 'Password must be at least 10 characters.' : p.length > 128 ? 'Password is too long (max 128).' : (weak.has(p.toLowerCase()) || p.toLowerCase() === email) ? 'That password is too easy to guess.' : null;
const DUMMY = cfg.accounts && auth.hash('dummy-password-for-timing');

/* ---------- Account API ---------- */
// Every route that needs an account goes on this router, so a host without a database has none of them.
const account = express.Router(); if (cfg.accounts) app.use(account);
app.get('/api/me', auth.loadUser, (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ user: req.user && { email: req.user.email, name: req.user.name } }); });

// Sign-up has two steps. The details wait in "signups" until the emailed code is entered, so every account has a confirmed email address.
// A code only works with the token of the browser that started that sign-up. Otherwise someone could sign up with your email and
// their password, and you would open the account for them by entering the code.
const CODE = { minutes: 10, tries: 5, perHour: 5, wait: 60e3 };
const codeLimit = rateLimit({ windowMs: 15 * 60e3, limit: 100, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
const newCode = () => String(crypto.randomInt(1e6)).padStart(6, '0');
const codeHash = (code, token) => auth.sha(code + '.' + token);
const taken = res => res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });
const codesSent = async email => (await db.get('select coalesce(sum(sends),0) n from signups where email=? and created>?', email, Date.now() - 36e5)).n;
const tooMany = res => res.status(429).json({ error: 'Too many codes were sent to this address. Try again in an hour.' });
const notSent = res => res.status(502).json({ error: 'We couldn’t send the email. Check the address, or try again later.' });
const sendCode = (email, code) => mail(email, `${code} is your Skip Smart code`, `Your Skip Smart code is ${code}\n\nEnter it on the sign-up page to create your account. It works for ${CODE.minutes} minutes.\n\nIf you did not ask for this, ignore this email. No account is created without the code.`);
const shown = code => cfg.dev ? { devCode: code } : {};

account.post('/api/register', authLimit, json, async (req, res) => {
  if (!cfg.canMail) return res.status(503).json({ error: 'New accounts aren’t open on this site yet.' });
  const email = normEmail(req.body.email), name = clean(req.body.name, 60), pw = req.body.password;
  if (!okEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const pe = pwError(pw, email); if (pe) return res.status(400).json({ error: pe });
  if (req.body.agree !== true) return res.status(400).json({ error: 'You must confirm you are 18+ and accept the Terms and Privacy Policy.' });
  if (await db.get('select 1 from users where email=?', email)) return taken(res);
  if (await codesSent(email) >= CODE.perHour) return tooMany(res);
  const now = Date.now(), token = crypto.randomBytes(32).toString('base64url'), code = newCode();
  await db.run('insert into signups(id,email,name,pass,code,sent,created,expires,consent_version,consent_at) values(?,?,?,?,?,?,?,?,?,?)', auth.sha(token), email, name, await auth.hash(pw), codeHash(code, token), now, now, now + CODE.minutes * 60e3, cfg.policyVersion, now);
  if (!await sendCode(email, code)) { await db.run('delete from signups where id=?', auth.sha(token)); return notSent(res); }
  res.status(202).json({ token, email, ...shown(code) });
});

account.post('/api/register/resend', authLimit, json, async (req, res) => {
  const token = String(req.body.token || ''), now = Date.now(), s = await db.get('select email, sent from signups where id=? and created>?', auth.sha(token), now - 36e5);
  if (!s) return res.status(400).json({ error: 'This sign-up has expired. Please fill in the form again.', restart: true });
  if (now - s.sent < CODE.wait) return res.status(429).json({ error: 'Please wait a minute before asking for another code.' });
  if (await codesSent(s.email) >= CODE.perHour) return tooMany(res);
  const code = newCode(); await db.run('update signups set code=?, tries=0, sends=sends+1, sent=?, expires=? where id=?', codeHash(code, token), now, now + CODE.minutes * 60e3, auth.sha(token));
  if (!await sendCode(s.email, code)) return notSent(res);
  res.json({ ok: true, ...shown(code) });
});

account.post('/api/register/verify', codeLimit, json, async (req, res) => {
  const token = String(req.body.token || ''), code = String(req.body.code ?? '').replace(/\D/g, ''), now = Date.now();
  if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6 digits from the email.' });
  // Uses up a try and reads the row in one step, so guesses sent at the same moment can't share a try.
  const s = await db.get('update signups set tries=tries+1 where id=? and tries<? and expires>? returning *', auth.sha(token), CODE.tries, now);
  if (!s) return res.status(400).json({ error: 'This code no longer works. Ask for a new one.' });
  if (s.code !== codeHash(code, token)) { const left = CODE.tries - s.tries; return res.status(400).json({ error: left ? `That code isn’t right. You have ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right. Ask for a new one.' }); }
  let id;
  try { ({ id } = await db.run('insert into users(email,name,pass,created,last_login,consent_version,consent_at) values(?,?,?,?,?,?,?)', s.email, s.name, s.pass, now, now, s.consent_version, s.consent_at)); }
  catch (e) { if (/UNIQUE constraint/i.test(e.message)) return taken(res); throw e; } // the same email was confirmed somewhere else first
  await db.run('delete from signups where email=?', s.email);
  await auth.startSession(res, id); res.status(201).json({ user: { email: s.email, name: s.name } });
});

account.post('/api/login', authLimit, json, async (req, res) => {
  const email = normEmail(req.body.email), pw = typeof req.body.password === 'string' ? req.body.password.slice(0, 200) : '';
  const u = await db.get('select * from users where email=?', email), generic = { error: 'Incorrect email or password.' };
  if (!u) { await auth.verify(pw, await DUMMY); return res.status(401).json(generic); }
  if (u.locked_until > Date.now()) return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  if (!(await auth.verify(pw, u.pass))) {
    // Counted inside the database, so guesses sent at the same moment are all counted.
    await db.run('update users set locked_until = case when failed >= 4 then ? else locked_until end, failed = case when failed >= 4 then 0 else failed + 1 end where id=?', Date.now() + 15 * 60e3, u.id);
    return res.status(401).json(generic);
  }
  await db.run('update users set failed=0, locked_until=0, last_login=? where id=?', Date.now(), u.id);
  await auth.startSession(res, u.id); res.json({ user: { email: u.email, name: u.name } });
});

account.post('/api/logout', async (req, res) => { await auth.endSession(req, res); res.json({ ok: true }); });

account.post('/api/password', auth.need, json, async (req, res) => {
  const u = await db.get('select * from users where id=?', req.user.id), pe = pwError(req.body.next, u.email);
  if (!(await auth.verify(String(req.body.current || ''), u.pass))) return res.status(401).json({ error: 'Current password is incorrect.' });
  if (pe) return res.status(400).json({ error: pe });
  await db.batch([['update users set pass=? where id=?', [await auth.hash(req.body.next), u.id]], ['delete from sessions where user_id=?', [u.id]]]);
  await auth.startSession(res, u.id); res.json({ ok: true });
});

account.post('/api/forgot', authLimit, json, async (req, res) => {
  if (!cfg.canMail) return res.status(503).json({ error: 'Password reset by email isn’t set up on this site yet.' }); // never promise an email that can't be sent
  const email = normEmail(req.body.email), u = okEmail(email) && await db.get('select id,email from users where email=?', email), out = { ok: true };
  if (u) {
    const t = crypto.randomBytes(32).toString('base64url');
    await db.batch([['delete from resets where user_id=?', [u.id]], ['insert into resets(hash,user_id,expires) values(?,?,?)', [auth.sha(t), u.id, Date.now() + 36e5]]]);
    const link = `${cfg.url}/#reset=${t}`;
    // Sent before replying: a serverless host can pause the program as soon as the reply is out.
    await mail(u.email, 'Reset your Skip Smart password', `Open this link within 1 hour to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.`);
    if (cfg.dev) out.devLink = link;
  }
  res.json(out); // same response whether or not the account exists
});

account.post('/api/reset', authLimit, json, async (req, res) => {
  const r = await db.get('select r.user_id, u.email from resets r join users u on u.id=r.user_id where r.hash=? and r.expires>?', auth.sha(String(req.body.token || '')), Date.now());
  if (!r) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  const pe = pwError(req.body.password, r.email); if (pe) return res.status(400).json({ error: pe });
  await db.batch([['update users set pass=?, failed=0, locked_until=0 where id=?', [await auth.hash(req.body.password), r.user_id]], ['delete from resets where user_id=?', [r.user_id]], ['delete from sessions where user_id=?', [r.user_id]]]);
  res.json({ ok: true });
});

account.post('/api/account/delete', auth.need, authLimit, json, async (req, res) => {
  const u = await db.get('select * from users where id=?', req.user.id);
  if (!(await auth.verify(String(req.body.password || ''), u.pass))) return res.status(401).json({ error: 'Password is incorrect.' });
  await db.removeUser(u.id); // and their sessions, data, resets and feedback
  await auth.endSession(req, res); res.json({ ok: true });
});

account.get('/api/export', auth.need, async (req, res) => {
  const [u, d, fb] = await Promise.all([
    db.get('select email,name,created,last_login,consent_version,consent_at from users where id=?', req.user.id),
    db.get('select json,updated from app_data where user_id=?', req.user.id),
    db.all('select name,email,role,rating,message,created from feedback where user_id=?', req.user.id),
  ]);
  res.set({ 'Content-Disposition': 'attachment; filename="skip-smart-my-data.json"', 'Cache-Control': 'no-store' });
  res.json({ exportedAt: new Date().toISOString(), account: u, attendanceData: d ? JSON.parse(d.json) : null, feedback: fb.map(({ role, rating, ...f }) => rating ? { ...f, role, rating } : f) });
});

/* ---------- Synced attendance data ---------- */
account.get('/api/data', auth.need, async (req, res) => { res.set('Cache-Control', 'no-store'); const d = await db.get('select json,updated from app_data where user_id=?', req.user.id); res.json(d ? { data: d.json, updatedAt: d.updated } : { data: null, updatedAt: null }); });
account.put('/api/data', auth.need, json, async (req, res) => {
  let o; try { o = JSON.parse(req.body.data); } catch { return res.status(400).json({ error: 'Invalid data.' }); }
  if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.sems !== 'object') return res.status(400).json({ error: 'Invalid data.' });
  const now = Date.now(); await db.run('insert into app_data(user_id,json,updated) values(?,?,?) on conflict(user_id) do update set json=excluded.json, updated=excluded.updated', req.user.id, JSON.stringify(o), now);
  res.json({ ok: true, updatedAt: now });
});
account.delete('/api/data', auth.need, async (req, res) => { await db.run('delete from app_data where user_id=?', req.user.id); res.json({ ok: true }); });

/* ---------- Academic data upload (Rules → Your academic data) ---------- */
// Excel files are unpacked here; photos/PDFs are read by Claude only when ANTHROPIC_API_KEY is set. Nothing is stored.
const acLimit = rateLimit({ windowMs: 60 * 60e3, limit: +process.env.ACADEMIC_LIMIT || 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please try again in an hour.' } });
const acUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4, fieldSize: 200 } }).single('file');
app.get('/api/academic/status', (_q, res) => res.set('Cache-Control', 'no-store').json({ ai: academic.aiEnabled() }));
app.post('/api/academic/read', acLimit, (req, res, next) => req.is('multipart/form-data') ? acUpload(req, res, next) : json[0](req, res, err => err ? next(err) : json[1](req, res, next)), async (req, res, next) => {
  try { res.set('Cache-Control', 'no-store').json(await academic.read({ kind: req.body.kind, today: req.body.today, file: req.file, text: req.body.text })); }
  catch (e) { if (e.expose) return res.status(e.status).json({ error: e.message }); next(e); }
});

/* ---------- Feedback form (the existing form posts to /process.php) ---------- */
const fbLimit = rateLimit({ windowMs: 60 * 60e3, limit: 8, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many submissions. Please try later.' } });
app.post('/process.php', fbLimit, multer({ limits: { fields: 10, fileSize: 0, files: 0, fieldSize: 2000 } }).none(), auth.loadUser, async (req, res) => {
  const b = req.body || {}, name = clean(b.fullname, 80), email = normEmail(b.email), message = clean(b.message, 300);
  if (name.length < 2 || !okEmail(email) || message.length < 10) return res.status(400).json({ error: 'Please check the form fields.' });
  if (!db) return res.status(503).json({ error: 'Feedback isn’t being collected on this site yet.' });
  // The form used to ask for a role and rating; those columns stay for older feedback and are blank on new rows.
  await db.run("insert into feedback(user_id,name,email,role,rating,message,created) values(?,?,?,'',0,?,?)", req.user ? req.user.id : null, name, email, message, Date.now());
  res.json({ ok: true });
});

/* ---------- Pages & static files ---------- */
const page = (p, title, fn, desc) => { const html = layout(title, fn(), { desc }); app.get(p, (_q, res) => res.set('Cache-Control', 'public, max-age=300').type('html').send(html)); };
page('/privacy', 'Privacy Policy', legal.privacy, 'How Skip Smart collects, uses and protects your data.');
page('/terms', 'Terms of Use', legal.terms, 'Terms of use for Skip Smart.');
page('/cookies', 'Cookie Policy', legal.cookies, 'Cookies and local storage used by Skip Smart.');
page('/disclaimer', 'Disclaimer', legal.disclaimer, 'Important notes about Skip Smart results.');
for (const [p, t, fn, desc] of [['/login', 'Sign in', authpages.login, 'Sign in to Skip Smart to sync your attendance data across devices.'], ['/register', 'Create account', authpages.register, 'Create a free Skip Smart account to save and sync your attendance across devices.']]) {
  const html = layout(t, fn(), { desc });
  account.get(p, auth.loadUser, (req, res) => req.user ? res.redirect('/#app') : res.set('Cache-Control', 'no-store').type('html').send(html));
}
app.get(['/', '/index.html'], (_q, res) => res.set('Cache-Control', 'no-cache').type('html').send(indexHtml));
/* ---------- Installable app: manifest, offline page, service worker ---------- */
const manifest = {
  id: '/', name: 'Skip Smart', short_name: 'Skip Smart', lang: 'en', description: 'Mark your classes, see your attendance and know if you can skip.',
  start_url: '/#today', scope: '/', display: 'standalone', background_color: '#f5f2ea', theme_color: '#f5f2ea', categories: ['education', 'productivity'],
  icons: [['icon-192.png', '192x192', 'any'], ['icon-512.png', '512x512', 'any'], ['maskable-512.png', '512x512', 'maskable']].map(([f, sizes, purpose]) => ({ src: v('/icons/' + f), sizes, type: 'image/png', purpose })),
  shortcuts: [['Mark today’s classes', 'Today', '/#today'], ['Quick calculator', 'Calculator', '/#calculator'], ['Calendar', 'Calendar', '/#calendar']].map(([name, short_name, url]) => ({ name, short_name, url, icons: [{ src: v('/icons/icon-192.png'), sizes: '192x192', type: 'image/png' }] })),
};
app.get('/manifest.webmanifest', (_q, res) => res.set('Cache-Control', 'no-cache').type('application/manifest+json').send(JSON.stringify(manifest)));
const offlineHtml = layout('You’re offline', '<section><h1>You’re offline</h1><p>This page needs a connection. Your attendance still works: changes are saved on this device.</p><p><a class="btn" href="/#today">Open my attendance</a></p></section>', { noindex: true });
app.get('/offline', (_q, res) => res.set('Cache-Control', 'no-cache').type('html').send(offlineHtml));
const shell = ['/', '/offline', '/privacy', '/terms', '/cookies', '/disclaimer', '/manifest.webmanifest', '/favicon.svg', ...Object.keys(ver).filter(f => f !== '/js/auth-pages.js').map(v)];
const swSrc = fs.readFileSync(path.join(__dirname, 'lib', 'sw.template.js'), 'utf8');
const swVersion = crypto.createHash('sha1').update([swSrc, indexHtml, offlineHtml, cfg.policyVersion, JSON.stringify(manifest), ...shell].join('\n')).digest('hex').slice(0, 10);
const sw = swSrc.replace("ss-shell-__VERSION__'", `ss-shell-${swVersion}'`).replace('ASSETS = __ASSETS__', 'ASSETS = ' + JSON.stringify(shell));
app.get('/sw.js', (_q, res) => res.set('Cache-Control', 'no-cache').type('text/javascript').send(sw));
app.get('/healthz', async (_q, res) => { if (db) await db.get('select 1'); res.json({ ok: true }); });
app.get('/robots.txt', (_q, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${cfg.url}/sitemap.xml\n`));
app.get('/sitemap.xml', (_q, res) => res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...(cfg.accounts ? ['/login', '/register'] : []), '/privacy', '/terms', '/cookies', '/disclaimer'].map(p => `<url><loc>${cfg.url}${p}</loc></url>`).join('')}</urlset>`));
app.get('/.well-known/security.txt', (_q, res) => res.type('text').send(`Contact: mailto:${cfg.email}\nExpires: ${new Date(Date.now() + 365 * 864e5).toISOString()}\nPreferred-Languages: en\nCanonical: ${cfg.url}/.well-known/security.txt\n`));
app.get(['/favicon.svg', '/favicon.ico'], (_q, res) => res.set('Cache-Control', 'public, max-age=604800').type('image/svg+xml').send(FAVICON));
for (const d of ['css', 'js', 'icons']) {
  const opts = { dotfiles: 'ignore', index: false, redirect: false };
  const longCache = express.static(path.join(PUB, d), { ...opts, maxAge: '1y', immutable: true }), shortCache = express.static(path.join(PUB, d), { ...opts, maxAge: '1h' });
  app.use('/' + d, (req, res, next) => (req.query.v && ver[`/${d}${req.path}`] === req.query.v ? longCache : shortCache)(req, res, next));
}
app.use((req, res) => res.status(404).type(req.path.startsWith('/api/') ? 'json' : 'html').send(req.path.startsWith('/api/') ? { error: 'Not found' } : errPage(404, 'Page not found')));
app.use((err, req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data too large.' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That file is too large (max 10 MB).' });
  if (err.type === 'entity.parse.failed' || err.name === 'MulterError') return res.status(400).json({ error: 'Bad request.' });
  console.error(err); res.status(500).type(req.path.startsWith('/api/') || req.path === '/process.php' ? 'json' : 'html').send(req.path.startsWith('/api/') || req.path === '/process.php' ? { error: 'Server error.' } : errPage(500, 'Something went wrong'));
});

if (require.main === module) {
  if (/\[/.test(cfg.operator + cfg.email)) console.warn('WARNING: set OPERATOR_NAME and CONTACT_EMAIL (and GRIEVANCE_OFFICER) so the legal pages show real details.');
  if (!cfg.canMail) console.warn('WARNING: no email settings (GMAIL_USER and GMAIL_APP_PASSWORD, or SMTP_URL), so nobody can create an account or reset a password.');
  if (!academic.aiEnabled()) console.log('Note: ANTHROPIC_API_KEY not set, so timetable/calendar photos and PDFs cannot be read (Excel, CSV and .ics uploads still work).');
  app.listen(cfg.port, () => console.log(`Skip Smart running on ${cfg.url}`));
}
module.exports = app;
