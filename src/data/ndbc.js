// NOAA National Data Buoy Center realtime observations (https://www.ndbc.noaa.gov).
// Plain-text tables, newest row first, "MM" = missing.
import { getText } from './http.js';

function parseTable(text, maxRows = 16) {
  const lines = text.split('\n').filter(Boolean);
  const header = lines[0].replace(/^#/, '').trim().split(/\s+/);
  const rows = [];
  for (const line of lines.slice(2, 2 + maxRows)) {
    const cells = line.trim().split(/\s+/);
    const row = {};
    header.forEach((h, i) => (row[h] = cells[i]));
    row.ts = Date.UTC(+row.YY, +row.MM - 1, +row.DD, +row.hh, +row.mm);
    rows.push(row);
  }
  return rows;
}

const SWD = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };

/** Newest non-missing numeric value of a column. */
function latest(rows, col) {
  for (const r of rows) {
    const v = r[col];
    if (v !== undefined && v !== 'MM' && !Number.isNaN(Number(v))) return { v: Number(v), ts: r.ts };
  }
  return null;
}

/**
 * @returns { id, ts, waveM, dominantPeriod, meanDir, waterC, airC, windMs, windDir, swellM, swellPeriod, swellDir }
 */
export async function fetchBuoy(id) {
  const base = `https://www.ndbc.noaa.gov/data/realtime2/${id}`;
  const [std, spec] = await Promise.all([
    getText(`${base}.txt`),
    getText(`${base}.spec`).catch(() => null), // not every buoy has spectral summaries
  ]);
  const rows = parseTable(std);
  if (!rows.length) throw new Error(`NDBC ${id}: empty`);
  const out = { id, ts: rows[0].ts };
  const pick = (key, col) => {
    const l = latest(rows, col);
    if (l) out[key] = l.v;
  };
  pick('waveM', 'WVHT');
  pick('dominantPeriod', 'DPD');
  pick('meanDir', 'MWD');
  pick('waterC', 'WTMP');
  pick('airC', 'ATMP');
  pick('windMs', 'WSPD');
  pick('windDir', 'WDIR');
  if (spec) {
    const srows = parseTable(spec);
    const sw = latest(srows, 'SwH');
    const sp = latest(srows, 'SwP');
    if (sw) out.swellM = sw.v;
    if (sp) out.swellPeriod = sp.v;
    const dir = srows.find((r) => r.SwD && r.SwD !== 'MM')?.SwD;
    if (dir in SWD) out.swellDir = SWD[dir];
  }
  return out;
}
