import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { toPlay as spotifyPlay, sourceLabel } from '../src/sources/spotify.js';
import { toPlay as lastfmPlay, createLastfmSource, DEFAULT_DURATION_MS } from '../src/sources/lastfm.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

test('Spotify items become normalized plays', () => {
  const p = spotifyPlay({ played_at: '2026-12-13T08:00:00Z', context: { type: 'collection' }, track: { name: 'Song', duration_ms: 200000, artists: [{ name: 'Band' }, { name: 'Guest' }] } });
  assert.deepEqual(p, { endedAt: Date.parse('2026-12-13T08:00:00Z'), durationMs: 200000, artist: 'Band', source: 'Liked Songs', title: 'Song' });
  assert.equal(sourceLabel(undefined), 'Other');
});

test('Last.fm scrobbles: start time + length = end, now-playing skipped, pages followed, lengths looked up once', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    calls.push(u.searchParams.get('method'));
    if (u.searchParams.get('method') === 'track.getinfo' || u.searchParams.get('method') === 'track.getInfo') {
      return json({ track: { duration: u.searchParams.get('track') === 'Known' ? '180000' : '0' } });
    }
    const page = Number(u.searchParams.get('page'));
    const track = (name, uts) => ({ name, artist: { '#text': 'Band' }, date: { uts: String(uts) } });
    if (page === 1) {
      return json({ recenttracks: { '@attr': { totalPages: '2' }, track: [{ name: 'Live', artist: { '#text': 'Band' }, '@attr': { nowplaying: 'true' } }, track('Known', 1765612800)] } });
    }
    return json({ recenttracks: { '@attr': { totalPages: '2' }, track: [track('Unknown', 1765612500), track('Known', 1765612200)] } });
  };
  const src = createLastfmSource({ LASTFM_API_KEY: 'k', LASTFM_USER: 'u' });
  const plays = await src.fetchPlays({ after: 0, log: () => {} });
  assert.equal(plays.length, 3);
  const known = plays.find((p) => p.endedAt === 1765612800000 + 180000);
  assert.ok(known, 'end = start + looked-up length');
  assert.ok(plays.some((p) => p.durationMs === DEFAULT_DURATION_MS), 'unknown length falls back to the default');
  assert.equal(calls.filter((m) => m.toLowerCase() === 'track.getinfo').length, 2, 'each track looked up once');
  assert.equal(src.detectSkips, false);
});

test('Last.fm errors are reported in plain words', async () => {
  globalThis.fetch = async () => json({ error: 6, message: 'User not found' }, 200);
  const src = createLastfmSource({ LASTFM_API_KEY: 'k', LASTFM_USER: 'nobody' });
  await assert.rejects(src.fetchPlays({ after: 0, log: () => {} }), /User not found/);
});

test('lastfm toPlay keeps the artist name', () => {
  const p = lastfmPlay({ name: 'X', artist: { '#text': 'Y' }, date: { uts: '100' } }, 1000);
  assert.equal(p.endedAt, 101000);
  assert.equal(p.artist, 'Y');
});
