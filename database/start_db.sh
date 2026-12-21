#!/usr/bin/env bash

set -Eeuo pipefail

if [ "${1:-}" != 'postgres' ]; then
    exec /usr/local/bin/docker-entrypoint.sh "$@"
fi

install -d -o postgres -g postgres -m 0700 /run/postgresql/tls
postgres_tls_cert_path="${POSTGRES_TLS_CERT_PATH:-/run/secrets/database/postgres-server.crt}"
postgres_tls_key_path="${POSTGRES_TLS_KEY_PATH:-/run/secrets/database/postgres-server.key}"
install -o postgres -g postgres -m 0644 "$postgres_tls_cert_path" /run/postgresql/tls/server.crt
install -o postgres -g postgres -m 0600 "$postgres_tls_key_path" /run/postgresql/tls/server.key

read_single_line_secret() {
    local label="$1"
    local file_path="$2"
    local min_length="${3:-1}"
    if [ ! -r "$file_path" ]; then
        printf '%s file is not readable: %s\n' "$label" "$file_path" >&2
        exit 78
    fi
    local value
    value="$(cat -- "$file_path")"
    value="${value%$'\r'}"
    if [ "${#value}" -lt "$min_length" ] || [ "$value" != "$(printf '%s' "$value" | tr -d '\r\n')" ]; then
        printf '%s must be a single line of at least %s character(s)\n' "$label" "$min_length" >&2
        exit 78
    fi
    printf '%s' "$value"
}

install -d -o postgres -g postgres -m 0700 /run/postgresql/pgbackrest.d
rm -f /run/postgresql/pgbackrest.d/cipher.conf /run/postgresql/pgbackrest.d/repo2-s3.conf
if [ -n "${ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE:-}" ]; then
    pgbackrest_cipher_pass="$(read_single_line_secret 'pgBackRest cipher passphrase' "$ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE" 32)"
    install -o postgres -g postgres -m 0600 /dev/null /run/postgresql/pgbackrest.d/cipher.conf
    printf '[global]\nrepo1-cipher-type=aes-256-cbc\nrepo1-cipher-pass=%s\n' "$pgbackrest_cipher_pass" \
        > /run/postgresql/pgbackrest.d/cipher.conf
    unset pgbackrest_cipher_pass
fi

pgbackrest_repo2_enabled=0
if [ -n "${ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET:-}" ]; then
    if [ -z "${ZGLOSTO_PGBACKREST_REPO2_S3_ENDPOINT:-}" ]; then
        printf 'ZGLOSTO_PGBACKREST_REPO2_S3_ENDPOINT is required when ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET is set\n' >&2
        exit 78
    fi
    if [ -z "${ZGLOSTO_PGBACKREST_REPO2_S3_KEY_FILE:-}" ] || [ -z "${ZGLOSTO_PGBACKREST_REPO2_S3_KEY_SECRET_FILE:-}" ]; then
        printf 'ZGLOSTO_PGBACKREST_REPO2_S3_KEY_FILE and ZGLOSTO_PGBACKREST_REPO2_S3_KEY_SECRET_FILE are required for repo2\n' >&2
        exit 78
    fi
    repo2_s3_key="$(read_single_line_secret 'pgBackRest repo2 S3 key' "$ZGLOSTO_PGBACKREST_REPO2_S3_KEY_FILE" 1)"
    repo2_s3_key_secret="$(read_single_line_secret 'pgBackRest repo2 S3 secret key' "$ZGLOSTO_PGBACKREST_REPO2_S3_KEY_SECRET_FILE" 1)"
    repo2_path="${ZGLOSTO_PGBACKREST_REPO2_PATH:-/pgbackrest}"
    repo2_region="${ZGLOSTO_PGBACKREST_REPO2_S3_REGION:-us-east-1}"
    repo2_uri_style="${ZGLOSTO_PGBACKREST_REPO2_S3_URI_STYLE:-path}"
    repo2_verify_tls="${ZGLOSTO_PGBACKREST_REPO2_VERIFY_TLS:-y}"
    repo2_retention_full="${ZGLOSTO_PGBACKREST_REPO2_RETENTION_FULL:-4}"
    repo2_retention_diff="${ZGLOSTO_PGBACKREST_REPO2_RETENTION_DIFF:-14}"

    if [ "$repo2_uri_style" != 'path' ] && [ "$repo2_uri_style" != 'host' ]; then
        printf 'ZGLOSTO_PGBACKREST_REPO2_S3_URI_STYLE must be path or host\n' >&2
        exit 78
    fi
    if [ "$repo2_verify_tls" != 'y' ] && [ "$repo2_verify_tls" != 'n' ]; then
        printf 'ZGLOSTO_PGBACKREST_REPO2_VERIFY_TLS must be y or n\n' >&2
        exit 78
    fi
    case "$repo2_retention_full" in
        ''|*[!0-9]*)
            printf 'ZGLOSTO_PGBACKREST_REPO2_RETENTION_FULL must be a positive integer\n' >&2
            exit 78
            ;;
    esac
    case "$repo2_retention_diff" in
        ''|*[!0-9]*)
            printf 'ZGLOSTO_PGBACKREST_REPO2_RETENTION_DIFF must be a positive integer\n' >&2
            exit 78
            ;;
    esac

    install -o postgres -g postgres -m 0600 /dev/null /run/postgresql/pgbackrest.d/repo2-s3.conf
    {
        printf '[global]\n'
        printf 'repo2-type=s3\n'
        printf 'repo2-path=%s\n' "$repo2_path"
        printf 'repo2-s3-bucket=%s\n' "$ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET"
        printf 'repo2-s3-endpoint=%s\n' "$ZGLOSTO_PGBACKREST_REPO2_S3_ENDPOINT"
        printf 'repo2-s3-region=%s\n' "$repo2_region"
        printf 'repo2-s3-uri-style=%s\n' "$repo2_uri_style"
        printf 'repo2-s3-key=%s\n' "$repo2_s3_key"
        printf 'repo2-s3-key-secret=%s\n' "$repo2_s3_key_secret"
        printf 'repo2-storage-verify-tls=%s\n' "$repo2_verify_tls"
        printf 'repo2-retention-full=%s\n' "$repo2_retention_full"
        printf 'repo2-retention-diff=%s\n' "$repo2_retention_diff"
        if [ -n "${ZGLOSTO_PGBACKREST_REPO2_S3_CA_FILE:-}" ]; then
            if [ ! -r "$ZGLOSTO_PGBACKREST_REPO2_S3_CA_FILE" ]; then
                printf 'pgBackRest repo2 S3 CA file is not readable: %s\n' "$ZGLOSTO_PGBACKREST_REPO2_S3_CA_FILE" >&2
                exit 78
            fi
            printf 'repo2-storage-ca-file=%s\n' "$ZGLOSTO_PGBACKREST_REPO2_S3_CA_FILE"
        fi
        repo2_cipher_file="${ZGLOSTO_PGBACKREST_REPO2_CIPHER_PASS_FILE:-${ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE:-}}"
        if [ -n "$repo2_cipher_file" ]; then
            repo2_cipher_pass="$(read_single_line_secret 'pgBackRest repo2 cipher passphrase' "$repo2_cipher_file" 32)"
            printf 'repo2-cipher-type=aes-256-cbc\n'
            printf 'repo2-cipher-pass=%s\n' "$repo2_cipher_pass"
            unset repo2_cipher_pass
        fi
    } > /run/postgresql/pgbackrest.d/repo2-s3.conf
    unset repo2_s3_key repo2_s3_key_secret
    pgbackrest_repo2_enabled=1
