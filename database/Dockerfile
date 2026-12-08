# syntax=docker/dockerfile:1.29.0

ARG POSTGRES_IMAGE=postgres:19.0-alpine3.25

FROM golang:1.27.4-alpine3.24@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS privilege-dropper
# Keep the upstream gosu behavior, rebuilding its embedded standard library.
RUN CGO_ENABLED=0 GOBIN=/out go install github.com/tianon/gosu@1.19

FROM ${POSTGRES_IMAGE} AS extensions

# Compile against the server in the final image. Alpine 3.24 packages target PostgreSQL 18.
ADD https://github.com/citusdata/pg_cron.git#5cedfa472ccc83567aa23ec645925ed8489a7797 /src/pg_cron
ADD --checksum=sha256:c6d8190fee982f0febdd2ca5ca112f83b4b0905ef9949e9cf64a46a6cc138026 https://github.com/pgbackrest/pgbackrest/releases/download/release%2F2.60.1/pgbackrest-2.60.1.tar.gz /tmp/pgbackrest.tar.gz
RUN apk add --no-cache build-base bzip2-dev curl-dev libxml2-dev lz4-dev meson openssl-dev libssh2-dev zlib-dev zstd-dev \
 && make -C /src/pg_cron with_llvm=no install DESTDIR=/out \
 && tar -xzf /tmp/pgbackrest.tar.gz -C /src \
 && meson setup /build/pgbackrest /src/pgbackrest-2.60.1 --prefix=/usr/local --sysconfdir=/etc \
 && DESTDIR=/out meson install -C /build/pgbackrest

FROM ${POSTGRES_IMAGE}

COPY --from=privilege-dropper /out/gosu /usr/local/bin/gosu

RUN apk add --no-cache libbz2 libssh2 \
 && echo "shared_preload_libraries = 'pg_cron'" >> /usr/local/share/postgresql/postgresql.conf.sample \
 && echo "cron.database_name = 'zglosto_db'" >> /usr/local/share/postgresql/postgresql.conf.sample \
 && echo "archive_mode = 'on'" >> /usr/local/share/postgresql/postgresql.conf.sample \
 && echo "archive_command = 'pgbackrest --stanza=zglosto_db archive-push %p'" >> /usr/local/share/postgresql/postgresql.conf.sample \
 && echo "restore_command = 'pgbackrest --stanza=zglosto_db archive-get %f %p'" >> /usr/local/share/postgresql/postgresql.conf.sample

COPY --from=extensions /out/usr/local/bin/pgbackrest /usr/local/bin/pgbackrest
COPY --from=extensions /out/usr/local/lib/postgresql/pg_cron.so /usr/local/lib/postgresql/pg_cron.so
COPY --from=extensions /out/usr/local/share/postgresql/extension/pg_cron* /usr/local/share/postgresql/extension/

COPY database/pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
# pgBackRest reads conf.d by default; start_db.sh writes the runtime cipher file to tmpfs.
RUN ln -s /run/postgresql/pgbackrest.d /etc/pgbackrest/conf.d
COPY database/pg_hba.conf /etc/postgresql/pg_hba.conf
COPY database/init-scripts /docker-entrypoint-initdb.d

COPY database/start_db.sh /usr/local/bin/start_db.sh
COPY database/run_pgbackrest_backup.sh /usr/local/bin/run_pgbackrest_backup.sh
COPY scripts/container-load-secrets.sh /usr/local/bin/load-container-secrets
RUN chmod 0644 /etc/postgresql/pg_hba.conf \
 && chmod +x /usr/local/bin/start_db.sh /usr/local/bin/run_pgbackrest_backup.sh \
 && chmod 0555 /usr/local/bin/load-container-secrets
ENTRYPOINT ["/usr/local/bin/load-container-secrets", "/usr/local/bin/start_db.sh"]

EXPOSE 54325
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD pg_isready -h 127.0.0.1 -p "${POSTGRES_PORT:-54325}" -U "${POSTGRES_USER:-postgres}" || exit 1
