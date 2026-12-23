# Obrazy kontenerowe

## Aktualny baseline

Projekt używa następujących przypiętych obrazów:

| Obszar                                          | Obraz                                                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| parser Dockerfile w BuildKit                    | `docker/dockerfile:1.29.0`                                                                     |
| kompilacja pomocniczego narzędzia bazy          | `golang:1.27.5-alpine3.25` z przypiętym digestem                                               |
| minimalny runtime usług Bun                     | `alpine:3.25.0` + binarny Bun 1.5.0                                                            |
| publiczny Nginx i runtime statycznego frontendu | `nginx:1.31.11-alpine3.24-slim`                                                                |
| opcjonalny model DMR                            | `zglosto/basal-2.0-mini:q5_k_m`                                                                |
| baza własnego obrazu database                   | `postgres:19.0-alpine3.25`                                                                     |
| własny obraz poolera                            | `pgbouncer/Dockerfile` bazujący na `edoburu/pgbouncer:v1.26.1-p1`                              |
| trwały broker bez panelu management             | `rabbitmq:4.4.1-alpine`                                                                        |
| opcjonalny lokalny Redis                        | `redis:8.12.2-alpine3.23`                                                                      |
| lokalny Object Storage zgodny z S3              | `rustfs/rustfs:1.0.7`                                                                          |
| klient do inicjalizacji RustFS                  | `rustfs/rc:v0.1.38` z przypiętym digestem                                                      |
| OpenTelemetry Collector                         | `otel/opentelemetry-collector-contrib:0.167.0`                                                 |
| Prometheus                                      | `prom/prometheus:v3.17.0`                                                                      |
| Loki                                            | `grafana/loki:3.7.11`                                                                          |
| Tempo                                           | `grafana/tempo:3.1.2`                                                                          |
| Alertmanager                                    | `prom/alertmanager:v0.35.1`                                                                    |
| Grafana                                         | `grafana/grafana:13.4.0`                                                                       |
| węzeł testowego klastra Kind                    | `kindest/node:v1.37.0@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5` |
| serwer testowego klastra K3s                    | `rancher/k3s:v1.37.3-k3s1`                                                                     |

Wersje są przypięte jawnie, aby kolejne buildy nie zmieniały runtime'u wyłącznie przez przesunięcie ruchomego tagu bazowego.

RustFS `1.0.7` jest przypiętym obrazem wieloarchitekturowym. Konfiguracja uruchamia go jako użytkownika
`10001`, zapisuje do wolumenu `/data`, nie publikuje portów `9000/9001` na hoście i jest
sprawdzany przez `/health/ready`. Produkcyjny klaster oraz PVC pozostają zakresem Fazy 9.

PgBouncer `1.26.1` zawiera poprawki bezpieczeństwa dla linii 1.26. Obraz `-p1`
obsługuje `linux/amd64` i `linux/arm64` oraz
zawiera `psql` używane przez healthcheck. Projektowy wrapper działa od początku jako
`postgres:postgres`, kopiuje montowany klucz do chronionego katalogu runtime i uruchamia
oryginalny entrypoint bez `su-exec`; dzięki temu
PgBouncer może zakończyć TLS 1.3 bez zapisywania klucza w obrazie. Nie korzystamy z ruchomego
`latest`.

RabbitMQ `4.4.1` jest aktualnym przypiętym obrazem. Projektowy obraz
kopiuje konfigurację TLS i healthcheck, wyłącza listener plaintext `5672`, nie uruchamia
pluginu ani listenera management i utrzymuje dane w osobnym wolumenie. Plugin Prometheus
pozostaje dostępny wyłącznie w sieci prywatnej.

PostgreSQL korzysta z wariantu Alpine. Etap pomocniczy buduje `pg_cron` 1.6.8 przy użyciu
`pg_config` z obrazu PostgreSQL 19 i kompiluje pgBackRest 2.60.1 z archiwum zweryfikowanego
przez SHA-256. Finalny obraz zawiera `pg_cron.so`, pliki rozszerzenia, binarny pgBackRest
oraz wymagane biblioteki runtime.

Model DMR to oficjalny Basal 2.0 Mini 1,5B Q5_K_M, z przypiętą rewizją
Hugging Face i SHA-256 GGUF. Przygotowanie przez `scripts/prepare-basal-dmr.sh` oraz
wymagania opisuje [instrukcja DMR](docker-model-runner.md). Nie jest obrazem
aplikacyjnym budowanym przez `build-images.sh`.

Buildery używają Bun 1.5.0 z przypiętego digestem obrazu Alpine (musl, amd64/arm64), bez binarki Node. Bun wykonuje frozen install, CLI kompilatora, build Vite oraz skrypty stagingu. `scripts/stage-production.ts` zbiera wyłącznie produkcyjny graf workspace i ich dist do pustego katalogu. Osobna instalacja production/offline/frozen tworzy samodzielny store. Obraz zawiera ten graf w `/app`, a katalog roboczy usługi to `/app/backend`, `/app/authorization` lub `/app/llm_gateway`. Komendy `dist/...` i użytkownik non-root pozostają zachowane. Runtime Bun zastępuje Node; finalne obrazy usług nie zawierają binarki Node.

