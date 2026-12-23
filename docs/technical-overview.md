# Przegląd techniczny ZgłosTO

Ten dokument zbiera szczegóły, które nie mieszczą się w [README produktu](../README.md):
pełny diagram usług, technologie warstw, mechanizmy ochrony danych i strukturę
repozytorium. Aktualny stan każdej usługi opisuje
[audyt bieżącej architektury](current-architecture-audit.md), a powody decyzji
[rejestr decyzji architektonicznych](architecture-decisions.md).

## Usługi i połączenia

```mermaid
flowchart LR
    web["WEB<br/>TanStack Start + React"]
    mobile["Mobile<br/>Expo + React Native"]
    desktop["Desktop<br/>Electron"]
    edge["Nginx<br/>publiczne wejście"]
    auth["Authorization<br/>Hono + Better Auth"]
    api["Backend<br/>NestJS API"]
    db["PostgreSQL<br/>+ PgBouncer"]
    queue["RabbitMQ<br/>outbox / jobs"]
    worker["media_worker<br/>Sharp → WebP"]
    storage["Object Storage<br/>RustFS / S3 / R2"]
    llm["LLM Gateway<br/>opcjonalny"]
    redis["Redis<br/>opcjonalny"]
    model["Model Runner<br/>opcjonalny"]
    config["White-Label YAML"]

    web --> edge
    mobile --> edge
    desktop --> edge
    edge --> auth
    edge --> api
    auth --> db
    api --> db
    api --> queue
    api --> storage
    queue --> worker
    worker --> storage
    worker --> db
    api --> llm
    llm --> model
    auth -.-> redis
    api -.-> redis
    llm -.-> redis
    config -.-> web
    config -.-> mobile
    config -.-> auth
    config -.-> api

    classDef optional stroke-dasharray: 6 4
    class llm,model,redis optional
```

- Klienci korzystają wyłącznie z publicznego wejścia Nginx, a Backend jest jedynym
  głównym API domenowym.
- Authorization przechowuje użytkowników i sesje w PostgreSQL, nadaje role i przypisuje
  wcześniejsze anonimowe zgłoszenia do potwierdzonego konta.
- `media_worker` nie wystawia publicznego HTTP.
- Redis po włączeniu przechowuje współdzielony stan tymczasowy, na przykład limity żądań
  i ochronę przed ich powtórzeniem.
- Lokalnie Object Storage dostarcza RustFS. Ten sam kontrakt obsługuje AWS S3,
  Cloudflare R2 i innych dostawców zgodnych z S3.

## Technologie

| Warstwa               | Technologie                                                                          |
| --------------------- | ------------------------------------------------------------------------------------ |
| WEB                   | React, TypeScript, TanStack Start, Router, Query i Form, Vite, Tailwind CSS, Base UI |
| Desktop               | Electron, Electron Packager; macOS i Windows                                         |
| Mobile                | Expo, React Native, Expo Router, SecureStore; iOS i Android                          |
| Wspólne pakiety       | TypeScript, Zod, i18next                                                             |
| API i konta           | NestJS, Hono, Better Auth, Bun                                                       |
| Dane i zdjęcia        | PostgreSQL, PgBouncer, RabbitMQ, Sharp, Object Storage zgodny z S3                   |
| Uruchomienie          | Docker Compose, Nginx, Kubernetes lub K3s, opcjonalnie Redis i Docker Model Runner   |
| Obserwowalność        | OpenTelemetry, Prometheus, Grafana, Loki, Tempo, Alertmanager                        |
| Dokumentacja          | Astro i Nimbus Docs, publikacja pod `/docs`                                          |
| Narzędzia programisty | Bun, Turborepo, Knip; Node.js dla natywnych narzędzi Mobile i Electron               |
| Testy                 | Vitest, Flashwright dla WEB i Desktop, e2e dla Mobile, React Doctor, Expo Doctor     |

Wersje zależności są przypięte w plikach `package.json` i w `bun.lock`. Zasady ich zmian
opisuje [polityka zależności](dependency-policy.md).

## Ochrona danych i odporność

- **Zdjęcia.** Klient wysyła plik bezpośrednio do prywatnego Object Storage przez krótko
  ważny adres. `media_worker` konwertuje go do WebP i usuwa oryginał. Szczegóły opisuje
  [kontrakt przetwarzania zdjęć](media-processing-contract.md).
- **Zadania w tle.** Backend zapisuje je razem ze zgłoszeniem w PostgreSQL (outbox),
  a RabbitMQ ponawia nieudane próby i odkłada trwałe błędy do osobnej kolejki.
- **Role.** Uprawnienia sprawdza API przy każdym żądaniu. Konto służby widzi tylko sprawy
  swojej służby. Mobile przechowuje sesję w SecureStore.
- **Połączenia.** Usługi komunikują się przez TLS lub mTLS, a sekrety pozostają poza
  obrazami i repozytorium. Zobacz [bezpieczeństwo transportu](transport-security.md).
- **Model językowy.** Jest opcjonalny i ma krótki limit czasu. Jego brak nie blokuje
  zapisania zgłoszenia, a jego odpowiedź nie wybiera służby. Zobacz
  [przyjęcie zgłoszenia](incident-acceptance.md).

## Struktura repozytorium

```text
frontend/                 WEB: strona publiczna, formularze i panele
desktop/                  Electron: panel operacyjny dla macOS i Windows
Mobile/                   natywny klient Expo dla iOS i Androida
backend/                  główne API domenowe NestJS i media_worker
authorization/            Better Auth, sesje i role
llm_gateway/              adapter opcjonalnego modelu
packages/                 kontrakty, i18n, White-Label i wspólne biblioteki usług
database/                 PostgreSQL, schemat startowy i backup/restore
pgbouncer/                pooling połączeń PostgreSQL
rabbitmq/                 konfiguracja brokera, kolejek i TLS
nginx/                    publiczny reverse proxy
config/white-label/       konfiguracje miast
k8s/                      manifesty Kubernetes i K3s
observability/            OpenTelemetry, Prometheus, Grafana, Loki, Tempo, Alertmanager
docs/                     instrukcje, bezpieczeństwo, wydania i archiwum
docs-site/                portal dokumentacji publikowany pod /docs
deploy/                   kontrakty obrazów, Compose i certyfikacji
scripts/                  kontrole, testy, buildy i operacje
tests/                    testy integracyjne i WEB
```
