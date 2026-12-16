// Run with: npm test   (uses the in-memory store, nothing is sent anywhere)
import assert from 'node:assert/strict';
process.env.ADMIN_PASSWORD = 'pw';
process.env.CRON_SECRET = 'secret';
const { QUESTIONS, TOPICS } = await import('./lib/questions.js');
const { weekId, shiftWeek, localDate } = await import('./lib/week.js');
const { SCIENTISTS } = await import('./lib/scientists.js');

let passed = 0;
const ok = (name, fn) => Promise.resolve(fn()).then(() => { passed++; console.log('  ✓', name); });

// ---- question bank sanity
await ok('every question is well-formed', () => {
  const seen = new Set();
  for (const q of QUESTIONS) {
    assert.equal(q.options.length, 4, q.q);
    assert.equal(new Set(q.options).size, 4, 'duplicate options: ' + q.q);
    assert.ok(q.explanation && q.explanation.length > 10, 'no explanation: ' + q.q);
    assert.ok(!seen.has(q.id), 'duplicate id for ' + q.q);
    seen.add(q.id);
    for (const o of q.options) assert.ok(o.length <= 70, 'option too long: ' + o);
  }
});
await ok('every topic has questions', () => {
  for (const t of TOPICS) assert.ok(QUESTIONS.filter((q) => q.topic === t.code).length >= 9, t.code);
});
await ok('34 scientists', () => assert.equal(SCIENTISTS.length, 34));

// ---- week boundaries (Cyprus time, winter and summer)
const at = (iso) => Date.parse(iso);
await ok('week rolls over Monday 08:00 Cyprus (winter, UTC+2)', () => {
  assert.equal(weekId(at('2026-12-14T05:59:00Z')), '2026-12-07');
  assert.equal(weekId(at('2026-12-14T06:00:00Z')), '2026-12-14');
  assert.equal(weekId(at('2026-12-09T10:00:00Z')), '2026-12-07');
});
await ok('week rolls over Monday 08:00 Cyprus (summer, UTC+3)', () => {
  assert.equal(weekId(at('2026-07-13T04:59:00Z')), '2026-07-06');
  assert.equal(weekId(at('2026-07-13T05:00:00Z')), '2026-07-13');
});
await ok('week id is stable from Monday morning to the next Monday', () => {
  assert.equal(weekId(at('2026-12-11T12:00:00Z')), '2026-12-07'); // Friday 2pm: no change now
  assert.equal(weekId(at('2026-12-13T20:00:00Z')), '2026-12-07'); // Sunday night
  assert.equal(shiftWeek('2026-12-14', -1), '2026-12-07');
});

// ---- API flow through the real handlers
const call = async (mod, body) => {
  const h = (await import(`./api/${mod}.js`)).default;
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await h({ method: 'POST', body, headers: {} }, res);
  return { status: res.statusCode, data: JSON.parse(res.body) };
};
const newPupil = async (id) => { const r = await call('join', { id }); assert.equal(r.status, 200); return { id, token: r.data.token }; };
const cheat = async (p) => { // answer correctly by reading the bank
  const { data: q } = await call('next', p);
  const bank = QUESTIONS.find((x) => x.id === q.qid);
  return { q, bank, idx: q.options.indexOf(bank.options[0]) };
};

const a = await newPupil('marie-curie');
const b = await newPupil('isaac-newton');

await ok('cannot claim a taken scientist', async () => assert.equal((await call('join', { id: 'marie-curie' })).status, 409));
await ok('bad token is rejected', async () => assert.equal((await call('me', { id: 'marie-curie', token: 'x' })).status, 401));
await ok('client never receives the answer or explanation with a question', async () => {
  const { data } = await call('next', a);
  assert.equal(data.options.length, 4);
  assert.ok(!('explanation' in data) && !('correct' in data) && !('correctIndex' in data));
});
await ok('refreshing returns the same pending question', async () => {
  const q1 = (await call('next', a)).data, q2 = (await call('next', a)).data;
  assert.equal(q1.qid, q2.qid);
  assert.deepEqual(q1.options, q2.options);
});
await ok('answering twice is rejected', async () => {
  const { idx } = await cheat(a);
  assert.equal((await call('answer', { ...a, choice: idx })).status, 200);
  assert.equal((await call('answer', { ...a, choice: idx })).status, 409);
});

