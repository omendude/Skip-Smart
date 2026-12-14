// Reads uploaded academic data (timetable, holiday calendar, exam dates) for the Settings → "Your academic data" section.
// - Excel (.xlsx): unpacked here with Node's own zlib (no extra dependency) and returned as rows; the browser parses them.
// - Photos and PDFs: read by Anthropic's Claude API, only if ANTHROPIC_API_KEY is set. Files are not stored.
// CSV, text and .ics files are parsed in the browser and never reach the server.
const zlib = require('zlib');

const KINDS = ['timetable', 'holidays', 'exams'];
const MAX_XML = 30 * 1024 * 1024;
const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });
const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;

/* ---------- minimal .xlsx reader ---------- */
function unzip(buf, want) {
  const out = new Map();
  try {
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw 0;
    const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
    for (let n = 0; n < count && n < 5000; n++) {
      if (buf.readUInt32LE(p) !== 0x02014b50) break;
      const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
      const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + el + cl;
      if (!want(name)) continue;
      if (usize > MAX_XML) throw fail(413, 'That spreadsheet is too large.');
      const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), data = buf.subarray(start, start + csize);
      if (method === 0) out.set(name, Buffer.from(data));
      else if (method === 8) out.set(name, zlib.inflateRawSync(data, { maxOutputLength: MAX_XML }));
    }
  } catch (e) { if (e && e.expose) throw e; throw fail(400, 'That Excel file could not be opened. Save it again as .xlsx or CSV and retry.'); }
  return out;
}
const ent = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const k = e.toLowerCase(); if (k[0] !== '#') return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[k];
  const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1); return cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : '';
});
const texts = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join('');
function xlsxRows(buf) {
  const f = unzip(buf, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  let sheet = null; const wb = f.get('xl/workbook.xml')?.toString(), rels = f.get('xl/_rels/workbook.xml.rels')?.toString();
  if (wb && rels) {
    const rid = (/<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb) || [])[1];
    const rel = rid && [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(t => t.includes(`Id="${rid}"`));
    const tgt = rel && (/Target="([^"]+)"/.exec(rel) || [])[1];
    if (tgt) sheet = tgt.startsWith('/') ? tgt.slice(1) : 'xl/' + tgt;
  }
  if (!sheet || !f.has(sheet)) sheet = [...f.keys()].filter(n => n.startsWith('xl/worksheets/')).sort()[0];
  if (!sheet) throw fail(400, 'No sheet found in that Excel file.');
  const ss = [...(f.get('xl/sharedStrings.xml')?.toString() || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => ent(texts(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''))));
  const rows = [];
  for (const rm of f.get(sheet).toString().matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row = [];
    for (const cm of (rm[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = cm[1], inner = cm[2] || '', ref = (/\br="([A-Z]+)\d+"/.exec(at) || [])[1], t = (/\bt="(\w+)"/.exec(at) || [])[1];
      let v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      if (t === 's') v = ss[+v]; else if (t === 'inlineStr') v = ent(texts(inner)); else if (v != null) v = ent(v);
      const col = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
      if (col < 200) row[col] = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
    }
    rows.push(Array.from(row, x => x || ''));
    if (rows.length >= 1000) break;
  }
  return rows.filter(r => r.some(Boolean));
}

/* ---------- Claude API (photos, PDFs, unrecognised text) ---------- */
const SPEC = {
  timetable: `Return {"timetable":[{"day":"Mon","start":"HH:MM","end":"HH:MM","code":"","subject":"","room":"","faculty":""}],"semesterStart":null,"semesterEnd":null,"notes":""}.
Rules: one entry per class session in time order; day is Mon, Tue, Wed, Thu, Fri, Sat or Sun. If one subject runs over consecutive periods as a single session (for example a 2-hour lab), give ONE entry spanning the whole time. Skip breaks, lunch and free, library or sports periods. "subject" is the full readable subject name, spelled identically every time it appears (use the legend if the grid only shows codes); put the subject code in "code" if printed, otherwise "". If there are batch-wise labs (B1/B2), keep one batch and say which in "notes". Fill semesterStart/semesterEnd only if printed.`,
  holidays: `Return {"holidays":[{"name":"","start":"YYYY-MM-DD","end":null}],"exams":[{"name":"","subject":null,"start":"YYYY-MM-DD","end":null,"noClasses":true}],"semesterStart":null,"semesterEnd":null,"notes":""}.
Rules: "holidays" = every day or range with no classes (public holidays, festivals, vacations, breaks, study leave); use "end" for multi-day breaks. Put exam periods printed in the calendar (mid-semester, end-semester, practical exams, internal assessments) in "exams", with noClasses true when regular classes stop. semesterStart = commencement of classes. semesterEnd = last day of instruction (before end-semester exams if they are listed).`,
  exams: `Return {"exams":[{"name":"","subject":null,"start":"YYYY-MM-DD","end":null,"noClasses":true}],"holidays":[],"semesterEnd":null,"notes":""}.
Rules: one entry per paper when subject-wise dates are given (name like "End-sem: Digital Logic", subject = subject name); otherwise one entry per exam period with start and end. noClasses = true when regular classes are suspended (mid-sem / end-sem / practical exams), false for class tests or quizzes held during lectures.`,
};
async function askClaude(kind, today, parts) {
  const prompt = `Today's date is ${today}. You are reading a college student's ${kind === 'timetable' ? 'weekly class timetable' : kind === 'holidays' ? 'academic calendar / holiday list' : 'exam schedule'} for an attendance app. Reply with ONLY one JSON object, no markdown and no commentary. Dates are YYYY-MM-DD; if a year is missing use the academic year that contains today. Times are 24-hour HH:MM.\n${SPEC[kind]}`;
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(90e3),
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 8000, messages: [{ role: 'user', content: [...parts, { type: 'text', text: prompt }] }] }),
    });
  } catch (e) { console.error('academic: Claude API unreachable', e.message); throw fail(502, 'The file reader could not be reached. Try again, or upload a CSV or Excel file.'); }
  if (!r.ok) { console.error('academic: Claude API', r.status, (await r.text()).slice(0, 300)); throw fail(502, r.status === 429 ? 'The file reader is busy. Try again in a minute.' : 'The file reader is not available right now. Try again, or upload a CSV or Excel file.'); }
  const j = await r.json(), t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  try { if (a < 0) throw 0; return JSON.parse(t.slice(a, b + 1)); }
  catch { throw fail(422, `Couldn't find a ${kind === 'timetable' ? 'timetable' : 'list of dates'} in that file. Try a clearer photo, or type it in.`); }
}

