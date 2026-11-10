// A tiny logical-pixel canvas. Everything on the frame is drawn in chunky "logical"
// pixels and then scaled up with nearest-neighbour, which is what gives the 8-bit look.
//
// A "paint" is either a gray value (0 = black .. 255 = white) or a function
// (x, y) => gray, which is how dither patterns are expressed.
import { FONT8X8, FONT8X8_FIRST } from './font8x8.js';
import { FONT5X7, FONT5X7_HEIGHT } from './font5x7.js';
import { encodeGrayPNG } from './png.js';

// 4x4 Bayer matrix: ordered-dither thresholds 0..15.
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Ordered dither between two grays. level 0 = all `off`, 16 = all `on`. */
export function dither(level, on = 0, off = 255) {
  const l = Math.max(0, Math.min(16, Math.round(level)));
  if (l <= 0) return off;
  if (l >= 16) return on;
  return (x, y) => (BAYER4[((y & 3) << 2) | (x & 3)] < l ? on : off);
}

/** Horizontal / vertical / diagonal stripe paints. */
export function stripes(kind, period, duty, on = 0, off = 255) {
  if (kind === 'h') return (x, y) => (((y % period) + period) % period < duty ? on : off);
  if (kind === 'v') return (x, y) => (((x % period) + period) % period < duty ? on : off);
  if (kind === 'd') return (x, y) => ((((x + y) % period) + period) % period < duty ? on : off);
  return (x, y) => ((((x - y) % period) + period) % period < duty ? on : off);
}

const FONTS = {
  // small proportional 5x7
  s: {
    height: FONT5X7_HEIGHT,
    glyph(ch) {
      return FONT5X7.get(ch) || FONT5X7.get(ch.toUpperCase()) || FONT5X7.get('?');
    },
    advance(g) {
      return g.width + 1;
    },
    bit(g, col, row) {
      return g.rows[row][col];
    },
  },
  // bold fixed 8x8 (IBM PC BIOS style)
  b: {
    height: 8,
    glyph(ch) {
      const up = ch.toUpperCase();
      if (up === '°') return { deg: true, width: 5 };
      const code = up.charCodeAt(0) - FONT8X8_FIRST;
      const rows = FONT8X8[code] || FONT8X8['?'.charCodeAt(0) - FONT8X8_FIRST];
      // Trim the fixed 8px cell a little for narrow glyphs so words read tighter.
      let width = 8;
      if (up === ' ') width = 5;
      else if ('.:,;!\'|'.includes(up)) width = 6;
      else if (up === 'I' || up === '1') width = 7;
      return { rows, width };
    },
    advance(g) {
      return g.width;
    },
    bit(g, col, row) {
      if (g.deg) return DEG8[row] ? DEG8[row][col] === '#' : false;
      return (g.rows[row] >> col) & 1;
    },
  },
};
const DEG8 = ['.##.', '#..#', '#..#', '.##.'];

export class Canvas {
  constructor(width, height, bg = 255) {
    this.w = width;
    this.h = height;
    this.data = new Uint8Array(width * height).fill(bg);
    this.clip = null;
  }

  setClip(x, y, w, h) {
    this.clip = { x0: x, y0: y, x1: x + w, y1: y + h };
  }
  clearClip() {
    this.clip = null;
  }

