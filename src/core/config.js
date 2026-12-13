// Loads listening-log.config.json (settings, safe to commit) and .env (secrets, never commit).
import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = 'listening-log.config.json';

export const DEFAULTS = {
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  source: 'spotify',
  destinations: ['notion'],
  obsidian: { vaultPath: '', folder: 'Listening Log' },
  csv: { folder: 'data' },
  focus: {
    workHours: [9, 17],
    lateHours: [23, 5],
    baselineMinutesPerDay: null,
    targetMinutesPerDay: null,
  },
  habits: [],
  advanced: {
    sessionGapSeconds: 90,
    skipShare: 0.5,
    topArtists: 15,
    firstRunHours: 24,
  },
};

export const SOURCES = ['spotify', 'lastfm'];
export const DESTINATIONS = ['notion', 'obsidian', 'csv'];

/** Read KEY=value lines from .env into process.env (existing values win). */
export function loadEnv(file = path.resolve('.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '').replace(/^#.*$/, '').trim(); // drop "# comments"
    if (v !== '' && process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

/** Habits may be written as plain names or {name, from}. */
export function normalizeHabits(habits) {
  return (habits ?? []).map((h) => (typeof h === 'string' ? { name: h, from: null } : { name: h.name, from: h.from ?? null }));
}

const isHourPair = (v) => Array.isArray(v) && v.length === 2 && v.every((h) => Number.isInteger(h) && h >= 0 && h <= 24);

/** Merge user config over defaults and check it. Returns {config, errors}. */
export function resolveConfig(user = {}) {
  const c = {
    ...DEFAULTS,
    ...user,
    obsidian: { ...DEFAULTS.obsidian, ...(user.obsidian ?? {}) },
    csv: { ...DEFAULTS.csv, ...(user.csv ?? {}) },
    focus: { ...DEFAULTS.focus, ...(user.focus ?? {}) },
    advanced: { ...DEFAULTS.advanced, ...(user.advanced ?? {}) },
  };
  c.habits = normalizeHabits(c.habits);
  if (typeof c.destinations === 'string') c.destinations = [c.destinations];

  const errors = [];
  try {
    new Intl.DateTimeFormat('en', { timeZone: c.timezone });
  } catch {
    errors.push(`timezone "${c.timezone}" isn't a valid time zone (example: "Africa/Cairo", "America/New_York").`);
  }
  if (!SOURCES.includes(c.source)) errors.push(`source must be one of: ${SOURCES.join(', ')}.`);
  if (!Array.isArray(c.destinations) || !c.destinations.length) errors.push('destinations needs at least one of: notion, obsidian, csv.');
  for (const d of c.destinations ?? []) if (!DESTINATIONS.includes(d)) errors.push(`unknown destination "${d}" (use: ${DESTINATIONS.join(', ')}).`);
  if (c.destinations?.includes('obsidian') && !c.obsidian.vaultPath) errors.push('obsidian.vaultPath is required when using the obsidian destination.');
  if (!isHourPair(c.focus.workHours)) errors.push('focus.workHours must be two hours like [9, 17].');
  if (!isHourPair(c.focus.lateHours)) errors.push('focus.lateHours must be two hours like [23, 5].');
  for (const h of c.habits) if (!h.name || typeof h.name !== 'string') errors.push('every habit needs a name.');
  return { config: c, errors };
}

export function loadConfig(file = path.resolve(CONFIG_FILE)) {
  loadEnv();
  if (!fs.existsSync(file)) {
    throw new Error(`No ${CONFIG_FILE} found. Run \`npm run init\` to create one (or copy listening-log.config.example.json).`);
  }
  let user;
  try {
    user = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${CONFIG_FILE} isn't valid JSON: ${e.message}`);
  }
  const { config, errors } = resolveConfig(user);
  if (errors.length) throw new Error(`Problems in ${CONFIG_FILE}:\n- ${errors.join('\n- ')}`);
  return config;
}

/** Throw a friendly error listing missing env vars. */
export function requireEnv(keys, why) {
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing ${missing.join(', ')} in .env${why ? ` (needed for ${why})` : ''}. Run \`npm run init\` or see .env.example.`);
  return Object.fromEntries(keys.map((k) => [k, process.env[k]]));
}
