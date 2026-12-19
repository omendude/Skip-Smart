// A stand-in for Turso: the part of its HTTP protocol (Hrana 2) that @libsql/client uses, over an in-memory database.
// Foreign keys are off on purpose: the app must delete a user's data without relying on "on delete cascade".
const http = require('http'), Database = require('libsql');
const TOKEN = 'test-token';
const enc = v => v === null ? { type: 'null' } : typeof v === 'string' ? { type: 'text', value: v } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
const dec = v => v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value;
module.exports = () => {
  const db = new Database(':memory:'); db.exec('pragma foreign_keys = off'); let down = false;
  const run = (s, sqls) => {
    const st = db.prepare(s.sql ?? sqls[s.sql_id]), args = (s.args || []).map(dec), cols = st.reader ? st.columns().map(c => c.name) : [];
    if (st.reader) return { cols: cols.map(name => ({ name, decltype: null })), rows: st.raw().all(args).map(r => r.map(enc)), affected_row_count: 0, last_insert_rowid: null };
    const r = st.run(args); return { cols: [], rows: [], affected_row_count: r.changes, last_insert_rowid: String(r.lastInsertRowid) };
  };
  const err = e => ({ message: 'SQLite error: ' + e.message, code: e.code || 'SQLITE_ERROR' });
  const holds = (c, res, errs) => !c || (c.type === 'ok' ? !!res[c.step] : c.type === 'error' ? !!errs[c.step] : c.type === 'not' ? !holds(c.cond, res, errs) : c.type === 'and' ? c.conds.every(x => holds(x, res, errs)) : c.conds.some(x => holds(x, res, errs)));
  const srv = http.createServer((req, res) => {
    const reply = (code, o) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
    if (down) return req.socket.destroy();
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return reply(401, { message: 'Unauthorized' });
    if (req.url !== '/v2/pipeline') return reply(404, {});
    let body = ''; req.on('data', d => { body += d; }).on('end', () => {
      const sqls = {};
      reply(200, { baton: null, base_url: null, results: JSON.parse(body).requests.map(q => {
        const ok = (extra = {}) => ({ type: 'ok', response: { type: q.type, ...extra } });
        if (q.type === 'store_sql') sqls[q.sql_id] = q.sql;
        if (q.type === 'execute') { try { return ok({ result: run(q.stmt, sqls) }); } catch (e) { return { type: 'error', error: err(e) }; } }
        if (q.type === 'batch') {
          const step_results = [], step_errors = [];
          q.batch.steps.forEach((s, i) => { step_results[i] = step_errors[i] = null; if (!holds(s.condition, step_results, step_errors)) return; try { step_results[i] = run(s.stmt, sqls); } catch (e) { step_errors[i] = err(e); } });
          return ok({ result: { step_results, step_errors } });
        }
        return ok();
      }) });
    });
  }).listen(0);
  return { env: { TURSO_DATABASE_URL: 'http://127.0.0.1:' + srv.address().port, TURSO_AUTH_TOKEN: TOKEN }, count: t => db.prepare(`select count(*) c from ${t}`).get().c, setDown: v => { down = v; } };
};
