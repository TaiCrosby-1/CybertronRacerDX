#!/bin/sh
# Dawn Patrol Kindle client: download the surf frame, draw it, sleep, repeat.
#
# The device mechanics (stopping the UI, RTC wake, Wi-Fi handling, clean exit) are adapted
# from kindle-dash by Pascal Widdershoven and its Paperwhite port by Andrea Pusineri
# (https://github.com/pusi77/kindle-dash-pw3), both MIT licensed. See kindle/LICENSE-kindle-dash.
# The difference: the server tells the Kindle how long to sleep, so there is no scheduler
# binary to cross-compile, and the schedule is edited on the admin web page.
#
# Usage: dawnpatrol.sh         daemon: stops the Kindle UI, refreshes on the server's schedule
#        dawnpatrol.sh once    one download + draw, nothing else touched (safe first test)
#
# NOTE: written against documented behaviour of Paperwhite 3/4/5 firmware but not yet run
# on real hardware. Run the probe and the "once" test first. Holding the power button for
# about 40 seconds reboots the Kindle back to its normal UI no matter what.

DIR="$(cd "$(dirname "$0")" && pwd)"
PNG="$DIR/frame.png"
HDR="$DIR/frame.headers"
STOP_FILE="$DIR/STOP"

# shellcheck source=/dev/null
[ -f "$DIR/config.sh" ] && . "$DIR/config.sh"

SERVER_URL=${SERVER_URL%/}

# This Kindle's built-in security certificates date from its firmware (2018 on a Voyage) and may
# not trust newer certificate authorities such as Let's Encrypt, which Vercel uses. Ship a current
# CA bundle next to this script and hand it to curl, so HTTPS works regardless of the device's age.
CA_OPT=""
[ -s "$DIR/cacert.pem" ] && CA_OPT="--cacert $DIR/cacert.pem"
FULL_REFRESH_EVERY=${FULL_REFRESH_EVERY:-4}
SUSPEND=${SUSPEND:-auto}
WIFI_TIMEOUT=${WIFI_TIMEOUT:-45}
FRONTLIGHT=${FRONTLIGHT:--1}   # -1 = follow the server / leave the light alone; 0..24 = hold this level
LIGHT_LEVEL=""           # the level currently being held (re-asserted so it cannot fade)
DEFAULT_SLEEP=1800
RETRY_SLEEP=300
GOVERNOR=/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor
EIPS=/usr/sbin/eips
[ -x "$EIPS" ] || EIPS=eips

num_refresh=0
ui_stopped=""

log() { echo "$(date -u '+%F %T') $*"; }

is_number() {
  case $1 in '' | *[!0-9]*) return 1 ;; esac
  return 0
}

# --- device facts ------------------------------------------------------------------

detect_screen() {
  if ! is_number "$SCREEN_W" || ! is_number "$SCREEN_H"; then
    info=$("$EIPS" -i 2>/dev/null)
    SCREEN_W=$(echo "$info" | sed -n 's/.*xres:[^0-9]*\([0-9][0-9]*\).*/\1/p' | head -n 1)
    SCREEN_H=$(echo "$info" | sed -n 's/.*yres:[^0-9]*\([0-9][0-9]*\).*/\1/p' | head -n 1)
  fi
  if is_number "$SCREEN_W" && is_number "$SCREEN_H"; then
    log "Screen ${SCREEN_W}x${SCREEN_H}"
  else
    SCREEN_W=""
    SCREEN_H=""
    log "Could not read the screen size, using the size set on the server"
  fi
}

# rtc1 on most Paperwhites, rtc0 on the newest MediaTek ones.
detect_rtc() {
  [ -n "$RTC" ] && return
  for r in /sys/class/rtc/rtc1/wakealarm /sys/class/rtc/rtc0/wakealarm; do
    [ -e "$r" ] && RTC=$r && break
  done
  log "RTC wake alarm: ${RTC:-none found (will never suspend)}"
}

