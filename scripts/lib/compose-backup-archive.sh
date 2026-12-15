# Shared file layout for the logical PostgreSQL and Object Storage backup.
backup_payload=(database.dump object-storage.ndjson.gz metadata.txt object-storage-audit.json)

backup_checksums() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@"
  else
    shasum -a 256 "$@"
  fi
}

backup_stream_sha256() {
  local label=$1 line
  if command -v sha256sum >/dev/null 2>&1; then
    line=$(sha256sum)
  else
    line=$(shasum -a 256)
  fi
  printf '%s  %s\n' "${line%% *}" "$label"
}

load_backup_age_recipient() {
  backup_age_recipient=
  local require_encryption="${ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION:-}"
  if [ -n "$require_encryption" ] && [ "$require_encryption" != '0' ] && [ "$require_encryption" != '1' ]; then
    printf '[backup] ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION must be 0 or 1 when set\n' >&2
    return 65
  fi
  if [ -z "${ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE:-}" ]; then
    if [ "$require_encryption" = '1' ]; then
      printf '[backup] Encrypted backups are required (ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION=1), but ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE is unset\n' >&2
      return 65
    fi
    return
  fi
  if [ ! -f "$ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE" ] || [ ! -r "$ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE" ]; then
    printf '[backup] Unreadable backup recipient file: %s\n' "$ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE" >&2
    return 65
  fi

  backup_age_recipient=$(cat -- "$ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE")
  # A single native hybrid recipient keeps the entire backup off classical-only keys.
  if ! [[ "$backup_age_recipient" =~ ^age1pq1[023456789acdefghjklmnpqrstuvwxyz]+$ ]] ||
    ! command -v age >/dev/null 2>&1 ||
    ! age --encrypt --recipient "$backup_age_recipient" </dev/null >/dev/null 2>&1; then
    printf '[backup] A native post-quantum recipient and compatible age (1.3+) are required\n' >&2
    return 65
  fi
}

write_backup_file() {
  local filename=$1
  shift
  if [ -z "$backup_age_recipient" ]; then
    "$@" > "$backup_directory/$filename"
  elif "$@" | age --encrypt --recipient "$backup_age_recipient" > "$backup_directory/$filename.age"; then
    return 0
  else
    local -a status=("${PIPESTATUS[@]}")
    if [ "${status[1]}" -ne 0 ]; then return 1; fi
    return "${status[0]}"
  fi
}
