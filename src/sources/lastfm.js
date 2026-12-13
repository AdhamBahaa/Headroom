// Last.fm: works with any player that scrobbles (Apple Music, YouTube Music,
// Tidal, Deezer, Spotify, and more). Full history, no Premium, no user limit.
// Limits: Last.fm only logs a song after you've heard about half of it (or 4
// minutes), so skips can't be detected. Track lengths come from track.getInfo;
// when Last.fm doesn't know one, 3.5 minutes is assumed.
import { fetchJson, sleep } from '../core/http.js';

const API = 'https://ws.audioscrobbler.com/2.0/';
export const DEFAULT_DURATION_MS = 210_000;
const MAX_PAGES = 20;

async function call(params, apiKey, label) {
  const url = new URL(API);
  for (const [k, v] of Object.entries({ ...params, api_key: apiKey, format: 'json' })) url.searchParams.set(k, String(v));
  const { ok, status, body } = await fetchJson(url, { headers: { 'User-Agent': 'listening-log' } }, { label });
  if (!ok || body.error) throw new Error(`${label} failed (${status}${body.error ? `, Last.fm error ${body.error}` : ''}): ${body.message ?? ''}`.trim());
  return body;
}

/**
 * Last.fm stamps a scrobble with when the track started. The core expects the
 * end of a play, so start + length. Tracks still playing ("now playing") have no
 * timestamp and are left for the next sync.
 */
export function toPlay(track, durationMs) {
  const startedAt = Number(track.date?.uts) * 1000;
  return {
    endedAt: startedAt + durationMs,
    durationMs,
    artist: track.artist?.['#text'] ?? track.artist?.name ?? 'Unknown',
    source: 'Scrobbled',
    title: track.name ?? '',
  };
}

export function createLastfmSource(env = process.env, { fetchDurations = true } = {}) {
  const durations = new Map();
  async function durationOf(track, apiKey) {
    if (!fetchDurations) return DEFAULT_DURATION_MS;
    const artist = track.artist?.['#text'] ?? track.artist?.name ?? '';
    const key = `${artist}\u0000${track.name}`;
    if (durations.has(key)) return durations.get(key);
    let ms = DEFAULT_DURATION_MS;
    try {
      const info = await call({ method: 'track.getInfo', artist, track: track.name, autocorrect: 1 }, apiKey, 'Last.fm track info');
      const d = Number(info.track?.duration);
      if (d > 0) ms = d;
    } catch {
      /* unknown track: keep the default */
    }
    durations.set(key, ms);
    return ms;
  }

  return {
    name: 'lastfm',
    detectSkips: false,
    requiredEnv: ['LASTFM_API_KEY', 'LASTFM_USER'],
    async fetchPlays({ after, log = console.log }) {
      const apiKey = env.LASTFM_API_KEY;
      // A scrobble that started up to one song-length before `after` may end after it,
      // so look back a little and let the core drop what's already saved.
      const from = Math.max(0, Math.floor((after - 15 * 60_000) / 1000));
      const tracks = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const body = await call(
          { method: 'user.getrecenttracks', user: env.LASTFM_USER, from, limit: 200, page },
          apiKey,
          'Last.fm history',
        );
        const items = [].concat(body.recenttracks?.track ?? []);
        tracks.push(...items.filter((t) => t.date?.uts && t['@attr']?.nowplaying !== 'true'));
        const totalPages = Number(body.recenttracks?.['@attr']?.totalPages ?? 1);
        if (page >= totalPages) break;
        if (page === MAX_PAGES) log(`Warning: stopped after ${MAX_PAGES * 200} scrobbles; the rest will come next sync.`);
        await sleep(250);
      }
      const plays = [];
      for (const t of tracks) plays.push(toPlay(t, await durationOf(t, apiKey)));
      return plays;
    },
  };
}
