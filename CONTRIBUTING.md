# Contributing

Thanks for helping! listening-log has no dependencies and aims to stay that way:
plain Node.js 20+, `node:test` for tests.

```bash
npm test
```

## How it fits together

```
source  ──plays──▶  core  ──day stats──▶  destination(s)  ──▶  dashboard
(spotify,           (stats.js: minutes,    (notion, obsidian,     (reads the first
 lastfm)             skips, sessions…)       csv)                   destination)
```

- **`src/core/stats.js`** is pure maths and has no network calls. Everything is tested there.
- **`src/core/sync.js`** runs one sync: asks the first destination where it stopped,
  fetches newer plays, and merges each day into every destination.

## Adding a music source

Create `src/sources/<name>.js` exporting a factory, then register it in
`src/sources/index.js` and add its name to `SOURCES` in `src/core/config.js`.

```js
export function createMySource(env = process.env) {
  return {
    name: 'mysource',
    detectSkips: false,             // true only if you know real play lengths
    requiredEnv: ['MYSOURCE_TOKEN'],
    async fetchPlays({ after, config, log }) {
      // Return plays that ended after `after` (ms). Older ones are dropped anyway.
      return [{ endedAt, durationMs, artist, source: 'Playlist', title }];
    },
  };
}
```

`endedAt` must be when the play **ended**. If your service gives a start time,
add the track length (see `sources/lastfm.js`).

## Adding a destination

Create `src/destinations/<name>.js`, register it in `src/destinations/index.js`
and add it to `DESTINATIONS` in `src/core/config.js`. A destination stores one
record per day:

```js
{ minutes, tracks, skips /* or null */, lastPlayedAt, longestSessionMin,
  openSessionMin, hours /* 24 numbers */, artists /* {name: minutes} */, sources }
```

and implements `setup`, `getState`, `saveState` (if it doesn't keep the cursor
in its rows), `readDay`, `writeDay`, `ensureHabitDay` (if it can hold habits) and
`readAll`. `readDay` → `writeDay` must round-trip a record exactly; copy the
round-trip tests in `test/destinations.test.js`.

## Guidelines

- Never write over what the user typed (see how the Obsidian destination keeps
  unknown properties and anything outside its markers).
- Error messages should say what to do next, in plain words.
- Add tests for anything that changes numbers.
