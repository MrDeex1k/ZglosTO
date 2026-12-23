# Changelog

Wszystkie istotne zmiany projektu są dokumentowane w tym pliku. Od wydania `1.0.0`
historia zmian jest budowana na podstawie komunikatów zgodnych z Conventional Commits.

## [Unreleased]

## [2.0.0] - 2026-12-23

Wydanie obejmuje wszystkie zmiany od `1.1.0`: klienta Desktop, nowy wygląd WEB i Mobile,
PostgreSQL 19, transport gotowy na kryptografię postkwantową oraz portal dokumentacji.
Zakres i warunki wydania opisuje [dokument 2.0.0](docs/releases/2.0.0/README.md).

### Zmiany niezgodne z 1.x

- baza działa na PostgreSQL 19, a repozytorium zawiera wyłącznie aktualny schemat startowy;
  nie ma skryptów migracji z 1.x, instalacja 2.0 zaczyna od pustego wolumenu bazy;
- główne kolejki RabbitMQ mają limit dostarczeń `x-delivery-limit: 20`; broker z kolejkami
  z 1.x wymaga ich usunięcia według
  [kontraktu przetwarzania mediów](docs/media-processing-contract.md);
- ACL użytkownika Redis musi zawierać `+evalsha` obok `+eval`; pełną listę podają
  [zmienne środowiskowe](docs/environment-variables.md);
- listy zgłoszeń pobierane bez stronicowania zwracają najwyżej 500 najnowszych pozycji; lista
  służb nadal grupuje je według statusu, ale w grupie zaczyna od najnowszych;
