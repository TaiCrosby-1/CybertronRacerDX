// Small shared helpers: math, compass, units, and timezone-aware time parts.

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Piecewise-linear interpolation through sorted [[x, y], ...] points, clamped at the ends. */
export function interp(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
}

/** Smallest absolute difference between two compass bearings, 0..180. */
export function angleDiff(a, b) {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d;
}

const COMPASS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export function compass(deg, points = 16) {
  if (deg === null || deg === undefined || Number.isNaN(deg)) return '';
  const step = 360 / points;
  const idx = Math.round((((deg % 360) + 360) % 360) / step) % points;
  return COMPASS16[idx * (16 / points)];
}

export const M_TO_FT = 3.28084;
export const MS_TO_MPH = 2.23694;
export const MS_TO_KTS = 1.94384;
export const MS_TO_KPH = 3.6;
export const cToF = (c) => (c * 9) / 5 + 32;

// ---- time ------------------------------------------------------------------

const fmtCache = new Map();
function partsFormatter(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export const DOW_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Wall-clock parts of a unix-ms timestamp in an IANA timezone. */
export function tzParts(ts, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(ts))) out[p.type] = p.value;
  const y = +out.year;
  const m = +out.month;
  const d = +out.day;
  return {
    y,
    m,
    d,
    h: +out.hour % 24,
    min: +out.minute,
    dow: DOW[out.weekday],
    dayKey: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  };
}

/** "6A", "12P", "3P" */
export function hourLabel(h, long = false) {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${h < 12 ? (long ? 'AM' : 'A') : long ? 'PM' : 'P'}`;
}

/** "6:05AM" */
export function clockLabel(ts, tz, suffix = true) {
  const p = tzParts(ts, tz);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${h12}:${String(p.min).padStart(2, '0')}${suffix ? (p.h < 12 ? 'AM' : 'PM') : ''}`;
}

/** "6-9AM", "11AM-2PM" for a window [startHour, endHourExclusive) */
export function windowLabel(h0, h1) {
  const ampm = (h) => (h % 24 < 12 ? 'AM' : 'PM');
  const h12 = (h) => (h % 12 === 0 ? 12 : h % 12);
  if (ampm(h0) === ampm(h1)) return `${h12(h0)}-${h12(h1)}${ampm(h1)}`;
  return `${h12(h0)}${ampm(h0)}-${h12(h1)}${ampm(h1)}`;
}

export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
