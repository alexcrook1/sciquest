'use strict';
const $ = (s) => document.querySelector(s);
const app = $('#app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
let me = null, question = null, answered = false, tab = 'play', busy = false;

async function api(path, extra = {}) {
  const r = await fetch('/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: LS.get('sq_id'), token: LS.get('sq_token'), ...extra }),
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(data.error || 'error'); e.status = r.status; throw e; }
  return data;
}

// ---------------------------------------------------------------- effects
const cv = $('#fx'), cx = cv.getContext('2d');
let bits = [], raf = 0;
function sizeCv() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
addEventListener('resize', sizeCv); sizeCv();
function confetti(n = 70) {
  const cols = ['#ffd23f', '#22d3ee', '#7c5cff', '#22c55e', '#f97316', '#f43f5e'];
  for (let i = 0; i < n; i++) bits.push({
    x: innerWidth / 2, y: innerHeight * 0.42, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 3,
    s: Math.random() * 7 + 4, c: cols[i % cols.length], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, life: 70 + Math.random() * 30,
  });
  if (!raf) raf = requestAnimationFrame(tick);
}
function tick() {
  cx.clearRect(0, 0, cv.width, cv.height);
  const d = devicePixelRatio;
  bits = bits.filter((b) => b.life-- > 0);
  for (const b of bits) {
    b.vy += 0.45; b.x += b.vx; b.y += b.vy; b.r += b.vr;
    cx.save(); cx.translate(b.x * d, b.y * d); cx.rotate(b.r); cx.fillStyle = b.c; cx.globalAlpha = Math.min(1, b.life / 25);
    cx.fillRect(-b.s * d / 2, -b.s * d / 4, b.s * d, b.s * d / 2); cx.restore();
  }
  raf = bits.length ? requestAnimationFrame(tick) : 0;
  if (!bits.length) cx.clearRect(0, 0, cv.width, cv.height);
}
function floaty(text) { const e = document.createElement('div'); e.className = 'floaty'; e.textContent = text; document.body.appendChild(e); setTimeout(() => e.remove(), 1100); }
function toast(text) { const e = document.createElement('div'); e.className = 'toast'; e.textContent = text; document.body.appendChild(e); setTimeout(() => e.remove(), 2500); }
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch {} }

// ---------------------------------------------------------------- views
function hero(sub) {
  return `<div class="hero"><div class="logo">🧪</div><h1>Sci<span>Quest</span></h1><p>${sub}</p></div>`;
}

async function showPicker(msg) {
  $('#nav').classList.add('hidden');
  app.innerHTML = hero('Pick your scientist. This is your name on the leaderboard!') + '<div class="empty">Loading scientists…</div>';
  try {
    const { scientists } = await api('scientists');
    app.innerHTML = hero('Pick your scientist. This is your name on the leaderboard!') +
      (msg ? `<div class="note">${esc(msg)}</div>` : '') +
      '<div class="picker">' + scientists.map((s) =>
        `<button class="sci" style="--h:${s.hue}" data-id="${s.id}" ${s.taken ? 'disabled' : ''}><span class="em">${s.emoji}</span><span class="nm">${esc(s.name)}</span></button>`).join('') + '</div>' +
      '<p style="text-align:center;opacity:.8;font-weight:700;margin-top:18px;font-size:13px">One scientist per phone. Choose carefully: you can’t swap later without asking your teacher.</p>';
    app.querySelectorAll('.sci').forEach((b) => b.addEventListener('click', () => claim(b.dataset.id, b)));
  } catch { app.innerHTML = hero('Oops') + '<div class="note">Couldn’t load. Check your connection and refresh.</div>'; }
}

async function claim(id, btn) {
  if (busy) return; busy = true; btn.style.opacity = '.6';
  try {
    const r = await api('join', { id });
    LS.set('sq_id', r.id); LS.set('sq_token', r.token);
    await start();
  } catch (e) {
    busy = false;
    showPicker(e.status === 409 ? 'Someone just grabbed that one. Pick another!' : 'Something went wrong. Try again.');
  }
  busy = false;
}

