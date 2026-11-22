/* Skip Smart – academic data (Rules → "Your academic data").
   Students upload their timetable, holiday calendar and exam dates; the calendar, class counts,
   dashboard, skip budget, exam mode and timetable view are then rebuilt from that data.
   Like site-extras.js this is an add-on: index.html is not changed. It extends the app's own
   functions (rDash, rRules, rTT) and replaces rCal and exam with holiday/exam-aware versions.
   Data is kept per semester in S.sems[sem].acad, so it saves and syncs with everything else. */
(() => {
'use strict';
if (typeof cur !== 'function' || !document.getElementById('t-rules')) return;

/* ---------- small helpers ---------- */
const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const fromY = s => new Date(s + 'T00:00');
const addD = (s, n) => { const d = fromY(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const diff = (a, b) => Math.round((fromY(b) - fromY(a)) / 864e5);
const fmt = s => fromY(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtY = s => fromY(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const rng = (a, b) => !b || a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : /(s|x|ch|sh)$/.test(w) ? 'es' : 's'}`;
const isD = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
const KT = { timetable: 'Timetable', holidays: 'Holiday calendar', exams: 'Exam dates' };
const DAYN = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
let SRV = false, AI = false, msg = null; // server reachable, smart reader (photos/PDF) enabled, last result message

/* ---------- per-semester academic data ---------- */
function A() {
  const c = cur(), a = c.acad || (c.acad = {});
  a.holidays = a.holidays || []; a.exams = a.exams || []; a.src = a.src || {};
  if (a.start === undefined) a.start = ''; if (a.end === undefined) a.end = ''; if (a.examBlocks === undefined) a.examBlocks = true;
  return a;
}
const hasAny = () => { const a = A(); return !!(a.start || a.end || a.holidays.length || a.exams.length || a.src.timetable); };
const inR = (k, a, b) => a && k >= a && k <= (b || a);
const holOn = k => A().holidays.find(h => inR(k, h.start, h.end));
const exOn = k => A().exams.filter(e => inR(k, e.start, e.end));
/* What kind of day is k: outside the semester, holiday, exam day (no classes) or a normal class day */
function kind(k) {
  const a = A();
  if (holOn(k)) return 'hol';
  if (a.examBlocks && exOn(k).some(e => e.noClasses !== false)) return 'exam';
  if ((a.start && k < a.start) || (a.end && k > a.end)) return 'off';
  return 'class';
}
/* Subject ids of the classes scheduled on day k (one entry per timetable slot) */
const idsOn = k => kind(k) === 'class' ? (cur().tt[D[fromY(k).getDay()]] || []) : [];
function sched(from, to) {
  const by = {}; let n = 0, days = 0;
  if (!isD(from) || !isD(to) || from > to) return { by, n, days };
  for (let k = from, i = 0; k <= to && i < 900; k = addD(k, 1), i++) { const ids = idsOn(k); if (ids.length) days++; ids.forEach(id => { by[id] = (by[id] || 0) + 1; n++; }); }
  return { by, n, days };
}
const ready = () => { const a = A(); return isD(a.start) && isD(a.end) && (cur().slots || []).length > 0; };
const remaining = () => { const a = A(), t = today(); return sched(t > a.start ? t : a.start, a.end); };
const nextOf = list => list.filter(e => (e.end || e.start) >= today()).sort((x, y) => x.start < y.start ? -1 : 1)[0];

/* ---------- Calendar (replaces rCal): holidays, exams, semester range and class counts ---------- */
rCal = function () {
  const c = cur(), first = new Date(cal.y, cal.m, 1).getDay(), n = new Date(cal.y, cal.m + 1, 0).getDate(), t = today(), mName = new Date(cal.y, cal.m).toLocaleString([], { month: 'long' });
  let g = D.map(d => `<div class="h">${d}</div>`).join('') + '<div class="e"></div>'.repeat(first), cl = 0, hd = 0, ed = 0;
  for (let d = 1; d <= n; d++) {
    const k = key(cal.y, cal.m, d), v = Object.values(c.days[k] || {}), mark = v.includes('A') ? 'A' : v.includes('P') ? 'P' : '', kd = kind(k), ids = idsOn(k), ex = exOn(k), h = holOn(k);
    if (kd === 'class') cl += ids.length; if (kd === 'hol') hd++; if (kd === 'exam') ed++;
    const tag = kd === 'hol' ? 'ac-hol' : kd === 'exam' ? 'ac-ex' : kd === 'off' ? 'ac-off' : ex.length ? 'ac-ex2' : '';
    const note = h ? h.name : ex.length ? ex.map(e => e.name).join(', ') : kd === 'off' ? 'outside semester' : ids.length ? pl(ids.length, 'class') : '';
    g += `<button type="button" class="${mark} ${tag} ${k === t ? 'ac-today' : ''} ${cal.sel == k ? 'sel' : ''}" aria-pressed="${cal.sel == k}" title="${esc(note)}" aria-label="${d} ${mName}${note ? ', ' + esc(note) : ''}${mark == 'P' ? ', present' : mark == 'A' ? ', absent' : ''}" onclick="cal.sel='${k}';rCal()">${d}${ids.length && !mark ? `<small class="ac-n">${ids.length}</small>` : ''}</button>`;
  }
  let day = '';
  if (cal.sel) {
    const k = cal.sel, wd = D[fromY(k).getDay()], kd = kind(k), ex = exOn(k), h = holOn(k);
    const list = c.subs.filter(s => (c.tt[wd] || []).includes(s.id));
    const marked = c.subs.filter(s => (c.days[k] || {})[s.id]);
    const row = s => { const v = (c.days[k] || {})[s.id]; return `<div class="row" style="margin:6px 0;align-items:center"><span style="min-width:150px">${esc(s.name)}</span><button class="a ${v == 'P' ? '' : 's2'}" onclick="mk('${s.id}','P')">Present</button><button class="a ${v == 'A' ? 'x' : 's2'}" onclick="mk('${s.id}','A')">Absent</button><button class="a s2" onclick="mk('${s.id}','')">Clear</button></div>`; };
    let body = '';
    if (kd === 'hol') body = `<div class="alert ac-a-hol">Holiday: ${esc(h.name)}${h.end ? ` (${rng(h.start, h.end)})` : ''}. No classes.</div>` + marked.map(row).join('');
    else if (kd === 'exam') body = `<div class="alert ac-a-ex">Exam day: ${ex.map(e => esc(e.name + (e.subject ? ' (' + e.subject + ')' : ''))).join(', ')}. Regular classes are off.</div>` + marked.map(row).join('');
    else if (kd === 'off') body = `<p class="m">Outside your semester (${A().start ? fmtY(A().start) : '?'} – ${A().end ? fmtY(A().end) : '?'}).</p>` + marked.map(row).join('');
    else body = (ex.length ? `<div class="alert ac-a-ex">${ex.map(e => esc(e.name + (e.subject ? ' (' + e.subject + ')' : ''))).join(', ')}</div>` : '') + (list.length ? list.map(row).join('') : '<p class="m">No classes on this day in your timetable.</p>');
    day = `<div class="card"><h3>${k} (${wd})</h3>${body}</div>`;
  }
  const a = A();
  $('t-cal').innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><button class="a s2" onclick="mv(-1)" aria-label="Previous month">‹</button><b>${new Date(cal.y, cal.m).toLocaleString([], { month: 'long', year: 'numeric' })}</b><button class="a s2" onclick="mv(1)" aria-label="Next month">›</button></div>
<p class="m" style="margin:8px 0 0;text-align:center">${pl(cl, 'class')} · ${pl(hd, 'holiday')} · ${pl(ed, 'exam day')} this month</p><div class="cal" style="margin-top:10px">${g}</div>
<div class="ac-leg m"><span><i class="ac-k-p"></i>Present</span><span><i class="ac-k-a"></i>Absent</span><span><i class="ac-k-h"></i>Holiday</span><span><i class="ac-k-e"></i>Exam</span><span><i class="ac-k-o"></i>Outside semester</span><span><b>3</b> = classes that day</span></div><p class="m">Tap a date to mark attendance.</p></div>${day}
<div class="card"><p class="m">Class days come from your <b>Timetable</b> tab. Holidays, exams and semester dates come from <b>Rules → Your academic data</b>${hasAny() ? '' : ' (nothing uploaded yet)'}.</p>${hasAny() ? upcoming(30) : `<button class="a s2" type="button" onclick="show('rules');document.getElementById('acCard').scrollIntoView({behavior:'smooth'})">Upload holidays &amp; exams</button>`}</div>`;
};

function upcoming(days) {
  const t = today(), end = addD(t, days), a = A(), it = [];
  a.holidays.forEach(h => { if ((h.end || h.start) >= t && h.start <= end) it.push([h.start, h.end, 'Holiday', 'ac-p-hol', h.name]); });
  a.exams.forEach(e => { if ((e.end || e.start) >= t && e.start <= end) it.push([e.start, e.end, 'Exam', 'ac-p-ex', e.name + (e.subject ? ' · ' + e.subject : '')]); });
  if (isD(a.end) && a.end >= t && a.end <= end) it.push([a.end, '', 'Semester', 'mm', 'Last day of classes']);
  if (!it.length) return `<p class="m">Nothing in the next ${days} days.</p>`;
  it.sort((x, y) => x[0] < y[0] ? -1 : 1);
  return `<h3 style="margin-top:12px">Coming up</h3><ul class="ac-up">${it.map(x => `<li><span class="m">${rng(x[0], x[1])}</span> <span class="pill ${x[3]}">${x[2]}</span> ${esc(x[4])} <span class="m">· ${x[0] <= t ? 'now' : 'in ' + pl(diff(t, x[0]), 'day')}</span></li>`).join('')}</ul>`;
}

/* ---------- Exam mode (replaces exam): skips holidays/exam days, uses the next uploaded exam ---------- */
exam = function () {
  const t = today(), nx = nextOf(A().exams);
  let date = S.exam, label = '';
  if ((!date || date <= t) && nx) { date = nx.start; label = `<p class="m" style="margin:0 0 6px">Next exam from your exam dates: <b>${esc(nx.name)}</b> on ${fmtY(nx.start)}</p>`; }
  if (!date) return '<p class="m">Set a date, or upload your exam dates in Rules, to see how many classes you must attend until then.</p>';
  const dl = diff(t, date); if (dl <= 0) return '<p class="m">That date has passed.</p>';
  const n = sched(t, addD(date, -1)).n;
  if (!n) return label + `<p><b>${dl}</b> days left. ${(cur().slots || []).length ? 'No classes are scheduled before then (holidays / exams / semester end).' : 'Fill the timetable to count upcoming classes.'}</p>`;
  const { h, a } = tot(), need = Math.max(0, Math.ceil(T() * (h + n) / 100 - 1e-9) - a);
  return label + (need > n ? `<p><b>${dl}</b> days · ${n} classes left.<br>Even attending all, you'll reach only <b>${f1(pc(a + n, h + n))}</b>.</p>` : `<p><b>${dl}</b> days · ${n} classes left (holidays and exam days excluded).<br>Attend at least <b>${need}</b>, skip at most <b>${n - need}</b> to end at ${T()}%.</p>`);
};

/* ---------- Dashboard: auto class total + "Semester at a glance" ---------- */
const _rDash = rDash;
rDash = function () {
  let auto = null;
  if (ready()) { auto = tot().h + remaining().n; cur().total = Math.max(1, auto); }
  _rDash();
  const box = $('t-dash'), g = box.querySelector('.g');
  if (auto != null) {
    const inp = box.querySelector('input[type=number]');
    if (inp) { inp.disabled = true; const lb = inp.previousElementSibling; if (lb && lb.tagName === 'LABEL') lb.textContent = 'Total classes this semester (from your timetable & calendar)'; inp.insertAdjacentHTML('afterend', '<span class="m" style="display:block;margin-top:4px">Classes held so far + classes still scheduled. Change it in Rules → Your academic data.</span>'); }
  }
  if (g) g.insertAdjacentHTML('afterend', hasAny() ? glance() : `<div class="card ac-nudge"><div><b>Make Skip Smart match your college</b><p class="m" style="margin:4px 0 0">Upload your timetable, holiday calendar and exam dates. Your calendar, class counts and skip budget will update from them.</p></div><button class="a" type="button" onclick="show('rules');document.getElementById('acCard').scrollIntoView({behavior:'smooth'})">Upload in Rules</button></div>`);
};
function glance() {
  const a = A(), t = today(), r = ready() ? remaining() : null, nh = nextOf(a.holidays), ne = nextOf(a.exams), c = cur();
  const prog = isD(a.start) && isD(a.end) ? Math.min(100, Math.max(0, diff(a.start, t) / Math.max(1, diff(a.start, a.end)) * 100)) : null;
  const subs = r ? c.subs.map(s => { const x = st(s), rem = r.by[s.id] || 0, can = Math.floor(x.a + rem - T() / 100 * (x.h + rem) + 1e-9); return { s, x, rem, can }; }).filter(o => o.rem || o.x.h) : [];
  return `<div class="card ac-glance"><h3>Semester at a glance · from your academic data</h3><div class="ac-4">
<div><div class="m">Semester</div><div class="k">${prog == null ? '—' : Math.round(prog) + '%'}</div><div class="m">${isD(a.start) ? fmtY(a.start) : '?'} – ${isD(a.end) ? fmtY(a.end) : '?'}</div>${prog == null ? '' : `<div class="bar" style="margin:8px 0 0"><i style="width:${prog}%;background:var(--p)"></i></div>`}</div>
<div><div class="m">Classes still scheduled</div><div class="k">${r ? r.n : '—'}</div><div class="m">${r ? `on ${pl(r.days, 'class day')}` : (cur().slots || []).length ? 'Set semester dates in Rules' : 'Upload your timetable'}</div></div>
<div><div class="m">Next holiday</div><div class="k">${nh ? (nh.start <= t ? 'Today' : pl(diff(t, nh.start), 'day')) : '—'}</div><div class="m">${nh ? esc(nh.name) + ' · ' + rng(nh.start, nh.end) : 'None uploaded'}</div></div>
<div><div class="m">Next exam</div><div class="k">${ne ? (ne.start <= t ? 'Today' : pl(diff(t, ne.start), 'day')) : '—'}</div><div class="m">${ne ? esc(ne.name) + ' · ' + rng(ne.start, ne.end) : 'None uploaded'}</div></div></div>
${subs.length ? `<div class="tw" style="margin-top:12px"><table class="ac-t"><thead><tr><th scope="col">Subject</th><th scope="col">Now</th><th scope="col">Classes left</th><th scope="col">If you attend all</th><th scope="col">Can still skip this semester</th></tr></thead><tbody>${subs.map(o => `<tr><td>${esc(o.s.name)}</td><td>${f1(pc(o.x.a, o.x.h))}</td><td>${o.rem}</td><td>${f1(pc(o.x.a + o.rem, o.x.h + o.rem))}</td><td>${o.can >= 0 ? `<span class="pill ${o.can <= 1 ? 'w' : 'ok'}">${pl(o.can, 'class')}</span>` : `<span class="pill d">Can't reach ${T()}%</span>`}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
}

/* ---------- Timetable view: mark holidays / exams on the week's day headers ---------- */
const _rTT = rTT;
rTT = function () {
  _rTT();
  if (!hasAny()) return;
  const L = cur().slots || [], n = new Date(); n.setHours(0, 0, 0, 0);
  const w = n.getDay(), mon = new Date(n); mon.setDate(n.getDate() + (w == 0 ? 1 : 1 - w) + 7 * tv.off);
  const days = WD.filter((d, i) => i < 5 || L.some(x => x.d == d)), hd = document.querySelectorAll('#t-tt .tgh > div'), cols = document.querySelectorAll('#t-tt .dc');
  days.forEach((d, j) => {
    const dt = new Date(mon); dt.setDate(mon.getDate() + WD.indexOf(d)); const k = ymd(dt), kd = kind(k), h = holOn(k), ex = exOn(k);
    const tag = kd === 'hol' ? `<span class="pill ac-p-hol" title="${esc(h.name)}">Holiday</span>` : kd === 'exam' || ex.length ? `<span class="pill ac-p-ex" title="${esc(ex.map(e => e.name).join(', '))}">Exam</span>` : kd === 'off' ? '<span class="pill mm">No term</span>' : '';
    if (tag && hd[j + 1]) hd[j + 1].insertAdjacentHTML('beforeend', '<br>' + tag);
    if (kd !== 'class' && cols[j]) cols[j].classList.add('ac-dim');
  });
};

/* ---------- Rules: the upload section ---------- */
const _rRules = rRules;
rRules = function () {
  _rRules();
  $('t-rules').insertAdjacentHTML('afterbegin', rulesCard());
};
function rulesCard() {
  const a = A(), c = cur(), sl = c.slots || [], src = k => a.src[k] ? `<br><span class="m">From ${esc(a.src[k].name)} · ${new Date(a.src[k].at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>` : '';
  const ne = nextOf(a.exams), subjN = new Set(sl.map(x => x.name.toLowerCase())).size;
  const hint = k => !SRV ? (k === 'timetable' ? 'CSV or text file' : 'CSV, text or .ics file') : AI ? `Photo, PDF, Excel, CSV${k === 'timetable' ? '' : ', .ics'}` : `Excel, CSV${k === 'timetable' ? '' : ', .ics'} (photo/PDF reading is not switched on)`;
  const block = (k, title, status) => `<div class="ac-b" data-drop="${k}"><b>${title}</b><p class="m" style="margin:6px 0 10px">${status}</p><div class="row"><button class="a" type="button" data-ac="up" data-k="${k}">Upload file</button><button class="a s2" type="button" data-ac="paste" data-k="${k}">Paste text</button><button class="a s2" type="button" data-ac="edit" data-k="${k}">${k === 'timetable' ? 'Edit' : 'Add / edit'}</button></div><p class="m" style="margin:8px 0 0">${hint(k)} · or drop a file here</p></div>`;
  return `<div class="card ac-card" id="acCard"><h3>Your academic data · ${esc(S.sem)}</h3>
<p class="m" style="margin-top:0">Upload your timetable, holiday calendar and exam dates. You check what was read, then apply it. Skip Smart then rebuilds your <b>calendar</b>, counts your <b>classes</b> (held, remaining, per subject), and updates the <b>dashboard</b>, skip budget, exam mode and timetable.</p>
${msg ? `<div class="alert ${msg.ok ? 's' : ''}" role="status">${msg.text}${msg.ok && msg.held ? ` <button class="a s2" type="button" data-ac="held">Count classes held from timetable</button>` : ''}</div>` : ''}
<div class="row"><div><label for="acS">Semester starts</label><input type="date" id="acS" value="${esc(a.start)}"></div><div><label for="acE">Last day of classes</label><input type="date" id="acE" value="${esc(a.end)}"></div><label class="ac-ck"><input type="checkbox" id="acX" ${a.examBlocks ? 'checked' : ''}> No regular classes on exam days</label></div>
<div class="ac-g">
${block('timetable', 'Timetable', sl.length ? `<b>${pl(sl.length, 'class')}</b> a week · ${pl(subjN, 'subject')} · ${WD.filter(d => sl.some(x => x.d == d)).join(', ')}${src('timetable')}` : 'Not uploaded yet')}
${block('holidays', 'Holiday calendar', a.holidays.length ? `<b>${pl(a.holidays.length, 'holiday')}</b> · ${a.holidays.reduce((s, h) => s + diff(h.start, h.end || h.start) + 1, 0)} days off${src('holidays')}` : 'Not uploaded yet')}
${block('exams', 'Exam dates', a.exams.length ? `<b>${pl(a.exams.length, 'exam')}</b>${ne ? ` · next: ${esc(ne.name)} on ${fmt(ne.start)}` : ''}${src('exams')}` : 'Not uploaded yet')}
</div>
<div class="row" style="align-items:center"><button class="a s2" type="button" data-ac="held" ${isD(a.start) && sl.length ? '' : 'disabled'}>Count classes held from timetable</button><span class="m" style="flex:1;min-width:200px">Sets each subject's “Held” in the Subjects tab from your timetable, semester start, holidays and exams.</span>${hasAny() ? '<button class="a x" type="button" data-ac="clear">Clear holidays, exams &amp; dates</button>' : ''}</div>
<details style="margin-top:12px"><summary class="m" style="cursor:pointer">Which files work?</summary><ul class="m">
<li><b>Photo, screenshot or PDF</b> of your timetable or college calendar is read automatically${AI ? '' : ' (when the site owner has switched on the smart reader)'}.</li>
<li><b>Excel / CSV timetable</b>: columns <code>Day, Start, End, Subject</code> (optional <code>Code, Room, Faculty</code>), e.g. <code>Mon, 09:10, 10:10, Digital Logic</code>. A grid with days as rows and time slots as column headings also works.</li>
<li><b>Holidays</b>: <code>Date, End date (optional), Name</code>. <b>Exams</b>: <code>Date, End date, Exam, Subject</code>. Dates like <code>2026-12-14</code>, <code>14/12/2026</code> or <code>14 Dec</code> work.</li>
<li><b>.ics</b> calendar exports (Google Calendar, Outlook) work for holidays and exams.</li></ul></details>
<input type="file" id="acFile" hidden accept="image/*,.pdf,.csv,.tsv,.txt,.ics,.xlsx,.xls"></div>`;
}

/* ---------- parsing (CSV / text / .ics are read in the browser) ---------- */
function nDay(s) { s = String(s || '').trim().toLowerCase().slice(0, 3); return DAYN[s] || null; }
function nTime(v) {
  if (v == null || v === '') return '';
  let s = String(v).trim().toLowerCase();
  if (/^0?\.\d+$/.test(s) || (/^\d*\.\d+$/.test(s) && +s < 1)) { const m = Math.round(+s * 1440); return `${p2(Math.floor(m / 60) % 24)}:${p2(m % 60)}`; } // Excel time
  s = s.replace(/\./g, ':').replace(/\s+/g, '');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?(am|pm)?$/); if (!m) return '';
  let h = +m[1]; const mi = +(m[2] || 0);
  if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0;
  if (!m[3] && h >= 1 && h <= 6 && m[1].length === 1) h += 12; // "2:15" in a college timetable = 14:15
  return h < 24 && mi < 60 ? `${p2(h)}:${p2(mi)}` : '';
}
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function inferYear(mo, d) { const now = new Date(); let y = now.getFullYear(); if ((now - new Date(y, mo, d)) / 864e5 > 200) y++; return y; }
function pDate(s) {
  if (s == null) return null; s = String(s).trim().replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null; let m;
  const ok = (y, mo, d) => { const dt = new Date(y, mo, d); return dt.getMonth() === mo && dt.getDate() === d ? ymd(dt) : null; };
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ok(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/))) { let y = +m[3]; if (y < 100) y += 2000; return ok(y, +m[2] - 1, +m[1]); } // Indian DD/MM/YYYY
  if ((m = s.match(/^(?:[a-z]+ )?(\d{1,2})[-\s]([a-z]{3,})[-\s]?(\d{2,4})?$/i))) { const mo = MON3.indexOf(m[2].slice(0, 3).toLowerCase()); if (mo < 0) return null; let y = m[3] ? +m[3] : inferYear(mo, +m[1]); if (y < 100) y += 2000; return ok(y, mo, +m[1]); }
  if ((m = s.match(/^(?:[a-z]+ )?([a-z]{3,})\s(\d{1,2})(?:\s(\d{4}))?$/i))) { const mo = MON3.indexOf(m[1].slice(0, 3).toLowerCase()); if (mo < 0) return null; return ok(m[3] ? +m[3] : inferYear(mo, +m[2]), mo, +m[2]); }
  if (/^\d{5}(\.0+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); return ok(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); } // Excel serial date
  return null;
}
function splitCSV(text) {
  const sep = text.includes('\t') ? '\t' : ',', rows = []; let row = [], c0 = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c0 += '"'; i++; } else q = false; } else c0 += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(c0.trim()); c0 = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(c0.trim()); rows.push(row); row = []; c0 = ''; }
    else c0 += ch; }
  row.push(c0.trim()); rows.push(row); return rows.filter(r => r.some(Boolean));
}
const SKIP = /^(-+|—|–|lunch.*|.*break|free|recess|x|nil|library|sports|tea)$/i;
const splitT = s => String(s || '').split(/\s*(?:-|–|—|\bto\b)\s*/i);
function slot(d, s, e, name, code, room, fac) {
  name = String(name || '').trim(); code = String(code || '').trim();
  const m = /^([A-Z]{2,5}\s?\d{3,5}[A-Z]?)\s*[-–:|]?\s*(.+)$/.exec(name); if (m && !code) { code = m[1]; name = m[2]; }
  return { d, s: nTime(s), e: nTime(e), code, name, room: String(room || '').trim(), fac: String(fac || '').trim() };
}
function mergeAdj(list) { // a 2-hour lab split over two grid cells is one class in Skip Smart
  const out = []; list.sort((x, y) => WD.indexOf(x.d) - WD.indexOf(y.d) || (x.s < y.s ? -1 : 1));
  list.forEach(x => { const p = out[out.length - 1]; if (p && p.d === x.d && p.name === x.name && p.e && p.e === x.s) p.e = x.e; else out.push(x); });
  return out;
}
function ttFromRows(rows) {
  if (!rows || rows.length < 2) return null;
  const hdr = rows[0].map(c => String(c).toLowerCase()), out = [];
  const di = hdr.findIndex(c => /^day/.test(c)), si = hdr.findIndex(c => /subject|course|class|paper|name/.test(c));
  if (di >= 0 && si >= 0) {
    const f = re => hdr.findIndex(c => re.test(c)), a = f(/start|from|begin/), b = f(/^end|^to\b|until|finish/), ti = f(/^time|slot|period|timing/), ci = f(/code/), ri = f(/room|venue|hall|class ?room/), fi_ = f(/faculty|teacher|staff|lecturer|prof/);
    rows.slice(1).forEach(r => { const d = nDay(r[di]); if (!d || !r[si] || SKIP.test(r[si])) return; let s = a >= 0 ? r[a] : '', e = b >= 0 ? r[b] : ''; if (ti >= 0 && !s) [s, e] = splitT(r[ti]); out.push(slot(d, s, e, r[si], ci >= 0 ? r[ci] : '', ri >= 0 ? r[ri] : '', fi_ >= 0 ? r[fi_] : '')); });
    return out.length ? out : null;
  }
  if (rows.slice(1).some(r => nDay(r[0]))) { // grid: days down, time slots across
    const tms = rows[0].slice(1).map(splitT);
    rows.slice(1).forEach(r => { const d = nDay(r[0]); if (!d) return; r.slice(1).forEach((c, i) => { if (c && !SKIP.test(c)) out.push(slot(d, (tms[i] || [])[0], (tms[i] || [])[1], c)); }); });
    return out.length ? mergeAdj(out) : null;
  }
  const dc = rows[0].map(nDay); // grid: days across, time slots down
  if (dc.filter(Boolean).length >= 3) { rows.slice(1).forEach(r => { const tm = splitT(r[0]); r.forEach((c, i) => { if (dc[i] && c && !SKIP.test(c)) out.push(slot(dc[i], tm[0], tm[1], c)); }); }); return out.length ? mergeAdj(out) : null; }
  return null;
}
const HDR = /^(date|dates|from|to|start|end|day|days|name|holiday|holidays|exam|exams|subject|occasion|event|description|s\.? ?no\.?|sl\.? ?no\.?|\d{1,3}|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)$/i;
function evFromRows(rows, isEx) {
  const out = [];
  (rows || []).forEach(r => { const ds = [], tx = []; r.forEach(c => { const d = pDate(c); if (d) ds.push(d); else if (c && !HDR.test(String(c).trim())) tx.push(String(c).trim()); });
    if (ds.length) out.push({ name: tx[0] || '', subject: isEx ? (tx[1] || '') : undefined, start: ds[0], end: ds[1] && ds[1] > ds[0] ? ds[1] : '', noClasses: true }); });
  return out.length ? out : null;
}
function parseICS(text) {
  const ev = []; let c0 = null; const dt = v => { const m = /(\d{4})(\d\d)(\d\d)/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
  text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).forEach(l => {
    if (l === 'BEGIN:VEVENT') c0 = {}; else if (l === 'END:VEVENT') { if (c0 && c0.start) ev.push(c0); c0 = null; }
    else if (c0) { const i = l.indexOf(':'), k = l.slice(0, i), v = l.slice(i + 1);
      if (k.startsWith('DTSTART')) { c0.start = dt(v); c0.allDay = /VALUE=DATE/.test(k) || /^\d{8}$/.test(v); } else if (k.startsWith('DTEND')) c0.endRaw = dt(v); else if (k === 'SUMMARY') c0.name = v.replace(/\\,/g, ',').replace(/\\n/gi, ' '); } });
  return ev.map(e => { let end = e.endRaw; if (end && e.allDay) end = addD(end, -1); return { name: e.name || '', start: e.start, end: end && end > e.start ? end : '', noClasses: true }; });
}
const isExamName = n => /exam|test|mid.?sem|end.?sem|semester end|viva|practical|quiz|assessment|\bcia\b|internal|\bsee\b|\bcie\b/i.test(n || '');
function fromAI(k, j) {
  const ex = { start: pDate(j.semesterStart) || '', end: pDate(j.semesterEnd) || '' };
  if (k === 'timetable') return { draft: (j.timetable || []).map(x => slot(nDay(x.day), x.start, x.end, x.subject, x.code, x.room, x.faculty)).filter(x => x.d), ex, note: j.notes };
  const ev = l => (l || []).map(e => ({ name: e.name || '', subject: e.subject || '', start: pDate(e.start) || '', end: pDate(e.end) || '', noClasses: e.noClasses !== false }));
  if (k === 'holidays') { ex.exams = ev(j.exams); return { draft: ev(j.holidays), ex, note: j.notes }; }
  ex.holidays = ev(j.holidays); return { draft: ev(j.exams), ex, note: j.notes };
}

