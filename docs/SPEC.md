# Dawn Patrol: the brief

This is the original request, tightened into a spec. It records what was asked, the decisions
made where the request left room, and what was added.

## Goal

An always-on bedside frame, running on a hacked Kindle Paperwhite, that answers one question
for a kid waking up: **is the surf worth getting up for, and when?** It must be readable at a
glance, look like 1980s pixel art, and need no interaction.

## Decisions

| Question in the request | Decision | Why |
|---|---|---|
| Render on the Kindle, or push a picture to it? | The server renders a PNG; the Kindle only downloads and displays it. | A Paperwhite's browser and CPU are weak and awake time costs battery. Every proven Kindle dashboard project works this way. |
| Reinvent the Kindle side, or build on something proven? | Build on kindle-dash and its Paperwhite port, and also speak the TRMNL server protocol so those maintained clients work unmodified. | The device side is the risky part; reuse what already runs on real Kindles. |
| How often to update? | Every 30 minutes by default (15 to 120 selectable), asleep overnight. | Forecast models update a few times a day; 30 minutes keeps tide and wind current and gives weeks of battery. |
| Where does data come from? | NOAA tide predictions, NOAA buoys, National Weather Service alerts, and Open-Meteo's marine and weather models (which include NOAA's GFS-Wave). All free, no keys. | Public, reliable, and no scraping of anyone's website. |
| How is the "rating" produced? | An open, tunable formula: swell size, period and direction against each beach's exposure, wind against the way the beach faces, and tide. | Surfline's ratings are proprietary. The formula is documented and each spot has a calibration slider. |
| Where to host? | Anything that runs Node: Vercel plus a free Upstash database is the default recommendation; Cloud Run plus a storage bucket is fully supported; so is a laptop or a Raspberry Pi. | The request named Vercel, GCS and Cloud Run without choosing. The server has no dependencies, so it is not tied to any of them. |
| Does the Kindle need a touch UI? | No. All control is on the admin web page. | The request said this was optional; a frame that never needs touching is simpler and more robust. |
| What is the "alarm clock"? | A banner on the frame, optionally the Kindle's frontlight, and a push notification to a phone. | Paperwhites have no speaker, so the audible part has to be a phone. |

## Requirements

**The frame**

1. One image, portrait, exactly the Kindle's resolution, 8-bit grayscale.
2. Featured spot: rating word, rating meter, surf height, verdict line, swell, wind, tide,
   air and water temperature.
3. The day hour by hour from morning to evening: surf height, rating, wind direction and
   speed, tide.
4. The next two to five days.
5. All other configured spots in compact form.
6. A special callout when it is a great time to surf.
7. 1980s pixel art: chunky pixels, bitmap fonts, dithering. Large, clean graphics.
8. Selectable styles and layouts; light, dark and automatic (dark after sunset).

**The admin page**

9. Add, remove, reorder and tune beaches.
10. Choose layout, style, light/dark, units, refresh schedule.
11. Configure the surf alarm: threshold, hours, days, spots, how to be told.
12. Live preview before saving.

**The system**

13. Free to run. No API keys. Survives a data source being down.
14. The Kindle is a dumb display on a schedule the server controls.

## Added beyond the request

- **Bedtime mode**: after sunset the frame is about tomorrow morning, not the dark present.
- **A verdict line** (GO NOW, GO AT 3PM, SLEEP IN, BLOWN OUT, TOO BIG TODAY) so the answer is
  words, not a chart to interpret.
- **Rider level** (grom, intermediate, advanced): the same waves rate differently for a kid.
- **Per-spot calibration** and editable swell windows, tide bands, buoys and tide stations.
- **Hazard alerts** from the National Weather Service along the bottom of the frame.
- **Live buoy water temperature** instead of only the modelled value.
- **Battery level and last check-in** of the Kindle reported back to the admin page.
- **Server-controlled Kindle schedule**, including sleeping through the night.
- **A readable error frame** if data cannot be loaded, instead of a stale or blank screen.
- **Demo conditions and time travel** in the preview, to see every state on demand.
- **Three ways to connect a Kindle**, including a no-jailbreak browser page for a first look.

## Not included

- Webcam images, crowd estimates, or anything scraped from surf-report sites.
- Landscape orientation (upside-down mounting is supported).
- Sound from the Kindle itself.
