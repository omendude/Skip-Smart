// A stand-in for an email server: keeps the messages it is given, or refuses them.
const net = require('net');
module.exports = () => {
  const inbox = []; let refuse = false;
  const srv = net.createServer(s => {
    let buf = '', data = false, m = {}; const say = t => s.write(t + '\r\n'); say('220 test');
    s.on('error', () => {}).on('data', d => { buf += d; for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
      const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) { if (l === '.') { data = false; inbox.push(m); m = {}; say('250 ok'); } else m.text += l + '\n'; continue; }
      const c = l.slice(0, 4).toUpperCase();
      if (c === 'EHLO') say('250-test\r\n250 AUTH PLAIN');
      else if (c === 'AUTH') { const [, user, pass] = Buffer.from(l.split(' ')[2], 'base64').toString().split('\0'); user === 'me@gmail.com' && pass === 'abcdefgh' ? say('235 ok') : say('535 bad login'); }
      else if (c === 'RCPT') { m = { to: /<(.+?)>/.exec(l)[1], text: '' }; refuse ? say('550 no such user') : say('250 ok'); }
      else if (c === 'DATA') { data = true; say('354 go'); } else if (c === 'QUIT') { say('221 bye'); s.end(); } else say('250 ok');
    } });
  }).listen(0);
  const env = { SMTP_URL: `smtp://me%40gmail.com:abcdefgh@127.0.0.1:${srv.address().port}`, MAIL_FROM: 'Skip Smart <me@gmail.com>' };
  return { env, inbox, setRefuse: v => { refuse = v; }, code: () => /^Subject: (\d{6}) is your/m.exec(inbox.at(-1).text)[1] };
};
