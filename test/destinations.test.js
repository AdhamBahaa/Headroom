import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig } from '../src/core/config.js';
import { createCsvDestination, parseCsv, toCsv } from '../src/destinations/csv.js';
import { createObsidianDestination, splitNote } from '../src/destinations/obsidian.js';
import { createNotionDestination } from '../src/destinations/notion.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'll-'));
const record = (over = {}) => ({
  minutes: 12.5,
  tracks: 4,
  skips: 1,
  lastPlayedAt: 1765612800000,
  longestSessionMin: 9,
  openSessionMin: 3,
  hours: Array.from({ length: 24 }, (_, i) => (i === 10 ? 12.5 : 0)),
  artists: { 'Band, The': 10, 'Other "Act"': 2.5 },
  sources: { Playlist: 12.5 },
  ...over,
});

test('CSV quoting survives commas, quotes and newlines', () => {
  const rows = [{ a: 'x, y', b: 'say "hi"', c: 'line\nbreak' }];
  assert.deepEqual(parseCsv(toCsv(['a', 'b', 'c'], rows)), rows);
});

test('CSV destination: write, read back, state, habits', async () => {
  const root = tmp();
  const { config } = resolveConfig({ destinations: ['csv'], habits: ['Read', 'Walk'] });
  const d = createCsvDestination({ config, root });
  await d.setup({ log: () => {} });
  await d.writeDay('2026-12-13', record());
  assert.deepEqual(await d.readDay('2026-12-13'), record());
  await d.writeDay('2026-12-13', record({ minutes: 20 }));
  assert.equal(parseCsv(fs.readFileSync(path.join(root, 'data/days.csv'), 'utf8')).length, 1, 'a day is updated, not duplicated');
  await d.saveState({ cursor: 5, openSessionMin: 2 });
  assert.deepEqual(await d.getState(), { cursor: 5, openSessionMin: 2 });

  await d.ensureHabitDay('2026-12-13');
  await d.ensureHabitDay('2026-12-13');
  const hf = path.join(root, 'data/habits.csv');
  fs.writeFileSync(hf, fs.readFileSync(hf, 'utf8').replace('2026-12-13,,,,', '2026-12-13,yes,,4,good day'));
  const all = await d.readAll();
  assert.equal(all.days.length, 1);
  assert.deepEqual(all.habits, [{ day: '2026-12-13', done: { Read: true, Walk: false }, rating: 4 }]);
});

test('Obsidian destination keeps your own notes and properties', async () => {
  const vault = tmp();
  const { config } = resolveConfig({ destinations: ['obsidian'], obsidian: { vaultPath: vault }, habits: ['Read'] });
  const d = createObsidianDestination({ config });
  await d.setup({ log: () => {} });
  await d.writeDay('2026-12-13', record());
  const file = path.join(vault, 'Listening Log', '2026-12-13.md');

  // You edit the note: tick a habit, add a tag property with a list, write a journal line.
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace('habit_read: false', 'habit_read: true').replace('---\n# 2026-12-13', 'mood: calm\ntags:\n  - focus\n  - music\n---\n# 2026-12-13');
  text = text.replace('# 2026-12-13\n', '# 2026-12-13\n\nFelt focused today.\n');
  fs.writeFileSync(file, text);

  await d.writeDay('2026-12-13', record({ minutes: 30, tracks: 9 }));
  const after = fs.readFileSync(file, 'utf8');
  assert.match(after, /listening_minutes: 30/);
  assert.match(after, /habit_read: true/, 'ticked habit kept');
  assert.match(after, /mood: calm/, 'your property kept');
  assert.match(after, /tags:\n {2}- focus\n {2}- music/, 'your list kept');
  assert.match(after, /Felt focused today\./, 'your writing kept');
  assert.equal(after.match(/listening-log:start/g).length, 1, 'summary replaced, not duplicated');

  assert.deepEqual(await d.readDay('2026-12-13'), record({ minutes: 30, tracks: 9 }));
  const all = await d.readAll();
  assert.deepEqual(all.habits, [{ day: '2026-12-13', done: { Read: true }, rating: null }]);
  assert.ok(splitNote(after).entries.some((e) => e.key === 'top_artist'));
});

