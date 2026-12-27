#!/usr/bin/env bash
# Started by the systemd service "zeitlotse-backup-request" after a request from the web interface.
# The first line of the request is "create" or "delete"; for "delete" the names of the backups follow.
# The app wrote it, so nothing in it is trusted: only plain names of backup files are accepted, and the newest always stays.
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
STATUS_DIR="update-bridge/status"
REQUEST="$STATUS_DIR/backup-request"

set_state() {
  printf '%s %s\n' "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STATUS_DIR/backup-state.new"
  mv "$STATUS_DIR/backup-state.new" "$STATUS_DIR/backup-state"
}

delete_backups() {
  local newest name failed=0
  newest="$(find backups -maxdepth 1 -type f -name '*.dump.gpg' -printf '%T@ %f\n' | sort -rn | head -n 1 | cut -d' ' -f2-)"
  for name in "$@"; do
    if [[ ! "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*\.dump\.gpg$ || "$name" == "$newest" ]]; then
      echo "Nicht gelöscht: unzulässiger Name oder neuestes Backup." >&2
      failed=1
    else
      # Already gone is fine as well.
      rm -f -- "backups/$name"
      echo "Backup gelöscht: $name"
    fi
  done
  return "$failed"
}

main() {
  local lines=()
  trap 'set_state failed' ERR
  set_state running
  [[ -f "$REQUEST" && ! -L "$REQUEST" ]]
  mapfile -t lines < <(timeout 5 head -c 20000 -- "$REQUEST")
  # An update, restore or nightly backup must not run at the same time.
  exec 9> backups/.update.lock
  flock -w 3600 9
  case "${lines[0]:-}" in
    create) bash scripts/backup.sh ;;
    delete) delete_backups "${lines[@]:1}" || { bash scripts/list-backups.sh; false; } ;;
    *) echo "Unbekannte Anforderung." >&2; false ;;
  esac
  bash scripts/list-backups.sh
  set_state success
}

main
