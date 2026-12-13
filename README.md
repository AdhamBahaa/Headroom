# Headroom

[![Tests](https://github.com/AdhamBahaa/headroom/actions/workflows/test.yml/badge.svg)](https://github.com/AdhamBahaa/headroom/actions/workflows/test.yml)
![Node 20+](https://img.shields.io/badge/node-20%2B-3d6fd9)
![No dependencies](https://img.shields.io/badge/dependencies-none-2f8a4f)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

**Make room to think. See how much music you really listen to, and when.** Headroom saves your
daily listening from **Spotify** or **anything that scrobbles to Last.fm**
(Apple Music, YouTube Music, Tidal, Deezer…) into **Notion**, **Obsidian** or
**CSV files**, and shows it on a local dashboard: minutes per day, listening
during work hours and late at night, skips, your longest nonstop sessions, top
artists, and streaks for habits you want to build.

It started as a way to cut down on background music and win back focus (see
[why I built it](#why-i-built-this)), but it works just as well if you're simply
curious about your listening.

> **Your data stays yours.** You run Headroom yourself, with your own free
> keys. There's no server, no account, and nobody else (including whoever made
> this) ever sees your data.

![The Headroom dashboard, shown with sample data](docs/dashboard.png)
<sub>The local dashboard, shown with sample data.</sub>

> **Status: early release (v1).** The core is fully tested, but it's new: if
> something doesn't work with your setup, please [open an issue](https://github.com/AdhamBahaa/headroom/issues).

## Why I built this

My Spotify Wrapped said **54,308 minutes**. That's about two and a half hours
of music every day, most of it in the background while I coded, studied and
drove.

Around then I read a piece about music and dopamine that stuck with me. Posts
like that oversimplify the brain science (you can't "detox" dopamine, and you
wouldn't want to: it's what drives motivation and focus). But the core idea
holds up: when your day is full of quick, effortless rewards, slower ones like
deep work, reading or a quiet drive start to feel flat by comparison. I could
see it in myself. My attention span had slipped, and silence felt
uncomfortable.

I didn't want to quit music. I wanted to listen **on purpose instead of by
default**. So I made a simple plan: silence for deep work and the morning
drive, music for shallow work, and a goal of going from about 150 to 60 minutes
a day. Then I needed to see whether it was working, and Spotify only tells you
once a year.

Headroom is that tool. The name comes from audio: headroom is the space left
before a sound distorts. That's what I was after: room to think.

**To use it the same way:**

- Set `focus.baselineMinutesPerDay` to your Wrapped minutes ÷ 365, so every day is compared with your usual.
- Set `focus.targetMinutesPerDay` to your goal. The dashboard counts the days you stay under it.
- Add habits like *Silent first focus block* or *Silent commute*, and watch the streaks build.
- Check **During work hours** and **Skip rate**: they show where music creeps into focus time, and when you're listening restlessly rather than enjoying it.
- Raise the goal slowly, the way you'd build mileage in training. Small, steady cuts stick better than going silent overnight.

## Contents

- [Why I built this](#why-i-built-this)
- [What you get](#what-you-get)
- [Pick your setup](#pick-your-setup)
- [Quick start](#quick-start-about-10-minutes)
- [Setting up each service](#setting-up-each-service)
- [Run it automatically](#run-it-automatically)
- [Settings](#settings) · [Commands](#commands)
- [How the numbers are worked out](#how-the-numbers-are-worked-out)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting) · [FAQ](#faq) · [Contributing](#contributing)

---

## What you get

| | |
|---|---|
| **Daily minutes** | Estimated from real listening: a song skipped after 40 s counts as 40 s |
| **When you listen** | Minutes during your work hours and late at night, and a by-hour chart |
| **Skip rate** | Songs stopped before halfway, a sign of restless listening *(Spotify only)* |
| **Longest nonstop session** | How long the music runs without a break |
| **Top artists, sources** | What you reach for, and whether it's playlists, albums or Liked Songs |
| **Habit streaks** | Tick habits each day in Notion, Obsidian or a CSV; see current and best streaks |
| **Your usual vs. a target** | Optional: compare each day against your normal amount and a goal |

## Pick your setup

**Music source** (choose one)

| | Spotify | Last.fm |
|---|---|---|
| Works with | Spotify | Apple Music, YouTube Music, Tidal, Deezer, Spotify, and [more](https://www.last.fm/about/trackmymusic) |
| You need | Spotify **Premium** (required by Spotify for developer apps) | A free Last.fm account with scrobbling turned on |
| Skips | ✅ | ❌ Last.fm only logs songs you played past about halfway |
| History | Last 50 plays only, so sync at least every 2 hours | Full history |
| Sign-in | Renew every 6 months | Never expires |

Why not connect to Apple Music or YouTube Music directly? Their APIs don't say
*when* each song was played, so daily minutes are impossible. Last.fm fills that
gap for almost every player.

**Where your stats go** (one or more)

| | Notion | Obsidian | CSV |
|---|---|---|---|
| What you get | A *Listening Log* database and a *Habit Log* database | A note per day with stats as properties, habit checkboxes, and room for your own notes | `days.csv` and `habits.csv` for Excel, Numbers or Google Sheets |
| Runs in the cloud (hourly, laptop off) | ✅ | ❌ runs on your computer | ✅ (data is saved to your repo) |

## Quick start (about 10 minutes)

You need [Node.js 20 or newer](https://nodejs.org) and [git](https://git-scm.com).

1. Click **Use this template → Create a new repository** at the top of this
   page (make it **private** if you'll use CSV files, since your data is saved
   there). Or just clone it if you'll only run it on your computer.
2. Then:

```bash
git clone https://github.com/<your-username>/headroom.git
cd headroom
npm run init
```

`npm run init` walks you through everything: it tells you which keys to create
and where, saves them to `.env` (which is never committed), signs you in to
Spotify if needed, creates your Notion databases or Obsidian folder, and runs
your first sync. There's nothing to install; Headroom has no dependencies.

Then:

```bash
npm run dashboard     # opens your stats at http://localhost:4321
```

The first day only includes recent plays (Spotify keeps your last 50), so
averages start from your first full day.

## Setting up each service

`npm run init` shows these steps as you go. They're here too, so you can do them first.

### Spotify

1. Go to the [Spotify developer dashboard](https://developer.spotify.com/dashboard)
   and sign in with the Spotify account whose listening you want to track (it
   must have **Premium**, which Spotify requires for developer apps).
2. Click **Create app**. Give it any name and description.
3. Under **Redirect URIs**, add exactly `http://127.0.0.1:8888/callback` and click **Add**.
4. Under **Which API/SDKs are you planning to use?**, tick **Web API**. Save.
5. Open the app's **Settings** and copy the **Client ID** and **Client secret**
   into `npm run init`. It then opens Spotify so you can approve access.

Spotify sign-ins expire after **6 months**. The sync warns you two weeks before;
run `npm run auth:spotify` to renew.

### Last.fm (for Apple Music, YouTube Music, Tidal, Deezer and others)

1. [Create a Last.fm account](https://www.last.fm/join) if you don't have one.
2. Connect your music app so it **scrobbles** (logs each song) to Last.fm. Last.fm
   lists how to do this for each app on its
   [Track My Music](https://www.last.fm/about/trackmymusic) page. Some apps connect
   directly (Spotify, for example, from Last.fm's settings → Applications); for
   players without built-in scrobbling, like YouTube Music in a browser, a
   scrobbler extension such as [Web Scrobbler](https://web-scrobbler.com) works.
3. Play a song and check it appears on your Last.fm profile.
4. [Create an API account](https://www.last.fm/api/account/create) (any name; leave
   the callback URL blank) and copy the **API key** into `npm run init`, with your
   Last.fm username.

### Notion

1. Go to [Notion integrations](https://www.notion.so/profile/integrations) →
   **New integration**. Pick your workspace and choose **Internal**. Copy the secret.
2. Create a page for your logs (for example "Listening"). Open its **•••** menu →
   **Connections** → add your integration. Without this step, Headroom can't see the page.
3. Give `npm run init` the secret and the page's link. It creates a **Listening Log**
   database there, and a **Habit Log** if you track habits.

Tick habits in the Habit Log each day; a row for today is added on every sync.

### Obsidian

1. Give `npm run init` the full path to your vault (for example
   `~/Documents/Obsidian Vault`).
2. Each day gets a note like `Listening Log/2026-12-13.md`. Stats are note
   properties (`listening_minutes`, `tracks`, `skips`, `top_artist`…), so you can
   chart or query them with [Dataview](https://blacksmithgu.github.io/obsidian-dataview/)
   or Bases. Habits appear as checkbox properties (`habit_read: false`) to tick.
3. Write anything you like in these notes. The sync only updates its own
   properties and the section between its `headroom` markers.

Obsidian files are on your computer, so schedule the sync there (Option C below).

### CSV

Files go to `data/` in the project: `days.csv` (one row per day), `habits.csv`
(put `yes` or `x` under a habit when done) and `state.json` (where the last sync
stopped). The `hours`, `artists` and `sources` columns hold JSON.

## Run it automatically

A sync only picks up what you've played since the last one, so it needs to run
regularly. **With Spotify, run it at least every 2 hours**, because Spotify only
remembers your last 50 plays.

### Option A: GitHub Actions (Notion or CSV; works with your computer off)

1. Push your copy to **your own GitHub repo** (make it private if you use CSV,
   since your data gets saved there).
2. Add your keys as repository secrets. With the [GitHub CLI](https://cli.github.com):
   ```bash
   gh secret set -f .env
   ```
   Or add each line of `.env` in *Settings → Secrets and variables → Actions*.
3. Commit your `headroom.config.json` (it has settings, never keys).
4. In the *Actions* tab, open **Headroom sync** and click **Run workflow** to test.

It then runs every hour. GitHub's scheduler is free but can run late or skip
runs, especially on new repos. If you see gaps, add Option B on top.

### Option B: cron-job.org (exact timing, triggers Option A)

[cron-job.org](https://cron-job.org) is free and calls GitHub on time, every time.

1. Create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new)
   for **only this repository** with **Actions: Read and write**.
2. On cron-job.org, create a job:
   - **URL:** `https://api.github.com/repos/<your-username>/headroom/actions/workflows/sync.yml/dispatches`
   - **Schedule:** every hour (or every 30 minutes)
   - **Method:** `POST` · **Body:** `{"ref":"main"}`
   - **Headers:** `Authorization: Bearer <your token>`, `Accept: application/vnd.github+json`,
     `Content-Type: application/json`
3. Save and run it once. A new run appears in the *Actions* tab.

### Option C: your own computer (any destination, including Obsidian)

Runs whenever your computer is awake. See [docs/scheduling.md](docs/scheduling.md)
for ready-to-paste setups for macOS (launchd), Linux (cron) and Windows (Task Scheduler).

## Settings

`npm run init` writes `headroom.config.json`. You can edit it by hand too
(see [`headroom.config.example.json`](headroom.config.example.json)):

| Setting | Meaning | Default |
|---|---|---|
| `timezone` | Days split at midnight here | your computer's |
| `source` | `"spotify"` or `"lastfm"` | `"spotify"` |
| `destinations` | Any of `"notion"`, `"obsidian"`, `"csv"`. The first one keeps track of where the last sync stopped | `["notion"]` |
| `obsidian.vaultPath`, `obsidian.folder` | Where daily notes go | — , `"Listening Log"` |
| `csv.folder` | Folder for the CSV files | `"data"` |
| `focus.workHours`, `focus.lateHours` | Hour ranges, 24 h; can wrap midnight like `[23, 5]` | `[9, 17]`, `[23, 5]` |
| `focus.baselineMinutesPerDay` | Your usual amount (e.g. Spotify Wrapped minutes ÷ 365) | none |
| `focus.targetMinutesPerDay` | A goal to stay under | none |
| `habits` | Names, or `{"name": "...", "from": "2026-12-27"}` to start one later | none |
| `advanced.sessionGapSeconds` | Longest break that still counts as one session | `90` |
| `advanced.skipShare` | Played less than this share of a song = a skip | `0.5` |

After adding a habit, run `npm run setup` to add its column or checkbox.

## Commands

| Command | What it does |
|---|---|
| `npm run init` | Guided setup (run again any time to change settings) |
| `npm run sync` | Fetch new plays and save them. Safe to run as often as you like |
| `npm run dashboard` | Local dashboard at http://localhost:4321 |
| `npm run doctor` | Checks your settings, keys and connections without writing anything |
| `npm run setup` | Creates or upgrades your databases, files and folders |
| `npm run auth:spotify` | Sign in to Spotify again (every 6 months) |
| `npm test` | Runs the test suite |

## How the numbers are worked out

- **Minutes:** the time between two plays is the most the later song could have
  been heard. A song skipped after 40 s counts 40 s; after a pause, the song's
  full length counts, never more.
- **Skips:** a song heard for less than half its length (Spotify only).
- **Sessions:** songs with no gap longer than 90 seconds between them. A session
  that spans two syncs is joined up correctly.
- **The first day** only has plays from before you started, so it's marked
  partial and left out of averages. Today is "so far".
- **Last.fm:** scrobbles carry a start time; song lengths come from Last.fm
  (3.5 minutes is assumed when Last.fm doesn't know one).

## Privacy and security

- Your keys live in `.env` on your computer, or in your own GitHub secrets. `.env` is in `.gitignore`.
- Headroom only talks to the services you chose: Spotify or Last.fm, and Notion if you use it.
- It asks Spotify for one permission: reading your recently played tracks.
- The dashboard runs on `127.0.0.1` and is only reachable from your computer.

## Troubleshooting

| Problem | Fix |
|---|---|
| `INVALID_CLIENT: Invalid redirect URI` | In your Spotify app settings the redirect URI must be exactly `http://127.0.0.1:8888/callback` (Spotify no longer allows `localhost`) |
| Spotify `403` or "user not registered" | Spotify developer apps need Premium on the account that owns the app, and other people must be added under *User Management* (max 5) |
| "Spotify sign-in has expired" | Sign-ins last 6 months. Run `npm run auth:spotify`, then update `SPOTIFY_REFRESH_TOKEN` in your GitHub secrets |
| Notion `404` / "Could not find database" | Open your page in Notion → ••• → Connections → add your integration |
| Gaps in Spotify data | More than 50 songs between syncs. Sync more often (Option B above) |
| GitHub Actions never runs on schedule | Known GitHub behaviour on new repos; use cron-job.org (Option B) |

Run `npm run doctor` first: it checks each part and says what's wrong.

## FAQ

**Does it cost anything?** No. Spotify needs Premium (Spotify's rule for
developer apps); everything else here is free, including GitHub Actions for
private repos at this usage.

**Can I track listening from before I installed it?** Spotify only exposes your
last 50 plays. With Last.fm, raise `advanced.firstRunHours` before your first
sync (for example `720` for 30 days).

**Can friends use my setup?** Each person should run their own copy. Spotify
developer apps allow at most 5 users, and keeping one copy per person keeps
everyone's data separate.

**Does it count podcasts?** No, only music. Podcasts don't appear in Spotify's
listening history.

**I use two music apps.** Connect both to Last.fm and choose the Last.fm source.

**Can I change my habits later?** Yes: edit `habits` in the config and run
`npm run setup`. Past ticks are kept.

## Contributing

New sources (Deezer, ListenBrainz…) and destinations (Google Sheets, Logseq…)
are small, self-contained files. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Not affiliated with Spotify, Last.fm, Notion or Obsidian.
