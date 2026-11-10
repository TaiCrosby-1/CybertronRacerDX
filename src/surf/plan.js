// What the Kindle should do after drawing this frame: how long to sleep and whether to
// light up. The Kindle asks; the server decides, so schedules are edited in the admin
// page instead of over SSH.
import { tzParts } from '../util.js';

const inQuiet = (h, from, to) => (from === to ? false : from < to ? h >= from && h < to : h >= from || h < to);

export function buildPlan(config, alarm, now) {
  const r = config.refresh;
  const p = tzParts(now, config.timezone);
  const secIntoHour = Math.floor((now % 3600e3) / 1000) % 60;
  const minutes = p.h * 60 + p.min;
  let seconds;
  let reason = 'interval';
  if (r.quietEnabled && inQuiet(p.h, r.quietFromHour, r.quietToHour)) {
    const until = ((r.quietToHour * 60 - minutes + 1440) % 1440) || 1440;
    seconds = until * 60 - secIntoHour;
    reason = 'quiet';
  } else {
    // land just after a clean boundary (:00, :30, ...) so the data behind the frame is fresh
    const next = (Math.floor(minutes / r.intervalMin) + 1) * r.intervalMin;
    seconds = (next - minutes) * 60 - secIntoHour;
  }
  seconds = Math.max(120, Math.min(12 * 3600, seconds + 45));

  let frontlight = config.display.frontlight;
  const a = config.alarm;
  const live = alarm.active && alarm.today && now >= alarm.today.startTs - 45 * 60e3;
  if (a.enabled && a.frontlightEnabled && live) frontlight = a.frontlightLevel;

  return { refreshSeconds: seconds, frontlight, alarm: live ? 1 : 0, reason };
}

/** Shell-safe text for the Kindle: digits only on the right-hand side. */
export function planText(plan) {
  return `REFRESH_SECONDS=${plan.refreshSeconds | 0}\nFRONTLIGHT=${plan.frontlight | 0}\nALARM=${plan.alarm ? 1 : 0}\n`;
}

/**
 * The same schedule as a cron expression, for the kindle-dash-pw3 client, which accepts a
 * server-set schedule in the X-Dash-Schedule response header.
 */
export function cronSchedule(config) {
  const r = config.refresh;
  let hours = '*';
  if (r.quietEnabled && r.quietFromHour !== r.quietToHour) {
    const last = (r.quietFromHour + 23) % 24;
    const span = (a, b) => (a === b ? `${a}` : `${a}-${b}`);
    hours = r.quietToHour <= last ? span(r.quietToHour, last) : `${span(0, last)},${span(r.quietToHour, 23)}`;
  }
  const every = [5, 10, 15, 20, 30].includes(r.intervalMin) ? r.intervalMin : r.intervalMin < 60 ? 30 : 60;
  if (every < 60) return `*/${every} ${hours} * * *`;
  const step = Math.max(1, Math.round(r.intervalMin / 60));
  const stepped = step > 1 ? hours.split(',').map((h) => `${h === '*' ? '*' : h}/${step}`).join(',') : hours;
  return `0 ${stepped} * * *`;
}
