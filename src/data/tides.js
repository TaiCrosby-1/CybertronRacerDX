// NOAA CO-OPS tide predictions (https://api.tidesandcurrents.noaa.gov/api/prod/).
// We ask for high/low predictions only (works for every station, harmonic or subordinate)
// and rebuild the curve between them with the standard half-cosine interpolation.
import { getJSON } from './http.js';

const ymd = (ts) => new Date(ts).toISOString().slice(0, 10).replace(/-/g, '');

/** @returns [{ ts, ft, type: 'H' | 'L' }] sorted by time, heights in feet above MLLW */
export async function fetchTideExtremes(station, fromTs, hours = 24 * 9) {
  const url =
    'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter' +
    `?begin_date=${ymd(fromTs)}&range=${hours}&station=${station}` +
    '&product=predictions&datum=MLLW&time_zone=gmt&interval=hilo&units=english&format=json&application=dawn-patrol';
  const json = await getJSON(url);
  if (!json.predictions) throw new Error(`NOAA tides ${station}: ${json.error?.message || 'no predictions'}`);
  return json.predictions.map((p) => ({
    ts: Date.parse(p.t.replace(' ', 'T') + ':00Z'),
    ft: Number(p.v),
    type: p.type,
  }));
}

/** Tide height (ft) at ts from a sorted list of extremes, or null outside their span. */
export function tideAt(extremes, ts) {
  if (!extremes || extremes.length < 2) return null;
  for (let i = 1; i < extremes.length; i++) {
    const a = extremes[i - 1];
    const b = extremes[i];
    if (ts >= a.ts && ts <= b.ts) {
      const f = (1 - Math.cos((Math.PI * (ts - a.ts)) / (b.ts - a.ts))) / 2;
      return a.ft + (b.ft - a.ft) * f;
    }
  }
  return null;
}

/** Derive hi/lo extremes from an hourly sea-level series (fallback when NOAA is unreachable). */
export function extremesFromSeries(points) {
  const out = [];
  for (let i = 1; i + 1 < points.length; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    if (c.ft >= p.ft && c.ft > n.ft) out.push({ ts: c.ts, ft: c.ft, type: 'H' });
    else if (c.ft <= p.ft && c.ft < n.ft) out.push({ ts: c.ts, ft: c.ft, type: 'L' });
  }
  return out;
}
