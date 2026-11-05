#!/usr/bin/env bash
# Runs AILI's three end-to-end suites one after another: the main suite, then no-drafts, then demo.
# Each suite builds and starts its own production server (ports 3200, 3300, 3400), so they never run
# at the same time. All output goes to test-logs/<date-time>.log (git-ignored), with a short pass/fail
# summary at the end of the log and on screen.
#
# Run it from a plain terminal, from anywhere inside the repository:
#   bash scripts/run-all-suites.sh
# It takes about an hour. Close other heavy programs first (the laptop's memory is tight), and don't
# start the local Supabase stack while it runs. Ctrl+C stops it; the log keeps what ran so far.

set -u -o pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

STAMP="$(date +%Y-%m-%d_%H-%M-%S)"
mkdir -p test-logs
LOG="test-logs/${STAMP}.log"

say() { printf '%s\n' "$*" | tee -a "$LOG"; }

# Node 22 is required (.nvmrc). Load nvm if the shell has it but has not loaded it.
if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ] && ! command -v node >/dev/null 2>&1; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
NODE_MAJOR="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/')"
if [ "${NODE_MAJOR:-0}" != "22" ]; then
  say "Stopped: Node 22 is needed (found: $(node -v 2>/dev/null || echo none)). Run 'nvm use' in the repository, then try again."
  exit 1
fi

# The suites' ports must be free: another test run or a server already using them would clash.
for PORT in 3200 3300 3400; do
  if (exec 3<>"/dev/tcp/127.0.0.1/${PORT}") 2>/dev/null; then
    say "Stopped: port ${PORT} is already in use (another test run or server?). Stop it, then try again."
    exit 1
  fi
done

say "AILI end-to-end suites, started $(date '+%Y-%m-%d %H:%M:%S') on branch $(git rev-parse --abbrev-ref HEAD) at $(git rev-parse --short HEAD)"
say "Log: ${ROOT}/${LOG}"
say ""

SUMMARY=()
OVERALL=0
run_suite() {
  local name="$1" script="$2" start end code counts failed
  start=$(date +%s)
  say "=== ${name} (npm run ${script}) ==="
  npm run "${script}" 2>&1 | tee -a "$LOG"
  code=${PIPESTATUS[0]}
  end=$(date +%s)
  counts="$(sed -n "/=== ${name} (/,\$p" "$LOG" | grep -E '^\s+[0-9]+ (passed|failed|flaky|skipped|did not run)' | sed -E 's/^\s+//' | paste -sd ',' - | sed 's/,/, /g')"
  failed="$(sed -n "/=== ${name} (/,\$p" "$LOG" | grep -E '^\s+\[(desktop|tablet|phone|chromium)\] ›' | sed -E 's/^\s+//' | sort -u)"
  if [ "$code" -eq 0 ]; then
    SUMMARY+=("PASS  ${name}: ${counts:-no counts found} ($(( (end - start) / 60 )) min)")
  else
    OVERALL=1
    SUMMARY+=("FAIL  ${name}: ${counts:-no counts found; see the log} ($(( (end - start) / 60 )) min)")
    if [ -n "$failed" ]; then
      while IFS= read -r line; do SUMMARY+=("        ${line}"); done <<<"$failed"
    fi
  fi
  say ""
}

trap 'say ""; say "Stopped by Ctrl+C. The log keeps what ran so far: ${LOG}"; exit 130' INT

run_suite "main" "test:e2e"
run_suite "no-drafts" "test:e2e:nodrafts"
run_suite "demo" "test:e2e:demo"

say "=== Summary ($(date '+%Y-%m-%d %H:%M:%S')) ==="
for line in "${SUMMARY[@]}"; do say "$line"; done
if [ "$OVERALL" -eq 0 ]; then say "All three suites passed."; else say "At least one suite failed: see the lines above, and the full log."; fi
say "Log: ${ROOT}/${LOG}"
exit "$OVERALL"