test('Obsidian: ensureHabitDay makes a note for days with no music yet', async () => {
  const vault = tmp();
  const { config } = resolveConfig({ destinations: ['obsidian'], obsidian: { vaultPath: vault }, habits: ['Read'] });
  const d = createObsidianDestination({ config });
  await d.ensureHabitDay('2026-12-14');
  const text = fs.readFileSync(path.join(vault, 'Listening Log', '2026-12-14.md'), 'utf8');
  assert.match(text, /habit_read: false/);
  assert.equal(await d.readDay('2026-12-14'), null, 'no music stats yet');
});

test('Notion destination: creates databases, writes rows, finds its place', async () => {
  const pages = [];
  const calls = [];
  const client = async (method, p, body) => {
    calls.push(`${method} ${p}`);
    if (method === 'POST' && p === '/databases') return { id: body.title[0].text.content === 'Listening Log' ? 'log-db-1' : 'habit-db-1' };
    if (method === 'POST' && p.endsWith('/query')) {
      const db = p.split('/')[2];
      let rows = pages.filter((x) => x.db === db);
      const f = body.filter;
      if (f?.title) rows = rows.filter((x) => x.properties.Day.title[0].text.content === f.title.equals);
      if (f?.date) rows = rows.filter((x) => x.properties.Date.date.start === f.date.equals);
      if (body.sorts?.[0]?.property === 'Last played (ms)') rows = [...rows].sort((a, b) => (b.properties['Last played (ms)']?.number ?? 0) - (a.properties['Last played (ms)']?.number ?? 0));
      return { results: rows.slice(0, body.page_size ?? 100).map((r) => ({ id: r.id, properties: r.properties })), has_more: false };
    }
    if (method === 'POST' && p === '/pages') {
      const row = { id: `p${pages.length}`, db: body.parent.database_id, properties: structuredClone(body.properties) };
      for (const v of Object.values(row.properties)) if (v.rich_text) v.rich_text = v.rich_text.map((t) => ({ plain_text: t.text.content }));
      pages.push(row);
      return row;
    }
    if (method === 'PATCH' && p.startsWith('/pages/')) {
      const row = pages.find((x) => x.id === p.split('/')[2]);
      const props = structuredClone(body.properties);
      for (const v of Object.values(props)) if (v.rich_text) v.rich_text = v.rich_text.map((t) => ({ plain_text: t.text.content }));
      Object.assign(row.properties, props);
      return row;
    }
    throw new Error(`unexpected ${method} ${p}`);
  };
  const env = { NOTION_TOKEN: 't', NOTION_PARENT_PAGE_ID: 'parent' };
  const { config } = resolveConfig({ habits: ['Read'] });
  const d = createNotionDestination({ config, env, client });
  const saved = await d.setup({ log: () => {} });
  assert.deepEqual(saved, { NOTION_LOG_DATABASE_ID: 'logdb1', NOTION_HABIT_DATABASE_ID: 'habitdb1' });
  assert.equal(env.NOTION_LOG_DATABASE_ID, 'logdb1');

  assert.equal(await d.getState(), null);
  await d.writeDay('2026-12-13', record());
  await d.writeDay('2026-12-13', record({ minutes: 20 }));
  assert.equal(pages.filter((x) => x.db === 'logdb1').length, 1);
  assert.equal((await d.readDay('2026-12-13')).minutes, 20);
  assert.deepEqual(await d.getState(), { cursor: 1765612800000, openSessionMin: 3 });
  await d.ensureHabitDay('2026-12-13');
  await d.ensureHabitDay('2026-12-13');
  assert.equal(pages.filter((x) => x.db === 'habitdb1').length, 1);
});
