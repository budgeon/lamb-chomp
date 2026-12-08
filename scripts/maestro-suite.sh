#!/usr/bin/env bash
# Run every flow in .maestro/ on one simulator, one flow at a time, each through
# scripts/maestro-flow.sh (hard time limit, one rerun after a driver hang).
#
#   scripts/maestro-suite.sh <udid> <out-dir> [limit-seconds]
#
# First runs an uncounted smoke.yaml warm-up (output in <out-dir>/warmup/),
# because a cold simulator's first Maestro session also starts the XCTest
# driver. Then runs each flow, carrying on after a failure, appends progress to
# <out-dir>/runs.tsv, and ends with a one-line-per-flow summary.
#
# The whole suite takes longer than one Bash tool call allows (10 minutes), so
# run it in the background and watch <out-dir>/runs.tsv, or call
# maestro-flow.sh per flow in the foreground.
#
# Exit: 0 every flow passed, 1 at least one flow failed, 2 no flow failed but at
# least one hit a driver timeout on both attempts, 64 usage error.

set -u

if [ $# -lt 2 ]; then
  echo "usage: $0 <udid> <out-dir> [limit-seconds]" >&2
  exit 64
fi

UDID=$1
OUT=$2
LIMIT=${3:-240}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
FLOW_SH="$HERE/maestro-flow.sh"

mkdir -p "$OUT"

echo "warm-up (not counted)"
"$FLOW_SH" "$UDID" "$ROOT/.maestro/smoke.yaml" "$OUT/warmup" "$LIMIT" || true

failed=0
driver=0
summary=""
for flow in "$ROOT"/.maestro/*.yaml; do
  name=$(basename "$flow" .yaml)
  "$FLOW_SH" "$UDID" "$flow" "$OUT" "$LIMIT"
  case $? in
    0) status=PASS ;;
    1) status=FAIL; failed=1 ;;
    2) status="FAIL (driver timeout)"; driver=1 ;;
    *) status="ERROR"; failed=1 ;;
  esac
  summary="$summary$name: $status
"
done

echo "---"
printf '%s' "$summary"
if [ $failed -eq 1 ]; then exit 1; fi
if [ $driver -eq 1 ]; then exit 2; fi
exit 0
