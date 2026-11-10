// The whole HTTP surface as one function: (Request) -> Response.
// src/server.js adapts it to node:http, api/index.js to Vercel; anything that speaks
// the Fetch API (Cloud Run, Docker, a Raspberry Pi) can host it.
import { createHash, timingSafeEqual } from 'node:crypto';
import { normalizeConfig, defaultConfig, THEMES, LAYOUTS, MODES } from './config/defaults.js';
import { DEVICES } from './config/devices.js';
import { SPOT_PRESETS } from './config/spots.js';
import { loadRaw } from './data/index.js';
import { SCENARIOS } from './data/demo.js';
import { buildForecast } from './surf/forecast.js';
import { focusFor } from './surf/focus.js';
import { evaluateAlarm, dueNotifications, pruneSent } from './surf/alarm.js';
import { buildPlan, planText, cronSchedule } from './surf/plan.js';
import { RATINGS, RIDER_LEVELS } from './surf/model.js';
import { renderFrame, renderMessage } from './render/index.js';
import { THEME_INFO } from './render/themes.js';
import { sendNotification, hasChannels } from './notify/index.js';
import { selectStore } from './store/index.js';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const text = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

const sha = (s) => createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => timingSafeEqual(sha(a), sha(b));

const intParam = (v, lo, hi) => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : undefined;
};

