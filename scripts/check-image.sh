#!/usr/bin/env sh
# Checks a running game image: sh scripts/check-image.sh http://127.0.0.1:2567
# Used by CI. Waits up to 60 seconds for the server, then asks for one file of each part of the image.
set -eu
URL="${1:?Usage: sh scripts/check-image.sh <url>}"

curl -fsS --retry 60 --retry-delay 1 --retry-all-errors --retry-max-time 60 -o /dev/null "${URL}/health"
type_of() { curl -fsS -o /dev/null -w '%{content_type}' "${URL}$1"; }
want() {
  got="$(type_of "$1")"
  case "${got}" in "$2"*) echo "ok  $1  ${got}" ;; *) echo "Error: $1 is '${got}', expected $2" >&2; exit 1 ;; esac
}
script="$(curl -fsS "${URL}/" | grep -o '/build/[^"]*\.js' | head -n 1)"
[ -n "${script}" ] || { echo "Error: the page names no script in /build" >&2; exit 1; }
want "${script}" text/javascript
want /assets/v4/files.json application/json
want /assets/bg-village.png image/png
want /logo.webp image/webp
