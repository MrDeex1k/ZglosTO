<p align="center">
  <img src="frontend/public/assets/city-logo.svg" alt="Herb miasta w demonstracyjnej wersji ZgłosTO" width="96">
</p>

<h1 align="center">ZgłosTO</h1>

<p align="center">
  <strong>Od zauważonego problemu do zamkniętej sprawy.</strong>
</p>

ZgłosTO to miejski system zgłaszania usterek. Mieszkaniec zgłasza dziurę w jezdni albo
przepełniony kosz, sprawa trafia do kolejki właściwej służby, a po naprawie wszyscy widzą
efekt. Każde miasto uruchamia własną instancję, z własnym herbem, służbami i danymi.

<p align="center">
  <img src="docs/screenshots/web/homepage.png" alt="Strona główna ZgłosTO: przycisk Zgłoś problem, etapy obsługi sprawy i lista ostatnio rozwiązanych zgłoszeń" width="960">
</p>

## Droga jednego zgłoszenia

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="Mobile/docs/screenshots/ios/report-with-photo.png" alt="Wypełniony formularz zgłoszenia dziury w jezdni ze zdjęciem" width="280">
    </td>
    <td width="33%" valign="top">
      <img src="Mobile/docs/screenshots/ios/service-dashboard.png" alt="Kolejka Zarządu Dróg z nowym zgłoszeniem" width="280">
    </td>
    <td width="33%" valign="top">
      <img src="Mobile/docs/screenshots/ios/incident-details.png" alt="Szczegóły naprawionej sprawy ze zdjęciami przed naprawą i po niej" width="280">
    </td>
  </tr>
  <tr>
    <td valign="top">
      <strong>1. Zgłoszone</strong><br>
      Mieszkaniec wybiera rodzaj problemu, podaje miejsce i opis, może dodać zdjęcie. Konto nie jest potrzebne.
    </td>
    <td valign="top">
      <strong>2. W naprawie</strong><br>
      Służba widzi sprawę w swojej kolejce, sprawdza ją i oznacza rozpoczęcie naprawy.
    </td>
    <td valign="top">
      <strong>3. Naprawione</strong><br>
      Służba zamyka sprawę i może dołączyć zdjęcie po naprawie. Zgłoszenie trafia na listę ostatnio rozwiązanych.
    </td>
  </tr>
</table>

Mieszkaniec z kontem śledzi swoje sprawy w historii. Gdy nie wie, kto odpowiada za problem,
zgłoszenie trafia do weryfikacji, a administrator przekazuje je właściwej służbie.

## Co zyskuje każda ze stron

**Mieszkaniec** zgłasza problem w przeglądarce albo w aplikacji na iOS i Androida, po polsku
lub po angielsku. Nie musi wiedzieć, który wydział się nim zajmie.

**Służba** pracuje na jednej liście z filtrami statusów, na komputerze i na telefonie w terenie.
Widzi wyłącznie własne sprawy. Jeśli dwie osoby zmienią to samo zgłoszenie, system
ostrzeże o nowszej wersji.

**Miasto** ma w jednym miejscu wszystkie zgłoszenia, przydziela sprawy bez adresata i nadaje
uprawnienia pracownikom. Dane, zdjęcia i konta pozostają w jego własnej instalacji.

<p align="center">
  <img src="docs/screenshots/desktop/operations.png" alt="Panel administratora w aplikacji Desktop z listą wszystkich zgłoszeń i ich statusami" width="960">
</p>

Panel administratora i służb działa w przeglądarce oraz jako aplikacja na macOS i Windows.

## Jeden system, wiele miast

Nazwę, herb, kolory, służby, dane kontaktowe i treści prawne ustala jeden plik konfiguracji.
Zmiana miasta nie wymaga zmian w kodzie.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/web/white-label-warszawa.png" alt="ZgłosTO w konfiguracji Warszawy: czerwony herb i niebieski przycisk" width="470"></td>
    <td width="50%"><img src="docs/screenshots/web/white-label-nowy-brzeg.png" alt="ZgłosTO w konfiguracji fikcyjnego miasta Nowy Brzeg: zielony znak z latarnią morską, zielony przycisk i inne służby" width="470"></td>
  </tr>
  <tr>
    <td>Przykładowa konfiguracja dla Warszawy</td>
    <td>Fikcyjny Nowy Brzeg, z własną służbą nabrzeża</td>
  </tr>
</table>

Krok po kroku opisuje to [przewodnik konfiguracji miasta](docs/white-label-configuration.md).

Konta, adresy i zgłoszenia na zrzutach są fikcyjne, a zdjęcia jezdni wygenerował model AI.
Nazwa Warszawy jest tylko przykładem i nie oznacza wdrożenia ani współpracy z miastem.

## Szybki start

Potrzebujesz Bun `1.5.0`, OpenSSL oraz Docker Desktop albo OrbStack.

```bash
# 1. Utwórz lokalną konfigurację
cp .env.example .env

# 2. Zainstaluj zależności i wygeneruj lokalne certyfikaty
bun install --frozen-lockfile && bun run certs:dev

# 3. Uruchom cały system
docker compose up -d --build
```

