// One sync run: ask the source for plays since the last saved one, work out the
// stats, and write them to every destination.
import { estimateListening, summarize, mergeDay, localDate } from './stats.js';

/**
 * @param {object} p
 * @param {object} p.config  resolved config
 * @param {object} p.source  { name, detectSkips, fetchPlays({after, config, log}) }
 * @param {object[]} p.destinations  each { name, getState(), readDay(day), writeDay(day, record), ensureHabitDay?(day) }
 * @param {(msg: string) => void} [p.log]
 */
export async function runSync({ config, source, destinations, log = console.log, now = Date.now() }) {
  const [primary, ...others] = destinations;
  const state = (await primary.getState()) ?? {};
  const after = state.cursor ?? now - config.advanced.firstRunHours * 3_600_000;

  const plays = await source.fetchPlays({ after, config, log });
  const fresh = plays.filter((p) => p.endedAt > after);

  // Habit rows/fields for today, so there's always somewhere to tick.
  const today = localDate(now, config.timezone);
  for (const d of destinations) if (config.habits.length && d.ensureHabitDay) await d.ensureHabitDay(today);

  if (!fresh.length) {
    log('No new plays since the last sync.');
    return { days: [], plays: 0 };
  }

  const listened = estimateListening(fresh, state.cursor ?? null, {
    sessionGapMs: config.advanced.sessionGapSeconds * 1000,
    skipShare: config.advanced.skipShare,
    detectSkips: source.detectSkips,
  });
  const { days } = summarize(listened, config.timezone, state.cursor ? state.openSessionMin ?? 0 : 0);
  const mergeOpts = { topArtists: config.advanced.topArtists, detectSkips: source.detectSkips };

  // Oldest day first, primary first: if a run fails halfway, the primary's
  // cursor never moves past plays it hasn't saved.
  const written = [];
  for (const [day, delta] of days) {
    for (const dest of [primary, ...others]) {
      const existing = await dest.readDay(day);
      await dest.writeDay(day, mergeDay(existing, delta, mergeOpts));
    }
    written.push(day);
    const skips = source.detectSkips ? `, ${delta.skips} skips` : '';
    log(`${day}: +${Math.round(delta.minutes * 10) / 10} min, +${delta.tracks} tracks${skips}`);
  }
  if (primary.saveState) {
    const last = listened[listened.length - 1];
    const lastDay = [...days.values()].pop();
    await primary.saveState({ cursor: last.endedAt, openSessionMin: lastDay.openSessionMin ?? 0 });
  }
  return { days: written, plays: fresh.length };
}
