#!/usr/bin/env bash

set -Eeuo pipefail

backup_type="${1:-}"
target_repo="${2:-}"
if [ "$backup_type" != 'full' ] && [ "$backup_type" != 'diff' ]; then
    printf 'Usage: %s <full|diff> [repo]\n' "$0" >&2
    exit 64
fi

source /run/pgbackrest-runtime.env

run_backup() {
    local repo="${1:-}"
    local args=(
        --stanza=zglosto_db
        --pg1-port="$PGBACKREST_PG_PORT"
        --pg1-user="$PGBACKREST_PG_USER"
        --type="$backup_type"
    )
    if [ -n "$repo" ]; then
        args+=(--repo="$repo")
    fi
    pgbackrest "${args[@]}" backup
}

if [ -n "$target_repo" ]; then
    if [ "$target_repo" != '1' ] && [ "$target_repo" != '2' ]; then
        printf 'Unsupported pgBackRest repository: %s (expected 1 or 2)\n' "$target_repo" >&2
        exit 64
    fi
    if [ "$target_repo" = '2' ] && [ "${PGBACKREST_REPO2_ENABLED:-0}" != '1' ]; then
        printf 'pgBackRest repo2 is not configured on this instance\n' >&2
        exit 78
    fi
    run_backup "$target_repo"
    exit 0
fi

if [ "${PGBACKREST_REPO2_ENABLED:-0}" = '1' ]; then
    run_backup 1
    run_backup 2
else
    run_backup
fi
