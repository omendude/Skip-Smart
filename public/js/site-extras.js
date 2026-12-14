/* Skip Smart – site extras: privacy notice, optional account (sign-in) and data sync.
   The calculator code is untouched; sync works by watching its localStorage key. */
(() => {
'use strict';
const KEY = 'ae2', SYNC = 'ss-sync', DIRTY = 'ss-unsent', CONS = 'ss-consent', isApp = !!document.getElementById('t-dash'), OFF = !!document.querySelector('meta[name="ss-accounts"][content="off"]');
const ST = Storage.prototype, rawSet = ST.setItem, rawRm = ST.removeItem;
let user = null, timer = null;
const H = { 'Content-Type': 'application/json' };
async function api(p, m = 'GET', b) {
  try { const r = await fetch(p, { method: m, credentials: 'same-origin', headers: b ? H : {}, body: b ? JSON.stringify(b) : undefined });
    let d = {}; try { d = await r.json(); } catch (e) {} return { ok: r.ok, status: r.status, d }; }
  catch (e) { return { ok: false, status: 0, d: { error: 'Network error. Check your connection and try again.' } }; }
}
const el = (t, a = {}, h = '') => Object.assign(document.createElement(t), a, h ? { innerHTML: h } : {});

/* ---- Privacy notice ---- */
try { if (!localStorage.getItem(CONS)) {
  const b = el('div', { className: 'cb', role: 'region', ariaLabel: 'Privacy notice' }, '<p>We use only essential storage (your data stays on this device' + (OFF ? '' : ' unless you sign in') + ') and load fonts from Google Fonts. No ads or tracking. <a href="/privacy">Privacy Policy</a> · <a href="/cookies">Cookies</a></p><button class="a" type="button">Got it</button>');
  b.querySelector('button').addEventListener('click', () => { rawSet.call(localStorage, CONS, '1'); b.remove(); });
  document.body.append(b); } } catch (e) {}

if (!isApp) return;

/* ---- No database on this host: no accounts, and say so before someone fills in the feedback form ---- */
if (OFF) {
  const f = document.getElementById('feedbackForm'); if (!f) return;
  f.before(el('p', { className: 'fb-off' }, '<b>Feedback is switched off for now.</b> This site can’t save messages yet.'));
  f.querySelectorAll('input,select,textarea,button').forEach(x => { x.disabled = true; });
  return;
}

/* ---- Sync with account ----
   DIRTY marks edits the account has not received yet (made offline, or the request failed), so they are
   sent later and never silently replaced by older account data. Only real edits count, not redraws on load. */
let touched = false; ['pointerdown', 'keydown'].forEach(t => addEventListener(t, () => { touched = true; }, { capture: true, once: true }));
async function push() {
  clearTimeout(timer); timer = null; const v = localStorage.getItem(KEY); if (!v || !user) return;
  const r = await api('/api/data', 'PUT', { data: v });
  if (r.ok) { rawSet.call(localStorage, SYNC, String(r.d.updatedAt)); if (localStorage.getItem(KEY) === v) rawRm.call(localStorage, DIRTY); }
}
ST.setItem = function (k, v) {
  if (k === KEY && touched && (user || localStorage.getItem(SYNC)) && this.getItem(k) !== v) rawSet.call(this, DIRTY, '1');
  rawSet.call(this, k, v); if (k === KEY && user) { clearTimeout(timer); timer = setTimeout(push, 800); } };
ST.removeItem = function (k) { rawRm.call(this, k); if (k === KEY) rawRm.call(this, DIRTY); if (k === KEY && user) { rawRm.call(this, SYNC); fetch('/api/data', { method: 'DELETE', keepalive: true, credentials: 'same-origin' }); } };
addEventListener('pagehide', () => { if (timer && user) { const v = localStorage.getItem(KEY); clearTimeout(timer); timer = null; if (v) fetch('/api/data', { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: H, body: JSON.stringify({ data: v }) }); } });
async function sync(interactive) {
  const r = await api('/api/data'); if (!r.ok) return false; const local = localStorage.getItem(KEY);
  if (r.d.data == null) { if (local) await push(); return false; }
  const unsent = !!localStorage.getItem(DIRTY);
  if (localStorage.getItem(SYNC) === String(r.d.updatedAt)) { if (unsent) await push(); return false; }
  if ((interactive || unsent) && local && local !== r.d.data && !confirm((unsent ? 'Your account was changed on another device, and this device has changes that were not synced yet.' : 'Your account already has saved attendance data.') + '\n\nOK = load your account data (replaces the data on this device).\nCancel = keep this device\'s data and overwrite your account data.')) { await push(); return false; }
  rawSet.call(localStorage, KEY, r.d.data); rawSet.call(localStorage, SYNC, String(r.d.updatedAt)); rawRm.call(localStorage, DIRTY); location.reload(); return true;
}

/* ---- Account button + dialog ---- */
const btn = el('button', { id: 'acct', type: 'button', ariaHaspopup: 'dialog' }, '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c1-4.5 4.5-6 8-6s7 1.5 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>');
document.getElementById('theme').before(btn);
const dlg = el('dialog', { className: 'ss' }); dlg.setAttribute('aria-labelledby', 'ss-t'); document.body.append(dlg);
const refresh = () => { btn.dataset.in = !!user; btn.setAttribute('aria-label', user ? 'Account (signed in)' : 'Sign in or create account'); };
const F = (id, label, type, ac, extra = '') => `<div><label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="${ac}" required ${extra}></div>`;
const ERR = '<p class="err" role="alert"></p>';
const views = {
  in: () => `<h2 id="ss-t">Sign in</h2><p class="m">Optional. Sign in to sync your attendance data across devices. Without an account your data stays on this device only.</p><form data-f="in" novalidate>${F('s-e', 'Email', 'email', 'email')}${F('s-p', 'Password', 'password', 'current-password')}${ERR}<button class="a" type="submit">Sign in</button></form><p class="m"><button type="button" class="lk" data-v="forgot">Forgot password?</button> · <button type="button" class="lk" data-v="up">Create an account</button></p>`,
  up: () => `<h2 id="ss-t">Create account</h2><form data-f="up" novalidate>${F('u-n', 'Name (optional)', 'text', 'name').replace(' required', '')}${F('u-e', 'Email', 'email', 'email')}${F('u-p', 'Password (min. 10 characters)', 'password', 'new-password', 'minlength="10"')}<label class="ck"><input id="u-a" type="checkbox"><span>I am 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>${ERR}<button class="a" type="submit">Create account</button></form><p class="m">Already have an account? <button type="button" class="lk" data-v="in">Sign in</button></p>`,
  forgot: () => `<h2 id="ss-t">Reset password</h2><form data-f="forgot" novalidate>${F('f-e', 'Email', 'email', 'email')}${ERR}<button class="a" type="submit">Send reset link</button></form><p class="m"><button type="button" class="lk" data-v="in">Back to sign in</button></p>`,
  reset: () => `<h2 id="ss-t">Choose a new password</h2><form data-f="reset" novalidate>${F('r-p', 'New password (min. 10 characters)', 'password', 'new-password', 'minlength="10"')}${ERR}<button class="a" type="submit">Save password</button></form>`,
  acct: () => `<h2 id="ss-t">Your account</h2><p>Signed in as <b id="ss-em"></b></p><p class="m">Your attendance data syncs to your account. Signing out removes the local copy from this device.</p><div class="row"><button class="a s2" type="button" data-a="export">Download my data</button><button class="a s2" type="button" data-a="out">Sign out</button></div><hr><form data-f="pw" novalidate><b>Change password</b>${F('c-c', 'Current password', 'password', 'current-password')}${F('c-n', 'New password (min. 10 characters)', 'password', 'new-password', 'minlength="10"')}${ERR}<button class="a s2" type="submit">Change password</button></form><hr><form data-f="del" novalidate><b>Delete account</b><p class="m">Permanently deletes your account, synced data and feedback linked to it.</p>${F('d-p', 'Confirm with your password', 'password', 'current-password')}${ERR}<button class="a x" type="submit">Delete my account</button></form>`,
};
function view(v, msg) {
  dlg.innerHTML = `<div class="top"><span></span><button class="x2" type="button" data-a="close" aria-label="Close">×</button></div>` + views[v]();
  dlg.dataset.v = v; const em = dlg.querySelector('#ss-em'); if (em) em.textContent = user.email;
  if (msg) { const p = dlg.querySelector('.err'); if (p) { p.textContent = msg; } }
  const i = dlg.querySelector('input'); if (i) i.focus();
}
const open = v => { view(v || (user ? 'acct' : 'in')); if (!dlg.open) dlg.showModal(); };
btn.addEventListener('click', () => user ? open() : (location.href = '/login'));
const say = (f, t, ok) => { const p = f.querySelector('.err'); p.textContent = t; p.className = ok ? 'err ok2' : 'err'; };
const val = (id) => dlg.querySelector('#' + id).value;
dlg.addEventListener('click', async e => {
  const t = e.target.closest('[data-v],[data-a]'); if (e.target === dlg) return dlg.close(); if (!t) return;
  if (t.dataset.v) return t.dataset.v === 'up' ? (location.href = '/register') : t.dataset.v === 'in' ? (location.href = '/login') : view(t.dataset.v);
  const a = t.dataset.a;
  if (a === 'close') dlg.close();
  if (a === 'out') { // never wipe this device before the account has everything
    if (localStorage.getItem(DIRTY)) await push();
    const r = localStorage.getItem(DIRTY) ? { ok: false } : await api('/api/logout', 'POST'); if (!r.ok) return alert('You’re offline, so signing out would lose changes that aren’t synced yet. Try again when you’re connected.');
    [KEY, SYNC, DIRTY].forEach(k => rawRm.call(localStorage, k)); location.reload(); }
  if (a === 'export') { const r = await fetch('/api/export', { credentials: 'same-origin' }); if (!r.ok) return; const u = URL.createObjectURL(await r.blob()); const l = el('a', { href: u, download: 'skip-smart-my-data.json' }); document.body.append(l); l.click(); l.remove(); URL.revokeObjectURL(u); }
});
dlg.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, k = f.dataset.f; say(f, '');
  const done = async (r, kind) => { user = r.d.user; refresh(); if (await sync(kind === 'in')) return; if (kind === 'up') await push(); dlg.close(); };
  if (k === 'in') { const r = await api('/api/login', 'POST', { email: val('s-e'), password: val('s-p') }); return r.ok ? done(r, 'in') : say(f, r.d.error); }
  if (k === 'up') { if (!dlg.querySelector('#u-a').checked) return say(f, 'Please confirm you are 18+ and accept the Terms and Privacy Policy.');
    const r = await api('/api/register', 'POST', { name: val('u-n'), email: val('u-e'), password: val('u-p'), agree: true }); return r.ok ? done(r, 'up') : say(f, r.d.error); }
  if (k === 'forgot') { const r = await api('/api/forgot', 'POST', { email: val('f-e') }); say(f, r.ok ? 'If an account exists for that email, a reset link has been sent.' + (r.d.devLink ? ' (Dev mode link: ' + r.d.devLink + ')' : '') : r.d.error, r.ok); return; }
  if (k === 'reset') { const r = await api('/api/reset', 'POST', { token: dlg.dataset.token, password: val('r-p') }); if (r.ok) view('in', ''), say(dlg.querySelector('form'), 'Password changed. Please sign in.', true); else say(f, r.d.error); return; }
  if (k === 'pw') { const r = await api('/api/password', 'POST', { current: val('c-c'), next: val('c-n') }); say(f, r.ok ? 'Password changed.' : r.d.error, r.ok); if (r.ok) f.reset(); return; }
  if (k === 'del') { if (!confirm('Delete your account permanently? This cannot be undone.')) return; const r = await api('/api/account/delete', 'POST', { password: val('d-p') }); if (!r.ok) return say(f, r.d.error); [KEY, SYNC, DIRTY].forEach(k => rawRm.call(localStorage, k)); location.reload(); }
});

/* Back online: pick the session up again and send anything saved meanwhile. */
addEventListener('online', async () => { const me = await api('/api/me'); if (!me.ok) return; user = me.d.user || null; refresh(); if (user) await sync(false); });

/* ---- Start-up ---- */
(async () => {
  const me = await api('/api/me'); user = me.ok && me.d.user ? me.d.user : null; refresh();
  let j = null; try { j = sessionStorage.getItem('ss-just'); sessionStorage.removeItem('ss-just'); } catch (e) {}
  if (user) { const done = await sync(j === 'in'); if (done) return;
    const n = document.getElementById('fullname'), m = document.getElementById('email'); if (n && !n.value) n.value = user.name || ''; if (m && !m.value) m.value = user.email; }
  if (location.hash === '#forgot') { history.replaceState(null, '', location.pathname); open('forgot'); }
  const t = /^#reset=([\w-]{20,})$/.exec(location.hash);
  if (t) { history.replaceState(null, '', location.pathname); open('reset'); dlg.dataset.token = t[1]; }
})();
})();
