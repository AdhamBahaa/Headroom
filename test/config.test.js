import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig, loadEnv } from '../src/core/config.js';
import { parseHours, parsePageId } from '../src/cli/parse.js';

test('defaults fill in what the user left out', () => {
  const { config, errors } = resolveConfig({ timezone: 'Africa/Cairo', habits: ['Read', { name: 'Run', from: '2026-12-20' }] });
  assert.deepEqual(errors, []);
  assert.equal(config.source, 'spotify');
  assert.deepEqual(config.destinations, ['notion']);
  assert.deepEqual(config.habits, [{ name: 'Read', from: null }, { name: 'Run', from: '2026-12-20' }]);
  assert.equal(config.advanced.sessionGapSeconds, 90);
});

test('clear errors for bad settings', () => {
  const { errors } = resolveConfig({ timezone: 'Mars/Base', source: 'tidal', destinations: ['obsidian', 'paper'], focus: { workHours: [9] } });
  assert.ok(errors.some((e) => e.includes('timezone')));
  assert.ok(errors.some((e) => e.includes('source')));
  assert.ok(errors.some((e) => e.includes('"paper"')));
  assert.ok(errors.some((e) => e.includes('vaultPath')));
  assert.ok(errors.some((e) => e.includes('workHours')));
});

test('.env loader ignores comments and empty values', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'll-')), '.env');
  fs.writeFileSync(f, ['# comment', 'LL_A=abc', 'LL_B=       # just a comment', 'LL_C="quoted # kept"', 'LL_D=x # note'].join('\n'));
  for (const k of ['LL_A', 'LL_B', 'LL_C', 'LL_D']) delete process.env[k];
  loadEnv(f);
  assert.equal(process.env.LL_A, 'abc');
  assert.equal(process.env.LL_B, undefined);
  assert.equal(process.env.LL_C, 'quoted # kept');
  assert.equal(process.env.LL_D, 'x');
});

test('wizard parsers', () => {
  assert.deepEqual(parseHours('10-18', [9, 17]), [10, 18]);
  assert.deepEqual(parseHours('23 to 5', [0, 0]), [23, 5]);
  assert.deepEqual(parseHours('nonsense', [9, 17]), [9, 17]);
  assert.equal(parsePageId('https://www.notion.so/me/My-Listening-1a2b3c4d5e6f40718293a4b5c6d7e8f9?pvs=4'), '1a2b3c4d5e6f40718293a4b5c6d7e8f9');
  assert.equal(parsePageId('1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9'), '1a2b3c4d5e6f40718293a4b5c6d7e8f9');
});