function topHtml() {
  const L = me.level, d = me.daily, c = 2 * Math.PI * 16;
  const frac = Math.min(1, d.count / d.goal);
  return `
  <div class="top">
    <div class="avatar" style="--h:${me.hue}">${me.emoji}</div>
    <div class="who"><b>${esc(me.name)}</b><small>Lv ${L.level} · ${esc(L.title)}</small>
      <div class="xp"><i style="width:${Math.round(L.progress * 100)}%"></i></div></div>
  </div>
  <div class="chips">
    <div class="chip flame" id="c-streak"><b>🔥 ${me.streak}</b><small>In a row</small></div>
    <div class="chip" id="c-pts"><b>⭐ ${me.points}</b><small>Points</small></div>
    <div class="chip"><svg class="ring" viewBox="0 0 40 40"><circle class="bg" cx="20" cy="20" r="16"/><circle class="fg" cx="20" cy="20" r="16" transform="rotate(-90 20 20)" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}"/><text x="20" y="25" text-anchor="middle">${Math.min(d.count, d.goal)}</text></svg><small>Daily ${d.goal}</small></div>
  </div>`;
}

function goalHtml() {
  const w = me.week.correct, l = me.lastWeek.correct;
  let line, pct;
  if (l === 0) { line = `This week: <b>${w}</b> correct. Set a score for next week to beat!`; pct = w ? 100 : 0; }
  else if (w > l) { line = `<b>${w}</b> correct this week, beating last week’s ${l}! Keep going 🚀`; pct = 100; }
  else { line = `Last week you got <b>${l}</b> right. This week: <b>${w}</b>. <b>${l - w + 1}</b> more to beat it!`; pct = Math.round((100 * w) / (l + 1)); }
  return `<div class="goal">${line}<div class="meter"><i style="width:${pct}%"></i></div></div>`;
}

function renderPlay() {
  $('#nav').classList.remove('hidden');
  $('#tab-play').className = 'on'; $('#tab-board').className = '';
  let q = '';
  if (!question) q = '<div class="empty">Loading your next question…</div>';
  else if (question.none) q = '<div class="empty">🔒 No topics are open right now. Your teacher will unlock some soon!</div>';
  else {
    q = `<div class="qcard" id="qcard">
      <span class="tag ${question.subject}">${question.subject} · ${esc(question.topic)}</span>
      <div class="qtext">${esc(question.q)}</div>
      <div class="opts">${question.options.map((o, i) => `<button class="opt" data-i="${i}"><span class="k">${'ABCD'[i]}</span><span>${esc(o)}</span></button>`).join('')}</div>
      <div id="fb"></div></div>`;
  }
  app.innerHTML = topHtml() + goalHtml() + q;
  app.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => choose(+b.dataset.i)));
}

