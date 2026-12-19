const crypto = require('crypto'), db = require('./db'), cfg = require('./config');
const N = 32768;
const scrypt = (pw, salt, n) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: n, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => e ? rej(e) : res(k)));
async function hash(pw) { const s = crypto.randomBytes(16), k = await scrypt(pw, s, N); return `scrypt$${N}$${s.toString('base64')}$${k.toString('base64')}`; }
async function verify(pw, stored) {
  const [a, n, s, h] = String(stored).split('$'); if (a !== 'scrypt') return false;
  const k = await scrypt(pw, Buffer.from(s, 'base64'), +n), x = Buffer.from(h, 'base64');
  return k.length === x.length && crypto.timingSafeEqual(k, x);
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const COOKIE = cfg.prod ? '__Host-ss_sid' : 'ss_sid';
function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function setCookie(res, v, maxAge) { res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(v)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.prod ? '; Secure' : ''}`); }
async function startSession(res, userId) {
  const t = crypto.randomBytes(32).toString('base64url'), now = Date.now(), exp = now + cfg.sessionDays * 864e5;
  await db.run('insert into sessions(hash,user_id,created,expires) values(?,?,?,?)', sha(t), userId, now, exp);
  setCookie(res, t, cfg.sessionDays * 86400);
}
async function endSession(req, res) { const t = cookies(req)[COOKIE]; if (t) await db.run('delete from sessions where hash=?', sha(t)); setCookie(res, '', 0); }
// Used only on routes that care who is signed in, so the app's own pages never wait for the database.
async function loadUser(req, _res, next) {
  req.user = null; const t = cookies(req)[COOKIE];
  if (db && t) req.user = await db.get('select u.id,u.email,u.name from sessions s join users u on u.id=s.user_id where s.hash=? and s.expires>?', sha(t), Date.now());
  next();
}
const need = [loadUser, (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in.' })];
module.exports = { hash, verify, sha, startSession, endSession, loadUser, need, cookies };
