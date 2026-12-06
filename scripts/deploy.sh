#!/usr/bin/env bash
set -euo pipefail

# Repeatable deploy for Simulasi OSN AI.
#
# Default: syncs build tree, promotes app to /var/www/osnai, osnai-* systemd
# units, restarts osnai.service, post-deploy health checks. Does NOT touch
# nginx or the domain-root static page (co-tenant includes on the VPS stay safe).
#
# Usage:
#   ./scripts/deploy.sh
#   REMOTE=ubuntu@host ./scripts/deploy.sh
#   DEPLOY_NGINX=1 ./scripts/deploy.sh          # opt-in nginx sync (include guard)
#   DEPLOY_ROOT_PAGE=1 ./scripts/deploy.sh      # opt-in /var/www/radr-root
#   DRY_RUN=1 ./scripts/deploy.sh               # log remote steps without SSH/rsync
#
# Flags: --nginx, --root-page (same as env vars above)
#
# Before syncing, verifies src/lib/whats-new.ts when shipping new changes.
# Override: SKIP_WHATS_NEW_CHECK=1

REMOTE="${REMOTE:-radr.nxtdev.xyz}"
BUILD=/opt/osnai-build
APP=/var/www/osnai
ROOT_PAGE=/var/www/radr-root
NGINX_SITE=/etc/nginx/sites-available/osnai
DEPLOY_TAG="${DEPLOY_TAG:-deploy/production}"
HEALTH_BASE_URL="${HEALTH_BASE_URL:-https://radr.nxtdev.xyz}"
DRY_RUN="${DRY_RUN:-0}"
DEPLOY_NGINX="${DEPLOY_NGINX:-0}"
DEPLOY_ROOT_PAGE="${DEPLOY_ROOT_PAGE:-0}"

RSYNC_EXCLUDES=(
  --exclude node_modules
  --exclude .next
  --exclude .git
  --exclude .data
  --exclude '.env*'
  --exclude '*.pem'
  --exclude '*.key'
  --exclude .tmp
)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GUARD_SCRIPT="$ROOT/scripts/deploy-nginx-include-guard.sh"
cd "$ROOT"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --nginx) DEPLOY_NGINX=1 ;;
    --root-page) DEPLOY_ROOT_PAGE=1 ;;
    -h|--help)
      sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown argument: $1 (try --help)" >&2
      exit 2
      ;;
  esac
  shift
done

dry_echo() {
  echo "[dry-run] $*"
}

do_ssh() {
  if [[ "$DRY_RUN" == 1 ]]; then
    dry_echo "ssh $REMOTE $*"
  else
    ssh "$REMOTE" "$@"
  fi
}

do_rsync() {
  if [[ "$DRY_RUN" == 1 ]]; then
    dry_echo "rsync $*"
  else
    rsync "$@"
  fi
}

do_curl_health() {
  local url="$1"
  if [[ "$DRY_RUN" == 1 ]]; then
    dry_echo "curl -fsSL -o /dev/null -w '%{http_code}' -L $url"
    return 0
  fi
  local code
  code="$(curl -fsSL -o /dev/null -w '%{http_code}' -L "$url" || true)"
  if [[ ! "$code" =~ ^[23][0-9][0-9]$ ]]; then
    echo "HEALTH CHECK FAILED: $url => HTTP $code (expected 2xx/3xx)" >&2
    return 1
  fi
  echo "  ok $url => $code"
}

run_post_deploy_health() {
  echo "==> Post-deploy health checks ($HEALTH_BASE_URL)"
  local path
  for path in /simosnai /ichireport /stetoradr; do
    do_curl_health "${HEALTH_BASE_URL}${path}" || return 1
  done
}

echo "==> Checking landing-page changelog (Yang baru)"
if [[ "$DRY_RUN" == 1 ]]; then
  dry_echo "./scripts/check-whats-new.sh"
else
  ./scripts/check-whats-new.sh
fi

echo "==> Syncing source to ${REMOTE}:${BUILD}"
do_rsync -az --delete "${RSYNC_EXCLUDES[@]}" ./ "$REMOTE:$BUILD/"

