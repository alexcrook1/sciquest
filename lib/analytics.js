import { db } from './db.js';
import { QUESTIONS, TOPICS } from './questions.js';
import { SCI_BY_ID } from './scientists.js';
import { allWeek } from './game.js';
import { weekId, localDate, addDays } from './week.js';

const num = (v) => Number(v) || 0;
const MIN_ATTEMPTS = 5;

// Everything the admin page needs: leaderboard, topic accuracy, hardest questions, daily activity.
export async function buildStats() {
  const wk = weekId();
  const rows = await allWeek(wk);
  const users = await Promise.all(rows.map((r) => db.hgetall('user:' + r.id)));
  const leaderboard = rows.map((r, i) => {
    const u = users[i];
    return {
      id: r.id, name: r.name, emoji: r.emoji, label: r.label,
      weekPoints: r.points, weekCorrect: r.correct, weekAnswered: r.answered, improvement: r.improvement,
      totalPoints: num(u.points), totalAnswered: num(u.answered), totalCorrect: num(u.correct),
      streak: num(u.streak), bestStreak: num(u.bestStreak), dayStreak: num(u.dayStreak), lastDay: u.lastDay || '',
    };
  }).sort((a, b) => b.weekPoints - a.weekPoints || b.totalPoints - a.totalPoints);

  const qs = await db.hgetall('qs');
  const perQ = QUESTIONS.map((q) => {
    const attempts = num(qs[q.id + ':a']);
    const correct = num(qs[q.id + ':c']);
    let worst = -1, worstN = 0;
    for (const i of [1, 2, 3]) { const n = num(qs[q.id + ':w' + i]); if (n > worstN) { worstN = n; worst = i; } }
    return {
      id: q.id, topic: q.topic, q: q.q, answer: q.options[0], attempts, correct,
      pct: attempts ? Math.round((100 * correct) / attempts) : null,
      popularWrong: worst > 0 ? { text: q.options[worst], count: worstN } : null,
    };
  });

  const topics = TOPICS.map((t) => {
    const qsT = perQ.filter((x) => x.topic === t.code);
    const attempts = qsT.reduce((s, x) => s + x.attempts, 0);
    const correct = qsT.reduce((s, x) => s + x.correct, 0);
    return { code: t.code, name: t.name, subject: t.subject, attempts, pct: attempts ? Math.round((100 * correct) / attempts) : null };
  });

  const hardest = perQ.filter((x) => x.attempts >= MIN_ATTEMPTS).sort((a, b) => a.pct - b.pct || b.attempts - a.attempts).slice(0, 10);
  const easiest = perQ.filter((x) => x.attempts >= MIN_ATTEMPTS).sort((a, b) => b.pct - a.pct || b.attempts - a.attempts).slice(0, 5);

  const today = localDate();
  const dayList = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const dayRows = await Promise.all(dayList.map((d) => db.hgetall('day:' + d)));
  const days = dayList.map((d, i) => ({
    date: d,
    answered: Object.values(dayRows[i]).reduce((s, v) => s + num(v), 0),
    pupils: Object.keys(dayRows[i]).length,
  }));

  return {
    week: wk, leaderboard, topics, hardest, easiest, days,
    attemptsRecorded: perQ.reduce((s, x) => s + x.attempts, 0), minAttempts: MIN_ATTEMPTS,
  };
}
