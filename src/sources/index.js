// To add a music source, export a create function returning:
//   { name, detectSkips: boolean, requiredEnv: string[], fetchPlays({after, config, log}) }
// where fetchPlays resolves to normalized plays (see core/stats.js). Then add it here.
import { createSpotifySource } from './spotify.js';
import { createLastfmSource } from './lastfm.js';

export const SOURCE_FACTORIES = {
  spotify: createSpotifySource,
  lastfm: createLastfmSource,
};

export function createSource(name, env = process.env) {
  const make = SOURCE_FACTORIES[name];
  if (!make) throw new Error(`Unknown source "${name}". Available: ${Object.keys(SOURCE_FACTORIES).join(', ')}.`);
  return make(env);
}
