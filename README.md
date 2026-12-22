# Dawn Patrol

A bedside surf report for a jailbroken Kindle. A small server pulls NOAA and Open-Meteo data
every half hour, rates each beach hour by hour, and draws an 8-bit pixel-art dashboard as a
grayscale PNG. The Kindle does nothing but download that picture and show it, so it sips
battery and never needs touching. Glance at it from bed and you know whether to get up.

| Morning, alarm live | After dark: tomorrow | Across-the-room layout |
|---|---|---|
| ![Hero layout, epic morning](docs/samples/hero-mac-epic-dawn.png) | ![Hero layout at night](docs/samples/hero-mac-night-building.png) | ![Glance layout](docs/samples/glance-mac-epic.png) |

More samples (Game Boy, arcade and outrun themes, grid layout, flat and stormy days) are in
[`docs/samples`](docs/samples).

## What it shows

- **A rating you can read from across the room**: FLAT to EPIC, with a seven-step meter, the
  surf height ("3-4 FT, waist-chest"), and a one-line verdict: GO NOW, GO AT 3PM,
  TOMORROW 6AM, SLEEP IN, BLOWN OUT.
- **Today hour by hour**: bars for surf height, shaded by rating (darker is better), wind
  arrows and speeds (onshore wind is highlighted), the tide curve, and the best window bracketed.
- **The next days** and **every other spot** at a glance.
- **Air and water temperature**, tides, sunrise and sunset, and National Weather Service surf
  and beach hazard alerts.
- **After sunset the whole frame switches to tomorrow morning**, because nobody at bedtime
  cares what the surf is doing in the dark.
- **Surf alarm**: when a morning meets your bar, the frame shows a banner, can turn on the
  Kindle's light, and sends a push to your phone (the evening before and again at wake-up).

Default spots are El Porto, Manhattan Beach, RAT Beach and the Seal Beach jetty. Add, remove,
reorder and calibrate spots on the admin page.

## Try it in two minutes

Needs Node 20 or newer. There is nothing to install.

```sh
npm start                       # http://localhost:8787/admin/
node scripts/render.js out.png  # or just render one frame to a file
npm test
```

The admin page shows a live preview and has demo conditions (epic, flat, stormy...) so you can
see every state without waiting for the ocean.

## Where things stand

Built and verified here:

- Live data from every source, the rating model, all layouts and themes, the admin page (driven
  in a real browser at desktop and phone widths), and the Kindle client run end to end against
  the server with simulated Kindle commands. 39 automated tests pass.

Not yet done, because it needs your hands or your accounts:

1. **Jailbreak the Kindle and install the client**: [`docs/KINDLE_SETUP.md`](docs/KINDLE_SETUP.md).
   The Kindle scripts have never run on a real device. The guide starts with a read-only probe
   and a single-shot test so surprises show up safely.
2. **Deploy the server somewhere it stays up**: [`docs/HOSTING.md`](docs/HOSTING.md).
   The Vercel build has been tested locally with live data, but nothing has been deployed yet.
3. **Calibrate**: the ratings come from an open formula, not from Surfline. Compare the frame
   with the water for a week and nudge each spot's size slider. See
   [`docs/HOW_IT_WORKS.md`](docs/HOW_IT_WORKS.md).

## Layout

```
src/app.js            every HTTP route, as one (Request) -> Response function
src/server.js         node:http host (local, Docker, Cloud Run)
api/index.js          Vercel entry point
src/data/             Open-Meteo, NOAA tides, NDBC buoys, NWS alerts, demo data
src/surf/             rating model, forecast builder, alarm, refresh plan
src/render/           canvas, bitmap fonts, PNG encoder, themes, scene art, layouts
src/store/            settings storage: file, Upstash Redis, Cloud Storage
public/admin/         the admin page
kindle/               what goes on the Kindle
docs/                 spec, Kindle setup, hosting, how the rating works
```

The brief this was built from is in [`docs/SPEC.md`](docs/SPEC.md).

## Credits

- Kindle client mechanics adapted from [kindle-dash](https://github.com/pascalw/kindle-dash) by
  Pascal Widdershoven and [kindle-dash-pw3](https://github.com/pusi77/kindle-dash-pw3) by Andrea
  Pusineri (MIT).
- 8x8 font from [font8x8](https://github.com/dhepper/font8x8) (public domain, after the IBM PC
  BIOS font).
- Data: [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/), [NOAA NDBC](https://www.ndbc.noaa.gov/),
  [National Weather Service](https://www.weather.gov/documentation/services-web-api) and
  [Open-Meteo](https://open-meteo.com/) (free for non-commercial use).

MIT licensed.
