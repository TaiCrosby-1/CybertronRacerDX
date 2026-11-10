import { SPOT_PRESETS, DEFAULT_SPOT_IDS } from './spots.js';
import { DEVICES } from './devices.js';
import { RATING_LEVEL, RIDER_LEVELS } from '../surf/model.js';
import { clamp } from '../util.js';

export const THEMES = ['mac', 'gameboy', 'arcade', 'outrun'];
export const LAYOUTS = ['hero', 'grid', 'glance'];
export const MODES = ['auto', 'light', 'dark'];

export function defaultConfig() {
  return {
    version: 1,
    title: 'DAWN PATROL',
    timezone: 'America/Los_Angeles',
    units: { height: 'ft', wind: 'mph', temp: 'F' },
    riderLevel: 'intermediate',
    spots: DEFAULT_SPOT_IDS.map((id) => structuredClone(SPOT_PRESETS.find((s) => s.id === id))),
    // which spot gets the big hero panel: 'first' (top of the list) or 'best' (best rated right now)
    featured: 'first',
    display: {
      device: 'pw5',
      width: DEVICES.pw5.width,
      height: DEVICES.pw5.height,
      pixel: DEVICES.pw5.pixel,
      rotate: 0,
      layout: 'hero',
      theme: 'mac',
      mode: 'auto', // auto = dark between sunset and sunrise
      dayStartHour: 5,
      dayEndHour: 20,
      forecastDays: 4,
      showAlerts: true,
      frontlight: -1, // -1 = leave the Kindle frontlight alone, 0..24 = force a level
    },
    refresh: {
      intervalMin: 30,
      quietEnabled: true, // sleep through the night to save battery and e-ink flashes
      quietFromHour: 21,
      quietToHour: 5,
    },
    alarm: {
      enabled: true,
      minLevel: 'FAIR_TO_GOOD',
      spots: [], // empty = every spot
      fromHour: 5,
      toHour: 10,
      days: [0, 1, 2, 3, 4, 5, 6],
      minHours: 2,
      takeover: true, // big GO SURF banner on the frame
      frontlightEnabled: false, // light the Kindle up when the alarm is live
      frontlightLevel: 14,
      notify: {
        ntfyServer: 'https://ntfy.sh',
        ntfyTopic: '',
        webhookUrl: '',
        eveningBefore: true,
        eveningHour: 19,
        morningOf: true,
        morningHour: 5,
      },
    },
  };
}

const num = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : dflt;
};
const int = (v, lo, hi, dflt) => Math.round(num(v, lo, hi, dflt));
const str = (v, max, dflt = '') => (typeof v === 'string' ? v.slice(0, max) : dflt);
const bool = (v, dflt) => (typeof v === 'boolean' ? v : dflt);
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);

function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function normalizeSpot(input, errors, index) {
  if (!input || typeof input !== 'object') return null;
  const lat = Number(input.lat);
  const lon = Number(input.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    errors.push(`spot ${index + 1}: latitude/longitude are required`);
    return null;
  }
  const name = str(input.name, 24, '').trim().toUpperCase() || `SPOT ${index + 1}`;
  let window = Array.isArray(input.window)
    ? input.window
        .map((p) => [Number(p?.[0]), Number(p?.[1])])
        .filter(([d, f]) => Number.isFinite(d) && Number.isFinite(f))
        .map(([d, f]) => [clamp(d, 0, 360), clamp(f, 0, 1.5)])
        .sort((a, b) => a[0] - b[0])
        .slice(0, 24)
    : [];
  if (!window.length) window = null;
  const tb = Array.isArray(input.tideBest) ? [num(input.tideBest[0], -3, 12, 1), num(input.tideBest[1], -3, 12, 4.5)] : [1, 4.5];
  if (tb[0] > tb[1]) tb.reverse();
  return {
    id: slug(input.id || name) || `spot-${index + 1}`,
    name,
    lat: Math.round(lat * 1e4) / 1e4,
    lon: Math.round(lon * 1e4) / 1e4,
    facing: int(input.facing, 0, 359, 250),
    gain: Math.round(num(input.gain, 0.2, 3, 1) * 100) / 100,
    tideBest: tb,
    window,
    tideStation: /^\d{7}$/.test(String(input.tideStation || '')) ? String(input.tideStation) : '',
    buoy: /^[0-9A-Za-z]{5}$/.test(String(input.buoy || '')) ? String(input.buoy).toUpperCase() : '',
  };
}

function validTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function safeUrl(v, errors, label) {
  const s = str(v, 400, '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
    return u.toString();
  } catch {
    errors.push(`${label}: not a valid http(s) URL`);
    return '';
  }
}

