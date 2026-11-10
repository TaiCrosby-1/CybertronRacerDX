#!/bin/sh
# Start dawnpatrol.sh fully detached (own session, no inherited file descriptors, own log).
DIR=/mnt/us/dawnpatrol
mkdir -p "$DIR/logs"
if [ -f "$DIR/dawnpatrol.pid" ] && kill -0 "$(cat "$DIR/dawnpatrol.pid")" 2>/dev/null; then
  echo "Dawn Patrol is already running"
  exit 1
fi
rm -f "$DIR/STOP"
# keep the log from growing forever
[ -f "$DIR/logs/dawnpatrol.log" ] && tail -n 400 "$DIR/logs/dawnpatrol.log" >"$DIR/logs/dawnpatrol.log.tmp" && mv "$DIR/logs/dawnpatrol.log.tmp" "$DIR/logs/dawnpatrol.log"
setsid nohup sh "$DIR/dawnpatrol.sh" </dev/null >>"$DIR/logs/dawnpatrol.log" 2>&1 &
echo $! >"$DIR/dawnpatrol.pid"
