#!/usr/bin/env bash
# Writes time, size and name of the backups to a file that the administration page can read. The app has no access to the backups themselves.
set -Eeuo pipefail
cd "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STATUS_DIR=update-bridge/status
# Without the service from enable-auto-backup.sh, or without the right to write there, nobody needs the list.
[[ -d backups && -w "$STATUS_DIR" ]] || exit 0
TMP_LIST="$(mktemp "$STATUS_DIR/.backup-list.XXXXXX")"
trap 'rm -f "$TMP_LIST"' EXIT
find backups -maxdepth 1 -type f -name '*.dump.gpg' -printf '%T@ %s %f\n' | sort -rn > "$TMP_LIST"
chmod 644 "$TMP_LIST"
mv "$TMP_LIST" "$STATUS_DIR/backup-list"
