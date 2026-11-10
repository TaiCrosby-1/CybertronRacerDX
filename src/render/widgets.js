// Shared dashboard pieces: header, rating banner, hourly timeline, mini bars, footer.
import { RATINGS } from '../surf/model.js';
import { arrowToward, batterySprite, SPRITES } from './sprites.js';
import { clockLabel, hourLabel, tzParts, DOW_NAMES, MONTH_NAMES, HOUR } from '../util.js';
import { tideAt } from '../data/tides.js';

export function drawHeader(c, ctx, h = 13) {
  const { theme, forecast, config, opts } = ctx;
  const { fg, bg } = theme;
  c.rect(0, 0, c.w, h, fg);
  const ty = Math.floor((h - 8) / 2);
  c.text(config.title, 4, ty, { font: 'b', paint: bg });
  const p = forecast.local;
  let rx = c.w - 4;
  if (Number.isFinite(opts.battery)) {
    c.sprite(rx - 14, ty + 1, batterySprite(opts.battery), { '#': bg, o: bg });
    rx -= 18;
  }
  const upd = `${forecast.stale ? 'OLD DATA ' : ''}${clockLabel(forecast.now, forecast.tz)}`;
  c.text(upd, rx, ty + 1, { paint: bg, align: 'right' });
  rx -= c.textWidth(upd) + 8;
  const date = `${DOW_NAMES[p.dow]} ${MONTH_NAMES[p.m - 1]} ${p.d}`;
  const titleEnd = 4 + c.textWidth(config.title, { font: 'b' }) + 6;
  const mid = Math.round((titleEnd + rx) / 2);
  if (rx - titleEnd > c.textWidth(date) + 4) c.text(date, mid, ty + 1, { paint: bg, align: 'center' });
}

/** Row of 7 pips showing the rating level. */
export function drawMeter(c, x, y, level, { on, off, w = 7, h = 12, gap = 2 }) {
  for (let i = 1; i <= 7; i++) {
    const px = x + (i - 1) * (w + gap);
    const hh = Math.round(h * (0.45 + 0.55 * (i / 7)));
    if (i <= level) c.rect(px, y + h - hh, w, hh, on);
    else c.frame(px, y + h - hh, w, hh, off);
  }
  return 7 * (w + gap) - gap;
}

/** Full-width inverted banner: rating word + meter. */
export function drawRatingBanner(c, ctx, x, y, w, h, level, label = RATINGS[level].label) {
  const { fg, bg } = ctx.theme;
  c.rect(x, y, w, h, fg);
  const pipW = w >= 290 ? 8 : 7;
  const meterW = 7 * (pipW + 2) - 2;
  const scale = c.fitScale(label, w - meterW - 16, { font: 'b', max: Math.floor((h - 4) / 8) });
  c.text(label, x + 5, y + Math.round((h - 8 * scale) / 2), { font: 'b', scale, paint: bg });
  drawMeter(c, x + w - meterW - 5, y + 4, level, { on: bg, off: bg, w: pipW, h: h - 8 });
  if (level === 7) {
    const tx = x + 5 + c.textWidth(label, { font: 'b', scale }) + 6;
    c.sprite(tx, y + Math.round((h - 14) / 2), SPRITES.star, { '#': bg }, 2);
  }
}

/** Hours of `day` between the configured display hours. */
export function displayHours(day, config) {
  const { dayStartHour, dayEndHour } = config.display;
  return day.hours.filter((h) => h.h >= dayStartHour && h.h <= dayEndHour);
}

/**
 * Compact rating-coded bars for one day (used in the outlook and the spot rows).
 * Returns the width drawn.
 */
export function drawMiniBars(c, ctx, x, y, h, day, { colW = 3, maxFt = null } = {}) {
  const { theme, config } = ctx;
  const hours = displayHours(day, config);
  const top = maxFt || Math.max(4, ...hours.map((hr) => hr.surfFt));
  hours.forEach((hr, i) => {
    const bh = Math.max(1, Math.round((hr.surfFt / top) * h));
    const px = x + i * colW;
    if (!hr.isDay) {
      c.rect(px, y + h - 1, colW, 1, theme.shade(8));
      return;
    }
    c.rect(px, y + h - bh, colW, bh, hr.level >= 1 ? theme.rating(hr.level) : theme.bg);
    c.rect(px, y + h - bh, colW, 1, theme.fg);
    if (hr.level <= 1) c.rect(px, y + h - 1, colW, 1, theme.fg);
  });
  c.hline(x, y + h, hours.length * colW, theme.fg);
  return hours.length * colW;
}

/**
 * The big hourly chart: surf-height bars shaded by rating, wind arrows, and the tide curve.
 */
