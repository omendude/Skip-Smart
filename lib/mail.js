const cfg = require('./config');
module.exports = async function mail(to, subject, text) {
  if (cfg.dev) { console.log(`[mail:dev] to=${to}\n${subject}\n${text}`); return true; }
  if (!cfg.smtp) { console.warn('No email settings: email not sent'); return false; }
  try { await require('nodemailer').createTransport({ url: cfg.smtp, connectionTimeout: 10e3, greetingTimeout: 10e3, socketTimeout: 20e3 }).sendMail({ from: cfg.mailFrom, to, subject, text }); return true; }
  catch (e) { console.error('mail error:', e.message); return false; }
};
