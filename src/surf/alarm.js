// "Dawn patrol" alarm: is there a stretch worth getting out of bed for?
import { RATINGS, RATING_LEVEL, rangeLabel, heightRange } from './model.js';
import { tzParts, windowLabel, HOUR, DAY } from '../util.js';

function findHit(config, spot, day) {
  if (!day) return null;
  const a = config.alarm;
  if (!a.days.includes(day.dow)) return null;
  const min = RATING_LEVEL[a.minLevel];
  const ok = day.hours.filter((h) => h.h >= a.fromHour && h.h < a.toHour && h.isDay && h.level >= min && !h.tooBig);
  // longest contiguous run
  let best = [];
  let run = [];
  for (const h of ok) {
    if (run.length && h.ts - run[run.length - 1].ts === HOUR) run.push(h);
    else run = [h];
    if (run.length > best.length) best = run;
  }
  if (best.length < a.minHours) return null;
  const level = Math.max(...best.map((h) => h.level));
  const ft = best.reduce((s, h) => s + h.surfFt, 0) / best.length;
  const h0 = best[0].h;
  const h1 = best[best.length - 1].h + 1;
  return {
    spotId: spot.id,
    spotName: spot.name,
    dayKey: day.dayKey,
    dow: day.dow,
    h0,
    h1,
    startTs: best[0].ts,
    endTs: best[best.length - 1].ts + HOUR,
    level,
    rating: RATINGS[level].label,
    range: heightRange(ft),
    window: windowLabel(h0, h1),
    score: best.reduce((s, h) => s + h.score, 0) / best.length,
  };
}

/**
 * @returns {{ today, tomorrow, active, now, hit }}
 *   today/tomorrow: best qualifying hit across spots (or null)
 *   active: today's hit hasn't finished yet -> show the banner
 *   now:    we are inside the window right now -> GO NOW
 */
export function evaluateAlarm(config, forecast, now = forecast.now) {
  const none = { today: null, tomorrow: null, active: false, now: false, hit: null };
  if (!config.alarm.enabled) return none;
  const eligible = forecast.spots.filter((s) => !config.alarm.spots.length || config.alarm.spots.includes(s.id));
  const pick = (idx) =>
    eligible
      .map((s) => findHit(config, s, s.days[idx]))
      .filter(Boolean)
      .sort((a, b) => b.level - a.level || b.score - a.score)[0] || null;
  const today = pick(0);
  const tomorrow = pick(1);
  const active = !!today && now < today.endTs;
  return { today, tomorrow, active, now: active && now >= today.startTs, hit: active ? today : null };
}

const describe = (hit, units) => `${hit.spotName}: ${hit.rating}, ${rangeLabel(hit.range, units?.height === 'm' ? 'FT' : 'FT').toLowerCase()} ${hit.window}`;

/**
 * Decide which push notifications are due. `sent` is a map of keys already delivered.
 * @returns [{ key, title, message, priority, tags }]
 */
export function dueNotifications(config, alarm, now, sent = {}) {
  const n = config.alarm.notify;
  const out = [];
  if (!config.alarm.enabled) return out;
  const hour = tzParts(now, config.timezone).h;
  if (n.eveningBefore && alarm.tomorrow && hour >= n.eveningHour) {
    const key = `eve:${alarm.tomorrow.dayKey}`;
    if (!sent[key])
      out.push({ key, title: 'Dawn patrol tomorrow', message: `Set the alarm. ${describe(alarm.tomorrow, config.units)}`, priority: 3, tags: 'ocean,alarm_clock' });
  }
  if (n.morningOf && alarm.today && alarm.active && hour >= n.morningHour) {
    const key = `morn:${alarm.today.dayKey}`;
    if (!sent[key])
      out.push({ key, title: alarm.now ? 'GO SURF! It is on right now' : 'Dawn patrol is ON', message: describe(alarm.today, config.units), priority: 5, tags: 'surfer,call_me_hand' });
  }
  return out;
}

/** Drop sent-keys older than a few days so the state blob stays tiny. */
export function pruneSent(sent, now) {
  const cutoff = new Date(now - 4 * DAY).toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(sent || {}).filter(([k]) => k.split(':')[1] >= cutoff));
}
