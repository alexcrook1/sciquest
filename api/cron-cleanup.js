// Runs daily (Vercel cron). Deletes all pupil data on/after 4 July each year; otherwise does nothing.
import crypto from 'node:crypto';
import { wipeIfDue } from '../lib/retention.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (given) {
    const ok = secret && given.length === secret.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
    if (!ok) { res.statusCode = 401; return res.end('{"error":"auth"}'); }
  }
  res.end(JSON.stringify(await wipeIfDue()));
}