export function drawTimeline(c, ctx, box, spot, day) {
  const { theme, config, forecast, fmt } = ctx;
  const { fg, bg } = theme;
  const hours = displayHours(day, config);
  if (!hours.length) return;
  const axisW = 13;
  const n = hours.length;
  const colW = Math.floor((box.w - axisW) / n);
  const x0 = box.x + axisW + Math.floor((box.w - axisW - colW * n) / 2);
  const tideH = Math.max(12, Math.round(box.h * 0.16));
  const windH = 22;
  const labelH = 9;
  const barsH = box.h - tideH - windH - labelH - 4;
  const yBars = box.y + 2;
  const yBase = yBars + barsH;

  const maxFt = Math.max(4, Math.ceil(Math.max(...hours.map((h) => h.surfFt)) + 0.4));
  // gridlines + axis labels (in whole feet)
  let step = maxFt > 8 ? 4 : maxFt > 5 ? 2 : 1;
  if ((barsH / maxFt) * step < 11) step *= 2;
  for (let ft = step; ft <= maxFt; ft += step) {
    const yy = yBase - Math.round((ft / maxFt) * barsH);
    for (let px = x0; px < x0 + colW * n; px += 3) c.set(px, yy, theme.shade(16));
    const lab = fmt.units.height === 'm' ? (ft / 3.28084).toFixed(1).replace(/^0/, '') : String(ft);
    c.text(lab, x0 - 2, yy - 3, { paint: fg, align: 'right' });
  }

  const nowIdx = hours.findIndex((h) => forecast.now >= h.ts && forecast.now < h.ts + HOUR);
  hours.forEach((hr, i) => {
    const px = x0 + i * colW;
    const bh = Math.max(2, Math.round((hr.surfFt / maxFt) * barsH));
    const by = yBase - bh;
    if (hr.isDay) {
      c.rect(px + 1, by, colW - 2, bh, hr.level >= 1 ? theme.rating(hr.level) : bg);
      c.frame(px + 1, by, colW - 2, bh, fg);
      if (hr.level === 7 && colW >= 9) c.sprite(px + Math.floor((colW - 7) / 2), by - 9, SPRITES.star, { '#': fg });
    } else {
      // dark hours: ghost outline only
      for (let k = 0; k < bh; k += 2) {
        c.set(px + 1, by + k, fg);
        c.set(px + colW - 2, by + k, fg);
      }
      for (let k = 1; k < colW - 1; k += 2) c.set(px + k, by, fg);
    }
    // hour labels on every other column
    if ((hr.h % 2 === 0 || colW >= 23) && colW >= 9 && i !== nowIdx) c.text(hourLabel(hr.h), px + Math.floor(colW / 2), yBase + 3, { paint: fg, align: 'center' });
    // wind: arrow shows where the wind is blowing TO; onshore-ish wind gets an inverted number
    const wy = yBase + 3 + labelH;
    const toward = (hr.windDir + 180) % 360;
    c.sprite(px + Math.floor((colW - 7) / 2), wy, arrowToward(toward), { '#': fg });
    const sp = String(fmt.windNum(hr.windMs));
    const bad = hr.windKind === 'ONSHORE' || hr.windKind === 'CROSS-ON';
    const tw = c.textWidth(sp);
    const tx = px + Math.floor((colW - tw) / 2);
    if (bad && fmt.windNum(hr.windMs) >= 7) {
      c.rect(tx - 1, wy + 8, tw + 2, 9, fg);
      c.text(sp, tx, wy + 9, { paint: bg });
    } else c.text(sp, tx, wy + 9, { paint: fg });
  });
  c.hline(x0, yBase, colW * n, fg);
  c.text(fmt.windUnit, box.x, yBase + 3 + labelH + 9, { paint: fg });

  // best-window bracket under the bars
  if (day.best) {
    const i0 = hours.findIndex((h) => h.ts === day.best.startTs);
    const i1 = hours.findIndex((h) => h.ts + HOUR === day.best.endTs);
    if (i0 >= 0 && i1 >= 0) {
      // bracket over the best stretch
      const bx0 = x0 + i0 * colW + 1;
      const bx1 = x0 + (i1 + 1) * colW - 2;
      const topFt = Math.max(...hours.slice(i0, i1 + 1).map((h) => h.surfFt));
      const byy = Math.max(yBars - 1, yBase - Math.round((topFt / maxFt) * barsH) - 5);
      c.rect(bx0, byy, bx1 - bx0 + 1, 2, fg);
      c.rect(bx0, byy, 2, 4, fg);
      c.rect(bx1 - 1, byy, 2, 4, fg);
    }
  }
  // NOW marker
  if (nowIdx >= 0) {
    const px = x0 + nowIdx * colW + Math.floor(colW / 2);
    c.poly([[px - 4, yBase + 12], [px + 5, yBase + 12], [px + 0.5, yBase + 6]], fg);
  }

  // tide curve
  const ty = box.y + box.h - tideH;
  const ext = spot.tide.extremes;
  const t0 = hours[0].ts;
  const t1 = hours[n - 1].ts + HOUR;
  const samples = [];
  for (let px = 0; px < colW * n; px++) {
    const ts = t0 + ((t1 - t0) * px) / (colW * n);
    let v = tideAt(ext, ts);
    if (v === null) v = hours[Math.min(n - 1, Math.floor(px / colW))].tideFt;
    samples.push(v);
  }
  if (samples.some((v) => v !== null && v !== undefined)) {
    const vals = samples.filter((v) => v !== null && v !== undefined);
    const lo = Math.min(...vals) - 0.4;
    const hi = Math.max(lo + 2.5, Math.max(...vals) + 0.4);
    const yOf = (v) => ty + tideH - 1 - Math.round(((v - lo) / (hi - lo)) * (tideH - 2));
    samples.forEach((v, px) => {
      if (v === null || v === undefined) return;
      const yy = yOf(v);
      c.rect(x0 + px, yy, 1, ty + tideH - yy, theme.shade(5));
      c.set(x0 + px, yy, fg);
      c.set(x0 + px, yy + 1, fg);
    });
    c.text('TIDE', box.x, ty + tideH - 8, { paint: fg });
    for (const e of ext) {
      if (e.ts < t0 + HOUR || e.ts > t1 - HOUR) continue;
      const px = x0 + Math.round(((e.ts - t0) / (t1 - t0)) * colW * n);
      const lab = fmt.tideNum(e.ft);
      const tw = c.textWidth(lab);
      const ly = e.type === 'H' ? Math.min(ty + tideH - 9, yOf(e.ft) + 3) : Math.max(ty, yOf(e.ft) - 9);
      c.rect(px - tw / 2 - 1, ly - 1, tw + 2, 9, bg);
      c.text(lab, px, ly, { paint: fg, align: 'center' });
    }
  }
}

