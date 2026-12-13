import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateListening, summarize, mergeDay, minutesInHours, localDate, localHour } from '../src/core/stats.js';

const MIN = 60_000;
const t = (iso) => Date.parse(iso);
const play = (iso, min, extra = {}) => ({ endedAt: t(iso), durationMs: min * MIN, artist: 'A', source: 'Playlist', ...extra });
const TZ = 'Africa/Cairo';

test('skipped song counts only the time until the next play, and is a skip', () => {
  const out = estimateListening([play('2026-12-13T08:00:00Z', 3), play('2026-12-13T08:00:40Z', 4)], t('2026-12-13T07:57:00Z'));
  assert.equal(out[0].listenedMs, 3 * MIN);
  assert.equal(out[0].skipped, false);
  assert.equal(out[1].listenedMs, 40_000);
  assert.equal(out[1].skipped, true);
});

test('skips are never reported when the source cannot detect them', () => {
  const out = estimateListening([play('2026-12-13T08:00:00Z', 3), play('2026-12-13T08:00:40Z', 4)], null, { detectSkips: false });
  assert.equal(out[1].skipped, false);
});

test('a pause counts the full song (never more) and breaks the session', () => {
  const [p] = estimateListening([play('2026-12-13T12:00:00Z', 3)], t('2026-12-13T08:00:00Z'));
  assert.equal(p.listenedMs, 3 * MIN);
  assert.equal(p.continues, false);
});

test('days and hours follow the configured time zone', () => {
  assert.equal(localDate(t('2026-12-13T23:30:00Z'), TZ), '2026-12-14');
  assert.equal(localDate(t('2026-12-13T23:30:00Z'), 'America/New_York'), '2026-12-13');
  assert.equal(localHour(t('2026-12-13T08:30:00Z'), TZ), 10);
});

test('summarize: totals, skips, hours, artists and sources per day', () => {
  const { days } = summarize(
    estimateListening([play('2026-12-13T08:03:00Z', 3, { artist: 'X', source: 'Album' }), play('2026-12-13T08:06:00Z', 3, { artist: 'X' }), play('2026-12-13T08:06:30Z', 4, { artist: 'Y' })]),
    TZ,
  );
  const d = days.get('2026-12-13');
  assert.equal(d.minutes, 6.5);
  assert.equal(d.tracks, 3);
  assert.equal(d.skips, 1);
  assert.equal(d.hours[10], 6.5);
  assert.deepEqual(d.artists, { X: 6, Y: 0.5 });
  assert.deepEqual(d.sources, { Album: 3, Playlist: 3.5 });
});

test('sessions carry over between runs and are credited to the day they end', () => {
  const r1 = summarize(estimateListening([play('2026-12-13T08:03:00Z', 3), play('2026-12-13T08:06:00Z', 3), play('2026-12-13T10:03:00Z', 3)]), TZ);
  assert.equal(r1.days.get('2026-12-13').longestSessionMin, 6);
  assert.equal(r1.openSessionMin, 3);
  const r2 = summarize(
    estimateListening([play('2026-12-13T10:06:00Z', 3), play('2026-12-13T10:09:00Z', 3), play('2026-12-13T10:12:00Z', 3)], t('2026-12-13T10:03:00Z')),
    TZ,
    r1.openSessionMin,
  );
  assert.equal(r2.openSessionMin, 12);
  assert.equal(r2.days.get('2026-12-13').longestSessionMin, 12);
});

test('mergeDay adds to what was saved and keeps top artists', () => {
  const a = { minutes: 10, tracks: 3, skips: 1, lastPlayedAt: 5, longestSessionMin: 8, openSessionMin: 2, hours: Array(24).fill(0), artists: { A: 6, B: 4 }, sources: { Playlist: 10 } };
  const b = { minutes: 5, tracks: 2, skips: 0, lastPlayedAt: 9, longestSessionMin: 5, openSessionMin: 7, hours: Array(24).fill(0).map((_, i) => (i === 3 ? 5 : 0)), artists: { B: 5, C: 1 }, sources: { Album: 5 } };
  const m = mergeDay(a, b, { topArtists: 2 });
  assert.equal(m.minutes, 15);
  assert.equal(m.tracks, 5);
  assert.equal(m.skips, 1);
  assert.equal(m.lastPlayedAt, 9);
  assert.equal(m.longestSessionMin, 8);
  assert.equal(m.openSessionMin, 7);
  assert.equal(m.hours[3], 5);
  assert.deepEqual(m.artists, { B: 9, A: 6 });
  assert.deepEqual(m.sources, { Playlist: 10, Album: 5 });
  assert.equal(mergeDay(null, b, { detectSkips: false }).skips, null);
});

test('minutesInHours handles ranges that wrap past midnight', () => {
  const h = Array(24).fill(1);
  assert.equal(minutesInHours(h, [9, 17]), 8);
  assert.equal(minutesInHours(h, [23, 5]), 6);
});
