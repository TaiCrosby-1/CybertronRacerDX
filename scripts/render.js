// Render one frame to a file, no server needed.
//   node scripts/render.js frame.png                       live data, default settings
//   node scripts/render.js frame.png --config my.json      your own settings
//   node scripts/render.js frame.png --demo epic --theme outrun --layout glance --mode dark
import fs from 'node:fs';
import { normalizeConfig } from '../src/config/defaults.js';
import { loadRaw } from '../src/data/index.js';
import { buildForecast } from '../src/surf/forecast.js';
import { renderFrame } from '../src/render/index.js';

const args = process.argv.slice(2);
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'frame.png';
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const stored = flag('config') ? JSON.parse(fs.readFileSync(flag('config'), 'utf8')) : {};
const { config, errors } = normalizeConfig(stored);
for (const e of errors) console.warn('config:', e);

const raw = await loadRaw(config, { demo: flag('demo') || null });
const forecast = buildForecast(config, raw);
for (const w of forecast.errors) console.warn('data:', w);
const { png, width, height } = renderFrame(config, forecast, {
  theme: flag('theme'),
  mode: flag('mode'),
  layout: flag('layout'),
  width: flag('width') ? Number(flag('width')) : undefined,
  height: flag('height') ? Number(flag('height')) : undefined,
});
fs.writeFileSync(out, png);
console.log(`${out}: ${width}x${height}, ${png.length} bytes`);
