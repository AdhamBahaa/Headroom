// To add a destination, export a create function returning:
//   { name, requiredEnv, setup({log}), getState(), saveState?(state),
//     readDay(day), writeDay(day, record), ensureHabitDay?(day), readAll() }
// Then add it here. The first destination in the config keeps the sync's place.
import { createNotionDestination } from './notion.js';
import { createObsidianDestination } from './obsidian.js';
import { createCsvDestination } from './csv.js';

export const DESTINATION_FACTORIES = {
  notion: createNotionDestination,
  obsidian: createObsidianDestination,
  csv: createCsvDestination,
};

export function createDestinations(config, env = process.env) {
  return config.destinations.map((name) => {
    const make = DESTINATION_FACTORIES[name];
    if (!make) throw new Error(`Unknown destination "${name}". Available: ${Object.keys(DESTINATION_FACTORIES).join(', ')}.`);
    return make({ config, env });
  });
}
