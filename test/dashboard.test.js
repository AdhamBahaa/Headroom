import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStreaks } from '../src/dashboard/stats.js';

test('streaks: today stays open, a missed past day breaks it, "from" delays a habit', () => {
  const habits = [
    { day: '2026-12-10', done: { Read: true, Walk: true } },
    { day: '2026-12-11', done: { Read: false, Walk: true } },
    { day: '2026-12-12', done: { Read: true, Walk: true } },
    { day: '2026-12-13', done: { Read: true, Walk: false } },
    { day: '2026-12-14', done: { Read: false, Walk: false } }, // today, not ticked yet
    { day: '2026-12-20', done: { Read: true } }, // future rows are ignored
  ];
  const [read, walk, late] = computeStreaks(habits, [{ name: 'Read' }, { name: 'Walk' }, { name: 'Late', from: '2026-12-30' }], '2026-12-14');
  assert.deepEqual(read, { name: 'Read', current: 2, best: 2, done: 3, tracked: 5 });
  assert.deepEqual(walk, { name: 'Walk', current: 0, best: 3, done: 3, tracked: 5 });
  assert.equal(late.tracked, 0);
});
