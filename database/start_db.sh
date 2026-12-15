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

install -d -o postgres -g postgres -m 0700 /run/postgresql/pgbackrest.d
rm -f /run/postgresql/pgbackrest.d/cipher.conf
if [ -n "${ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE:-}" ]; then
    if [ ! -r "$ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE" ]; then
        printf 'pgBackRest cipher passphrase file is not readable: %s\n' "$ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE" >&2
        exit 78
    fi
    pgbackrest_cipher_pass="$(cat -- "$ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE")"
    pgbackrest_cipher_pass="${pgbackrest_cipher_pass%$'\r'}"
    if [ "${#pgbackrest_cipher_pass}" -lt 32 ] || [ "$pgbackrest_cipher_pass" != "$(printf '%s' "$pgbackrest_cipher_pass" | tr -d '\r\n')" ]; then
        printf 'pgBackRest cipher passphrase must be a single line of at least 32 characters\n' >&2
        exit 78
    fi
    install -o postgres -g postgres -m 0600 /dev/null /run/postgresql/pgbackrest.d/cipher.conf
    printf '[global]\nrepo1-cipher-type=aes-256-cbc\nrepo1-cipher-pass=%s\n' "$pgbackrest_cipher_pass" \
        > /run/postgresql/pgbackrest.d/cipher.conf
    unset pgbackrest_cipher_pass
fi

mkdir -p /var/lib/pgbackrest
chown postgres:postgres /var/lib/pgbackrest
install -o postgres -g postgres -m 0600 /dev/null /run/pgbackrest-runtime.env
printf 'PGBACKREST_PG_PORT=%q\nPGBACKREST_PG_USER=%q\n' "$POSTGRES_PORT" "$POSTGRES_USER" \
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
pgbackrest_info_json="$("${pgbackrest_info_command[@]}")"
if [[ "$pgbackrest_info_json" != *'"type":"full"'* ]]; then
    echo 'Creating initial pgBackRest full backup...'
    "${pgbackrest_command[@]}" --type=full backup
fi

trap - ERR
wait "$postgres_pid"
