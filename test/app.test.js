import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { memoryStore, upstashStore, gcsStore, fileStore } from '../src/store/index.js';
import { normalizeConfig, defaultConfig } from '../src/config/defaults.js';
import { sendNotification } from '../src/notify/index.js';
import { clearCache } from '../src/data/cache.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

// Tests never touch the network. Anything that tries gets a clean failure.
globalThis.fetch = async () => {
  throw new Error('offline in tests');
};
test.beforeEach(() => clearCache());

const quiet = { error() {}, log() {} };
const NOW = Date.UTC(2026, 10, 14, 15, 30); // 7:30am Pacific
const make = (env = {}, store = memoryStore()) => createApp({ store, env, now: () => NOW, log: quiet, fetchImpl: async () => new Response('ok') });
const get = (app, path, headers = {}) => app.handle(new Request(`http://frame.test${path}`, { headers }));
const isPNG = async (res) => {
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.subarray(1, 4).toString() === 'PNG' ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) } : null;
};

test('GET /kindle.png returns a frame at the configured size with schedule headers', async () => {
  const res = await get(make(), '/kindle.png?demo=epic');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(await isPNG(res), { width: 1236, height: 1648 });
  assert.match(res.headers.get('x-refresh-seconds'), /^\d+$/);
  assert.equal(res.headers.get('x-dash-schedule'), '*/30 5-20 * * *');
  assert.equal(res.headers.get('x-alarm'), '1');
});

test('the Kindle can ask for its own screen size and report its battery', async () => {
  const store = memoryStore();
  const app = make({}, store);
  const res = await get(app, '/kindle.png?demo=good&w=1072&h=1448&batt=64&kindle=1');
  assert.deepEqual(await isPNG(res), { width: 1072, height: 1448 });
  const state = await store.get('state');
  assert.equal(state.device.battery, 64);
  assert.equal(state.device.width, 1072);
  // nonsense sizes are ignored rather than trusted
  assert.deepEqual(await isPNG(await get(app, '/kindle.png?demo=good&w=999999&h=-4')), { width: 1236, height: 1648 });
});

test('TRMNL-compatible /api/display points at the image and carries the refresh rate', async () => {
  const res = await get(make(), '/api/display', { 'png-width': '1072', 'png-height': '1448', 'percent-charged': '51', host: 'surf.example.com', 'x-forwarded-proto': 'https' });
  // no network in tests: the plan falls back, but the contract must hold
  const body = await res.json();
  assert.match(body.image_url, /^https:\/\/surf\.example\.com\/kindle\.png\?/);
  assert.match(body.image_url, /w=1072&h=1448&batt=51/);
  assert.ok(body.refresh_rate >= 120);
  assert.equal(typeof body.filename, 'string');
});

test('admin endpoints need the password when one is set', async () => {
  const app = make({ ADMIN_PASSWORD: 'hunter2' });
  assert.equal((await get(app, '/api/config')).status, 401);
  assert.equal((await get(app, '/api/config', { authorization: 'Bearer nope' })).status, 401);
  const ok = await get(app, '/api/config', { authorization: 'Bearer hunter2' });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.config.spots[0].id, 'el-porto');
  assert.ok(body.meta.presets.length > 4);
});

test('a hosted deployment without ADMIN_PASSWORD refuses admin access', async () => {
  const app = make({ VERCEL: '1' });
  assert.equal((await get(app, '/api/config')).status, 403);
  assert.equal((await get(app, '/kindle.png?demo=fair')).status, 200, 'the frame itself still works');
});

