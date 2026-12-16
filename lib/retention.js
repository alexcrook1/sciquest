import { db } from './db.js';
import { localDate } from './week.js';

// All pupil data is deleted automatically every 4 July (Cyprus date).
// Topic open/closed settings are kept. The date is stored so it can be shown in /admin.
const nextJuly4 = (today) => {
  const y = Number(today.slice(0, 4));
  return today < `${y}-07-04` ? `${y}-07-04` : `${y + 1}-07-04`;
};

export async function retainUntil() {
  let d = await db.get('retainUntil');
  if (!d) { d = nextJuly4(localDate()); await db.set('retainUntil', d); }
  return String(d);
}

export async function wipeAllPupilData() {
  const keys = new Set(['claims', 'labels', 'qs']);
  for (const p of ['user:*', 'seen:*', 'pending:*', 'wk:*', 'day:*', 'reportSent:*']) {
    for (const k of await db.keys(p)) keys.add(k);
  }
  if (keys.size) await db.del(...keys);
  return keys.size;
}

export async function wipeIfDue() {
  const due = await retainUntil();
  const today = localDate();
  if (today < due) return { wiped: false, retainUntil: due };
  const count = await wipeAllPupilData();
  const next = nextJuly4(today);
  await db.set('retainUntil', next);
  return { wiped: true, keysDeleted: count, retainUntil: next };
}
