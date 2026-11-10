#!/bin/sh
# Name: Dawn Patrol Test
# Author: Dawn Patrol
# DontUseFBInk
# One download and draw. The normal Kindle UI keeps running; nothing else is changed.
mkdir -p /mnt/us/dawnpatrol/logs
exec sh /mnt/us/dawnpatrol/dawnpatrol.sh once >>/mnt/us/dawnpatrol/logs/test.log 2>&1
