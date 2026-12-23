# ZgłosTO Mobile

Ten katalog zawiera uruchamialną aplikację natywną ZgłosTO dla iOS i Androida oraz
dokumentację jej wdrożenia. Aplikacja korzysta z Expo SDK 58, React Native 0.88,
Expo Router i lokalnych development buildów. Obsługuje publiczny feed, mieszkańca,
służbę terenową oraz jawną blokadę roli administratora w Mobile.

Wersje pakietów podaje [DEPENDENCIES.tsv](DEPENDENCIES.tsv), a zasady NativeWind 5 i
natywnego interfejsu [ARCHITECTURE.md](ARCHITECTURE.md#ui-i-design-system).

## Prezentacja

<table>
  <tr>
    <td><img src="docs/screenshots/ios/report-with-photo.png" alt="Formularz zgłoszenia ze zdjęciem na iOS" width="300"></td>
    <td><img src="docs/screenshots/ios/incident-details.png" alt="Naprawione zgłoszenie ze zdjęciami przed naprawą i po niej na iOS" width="300"></td>
    <td><img src="docs/screenshots/ios/admin-boundary.png" alt="Blokada administratora na iOS" width="300"></td>
  </tr>
</table>

- [pełna galeria i zasady prywatności screenshotów](docs/screenshots/README.md);
- [krótki scenariusz prezentacyjny](SHOWCASE_DEMO.md);
- [powtarzalny Quick Start](QUICK_START.md);
- [przekazanie klientowi](CLIENT_HANDOFF.md).

Wszystkie widoczne konta, incydenty, adresy i współrzędne są syntetyczne. Materiały nie
oznaczają gotowości do sklepów ani wdrożenia produkcyjnego.

## Regresja E2E Mobile

[e2e](https://github.com/e2e-inc/e2e) uruchamia development build na wybranym symulatorze lub emulatorze przez agent-device. Scenariusze sprawdzają:

- publiczne zgłoszenie, jego deep link i historię zgłoszeń mieszkańca;
- granicę roli służby, także przy publicznym linku;
- odmowę wejścia administratorowi;
- walidację rejestracji, wymagane zgody i utworzenie konta mieszkańca;
- zmianę języka oraz ekrany informacji prawnych i kontaktu;
- liczniki i filtry statusów w kolejce służby;
- zachowanie sesji po ponownym uruchomieniu aplikacji i jej brak po wylogowaniu.

Test korzysta z lokalnych kont syntetycznych, jawnych selektorów i śladów e2e. Do uruchomienia nie jest potrzebny klucz usługi AI.

Uruchom izolowane demo i development build zgodnie z [Quick Start](QUICK_START.md). Ustaw `IOS_SIMULATOR_UDID` na identyfikator wybranego symulatora iOS lub użyj identyfikatora emulatora Androida. Uruchom polecenie z katalogu głównego repozytorium.

```bash
AGENT_DEVICE_PLATFORM=ios AGENT_DEVICE_DEVICE="$IOS_SIMULATOR_UDID" bun run mobile:regression
AGENT_DEVICE_PLATFORM=android AGENT_DEVICE_DEVICE=emulator-5554 bun run mobile:regression
```

Skrypt czyta konta syntetyczne z `.state/mobile-demo/credentials.env`. Plik można wskazać przez `PHASE7_CREDENTIALS_FILE`, a URL development clienta przez `EXPO_DEV_CLIENT_URL`. Ślady i zrzuty trafiają do `Mobile/.e2e/ios/` i `Mobile/.e2e/android/`. Runner ma jedną automatyczną ponowną próbę na scenariusz. Scenariusz rejestracji tworzy konto `e2e.resident.<czas>@example.test`; usuwa je kolejne `bun run mobile:demo:seed`. Zestaw przeszedł 7/7 na Androidzie i 7/7 na iOS.

## Architektura rozwiązania

Klient Mobile został zbudowany greenfield w obecnym monorepo, z Expo Router i lokalnymi
buildami Expo. Mobile współdzieli kod niezależny od platformy:

- `@zglosto/contracts` — typy, parsery Zod, statusy, role i limity;
- `@zglosto/i18n` — katalogi `pl-PL` i `en` oraz formatowanie;
- publiczny kontrakt White-Label;
- semantykę kluczy TanStack Query i reguły domenowe, po wydzieleniu ich z webowych
  adapterów.

Nie należy współdzielić:

- komponentów DOM z `frontend/src/components`;
- wrapperów shadcn/Base UI;
- routingu TanStack Router;
- kodu zależnego od `window`, `document`, `localStorage`, przeglądarkowego `File`,
  `crypto.subtle` i automatycznych cookies.

Uzasadnienie wyboru zapisuje [rejestr decyzji](RISKS_AND_DECISIONS.md), a podział kodu
[ARCHITECTURE.md](ARCHITECTURE.md).

## Licencja, bezpieczeństwo i zgłoszenia

Mobile jest częścią monorepo ZgłosTO i podlega tym samym zasadom co WEB, backend oraz
infrastruktura. Jedynymi źródłami prawdy są dokumenty w katalogu głównym:

- [LICENSE](../LICENSE) — PolyForm Internal Use License 1.0.0;
- [SECURITY.md](../SECURITY.md) — prywatne zgłaszanie podatności i wspierane wersje;
- [CONTRIBUTING.md](../CONTRIBUTING.md) — Issues, pomysły, jakość i zasady danych.

Nie tworzymy kopii tych plików w `Mobile/`. Niewrażliwe błędy i pomysły są zgłaszane przez
GitHub Issues, większe zmiany najpierw omawiane w issue, a podatności wyłącznie prywatnym
kanałem opisanym w `SECURITY.md`. Publiczne repozytorium pozostaje source-available i nie
staje się przez samą publikację projektem open source.

## Zakres tego pakietu

| Plik                      | Rola                                                |
| ------------------------- | --------------------------------------------------- |
| `CURRENT_STATE.md`        | bieżący stan, zakres i ograniczenia                 |
| `CLIENT_HANDOFF.md`       | odbiór kodu i droga od repozytorium do produkcji    |
| `QUICK_START.md`          | powtarzalne lokalne demo dla oceniającego i klienta |
| `CLIENT_CONFIGURATION.md` | dane i procedura nowego wariantu White-Label        |
| `SHOWCASE_DEMO.md`        | krótki scenariusz prezentacji produktu              |
| `docs/screenshots/`       | zanonimizowana galeria iOS/Android                  |
| `ARCHITECTURE.md`         | architektura, nawigacja i struktura projektu        |
| `API_AND_AUTH.md`         | kontrakt API, sesji, zdjęć i konfiguracji           |
| `RISKS_AND_DECISIONS.md`  | rejestr ryzyk, założeń i decyzji otwartych          |
| `DEPENDENCIES.tsv`        | plan zależności i zamienniki webowych API           |

## Najważniejsze ustalenia

Bieżący wynik, aktywne ograniczenia i następny etap są zapisane w
[CURRENT_STATE.md](CURRENT_STATE.md). Po przerwie należy zacząć od tego dokumentu.

1. Trzy główne przepływy to publiczna lista ze szczegółami, logowanie z historią
   mieszkańca oraz zgłoszenie ze zdjęciem obsługiwane później przez służbę.
2. Auth pozostaje oparty na Better Auth. Mobile przechowuje cookie przez oficjalną
   integrację Expo/SecureStore i jawnie przekazuje je do API.
3. Formularz zgłoszenia jest jednym przepływem o tej samej semantyce co WEB.
4. UI jest implementowane natywnie. Dialogi webowe stają się ekranami stosu,
   modalami lub form sheetami, a długie listy używają wirtualizacji.
5. Role są rozłączne w Mobile: mieszkaniec i służba mają wyłącznie własne części,
   a administrator widzi komunikat o wymaganym komputerze oraz wylogowanie, bez linku WEB.
6. Push, geokodowanie, pełny tryb offline i edycja konfiguracji miasta nie należą do
   pierwszego wydania, dopóki backend i wymagania produktowe ich nie zdefiniują.

## Uruchamianie lokalne

Najkrótsza, izolowana ścieżka demonstracyjna jest opisana w
[QUICK_START.md](QUICK_START.md):

```bash
bun run mobile:demo:check
bun run mobile:demo:up
bun run mobile:demo:ios # albo mobile:demo:android
```

Z katalogu głównego monorepo:

```bash
bun run --cwd Mobile ios
bun run --cwd Mobile android
NODE_OPTIONS=--dns-result-order=ipv4first bun run --cwd Mobile dev --lan
```

Pierwsze dwie komendy wykonują lokalny prebuild, kompilują development clienta i
instalują go w uruchomionym symulatorze/emulatorze. Trzecia uruchamia Metro dla już
zainstalowanego development clienta przez adres LAN MacBooka. Tryb `--localhost`
na tej maszynie wiąże Metro wyłącznie z IPv6 i nie działa z iPhone Simulator.
Buildy EAS i publikacja sklepowa nie są obecnie częścią procesu.

Aplikacja wymaga jawnej konfiguracji publicznego originu. Dla lokalnego backendu lub
kontrolowanego fixture:

```bash
EXPO_PUBLIC_APP_ENV=development \
EXPO_PUBLIC_ALLOW_HTTP_ORIGIN=true \
EXPO_PUBLIC_API_ORIGIN=http://127.0.0.1:1235 \
NODE_OPTIONS=--dns-result-order=ipv4first \
bun run --cwd Mobile dev --localhost
```

Android Emulator używa `http://10.0.2.2:1235` zamiast `127.0.0.1`. Dla Metro
pozostającego na loopback należy wykonać `adb reverse tcp:8081 tcp:8081`. Flaga
`NODE_OPTIONS` jest potrzebna na tym Macu, ponieważ Expo Dev Launcher nie
akceptuje poprawnie adresu inspectora z literalnym IPv6 `::1`.

Po dodaniu lub aktualizacji modułu natywnego trzeba ponownie wykonać `ios` i
`android`; samo ponowne uruchomienie Metro nie przebudowuje CocoaPods ani Gradle.

Podstawowe bramki jakości:

```bash
bun run --cwd Mobile quality
bun run --cwd Mobile build
npx -y react-doctor@latest Mobile --no-telemetry --verbose
bun run check
```

Po uruchomieniu demo i Metro można wykonać [regresję E2E Mobile](#regresja-e2e-mobile).

Kontrakt domeny, Universal Links i App Links opisuje
[APP_LINK_CONTRACT.md](APP_LINK_CONTRACT.md).

Lokalny test weryfikacji e-mail wymaga zmiennych `NODE_ENV=test` i
`EMAIL_DELIVERY_MODE=test` w usłudze `authorization`, ustawionych we własnej,
niewersjonowanej nakładce Compose. Nie wysyła prawdziwych wiadomości.

## Status

Decyzja wydaniowa: **SOURCE READY / CLIENT-BUILT / NOT STORE-PUBLISHED**.

- wersja workspace to `2.0.0`, wspólna dla całego repozytorium;
- aplikacja obejmuje panel mieszkańca i panel służb; administrator pracuje w WEB lub Desktop;
- minimalne systemy to iOS/iPadOS 17.0 oraz Android 12 (API 31);
- każdy klient buduje i podpisuje własny wariant;
- aplikacja nie zawiera SDK analitycznego.

Pozostałe ograniczenia opisuje [CURRENT_STATE.md](CURRENT_STATE.md).
