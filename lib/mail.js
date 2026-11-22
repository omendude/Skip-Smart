const cfg = require('./config');
module.exports = async function mail(to, subject, text) {
  if (!cfg.smtp) { if (!cfg.prod) console.log(`[mail:dev] to=${to}\n${subject}\n${text}`); else console.warn('SMTP_URL not set: email not sent'); return false; }
  try { await require('nodemailer').createTransport(cfg.smtp).sendMail({ from: cfg.mailFrom, to, subject, text }); return true; }
  catch (e) { console.error('mail error:', e.message); return false; }
};
