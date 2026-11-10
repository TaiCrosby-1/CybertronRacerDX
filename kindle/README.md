# What goes on the Kindle

Full instructions: [`../docs/KINDLE_SETUP.md`](../docs/KINDLE_SETUP.md).

```
dawnpatrol/            copy to the top level of the Kindle drive
  config.sh            set SERVER_URL here
  dawnpatrol.sh        the client: download, draw, sleep, repeat
  start.sh / stop.sh
documents/             copy these three into the Kindle's documents folder
  Dawn Patrol Probe.sh   read-only report about the device (run this first)
  Dawn Patrol Test.sh    one download and draw, nothing else changes
  Dawn Patrol Start.sh   start the frame
```

The client is adapted from [kindle-dash](https://github.com/pascalw/kindle-dash) and
[kindle-dash-pw3](https://github.com/pusi77/kindle-dash-pw3) (MIT, see `LICENSE-kindle-dash`).
It has been exercised against the server with simulated Kindle commands but has not run on a
real device yet.

Hold the power button for about 40 seconds to reboot the Kindle back to normal at any time.
