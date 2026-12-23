# Quick Start ZgłosTO Mobile

Ta ścieżka uruchamia lokalne demo z syntetycznymi danymi. Nie wymaga własnej domeny,
Cloudflare Quick Tunnel, Apple Developer, Google Play, EAS ani agent-device.

## Wymagania

- dla iOS: macOS z Xcode, Command Line Tools i CocoaPods;
- Bun 1.5.0 (pin w `.bun-version`) i Node.js co najmniej 26.8.1 dla Expo/Metro;
- Docker Desktop albo OrbStack;
- dla Androida: JDK 17 i Android Studio z SDK, Build-Tools, Platform-Tools i Emulatorem;
- Watchman, zalecany dla Metro na macOS;
- co najmniej jeden skonfigurowany symulator lub emulator dla wybranej platformy.

## Uruchomienie

Z katalogu głównego świeżego klona:

```bash
bun install --frozen-lockfile
bun run mobile:demo:check
bun run mobile:demo:up
```

`mobile:demo:up`:

1. sprawdza wymagania i konfigurację Compose;
2. generuje ignorowane lokalne certyfikaty;
3. buduje i uruchamia izolowany projekt `zglosto-mobile-demo`;
4. czeka na healthcheck;
5. tworzy trzy syntetyczne konta: mieszkańca, służby `roads` i administratora;
6. dodaje osiem realistycznie opisanych, syntetycznych incydentów do prezentacji;
7. zapisuje losowe hasła z prawami `0600` w ignorowanym
   `.state/mobile-demo/credentials.env`.

Nie commituj wygenerowanego pliku credentials. Aby wyświetlić dane w swojej powłoce:

```bash
source .state/mobile-demo/credentials.env
printf '%s\n' "$DEMO_RESIDENT_EMAIL" "$DEMO_SERVICE_EMAIL" "$DEMO_ADMIN_EMAIL"
```

Następnie uruchom wybraną platformę:

```bash
bun run mobile:demo:ios
# albo
bun run mobile:demo:android
```

iOS łączy się z `http://127.0.0.1:1236`, a Android Emulator z
`http://10.0.2.2:1236`. Izolowany port można zmienić przez `MOBILE_DEMO_HTTP_PORT`.
HTTP jest dopuszczone wyłącznie dla jawnego środowiska
`development` i lokalnych hostów.

Wysyłka zdjęć z Android Emulatora używa podpisanego adresu
`http://uploads.127.0.0.1.nip.io:1236`, który w emulatorze wskazuje na sam emulator.
Przed dodaniem zdjęcia przekieruj port (po zmianie `MOBILE_DEMO_HTTP_PORT` użyj nowego numeru):

```bash
adb reverse tcp:1236 tcp:1236
```

Przekierowanie znika po restarcie emulatora.

## Status i ponowne utworzenie danych

```bash
bun run mobile:demo:status
bun run mobile:demo:seed
```

`mobile:demo:seed` usuwa wyłącznie trzy konta `demo.*@example.test` i incydenty seedowane
przez demo, tworzy je ponownie oraz zastępuje lokalny plik credentials. Nie modyfikuje
innych kont ani incydentów. Incydenty demo mają stałe UUID-y, aby wersjonowane deep linki
były powtarzalne. Publiczny feed jest cache'owany przez nginx do 15 minut; pełny Quick Start
tworzy świeży cache, natomiast po ręcznym reseedzie natychmiastowy test może wymagać
odtworzenia kontenera nginx albo odczekania na wygaśnięcie cache.

Krótki przebieg prezentacji oraz opcjonalne zanonimizowane zdjęcie formularza opisuje
[SHOWCASE_DEMO.md](SHOWCASE_DEMO.md).

## Zatrzymanie i cleanup

```bash
bun run mobile:demo:down
```

Zatrzymanie zachowuje wolumeny i credentials. Pełny, nieodwracalny cleanup izolowanego
demo wykonuje:

```bash
bun run mobile:demo:clean
```

Polecenie usuwa wyłącznie projekt Compose `zglosto-mobile-demo`, jego wolumeny oraz
`.state/mobile-demo`.

## Najczęstsze problemy

- Port `1236` jest zajęty: ustaw inny, np. `MOBILE_DEMO_HTTP_PORT=1237`.
- Docker nie odpowiada: uruchom Docker Desktop lub OrbStack i ponów `demo:check`.
- Aktywny kontekst wskazuje wyłączony Docker Desktop: skrypt automatycznie wybierze
  działający kontekst `orbstack`; można go też wskazać przez
  `MOBILE_DEMO_DOCKER_CONTEXT=orbstack`.
- Brak urządzenia Android: utwórz AVD w Android Studio i uruchom emulator.
- Zdjęcie z Android Emulatora nie wysyła się, a aplikacja zgłasza brak połączenia
  z serwerem: wykonaj `adb reverse tcp:1236 tcp:1236` i ponów wysyłkę.
- Brak symulatora iOS: doinstaluj runtime w Xcode i wybierz aktualny iPhone Simulator.
- Metro lub development client są nieaktualne: ponów odpowiednio `demo:ios` albo
  `demo:android`; polecenie wykonuje lokalny build natywny.