battery() {
  b=$(lipc-get-prop com.lab126.powerd battLevel 2>/dev/null)
  is_number "$b" || b=$(gasgauge-info -s 2>/dev/null)
  is_number "$b" && echo "$b"
}

# Charging or on USB power: stay awake instead of suspending.
on_power() {
  [ "$(lipc-get-prop com.lab126.powerd isCharging 2>/dev/null)" = 1 ] && return 0
  lipc-get-prop com.lab126.powerd battStateInfo 2>/dev/null | grep -q '"usb":true'
}

# --- UI / power ----------------------------------------------------------------------

stop_ui() {
  if [ -x /etc/init.d/framework ]; then
    /etc/init.d/framework stop && ui_stopped=sysv
  elif stop lab126_gui >/dev/null 2>&1; then
    ui_stopped=lab126_gui
  elif stop framework >/dev/null 2>&1; then
    ui_stopped=framework
  fi
  initctl stop webreader >/dev/null 2>&1
  log "Kindle UI stopped (${ui_stopped:-nothing stopped: the status bar may draw over the frame})"
}

start_ui() {
  case $ui_stopped in
  sysv) /etc/init.d/framework start ;;
  lab126_gui) start lab126_gui ;;
  framework) start framework ;;
  esac
}

restore_and_exit() {
  log "Stopping, bringing the Kindle UI back"
  [ -n "$RTC" ] && echo 0 >"$RTC" 2>/dev/null
  [ -n "$old_gov" ] && echo "$old_gov" >"$GOVERNOR" 2>/dev/null
  lipc-set-prop com.lab126.cmd wirelessEnable 1
  lipc-set-prop com.lab126.powerd preventScreenSaver 0
  is_number "$old_fl" && lipc-set-prop com.lab126.powerd flIntensity "$old_fl"
  rm -f "$DIR/dawnpatrol.pid"
  start_ui
  exit 0
}

wifi_on() {
  lipc-set-prop com.lab126.cmd wirelessEnable 1
  i=0
  while [ "$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)" != CONNECTED ]; do
    [ "$i" -ge "$WIFI_TIMEOUT" ] && log "Wi-Fi did not connect" && return 1
    i=$((i + 1))
    sleep 1
  done
}

wifi_off() {
  lipc-set-prop com.lab126.cmd wirelessEnable 0
}

# --- fetch + draw ----------------------------------------------------------------------

# Value of a response header saved by curl -D (last one wins, e.g. after redirects).
header_value() {
  grep -i "^$1:" "$HDR" 2>/dev/null | tail -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//;s/ *$//'
}

fetch_frame() {
  url="$SERVER_URL/kindle.png?kindle=1"
  [ -n "$SCREEN_W" ] && url="$url&w=$SCREEN_W&h=$SCREEN_H"
  b=$(battery)
  [ -n "$b" ] && url="$url&batt=$b"
  rm -f "$HDR" "$PNG.tmp"
  # The token travels as a header read from stdin, so it never shows up in `ps`.
  if [ -n "$KINDLE_TOKEN" ]; then
    printf 'access-token: %s\n' "$KINDLE_TOKEN" |
      curl -sSf $CA_OPT --max-time 45 --retry 2 --retry-delay 3 -H @- -D "$HDR" -o "$PNG.tmp" "$url"
  else
    curl -sSf $CA_OPT --max-time 45 --retry 2 --retry-delay 3 -D "$HDR" -o "$PNG.tmp" "$url"
  fi
}

draw_frame() {
  if [ "$num_refresh" -ge "$FULL_REFRESH_EVERY" ] || [ "$num_refresh" -eq 0 ]; then
    num_refresh=0
    "$EIPS" -f -g "$PNG"
  else
    "$EIPS" -g "$PNG"
  fi
  num_refresh=$((num_refresh + 1))
}

