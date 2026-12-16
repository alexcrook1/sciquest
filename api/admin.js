import crypto from 'node:crypto';
import { route } from '../lib/http.js';
import { db } from '../lib/db.js';
import { TOPICS, QUESTIONS } from '../lib/questions.js';
import { SCIENTISTS } from '../lib/scientists.js';
import { weekId, shiftWeek } from '../lib/week.js';
import { allWeek } from '../lib/game.js';
import { buildReport, sendEmail } from '../lib/report.js';
import { retainUntil } from '../lib/retention.js';
import { buildStats } from '../lib/analytics.js';

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export default route(async ({ body }) => {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return { status: 503, error: 'ADMIN_PASSWORD is not set in Vercel' };
  if (!same(body.password || '', pw)) return { status: 401, error: 'wrong_password' };

  switch (body.action) {
    case 'state': {
      const closed = new Set((await db.smembers('closed')).map(String));
      const counts = {};
      QUESTIONS.forEach((q) => { counts[q.topic] = (counts[q.topic] || 0) + 1; });
      const rows = await allWeek(weekId());
      const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
      return {
        topics: TOPICS.map((t) => ({ ...t, count: counts[t.code] || 0, open: !closed.has(t.code) })),
        pupils: SCIENTISTS.filter((s) => byId[s.id]).map((s) => ({ ...s, ...byId[s.id] })),
        total: QUESTIONS.length, persistent: db.persistent, retainUntil: await retainUntil(),
        emailReady: !!(process.env.RESEND_API_KEY && process.env.REPORT_EMAIL),
      };
    }
    case 'stats':
      return await buildStats();
    case 'setTopic': {
      const code = String(body.code);
      if (!TOPICS.some((t) => t.code === code)) return { status: 400, error: 'bad_topic' };
      if (body.open) await db.srem('closed', code); else await db.sadd('closed', code);
      return { ok: true };
    }
    case 'setSubject': {
      const codes = TOPICS.filter((t) => t.subject === body.subject).map((t) => t.code);
      if (body.open) await db.srem('closed', ...codes); else await db.sadd('closed', ...codes);
      return { ok: true };
    }
    case 'label': {
      await db.hset('labels', { [String(body.id)]: String(body.label || '').slice(0, 40) });
      return { ok: true };
    }
    case 'release': {
      const id = String(body.id);
      const wk = weekId();
      await db.hdel('claims', id);
      await db.hdel('labels', id);
      await db.hdel('wk:' + wk, ...['p', 'c', 'a'].map((s) => id + ':' + s));
      await db.hdel('wk:' + shiftWeek(wk, -1), ...['p', 'c', 'a'].map((s) => id + ':' + s));
      await db.del('user:' + id, 'seen:' + id, 'pending:' + id);
      return { ok: true };
    }
    case 'preview': {
      // Preview of the week in progress (labelled as such).
      const r = await buildReport(weekId());
      return { subject: '[PREVIEW, week in progress] ' + r.subject, html: r.html };
    }
    case 'sendTest': {
      const r = await buildReport(weekId());
      return sendEmail({ ...r, subject: '[TEST, week in progress] ' + r.subject });
    }
    default:
      return { status: 400, error: 'bad_action' };
  }
}, { pupil: false });
