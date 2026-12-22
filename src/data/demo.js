// Synthetic conditions for previews, screenshots and tests: no network needed.
// Shapes match what the live providers return.
import { tzParts, HOUR, DAY } from '../util.js';
import { extremesFromSeries } from './tides.js';

// [swell height m, period s, direction] per day offset, plus a wind personality.
export const SCENARIOS = {
  epic: { label: 'Epic: solid long-period west swell, offshore mornings', swell: () => [1.55, 15, 276], wind: 'classic', sky: 0 },
  good: { label: 'Good: fun-size swell, clean mornings', swell: () => [1.15, 13, 272], wind: 'classic', sky: 1 },
  fair: { label: 'Fair: small but rideable', swell: () => [0.8, 11, 268], wind: 'classic', sky: 2 },
  poor: { label: 'Poor: short-period windswell, onshore all day', swell: () => [0.75, 7, 285], wind: 'onshore', sky: 3 },
  flat: { label: 'Flat: lake mode', swell: () => [0.12, 8, 270], south: 0.04, wind: 'classic', sky: 0 },
  stormy: { label: 'Stormy: big, blown out, raining', swell: () => [2.6, 9, 290], wind: 'gale', sky: 63 },
  building: {
    label: 'Building: small today, pumping in two days',
    swell: (d) => [[0.45, 0.6, 1.0, 1.5, 1.6, 1.2, 0.9, 0.7, 0.6][Math.max(0, Math.min(8, Math.round(d + 1)))], 10 + Math.min(6, Math.max(0, d + 1) * 2), 275],
    wind: 'classic',
    sky: 1,
  },
};

function windAt(kind, localHour) {
  if (kind === 'onshore') return { ms: 4 + 2.5 * Math.sin(((localHour - 8) / 24) * 2 * Math.PI), dir: 262 };
  if (kind === 'gale') return { ms: 10 + 2 * Math.sin((localHour / 24) * 2 * Math.PI), dir: 255 };
  // classic SoCal: light offshore at dawn, glassy mid-morning, afternoon sea breeze
  if (localHour < 9) return { ms: 2.6 - localHour * 0.12, dir: 70 };
  if (localHour < 11) return { ms: 1.2, dir: 130 };
  if (localHour < 19) return { ms: 1.5 + 4.2 * Math.sin(((localHour - 10.5) / 8.5) * Math.PI), dir: 258 };
  return { ms: 1.6, dir: 40 };
}

const tideM = (ts) =>
  0.85 + 0.52 * Math.cos((2 * Math.PI * ts) / (12.4206 * HOUR) + 1.1) + 0.36 * Math.cos((2 * Math.PI * ts) / (23.9345 * HOUR) + 0.4);

export function demoRaw(config, now, scenarioName = 'good') {
  const sc = SCENARIOS[scenarioName] || SCENARIOS.good;
  const tz = config.timezone;
  const p = tzParts(now, tz);
  const startOfHour = now - (now % HOUR);
  const midnight = startOfHour - p.h * HOUR;
  const t0 = midnight - DAY;

  const sun = [];
  for (let d = 0; d < 9; d++) sun.push({ sunrise: t0 + d * DAY + 6.35 * HOUR, sunset: t0 + d * DAY + 16.9 * HOUR });

  const series = [];
  for (let ts = t0; ts < t0 + 9 * DAY; ts += HOUR / 6) series.push({ ts, ft: tideM(ts) * 3.28084 });
  const tides = extremesFromSeries(series);

  const spots = config.spots.map((spot, si) => {
    const hours = [];
    for (let ts = t0; ts < t0 + 9 * DAY; ts += HOUR) {
      const dayOffset = (ts - midnight) / DAY;
      const lh = (((ts - midnight) / HOUR) % 24 + 24) % 24;
      const [h, per, dir] = sc.swell(Math.floor(dayOffset));
      const pulse = 1 + 0.06 * Math.sin(ts / (7 * HOUR) + si);
      const w = windAt(sc.wind, lh);
      const windWave = Math.max(0, (w.ms - 3) * 0.09);
      hours.push({
        ts,
        waveH: Math.hypot(h * pulse, windWave),
        waveDir: dir,
        wavePeriod: per,
        swellH: h * pulse,
        swellDir: dir,
        swellPeriod: per,
        swell2H: sc.south ?? 0.3, // a little background south swell
        swell2Dir: 195,
        swell2Period: 14,
        windWaveH: windWave,
        windWaveDir: w.dir,
        windWavePeriod: 4,
        sstC: 17.4,
        seaLevelM: tideM(ts) - 0.85,
        airC: 15.5 + 5 * Math.sin(((lh - 9) / 24) * 2 * Math.PI) - (sc.wind === 'gale' ? 3 : 0),
        windMs: w.ms,
        windDir: w.dir,
        gustMs: w.ms * 1.4,
        code: sc.sky,
        cloud: sc.sky >= 3 ? 90 : sc.sky * 25,
        precipProb: sc.sky >= 50 ? 80 : 0,
        uv: Math.max(0, 6 * Math.sin(((lh - 6) / 11) * Math.PI)),
      });
    }
    const last = hours.find((h) => h.ts === startOfHour) || hours[0];
    return {
      spot,
      hours,
      sun,
      tides,
      tideSource: 'demo',
      buoy: spot.buoy
        ? { id: spot.buoy, ts: now - 20 * 60e3, waveM: last.waveH, dominantPeriod: last.swellPeriod, meanDir: last.swellDir, waterC: 17.6, swellM: last.swellH, swellPeriod: last.swellPeriod, swellDir: last.swellDir }
        : null,
    };
  });

  const alerts = scenarioName === 'stormy' ? [{ event: 'HIGH SURF ADVISORY', severity: 2, ends: now + 20 * HOUR, headline: '' }] : [];
  return { spots, alerts, errors: [], stale: false, fetchedAt: now, demo: scenarioName };
}
