// All settings come from environment variables (see .env.example).
const path = require('path'), e = process.env;
// Email: either SMTP_URL (any provider) or a Gmail address and its app password. Google shows app passwords with spaces; they aren't part of it.
const gmail = e.GMAIL_USER && e.GMAIL_APP_PASSWORD ? e.GMAIL_USER.trim() : '';
const smtp = e.SMTP_URL || (gmail && `smtps://${encodeURIComponent(gmail)}:${encodeURIComponent(e.GMAIL_APP_PASSWORD.replace(/\s/g, ''))}@smtp.gmail.com:465`);
const dev = !smtp && e.NODE_ENV !== 'production' && !e.VERCEL; // on your own computer, codes and links are shown instead of emailed
module.exports = {
  prod: e.NODE_ENV === 'production',
  port: +e.PORT || 3000,
  site: 'Skip Smart',
  // Accounts, sync and feedback need a database: Turso if it is set, otherwise a file on this machine's disk.
  // Vercel has no disk that lasts, so without Turso they are off there.
  accounts: !!e.TURSO_DATABASE_URL || !e.VERCEL,
  turso: e.TURSO_DATABASE_URL || '', tursoToken: e.TURSO_AUTH_TOKEN || '',
  url: (e.SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + e.VERCEL_PROJECT_PRODUCTION_URL) || 'http://localhost:' + (e.PORT || 3000)).replace(/\/$/, ''),
  operator: e.OPERATOR_NAME || '[Operator name: set OPERATOR_NAME]',
  email: e.CONTACT_EMAIL || '[contact email: set CONTACT_EMAIL]',
  address: e.OPERATOR_ADDRESS || 'Bengaluru, Karnataka, India',
  grievance: e.GRIEVANCE_OFFICER || e.OPERATOR_NAME || '[Grievance Officer: set GRIEVANCE_OFFICER]',
  dbPath: e.DB_PATH || path.join(__dirname, '..', 'data', 'skipsmart.db'),
  smtp, dev, canMail: !!smtp || dev, // new accounts and password resets both need email
  mailFrom: e.MAIL_FROM || (gmail && `Skip Smart <${gmail}>`) || e.CONTACT_EMAIL || 'no-reply@localhost',
  policyVersion: '2026-12-19',
  sessionDays: 14,
};
