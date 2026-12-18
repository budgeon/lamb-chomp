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
# "CommandFailed: null" is what Maestro printed after a driver hung across a
# Mac sleep in the World 3 run (#29); it follows an XCTestDriver 500 error,
# while a real assertion prints "CommandFailed: <message>". The runner log's
# "Timed out while synthesizing event" is left out on purpose: XCTest reports
# the same when the app's main thread freezes, which must stay a FAIL.
DRIVER_ERRORS='DeviceUnreachable|Timed out while requesting screenshot|CommandFailed: null|Failed to connect to 127\.0\.0\.1|became unreachable'

# An attempt that took this much longer than LIMIT + GRACE was not stopped by
# `timeout`, which only happens when the Mac slept during it.
SLEEP_SLACK=30

run_attempt() {
  local attempt=$1 dir="$OUT/$NAME/attempt$1" start rc secs result
  mkdir -p "$dir"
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
