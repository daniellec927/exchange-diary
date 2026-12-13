// Run with:  node tests/stats.test.mjs
import assert from 'node:assert/strict';
import { currentStreak, longestStreak, perWeek, perMonth, weekStart, monthCalendar } from '../js/stats.js';

const today = '2026-12-13'; // a Sunday

// streaks
assert.equal(currentStreak(['2026-12-11', '2026-12-12', '2026-12-13'], today), 3);
assert.equal(currentStreak(['2026-12-11', '2026-12-12'], today), 2, 'yesterday keeps streak alive');
assert.equal(currentStreak(['2026-12-10', '2026-12-11'], today), 0, 'missed yesterday = broken');
assert.equal(currentStreak(['2026-12-13', '2026-12-13'], today), 1, 'two entries same day count once');
assert.equal(currentStreak([], today), 0);
assert.equal(longestStreak(['2026-01-01', '2026-01-02', '2026-01-03', '2026-02-01', '2026-02-02']), 3);
assert.equal(longestStreak(['2025-12-31', '2026-01-01']), 2, 'across new year');
assert.equal(longestStreak([]), 0);

// weeks start on Monday
assert.equal(weekStart('2026-12-13'), '2026-12-07');
assert.equal(weekStart('2026-12-07'), '2026-12-07');
const w = perWeek(['2026-12-07', '2026-12-13', '2026-12-06', '2026-01-01'], 2, today);
assert.deepEqual(w.map(b => b.count), [1, 2]);
assert.equal(w[1].start, '2026-12-07');

// months, crossing a year boundary
const m = perMonth(['2026-12-01', '2026-11-30', '2025-12-15'], 13, today);
assert.equal(m.length, 13);
assert.equal(m[0].key, '2025-12');
assert.equal(m[0].count, 1);
assert.deepEqual(m.slice(-2).map(b => b.count), [1, 1]);

// calendar: Dec 2026 starts on a Tuesday -> 1 blank cell
const cal = monthCalendar(['2026-12-13'], '2026-12');
assert.equal(cal[0][0], null);
assert.equal(cal[0][1].day, 1);
assert.equal(cal.flat().filter(Boolean).length, 31);
assert.equal(cal.flat().find(c => c && c.day === 13).count, 1);

console.log('✅ all stats tests passed');
