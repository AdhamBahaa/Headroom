// npm run init — guided setup. Writes listening-log.config.json (settings) and
// .env (your keys), signs you in, creates your databases or files, and runs a
// first sync. Run it again any time to change settings; it remembers answers.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { CONFIG_FILE, DEFAULTS, loadEnv, resolveConfig, normalizeHabits } from '../core/config.js';
import { REDIRECT_URI } from '../sources/spotify.js';
import { updateEnvFile } from './env-file.js';
import { authorizeSpotify } from './auth-spotify.js';
import { setupDestinations } from './setup.js';
import { spawnSync } from 'node:child_process';
import { parseHours as hours, parsePageId as pageId } from './parse.js';

const rl = readline.createInterface({ input: stdin, output: stdout, terminal: stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const say = (s = '') => console.log(s);

async function ask(question, fallback = '') {
  const hint = fallback !== '' && fallback != null ? dim(` [${fallback}]`) : '';
  stdout.write(`${question}${hint} `);
  const { value, done } = await lines.next();
  if (done) throw new Error('Setup cancelled.');
  if (!stdin.isTTY) stdout.write('\n');
  const a = String(value).trim();
  return a === '' ? String(fallback ?? '') : a;
}
async function choose(question, options, fallback) {
  say(question);
  options.forEach((o, i) => say(`  ${i + 1}) ${o.label}${o.hint ? dim(` — ${o.hint}`) : ''}`));
  for (;;) {
    const a = await ask('Choose', fallback ? options.findIndex((o) => o.value === fallback) + 1 : '');
    const o = options[Number(a) - 1] ?? options.find((x) => x.value === a);
    if (o) return o.value;
    say('Pick one of the numbers above.');
  }
}
async function yesNo(question, fallback = true) {
  const a = (await ask(`${question} (y/n)`, fallback ? 'y' : 'n')).toLowerCase();
  return a.startsWith('y');
}
async function secret(question, current) {
  const a = await ask(question, current ? 'keep current' : '');
  return a === 'keep current' ? current : a;
}
async function main() {
  loadEnv();
  const env = process.env;
  const existing = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) : {};
  const prev = resolveConfig(existing).config;

  say(`\n${bold('listening-log setup')}`);
  say('Your keys stay on your computer (.env) and go only to the services you choose. Nothing is sent anywhere else.\n');

  // 1. Time zone
  const timezone = await ask('Your time zone (days split at midnight here):', prev.timezone);

  // 2. Music source
  say('');
  const source = await choose(
    bold('Where does your music play?'),
    [
      { value: 'spotify', label: 'Spotify', hint: 'exact times, skips and sessions; needs Spotify Premium' },
      { value: 'lastfm', label: 'Last.fm', hint: 'Apple Music, YouTube Music, Tidal, Deezer, Spotify… anything that scrobbles' },
    ],
    prev.source,
  );
  const keys = {};
  if (source === 'spotify') {
    say(`\n1. Open ${bold('https://developer.spotify.com/dashboard')} and click ${bold('Create app')}.`);
    say(`2. Redirect URI: ${bold(REDIRECT_URI)}  (exactly, then click Add). Tick ${bold('Web API')}. Save.`);
    say('3. Open the app\'s Settings and copy the Client ID and Client Secret.\n');
    keys.SPOTIFY_CLIENT_ID = await secret('Client ID:', env.SPOTIFY_CLIENT_ID);
    keys.SPOTIFY_CLIENT_SECRET = await secret('Client Secret:', env.SPOTIFY_CLIENT_SECRET);
  } else {
    say(`\n1. Make sure your music app scrobbles to Last.fm (see the README for each app).`);
    say(`2. Get a free API key at ${bold('https://www.last.fm/api/account/create')} (any name; the callback URL can be blank).\n`);
    keys.LASTFM_API_KEY = await secret('API key:', env.LASTFM_API_KEY);
    keys.LASTFM_USER = await ask('Your Last.fm username:', env.LASTFM_USER ?? '');
  }

  // 3. Destinations
  say('');
  say(bold('Where should your daily stats go?') + dim(' (one or more, e.g. "1,3")'));
  const all = [
    { value: 'notion', label: 'Notion', hint: 'databases you can view anywhere; works with the hourly cloud sync' },
    { value: 'obsidian', label: 'Obsidian', hint: 'a daily note per day in your vault; runs on your computer' },
    { value: 'csv', label: 'CSV files', hint: 'for Excel, Sheets, or your own tools' },
  ];
  all.forEach((o, i) => say(`  ${i + 1}) ${o.label}${dim(` — ${o.hint}`)}`));
  let destinations;
  for (;;) {
    const a = await ask('Choose', prev.destinations.map((d) => all.findIndex((o) => o.value === d) + 1).join(','));
    destinations = [...new Set(a.split(/[\s,]+/).map((x) => all[Number(x) - 1]?.value).filter(Boolean))];
    if (destinations.length) break;
    say('Pick at least one.');
  }
  const obsidian = { ...prev.obsidian };
  const csv = { ...prev.csv };
  if (destinations.includes('notion')) {
    say(`\nNotion:`);
    say(`1. Open ${bold('https://www.notion.so/profile/integrations')} → New integration (Internal). Copy its secret.`);
    say('2. Make or pick a page for your logs, open its ••• menu → Connections, and add the integration.\n');
    keys.NOTION_TOKEN = await secret('Integration secret:', env.NOTION_TOKEN);
    const page = await ask('Link (or ID) of that page:', env.NOTION_PARENT_PAGE_ID ?? '');
    keys.NOTION_PARENT_PAGE_ID = pageId(page);
  }
  if (destinations.includes('obsidian')) {
    say('');
    obsidian.vaultPath = await ask('Full path to your Obsidian vault:', prev.obsidian.vaultPath || '~/Documents/Obsidian Vault');
    obsidian.folder = await ask('Folder inside the vault for daily notes:', prev.obsidian.folder);
  }
  if (destinations.includes('csv')) {
    say('');
    csv.folder = await ask('Folder for the CSV files (inside this project):', prev.csv.folder);
  }

  // 4. Focus settings
  say(`\n${bold('Focus settings')} ${dim('(press Enter to keep the default)')}`);
  const workHours = hours(await ask('Work hours, as start-end in 24h:', prev.focus.workHours.join('-')), prev.focus.workHours);
  const lateHours = hours(await ask('Late-night hours:', prev.focus.lateHours.join('-')), prev.focus.lateHours);
  const baseline = await ask('Your usual minutes of music a day, if you know it (e.g. from Wrapped ÷ 365):', prev.focus.baselineMinutesPerDay ?? '');
  const target = await ask('Daily target in minutes, if you have one:', prev.focus.targetMinutesPerDay ?? '');

  // 5. Habits
  say(`\n${bold('Habits')} ${dim('(optional: things to tick each day, shown as streaks)')}`);
  const habitText = await ask('Comma-separated, or "none":', prev.habits.map((h) => h.name).join(', ') || 'none');
  const habits = /^none$/i.test(habitText) ? [] : normalizeHabits(habitText.split(',').map((s) => s.trim()).filter(Boolean));

  // Save
  const config = {
    timezone,
    source,
    destinations,
    ...(destinations.includes('obsidian') ? { obsidian } : {}),
    ...(destinations.includes('csv') ? { csv } : {}),
    focus: {
      workHours,
      lateHours,
      baselineMinutesPerDay: baseline === '' ? null : Number(baseline),
      targetMinutesPerDay: target === '' ? null : Number(target),
    },
    habits: habits.map((h) => h.name),
    advanced: { ...DEFAULTS.advanced, ...(existing.advanced ?? {}) },
  };
  const { errors } = resolveConfig(config);
  if (errors.length) throw new Error(`Some answers need fixing:\n- ${errors.join('\n- ')}\nRun npm run init again.`);
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
  updateEnvFile(keys);
  say(`\nSaved settings to ${bold(CONFIG_FILE)} and keys to ${bold('.env')} ${dim('(.env is never committed)')}.`);

  // Sign in, create storage, first sync
  if (source === 'spotify' && (!env.SPOTIFY_REFRESH_TOKEN || (await yesNo('\nSign in to Spotify again?', false)))) {
    say('\nSigning in to Spotify (a browser tab will open)…');
    await authorizeSpotify();
  }
  say('\nPreparing your destinations…');
  await setupDestinations();

  if (await yesNo('\nRun the first sync now?', true)) {
    say('');
    spawnSync(process.execPath, [path.resolve('src/cli/sync.js')], { stdio: 'inherit' });
  }

  say(`\n${bold('All set.')} Next:`);
  say(`  • ${bold('npm run dashboard')} to see your stats`);
  say(`  • Keep it syncing automatically: see "Run it automatically" in the README`);
  if (source === 'spotify') say(dim('  • Spotify only keeps your last 50 plays, so sync at least every 2 hours.'));
  rl.close();
}

main().catch((e) => {
  console.error(`\n${e.message}`);
  rl.close();
  process.exit(1);
});