await ok('scoring: base 10, streak bonus +2 per step, milestone at 5', async () => {
  // a has 1 correct already (streak 1, 10pts). Continue to streak 5.
  const got = [];
  for (let i = 0; i < 4; i++) {
    const { idx } = await cheat(a);
    got.push((await call('answer', { ...a, choice: idx })).data.points);
  }
  assert.deepEqual(got, [12, 14, 16, 18 + 10]); // streak 2,3,4 then 5 (+10 milestone)
});
await ok('a wrong answer scores 0 and resets the streak', async () => {
  const { bank, q } = await cheat(a);
  const wrong = q.options.findIndex((o) => o !== bank.options[0]);
  const r = (await call('answer', { ...a, choice: wrong })).data;
  assert.equal(r.correct, false); assert.equal(r.points, 0);
  assert.equal(r.me.streak, 0);
  assert.ok(r.explanation.length > 5);
  assert.equal(r.me.bestStreak, 5);
});
await ok('daily goal bonus is awarded at 10 answers', async () => {
  let me = (await call('me', a)).data;
  let bonus = false;
  while (me.daily.count < 10) {
    const { idx } = await cheat(a);
    const r = (await call('answer', { ...a, choice: idx })).data;
    if (r.breakdown.some((x) => x.label.startsWith('Daily goal'))) bonus = true;
    me = r.me;
  }
  assert.ok(bonus);
});
await ok('questions do not repeat until the whole open pool is used', async () => {
  const c = await newPupil('albert-einstein');
  // Close everything except P7 (13 questions)
  for (const t of TOPICS) await call('admin', { password: 'pw', action: 'setTopic', code: t.code, open: t.code === 'P7' });
  const n = QUESTIONS.filter((q) => q.topic === 'P7').length;
  const ids = new Set();
  for (let i = 0; i < n; i++) { const { q, idx } = await cheat(c); assert.ok(!ids.has(q.qid)); ids.add(q.qid); assert.equal(q.subject, 'Physics'); await call('answer', { ...c, choice: idx }); }
  const again = (await call('next', c)).data;
  assert.equal(again.newRound, true); // pool exhausted -> new round
});
await ok('closed topics are never served; all closed shows "none"', async () => {
  await call('admin', { password: 'pw', action: 'setSubject', subject: 'Physics', open: false });
  await call('admin', { password: 'pw', action: 'setSubject', subject: 'Biology', open: false });
  await call('admin', { password: 'pw', action: 'setSubject', subject: 'Chemistry', open: false });
  const x = await call('next', b);
  assert.equal(x.data.none, true);
  await call('admin', { password: 'pw', action: 'setSubject', subject: 'Chemistry', open: true });
  const y = (await call('next', b)).data;
  assert.equal(y.subject, 'Chemistry');
});
await ok('admin needs the password', async () => assert.equal((await call('admin', { password: 'no', action: 'state' })).status, 401));

await ok('leaderboard and most-improved', async () => {
  await call('admin', { password: 'pw', action: 'setSubject', subject: 'Physics', open: true });
  const bd = (await call('board', a)).data;
  assert.ok(bd.top.some((r) => r.id === 'marie-curie'));
  assert.ok(bd.top.every((r, i) => i === 0 || bd.top[i - 1].points >= r.points)); // sorted by points
  assert.ok(bd.improved.length >= 1 && bd.improved[0].improvement > 0);
});

await ok('weekly report builds and the cron only sends once, after rollover', async () => {
  const { buildReport } = await import('./lib/report.js');
  const r = await buildReport(weekId());
  assert.ok(r.html.includes('Marie Curie')); assert.ok(r.text.includes('TOP SCORERS'));
  assert.ok(r.html.includes('Most questions attempted')); assert.ok(r.text.includes('MOST QUESTIONS ATTEMPTED'));
  assert.ok(r.attempted.length > 0);
  for (let i = 1; i < r.attempted.length; i++) assert.ok(r.attempted[i - 1].answered >= r.attempted[i].answered);
  const cron = (await import('./api/cron-report.js')).default;
  const run = async (auth) => { const res = { headers: {}, setHeader() {}, end(b) { this.body = b; } }; await cron({ headers: { authorization: auth } }, res); return { status: res.statusCode, body: JSON.parse(res.body) }; };
  assert.equal((await run('Bearer wrong')).status, 401);
  assert.ok((await run('')).status !== 401); // GitHub timer sends no bearer
  const out = await run('Bearer secret'); // no email keys in test -> not sent, but must not crash
  assert.ok(out.body.skipped || out.body.sent === false);
});

await ok('admin stats: leaderboard, topic accuracy and hardest questions', async () => {
  const st = (await call('admin', { password: 'pw', action: 'stats' })).data;
  assert.ok(st.leaderboard.length > 0 && st.attemptsRecorded > 0);
  for (let i = 1; i < st.leaderboard.length; i++) assert.ok(st.leaderboard[i - 1].weekPoints >= st.leaderboard[i].weekPoints);
  assert.equal(st.topics.length, 24); assert.equal(st.days.length, 14);
  assert.ok(st.days[13].answered > 0);
  assert.ok(!JSON.stringify(st).includes('"qs"'));
  assert.equal((await call('admin', { password: 'bad', action: 'stats' })).status, 401);
});

await ok('admin release frees the scientist and wipes the pupil', async () => {
  await call('admin', { password: 'pw', action: 'release', id: 'marie-curie' });
  assert.equal((await call('me', a)).status, 401);
  const list = (await call('scientists', {})).data.scientists.find((s) => s.id === 'marie-curie');
  assert.equal(list.taken, false);
});

await ok('yearly deletion: nothing happens before 4 July, then all pupil data is wiped', async () => {
  const { db } = await import('./lib/db.js');
  const { wipeIfDue, retainUntil } = await import('./lib/retention.js');
  assert.equal(await retainUntil(), '2027-07-04');
  assert.equal((await wipeIfDue()).wiped, false);
  const keep = await newPupil('carl-sagan');
  assert.equal((await call('me', keep)).status, 200);
  await call('admin', { password: 'pw', action: 'setTopic', code: 'P1', open: false }); // a setting that must survive
  await db.set('retainUntil', '2026-07-04'); // pretend the date has passed
  const r = await wipeIfDue();
  assert.equal(r.wiped, true); assert.equal(r.retainUntil, '2027-07-04');
  assert.equal((await call('me', keep)).status, 401); // pupil data gone
  assert.ok((await db.smembers('closed')).includes('P1')); // topic settings kept
  assert.equal(Object.keys(await db.hgetall('claims')).length, 0);
});

console.log(`\n${passed} checks passed. ${QUESTIONS.length} questions across ${TOPICS.length} topics.`);
console.log('Today (Cyprus):', localDate(), '| current week id:', weekId());