Otwórz [http://localhost:1235](http://localhost:1235). Start nie wymaga zewnętrznych usług
ani kluczy API. Testy, zatrzymanie i rozwiązywanie problemów opisuje
[uruchomienie lokalne](docs/local-development.md). Aplikację na telefon z gotowymi
kontami demo uruchomisz według [Quick Start Mobile](Mobile/QUICK_START.md).

## Architektura

```mermaid
flowchart LR
    clients["WEB, Mobile, Desktop"] --> edge["Nginx"]
    edge --> auth["Konta i role"]
    edge --> api["API zgłoszeń"]
    auth --> db[("PostgreSQL")]
    api --> db
    api --> queue["RabbitMQ"]
    queue --> worker["Obróbka zdjęć"]
    worker --> storage[("Prywatne zdjęcia")]
    api --> storage
```

<table>
  <tr>
    <td><strong>WEB</strong></td>
    <td>
      <img src="https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&amp;logo=react&amp;logoColor=%2361DAFB" alt="React" height="24">
      <img src="https://img.shields.io/badge/TanStack%20Start-%23000000.svg?style=for-the-badge&amp;logo=tanstack&amp;logoColor=%23ECE8D1" alt="TanStack Start" height="24">
      <img src="https://img.shields.io/badge/TanStack%20Router-%23000000.svg?style=for-the-badge&amp;logo=tanstack&amp;logoColor=%23ECE8D1" alt="TanStack Router" height="24">
      <img src="https://img.shields.io/badge/TanStack%20Query-%23000000.svg?style=for-the-badge&amp;logo=tanstack&amp;logoColor=%23ECE8D1" alt="TanStack Query" height="24">
      <img src="https://img.shields.io/badge/vite-%23646CFF.svg?style=for-the-badge&amp;logo=vite&amp;logoColor=white" alt="Vite" height="24">
      <img src="https://img.shields.io/badge/tailwindcss-%2338B2AC.svg?style=for-the-badge&amp;logo=tailwind-css&amp;logoColor=white" alt="Tailwind CSS" height="24">
      <img src="https://img.shields.io/badge/shadcnui-%23000000.svg?style=for-the-badge&amp;logo=shadcnui&amp;logoColor=white" alt="shadcn/ui" height="24">
      <img src="https://img.shields.io/badge/i18next-%2326A69A.svg?style=for-the-badge&amp;logo=i18next&amp;logoColor=white" alt="i18next" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>Mobile i Desktop</strong></td>
    <td>
      <img src="https://img.shields.io/badge/expo-%231C1E24.svg?style=for-the-badge&amp;logo=expo&amp;logoColor=%23D04A37" alt="Expo" height="24">
      <img src="https://img.shields.io/badge/react_native-%2320232a.svg?style=for-the-badge&amp;logo=react&amp;logoColor=%2361DAFB" alt="React Native" height="24">
      <img src="https://img.shields.io/badge/electron-%2347848F.svg?style=for-the-badge&amp;logo=electron&amp;logoColor=white" alt="Electron" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>API i konta</strong></td>
    <td>
      <img src="https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&amp;logo=typescript&amp;logoColor=white" alt="TypeScript" height="24">
      <img src="https://img.shields.io/badge/Bun-000000.svg?style=for-the-badge&amp;logo=bun&amp;logoColor=white" alt="Bun" height="24">
      <img src="https://img.shields.io/badge/nestjs-%23E0234E.svg?style=for-the-badge&amp;logo=nestjs&amp;logoColor=white" alt="NestJS" height="24">
      <img src="https://img.shields.io/badge/hono-%23E36002.svg?style=for-the-badge&amp;logo=hono&amp;logoColor=white" alt="Hono" height="24">
      <img src="https://img.shields.io/badge/Better%20Auth-%23000000.svg?style=for-the-badge&amp;logo=betterauth&amp;logoColor=white" alt="Better Auth" height="24">
      <img src="https://img.shields.io/badge/zod-%233068b7.svg?style=for-the-badge&amp;logo=zod&amp;logoColor=white" alt="Zod" height="24">
      <img src="https://img.shields.io/badge/Swagger-%2385EA2D.svg?style=for-the-badge&amp;logo=swagger&amp;logoColor=black" alt="Swagger / OpenAPI" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>Dane i zdjęcia</strong></td>
    <td>
      <img src="https://img.shields.io/badge/postgres-%23316192.svg?style=for-the-badge&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL" height="24">
      <img src="https://img.shields.io/badge/redis-%23DC382D.svg?style=for-the-badge&amp;logo=redis&amp;logoColor=white" alt="Redis" height="24">
      <img src="https://img.shields.io/badge/Rabbitmq-%23FF6600.svg?style=for-the-badge&amp;logo=rabbitmq&amp;logoColor=white" alt="RabbitMQ" height="24">
      <img src="https://img.shields.io/badge/RustFS-0196D0?style=for-the-badge&amp;logo=rustfs&amp;logoColor=white" alt="RustFS" height="24">
      <img src="https://img.shields.io/badge/Amazon%20S3-FF9900?style=for-the-badge&amp;logo=amazons3&amp;logoColor=white" alt="Magazyn zgodny z Amazon S3" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>Uruchomienie</strong></td>
    <td>
      <img src="https://img.shields.io/badge/docker-%230db7ed.svg?style=for-the-badge&amp;logo=docker&amp;logoColor=white" alt="Docker" height="24">
      <img src="https://img.shields.io/badge/kubernetes-%23326ce5.svg?style=for-the-badge&amp;logo=kubernetes&amp;logoColor=white" alt="Kubernetes" height="24">
      <img src="https://img.shields.io/badge/K3s-%23FFC61C.svg?style=for-the-badge&amp;logo=k3s&amp;logoColor=black" alt="K3s" height="24">
      <img src="https://img.shields.io/badge/nginx-%23009639.svg?style=for-the-badge&amp;logo=nginx&amp;logoColor=white" alt="Nginx" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>Monitoring</strong></td>
    <td>
      <img src="https://img.shields.io/badge/OpenTelemetry-425CC7?style=for-the-badge&amp;logo=opentelemetry&amp;logoColor=white" alt="OpenTelemetry" height="24">
      <img src="https://img.shields.io/badge/Prometheus-E6522C?style=for-the-badge&amp;logo=Prometheus&amp;logoColor=white" alt="Prometheus" height="24">
      <img src="https://img.shields.io/badge/grafana-%23F46800.svg?style=for-the-badge&amp;logo=grafana&amp;logoColor=white" alt="Grafana" height="24">
    </td>
  </tr>
  <tr>
    <td><strong>Jakość i narzędzia</strong></td>
    <td>
      <img src="https://img.shields.io/badge/turborepo-%23EF4444.svg?style=for-the-badge&amp;logo=turborepo&amp;logoColor=white" alt="Turborepo" height="24">
      <img src="https://img.shields.io/badge/Vitest-%23252529.svg?style=for-the-badge&amp;logo=vitest&amp;logoColor=FCC72B" alt="Vitest" height="24">
      <img src="https://img.shields.io/badge/oxc-%233451b2.svg?style=for-the-badge&amp;logo=oxc&amp;logoColor=white&amp;logoSize=auto" alt="Oxc" height="24">
      <img src="https://img.shields.io/badge/astro-%23BC52EE.svg?style=for-the-badge&amp;logo=astro&amp;logoColor=white" alt="Astro" height="24">
    </td>
  </tr>
</table>

Opcjonalny model językowy podpowiada mieszkańcowi, czy sprawa wymaga też telefonu pod 112.
Nie wybiera służby, a jego brak nie blokuje zgłoszenia. Pełny diagram, mechanizmy ochrony
danych i strukturę repozytorium zawiera [przegląd techniczny](docs/technical-overview.md).

## Dokumentacja

| Chcę                              | Dokument                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| poznać pracę w systemie           | [mieszkaniec](docs/using-web-resident.md), [służba](docs/using-web-service.md), [administrator](docs/using-web-admin.md)                                   |
| wybrać sposób wdrożenia w mieście | [porównanie wariantów](docs/deployment-selection.md), [serwer z Docker Compose](docs/production-compose-runbook.md), [Kubernetes i K3s](k8s/README_K8s.md) |
| utrzymywać instalację             | [kopie zapasowe](docs/backup-restore.md), [monitoring](docs/observability.md), [zmienne środowiskowe](docs/environment-variables.md)                       |
| zbudować aplikacje dla miasta     | [Mobile](docs/mobile-build.md), [Desktop](docs/desktop.md)                                                                                                 |
| znaleźć coś innego                | [indeks dokumentacji](docs/README.md)                                                                                                                      |

## Stan projektu i licencja

<p>
  <img src="https://img.shields.io/badge/status-source--ready-0f766e?style=flat-square" alt="Status: kod gotowy do zbudowania">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Internal%20Use-f59e0b?style=flat-square" alt="Licencja PolyForm Internal Use"></a>
</p>

Bieżąca wersja to `2.0.0`: [opis wydania](docs/releases/2.0.0/README.md),
[lista zmian](CHANGELOG.md). Repozytorium zawiera kod gotowy do zbudowania, nie usługę
w chmurze. Miasto lub jego operator buduje aplikacje z własną konfiguracją i sam publikuje
wersję mobilną; wspólnej aplikacji nie ma w App Store ani Google Play. Przed startem
produkcyjnym każda instalacja wymaga sprawdzenia domeny HTTPS, haseł i kluczy, kopii
zapasowych, monitoringu oraz powrotu do poprzedniej wersji.

Kod jest dostępny na warunkach [PolyForm Internal Use License 1.0.0](LICENSE), która
pozwala na użytek wewnętrzny i nie pozwala na dalsze rozpowszechnianie. Błędy i pomysły
przyjmujemy przez GitHub Issues, a podatności prywatnie w zakładce Security. Nie przyjmujemy
zewnętrznych pull requestów; zasady opisują [CONTRIBUTING.md](CONTRIBUTING.md)
i [SECURITY.md](SECURITY.md).
