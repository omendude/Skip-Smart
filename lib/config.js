// All settings come from environment variables (see .env.example).
const path = require('path'), e = process.env;
module.exports = {
  prod: e.NODE_ENV === 'production',
  port: +e.PORT || 3000,
  site: 'Skip Smart',
  // Accounts, sync and feedback need a database file on a disk that lasts. Vercel has none, so they are off there.
  accounts: !e.VERCEL,
  url: (e.SITE_URL || (e.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + e.VERCEL_PROJECT_PRODUCTION_URL) || 'http://localhost:' + (e.PORT || 3000)).replace(/\/$/, ''),
  operator: e.OPERATOR_NAME || '[Operator name: set OPERATOR_NAME]',
  email: e.CONTACT_EMAIL || '[contact email: set CONTACT_EMAIL]',
  address: e.OPERATOR_ADDRESS || 'Bengaluru, Karnataka, India',
  grievance: e.GRIEVANCE_OFFICER || e.OPERATOR_NAME || '[Grievance Officer: set GRIEVANCE_OFFICER]',
  dbPath: e.DB_PATH || path.join(__dirname, '..', 'data', 'skipsmart.db'),
  smtp: e.SMTP_URL || '',
  mailFrom: e.MAIL_FROM || e.CONTACT_EMAIL || 'no-reply@localhost',
  policyVersion: '2026-12-15',
  sessionDays: 14,
};
