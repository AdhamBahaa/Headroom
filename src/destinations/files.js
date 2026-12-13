// Shared helpers for destinations that write files (CSV, Obsidian).
import fs from 'node:fs';
import path from 'node:path';

export function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Write via a temp file so a crash never leaves a half-written file. */
export function writeFileAtomic(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, file);
}

export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'habit';

const YES = new Set(['1', 'y', 'yes', 'true', 'x', '✓', '✔', '✅', 'done']);
export const isYes = (v) => v === true || YES.has(String(v ?? '').trim().toLowerCase());