  set(x, y, paint) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const c = this.clip;
    if (c && (x < c.x0 || y < c.y0 || x >= c.x1 || y >= c.y1)) return;
    const v = typeof paint === 'function' ? paint(x, y) : paint;
    if (v === null || v === undefined) return;
    this.data[y * this.w + x] = v;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 255;
    return this.data[(y | 0) * this.w + (x | 0)];
  }

  rect(x, y, w, h, paint) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, paint);
  }
  frame(x, y, w, h, paint, t = 1) {
    this.rect(x, y, w, t, paint);
    this.rect(x, y + h - t, w, t, paint);
    this.rect(x, y + t, t, h - 2 * t, paint);
    this.rect(x + w - t, y + t, t, h - 2 * t, paint);
  }
  hline(x, y, w, paint) {
    this.rect(x, y, w, 1, paint);
  }
  vline(x, y, h, paint) {
    this.rect(x, y, 1, h, paint);
  }
  line(x0, y0, x1, y1, paint, t = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (t === 1) this.set(x0, y0, paint);
      else this.rect(x0 - ((t - 1) >> 1), y0 - ((t - 1) >> 1), t, t, paint);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  disc(cx, cy, r, paint) {
    for (let j = Math.floor(-r); j <= r; j++)
      for (let i = Math.floor(-r); i <= r; i++)
        if (i * i + j * j <= r * r + r * 0.8) this.set(Math.round(cx) + i, Math.round(cy) + j, paint);
  }
  ring(cx, cy, r, paint, t = 1) {
    const ro = r * r + r * 0.8;
    const ri = (r - t) * (r - t) + (r - t) * 0.8;
    for (let j = Math.floor(-r); j <= r; j++)
      for (let i = Math.floor(-r); i <= r; i++) {
        const d = i * i + j * j;
        if (d <= ro && d > ri) this.set(Math.round(cx) + i, Math.round(cy) + j, paint);
      }
  }
  /** Scanline polygon fill. pts = [[x, y], ...] */
  poly(pts, paint) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs = [];
      const sy = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= sy && y1 > sy) || (y1 <= sy && y0 > sy)) xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, paint);
    }
  }

  /**
   * Draw string-art. rows: array of strings; map: { char: paint }. Unmapped chars are transparent.
   */
  sprite(x, y, rows, map, scale = 1, flipX = false) {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const paint = map[row[flipX ? row.length - 1 - c : c]];
        if (paint === undefined || paint === null) continue;
        if (scale === 1) this.set(x + c, y + r, paint);
        else this.rect(x + c * scale, y + r * scale, scale, scale, paint);
      }
    }
  }

  textWidth(str, { font = 's', scale = 1, spacing = 0 } = {}) {
    const f = FONTS[font];
    let w = 0;
    for (const ch of String(str)) w += (f.advance(f.glyph(ch)) + spacing) * scale;
    return Math.max(0, w - (font === 's' ? scale : 0) - spacing * scale);
  }
  textHeight({ font = 's', scale = 1 } = {}) {
    return FONTS[font].height * scale;
  }

  /**
   * opts: font ('s' small 5x7 | 'b' bold 8x8), scale, paint, align ('left'|'center'|'right'),
   *       shadow: { dx, dy, paint }, outline: paint, spacing
   * Returns the x coordinate just past the text.
   */
  text(str, x, y, opts = {}) {
    str = String(str);
    const { font = 's', scale = 1, paint = 0, align = 'left', shadow, outline, spacing = 0 } = opts;
    const f = FONTS[font];
    const width = this.textWidth(str, opts);
    if (align === 'center') x = Math.round(x - width / 2);
    else if (align === 'right') x = Math.round(x - width);
    const pass = (ox, oy, p) => {
      let cx = x + ox;
      for (const ch of str) {
        const g = f.glyph(ch);
        const gw = g.deg ? 4 : font === 's' ? g.width : 8;
        const gh = g.deg ? 4 : f.height;
        for (let r = 0; r < gh; r++)
          for (let c = 0; c < gw; c++)
            if (f.bit(g, c, r)) {
              if (scale === 1) this.set(cx + c, y + oy + r, p);
              else this.rect(cx + c * scale, y + oy + r * scale, scale, scale, p);
            }
        cx += (f.advance(g) + spacing) * scale;
      }
    };
    if (outline !== undefined) {
      const o = Math.max(1, Math.round(scale / 3));
      for (const [ox, oy] of [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, -o], [-o, o], [o, o]])
        pass(ox, oy, outline);
      if (shadow) for (const [ox, oy] of [[-o, 0], [o, 0], [0, -o], [0, o], [o, o]]) pass(ox + shadow.dx, oy + shadow.dy, shadow.paint);
    } else if (shadow) pass(shadow.dx, shadow.dy, shadow.paint);
    pass(0, 0, paint);
    return x + width;
  }

  /** Largest integer scale (<= max) at which `str` fits in `maxWidth`. */
  fitScale(str, maxWidth, { font = 's', max = 8, min = 1, spacing = 0 } = {}) {
    for (let s = max; s > min; s--) if (this.textWidth(str, { font, scale: s, spacing }) <= maxWidth) return s;
    return min;
  }

  invert(x = 0, y = 0, w = this.w, h = this.h) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
        this.data[j * this.w + i] = 255 - this.data[j * this.w + i];
      }
  }

  /**
   * Scale up to device pixels. If the logical canvas times `scale` is smaller than the
   * requested output it is centred on a `margin`-coloured field.
   * rotate: 0 | 90 | 180 | 270 (clockwise), applied last.
   */
  toGray({ scale = 1, outW, outH, margin = 255, rotate = 0 } = {}) {
    const W = outW || this.w * scale;
    const H = outH || this.h * scale;
    const ox = Math.floor((W - this.w * scale) / 2);
    const oy = Math.floor((H - this.h * scale) / 2);
    let out = new Uint8Array(W * H).fill(margin);
    for (let y = 0; y < this.h; y++) {
      const rowStart = (oy + y * scale) * W + ox;
      for (let x = 0; x < this.w; x++) {
        const v = this.data[y * this.w + x];
        out.fill(v, rowStart + x * scale, rowStart + (x + 1) * scale);
      }
      for (let k = 1; k < scale; k++) out.copyWithin(rowStart + k * W, rowStart, rowStart + this.w * scale);
    }
    let w = W;
    let h = H;
    const turns = (((rotate / 90) % 4) + 4) % 4;
    for (let t = 0; t < turns; t++) {
      const r = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[x * h + (h - 1 - y)] = out[y * w + x];
      out = r;
      [w, h] = [h, w];
    }
    return { gray: out, width: w, height: h };
  }

  toPNG(opts) {
    const { gray, width, height } = this.toGray(opts);
    return encodeGrayPNG(gray, width, height);
  }
}
