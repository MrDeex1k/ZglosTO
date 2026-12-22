# Przewodnik wdrożenia infrastruktury (runbook dla agenta)

Ten dokument jest instrukcją wykonawczą przeznaczoną dla agenta (lub operatora) wdrażającego
konkretną instancję ZgłosTO (white-label / self-hosted) na docelowym środowisku
(**Docker Compose** lub **Kubernetes / K3s**).

Dokument opisuje 4 niezależne, uniwersalne moduły infrastrukturalne, których nie wolno
wpisywać na sztywno do głównego repozytorium (ponieważ zależą od docelowych sekretów,
kanału alertów lub dostawcy chmury), wraz z dokładną procedurą wdrożenia i weryfikacji:

1. **Eksportery Prometheusa** (`postgres_exporter`, `pgbouncer_exporter`, `redis_exporter`).
2. **Docelowy odbiorca Alertmanagera** (zastąpienie `local-null`).
3. **Off-site backup `pgBackRest` (`repo2` S3-compatible)** — wbudowana obsługa przez zmienne `ZGLOSTO_PGBACKREST_REPO2_*`.
4. **Lokalny TLS dla Redisa** — opcjonalny overlay `docker-compose.redis.local.tls.yml` do parytetu z K8s/external.

---

## 0. Dane wejściowe do zebrania przed startem

Zanim zmodyfikujesz konfigurację dla konkretnego wdrożenia, zbierz od operatora wyłącznie
brakujące wartości dla modułów, które mają zostać włączone:

| Moduł                 | Wymagane decyzje / parametry                                                                                                                                                 | Gdzie zapisać (nigdy w Gicie)                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Wspólne               | Typ wdrożenia: `compose` / `kubernetes` / `k3s`; nazwa środowiska / miasta                                                                                                   | Overlay wdrożeniowy                                       |
| 1. Eksportery         | Czy włączyć `postgres_exporter`, `pgbouncer_exporter`, `redis_exporter`; czy użyć dedykowanej roli PG `pg_monitor`                                                           | Secret K8s / plik sekretów hosta                          |
| 2. Alertmanager       | Docelowy kanał alertów: `webhook` (Slack/Teams/Discord/Mattermost/custom), `pagerduty` lub `email` (SMTP) + URL/sekret                                                       | Secret K8s / `/etc/zglosto/secrets/`                      |
| 3. pgBackRest `repo2` | `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_URI_STYLE` (`path`/`host`), pliki sekretów `S3_KEY`, `S3_KEY_SECRET`, hasło szyfrujące (`>=32` znaki), opcjonalnie `S3_CA_FILE` | Secret K8s / `/run/secrets/`                              |
| 4. Redis TLS (local)  | Czy włączyć TLS w lokalnym Compose (`docker-compose.redis.local.tls.yml`)                                                                                                    | `.certs/service/` + `REDIS_URL_SECRET_FILE` (`rediss://`) |

**Zasady bezpieczeństwa dla agenta:**

- Nigdy nie commituj haseł, kluczy S3, URL-i webhooków ani kluczy prywatnych TLS do repozytorium.
- Wszystkie zmiany specyficzne dla jednego wdrożenia trzymaj w dedykowanym overlayu Kustomize
  (`k8s/overlays/<klient>/`) lub dodatkowym pliku Compose (`docker-compose.<klient>.yml`).
- Po każdej zmianie w repozytorium uruchom odpowiednie walidatory (`bun run check:observability`,
  `bun run check:redis`, `bun run test:infrastructure`).

---

## Moduł 1: Eksportery Prometheusa (PostgreSQL, PgBouncer, Redis)

### Stan bazowy w repozytorium

[observability/prometheus.yaml](../observability/prometheus.yaml) zbiera obecnie:

- `otel-collector:9464` (metryki aplikacji),
- `otel-collector:8888` (metryki collectora),
- `rabbitmq:15692` (wbudowany plugin `rabbitmq_prometheus`).

Brakuje metryk silnika bazy, poolera PgBouncer oraz Redisa.

### Krok 1.1: Rola monitorująca w PostgreSQL (zalecane)

Utwórz dedykowaną rolę read-only z minimalnymi uprawnieniami:

```sql
CREATE ROLE zglosto_metrics WITH LOGIN PASSWORD '<STRONG_PASSWORD>' CONNECTION LIMIT 5;
GRANT pg_monitor TO zglosto_metrics;
```

