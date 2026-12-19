/* Sign in / Create account pages: validation, API call, then back to the calculator.
   Creating an account has a second step: the 6-digit code from the email. */
(() => {
const f = document.getElementById('authForm'); if (!f) return; // sign-up isn't open
const mode = f.dataset.mode, g = id => document.getElementById(id), msg = g('msg'), WAIT = 'ss-new';
const flag = (id, t) => { const e = g('e-' + id); if (e) e.textContent = t; g(id).setAttribute('aria-invalid', !!t); };
async function post(path, body) {
  try { const r = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({})); return { ok: r.ok, d: r.ok ? d : { ...d, error: d.error || 'Something went wrong. Please try again.' } }; }
  catch (x) { return { ok: false, d: { error: 'Network error. Check your connection and try again.' } }; }
}
async function busy(form, work) { const b = form.querySelector('button[type=submit]'); b.disabled = true; try { await work(); } finally { b.disabled = false; } }
const enter = how => { try { sessionStorage.setItem('ss-just', how); } catch (x) {} location.href = '/#app'; };
g('show').addEventListener('change', e => ['password', 'confirm'].forEach(i => { if (g(i)) g(i).type = e.target.checked ? 'text' : 'password'; }));
f.addEventListener('submit', e => {
  e.preventDefault(); msg.textContent = ''; let ok = true;
  const email = g('email').value.trim(), pw = g('password').value, chk = (id, bad, t) => { flag(id, bad ? t : ''); if (bad) ok = false; };
  chk('email', !/^\S+@\S+\.\S+$/.test(email), 'Enter a valid email address.');
  if (mode === 'register') { chk('password', pw.length < 10, 'Use at least 10 characters.'); chk('confirm', g('confirm').value !== pw, 'Passwords do not match.'); chk('agree', !g('agree').checked, 'Please confirm to continue.'); }
  else chk('password', !pw, 'Enter your password.');
  if (ok) busy(f, async () => {
    const r = mode === 'login' ? await post('login', { email, password: pw }) : await post('register', { name: g('name').value, email, password: pw, agree: true });
    if (!r.ok) msg.textContent = r.d.error; else if (mode === 'login') enter('in'); else codeStep({ token: r.d.token, email: r.d.email, at: Date.now() }, r.d.devCode);
  });
});
if (mode !== 'register') return;

/* ---- The code step ---- */
const c = g('codeForm'), h1 = document.querySelector('#main h1'), lede = document.querySelector('.lede'), title = h1.textContent, again = g('resend'), label = again.textContent;
let wait = null, timer = null;
const save = () => { try { wait ? sessionStorage.setItem(WAIT, JSON.stringify(wait)) : sessionStorage.removeItem(WAIT); } catch (x) {} };
const note = (t, dev) => { g('codeMsg').textContent = t + (dev ? ` (Dev mode code: ${dev})` : ''); };
function countdown() {
  clearInterval(timer);
  const tick = () => { const s = Math.ceil((wait.at + 60e3 - Date.now()) / 1000); again.disabled = s > 0; again.textContent = s > 0 ? `${label} (${s}s)` : label; if (s <= 0) clearInterval(timer); };
  timer = setInterval(tick, 1000); tick();
}
function codeStep(w, dev) {
  wait = w; save(); f.hidden = lede.hidden = true; c.hidden = false; h1.textContent = 'Check your email'; g('sentTo').textContent = w.email;
  g('code').value = ''; flag('code', ''); note('', dev); countdown(); g('code').focus();
}
function formStep(error = '') { clearInterval(timer); wait = null; save(); c.hidden = true; f.hidden = lede.hidden = false; h1.textContent = title; msg.textContent = error; g('email').focus(); }
c.addEventListener('submit', e => {
  e.preventDefault(); const code = g('code').value.replace(/\D/g, ''); if (code.length !== 6) return flag('code', 'Enter the 6 digits from the email.');
  flag('code', ''); busy(c, async () => { const r = await post('register/verify', { token: wait.token, code }); if (r.ok) { wait = null; save(); return enter('up'); } flag('code', r.d.error); g('code').select(); });
});
again.addEventListener('click', async () => {
  again.disabled = true; note('Sending…'); const r = await post('register/resend', { token: wait.token });
  if (r.ok) { wait.at = Date.now(); save(); g('code').value = ''; flag('code', ''); note('A new code is on its way. The old one no longer works.', r.d.devCode); countdown(); g('code').focus(); }
  else if (r.d.restart) formStep(r.d.error); else { note(r.d.error); again.disabled = false; }
});
g('change').addEventListener('click', () => formStep());
// Phones often reload the page after a visit to the email app: pick up where the sign-up was left.
try { const w = JSON.parse(sessionStorage.getItem(WAIT)); if (w && Date.now() - w.at < 36e5) codeStep(w); } catch (x) {}
})();
