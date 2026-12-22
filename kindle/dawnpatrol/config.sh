#!/bin/sh
# Dawn Patrol Kindle settings. Plain KEY=value, read by dawnpatrol.sh at start.
# Edit this file over USB (it lives in the "dawnpatrol" folder on the Kindle drive),
# then tap "Dawn Patrol Start" again.

# Where your Dawn Patrol server lives. No trailing slash.
SERVER_URL="https://YOUR-SERVER.example.com"

# Only if you set KINDLE_TOKEN on the server. Leave empty otherwise.
KINDLE_TOKEN=""

# Everything below is optional. The server's admin page decides how often to refresh,
# when to sleep through the night and whether to light the screen.

# Flash the whole screen clean every N refreshes (e-ink ghosts a little otherwise).
FULL_REFRESH_EVERY=4

# auto  = suspend between refreshes on battery, stay awake while on a charger
# never = never suspend (use if your Kindle does not wake up reliably; needs a charger)
SUSPEND=auto

# Seconds to wait for Wi-Fi after waking.
WIFI_TIMEOUT=45

# Reading light. -1 lets the server decide (and otherwise leaves it alone).
# A number 0-24 holds the light at that level and keeps it from fading (nice for a bedside
# frame): 0 = off, ~4-6 = soft glow, 24 = brightest. Needs a charger for an always-on light.
FRONTLIGHT=-1

# Leave empty to auto-detect. Set by hand if the probe report says otherwise.
#SCREEN_W=1236
#SCREEN_H=1648
#RTC=/sys/class/rtc/rtc0/wakealarm
