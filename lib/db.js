// Storage for accounts, sync and feedback: Turso (hosted SQLite) when TURSO_DATABASE_URL is set, else a SQLite file on this machine.
const fs = require('fs'), path = require('path'), cfg = require('./config');
const SCHEMA = [
  `create table if not exists users(id integer primary key, email text unique not null, name text, pass text not null,
    created integer not null, last_login integer, failed integer not null default 0, locked_until integer not null default 0,
    consent_version text, consent_at integer)`,
  'create table if not exists sessions(hash text primary key, user_id integer not null references users(id) on delete cascade, created integer not null, expires integer not null)',
  'create index if not exists sessions_user on sessions(user_id)',
  'create table if not exists app_data(user_id integer primary key references users(id) on delete cascade, json text not null, updated integer not null)',
  'create table if not exists resets(hash text primary key, user_id integer not null references users(id) on delete cascade, expires integer not null)',
  // Sign-ups waiting for the emailed code. They become a row in "users" only when the code is entered.
  `create table if not exists signups(id text primary key, email text not null, name text, pass text not null, code text not null, tries integer not null default 0,
    sends integer not null default 1, sent integer not null, created integer not null, expires integer not null, consent_version text, consent_at integer)`,
  'create index if not exists signups_email on signups(email)',
  'create table if not exists feedback(id integer primary key, user_id integer references users(id) on delete cascade, name text not null, email text not null, role text not null, rating integer not null, message text not null, created integer not null)',
];
// "on delete cascade" only works while foreign keys are on, which is a per-connection setting, and Turso's HTTP API
// uses a new connection for each call. So everything a user owns is deleted by name, in the same transaction as the user.
const wipeUsers = (where, ...args) => [...['sessions', 'app_data', 'resets', 'feedback'].map(t => [`delete from ${t} where user_id in (select id from users where ${where})`, args]), [`delete from users where ${where}`, args]];
// Data minimisation: expired sessions/resets, unfinished sign-ups > 1 hour, feedback > 24 months, accounts inactive > 24 months.
function purge() {
  const n = Date.now(), y2 = n - 730 * 864e5;
  return [['delete from sessions where expires < ?', [n]], ['delete from resets where expires < ?', [n]], ['delete from signups where created < ?', [n - 36e5]], ['delete from feedback where created < ?', [y2]], ...wipeUsers('coalesce(last_login, created) < ?', y2)];
}
function connect() {
  if (cfg.turso) return require('@libsql/client/http').createClient({ url: cfg.turso, authToken: cfg.tursoToken, fetch: r => fetch(r, { signal: AbortSignal.timeout(10e3) }) });
  fs.mkdirSync(path.dirname(cfg.dbPath), { recursive: true });
  return require('@libsql/client').createClient({ url: 'file:' + encodeURI(path.resolve(cfg.dbPath).replace(/\\/g, '/')).replace(/[#?]/g, encodeURIComponent), timeout: 5000 });
}
function open() {
  const client = connect(); let ready = null, purged = 0;
  const setUp = async () => { if (!cfg.turso) await client.execute('pragma journal_mode = WAL'); await client.batch(SCHEMA, 'write'); };
  // Runs before every query. A failed set-up is tried again on the next request instead of breaking the server for good.
  // The clean-up runs here, at most once an hour, because a timer does not fire on a host that sleeps between requests.
  async function prepare() {
    await (ready ??= setUp().catch(e => { ready = null; throw e; }));
    if (Date.now() - purged < 36e5) return;
    purged = Date.now(); await client.batch(purge(), 'write').catch(e => console.error('clean-up failed:', e.message));
  }
  const exec = async (sql, args) => { await prepare(); return client.execute({ sql, args }); };
  const batch = async list => { await prepare(); return client.batch(list, 'write'); }; // all of it happens, or none
  return {
    get: async (sql, ...args) => { const r = (await exec(sql, args)).rows[0]; return r ? { ...r } : null; },
    all: async (sql, ...args) => (await exec(sql, args)).rows.map(r => ({ ...r })),
    run: async (sql, ...args) => { const r = await exec(sql, args); return { id: Number(r.lastInsertRowid), changes: r.rowsAffected }; },
    batch, removeUser: id => batch(wipeUsers('id = ?', id)), close: () => client.close(),
  };
}
module.exports = cfg.accounts ? open() : null; // null = this host has nowhere to keep accounts (see config.js)
