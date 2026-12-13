import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig } from '../src/core/config.js';
import { runSync } from '../src/core/sync.js';
import { createCsvDestination } from '../src/destinations/csv.js';
import { createObsidianDestination } from '../src/destinations/obsidian.js';
import { computeStats } from '../src/dashboard/stats.js';

const MIN = 60_000;
const t = (iso) => Date.parse(iso);

/** A fake source that, like Spotify, returns plays after `after`. */
function fakeSource(history, detectSkips = true) {
  return {
    name: 'fake',
    detectSkips,
    async fetchPlays({ after }) {
      return history.filter((p) => p.endedAt > after);
    },
  };
}
const p = (iso, min, artist = 'A') => ({ endedAt: t(iso), durationMs: min * MIN, artist, source: 'Playlist' });

test('end to end: CSV + Obsidian, several runs, no double counting, dashboard numbers', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'll-'));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'll-vault-'));
  const { config } = resolveConfig({
    timezone: 'Africa/Cairo',
    destinations: ['csv', 'obsidian'],
    obsidian: { vaultPath: vault },
    focus: { workHours: [10, 18], lateHours: [23, 5], baselineMinutesPerDay: 150, targetMinutesPerDay: 60 },
    habits: ['Read'],
  });
  const dests = [createCsvDestination({ config, root }), createObsidianDestination({ config })];
  for (const d of dests) await d.setup({ log: () => {} });
  const quiet = () => {};

  const history = [p('2026-12-13T08:03:00Z', 3), p('2026-12-13T08:06:00Z', 3), p('2026-12-13T08:06:30Z', 4, 'B')];
  const now1 = t('2026-12-13T09:00:00Z');
  await runSync({ config, source: fakeSource(history), destinations: dests, log: quiet, now: now1 });
  // Nothing new: nothing changes.
  const r2 = await runSync({ config, source: fakeSource(history), destinations: dests, log: quiet, now: now1 });
  assert.equal(r2.plays, 0);

  // More listening, continuing the session, then a late-night song after midnight Cairo time.
  history.push(p('2026-12-13T08:10:30Z', 4, 'B'), p('2026-12-13T21:30:00Z', 3, 'C'), p('2026-12-13T22:05:00Z', 3, 'A'));
  await runSync({ config, source: fakeSource(history), destinations: dests, log: quiet, now: t('2026-12-13T22:10:00Z') });

  for (const d of dests) {
    const day13 = await d.readDay('2026-12-13');
    assert.equal(day13.minutes, 13.5, `${d.name}: 3 + 3 + 0.5 + 4 + 3`);
    assert.equal(day13.tracks, 5);
    assert.equal(day13.skips, 1);
    assert.equal(day13.longestSessionMin, 10.5);
    assert.equal(day13.hours[23], 3);
    const day14 = await d.readDay('2026-12-14');
    assert.equal(day14.minutes, 3);
  }
  // Both destinations agree.
  const [a, b] = await Promise.all(dests.map((d) => d.readAll()));
  assert.deepEqual(a.days, b.days);

  // Dashboard maths on top (viewing on Dec 15, so the 14th is a full day).
  const s = computeStats({ ...a, settings: { timezone: config.timezone, source: 'spotify', focus: config.focus, habits: config.habits } }, new Date('2026-12-15T10:00:00Z'));
  assert.equal(s.firstDay, '2026-12-13');
  assert.equal(s.avgDays, 1);
  assert.equal(s.avgMinutes, 3);
  assert.equal(s.vsBaseline, -147);
  assert.equal(s.daysOnTarget, 1);
  assert.equal(s.lateAvg, 3);
  assert.deepEqual(s.artists.map((x) => [x.name, x.minutes]), [['A', 9], ['B', 4.5], ['C', 3]]);
});

test('first run looks back only firstRunHours', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'll-'));
  const { config } = resolveConfig({ destinations: ['csv'], advanced: { firstRunHours: 2 } });
  const d = createCsvDestination({ config, root });
  const now = t('2026-12-13T12:00:00Z');
  const res = await runSync({ config, source: fakeSource([p('2026-12-13T08:00:00Z', 3), p('2026-12-13T11:00:00Z', 3)]), destinations: [d], log: () => {}, now });
  assert.equal(res.plays, 1);
});
