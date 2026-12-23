# ZgłosTO 2.0.0

Wydanie źródłowe obejmujące WEB, Desktop, Mobile i usługi backendowe. Pełną listę zmian
zawiera [CHANGELOG](../../../CHANGELOG.md).

## Instalacja

Wersja 2.0 zakłada instalację od zera. Repozytorium utrzymuje wyłącznie aktualny schemat
w `database/init-scripts/`; nie zawiera migracji danych ani schematu z 1.x.

Lokalne środowisko developerskie z 1.x trzeba uruchomić na nowych wolumenach bazy i
RabbitMQ. Polecenie `docker compose down -v` usuwa wszystkie lokalne dane projektu.
Procedurę startu opisuje [uruchomienie lokalne](../../local-development.md).

## Bramka wydania

Przed utworzeniem taga na docelowym commicie muszą przejść:

1. `bun run check`;
2. `bun run audit:release`;
3. `bun run test:integration` na izolowanym Compose;
4. `bun run release:production:static`;
5. `bun run release:manifest`, a po nim `bun run release:verify-source-copy`;
6. regresja Mobile na iOS i Android według [README Mobile](../../../Mobile/README.md).

Manifest i sumy kontrolne powstają w tym katalogu. Wersję i ścieżki skrypty odczytują z
głównego `package.json`. Po każdej zmianie plików manifest trzeba wygenerować ponownie.

Bramki `release:production:validate` i `release:production:runtime` zależą od hosta
klienta i nie warunkują publikacji źródeł.

## Tag

Commit wydania i tag tworzy właściciel repozytorium po zatwierdzeniu wyników:

```bash
git tag -s v2.0.0 -m "ZgłosTO 2.0.0"
git push origin v2.0.0
```

## Ograniczenia

- audyt zależności pomija tymczasowo jedno advisory pakietu `plist` (GHSA-rwwr-mcmf-whxp),
  używanego przez narzędzia budujące Desktop; uzasadnienie i warunek usunięcia podaje
  [polityka zależności](../../dependency-policy.md);
- klient buduje i podpisuje własne aplikacje Desktop, iOS i Android;
- profile `external` wymagają własnych usług S3/R2, Redis, OTLP lub LLM;
- konkretna instancja produkcyjna wymaga osobnej certyfikacji domeny, TLS, sekretów,
  backupu, monitoringu i odtworzenia według
  [planu certyfikacji](../../phase-12-certification-plan.md).
