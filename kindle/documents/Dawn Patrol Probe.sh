#!/bin/sh
# Name: Dawn Patrol Probe
# Author: Dawn Patrol
# Read-only: writes a report about this Kindle to dawnpatrol/probe.txt on the USB drive.
# Nothing is changed. Send that file along if the frame misbehaves.
OUT=/mnt/us/dawnpatrol/probe.txt
mkdir -p /mnt/us/dawnpatrol
{
  echo "== Dawn Patrol probe $(date -u '+%F %T') UTC"
  echo "== firmware"
  cat /etc/prettyversion.txt 2>&1
  echo "== kernel"
  uname -a 2>&1
  echo "== screen (eips -i)"
  eips -i 2>&1 | head -n 30
  echo "== rtc devices"
  ls -l /sys/class/rtc/ 2>&1
  for r in /sys/class/rtc/rtc*; do echo "$r: name=$(cat "$r/name" 2>/dev/null) wakealarm=$([ -e "$r/wakealarm" ] && echo present || echo missing)"; done
  echo "== backlight"
  ls /sys/class/backlight/ 2>&1
  echo "== power"
  echo "battLevel=$(lipc-get-prop com.lab126.powerd battLevel 2>&1)"
  echo "isCharging=$(lipc-get-prop com.lab126.powerd isCharging 2>&1)"
  echo "flIntensity=$(lipc-get-prop com.lab126.powerd flIntensity 2>&1)"
  echo "flMaxIntensity=$(lipc-get-prop com.lab126.powerd flMaxIntensity 2>&1)"
  echo "gasgauge=$(gasgauge-info -s 2>&1)"
  echo "sleep states: $(cat /sys/power/state 2>&1)"
  echo "== wifi"
  echo "cmState=$(lipc-get-prop com.lab126.wifid cmState 2>&1)"
  echo "== init system / UI jobs"
  [ -x /etc/init.d/framework ] && echo "sysv framework script present"
  ls /etc/upstart/ 2>/dev/null | grep -i -E 'framework|lab126_gui|statusbar|x\.conf' 2>&1
  echo "== tools"
  for t in curl wget eips fbink rtcwake setsid nohup lipc-set-prop gasgauge-info; do echo "$t: $(command -v $t 2>/dev/null || echo not found)"; done
  ls -l /mnt/us/libkh/bin/fbink /var/local/kmc/bin/fbink 2>&1
  curl --version 2>&1 | head -n 2
  echo "== https test (NOAA)"
  curl -sS -o /dev/null -w 'ndbc %{http_code}\n' --max-time 20 https://www.ndbc.noaa.gov/ 2>&1
  echo "== https test (Let's Encrypt, as Vercel uses)"
  curl -sS -o /dev/null -w 'device-trust %{http_code}\n' --max-time 20 https://valid-isrgrootx1.letsencrypt.org/ 2>&1
  [ -s /mnt/us/dawnpatrol/cacert.pem ] && curl -sS --cacert /mnt/us/dawnpatrol/cacert.pem -o /dev/null -w 'with-bundle %{http_code}\n' --max-time 20 https://valid-isrgrootx1.letsencrypt.org/ 2>&1
  echo "== done"
} >"$OUT" 2>&1
echo "Report written to dawnpatrol/probe.txt"
