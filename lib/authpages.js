// Server-rendered Sign in / Create account pages (same design as the rest of the site).
const { canMail } = require('./config');
const f = (id, label, type, ac, extra = '') => `<div><label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="${ac}" ${extra}><span class="err" id="e-${id}" aria-live="polite"></span></div>`;
const tail = `<label class="ck"><input type="checkbox" id="show"> Show password</label>`;
exports.login = () => `<section><h1>Sign in</h1><p class="lede">Sign in to load your saved attendance data on any device.</p>
<form id="authForm" class="fb" data-mode="login" novalidate>${f('email', 'Email', 'email', 'email', 'required')}${f('password', 'Password', 'password', 'current-password', 'required')}${tail}
<button class="a" type="submit">Sign in</button><p id="msg" class="err" role="alert"></p></form>
<p class="m">${canMail ? '<a href="/#forgot">Forgot password?</a> · ' : ''}New here? <a href="/register">Create an account</a> · <a href="/#app">Continue without an account</a></p></section><script src="/js/auth-pages.js"></script>`;
exports.register = () => !canMail ? `<section><h1>Create your account</h1><p class="lede">New accounts aren’t open yet.</p><p>You can use everything except sync without one. Your attendance is saved on this device.</p><p><a class="btn" href="/#app">Continue without an account</a></p></section>` : `<section><h1>Create your account</h1><p class="lede">Save your attendance data and open it from any device. It's free, and you can delete your account any time.</p>
<form id="authForm" class="fb" data-mode="register" novalidate>${f('name', 'Name (optional)', 'text', 'name', 'maxlength="60"')}${f('email', 'Email', 'email', 'email', 'required')}${f('password', 'Password (at least 10 characters)', 'password', 'new-password', 'required minlength="10"')}${f('confirm', 'Confirm password', 'password', 'new-password', 'required')}${tail}
<div><label class="ck"><input type="checkbox" id="agree"><span>I am 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label><span class="err" id="e-agree" aria-live="polite"></span></div>
<button class="a" type="submit">Continue</button><p id="msg" class="err" role="alert"></p></form>
<form id="codeForm" class="fb" hidden novalidate><p class="sent">Enter the 6-digit code we sent to <b id="sentTo"></b>. It works for 10 minutes. If it isn’t in your inbox, check your spam folder.</p>
<div><label for="code">6-digit code</label><input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="9" required><span class="err" id="e-code" role="alert"></span></div>
<button class="a" type="submit">Create account</button>
<p class="m"><button type="button" class="lk" id="resend">Send a new code</button> · <button type="button" class="lk" id="change">Use a different email</button></p><p id="codeMsg" class="m" role="status"></p></form>
<p class="m">Already registered? <a href="/login">Sign in</a> · <a href="/#app">Continue without an account</a></p></section><script src="/js/auth-pages.js"></script>`;