async function choose(i) {
  if (answered || busy) return; answered = true; busy = true;
  const btns = [...app.querySelectorAll('.opt')];
  btns.forEach((b) => (b.disabled = true));
  try {
    const before = me.level.level;
    const r = await api('answer', { choice: i });
    me = r.me;
    btns[r.correctIndex].classList.add('good');
    btns.forEach((b, k) => { if (k !== r.correctIndex && k !== i) b.classList.add('dim'); });
    if (!r.correct) btns[i].classList.add('bad');
    const wrap = $('#fb');
    wrap.innerHTML = `<div class="fb ${r.correct ? 'good' : 'bad'}">
      <h3><span>${r.correct ? pick(['✅ Correct!', '✅ Nailed it!', '✅ Brilliant!', '✅ Yes!']) : '❌ Not quite'}</span><span>${r.points ? '+' + r.points : ''}</span></h3>
      ${r.correct ? '' : `<div class="ans">Correct answer: <b>${esc(question.options[r.correctIndex])}</b></div>`}
      <div class="why">${esc(r.explanation)}</div>
      ${r.breakdown.length > 1 ? `<div class="bonus">${r.breakdown.map((b) => `<span class="${b.milestone ? 'ms' : ''}">${esc(b.label)} +${b.pts}</span>`).join('')}</div>` : ''}
    </div><button class="next ${r.correct ? 'go' : ''}" id="next">Next question →</button>`;
    $('#next').addEventListener('click', loadQuestion);
    $('#next').scrollIntoView({ behavior: 'smooth', block: 'center' });
    // refresh header + goal without disturbing the question card
    const tmp = document.createElement('div'); tmp.innerHTML = topHtml() + goalHtml();
    const kids = [...tmp.children];
    [...app.children].slice(0, 3).forEach((el, k) => el.replaceWith(kids[k]));
    if (r.correct) {
      floaty('+' + r.points); buzz(25);
      $('#c-streak').classList.add('pulse'); $('#c-pts').classList.add('pulse');
      const ms = r.breakdown.find((b) => b.milestone);
      if (ms) { confetti(110); toast('🎉 ' + ms.label + ' +' + ms.pts); }
      else if (me.streak >= 3 && me.streak % 3 === 0) confetti(40);
    } else buzz([60, 40, 60]);
    if (me.level.level > before) { confetti(140); toast('⬆️ Level up! ' + me.level.title); }
  } catch (e) {
    answered = false;
    if (e.status === 401) { LS.del('sq_id'); LS.del('sq_token'); return showPicker('Your scientist was reset. Pick one to continue.'); }
    if (e.status === 409) return loadQuestion();
    btns.forEach((b) => (b.disabled = false));
    toast('Connection hiccup. Try again!');
  }
  busy = false;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

async function loadQuestion() {
  answered = false; busy = false; question = null;
  if (tab === 'play') renderPlay();
  try {
    question = await api('next');
    if (question.newRound) toast('🔁 You’ve done every question! Round 2 starts now');
  } catch (e) {
    if (e.status === 401) { LS.del('sq_id'); LS.del('sq_token'); return showPicker('Your scientist was reset. Pick one to continue.'); }
    question = { none: true };
  }
  if (tab === 'play') { renderPlay(); window.scrollTo({ top: 0 }); }
}

async function renderBoard() {
  $('#tab-play').className = ''; $('#tab-board').className = 'on';
  app.innerHTML = topHtml() + '<div class="empty">Loading leaderboard…</div>';
  try {
    const b = await api('board');
    const rows = (arr, f) => arr.length ? arr.map((r, i) => `<div class="row ${r.id === me.id ? 'me' : ''}"><span class="pos">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="e">${r.emoji}</span><span class="n">${esc(r.name)}</span><span class="v">${f(r)}</span></div>`).join('') : '<div class="note" style="margin-top:4px">Nobody yet. Be the first!</div>';
    const acc = me.week.answered ? Math.round((100 * me.week.correct) / me.week.answered) : 0;
    app.innerHTML = topHtml() + `
      <div class="panel"><h2>🏆 Top scorers this week</h2><div class="sub">Resets Monday 8am${b.myRank ? ` · You’re #${b.myRank} of ${b.players}` : ''}</div>${rows(b.top, (r) => r.points + ' pts')}</div>
      <div class="panel"><h2>📈 Most improved so far</h2><div class="sub">Most extra correct answers compared with last week</div>${rows(b.improved, (r) => '+' + r.improvement)}</div>
      <div class="panel"><h2>📊 Your week</h2><div class="sub">&nbsp;</div>
        <div class="row"><span class="n">Questions answered</span><span class="v">${me.week.answered}</span></div>
        <div class="row"><span class="n">Correct</span><span class="v">${me.week.correct} (${acc}%)</span></div>
        <div class="row"><span class="n">Best streak (ever)</span><span class="v">🔥 ${me.bestStreak}</span></div>
        <div class="row"><span class="n">Days in a row playing</span><span class="v">📅 ${me.dayStreak}</span></div></div>`;
  } catch (e) {
    if (e.status === 401) { LS.del('sq_id'); LS.del('sq_token'); return showPicker('Your scientist was reset. Pick one to continue.'); }
    app.innerHTML = topHtml() + '<div class="note">Couldn’t load the leaderboard.</div>';
  }
}

function setTab(t) { tab = t; if (t === 'play') { renderPlay(); if (!question) loadQuestion(); } else renderBoard(); }
$('#tab-play').addEventListener('click', () => setTab('play'));
$('#tab-board').addEventListener('click', () => setTab('board'));

async function start() {
  if (!LS.get('sq_id') || !LS.get('sq_token')) return showPicker();
  try { me = await api('me'); }
  catch (e) {
    if (e.status === 401) { LS.del('sq_id'); LS.del('sq_token'); return showPicker('Your scientist was reset. Pick one to continue.'); }
    app.innerHTML = hero('Oops') + '<div class="note">Couldn’t connect. Check your signal and refresh.</div>'; return;
  }
  tab = 'play'; question = null; renderPlay(); loadQuestion();
}
start();
