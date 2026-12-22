// The surf model: turns offshore swell + wind + tide into "how big is it at the beach"
// and "is it any good". This is an open, tunable heuristic in the spirit of a surf
// report rating. It is NOT Surfline's algorithm, and it does not replace eyes on the water.
import { angleDiff, clamp, interp, lerp, M_TO_FT, MS_TO_KTS } from '../util.js';

export const RATINGS = [
  { key: 'FLAT', label: 'FLAT', short: 'FLAT' },
  { key: 'VERY_POOR', label: 'VERY POOR', short: 'V.POOR' },
  { key: 'POOR', label: 'POOR', short: 'POOR' },
  { key: 'POOR_TO_FAIR', label: 'POOR TO FAIR', short: 'POOR+' },
  { key: 'FAIR', label: 'FAIR', short: 'FAIR' },
  { key: 'FAIR_TO_GOOD', label: 'FAIR TO GOOD', short: 'FAIR+' },
  { key: 'GOOD', label: 'GOOD', short: 'GOOD' },
  { key: 'EPIC', label: 'EPIC', short: 'EPIC' },
].map((r, level) => ({ ...r, level }));

export const RATING_LEVEL = Object.fromEntries(RATINGS.map((r) => [r.key, r.level]));

// score (0..1) -> level. Level 0 (FLAT) is decided by size alone.
const SCORE_STEPS = [0.2, 0.35, 0.5, 0.66, 0.8, 0.93]; // upper bounds of levels 1..6

export function levelFromScore(score) {
  for (let i = 0; i < SCORE_STEPS.length; i++) if (score < SCORE_STEPS[i]) return i + 1;
  return 7;
}

const G = 9.81;
// Global calibration from Komar-Gaughan breaker height to the "surf height" a surf
// report would quote (reports quote typical set faces, and nearshore losses are real).
export const SURF_CALIBRATION = 0.6;

/** Komar & Gaughan (1973) breaker height from deep-water height (m) and period (s). */
export function breakerHeightM(h0, period) {
  if (!(h0 > 0) || !(period > 0)) return 0;
  return 0.39 * G ** 0.2 * (period * h0 * h0) ** 0.4;
}

/** How open a spot is to swell from `dir` (degrees, coming-from). 0..~1.1 */
export function exposure(spot, dir) {
  const w = spot.window;
  if (!w || !w.length || dir === null || dir === undefined) return 1;
  const d = ((dir % 360) + 360) % 360;
  // window is [[deg, factor], ...] sorted by deg; treat as circular with zero outside.
  const pts = [[w[0][0] - 25, 0], ...w, [w[w.length - 1][0] + 25, 0]];
  for (const shift of [0, 360, -360]) {
    const x = d + shift;
    if (x >= pts[0][0] && x <= pts[pts.length - 1][0]) return interp(pts, x);
  }
  return 0;
}

/**
 * Surf height (metres) at the beach from wave partitions.
 * partitions: [{ h (m), period (s), dir (deg from) }]
 */
export function surfHeightM(spot, partitions) {
  let energy = 0;
  let best = null;
  for (const p of partitions) {
    if (!p || !(p.h > 0.05) || !(p.period > 0)) continue;
    const hb = breakerHeightM(p.h, p.period) * exposure(spot, p.dir);
    energy += hb * hb;
    if (!best || hb > best.hb) best = { ...p, hb };
  }
  const h = Math.sqrt(energy) * SURF_CALIBRATION * (spot.gain ?? 1);
  return { h, dominant: best };
}

/** Surf-report style range, e.g. 3.4ft -> { lo: 3, hi: 4 } */
export function heightRange(ft) {
  if (ft < 0.9) return { lo: 0, hi: ft < 0.5 ? 0 : 1 };
  if (ft < 5) {
    const lo = Math.max(1, Math.round(ft - 0.5));
    return { lo, hi: lo + 1 };
  }
  const lo = Math.round(ft * 0.87);
  const hi = Math.max(lo + 1, Math.round(ft * 1.15));
  return { lo, hi };
}

export function rangeLabel(r, unit = 'FT') {
  if (r.hi === 0) return 'FLAT';
  return `${r.lo}-${r.hi}${unit}`;
}

const BODY = [
  [1, 'ANKLE'],
  [2, 'KNEE'],
  [3, 'WAIST'],
  [4, 'CHEST'],
  [5, 'HEAD'],
  [7, 'OVERHEAD'],
  [9, 'WELL OVERHEAD'],
  [Infinity, 'DOUBLE OVERHEAD'],
];
const bodyAt = (ft) => BODY.find(([max]) => ft <= max)[1];
/** "WAIST-CHEST HIGH" */
export function bodyLabel(r) {
  if (r.hi === 0) return 'LAKE MODE';
  const a = bodyAt(r.lo);
  const b = bodyAt(r.hi);
  if (r.lo === 0) return `${b} HIGH`;
  if (r.hi >= 8) return b;
  return a === b ? `${a} HIGH` : `${a}-${b}`;
}

