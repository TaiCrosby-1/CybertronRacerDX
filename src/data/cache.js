// In-memory TTL cache with in-flight de-duplication and stale-on-error.
// Serverless instances come and go, so this is a best-effort politeness layer:
// a cold start simply refetches.
const entries = new Map();

/**
 * @returns {Promise<{ value: any, fetchedAt: number, stale: boolean }>}
 */
export async function cached(key, ttlMs, fn, { staleMs = 12 * 3600e3, now = Date.now() } = {}) {
  const hit = entries.get(key);
  if (hit?.value !== undefined && now - hit.fetchedAt < ttlMs) return { value: hit.value, fetchedAt: hit.fetchedAt, stale: false };
  if (hit?.pending) return hit.pending;
  const pending = (async () => {
    try {
      const value = await fn();
      entries.set(key, { value, fetchedAt: now });
      return { value, fetchedAt: now, stale: false };
    } catch (err) {
      const old = entries.get(key);
      if (old?.value !== undefined && now - old.fetchedAt < staleMs) {
        entries.set(key, { value: old.value, fetchedAt: old.fetchedAt });
        return { value: old.value, fetchedAt: old.fetchedAt, stale: true, error: err };
      }
      entries.delete(key);
      throw err;
    }
  })();
  entries.set(key, { ...(hit || {}), pending });
  return pending;
}

export function clearCache() {
  entries.clear();
}
