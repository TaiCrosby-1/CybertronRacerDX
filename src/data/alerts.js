// NWS active alerts for a point (https://api.weather.gov). Only beach/ocean-relevant ones.
import { getJSON } from './http.js';

const RELEVANT = /surf|rip current|beach hazard|coastal flood|small craft|gale|tsunami|hazardous seas|wind advisory|high wind|dense fog|storm/i;
const SEVERITY = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };

/** @returns [{ event, severity, ends, headline }] most severe first */
export async function fetchAlerts(lat, lon) {
  const json = await getJSON(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, {
    headers: { Accept: 'application/geo+json' },
  });
  return (json.features || [])
    .map((f) => f.properties)
    .filter((p) => p && RELEVANT.test(p.event || ''))
    .map((p) => ({
      event: String(p.event).toUpperCase(),
      severity: SEVERITY[p.severity] ?? 0,
      ends: p.ends || p.expires ? Date.parse(p.ends || p.expires) : null,
      headline: p.headline || '',
    }))
    .sort((a, b) => b.severity - a.severity);
}
