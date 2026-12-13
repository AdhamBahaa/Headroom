// Pure logic, no network: turn normalized plays into per-day stats, and merge
// a run's stats into what a destination already holds.
//
// A normalized play (every source produces these):
//   { endedAt: ms, durationMs: number, artist: string, source: string }
// `endedAt` is when the play ended (or was logged at the end). Sources that only
// know a start time convert it (see sources/lastfm.js).

export function localDate(ms, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

export function localHour(ms, timeZone) {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  return Number(h) % 24;
}

/**
 * Estimate how long each play was actually heard, whether it was skipped, and
 * whether it continued the previous play's session.
 *
 * The gap between two consecutive plays is the most the later one could have
 * been listened to: a song skipped after 40s has a ~40s gap. If the gap is
 * longer than the song (a pause), the full length counts.
 *
 * @param plays any order
 * @param previousEndedAt end time of the last play saved by the previous run
 * @param opts {sessionGapMs, skipShare, detectSkips}
 */
export function estimateListening(plays, previousEndedAt = null, opts = {}) {
  const { sessionGapMs = 90_000, skipShare = 0.5, detectSkips = true } = opts;
  const sorted = [...plays].sort((a, b) => a.endedAt - b.endedAt);
  let prev = previousEndedAt;
  return sorted.map((p) => {
    let listenedMs = p.durationMs;
    let continues = false;
    if (prev != null) {
      const gap = p.endedAt - prev;
      if (gap > 0) listenedMs = Math.min(p.durationMs, gap);
      continues = gap > 0 && gap <= p.durationMs + sessionGapMs;
    }
    prev = p.endedAt;
    const skipped = detectSkips && p.durationMs > 0 && listenedMs < p.durationMs * skipShare;
    return { endedAt: p.endedAt, listenedMs, skipped, continues, artist: p.artist || 'Unknown', source: p.source || 'Other' };
  });
}

export const emptyDay = () => ({
  minutes: 0,
  tracks: 0,
  skips: 0,
  lastPlayedAt: 0,
  longestSessionMin: 0,
  openSessionMin: null,
  hours: Array(24).fill(0),
  artists: {},
  sources: {},
});

const toMin = (ms) => ms / 60_000;
export const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Group heard plays into per-day deltas (minutes, not ms).
 * Sessions are credited to the day they end on; `openSessionMin` is the session
 * still running at the end of the previous run.
 * @returns {{days: Map<string, Day>, openSessionMin: number, openDay: string|null}}
 */
export function summarize(listened, timeZone, openSessionMin = 0) {
  const days = new Map();
  let session = openSessionMin;
  let sessionDay = null;
  for (const l of listened) {
    const day = localDate(l.endedAt, timeZone);
    if (!days.has(day)) days.set(day, emptyDay());
    const d = days.get(day);
    const m = toMin(l.listenedMs);
    d.minutes += m;
    d.tracks += 1;
    if (l.skipped) d.skips += 1;
    d.lastPlayedAt = Math.max(d.lastPlayedAt, l.endedAt);
    d.hours[localHour(l.endedAt - l.listenedMs / 2, timeZone)] += m;
    d.artists[l.artist] = (d.artists[l.artist] ?? 0) + m;
    d.sources[l.source] = (d.sources[l.source] ?? 0) + m;
    if (!l.continues) session = 0;
    session += m;
    sessionDay = day;
    d.longestSessionMin = Math.max(d.longestSessionMin, session);
  }
  for (const [day, d] of days) d.openSessionMin = day === sessionDay ? session : null;
  return { days: new Map([...days].sort(([a], [b]) => a.localeCompare(b))), openSessionMin: session, openDay: sessionDay };
}

const addMaps = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return out;
};
const topN = (m, n) => Object.fromEntries(Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, n));
const roundMap = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round1(v)]));

/**
 * Add a run's delta to what a destination already holds for that day.
 * @param existing Day or null
 * @param delta Day from summarize()
 * @param opts {topArtists, detectSkips}
 */
export function mergeDay(existing, delta, opts = {}) {
  const { topArtists = 15, detectSkips = true } = opts;
  const e = existing ?? emptyDay();
  const hours = Array.from({ length: 24 }, (_, i) => round1((Number(e.hours?.[i]) || 0) + (delta.hours[i] || 0)));
  return {
    minutes: round1((e.minutes || 0) + delta.minutes),
    tracks: (e.tracks || 0) + delta.tracks,
    skips: detectSkips ? (e.skips || 0) + delta.skips : null,
    lastPlayedAt: Math.max(e.lastPlayedAt || 0, delta.lastPlayedAt),
    longestSessionMin: round1(Math.max(e.longestSessionMin || 0, delta.longestSessionMin)),
    openSessionMin: delta.openSessionMin != null ? round1(delta.openSessionMin) : e.openSessionMin ?? null,
    hours,
    artists: roundMap(topN(addMaps(e.artists, delta.artists), topArtists)),
    sources: roundMap(addMaps(e.sources, delta.sources)),
  };
}

/** Minutes inside [from, to) hours of a 24-slot array; wraps past midnight when from > to. */
export function minutesInHours(hours, [from, to]) {
  return round1(
    (hours ?? []).reduce((s, v, h) => s + ((from < to ? h >= from && h < to : h >= from || h < to) ? Number(v) || 0 : 0), 0),
  );
}