/** Merge untrusted input over defaults; always returns a complete, safe config. */
export function normalizeConfig(input) {
  const d = defaultConfig();
  const errors = [];
  const c = input && typeof input === 'object' ? input : {};
  const out = d;

  out.title = (str(c.title, 20, d.title).trim() || d.title).toUpperCase();
  out.timezone = validTimezone(c.timezone) ? c.timezone : d.timezone;
  if (c.timezone && out.timezone !== c.timezone) errors.push('timezone: unknown IANA timezone');
  out.units = {
    height: oneOf(c.units?.height, ['ft', 'm'], 'ft'),
    wind: oneOf(c.units?.wind, ['mph', 'kts', 'kph'], 'mph'),
    temp: oneOf(c.units?.temp, ['F', 'C'], 'F'),
  };
  out.riderLevel = oneOf(c.riderLevel, Object.keys(RIDER_LEVELS), d.riderLevel);

  if (Array.isArray(c.spots)) {
    const seen = new Set();
    const spots = [];
    c.spots.slice(0, 8).forEach((s, i) => {
      const n = normalizeSpot(s, errors, i);
      if (!n) return;
      while (seen.has(n.id)) n.id += '-2';
      seen.add(n.id);
      spots.push(n);
    });
    if (spots.length) out.spots = spots;
    else errors.push('spots: at least one valid spot is required (kept the defaults)');
  }
  out.featured = oneOf(c.featured, ['first', 'best'], d.featured);

  const cd = c.display || {};
  const dev = DEVICES[cd.device];
  out.display = {
    device: dev ? cd.device : cd.device === 'custom' ? 'custom' : d.display.device,
    width: int(cd.width, 200, 3000, dev?.width ?? d.display.width),
    height: int(cd.height, 200, 3000, dev?.height ?? d.display.height),
    pixel: int(cd.pixel, 1, 8, dev?.pixel ?? d.display.pixel),
    rotate: oneOf(Number(cd.rotate), [0, 180], 0),
    layout: oneOf(cd.layout, LAYOUTS, d.display.layout),
    theme: oneOf(cd.theme, THEMES, d.display.theme),
    mode: oneOf(cd.mode, MODES, d.display.mode),
    dayStartHour: int(cd.dayStartHour, 3, 9, d.display.dayStartHour),
    dayEndHour: int(cd.dayEndHour, 16, 22, d.display.dayEndHour),
    forecastDays: int(cd.forecastDays, 2, 5, d.display.forecastDays),
    showAlerts: bool(cd.showAlerts, d.display.showAlerts),
    frontlight: int(cd.frontlight, -1, 24, d.display.frontlight),
  };
  if (dev && cd.device !== 'custom') {
    // a named device always wins over stale width/height
    out.display.width = dev.width;
    out.display.height = dev.height;
  }

  const cr = c.refresh || {};
  out.refresh = {
    intervalMin: int(cr.intervalMin, 5, 240, d.refresh.intervalMin),
    quietEnabled: bool(cr.quietEnabled, d.refresh.quietEnabled),
    quietFromHour: int(cr.quietFromHour, 0, 23, d.refresh.quietFromHour),
    quietToHour: int(cr.quietToHour, 0, 23, d.refresh.quietToHour),
  };

  const ca = c.alarm || {};
  const cn = ca.notify || {};
  const spotIds = new Set(out.spots.map((s) => s.id));
  out.alarm = {
    enabled: bool(ca.enabled, d.alarm.enabled),
    minLevel: oneOf(ca.minLevel, Object.keys(RATING_LEVEL).filter((k) => k !== 'FLAT'), d.alarm.minLevel),
    spots: Array.isArray(ca.spots) ? ca.spots.filter((id) => spotIds.has(id)) : [],
    fromHour: int(ca.fromHour, 0, 23, d.alarm.fromHour),
    toHour: int(ca.toHour, 1, 24, d.alarm.toHour),
    days: Array.isArray(ca.days) ? [...new Set(ca.days.map(Number).filter((n) => n >= 0 && n <= 6))].sort() : d.alarm.days,
    minHours: int(ca.minHours, 1, 6, d.alarm.minHours),
    takeover: bool(ca.takeover, d.alarm.takeover),
    frontlightEnabled: bool(ca.frontlightEnabled, d.alarm.frontlightEnabled),
    frontlightLevel: int(ca.frontlightLevel, 1, 24, d.alarm.frontlightLevel),
    notify: {
      ntfyServer: safeUrl(cn.ntfyServer, errors, 'ntfy server') || d.alarm.notify.ntfyServer,
      ntfyTopic: str(cn.ntfyTopic, 64, '').replace(/[^A-Za-z0-9_-]/g, ''),
      webhookUrl: safeUrl(cn.webhookUrl, errors, 'webhook URL'),
      eveningBefore: bool(cn.eveningBefore, d.alarm.notify.eveningBefore),
      eveningHour: int(cn.eveningHour, 12, 23, d.alarm.notify.eveningHour),
      morningOf: bool(cn.morningOf, d.alarm.notify.morningOf),
      morningHour: int(cn.morningHour, 0, 12, d.alarm.notify.morningHour),
    },
  };
  if (out.alarm.toHour <= out.alarm.fromHour) {
    errors.push('alarm: window end must be after its start (reset to defaults)');
    out.alarm.fromHour = d.alarm.fromHour;
    out.alarm.toHour = d.alarm.toHour;
  }
  return { config: out, errors };
}
