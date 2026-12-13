// npm run auth:spotify — one-time Spotify sign-in on your own computer.
// Opens Spotify's approval page, catches the reply on 127.0.0.1:8888, and saves
// the refresh token to .env.
import http from 'node:http';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { loadEnv, requireEnv } from '../core/config.js';
import { exchangeCode, SCOPES, REDIRECT_URI } from '../sources/spotify.js';
import { updateEnvFile } from './env-file.js';
import { isMain } from './main.js';

export async function authorizeSpotify({ log = console.log } = {}) {
  loadEnv();
  const { SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret } = requireEnv(['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'Spotify sign-in');
  const state = crypto.randomBytes(16).toString('hex');
  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.search = new URLSearchParams({ response_type: 'code', client_id: clientId, scope: SCOPES.join(' '), redirect_uri: REDIRECT_URI, state }).toString();

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, REDIRECT_URI);
      if (url.pathname !== '/callback') return res.writeHead(404).end();
      const done = (code, html) => res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<body style="font-family:system-ui;padding:3rem"><h2>${html}</h2></body>`);
      if (url.searchParams.get('state') !== state) return done(400, 'Something went wrong. Run the sign-in again.');
      const error = url.searchParams.get('error');
      if (error) {
        done(400, 'Sign-in cancelled. You can close this tab.');
        server.close();
        return reject(new Error(`Spotify sign-in cancelled: ${error}`));
      }
      try {
        const tokens = await exchangeCode({ clientId, clientSecret, code: url.searchParams.get('code') });
        updateEnvFile({ SPOTIFY_REFRESH_TOKEN: tokens.refresh_token, SPOTIFY_AUTH_DATE: new Date().toISOString().slice(0, 10) });
        done(200, 'Signed in ✅ You can close this tab and go back to the terminal.');
        log('Spotify: signed in. Saved SPOTIFY_REFRESH_TOKEN and SPOTIFY_AUTH_DATE to .env (the sign-in lasts 6 months).');
        resolve();
      } catch (e) {
        done(500, 'Sign-in failed. See the terminal.');
        reject(e);
      } finally {
        server.close();
      }
    });
    server.on('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error('Port 8888 is busy. Close whatever uses it and try again.') : e));
    server.listen(8888, '127.0.0.1', () => {
      log(`\nOpening Spotify in your browser… If it doesn't open, visit:\n${authUrl}\n`);
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
      exec(`${opener} "${authUrl}"`);
    });
  });
}

if (isMain(import.meta.url)) {
  authorizeSpotify().catch((e) => {
    console.error(`\n${e.message}`);
    process.exit(1);
  });
}
