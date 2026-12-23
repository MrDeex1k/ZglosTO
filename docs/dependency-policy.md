# Polityka zależności

Projekt używa Bun 1.5.0 jako menedżera pakietów. Bezpośrednie zależności mają dokładne wersje. Nowe wersje bezpośrednie i tranzytywne obowiązuje kwarantanna 3 godzin, bez wyjątków.

## Instalacja i aktualizacja

```bash
# Pierwsza instalacja sprawdzonego lockfile, również bootstrap SFW:
bun install --frozen-lockfile
# Kolejne instalacje przez Socket Firewall:
bun run deps:install
bun run deps:add nazwa-pakietu@wersja --workspace backend
bun run deps:add nazwa-pakietu@wersja --dev
bun run deps:update
# Aktualizacja tylko jednego workspace:
bun run deps:update --workspace Mobile
```

`package.json` zawiera workspaces, overrides i jawne trustedDependencies: `@nestjs/core`, `esbuild`, `protobufjs`. `@scarf/scarf` nie jest zaufany. `bunfig.toml` wymusza hoisted linker, dokładne wersje i `minimumReleaseAge = 10800` (sekundy).

Sam Bun akceptuje brak daty publikacji, dlatego add/update muszą przechodzić przez `scripts/dependencies.ts`. Wrapper tworzy kandydata manifestów i lockfile w katalogu tymczasowym przez SFW, bez instalacji i lifecycle scripts. Porównuje wszystkie wersje oraz integralności, również tranzytywne, i sprawdza pełne metadane npm. Brak lub błędna data, wiek poniżej 3 godzin, deprecated, niedostępny rejestr oraz nieobsługiwane źródło zależności blokują zmianę. Dopiero po kontroli całego grafu zapisuje manifesty i lockfile oraz wykonuje frozen install przez SFW. Błąd instalacji pozostawia sprawdzony kandydat do diagnozy i ponowienia przez `deps:install`.

Nie używamy bezpośrednio `bun add` ani `bun update`. SFW ocenia ryzyko pakietu, a wrapper egzekwuje kwarantannę; obie kontrole są wymagane. Zamrożona instalacja odtwarza zatwierdzony graf, nie dobiera nowych wersji. Po aktualizacji uruchamiamy `bun run check` i audyt wydaniowy.

## Audyt wydaniowy

`bun run audit:release` wywołuje `bun audit --prod --json` z jednym jawnym wyjątkiem opisanym niżej. Akceptuje wyłącznie poprawny, pusty obiekt i kod wyjścia 0. Każde inne advisory, błąd rejestru, brak odpowiedzi lub niepoprawny JSON blokuje wydanie. Nie ma wyjątków zależnych od severity. Historyczna akceptacja ryzyka image-size pozostaje wyłącznie zapisem poprzedniego wydania.

### Tymczasowy wyjątek: `plist` (GHSA-rwwr-mcmf-whxp)

Właściciel repozytorium zaakceptował ten wyjątek 2026-12-22 dla wydania 2.0.0.

- `plist` 3.1.1 trafia do grafu przez narzędzia budujące Desktop: `@electron/packager`,
  `@electron/osx-sign`, `@electron/universal` i `simple-plist`. Serwisy backendowe go nie używają.
- Advisory dotyczy parsera binarnych plików plist. Wersja 3.1.1 nie ma funkcji `parseBinary`
  i czyta wyłącznie XML.
- Poprawione wydanie 5.0.1 nie ma domyślnego eksportu, który importuje `@electron/osx-sign`
  2.7.2. Wymuszenie go przez override psuje pakowanie Desktop.

Wyjątek trzeba usunąć ze `scripts/check-release-dependency-risk.ts`, gdy narzędzia Electron
zaczną wspierać poprawioną wersję `plist`. Sprawdzamy to przy każdej ich aktualizacji i przed
każdym wydaniem.

## Runtime

### TypeScript: domyślnie TS7, wyjątki narzędziowe

Root i dokumentacja używają TypeScript 7.0.2. W dokumentacji TS7 sprawdza pliki `.ts`
i `.tsx`, a osobny proces Astro/Volar używa aliasu `typescript-astro` (TS6.0.3), ponieważ
wymaga starszego programistycznego API kompilatora. Pełne sprawdzenie uruchamia
`bun run check:docs`; nie zastępuj go surowym `astro check`.

