# Indeks dokumentacji ZgłosTO

Dokumentacja jest podzielona według roli i opisuje bieżącą wersję. Dokumenty zakończonych
prac pozostają w historii Git.

## A. Bieżące źródła prawdy

Serwis `/docs` publikuje wybrane źródła bez ich duplikowania. Zakres i zasady publikacji
opisuje [README serwisu](../docs-site/README.md), a komplet stron wybiera
[`content-map.mjs`](../docs-site/content-map.mjs). Nawigacja rozdziela pierwsze kroki,
korzystanie z aplikacji, wdrożenie oraz materiały dla programisty, operatora i klienta
Mobile. [Macierz pokrycia](documentation-coverage-audit.md) zestawia ścieżki produktu ze
stronami.

- [README produktu](../README.md) — zakres produktu, model licencji i szybkie wejście;
- [przegląd techniczny](technical-overview.md) — diagram usług, technologie i struktura repozytorium;
- [audyt bieżącej architektury](current-architecture-audit.md) — wdrożony runtime i granice;
- [rejestr decyzji architektonicznych](architecture-decisions.md) — obowiązujące ADR-y;
- [baseline kontraktów API](api-contracts-baseline.md) — HTTP, role, sesje i błędy;
- [lista zmian](../CHANGELOG.md) i [wydanie 2.0.0](releases/2.0.0/README.md);
- [polityka zależności](dependency-policy.md) i [zmienne środowiskowe](environment-variables.md);
- [polityka bezpieczeństwa](../SECURITY.md) — zgłaszanie podatności i znane ograniczenia;
- [stan Mobile](../Mobile/CURRENT_STATE.md) i [architektura Mobile](../Mobile/ARCHITECTURE.md).

## B. Instrukcje klienta

- [mieszkaniec WEB](using-web-resident.md), [służby WEB](using-web-service.md) i
  [administrator WEB](using-web-admin.md) — codzienne użycie paneli i granice ról;
- [Desktop dla służb i administratorów](desktop.md) — dostęp, pakowanie i testy klienta Electron;
- [mieszkaniec Mobile](using-mobile-resident.md) oraz
  [służby Mobile](using-mobile-service.md) — odpowiednie przepływy na telefonie;
- [uruchomienie lokalne](local-development.md) — pełny start Docker Compose, demo Mobile,
  profile opcjonalne, testy i troubleshooting;
- [konfiguracja miasta](white-label-configuration.md) — YAML, branding, służby, walidacja i build;
- [wybór wdrożenia](deployment-selection.md) — Compose, Kubernetes i K3s;
- [przekazanie Mobile](../Mobile/CLIENT_HANDOFF.md),
  [Quick Start](../Mobile/QUICK_START.md) i
  [konfiguracja klienta](../Mobile/CLIENT_CONFIGURATION.md);
- [build Mobile](mobile-build.md) — eksport JS, development client i dystrybucja klienta;
- [runbook produkcyjnego Compose](production-compose-runbook.md);
- [Kubernetes/K3s](../k8s/README_K8s.md) i
  [przekazanie lokalnych obrazów K3s](k3s-local-images-handoff.md);
- [rollout White-Label per klient](phase-12-white-label-rollout.md).

Każdy klient utrzymuje jedną, odseparowaną instancję dla jednego miasta, własne ENV,
sekrety, domenę, signing Mobile, backupy, aktualizacje i rollback. Publikacja sklepowa jest
opcjonalnym procesem klienta, nie częścią źródłowego wydania.

## C. Dokumentacja operacyjna

- [healthchecki](healthchecks.md), [smoke tests](compose-smoke-tests.md),
  [backup/restore](backup-restore.md),
  [przewodnik infrastruktury wdrożeniowej (runbook dla agenta)](deployment-infrastructure-guide.md)
  i [obrazy kontenerowe](container-images.md);
- [profile Compose, Kubernetes i K3s](infrastructure-profiles.md) — różnice, wolumeny
  i kontrola po wdrożeniu;
- [TLS/mTLS](transport-security.md), [Object Storage i baza](database-object-storage.md),
  [Redis](redis-operations.md), [observability](observability.md) i
  [media worker](media-processing-contract.md);
- [granice frontendu i API](frontend-domain-boundary.md),
  [kontrakt wyglądu WEB](design-system.md) oraz
  [handoff lokalnych obrazów K3s](k3s-local-images-handoff.md);
- [runbook certyfikacji per klient](phase-12-operations-runbook.md) i
  [plan certyfikacji](phase-12-certification-plan.md) — wykonywane osobno dla każdej
  instancji;
- [runbook Bun](bun-deployment-runbook.md) — odbiór i rollback wydania.

## Decyzja o Trivy i SBOM

Od 2026-08-26 projekt nie używa Trivy ani nie wymaga generowania SBOM jako bramki wydania,
artefaktu publikacji lub obowiązku klienta. Kontrole kodu, zależności, sekretów, obrazów, Compose i runtime pozostają obowiązkowe zgodnie z
[opisem wydania](releases/2.0.0/README.md).