echo "==> Installing deps and building on remote"
do_ssh "bash -s -- '$BUILD'" <<'BUILD_SCRIPT'
set -eo pipefail
cd "$1"
npm ci
# Keep secrets out of shared /tmp and out of process arguments.
build_env="$(sudo cat /etc/osnai/env)"
set -a
source /dev/stdin <<< "$build_env"
set +a
unset build_env
NEXT_PUBLIC_BASE_PATH=/simosnai npm run build
BUILD_SCRIPT

echo "==> Promoting ${BUILD} -> ${APP}"
do_ssh "\
  sudo rsync -az --delete --exclude figures $BUILD/.next/standalone/ $APP/ && \
  sudo rsync -az --delete $BUILD/.next/static/ $APP/.next/static/ && \
  sudo rsync -az --delete $BUILD/public/ $APP/public/ && \
  sudo mkdir -p $APP/figures && \
  sudo chown -R osnai:osnai $APP"

if [[ "$DEPLOY_ROOT_PAGE" == 1 ]]; then
  echo "==> Syncing domain root page ($ROOT_PAGE)"
  do_ssh "\
    sudo mkdir -p $ROOT_PAGE && \
    sudo cp $BUILD/deploy/root/index.html $ROOT_PAGE/index.html"
else
  echo "==> Skipping domain root page (set DEPLOY_ROOT_PAGE=1 or --root-page to sync)"
fi

if [[ "$DEPLOY_NGINX" == 1 ]]; then
  echo "==> Syncing nginx site config (opt-in; include guard + backup + reload)"
  if [[ "$DRY_RUN" == 1 ]]; then
    dry_echo "remote nginx deploy with guard script at $GUARD_SCRIPT"
  else
    do_ssh "bash -s" <<REMOTE
set -euo pipefail
BUILD='$BUILD'
LIVE='$NGINX_SITE'
NEW="\$BUILD/deploy/nginx-osnai.conf"
GUARD="\$BUILD/scripts/deploy-nginx-include-guard.sh"
BACKUP=""

if [[ -f "\$LIVE" ]]; then
  BACKUP="\${LIVE}.bak.\$(date +%Y%m%d%H%M%S)"
  sudo cp -a "\$LIVE" "\$BACKUP"
  echo "Backed up live nginx config to \$BACKUP"
fi

bash "\$GUARD" "\$LIVE" "\$NEW"

sudo cp "\$NEW" "\$LIVE"
sudo ln -sf "\$LIVE" /etc/nginx/sites-enabled/osnai

if ! sudo nginx -t; then
  echo "nginx -t failed; rolling back" >&2
  if [[ -n "\$BACKUP" && -f "\$BACKUP" ]]; then
    sudo cp -a "\$BACKUP" "\$LIVE"
    sudo nginx -t
  fi
  exit 1
fi

sudo rm -rf /var/cache/nginx/osnai/* || true
sudo systemctl reload nginx
echo "nginx reloaded (not restarted)"
REMOTE
  fi
else
  echo "==> Skipping nginx config (default). Co-tenant snippet includes on the VPS are untouched."
  echo "    To sync nginx: DEPLOY_NGINX=1 or --nginx (runs include guard before write)."
fi

echo "==> Installing news refresh timer (06:00 Asia/Jakarta)"
do_ssh "\
  sudo cp $BUILD/deploy/osnai-news.service /etc/systemd/system/osnai-news.service && \
  sudo cp $BUILD/deploy/osnai-news.timer /etc/systemd/system/osnai-news.timer && \
  sudo cp $BUILD/deploy/osnai-piti-reconcile.service /etc/systemd/system/osnai-piti-reconcile.service && \
  sudo cp $BUILD/deploy/osnai-piti-reconcile.timer /etc/systemd/system/osnai-piti-reconcile.timer && \
  sudo timedatectl set-timezone Asia/Jakarta || true && \
  sudo systemctl daemon-reload && \
  sudo systemctl enable --now osnai-news.timer && \
  sudo systemctl start osnai-news.service || true && \
  sudo systemctl enable --now osnai-piti-reconcile.timer || true"

echo "==> Restarting osnai.service"
do_ssh "sudo systemctl restart osnai && sleep 3 && systemctl is-active osnai"

run_post_deploy_health

if [[ "$DRY_RUN" != 1 ]]; then
  echo "==> Tagging ${DEPLOY_TAG} at HEAD (local)"
  git tag -f "$DEPLOY_TAG" HEAD
else
  dry_echo "git tag -f $DEPLOY_TAG HEAD"
fi

echo "==> Done."