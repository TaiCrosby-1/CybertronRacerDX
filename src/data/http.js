// fetch with a timeout, one retry, and a polite User-Agent (api.weather.gov requires one).
const UA = process.env.DATA_USER_AGENT || 'dawn-patrol-surf-frame/0.1 (personal e-ink surf dashboard)';

export async function getText(url, { timeoutMs = 12000, retries = 1, headers = {} } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const body = (await res.text().catch(() => '')).slice(0, 160).replace(/\s+/g, ' ');
        throw new Error(`HTTP ${res.status} ${body}`.trim());
      }
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw new Error(`${new URL(url).host}: ${lastErr?.message || lastErr}`);
}

export async function getJSON(url, opts) {
  return JSON.parse(await getText(url, opts));
}