Backend HTTP i `media_worker` są budowane z tego samego, niezmiennego artefaktu
`backend/Dockerfile`, ale Compose uruchamia je jako dwa niezależne procesy i kontenery z
różnymi komendami, ENV, healthcheckami oraz limitami zasobów. Worker nie dziedziczy runtime'u
procesu backendu i nie otwiera portu `3000`; współdzielenie obrazu ogranicza wyłącznie
duplikowanie zależności i kodu infrastrukturalnego. Pipeline workera używa dokładnie
przypiętego `sharp@0.35.5`; natywne binaria libvips są instalowane przez Bun dla platformy
obrazu podczas builda, a test obrazu wykonuje rzeczywiste kodowanie WebP.

## PostgreSQL 19

PostgreSQL 19 używa docelowego układu danych zgodnego z oficjalnym obrazem:

- wolumen jest montowany w `/var/lib/postgresql`;
- `PGDATA=/var/lib/postgresql/19/docker`;
- `pgBackRest` używa `pg1-path=/var/lib/postgresql/19/docker`;
- smoke test montuje `tmpfs` na `/var/lib/postgresql`.

Przy danych wymagających zachowania aktualizacja musi przebiegać przez sprawdzony backup i restore. Obecne środowisko nie jest produkcyjne, dlatego można również świadomie utworzyć czysty wolumen.

## Obrazy aplikacyjne w profilach produkcyjnych

Host instalacji buduje osiem obrazów ze źródeł, natywnie dla własnej architektury. Projekt
nie używa centralnego registry, QEMU ani `push`.

Build wymaga czystego checkoutu przy dokładnym tagu Git. Nadaje obrazom lokalny tag
`wersja-architektura-revision`, zapisuje manifest oraz `images.env` i uruchamia
`bun run check:images:target`. Manifesty Kubernetes i K3s nie używają `latest`: wspólna baza
Kustomize ma techniczny tag `phase9-baseline`, który `deploy.sh` zastępuje tagiem wydania.

Własne obrazy mają w Compose `pull_policy: never`, a przypięte komponenty zewnętrzne
`missing`. Restart hosta nie wymaga więc sieci. Po udanej promocji `production-compose.sh`
usuwa nieaktywne lokalne tagi ZgłosTO i zostawia zestaw z `current.images.env`. Nie usuwa
aktywnych obrazów ani wolumenów. Procedurę opisuje
[runbook Compose](production-compose-runbook.md).

### Wymagania i limity

Źródłem prawdy jest `deploy/image-production-contract.json`, a punktem odniesienia dla
kontroli regresji `deploy/image-audit-baseline.json`.

| Obraz                      | Limit rozmiaru |
| -------------------------- | -------------- |
| `authorization`            | 260 MB         |
| `backend` i `media_worker` | 275 MB         |
| `llm_gateway`              | 205 MB         |
| `frontend`                 | 65 MB          |
| `database`                 | 490 MB         |
| `pgbouncer`                | 20 MB          |
| `rabbitmq`                 | 175 MB         |
| `nginx`                    | 65 MB          |

- Rozmiar nie może wzrosnąć o więcej niż 5% względem punktu odniesienia.
- Obsługiwane platformy to `linux/amd64` i `linux/arm64`.
- Równoległy build ma trwać najwyżej 900 s bez cache i 240 s z cache.
- Usługi aplikacyjne i PgBouncer działają bez uprawnień root. Frontend i Nginx nasłuchują na
  portach nieuprzywilejowanych. PostgreSQL i RabbitMQ używają root tylko podczas
  inicjalizacji, a potem przechodzą na własnego użytkownika.
- Obraz runtime nie zawiera sekretów, źródeł, lockfile, testów ani source map. System plików
  jest tylko do odczytu tam, gdzie usługa to obsługuje.
- O gotowości usługi decydują healthchecki Compose, Kubernetes i K3s.

```bash
bun run check:image-contract  # spójność kontraktu
bun run check:images:local    # lokalne obrazy i limit regresji
bun run check:images:target   # końcowa kontrola rozmiaru i zabezpieczeń
```

## Aktualizacja 2026-11-13: region lokalnego storage

RustFS 1.0.5 weryfikuje region przy tworzeniu bucketa. Lokalne profile Compose
przekazują `S3_REGION` jako `RUSTFS_REGION`, a komponent Kubernetes pobiera go
z tego samego ConfigMap co backend. Brak tej konfiguracji przy regionie klienta
`eu-central-1` powodował odrzucenie CreateBucket przez serwer z domyślnym
`us-east-1`, niedostępność storage oraz negatywną gotowość backendu i workera.
Test `dist/storage/verify-storage.js` potwierdził błąd przed zmianą i pełny cykl
put/get/head/delete po poprawce; gotowość backendu wróciła z 503 do 200.
