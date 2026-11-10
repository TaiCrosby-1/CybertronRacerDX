import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config/defaults.js';
import { demoRaw, SCENARIOS } from '../src/data/demo.js';
import { buildForecast } from '../src/surf/forecast.js';
import { focusFor } from '../src/surf/focus.js';
import { evaluateAlarm, dueNotifications, pruneSent } from '../src/surf/alarm.js';
import { buildPlan, planText, cronSchedule } from '../src/surf/plan.js';
import { tideAt, extremesFromSeries } from '../src/data/tides.js';
import { RATING_LEVEL } from '../src/surf/model.js';

const { config } = normalizeConfig({});
// 2026-11-14 is in Pacific Standard Time (UTC-8)
const at = (hour, min = 0) => Date.UTC(2026, 10, 14, hour + 8, min);
const forecast = (scenario, now, cfg = config) => buildForecast(cfg, demoRaw(cfg, now, scenario), now);

test('every demo scenario builds a full forecast for every spot', () => {
  for (const name of Object.keys(SCENARIOS)) {
    const f = forecast(name, at(9));
    assert.equal(f.spots.length, config.spots.length, name);
    for (const s of f.spots) {
      assert.ok(s.current, `${name}/${s.id} has a current hour`);
      assert.ok(s.days.length >= 5, `${name}/${s.id} has an outlook`);
      assert.ok(s.days[0].hours.some((h) => h.isDay));
      assert.ok(Number.isFinite(s.tide.nowFt));
    }
  }
});

test('epic morning: the alarm fires and the verdict says go', () => {
  const f = forecast('epic', at(7, 10));
  const alarm = evaluateAlarm(config, f);
  assert.ok(alarm.today, 'today qualifies');
  assert.equal(alarm.active, true);
  assert.equal(alarm.now, true);
  assert.ok(alarm.today.level >= RATING_LEVEL.FAIR_TO_GOOD);
  assert.equal(f.spots[0].verdict.kind, 'go');
});

test('flat day: no alarm, verdict says sleep in', () => {
  const f = forecast('flat', at(7, 10));
  const alarm = evaluateAlarm(config, f);
  assert.equal(alarm.today, null);
  assert.equal(alarm.active, false);
  assert.equal(f.spots[0].verdict.text, 'SLEEP IN');
  assert.equal(f.spots[0].current.level, 0);
});

test('the alarm respects its window, days and the off switch', () => {
  const f = forecast('epic', at(7, 10));
  const { config: off } = normalizeConfig({ alarm: { enabled: false } });
  assert.equal(evaluateAlarm(off, f).active, false);
  const { config: wrongDay } = normalizeConfig({ alarm: { days: [1, 2, 3] } }); // the 14th is a Saturday
  assert.equal(evaluateAlarm(wrongDay, f).today, null);
  const afternoon = forecast('epic', at(15));
  assert.equal(evaluateAlarm(config, afternoon).active, false, 'window has passed');
});

test('after dark the frame is about tomorrow morning', () => {
  const f = forecast('good', at(20, 30));
  assert.equal(f.isNight, true);
  const focus = focusFor(f.spots[0], f);
  assert.equal(focus.label, 'TOMORROW AM');
  assert.equal(focus.day, f.spots[0].days[1]);
  const day = focusFor(forecast('good', at(10)).spots[0], forecast('good', at(10)));
  assert.equal(day.label, 'NOW');
  const early = forecast('good', at(4, 30));
  assert.equal(focusFor(early.spots[0], early).label, 'THIS MORNING');
});

test('notifications: evening heads-up and morning wake-up, each sent once', () => {
  const evening = forecast('epic', at(19, 30));
  const alarmEve = evaluateAlarm(config, evening);
  const due = dueNotifications(config, alarmEve, evening.now, {});
  assert.equal(due.length, 1);
  assert.match(due[0].key, /^eve:2026-11-15$/);
  assert.equal(dueNotifications(config, alarmEve, evening.now, { [due[0].key]: 1 }).length, 0);

  const morning = forecast('epic', at(5, 40));
  const alarmMorn = evaluateAlarm(config, morning);
  const due2 = dueNotifications(config, alarmMorn, morning.now, {});
  assert.deepEqual(due2.map((d) => d.key), ['morn:2026-11-14']);
  assert.match(due2[0].message, /EL PORTO/);

  const sent = pruneSent({ 'eve:2026-11-01': 1, 'morn:2026-11-14': 1 }, morning.now);
  assert.deepEqual(Object.keys(sent), ['morn:2026-11-14']);
});

test('refresh plan: on the interval by day, one long sleep at night', () => {
  const f = forecast('fair', at(10, 10));
  const alarm = evaluateAlarm(config, f);
  const day = buildPlan(config, alarm, at(10, 10));
  assert.equal(day.refreshSeconds, 20 * 60 + 45);
  const night = buildPlan(config, alarm, at(22, 0));
  assert.equal(night.reason, 'quiet');
  assert.equal(night.refreshSeconds, 7 * 3600 + 45);
  assert.equal(planText(day), `REFRESH_SECONDS=${20 * 60 + 45}\nFRONTLIGHT=-1\nALARM=0\n`);
  assert.equal(cronSchedule(config), '*/30 5-20 * * *');
});

test('refresh plan lights the Kindle only when asked and the alarm is live', () => {
  const { config: lit } = normalizeConfig({ alarm: { frontlightEnabled: true, frontlightLevel: 18 } });
  const f = forecast('epic', at(6, 30), lit);
  assert.equal(buildPlan(lit, evaluateAlarm(lit, f), f.now).frontlight, 18);
  const flat = forecast('flat', at(6, 30), lit);
  assert.equal(buildPlan(lit, evaluateAlarm(lit, flat), flat.now).frontlight, -1);
});

test('tide curve interpolates between highs and lows', () => {
  const ext = [
    { ts: 0, ft: 1, type: 'L' },
    { ts: 6 * 3600e3, ft: 5, type: 'H' },
    { ts: 12 * 3600e3, ft: 0, type: 'L' },
  ];
  assert.equal(tideAt(ext, 0), 1);
  assert.ok(Math.abs(tideAt(ext, 3 * 3600e3) - 3) < 1e-9);
  assert.equal(tideAt(ext, 13 * 3600e3), null);
  const series = Array.from({ length: 49 }, (_, i) => ({ ts: i * 1800e3, ft: Math.sin(i / 4) }));
  const found = extremesFromSeries(series);
  assert.ok(found.length >= 3);
  assert.ok(found.every((e, i) => i === 0 || e.type !== found[i - 1].type), 'highs and lows alternate');
});
