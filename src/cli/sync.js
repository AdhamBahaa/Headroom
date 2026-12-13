// npm run sync — fetch new plays and write them everywhere. Safe to run any time.
import { loadConfig, requireEnv } from '../core/config.js';
import { runSync } from '../core/sync.js';
import { createSource } from '../sources/index.js';
import { createDestinations } from '../destinations/index.js';
import { SignInExpiredError } from '../sources/spotify.js';

const ci = !!process.env.GITHUB_ACTIONS;

try {
  const config = loadConfig();
  const source = createSource(config.source);
  const destinations = createDestinations(config);
  requireEnv(source.requiredEnv, `the ${source.name} source`);
  for (const d of destinations) requireEnv(d.requiredEnv, `the ${d.name} destination`);
  const log = (m) => console.log(ci && m.startsWith('Warning:') ? `::warning::${m.slice(9)}` : m);
  await runSync({ config, source, destinations, log });
} catch (e) {
  console.error(ci ? `::error::${e.message}` : `\n${e.message}`);
  if (!(e instanceof SignInExpiredError) && process.env.DEBUG) console.error(e.stack);
  process.exit(1);
}
