import { db } from './db.js';
import { allWeek, rankTop, rankImproved, rankAttempted } from './game.js';
import { shiftWeek, prettyDate } from './week.js';
import { QUESTIONS } from './questions.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const who = (r) => `${r.emoji} ${r.name}${r.label ? ` (${r.label})` : ''}`;
const pct = (r) => (r.answered ? Math.round((100 * r.correct) / r.answered) + '%' : '-');

// Builds the report for a week that has just ended (wk = its Monday start date).
export async function buildReport(wk) {
  const rows = await allWeek(wk);
  const top = rankTop(rows).slice(0, 5);
  const improved = rankImproved(rows).slice(0, 5);
  const attempted = rankAttempted(rows).slice(0, 5);
  const inactive = rows.filter((r) => r.answered === 0);
  const active = rows.length - inactive.length;
  const total = rows.reduce((s, r) => s + r.answered, 0);
  const totalCorrect = rows.reduce((s, r) => s + r.correct, 0);
  const closed = (await db.smembers('closed')).length;
  const range = `${prettyDate(wk)} to ${prettyDate(shiftWeek(wk, 1))}`;
  const subject = `SciQuest weekly report: week ending ${prettyDate(shiftWeek(wk, 1))}`;

  const list = (arr, fn) => arr.length
    ? `<ol style="padding-left:22px;margin:6px 0 18px">${arr.map((r) => `<li style="margin:5px 0">${fn(r)}</li>`).join('')}</ol>`
    : '<p style="color:#666;margin:6px 0 18px">Nobody qualified this week.</p>';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1c1f3a">
<div style="background:#4f46e5;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0">
<div style="font-size:22px;font-weight:700">🧪 SciQuest weekly report</div>
<div style="opacity:.85;font-size:13px;margin-top:4px">${esc(range)}</div></div>
<div style="border:1px solid #e3e3f0;border-top:0;padding:18px 22px;border-radius:0 0 12px 12px">
<h3 style="margin:0">🏆 Top scorers</h3>
${list(top, (r) => `<b>${esc(who(r))}</b>: ${r.points} pts (${r.correct}/${r.answered} correct, ${pct(r)})`)}
<h3 style="margin:0">📈 Most improved</h3>
<div style="font-size:12px;color:#666">More correct answers than the previous week</div>
${list(improved, (r) => `<b>${esc(who(r))}</b>: +${r.improvement} (${r.lastCorrect} → ${r.correct} correct)`)}
<h3 style="margin:0">💪 Most questions attempted</h3>
<div style="font-size:12px;color:#666">Total questions answered this week, right or wrong</div>
${list(attempted, (r) => `<b>${esc(who(r))}</b>: ${r.answered} questions (${r.correct} correct, ${pct(r)})`)}
<h3 style="margin:0">👥 Engagement</h3>
<p style="margin:6px 0 4px">${active} of ${rows.length} pupils answered at least one question. Together they answered ${total} questions (${total ? Math.round((100 * totalCorrect) / total) : 0}% correct).</p>
${inactive.length ? `<p style="margin:4px 0;color:#9a3412"><b>Did not play:</b> ${esc(inactive.map(who).join(', '))}</p>` : ''}
<p style="margin:14px 0 0;font-size:12px;color:#777">${QUESTIONS.length} questions in the bank. ${closed} topic${closed === 1 ? '' : 's'} currently closed. A new week has started.</p>
</div></div>`;

  const text = [
    subject, '', 'TOP SCORERS',
    ...(top.length ? top.map((r, i) => `${i + 1}. ${who(r)}: ${r.points} pts (${r.correct}/${r.answered})`) : ['Nobody qualified']),
    '', 'MOST IMPROVED',
    ...(improved.length ? improved.map((r, i) => `${i + 1}. ${who(r)}: +${r.improvement} (${r.lastCorrect} -> ${r.correct})`) : ['Nobody qualified']),
    '', 'MOST QUESTIONS ATTEMPTED',
    ...(attempted.length ? attempted.map((r, i) => `${i + 1}. ${who(r)}: ${r.answered} questions (${r.correct} correct)`) : ['Nobody qualified']),
    '', `${active}/${rows.length} pupils played. ${total} questions answered.`,
    inactive.length ? `Did not play: ${inactive.map(who).join(', ')}` : '',
  ].join('\n');

  return { subject, html, text, top, improved, attempted, inactive };
}

export async function sendEmail({ subject, html, text }) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.REPORT_EMAIL;
  if (!key || !to) return { sent: false, reason: 'RESEND_API_KEY or REPORT_EMAIL not set' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.REPORT_FROM || 'SciQuest <onboarding@resend.dev>', to: [to], subject, html, text }),
  });
  if (!r.ok) return { sent: false, reason: `Resend said ${r.status}: ${(await r.text()).slice(0, 200)}` };
  return { sent: true };
}
