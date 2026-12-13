// fetch with retries for rate limits and brief server errors.
export async function fetchJson(url, options = {}, { label = 'request', retries = 3 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res;
    try {
      res = await fetch(url, options);
    } catch (e) {
      lastErr = new Error(`${label} failed: ${e.message}`);
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get('retry-after')) || 2 * (attempt + 1);
      lastErr = new Error(`${label} failed: ${res.status}`);
      await sleep(Math.min(wait, 30) * 1000);
      continue;
    }
    const text = await res.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }
    return { ok: res.ok, status: res.status, body };
  }
  throw lastErr;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
