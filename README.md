# Skip Smart – full website (Node.js)

Your `index.html` is served **unchanged**. The server adds only: the app layer described below, footer legal links + © line, an account button, a privacy notice, the academic-data uploads, and the backend below.

## Run locally
```
npm install
npm start          # http://localhost:3000
npm test           # end-to-end checks
npm run feedback   # read submitted feedback
```

## The app
The calculator is an installable app (PWA) with five tabs. They sit at the bottom of the screen on phones and in the header on wider screens.

| Tab | What is in it |
|---|---|
| **Today** | Overall percentage, "can I skip today?", today's classes with Present / Absent, every subject against the minimum line, skip budget, exam mode |
| **Subjects** | Each subject's standing; open one to edit counts, add extra classes or delete it |
| **Schedule** | Calendar and Timetable |
| **Plan** | Planner (what if I skip…) and Calculator |
| **Settings** | College minimum, academic data uploads, theme, install, rules, reset |

- **Starts empty**: no subjects, timetable or counts are filled in. Devices that still hold the example data from earlier versions have it cleared on opening (with Undo), unless attendance was marked on it or its counts were changed.
- **Automatic marking**: classes left unmarked count as present from 7 pm (Settings → Automatic marking changes the time or switches it off). A web app can't run while it is closed, so it catches up when it is next opened. Holidays, exam days, days outside the semester and days set to "No classes" are skipped. After more than 14 days away it asks first. It never fills in days from before it was switched on, and a mark cleared afterwards stays cleared.
- **Undo**: every change shows a message with an Undo button.
- **Offline**: the service worker (`lib/sw.template.js`, sent as `/sw.js`) keeps a copy of the app on the device. Changes made offline are saved there and sync to the account later. `/api/` responses are never cached. `server.js` gives the cache a new name whenever a file changes, so there is no version number to update by hand.
- **Install**: needs HTTPS (or `localhost`). Chrome and Edge show *Install app*; on iPhone use Safari → Share → *Add to Home Screen*.
- **Same subject twice in a day**: counted as two classes. The second mark is stored as `subjectId#2`.
- **Icons**: `node scripts/make-icons.js` redraws `public/icons/`.
- **Code**: `public/js/app.js` and `public/css/app.css`; the tab bar's HTML is in `server.js`.

## What it includes
| Area | Details |
|---|---|
| Use without an account | Calculator works as before (data in the browser). |
| Login / Register pages | `/login` and `/register` (same design); the header account button opens them. |
| Optional accounts | Register with an emailed 6-digit code / sign in / sign out, change password, forgot + reset password (email), delete account, download my data. Attendance data syncs across devices. |
| **Academic data uploads** | **Settings → Your academic data**: upload a timetable, holiday calendar and exam dates (see below). |
| Feedback form | Your form's `process.php` request is handled by the server and stored in the database. |
| Legal pages | `/privacy`, `/terms`, `/cookies`, `/disclaimer` (same design), copyright notice, consent recorded at sign-up, privacy notice banner. Written for India's DPDP Act 2023 (also GDPR-aware). |
| Security | scrypt password hashing, random session tokens (only hashes stored), HttpOnly + SameSite (+ Secure/`__Host-`) cookie, CSRF same-origin check, CSP + HSTS + other headers, rate limiting, account lock-out, input validation, SQL parameters, 512 KB body limit, auto-purge of old data (at most once an hour, when the database is used). |
| Website basics | `/healthz`, `robots.txt`, `sitemap.xml`, `security.txt`, styled 404/500 pages, gzip. |

## Academic data uploads (Settings tab)
Students upload their **timetable**, **holiday calendar** and **exam dates** per semester. Each upload opens a "Check & apply" table they can correct before applying. After that the whole app updates from the data:

- **Timetable tab**: replaced by the uploaded classes (new subjects are created automatically; subjects not in the new timetable can be removed). Holiday and exam days are marked in the week view.
- **Calendar**: holidays (blue) and exam days (purple) are coloured, days outside the semester are dimmed, each day shows its number of classes, and there is a "Coming up" list.
- **Class counts**: classes are counted from the timetable, between the semester dates, leaving out holidays and exam days. "Count classes held from timetable" fills each subject's *Held* (and optionally *Attended*).
- **Today**: a "Semester at a glance" card (semester progress, classes still scheduled, next holiday, next exam, and for each subject: classes left and how many more it can still skip). The skip budget's total is calculated automatically.
- **Exam mode**: uses the next uploaded exam when no date is set, and doesn't count holidays or exam days as class days.

The data is stored in the existing `ae2` data (`S.sems[sem].acad`), so it saves, syncs and exports with everything else.

**Supported files**