### Krok 1.2: Dodanie eksporterów (Compose lub K8s)

Użyj przypiętych obrazów z digestem SHA-256 i pełnym hardeningiem (`read_only: true`,
`cap_drop: [ALL]`, `no-new-privileges:true`, brak publikacji portów na hosta):

- **PostgreSQL:** `prometheuscommunity/postgres-exporter` (port `9187`)
  - `DATA_SOURCE_URI`: `database:54325/zglosto_db?sslmode=verify-full&sslrootcert=/run/secrets/database/ca.crt`
  - `DATA_SOURCE_USER` / `DATA_SOURCE_PASS_FILE`: poświadczenia roli `zglosto_metrics`
- **PgBouncer:** `prometheuscommunity/pgbouncer-exporter` (port `9127`)
  - `--pgBouncer.connectionString=postgres://zglosto_metrics:<pass>@pgbouncer:6432/pgbouncer?sslmode=verify-full&sslrootcert=/run/secrets/database/ca.crt`
  - Upewnij się, że `zglosto_metrics` jest wpisane w `stats_users` w `pgbouncer/pgbouncer.ini`.
- **Redis (tylko gdy `REDIS_MODE=local`):** `oliver006/redis_exporter` (port `9121`)
  - `REDIS_ADDR`: `redis://redis:6379` (lub `rediss://redis:6379` przy włączonym TLS + `REDIS_EXPORTER_TLS_CA_CERT_FILE=/run/secrets/redis/ca.crt`)
  - `REDIS_USER` / `REDIS_PASSWORD_FILE`: dedykowany użytkownik ACL z uprawnieniami wyłącznie `+ping +info +config|get +slowlog|len` (`+@read` nie jest wymagane).

### Krok 1.3: Wpisy `scrape_configs` w `prometheus.yaml` (overlay wdrożeniowy)

```yaml
scrape_configs:
  - job_name: zglosto-postgres
    static_configs:
      - targets: [postgres-exporter:9187]
  - job_name: zglosto-pgbouncer
    static_configs:
      - targets: [pgbouncer-exporter:9127]
  - job_name: zglosto-redis
    static_configs:
      - targets: [redis-exporter:9121]
```

### Krok 1.4: Rekomendowane reguły alertów (do dołączenia w `prometheus-rules.yaml`)

```yaml
- alert: ZglostoPgBouncerClientsWaiting
  expr: max(pgbouncer_pools_client_waiting_connections) > 0
  for: 2m
  labels:
    severity: warning
  annotations:
    summary: PgBouncer queues client connections for over 2 minutes

- alert: ZglostoPostgresConnectionsHigh
  expr: |
    sum(pg_stat_activity_count)
      / clamp_min(max(pg_settings_max_connections), 1) > 0.85
  for: 5m
  labels:
    severity: warning
  annotations:
    summary: PostgreSQL active connections exceed 85% of max_connections

- alert: ZglostoRedisMemoryHigh
  expr: |
    redis_memory_used_bytes
      / clamp_min(redis_memory_max_bytes, 1) > 0.85
  for: 5m
  labels:
    severity: warning
  annotations:
    summary: Redis memory usage exceeds 85% of maxmemory
```

### Weryfikacja Modułu 1

- Sprawdź `GET /api/v1/targets` w Prometheusie: wszystkie nowe targety mają `health: "up"`.
- Jeśli używasz K8s, dodaj odpowiednie `NetworkPolicy` pozwalające wyłącznie Prometheusowi na ruch do portów `9187`, `9127`, `9121`.

---

## Moduł 2: Produkcyjny odbiorca Alertmanagera

### Stan bazowy w repozytorium

[observability/alertmanager.yaml](../observability/alertmanager.yaml) używa odbiorcy `local-null`,
który celowo odrzuca alerty w środowisku lokalnym. **Nie wolno zostawiać `local-null` na produkcji.**

### Krok 2.1: Konfiguracja odbiorcy w overlayu produkcyjnym

Wybierz wariant zgodny z systemem powiadomień klienta i podaj sekrety przez plik (`*_file`),
nigdy w jawnym YAML-u w repozytorium:

#### Wariant A — generyczny Webhook (Slack / Mattermost / Teams / Discord / własny endpoint)

