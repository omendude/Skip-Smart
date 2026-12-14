const fs = require('fs'), path = require('path'), cfg = require('./config');
function open() {
const Database = require('better-sqlite3');
fs.mkdirSync(path.dirname(cfg.dbPath), { recursive: true });
const db = new Database(cfg.dbPath);
db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');
db.exec(`
create table if not exists users(id integer primary key, email text unique not null, name text, pass text not null,
  created integer not null, last_login integer, failed integer not null default 0, locked_until integer not null default 0,
  consent_version text, consent_at integer);
create table if not exists sessions(hash text primary key, user_id integer not null references users(id) on delete cascade, created integer not null, expires integer not null);
create index if not exists sessions_user on sessions(user_id);
create table if not exists app_data(user_id integer primary key references users(id) on delete cascade, json text not null, updated integer not null);
create table if not exists resets(hash text primary key, user_id integer not null references users(id) on delete cascade, expires integer not null);
create table if not exists feedback(id integer primary key, user_id integer references users(id) on delete cascade, name text not null, email text not null, role text not null, rating integer not null, message text not null, created integer not null);
`);
// Data minimisation: purge expired sessions/resets, feedback > 24 months, accounts inactive > 24 months.
function purge() {
  const n = Date.now(), y2 = n - 730 * 864e5;
  db.prepare('delete from sessions where expires < ?').run(n);
  db.prepare('delete from resets where expires < ?').run(n);
  db.prepare('delete from feedback where created < ?').run(y2);
  db.prepare('delete from users where coalesce(last_login, created) < ?').run(y2);
}
purge(); setInterval(purge, 36e5).unref();
return db;
}
module.exports = cfg.accounts ? open() : null; // null = this host has no database (see config.js)
