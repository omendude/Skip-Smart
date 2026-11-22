/* Sign in / Create account pages: validation, API call, then back to the calculator. */
(() => {
const f = document.getElementById('authForm'), mode = f.dataset.mode, msg = document.getElementById('msg'), g = id => document.getElementById(id);
const flag = (id, t) => { const e = g('e-' + id); if (e) e.textContent = t; g(id).setAttribute('aria-invalid', !!t); };
g('show').addEventListener('change', e => ['password', 'confirm'].forEach(i => { if (g(i)) g(i).type = e.target.checked ? 'text' : 'password'; }));
f.addEventListener('submit', async e => {
  e.preventDefault(); msg.textContent = ''; let ok = true;
  const email = g('email').value.trim(), pw = g('password').value, chk = (id, bad, t) => { flag(id, bad ? t : ''); if (bad) ok = false; };
  chk('email', !/^\S+@\S+\.\S+$/.test(email), 'Enter a valid email address.');
  if (mode === 'register') { chk('password', pw.length < 10, 'Use at least 10 characters.'); chk('confirm', g('confirm').value !== pw, 'Passwords do not match.'); chk('agree', !g('agree').checked, 'Please confirm to continue.'); }
  else chk('password', !pw, 'Enter your password.');
  if (!ok) return;
  const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const body = mode === 'login' ? { email, password: pw } : { name: g('name').value, email, password: pw, agree: true };
    const r = await fetch('/api/' + (mode === 'login' ? 'login' : 'register'), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { try { sessionStorage.setItem('ss-just', mode === 'login' ? 'in' : 'up'); } catch (x) {} location.href = '/#app'; return; }
    msg.textContent = d.error || 'Something went wrong. Please try again.';
  } catch (x) { msg.textContent = 'Network error. Check your connection and try again.'; }
  btn.disabled = false;
});
})();
