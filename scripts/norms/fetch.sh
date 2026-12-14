#!/bin/bash
# fetch.sh <list> <parallel>: downloads url<TAB>relative-path pairs into raw/, resuming partial files
LIST="$(realpath "$1")"; cd ~/data/squiggly-norms/raw
while IFS=$'\t' read -r url rel; do printf '%s\0%s\0' "$url" "$rel"; done < "$LIST" |
  xargs -0 -n 2 -P "${2:-6}" bash -c 'mkdir -p "$(dirname "$1")"; [ -f "$1.done" ] || { curl -sS -L --fail --retry 5 --retry-delay 5 -C - -o "$1" "$0" && touch "$1.done"; } || echo "FAIL $1"'
echo "finished $1"
