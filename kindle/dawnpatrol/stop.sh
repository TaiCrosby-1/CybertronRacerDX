#!/bin/sh
# Stop the loop and give the Kindle back. The STOP file covers a suspended Kindle (it is
# checked at the next wake-up); the signal covers a running one.
DIR=/mnt/us/dawnpatrol
touch "$DIR/STOP"
[ -f "$DIR/dawnpatrol.pid" ] && kill -TERM "$(cat "$DIR/dawnpatrol.pid")" 2>/dev/null
exit 0
