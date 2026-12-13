// Spotify: exact play times and track lengths, so skips and sessions work.
// Limits: Spotify keeps only your last 50 plays (~3 hours of music), so sync at
// least every couple of hours. Developer apps need Spotify Premium on the owner
// account, and sign-ins expire 6 months after you approve them.
import { fetchJson } from '../core/http.js';

const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
export const SCOPES = ['user-read-recently-played'];
export const REDIRECT_URI = 'http://127.0.0.1:8888/callback';

const SOURCE_LABELS = { playlist: 'Playlist', album: 'Album', artist: 'Artist', collection: 'Liked Songs', show: 'Podcast' };
export const sourceLabel = (type) => SOURCE_LABELS[type] ?? 'Other';

export class SignInExpiredError extends Error {}

const basic = (id, secret) => 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64');

export async function exchangeCode({ clientId, clientSecret, code, redirectUri = REDIRECT_URI }) {
  const { ok, status, body } = await fetchJson(
    `${ACCOUNTS}/api/token`,
    {
      method: 'POST',
      headers: { Authorization: basic(clientId, clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
    },
    { label: 'Spotify sign-in' },
  );
  if (!ok) throw new Error(`Spotify sign-in failed (${status}): ${JSON.stringify(body)}`);
  return body;
}

export async function refreshAccessToken({ clientId, clientSecret, refreshToken }) {
  const { ok, status, body } = await fetchJson(
    `${ACCOUNTS}/api/token`,
    {
      method: 'POST',
      headers: { Authorization: basic(clientId, clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    },
    { label: 'Spotify token refresh' },
  );
  if (status === 400 && body.error === 'invalid_grant') {
    throw new SignInExpiredError('Your Spotify sign-in has expired (they last 6 months). Run `npm run auth:spotify` and update SPOTIFY_REFRESH_TOKEN.');
  }
  if (!ok) throw new Error(`Spotify token refresh failed (${status}): ${JSON.stringify(body)}`);
  return { accessToken: body.access_token, rotatedRefreshToken: body.refresh_token && body.refresh_token !== refreshToken ? body.refresh_token : null };
}

/** Map one recently-played item to a normalized play. Spotify's played_at is logged at the end of a play. */
export function toPlay(item) {
  return {
    endedAt: Date.parse(item.played_at),
    durationMs: item.track?.duration_ms ?? 0,
    artist: item.track?.artists?.[0]?.name ?? 'Unknown',
    source: sourceLabel(item.context?.type),
    title: item.track?.name ?? '',
  };
}

export function createSpotifySource(env = process.env) {
  return {
    name: 'spotify',
    detectSkips: true,
    requiredEnv: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SPOTIFY_REFRESH_TOKEN'],
    async fetchPlays({ after, log = console.log }) {
      warnIfExpiring(env.SPOTIFY_AUTH_DATE, log);
      const { accessToken, rotatedRefreshToken } = await refreshAccessToken({
        clientId: env.SPOTIFY_CLIENT_ID,
        clientSecret: env.SPOTIFY_CLIENT_SECRET,
        refreshToken: env.SPOTIFY_REFRESH_TOKEN,
      });
      if (rotatedRefreshToken) {
        log('Note: Spotify issued a new refresh token. If the next sync fails, run `npm run auth:spotify` again.');
      }
      const url = new URL(`${API}/me/player/recently-played`);
      url.searchParams.set('limit', '50');
      if (after) url.searchParams.set('after', String(Math.floor(after)));
      const { ok, status, body } = await fetchJson(url, { headers: { Authorization: `Bearer ${accessToken}` } }, { label: 'Spotify history' });
      if (!ok) throw new Error(`Spotify history failed (${status}): ${JSON.stringify(body)}`);
      const plays = (body.items ?? []).map(toPlay);
      if (plays.length >= 50) log('Warning: 50 new plays since the last sync, so some may have been missed. Sync more often.');
      return plays;
    },
  };
}

function warnIfExpiring(authDate, log) {
  if (!authDate) return;
  const t = Date.parse(`${authDate}T00:00:00Z`);
  if (Number.isNaN(t)) return;
  const left = 182 - Math.floor((Date.now() - t) / 86_400_000);
  if (left <= 14) log(`Warning: your Spotify sign-in expires in about ${Math.max(left, 0)} days. Run \`npm run auth:spotify\`.`);
}
