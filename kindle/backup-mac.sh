#!/bin/sh
# Copy everything on the Kindle's USB drive to this Mac, then compare the copy byte for byte.
# Only reads from the Kindle; never writes to it or deletes anything.
#
#   sh kindle/backup-mac.sh                 Kindle at /Volumes/Kindle
#   sh kindle/backup-mac.sh /Volumes/Other  if Finder shows it under another name
#
# This saves your files (books, notes, settings visible over USB). It cannot save Amazon's
# firmware, which is not visible over USB: that comes back from Amazon's official update file.
# See "Backing up and undoing" in docs/KINDLE_SETUP.md.
SRC=${1:-/Volumes/Kindle}
ROOT=${BACKUP_ROOT:-$HOME/Documents}
DEST="$ROOT/kindle-backup-$(date +%Y%m%d-%H%M%S)"

if [ ! -d "$SRC/documents" ]; then
  echo "No Kindle found at $SRC. Is it plugged in and visible in Finder?" >&2
  exit 1
fi
need=$(du -sk "$SRC" 2>/dev/null | awk '{print $1}')
free=$(df -Pk "$ROOT" | awk 'NR==2 {print $4}')
if [ "${need:-0}" -ge "${free:-0}" ]; then
  echo "Not enough free space on this Mac: need ${need} KB, have ${free} KB." >&2
  exit 1
fi

umask 077 # the copy includes details tied to your Amazon account
mkdir -p "$DEST" || exit 1
echo "Copying $((need / 1024)) MB from $SRC"
echo "     to $DEST"
# (a failed read shows up in the comparison below, so the pipe's exit code is enough here)
export COPYFILE_DISABLE=1
tar -C "$SRC" --exclude .Spotlight-V100 --exclude .fseventsd --exclude .Trashes --exclude .TemporaryItems -cf - . | tar -C "$DEST" -xf -
copied=$?
echo "Checking the copy..."
diff -rq -x .Spotlight-V100 -x .fseventsd -x .Trashes -x .TemporaryItems "$SRC" "$DEST"
same=$?
if [ "$copied" -ne 0 ] || [ "$same" -ne 0 ]; then
  echo "BACKUP INCOMPLETE: see the messages above. Do not continue until this passes." >&2
  exit 1
fi
[ -f "$DEST/system/version.txt" ] && echo "Firmware: $(cat "$DEST/system/version.txt")"
echo "BACKUP OK: $(find "$DEST" -type f | wc -l | tr -d ' ') files, all identical."
echo "Keep this folder private: it is tied to your Amazon account."