/** Small boxed label; solid when `hot`. */
export function drawChip(c, ctx, x, y, text, hot, { font = 's', pad = 2 } = {}) {
  const { fg, bg } = ctx.theme;
  const w = c.textWidth(text, { font }) + pad * 2 + 1;
  const h = (font === 'b' ? 8 : 7) + pad * 2;
  if (hot) c.rect(x, y, w, h, fg);
  else c.frame(x, y, w, h, fg);
  c.text(text, x + pad + 1, y + pad, { font, paint: hot ? bg : fg });
  return w;
}

export function tideSummary(spot, ctx, max = 2) {
  const { fmt, forecast } = ctx;
  return spot.tide.next
    .slice(0, max)
    .map((e) => `${e.type === 'H' ? 'HI' : 'LO'} ${clockLabel(e.ts, forecast.tz, false)}${tzParts(e.ts, forecast.tz).h < 12 ? 'A' : 'P'} ${fmt.tide(e.ft)}`)
    .join('  ');
}

export function drawFooter(c, ctx, y, h, spot) {
  const { theme, forecast } = ctx;
  const { fg, bg } = theme;
  const alert = ctx.config.display.showAlerts ? forecast.alerts[0] : null;
  if (alert) {
    c.rect(0, y, c.w, h, fg);
    c.sprite(4, y + Math.floor((h - 9) / 2), SPRITES.warn, { '#': bg });
    c.text(alert.event, 17, y + Math.floor((h - 7) / 2), { paint: bg });
    return;
  }
  c.hline(0, y, c.w, fg);
  const ty = y + Math.floor((h - 7) / 2) + 1;
  const left = `TIDE ${tideSummary(spot, ctx)}`;
  c.text(left, 4, ty, { paint: fg });
  const day = spot.today;
  if (day?.sunrise) {
    const sun = `${clockLabel(day.sunrise, forecast.tz, false)}A`;
    const set = `${clockLabel(day.sunset, forecast.tz, false)}P`;
    let rx = c.w - 4;
    rx -= c.textWidth(set);
    c.text(set, rx, ty, { paint: fg });
    rx -= 11;
    c.sprite(rx, ty, SPRITES.sunset, { '#': fg, o: bg });
    rx -= c.textWidth(sun) + 5;
    if (rx - 11 > 4 + c.textWidth(left) + 6) {
      c.text(sun, rx, ty, { paint: fg });
      c.sprite(rx - 11, ty, SPRITES.sunrise, { '#': fg, o: bg });
    }
  }
}
