// "Glance" layout: readable from across the room. One spot, one verdict, huge type.
import { RATINGS, RATING_LEVEL, bodyLabel } from '../../surf/model.js';
import { focusFor } from '../../surf/focus.js';
import { drawScene } from '../scene.js';
import { drawHeader, drawMiniBars, drawChip, drawFooter, drawMeter, displayHours } from '../widgets.js';
import { drawAlarmStrip, sunFraction, drawStats } from './hero.js';
import { hourLabel } from '../../util.js';

export function layoutGlance(c, ctx) {
  const { theme, forecast, config, fmt, alarm } = ctx;
  const { fg, bg } = theme;
  const W = c.w;
  const H = c.h;
  const m = 4;
  const goLevel = RATING_LEVEL[config.alarm.minLevel];
  const spots = forecast.spots;
  const feat = spots.find((s) => s.id === forecast.featuredId) || spots[0];
  const focus = focusFor(feat, forecast);
  const others = spots.filter((s) => s !== feat).slice(0, 4);

  drawHeader(c, ctx, 13);
  let y = 13;
  y += drawAlarmStrip(c, ctx, y, 12);
  y += 3;
  const footH = 12;
  const othersH = others.length ? others.length * 14 + 4 : 0;
  const barsBlock = 52;
  const statsH = 22;
  const fixed = 20 + 44 + 60 + 24 + statsH + barsBlock + othersH + footH + 22;
  const sceneH = Math.max(50, H - y - fixed);

  // name + focus
  const ns = c.fitScale(feat.name, W - 2 * m - 80, { font: 'b', max: 2 });
  c.text(feat.name, m, y, { font: 'b', scale: ns, paint: fg });
  const chipW = c.textWidth(focus.label, { font: 'b' }) + 7;
  drawChip(c, ctx, W - m - chipW, y + 1, focus.label, focus.when === 'now', { font: 'b', pad: 3 });
  y += 20;

  // scene, full width
  const go = feat.verdict.kind === 'go' || (alarm.now && alarm.today?.spotId === feat.id);
  c.frame(m, y, W - 2 * m, sceneH, fg);
  drawScene(
    c,
    { x: m + 1, y: y + 1, w: W - 2 * m - 2, h: sceneH - 2 },
    { surfFt: focus.surfFt, level: focus.level, isNight: forecast.isNight && focus.when === 'now', sunFrac: focus.when === 'now' ? sunFraction(forecast, focus.day) : 0.12, cloud: focus.hour.cloud, code: focus.hour.code, windKind: focus.hour.windKind, go },
    theme,
  );
  y += sceneH + 4;

  // rating: the biggest word on the frame
  const label = RATINGS[focus.level].label;
  c.rect(m, y, W - 2 * m, 44, fg);
  const ls = c.fitScale(label, W - 2 * m - 12, { font: 'b', max: 4 });
  c.text(label, W / 2, y + Math.round((44 - 8 * ls) / 2), { font: 'b', scale: ls, paint: bg, align: 'center' });
  y += 48;

  // height
  const num = fmt.range(focus.range);
  const unit = focus.range.hi === 0 ? '' : fmt.heightUnit;
  const sc = c.fitScale(num, W - 2 * m - (unit ? 60 : 0), { font: 'b', max: 6 });
  const numW = c.textWidth(num, { font: 'b', scale: sc });
  const total = numW + (unit ? 8 + c.textWidth(unit, { font: 'b', scale: 3 }) : 0);
  const nx = Math.round((W - total) / 2);
  c.text(num, nx, y, { font: 'b', scale: sc, paint: fg, shadow: { dx: 3, dy: 3, paint: theme.shade(6) } });
  if (unit) c.text(unit, nx + numW + 8, y + 8 * sc - 24, { font: 'b', scale: 3, paint: fg });
  y += 8 * sc + 6;
  const sub = focus.range.hi === 0 ? 'LAKE MODE' : bodyLabel(focus.range);
  c.text(sub, m, y, { scale: 2, paint: fg });
  drawMeter(c, W - m - (7 * 12 - 2), y, focus.level, { on: fg, off: fg, w: 10, h: 14 });
  y += 60 - (8 * sc + 6) + 2 > 0 ? 18 : 18;

  // verdict
  const v = feat.verdict;
  const hot = v.kind === 'go' || v.kind === 'later';
  const vs = c.fitScale(v.text, W - 2 * m - 10, { max: 2 });
  if (hot) c.rect(m, y, W - 2 * m, 20, fg);
  else c.frame(m, y, W - 2 * m, 20, fg);
  c.text(v.text, W / 2, y + Math.round((20 - 7 * vs) / 2), { scale: vs, paint: hot ? bg : fg, align: 'center' });
  y += 24;

  drawStats(c, ctx, m, y, W - 2 * m, feat, focus);
  y += statsH;

  // the day in bars
  const hours = displayHours(focus.day, config);
  const colW = Math.floor((W - 2 * m) / Math.max(1, hours.length));
  const bx = m + Math.floor((W - 2 * m - colW * hours.length) / 2);
  const barsH = barsBlock - 14;
  drawMiniBars(c, ctx, bx, y, barsH, focus.day, { colW });
  hours.forEach((h, k) => {
    if (h.h % 2 === 0) c.text(hourLabel(h.h), bx + k * colW + colW / 2, y + barsH + 3, { paint: fg, align: 'center' });
  });
  y += barsBlock;

  // everything else, one line each
  others.forEach((s) => {
    const f = focusFor(s, forecast);
    for (let xx = m; xx < W - m; xx += 2) c.set(xx, y - 2, fg);
    c.text(s.name, m, y + 2, { font: 'b', paint: fg });
    const chipText = RATINGS[f.level].short;
    const cw = c.textWidth(chipText) + 5;
    drawChip(c, ctx, W - m - cw, y + 1, chipText, f.level >= goLevel);
    c.text(fmt.rangeWithUnit(f.range), W - m - 48, y + 2, { font: 'b', paint: fg, align: 'right' });
    y += 14;
  });
  drawFooter(c, ctx, H - footH, footH, feat);
}