/* ---------- entry point ---------- */
const sniff = b => b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b.subarray(0, 4).toString() === 'GIF8' ? 'image/gif'
  : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : b.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf' : b[0] === 0x50 && b[1] === 0x4b ? 'zip' : null;
async function read({ kind, today, file, text }) {
  if (!KINDS.includes(kind)) throw fail(400, 'Unknown upload type.');
  today = /^\d{4}-\d\d-\d\d$/.test(today || '') ? today : new Date().toISOString().slice(0, 10);
  if (file) {
    const name = String(file.originalname || '').toLowerCase(), type = sniff(file.buffer);
    if (type === 'zip' && /\.xlsx$/.test(name)) return { rows: xlsxRows(file.buffer) };
    if (/\.xls$/.test(name)) throw fail(415, 'Old .xls files are not supported. Save it as .xlsx or CSV and upload again.');
    if (!type || type === 'zip') throw fail(415, 'Upload a photo (JPG/PNG), PDF, Excel (.xlsx) or CSV file.');
    if (!aiEnabled()) throw fail(501, 'Reading photos and PDFs is not switched on for this website. Upload an Excel or CSV file, paste the text, or type it in.');
    if (type !== 'application/pdf' && file.size > 5 * 1024 * 1024) throw fail(413, 'That photo is too large (max 5 MB).');
    const data = file.buffer.toString('base64');
    return { data: await askClaude(kind, today, [type === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: type, data } } : { type: 'image', source: { type: 'base64', media_type: type, data } }]) };
  }
  text = String(text || '').replace(/\u0000/g, '').slice(0, 30000).trim();
  if (!text) throw fail(400, 'Nothing to read.');
  if (!aiEnabled()) throw fail(501, "Couldn't recognise that text, and the smart reader is not switched on for this website. Use the layout under “Which files work?” or type it in.");
  return { data: await askClaude(kind, today, [{ type: 'text', text: 'Document text:\n"""\n' + text + '\n"""' }]) };
}

module.exports = { read, aiEnabled, xlsxRows };
