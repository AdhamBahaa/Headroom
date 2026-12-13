// CSV: plain files that open in Excel, Numbers or Google Sheets.
//   <folder>/days.csv    one row per day (written by the sync)
//   <folder>/habits.csv  one row per day; put yes/x/1 in a habit's column when done
//   <folder>/state.json  where the last sync stopped
import fs from 'node:fs';
import path from 'node:path';
import { readJsonFile, writeFileAtomic, isYes } from './files.js';

const DAY_COLUMNS = ['date', 'minutes', 'tracks', 'skips', 'longest_session_min', 'open_session_min', 'last_played_at', 'hours', 'artists', 'sources'];

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header = [], ...body] = rows.filter((r) => r.some((v) => v !== ''));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const cell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const toCsv = (columns, rows) => [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n') + '\n';

const json = (s, fallback) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};
const numOrNull = (s) => (s === '' || s == null ? null : Number(s));

export function createCsvDestination({ config, root = process.cwd() }) {
  const dir = path.resolve(root, config.csv.folder);
  const daysFile = path.join(dir, 'days.csv');
  const habitsFile = path.join(dir, 'habits.csv');
  const stateFile = path.join(dir, 'state.json');
  const habitColumns = () => ['date', ...config.habits.map((h) => h.name), 'focus_rating', 'notes'];

  const readDays = () => (fs.existsSync(daysFile) ? parseCsv(fs.readFileSync(daysFile, 'utf8')) : []);
  const readHabits = () => (fs.existsSync(habitsFile) ? parseCsv(fs.readFileSync(habitsFile, 'utf8')) : []);
  const fromRow = (r) => ({
    minutes: Number(r.minutes) || 0,
    tracks: Number(r.tracks) || 0,
    skips: numOrNull(r.skips),
    lastPlayedAt: Number(r.last_played_at) || 0,
    longestSessionMin: Number(r.longest_session_min) || 0,
    openSessionMin: numOrNull(r.open_session_min),
    hours: json(r.hours, Array(24).fill(0)),
    artists: json(r.artists, {}),
    sources: json(r.sources, {}),
  });

  return {
    name: 'csv',
    requiredEnv: [],
    async setup({ log = console.log } = {}) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(daysFile)) writeFileAtomic(daysFile, toCsv(DAY_COLUMNS, []));
      if (config.habits.length) {
        // Keep existing rows, add columns for new habits.
        const rows = readHabits();
        writeFileAtomic(habitsFile, toCsv(habitColumns(), rows));
      }
      log(`CSV: writing to ${path.relative(root, dir) || '.'}/`);
      return {};
    },
    async getState() {
      return readJsonFile(stateFile, null);
    },
    async saveState(state) {
      writeFileAtomic(stateFile, JSON.stringify(state, null, 2) + '\n');
    },
    async readDay(day) {
      const r = readDays().find((x) => x.date === day);
      return r ? fromRow(r) : null;
    },
    async writeDay(day, r) {
      const rows = readDays().filter((x) => x.date !== day);
      rows.push({
        date: day,
        minutes: r.minutes,
        tracks: r.tracks,
        skips: r.skips ?? '',
        longest_session_min: r.longestSessionMin,
        open_session_min: r.openSessionMin ?? '',
        last_played_at: r.lastPlayedAt,
        hours: JSON.stringify(r.hours),
        artists: JSON.stringify(r.artists),
        sources: JSON.stringify(r.sources),
      });
      rows.sort((a, b) => a.date.localeCompare(b.date));
      writeFileAtomic(daysFile, toCsv(DAY_COLUMNS, rows));
    },
    async ensureHabitDay(day) {
      const rows = readHabits();
      if (rows.some((r) => r.date === day)) return;
      rows.push({ date: day });
      rows.sort((a, b) => a.date.localeCompare(b.date));
      writeFileAtomic(habitsFile, toCsv(habitColumns(), rows));
    },
    async readAll() {
      const days = readDays().map((r) => ({ day: r.date, ...fromRow(r) }));
      const habits = readHabits().map((r) => ({
        day: r.date,
        done: Object.fromEntries(config.habits.map((h) => [h.name, isYes(r[h.name])])),
        rating: numOrNull(r.focus_rating),
      }));
      return { days, habits };
    },
  };
}
