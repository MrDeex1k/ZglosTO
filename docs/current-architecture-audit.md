# Audyt stanu obecnego ZglosTO

Dokument jest źródłem prawdy o architekturze działającej w bieżącej wersji repozytorium.
Obejmuje Docker Compose, Kubernetes i K3s, kontrakty między usługami, model danych, role,
sesje i zmienne środowiskowe.

Powiązane dokumenty:

- [przegląd techniczny](technical-overview.md) — krótkie wprowadzenie i granice usług;
- [baseline kontraktów API](api-contracts-baseline.md) — HTTP, sesje i błędy;
- [profile infrastruktury](infrastructure-profiles.md) — różnice między wdrożeniami;
- [rejestr decyzji](architecture-decisions.md) — uzasadnienie wyborów.

Certyfikację konkretnego środowiska produkcyjnego wykonuje się
[osobno dla każdej instancji](phase-12-certification-plan.md).

## Snapshot architektury

### Usługi i odpowiedzialności

| Usługa              | Katalog           | Runtime / obraz                            | Port                | Rola                                                  |
| ------------------- | ----------------- | ------------------------------------------ | ------------------- | ----------------------------------------------------- |
| `frontend`          | `frontend/`       | Bun 1.5.0 build + Nginx 1.31.11            | `8080` w kontenerze | SPA React dla mieszkańca, służb i admina              |
| `desktop`           | `desktop/`        | Electron 45 + Electron Packager            | instancja HTTPS     | Panel operacyjny dla służb i admina                   |
| `backend`           | `backend/`        | Bun 1.5.0 + NestJS 12 stable + Express 5   | `3000`              | API incydentów, statystyk i administracji             |
| `authorization`     | `authorization/`  | Bun 1.5.0 + Hono 4 + Better Auth           | `9956` mTLS         | logowanie, rejestracja, sesja, role z `uzytkownicy`   |
| `llm_gateway`       | `llm_gateway/`    | Bun 1.5.0 + Hono 4 + TypeScript            | `8130`              | stabilna granica backendu do wymiennego runtime'u LLM |
| Docker Model Runner | poza repozytorium | llama.cpp + Gemma 3 1B QAT                 | API hosta DMR       | opcjonalna inferencja za gatewayem                    |
| `database`          | `database/`       | PostgreSQL 18.6 + `pg_cron` + `pgbackrest` | `${POSTGRES_PORT}`  | dane domenowe i tabele Better Auth                    |
| `pgbouncer`         | obraz zewnętrzny  | PgBouncer 1.25.2                           | `6432`              | transaction pooling dla backendu i authorization      |
| `rustfs`            | obraz zewnętrzny  | RustFS 1.0.0-rc.5                          | `9000` wewnętrznie  | domyślny lokalny provider Object Storage zgodny z S3  |
| `redis`             | obraz zewnętrzny  | Redis 8.10.1                               | `6379` wewnętrznie  | opcjonalny cache i współdzielony rate limiting        |
| `nginx`             | `nginx/`          | Nginx 1.31.11                              | `1235`              | reverse proxy dla frontendu, auth, backendu i LLM     |

### Sieci i uruchomienie lokalne

Docker Compose definiuje trzy sieci:

- `internal-net` (`internal: true`): `database`, `pgbouncer`, `authorization`, `backend`,
  `llm_gateway`, `rustfs`, `nginx`
- `external-net`: `frontend`, `nginx`
- `llm-runtime-net`: granica sieciowa gatewaya; backend nie ma bezpośredniej ścieżki do API
  runtime'u modelu. W wariancie `models` endpoint DMR wstrzykuje Docker Compose.

Stan obecny:

- lokalny runtime jest zorientowany na `docker compose`;
- `database`, `pgbouncer`, `authorization`, `backend`, `frontend`, `llm_gateway`, `rustfs` i `nginx`
  maja healthchecki Compose;
- backend i authorization rozrozniaja liveness procesu od readiness zależnego od PostgreSQL;
- bazowy Compose uruchamia `llm_gateway` z `LLM_RUNTIME=disabled`, więc brak modelu nie
  blokuje aplikacji;
- `docker-compose.llm.yml` jest wariantem opt-in korzystającym z top-level `models`.

### Produkcyjny kandydat Compose