# The server may ask for the frontlight (X-Frontlight: 0..24; -1 or missing = leave it alone).
apply_frontlight() {
  if is_number "$FRONTLIGHT" && [ "$FRONTLIGHT" -ge 0 ]; then
    fl=$FRONTLIGHT                       # config.sh forces a fixed level
  else
    fl=$(header_value X-Frontlight)      # otherwise take the server's wish (-1 = leave alone)
  fi
  is_number "$fl" || return 0
  [ "$fl" -lt 0 ] && { LIGHT_LEVEL=""; return 0; }
  [ "$fl" -gt 24 ] && fl=24
  LIGHT_LEVEL=$fl
  lipc-set-prop com.lab126.powerd flIntensity "$fl"
}

# The reading light fades on its own after a while. When we are holding a level, set it again.
keep_light() {
  [ -n "$LIGHT_LEVEL" ] && lipc-set-prop com.lab126.powerd flIntensity "$LIGHT_LEVEL"
}

# Stay awake for `duration` seconds, nudging the light every 30s so it stays on between refreshes.
awake_wait() {
  end=$(( $(date +%s) + $1 ))
  while :; do
    keep_light
    rem=$(( end - $(date +%s) ))
    [ "$rem" -le 0 ] && break
    [ "$rem" -gt 30 ] && sleep 30 || sleep "$rem"
  done
}

# Sets $next_sleep. Returns non-zero when nothing new was drawn.
refresh() {
  next_sleep=$RETRY_SLEEP
  wifi_on || return 1
  if ! fetch_frame; then
    log "Download failed, keeping the old frame"
    rm -f "$PNG.tmp"
    return 1
  fi
  mv "$PNG.tmp" "$PNG"
  draw_frame
  apply_frontlight
  s=$(header_value X-Refresh-Seconds)
  if is_number "$s"; then
    [ "$s" -lt 120 ] && s=120
    [ "$s" -gt 43200 ] && s=43200
    next_sleep=$s
  else
    next_sleep=$DEFAULT_SLEEP
  fi
  log "Frame drawn, battery $(battery)%, next refresh in ${next_sleep}s"
}

rtc_sleep() {
  duration=$1
  if [ "$SUSPEND" = never ] || [ -z "$RTC" ] || [ "$duration" -lt 30 ] || on_power; then
    awake_wait "$duration"
    return
  fi
  wifi_off
  # wakealarm takes an absolute epoch, reads empty when unset, and is busy if already set.
  echo 0 >"$RTC" 2>/dev/null
  echo $(($(date +%s) + duration)) >"$RTC" 2>/dev/null
  if [ -z "$(cat "$RTC" 2>/dev/null)" ]; then
    # Never suspend without a wake alarm: the Kindle would sleep until someone pressed power.
    log "RTC alarm did not take, staying awake instead"
    awake_wait "$duration"
    return
  fi
  echo mem >/sys/power/state
}

# --- entry points ----------------------------------------------------------------------

case $SERVER_URL in
http://* | https://*) ;;
*)
  log "Set SERVER_URL in $DIR/config.sh first"
  exit 2
  ;;
esac

if [ "$1" = once ]; then
  detect_screen
  refresh
  exit $?
fi

detect_screen
detect_rtc
old_fl=$(lipc-get-prop com.lab126.powerd flIntensity 2>/dev/null)
old_gov=$(cat "$GOVERNOR" 2>/dev/null)
trap restore_and_exit INT TERM HUP
stop_ui
[ -n "$old_gov" ] && echo powersave >"$GOVERNOR" 2>/dev/null
lipc-set-prop com.lab126.powerd preventScreenSaver 1

while true; do
  if [ -f "$STOP_FILE" ]; then
    log "STOP file found"
    restore_and_exit
  fi
  refresh
  # A short window with Wi-Fi still up, so a STOP file can be dropped in over SSH.
  sleep 10
  [ -f "$STOP_FILE" ] && continue
  rtc_sleep "$next_sleep"
done
