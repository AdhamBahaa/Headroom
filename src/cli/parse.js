// Small parsers for wizard answers (kept separate so they can be tested).

/** "9-17", "9 to 17", "23–5" → [9, 17]; anything else → fallback. */
export function parseHours(s, fallback) {
  const m = String(s).match(/^\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*$/i);
  if (!m) return fallback;
  const pair = [Number(m[1]), Number(m[2])];
  return pair.every((h) => h >= 0 && h <= 24) ? pair : fallback;
}

/** Notion links end in the page's 32-character id (sometimes with dashes, sometimes before "?"). */
export function parsePageId(s) {
  const ids = String(s).split('?')[0].replace(/-/g, '').match(/[0-9a-f]{32}/gi);
  return ids ? ids[ids.length - 1] : String(s).trim();
}
