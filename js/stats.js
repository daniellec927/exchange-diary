// ============================================================
//  stats.js — the "analytics layer"
//  Pure functions: dates go in, numbers come out. No database,
//  no DOM. That makes them easy to test (see tests/stats.test.mjs).
//
//  Every date here is a 'YYYY-MM-DD' string, the same format the
//  database's `date` column returns.
// ============================================================

const DAY = 24 * 60 * 60 * 1000;

// 'YYYY-MM-DD' -> day number (days since 1970). Using UTC avoids
// daylight-saving bugs where a "day" is 23 or 25 hours long.
export function dayNum(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function isoFromDayNum(n) {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

// Today's date in the user's own timezone, as 'YYYY-MM-DD'.
export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Unique, sorted day numbers (writing twice in one day counts once).
function uniqueDays(dates) {
  return [...new Set(dates.map(dayNum))].sort((a, b) => a - b);
}

// Current streak: consecutive days ending today.
// If you haven't written yet today but did yesterday, the streak is
// still alive (you have until midnight!).
export function currentStreak(dates, today = todayISO()) {
  const days = new Set(uniqueDays(dates));
  let cursor = dayNum(today);
  if (!days.has(cursor)) cursor -= 1; // grace period for today
  let streak = 0;
  while (days.has(cursor)) { streak++; cursor--; }
  return streak;
}

// Longest run of consecutive days ever.
export function longestStreak(dates) {
  const days = uniqueDays(dates);
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev !== null && d === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

// Monday of the week containing `iso` (weeks start on Monday).
export function weekStart(iso) {
  const n = dayNum(iso);
  const weekday = (new Date(n * DAY).getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  return isoFromDayNum(n - weekday);
}

// Entries per week for the last `count` weeks (oldest first).
// Returns [{ label: 'MM/DD', start: 'YYYY-MM-DD', count: 3 }, ...]
export function perWeek(dates, count = 8, today = todayISO()) {
  const thisWeek = dayNum(weekStart(today));
  const buckets = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = isoFromDayNum(thisWeek - i * 7);
    buckets.push({ start, label: start.slice(5).replace('-', '/'), count: 0 });
  }
  const index = new Map(buckets.map((b, i) => [b.start, i]));
  for (const d of dates) {
    const i = index.get(weekStart(d));
    if (i !== undefined) buckets[i].count++;
  }
  return buckets;
}

// Entries per month for the last `count` months (oldest first).
export function perMonth(dates, count = 6, today = todayISO()) {
  let [y, m] = today.split('-').map(Number);
  const buckets = [];
  for (let i = 0; i < count; i++) {
    buckets.unshift({ key: `${y}-${String(m).padStart(2, '0')}`, label: `${m}월`, count: 0 });
    m--; if (m === 0) { m = 12; y--; }
  }
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  for (const d of dates) {
    const i = index.get(d.slice(0, 7));
    if (i !== undefined) buckets[i].count++;
  }
  return buckets;
}

// A month calendar for the heatmap: weeks × 7 cells (Mon-first).
// Each cell is null (padding) or { iso, day, count }.
export function monthCalendar(dates, monthKey /* 'YYYY-MM' */) {
  const counts = new Map();
  for (const d of dates) if (d.startsWith(monthKey)) counts.set(d, (counts.get(d) || 0) + 1);
  const [y, m] = monthKey.split('-').map(Number);
  const first = dayNum(`${monthKey}-01`);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(first * DAY).getUTCDay() + 6) % 7;
  const cells = Array(lead).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = isoFromDayNum(first + d - 1);
    cells.push({ iso, day: d, count: counts.get(iso) || 0 });
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Everything the stats screen needs, for one person.
export function summarize(dates, today = todayISO()) {
  return {
    total: dates.length,
    current: currentStreak(dates, today),
    longest: longestStreak(dates),
    weeks: perWeek(dates, 8, today),
    months: perMonth(dates, 6, today),
    calendar: monthCalendar(dates, today.slice(0, 7)),
  };
}