export function createApp({ store = selectStore(), env = process.env, now = () => Date.now(), fetchImpl = fetch, log = console } = {}) {
  const hosted = !!(env.VERCEL || env.K_SERVICE || env.NODE_ENV === 'production');
  let configCache = null;

  async function getConfig() {
    if (configCache && now() - configCache.at < 60e3) return configCache.config;
    let stored = null;
    try {
      stored = await store.get('config');
    } catch (err) {
      log.error('config store read failed:', err.message);
      if (configCache) return configCache.config;
    }
    if (!stored && env.CONFIG_JSON) {
      try {
        stored = JSON.parse(env.CONFIG_JSON);
      } catch {
        log.error('CONFIG_JSON is not valid JSON; ignoring it');
      }
    }
    const { config } = normalizeConfig(stored || defaultConfig());
    configCache = { config, at: now() };
    return config;
  }

  async function getState() {
    try {
      return (await store.get('state')) || {};
    } catch {
      return {};
    }
  }
  async function patchState(fn) {
    try {
      const state = await getState();
      await store.set('state', fn(state) || state);
    } catch (err) {
      log.error('state write failed:', err.message);
    }
  }

  /** null when allowed, otherwise the Response to send. */
  function requireAdmin(request) {
    const password = env.ADMIN_PASSWORD;
    if (!password) {
      if (hosted) return json({ error: 'Set the ADMIN_PASSWORD environment variable to use the admin page on a hosted deployment.' }, 403);
      return null; // local development: open
    }
    const header = request.headers.get('authorization') || '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    return given && safeEqual(given, password) ? null : json({ error: 'Wrong or missing admin password.' }, 401);
  }

  function requireDevice(request, url) {
    if (!env.KINDLE_TOKEN) return null;
    const given = url.searchParams.get('token') || request.headers.get('access-token') || '';
    return given && safeEqual(given, env.KINDLE_TOKEN) ? null : text('bad token\n', 401);
  }

  async function forecastFor(config, { demo, at } = {}) {
    const t = at ?? now();
    const raw = await loadRaw(config, { now: t, demo });
    return buildForecast(config, raw, t);
  }

  /** Query-string overrides shared by every image endpoint. */
  function renderOpts(url, request) {
    const q = url.searchParams;
    const h = request.headers;
    const pick = (v, list) => (list.includes(v) ? v : undefined);
    return {
      width: intParam(q.get('w') ?? h.get('png-width'), 200, 3000),
      height: intParam(q.get('h') ?? h.get('png-height'), 200, 3000),
      pixel: intParam(q.get('px'), 1, 8),
      rotate: [0, 180].includes(Number(q.get('rotate'))) && q.get('rotate') !== null ? Number(q.get('rotate')) : undefined,
      theme: pick(q.get('theme'), THEMES),
      mode: pick(q.get('mode'), MODES),
      layout: pick(q.get('layout'), LAYOUTS),
      battery: intParam(q.get('batt') ?? h.get('percent-charged') ?? h.get('x-kindle-battery'), 0, 100),
    };
  }
  const demoOf = (url) => (url.searchParams.get('demo') in SCENARIOS ? url.searchParams.get('demo') : null);
  const atOf = (url) => {
    const v = url.searchParams.get('at');
    if (!v) return undefined;
    const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    return Number.isFinite(t) ? t : undefined;
  };

  /** Record that a Kindle checked in, and deliver any alarm pushes that are due. */
  async function heartbeat(config, forecast, alarm, opts, request, isDevice) {
    const due = hasChannels(config) && !forecast.demo ? dueNotifications(config, alarm, forecast.now, (await getState()).sent) : [];
    const delivered = [];
    for (const note of due) {
      const results = await sendNotification(config, note, fetchImpl);
      if (results.some((r) => r.ok)) delivered.push(note.key);
      else log.error('notification failed', note.key, JSON.stringify(results));
    }
    if (!isDevice && !delivered.length) return;
    await patchState((state) => {
      if (isDevice)
        state.device = {
          seenAt: forecast.now,
          battery: opts.battery ?? state.device?.battery ?? null,
          width: opts.width ?? null,
          height: opts.height ?? null,
          agent: (request.headers.get('user-agent') || '').slice(0, 80),
        };
      if (delivered.length) {
        state.sent = pruneSent(state.sent, forecast.now);
        for (const key of delivered) state.sent[key] = forecast.now;
        state.lastNotification = { at: forecast.now, keys: delivered };
      }
      return state;
    });
  }

  async function image(request, url, { configOverride } = {}) {
    const config = configOverride || (await getConfig());
    const opts = renderOpts(url, request);
    const demo = demoOf(url);
    const isDevice = opts.battery !== undefined || url.searchParams.has('kindle');
    let out;
    const headers = { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' };
    try {
      const forecast = await forecastFor(config, { demo, at: demo || configOverride ? atOf(url) : undefined });
      const alarm = evaluateAlarm(config, forecast);
      out = renderFrame(config, forecast, { ...opts, alarm });
      const plan = buildPlan(config, alarm, forecast.now);
      headers['X-Refresh-Seconds'] = String(plan.refreshSeconds);
      headers['X-Frontlight'] = String(plan.frontlight);
      headers['X-Alarm'] = String(plan.alarm);
      // understood by the kindle-dash-pw3 client (ALLOW_SERVER_SCHEDULE=true): refresh on this
      // schedule and never swap the frame for its "sleeping" picture overnight
      headers['X-Dash-Schedule'] = cronSchedule(config);
      headers['X-Dash-Sleep-After'] = '86400';
      if (forecast.errors.length) headers['X-Data-Warnings'] = forecast.errors.join(' | ').replace(/[^\x20-\x7e]/g, '?').slice(0, 300);
      if (!configOverride) await heartbeat(config, forecast, alarm, opts, request, isDevice);
    } catch (err) {
      log.error('render failed:', err);
      out = renderMessage(config, 'NO SIGNAL', [String(err.message || err), 'Showing this until the next refresh works.'], { ...opts, now: now() });
      headers['X-Error'] = String(err.message || err).replace(/[^\x20-\x7e]/g, '?').slice(0, 200);
      headers['X-Refresh-Seconds'] = '600';
    }
    return new Response(out.png, { status: 200, headers });
  }

  function summary(config, forecast, alarm) {
    return {
      generatedAt: new Date(forecast.now).toISOString(),
      timezone: forecast.tz,
      demo: forecast.demo,
      stale: forecast.stale,
      warnings: forecast.errors,
      alerts: forecast.alerts,
      featured: forecast.featuredId,
      alarm,
      spots: forecast.spots.map((s) => {
        const f = focusFor(s, forecast);
        return {
          id: s.id,
          name: s.name,
          focus: f && { label: f.label, rating: RATINGS[f.level].label, level: f.level, surfFt: +f.surfFt.toFixed(1), range: f.range },
          verdict: s.verdict,
          waterC: s.waterC,
          airC: s.airC,
          tide: { nowFt: s.tide.nowFt, trend: s.tide.trend, source: s.tide.source, next: s.tide.next },
          buoy: s.buoy,
          days: s.days.map((d) => ({
            day: d.dayKey,
            name: d.name,
            am: d.am && { rating: RATINGS[d.am.level].label, range: d.am.range },
            pm: d.pm && { rating: RATINGS[d.pm.level].label, range: d.pm.range },
            best: d.best && { window: d.best.label, rating: RATINGS[d.best.level].label },
            sunrise: d.sunrise,
            sunset: d.sunset,
          })),
          hours: s.hours
            .filter((h) => h.ts >= forecast.now - 3600e3 && h.ts < forecast.now + 48 * 3600e3)
            .map((h) => ({ t: new Date(h.ts).toISOString(), surfFt: +h.surfFt.toFixed(1), rating: RATINGS[h.level].key, score: +h.score.toFixed(2), wind: h.windKind, windMs: h.windMs, windDir: h.windDir, tideFt: h.tideFt, day: h.isDay })),
        };
      }),
    };
  }

  const origin = (request, url) => {
    if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/+$/, '');
    const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
    return `${proto}://${host}`;
  };

  async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    try {
      if (method === 'GET' || method === 'HEAD') {
        switch (path) {
          case '/':
            return new Response(null, { status: 302, headers: { Location: '/admin/' } });
          case '/api/health':
            return json({ ok: true, store: store.kind, persistent: store.persistent, time: new Date(now()).toISOString() });
          case '/kindle.png':
          case '/api/kindle.png': {
            const denied = requireDevice(request, url);
            return denied || image(request, url);
          }
          case '/api/plan': {
            const denied = requireDevice(request, url);
            if (denied) return denied;
            const config = await getConfig();
            try {
              const forecast = await forecastFor(config, { demo: demoOf(url) });
              return text(planText(buildPlan(config, evaluateAlarm(config, forecast), forecast.now)));
            } catch (err) {
              return text(planText({ refreshSeconds: 600, frontlight: -1, alarm: 0 }), 200, { 'X-Error': String(err.message).replace(/[^\x20-\x7e]/g, '?').slice(0, 200) });
            }
          }
          case '/api/display': {
            // TRMNL "bring your own server" contract, so the proven trmnl-kindle and
            // trmnl-koreader clients work against this server unmodified.
            const denied = requireDevice(request, url);
            if (denied) return denied;
            const config = await getConfig();
            const opts = renderOpts(url, request);
            let refresh = 900;
            try {
              const forecast = await forecastFor(config, {});
              refresh = buildPlan(config, evaluateAlarm(config, forecast), forecast.now).refreshSeconds;
            } catch (err) {
              log.error('display plan failed:', err.message);
            }
            const q = new URLSearchParams({ kindle: '1' });
            if (opts.width && opts.height) {
              q.set('w', opts.width);
              q.set('h', opts.height);
            }
            if (opts.battery !== undefined) q.set('batt', opts.battery);
            if (env.KINDLE_TOKEN) q.set('token', env.KINDLE_TOKEN);
            const stamp = Math.floor(now() / 60e3);
            return json({
              status: 0,
              image_url: `${origin(request, url)}/kindle.png?${q}&v=${stamp}`,
              filename: `dawn-patrol-${stamp}`,
              refresh_rate: refresh,
              update_firmware: false,
              firmware_url: null,
              reset_firmware: false,
              special_function: 'sleep',
            });
          }
          case '/api/setup':
            return json({ status: 200, api_key: env.KINDLE_TOKEN || 'dawn-patrol', friendly_id: 'DAWNPT', image_url: `${origin(request, url)}/kindle.png`, message: 'Dawn Patrol is ready.' });
          case '/api/forecast': {
            const config = await getConfig();
            const forecast = await forecastFor(config, { demo: demoOf(url) });
            return json(summary(config, forecast, evaluateAlarm(config, forecast)));
          }
          case '/api/cron': {
            if (env.CRON_SECRET) {
              const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '') || url.searchParams.get('secret') || '';
              if (!given || !safeEqual(given, env.CRON_SECRET)) return json({ error: 'unauthorized' }, 401);
            }
            const config = await getConfig();
            const forecast = await forecastFor(config, {});
            const alarm = evaluateAlarm(config, forecast);
            await heartbeat(config, forecast, alarm, {}, request, false);
            return json({ ok: true, alarm: { today: alarm.today?.window ?? null, tomorrow: alarm.tomorrow?.window ?? null, active: alarm.active } });
          }
          case '/api/config': {
            const denied = requireAdmin(request);
            if (denied) return denied;
            const config = await getConfig();
            const state = await getState();
            return json({
              config,
              state: { device: state.device || null, lastNotification: state.lastNotification || null },
              store: { kind: store.kind, persistent: store.persistent },
              meta: {
                devices: DEVICES,
                themes: THEME_INFO,
                layouts: LAYOUTS,
                modes: MODES,
                presets: SPOT_PRESETS,
                ratings: RATINGS,
                riderLevels: Object.fromEntries(Object.entries(RIDER_LEVELS).map(([k, v]) => [k, v.label])),
                scenarios: Object.fromEntries(Object.entries(SCENARIOS).map(([k, v]) => [k, v.label])),
                kindleToken: !!env.KINDLE_TOKEN,
                origin: origin(request, url),
              },
            });
          }
          case '/frame':
            return new Response(FRAME_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
          default:
        }
      }

      if (method === 'POST' && path === '/api/log') return new Response(null, { status: 204 });

      if (method === 'PUT' && path === '/api/config') {
        const denied = requireAdmin(request);
        if (denied) return denied;
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object') return json({ error: 'Send the config as a JSON object.' }, 400);
        const { config, errors } = normalizeConfig(body);
        await store.set('config', config);
        configCache = { config, at: now() };
        return json({ config, errors, saved: true, persistent: store.persistent });
      }

      if (method === 'POST' && path === '/api/preview.png') {
        // render an unsaved config so the admin page can show changes before they are saved
        const denied = requireAdmin(request);
        if (denied) return denied;
        const body = await request.json().catch(() => null);
        const { config } = normalizeConfig(body && typeof body === 'object' ? body : await getConfig());
        return image(request, url, { configOverride: config });
      }

      if (method === 'POST' && path === '/api/notify/test') {
        const denied = requireAdmin(request);
        if (denied) return denied;
        const body = await request.json().catch(() => null);
        const { config } = normalizeConfig(body && typeof body === 'object' ? body : await getConfig());
        if (!hasChannels(config)) return json({ error: 'Add an ntfy topic or a webhook URL first.' }, 400);
        const results = await sendNotification(config, { title: 'Dawn Patrol test', message: 'If you can read this, surf alarms will reach you.', priority: 3, tags: 'ocean,white_check_mark' }, fetchImpl);
        return json({ results });
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      log.error('request failed:', err);
      return json({ error: String(err.message || err) }, 500);
    }
  }

  return { handle, getConfig };
}

// No-jailbreak fallback and phone preview: a page that just shows the frame and reloads it.
const FRAME_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dawn Patrol</title>
<style>html,body{margin:0;height:100%;background:#fff}img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:pixelated}</style>
</head><body><img id="f" alt="surf forecast">
<script>
var f=document.getElementById('f');
function load(){var w=Math.round(screen.width*(window.devicePixelRatio||1)),h=Math.round(screen.height*(window.devicePixelRatio||1));
var q=location.search?location.search+'&':'?';f.src='/kindle.png'+q+'t='+Date.now();}
load();setInterval(load,15*60*1000);
</script></body></html>`;
