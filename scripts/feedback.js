// Usage: npm run feedback   (prints stored feedback, newest first)
// Reads the database on this machine, or Turso when TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set.
const db = require('../lib/db');
(async () => { for (const r of await db.all('select * from feedback order by created desc'))
  console.log(`${new Date(r.created).toISOString()} | ${r.rating ? `${r.rating}/5 | ${r.role} | ` : ''}${r.name} <${r.email}>\n  ${r.message}\n`); })();
