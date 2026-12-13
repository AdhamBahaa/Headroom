// Dashboard maths, shared by the page and the tests. Works in the browser and Node.
// days:   [{day:'YYYY-MM-DD', minutes, tracks, skips|null, longestSessionMin, hours[24], artists{}, sources{}}]
// habits: [{day, done:{name:bool}, rating|null}]

const r1 = (v) => Math.round(v * 10) / 10;
export const minutesIn = (hours, [from, to]) =>
  r1((hours ?? []).reduce((s, v, h) => s + ((from < to ? h >= from && h < to : h >= from || h < to) ? Number(v) || 0 : 0), 0));
const hasDetail = (d) => Array.isArray(d.hours) && d.hours.some((v) => Number(v) > 0);

export function todayIn(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * @returns everything the dashboard shows
 * Full days = not today, and not the first logged day (which only holds the
 * plays from before tracking started).
 */
export function computeStats({ days, habits = [], settings }, now = new Date()) {
  const today = todayIn(settings.timezone, now);
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const first = sorted[0]?.day ?? null;
  const full = sorted.filter((d) => d.day !== today && d.day !== first);
  const last7 = full.slice(-7);
  const avg = (arr, f) => (arr.length ? r1(arr.reduce((s, d) => s + f(d), 0) / arr.length) : null);
  const t = sorted.find((d) => d.day === today);
  const { workHours, lateHours, baselineMinutesPerDay: baseline, targetMinutesPerDay: target } = settings.focus;

  const detailed = last7.filter(hasDetail);
  const skipDays = detailed.filter((d) => d.skips != null);
  const tracks = skipDays.reduce((s, d) => s + d.tracks, 0);

  // Distributions over the last 7 days with data, today so far included.
  const recent = sorted.filter(hasDetail).slice(-7);
  const hourly = Array.from({ length: 24 }, (_, h) => r1(recent.reduce((s, d) => s + (Number(d.hours[h]) || 0), 0)));
  const sumMaps = (key) => {
    const m = {};
    for (const d of recent) for (const [k, v] of Object.entries(d[key] ?? {})) m[k] = (m[k] ?? 0) + Number(v);
    return Object.entries(m).map(([name, minutes]) => ({ name, minutes: r1(minutes) })).sort((a, b) => b.minutes - a.minutes);
  };
  const artists = sumMaps('artists').slice(0, 8);
  const sourcesRaw = sumMaps('sources');
  const srcTotal = sourcesRaw.reduce((s, x) => s + x.minutes, 0);
  const sources = sourcesRaw.map((s) => ({ ...s, share: srcTotal ? Math.round((s.minutes / srcTotal) * 100) : 0 }));

  const avgMin = avg(last7, (d) => d.minutes);
  return {
    today,
    firstDay: first,
    todayMinutes: t ? t.minutes : 0,
    todayTracks: t ? t.tracks : 0,
    avgDays: last7.length,
    avgMinutes: avgMin,
    baseline: baseline ?? null,
    target: target ?? null,
    vsBaseline: avgMin != null && baseline ? r1(avgMin - baseline) : null,
    daysOnTarget: target ? last7.filter((d) => d.minutes <= target).length : null,
    detailDays: detailed.length,
    workAvg: avg(detailed, (d) => minutesIn(d.hours, workHours)),
    lateAvg: avg(detailed, (d) => minutesIn(d.hours, lateHours)),
    skipRate: tracks ? Math.round((skipDays.reduce((s, d) => s + d.skips, 0) / tracks) * 100) : null,
    longestAvg: avg(detailed, (d) => Number(d.longestSessionMin) || 0),
    longestMax: detailed.length ? r1(Math.max(...detailed.map((d) => Number(d.longestSessionMin) || 0))) : null,
    hourly,
    hourlyDays: recent.length,
    artists,
    sources,
    daily: sorted.map((d) => ({
      ...d,
      work: hasDetail(d) ? minutesIn(d.hours, workHours) : null,
      late: hasDetail(d) ? minutesIn(d.hours, lateHours) : null,
      partial: d.day === today || d.day === first,
    })),
    streaks: computeStreaks(habits, settings.habits ?? [], today),
    rating: (() => {
      const rated = [...habits].filter((h) => h.rating != null && !Number.isNaN(Number(h.rating))).sort((a, b) => a.day.localeCompare(b.day)).slice(-7);
      return { days: rated.length, avg: rated.length ? r1(rated.reduce((s, h) => s + Number(h.rating), 0) / rated.length) : null };
    })(),
  };
}

/** Per habit: current streak (today counts once ticked, never breaks it), best run, days done. */
export function computeStreaks(habits, habitList, today) {
  const rows = [...habits].filter((h) => h.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  return habitList.map(({ name, from }) => {
    const days = rows.filter((r) => !from || r.day >= from);
    let best = 0;
    let run = 0;
    for (const d of days) {
      run = d.done?.[name] ? run + 1 : 0;
      best = Math.max(best, run);
    }
    let current = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].done?.[name]) current++;
      else if (days[i].day === today) continue;
      else break;
    }
    return { name, current, best, done: days.filter((d) => d.done?.[name]).length, tracked: days.length };
  });
}
