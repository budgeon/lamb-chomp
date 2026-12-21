#!/usr/bin/env bash
# Run one Maestro flow on one simulator with a hard time limit, so a hung
# XCTest driver costs minutes, not hours (issue #26).
#
#   scripts/maestro-flow.sh <udid> <flow.yaml> <out-dir> [limit-seconds]
#
# - Each attempt runs under `timeout -k 15 <limit>` (default 240 s). Plain
#   `timeout` is not enough: the Maestro JVM ignored SIGTERM and ran 216 s past
#   its limit in the #18 run, hence the -k (SIGKILL after 15 s).
# - After a timeout or a driver error, the leftover Maestro JVM, the
#   `xcodebuild test-without-building` process and the on-device driver for
#   this simulator are killed, and the flow is run once more. An assertion
#   failure is not rerun: that is a real result for the verifier to judge.
# - Each attempt also runs under `caffeinate -i -s`, so the Mac cannot idle-
#   sleep mid-flow (issue #29). macOS `timeout` counts only awake time: in the
#   World 3 run the Mac slept, the 240 s limit never fired, and one flow ran
#   1808 s. Sleep can still happen (lid closed, Apple menu > Sleep), so an
#   attempt whose wall-clock time is well past its limit is reported as SLEPT
#   and treated like a timeout: driver cleanup and one rerun.
# - Worst case (two attempts that both hit the limit, plus cleanup) stays under
#   10 minutes, so one call fits in a single Bash tool call.
# - A flow with a `# seed: <file>` line starts from that saved progress: before
#   each attempt the app is stopped and `.maestro/seeds/<file>` is copied into
#   its Documents folder as progress.json (see seed_save below).
#
# Output: <out-dir>/<flow>/attempt<N>/ (Maestro test output, console.log,
# report.xml) and one line per attempt appended to <out-dir>/runs.tsv:
#   time  udid  flow  attempt  result  seconds
# where result is PASS, FAIL, TIMEOUT, SLEPT or DRIVER.
#
# Exit: 0 pass, 1 flow failed (assertion), 2 driver timeout/error on both
# attempts (environment, see native-verification.md), 64 usage error.

set -u