fi

mkdir -p /var/lib/pgbackrest
chown postgres:postgres /var/lib/pgbackrest
install -o postgres -g postgres -m 0600 /dev/null /run/pgbackrest-runtime.env
printf 'PGBACKREST_PG_PORT=%q\nPGBACKREST_PG_USER=%q\nPGBACKREST_REPO2_ENABLED=%q\n' \
    "$POSTGRES_PORT" "$POSTGRES_USER" "$pgbackrest_repo2_enabled" \
    > /run/pgbackrest-runtime.env

/usr/local/bin/docker-entrypoint.sh "$@" &
postgres_pid=$!

forward_signal() {
    kill -TERM "$postgres_pid" 2>/dev/null || true
}

trap forward_signal INT TERM

until pg_isready -p "$POSTGRES_PORT" -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; do
    if ! kill -0 "$postgres_pid" 2>/dev/null; then
        wait "$postgres_pid"
        exit $?
    fi
    sleep 1
done

pgbackrest_command=(
    gosu postgres pgbackrest
    --stanza=zglosto_db
    --pg1-port="$POSTGRES_PORT"
    --pg1-user="$POSTGRES_USER"
)

# `info` rejects pg* options, so it gets its own command line.
pgbackrest_info_command=(gosu postgres pgbackrest --stanza=zglosto_db --output=json info)

stop_postgres_and_exit() {
    trap - ERR
    kill -TERM "$postgres_pid" 2>/dev/null || true
    wait "$postgres_pid" || true
    exit "$1"
}

# Any failing pgBackRest step (including a non-zero `info`) must shut PostgreSQL
# down cleanly instead of letting `set -e` drop PID 1 under a running server.
trap 'pgbackrest_status=$?; printf "pgBackRest bootstrap failed (exit %s); stopping PostgreSQL.\n" "$pgbackrest_status" >&2; stop_postgres_and_exit "$pgbackrest_status"' ERR

pgbackrest_info_json="$("${pgbackrest_info_command[@]}")"
if [[ "$pgbackrest_info_json" == *'"code":99'* ]]; then
    # With a cipher configured, a plaintext (or differently keyed) repository surfaces as CryptoError.
    printf '%s\n' \
        'pgBackRest repository cannot be read with the configured cipher settings.' \
        'Do not reuse a plaintext stanza: initialise a fresh encrypted repository (docs/backup-restore.md).' >&2
    stop_postgres_and_exit 78
fi
if [[ "$pgbackrest_info_json" == *'"code":1,'* || "$pgbackrest_info_json" == *'"code":3,'* ]]; then
    echo 'Creating pgBackRest stanza...'
    "${pgbackrest_command[@]}" stanza-create
fi

"${pgbackrest_command[@]}" check
if [ "$pgbackrest_repo2_enabled" = '1' ]; then
    for repo in 1 2; do
        repo_info_json="$(gosu postgres pgbackrest --stanza=zglosto_db --repo="$repo" --output=json info)"
        if [[ "$repo_info_json" != *'"type":"full"'* ]]; then
            printf 'Creating initial pgBackRest full backup on repo%s...\n' "$repo"
            "${pgbackrest_command[@]}" --repo="$repo" --type=full backup
        fi
    done
else
    pgbackrest_info_json="$("${pgbackrest_info_command[@]}")"
    if [[ "$pgbackrest_info_json" != *'"type":"full"'* ]]; then
        echo 'Creating initial pgBackRest full backup...'
        "${pgbackrest_command[@]}" --type=full backup
    fi
fi

trap - ERR
wait "$postgres_pid"
