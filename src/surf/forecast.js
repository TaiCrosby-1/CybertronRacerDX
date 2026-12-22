// Build the view model the renderer, the alarm and the JSON API all share.
import { rateHour, heightRange, levelFromScore, RATINGS, RATING_LEVEL } from './model.js';
import { tideAt } from '../data/tides.js';
import { angleDiff, tzParts, hourLabel, windowLabel, DOW_NAMES, HOUR, M_TO_FT } from '../util.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function partitionsOf(h) {
  const near = (dir) => isNum(h.waveDir) && isNum(dir) && angleDiff(h.waveDir, dir) < 35;
  const period = (p, dir) => (near(dir) && isNum(h.wavePeriod) ? Math.max(p || 0, h.wavePeriod) : p);
  const parts = [];
  if (isNum(h.swellH)) {
    parts.push({ h: h.swellH, period: period(h.swellPeriod, h.swellDir), dir: h.swellDir, kind: 'swell' });
    if (isNum(h.swell2H)) parts.push({ h: h.swell2H, period: period(h.swell2Period, h.swell2Dir), dir: h.swell2Dir, kind: 'swell2' });
    if (isNum(h.windWaveH)) parts.push({ h: h.windWaveH, period: h.windWavePeriod, dir: h.windWaveDir, kind: 'windwave' });
  } else if (isNum(h.waveH)) {
    parts.push({ h: h.waveH, period: h.wavePeriod, dir: h.waveDir, kind: 'total' });
  }
  return parts;
}

function blockSummary(hours) {
  if (!hours.length) return null;
  const meanFt = hours.reduce((a, h) => a + h.surfFt, 0) / hours.length;
  const meanScore = hours.reduce((a, h) => a + h.score, 0) / hours.length;
  const range = heightRange(meanFt);
  const level = range.hi === 0 || meanFt < 0.9 ? 0 : levelFromScore(meanScore);
  return { level, score: meanScore, range, surfFt: meanFt };
}

/** Best contiguous stretch of a day's daylight hours. */
function bestWindow(hours) {
  if (!hours.length) return null;
  let peak = hours[0];
  for (const h of hours) if (h.score > peak.score) peak = h;
  if (peak.level < 3) return null; // nothing worth circling on the calendar
  const floor = Math.max(peak.score - 0.07, 0.01);
  let i0 = hours.indexOf(peak);
  let i1 = i0;
  while (i0 > 0 && hours[i0 - 1].score >= floor && hours[i0].ts - hours[i0 - 1].ts === HOUR) i0--;
  while (i1 + 1 < hours.length && hours[i1 + 1].score >= floor && hours[i1 + 1].ts - hours[i1].ts === HOUR) i1++;
  const slice = hours.slice(i0, i1 + 1);
  const sum = blockSummary(slice);
  return { h0: hours[i0].h, h1: hours[i1].h + 1, startTs: hours[i0].ts, endTs: hours[i1].ts + HOUR, level: peak.level, range: sum.range, label: windowLabel(hours[i0].h, hours[i1].h + 1) };
}

function mostCommon(values) {
  const counts = new Map();
  let best = values[0];
  for (const v of values) {
    counts.set(v, (counts.get(v) || 0) + 1);
    if (counts.get(v) > counts.get(best)) best = v;
  }
  return best;
}

