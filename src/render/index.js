// Turn a forecast into the PNG the Kindle shows.
import { Canvas } from './canvas.js';
import { makeTheme } from './themes.js';
import { makeFormat } from './format.js';
import { layoutHero } from './layouts/hero.js';
import { layoutGrid } from './layouts/grid.js';
import { layoutGlance } from './layouts/glance.js';
import { evaluateAlarm } from '../surf/alarm.js';
import { clockLabel } from '../util.js';
import { DEVICES } from '../config/devices.js';

const LAYOUTS = { hero: layoutHero, grid: layoutGrid, glance: layoutGlance };

function geometry(config, opts) {
  const d = config.display;
  const width = opts.width || d.width;
  const height = opts.height || d.height;
  // a per-request size (the Kindle reports its own screen) picks the matching device profile,
  // otherwise aim for a logical canvas about 300 chunky pixels wide
  let pixel = opts.pixel;
  if (!pixel) {
    if (width === d.width && height === d.height) pixel = d.pixel;
    else pixel = Object.values(DEVICES).find((v) => v.width === width && v.height === height)?.pixel || Math.max(1, Math.round(width / 300));
  }
  return { width, height, pixel, lw: Math.floor(width / pixel), lh: Math.floor(height / pixel), rotate: opts.rotate ?? d.rotate };
}

/**
 * opts: { width, height, pixel, rotate, theme, mode, layout, battery, alarm }
 * @returns {{ png: Buffer, width: number, height: number, dark: boolean }}
 */
export function renderFrame(config, forecast, opts = {}) {
  const g = geometry(config, opts);
  const mode = opts.mode || config.display.mode;
  const dark = mode === 'dark' || (mode === 'auto' && forecast.isNight);
  const theme = makeTheme(opts.theme || config.display.theme, dark);
  const c = new Canvas(g.lw, g.lh, theme.bg);
  const ctx = {
    theme,
    config,
    forecast,
    fmt: makeFormat(config.units),
    opts,
    alarm: opts.alarm || evaluateAlarm(config, forecast),
  };
  const layout = LAYOUTS[opts.layout || config.display.layout] || layoutHero;
  if (!forecast.spots.length) return renderMessage(config, 'NO SURF DATA', ['The forecast came back empty.', 'Check the spots in the admin page.'], opts);
  layout(c, ctx);
  return { png: c.toPNG({ scale: g.pixel, outW: g.width, outH: g.height, margin: theme.bg, rotate: g.rotate }), width: g.width, height: g.height, dark };
}

/** A simple full-screen notice (used when data cannot be loaded at all). */
export function renderMessage(config, title, lines = [], opts = {}) {
  const g = geometry(config, opts);
  const dark = (opts.mode || config.display.mode) === 'dark';
  const theme = makeTheme(opts.theme || config.display.theme, dark);
  const { fg, bg } = theme;
  const c = new Canvas(g.lw, g.lh, bg);
  c.rect(0, 0, c.w, 13, fg);
  c.text(config.title, 4, 2, { font: 'b', paint: bg });
  const scale = c.fitScale(title, c.w - 24, { font: 'b', max: 4 });
  let y = Math.round(c.h * 0.3);
  c.text(title, c.w / 2, y, { font: 'b', scale, paint: fg, align: 'center', shadow: { dx: 2, dy: 2, paint: theme.shade(6) } });
  y += 8 * scale + 14;
  for (const line of lines) {
    // wrap long lines to the canvas width
    const words = String(line).split(/\s+/);
    let cur = '';
    const flush = () => {
      if (!cur) return;
      c.text(cur, c.w / 2, y, { paint: fg, align: 'center' });
      y += 10;
      cur = '';
    };
    for (const w of words) {
      if (c.textWidth(`${cur} ${w}`) > c.w - 20) flush();
      cur = cur ? `${cur} ${w}` : w;
    }
    flush();
    y += 3;
  }
  c.text(`LAST TRY ${clockLabel(opts.now || Date.now(), config.timezone)}`, c.w / 2, c.h - 16, { paint: fg, align: 'center' });
  return { png: c.toPNG({ scale: g.pixel, outW: g.width, outH: g.height, margin: bg, rotate: g.rotate }), width: g.width, height: g.height, dark };
}