- API wymaga podania obu współrzędnych zgłoszenia albo żadnej;
- lokalny klasyfikator domyślnie używa modelu Basal Mini Q5 zamiast Gemma 3;
- usunięto nakładki Compose dla zewnętrznego S3, Redis, OTLP i LLM, a `production-compose.sh`
  odrzuca tryb `external`; klient dodaje własną nakładkę według
  [runbooka Compose](docs/production-compose-runbook.md#własna-konfiguracja-klienta);
  profile Kubernetes i K3s są bez zmian;
- plik `docker-compose.no-rustfs.yml` nosi nazwę `docker-compose.base.yml`;
- polecenie `test:deployment:compose` zastąpiono przez `test:integration`, a
  `quality:phase1` przez `check:full`.

### Dodano

- ZgłosTO Desktop (Electron) dla służb i administratorów na macOS i Windows, z polskim menu
  i zapamiętywaniem rozmiaru okna;
- portal dokumentacji Nimbus pod `/docs` z wyszukiwarką, budowany z plików Markdown
  repozytorium;
- stronicowanie list zgłoszeń i klucze idempotencji chroniące przed podwójnym zgłoszeniem;
- prywatną diagnostykę decyzji klasyfikatora LLM;
- testy przeglądarkowe Flashwright dla WEB i Desktop oraz regresję e2e Mobile;
- usuwanie wygasłych sesji, weryfikacji, wpisów outbox i potwierdzeń zgłoszeń w partiach
  co 5 minut;
- opcjonalne drugie repozytorium pgBackRest w S3;
- [przewodnik wdrożenia infrastruktury](docs/deployment-infrastructure-guide.md).

### Zmieniono

- przeprojektowano widoki mieszkańca, służb i administratora w WEB i Mobile;
- przeniesiono Mobile na Expo SDK 58, NativeWind 5 i natywne kontrolki systemowe;
- publiczne widoki WEB działają także podczas ładowania sesji i awarii autoryzacji;
- przerwaną edycję zgłoszenia w WEB i wysyłkę w Mobile można bezpiecznie ponowić; poprawiono
  deep linki i odzyskiwanie weryfikacji e-mail;
- podzielono widoki aplikacji WEB na osobne moduły i włączono kompresję oraz trwały cache
  zasobów statycznych;
- dodano indeksy sesji, kont i list zgłoszeń, usunięto indeksy nadmiarowe;
- zaktualizowano Bun do `1.5.0`, zależności i obrazy; lint, formatowanie i kontrola typów
  używają natywnych poleceń Bun;
- uporządkowano dokumentację: usunięto archiwum zakończonych faz, raporty audytu i dokumenty
  wydania 1.0.0, a obowiązujące zasady przeniesiono do bieżących dokumentów;
- skrypty odczytują wersję wydania z głównego `package.json`;
- usunięto zakończone plany i roadmapy, scenariusze Maestro Mobile oraz surowe wyniki
  skanów; obowiązujące zasady przeniesiono do bieżącej dokumentacji;
- w głównym katalogu zostało 9 podstawowych plików Compose, nakładki testowe są w
  `tests/compose/`, a macierz produkcyjna ma 8 kombinacji modułów zamiast 54;
- projekt przyjmuje tylko zgłoszenia w Issues i prywatne zgłoszenia podatności; usunięto CLA,
  szablon pull requesta i pozwolenie na forki przygotowujące zewnętrzne zmiany;
- README prowadzi najpierw przez drogę jednego zgłoszenia i konfigurację miasta, a szczegóły
  techniczne są w `docs/technical-overview.md`; zrzuty WEB, Desktop i Mobile pokazują wersję 2.0.0.

### Naprawiono

- zapis zgłoszenia jest atomowy, a liczba ponowień przetwarzania ograniczona;
- brak obiektu w storage i uszkodzone zdjęcie kończą zadanie trwałym błędem zamiast
  kolejnych prób;
- podpisane adresy wysyłki zdjęć nie zawierają już sumy CRC32 pustego pliku, przez którą
  RustFS 1.1.0 odrzucał wysyłkę;
- awaria Redis nie blokuje logowania; limity działają wtedy w pamięci repliki;
- usługi kończą pracę w ograniczonym czasie i domykają bieżące zadania;
- usługi kończą zbyt długie zapytania do bazy i połączenia ze storage;
- konsument RabbitMQ anulowany przez broker wznawia pracę na nowym kanale, a healthcheck
  zgłasza jego brak;
- administrator zapisuje status i flagę sprawdzenia jednym żądaniem, a zmiana wprowadzona
  w międzyczasie przez inną osobę kończy się komunikatem o konflikcie zamiast nadpisania;
- zaległe oryginały zdjęć i porzucone wysyłki są usuwane kolejnymi partiami bez czekania na
  pełny interwał, a awaria storage nie wywołuje ciągłych ponowień;
- aplikacje WEB, Desktop i Mobile pokazują daty zgłoszeń w czasie polskim zamiast w UTC;
- filtry i daty w Mobile używają tych samych nazw statusów co WEB: „Zgłoszone”, „W naprawie”
  i „Naprawione”;
- logowanie i rejestracja w WEB pokazują przetłumaczony komunikat o błędzie zamiast
  technicznego angielskiego tekstu z serwera;
- pola formularzy w Mobile na Androidzie mają ten sam odstęp tekstu od krawędzi co na iOS;
- formularz zgłoszenia otwarty przed wczytaniem sesji nie traci wpisanych danych;
- zmiana służby przez administratora zawsze odświeża publiczną listę zgłoszeń;
- uprawnienia dopasowują adres e-mail bez względu na wielkość liter;
- Loki, Tempo i OpenTelemetry Collector mają działające healthchecki.

### Bezpieczeństwo i operacje

- połączenia używają TLS 1.3 z hybrydową wymianą kluczy tam, gdzie wspierają ją obie strony;
  zakres opisuje [dokument transportu](docs/transport-security.md);
- backupy i repozytorium pgBackRest są szyfrowane, a błąd szyfrowania przerywa operację;
- awaria jednego repozytorium pgBackRest nie przerywa kopii do drugiego, a skrypt kończy się
  wtedy błędem; retencja `repo2` musi być większa od zera;
- odpowiedzi API zależne od sesji mają nagłówek `Cache-Control: private, no-store`;
- dodano kontrakt szyfrowania wolumenów bazy i mediów oraz próby certyfikatów ML-DSA;
- wdrożono zalecenia audytu z 2026-11-13,
  w tym zaostrzone kontrole sesji i osobne role bazy dla usług;
- podniesiono pośrednie zależności `semver`, `undici`, `fast-uri` i `domutils` do wersji bez
  znanych podatności;
- [polityka bezpieczeństwa](SECURITY.md) wymienia znane ograniczenia wersji 2.0;
- audyt wydaniowy pomija tymczasowo jedno advisory pakietu `plist` z narzędzi budujących
  Desktop; powód i warunek usunięcia opisuje [polityka zależności](docs/dependency-policy.md).

### Ograniczenia wydania źródłowego

- repozytorium nie zawiera podpisanych buildów Desktop, iOS ani Android;
- certyfikację konkretnego hosta produkcyjnego (Faza 12) wykonuje się osobno dla każdej
  instancji.

## [1.1.0] - 2026-09-14

### Zmieniono

- zakończono migrację menedżera pakietów, usług, buildów i narzędzi na Bun 1.4.2;
  Node pozostaje w toolchainie Expo/Metro, a urządzenia Mobile używają Hermes;
- dodano kontrolę jednego lockfile, politykę aktualizacji przez Bun/SFW oraz próby
  odbioru Compose, Kubernetes, K3s i rollbacku; otwarte warunki produkcyjne opisuje
  [runbook Bun](docs/bun-deployment-runbook.md);
- wybrana przez mieszkańca służba jest zachowywana niezależnie od dostępności LLM, a WEB i
  Mobile pokazują wspólne komunikaty przyjęcia zgłoszenia, w tym wskazanie numeru 112;
- zaostrzono walidację origin i limity żądań autoryzacji oraz poprawiono timeouty,
  anulowanie żądań i obsługę prywatnych zdjęć w Mobile;
- poprawiono spójność backupu i restore oraz dodano profile K3s single-node i odtwarzania z
  Longhorn;
- zastąpiono NestJS 12 alpha oficjalną macierzą `12.0.1`, usunięto wyjątki prerelease i
  włączono finalną politykę konfliktów oraz specyficzności tras;
- zaktualizowano zależności całego workspace, w tym Better Auth, TanStack, Expo SDK 57,
  OpenTelemetry, Hono, Zod, Vitest, Sharp, narzędzia jakościowe, Node `26.8.1` i PNPM
  `11.25.0`;
- dostosowano Mobile do asynchronicznego storage i `getCookie()` z Better Auth 1.7 oraz
  dodano migrację pola `account.issuer` wymaganego przez nowy schemat;
- zaktualizowano obrazy Node, Nginx, Redis, RustFS, Loki, Grafana, Kind i K3s; RustFS nie
  otrzymuje osobnego testu zachowania istniejących danych zgodnie z decyzją właściciela;
- usunięto nieaktualną akceptację ryzyka `image-size`; audyt wydaniowy wymaga teraz braku
  advisory produkcyjnych.

## [1.0.0] - 2026-08-27

Pierwszy kompletny baseline źródłowy ZgłosTO, przygotowany jako początek nowej historii
repozytorium zgodnej z Conventional Commits.

### Dodano

- modularną aplikację White-Label dla jednego miasta na instalację, z językami polskim i
  angielskim;
- frontend TanStack Start z React, TanStack Query, TanStack Form, Zod, Tailwind CSS i
  komponentami shadcn/ui opartymi na Base UI;
- backend NestJS, usługę Authorization opartą na Hono i Better Auth oraz neutralny
  `llm_gateway`;
- PostgreSQL z PgBouncerem, RabbitMQ, neutralny Object Storage zgodny z S3 i lokalny
  wariant RustFS;
- asynchroniczny media worker konwertujący obrazy przez Sharp do WebP;
- opcjonalne profile Redis, obserwowalności i lokalnego Docker Model Runner;
- produkcyjny profil Docker Compose oraz opcjonalne profile K3s/Kubernetes;
- wspólne kontrakty TypeScript, konfigurację White-Label, rate limiting, telemetrykę i
  uwierzytelnianie usług;
- gotową aplikację React Native + Expo dla mieszkańców i służb, budowaną lokalnie przez
  klientów dla ich własnych instancji;
- Turborepo jako lokalny orkiestrator zadań całego monorepo;
- Husky i Commitlint wymuszające Conventional Commits dla nowych commitów.
- licencję PolyForm Internal Use 1.0.0, zasady współtworzenia, CLA, prywatne zgłaszanie
  podatności i szablon pull requesta.

### Bezpieczeństwo i operacje

- odseparowano sieci wewnętrzne, pozostawiając Nginx jako publiczną bramę;
- dodano mTLS pomiędzy usługami aplikacyjnymi i TLS dla połączeń z PostgreSQL;
- dodano healthchecki, zarządzanie sekretami, backup/restore, kontrolę zawartości źródeł i
  obrazów oraz modułowe bramki wydaniowe;
- zależności JavaScript są przypinane dokładnie i instalowane przez PNPM, Socket Firewall
  oraz 24-godzinną kwarantannę publikacji.

### Ograniczenia wydania źródłowego

- repozytorium nie zawiera centralnie podpisanych ani publikowanych buildów iOS/Android;
- każdy licencjonowany klient utrzymuje jedną instancję dla jednego miasta oraz odpowiada
  za domenę, ENV, sekrety, signing Mobile, opcjonalną publikację sklepową, monitoring,
  backup, test odtworzenia, aktualizacje i rollback;
- profile korzystające z zewnętrznych S3/R2, Redis, OTLP lub modeli LLM wymagają
  infrastruktury i konfiguracji konkretnego klienta;
- wydanie źródłowe nie stanowi certyfikacji żadnego hosta ani infrastruktury klienta.
