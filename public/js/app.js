/* Skip Smart – app layer: the five tabs, the Today screen, quick marking with undo, and installing.
   Like academic.js this extends the app's own functions (st, all, show, rDash, rSub, rTT, rRules).
   Days are stored as before in days[date][subjectId]; a second class of the same subject that day uses the key "subjectId#2". */
(() => {
'use strict';
if (typeof cur !== 'function' || !document.getElementById('t-dash')) return;

const el = (tag, props = {}, html = '') => Object.assign(document.createElement(tag), props, html ? { innerHTML: html } : {});
const iso = d => key(d.getFullYear(), d.getMonth(), d.getDate());
const today = () => iso(new Date());
const shift = (k, n) => { const d = new Date(k + 'T00:00'); d.setDate(d.getDate() + n); return iso(d); };
const dayName = (k, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(k + 'T00:00').toLocaleDateString('en-IN', o).replace(/, /, ' ');
const cls = n => `${n} class${n === 1 ? '' : 'es'}`;
const base = id => id.split('#')[0];
const app = document.querySelector('.page[data-p="app"]');

/* ---------- Message with undo ---------- */
const toastEl = el('div', { id: 'toast' }, '<span role="status"></span><button type="button" hidden>Undo</button>');
document.body.append(toastEl);
let toastTimer = null, undoTo = null;
function toast(text, undo) {
  undoTo = undo || null; toastEl.lastChild.hidden = !undo; toastEl.classList.add('on'); hideLater();
  toastEl.firstChild.textContent = ''; requestAnimationFrame(() => { toastEl.firstChild.textContent = text; }); // set after it is visible, so screen readers announce it
}
const hideLater = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 7000); };
toastEl.addEventListener('pointerenter', () => clearTimeout(toastTimer)); toastEl.addEventListener('pointerleave', hideLater);
toastEl.addEventListener('focusin', () => clearTimeout(toastTimer)); toastEl.addEventListener('focusout', hideLater);
toastEl.lastChild.addEventListener('click', () => { if (!undoTo) return; S = JSON.parse(undoTo); all(); toast('Undone'); });
/* Run a change, redraw, and offer to undo it. text may be a function so it can quote the new numbers. */
function act(change, text) { const before = JSON.stringify(S); change(); all(); toast(typeof text === 'function' ? text() : text, before); }

/* ---------- Counting: include "id#2" marks, and keep keyboard focus when the screen is redrawn ---------- */
st = function (s) {
  let h = +s.held || 0, a = +s.att || 0; const d = cur().days;
  for (const k in d) for (const id in d[k]) if (base(id) === s.id) { h++; if (d[k][id] === 'P') a++; }
  return { h, a };
};
window.ssKeep = draw => {
  const f = document.activeElement, id = f && f.id, fk = f && f.dataset && f.dataset.fk; draw();
  if ((id || fk) && !document.contains(f)) { const n = id ? $(id) : document.querySelector(`[data-fk="${CSS.escape(fk)}"]`); if (n) n.focus({ preventScroll: true }); }
};
/* On the home and other pages the app is hidden, so drawing waits until it is opened (keeps those pages fast) */
const _all = all; let stale = false;
all = function () { if (app.hidden) { sync(); save(); stale = true; } else { stale = false; window.ssKeep(_all); } };

/* ---------- Classes on a day ---------- */
const info = k => window.ssDay ? window.ssDay(k) : { kind: 'class', ex: [] }; // holidays and exams come from academic.js
function slotsOn(k) {
  const c = cur(), seen = {}, wd = D[new Date(k + 'T00:00').getDay()];
  return (c.slots || []).filter(x => x.d === wd).sort((x, y) => tm(x.s) - tm(y.s)).map(x => {
    const s = c.subs.find(q => q.name.toLowerCase() === x.name.toLowerCase()); if (!s) return null;
    const n = seen[s.id] = (seen[s.id] || 0) + 1; return { id: n > 1 ? `${s.id}#${n}` : s.id, s, from: x.s, to: x.e, room: x.room };
  }).filter(Boolean);
}
/* Timetabled classes, plus anything already marked that the timetable no longer lists */
function rowsOn(k) {
  const marks = cur().days[k] || {}, list = info(k).kind === 'class' ? slotsOn(k) : [], have = new Set(list.map(x => x.id));
  for (const id in marks) { const s = cur().subs.find(q => q.id === base(id)); if (s && !have.has(id)) list.push({ id, s, from: '', to: '', room: '' }); }
  return list;
}
const unmarked = k => rowsOn(k).filter(x => !(cur().days[k] || {})[x.id]);
function setMark(k, id, v) { const c = cur(), d = c.days[k] = c.days[k] || {}; if (v) d[id] = v; else delete d[id]; if (!Object.keys(d).length) delete c.days[k]; }
const word = { P: 'present', A: 'absent' };
function mark(k, id, v) {
  const s = cur().subs.find(q => q.id === base(id)), was = (cur().days[k] || {})[id], next = was === v ? '' : v; // tapping the same answer again clears it
  act(() => { setMark(k, id, next); log(`${k}: ${s.name} ${word[next] || 'cleared'}`); }, () => { const t = tot(); return `${s.name}: ${word[next] || 'mark cleared'}. Overall ${f1(pc(t.a, t.h))}`; });
}
mk = (id, v) => mark(cal.sel, id, v);
function markAll(k, v) {
  const list = unmarked(k);
  act(() => { list.forEach(x => setMark(k, x.id, v)); log(`${k}: ${cls(list.length)} marked ${word[v]}`); }, () => { const t = tot(); return `${cls(list.length)} marked ${word[v]}. Overall ${f1(pc(t.a, t.h))}`; });
}

/* ---------- Automatic marking: classes left unmarked count as present once the day is over ----------
   A web app can't run while it is closed, so this catches up when it is opened. Each day is handled once (S.auto.done is the
   last one), so a mark that is cleared or undone afterwards stays that way. */
const ASK_AFTER = 14; // days away before it asks first: an app nobody opened must not fill in weeks of attendance by itself
const minutes = s => tm(s || '19:00');
function autoCfg() {
  const a = S.auto || (S.auto = { on: 1, at: '19:00' }), t = today();
  // Start from now on first use, when switched off, in another semester or without a timetable: never fill in the past
  if (!a.done || a.done > t || !a.on || a.sem !== S.sem || !(cur().slots || []).length) { a.sem = S.sem; a.done = dayOver(t, a) ? t : shift(t, -1); }
  return a;
}
function dayOver(k, a) {
  if (k !== today()) return k < today();
  const n = new Date(); return n.getHours() * 60 + n.getMinutes() >= Math.max(minutes(a.at), ...slotsOn(k).map(x => tm(x.to)));
}
function autoDue() {
  const a = autoCfg(), days = []; if (a.on) for (let k = shift(a.done, 1); dayOver(k, a) && days.length < 400; k = shift(k, 1)) days.push(k);
  const open = days.filter(k => unmarked(k).length);
  return { days, open, n: open.reduce((n, k) => n + unmarked(k).length, 0), ask: days.length > ASK_AFTER && open.length > 0 };
}
function autoMark(sure) {
  const d = autoDue(); if (!d.days.length) return; if (d.ask && !sure) return; // gapCard() asks
  S.auto.done = d.days[d.days.length - 1]; if (!d.n) return save(); // set before act(), so Undo does not bring the marks back later
  const from = d.open.length > 1 ? ` since ${dayName(d.open[0], { weekday: 'short', day: 'numeric', month: 'short' })}` : '';
  act(() => {
    const seen = S.auto.days || {}; d.open.forEach(k => { unmarked(k).forEach(x => setMark(k, x.id, 'P')); seen[k] = 1; });
    S.auto.days = Object.fromEntries(Object.entries(seen).sort().slice(-60)); log(`${cls(d.n)}${from} marked present automatically`);
  }, () => { const t = tot(); return `${cls(d.n)}${from} marked present. Overall ${f1(pc(t.a, t.h))}`; });
}
/* Wait while something is being typed or a dialog is open: redrawing would lose it */
const autoTick = () => { const f = document.activeElement; if (!document.hidden && !(f && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName) && f.type !== 'checkbox') && !document.querySelector('dialog[open]')) autoMark(); };
const clock = s => { const m = minutes(s), h = Math.floor(m / 60); return `${h % 12 || 12}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
function gapCard() {
  const d = autoDue(); if (!d.ask) return '';
  return `<div class="card gap"><p><b>${cls(d.n)} since ${dayName(d.open[0], { day: 'numeric', month: 'long' })} not marked.</b> It’s been a while, so check before they count. You can change any day in Calendar.</p><button type="button" class="a" data-do="gapyes">Mark them present</button><button type="button" class="a s2" data-do="gapno">Leave them blank</button></div>`;
}
function autoNote(k) {
  const a = autoCfg(), left = unmarked(k).length, off = `<button type="button" class="lk" data-closed="${k}" data-fk="off${k}">${k === today() ? 'No classes today' : 'No classes this day'}</button>`;
  const say = (a.days || {})[k] ? 'Marked present automatically. Change any you missed.' : a.on && left && k === today() && k > a.done ? `Only mark the ones you miss. The rest count as present from <a href="#settings">${clock(a.at)}</a>.` : '';
  return `<p class="m auto-n">${say} ${off}</p>`;
}

/* "Can I skip today?" – what happens to the overall percentage if every unmarked class that day is missed */
function verdict(k) {
  const n = unmarked(k).length; if (!n || k < today()) return '';
  const { h, a } = tot(), after = pc(a, h + n), spare = sk(a, h), day = k === today() ? 'today' : 'this day', all_ = n === 1 ? 'this class' : `all ${n}`;
  if (pc(a, h) < T()) return `<div class="can d"><b>Don’t skip ${day}</b>You’re already under ${T()}%. Missing ${all_} would take you to ${f1(after)}.</div>`;
  if (spare >= n) return `<div class="can ok"><b>You can skip ${day}</b>Missing ${all_} still leaves you at ${f1(after)}.</div>`;
  if (spare) return `<div class="can w"><b>You can miss ${spare} of these ${n}</b>Missing ${all_} would take you to ${f1(after)}, under ${T()}%.</div>`;
  return `<div class="can d"><b>Don’t skip ${day}</b>Missing even one class puts you under ${T()}%.</div>`;
}
const spareText = s => { const x = st(s); if (!x.h) return ''; const n = sk(x.a, x.h); return pc(x.a, x.h) < T() ? `Below ${T()}%` : n ? `${n} to spare` : 'None to spare'; };
function classList(k) {
  const marks = cur().days[k] || {}, future = k > today(), rows = rowsOn(k), left = unmarked(k).length;
  if (!rows.length) return '';
  return `<ul class="cls">${rows.map(x => {
    const v = marks[x.id], name = esc(x.s.name), b = (m, l, w) => `<button type="button" data-mk="${m}" data-k="${k}" data-id="${x.id}" data-fk="${k}${x.id}${m}" aria-pressed="${v === m}" aria-label="${name}${x.from ? ' ' + x.from : ''}: ${w}"><span class="l">${l}</span><span class="w">${w}</span></button>`;
    return `<li><time>${x.from}</time><div><b>${name}</b><span class="m">${[spareText(x.s), esc(x.room || '')].filter(Boolean).join(', ')}</span></div>${future && !v ? '' : `<div class="pa" role="group" aria-label="${name}">${b('P', 'P', 'Present')}${b('A', 'A', 'Absent')}</div>`}</li>`;
  }).join('')}</ul>${future ? '<p class="m" style="margin:8px 0 0">You can mark these on the day.</p>' : left > 1 ? `<div class="all"><span class="m">${left === rows.length ? 'Mark the whole day' : `${left} not marked yet`}</span><button type="button" data-all="P" data-k="${k}" data-fk="allP${k}">All present</button><button type="button" data-all="A" data-k="${k}" data-fk="allA${k}">All absent</button></div>` : ''}${info(k).kind === 'class' ? autoNote(k) : ''}`;
}
function dayNote(k) {
  const i = info(k), ex = (i.ex || []).map(e => esc(e.name + (e.subject ? ` (${e.subject})` : ''))).join(', ');
  if (i.kind === 'hol' && i.hol.quick) return `<div class="alert ac-a-hol">No classes this day. <button type="button" class="lk" data-reopen="${k}" data-fk="off${k}">There were classes</button></div>`;
  if (i.kind === 'hol') return `<div class="alert ac-a-hol">Holiday: ${esc(i.hol.name)}. No classes.</div>`;
  if (i.kind === 'exam') return `<div class="alert ac-a-ex">Exam day: ${ex}. Regular classes are off.</div>`;
  if (i.kind === 'off') return '<p class="m">Outside your semester dates.</p>';
  return (ex ? `<div class="alert ac-a-ex">${ex}</div>` : '') + (slotsOn(k).length ? '' : `<p class="m">${(cur().slots || []).length ? 'No classes on this day.' : '<a href="#timetable">Add your timetable</a> to mark each day’s classes here. Without one, update your counts in <a href="#subjects">Subjects</a>.'}</p>`);
}
window.ssDayBody = k => dayNote(k) + verdict(k) + classList(k);

/* ---------- Today (replaces the old dashboard) ---------- */
let dayK = today();
/* The latest of the past 7 days that still has unmarked classes, once marking has started */
function missedDay() { const first = Object.keys(cur().days).sort()[0]; if (first) for (let i = 1; i < 8; i++) { const k = shift(today(), -i); if (k < first) break; if (info(k).kind === 'class' && !((S.auto || {}).days || {})[k] && unmarked(k).length) return k; } return null; }
function dayCard() {
  const k = dayK, d = Math.round((new Date(k + 'T00:00') - new Date(today() + 'T00:00')) / 864e5), near = { '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' }[d], miss = d === 0 && missedDay();
  return `<div class="card"><div class="day-h"><h2>${near ? `${near}, ${dayName(k, { weekday: 'short', day: 'numeric', month: 'short' })}` : dayName(k, { weekday: 'long', day: 'numeric', month: 'short' })}</h2>${d ? '<button type="button" class="lk" data-day="0" data-fk="day0">Today</button>' : ''}<button type="button" class="ib" data-day="-1" data-fk="day-" aria-label="Previous day">‹</button><button type="button" class="ib" data-day="1" data-fk="day+" aria-label="Next day">›</button></div>${window.ssDayBody(k)}${miss ? `<p class="m" style="margin:12px 0 0">${cls(unmarked(miss).length)} on ${dayName(miss, { weekday: 'long' })} not marked. <button type="button" class="lk" data-go-day="${miss}">Mark them</button></p>` : ''}</div>`;
}
function standing() {
  const { h, a } = tot(), p = pc(a, h), t = T(), r = risk(a, h), b = bestSkip(), g = +S.goal;
  if (!h) return `<div class="card stand"><h2 style="font-size:1.25rem">No classes counted yet</h2><p>${cur().subs.length ? 'Mark today’s classes, or enter your counts so far in Subjects.' : 'Add your subjects to see where you stand.'}</p><a class="btn" href="#subjects">${cur().subs.length ? 'Enter counts' : 'Add subjects'}</a></div>`;
  const n = sk(a, h), need = nd(a, h), say = p < t ? (isFinite(need) ? `Attend the next ${cls(need)} in a row to get back to ${t}%.` : `You can’t get back to ${t}% this semester.`) : n ? `You can skip ${cls(n)} and stay at or above ${t}%.` : `You’re above ${t}%, with no classes to spare.`;
  return `<div class="card stand"><span class="big">${f1(p)}</span><p class="say">${say}</p>${bar(p, r[1])}<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span class="m">${a} of ${h} classes attended, minimum ${t}%</span>${pill(a, h)}</div>
<dl class="facts m"><div><dt>Your ${g}% goal</dt><dd>${p >= g ? 'Reached' : isFinite(nd(a, h, g)) ? `Attend ${nd(a, h, g)} in a row` : 'Out of reach'}</dd></div><div><dt>Best subject to skip</dt><dd>${b ? `${esc(b.n)}, ${b.k} to spare` : 'None right now'}</dd></div></dl></div>`;
}

/* Which subjects does a student need to see first? Return a negative number to put x above y, positive to put y above x.
   x and y look like { s: subject (s.pr is priority 1 High … 3 Low), p: percentage, spare: classes it can still skip, need: classes to attend in a row }. */
function bySubjectUrgency(x, y) {
  // TODO(human): decide the order. Returning 0 keeps the order the subjects were added in.
  return 0;
}

const measure = s => { const x = st(s), p = pc(x.a, x.h); return { s, h: x.h, a: x.a, p, spare: sk(x.a, x.h), need: nd(x.a, x.h), tone: risk(x.a, x.h)[1] }; };
const pct = m => m.h ? f1(m.p) : '–';
const short = m => !m.h ? 'No classes' : m.p < T() ? (isFinite(m.need) ? `Attend ${m.need}` : 'Too late') : m.spare ? `Skip ${m.spare}` : 'Skip 0';
const track = m => `<span class="trk"><i style="width:${Math.min(m.p, 100)}%;background:var(--${m.tone})"></i></span>`;
const line = () => `style="--min:${Math.min(T(), 100)}%"`;
function subjectsCard() {
  const list = cur().subs.map(measure); if (!list.length) return '';
  return `<div class="card"><div class="ml-h"><h2>By subject</h2><span class="m">Line marks ${T()}%</span></div><ul class="ml" ${line()}>${list.sort(bySubjectUrgency).map(m => `<li><a class="r" href="#subjects" data-sub="${m.s.id}"><span class="n">${esc(m.s.name)}</span>${track(m)}<span class="v ${m.tone}"><b>${pct(m)}</b><span>${short(m)}</span></span></a></li>`).join('')}</ul></div>`;
}

/* Earlier versions opened with example data, which is still saved on the devices that saw it. It is cleared on opening when no
   attendance was recorded on it: same subjects, same counts, no marks. With marks or changed counts it could be someone's real
   attendance, so it stays and Today offers to clear it. Runs once (S.clean), so using Undo keeps it. */
const EXAMPLE = 'Web and UX Design|Python|Mathematics|English|Structured Innovation with Design Thinking|Linux and Shell Programming|Digital Logic|Programming with C|Universal Human Values|Elements of Linear Algebra';
const exampleCounts = c => !!c && c.subs.length > 3 && [[28, 34], [20, 30], [25, 29], [14, 18]].every(([a, h], i) => +c.subs[i].att === a && +c.subs[i].held === h);
const isSample = () => !S.own && S.sem === 'Sem 1' && exampleCounts(S.sems['Sem 1']);
const unusedExample = () => { const c = S.sems['Sem 1']; return !S.clean && exampleCounts(c) && c.subs.map(s => s.name).join('|') === EXAMPLE && c.subs.slice(4).every(s => !+s.held && !+s.att) && !Object.values(c.days).some(d => Object.keys(d).length); };
function clearExample() {
  Object.assign(S.sems['Sem 1'], { subs: [], slots: [], tt: {}, days: {} }); S.plan = {}; S.hist = []; S.own = 1;
  for (const k in S.sems) if (!S.sems[k].subs.length && S.sems[k].total === 120) S.sems[k].total = 0;
  if (S.college === 'My College') S.college = '';
  if (S.c && S.c.h === 30 && S.c.a === 24) { S.c = { h: 0, a: 0 }; $('ch').value = $('ca').value = ''; }
}
const sampleCard = () => isSample() ? '<div class="card sample"><p><b>This is example data.</b> Look around, then clear it and add your own.</p><button type="button" class="a" data-do="fresh">Start with my subjects</button><button type="button" class="a s2" data-do="keep">Keep it</button></div>' : '';

rDash = function () {
  const { h, a } = tot(), c = cur(), t = T(), ab = Math.floor(c.total * (1 - t / 100) + 1e-9), used = h - a, left = ab - used;
  $('t-dash').innerHTML = `${sampleCard()}${gapCard()}<div class="two"><div>${standing()}${c.subs.length ? dayCard() : ''}</div><div>${c.subs.length ? subjectsCard() : dayCard()}</div></div>
${!c.subs.length ? '<div class="g" style="display:none"></div>' : `<div class="g"><div class="card"><h3>Skip budget for ${esc(S.sem)}</h3><label>Total classes planned this semester</label><input type="number" min="1" value="${c.total || ''}" onchange="cur().total=Math.max(0,Math.floor(+this.value)||0);all()">${c.total ? `<p>Allowed absences: <b>${ab}</b><br>Used: <b>${used}</b><br>Left: <b style="color:var(--${left < 0 ? 'd' : 'ok'})">${left}</b></p>` : '<p class="m">Enter the total to see how many classes you can miss.</p>'}</div>
<div class="card"><h3>Exam or deadline</h3><label>Date</label><input type="date" value="${S.exam}" oninput="S.exam=this.value;save();document.getElementById('examRes').innerHTML=exam()"><div id="examRes" style="margin-top:12px">${exam()}</div></div></div>
<details class="card hist"><summary>Recent changes</summary>${S.hist.length ? `<ul class="m">${S.hist.slice(0, 10).map(x => `<li>${esc(x.t)}: ${esc(x.m)}</li>`).join('')}</ul>` : '<p class="m">Nothing yet.</p>'}</details>`}`;
};

/* ---------- Subjects (replaces the editable table): read first, edit when asked ---------- */
let openSub = null;
rSub = function () {
  const c = cur(), o = tot(), all_ = { h: o.h, a: o.a, p: pc(o.a, o.h), spare: sk(o.a, o.h), need: nd(o.a, o.h), tone: risk(o.a, o.h)[1] };
  const status = m => !m.h ? 'No classes yet' : m.p < T() ? (isFinite(m.need) ? `Attend ${m.need} in a row` : `Can’t reach ${T()}%`) : m.spare ? `Can skip ${m.spare}` : 'Nothing to spare';
  const row = (m, name, ed) => `<span class="n">${name}<span class="m" style="display:block;font-weight:400">${m.a} of ${m.h}</span></span>${track(m)}<span class="v ${m.tone}"><b>${pct(m)}</b><span>${short(m)}</span></span><span class="st-w"><span class="pill ${m.tone}">${status(m)}</span></span>${ed}`;
  const form = `<form class="card add" id="addSub" novalidate><div><label for="as-n">New subject</label><input id="as-n" type="text" maxlength="80" autocomplete="off"></div><div><label for="as-h">Classes held</label><input id="as-h" type="number" min="0" inputmode="numeric" value="0"></div><div><label for="as-a">Attended</label><input id="as-a" type="number" min="0" inputmode="numeric" value="0"></div><button class="a" type="submit">Add subject</button><span class="err" id="as-e" role="alert"></span></form>`;
  $('t-sub').innerHTML = (c.subs.length ? '' : form) + (c.subs.length ? `<div class="card subs"><div class="ml-h"><h2>${cur().subs.length} subject${c.subs.length === 1 ? '' : 's'}</h2><span class="m">Line marks ${T()}%</span></div><ul class="ml" ${line()}>${c.subs.map(s => {
    const m = measure(s), dh = m.h - (+s.held || 0), da = m.a - (+s.att || 0), i = 'x' + s.id;
    return `<li><details name="sub" data-sub="${s.id}" ${openSub === s.id ? 'open' : ''}><summary class="r" data-fk="sum${s.id}">${row(m, esc(s.name), '<span class="ed"></span>')}</summary><div class="ed-g">
<div class="f"><label for="${i}n">Name</label><input id="${i}n" type="text" value="${esc(s.name)}" onchange="sb('${s.id}','name',this.value)"></div>
<div><label for="${i}h">Held before marking</label><input id="${i}h" type="number" min="0" inputmode="numeric" value="${s.held}" onchange="sb('${s.id}','held',+this.value)"></div>
<div><label for="${i}a">Attended of those</label><input id="${i}a" type="number" min="0" inputmode="numeric" value="${s.att}" onchange="sb('${s.id}','att',+this.value)"></div>
<div class="f s2c"><label for="${i}p">Priority (high means avoid skipping)</label><select id="${i}p" onchange="sb('${s.id}','pr',+this.value)">${[1, 2, 3].map(q => `<option value="${q}" ${+s.pr === q ? 'selected' : ''}>${PR[q]}</option>`).join('')}</select></div>
<p class="m f" style="margin:8px 0 0">${dh ? `Plus ${cls(dh)} marked day by day, ${da} attended.` : 'Classes you mark on Today or Calendar are added on top.'}</p>
<div class="xtra f"><label for="${i}x">Add extra classes</label><input id="${i}x" type="number" min="1" inputmode="numeric" value="1"><button type="button" class="a s2" data-x="1" data-id="${s.id}" data-fk="x1${s.id}">Attended</button><button type="button" class="a s2" data-x="0" data-id="${s.id}" data-fk="x0${s.id}">Missed</button></div>
<div class="f" style="margin-top:16px"><button type="button" class="a x" data-del="${s.id}">Delete subject</button></div></div></details></li>`;
  }).join('')}<li><div class="r">${row(all_, 'Overall', '<span></span>')}</div></li></ul></div>${form}` : '<div class="card"><p style="margin:0">Add your first subject above, or <a href="#settings">upload your timetable</a> and they’ll be added for you.</p></div>');
};
const _sb = sb;
sb = function (id, k, v) {
  const s = cur().subs.find(x => x.id === id); let note = 'Saved';
  act(() => {
    if (k === 'name') { v = String(v).trim().slice(0, 80) || s.name; }
    if (k === 'held' || k === 'att') { v = Math.max(0, Math.floor(v) || 0); if (k === 'att' && v > +s.held) { v = +s.held; note = `Attended can’t be more than the ${cls(v)} held`; } if (k === 'held' && +s.att > v) { s.att = v; note = `Attended lowered to ${v} to match`; } }
    _sb(id, k, v);
  }, () => note);
};
xtra = function (id, pres) {
  const n = Math.min(500, Math.max(1, Math.floor(+($('x' + id + 'x') || {}).value) || 1)), s = cur().subs.find(x => x.id === id);
  act(() => { s.held = (+s.held || 0) + n; if (pres) s.att = (+s.att || 0) + n; log(`${n} extra class(es) added in ${s.name} (${pres ? 'attended' : 'missed'})`); }, () => `${s.name}: ${cls(n)} ${pres ? 'attended' : 'missed'} added`);
};
const _del = del;
del = id => { const s = cur().subs.find(x => x.id === id); act(() => _del(id), `${s.name} deleted`); };

/* ---------- Planner (replaces the table): plus / minus per subject, result next to it ---------- */
const planned = s => Math.max(0, Math.floor(+S.plan[s.id]) || 0);
function planRow(s) {
  const m = measure(s), n = planned(s), p = pc(m.a, m.h + n), ok = p >= T(), name = esc(s.name);
  return `<li><div class="r"><span class="n">${name}</span><span class="m now">${m.h ? `Now ${f1(m.p)}` : 'No classes yet'}</span><span class="trk" id="pt${s.id}"></span><span class="v" id="pj${s.id}"></span><div class="step"><button type="button" class="ib" data-plan="-1" data-id="${s.id}" aria-label="Skip one fewer, ${name}">−</button><input id="pl${s.id}" type="number" min="0" inputmode="numeric" aria-label="Classes to skip in ${name}" value="${n}" data-plan-n="${s.id}"><button type="button" class="ib" data-plan="1" data-id="${s.id}" aria-label="Skip one more, ${name}">+</button></div></div></li>`;
}
rPlan = function () {
  const list = cur().subs.map(measure).sort((x, y) => +y.s.pr - +x.s.pr || y.spare - x.spare);
  $('t-plan').innerHTML = cur().subs.length ? `<div class="card plan"><div class="ml-h"><h2>If I skip…</h2><span class="m">Line marks ${T()}%</span></div><ul class="ml" ${line()}>${cur().subs.map(planRow).join('')}<li><div class="r"><span class="n">Overall</span><span class="m now" id="p0"></span><span class="trk" id="pt0"></span><span class="v" id="pj0"></span><span class="m tot" id="pn"></span></div></li></ul></div>
<div class="card"><h3>What to skip first</h3><dl class="facts m" style="border:0;margin:0;padding:0">${list.map(m => `<div><dt>${esc(m.s.name)} (${PR[m.s.pr].toLowerCase()} priority)</dt><dd>${!m.h ? 'No classes yet' : !m.spare ? 'Don’t skip' : +m.s.pr === 1 ? `Only if needed, ${m.spare} to spare` : `Okay to skip, ${m.spare} to spare`}</dd></div>`).join('')}</dl></div>` : '<div class="card"><p style="margin:0">Add your <a href="#subjects">subjects</a> first, then plan which classes to skip.</p></div>';
  if (cur().subs.length) pp();
};
/* Only the results are redrawn while typing, so the field keeps its cursor */
pp = function () {
  let H = 0, A = 0, N = 0; const put = (i, a, h) => { const p = pc(a, h), tone = !h ? 'mm' : p < T() ? 'd' : sk(a, h) <= 1 ? 'w' : 'ok'; $('pt' + i).innerHTML = `<i style="width:${Math.min(p, 100)}%;background:var(--${tone})"></i>`; $('pj' + i).className = 'v ' + tone; $('pj' + i).innerHTML = `<b>${h ? f1(p) : '–'}</b><span>${!h ? 'No classes' : p < T() ? 'Too low' : 'OK'}</span>`; };
  cur().subs.forEach(s => { const x = st(s), n = planned(s); H += x.h; A += x.a; N += n; put(s.id, x.a, x.h + n); });
  put('0', A, H + N); $('p0').textContent = `Now ${f1(pc(A, H))}`; $('pn').textContent = `${cls(N)} skipped`;
};

/* ---------- Timetable: a day-by-day list on phones (the week grid needs 760px) ---------- */
const _rTT = rTT;
rTT = function () {
  _rTT(); const L = cur().slots || [], now = D[new Date().getDay()];
  const days = WD.filter(d => L.some(x => x.d === d)), first = $('t-tt').querySelector('.card'); $('t-tt').classList.toggle('none', !days.length);
  first.insertAdjacentHTML('afterend', `<div class="card ag">${days.length ? days.map(d => `<h3 class="${d === now ? 'now' : ''}">${FD[d]}${d === now ? ' <span>(today)</span>' : ''}</h3><ul class="cls">${L.filter(x => x.d === d).sort((x, y) => tm(x.s) - tm(y.s)).map(x => `<li><time>${x.s}</time><div><b>${esc(x.name)}</b><span class="m">to ${x.e}${x.room ? ', ' + esc(x.room) : ''}${x.fac ? ', ' + esc(x.fac) : ''}</span></div><button type="button" class="lk" onclick="tE('${x.id}')" aria-label="Edit ${esc(x.name)}, ${FD[d]} ${x.s}">Edit</button></li>`).join('')}</ul>`).join('') : '<p class="m">No classes yet. Add one below, or <a href="#settings">upload your timetable</a>.</p>'}</div>`);
};

/* ---------- Settings (the old Rules tab) + installing the app ---------- */
let askInstall = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const installText = () => standalone() ? '<p class="m">Installed. It opens from your home screen and works without a connection.</p>' : askInstall ? '<p class="m">Opens from your home screen or taskbar and works without a connection.</p><button type="button" class="a" data-do="install">Install app</button>' : iOS ? '<p class="m">In Safari, tap Share, then <b>Add to Home Screen</b>.</p>' : '<p class="m">In Chrome or Edge, open the browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>';
const _rRules = rRules;
rRules = function () {
  _rRules(); const c = $('t-rules').querySelectorAll('.card'), th = document.documentElement.dataset.theme || ''; c[0].id = 'collegeCard';
  const au = autoCfg();
  c[0].insertAdjacentHTML('afterend', `<div class="card" id="autoCard"><h3>Automatic marking</h3><label class="ac-ck"><input type="checkbox" id="auOn" data-fk="auOn" ${au.on ? 'checked' : ''}> Count classes I don’t mark as present</label><div ${au.on ? '' : 'hidden'}><label for="auAt">From</label><input type="time" id="auAt" value="${esc(au.at)}" style="width:auto"></div><p class="m" style="margin:12px 0 0">You only mark the classes you miss. Holidays, exam days and days you set to “No classes” are skipped. If the app is closed at that time, it catches up when you next open it.</p></div><div class="g"><div class="card"><h3>Install Skip Smart</h3><div id="inst">${installText()}</div></div><div class="card"><h3>Appearance</h3><label for="thm">Theme</label><select id="thm">${[['', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(o => `<option value="${o[0]}" ${o[0] === th ? 'selected' : ''}>${o[1]}</option>`).join('')}</select><p class="m" style="margin:12px 0 0"><a href="#feedback">Send feedback</a></p></div></div>`);
};
const hero = document.querySelector('.hero .cta');
function paintInstall() {
  const i = $('inst'); if (i) i.innerHTML = installText();
  let b = document.getElementById('heroInst');
  if (askInstall && !b && hero) hero.querySelector('.btn').after(b = el('button', { id: 'heroInst', type: 'button', className: 'a s2' }, 'Install app')), b.dataset.do = 'install';
  if (!askInstall && b) b.remove();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); askInstall = e; paintInstall(); });
addEventListener('appinstalled', () => { askInstall = null; paintInstall(); toast('Skip Smart is installed'); });

/* ---------- Theme: follow the choice in the browser / title bar colour too ---------- */
const root_ = document.documentElement, meta = document.querySelector('meta[name=theme-color]'), darkQ = matchMedia('(prefers-color-scheme: dark)');
const paintTheme = () => { meta.content = getComputedStyle(root_).getPropertyValue('--bg').trim(); const s = $('thm'); if (s) s.value = root_.dataset.theme || ''; };
new MutationObserver(paintTheme).observe(root_, { attributeFilter: ['data-theme'] }); darkQ.addEventListener('change', paintTheme);

/* ---------- Tabs: five places, each with its own address so Back works ---------- */
const VIEWS = { // panel: [address, title, tab it belongs to]
  dash: ['today', 'Today', 'today'], sub: ['subjects', 'Subjects', 'subjects'], cal: ['calendar', 'Calendar', 'calendar'], tt: ['timetable', 'Timetable', 'calendar'],
  plan: ['planner', 'Planner', 'planner'], calc: ['calculator', 'Calculator', 'planner'], rules: ['settings', 'Settings', 'settings'] };
const byHash = { app: 'dash' }; for (const v in VIEWS) byHash[VIEWS[v][0]] = v;
const nav = $('appnav'), title = app.querySelector('h1'), siteTitle = document.title, snavApp = document.querySelector('#snav a[href="#app"]');
$('tabs').remove(); title.classList.remove('vh'); $('t-dash').removeAttribute('aria-live');
title.after(el('p', { className: 'off-n' }, 'Offline. Changes are saved on this device.'));
const segs = [['cal', 'tt'], ['plan', 'calc']].map(pair => {
  const s = el('nav', { className: 'seg' }, pair.map(v => `<a href="#${VIEWS[v][0]}">${VIEWS[v][1]}</a>`).join('')); s.setAttribute('aria-label', pair[0] === 'cal' ? 'Schedule' : 'Plan');
  $('t-dash').before(s); return { pair, s };
});
const current = (links, hash) => links.forEach(a => { if (a.getAttribute('href') === '#' + hash) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
let shown = null;
function paint(v) {
  const [hash, name, tab] = VIEWS[v];
  if (app.hidden) document.querySelectorAll('.page').forEach(p => { p.hidden = p !== app; });
  if (stale) all();
  document.body.classList.add('in-app'); title.textContent = name; document.title = `${name} – Skip Smart`;
  for (const k in VIEWS) { const p = $('t-' + k); p.classList.toggle('on', k === v); p.setAttribute('role', 'region'); p.setAttribute('aria-label', VIEWS[k][1]); p.removeAttribute('aria-labelledby'); }
  current(nav.querySelectorAll('a'), tab); segs.forEach(g => { g.s.classList.toggle('on', g.pair.includes(v)); current(g.s.querySelectorAll('a'), hash); });
  document.querySelectorAll('#snav a').forEach(a => a.removeAttribute('aria-current')); if (snavApp) snavApp.setAttribute('aria-current', 'page');
  if (v === 'calc') cr();
  if (shown !== v) { shown = v; scrollTo({ top: 0, behavior: 'instant' }); }
}
show = function (v) { const h = VIEWS[v][0]; paint(v); if (location.hash !== '#' + h) location.hash = h; };
function follow() {
  const v = byHash[location.hash.slice(1)]; if (v) return paint(v);
  if (app.hidden) { document.body.classList.remove('in-app'); document.title = siteTitle; shown = null; }
}
addEventListener('hashchange', follow);

/* ---------- Taps ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-mk],[data-all],[data-closed],[data-reopen],[data-day],[data-go-day],[data-x],[data-plan],[data-del],[data-do],a[data-sub]'); if (!b) return; const d = b.dataset;
  if (d.mk) mark(d.k, d.id, d.mk);
  else if (d.all) markAll(d.k, d.all);
  else if (d.closed) act(() => { const c = cur(), a = c.acad = c.acad || {}; delete c.days[d.closed]; (a.holidays = a.holidays || []).push({ name: 'No classes', start: d.closed, end: '', quick: 1 }); log(`${d.closed}: no classes`); }, 'Set to no classes');
  else if (d.reopen) act(() => { const a = cur().acad; a.holidays = a.holidays.filter(h => !(h.quick && h.start === d.reopen)); log(`${d.reopen}: classes held`); }, 'Classes are back');
  else if (d.do === 'gapyes') autoMark(true);
  else if (d.do === 'gapno') { const x = autoDue().days; S.auto.done = x[x.length - 1]; all(); toast('Left blank. Mark them any time in Calendar.'); }
  else if (d.day !== undefined) { dayK = d.day === '0' ? today() : shift(dayK, +d.day); window.ssKeep(rDash); }
  else if (d.goDay) { dayK = d.goDay; rDash(); }
  else if (d.x !== undefined) xtra(d.id, +d.x);
  else if (d.plan) { const i = $('pl' + d.id), n = Math.max(0, (Math.floor(+i.value) || 0) + +d.plan); S.plan[d.id] = n; i.value = n; save(); pp(); }
  else if (d.del) del(d.del);
  else if (d.sub) { openSub = d.sub; rSub(); }
  else if (d.do === 'keep') { S.own = 1; all(); }
  else if (d.do === 'fresh') { act(clearExample, 'Example data cleared'); show('sub'); $('as-n').focus(); }
  else if (d.do === 'install' && askInstall) { const p = askInstall; askInstall = null; p.prompt(); p.userChoice.finally(paintInstall); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'addSub') return; e.preventDefault();
  const name = $('as-n').value.trim(), held = Math.floor(+$('as-h').value) || 0, att = Math.floor(+$('as-a').value) || 0;
  const err = !name ? 'Enter the subject’s name.' : cur().subs.some(s => s.name.toLowerCase() === name.toLowerCase()) ? `${name} is already in your list.` : held < 0 || att < 0 ? 'Counts can’t be negative.' : att > held ? 'Attended can’t be more than held.' : '';
  if (err) { $('as-e').textContent = err; return; }
  act(() => { cur().subs.push({ id: uid(), name, held, att, pr: 2 }); S.own = 1; }, `${name} added`); $('as-n').focus();
});
document.addEventListener('change', e => { const i = e.target.id; if (i !== 'auOn' && i !== 'auAt') return; autoCfg(); if (i === 'auOn') S.auto.on = e.target.checked ? 1 : 0; else S.auto.at = e.target.value || '19:00'; all(); });
document.addEventListener('change', e => { if (e.target.id !== 'thm') return; const v = e.target.value; try { if (v) localStorage.setItem('ss-theme', v); else localStorage.removeItem('ss-theme'); } catch (x) {} if (v) root_.dataset.theme = v; else delete root_.dataset.theme; });
$('t-plan').addEventListener('input', e => { const id = e.target.dataset.planN; if (id) { S.plan[id] = Math.max(0, Math.floor(+e.target.value) || 0); save(); pp(); } });
$('t-sub').addEventListener('toggle', e => { const id = e.target.dataset && e.target.dataset.sub; if (!id) return; if (e.target.open) openSub = id; else if (openSub === id) openSub = null; }, true);

/* ---------- Offline and a new day while the app stays open ---------- */
const net = () => document.body.classList.toggle('offline', !navigator.onLine); net();
addEventListener('offline', net); addEventListener('online', net);
let lastDay = today();
document.addEventListener('visibilitychange', () => { if (document.hidden || lastDay === today()) return; if (dayK === lastDay) dayK = today(); lastDay = today(); all(); });
document.addEventListener('visibilitychange', autoTick); setInterval(autoTick, 60e3);
addEventListener('DOMContentLoaded', () => autoMark()); // after academic.js, which knows the holidays and exam days
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

cal.sel = today(); paintTheme();
if (unusedExample()) { S.clean = 1; act(clearExample, 'Example subjects removed'); } else all();
follow();
})();