Faza 9 dostarczyła osobny `docker-compose.production.yml`, plikowe sekrety, HTTPS, limity,
rotację logów oraz automatyzację hostową. Faza 11 zastąpiła obrazy z registry lokalnymi,
zweryfikowanymi artefaktami z builda źródłowego. Produkcyjny selektor domyślnie dodaje
RustFS, a warianty Redis, observability i LLM są wzajemnie wyłączne i niezależne. Bieżący
Compose pozostaje podstawą testów integracyjnych, a profil produkcyjny kandydatem do
certyfikacji w Fazie 12.

Faza 11 odchudziła i utwardziła obrazy, dodała natywny produkcyjny build ze źródeł na
serwerze instalacji oraz domknęła hardening, automatyzację i testy wariantów produkcyjnego
Compose. Bieżący proces zachowuje statyczny skan repozytorium, kontrolę sekretów, kontrakt
obrazów i testy runtime, ale nie generuje SBOM ani nie uruchamia Trivy. Centralne registry i
GitHub-hosted runners nie należą do bieżącej ścieżki. Compose jest priorytetem, K3s
pozostaje opcjonalnym następnym profilem, a rozbudowany Kubernetes jest zamrożony. Faza 12
ma certyfikować najpierw Compose, w tym hostowy firewall, rotację certyfikatów, DR oraz
SLA/RTO/RPO uwzględniające brak HA pojedynczego hosta.

## Przepływ ruchu

### Wejście przez Nginx

Nginx udostępnia jeden serwer `:1235` dla aplikacji.

Routing na `:1235`:

- `/` -> `frontend:8080`
- `/api/auth/` -> `https://authorization:9956/api/auth/` z certyfikatem `nginx-client`
- `/api/` -> `backend:3000/` z usunieciem publicznego prefiksu `/api`
- wyłącznie `/llm/health` -> `llm_gateway:8130/health`; endpoint klasyfikacji jest wewnętrzny

### Faktyczny model wywołań z frontendu

Frontend korzysta z jednego modelu same-origin:

- `VITE_API_BASE_URL=/api`
- Better Auth używa domyślnego `/api/auth`
- `VITE_LLM_BASE_URL=/llm`

W Compose jedynym publicznym wejściem aplikacji jest Nginx. Porty `3000` i `9956` pozostają
wewnętrzne, a Authorization wymaga mTLS. Docelowy K8s zostanie dostosowany w jego fazie
modernizacji. W development Vite udostępnia te same prefiksy i proxy do lokalnych procesów:

- `/api/auth` -> lokalne authorization `https://localhost:9956`, z certyfikatem
  `nginx-client` i bez zmiany ścieżki;
- `/api` -> lokalny backend `:3000`, z usunięciem prefiksu;
- `/llm` -> lokalny LLM `:8123`, z usunięciem prefiksu.

## Frontend

### Stack

- React `19.2.8`
- Vite `8.2.2`
- TypeScript `7.0.2` (natywny kompilator Go udostepniany jako `tsc`)
- Tailwind `4.3.3`
- shadcn/ui `base-nova` na Base UI
- Better Auth client

Jedynym package managerem JavaScript/TypeScript jest Bun `1.5.0`, z jednym `bun.lock` w katalogu głównym i workspace obejmującym `frontend`, `backend`, `authorization`, `llm_gateway`, `Mobile`, `desktop`, `docs-site` i `packages/*`. Wspólny toolchain używa Oxlint `1.95.0`, Oxfmt `0.80.0` oraz skryptów root `bun run lint`, `bun run format`, `bun run format:check`, `bun run typecheck`, `bun run build` i `bun run test`. Oxlint działa obecnie bez trybu type-aware; pełny typecheck wykonuje osobno TypeScript 7. `oxlint-tsgolint` nie jest zainstalowany. Bezpośrednie zależności są przypięte dokładnie, wrapper Bun/SFW odrzuca publikacje młodsze niż 3 godziny, a operacje na zależnościach JavaScript są chronione przez lokalny Socket Firewall (`sfw`) i skrypty `bun run deps:*`.

