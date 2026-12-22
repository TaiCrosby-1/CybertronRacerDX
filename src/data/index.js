// Gather everything the frame needs for the configured spots.
// Wave/wind data is essential; tides, buoys and alerts degrade gracefully.
import { cached } from './cache.js';
import { fetchOpenMeteo } from './openmeteo.js';
import { fetchTideExtremes, extremesFromSeries } from './tides.js';
import { fetchBuoy } from './ndbc.js';
import { fetchAlerts } from './alerts.js';
import { demoRaw } from './demo.js';
import { M_TO_FT, DAY } from '../util.js';

const MIN = 60e3;
// Mean sea level sits roughly this far above MLLW on the SoCal coast. Only used when
// NOAA tide predictions are unavailable and we fall back to the model's sea level.
const MSL_ABOVE_MLLW_FT = 2.8;

const settle = async (promise) => {
  try {
    return { ok: await promise };
  } catch (err) {
    return { err };
  }
};

export async function loadRaw(config, { now = Date.now(), demo = null } = {}) {
  if (demo) return demoRaw(config, now, demo);

  const spots = config.spots;
  const errors = [];
  let stale = false;

  const omKey = `om:${config.timezone}:${spots.map((s) => `${s.lat},${s.lon}`).join(';')}`;
  const om = await cached(omKey, 30 * MIN, () => fetchOpenMeteo(spots, config.timezone), { now });
  if (om.stale) {
    stale = true;
    errors.push(`forecast: using data from ${new Date(om.fetchedAt).toISOString()} (${om.error?.message})`);
  }

  const stations = [...new Set(spots.map((s) => s.tideStation).filter(Boolean))];
  const buoys = [...new Set(spots.map((s) => s.buoy).filter(Boolean))];
  const dayBucket = Math.floor(now / DAY);
  const [tideResults, buoyResults, alertResult] = await Promise.all([
    Promise.all(stations.map((st) => settle(cached(`tide:${st}:${dayBucket}`, 6 * 60 * MIN, () => fetchTideExtremes(st, now - DAY), { now, staleMs: 36 * 3600e3 })))),
    Promise.all(buoys.map((b) => settle(cached(`buoy:${b}`, 20 * MIN, () => fetchBuoy(b), { now, staleMs: 3 * 3600e3 })))),
    settle(cached(`alerts:${spots[0].lat.toFixed(1)},${spots[0].lon.toFixed(1)}`, 15 * MIN, () => fetchAlerts(spots[0].lat, spots[0].lon), { now, staleMs: 2 * 3600e3 })),
  ]);

  const tideBy = new Map();
  stations.forEach((st, i) => {
    if (tideResults[i].ok) tideBy.set(st, tideResults[i].ok.value);
    else errors.push(`tides ${st}: ${tideResults[i].err.message}`);
  });
  const buoyBy = new Map();
  buoys.forEach((b, i) => {
    if (buoyResults[i].ok) buoyBy.set(b, buoyResults[i].ok.value);
    else errors.push(`buoy ${b}: ${buoyResults[i].err.message}`);
  });
  if (alertResult.err) errors.push(`alerts: ${alertResult.err.message}`);

  return {
    spots: spots.map((spot, i) => {
      const { hours, sun, grid } = om.value[i];
      let tides = tideBy.get(spot.tideStation) || null;
      let tideSource = tides ? 'noaa' : null;
      if (!tides) {
        const series = hours.filter((h) => h.seaLevelM !== null && h.seaLevelM !== undefined).map((h) => ({ ts: h.ts, ft: h.seaLevelM * M_TO_FT + MSL_ABOVE_MLLW_FT }));
        if (series.length > 6) {
          tides = extremesFromSeries(series);
          tideSource = 'model';
        }
      }
      return { spot, hours, sun, grid, tides, tideSource, buoy: buoyBy.get(spot.buoy) || null };
    }),
    alerts: alertResult.ok ? alertResult.ok.value : [],
    errors,
    stale,
    fetchedAt: om.fetchedAt,
    demo: null,
  };
}