test('PUT /api/config validates, saves and takes effect', async () => {
  const store = memoryStore();
  const app = make({ ADMIN_PASSWORD: 'pw' }, store);
  const cfg = defaultConfig();
  cfg.display.theme = 'outrun';
  cfg.display.device = 'pw4';
  cfg.alarm.minLevel = 'NOT_A_LEVEL';
  cfg.spots.push({ name: 'no coordinates' });
  const res = await app.handle(new Request('http://frame.test/api/config', { method: 'PUT', headers: { authorization: 'Bearer pw', 'content-type': 'application/json' }, body: JSON.stringify(cfg) }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.config.display.theme, 'outrun');
  assert.equal(body.config.alarm.minLevel, 'FAIR_TO_GOOD', 'bad values fall back');
  assert.equal(body.config.spots.length, 4, 'the broken spot is dropped');
  assert.ok(body.errors.length >= 1);
  assert.equal((await store.get('config')).display.theme, 'outrun');
  assert.deepEqual(await isPNG(await get(app, '/kindle.png?demo=good')), { width: 1072, height: 1448 });

  const bad = await app.handle(new Request('http://frame.test/api/config', { method: 'PUT', headers: { authorization: 'Bearer pw' }, body: 'not json' }));
  assert.equal(bad.status, 400);
  const anon = await app.handle(new Request('http://frame.test/api/config', { method: 'PUT', body: '{}' }));
  assert.equal(anon.status, 401);
});

test('preview renders an unsaved config without saving it', async () => {
  const store = memoryStore();
  const app = make({}, store);
  const cfg = defaultConfig();
  cfg.display.device = 'basic10';
  const res = await app.handle(new Request('http://frame.test/api/preview.png?demo=stormy', { method: 'POST', body: JSON.stringify(cfg) }));
  assert.deepEqual(await isPNG(res), { width: 600, height: 800 });
  assert.equal(await store.get('config'), null);
});

test('KINDLE_TOKEN locks the device endpoints', async () => {
  const app = make({ KINDLE_TOKEN: 's3cret' });
  assert.equal((await get(app, '/kindle.png?demo=good')).status, 401);
  assert.equal((await get(app, '/kindle.png?demo=good&token=wrong')).status, 401);
  assert.equal((await get(app, '/kindle.png?demo=good&token=s3cret')).status, 200);
  assert.equal((await get(app, '/api/plan', { 'access-token': 's3cret' })).status, 200);
});

test('when the forecast cannot be loaded the Kindle still gets a readable frame', async () => {
  // no demo and no network access in the test sandbox -> the data fetch fails
  const app = createApp({ store: memoryStore(), env: {}, now: () => NOW, log: quiet });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  try {
    const res = await get(app, '/kindle.png');
    assert.equal(res.status, 200);
    assert.ok(await isPNG(res));
    assert.match(res.headers.get('x-error'), /network down/);
    const plan = await (await get(app, '/api/plan')).text();
    assert.match(plan, /^REFRESH_SECONDS=600\nFRONTLIGHT=-1\nALARM=0\n$/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('unknown routes 404; health reports the store', async () => {
  const app = make();
  assert.equal((await get(app, '/nope')).status, 404);
  const health = await (await get(app, '/api/health')).json();
  assert.equal(health.store, 'memory');
  assert.equal((await get(app, '/')).status, 302);
});

test('config normalisation survives garbage', () => {
  for (const junk of [null, 42, 'x', [], { spots: 'nope', display: 7, alarm: { days: 'x', notify: { webhookUrl: 'javascript:alert(1)' } }, timezone: 'Mars/Olympus' }]) {
    const { config } = normalizeConfig(junk);
    assert.equal(config.spots.length, 4);
    assert.equal(config.timezone, 'America/Los_Angeles');
    assert.equal(config.alarm.notify.webhookUrl, '');
    assert.equal(config.display.width, 1236);
  }
  const { config } = normalizeConfig({ alarm: { notify: { ntfyTopic: 'my topic/../x' } }, display: { device: 'custom', width: 800, height: 600, pixel: 2 } });
  assert.equal(config.alarm.notify.ntfyTopic, 'mytopicx');
  assert.equal(config.display.width, 800);
});

test('notifications go to ntfy and the webhook', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response('ok');
  };
  const { config } = normalizeConfig({ alarm: { notify: { ntfyTopic: 'dawn-test', webhookUrl: 'https://hooks.example.com/x' } } });
  const results = await sendNotification(config, { title: 'T', message: 'M', priority: 5 }, fetchImpl);
  assert.deepEqual(results.map((r) => r.ok), [true, true]);
  assert.equal(calls[0].url, 'https://ntfy.sh/dawn-test');
  assert.equal(calls[0].init.headers.Priority, '5');
  assert.equal(JSON.parse(calls[1].init.body).text, 'T: M');
});

test('stores: file round-trips; Upstash and GCS speak their REST dialects', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dawnpatrol-'));
  const file = fileStore(dir);
  assert.equal(await file.get('config'), null);
  await file.set('config', { a: 1 });
  assert.deepEqual(await file.get('config'), { a: 1 });
  await fs.rm(dir, { recursive: true });

  const redis = new Map();
  const upstash = upstashStore('https://redis.example.com', 'tok', {
    fetchImpl: async (url, init) => {
      assert.equal(init.headers.Authorization, 'Bearer tok');
      const [cmd, key, value] = JSON.parse(init.body);
      if (cmd === 'SET') redis.set(key, value);
      return Response.json({ result: cmd === 'GET' ? redis.get(key) ?? null : 'OK' });
    },
  });
  assert.equal(await upstash.get('config'), null);
  await upstash.set('config', { b: 2 });
  assert.deepEqual(await upstash.get('config'), { b: 2 });

  const objects = new Map();
  const gcs = gcsStore('my-bucket', {
    fetchImpl: async (url, init = {}) => {
      const u = new URL(url);
      if (u.host === 'metadata.google.internal') return Response.json({ access_token: 'gtok', expires_in: 3600 });
      assert.equal(init.headers.Authorization, 'Bearer gtok');
      if (init.method === 'POST') {
        objects.set(u.searchParams.get('name'), init.body);
        return Response.json({});
      }
      const name = decodeURIComponent(u.pathname.split('/o/')[1]);
      return objects.has(name) ? new Response(objects.get(name)) : new Response('', { status: 404 });
    },
  });
  assert.equal(await gcs.get('config'), null);
  await gcs.set('config', { c: 3 });
  assert.deepEqual(await gcs.get('config'), { c: 3 });
  assert.deepEqual([...objects.keys()], ['dawn-patrol/config.json']);
});