if [ $# -lt 3 ]; then
  echo "usage: $0 <udid> <flow.yaml> <out-dir> [limit-seconds]" >&2
  exit 64
fi

UDID=$1
FLOW=$2
OUT=$3
LIMIT=${4:-240}
GRACE=15

if [ ! -f "$FLOW" ]; then
  echo "flow not found: $FLOW" >&2
  exit 64
fi

# Homebrew's openjdk@17 is keg-only; use it when no system Java is linked.
if ! java -version >/dev/null 2>&1 && [ -d /opt/homebrew/opt/openjdk@17 ]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@17
fi

NAME=$(basename "$FLOW" .yaml)
mkdir -p "$OUT/$NAME"

# Kill this simulator's leftover Maestro processes. Every pattern names the
# UDID, so other runs' simulators are never touched.
cleanup_driver() {
  local pattern
  for pattern in \
    "maestro.cli.AppKt.*$UDID" \
    "xcodebuild test-without-building.*$UDID" \
    "Devices/$UDID/.*maestro-driver"; do
    pkill -TERM -f "$pattern" 2>/dev/null
  done
  sleep 3
  for pattern in \
    "maestro.cli.AppKt.*$UDID" \
    "xcodebuild test-without-building.*$UDID" \
    "Devices/$UDID/.*maestro-driver"; do
    pkill -KILL -f "$pattern" 2>/dev/null
  done
}

# Signatures of the XCTest driver failing rather than the app.
# Not listed on purpose: "Timed out while synthesizing event" and the
# "CommandFailed: null" that follows it. A driver hung across a Mac sleep
# printed them in the World 3 run (#29), but XCTest prints the same pair when
# the app's main thread freezes, and a freeze must stay a FAIL. The sleep case
# is caught by the SLEPT wall-clock check below instead.
DRIVER_ERRORS='DeviceUnreachable|Timed out while requesting screenshot|Failed to connect to 127\.0\.0\.1|became unreachable'

# An attempt that took this much longer than LIMIT + GRACE was not stopped by
# `timeout`, which only happens when the Mac slept during it.
SLEEP_SLACK=30

# Save seeding (coin-shop AC18). A flow with a line `# seed: <file>` starts
# from `.maestro/seeds/<file>` as the app's saved progress. Maestro cannot
# write files, so before each attempt (a rerun after a driver hang must start
# from the seed again) the app is stopped and the seed is copied to
# <data container>/Documents/progress.json, with any leftover temp or corrupt
# backup removed. Seeded flows must not use `clearState: true`, which would
# delete the seed.
APP_ID=com.lambchomp.app
SEED=$(sed -n 's/^#[[:space:]]*seed:[[:space:]]*\([^[:space:]]*\)[[:space:]]*$/\1/p' "$FLOW" | head -n 1)
SEED_FILE=""
if [ -n "$SEED" ]; then
  SEED_FILE="$(dirname "$FLOW")/seeds/$SEED"
  if [ ! -f "$SEED_FILE" ]; then
    echo "seed not found: $SEED_FILE" >&2
    exit 64
  fi
fi

seed_save() {
  local attempt=$1 container
  [ -n "$SEED_FILE" ] || return 0
  xcrun simctl terminate "$UDID" "$APP_ID" >/dev/null 2>&1
  if ! container=$(xcrun simctl get_app_container "$UDID" "$APP_ID" data 2>/dev/null) || [ -z "$container" ]; then
    printf '%s\t%s\t%s\tattempt%s\t%s\t%ss\n' \
      "$(date '+%Y-%m-%d %H:%M:%S')" "$UDID" "$NAME" "$attempt" "FAIL" "0" >> "$OUT/runs.tsv"
    echo "$NAME attempt $attempt: FAIL (seed: app not installed)" >&2
    exit 1
  fi
  mkdir -p "$container/Documents"
  rm -f "$container/Documents/progress.json.tmp" "$container/Documents/progress.corrupt.json"
  cp "$SEED_FILE" "$container/Documents/progress.json"
  echo "$NAME attempt $attempt: seeded $SEED"
}

run_attempt() {
  local attempt=$1 dir="$OUT/$NAME/attempt$1" start rc secs result
  mkdir -p "$dir"
  seed_save "$attempt"
  start=$(date +%s)
  caffeinate -i -s timeout -k "$GRACE" "$LIMIT" maestro --device "$UDID" test "$FLOW" \
    --test-output-dir "$dir" --format junit --output "$dir/report.xml" \
    > "$dir/console.log" 2>&1
  rc=$?
  secs=$(( $(date +%s) - start ))
  if [ $rc -eq 0 ]; then
    result=PASS
  elif [ $secs -gt $(( LIMIT + GRACE + SLEEP_SLACK )) ]; then
    result=SLEPT
  elif [ $rc -eq 124 ] || [ $rc -eq 137 ]; then
    result=TIMEOUT
  elif grep -rqE "$DRIVER_ERRORS" "$dir" 2>/dev/null; then
    result=DRIVER
  else
    result=FAIL
  fi
  printf '%s\t%s\t%s\tattempt%s\t%s\t%ss\n' \
    "$(date '+%Y-%m-%d %H:%M:%S')" "$UDID" "$NAME" "$attempt" "$result" "$secs" \
    >> "$OUT/runs.tsv"
  echo "$NAME attempt $attempt: $result in ${secs}s ($dir)"
  RESULT=$result
}

run_attempt 1
case $RESULT in
  PASS) exit 0 ;;
  FAIL) exit 1 ;;
esac

cleanup_driver
run_attempt 2
case $RESULT in
  PASS) exit 0 ;;
  FAIL) exit 1 ;;
  *) cleanup_driver; exit 2 ;;
esac
