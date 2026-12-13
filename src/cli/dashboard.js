// npm run dashboard — your stats at http://localhost:4321, read from your own
// Notion, Obsidian or CSV. Runs only on your computer; nothing is published.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { loadConfig, requireEnv } from '../core/config.js';
import { createDestinations } from '../destinations/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.join(here, '../dashboard/index.html');
const port = Number(process.env.PORT) || 4321;

const config = loadConfig();
const [primary] = createDestinations(config);
requireEnv(primary.requiredEnv, `reading from ${primary.name}`);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/api/data') {
    try {
      const { days, habits } = await primary.readAll();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          days,
          habits,
          settings: {
            timezone: config.timezone,
            source: config.source,
            destination: primary.name,
            focus: config.focus,
            habits: config.habits,
          },
        }),
      );
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  if (url.pathname === '/stats.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(fs.readFileSync(path.join(here, '../dashboard/stats.js')));
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fs.readFileSync(PAGE));
    return;
  }
  res.writeHead(404).end('Not found');
});

server.listen(port, '127.0.0.1', () => {
  const link = `http://localhost:${port}`;
  console.log(`Dashboard running at ${link} (reading from ${primary.name}). Press Ctrl+C to stop.`);
  if (!process.argv.includes('--no-open')) {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
    exec(`${opener} ${link}`);
  }
});
