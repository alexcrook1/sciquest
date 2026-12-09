// Called by GitHub Actions (twice, to cover summer/winter time) and by a Vercel cron.
// It only sends once per week, and only after Friday 14:00 Cyprus time.
import crypto from 'node:crypto';
import { db } from '../lib/db.js';
import { weekId, shiftWeek, localDate, daysBetween } from '../lib/week.js';
import { buildReport, sendEmail } from '../lib/report.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.authorization || '').replace(/^Bearer /, '');
  const ok = secret && given.length === secret.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) { res.statusCode = 401; return res.end('{"error":"auth"}'); }

  const cur = weekId();
  const ended = shiftWeek(cur, -1);
  if (daysBetween(cur, localDate()) > 2) return res.end(JSON.stringify({ skipped: 'not just after rollover' }));
  const first = await db.setnx('reportSent:' + ended, Date.now(), 60 * 60 * 24 * 30);
  if (!first) return res.end(JSON.stringify({ skipped: 'already sent', week: ended }));

  const report = await buildReport(ended);
  const result = await sendEmail(report);
  if (!result.sent) await db.del('reportSent:' + ended); // allow a retry on the next call
  res.end(JSON.stringify({ week: ended, ...result }));
}
