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

restore_staging=
metadata_file="$backup_directory/metadata.txt"

read_restore_payload() {
  local filename=$1
  if [ -n "$restore_staging" ]; then
    age --decrypt --identity "$ZGLOSTO_BACKUP_AGE_IDENTITY_FILE" "$restore_staging/$filename.age"
  else
    cat -- "$backup_directory/$filename"
  fi
}

remove_restore_staging() {
  if [ -n "$restore_staging" ]; then rm -rf -- "$restore_staging"; fi
}
trap remove_restore_staging EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -e "$backup_directory/SHA256SUMS.age" ] || [ -e "$backup_directory/database.dump.age" ]; then
  if [ -z "${ZGLOSTO_BACKUP_AGE_IDENTITY_FILE:-}" ] ||
    [ ! -f "$ZGLOSTO_BACKUP_AGE_IDENTITY_FILE" ] ||
    [ ! -r "$ZGLOSTO_BACKUP_AGE_IDENTITY_FILE" ] ||
    ! command -v age >/dev/null 2>&1; then
    printf '[restore] Encrypted backup requires age (1.3+) and a readable ZGLOSTO_BACKUP_AGE_IDENTITY_FILE\n' >&2
    exit 65
  fi
  ciphertext_files=("${backup_payload[@]/%/.age}")
  for required_file in "${ciphertext_files[@]}" SHA256SUMS.age; do
    if [ ! -f "$backup_directory/$required_file" ] || [ -L "$backup_directory/$required_file" ]; then
      printf 'Missing or invalid encrypted backup file: %s\n' "$required_file" >&2
      exit 66
    fi
  done
  restore_staging=$(mktemp -d "${ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT:-${TMPDIR:-/tmp}}/zglosto-restore.XXXXXXXX")
  # Verify the identity and age version against the small manifest before copying large payloads.
  cp -- "$backup_directory/SHA256SUMS.age" "$restore_staging/SHA256SUMS.age"
  read_restore_payload SHA256SUMS > "$restore_staging/SHA256SUMS.expected"
  : > "$restore_staging/SHA256SUMS.actual"
  for required_file in "${ciphertext_files[@]}"; do
    tee -- "$restore_staging/$required_file" < "$backup_directory/$required_file" \
      | backup_stream_sha256 "$required_file" >> "$restore_staging/SHA256SUMS.actual"
  done
  if ! cmp -s "$restore_staging/SHA256SUMS.expected" "$restore_staging/SHA256SUMS.actual"; then
    printf '[restore] Encrypted backup checksums do not match\n' >&2
    exit 65
  fi

  # Authenticate the complete streams before stopping services.
  # Keep the dump and media encrypted on disk during restore.
  for filename in database.dump object-storage.ndjson.gz object-storage-audit.json; do
    read_restore_payload "$filename" > /dev/null
  done
  metadata_file="$restore_staging/metadata.txt"
  read_restore_payload metadata.txt > "$metadata_file"
else
  for required_file in "${backup_payload[@]}" SHA256SUMS; do
    if [ ! -f "$backup_directory/$required_file" ]; then
      printf 'Missing backup file: %s\n' "$required_file" >&2
      exit 66
    fi
  done

  printf '[restore] Verifying archive checksums\n'
  (cd "$backup_directory" && backup_checksums --check SHA256SUMS)
fi

if ! grep -qx 'format=zglosto-compose-backup' "$metadata_file" \
  || ! grep -qx 'version=1' "$metadata_file"; then
  printf 'Unsupported backup metadata\n' >&2
  exit 65
fi

prepare_maintenance_compose "$@"
temporary_pgbouncer=false
restore_failed() {
  local result=$?
  remove_restore_staging
  if [ "$temporary_pgbouncer" = true ]; then
    "${compose[@]}" stop pgbouncer >/dev/null || printf '[restore] Could not stop temporary PgBouncer\n' >&2
  fi
  if [ "$result" -ne 0 ] && [ "${#services_to_resume[@]}" -gt 0 ]; then
    printf '[restore] Failed; application writers remain stopped. Complete restore and audit before restarting services.\n' >&2
  fi
  return "$result"
}
trap restore_failed EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
stop_for_maintenance nginx authorization backend media_worker pgbouncer

printf '[restore] Restoring PostgreSQL through the direct connection\n'
read_restore_payload database.dump | \
  "${compose[@]}" exec -T database /usr/local/bin/load-container-secrets sh -c \
  'pg_restore --dbname="$DATABASE_DIRECT_URL" --clean --if-exists --exit-on-error --no-owner --no-privileges'

printf '[restore] Reapplying database runtime role grants after no-privileges restore\n'
"${compose[@]}" exec -T -e DATABASE_ROLES_DIRECT_CONNECTION=true database \
  /usr/local/bin/load-container-secrets sh /docker-entrypoint-initdb.d/06-runtime-roles.sh

printf '[restore] Restoring Object Storage through the active S3-compatible provider\n'
read_restore_payload object-storage.ndjson.gz | \
  "${operations_compose[@]}" run --rm --no-deps -T backend \
  bun dist/operations/object-storage-archive-cli.js restore

printf '[restore] Verifying database/Object Storage consistency\n'
# The isolated audit needs PgBouncer, but no application writer may start yet.
if [ "${#services_to_resume[@]}" -eq 0 ] || [[ " ${services_to_resume[*]} " != *' pgbouncer '* ]]; then
  temporary_pgbouncer=true
fi
resume_service pgbouncer
post_restore_audit="${restore_staging:-$backup_directory}/post-restore-object-storage-audit.json"
audit_status=0
set +e
"${operations_compose[@]}" run --rm --no-deps -T backend bun dist/operations/object-storage-audit-cli.js \
  > "$post_restore_audit"
audit_status=$?
set -e
if [ "$audit_status" -ne 0 ]; then
  if [ -n "$restore_staging" ] && [ -s "$post_restore_audit" ]; then
    printf '[restore] Post-restore Object Storage audit report:\n' >&2
    cat -- "$post_restore_audit" >&2
  fi
  exit "$audit_status"
fi

if [ "$temporary_pgbouncer" = true ]; then
  "${compose[@]}" stop pgbouncer >/dev/null
  temporary_pgbouncer=false
fi
resume_application
remove_restore_staging
trap - EXIT INT TERM

printf '[restore] Completed successfully\n'
