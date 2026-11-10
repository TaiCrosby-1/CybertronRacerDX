// "Grid" layout: every spot gets an equal card. Good when nobody has a favourite.
import { RATINGS, RATING_LEVEL } from '../../surf/model.js';
import { focusFor } from '../../surf/focus.js';
import { drawHeader, drawMiniBars, drawChip, drawFooter, drawMeter, displayHours } from '../widgets.js';
import { drawAlarmStrip } from './hero.js';
import { hourLabel } from '../../util.js';

export function layoutGrid(c, ctx) {
  const { theme, forecast, config, fmt } = ctx;
  const { fg, bg } = theme;
  const W = c.w;
  const H = c.h;
  const m = 4;
  const goLevel = RATING_LEVEL[config.alarm.minLevel];
  const spots = forecast.spots.slice(0, 6);
  drawHeader(c, ctx, 13);
  let y = 13;
  y += drawAlarmStrip(c, ctx, y, 12);
  y += 4;
  const footH = 12;
  const cols = spots.length <= 2 ? 1 : 2;
  const rows = Math.ceil(spots.length / cols);
  const cellW = Math.floor((W - 2 * m - (cols - 1) * 4) / cols);
  const cellH = Math.floor((H - y - footH - 3 - (rows - 1) * 4) / rows);

  spots.forEach((s, i) => {
    const f = focusFor(s, forecast);
    const cx = m + (i % cols) * (cellW + 4);
    const cy = y + Math.floor(i / cols) * (cellH + 4);
    const box = theme.panel(c, cx, cy, cellW, cellH, s.name, cols === 1 ? f.label : '');
    let by = box.y + 1;

    // big number + unit
    const num = fmt.range(f.range);
    const sc = c.fitScale(num, box.w - 30, { font: 'b', max: cellH > 150 ? 4 : 3 });
    const nx = c.text(num, box.x + 1, by, { font: 'b', scale: sc, paint: fg, shadow: { dx: 1, dy: 1, paint: theme.shade(6) } });
    if (f.range.hi !== 0) c.text(fmt.heightUnit, nx + 3, by + 8 * sc - 8, { font: 'b', paint: fg });
    by += 8 * sc + 4;

    // rating bar
    const label = RATINGS[f.level].label;
    c.rect(box.x, by, box.w, 15, fg);
    const ls = c.fitScale(label, box.w - 8, { font: 'b', max: 1 });
    if (c.textWidth(label, { font: 'b' }) <= box.w - 8) c.text(label, box.x + 4, by + 4, { font: 'b', scale: ls, paint: bg });
    else c.text(label, box.x + 4, by + 4, { paint: bg });
    by += 18;
    drawMeter(c, box.x, by, f.level, { on: fg, off: fg, w: Math.floor((box.w - 12) / 7), h: 8 });
    by += 12;

    // verdict
    const hot = s.verdict.kind === 'go' || s.verdict.kind === 'later';
    const vs = c.textWidth(s.verdict.text) <= box.w - 6 ? s.verdict.text : s.verdict.text.split(':')[0];
    if (hot) c.rect(box.x, by, box.w, 11, fg);
    c.text(vs, box.x + Math.round(box.w / 2), by + 2, { paint: hot ? bg : fg, align: 'center' });
    by += 14;

    // stats
    const hr = f.hour;
    const lines = [
      hr.swell ? `SWELL ${fmt.height(hr.swell.hM)} ${Math.round(hr.swell.period)}S ${fmt.dir(hr.swell.dir)}` : 'SWELL --',
      `WIND ${fmt.wind(hr.windMs)} ${hr.windKind === 'GLASSY' ? 'GLASSY' : `${fmt.dir8(hr.windDir)} ${hr.windKind}`}`,
      `TIDE ${fmt.tide(f.when === 'now' ? s.tide.nowFt : hr.tideFt)} ${f.when === 'now' ? s.tide.trend || '' : ''}  H2O ${fmt.temp(s.waterC)}`,
    ];
    const bottom = box.y + box.h;
    const barsH = Math.max(14, Math.min(34, bottom - by - lines.length * 9 - 26));
    // hour bars for the focus day
    const hours = displayHours(f.day, config);
    const colW = Math.max(2, Math.floor(box.w / Math.max(1, hours.length)));
    const bx = box.x + Math.floor((box.w - colW * hours.length) / 2);
    drawMiniBars(c, ctx, bx, by, barsH, f.day, { colW });
    hours.forEach((h, k) => {
      if (h.h % 3 === 0) c.text(hourLabel(h.h), bx + k * colW + colW / 2, by + barsH + 2, { paint: fg, align: 'center' });
    });
    by += barsH + 12;
    for (const line of lines) {
      if (by + 8 > bottom - 11) break;
      c.text(line, box.x, by, { paint: fg });
      by += 9;
    }
    // next days as chips along the bottom
    const idx = s.days.indexOf(f.day);
    let dx = box.x;
    for (const d of s.days.slice(idx + 1, idx + 4)) {
      if (!d.overall) continue;
      const lvl = d.best ? d.best.level : d.overall.level;
      const text = `${d.name.slice(0, 2)} ${RATINGS[lvl].short}`;
      if (dx + c.textWidth(text) + 6 > box.x + box.w) break;
      dx += drawChip(c, ctx, dx, bottom - 11, text, lvl >= goLevel) + 2;
    }
  });
  drawFooter(c, ctx, H - footH, footH, spots[0]);
}
