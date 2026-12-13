// npm run doctor — check the config, keys and connections without writing anything.
import { loadConfig } from '../core/config.js';
import { createSource } from '../sources/index.js';
import { createDestinations } from '../destinations/index.js';

const ok = (m) => console.log(`  ✓ ${m}`);
const bad = (m) => console.log(`  ✗ ${m}`);
let failed = false;

try {
  const config = loadConfig();
  ok(`config: source ${config.source}, destinations ${config.destinations.join(' + ')}, timezone ${config.timezone}`);
  const source = createSource(config.source);
  const missing = source.requiredEnv.filter((k) => !process.env[k]);
  if (missing.length) {
    bad(`${source.name}: missing ${missing.join(', ')}`);
    failed = true;
  } else {
    try {
      const plays = await source.fetchPlays({ after: Date.now() - 3 * 3_600_000, config, log: () => {} });
      ok(`${source.name}: connected (${plays.length} plays in the last 3 hours)`);
    } catch (e) {
      bad(`${source.name}: ${e.message}`);
      failed = true;
    }
  }
  for (const d of createDestinations(config)) {
    const m = d.requiredEnv.filter((k) => !process.env[k]);
    if (m.length) {
      bad(`${d.name}: missing ${m.join(', ')}`);
      failed = true;
      continue;
    }
    try {
      const state = await d.getState();
      ok(`${d.name}: reachable${state?.cursor ? `, last play saved ${new Date(state.cursor).toLocaleString()}` : ', nothing synced yet'}`);
    } catch (e) {
      bad(`${d.name}: ${e.message}`);
      failed = true;
    }
  }
} catch (e) {
  bad(e.message);
  failed = true;
}
process.exit(failed ? 1 : 0);
