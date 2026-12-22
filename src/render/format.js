// Unit-aware text for the frame.
import { cToF, compass, MS_TO_KPH, MS_TO_KTS, MS_TO_MPH, M_TO_FT } from '../util.js';

export function makeFormat(units) {
  const metric = units.height === 'm';
  return {
    units,
    /** { lo, hi } in feet -> "3-4" (number part only) */
    range(r) {
      if (r.hi === 0) return 'FLAT';
      if (!metric) return `${r.lo}-${r.hi}`;
      const m = (ft) => (ft / M_TO_FT).toFixed(1).replace(/^0\./, '.');
      return `${m(r.lo)}-${m(r.hi)}`;
    },
    heightUnit: metric ? 'M' : 'FT',
    rangeWithUnit(r) {
      return r.hi === 0 ? 'FLAT' : `${this.range(r)}${this.heightUnit}`;
    },
    /** metres -> "3.3FT" */
    height(m) {
      if (m === null || m === undefined) return '--';
      return metric ? `${m.toFixed(1)}M` : `${(m * M_TO_FT).toFixed(1)}FT`;
    },
    /** feet (tide) -> "4.5FT" */
    tide(ft) {
      if (ft === null || ft === undefined) return '--';
      return metric ? `${(ft / M_TO_FT).toFixed(1)}M` : `${ft.toFixed(1)}FT`;
    },
    tideNum(ft) {
      return metric ? (ft / M_TO_FT).toFixed(1) : ft.toFixed(1);
    },
    windNum(ms) {
      const k = units.wind === 'kts' ? MS_TO_KTS : units.wind === 'kph' ? MS_TO_KPH : MS_TO_MPH;
      return Math.round((ms || 0) * k);
    },
    windUnit: units.wind.toUpperCase(),
    wind(ms) {
      return `${this.windNum(ms)}${this.windUnit}`;
    },
    // "18-38" when the gust is notably stronger, otherwise just "18"
    windGust(ms, gust) {
      const w = this.windNum(ms);
      const g = this.windNum(gust);
      return g >= w + 6 ? `${w}-${g}` : `${w}`;
    },
    temp(c) {
      if (c === null || c === undefined) return '--°';
      return `${Math.round(units.temp === 'C' ? c : cToF(c))}°`;
    },
    dir: (deg) => compass(deg, 16),
    dir8: (deg) => compass(deg, 8),
  };
}