Mobile używa TypeScript 6.0.3 zgodnie z macierzą Expo SDK 58. TypeScript 7.0.2
przechodzi typecheck Mobile, ale Expo Doctor zgłasza tę główną wersję jako niezgodną.
Wersje i separację zależności sprawdza `bun run check:workspaces`.
Szczegóły izolacji Astro oraz warunki usunięcia wyjątku opisuje
[README dokumentacji](../docs-site/README.md). Zmiana kompilatora wymaga przejścia
testów odpowiedniego workspace, nie tylko zmiany numeru zależności.

### Bun, Expo/Metro i Electron

Bun 1.5.0 wykonuje usługi, skrypty repo, kompilatory, Vite, Vitest, Knip, Oxlint/Oxfmt oraz wrapper SFW i hooki Git. CLI uruchamiamy przez `bun run --bun <narzędzie>`, a Turbo bez globalnego `--bun`, przez jego plik wejściowy. Dzięki temu wymuszenie Bun nie przechodzi do procesów Expo.

Node >=26.8.1 pozostaje wymagany dla Expo/Metro, Expo Doctor i natywnego toolchainu Mobile. Node wykonuje też e2e Mobile i narzędzia pakowania Electron. Klient Desktop działa na runtime Electron. Testy Vitest i typecheck Mobile wykonuje Bun; aplikacja na urządzeniu nadal działa na Hermes. `node:*`, `@types/node` i `NODE_ENV` są kontraktami kompatybilnych API i nie oznaczają uruchomienia Node.