// ---- wind ------------------------------------------------------------------

/**
 * @param speedMs wind speed m/s
 * @param fromDeg direction the wind blows FROM
 * @param facing  compass direction the beach faces (looking out to sea)
 */
export function windEffect(speedMs, fromDeg, facing) {
  const kts = (speedMs || 0) * MS_TO_KTS;
  const rel = angleDiff(fromDeg ?? facing, facing); // 0 = dead onshore, 180 = dead offshore
  const onshoreness = Math.cos((rel * Math.PI) / 180); // 1 onshore .. -1 offshore
  let kind;
  if (kts < 3.5) kind = 'GLASSY';
  else if (rel >= 135) kind = 'OFFSHORE';
  else if (rel >= 100) kind = 'CROSS-OFF';
  else if (rel >= 70) kind = 'CROSS';
  else if (rel >= 45) kind = 'CROSS-ON';
  else kind = 'ONSHORE';

  const qOff = 1 - 0.45 * clamp((kts - 14) / 14);
  const qCross = 1 - 0.75 * clamp((kts - 4) / 14);
  const qOn = 1 - 0.92 * clamp((kts - 3) / 11);
  let quality =
    onshoreness < 0 ? lerp(qCross, qOff, clamp(-onshoreness / 0.7)) : lerp(qCross, qOn, clamp(onshoreness / 0.7));
  if (kts < 3.5) quality = 1;
  return { kts, rel, kind, quality };
}

// ---- tide ------------------------------------------------------------------

/** 1 inside the spot's preferred tide band, easing to 0.7 two feet outside it. */
export function tideFactor(spot, tideFt) {
  if (tideFt === null || tideFt === undefined || !spot.tideBest) return 1;
  const [lo, hi] = spot.tideBest;
  const out = tideFt < lo ? lo - tideFt : tideFt > hi ? tideFt - hi : 0;
  return 1 - 0.3 * clamp(out / 2);
}

// ---- size & period ---------------------------------------------------------

// How much fun each size is, by who is surfing. [ft, 0..1]
export const RIDER_LEVELS = {
  grom: {
    label: 'Grom / beginner',
    curve: [[0.6, 0], [1, 0.2], [1.5, 0.5], [2, 0.8], [2.5, 0.95], [3, 1], [4, 1], [5, 0.7], [6.5, 0.35], [8, 0.1]],
    tooBigFt: 5,
  },
  intermediate: {
    label: 'Intermediate',
    curve: [[0.6, 0], [1, 0.1], [2, 0.45], [3, 0.7], [4, 0.88], [5, 1], [7, 1], [9, 0.75], [12, 0.45]],
    tooBigFt: 8,
  },
  advanced: {
    label: 'Advanced',
    curve: [[0.6, 0], [1, 0.06], [2, 0.3], [3, 0.55], [4, 0.78], [5, 0.92], [6, 1], [10, 1], [15, 0.8]],
    tooBigFt: 14,
  },
};

const PERIOD_CURVE = [[4, 0.1], [6, 0.3], [8, 0.55], [10, 0.75], [12, 0.9], [14, 1], [18, 1], [22, 0.9]];

/**
 * Rate one hour at one spot.
 * input: { partitions, windMs, windDir, tideFt }
 */
export function rateHour(spot, input, riderLevel = 'intermediate') {
  const rider = RIDER_LEVELS[riderLevel] || RIDER_LEVELS.intermediate;
  const { h, dominant } = surfHeightM(spot, input.partitions);
  const ft = h * M_TO_FT;
  const range = heightRange(ft);
  // Gusts tear a wave apart, not just the average wind, so judge shape on an effective speed
  // that leans toward the gusts. A gale (sustained 18, gusting 40) must not read as fair.
  const effMs = Math.max(input.windMs || 0, (input.gustMs || 0) * 0.62);
  const wind = windEffect(effMs, input.windDir, spot.facing);
  const tide = tideFactor(spot, input.tideFt);
  const period = dominant ? interp(PERIOD_CURVE, dominant.period) : 0;
  const size = interp(rider.curve, ft);
  const shape = wind.quality * (0.5 + 0.5 * period) * tide;
  const score = clamp(size * (0.2 + 0.8 * shape));
  const level = range.hi === 0 || ft < 0.9 ? 0 : levelFromScore(score);
  return {
    surfFt: ft,
    range,
    score: level === 0 ? 0 : score,
    level,
    wind,
    dominant,
    factors: { size, period, wind: wind.quality, tide },
    tooBig: ft >= rider.tooBigFt,
  };
}
