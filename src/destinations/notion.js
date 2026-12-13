// Notion: a "Listening Log" database (one row per day) and, if you track habits,
// a "Habit Log" database (one row per day, a checkbox per habit).
// Uses Notion API version 2022-06-28, which still lets an integration create a
// database inside a page with one call.
import { fetchJson } from '../core/http.js';

const API = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';

export const LOG = {
  day: 'Day',
  date: 'Date',
  minutes: 'Minutes',
  tracks: 'Tracks',
  skips: 'Skips',
  longest: 'Longest session (min)',
  open: 'Open session (min)',
  lastPlayed: 'Last played (ms)',
  hours: 'Hours',
  artists: 'Artists',
  sources: 'Sources',
};
export const HABIT = { day: 'Day', date: 'Date', rating: 'Focus rating', notes: 'Notes' };

const LOG_SCHEMA = {
  [LOG.day]: { title: {} },
  [LOG.date]: { date: {} },
  [LOG.minutes]: { number: { format: 'number' } },
  [LOG.tracks]: { number: { format: 'number' } },
  [LOG.skips]: { number: { format: 'number' } },
  [LOG.longest]: { number: { format: 'number' } },
  [LOG.open]: { number: { format: 'number' } },
  [LOG.lastPlayed]: { number: { format: 'number' } },
  [LOG.hours]: { rich_text: {} },
  [LOG.artists]: { rich_text: {} },
  [LOG.sources]: { rich_text: {} },
};
const habitSchema = (habits) => ({
  [HABIT.day]: { title: {} },
  [HABIT.date]: { date: {} },
  ...Object.fromEntries(habits.map((h) => [h.name, { checkbox: {} }])),
  [HABIT.rating]: { number: { format: 'number' } },
  [HABIT.notes]: { rich_text: {} },
});