```yaml
route:
  receiver: ops-webhook
  group_by: [alertname, service_name]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - matchers:
        - severity = critical
      repeat_interval: 1h
      receiver: ops-webhook

receivers:
  - name: ops-webhook
    webhook_configs:
      - url_file: /run/secrets/alertmanager/webhook_url
        send_resolved: true
        http_config:
          tls_config:
            min_version: TLS13
```

#### Wariant B — E-mail (SMTP)

```yaml
receivers:
  - name: ops-email
    email_configs:
      - to: 'ops@miasto.example'
        from: 'alerts@zglosto.example'
        smarthost: 'smtp.example.gov.pl:587'
        auth_username: 'alerts@zglosto.example'
        auth_password_file: /run/secrets/alertmanager/smtp_password
        require_tls: true
        send_resolved: true
```

#### Wariant C — PagerDuty (dla `severity = critical`)

```yaml
receivers:
  - name: ops-pagerduty
    pagerduty_configs:
      - routing_key_file: /run/secrets/alertmanager/pagerduty_routing_key
        send_resolved: true
```

### Weryfikacja Modułu 2

1. Zwaliduj składnię pliku: `amtool check-config /etc/alertmanager/alertmanager.yaml`.
2. Wyślij testowy alert (np. `amtool alert add alertname=ZglostoTestAlert severity=warning`)
   i potwierdź jego dostarczenie na docelowym kanale, a następnie zamknij alert.

---

## Moduł 3: Off-site backup `pgBackRest` (`repo2` S3-compatible)

### Stan bazowy w repozytorium

[database/start_db.sh](../database/start_db.sh) i
[database/run_pgbackrest_backup.sh](../database/run_pgbackrest_backup.sh) obsługują natywnie
opcjonalne drugie repozytorium `repo2` (`type=s3`) konfigurowane przez zmienne środowiskowe.
Gdy `ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET` jest puste, baza korzysta wyłącznie z lokalnego
`repo1` (`/var/lib/pgbackrest`).

### Zmienne środowiskowe dla `database`

| Zmienna                                       | Wymagana przy `repo2` | Opis / wartość domyślna                                                                                                        |
| --------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET`          | Tak                   | Nazwa bucketu S3/R2/B2/MinIO/RustFS poza domeną awarii hosta                                                                   |
| `ZGLOSTO_PGBACKREST_REPO2_S3_ENDPOINT`        | Tak                   | Endpoint S3 (np. `s3.eu-central-1.amazonaws.com` lub `<account>.r2.cloudflarestorage.com`)                                     |
| `ZGLOSTO_PGBACKREST_REPO2_S3_KEY_FILE`        | Tak                   | Ścieżka do pliku z Access Key ID (sekret, `0400`/`0440`)                                                                       |
| `ZGLOSTO_PGBACKREST_REPO2_S3_KEY_SECRET_FILE` | Tak                   | Ścieżka do pliku z Secret Access Key (sekret, `0400`/`0440`)                                                                   |
| `ZGLOSTO_PGBACKREST_REPO2_S3_REGION`          | Nie                   | Region S3 (domyślnie `us-east-1`)                                                                                              |
| `ZGLOSTO_PGBACKREST_REPO2_S3_URI_STYLE`       | Nie                   | `path` (domyślnie, bezpieczne dla R2/MinIO/RustFS) lub `host`                                                                  |
| `ZGLOSTO_PGBACKREST_REPO2_PATH`               | Nie                   | Prefiks w buckecie (domyślnie `/pgbackrest`)                                                                                   |
| `ZGLOSTO_PGBACKREST_REPO2_RETENTION_FULL`     | Nie                   | Liczba pełnych kopii w `repo2` (domyślnie `4`)                                                                                 |
| `ZGLOSTO_PGBACKREST_REPO2_RETENTION_DIFF`     | Nie                   | Liczba kopii różnicowych w `repo2` (domyślnie `14`)                                                                            |
| `ZGLOSTO_PGBACKREST_REPO2_CIPHER_PASS_FILE`   | Zalecane              | Osobne hasło szyfrowania AES-256-CBC dla `repo2` (`>=32` znaki); jeśli puste, dziedziczy `ZGLOSTO_PGBACKREST_CIPHER_PASS_FILE` |
| `ZGLOSTO_PGBACKREST_REPO2_S3_CA_FILE`         | Nie                   | Ścieżka do prywatnego CA dla endpointu S3 (np. prywatny MinIO/RustFS)                                                          |
| `ZGLOSTO_PGBACKREST_REPO2_VERIFY_TLS`         | Nie                   | `y` (domyślnie) — nie wyłączaj na produkcji                                                                                    |

### Krok 3.1: Włączenie `repo2`

1. Utwórz dedykowany bucket S3 z **włączonym wersjonowaniem** i (jeśli wspierane) retencją
   Object Lock oraz dedykowane klucze IAM ograniczone wyłącznie do tego bucketu.
2. Zamontuj pliki sekretów (`s3_key`, `s3_key_secret`, `cipher_pass`) w kontenerze `database`
   i ustaw powyższe zmienne środowiskowe.
3. W K8s dodaj `NetworkPolicy` zezwalającą podowi `database` na ruch wychodzący HTTPS (`443`)
   do docelowego endpointu S3 (z wykluczeniem `169.254.169.254/32`).
4. Skonfiguruj cykliczne wywołanie (hostowy `systemd timer` / `cron` lub K8s `CronJob`):
   - pełny backup (np. raz w tygodniu): `/usr/local/bin/run_pgbackrest_backup.sh full`
   - różnicowy (np. codziennie): `/usr/local/bin/run_pgbackrest_backup.sh diff`
   - (opcjonalnie tylko dla `repo2`): `/usr/local/bin/run_pgbackrest_backup.sh full 2`

   Awaria jednego repozytorium nie przerywa kopii do drugiego. Skrypt wypisuje wtedy numer
   repozytorium na stderr i kończy się kodem `1`, więc harmonogram powinien zgłaszać alert.

### Weryfikacja Modułu 3

```bash
# Sprawdzenie statusu obu repozytoriów (repo1 + repo2)
gosu postgres pgbackrest --stanza=zglosto_db info