function buildSpot(config, raw, now) {
  const tz = config.timezone;
  const { spot } = raw;
  const today = tzParts(now, tz).dayKey;

  const hours = [];
  for (const h of raw.hours) {
    const parts = partitionsOf(h);
    if (!parts.length) continue;
    const p = tzParts(h.ts, tz);
    const sun = raw.sun.find((s) => tzParts(s.sunrise, tz).dayKey === p.dayKey);
    // an hour counts as surfable daylight if its midpoint falls between first light and last light
    const mid = h.ts + HOUR / 2;
    const isDay = sun ? mid >= sun.sunrise - 45 * 60e3 && mid <= sun.sunset + 30 * 60e3 : p.h >= 6 && p.h < 19;
    let tideFt = tideAt(raw.tides, h.ts + HOUR / 2);
    if (tideFt === null && isNum(h.seaLevelM)) tideFt = h.seaLevelM * M_TO_FT + 2.8;
    const rated = rateHour(spot, { partitions: parts, windMs: h.windMs, gustMs: h.gustMs, windDir: h.windDir, tideFt }, config.riderLevel);
    hours.push({
      ts: h.ts,
      h: p.h,
      dayKey: p.dayKey,
      dow: p.dow,
      isDay,
      surfFt: rated.surfFt,
      range: rated.range,
      level: rated.level,
      score: rated.score,
      tooBig: rated.tooBig,
      factors: rated.factors,
      swell: rated.dominant ? { hM: rated.dominant.h, period: rated.dominant.period, dir: rated.dominant.dir, kind: rated.dominant.kind } : null,
      windMs: h.windMs ?? 0,
      gustMs: h.gustMs ?? h.windMs ?? 0,
      windDir: h.windDir ?? 0,
      windKind: rated.wind.kind,
      tideFt,
      airC: h.airC ?? null,
      waterC: h.sstC ?? null,
      code: h.code ?? 0,
      cloud: h.cloud ?? 0,
      precipProb: h.precipProb ?? 0,
    });
  }

  const dayKeys = [...new Set(hours.map((h) => h.dayKey))].filter((k) => k >= today);
  const days = dayKeys.map((dayKey) => {
    const all = hours.filter((h) => h.dayKey === dayKey);
    const light = all.filter((h) => h.isDay);
    const sun = raw.sun.find((s) => tzParts(s.sunrise, tz).dayKey === dayKey) || null;
    const temps = all.map((h) => h.airC).filter(isNum);
    return {
      dayKey,
      dow: all[0].dow,
      name: dayKey === today ? 'TODAY' : DOW_NAMES[all[0].dow],
      complete: all.length >= 20,
      hours: all,
      am: blockSummary(light.filter((h) => h.h < 12)),
      pm: blockSummary(light.filter((h) => h.h >= 12)),
      overall: blockSummary(light),
      best: bestWindow(light),
      sunrise: sun?.sunrise ?? null,
      sunset: sun?.sunset ?? null,
      tempHiC: temps.length ? Math.max(...temps) : null,
      tempLoC: temps.length ? Math.min(...temps) : null,
      code: light.length ? mostCommon(light.map((h) => h.code)) : 0,
    };
  });

  const current = hours.find((h) => now >= h.ts && now < h.ts + HOUR) || hours.reduce((a, b) => (Math.abs(b.ts - now) < Math.abs(a.ts - now) ? b : a), hours[0]) || null;

  const tideNow = tideAt(raw.tides, now);
  const tideSoon = tideAt(raw.tides, now + 20 * 60e3);
  const tide = {
    source: raw.tideSource,
    nowFt: tideNow ?? current?.tideFt ?? null,
    trend: tideNow !== null && tideSoon !== null ? (tideSoon > tideNow ? 'RISING' : 'FALLING') : null,
    next: (raw.tides || []).filter((t) => t.ts > now).slice(0, 4),
    extremes: raw.tides || [],
  };

  return {
    id: spot.id,
    name: spot.name,
    facing: spot.facing,
    hours,
    days,
    today: days[0] || null,
    current,
    tide,
    buoy: raw.buoy,
    waterC: isNum(raw.buoy?.waterC) && now - raw.buoy.ts < 6 * HOUR ? raw.buoy.waterC : current?.waterC ?? null,
    airC: current?.airC ?? null,
  };
}

/** One-line "should I get up" verdict for a spot. */
function verdictFor(spot, now, goLevel) {
  const cur = spot.current;
  const today = spot.today;
  if (!cur || !today) return { kind: 'unknown', text: 'NO DATA' };
  if (cur.isDay && cur.level >= goLevel) return { kind: 'go', text: 'GO NOW!' };
  const later = today.hours.filter((h) => h.isDay && h.ts > now && h.level >= goLevel);
  if (later.length) return { kind: 'later', text: `GO AT ${hourLabel(later[0].h, true)}` };
  for (const day of spot.days.slice(1)) {
    const hit = day.hours.filter((h) => h.isDay && h.level >= goLevel);
    if (hit.length) {
      const when = day === spot.days[1] ? 'TOMORROW' : day.name;
      const at = `${when} ${hourLabel(hit[0].h, true)}`;
      return { kind: day === spot.days[1] ? 'tomorrow' : 'soon', text: `${at}: ${RATINGS[Math.max(...hit.map((h) => h.level))].label}`, short: at };
    }
  }
  const lvl = cur.isDay ? cur.level : today.overall?.level ?? cur.level;
  if (cur.isDay && cur.tooBig) return { kind: 'meh', text: 'TOO BIG TODAY' };
  if (cur.isDay && cur.level >= 1 && cur.factors.size > 0.6 && cur.factors.wind < 0.45) return { kind: 'meh', text: 'BLOWN OUT' };
  if (lvl === 0) return { kind: 'flat', text: 'SLEEP IN' };
  if (lvl <= 2) return { kind: 'meh', text: 'SLEEP IN' };
  return { kind: 'meh', text: 'WORTH A LOOK' };
}

export function buildForecast(config, raw, now = Date.now()) {
  const tz = config.timezone;
  const goLevel = RATING_LEVEL[config.alarm.minLevel] ?? 5;
  const spots = raw.spots.map((r) => buildSpot(config, r, now)).filter((s) => s.hours.length);
  for (const s of spots) s.verdict = verdictFor(s, now, goLevel);

  let featured = spots[0];
  if (config.featured === 'best' && spots.length) {
    const value = (s) => (s.current?.isDay ? s.current.score : (s.today?.best ? s.today.overall?.score : 0) ?? 0);
    featured = spots.reduce((a, b) => (value(b) > value(a) + 0.02 ? b : a), spots[0]);
  }

  const p = tzParts(now, tz);
  const sunToday = featured?.today;
  const isNight = sunToday?.sunrise && sunToday?.sunset ? now < sunToday.sunrise - 20 * 60e3 || now > sunToday.sunset + 20 * 60e3 : p.h < 6 || p.h >= 19;

  return {
    now,
    tz,
    local: p,
    isNight,
    spots,
    featuredId: featured?.id ?? null,
    alerts: (raw.alerts || []).filter((a) => !a.ends || a.ends > now),
    stale: !!raw.stale,
    errors: raw.errors || [],
    fetchedAt: raw.fetchedAt,
    demo: raw.demo || null,
  };
}
