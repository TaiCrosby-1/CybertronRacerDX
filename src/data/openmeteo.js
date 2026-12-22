// Open-Meteo: free, key-less forecast API (https://open-meteo.com).
// Marine API = wave models (NOAA GFS-Wave, ECMWF WAM, ...); Forecast API = wind, air, sky.
// Everything is requested in SI units with true unix timestamps.
import { getJSON } from './http.js';

const MARINE_VARS = [
  'wave_height', 'wave_direction', 'wave_period',
  'wind_wave_height', 'wind_wave_direction', 'wind_wave_period',
  'swell_wave_height', 'swell_wave_direction', 'swell_wave_period',
  'secondary_swell_wave_height', 'secondary_swell_wave_direction', 'secondary_swell_wave_period',
  'sea_surface_temperature', 'sea_level_height_msl',
];
const WEATHER_VARS = [
  'temperature_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'weather_code', 'cloud_cover', 'precipitation_probability', 'uv_index',
];

const asList = (x) => (Array.isArray(x) ? x : [x]);

/**
 * @param spots [{ lat, lon }]
 * @returns per-spot { hours: Map<ts, {...}>, sun: [{ sunrise, sunset }] } in the same order
 */
export async function fetchOpenMeteo(spots, timezone, { days = 7 } = {}) {
  const lat = spots.map((s) => s.lat).join(',');
  const lon = spots.map((s) => s.lon).join(',');
  const common = `latitude=${lat}&longitude=${lon}&forecast_days=${days}&past_days=1&timeformat=unixtime&timezone=${encodeURIComponent(timezone)}`;
  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?${common}&hourly=${MARINE_VARS.join(',')}&cell_selection=sea`;
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?${common}&hourly=${WEATHER_VARS.join(',')}&daily=sunrise,sunset&wind_speed_unit=ms`;
  const [marine, weather] = await Promise.all([getJSON(marineUrl), getJSON(weatherUrl)]);
  const m = asList(marine);
  const w = asList(weather);
  if (m.length !== spots.length || w.length !== spots.length) throw new Error('open-meteo: unexpected response shape');

  return spots.map((_, i) => {
    const hours = new Map();
    const mh = m[i].hourly;
    const wh = w[i].hourly;
    mh.time.forEach((t, k) => {
      hours.set(t * 1000, {
        ts: t * 1000,
        waveH: mh.wave_height[k],
        waveDir: mh.wave_direction[k],
        wavePeriod: mh.wave_period[k],
        windWaveH: mh.wind_wave_height[k],
        windWaveDir: mh.wind_wave_direction[k],
        windWavePeriod: mh.wind_wave_period[k],
        swellH: mh.swell_wave_height[k],
        swellDir: mh.swell_wave_direction[k],
        swellPeriod: mh.swell_wave_period[k],
        swell2H: mh.secondary_swell_wave_height[k],
        swell2Dir: mh.secondary_swell_wave_direction[k],
        swell2Period: mh.secondary_swell_wave_period[k],
        sstC: mh.sea_surface_temperature[k],
        seaLevelM: mh.sea_level_height_msl[k],
      });
    });
    wh.time.forEach((t, k) => {
      const h = hours.get(t * 1000);
      if (!h) return;
      h.airC = wh.temperature_2m[k];
      h.windMs = wh.wind_speed_10m[k];
      h.windDir = wh.wind_direction_10m[k];
      h.gustMs = wh.wind_gusts_10m[k];
      h.code = wh.weather_code[k];
      h.cloud = wh.cloud_cover[k];
      h.precipProb = wh.precipitation_probability[k];
      h.uv = wh.uv_index[k];
    });
    const d = w[i].daily;
    const sun = d.sunrise.map((sr, k) => ({ sunrise: sr * 1000, sunset: d.sunset[k] * 1000 }));
    return { hours: [...hours.values()].sort((a, b) => a.ts - b.ts), sun, grid: { lat: m[i].latitude, lon: m[i].longitude } };
  });
}