# Weryfikacja archiwizacji WAL do obu repozytoriów
gosu postgres pgbackrest --stanza=zglosto_db --pg1-port="$POSTGRES_PORT" --pg1-user="$POSTGRES_USER" check

# Odtwarzanie z off-site repo2 (na czystym wolumenie, przy zatrzymanym PostgreSQL)
gosu postgres pgbackrest --stanza=zglosto_db --repo=2 restore
```

---

## Moduł 4: Lokalny TLS dla Redisa (parytet z K8s / external)

### Stan bazowy w repozytorium

Domyślny `docker-compose.redis.local.yml` uruchamia Redisa wewnątrz izolowanej sieci
`internal-net` bez TLS (wymóg kontraktu fazy 10). Aby przetestować lokalnie pełne szyfrowanie
TLS 1.3 (`rediss://` + weryfikacja CA), repozytorium udostępnia opcjonalny overlay
[docker-compose.redis.local.tls.yml](../docker-compose.redis.local.tls.yml).

### Krok 4.1: Wygenerowanie certyfikatów i sekretu URL

1. Wygeneruj lokalne certyfikaty PKI (zawierają `redis-server.crt` / `redis-server.key`
   podpisane przez Service CA):
   ```bash
   bun run certs:dev
   ```
2. Przygotuj plik sekretu `REDIS_URL_SECRET_FILE` ze schematem **`rediss://`** (zamiast `redis://`),
   np.:
   ```text
   rediss://zglosto_app:<HASLO>@redis:6379/0
   ```
3. Uruchom stack z overlayem TLS:
   ```bash
   docker compose \
     -f docker-compose.yml \
     -f docker-compose.redis.local.yml \
     -f docker-compose.redis.local.tls.yml \
     up -d
   ```

### Weryfikacja Modułu 4

- Healthcheck kontenera `redis` używa `redis-cli --tls --cacert /run/secrets/redis/ca.crt`
  i musi zgłosić status `healthy`.
- Port plaintext (`--port 0`) jest wyłączony — nieszyfrowane połączenie na `redis:6379` musi
  zostać odrzucone.
- `curl --fail http://localhost:1235/api/health/ready` musi zwrócić `"redis": "up"`.

---

## Końcowa checklista walidacyjna dla agenta

Po zastosowaniu wybranych modułów uruchom:

```bash
bun run check:observability
bun run check:redis
bun run check:redis-resilience
bun run test:infrastructure
bun run format:check
```

Dla wdrożeń produkcyjnych Compose dodatkowo:

```bash
bun run check:production-compose
```
