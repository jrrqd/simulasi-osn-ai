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

mapfile -t live_includes < <(grep -E '^[[:space:]]*include[[:space:]]+' "$live" \
  | sed -E 's/^[[:space:]]+//;s/[[:space:]]+$//;s/;$//')

if [[ ${#live_includes[@]} -eq 0 ]]; then
  exit 0
fi

dropped=()
for inc in "${live_includes[@]}"; do
  [[ -z "$inc" ]] && continue
  if ! grep -qF "$inc" "$new"; then
    dropped+=("$inc")
  fi
done

if [[ ${#dropped[@]} -gt 0 ]]; then
  echo "deploy-nginx-include-guard: refusing to deploy nginx — would drop ${#dropped[@]} include(s) from live config:" >&2
  printf '  - %s\n' "${dropped[@]}" >&2
  exit 1
fi

echo "deploy-nginx-include-guard: ok (${#live_includes[@]} live include line(s) preserved in candidate)"