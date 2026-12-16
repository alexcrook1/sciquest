import crypto from 'node:crypto';
import { db } from './db.js';
import { SCIENTISTS, SCI_BY_ID } from './scientists.js';
import { QUESTIONS, Q_BY_ID, TOPIC_BY_CODE } from './questions.js';
import { localDate, addDays, weekId, shiftWeek } from './week.js';
import { retainUntil } from './retention.js';

export const DAILY_GOAL = 10;
const BASE = 10;
const MILESTONES = { 5: 10, 10: 25, 15: 40, 20: 60, 30: 100 };
const LEVELS = [
  [0, 'Curious Cadet'], [100, 'Lab Assistant'], [300, 'Bunsen Burner'], [600, 'Reactive Rookie'],
  [1000, 'Catalyst'], [1600, 'Hypothesis Hero'], [2400, 'Quantum Leaper'], [3500, 'Nobel Contender'],
  [5000, 'Lab Legend'], [7500, 'Galactic Genius'],
];

export function levelInfo(points) {
  let i = 0;
  while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][0]) i++;
  const floor = LEVELS[i][0];
  const next = LEVELS[i + 1] ? LEVELS[i + 1][0] : null;
  return {
    level: i + 1, title: LEVELS[i][1], floor, next,
    progress: next ? (points - floor) / (next - floor) : 1,
  };
}

const num = (v) => Number(v || 0);
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [x[i], x[j]] = [x[j], x[i]]; } return x; };

// ---------- identity ----------
export async function listScientists() {
  const claims = await db.hgetall('claims');
  return SCIENTISTS.map((s) => ({ ...s, taken: !!claims[s.id] }));
}

export async function join(id) {
  if (!SCI_BY_ID.has(id)) return { error: 'unknown', status: 400 };
  const token = 't_' + crypto.randomBytes(18).toString('hex');
  const ok = await db.hsetnx('claims', id, token);
  if (!ok) return { error: 'taken', status: 409 };
  await retainUntil(); // makes sure the yearly deletion date is set
  await db.hset('user:' + id, { points: 0, streak: 0, bestStreak: 0, answered: 0, correct: 0, dayStreak: 0, lastDay: '', joined: Date.now() });
  return { id, token };
}

export async function auth(body) {
  const id = body && body.id;
  const token = body && body.token;
  if (!id || !token || !SCI_BY_ID.has(id)) return null;
  const stored = await db.hget('claims', id);
  return stored && String(stored) === String(token) ? id : null;
}

// ---------- stats ----------
async function weekStats(id, wk) {
  const h = await db.hgetall('wk:' + wk);
  return { points: num(h[id + ':p']), correct: num(h[id + ':c']), answered: num(h[id + ':a']) };
}

export async function profile(id) {
  const s = SCI_BY_ID.get(id);
  const u = await db.hgetall('user:' + id);
  const today = localDate();
  const wk = weekId();
  const [daily, week, last] = await Promise.all([
    db.hget('day:' + today, id), weekStats(id, wk), weekStats(id, shiftWeek(wk, -1)),
  ]);
  const points = num(u.points);
  return {
    id, name: s.name, emoji: s.emoji, hue: s.hue,
    points, streak: num(u.streak), bestStreak: num(u.bestStreak),
    answered: num(u.answered), correct: num(u.correct),
    dayStreak: u.lastDay === today || u.lastDay === addDays(today, -1) ? num(u.dayStreak) : 0,
    daily: { count: num(daily), goal: DAILY_GOAL },
    week, lastWeek: last, ...{ level: levelInfo(points) },
  };
}

// ---------- questions ----------
function present(pend) {
  const q = Q_BY_ID.get(pend.qid);
  const t = TOPIC_BY_CODE.get(q.topic);
  return { qid: q.id, subject: t.subject, topic: t.name, q: q.q, options: pend.order.map((i) => q.options[i]) };
}

export async function nextQuestion(id) {
  const pend = await db.get('pending:' + id);
  if (pend && Q_BY_ID.has(pend.qid)) return present(pend);

  const closed = new Set((await db.smembers('closed')).map(String));
  const open = QUESTIONS.filter((q) => !closed.has(q.topic));
  if (!open.length) return { none: true };

  const seen = new Set((await db.smembers('seen:' + id)).map(String));
  let cand = open.filter((q) => !seen.has(q.id));
  let newRound = false;
  if (!cand.length) {
    await db.srem('seen:' + id, ...open.map((q) => q.id));
    cand = open;
    newRound = true;
    await db.hincrby('user:' + id, 'rounds', 1);
  }
  const q = cand[crypto.randomInt(cand.length)];
  const p = { qid: q.id, order: shuffle([0, 1, 2, 3]) };
  await db.set('pending:' + id, p, 3600);
  return { ...present(p), newRound };
}

