#!/usr/bin/env bash
# Refuse to replace live nginx config if the candidate would drop any
# `include` directive present in the live file.
set -euo pipefail

usage() {
  echo "Usage: $0 LIVE_CONFIG NEW_CONFIG" >&2
  exit 2
}

[[ $# -eq 2 ]] || usage
live="$1"
new="$2"

[[ -f "$new" ]] || { echo "deploy-nginx-include-guard: missing new config: $new" >&2; exit 1; }

if [[ ! -f "$live" ]]; then
  echo "deploy-nginx-include-guard: no live config at $live (first install); skipping include check"
  exit 0
fi

# Compare active directives exactly. Comments and path prefixes do not count.
awk '
  function directive(line) {
    sub(/#.*/, "", line)
    gsub(/[[:space:]]+/, " ", line)
    sub(/^ /, "", line)
    sub(/ *; *$/, "", line)
    return line
  }
  /^[[:space:]]*include[[:space:]]+/ {
    if (FILENAME == ARGV[1]) candidate[directive($0)] = 1
    else if (!(directive($0) in candidate)) {
      print "Missing nginx directive: " $0 > "/dev/stderr"
      missing = 1
    }
  }
  END { exit missing ? 1 : 0 }
' "$new" "$live"
echo "deploy-nginx-include-guard: all live includes preserved"