Workspace `docs-site` jest również częścią monorepo: Nimbus i Astro generują statyczne
`/docs`, dołączane do obrazu frontendu i obsługiwane przez Nginx. Dokumentacja nie wymaga
osobnej usługi runtime. Publikowane źródła wybiera `docs-site/content-map.mjs` z `docs/`
oraz jawnie dopuszczonych instrukcji `Mobile/`; pozostałe materiały pozostają w repozytorium.
Bun uruchamia generator, testy i build. TS7 sprawdza kod TypeScript, a izolowany TS6
obsługuje API Astro/Volar dla szablonów. Mobile zachowuje osobny pin TS6.
Wersje i wyjątki opisuje [polityka zależności](dependency-policy.md).

Lokalne komponenty bazowe korzystają z shadcn/ui `base-nova` na Base UI. Zasady opisuje
[kontrakt wyglądu WEB](design-system.md), a ich przestrzeganie sprawdza
`bun run check:source`.

### Struktura aplikacji

Frontend jest aplikacją TanStack Start działającą jako SPA z routingiem plikowym TanStack
Router. Publiczne trasy obejmują stronę główną, logowanie i rejestrację. Trasa nadrzędna
`/dashboard` wymaga zweryfikowanej sesji, a trasy dashboardów egzekwują role:

- `/dashboard/admin` — `admin`;
- `/dashboard/sluzby` — `sluzby`;
- `/dashboard/mieszkaniec` — `mieszkaniec`.

Loadery tras przygotowują cache TanStack Query przed renderem. Komponenty odczytują te same
dane przez `useQuery`; frontend nie utrzymuje drugiej kopii stanu serwerowego.

### Dostępność panelu administratora w WEB

Pełny Panel Administratora WEB jest obecnie przeznaczony dla komputerów. Administrator
otwierający `/dashboard/admin` na rozpoznanym telefonie lub tablecie widzi informację, że do
zarządzania systemem wymagany jest komputer, zamiast właściwego panelu.

Blokada działa przed pobraniem prywatnych danych administratora: loader trasy nie wykonuje
`ensureQueryData`, a globalne zapytanie administratora pozostaje wyłączone. Detekcja korzysta
z UA Client Hints, identyfikatorów mobilnych w `User-Agent` oraz osobnego przypadku iPada
używającego desktopowego identyfikatora platformy.

