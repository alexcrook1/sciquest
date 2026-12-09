// All date logic uses Cyprus time (Asia/Nicosia), so daylight saving is handled.
// A "week" runs from Monday 08:00 to the following Monday 08:00 and is labelled
// by the date of the Monday it started on, e.g. "2026-12-14".
const TZ = 'Asia/Nicosia';
const DAY = 86400000;
const WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
const pad = (n) => String(n).padStart(2, '0');

function parts(ms) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  });
  const o = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, wd: o.weekday };
}

export function localDate(ms = Date.now()) {
  const p = parts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function addDays(dateStr, n) {
  return new Date(Date.parse(dateStr + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
}

export function weekId(ms = Date.now()) {
  const p = parts(ms);
  const wall = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
  const back = (WD[p.wd] - 1 + 7) % 7; // days since Monday
  let mon = Date.UTC(p.y, p.m - 1, p.d - back, 8, 0);
  if (wall < mon) mon -= 7 * DAY;
  return new Date(mon).toISOString().slice(0, 10);
}

export const shiftWeek = (id, n) => addDays(id, 7 * n);

export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
}

export function prettyDate(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
