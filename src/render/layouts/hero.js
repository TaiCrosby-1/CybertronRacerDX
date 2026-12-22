// "Hero" layout: one featured spot gets the big treatment (scene, giant height, rating),
// then the hour-by-hour chart, the next days, and the other spots at a glance.
import { RATINGS, RATING_LEVEL, bodyLabel } from '../../surf/model.js';
import { focusFor } from '../../surf/focus.js';
import { drawScene } from '../scene.js';
import { drawHeader, drawRatingBanner, drawTimeline, drawMiniBars, drawChip, drawFooter } from '../widgets.js';
import { SPRITES } from '../sprites.js';
import { clamp } from '../../util.js';

export function sunFraction(forecast, day) {
  if (!day?.sunrise || !day?.sunset) return 0.5;
  return clamp((forecast.now - day.sunrise) / (day.sunset - day.sunrise));
}

/** Strip under the header when the alarm is live (or armed for tomorrow). */
export function drawAlarmStrip(c, ctx, y, h) {
  const { theme, alarm, config } = ctx;
  if (!config.alarm.takeover) return 0;
  const hit = alarm.active ? alarm.today : ctx.forecast.isNight ? alarm.tomorrow : null;
  if (!hit) return 0;
  const { fg, bg } = theme;
  const lead = alarm.active ? (alarm.now ? 'GO SURF NOW!' : 'DAWN PATROL IS ON!') : 'SET YOUR ALARM!';
  const short = RATINGS[hit.level].short;
  // longest wording that fits wins
  const room = c.w - 34;
  const options = [
    [`${lead} ${hit.spotName} ${hit.window} ${hit.rating}`, 'b'],
    [`${lead} ${hit.spotName} ${hit.window} ${short}`, 'b'],
    [`${lead} ${hit.spotName} ${hit.window} ${hit.rating}`, 's'],
    [`${lead} ${hit.window} ${short}`, 'b'],
    [`${lead} ${hit.window}`, 's'],
  ];
  const [text, font] = options.find(([t, f]) => c.textWidth(t, { font: f }) <= room) || options[options.length - 1];
  c.rect(0, y, c.w, h, theme.shade(8));
  const tw = c.textWidth(text, { font });
  const bx = Math.round((c.w - tw) / 2) - 14;
  c.rect(bx, y + 1, tw + 28, h - 2, fg);
  c.sprite(bx + 3, y + Math.floor((h - 7) / 2), SPRITES.star, { '#': bg });
  c.sprite(bx + tw + 18, y + Math.floor((h - 7) / 2), SPRITES.star, { '#': bg });
  c.text(text, bx + 14, y + Math.floor((h - (font === 'b' ? 8 : 7)) / 2), { font, paint: bg });
  return h;
}

export function drawStats(c, ctx, x, y, w, spot, focus) {
  const { theme, fmt } = ctx;
  const { fg } = theme;
  const hr = focus.hour;
  const cells = [
    [hr.swell ? `SWELL ${fmt.height(hr.swell.hM)}` : 'SWELL --', hr.swell ? `${Math.round(hr.swell.period)}S ${w >= 290 ? 'FROM ' : ''}${fmt.dir(hr.swell.dir)}` : ''],
    [`WIND ${fmt.windGust(hr.windMs, hr.gustMs)}${fmt.windUnit}`, hr.windKind === 'GLASSY' ? 'GLASSY' : `${fmt.dir8(hr.windDir)} ${hr.windKind}`],
    [`TIDE ${fmt.tide(focus.when === 'now' ? spot.tide.nowFt : hr.tideFt)}`, focus.when === 'now' ? spot.tide.trend || '' : `AT ${hr.h % 12 || 12}${hr.h < 12 ? 'AM' : 'PM'}`],
    [`AIR ${fmt.temp(focus.when === 'now' ? spot.airC : hr.airC)}`, `H2O ${fmt.temp(spot.waterC)}`],
  ];
  const cw = Math.floor(w / cells.length);
  cells.forEach(([a, b], i) => {
    const cx = x + i * cw;
    if (i > 0) for (let yy = y; yy < y + 18; yy += 2) c.set(cx - 2, yy, fg);
    c.text(a, cx + 1, y + 1, { paint: fg });
    c.text(b, cx + 1, y + 10, { paint: fg });
  });
  return 19;
}

