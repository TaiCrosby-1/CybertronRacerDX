import test from 'node:test';
import assert from 'node:assert/strict';
import { rateHour, exposure, heightRange, rangeLabel, bodyLabel, breakerHeightM, windEffect, RATINGS } from '../src/surf/model.js';
import { SPOT_PRESETS } from '../src/config/spots.js';

const porto = SPOT_PRESETS.find((s) => s.id === 'el-porto');
const seal = SPOT_PRESETS.find((s) => s.id === 'seal-beach-jetty');
const FT = 1 / 3.28084;
const KT = 1 / 1.94384;
const rate = (spot, { ft, period, dir, windKt = 2, windFrom = 70, tide = 3 }, level) =>
  rateHour(spot, { partitions: [{ h: ft * FT, period, dir }], windMs: windKt * KT, windDir: windFrom, tideFt: tide }, level);

test('breaker height grows with both swell height and period', () => {
  assert.ok(breakerHeightM(1, 14) > breakerHeightM(1, 8));
  assert.ok(breakerHeightM(1.5, 10) > breakerHeightM(1, 10));
  assert.equal(breakerHeightM(0, 10), 0);
});

test('swell window: El Porto loves west swell, Seal Beach loves south swell', () => {
  assert.ok(exposure(porto, 275) > 0.95);
  assert.ok(exposure(porto, 180) < 0.5);
  assert.ok(exposure(seal, 185) > 0.95);
  assert.ok(exposure(seal, 290) < 0.3);
  assert.equal(exposure(porto, 20), 0);
});

test('a clean, mid-size, long-period morning rates well', () => {
  const r = rate(porto, { ft: 4, period: 14, dir: 275, windKt: 4, windFrom: 70 });
  assert.ok(r.level >= 6, `expected GOOD or better, got ${RATINGS[r.level].label}`);
  assert.equal(r.wind.kind, 'OFFSHORE');
});

test('the same swell blown out by onshore wind rates much worse', () => {
  const clean = rate(porto, { ft: 4, period: 14, dir: 275, windKt: 3 });
  const blown = rate(porto, { ft: 4, period: 14, dir: 275, windKt: 16, windFrom: 255 });
  assert.equal(blown.wind.kind, 'ONSHORE');
  assert.ok(blown.level <= clean.level - 2);
});

test('tiny surf is FLAT regardless of how clean it is', () => {
  const r = rate(porto, { ft: 0.4, period: 9, dir: 270 });
  assert.equal(r.level, 0);
  assert.ok(['FLAT', '0-1FT'].includes(rangeLabel(r.range)));
  assert.equal(rangeLabel(heightRange(0.2)), 'FLAT');
});

test('short-period windswell rates below long-period groundswell of the same surf height', () => {
  const short = rate(porto, { ft: 4.2, period: 7, dir: 275 });
  const long = rate(porto, { ft: 2.6, period: 15, dir: 275 });
  assert.ok(Math.abs(short.surfFt - long.surfFt) < 1.2);
  assert.ok(long.score > short.score);
});

test('rider level changes what counts as good', () => {
  const big = { ft: 6.5, period: 16, dir: 278 };
  const grom = rate(porto, big, 'grom');
  const adv = rate(porto, big, 'advanced');
  assert.ok(adv.score > grom.score);
  assert.equal(grom.tooBig, true);
  assert.equal(adv.tooBig, false);
});

test('tide outside the preferred band costs a little', () => {
  const mid = rate(porto, { ft: 3.5, period: 12, dir: 270, tide: 3 });
  const high = rate(porto, { ft: 3.5, period: 12, dir: 270, tide: 6.5 });
  assert.ok(high.score < mid.score);
});

test('height ranges read like a surf report', () => {
  assert.deepEqual(heightRange(3.4), { lo: 3, hi: 4 });
  assert.deepEqual(heightRange(2.2), { lo: 2, hi: 3 });
  assert.equal(rangeLabel(heightRange(1.3)), '1-2FT');
  assert.equal(bodyLabel(heightRange(3.4)), 'WAIST-CHEST');
  const big = heightRange(8);
  assert.ok(big.hi > big.lo && big.lo >= 6);
});

test('wind classification follows the way the beach faces', () => {
  assert.equal(windEffect(5, 72, 252).kind, 'OFFSHORE');
  assert.equal(windEffect(5, 252, 252).kind, 'ONSHORE');
  assert.equal(windEffect(5, 162, 252).kind, 'CROSS');
  assert.equal(windEffect(0.5, 252, 252).kind, 'GLASSY');
});
