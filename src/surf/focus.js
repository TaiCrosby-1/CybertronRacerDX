// What should the frame be "about" right now?
// In daylight: the current hour. Before first light: this morning. After dark: tomorrow morning.
// (Nobody glancing at a bedside frame at 9pm cares what the surf is doing in the dark.)
const MIN = 60e3;

function morningOf(day, label) {
  const light = day.hours.filter((h) => h.isDay);
  const am = light.filter((h) => h.h < 12);
  const rep = (day.best && day.best.h0 < 12 ? day.hours.find((h) => h.ts === day.best.startTs) : am[0]) || light[0] || day.hours[0];
  const sum = day.am || day.overall;
  return { label, when: 'future', day, hour: rep, level: sum?.level ?? rep.level, range: sum?.range ?? rep.range, surfFt: sum?.surfFt ?? rep.surfFt };
}

export function focusFor(spot, forecast) {
  const { now } = forecast;
  const today = spot.today;
  const cur = spot.current;
  if (!today || !cur) return null;
  if (today.sunrise && now < today.sunrise - 45 * MIN) return morningOf(today, 'THIS MORNING');
  if (today.sunset && now > today.sunset + 30 * MIN && spot.days[1]?.hours.some((h) => h.isDay)) return morningOf(spot.days[1], 'TOMORROW AM');
  return { label: 'NOW', when: 'now', day: today, hour: cur, level: cur.level, range: cur.range, surfFt: cur.surfFt };
}