| File | How it is read |
|---|---|
| CSV, TSV, text, pasted text | In the browser (never sent to the server). |
| `.ics` (Google Calendar / Outlook export) | In the browser. Exam-like events go to exam dates. |
| Excel `.xlsx` | Unpacked by the server (`lib/academic.js`, no extra packages), not stored. |
| Photo (JPG/PNG/WebP) or PDF | Read by Anthropic's Claude API **only if `ANTHROPIC_API_KEY` is set**. Not stored. Without a key the site tells students to use Excel/CSV, paste the text or type it in. |

Settings (environment variables):

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | *(unset)* | Turns on reading of timetable/calendar photos and PDFs. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Model used to read uploads. |
| `ACADEMIC_LIMIT` | `30` | Uploads per IP address per hour sent to the server. |

Code: `public/js/academic.js` + `public/css/academic.css` (front end, injected like `site-extras.js`), `lib/academic.js` + the `/api/academic/status` and `/api/academic/read` routes in `server.js`.

## Put it online (so it works any time)
### On Vercel, with a Turso database
Every push to `main` deploys to https://skip-smart.vercel.app. Vercel has no disk that lasts, so accounts, synced data and feedback live in [Turso](https://turso.tech) (hosted SQLite). Uploads are limited to 4.5 MB there.

- **Connect it**: Vercel project → Storage → Create Database → Turso. That adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; redeploy afterwards. The tables are created on first use.
- **Without those two settings** the site still works, but `lib/config.js` switches off everything that needs a database: sign-in, sync and the feedback form. Attendance is then saved only on each device.
- **Region**: `vercel.json` runs the server in Mumbai (`bom1`), next to the database. If you move the database, change it there too.
- **Read feedback**: open the database from Vercel → Storage and look at the `feedback` table, or run `npm run feedback` with both settings in your terminal.
- **Email is needed for new accounts**: set `GMAIL_USER` and `GMAIL_APP_PASSWORD` (or `SMTP_URL` for another provider), then redeploy. See [Email](#email). Without it nobody can create an account, and no password reset is offered.
- Preview deployments use the same database as the live site unless you limit the Turso connection to Production.
- Vercel serves `public/` straight from its CDN before the server runs, so nothing in `public/` may need filling in by `server.js`. `vercel.json` sends `/index.html` to `/` and keeps long caching for versioned files.
- Set `OPERATOR_NAME`, `CONTACT_EMAIL` and `GRIEVANCE_OFFICER` in the Vercel project so the legal pages show real details.
- `npm test` also starts the site the way Vercel does: `test/turso.js` with a stand-in for Turso (`test/fake-turso.js`), `test/no-accounts.js` without a database.

### Email
Signing up sends a 6-digit code, and the account is created only when the code is entered, so every account has a confirmed address. Password resets use the same settings.

| Variable | Purpose |
|---|---|
| `GMAIL_USER` | The Gmail address to send from. People see it as the sender, so use one made for the app. |
| `GMAIL_APP_PASSWORD` | A Google *app password* (needs 2-Step Verification), not the normal password. Spaces are fine. |
| `SMTP_URL` | Any other provider instead of Gmail, e.g. `smtps://user:pass@smtp.example.com`. Wins over the Gmail settings. |
| `MAIL_FROM` | The sender shown, if it should differ. |

- Codes work for 10 minutes and 5 tries, only in the browser that asked for them, at most 5 an hour to one address. Unfinished sign-ups are deleted at the first clean-up after an hour.
- Gmail limits how many emails a personal account sends in a day. When it is reached, people are told the email couldn't be sent. For more, use an email service; most need a domain you own.
- A confirmed address only proves that the person can read that inbox. It does not stop throw-away addresses.
- Sign-ups, sign-ins and resets share a limit of 20 per 15 minutes from one IP address (a college's Wi-Fi is often one). `AUTH_LIMIT` changes it.
- On your own computer, with none of these set, the code is shown on the page instead.

### Anywhere else: a host with a persistent disk
1. Push this folder to GitHub.
2. Create a **Web Service** on Render, Railway or Fly.io from the repo (it detects the `Dockerfile`), and attach a **persistent disk** mounted at `/data` (the SQLite database lives there; not needed if you set the Turso variables).
3. Set the variables from `.env.example` (especially `SITE_URL`, `OPERATOR_NAME`, `CONTACT_EMAIL`, `GRIEVANCE_OFFICER`, and the [email settings](#email)), plus `ANTHROPIC_API_KEY` if you want photo/PDF uploads.
4. Use the host's HTTPS and add your domain. Back up `/data` regularly.

## Before you go live
- Have the legal pages reviewed by a lawyer; they are templates, not legal advice. The privacy policy now covers uploaded files and the Claude API as a processor (policy version 2026-12-19).
- Fonts load from Google Fonts (disclosed in the policy). For strict EU compliance, self-host them.
- The CSP allows inline scripts because the existing page uses them.
- Sign-up and password reset need working [email settings](#email).