const num = (p) => p?.number ?? null;
const text = (p) => (p?.rich_text ?? p?.title ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');
const parse = (p, fallback) => {
  try {
    const t = text(p);
    return t ? JSON.parse(t) : fallback;
  } catch {
    return fallback;
  }
};
const rich = (s) => ({ rich_text: [{ type: 'text', text: { content: String(s).slice(0, 2000) } }] });
const dayTitle = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

export function createNotionDestination({ config, env = process.env, client } = {}) {
  const token = env.NOTION_TOKEN;
  const api = client ?? (async (method, path, body) => {
    const { ok, status, body: res } = await fetchJson(
      `${API}${path}`,
      {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      },
      { label: `Notion ${method} ${path}` },
    );
    if (!ok) {
      const hint = status === 404 ? ' Make sure the page is shared with your integration (page ••• menu → Connections).' : '';
      throw new Error(`Notion ${method} ${path} failed (${status}): ${res.message ?? JSON.stringify(res)}.${hint}`);
    }
    return res;
  });
  const logDb = () => env.NOTION_LOG_DATABASE_ID;
  const habitDb = () => env.NOTION_HABIT_DATABASE_ID;

  async function queryAll(db, body) {
    const out = [];
    let cursor;
    do {
      const res = await api('POST', `/databases/${db}/query`, { ...body, page_size: 100, start_cursor: cursor });
      out.push(...res.results);
      cursor = res.has_more ? res.next_cursor : undefined;
    } while (cursor);
    return out;
  }
  const findByTitle = async (db, title) =>
    (await api('POST', `/databases/${db}/query`, { filter: { property: 'Day', title: { equals: title } }, page_size: 1 })).results[0] ?? null;
  const findHabitDay = async (day) =>
    (await api('POST', `/databases/${habitDb()}/query`, { filter: { property: HABIT.date, date: { equals: day } }, page_size: 1 })).results[0] ?? null;

  const fromRow = (row) => {
    const p = row.properties;
    return {
      minutes: num(p[LOG.minutes]) ?? 0,
      tracks: num(p[LOG.tracks]) ?? 0,
      skips: num(p[LOG.skips]),
      lastPlayedAt: num(p[LOG.lastPlayed]) ?? 0,
      longestSessionMin: num(p[LOG.longest]) ?? 0,
      openSessionMin: num(p[LOG.open]),
      hours: parse(p[LOG.hours], Array(24).fill(0)),
      artists: parse(p[LOG.artists], {}),
      sources: parse(p[LOG.sources], {}),
    };
  };

  return {
    name: 'notion',
    requiredEnv: ['NOTION_TOKEN', 'NOTION_PARENT_PAGE_ID'],

    /** Create (or upgrade) the databases. Returns env values to save. */
    async setup({ log = console.log } = {}) {
      const saved = {};
      if (logDb()) {
        await api('PATCH', `/databases/${logDb()}`, { properties: LOG_SCHEMA });
        log('Notion: Listening Log is up to date.');
      } else {
        const db = await api('POST', '/databases', {
          parent: { type: 'page_id', page_id: env.NOTION_PARENT_PAGE_ID },
          icon: { type: 'emoji', emoji: '🎧' },
          title: [{ type: 'text', text: { content: 'Listening Log' } }],
          properties: LOG_SCHEMA,
        });
        saved.NOTION_LOG_DATABASE_ID = db.id.replaceAll('-', '');
        env.NOTION_LOG_DATABASE_ID = saved.NOTION_LOG_DATABASE_ID;
        log('Notion: created the Listening Log database.');
      }
      if (config.habits.length) {
        if (habitDb()) {
          await api('PATCH', `/databases/${habitDb()}`, { properties: habitSchema(config.habits) });
          log('Notion: Habit Log is up to date.');
        } else {
          const db = await api('POST', '/databases', {
            parent: { type: 'page_id', page_id: env.NOTION_PARENT_PAGE_ID },
            icon: { type: 'emoji', emoji: '✅' },
            title: [{ type: 'text', text: { content: 'Habit Log' } }],
            properties: habitSchema(config.habits),
          });
          saved.NOTION_HABIT_DATABASE_ID = db.id.replaceAll('-', '');
          env.NOTION_HABIT_DATABASE_ID = saved.NOTION_HABIT_DATABASE_ID;
          log('Notion: created the Habit Log database.');
        }
      }
      return saved;
    },

    async getState() {
      const res = await api('POST', `/databases/${logDb()}/query`, {
        sorts: [{ property: LOG.lastPlayed, direction: 'descending' }],
        page_size: 1,
      });
      const row = res.results[0];
      if (!row || !num(row.properties[LOG.lastPlayed])) return null;
      return { cursor: num(row.properties[LOG.lastPlayed]), openSessionMin: num(row.properties[LOG.open]) ?? 0 };
    },

    async readDay(day) {
      const row = await findByTitle(logDb(), day);
      return row ? fromRow(row) : null;
    },

    async writeDay(day, r) {
      const properties = {
        [LOG.minutes]: { number: r.minutes },
        [LOG.tracks]: { number: r.tracks },
        [LOG.skips]: { number: r.skips },
        [LOG.lastPlayed]: { number: r.lastPlayedAt },
        [LOG.longest]: { number: r.longestSessionMin },
        [LOG.open]: { number: r.openSessionMin },
        [LOG.hours]: rich(JSON.stringify(r.hours)),
        [LOG.artists]: rich(JSON.stringify(r.artists)),
        [LOG.sources]: rich(JSON.stringify(r.sources)),
      };
      const row = await findByTitle(logDb(), day);
      if (row) return api('PATCH', `/pages/${row.id}`, { properties });
      properties[LOG.day] = { title: [{ text: { content: day } }] };
      properties[LOG.date] = { date: { start: day } };
      return api('POST', '/pages', { parent: { database_id: logDb() }, properties });
    },

    async ensureHabitDay(day) {
      if (!habitDb()) return;
      if (await findHabitDay(day)) return;
      await api('POST', '/pages', {
        parent: { database_id: habitDb() },
        properties: { [HABIT.day]: { title: [{ text: { content: dayTitle(day) } }] }, [HABIT.date]: { date: { start: day } } },
      });
    },

    async readAll() {
      const rows = await queryAll(logDb(), { sorts: [{ property: LOG.date, direction: 'ascending' }] });
      const days = rows
        .filter((r) => r.properties[LOG.date]?.date?.start)
        .map((r) => ({ day: r.properties[LOG.date].date.start.slice(0, 10), ...fromRow(r) }));
      let habits = [];
      if (habitDb() && config.habits.length) {
        const hrows = await queryAll(habitDb(), { sorts: [{ property: HABIT.date, direction: 'ascending' }] });
        habits = hrows
          .filter((r) => r.properties[HABIT.date]?.date?.start)
          .map((r) => ({
            day: r.properties[HABIT.date].date.start.slice(0, 10),
            done: Object.fromEntries(config.habits.map((h) => [h.name, !!r.properties[h.name]?.checkbox])),
            rating: num(r.properties[HABIT.rating]),
          }));
      }
      return { days, habits };
    },
  };
}
