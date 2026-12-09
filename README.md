# SciQuest

A mobile-first science quiz game for AQA GCSE Combined Science (8464). Pupils pick a famous scientist as their name, answer multiple-choice questions, earn points and streaks, and you receive a weekly report every Monday at 8am Cyprus time.

## One-off setup (about 20 minutes)

1. **GitHub**: create a private repository (e.g. `sciquest`) and upload every file in this folder (not `node_modules`).
2. **Vercel**: Add New → Project → import the repository → Deploy.
3. **Database**: in the Vercel project open Storage → Create → Upstash Redis (free plan) → connect it to the project.
4. **Environment variables** (Vercel → Settings → Environment Variables), then redeploy:
   - `ADMIN_PASSWORD`: your password for `/admin`
   - `CRON_SECRET`: any long random string
   - `RESEND_API_KEY`: from resend.com (free). Create an account using the email address you want reports sent to.
   - `REPORT_EMAIL`: that same email address
5. **Monday timer**: nothing to set up. The GitHub workflow in this repo calls the site's `/api/cron-report` address (edit the address in `.github/workflows/weekly-report.yml` if your site address changes).
6. Open `https://YOUR-SITE/admin`, close any topics not yet taught, and press **Email me a test**.
7. Give pupils the main link, `https://YOUR-SITE/`.

## Day to day

- `/admin` lets you open and close topics, see who has joined, type a real pupil name beside each scientist (only you see it, and it appears in your report), and reset a scientist if a pupil loses their phone.
- Reports come automatically each Monday after 8am Cyprus time. The week runs Monday 8am to the following Monday 8am.

## Privacy and data

- Only a scientist name, a random device code, answers, scores and times are stored. No real names, emails, cookies for tracking or analytics.
- All pupil data is deleted automatically every 4 July (daily cleanup in `api/cron-cleanup.js`). Topic open/closed settings are kept. The date is shown in `/admin`.
- Pupils can read the privacy notice at `/privacy` (edit `public/privacy.html`). Have your school's data protection lead approve the wording.
- Keep the Upstash database's **primary region** in the UK/EU, and set Vercel's function region to London (Settings → Functions).

## Scoring

- Correct answer: 10 points. Streak bonus: +2 per consecutive correct answer (capped at +20).
- Streak milestones: 5 (+10), 10 (+25), 15 (+40), 20 (+60), 30 (+100), then +100 every 10.
- Daily goal of 10 questions: +20 bonus, plus +5 per consecutive day (up to +30 extra).
- Most improved: correct answers this week minus correct answers last week, regardless of how many were attempted.

## Questions

Questions live in `data/biology.js`, `data/chemistry.js`, `data/physics.js`. Each line is `[question, correct answer, wrong, wrong, wrong, explanation]`. The correct answer goes first; the app shuffles the options. Run `npm test` after editing.

## Local testing

`npm install && npm run dev` then open http://localhost:3000 (uses temporary in-memory data, admin password `test`).