export function layoutHero(c, ctx) {
  const { theme, forecast, config, fmt, alarm } = ctx;
  const { fg, bg } = theme;
  const W = c.w;
  const H = c.h;
  const m = 4;
  const goLevel = RATING_LEVEL[config.alarm.minLevel];
  const spots = forecast.spots;
  const feat = spots.find((s) => s.id === forecast.featuredId) || spots[0];
  const focus = focusFor(feat, forecast);
  const tall = H >= 400;
  const others = spots.filter((s) => s !== feat).slice(0, tall ? 4 : 3);

  const headH = 13;
  drawHeader(c, ctx, headH);
  let y = headH;
  y += drawAlarmStrip(c, ctx, y, 12);
  y += 3;

  const footH = 12;
  const rowH = tall ? 15 : 14;
  const othersH = others.length ? others.length * rowH + 17 : 0;
  const daysH = tall ? 56 : 52;
  const gaps = 4 * 4;
  const remain = H - y - footH - othersH - daysH - gaps;
  const tlH = clamp(Math.round(remain * 0.41), 80, 106);
  const heroH = remain - tlH;

  // ---- hero ------------------------------------------------------------------
  const nameScale = c.fitScale(feat.name, W - 2 * m - 70, { font: 'b', max: 2 });
  c.text(feat.name, m, y, { font: 'b', scale: nameScale, paint: fg });
  const chipW = c.textWidth(focus.label, { font: 'b' }) + 7;
  drawChip(c, ctx, W - m - chipW, y + (nameScale === 2 ? 2 : 0), focus.label, focus.when === 'now', { font: 'b', pad: 3 });
  const nameH = 8 * nameScale + 3;

  const bannerH = tall ? 22 : 20;
  const statsH = 20;
  const sceneH = heroH - nameH - bannerH - statsH - 6;
  const sceneW = Math.round((W - 2 * m) * 0.52);
  const sy = y + nameH;
  const go = feat.verdict.kind === 'go' || (alarm.now && alarm.today?.spotId === feat.id);
  c.frame(m, sy, sceneW, sceneH, fg);
  drawScene(
    c,
    { x: m + 1, y: sy + 1, w: sceneW - 2, h: sceneH - 2 },
    {
      surfFt: focus.surfFt,
      level: focus.level,
      isNight: forecast.isNight && focus.when === 'now',
      sunFrac: focus.when === 'now' ? sunFraction(forecast, focus.day) : 0.12,
      cloud: focus.hour.cloud,
      code: focus.hour.code,
      windKind: focus.hour.windKind,
      go,
    },
    theme,
  );
  if (theme.name === 'mac') {
    c.rect(m + 2, sy + sceneH, sceneW - 1, 1, fg);
    c.rect(m + sceneW, sy + 2, 1, sceneH - 1, fg);
  }

  // right column: the number you read from across the room
  const rx = m + sceneW + 6;
  const rw = W - m - rx;
  const v = feat.verdict;
  const hot = v.kind === 'go' || v.kind === 'later';
  const vText = c.textWidth(v.text) <= rw - 6 ? v.text : v.short || v.text;
  const body = focus.range.hi === 0 ? 'LAKE MODE' : `${fmt.heightUnit} · ${bodyLabel(focus.range)}`;
  const num = fmt.range(focus.range);
  // the number gets first call on the space; the other two lines take what is left
  const numScale = c.fitScale(num, rw - 3, { font: 'b', max: clamp(Math.floor((sceneH - 7 - 13 - 8) / 8), 2, 6) });
  const left = sceneH - 8 * numScale - 8;
  const vScale = left >= 34 ? c.fitScale(vText, rw - 6, { max: 2 }) : 1;
  const vh = 7 * vScale + 6;
  const bodyScale = left - vh >= 16 ? c.fitScale(body, rw, { max: 2 }) : 1;
  const bodyH = 7 * bodyScale;
  const numW = c.textWidth(num, { font: 'b', scale: numScale });
  const nx = rx + Math.round((rw - numW) / 2);
  const free = sceneH - (8 * numScale + bodyH + vh);
  const gap = Math.max(2, Math.floor(free / 3));
  c.text(num, nx, sy + 1, { font: 'b', scale: numScale, paint: fg, shadow: { dx: Math.max(1, numScale >> 1), dy: Math.max(1, numScale >> 1), paint: theme.shade(6) } });
  let ry = sy + 1 + 8 * numScale + gap;
  c.text(body, rx + Math.round(rw / 2), ry, { scale: bodyScale, paint: fg, align: 'center' });
  // verdict: the one line that answers "do I get up?"
  const vy = sy + sceneH - vh;
  if (hot) c.rect(rx, vy, rw, vh, fg);
  else c.frame(rx, vy, rw, vh, fg);
  c.text(vText, rx + Math.round(rw / 2), vy + 3, { scale: vScale, paint: hot ? bg : fg, align: 'center' });

  y = sy + sceneH + 3;
  drawRatingBanner(c, ctx, m, y, W - 2 * m, bannerH, focus.level);
  y += bannerH + 3;
  drawStats(c, ctx, m, y, W - 2 * m, feat, focus);
  y += statsH + 1;

  // ---- hour by hour -----------------------------------------------------------
  const tlDay = focus.day;
  const tlTitle = tlDay === feat.today ? 'TODAY HOUR BY HOUR' : `TOMORROW (${tlDay.name}) HOUR BY HOUR`;
  const best = tlDay.best ? `BEST ${tlDay.best.label}` : '';
  const tlBox = theme.panel(c, m, y, W - 2 * m, tlH, tlTitle, best);
  drawTimeline(c, ctx, tlBox, feat, tlDay);
  y += tlH + 4;

  // ---- next days ----------------------------------------------------------------
  const startIdx = feat.days.indexOf(tlDay) + 1;
  const days = feat.days.slice(startIdx, startIdx + config.display.forecastDays).filter((d) => d.hours.some((h) => h.isDay));
  const dBox = theme.panel(c, m, y, W - 2 * m, daysH, `${feat.name}: NEXT ${days.length} DAYS`);
  const dcw = Math.floor(dBox.w / Math.max(1, days.length));
  const maxFt = Math.max(4, ...days.flatMap((d) => d.hours.filter((h) => h.isDay).map((h) => h.surfFt)));
  days.forEach((d, i) => {
    const dx = dBox.x + i * dcw;
    if (i > 0) for (let yy = dBox.y; yy < dBox.y + dBox.h; yy += 2) c.set(dx - 1, yy, fg);
    const sum = d.overall;
    c.text(d.name, dx + 3, dBox.y, { font: 'b', paint: fg });
    c.text(fmt.rangeWithUnit(sum.range), dx + dcw - 4, dBox.y + 1, { paint: fg, align: 'right' });
    const colW = Math.max(2, Math.floor((dcw - 8) / 16));
    const barsH = dBox.h - 10 - 14;
    drawMiniBars(c, ctx, dx + 3, dBox.y + 11, barsH, d, { colW, maxFt });
    const lvl = d.best ? d.best.level : sum.level;
    const chipY = dBox.y + dBox.h - 11;
    const cw = drawChip(c, ctx, dx + 3, chipY, RATINGS[lvl].short, lvl >= goLevel);
    if (d.best && dcw - cw - 8 >= c.textWidth(d.best.label)) c.text(d.best.label, dx + dcw - 4, chipY + 2, { paint: fg, align: 'right' });
  });
  y += daysH + 4;

  // ---- other spots ----------------------------------------------------------------
  if (others.length) {
    const oBox = theme.panel(c, m, y, W - 2 * m, othersH, focus.when === 'now' ? 'MORE SPOTS: NOW' : `MORE SPOTS: ${focus.label}`);
    others.forEach((s, i) => {
      const f = focusFor(s, forecast);
      const oy = oBox.y + i * rowH;
      if (i > 0) for (let xx = oBox.x; xx < oBox.x + oBox.w; xx += 2) c.set(xx, oy - 2, fg);
      const wide = oBox.w >= 280;
      c.text(s.name, oBox.x + 1, oy + 2, { font: wide ? 'b' : 's', paint: fg });
      const chipText = RATINGS[f.level].short;
      const chipW2 = c.textWidth(chipText) + 5;
      drawChip(c, ctx, oBox.x + oBox.w - chipW2, oy + 1, chipText, f.level >= goLevel);
      const rangeText = fmt.rangeWithUnit(f.range);
      c.text(rangeText, oBox.x + oBox.w - 46, oy + 2, { font: 'b', paint: fg, align: 'right' });
      const barsX = oBox.x + (wide ? 124 : 92);
      const barsRoom = oBox.x + oBox.w - 46 - c.textWidth('10-12FT', { font: 'b' }) - barsX;
      const colW = Math.max(2, Math.min(4, Math.floor(barsRoom / 16)));
      drawMiniBars(c, ctx, barsX, oy + 1, rowH - 6, f.day, { colW });
    });
    y += othersH + 4;
  }

  drawFooter(c, ctx, H - footH, footH, feat);
}
