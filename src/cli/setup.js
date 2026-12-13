// npm run setup — create (or upgrade) the databases, files and folders your
// destinations need. Safe to run again, e.g. after adding a habit.
import { loadConfig, requireEnv } from '../core/config.js';
import { createDestinations } from '../destinations/index.js';
import { updateEnvFile } from './env-file.js';
import { isMain } from './main.js';

export async function setupDestinations({ log = console.log } = {}) {
  const config = loadConfig();
  for (const d of createDestinations(config)) {
    requireEnv(d.requiredEnv, `the ${d.name} destination`);
    const saved = await d.setup({ log });
    if (Object.keys(saved).length) updateEnvFile(saved);
  }
  return config;
}

if (isMain(import.meta.url)) {
  setupDestinations().catch((e) => {
    console.error(`\n${e.message}`);
    process.exit(1);
  });
}
