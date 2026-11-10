import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { normalizeConfig, THEMES, LAYOUTS } from '../src/config/defaults.js';
import { DEVICES } from '../src/config/devices.js';
import { demoRaw, SCENARIOS } from '../src/data/demo.js';
import { buildForecast } from '../src/surf/forecast.js';
import { renderFrame, renderMessage } from '../src/render/index.js';
import { Canvas, dither } from '../src/render/canvas.js';
import { encodeGrayPNG } from '../src/render/png.js';

/** Minimal PNG reader: enough to prove the file is what a Kindle expects. */
function readPNG(buf) {
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let off = 8;
  const chunks = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    chunks.push({ type: buf.toString('latin1', off + 4, off + 8), data: buf.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  const ihdr = chunks[0].data;
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  return { width, height, bitDepth: ihdr[8], colorType: ihdr[9], interlace: ihdr[12], raw, types: chunks.map((c) => c.type) };
}

const { config } = normalizeConfig({});
const at = (hour, min = 0) => Date.UTC(2026, 10, 14, hour + 8, min);
const forecast = (scenario, now) => buildForecast(config, demoRaw(config, now, scenario), now);

test('PNG encoder writes 8-bit grayscale, no alpha, no interlace', () => {
  const gray = new Uint8Array(6).map((_, i) => i * 50);
  const png = readPNG(encodeGrayPNG(gray, 3, 2));
  assert.equal(png.width, 3);
  assert.equal(png.height, 2);
  assert.equal(png.bitDepth, 8);
  assert.equal(png.colorType, 0);
  assert.equal(png.interlace, 0);
  assert.deepEqual(png.types, ['IHDR', 'IDAT', 'IEND']);
  assert.deepEqual([...png.raw], [0, 0, 50, 100, 0, 150, 200, 250]);
});

test('canvas scales with hard pixels and rotates', () => {
  const c = new Canvas(2, 1, 255);
  c.set(0, 0, 0);
  const up = c.toGray({ scale: 2 });
  assert.deepEqual([...up.gray], [0, 0, 255, 255, 0, 0, 255, 255]);
  const flipped = c.toGray({ scale: 1, rotate: 180 });
  assert.deepEqual([...flipped.gray], [255, 0]);
  assert.equal(c.textWidth('AB', { font: 'b' }), 16);
  assert.equal(typeof dither(8), 'function');
  assert.equal(dither(0), 255);
  assert.equal(dither(16), 0);
});

test('every layout x theme x mode renders at the exact device size', () => {
  const f = forecast('good', at(7, 30));
  for (const layout of LAYOUTS)
    for (const theme of THEMES)
      for (const mode of ['light', 'dark']) {
        const out = renderFrame(config, f, { layout, theme, mode });
        const png = readPNG(out.png);
        assert.equal(png.width, 1236, `${layout}/${theme}/${mode}`);
        assert.equal(png.height, 1648);
        assert.equal(png.colorType, 0);
        const values = new Set(png.raw);
        assert.ok(values.has(0) && values.has(255), 'uses both ink and paper');
      }
});

test('every scenario and time of day renders on every supported screen', () => {
  for (const scenario of Object.keys(SCENARIOS))
    for (const hour of [4.5, 7, 13, 21]) {
      const f = forecast(scenario, at(Math.floor(hour), (hour % 1) * 60));
      for (const [id, d] of Object.entries(DEVICES)) {
        const out = renderFrame(config, f, { width: d.width, height: d.height, battery: 42 });
        const png = readPNG(out.png);
        assert.equal(png.width, d.width, `${scenario}@${hour} on ${id}`);
        assert.equal(png.height, d.height);
      }
    }
});

test('auto mode goes dark at night; Game Boy theme uses flat mid-grays', () => {
  assert.equal(renderFrame(config, forecast('good', at(21)), {}).dark, true);
  assert.equal(renderFrame(config, forecast('good', at(11)), {}).dark, false);
  const png = readPNG(renderFrame(config, forecast('fair', at(11)), { theme: 'gameboy' }).png);
  const values = new Set(png.raw);
  assert.ok(values.has(0x55) || values.has(0xaa));
  for (const v of values) assert.ok([0, 0x55, 0xaa, 255].includes(v), `unexpected gray ${v}`);
});

test('one spot, eight spots, metric units and a long title all still render', () => {
  const { config: one } = normalizeConfig({ spots: [config.spots[0]], units: { height: 'm', wind: 'kts', temp: 'C' }, title: 'A VERY LONG FRAME TITLE' });
  const { config: many } = normalizeConfig({ spots: [...config.spots, ...config.spots].map((s, i) => ({ ...s, id: `${s.id}-${i}` })) });
  for (const cfg of [one, many])
    for (const layout of LAYOUTS) {
      const f = buildForecast(cfg, demoRaw(cfg, at(8), 'building'), at(8));
      assert.equal(readPNG(renderFrame(cfg, f, { layout }).png).width, 1236);
    }
});

test('error frame renders', () => {
  const out = renderMessage(config, 'NO SIGNAL', ['open-meteo.com: fetch failed with a long explanation that needs wrapping across lines'], { now: at(9) });
  assert.equal(readPNG(out.png).height, 1648);
});