/* ---------- reading files ---------- */
async function post(body) {
  const fd = body instanceof FormData;
  let r; try { r = await fetch('/api/academic/read', { method: 'POST', credentials: 'same-origin', body: fd ? body : JSON.stringify(body), headers: fd ? {} : { 'Content-Type': 'application/json' } }); }
  catch (e) { throw new Error('Network error. Check your connection and try again.'); }
  let d = {}; try { d = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(d.error || 'Could not read that file.');
  return d;
}
async function shrink(f) { // phone photos are large; send at most ~2000px JPEG
  try { const bmp = await createImageBitmap(f); let sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)); if (sc === 1 && f.size < 3.5e6) return f;
    for (let q = .85; q > .4; q -= .15) { const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); if (b && b.size < 4.5e6) return b; sc *= .8; }
  } catch (e) {} return f;
}
function local(k, text) {
  if (k !== 'timetable' && /BEGIN:VEVENT/.test(text)) { const ev = parseICS(text); if (!ev.length) return null; const ex = ev.filter(e => isExamName(e.name)), ho = ev.filter(e => !isExamName(e.name));
    return k === 'exams' ? { draft: ex.length ? ex : ev, ex: { holidays: ex.length ? ho : [] } } : { draft: ho, ex: { exams: ex } }; }
  const rows = splitCSV(text), d = k === 'timetable' ? ttFromRows(rows) : evFromRows(rows, k === 'exams');
  return d ? { draft: d, ex: {} } : null;
}
async function readText(k, text, src) {
  const l = local(k, text); if (l) return review(k, l, src, `Read from ${src}.`);
  if (!AI) throw new Error(`Couldn't recognise that ${KT[k].toLowerCase()}. Use the layout shown under “Which files work?”, or type it in with ${k === 'timetable' ? 'Edit' : 'Add / edit'}.`);
  dlgLoading(src, 'Reading the text…');
  const r = await post({ kind: k, today: today(), text }); return review(k, fromAI(k, r.data), src);
}
async function readFile(k, f) {
  const n = f.name.toLowerCase(); dlgLoading(f.name, 'Opening file…');
  try {
    if (/\.(csv|tsv|txt|ics)$/.test(n) || /^text\//.test(f.type)) return await readText(k, await f.text(), f.name);
    const img = /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/.test(n), pdf = f.type === 'application/pdf' || /\.pdf$/.test(n), xl = /\.xlsx?$/.test(n);
    if (!img && !pdf && !xl) throw new Error('That file type is not supported. Use a photo, PDF, Excel, CSV, .ics or text file (save Word files as PDF first).');
    if (!SRV) throw new Error('Reading Excel files, photos and PDFs needs the Skip Smart server. Use a CSV file or paste the text instead.');
    if ((img || pdf) && !AI) throw new Error('Reading photos and PDFs is not switched on for this website. Upload an Excel or CSV file, paste the text, or type it in.');
    const fd = new FormData(); fd.append('kind', k); fd.append('today', today());
    fd.append('file', img ? await shrink(f) : f, img ? f.name.replace(/\.\w+$/, '') + '.jpg' : f.name);
    dlgLoading(f.name, img || pdf ? 'Reading your ' + KT[k].toLowerCase() + '… this can take up to a minute.' : 'Reading spreadsheet…');
    const r = await post(fd);
    if (r.rows) { const t = r.rows.map(x => x.map(c => /[",]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\n'); return await readText(k, t, f.name); }
    return review(k, fromAI(k, r.data), f.name);
  } catch (e) { dlgError(k, e.message); }
}

/* ---------- review dialog ---------- */
const dlg = document.createElement('dialog'); dlg.className = 'ac-dlg'; dlg.setAttribute('aria-labelledby', 'ac-t'); document.body.append(dlg);
let R = null; // current review: {k, draft, ex, src, note, mode, useSem, useEx}
const shell = (title, body) => { dlg.innerHTML = `<div class="ac-top"><h2 id="ac-t">${title}</h2><button class="ac-x" type="button" data-ac="close" aria-label="Close">×</button></div>${body}`; if (!dlg.open) dlg.showModal(); };
function dlgLoading(src, text) { shell('Reading ' + esc(src), `<div class="ac-load" role="status"><span class="ac-spin" aria-hidden="true"></span>${esc(text)}</div>`); }
function dlgError(k, text) { R = { k }; shell(KT[k], `<div class="alert" role="alert">${esc(text)}</div><div class="row"><button class="a s2" type="button" data-ac="paste" data-k="${k}">Paste text instead</button><button class="a" type="button" data-ac="edit" data-k="${k}">Type it in</button></div>`); }
function dlgPaste(k) { R = { k }; shell('Paste your ' + KT[k].toLowerCase(), `<p class="m">Paste it as text — copied from a website, PDF, WhatsApp message or spreadsheet.</p><label for="acPaste">${KT[k]}</label><textarea id="acPaste" rows="8" placeholder="${k === 'timetable' ? 'Day, Start, End, Subject&#10;Mon, 09:10, 10:10, Digital Logic' : '15/08/2026, Independence Day&#10;07/11/2026, 11/11/2026, Diwali break'}"></textarea><div class="row" style="margin-top:12px"><button class="a" type="button" data-ac="readpaste">Read text</button><button class="a s2" type="button" data-ac="close">Cancel</button></div>`); }
function review(k, res, src, note) {
  const d = res.draft || [];
  if (k === 'timetable') d.sort((x, y) => WD.indexOf(x.d) - WD.indexOf(y.d) || ((x.s || '99') < (y.s || '99') ? -1 : 1));
  R = { k, draft: d, ex: res.ex || {}, src, note: res.note ? String(res.note) : note || '', mode: 'replace', useSem: true, useEx: true, dropOld: true };
  if (k !== 'timetable' && !R.draft.length) R.draft.push({ name: '', subject: '', start: '', end: '', noClasses: true });
  drawReview();
}
function drawReview() {
  const { k, draft, ex } = R, a = A(), isEx = k === 'exams';
  let h = R.note ? `<p class="m">${esc(R.note)}</p>` : '';
  if (k === 'timetable') {
    const names = [...new Set(draft.map(x => x.name).filter(Boolean))];
    h += `<p class="m">${pl(draft.length, 'class')} a week · ${pl(names.length, 'subject')}. One row = one class you get attendance for (a 2-hour lab is one row). Spell each subject the same way every time.</p><datalist id="acSubs">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
<div class="tw"><table class="ac-t ac-ed"><thead><tr><th scope="col">Day</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Code</th><th scope="col">Subject</th><th scope="col">Room</th><th scope="col">Faculty</th><th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody>
${draft.map((x, i) => `<tr><td><select data-r="${i}" data-f="d" aria-label="Day">${WD.map(d => `<option ${x.d === d ? 'selected' : ''}>${d}</option>`).join('')}</select></td><td><input type="time" data-r="${i}" data-f="s" value="${esc(x.s)}" aria-label="Start"></td><td><input type="time" data-r="${i}" data-f="e" value="${esc(x.e)}" aria-label="End"></td><td><input type="text" data-r="${i}" data-f="code" value="${esc(x.code)}" aria-label="Code" style="width:96px"></td><td><input type="text" list="acSubs" data-r="${i}" data-f="name" value="${esc(x.name)}" aria-label="Subject" style="min-width:200px"></td><td><input type="text" data-r="${i}" data-f="room" value="${esc(x.room)}" aria-label="Room" style="width:96px"></td><td><input type="text" data-r="${i}" data-f="fac" value="${esc(x.fac)}" aria-label="Faculty" style="width:120px"></td><td><button class="a x" type="button" data-ac="rdel" data-i="${i}" aria-label="Remove row">✕</button></td></tr>`).join('')}</tbody></table></div>
<button class="a s2" type="button" data-ac="radd" style="margin-top:8px">+ Add class</button>`;
    const gone = cur().subs.filter(s => !names.some(n => n.toLowerCase() === s.name.toLowerCase()));
    if (gone.length) h += `<label class="ac-ck ac-box"><input type="checkbox" data-flag="dropOld" ${R.dropOld ? 'checked' : ''}> Remove ${pl(gone.length, 'subject')} that ${gone.length === 1 ? 'is' : 'are'} not in this timetable: ${gone.slice(0, 5).map(s => esc(s.name)).join(', ')}${gone.length > 5 ? '…' : ''} <span class="m">(their attendance counts are deleted too)</span></label>`;
  } else {
    h += `<div class="tw"><table class="ac-t ac-ed"><thead><tr><th scope="col">${isEx ? 'Exam' : 'Holiday'}</th>${isEx ? '<th scope="col">Subject</th>' : ''}<th scope="col">From</th><th scope="col">To (optional)</th>${isEx ? '<th scope="col">No classes</th>' : ''}<th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody>
${draft.map((x, i) => `<tr><td><input type="text" data-r="${i}" data-f="name" value="${esc(x.name)}" aria-label="Name" style="min-width:180px"></td>${isEx ? `<td><input type="text" data-r="${i}" data-f="subject" value="${esc(x.subject || '')}" aria-label="Subject" style="min-width:140px"></td>` : ''}<td><input type="date" data-r="${i}" data-f="start" value="${esc(x.start)}" aria-label="From"></td><td><input type="date" data-r="${i}" data-f="end" value="${esc(x.end || '')}" aria-label="To"></td>${isEx ? `<td><input type="checkbox" data-r="${i}" data-f="noClasses" ${x.noClasses !== false ? 'checked' : ''} aria-label="No regular classes"></td>` : ''}<td><button class="a x" type="button" data-ac="rdel" data-i="${i}" aria-label="Remove row">✕</button></td></tr>`).join('')}</tbody></table></div>
<button class="a s2" type="button" data-ac="radd" style="margin-top:8px">+ Add ${isEx ? 'exam' : 'holiday'}</button>${isEx ? '<p class="m">Tick “No classes” for exam weeks when lectures stop (mid-sem / end-sem). Leave it off for class tests held during lectures.</p>' : ''}`;
    const n = isEx ? a.exams.length : a.holidays.length;
    if (n) h += `<fieldset style="margin-top:12px"><legend>You already have ${pl(n, isEx ? 'exam' : 'holiday')}</legend><label class="ac-ck"><input type="radio" name="acMode" value="replace" ${R.mode === 'replace' ? 'checked' : ''}> Replace them</label><label class="ac-ck"><input type="radio" name="acMode" value="add" ${R.mode === 'add' ? 'checked' : ''}> Add to them</label></fieldset>`;
  }
  if (ex.start || ex.end) h += `<label class="ac-ck ac-box"><input type="checkbox" data-flag="useSem" ${R.useSem ? 'checked' : ''}> Also set semester dates: <b>${ex.start ? fmtY(ex.start) : '?'} – ${ex.end ? fmtY(ex.end) : '?'}</b></label>`;
  const other = k === 'holidays' ? ex.exams : k === 'exams' ? ex.holidays : null;
  if (other && other.length) h += `<label class="ac-ck ac-box"><input type="checkbox" data-flag="useEx" ${R.useEx ? 'checked' : ''}> Also add the ${pl(other.length, k === 'holidays' ? 'exam' : 'holiday')} found in this file: ${other.slice(0, 3).map(e => esc(e.name)).join(', ')}${other.length > 3 ? '…' : ''}</label>`;
  h += `<p class="err" id="acErr" role="alert"></p><div class="row"><button class="a" type="button" data-ac="apply">Apply to Skip Smart</button><button class="a s2" type="button" data-ac="close">Cancel</button><span class="m">Updates your calendar, class counts and dashboard.</span></div>`;
  shell('Check &amp; apply: ' + KT[k], h);
}
function openEdit(k) {
  const a = A();
  if (k === 'timetable') return review(k, { draft: (cur().slots || []).map(x => ({ d: x.d, s: x.s, e: x.e, code: x.code || '', name: x.name, room: x.room || '', fac: x.fac || '', hl: x.hl })) }, 'manual entry');
  review(k, { draft: (k === 'exams' ? a.exams : a.holidays).map(x => ({ ...x, end: x.end || '', subject: x.subject || '' })) }, 'manual entry');
}

/* ---------- applying ---------- */
function cleanEv(list, isEx) {
  return (list || []).map(r => { const s = pDate(r.start); if (!s) return null; let e = pDate(r.end) || ''; if (e <= s) e = '';
    const o = { name: String(r.name || '').trim() || (isEx ? 'Exam' : 'Holiday'), start: s }; if (e) o.end = e;
    if (isEx) { if (r.subject) o.subject = String(r.subject).trim(); o.noClasses = r.noClasses !== false; } return o; })
    .filter(Boolean).sort((x, y) => x.start < y.start ? -1 : 1);
}
function merge(old, add) { const key = r => r.start + '|' + r.name.toLowerCase(), m = new Map(old.map(r => [key(r), r])); add.forEach(r => m.set(key(r), r)); return [...m.values()].sort((x, y) => x.start < y.start ? -1 : 1); }
function apply() {
  const { k, draft, ex } = R, a = A(), c = cur(), src = { name: R.src || 'manual entry', at: Date.now() }; let text = '', held = false;
  if (k === 'timetable') {
    let bad = 0; const L = [];
    draft.forEach(x => { const s = nTime(x.s), nm = String(x.name || '').trim(); let e = nTime(x.e);
      if (!nm || !WD.includes(x.d)) { if (nm || s) bad++; return; } if (!s) { bad++; return; }
      if (!e || e <= s) { const m = tm(s) + 60; e = fm(Math.min(m, 1439)); }
      L.push({ id: uid(), d: x.d, s, e, code: String(x.code || '').trim(), name: nm, room: String(x.room || '').trim(), fac: String(x.fac || '').trim(), hl: !!x.hl }); });
    if (!L.length) { $('acErr').textContent = 'Add at least one class with a day, start time and subject.'; return; }
    const keep = new Set(L.map(x => x.name.toLowerCase()));
    const old = c.subs.filter(s => !keep.has(s.name.toLowerCase()));
    const drop = new Set(old.filter(s => R.dropOld || !(+s.held || +s.att || Object.values(c.days).some(d => d[s.id]))).map(s => s.id)); // empty ones always go
    c.subs = c.subs.filter(s => !drop.has(s.id)); for (const k0 in c.days) drop.forEach(id => delete c.days[k0][id]); drop.forEach(id => delete S.plan[id]);
    c.slots = L; a.src.timetable = src; held = isD(a.start) || isD(ex.start);
    text = `Timetable applied: ${pl(L.length, 'class')} a week, ${pl(keep.size, 'subject')}${bad ? ` (${pl(bad, 'row')} skipped – missing day, time or subject)` : ''}.`;
    log(`Academic data: timetable from ${src.name} (${L.length} classes/week)`);
  } else {
    const isEx = k === 'exams', key = isEx ? 'exams' : 'holidays', rows = cleanEv(draft, isEx);
    a[key] = R.mode === 'add' ? merge(a[key], rows) : rows; a.src[key] = src;
    text = `${isEx ? 'Exam dates' : 'Holiday calendar'} applied: ${pl(rows.length, isEx ? 'exam' : 'holiday')}`;
    if (R.useEx) { const o = isEx ? ex.holidays : ex.exams; if (o && o.length) { const ok = cleanEv(o, !isEx); if (isEx) a.holidays = merge(a.holidays, ok); else a.exams = merge(a.exams, ok); text += `, ${pl(ok.length, isEx ? 'holiday' : 'exam')}`; } }
    text += '.'; log(`Academic data: ${isEx ? 'exam dates' : 'holiday calendar'} from ${src.name} (${rows.length})`);
  }
  if (R.useSem && (ex.start || ex.end)) { if (ex.start) a.start = ex.start; if (ex.end) a.end = ex.end; text += ` Semester set to ${a.start ? fmtY(a.start) : '?'} – ${a.end ? fmtY(a.end) : '?'}.`; }
  msg = { ok: true, held, text: esc(text) + ' Your calendar, class counts and dashboard have been updated.' };
  dlg.close(); R = null; all(); $('acCard').scrollIntoView({ block: 'nearest' });
}

/* ---------- "classes held" from the timetable ---------- */
function heldDialog() {
  const a = A(), c = cur(); if (!isD(a.start)) return;
  const y = addD(today(), -1), to = isD(a.end) && a.end < y ? a.end : y, ps = sched(a.start, to);
  const rows = c.subs.map(s => { let marked = 0; for (const k in c.days) if (k >= a.start && k <= to && c.days[k][s.id]) marked++; const n = Math.max(0, (ps.by[s.id] || 0) - marked); return { s, n, marked }; }).filter(r => r.n || (ps.by[r.s.id] || 0));
  R = { k: 'held', rows };
  shell('Count classes held from your timetable', `<p class="m">From ${fmtY(a.start)} to ${fmtY(to)}, leaving out holidays and exam days. Days you already marked in the Calendar are not counted twice.</p>
<div class="tw"><table class="ac-t"><thead><tr><th scope="col">Subject</th><th scope="col">Held now</th><th scope="col">Held from timetable</th><th scope="col">Attended now</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.s.name)}</td><td>${+r.s.held || 0}</td><td><b>${r.n}</b></td><td>${+r.s.att || 0}</td></tr>`).join('') || '<tr><td colspan="4">No past classes found.</td></tr>'}</tbody></table></div>
<fieldset style="margin-top:12px"><legend>Attended</legend><label class="ac-ck"><input type="radio" name="acAtt" value="all" checked> Assume I attended all of them (then fix the ones I missed in Subjects or Calendar)</label><label class="ac-ck"><input type="radio" name="acAtt" value="keep"> Keep my current “attended” numbers</label></fieldset>
<div class="row" style="margin-top:12px"><button class="a" type="button" data-ac="doheld" ${rows.length ? '' : 'disabled'}>Update held counts</button><button class="a s2" type="button" data-ac="close">Cancel</button></div>`);
}
function doHeld() {
  const all_ = (dlg.querySelector('input[name=acAtt]:checked') || {}).value === 'all';
  R.rows.forEach(r => { r.s.held = r.n; r.s.att = all_ ? r.n : Math.min(+r.s.att || 0, r.n); });
  log('Academic data: classes held counted from timetable'); msg = { ok: true, text: `Held counts updated for ${pl(R.rows.length, 'subject')}. Check the Subjects tab and mark any classes you missed.` };
  dlg.close(); R = null; all();
}

/* ---------- events ---------- */
let pendingK = null;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ac]'); if (!b) return; const ac = b.dataset.ac, k = b.dataset.k;
  if (ac === 'up') { pendingK = k; const f = $('acFile'); f.value = ''; f.click(); }
  else if (ac === 'paste') dlgPaste(k);
  else if (ac === 'edit') openEdit(k);
  else if (ac === 'readpaste') { const t = $('acPaste').value.trim(); if (!t) return; const kk = R.k; readText(kk, t, 'pasted text').catch(er => dlgError(kk, er.message)); }
  else if (ac === 'close') { dlg.close(); R = null; }
  else if (ac === 'apply') apply();
  else if (ac === 'radd') { R.draft.push(R.k === 'timetable' ? { d: (R.draft[R.draft.length - 1] || {}).d || 'Mon', s: (R.draft[R.draft.length - 1] || {}).e || '', e: '', code: '', name: '', room: '', fac: '' } : { name: '', subject: '', start: '', end: '', noClasses: true }); drawReview(); }
  else if (ac === 'rdel') { R.draft.splice(+b.dataset.i, 1); drawReview(); }
  else if (ac === 'held') heldDialog();
  else if (ac === 'doheld') doHeld();
  else if (ac === 'clear') { if (!confirm(`Remove the holidays, exam dates and semester dates for ${S.sem}? Your timetable and attendance stay.`)) return; const a = A(); a.holidays = []; a.exams = []; a.start = ''; a.end = ''; delete a.src.holidays; delete a.src.exams; msg = { ok: true, text: 'Holidays, exams and semester dates cleared.' }; all(); }
});
dlg.addEventListener('click', e => { if (e.target === dlg) { dlg.close(); R = null; } });
dlg.addEventListener('input', e => { const t = e.target; if (!R || !R.draft || t.dataset.r === undefined) return; R.draft[+t.dataset.r][t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; });
dlg.addEventListener('change', e => { const t = e.target; if (!R) return; if (t.dataset.flag) R[t.dataset.flag] = t.checked; if (t.name === 'acMode') R.mode = t.value; if (R.draft && t.dataset.r !== undefined) R.draft[+t.dataset.r][t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'acFile' && t.files[0] && pendingK) readFile(pendingK, t.files[0]);
  else if (t.id === 'acS' || t.id === 'acE') { const a = A(), v = t.value; if (v && !isD(v)) return; if (t.id === 'acS') a.start = v; else a.end = v; if (a.start && a.end && a.start > a.end) { msg = { ok: false, text: 'The semester start must be before the last day of classes.' }; } else msg = null; all(); }
  else if (t.id === 'acX') { A().examBlocks = t.checked; all(); }
});
document.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (z) { e.preventDefault(); z.classList.add('drag'); } });
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (z) z.classList.remove('drag'); });
document.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (!z) return; e.preventDefault(); z.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) readFile(z.dataset.drop, f); });
$('sem').addEventListener('change', () => { msg = null; });

/* ---------- start ---------- */
all();
fetch('/api/academic/status', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(j => { if (j) { SRV = true; AI = !!j.ai; rRules(); } }).catch(() => {});
})();
