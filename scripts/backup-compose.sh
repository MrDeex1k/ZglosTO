#!/usr/bin/env bash

set -Eeuo pipefail

if [ "$#" -lt 1 ]; then
  printf 'Usage: %s BACKUP_DIRECTORY [docker compose options...]\n' "$0" >&2
  exit 64
fi

backup_directory=$1
shift
source "$(dirname "${BASH_SOURCE[0]}")/lib/compose-maintenance.sh"
source "$(dirname "${BASH_SOURCE[0]}")/lib/compose-backup-archive.sh"
umask 077
load_backup_age_recipient

# A private, newly created directory prevents other local users from reading
# reports or replacing output files with symlinks during pg_dump/archive writes.
parent=$(cd "$(dirname "$backup_directory")" && pwd -P)
backup_directory="$parent/$(basename "$backup_directory")"
checked=$parent
while :; do
    if [ ! -d "$checked" ] || [ -L "$checked" ]; then
        printf 'Backup ancestors must be existing directories without symlinks: %s\n' "$checked" >&2
        exit 65
    fi
    metadata=$(stat -c '%u %a' "$checked" 2>/dev/null) || metadata=$(stat -f '%u %Mp%Lp' "$checked")
    read -r owner mode <<< "$metadata"
    if [ "$owner" -ne 0 ] && [ "$owner" -ne "$EUID" ]; then
        printf 'Untrusted backup directory owner: %s\n' "$checked" >&2
        exit 65
    fi
    if (( (8#$mode & 0022) != 0 )); then
        if [ "$checked" = "$parent" ] || [ "$owner" -ne 0 ] || (( (8#$mode & 01000) == 0 )); then
            printf 'Backup directory is writable by other users: %s\n' "$checked" >&2
            exit 65
        fi
    fi
    [ "$checked" = / ] && break
    checked=$(dirname "$checked")
done
mkdir -m 0700 -- "$backup_directory"
backup_directory=$(cd "$backup_directory" && pwd -P)
prepare_maintenance_compose "$@"

finish_backup() {
  local result=$?
  trap - EXIT
  resume_application || result=1
  exit "$result"
}
trap finish_backup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Auth can claim anonymous incidents; the backend publishes jobs; the worker
# updates image references and deletes originals. All writers must be quiescent.
stop_for_maintenance nginx authorization backend media_worker

printf '[backup] Auditing Object Storage references\n'
set +e
write_backup_file object-storage-audit.json \
  "${operations_compose[@]}" run --rm --no-deps -T backend bun dist/operations/object-storage-audit-cli.js
audit_status=$?
set -e
if [ "$audit_status" -ne 0 ] && [ "$audit_status" -ne 2 ]; then
  printf 'Object Storage audit failed with status %s\n' "$audit_status" >&2
  exit "$audit_status"
fi

printf '[backup] Creating PostgreSQL logical backup through the direct connection\n'
write_backup_file database.dump \
  "${compose[@]}" exec -T database /usr/local/bin/load-container-secrets sh -c \
  'pg_dump --dbname="$DATABASE_DIRECT_URL" --format=custom --no-owner --no-privileges'

printf '[backup] Creating provider-neutral Object Storage archive\n'
write_backup_file object-storage.ndjson.gz \
  "${operations_compose[@]}" run --rm --no-deps -T backend bun dist/operations/object-storage-archive-cli.js backup

created_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
write_backup_file metadata.txt printf 'format=zglosto-compose-backup\nversion=1\ncreated_at=%s\n' "$created_at"

checksum_files=("${backup_payload[@]}")
if [ -n "$backup_age_recipient" ]; then
  checksum_files=("${backup_payload[@]/%/.age}")
fi
(cd "$backup_directory" && write_backup_file SHA256SUMS backup_checksums "${checksum_files[@]}")

printf '[backup] Completed: %s\n' "$backup_directory"
if [ "$audit_status" -eq 2 ]; then
  audit_report=object-storage-audit.json
  if [ -n "$backup_age_recipient" ]; then audit_report="$audit_report.age"; fi
  printf '[backup] WARNING: the pre-backup audit found missing or orphaned objects; inspect %s\n' "$audit_report" >&2
fi
