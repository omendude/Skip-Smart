// Usage: npm run feedback   (prints stored feedback, newest first)
const db = require('../lib/db');
for (const r of db.prepare('select * from feedback order by created desc').all())
  console.log(`${new Date(r.created).toISOString()} | ${r.rating ? `${r.rating}/5 | ${r.role} | ` : ''}${r.name} <${r.email}>\n  ${r.message}\n`);
