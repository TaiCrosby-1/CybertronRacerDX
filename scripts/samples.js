// Render sample frames from synthetic data (no network): node scripts/samples.js [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { normalizeConfig } from '../src/config/defaults.js';
import { loadRaw } from '../src/data/index.js';
import { buildForecast } from '../src/surf/forecast.js';
import { renderFrame } from '../src/render/index.js';

const outDir = process.argv[2] || 'docs/samples';
fs.mkdirSync(outDir, { recursive: true });
const { config } = normalizeConfig({});

// a fixed "now" so samples are reproducible: 2026-11-14 local time
const at = (hour, min = 0) => Date.UTC(2026, 10, 14, hour + 8, min);

const shots = [
  ['hero-mac-good-morning', { demo: 'good', now: at(6, 40) }, {}],
  ['hero-mac-epic-dawn', { demo: 'epic', now: at(7, 10) }, {}],
  ['hero-mac-night-building', { demo: 'building', now: at(20, 30) }, {}],
  ['hero-gameboy-fair', { demo: 'fair', now: at(9, 30) }, { theme: 'gameboy' }],
  ['hero-arcade-epic', { demo: 'epic', now: at(8, 0) }, { theme: 'arcade', mode: 'dark' }],
  ['hero-outrun-good', { demo: 'good', now: at(16, 30) }, { theme: 'outrun', mode: 'dark' }],
  ['hero-mac-flat', { demo: 'flat', now: at(10, 0) }, {}],
  ['hero-mac-stormy', { demo: 'stormy', now: at(13, 0) }, {}],
  ['hero-pw4-poor', { demo: 'poor', now: at(11, 0) }, { width: 1072, height: 1448 }],
  ['grid-mac-good', { demo: 'good', now: at(7, 30) }, { layout: 'grid' }],
  ['glance-mac-epic', { demo: 'epic', now: at(7, 30) }, { layout: 'glance' }],
  ['glance-outrun-night', { demo: 'building', now: at(21, 0) }, { layout: 'glance', theme: 'outrun' }],
];

const only = process.argv[3];
for (const [name, data, opts] of shots) {
  if (only && !name.includes(only)) continue;
  const raw = await loadRaw(config, data);
  const forecast = buildForecast(config, raw, data.now);
  const { png } = renderFrame(config, forecast, { battery: 87, ...opts });
  fs.writeFileSync(path.join(outDir, `${name}.png`), png);
  console.log(name, png.length, 'bytes');
}