export async function submitAnswer(id, choice) {
  const pend = await db.get('pending:' + id);
  if (!pend || !Q_BY_ID.has(pend.qid)) return { error: 'no_question', status: 409 };
  choice = Number(choice);
  if (!Number.isInteger(choice) || choice < 0 || choice > 3) return { error: 'bad_choice', status: 400 };
  await db.del('pending:' + id);

  const q = Q_BY_ID.get(pend.qid);
  const correctIndex = pend.order.indexOf(0);
  const correct = choice === correctIndex;
  const today = localDate();
  const wk = weekId();

  const u = await db.hgetall('user:' + id);
  let streak = correct ? num(u.streak) + 1 : 0;
  const best = Math.max(num(u.bestStreak), streak);

  const breakdown = [];
  let pts = 0;
  if (correct) {
    pts += BASE; breakdown.push({ label: 'Correct answer', pts: BASE });
    const sb = Math.min((streak - 1) * 2, 20);
    if (sb > 0) { pts += sb; breakdown.push({ label: `Streak x${streak}`, pts: sb }); }
    const ms = MILESTONES[streak] || (streak > 30 && streak % 10 === 0 ? 100 : 0);
    if (ms) { pts += ms; breakdown.push({ label: `${streak} in a row!`, pts: ms, milestone: true }); }
  }

  // daily habit tracking
  const dayCount = await db.hincrby('day:' + today, id, 1);
  let dayStreak = num(u.dayStreak);
  if (u.lastDay !== today) dayStreak = u.lastDay === addDays(today, -1) ? dayStreak + 1 : 1;
  if (dayCount === DAILY_GOAL) {
    const b = 20 + 5 * Math.min(dayStreak - 1, 6);
    pts += b; breakdown.push({ label: 'Daily goal smashed!', pts: b, milestone: true });
  }

  await db.hset('user:' + id, {
    streak, bestStreak: best, lastDay: today, dayStreak,
    points: num(u.points) + pts, answered: num(u.answered) + 1, correct: num(u.correct) + (correct ? 1 : 0),
  });
  await db.sadd('seen:' + id, q.id);
  await db.hincrby('wk:' + wk, id + ':a', 1);
  if (correct) await db.hincrby('wk:' + wk, id + ':c', 1);
  if (pts) await db.hincrby('wk:' + wk, id + ':p', pts);
  // class-wide question stats (anonymous: no pupil id), used by the admin analysis
  await db.hincrby('qs', q.id + ':a', 1);
  await db.hincrby('qs', q.id + (correct ? ':c' : ':w' + pend.order[choice]), 1);

  const me = await profile(id);
  return { correct, correctIndex, explanation: q.explanation, points: pts, breakdown, me };
}

// ---------- leaderboards ----------
export async function allWeek(wk) {
  const [claims, labels, cur, prev] = await Promise.all([
    db.hgetall('claims'), db.hgetall('labels'), db.hgetall('wk:' + wk), db.hgetall('wk:' + shiftWeek(wk, -1)),
  ]);
  return Object.keys(claims).map((id) => {
    const s = SCI_BY_ID.get(id) || { name: id, emoji: '🔬' };
    const c = num(cur[id + ':c']);
    const pc = num(prev[id + ':c']);
    return {
      id, name: s.name, emoji: s.emoji, label: labels[id] ? String(labels[id]) : '',
      points: num(cur[id + ':p']), correct: c, answered: num(cur[id + ':a']),
      lastCorrect: pc, improvement: c - pc,
    };
  });
}

export const rankTop = (rows) => rows.filter((r) => r.points > 0).sort((a, b) => b.points - a.points || b.correct - a.correct);
export const rankImproved = (rows) => rows.filter((r) => r.improvement > 0).sort((a, b) => b.improvement - a.improvement || b.points - a.points);

export const rankAttempted = (rows) => rows.filter((r) => r.answered > 0).sort((a, b) => b.answered - a.answered || b.correct - a.correct);

export async function board(id) {
  const wk = weekId();
  const rows = await allWeek(wk);
  const top = rankTop(rows);
  const imp = rankImproved(rows);
  const slim = (r) => ({ id: r.id, name: r.name, emoji: r.emoji, points: r.points, correct: r.correct, improvement: r.improvement });
  const rank = top.findIndex((r) => r.id === id);
  return {
    top: top.slice(0, 10).map(slim), improved: imp.slice(0, 5).map(slim),
    myRank: rank >= 0 ? rank + 1 : null, players: top.length, week: wk,
  };
}
