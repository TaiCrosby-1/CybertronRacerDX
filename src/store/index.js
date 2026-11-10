// Where the config and a little state (alarm de-dupe, Kindle heartbeat) live.
// One tiny interface, four backends, chosen from the environment:
//
//   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN  (or Vercel's KV_REST_API_URL/TOKEN)
//   GCS_BUCKET                                         (Cloud Run: uses the service account)
//   otherwise a JSON file under DATA_DIR (default ./data)
//   on a read-only serverless filesystem with nothing configured: memory (settings reset on cold start)
import fs from 'node:fs/promises';
import path from 'node:path';

export function memoryStore(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    kind: 'memory',
    persistent: false,
    async get(key) {
      return data.has(key) ? structuredClone(data.get(key)) : null;
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
  };
}

export function fileStore(dir) {
  const file = (key) => path.join(dir, `${key.replace(/[^a-z0-9_-]/gi, '_')}.json`);
  return {
    kind: 'file',
    persistent: true,
    async get(key) {
      try {
        return JSON.parse(await fs.readFile(file(key), 'utf8'));
      } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
      }
    },
    async set(key, value) {
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${file(key)}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(value, null, 2));
      await fs.rename(tmp, file(key));
    },
  };
}

/** Upstash Redis REST API (also what Vercel's KV / Marketplace Redis integration exposes). */
export function upstashStore(url, token, { fetchImpl = fetch, prefix = 'dawnpatrol:' } = {}) {
  const call = async (command) => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(8000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw new Error(`upstash: ${json.error || res.status}`);
    return json.result;
  };
  return {
    kind: 'upstash',
    persistent: true,
    async get(key) {
      const v = await call(['GET', prefix + key]);
      return v === null || v === undefined ? null : JSON.parse(v);
    },
    async set(key, value) {
      await call(['SET', prefix + key, JSON.stringify(value)]);
    },
  };
}

/** Google Cloud Storage via the JSON API, authenticated by the Cloud Run service account. */
export function gcsStore(bucket, { fetchImpl = fetch, prefix = 'dawn-patrol/' } = {}) {
  let token = null;
  const auth = async () => {
    if (process.env.GCS_ACCESS_TOKEN) return process.env.GCS_ACCESS_TOKEN;
    if (token && token.expires > Date.now() + 60e3) return token.value;
    const res = await fetchImpl('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`gcs: metadata token ${res.status}`);
    const json = await res.json();
    token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
    return token.value;
  };
  const name = (key) => encodeURIComponent(`${prefix}${key}.json`);
  return {
    kind: 'gcs',
    persistent: true,
    async get(key) {
      const res = await fetchImpl(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${name(key)}?alt=media`, {
        headers: { Authorization: `Bearer ${await auth()}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`gcs: get ${res.status}`);
      return res.json();
    },
    async set(key, value) {
      const res = await fetchImpl(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${name(key)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await auth()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`gcs: put ${res.status}`);
    },
  };
}

export function selectStore(env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (url && token) return upstashStore(url, token);
  if (env.GCS_BUCKET) return gcsStore(env.GCS_BUCKET);
  if (env.DATA_DIR) return fileStore(env.DATA_DIR);
  // Serverless platforms have a read-only filesystem: don't pretend we can save there.
  if (env.VERCEL || env.K_SERVICE || env.AWS_LAMBDA_FUNCTION_NAME) return memoryStore();
  return fileStore(path.resolve('data'));
}
