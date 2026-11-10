# How it works

## Where the numbers come from

| What | Source | Notes |
|---|---|---|
| Swell and wind-wave height, period, direction; sea-surface temperature | [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api) | Hourly, 7 days. Blends wave models including NOAA GFS-Wave. Free for non-commercial use, no key. |
| Wind, gusts, air temperature, cloud, rain, sunrise and sunset | [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | Hourly, 7 days. |
| Tide highs and lows | [NOAA CO-OPS](https://api.tidesandcurrents.noaa.gov/api/prod/) | Official predictions for the station you choose (Santa Monica 9410840, Los Angeles 9410660). The curve between them is the standard half-cosine. |
| Live swell and water temperature | [NOAA NDBC buoys](https://www.ndbc.noaa.gov/) | Santa Monica Bay 46221, San Pedro 46222. Used for the water temperature shown. |
| Surf and beach hazard alerts | [National Weather Service](https://www.weather.gov/documentation/services-web-api) | High surf, rip current, beach hazard, small craft and similar. |

Responses are cached in memory (forecast 30 minutes, buoys 20, tides 6 hours, alerts 15). If a
source fails, the last good copy is used for up to 12 hours and the frame header says
`OLD DATA`. If tides are unavailable the model's sea level stands in. If the forecast itself
cannot be loaded and there is no cached copy, the Kindle gets a `NO SIGNAL` frame with the
reason and tries again in ten minutes.

## From swell to "3-4 FT, FAIR TO GOOD"

This is an open formula in [`src/surf/model.js`](../src/surf/model.js). It is **not** Surfline's
rating and it has not been calibrated against observations yet. It is built to be sensible out
of the box and easy to tune.

**1. How big is it at the beach?** For each swell train the model takes the open-water height
and period and estimates the breaking height with the Komar-Gaughan formula
(`0.39 * g^0.2 * (period * height^2)^0.4`): long-period swell makes much bigger surf than
short-period swell of the same height. That is multiplied by the spot's **exposure** to the
swell's direction (El Porto is wide open to the west and mostly shadowed from the south; Seal
Beach is the reverse), by a global calibration, and by the spot's own **size** setting. Swell
trains combine by energy. The result is rounded the way a surf report reads: "3-4 FT".

**2. How good is it?** Four factors, each from 0 to 1:

- **Size**: how much fun that height is for the chosen rider level. A grom's sweet spot is
  2 to 4 feet; an advanced surfer's is 5 to 10.
- **Period**: 14 seconds and up is ideal; under 8 is weak, crumbly windswell.
- **Wind**: compared with the way the beach faces. Glassy or light offshore is perfect;
  onshore falls away fast above a few knots; strong offshore costs a little.
- **Tide**: full marks inside the spot's preferred band, easing off outside it.

`score = size * (0.2 + 0.8 * wind * (0.5 + 0.5 * period) * tide)`, then mapped to FLAT, VERY
POOR, POOR, POOR TO FAIR, FAIR, FAIR TO GOOD, GOOD or EPIC. Anything under about a foot is FLAT
no matter how clean.

**3. What should we do?** The verdict line looks for the first daylight hour at or above your
alarm threshold: now, later today, tomorrow, or later in the week. If nothing qualifies it says
SLEEP IN, or names the reason when there is one (BLOWN OUT, TOO BIG TODAY).

## Calibrating

Expect the first week to be off. To tune:

- **A spot always reads too big or too small**: move its **Size** slider on the admin page.
- **A spot is wrong only for some swell directions**: edit its **swell window** (pairs of
  direction and strength, for example `200:0.6, 265:1, 300:0.5`).
- **Ratings feel generous or stingy overall**: change `SCORE_STEPS` or `SURF_CALIBRATION` in
  `src/surf/model.js`.
- **Wrong for your surfer**: change the rider level.

`/api/forecast` returns every hour's height, score and factors as JSON, which makes it easy to
compare against what you saw.

Known limits: one model grid point stands in for each beach, so very local effects (the
El Porto canyon, jetties, sandbars) are only captured through the size setting; and the default
spot settings are informed guesses about each break, not measurements.

## The alarm

A morning qualifies when, inside your window (default 5 to 10 am) and in daylight, there are at
least N consecutive hours (default 2) at or above your threshold (default FAIR TO GOOD) that
are not too big for the rider level. Then:

- the frame shows a banner (`DAWN PATROL IS ON!`, then `GO SURF NOW!` during the window), and
  the evening before it shows `SET YOUR ALARM!`;
- optionally the Kindle's frontlight comes on from 45 minutes before the window;
- your phone gets a heads-up the evening before and a wake-up alert that morning, each once.

## The picture

Everything is drawn onto a small canvas of chunky "logical" pixels (309 x 412 on an 11th-gen
Paperwhite) and scaled up four times with hard edges, which is what gives the 8-bit look at
300 dpi. Shades are ordered dither patterns between black and white, which e-ink renders
crisply; the Game Boy theme uses the panel's own flat grays instead. Text is two bitmap fonts:
the IBM PC BIOS 8x8 font and a hand-drawn 5x7. The PNG encoder is a few dozen lines on top of
Node's zlib, so there are no native image libraries to install anywhere.

In every chart, **more ink means better surf** (in dark mode: more light).

## Adding to it

- A new layout: add a file in `src/render/layouts/`, register it in `src/render/index.js` and
  in `LAYOUTS` in `src/config/defaults.js`.
- A new theme: add an entry in `src/render/themes.js` (`THEME_INFO` plus any panel style).
- A new spot preset: `src/config/spots.js`.
