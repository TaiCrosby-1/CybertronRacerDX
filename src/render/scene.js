// The hero illustration: a little procedural beach scene that changes with the surf.
// Wave size tracks the forecast height, the sky tracks time of day and cloud cover,
// and a surfer shows up when it is actually worth paddling out.
import { dither } from './canvas.js';
import { SPRITES } from './sprites.js';
import { clamp } from '../util.js';

// deterministic pseudo-random so the same forecast always renders the same picture
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Catmull-Rom through the points, `n` samples per segment. */
function smooth(pts, n = 8) {
  const out = [];
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function starburst(c, cx, cy, rOut, rIn, points, paint) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? rIn : rOut;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  c.poly(pts, paint);
}

/**
 * s: { surfFt, level, isNight, sunFrac (0..1 through the day, null at night), cloud, code, windKind, go }
 */
export function drawScene(c, box, s, theme) {
  const { x, y, w, h } = box;
  const outrun = theme.scene === 'outrun';
  const dark = theme.dark || outrun;
  const sky = dark ? 0 : 255;
  const ink = dark ? 255 : 0;
  const sh = (l) => dither(l, ink, sky);
  const rand = rng(1234 + Math.round(s.surfFt * 10));

  c.setClip(x, y, w, h);
  c.rect(x, y, w, h, sky);

  const sandH = Math.max(6, Math.round(h * 0.1));
  const horizon = y + Math.round(h * 0.44);
  const yb = y + h - sandH - 1; // waterline

  // --- sky -------------------------------------------------------------------
  if (s.isNight || outrun) {
    for (let i = 0; i < Math.round(w * 0.16); i++) {
      const sx = x + Math.floor(rand() * w);
      const sy = y + Math.floor(rand() * (horizon - y - 4));
      c.set(sx, sy, ink);
      if (rand() > 0.82) {
        c.set(sx + 1, sy, ink);
        c.set(sx, sy + 1, ink);
        c.set(sx - 1, sy, ink);
        c.set(sx, sy - 1, ink);
      }
    }
  }
  const sunX = x + Math.round(w * 0.6);
  if (outrun) {
    const r = Math.round(h * 0.27);
    const cy = horizon - Math.round(r * 0.35);
    c.disc(sunX, cy, r, ink);
    for (let k = 0, yy = cy - Math.round(r * 0.35), gap = 1; yy < cy + r; k++, yy += gap + 2, gap = Math.min(3, gap + (k % 2))) c.rect(sunX - r, yy, r * 2 + 1, gap, sky);
  } else if (s.isNight) {
    c.sprite(sunX - 7, y + 5, SPRITES.moon, { '#': ink }, 2);
  } else {
    const f = clamp(s.sunFrac ?? 0.5);
    const r = Math.max(6, Math.round(h * 0.11));
    const cy = horizon - Math.round(Math.sin(Math.PI * f) * (horizon - y - r - 6)) - 1;
    const cx = x + Math.round(w * (0.5 - 0.1 * Math.cos(Math.PI * f)));
    if ((s.cloud ?? 0) < 75)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r0 = r + 3;
        const r1 = r + (i % 2 ? 6 : 9);
        c.line(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, ink);
      }
    c.disc(cx, cy, r, ink);
    c.disc(cx, cy, r - 1, dark ? ink : sky);
  }
  const clouds = (s.cloud ?? 0) > 75 ? 3 : (s.cloud ?? 0) > 40 ? 2 : (s.cloud ?? 0) > 15 ? 1 : 0;
  const cloudAt = [[0.56, 0.05, 2], [0.14, 0.12, 2], [0.36, 0.02, 1]];
  for (let i = 0; i < clouds; i++) {
    const [fx, fy, sc] = cloudAt[i];
    const cx = x + Math.round(w * fx);
    const cy = y + Math.round(h * fy) + 2;
    c.sprite(cx, cy, SPRITES.cloud, { '#': ink, o: sky }, sc);
    if ((s.code ?? 0) >= 51) for (let d = 0; d < 5; d++) c.line(cx + 4 + d * 5 * sc * 0.5, cy + 7 * sc, cx + 1 + d * 5 * sc * 0.5, cy + 7 * sc + 5, ink);
  }

  // --- sea -------------------------------------------------------------------
  c.rect(x, horizon, w, yb - horizon + 1, sky);
  c.hline(x, horizon, w, ink);
  if (outrun) {
    for (let k = 0, yy = horizon + 2, gap = 2; yy < y + h; k++, yy += gap, gap += 2) c.hline(x, yy, w, ink);
    for (let i = -8; i <= 8; i++) c.line(sunX + i * 5, horizon, sunX + i * w * 0.2, y + h, ink);
  } else {
    c.rect(x, horizon + 1, w, 2, sh(6));
    for (let k = 0, yy = horizon + 5, gap = 3; yy < yb; k++, yy += gap, gap += 1) {
      const off = Math.floor(rand() * 9);
      for (let xx = x - off; xx < x + w; xx += 11 + (k % 3) * 3) c.hline(xx, yy, 5 + (k % 2) * 2, ink);
    }
  }

  // --- the wave ----------------------------------------------------------------
  // Drawn in "wave units": u runs along the beach, v is height, both in multiples of A.
  const SX = 1.12;
  const maxA = Math.min(h * 0.72, (w * 0.86) / (3.2 * SX));
  const A = s.surfFt < 0.9 ? 0 : Math.round(clamp(6 + s.surfFt * 4.1, 9, maxA));
  if (!A) {
    // lake mode: a couple of lazy ripples and some Zs
    for (let i = 0; i < 3; i++) c.hline(x + 10 + i * 34, yb - 3 - (i % 2) * 3, 16, ink);
    c.sprite(x + Math.round(w * 0.16), horizon - 22, SPRITES.zzz, { '#': ink }, 2);
  } else {
    const ox = x - Math.round(A * 0.12);
    const P = ([u, v]) => [ox + u * A * SX, yb - v * A];
    const topEdge = smooth([[0, 0.5], [0.45, 0.8], [0.95, 1.0], [1.45, 0.97], [1.8, 0.8], [1.93, 0.56]]);
    const underLip = smooth([[1.93, 0.56], [1.72, 0.7], [1.44, 0.73], [1.22, 0.56], [1.2, 0.3], [1.45, 0.12], [1.95, 0.05], [2.6, 0.09], [3.2, 0]]);
    c.poly([...topEdge, ...underLip, [0, 0]].map(P), ink);
    // the hollow under the lip
    c.poly(smooth([[1.9, 0.5], [1.7, 0.66], [1.46, 0.67], [1.29, 0.54], [1.28, 0.32], [1.5, 0.17], [1.86, 0.12]]).map(P), sh(5));
    // streaks up the face
    for (let k = 0; k < 3; k++) {
      const line = smooth([[0.12 + k * 0.33, 0.06], [0.42 + k * 0.33, 0.42], [0.86 + k * 0.26, 0.8 - k * 0.05]], 14);
      line.forEach((pt, i) => {
        if (i % 3 !== 2) c.set(...P(pt).map(Math.round), sky);
      });
    }
    // foam along the crest, getting chunkier toward the lip
    const fr = Math.max(1, A * 0.075);
    topEdge.forEach((pt, i) => {
      if (i % 2) return;
      const [px, py] = P(pt);
      const r = fr * (0.7 + 0.6 * (i / topEdge.length)) + rand() * 0.8;
      c.disc(px, py - r * 0.3, r + 1, ink);
      c.disc(px, py - r * 0.3, r, sky);
    });
    // drips off the lip and whitewater at the base
    const [tx, ty] = P([1.93, 0.56]);
    for (let i = 0; i < 5; i++) c.set(tx - 1 + rand() * 4, ty + 2 + rand() * A * 0.22, ink);
    for (let i = 0; i < 6; i++) {
      const [px, py] = P([rand() * 1.1, 0.02 + rand() * 0.1]);
      const r = fr * (1.1 + rand());
      c.disc(px, py, r + 1, ink);
      c.disc(px, py, r, sky);
    }
    // offshore wind: spray blowing back off the top
    if (s.windKind === 'OFFSHORE' || s.windKind === 'CROSS-OFF')
      for (let i = 0; i < 18; i++) c.set(...P([0.3 + rand() * 1.3, 1.08 + rand() * 0.3]).map(Math.round), ink);
    // somebody on it
    if (s.level >= 4 && A >= 16) {
      const sp = SPRITES.surfer;
      const [sx, sy] = P([2.02, 0.1]).map(Math.round);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.sprite(sx + dx, sy - sp.length + dy, sp, { '#': sky });
      c.sprite(sx, sy - sp.length, sp, { '#': ink });
    }
  }

  // --- beach -----------------------------------------------------------------
  c.rect(x, yb + 1, w, sandH + 1, sky);
  for (let px = x; px < x + w; px++) c.set(px, yb + 1 + Math.round(Math.sin(px * 0.35) * 0.8), ink);
  c.rect(x, yb + 3, w, sandH, sh(2));
  if (!outrun || true) {
    const p = SPRITES.palm;
    const sc = h >= 78 ? 2 : 1;
    const px = x + w - 24 * sc + (sc === 2 ? 6 : 0);
    const py = y + h - p.length * sc - 1;
    c.sprite(px, py, p, { '#': ink, o: outrun ? ink : sh(5) }, sc);
  }

  // --- callout -----------------------------------------------------------------
  if (s.go) {
    const r = Math.round(Math.min(w, h) * 0.2);
    const cx = x + w - r - 3;
    const cy = y + r + 3;
    starburst(c, cx, cy, r + 1, r * 0.72, 14, sky);
    starburst(c, cx, cy, r, r * 0.7, 14, ink);
    const sc = c.fitScale('GO!', r * 1.25, { font: 'b', max: 3 });
    c.text('GO!', cx + 1, cy - 4 * sc, { font: 'b', scale: sc, paint: sky, align: 'center' });
  }
  c.clearClip();
}
