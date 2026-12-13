// Obsidian: one Markdown note per day in <vault>/<folder>/YYYY-MM-DD.md.
// Stats live in the note's properties (frontmatter), so Dataview and Obsidian
// Bases can chart them. Habits are checkbox properties you tick in the note.
//
// The sync only touches its own properties and the section between the
// listening-log markers. Anything else you write in the note is kept.
import fs from 'node:fs';
import path from 'node:path';
import { readJsonFile, writeFileAtomic, slug, isYes } from './files.js';

const START = '<!-- listening-log:start -->';
const END = '<!-- listening-log:end -->';

// Our properties, in the order they're written.
const KEYS = ['listening_minutes', 'tracks', 'skips', 'longest_session_min', 'top_artist', 'hours', 'artists', 'sources', 'last_played_at', 'open_session_min'];

/** Split a note into ordered frontmatter entries (each keeps its raw lines) and the body. */
export function splitNote(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { entries: [], body: text };
  const entries = [];
  for (const line of m[1].split(/\r?\n/)) {
    const km = line.match(/^([A-Za-z0-9_\- ]+):(.*)$/);
    if (km && !line.startsWith(' ')) entries.push({ key: km[1].trim(), value: km[2].trim(), lines: [line] });
    else if (entries.length) entries[entries.length - 1].lines.push(line);
    else entries.push({ key: null, value: null, lines: [line] });
  }
  return { entries, body: text.slice(m[0].length) };
}

/** Values we wrote are JSON (valid YAML); anything else comes back as text. */
export function readValue(v) {
  if (v == null || v === '') return null;
  try {
    return JSON.parse(v);
  } catch {
    return v.replace(/^["']|["']$/g, '');
  }
}

const fmt = (v) => (v == null ? '' : typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v));

function summaryBlock(day, r) {
  const top = Object.entries(r.artists).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lines = [
    START,
    `## Listening`,
    `- **${r.minutes} min** across ${r.tracks} tracks${r.skips != null ? `, ${r.skips} skipped` : ''}`,
    `- Longest nonstop session: ${r.longestSessionMin} min`,
  ];
  if (top.length) lines.push(`- Top artists: ${top.map(([a, m]) => `${a} (${m} min)`).join(', ')}`);
  lines.push('', '_Updated automatically by listening-log. Write your own notes outside this section._', END);
  return lines.join('\n');
}

export function createObsidianDestination({ config }) {
  const dir = path.join(path.resolve(config.obsidian.vaultPath.replace(/^~(?=$|\/)/, process.env.HOME ?? '~')), config.obsidian.folder);
  const stateFile = path.join(dir, '.listening-log-state.json');
  const fileFor = (day) => path.join(dir, `${day}.md`);
  const habitKeys = () => config.habits.map((h) => ({ name: h.name, key: `habit_${slug(h.name)}` }));

  function read(day) {
    const f = fileFor(day);
    return fs.existsSync(f) ? splitNote(fs.readFileSync(f, 'utf8')) : null;
  }
  function write(day, note, updates) {
    const entries = note?.entries ?? [];
    const seen = new Set();
    const out = [];
    for (const e of entries) {
      if (e.key && Object.hasOwn(updates, e.key)) {
        out.push(`${e.key}: ${fmt(updates[e.key])}`);
        seen.add(e.key);
      } else out.push(...e.lines);
    }
    for (const [k, v] of Object.entries(updates)) if (!seen.has(k)) out.push(`${k}: ${fmt(v)}`);
    let body = note?.body ?? `# ${day}\n\n`;
    return { front: out, body };
  }
  const save = (day, { front, body }) => writeFileAtomic(fileFor(day), `---\n${front.join('\n')}\n---\n${body}`);
  const valueOf = (note, key) => readValue(note?.entries.find((e) => e.key === key)?.value);

  return {
    name: 'obsidian',
    requiredEnv: [],
    async setup({ log = console.log } = {}) {
      if (!fs.existsSync(path.resolve(config.obsidian.vaultPath.replace(/^~(?=$|\/)/, process.env.HOME ?? '~')))) {
        throw new Error(`Obsidian vault not found at ${config.obsidian.vaultPath}. Check obsidian.vaultPath in the config.`);
      }
      fs.mkdirSync(dir, { recursive: true });
      log(`Obsidian: writing daily notes to ${dir}`);
      return {};
    },
    async getState() {
      return readJsonFile(stateFile, null);
    },
    async saveState(state) {
      writeFileAtomic(stateFile, JSON.stringify(state, null, 2) + '\n');
    },
    async readDay(day) {
      const n = read(day);
      if (!n || valueOf(n, 'listening_minutes') == null) return null;
      return {
        minutes: Number(valueOf(n, 'listening_minutes')) || 0,
        tracks: Number(valueOf(n, 'tracks')) || 0,
        skips: valueOf(n, 'skips'),
        lastPlayedAt: Number(valueOf(n, 'last_played_at')) || 0,
        longestSessionMin: Number(valueOf(n, 'longest_session_min')) || 0,
        openSessionMin: valueOf(n, 'open_session_min'),
        hours: valueOf(n, 'hours') ?? Array(24).fill(0),
        artists: valueOf(n, 'artists') ?? {},
        sources: valueOf(n, 'sources') ?? {},
      };
    },
    async writeDay(day, r) {
      const note = read(day);
      const top = Object.entries(r.artists).sort((a, b) => b[1] - a[1])[0];
      const updates = {
        listening_minutes: r.minutes,
        tracks: r.tracks,
        skips: r.skips,
        longest_session_min: r.longestSessionMin,
        top_artist: top ? top[0] : null,
        hours: r.hours,
        artists: r.artists,
        sources: r.sources,
        last_played_at: r.lastPlayedAt,
        open_session_min: r.openSessionMin,
      };
      // New notes also get the habit checkboxes, unticked.
      if (!note) for (const h of habitKeys()) updates[h.key] = false;
      const next = write(day, note, Object.fromEntries(KEYS.map((k) => [k, updates[k]]).concat(Object.entries(updates).filter(([k]) => !KEYS.includes(k)))));
      const block = summaryBlock(day, r);
      next.body = next.body.includes(START) && next.body.includes(END)
        ? next.body.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block)
        : `${next.body.replace(/\s*$/, '')}\n\n${block}\n`;
      save(day, next);
    },
    async ensureHabitDay(day) {
      const note = read(day);
      const missing = Object.fromEntries(habitKeys().filter((h) => !note?.entries.some((e) => e.key === h.key)).map((h) => [h.key, false]));
      if (note && !Object.keys(missing).length) return;
      if (!note) missing.focus_rating = null;
      save(day, write(day, note, missing));
    },
    async readAll() {
      if (!fs.existsSync(dir)) return { days: [], habits: [] };
      const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
      const days = [];
      const habits = [];
      for (const f of files) {
        const day = f.slice(0, 10);
        const rec = await this.readDay(day);
        if (rec) days.push({ day, ...rec });
        const n = read(day);
        if (config.habits.length) {
          habits.push({
            day,
            done: Object.fromEntries(habitKeys().map((h) => [h.name, isYes(valueOf(n, h.key))])),
            rating: valueOf(n, 'focus_rating') == null ? null : Number(valueOf(n, 'focus_rating')),
          });
        }
      }
      return { days, habits };
    },
  };
}
