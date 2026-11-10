// Themes: a palette, a way to make "shades" on a 16-gray e-ink panel, and a panel style.
// Everything is drawn from two inks (fg/bg) plus optional flat mid-grays, so every theme
// has a light and a dark mode for free.
import { dither, stripes } from './canvas.js';

// How dark each rating is drawn (0..16). Darker = better; EPIC also gets a star.
const RATING_DENSITY = [0, 2, 4, 6, 8, 11, 16, 16];

export const THEME_INFO = {
  mac: { label: 'Classic Mac (1-bit dither)', tones: 2 },
  gameboy: { label: 'Game Boy (4 grays)', tones: 4 },
  arcade: { label: 'Arcade cabinet', tones: 2 },
  outrun: { label: 'Outrun sunset', tones: 2 },
};

export function makeTheme(name, dark) {
  const info = THEME_INFO[name] || THEME_INFO.mac;
  const fg = dark ? 255 : 0;
  const bg = dark ? 0 : 255;
  const t = {
    name: THEME_INFO[name] ? name : 'mac',
    dark,
    fg,
    bg,
    hi: 255,
    lo: 0,
    scene: name === 'outrun' ? 'outrun' : 'beach',
  };

  if (info.tones === 4) {
    // flat grays the panel can show natively, dithered only between neighbours
    const ramp = dark ? [0, 0x55, 0xaa, 255] : [255, 0xaa, 0x55, 0];
    t.shade = (level) => {
      const f = (Math.max(0, Math.min(16, level)) / 16) * 3;
      const i = Math.floor(f + 0.25);
      const frac = f - i;
      if (frac > 0.25 && i < 3) return dither(8, ramp[i + 1], ramp[i]);
      return ramp[Math.min(3, i)];
    };
  } else {
    t.shade = (level) => dither(level, fg, bg);
  }
  t.rating = (level) => t.shade(RATING_DENSITY[Math.max(0, Math.min(7, level))]);

  /** Draw a titled panel; returns the inner content box. */
  t.panel = (c, x, y, w, h, title, right) => {
    let top = 0;
    if (t.name === 'gameboy') {
      c.frame(x, y, w, h, fg, 2);
      for (const [cx, cy] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) c.set(cx, cy, bg);
      if (title) {
        const tw = c.textWidth(title) + 6;
        c.rect(x + 5, y - 1, tw, 10, fg);
        c.text(title, x + 8, y + 1, { paint: bg });
        top = 9;
      }
      if (right) {
        const rw = c.textWidth(right) + 6;
        c.rect(x + w - 5 - rw, y - 1, rw, 10, bg);
        c.frame(x + w - 5 - rw, y - 1, rw, 10, fg);
        c.text(right, x + w - 2 - rw, y + 1, { paint: fg });
      }
      return { x: x + 4, y: y + 3 + top, w: w - 8, h: h - 6 - top };
    }
    if (t.name === 'arcade') {
      c.frame(x, y, w, h, fg, 1);
      c.frame(x + 2, y + 2, w - 4, h - 4, fg, 1);
      for (const [cx, cy] of [[x, y], [x + w - 2, y], [x, y + h - 2], [x + w - 2, y + h - 2]]) c.rect(cx, cy, 2, 2, fg);
      if (title) {
        const label = `[ ${title} ]`;
        const tw = c.textWidth(label) + 4;
        c.rect(x + 8, y, tw, 3, bg);
        c.text(label, x + 10, y - 2, { paint: fg });
        top = 6;
      }
      if (right) {
        const rw = c.textWidth(right) + 6;
        c.rect(x + w - 8 - rw, y - 3, rw, 9, fg);
        c.text(right, x + w - 5 - rw, y - 2, { paint: bg });
      }
      return { x: x + 5, y: y + 4 + top, w: w - 10, h: h - 8 - top };
    }
    if (t.name === 'outrun') {
      c.rect(x, y, w, 2, fg);
      c.rect(x, y + 3, w, 1, fg);
      c.rect(x, y + h - 1, w, 1, t.shade(8));
      if (title) {
        const tw = c.textWidth(title, { font: 'b' }) + 6;
        c.rect(x, y, tw + 4, 11, fg);
        c.poly([[x + tw + 4, y], [x + tw + 12, y], [x + tw + 4, y + 11]], fg);
        c.text(title, x + 3, y + 2, { font: 'b', paint: bg });
        top = 9;
      }
      if (right) c.text(right, x + w - 1, y + 6, { paint: fg, align: 'right' });
      return { x: x + 1, y: y + 5 + top, w: w - 2, h: h - 7 - top };
    }
    // mac: window with a pinstriped title bar and a hard drop shadow
    c.rect(x + 2, y + 2, w - 1, h - 1, fg);
    c.rect(x, y, w - 1, h - 1, bg);
    c.frame(x, y, w - 1, h - 1, fg);
    if (title) {
      c.rect(x + 1, y + 1, w - 3, 10, stripes('h', 2, 1, fg, bg));
      c.rect(x + 1, y + 1, w - 3, 1, bg);
      c.hline(x, y + 11, w - 1, fg);
      const tw = c.textWidth(title) + 8;
      c.rect(x + 8, y + 1, tw, 10, bg);
      c.text(title, x + 12, y + 3, { paint: fg });
      c.rect(x + w - 14, y + 2, 9, 8, bg);
      c.frame(x + w - 13, y + 3, 7, 7, fg);
      top = 11;
      if (right) {
        const rw = c.textWidth(right) + 8;
        c.rect(x + w - 20 - rw, y + 1, rw, 10, bg);
        c.text(right, x + w - 16 - rw, y + 3, { paint: fg });
      }
    }
    return { x: x + 3, y: y + 2 + top, w: w - 8, h: h - 6 - top };
  };
  return t;
}