`env = false` w głównym `bunfig.toml` wyłącza automatyczne wczytywanie `.env` przez runtime i runner Bun. Narzędzia nie dziedziczą przypadkowo ustawień kontenerów. Przekazuj konfigurację jawnie przez środowisko lub `--env-file`; Compose oraz Expo zachowują własne mechanizmy konfiguracji. [Bun: env](https://bun.sh/docs/runtime/bunfig#env).

Knip ma jawne wpisy dla CLI wywoływanych przez `--bun` lub plik wejściowy (`@commitlint/cli`, `husky`, `oxfmt`, `oxlint`, `turbo`, `sfw`), których użycia nie rozpoznaje parser komend. Nie wyłączono kontroli pozostałych zależności.

Operacje `deps:install`, `deps:add` i `deps:update` używają wspólnej wyłącznej blokady
`.state/dependency-operation.lock`, utrzymywanej od odczytu manifestów do końca instalacji.
Druga operacja kończy się błędem bez zmian. Po przerwaniu procesu blokada może pozostać:
usuń ten katalog dopiero po potwierdzeniu, że wrapper i procesy instalatora już nie działają.
Kontrola ręcznych zmian manifestów przed zapisem nadal obowiązuje.

## Aktualizacja 2026-12-22

`domutils` jest przypięty w `overrides` do 4.1.2 z powodu sześciu advisory obejmujących wersje
do 4.0.2, m.in. GHSA-42h4-gpjh-8xhf i GHSA-67qx-9g9r-35qr. Pakiet trafia do grafu tylko przez
dokumentację (`svgo` i `css-select` 6). Przypięcie można usunąć, gdy `svgo` przejdzie na
`css-select` 7, który sam wymaga `domutils` 4.

Mobile wrócił do TypeScript 6.0.3 po aktualizacji z 2026-12-21, która podniosła go do 7.1.2.

Od aktualizacji z 2026-12-21 Mobile celowo odchodzi od macierzy Expo SDK 58. `expo install --check`
wymienia 12 pakietów i kończy się błędem; do czasu zmiany SDK jest to oczekiwany wynik:

| Pakiet                                      | Używana wersja | Wersja z macierzy |
| ------------------------------------------- | -------------- | ----------------- |
| `@expo/ui`                                  | 58.2.0         | ~58.2.1           |
| `@react-native-async-storage/async-storage` | 3.2.1          | 2.2.0             |
| `@react-native-community/netinfo`           | 12.1.2         | 12.0.1            |
| `expo`                                      | 58.1.4         | ~58.1.5           |
| `expo-linking`                              | 58.0.17        | ~58.0.18          |
| `expo-router`                               | 58.1.1         | ~58.1.2           |
| `react`, `react-dom`                        | 19.3.1         | 19.3.0            |
| `react-native-gesture-handler`              | 3.5.1          | ~3.3.0            |
| `react-native-reanimated`                   | 4.8.1          | 4.7.1             |
| `react-native-web`                          | 0.22.0         | ^0.21.4           |
| `react-native-worklets`                     | 0.14.2         | 0.13.3            |

Na tych wersjach natywny build deweloperski Androida przeszedł 2026-12-23 regresję e2e na emulatorze
z Androidem 17 oraz ręczne zgłoszenie ze zdjęciem z galerii. Każdy inny pakiet na liście
`expo install --check` wymaga wyjaśnienia. Zmiana wersji z tabeli wymaga ponownego buildu
natywnego i `bun run mobile:regression` na iOS i Androidzie.

## Aktualizacja 2026-12-14

Do narzędzi Node przypinamy 26.15.0. Expo 58.1.3 zachowuje zgodne wersje React 19.3.0,
React Native 0.88.2 i TypeScript 6.0.3. Babel pozostaje w linii 7. Lightning CSS 1.30.1
pozostaje przypięty ze względu na błąd deserializacji w kompilatorze react-native-css przy wersji 1.33.0.
Nimbus Docs 0.20.2 podczas prerenderowania korzysta z aliasu `typescript-astro`
w konfiguracji Vite, ponieważ wymaga API kompilatora TS6. Kontrola plików TS nadal używa TS7.

Wersje `cross-spawn`, `css-what`, `minimatch`, `protobufjs` i `ws` są przypięte
w `overrides` po audycie zależności produkcyjnych. Przy kolejnej aktualizacji sprawdź,
czy zależności nadrzędne pozwalają już usunąć te przypięcia.

## Aktualizacja 2026-11-25

Bun 1.4.5 i obrazy zaktualizowano razem z przypiętymi digestami.
Expo SDK 58.0.26 zachowuje macierz natywną Expo. Expo Router ładuje moduł Expo Symbols do ikon natywnych zakładek Androida. Nimbus Docs pozostaje przy 0.20.0, ponieważ 0.20.1 odwołuje się przy prerenderze do API kompilatora niedostępnego w TypeScript 7. Wersje przypina `bun.lock`. Electron Packager i narzędzia e2e podlegają tej samej polityce SFW i kwarantanny.

`expo install --check` weryfikuje macierz wersji Expo. W Expo Doctor 1.21.8 trzy kontrole drzewa zależności wywołują `npm explain`. npm zgłasza `EINVALIDPACKAGENAME` dla zagnieżdżonego override Bun `@expo/plist>@xmldom/xmldom`.

## Aktualizacja bezpieczeństwa 2026-11-13

Bun zaktualizowano do 1.4.4 razem z digestami builderów. Bezpośrednie pakiety
i graf tranzytywny odświeżono przez SFW i kontrolę wieku publikacji. Advisory
`glob`, `minimatch` i `systeminformation` usunięto przez jawne overrides;
`bun run audit:release` wymagał wtedy zera advisory produkcyjnych, bez wyjątków.

Mobile zachowuje macierz natywną zainstalowanego Expo SDK 58: React/React DOM
19.3.0, AsyncStorage 2.2.0, gesture-handler 3.3.0 i worklets 0.13.0. Najnowsze
wersje spoza tej macierzy nie są traktowane jako zgodna aktualizacja. React Native
ma poprawkę 0.88.1 wskazaną przez SDK. Kompilator Mobile i alias Astro pozostają
na TS6.0.3; Babel core jest zaktualizowany w zgodnej linii 7 do 7.29.13.

Wrapper `deps:add` obsługuje teraz aliasy rejestru (np.
`typescript-astro@npm:typescript@6.0.3`), z zachowaniem walidacji całego
grafu i blokadą źródeł file/git/URL. Pełne `deps:update` może ponownie
wybrać wersje spoza macierzy Expo; po aktualizacji należy zawsze wykonać
sprawdzenie macierzy SDK na wspieranym Node oraz typecheck, testy i build.
