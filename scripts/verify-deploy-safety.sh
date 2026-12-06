#!/usr/bin/env bash
# Local checks for deploy.sh safety (no SSH). Used in CI/dev.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GUARD="$ROOT/scripts/deploy-nginx-include-guard.sh"
DEPLOY="$ROOT/scripts/deploy.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

chmod +x "$GUARD" "$DEPLOY" "$ROOT/scripts/verify-deploy-safety.sh" 2>/dev/null || true

echo "==> shellcheck / bash -n"
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck "$DEPLOY" "$GUARD" "$0"
else
  echo "shellcheck not installed; skipping"
fi
bash -n "$DEPLOY"
bash -n "$GUARD"
bash -n "$0"

echo "==> include guard rejects dropped includes"
cat >"$TMP/live.conf" <<'EOF'
server {
    include /etc/nginx/snippets/ichireport.conf;
    include /etc/nginx/snippets/stetoradr.conf;
    location / { return 301 /x; }
}
EOF
cat >"$TMP/new-bad.conf" <<'EOF'
server {
    include /etc/nginx/snippets/ichireport.conf;
    # include /etc/nginx/snippets/stetoradr.conf;
    include /etc/nginx/snippets/stetoradr.conf.backup;
    location / { return 301 /x; }
}
EOF
if bash "$GUARD" "$TMP/live.conf" "$TMP/new-bad.conf" >/dev/null 2>&1; then
  echo "expected guard to fail when stetoradr include dropped" >&2
  exit 1
fi
echo "  guard correctly refused bad candidate"

cat >"$TMP/new-good.conf" <<'EOF'
server {
    include /etc/nginx/snippets/ichireport.conf;
    include /etc/nginx/snippets/stetoradr.conf;
    include /etc/nginx/snippets/extra.conf;
    location / { return 301 /x; }
}
EOF
bash "$GUARD" "$TMP/live.conf" "$TMP/new-good.conf"
echo "  guard accepted superset candidate"

echo "==> DRY_RUN default path does not mention nginx site copy"
OUT="$(SKIP_WHATS_NEW_CHECK=1 DRY_RUN=1 bash "$DEPLOY" 2>&1)" || true
if grep -q 'cp .*nginx-osnai.conf /etc/nginx/sites-available/osnai' <<<"$OUT"; then
  echo "DRY_RUN output still copies nginx site config:" >&2
  grep nginx <<<"$OUT" >&2
  exit 1
fi
if ! grep -q 'Skipping nginx config' <<<"$OUT"; then
  echo "expected Skipping nginx message in dry-run output" >&2
  exit 1
fi
echo "  default dry-run skips nginx write"
grep -Fq -- '--exclude .env*' <<<"$OUT"
grep -Fq 'Skipping domain root page' <<<"$OUT"
if grep -Fq '/tmp/osnai-build.env' "$DEPLOY"; then
  echo "Deploy must not write production secrets to a shared file" >&2
  exit 1
fi

echo "==> DRY_RUN with DEPLOY_NGINX=1 mentions guard"
OUT_NGINX="$(SKIP_WHATS_NEW_CHECK=1 DRY_RUN=1 DEPLOY_NGINX=1 bash "$DEPLOY" 2>&1)" || true
if ! grep -qi 'nginx' <<<"$OUT_NGINX"; then
  echo "expected nginx step when DEPLOY_NGINX=1" >&2
  exit 1
fi
echo "  opt-in nginx path present"

echo "==> All deploy safety checks passed"