Jest to ograniczenie UX i deklaracja aktualnie wspieranego interfejsu, a nie granica
bezpieczeństwa. Tryb desktopowy lub zmiana sygnałów przeglądarki może ominąć detekcję.
Backend nadal niezależnie uwierzytelnia sesję i wymaga roli `admin` dla wszystkich endpointów
`/api/admin/*`. Aplikacja Mobile ma osobny, bardziej restrykcyjny kontrakt roli administratora
opisany w [architekturze Mobile](../Mobile/ARCHITECTURE.md#role-aware-shell).

### Kontrakty używane przez frontend

Frontend wywołuje następujące endpointy:

| Cel                                            | Metoda  | Ścieżka                                    |
| ---------------------------------------------- | ------- | ------------------------------------------ |
| lista naprawionych zgłoszeń na stronie głównej | `GET`   | `/mieszkaniec/incydenty/glowna`            |
| prywatne zgłoszenia mieszkańca                 | `GET`   | `/mieszkaniec/incydenty`                   |
| dodanie zgłoszenia                             | `POST`  | `/mieszkaniec/incydenty`                   |
| lista zgłoszeń służb                           | `GET`   | `/sluzby/incydenty`                        |
| zmiana statusu przez służby                    | `PATCH` | `/sluzby/incydenty/:id/status`             |
| zmiana flagi sprawdzenia przez służby          | `PATCH` | `/sluzby/incydenty/:id/sprawdzenie`        |
| dodanie zdjęcia rozwiązania                    | `POST`  | `/sluzby/incydenty/:id/zdjecie_rozwiazane` |
| lista wszystkich zgłoszeń dla admina           | `GET`   | `/admin/incydenty`                         |
| zmiana statusu przez admina                    | `PATCH` | `/admin/incydenty/:id/status`              |
| zmiana przypisania służby przez admina         | `PATCH` | `/admin/incydenty/:id/typ`                 |
| zmiana flagi sprawdzenia przez admina          | `PATCH` | `/admin/incydenty/:id/sprawdzenie`         |
| zmiana roli / przypisania usługi użytkownika   | `PATCH` | `/admin/uzytkownicy/service-key`           |
| health LLM                                     | `GET`   | `/health` na bazie `VITE_LLM_BASE_URL`     |

### Model danych po stronie UI

UI mapuje stan backendu na lokalny model `Incident`:

- status biznesowy backendu: `reported`, `in_progress`, `resolved`
- status uproszczony w UI: `pending`, `in-progress`, `resolved`

Mapowanie statusu biznesowego oraz polskich etykiet UI znajduje się w
`frontend/src/lib/incident-status.ts`; transformacje odpowiedzi API są wykonywane w
`frontend/src/queries/incidents.ts`.

## Authorization

### Stack

- Better Auth `1.6.27`
- Hono `4.13.2` z `@hono/node-server` `2.1.0`
- Bun 1.5.0; TypeScript jest kompilowany przez `bun run build` do JavaScript w `dist`
- PostgreSQL przez `pg`

Authorization nie ma już zależności od Express, `cors`, `@types/express` ani `@types/cors`.
CORS realizuje `hono/cors`, a polityka źródeł pozostaje objęta zamrożonym kontraktem
integracyjnym. Kontrola źródeł blokuje ponowne dodanie starych pakietów do tego serwisu.

### Endpointy potwierdzone w kodzie

Serwis `authorization` wystawia:

- `GET/POST /api/auth/*` przez natywny Fetch handler Better Auth
- `GET /health/live`, `GET /health/ready` i zgodnościowy `GET /health`
- `GET /api/verify-session`

Serwis używa Better Auth jako głównego kontraktu auth. Repo nie trzyma lokalnej, ręcznie napisanej implementacji logowania; logika sesji i kont użytkowników jest delegowana do Better Auth.

### Model sesji i ról

Źródła danych auth:

- tabele Better Auth: `"user"`, `session`, `account`, `verification`
- tabela domenowa `uzytkownicy`

Role są dokładane do sesji przez plugin `customSession`:

- `uprawnienia`: `mieszkaniec` | `sluzby` | `admin`
- `serviceKey`: stabilny klucz aktywnej służby albo `null`

Po rejestracji hook auth tworzy wpis w `uzytkownicy` z domyślną rolą:

- `uprawnienia='mieszkaniec'`
- `service_key=NULL`

### CORS i originy

Auth dopuszcza:

- `process.env.FRONTEND_ORIGIN`
- `http://localhost:5173`

Serwis działa na `PORT` z `.env`.

## Backend

### Stack

- NestJS 12.0.1 z `@nestjs/platform-express` i Express 5 jako adapterem HTTP
- Bun 1.5.0 jako runtime startowy
- TypeScript 7/TSGO, Zod/Standard Schema i OpenAPI
- `pg` przez PgBouncer/TLS, provider-neutralny S3 i RabbitMQ/AMQPS

### Routing

Backend wystawia kontrolery:

- `/health/*`
- `/config/public`
- `/images/:id`
- `/mieszkaniec`
- `/sluzby`
- `/admin`

Diagnostyczne `GET /protected` nie istnieje w aktywnym NestJS. Surowe OpenAPI jest dostępne
przez Nginx jako `GET /api/openapi.json`; Swagger UI jest wyłączony.

Backend nie serwuje frontendu i nie ma catch-all SPA.

### Autoryzacja backendu

Autoryzacja dla `/sluzby` i `/admin` działa przez middleware `requireAuth(...)`.

Mechanizm:

1. backend przekazuje pełny nagłówek `Cookie`;
2. backend woła `GET ${AUTH_SERVICE_URL}/api/verify-session`;
3. jeśli sesja jest poprawna, user jest dokładany do `req.user`;
4. backend porównuje `user.uprawnienia` z listą dozwolonych ról.

Konsekwencje:

- backend jest ciasno sprzężony z kształtem sesji Better Auth;
- ścieżka do walidacji sesji jest kontraktem technicznym krytycznym dla backendu;
- role aplikacyjne nie są walidowane lokalnie w bazie backendu, tylko przez sesję zwróconą przez auth.

### Endpointy domenowe

#### Mieszkaniec

| Metoda | Ścieżka                         | Auth          | Uwagi                                                      |
| ------ | ------------------------------- | ------------- | ---------------------------------------------------------- |
| `GET`  | `/mieszkaniec/incydenty`        | `mieszkaniec` | prywatna lista po `reporter_user_id`                       |
| `GET`  | `/mieszkaniec/incydenty/glowna` | brak          | 15 ostatnich naprawionych zgłoszeń                         |
| `POST` | `/mieszkaniec/incydenty`        | opcjonalna    | anonimowy/sesyjny zapis, Object Storage i klasyfikacja LLM |

#### Służby

| Metoda  | Ścieżka                                    | Auth     | Uwagi                                           |
| ------- | ------------------------------------------ | -------- | ----------------------------------------------- |
| `GET`   | `/sluzby/incydenty`                        | `sluzby` | filtr po `req.user.serviceKey`                  |
| `GET`   | `/sluzby/statystyki`                       | `sluzby` | statystyki per status                           |
| `PATCH` | `/sluzby/incydenty/:id/status`             | `sluzby` | ustawia status i datę rozwiązania               |
| `PATCH` | `/sluzby/incydenty/:id/sprawdzenie`        | `sluzby` | ustawia flagę sprawdzenia                       |
| `PATCH` | `/sluzby/incydenty/:id/typ`                | `sluzby` | zmienia typ służby                              |
| `POST`  | `/sluzby/incydenty/:id/zdjecie_rozwiazane` | `sluzby` | zapisuje zdjęcie przez neutralny Object Storage |

#### Admin

| Metoda  | Ścieżka                            | Auth    | Uwagi                                              |
| ------- | ---------------------------------- | ------- | -------------------------------------------------- |
| `GET`   | `/admin/statystyki`                | `admin` | statystyki globalne                                |
| `GET`   | `/admin/incydenty`                 | `admin` | pełna lista zgłoszeń                               |
| `PATCH` | `/admin/incydenty/:id/sprawdzenie` | `admin` | zmiana flagi                                       |
| `PATCH` | `/admin/incydenty/:id/typ`         | `admin` | zmiana przypisania                                 |
| `PATCH` | `/admin/incydenty/:id/status`      | `admin` | dowolna zmiana statusu                             |
| `PATCH` | `/admin/uzytkownicy/service-key`   | `admin` | przypisanie `uprawnienia` i `serviceKey` po emailu |

### Format obrazów

Frontend przesyła zdjęcie binarnie przez krótko ważny presigned PUT, a JSON zgłoszenia zawiera
tylko jednorazowy `uploadId`. Dla lokalnego RustFS publiczny URL wskazuje host `uploads.*`
na Nginx, który strumieniuje wyłącznie `PUT`/`OPTIONS` do prywatnego `rustfs:9000`; dla
zewnętrznego S3/R2 URL wskazuje providera bezpośrednio. Backend
weryfikuje `HEAD`, a Sharp ponownie waliduje faktyczne bajty. PostgreSQL przechowuje w
`incident_images` wyłącznie klucze obiektów,
checksumy, MIME, rozmiary, status przetwarzania i przyszłe metadane WebP. Listy incydentów
zwracają referencje do kontrolowanych endpointów obrazów, nigdy base64 ani `Buffer`. Po
zatwierdzeniu WebP oryginał jest usuwany przez idempotentny cleanup workera.

Domyślny Compose używa prywatnego RustFS. Wariant `docker-compose.base.yml` pozwala
podłączyć AWS S3, Cloudflare R2 lub innego providera zgodnego z S3 wyłącznie przez `S3_*`.

## LLM gateway i Docker Model Runner

### Stack

- `llm_gateway`: Hono + Bun 1.5.0 + TypeScript;
- runtime: Docker Model Runner 1.2.6 z llama.cpp;
- model: `ai/gemma3-qat:1B-Q4_K_M`, digest
  `sha256:9f84c113e1f1085bddaffad1acb07c90e59487f0c7e25028f1811e71efba9599`;
- kontekst `4096`, cache KV `q4_0/q4_0`, temperatura `0.1`;
- timeout DMR `5000 ms`, krańcowy timeout backendu `7000 ms`.

### Kontrakt

| Metoda  | Ścieżka              | Body                             | Odpowiedź                                                         |
| ------- | -------------------- | -------------------------------- | ----------------------------------------------------------------- |
| `GET`   | `/health`            | brak                             | `{ status, service, model, enabled, loaded, error? }`             |
| `QUERY` | `/classify-incident` | `{ description, address, city }` | `{ classification, serviceKey, confidence, source, reason, ... }` |

Zachowanie biznesowe:

- backend przesyła treść zapytania metodą `QUERY` zgodną z RFC 10008; przejściowy handler
  `POST` w gatewayu służy wyłącznie zgodnemu rolloutowi i nie jest używany przez bieżący backend;
- gateway wymaga JSON, zwraca `Accept-Query: application/json` i blokuje przechowywanie
  odpowiedzi przez `Cache-Control: no-store`;
- mTLS nadal ogranicza dostęp do workloadu backendu, a HMAC wiąże metodę, ścieżkę i body;
- gateway normalizuje wynik do `municipal`, `emergency` albo `unknown`;
- backend odpytuje wyłącznie `llm_gateway`;
- brak modelu nie blokuje zapisu zgloszenia.

DMR nie jest domyślnie uruchamiany ani pobierany. Aktywuje go `docker-compose.llm.yml` bez
zmiany kontraktu backendu. Python, UV, FastAPI i cache Hugging Face nie są już częścią repo.

## Baza danych

### Stack i runtime

- PostgreSQL `18.6`
- `pg_cron`
- `pgbackrest`
- wolumeny: `postgres-data`, `pgbackrest-data`

### Tabele auth

Better Auth używa tabel:

- `"user"`
- `session`
- `account`
- `verification`

### Tabele domenowe

#### `incydenty`

Kluczowe pola:

- `id_zgloszenia uuid PRIMARY KEY DEFAULT uuidv7()`
- `opis_zgloszenia varchar(255)`
- `mail_zglaszajacego varchar(254)`
- `adres_zgloszenia varchar(50)`
- `latitude double precision NULL`
- `longitude double precision NULL`
- `sprawdzenie_incydentu boolean`
- `status_incydentu status_incydentu_enum`
- `service_key varchar(64) -> service_types(service_key)`
- `LLM_odpowiedz text`
- pola daty i czasu zgłoszenia oraz rozwiązania

Enumy:

- `status_incydentu_enum`: `reported`, `in_progress`, `resolved`
- `service_types` materializuje stabilne klucze katalogu White Label, aktywność i kolejność;
  brak wpisu w nowym YAML-u dezaktywuje rekord, a triggery blokują nowe przypisania bez
  naruszania historii.

#### `incident_images`

Tabela przechowuje po jednym zdjęciu rodzaju `report` i `resolution` dla incydentu. Zawiera
klucz oryginału, przyszłego WebP, MIME, rozmiary, checksumy, rewizję, wymiary, kod błędu oraz
stan `pending`, `processing`, `ready` albo `failed`. Binarne pliki nie są przechowywane w
PostgreSQL.

#### `media_processing_jobs` i `outbox_events`

Tabele zapewniają trwałe, idempotentne przetwarzanie mediów oraz atomową publikację zadań do
RabbitMQ. Publisher odzyskuje blokady, czeka na confirm i dopiero wtedy ustawia `published`.
`consumed_messages` atomowo wiąże efekt handlera z parą `consumerName + messageId`. Payloady
zawierają identyfikatory i object keys, nigdy bajty/base64.

#### `uzytkownicy`

Kluczowe pola:

- `id_uzytkownika` -> FK do `"user"(id)`
- `uprawnienia uprawnienia_enum`
- `service_key varchar(64) -> service_types(service_key)`

Constraint:

- jeśli `uprawnienia != 'sluzby'`, to `service_key` musi być `NULL`

### Backup i zadania cykliczne

pgBackRest archiwizuje WAL oraz wykonuje kopie pełne i różnicowe przez kontrolowany wrapper.
`pg_cron` uruchamia codzienną kopię różnicową o 03:00 i pełną w niedzielę o 02:00. Niezależny
snapshot instalacji łączy logiczny `pg_dump`, archiwum aktywnego Object Storage, audyt i sumy
SHA-256. Automatyczna integracja wykonuje destrukcyjny restore drill. Szczegóły opisuje
[procedura backup/restore](backup-restore.md).

## Zmienne środowiskowe

Wersjonowany `.env.example` i [katalog zmiennych](environment-variables.md) sa zrodlem
prawdy dla lokalnego Compose. Nie są mechanizmem dostarczania sekretów produkcyjnych.
Docelowe profile Compose, Kubernetes i K3s zachowują te same nazwy konfiguracji, ale sekrety
otrzymują z mechanizmu właściwego dla profilu. Lokalny `.env` pozostaje ignorowany przez Git.

Compose nie przekazuje juz calego `.env` do kazdego kontenera. Jawne bloki `environment` rozdzielaja:

- dane i haslo PostgreSQL do `database`;
- bezposredni `DATABASE_DIRECT_URL` do operacji w `database` oraz upstreamu `pgbouncer`;
- `DATABASE_URL` wskazujacy `pgbouncer:6432` do uslug aplikacyjnych;
- `DATABASE_URL`, sekret Better Auth i publiczne originy do `authorization`;
- `DATABASE_URL`, wewnetrzny auth URL i ustawienia timeout/fallback LLM do `backend`;
- ustawienia runtime'u i modelu wyłącznie do `llm_gateway`.

Backend, authorization i gateway walidują wymagane zmienne przed startem. DMR nie wymaga
tokenu Hugging Face. Frontend ma wyłącznie publiczne ścieżki same-origin w
`frontend/.env.production`; do bundla nie trafiają sekrety.

## Kubernetes i K3s

Repo zawiera manifesty dla:

- `frontend`
- `backend`
- `authorization`
- `database`
- `llm-gateway`
- `nginx`

Dodatkowe elementy:

- HPA dla `frontend`, `backend`, `authorization`
- PDB dla `backend`
- ingress
- PVC dla `database`, `pgbackrest`
- NetworkPolicy

Stan obecny manifestów nie jest w pełni spójny z kodem i Compose. Nie istnieje jeszcze
zatwierdzony overlay K3s ani osobne bramki produkcyjne dla Kubernetes i K3s.

## Wykryte niespójności i ryzyka

### 1. Model routingu frontendu — rozwiązane

ADR-003 przyjmuje jeden kontrakt same-origin dla przeglądarki: `/api`, `/api/auth` i `/llm`. Compose/K8s realizują go przez Nginx, a Vite przez dev proxy. Backend i authorization nie publikują już portów hosta w Compose. CORS i `trustedOrigins` są ograniczone do publicznego origin oraz lokalnego Vite dev servera.

### 2. Backend nie ma `GET /health`, ale K8s go wymaga — rozwiazane

Backend udostepnia `/health/live`, `/health/ready` oraz kompatybilne `/health`. Readiness sprawdza PostgreSQL, a probes K8s korzystaja z rozdzielonych endpointow.

### 3. Backend w K8s dostaje inne zmienne niż te, których używa kod — częściowo rozwiązane

Kod backendu używa:

- `AUTH_SERVICE_URL`
- wymaganego `DATABASE_URL`; nie ma juz alternatywnej konfiguracji zlozonej z `DB_*` i
  `POSTGRES_*`;

Manifest przekazuje juz wymagane dla routingu i auth:

- `NODE_ENV`
- `FRONTEND_ORIGIN`
- `AUTH_SERVICE_URL`
- `DATABASE_URL`

PgBouncer jest wdrozony i przetestowany w Docker Compose. Manifest K8s nadal wskazuje
`pgbouncer`, ale jego docelowy Deployment, Service, sekrety, limity i NetworkPolicy pozostaja
zakresem profesjonalnej modernizacji wszystkich trzech profili w Fazie 9.

### 4. Backend serwuje `frontend/dist` — rozwiązane

Backend jest API-only. Usunięto `express.static("../frontend/dist")` i catch-all
zwracający `index.html`. TanStack Start buduje statyczny artefakt w
`frontend/dist/client`; osobny kontener frontendowy serwuje `_shell.html`, a Nginx jest
właścicielem publicznego routingu.

### 5. Tozsamosc mieszkańca — wdrozona i przetestowana

`POST /mieszkaniec/incydenty` pozwala na anonimowy zapis ze znormalizowanym e-mailem oraz opcjonalna sesje. Dla zalogowanego mieszkanca backend zapisuje `reporter_user_id` i wymaga zgodnosci e-maila formularza z sesja. `GET /mieszkaniec/incydenty` nie przyjmuje parametru e-mail, wymaga sesji i roli `mieszkaniec`, a dane wybiera wylacznie przez `reporter_user_id`.

Po potwierdzeniu e-maila hook Better Auth przypisuje anonimowa historie. Endpoint profilu wykonuje dodatkowo idempotentne przypisanie tylko wtedy, gdy tabela `user` potwierdza `email_verified = TRUE`, co zabezpiecza migracje i ponowienia. Zestaw integracyjny przechodzi przez rzeczywisty link weryfikacyjny Better Auth i potwierdza, ze niezweryfikowane konto nie przejmuje historii.

### 6. Obrazy w PostgreSQL jako `bytea` — rozwiązane

Kolumny `bytea` zostały usunięte bez migracji danych testowych. Pliki znajdują się w aktywnym
Object Storage, a PostgreSQL przechowuje wyłącznie referencje i metadane. Neutralny adapter,
wariant z RustFS i bez niego, kontrolowany odczyt oraz backup/restore są wdrożone i pokryte testem
integracyjnym.

### 7. Testy integracyjne i smoke Compose — rozwiazane dla Fazy 0

Repo zawiera izolowany [smoke test startu Compose](compose-smoke-tests.md), ktory sprawdza build, healthchecki, restarty i publiczny routing bez modelu LLM, oraz osobny zestaw integracyjny (`bun run test:integration`). Zestaw biznesowy pokrywa rejestracje, logowanie, prawdziwy link potwierdzajacy Better Auth, przejecie historii, role, panel admina, izolacje sluzb, statusy, zdjecia i wszystkie zaakceptowane warianty LLM.

Oba srodowiska korzystaja z osobnych projektow Compose i danych w `tmpfs`; nie modyfikuja zwyklych wolumenow lokalnych.

### 8. Healthchecki są niepełne — rozwiazane dla uslug Fazy 0

Minimalny kontrakt obejmuje frontend, backend, authorization, database, `llm_gateway` i
publiczny Nginx. Compose czeka na zdrowe zależności, a K8s będzie
zaktualizowany w dedykowanej fazie wdrożeniowej. Szczegóły są w
[dokumencie healthchecków](healthchecks.md).

### 9. Strukturalny fallback LLM — wdrozony i przetestowany

Frontend wysyła zgłoszenie bezpośrednio do backendu i nie odpytuje LLM osobno. Backend
wywołuje gateway z krańcowym timeoutem, zapisuje `classification`, `modelAvailable`, `source`
i `reason`, a awarie mapuje na `unknown` bez blokowania zapisu. Gateway normalizuje odpowiedź
Docker Model Runner albo kontrolowany fallback `disabled`. UI potwierdza przyjęcie zgłoszenia
ze wskazaniem służby. Wynik `emergency` dodaje zalecenie telefonu na 112 i wyjaśnia, że
zapis w aplikacji nie wzywa służb ratunkowych. `unknown` nie ujawnia technicznej awarii LLM.

Backend zachowuje wybraną i zwalidowaną służbę niezależnie od wyniku LLM. `routing.fallbackServiceKey` konfiguracji White Label służy jedynie zgłoszeniom bez wskazanej służby. Przejściowy model runner zwraca `serviceKey: null`, więc nie zna i nie może nadpisać routingu miasta. Smoke test pokrywa rzeczywisty wariant `disabled`, a kontrolowany zestaw integracyjny dodatkowo `municipal`, `emergency`, `timeout`, `unavailable` i `invalid_response`.

### 10. TLS/mTLS transportu — wdrożone w Compose

Lokalny generator tworzy oddzielne Service CA i Database CA poza repozytorium i obrazami.
Authorization udostępnia wewnętrzny listener TLS 1.3/mTLS na `9956`, waliduje certyfikat oraz
URI SAN workloadu i ogranicza backend, Nginx oraz healthcheck do właściwych endpointów.
Backend i Nginx używają osobnych certyfikatów, weryfikują Service CA i DNS `authorization`
oraz łączą się wyłącznie przez HTTPS `9956`. Healthcheck używa trzeciej, minimalnej
tożsamości. Listener HTTP `9955` nie istnieje. Backend i Authorization weryfikują PgBouncera
przez Database CA, PgBouncer weryfikuje PostgreSQL przez `verify-full`, a oba odcinki wymagają
TLS 1.3 i SCRAM. Bezpośrednie migracje, backup i restore również używają `verify-full`;
plaintext jest odrzucany. Szczegóły opisuje
[kontrakt bezpieczeństwa transportu](transport-security.md).
